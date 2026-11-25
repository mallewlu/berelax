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

let looker = null
let explorer = null
const cache = new Map() // seed → descriptor
const seenLooks = []
const markLooks = []
let ready = null
let queued = null // the prepared proposal
let preparing = null

const look = (seed) => {
  if (!cache.has(seed)) cache.set(seed, looker.describe(looker.renderSeed(seed).images[0]))
  return cache.get(seed)
}
const tick = () => new Promise((r) => setTimeout(r, 0))

async function init({ seen, flags }) {
  looker = createLooker({ canvas: new OffscreenCanvas(128, 128), steps: STEPS, appear: true })
  await looker.envReady
  // Distance scales from random bubbles, so every group weighs the same.
  const calib = []
  for (let i = 0; i < 24; i++) { calib.push(look(newSeed())); await tick() }
  looker.setScales(calib)
  explorer = createExplorer({ seen, flags })
  for (const { seed } of flags) { markLooks.push(look(seed)); await tick() }
  // The most recent healthy ones are enough to steer away from (cost cap).
  for (const { seed } of seen.slice(-150)) { seenLooks.push(look(seed)); await tick() }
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
  if (!preparing) preparing = prepare().then((p) => { queued = p; preparing = null })
  return preparing
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      ready = init(data)
      await ready
      postMessage({ type: 'ready', seen: seenLooks.length, marks: markLooks.length })
      refill()
    } else if (data.type === 'next') {
      await ready
      if (!queued) await refill()
      const proposal = queued
      queued = null
      postMessage({ type: 'proposal', id: data.id, proposal })
      refill()
    } else if (data.type === 'seen') {
      await ready
      seenLooks.push(look(data.seed))
      explorer.noteSeen(data.seed)
    } else if (data.type === 'flag') {
      await ready
      markLooks.push(look(data.seed))
      explorer.noteFlag(data.seed)
    }
  } catch (error) {
    postMessage({ type: 'error', message: String(error?.message ?? error) })
  }
}
