import { GENE_LEVELS, createGenome } from '../bubble/core/genome.js'
import { GROUPS, LATER, SIZE, STEPS, createLooker } from './olcum/look.js'

// berelax.space/dev/olcum — image-based bubble diversity (Lu's plan A1, A2).
// Every bubble is drawn the same way (same camera, identity pose, same flow
// time, thickness held at firstSeen + 10 s), read back as pixels and turned
// into a descriptor (CIELab colour, hue, structure, composition). "Looks the
// same" is calibrated from one bubble against itself 2 s later (τ = p90).
const looker = createLooker({ canvas: document.createElement('canvas') })
const { envReady, renderSeed, describe, distance, groupDistances, setScales } = looker
const quantile = (values, q) => {
  const s = values.slice().sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]
}
// Reproducible seeds (16 hex chars like newSeed()).
let rngState = 0x9e3779b9
function rng() {
  rngState = (rngState + 0x6d2b79f5) | 0
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
function seedList(n, salt = 1) {
  rngState = 0x9e3779b9 ^ salt
  return Array.from({ length: n }, () => Array.from({ length: 2 }, () => Math.floor(rng() * 4294967296).toString(16).padStart(8, '0')).join(''))
}

// ---------- Page ----------
const status = document.querySelector('#status')
const summaryOut = document.querySelector('#summary')
const pairsOut = document.querySelector('#pairs')
const genesOut = document.querySelector('#genes')
// A message-channel yield: not throttled like timers in a background tab.
const channel = new MessageChannel()
const waiting = []
channel.port1.onmessage = () => waiting.shift()?.()
const yieldFrame = () => new Promise((r) => { waiting.push(r); channel.port2.postMessage(0) })

function thumb(pixels) {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  c.className = 'thumb'
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels), SIZE, SIZE), 0, 0)
  return c
}

const state = { tau: null, scales: null, last: null }

async function run(n = 400) {
  await envReady
  const seeds = seedList(n)
  const items = []
  const t0 = performance.now()
  for (let i = 0; i < seeds.length; i++) {
    const { genome, images } = renderSeed(seeds[i], { shots: [STEPS, STEPS + LATER] })
    items.push({ seed: seeds[i], character: genome.character, family: genome.family, image: images[0], d: describe(images[0]), later: describe(images[1]) })
    if (i % 10 === 9) {
      status.textContent = `çiziliyor ${i + 1}/${n}`
      await yieldFrame()
    }
  }
  const renderMs = (performance.now() - t0) / n
  setScales(items.map((it) => it.d))
  const self = items.map((it) => distance(it.d, it.later))
  const tau = quantile(self, 0.9)
  // Random-pair distances for context.
  const random = []
  for (let k = 0; k < 4000; k++) {
    const i = Math.floor(rng() * n), j = Math.floor(rng() * n)
    if (i !== j) random.push(distance(items[i].d, items[j].d))
  }
  // Leader clustering at τ (in order; each joins its nearest leader within τ).
  const leaders = []
  const groupOf = new Array(n)
  items.forEach((it, i) => {
    let best = -1, bestD = Infinity
    leaders.forEach((l, li) => {
      const d = distance(it.d, items[l].d)
      if (d < bestD) { bestD = d; best = li }
    })
    if (best >= 0 && bestD < tau) groupOf[i] = best
    else { groupOf[i] = leaders.length; leaders.push(i) }
  })
  const sizes = new Array(leaders.length).fill(0)
  groupOf.forEach((g) => sizes[g]++)
  const f1 = sizes.filter((s) => s === 1).length
  const f2 = sizes.filter((s) => s === 2).length
  const S = leaders.length
  const chao1 = S + (f1 * (f1 - 1)) / (2 * (f2 + 1))
  // Nearest pairs (all pairs).
  const pairs = []
  let closeCount = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = distance(items[i].d, items[j].d)
      if (d < tau) closeCount++
      pairs.push([d, i, j])
    }
  }
  pairs.sort((a, b) => a[0] - b[0])
  const nearest = pairs.slice(0, 12)
  state.tau = tau
  state.scales = looker.scales
  const result = {
    n,
    renderMsPerBubble: +renderMs.toFixed(1),
    renderNote: `${STEPS} akış adımı + 2 çekim (${LATER} adım arayla) + tanımlayıcı, ${SIZE}px, canlı ayrıntı yolu`,
    tau: +tau.toFixed(3),
    selfDistance: { p50: +quantile(self, 0.5).toFixed(3), p90: +tau.toFixed(3), max: +Math.max(...self).toFixed(3) },
    randomPairDistance: { p01: +quantile(random, 0.01).toFixed(3), p05: +quantile(random, 0.05).toFixed(3), p50: +quantile(random, 0.5).toFixed(3) },
    groupScales: Object.fromEntries(GROUPS.map((g, i) => [g, +looker.scales[i].toFixed(4)])),
    distinctGroups: S,
    singletons: f1,
    doubletons: f2,
    largestGroups: sizes.slice().sort((a, b) => b - a).slice(0, 8),
    chao1: Math.round(chao1),
    pairsBelowTau: closeCount,
    pairsBelowTauShare: +(closeCount / ((n * (n - 1)) / 2)).toFixed(5),
    nearestPairs: nearest.map(([d, i, j]) => ({ d: +d.toFixed(3), dOverTau: +(d / tau).toFixed(2), a: items[i].seed, b: items[j].seed, groups: groupDistances(items[i].d, items[j].d).map((v) => +v.toFixed(2)) })),
    note:
      f1 > S * 0.5
        ? `Grupların çoğu tekil (${f1}/${S}); Chao1 yalnızca alt sınır — gerçek görsel çeşitlilik bu örneklemle ölçülemeyecek kadar büyük olabilir.`
        : 'Grupların çoğu birden fazla üyeli; tahmin doymaya yakın.',
  }
  state.last = { items, result }
  summaryOut.textContent = JSON.stringify(result, null, 2)
  pairsOut.replaceChildren(
    ...nearest.map(([d, i, j]) => {
      const box = document.createElement('div')
      box.className = 'pair'
      const row = document.createElement('div')
      row.append(thumb(items[i].image), thumb(items[j].image))
      const label = document.createElement('span')
      label.textContent = `${(d / tau).toFixed(2)} τ · ${items[i].seed.slice(0, 6)} / ${items[j].seed.slice(0, 6)}`
      box.append(row, label)
      return box
    }),
  )
  status.textContent = `bitti: ${n} baloncuk, ${renderMs.toFixed(1)} ms/baloncuk`
  console.log('olcum', JSON.stringify(result))
  try { localStorage.setItem('olcum', JSON.stringify(result)) } catch { /* storage unavailable */ }
  return result
}

// ---------- A2: dead genes ----------
const traitOf = (genome, name) => {
  if (name in genome.birth) return genome.birth[name]
  if (name === 'bud') return genome.budRadius
  const v = genome[name]
  return typeof v === 'number' ? v : null
}
async function geneReport(baseCount = 12) {
  await envReady
  if (!state.tau) {
    status.textContent = 'önce τ ölçülüyor (150 baloncuk)'
    await run(150)
  }
  const tau = state.tau
  const seeds = seedList(baseCount, 77)
  const bases = seeds.map((seed) => {
    const { genome, images } = renderSeed(seed)
    return { seed, genome, d: describe(images[0]) }
  })
  const names = Object.keys(GENE_LEVELS)
  const rows = []
  const t0 = performance.now()
  let renders = 0
  for (const [gi, name] of names.entries()) {
    const top = GENE_LEVELS[name] - 1
    let sum = 0, count = 0, maxEffect = 0, spanSum = 0
    const finals = { base: [], min: [], max: [], rawMin: [], rawMax: [] }
    for (const base of bases) {
      const lo = renderSeed(base.seed, { force: { [name]: 0 } })
      const hi = renderSeed(base.seed, { force: { [name]: top } })
      renders += 2
      const dlo = describe(lo.images[0]), dhi = describe(hi.images[0])
      const a = distance(base.d, dlo), b = distance(base.d, dhi)
      sum += a + b; count += 2
      maxEffect = Math.max(maxEffect, a, b)
      spanSum += distance(dlo, dhi)
      finals.base.push(traitOf(base.genome, name))
      finals.min.push(traitOf(lo.genome, name))
      finals.max.push(traitOf(hi.genome, name))
      finals.rawMin.push(traitOf(createGenome(base.seed, { force: { [name]: 0 }, harmony: false }), name))
      finals.rawMax.push(traitOf(createGenome(base.seed, { force: { [name]: top }, harmony: false }), name))
    }
    const mean = (list) => (list.every((v) => v === null) ? null : +(list.reduce((s, v) => s + v, 0) / list.length).toFixed(4))
    rows.push({
      gene: name,
      levels: GENE_LEVELS[name],
      effect: +(sum / count / tau).toFixed(3),
      maxEffect: +(maxEffect / tau).toFixed(3),
      minVsMax: +(spanSum / bases.length / tau).toFixed(3),
      trait: { base: mean(finals.base), min: mean(finals.min), max: mean(finals.max), minNoHarmony: mean(finals.rawMin), maxNoHarmony: mean(finals.rawMax) },
    })
    status.textContent = `gen ${gi + 1}/${names.length}: ${name}`
    await yieldFrame()
  }
  rows.sort((a, b) => a.effect - b.effect)
  const dead = rows.filter((r) => r.effect < 0.5)
  const result = {
    tau: +tau.toFixed(3),
    baseSeeds: seeds,
    renderMsPerBubble: +((performance.now() - t0) / renders).toFixed(1),
    deadOrNearlyDead: dead.map((r) => r.gene),
    genes: rows,
  }
  state.genes = result
  const table = document.createElement('table')
  table.innerHTML = '<tr><th>gen</th><th>etki (τ)</th><th>en çok</th><th>min↔max</th><th>son değer: taban / min / max (uyumsuz min / max)</th></tr>'
  for (const r of rows) {
    const tr = document.createElement('tr')
    if (r.effect < 0.5) tr.className = 'dead'
    const t = r.trait
    tr.innerHTML = `<td>${r.gene}${r.effect < 0.5 ? ' — ölü / neredeyse ölü' : ''}</td><td>${r.effect}</td><td>${r.maxEffect}</td><td>${r.minVsMax}</td><td>${t.base ?? '—'} / ${t.min ?? '—'} / ${t.max ?? '—'} (${t.minNoHarmony ?? '—'} / ${t.maxNoHarmony ?? '—'})</td>`
    table.append(tr)
  }
  genesOut.replaceChildren(table)
  status.textContent = `gen raporu bitti: ${dead.length} ölü / neredeyse ölü gen`
  console.log('olcum-gen', JSON.stringify(result))
  try { localStorage.setItem('olcum-gen', JSON.stringify(result)) } catch { /* storage unavailable */ }
  return result
}

function descriptor(seed, opts = {}) {
  const { images } = renderSeed(seed, opts)
  return describe(images[0])
}

window.olcum = {
  run,
  geneReport,
  descriptor,
  distance,
  groupDistances,
  render: renderSeed,
  get tau() { return state.tau },
  get scales() { return looker.scales },
  get last() { return state.last?.result ?? null },
  get genes() { return state.genes ?? null },
  ready: envReady,
}

const nInput = document.querySelector('#n')
const runButton = document.querySelector('#run')
const genButton = document.querySelector('#gen')
const guard = (fn) => async () => {
  runButton.disabled = genButton.disabled = true
  try { await fn() } catch (error) { status.textContent = `hata: ${error.message}`; console.error(error) }
  runButton.disabled = genButton.disabled = false
}
runButton.addEventListener('click', guard(() => run(Math.max(20, Number(nInput.value) || 400))))
genButton.addEventListener('click', guard(() => geneReport()))
const query = new URLSearchParams(location.search)
if (query.get('mod') === 'gen') guard(() => geneReport())()
else if (query.get('n')) guard(() => run(Number(query.get('n'))))()
