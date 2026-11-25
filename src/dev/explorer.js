import { CHARACTERS, RARE_TRAITS, createGenome, newSeed } from '../bubble/core/genome.js'

// Novelty search over bubble genomes, for the /dev bubble stream.
// Every genome becomes a fingerprint of visual features scaled to 0..1 (by the
// 2nd..98th percentile of a reference sample, so the scale matches how the
// engine really spreads them). The next bubble is the candidate farthest from
// everything already seen, kept away from the regions Lu marked as looking
// wrong. Only the stream is steered; the engine itself is unchanged.

// [key, Turkish label, how to read it from a genome]
const NUMERIC = [
  ['birthNm', 'doğum kalınlığı', (g) => Math.log(g.birthNm)],
  ['spread', 'kalınlık farkı', (g) => g.spread],
  ['profile', 'süzülme biçimi', (g) => g.profile],
  ['bandStrength', 'bant gücü', (g) => g.bandStrength],
  ['bandCount', 'bant sayısı', (g) => g.bandCount],
  ['bandWaviness', 'bant dalgası', (g) => g.bandWaviness],
  ['tilt', 'eğim', (g) => g.tilt],
  ['flowSpeed', 'akış hızı', (g) => Math.log(g.flowSpeed)],
  ['laminar', 'düzgün akış', (g) => g.laminar],
  ['plumes', 'tüyler', (g) => g.plumes],
  ['swirlScale', 'girdap ölçeği', (g) => g.swirlScale],
  ['warp', 'kıvrılma', (g) => g.warp],
  ['swirlFraction', 'girdap payı', (g) => g.swirlFraction],
  ['detail', 'ince doku', (g) => g.detail],
  ['grain', 'doku sıklığı', (g) => Math.log(g.grain)],
  ['crispness', 'keskinlik', (g) => g.crispness],
  ['blackOnsetNm', 'siyah zar eşiği', (g) => g.blackOnsetNm],
  ['spotDensity', 'leke yoğunluğu', (g) => g.spotDensity],
  ['hair', 'kılcallık', (g) => g.hair],
  ['plateau', 'renk alanı', (g) => g.plateau],
  ['vortices', 'girdaplar', (g) => g.vortices],
  ['bud', 'yavru baloncuk', (g) => (g.budRadius > 0 ? 1 : 0)],
  ['rare', 'nadir özellik', (g) => g.rare.length],
  ['light', 'ışık rengi', (g) => g.light ?? 0],
  ['stage', 'yaşam evresi', (g) => g.stage ?? 0],
  ['filmIor', 'zar yoğunluğu', (g) => g.filmIor ?? 1.333],
]
// How much each feature changes what the eye sees, in τ (measured with
// /dev/olcum geneReport on the levers commit 29d40f5; 1 where not measured).
// Features that barely show count little, so the stream seeks bubbles that
// look different, not ones that only differ in numbers.
const VISIBLE = {
  birthNm: 4.0, bandStrength: 1.2, bandCount: 1.08, bandWaviness: 0.26, tilt: 0.38,
  plumes: 1.64, swirlScale: 1.57, detail: 0.24, grain: 0.23, crispness: 0.13,
  light: 2.3, stage: 1.5, filmIor: 1.0, blackOnsetNm: 0.5, spotDensity: 0.3,
}
const WEIGHTS = NUMERIC.map(([key]) => VISIBLE[key] ?? 1)
const SCHEMES = 5
const LABEL = Object.fromEntries(NUMERIC.map(([k, label]) => [k, label]))
LABEL.hue = 'renk tonu'
LABEL.scheme = 'renk şeması'
LABEL.character = 'karakter'

const REFERENCE = 2000
const ranges = (() => {
  const cols = NUMERIC.map(() => [])
  for (let i = 0; i < REFERENCE; i++) {
    const g = createGenome(`kesif-ref-${i}`)
    NUMERIC.forEach(([, , read], c) => cols[c].push(read(g)))
  }
  return cols.map((v) => {
    v.sort((a, b) => a - b)
    const lo = v[Math.floor(0.02 * v.length)]
    const hi = v[Math.floor(0.98 * v.length)]
    return [lo, hi > lo ? hi : lo + 1]
  })
})()
const clamp01 = (x) => Math.max(0, Math.min(1, x))

// Fingerprint: numeric features, hue on a circle, scheme and character as
// one-hot groups (each group weighs as much as one numeric feature).
export function fingerprint(genome) {
  const f = NUMERIC.map(([, , read], c) => WEIGHTS[c] * clamp01((read(genome) - ranges[c][0]) / (ranges[c][1] - ranges[c][0])))
  const a = (genome.hueShift / 360) * Math.PI * 2
  f.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a))
  for (let s = 0; s < SCHEMES; s++) f.push(genome.colourScheme === s ? Math.SQRT1_2 : 0)
  for (const c of CHARACTERS) f.push(genome.character === c ? Math.SQRT1_2 : genome.secondCharacter === c ? 0.35 : 0)
  return f
}
const distance = (a, b) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2
  return Math.sqrt(s)
}
let typicalDistance = null
function referenceDistance() {
  if (typicalDistance === null) {
    let sum = 0
    for (let i = 0; i < 200; i++) sum += distance(fingerprint(createGenome(`kesif-a-${i}`)), fingerprint(createGenome(`kesif-b-${i}`)))
    typicalDistance = sum / 200
  }
  return typicalDistance
}

// Memory of what was seen and marked, rebuilt from the stored seeds.
export function createExplorer({ seen = [], flags = [] } = {}) {
  const seenPrints = seen.map((e) => fingerprint(createGenome(e.seed)))
  const flagPrints = flags.map((e) => fingerprint(createGenome(e.seed)))
  // Typical distance between two random bubbles sets the size of a marked
  // region: a third of it around each mark.
  const typical = referenceDistance()
  const radius = typical / 3

  function assess(print) {
    let nearestSeen = Infinity
    for (const p of seenPrints) nearestSeen = Math.min(nearestSeen, distance(print, p))
    let risk = 0
    for (const p of flagPrints) risk = Math.max(risk, Math.exp(-((distance(print, p) / radius) ** 2)))
    const novelty = seenPrints.length ? Math.min(1, nearestSeen / typical) : 1
    return { novelty, risk, score: novelty * (1 - risk) }
  }

  // Which features are least covered by what was seen: the share of seen
  // bubbles within 0.12 of this value (hue on the circle; one-hots by match).
  function whatIsNew(genome, print) {
    if (!seenPrints.length) return []
    const n = NUMERIC.length
    const rows = NUMERIC.map(([key], i) => ({ key, cover: seenPrints.filter((p) => Math.abs(p[i] - print[i]) < 0.12 * WEIGHTS[i]).length }))
      .filter((r, i) => WEIGHTS[i] >= 0.5) // only features that visibly matter
    rows.push({ key: 'hue', cover: seenPrints.filter((p) => Math.hypot(p[n] - print[n], p[n + 1] - print[n + 1]) < 0.18).length })
    const schemeAt = n + 2 + genome.colourScheme
    rows.push({ key: 'scheme', cover: seenPrints.filter((p) => p[schemeAt] > 0.5).length })
    const charAt = n + 2 + SCHEMES + CHARACTERS.indexOf(genome.character)
    rows.push({ key: 'character', cover: seenPrints.filter((p) => p[charAt] > 0.5).length })
    return rows
      .map((r) => ({ label: LABEL[r.key], share: r.cover / seenPrints.length }))
      .sort((a, b) => a.share - b.share)
      .slice(0, 3)
  }

  return {
    get seenCount() { return seenPrints.length },
    get flagCount() { return flagPrints.length },
    noteSeen(seed) { seenPrints.push(fingerprint(createGenome(seed))) },
    noteFlag(seed) { flagPrints.push(fingerprint(createGenome(seed))) },
    // Draws `candidates` random genomes and keeps the best one.
    propose(candidates = 400) {
      let best = null
      for (let i = 0; i < candidates; i++) {
        const seed = newSeed()
        const print = fingerprint(createGenome(seed))
        const a = assess(print)
        if (!best || a.score > best.score) best = { seed, ...a }
      }
      return best
    },
    // The k best of `pool` random genomes (genome novelty, away from marks):
    // the shortlist the image-based stream then draws and compares.
    candidates(k = 8, pool = 400) {
      const list = []
      for (let i = 0; i < pool; i++) {
        const seed = newSeed()
        list.push({ seed, ...assess(fingerprint(createGenome(seed))) })
      }
      return list.sort((a, b) => b.score - a.score).slice(0, k)
    },
    explain(seed) {
      const genome = createGenome(seed)
      const print = fingerprint(genome)
      return { ...assess(print), news: whatIsNew(genome, print), genome }
    },
  }
}

export const rareNames = (genome) => genome.rare.map((r) => RARE_TRAITS[r] ?? r)
