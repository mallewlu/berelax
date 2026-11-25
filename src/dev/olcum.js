import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { applyGenomeLook, startFilm, tiltedUp } from '../bubble/core/applyGenome.js'
import { createBreathMap } from '../bubble/core/breathMap.js'
import { createFilmLut } from '../bubble/core/filmLut.js'
import { vortexState } from '../bubble/core/filmVortices.js'
import { FLOW_HEIGHT, FLOW_WIDTH, createFlowMap } from '../bubble/core/flowMap.js'
import { GENE_LEVELS, createGenome, firstSeenSeconds, thicknessOnClock } from '../bubble/core/genome.js'
import { createZoomMaterial } from '../bubble/core/shader.js'

// berelax.space/dev/olcum — image-based bubble diversity (Lu's plan A1, A2).
// Every bubble is drawn the same way (same camera, identity pose, same flow
// time, thickness held at firstSeen + 10 s), read back as pixels and turned
// into a descriptor (CIELab colour, hue, structure, composition). "Looks the
// same" is calibrated from one bubble against itself 2 s later (τ = p90).

const SIZE = 128
const DISTANCE = 4.45 // as bubbleExperience BASE_DISTANCE
const FILL = 0.85 // the disc spans this share of the square
const DT = 1 / 30
const STEPS = 300 // 10 s of flow before the shot
const LATER = 60 // calibration: the same bubble 2 s later
const AGE_AFTER_SEEN = 10

// ---------- Renderer: one small canvas, one bubble, the core's material ----------
const canvas = document.createElement('canvas')
canvas.width = canvas.height = SIZE
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
renderer.setPixelRatio(1)
renderer.setSize(SIZE, SIZE, false)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
renderer.setClearColor(0x080808, 1)
const gl = renderer.getContext()

const halfFov = Math.atan(Math.tan(Math.asin(1 / DISTANCE)) / FILL)
const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * halfFov), 1, 0.01, 50)
camera.position.set(0, 0, DISTANCE)
camera.lookAt(0, 0, 0)
camera.updateMatrixWorld()
const viewSize = 2 * (DISTANCE - 1) * Math.tan(halfFov)
const SEGMENTS = [256, 192] // the live engine's sphere
const geometry = new THREE.SphereGeometry(1, ...SEGMENTS)
const material = createZoomMaterial(null, createFilmLut())
const mesh = new THREE.Mesh(geometry, material)
const scene = new THREE.Scene()
scene.add(mesh)
const uniforms = material.uniforms
const flowMap = createFlowMap(renderer, FLOW_WIDTH, FLOW_HEIGHT)
const breathMap = createBreathMap(renderer, geometry, SEGMENTS[0] + 1)
const up = new THREE.Vector3()

const envReady = new Promise((resolve, reject) => {
  new HDRLoader().load('/bubble/env/ufuk-512.hdr', (texture) => {
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
    uniforms.uEnv.value = texture
    resolve()
  }, undefined, reject)
})

function shoot(time) {
  uniforms.uTime.value = time
  uniforms.uFlow.value = flowMap.texture
  uniforms.uCameraPos.value.copy(camera.position)
  uniforms.uViewSize.value = viewSize
  uniforms.uEnvRotation.value.identity()
  uniforms.uSquash.value.w = 0
  if (uniforms.uBreath.value > 0) breathMap.update(uniforms)
  else uniforms.uBreathBaked.value = false
  renderer.setRenderTarget(null)
  renderer.render(scene, camera)
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  // WebGL rows run bottom-up: flip so row 0 is the top of the picture.
  const flipped = new Uint8Array(pixels.length)
  const row = SIZE * 4
  for (let y = 0; y < SIZE; y++) flipped.set(pixels.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), y * row)
  return flipped
}

// Draws a seed at fixed conditions; `shots` lists the flow step counts at
// which a picture is taken (ascending). Returns { genome, images: [Uint8Array] }.
function renderSeed(seed, { force = null, harmony = true, shots = [STEPS] } = {}) {
  const genome = createGenome(seed, { force, harmony })
  const thickness = thicknessOnClock(genome, firstSeenSeconds(genome) + AGE_AFTER_SEEN)
  applyGenomeLook(uniforms, genome)
  mesh.quaternion.identity()
  mesh.scale.setScalar(1)
  tiltedUp(genome, up)
  startFilm(flowMap, genome, thickness, up)
  const images = []
  let t = 0
  let done = 0
  for (const target of shots) {
    for (; done < target; done++) {
      flowMap.setVortices(vortexState(genome, t))
      flowMap.step(DT, t, 1) // thickness held
      t += DT
    }
    images.push(shoot(t))
  }
  return { genome, images }
}

// ---------- Descriptor ----------
const R = (FILL * SIZE) / 2
const C = SIZE / 2
const INNER = 0.92 * R // keep off the rim
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const LIN = Float64Array.from({ length: 256 }, (_, i) => toLinear(i / 255))
const fLab = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
function lab(r, g, b) {
  const R_ = LIN[r], G_ = LIN[g], B_ = LIN[b]
  const x = (0.4124 * R_ + 0.3576 * G_ + 0.1805 * B_) / 0.95047
  const y = 0.2126 * R_ + 0.7152 * G_ + 0.0722 * B_
  const z = (0.0193 * R_ + 0.1192 * G_ + 0.9505 * B_) / 1.08883
  const fx = fLab(x), fy = fLab(y), fz = fLab(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

// FFT spectral slope / fine-energy share of a 64×64 crop (after imageMeasures.js, archive).
const NF = 64
function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(angle * k), s = Math.sin(angle * k)
        const a = i + k, b = a + len / 2
        const tr = re[b] * c - im[b] * s
        const ti = re[b] * s + im[b] * c
        re[b] = re[a] - tr; im[b] = im[a] - ti
        re[a] += tr; im[a] += ti
      }
    }
  }
}
function spectrum(Lmap) {
  const re = new Float64Array(NF * NF)
  const im = new Float64Array(NF * NF)
  const x0 = C - NF / 2
  let mean = 0
  for (let y = 0; y < NF; y++) for (let x = 0; x < NF; x++) mean += Lmap[(x0 + y) * SIZE + x0 + x]
  mean /= NF * NF
  for (let y = 0; y < NF; y++) {
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * y) / (NF - 1))
    for (let x = 0; x < NF; x++) {
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / (NF - 1))
      re[y * NF + x] = (Lmap[(x0 + y) * SIZE + x0 + x] - mean) * wx * wy
    }
  }
  const rr = new Float64Array(NF), ri = new Float64Array(NF)
  for (let y = 0; y < NF; y++) {
    rr.set(re.subarray(y * NF, y * NF + NF)); ri.set(im.subarray(y * NF, y * NF + NF))
    fft(rr, ri)
    re.set(rr, y * NF); im.set(ri, y * NF)
  }
  for (let x = 0; x < NF; x++) {
    for (let y = 0; y < NF; y++) { rr[y] = re[y * NF + x]; ri[y] = im[y * NF + x] }
    fft(rr, ri)
    for (let y = 0; y < NF; y++) { re[y * NF + x] = rr[y]; im[y * NF + x] = ri[y] }
  }
  const sum = new Float64Array(NF / 2), count = new Float64Array(NF / 2)
  for (let y = 0; y < NF; y++) {
    const fy = y < NF / 2 ? y : y - NF
    for (let x = 0; x < NF; x++) {
      const fx = x < NF / 2 ? x : x - NF
      const f = Math.round(Math.hypot(fx, fy))
      if (f < 1 || f >= NF / 2) continue
      sum[f] += Math.hypot(re[y * NF + x], im[y * NF + x]); count[f] += 1
    }
  }
  const amp = Array.from(sum, (s, f) => (count[f] ? s / count[f] : 0))
  let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0
  for (let f = 2; f <= 24; f++) {
    if (amp[f] <= 0) continue
    const lx = Math.log(f), ly = Math.log(amp[f])
    sx += lx; sy += ly; sxx += lx * lx; sxy += lx * ly; n++
  }
  const slope = n > 2 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0
  let fine = 0, all = 0
  for (let f = 2; f < NF / 2; f++) {
    const p = amp[f] * amp[f] * count[f]
    all += p
    if (f >= 12) fine += p
  }
  return { alpha: Number.isFinite(slope) ? -slope : 0, grain: all > 0 ? fine / all : 0 }
}

const HUE_BINS = 12
const ORIENT_BINS = 8
const BANDS = 4
// Groups of the descriptor; each is weighed by its own spread over the population.
export const GROUPS = ['renk', 'ton', 'yapı', 'düzen']
function describe(pixels) {
  const n = SIZE * SIZE
  const Lmap = new Float32Array(n)
  const inside = new Uint8Array(n)
  let count = 0, sL = 0, sL2 = 0, sC = 0, sa = 0, sb = 0
  const hue = new Float64Array(HUE_BINS)
  const bandL = new Float64Array(BANDS), bandC = new Float64Array(BANDS), bandN = new Float64Array(BANDS)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const p = y * SIZE + x
      const [L, a, b] = lab(pixels[p * 4], pixels[p * 4 + 1], pixels[p * 4 + 2])
      Lmap[p] = L
      const dx = x + 0.5 - C, dy = y + 0.5 - C
      if (dx * dx + dy * dy > INNER * INNER) continue
      inside[p] = 1
      const chroma = Math.hypot(a, b)
      count++; sL += L; sL2 += L * L; sC += chroma; sa += a; sb += b
      const h = (Math.atan2(b, a) / (2 * Math.PI) + 1) % 1
      hue[Math.min(HUE_BINS - 1, Math.floor(h * HUE_BINS))] += chroma
      const band = Math.min(BANDS - 1, Math.floor(((dy + INNER) / (2 * INNER)) * BANDS))
      bandL[band] += L; bandC[band] += chroma; bandN[band] += 1
    }
  }
  const Lm = sL / count
  const Ls = Math.sqrt(Math.max(0, sL2 / count - Lm * Lm))
  // Gradients (Sobel on L) inside the disc, one pixel in from its edge.
  const orient = new Float64Array(ORIENT_BINS)
  let energy = 0, gn = 0
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const p = y * SIZE + x
      if (!inside[p] || !inside[p - 1] || !inside[p + 1] || !inside[p - SIZE] || !inside[p + SIZE]) continue
      const gx = Lmap[p - SIZE + 1] + 2 * Lmap[p + 1] + Lmap[p + SIZE + 1] - Lmap[p - SIZE - 1] - 2 * Lmap[p - 1] - Lmap[p + SIZE - 1]
      const gy = Lmap[p + SIZE - 1] + 2 * Lmap[p + SIZE] + Lmap[p + SIZE + 1] - Lmap[p - SIZE - 1] - 2 * Lmap[p - SIZE] - Lmap[p - SIZE + 1]
      const mag = Math.hypot(gx, gy)
      energy += mag; gn++
      const o = ((Math.atan2(gy, gx) + Math.PI) % Math.PI) / Math.PI
      orient[Math.min(ORIENT_BINS - 1, Math.floor(o * ORIENT_BINS))] += mag
    }
  }
  const orientSum = orient.reduce((s, v) => s + v, 0) || 1
  const spec = spectrum(Lmap)
  const meanEnergy = energy / Math.max(1, gn)
  return {
    raw: { Lmean: Lm, Lstd: Ls, chroma: sC / count, a: sa / count, b: sb / count, energy: meanEnergy, alpha: spec.alpha, grain: spec.grain },
    groups: [
      [Lm / 100, Ls / 50, sC / count / 40, sa / count / 40, sb / count / 40],
      Array.from(hue, (v) => v / count / 20),
      [...Array.from(orient, (v) => v / orientSum), Math.log1p(meanEnergy) / 3, spec.alpha / 3, spec.grain],
      [...Array.from(bandL, (v, i) => v / bandN[i] / 100), ...Array.from(bandC, (v, i) => v / bandN[i] / 40)],
    ],
  }
}

const euclid = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0))
// Group scales: median group distance between random bubbles (set by calibrate()).
let scales = [1, 1, 1, 1]
function groupDistances(a, b) {
  return a.groups.map((g, i) => euclid(g, b.groups[i]) / scales[i])
}
// Root mean square of the group distances: each group weighs the same, and
// two random bubbles sit about 1 apart.
function distance(a, b) {
  const d = groupDistances(a, b)
  return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length)
}

const quantile = (values, q) => {
  const s = values.slice().sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]
}
function setScales(descriptors) {
  const perGroup = GROUPS.map(() => [])
  const m = descriptors.length
  for (let k = 0; k < 4000; k++) {
    const i = Math.floor(rng() * m), j = Math.floor(rng() * m)
    if (i === j) continue
    descriptors[i].groups.forEach((g, gi) => perGroup[gi].push(euclid(g, descriptors[j].groups[gi])))
  }
  scales = perGroup.map((list) => quantile(list, 0.5) || 1)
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
  state.scales = scales.slice()
  const result = {
    n,
    renderMsPerBubble: +renderMs.toFixed(1),
    renderNote: `${STEPS} akış adımı + 2 çekim (${LATER} adım arayla) + tanımlayıcı, ${SIZE}px, canlı ayrıntı yolu`,
    tau: +tau.toFixed(3),
    selfDistance: { p50: +quantile(self, 0.5).toFixed(3), p90: +tau.toFixed(3), max: +Math.max(...self).toFixed(3) },
    randomPairDistance: { p01: +quantile(random, 0.01).toFixed(3), p05: +quantile(random, 0.05).toFixed(3), p50: +quantile(random, 0.5).toFixed(3) },
    groupScales: Object.fromEntries(GROUPS.map((g, i) => [g, +scales[i].toFixed(4)])),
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
  get scales() { return scales.slice() },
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
