import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { applyGenomeLook, startFilm, tiltedUp } from '../../bubble/core/applyGenome.js'
import { createBreathMap } from '../../bubble/core/breathMap.js'
import { createFilmLut } from '../../bubble/core/filmLut.js'
import { vortexState } from '../../bubble/core/filmVortices.js'
import { FLOW_HEIGHT, FLOW_WIDTH, createFlowMap } from '../../bubble/core/flowMap.js'
import { appearSeconds, createGenome, firstSeenSeconds, thicknessOnClock } from '../../bubble/core/genome.js'
import { createZoomMaterial } from '../../bubble/core/shader.js'

// Shared look measurement: draws one bubble at fixed conditions on a canvas
// (a page canvas or an OffscreenCanvas in a worker) and turns the picture
// into a descriptor. Used by /dev/olcum and by the bubble stream's worker.
const SIZE = 128
const DISTANCE = 4.45 // as bubbleExperience BASE_DISTANCE
const FILL = 0.85 // the disc spans this share of the square
const DT = 1 / 30
const STEPS = 300 // 10 s of flow before the shot
const LATER = 60 // calibration: the same bubble 2 s later
const AGE_AFTER_SEEN = 10

export const GROUPS = ['renk', 'ton', 'yapı', 'düzen']

export function createLooker({ canvas, steps = STEPS, appear = false }) {
  // ---------- Renderer: one small canvas, one bubble, the core's material ----------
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
  function renderSeed(seed, { force = null, harmony = true, shots = [steps] } = {}) {
    const genome = createGenome(seed, { force, harmony })
    // `appear`: the moment the stream shows it (life-stage lever); else the
    // measurement's fixed age after first sight.
    const start = appear && typeof appearSeconds === 'function' ? appearSeconds(genome) : firstSeenSeconds(genome) + AGE_AFTER_SEEN
    const thickness = thicknessOnClock(genome, start)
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
      const i = Math.floor(Math.random() * m), j = Math.floor(Math.random() * m)
      if (i === j) continue
      descriptors[i].groups.forEach((g, gi) => perGroup[gi].push(euclid(g, descriptors[j].groups[gi])))
    }
    scales = perGroup.map((list) => quantile(list, 0.5) || 1)
  }

  return {
    envReady, renderSeed, describe, distance, groupDistances, setScales,
    get scales() { return scales.slice() },
    set scales(v) { scales = v.slice() },
  }
}
export { SIZE, STEPS, LATER, AGE_AFTER_SEEN }
