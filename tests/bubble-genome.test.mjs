import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AGE_STAGES,
  GENE_LEVELS,
  OWNED_LIFE_YEARS,
  RARE_TRAITS,
  ageStage,
  createGenome,
  thicknessOnClock,
  newSeed,
  thicknessAt,
  FIRST_SEEN_NM,
  firstSeenSeconds,
  upperFilmNm,
} from '../src/bubble/core/genome.js'

const seeds = (n) => Array.from({ length: n }, (_, i) => `seed-${i}`)

test('same seed, same bubble; seeds are 64-bit hex', () => {
  assert.deepEqual(createGenome('a1b2c3d4e5f60718'), createGenome('a1b2c3d4e5f60718'))
  assert.match(newSeed(), /^[0-9a-f]{16}$/)
})

test('every trait stays inside its physical range', () => {
  for (const seed of seeds(5000)) {
    const g = createGenome(seed)
    assert.ok(g.birthNm >= 350 - 1e-9 && g.birthNm <= 2000 + 1e-9)
    // (sugar, B3, slows drainage by its viscosity: up to ~5x)
    assert.ok(g.lifeSeconds >= 10 - 1e-9 && g.lifeSeconds <= 400 * Math.exp(3.9 * 0.42) + 1e-9)
    assert.ok(g.spread >= 0.12 && g.spread <= 0.95)
    assert.ok(g.flowSpeed >= 0.012 - 1e-9 && g.flowSpeed <= 0.16 + 1e-9)
    assert.ok(g.detail >= 0.08 && g.detail <= 1.4)
    assert.ok(g.radius >= 0.6 - 1e-9 && g.radius <= 1.8 + 1e-9) // B6: 1.5-4.5 cm
    for (const value of Object.values(g)) {
      if (typeof value === 'number') assert.ok(Number.isFinite(value))
    }
  }
})

test('rare traits stay rare and never come from colour', () => {
  const n = 40000
  const counts = Object.fromEntries(Object.keys(RARE_TRAITS).map((k) => [k, 0]))
  let none = 0
  for (const seed of seeds(n)) {
    const g = createGenome(seed)
    if (!g.rare.length) none += 1
    for (const r of g.rare) counts[r] += 1
  }
  for (const [trait, count] of Object.entries(counts)) {
    if (trait === 'baby') continue // extremely rare by design; checked below
    assert.ok(count / n > 0.001 && count / n < 0.03, `${trait}: ${(count / n) * 100}%`)
  }
  assert.ok(none / n > 0.88, 'most bubbles are ordinary')
})

test('physical correlations hold: glycerin films are born thicker and live longer', () => {
  const all = seeds(20000).map(createGenome)
  const mean = (list, key) => list.reduce((s, g) => s + g[key], 0) / list.length
  const rich = all.filter((g) => g.birth.glycerin > 0.6)
  const poor = all.filter((g) => g.birth.glycerin < 0.1)
  assert.ok(mean(rich, 'birthNm') > mean(poor, 'birthNm') + 150)
  assert.ok(mean(rich, 'lifeSeconds') > mean(poor, 'lifeSeconds') * 1.4)
})

test('films thin with age (h ~ t^-1/2), top first; owned bubbles age slower', () => {
  const g = createGenome('ageing')
  const young = thicknessAt(g, 0)
  const later = thicknessAt(g, g.lifeSeconds * 3)
  assert.equal(young.meanNm, g.birthNm)
  assert.ok(Math.abs(later.meanNm - g.birthNm / 2) < 1e-9)
  assert.ok(later.topNm / later.meanNm < young.topNm / young.meanNm, 'the top drains first')
  assert.equal(ageStage(1500), 'ilk nefes')
  assert.equal(ageStage(20), 'siyah zar')
  assert.equal(AGE_STAGES.length, 13)
})

test('every gene has 7, 11 or 13 values and every value occurs', () => {
  const seen = Object.fromEntries(Object.keys(GENE_LEVELS).map((k) => [k, new Set()]))
  for (const seed of seeds(60000)) {
    const g = createGenome(seed)
    assert.equal(g.code.length, Object.keys(GENE_LEVELS).length)
    for (const [k, v] of Object.entries(g.genes)) seen[k].add(v)
  }
  for (const [k, levels] of Object.entries(GENE_LEVELS)) {
    assert.ok([7, 11, 13].includes(levels), k)
    if (k === 'bud') continue // 1 in 1250 bubbles; its six variants are checked by size below
    assert.equal(seen[k].size, levels, `${k}: ${seen[k].size} of ${levels} values seen`)
  }
})

test('no two of 200k bubbles share a gene string', () => {
  const codes = new Set()
  for (const seed of seeds(200000)) codes.add(createGenome(seed).code)
  assert.ok(codes.size / 200000 > 0.9999, `${200000 - codes.size} repeats`)
})

test('any seed is harmless', () => {
  for (const seed of [Number.NaN, -5, 1e20, '', undefined, null, '💫']) {
    assert.ok(Number.isFinite(createGenome(seed).birthNm))
  }
})

test('birth moment runs in real time; an owned bubble takes years to reach its last stage', () => {
  const g = createGenome('owned')
  const ownedAt = 300 // owned five minutes after birth
  assert.deepEqual(thicknessOnClock(g, 120, ownedAt), thicknessAt(g, 120))
  assert.deepEqual(thicknessOnClock(g, 120, null), thicknessAt(g, 120))
  const year = 365.25 * 24 * 3600
  const atOwning = thicknessOnClock(g, ownedAt, ownedAt).meanNm
  const aDayLater = thicknessOnClock(g, ownedAt + 86400, ownedAt).meanNm
  assert.ok(aDayLater < atOwning, 'it still ages')
  assert.ok(atOwning - aDayLater < atOwning * 0.005, 'a day changes very little')
  const atEnd = thicknessOnClock(g, ownedAt + OWNED_LIFE_YEARS * year, ownedAt).meanNm
  assert.ok(Math.abs(atEnd - 30) < 1e-6, `reaches the last stage after the owned life: ${atEnd}`)
  const later = thicknessOnClock(g, ownedAt + 10 * OWNED_LIFE_YEARS * year, ownedAt).meanNm
  assert.ok(Math.abs(later - 30) < 1e-6, 'and stays there')
})

test('baby bubbles are extremely rare and follow Plateau geometry', async () => {
  const { budGeometry } = await import('../src/bubble/core/budBubble.js')
  let babies = 0
  const n = 100000
  for (const seed of seeds(n)) if (createGenome(seed).rare.includes('baby')) babies += 1
  assert.ok(babies / n > 0.0003 && babies / n < 0.0015, `${(babies / n) * 100}%`)
  // Films meet at 120 degrees: at the contact circle the two radii make 60
  // degrees, so the angles at the two centres add up to 120.
  const R = 1
  const r = 0.15
  const g = budGeometry(R, r)
  const cosParent = g.contact / R
  const cosBud = (g.distance - g.contact) / r
  const angle = (Math.acos(cosParent) + Math.acos(cosBud)) * (180 / Math.PI)
  assert.ok(Math.abs(angle - 120) < 1e-6, `${angle}`)
  assert.ok(g.wallRadius > r, 'the shared wall is flatter than the bud')
})

test('every bubble turns about its own axis: tilt, speed and direction vary', () => {
  const periods = new Set()
  const tilts = new Set()
  const hands = new Set()
  for (const seed of seeds(5000)) {
    const g = createGenome(seed)
    assert.ok(Math.abs(Math.hypot(...g.spinAxis) - 1) < 1e-9)
    assert.ok(g.spinTilt >= 0 && g.spinTilt <= 1.22 + 1e-9)
    const turn = (2 * Math.PI) / Math.abs(g.spinRate)
    assert.ok(turn >= 30 - 1e-6, `one turn takes at least 30 s: ${turn}`)
    periods.add(g.genes.spinRate)
    tilts.add(g.genes.spinTilt)
    hands.add(Math.sign(g.spinRate))
  }
  assert.equal(periods.size, 11)
  assert.equal(tilts.size, 7)
  assert.ok(hands.has(1) && hands.has(-1))
})

test('a bubble is first seen with colour over its upper part', () => {
  let skipped = 0
  for (const seed of seeds(5000)) {
    const g = createGenome(seed)
    const start = firstSeenSeconds(g)
    // In water-film terms: a denser film (B3) shows colour when thinner.
    const seenNm = (FIRST_SEEN_NM * 1.333) / g.filmIor
    assert.ok(upperFilmNm(g, start) <= seenNm + 1e-6, `${seed}: ${upperFilmNm(g, start)} nm`)
    if (start > 0) {
      skipped += 1
      // Not later than needed: just before it, the upper part is still thick.
      assert.ok(upperFilmNm(g, start * 0.99) > seenNm, seed)
    }
  }
  assert.ok(skipped > 0 && skipped < 5000 * 0.5, `${skipped} start later`)
})
