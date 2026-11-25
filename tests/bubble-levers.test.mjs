import assert from 'node:assert/strict'
import test from 'node:test'
import { DataUtils } from 'three'
import {
  DEFAULT_OPTICS,
  FILM_LUT_MAX_NM,
  ILLUMINANTS,
  createFilmLut,
  filmOptics,
  filmReflectanceRgb,
  genomeOptics,
  updateFilmLut,
} from '../src/bubble/core/filmLut.js'
import { GENE_LEVELS, LEVERS, STAGE_MEAN_NM, ageStage, appearSeconds, createGenome, firstSeenSeconds, thicknessAt } from '../src/bubble/core/genome.js'

// Variety levers (B steps). Every lever is a proposal: switched off, a seed
// must give exactly the bubble it gave before the levers existed.

const ALL_OFF = Object.fromEntries(Object.keys(LEVERS).map((k) => [k, false]))
const LUMA = [0.2126, 0.7152, 0.0722]
const sum = (weights, c) => weights.reduce((s, w) => s + w[c], 0)

// Genomes as they were before the levers (commit 93afbb6).
const BEFORE = {
  'levers-1': { code: '704537592199524226710347559502448442700155363215354560', birthNm: 417.6456301876486, lifeSeconds: 13.598938172877041, spread: 0.6285, laminar: 0.8642528735632183, bandStrength: 0.18954022988505748, radius: 1.05, firstSeen: 0 },
  'levers-3': { code: '5346097a8764519458422767829257144554622132541411303350', birthNm: 905.2746909552585, lifeSeconds: 86.00723677220016, spread: 0.507, laminar: 0.3466666666666666, bandStrength: 0.16940229885057473, radius: 1, firstSeen: 20.977263152698328 },
  a1b2c3d4e5f60718: { code: '837728991395943405a265127475a3625325a111468704262425a0', birthNm: 392.027545643186, lifeSeconds: 25.14866859365871, spread: 0.5485, laminar: 0.8866666666666667, bandStrength: 0.87, radius: 1.2000000000000002, firstSeen: 0 },
  '0000000000000000': { code: '8b73634283569611238763142451b3228144765515163554322370', birthNm: 905.2746909552585, lifeSeconds: 25.14866859365871, spread: 0.6931666666666667, laminar: 0.8533333333333334, bandStrength: 0.5113793103448276, radius: 1.05, firstSeen: 17.81829256740372 },
}

test('new genes are drawn after the old ones: older genes of every seed are unchanged', () => {
  for (const [seed, before] of Object.entries(BEFORE)) {
    for (const levers of [null, ALL_OFF]) {
      const g = createGenome(seed, { levers })
      assert.ok(g.code.startsWith(before.code), seed)
    }
    const off = createGenome(seed, { levers: ALL_OFF })
    for (const key of ['birthNm', 'lifeSeconds', 'spread', 'laminar', 'bandStrength', 'radius']) assert.equal(off[key], before[key], `${seed} ${key}`)
    assert.equal(firstSeenSeconds(off), before.firstSeen, seed)
  }
})

test('new genes use prime level counts', () => {
  for (const name of ['light', 'stage', 'sugar']) assert.ok([7, 11, 13].includes(GENE_LEVELS[name]), name)
})

// ---- B1: the light's spectrum ----
test('default optics are the calibrated equal-energy film (lever off changes nothing)', () => {
  assert.equal(genomeOptics(createGenome('levers-1', { levers: ALL_OFF })).key, DEFAULT_OPTICS.key)
  assert.equal(filmOptics({}).key, DEFAULT_OPTICS.key)
})

test('every light keeps the brightness of white; warm lights are warm, the blue hour blue', () => {
  const reference = [0, 1, 2].map((c) => sum(DEFAULT_OPTICS.weights, c))
  ILLUMINANTS.forEach((_, light) => {
    const o = filmOptics({ light })
    const white = [0, 1, 2].map((c) => sum(o.weights, c) / reference[c])
    const luma = white.reduce((s, x, c) => s + x * LUMA[c], 0)
    assert.ok(Math.abs(luma - 1) < 1e-9, `${light}: ${luma}`)
  })
  const ratio = (light) => {
    const o = filmOptics({ light })
    return sum(o.weights, 0) / sum(o.weights, 2)
  }
  for (let light = 1; light < ILLUMINANTS.length; light += 1) assert.ok(ratio(light) < ratio(light - 1), `${light}`)
  assert.ok(ratio(0) > 1.2 && ratio(ILLUMINANTS.length - 1) < 0.8)
})

test('the light changes the interference colour of the same film', () => {
  for (const nm of [300, 600]) {
    const warm = filmReflectanceRgb(nm, 1, filmOptics({ light: 0 }))
    const cool = filmReflectanceRgb(nm, 1, filmOptics({ light: 11 }))
    assert.ok(warm[0] / warm[2] > (cool[0] / cool[2]) * 1.2, `${nm}: ${warm} vs ${cool}`)
  }
})

test('genomes draw every light, the blue hour sometimes', () => {
  const counts = new Array(ILLUMINANTS.length).fill(0)
  for (let i = 0; i < 6000; i += 1) counts[createGenome(`light-${i}`).light] += 1
  for (let light = 0; light < 12; light += 1) assert.ok(counts[light] > 6000 * 0.05, `${light}: ${counts[light]}`)
  assert.ok(counts[12] > 6000 * 0.03 && counts[12] < 6000 * 0.08, `${counts[12]}`)
})

test('the stepped LUT equals the film function for any optics', () => {
  const optics = filmOptics({ light: 2, ior: 1.41 })
  const lut = createFilmLut(optics)
  const { data, width, height } = lut.image
  for (const [x, y] of [[0, 47], [100, 47], [383, 20], [767, 0], [600, 30], [767, 47]]) {
    const thickness = (x / (width - 1)) * FILM_LUT_MAX_NM
    const expected = filmReflectanceRgb(thickness, y / (height - 1), optics)
    const o = (y * width + x) * 4
    for (let c = 0; c < 3; c += 1) {
      const got = DataUtils.fromHalfFloat(data[o + c])
      assert.ok(Math.abs(got - expected[c]) <= 1e-3 * Math.max(expected[c], 0.01) + 2e-5, `${x},${y},${c}: ${got} vs ${expected[c]}`)
    }
  }
  assert.equal(updateFilmLut(lut, optics), false)
  assert.equal(updateFilmLut(lut, DEFAULT_OPTICS), true)
})

// ---- B2: life stage ----
test('most bubbles are met fresh; the rest at later stages reached by their own drainage', () => {
  let late = 0
  const stages = new Set()
  for (let i = 0; i < 4000; i += 1) {
    const g = createGenome(`stage-${i}`)
    const age = appearSeconds(g)
    assert.ok(age >= firstSeenSeconds(g))
    if (!g.stage) continue
    late += 1
    const target = (STAGE_MEAN_NM[g.stage - 1] * 1.333) / g.filmIor
    const mean = thicknessAt(g, age).meanNm
    // The drainage law reaches the stage, unless the film was born thinner.
    if (g.birthNm > target && age > firstSeenSeconds(g)) assert.ok(Math.abs(mean - target) < 1e-6 * target, `${mean} vs ${target}`)
    stages.add(ageStage((mean * g.filmIor) / 1.333))
  }
  assert.ok(late / 4000 > 0.2 && late / 4000 < 0.5, `${late}`)
  for (const name of ['altın-turuncu', 'saman', 'gümüş', 'gri']) assert.ok(stages.has(name), name)
})

test('long-lived films are met late more often', () => {
  const share = (cond) => {
    let n = 0
    let late = 0
    for (let i = 0; i < 6000; i += 1) {
      const g = createGenome(`life-${i}`)
      if (!cond(g)) continue
      n += 1
      if (g.stage) late += 1
    }
    return late / n
  }
  assert.ok(share((g) => g.genes.lifeSeconds >= 9) > share((g) => g.genes.lifeSeconds <= 3) + 0.1)
})

test('life-stage lever off: met fresh as before', () => {
  for (let i = 0; i < 300; i += 1) {
    const g = createGenome(`stage-${i}`, { levers: { lifeStage: false } })
    assert.equal(g.stage, 0)
    assert.equal(appearSeconds(g), firstSeenSeconds(g))
  }
})

// ---- B3: film chemistry ----
test('glycerin and sugar raise the refractive index inside the physical range', () => {
  let dense = 0
  for (let i = 0; i < 4000; i += 1) {
    const g = createGenome(`ior-${i}`)
    assert.ok(g.filmIor >= 1.333 && g.filmIor <= 1.47, `${g.filmIor}`)
    if (g.filmIor > 1.4) dense += 1
    const plain = createGenome(`ior-${i}`, { levers: { chemistry: false } })
    assert.equal(plain.filmIor, 1.333)
    // Sugar only slows drainage (viscosity), never speeds it.
    assert.ok(g.lifeSeconds >= plain.lifeSeconds)
    if (g.sugar === 0) assert.equal(g.lifeSeconds, plain.lifeSeconds)
  }
  assert.ok(dense > 40 && dense < 4000 * 0.3, `${dense}`)
})

test('a denser film shows each colour thinner, and reflects more (Fresnel)', () => {
  const water = filmOptics({ ior: 1.333 })
  const dense = filmOptics({ ior: 1.45 })
  // Same optical thickness n*d: same phase, hence nearly the same hue.
  const a = filmReflectanceRgb(450, 1, water)
  const b = filmReflectanceRgb((450 * 1.333) / 1.45, 1, dense)
  const hue = (c) => c.map((x) => x / (c[0] + c[1] + c[2]))
  for (let c = 0; c < 3; c += 1) assert.ok(Math.abs(hue(a)[c] - hue(b)[c]) < 0.02, `${hue(a)} vs ${hue(b)}`)
  assert.ok(b[0] + b[1] + b[2] > 1.3 * (a[0] + a[1] + a[2]))
})

// ---- B6: size ----
test('sizes spread 1.5-4.5 cm on a log scale; lever off keeps the old range', () => {
  const radii = []
  for (let i = 0; i < 3000; i += 1) {
    const g = createGenome(`r-${i}`)
    radii.push(g.radius)
    const old = createGenome(`r-${i}`, { levers: { radius: false } }).radius
    assert.ok(old >= 0.7 - 1e-9 && old <= 1.3 + 1e-9)
    // Same order: a larger old bubble is still the larger one.
    assert.ok(Math.abs(Math.log(g.radius / 0.6) / Math.log(3) - (old - 0.7) / 0.6) < 1e-9)
  }
  radii.sort((a, b) => a - b)
  assert.ok(radii[Math.floor(radii.length * 0.05)] < 0.85 && radii[Math.floor(radii.length * 0.95)] > 1.25)
})

// B4: film-motion proposals can be disabled independently for comparison.
test('film-motion levers stay finite, vary by seed, and disable cleanly', () => {
  const values = { filmBuoyancy: new Set(), regeneration: new Set(), breathTempo: new Set() }
  for (let i = 0; i < 300; i += 1) {
    const seed = `motion-${i}`
    const g = createGenome(seed)
    assert.ok(Number.isFinite(g.filmBuoyancy) && g.filmBuoyancy >= 0)
    assert.ok(Number.isFinite(g.regeneration) && g.regeneration >= 0 && g.regeneration <= 1)
    assert.ok(Number.isFinite(g.breathTempo) && g.breathTempo > 0)
    for (const key of Object.keys(values)) values[key].add(g[key])
    const off = createGenome(seed, { levers: { buoyancy: false, regeneration: false, shapeMotion: false } })
    assert.equal(off.filmBuoyancy, 0)
    assert.equal(off.regeneration, 0)
    assert.equal(off.breathTempo, 1)
    assert.equal(off.code, g.code)
  }
  for (const [key, seen] of Object.entries(values)) assert.ok(seen.size > 1, key)
})

test('distinct refractive indices sharing four decimals keep their own colour tables', () => {
  const first = filmOptics({ ior: 1.3604166666666666, light: 4 })
  const second = filmOptics({ ior: 1.36045, light: 4 })
  assert.notEqual(first.key, second.key)
  const texture = createFilmLut(first)
  const direct = createFilmLut(second)
  assert.equal(updateFilmLut(texture, second), true)
  assert.deepEqual(texture.image.data, direct.image.data)
  texture.dispose()
  direct.dispose()
})
