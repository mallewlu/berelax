import { createGenome } from '../bubble/core/genome.js'
import { fingerprint } from './explorer.js'

// A3: what the marks say. Each mark's reason is sorted into a fault kind by
// its words; marks of the same kind whose bubbles also look alike (close
// fingerprints) form one finding, a fault to fix in code. Unread reasons go
// to "diğer" so nothing is lost.
export const FAULT_KINDS = [
  ['şerit', 'kenar şeridi / çizgi', /şerit|çizgi|tarama|kenar|basamak|piksel|testere/],
  ['delik', 'delik / siyah zar', /delik|siyah|patla|boşluk|yırt/],
  ['renk', 'renk kırık / yapay', /renk|ton|yapay|neon|kirli|soluk|bulanık/],
  ['hareket', 'hareket / takılma', /takıl|kas|donuk|hız|yavaş|titre|sıçra|akış/],
  ['boş', 'boş / sönük', /boş|sönük|silik|görünmüyor|şeffaf|cansız/],
  ['biçim', 'biçim / doku', /doku|desen|leke|tüy|girdap|biçim|şekil|bozuk/],
]
export function faultKind(reason = '') {
  const text = reason.toLocaleLowerCase('tr-TR')
  for (const [key, label, words] of FAULT_KINDS) if (words.test(text)) return { key, label }
  return { key: 'diğer', label: reason ? 'diğer' : 'neden yazılmamış' }
}

const distance = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))

// flags: [{ seed, reason?, at }] → findings, largest first.
export function flagReport(flags, { near = 1.2 } = {}) {
  const groups = new Map()
  for (const flag of flags) {
    const kind = faultKind(flag.reason)
    const print = fingerprint(createGenome(flag.seed))
    let list = groups.get(kind.key)
    if (!list) groups.set(kind.key, (list = { ...kind, clusters: [] }))
    const home = list.clusters.find((c) => distance(c.centre, print) < near)
    if (home) home.flags.push(flag)
    else list.clusters.push({ centre: print, flags: [flag] })
  }
  return [...groups.values()]
    .map((g) => ({ key: g.key, label: g.label, count: g.clusters.reduce((n, c) => n + c.flags.length, 0), clusters: g.clusters.map((c) => ({ count: c.flags.length, seeds: c.flags.map((f) => f.seed), reasons: c.flags.map((f) => f.reason).filter(Boolean) })) }))
    .sort((a, b) => b.count - a.count)
}

// A4: the engine avoids marked regions only after Lu approves, and only with
// enough marks to tell a region from a single odd bubble.
export const ENGINE_MIN_MARKS = 30
export function engineReadiness(flags) {
  return { marks: flags.length, needed: ENGINE_MIN_MARKS, ready: flags.length >= ENGINE_MIN_MARKS }
}

// A5: before a bubble is owned, the closest already-owned look. A new seed is
// drawn when it is closer than `minDistance` (tuned with Lu once owning exists).
export function closestOwned(seed, ownedSeeds) {
  const print = fingerprint(createGenome(seed))
  let best = { seed: null, distance: Infinity }
  for (const other of ownedSeeds) {
    const d = distance(print, fingerprint(createGenome(other)))
    if (d < best.distance) best = { seed: other, distance: d }
  }
  return best
}
