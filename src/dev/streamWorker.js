import { newSeed } from '../bubble/core/genome.js'
import { createExplorer } from './explorer.js'
import { createLooker } from './olcum/look.js'

// Bubble stream, image-based (runs in a worker, off the page's main thread).
// The genome alone predicts what the eye sees poorly (measured r ≈ 0.4), so
// candidates are drawn small (OffscreenCanvas, the core's material) and the
// one whose picture is farthest from every healthy bubble seen, and away
// from marked ones, is offered. The next one is prepared while Lu looks.
const SHORTLIST = 8 // from the genome search (also keeps away from marks)
const WILD = 3 // plain random ones: places the genome search does not see
const STEPS = 150 // 5 s of flow per candidate: enough for its character
const MARK_RADIUS = 0.45 // random bubbles sit ≈ 1.1 apart
const SEEN_LIMIT = 150 // same recent window at startup and during the session
const CACHE_LIMIT = 256

let looker = null
let explorer = null
const cache = new Map() // seed → descriptor
const seenLooks = []
const markLooks = []
let ready = null
let queued = null // the prepared proposal
let preparing = null
let revision = 0 // stale prefetched suggestions must not outlive new feedback

const look = (seed) => {
  if (cache.has(seed)) {
    const descriptor = cache.get(seed)
    cache.delete(seed)
    cache.set(seed, descriptor)
    return descriptor
  }
  const descriptor = looker.describe(looker.renderSeed(seed).images[0])
  cache.set(seed, descriptor)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value)
  return descriptor
}
const tick = () => new Promise((r) => setTimeout(r, 0))

async function init({ seen, flags }) {
  looker = createLooker({ canvas: new OffscreenCanvas(128, 128), steps: STEPS, appear: true })
  await looker.envReady
  // Distance scales from random bubbles, so every group weighs the same.
  const calib = []
  let completed = 0
  const progress = () => { if (++completed % 4 === 0) postMessage({ type: 'progress' }) }
  for (let i = 0; i < 24; i++) { calib.push(look(newSeed())); progress(); await tick() }
  looker.setScales(calib)
  explorer = createExplorer({ seen, flags })
  for (const { seed } of flags) { markLooks.push(look(seed)); progress(); await tick() }
  // The most recent healthy ones are enough to steer away from (cost cap).
  for (const { seed } of seen.slice(-SEEN_LIMIT)) { seenLooks.push(look(seed)); progress(); await tick() }
}

async function prepare() {
  const pool = [...explorer.candidates(SHORTLIST), ...Array.from({ length: WILD }, () => ({ seed: newSeed(), score: 0 }))]
  let best = null
  for (const c of pool) {
    const d = look(c.seed)
    let nearest = Infinity
    for (const s of seenLooks) nearest = Math.min(nearest, looker.distance(d, s))
    let risk = 0
    for (const m of markLooks) risk = Math.max(risk, Math.exp(-((looker.distance(d, m) / MARK_RADIUS) ** 2)))
    const novelty = seenLooks.length ? Math.min(1, nearest / 1.1) : 1
    const score = novelty * (1 - risk)
    if (!best || score > best.score) best = { seed: c.seed, novelty, risk, score, wild: c.score === 0 }
    await tick()
  }
  return best
}
function refill() {
  if (!preparing) {
    preparing = (async () => {
      let value, startedAt
      do {
        startedAt = revision
        value = await prepare()
      } while (startedAt !== revision)
      queued = value
    })().finally(() => { preparing = null })
  }
  return preparing
}
function prefetch() {
  refill().catch((error) => postMessage({ type: 'error', message: String(error?.message ?? error) }))
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      ready = init(data)
      await ready
      postMessage({ type: 'ready', seen: seenLooks.length, marks: markLooks.length })
      prefetch()
    } else if (data.type === 'next') {
      await ready
      while (!queued) await refill()
      const proposal = queued
      queued = null
      postMessage({ type: 'proposal', id: data.id, proposal })
      prefetch()
    } else if (data.type === 'seen') {
      await ready
      seenLooks.push(look(data.seed))
      if (seenLooks.length > SEEN_LIMIT) seenLooks.shift()
      explorer.noteSeen(data.seed)
      revision += 1
      queued = null
    } else if (data.type === 'flag') {
      await ready
      markLooks.push(look(data.seed))
      explorer.noteFlag(data.seed)
      revision += 1
      queued = null
    }
  } catch (error) {
    postMessage({ type: 'error', message: String(error?.message ?? error) })
  }
}
