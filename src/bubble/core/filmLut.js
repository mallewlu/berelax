import * as THREE from 'three'

// Thin-film reflectance table: thickness (0..MAX nm) x cos(incidence) -> RGB.
// Same physics as the shader used to evaluate per pixel (two-interface Airy
// reflectance, unpolarised Fresnel, 16 spectral samples), baked once at load
// so phones read one texel instead of looping over wavelengths.

export const FILM_LUT_MAX_NM = 2400
const WIDTH = 768 // ~3 nm per texel: high orders still resolved
const HEIGHT = 48
export const FILM_IOR = 1.333
const SAMPLES = 16

// Optical calibration for a two-sided soap-film shell. The far surface is
// visible through the near film, but loses contrast around the centre where
// broad environment reflections otherwise read as an opaque glass sphere.
// It becomes stronger toward grazing angles, preserving the characteristic
// bright rim. Keep these values shared with shader.js and the optics tests.
export const FILM_OPTICAL_CALIBRATION = Object.freeze({
  environmentIntensity: 1.8,
  environmentFloor: 0.03,
  environmentRimFloor: 0.18,
  backSurfaceCentre: 0.55,
  backSurfaceRim: 0.84,
  // Colourful film keeps the earlier vivid look (environment 1.0, ground
  // fill 0.16, full back surface, premultiplied light). Only near-grey film
  // takes the transparent look above: the silver/black first order below
  // ~120 nm and the pale higher orders above ~750 nm. Judged by thickness,
  // not by chroma: chroma dips at every hue change inside the colourful
  // orders, which drew dark grey stripes between the colours.
  vividEnvironmentIntensity: 1.0,
  vividFloor: 0.16,
  colourFromNm: [90, 140],
  greyFromNm: [680, 820],
  // The transparent look keeps the film's faint hue instead of a grey veil:
  // colour spread around its own grey is multiplied, light is lowered.
  clearSaturation: 3.0,
  clearGain: 0.6,
})

function lobe(x, centre, width) {
  const t = (x - centre) / width
  return Math.exp(-t * t)
}

function weight(l) {
  return [lobe(l, 600, 42) + 0.32 * lobe(l, 445, 22), lobe(l, 550, 44), lobe(l, 455, 30)]
}

const WAVELENGTHS = Array.from({ length: SAMPLES }, (_, i) => 400 + (i * 300) / (SAMPLES - 1))
const WEIGHTS = WAVELENGTHS.map(weight)
const LUMA = [0.2126, 0.7152, 0.0722]

// ---- The light the bubble is seen in (B1) ----
// Interference colour is the film's spectral reflectance weighted by the
// light's spectrum: a warm lamp and a blue northern sky give the same film
// different colours. Nothing else is added (no scene, no tint of the sky
// image): only the 16 spectral samples are reweighted. Lights are Planck
// black bodies (warm lamp to open shade) plus the blue hour, when the sky's
// light has crossed so much ozone that its Chappuis band (~600 nm) is
// absorbed. The reference (level 6, ~5500 K) is close to the equal-energy
// light the film was calibrated with.
export const ILLUMINANTS = Object.freeze([
  { name: 'mum ışığı', kelvin: 2700 },
  { name: 'altın saat', kelvin: 3000 },
  { name: 'sıcak lamba', kelvin: 3400 },
  { name: 'alçak güneş', kelvin: 3900 },
  { name: 'ikindi güneşi', kelvin: 4500 },
  { name: 'öğle güneşi', kelvin: 5000 },
  { name: 'gün ışığı', kelvin: 5500 },
  { name: 'açık gök', kelvin: 6000 },
  { name: 'serin gün', kelvin: 6500 },
  { name: 'bulutlu', kelvin: 7200 },
  { name: 'gölge', kelvin: 8000 },
  { name: 'kuzey göğü', kelvin: 9000 },
  { name: 'mavi saat', kelvin: 12000, ozone: 0.9 },
])
// The eye adapts to the light only partly (CIECAM02 degree of adaptation,
// ~0.6-0.9 in bright surrounds): warm light stays a little warm. Brightness
// is always kept: a white film reflects as much light under every lamp.
export const ILLUMINANT_ADAPTATION = 0.7

function planck(nm, kelvin) {
  const m = nm * 1e-9
  return 1 / (m ** 5 * (Math.exp(1.4388e-2 / (m * kelvin)) - 1))
}

export function illuminantSpectrum(light) {
  if (light === null || light === undefined) return WAVELENGTHS.map(() => 1)
  const { kelvin, ozone = 0 } = ILLUMINANTS[light]
  const raw = WAVELENGTHS.map((nm) => planck(nm, kelvin) * Math.exp(-ozone * lobe(nm, 600, 55)))
  const mean = raw.reduce((sum, x) => sum + x, 0) / raw.length
  return raw.map((x) => x / mean)
}

// Everything the film's colour depends on besides thickness and angle: the
// liquid's refractive index (B3) and the light (B1). Cached by key.
const opticsCache = new Map()
export function filmOptics({ ior = FILM_IOR, light = null, adaptation = ILLUMINANT_ADAPTATION } = {}) {
  // A rounded index can alias two physically distinct films. The first film
  // viewed would then determine both LUTs, making a seed order-dependent.
  const key = `${ior}|${light}|${adaptation}`
  if (opticsCache.has(key)) return opticsCache.get(key)
  const spectrum = illuminantSpectrum(light)
  const weights = WEIGHTS.map((w, i) => w.map((x) => x * spectrum[i]))
  // White under this light, relative to the equal-energy reference, at equal
  // luminance; the adapted eye sees it closer to neutral.
  const white = [0, 1, 2].map((c) => weights.reduce((sum, w) => sum + w[c], 0) / WEIGHTS.reduce((sum, w) => sum + w[c], 0))
  const luma = white.reduce((sum, x, c) => sum + x * LUMA[c], 0)
  const seen = white.map((x) => adaptation + (1 - adaptation) * (x / luma))
  const gain = [0, 1, 2].map((c) => seen[c] / weights.reduce((sum, w) => sum + w[c], 0))
  const optics = Object.freeze({ key, ior, light, weights: weights.map((w) => w.map((x, c) => x * gain[c])) })
  if (opticsCache.size > 32) opticsCache.clear()
  opticsCache.set(key, optics)
  return optics
}
export const DEFAULT_OPTICS = filmOptics()

// A genome's optics (genome.js: light, filmIor); older genomes get the default.
export function genomeOptics(genome) {
  return filmOptics({ ior: genome?.filmIor ?? FILM_IOR, light: genome?.light ?? null })
}

function interface_(cosI, ior) {
  const sinT2 = (1 - cosI * cosI) / (ior * ior)
  const cosT = Math.sqrt(Math.max(0, 1 - sinT2))
  const rs = (cosI - ior * cosT) / (cosI + ior * cosT)
  const rp = (ior * cosI - cosT) / (ior * cosI + cosT)
  const interfaceR = Math.min(0.98, Math.max(0.02, 0.5 * (rs * rs + rp * rp)))
  return { cosT, airy: (4 * interfaceR) / ((1 - interfaceR) * (1 - interfaceR)) }
}

// Airy reflectance of one soap film (air → liquid → air), integrated into
// linear RGB. Kept pure and exported so the LUT and its physical invariants
// are tested from the same implementation.
export function filmReflectanceRgb(thicknessNm, cosIncidence, optics = DEFAULT_OPTICS) {
  const thickness = Math.max(0, Number(thicknessNm) || 0)
  const cosI = Math.max(1e-4, Math.min(1, Number(cosIncidence) || 0))
  const { cosT, airy } = interface_(cosI, optics.ior)
  const rgb = [0, 0, 0]
  for (let i = 0; i < SAMPLES; i += 1) {
    const phase = Math.sin((2 * Math.PI * optics.ior * thickness * cosT) / WAVELENGTHS[i]) ** 2
    const reflectance = (airy * phase) / (1 + airy * phase)
    rgb[0] += optics.weights[i][0] * reflectance
    rgb[1] += optics.weights[i][1] * reflectance
    rgb[2] += optics.weights[i][2] * reflectance
  }
  return rgb
}

export function backSurfaceVisibility(cosIncidence) {
  const cosI = Math.max(0, Math.min(1, Number(cosIncidence) || 0))
  const grazing = 1 - cosI
  return (
    FILM_OPTICAL_CALIBRATION.backSurfaceCentre +
    (FILM_OPTICAL_CALIBRATION.backSurfaceRim - FILM_OPTICAL_CALIBRATION.backSurfaceCentre) * grazing * grazing
  )
}

// Premultiplied "over" composition used by the double-sided transparent
// material: far-film reflectance is attenuated by the near film.
export function twoSurfaceReflectanceRgb(thicknessNm, cosIncidence) {
  const front = filmReflectanceRgb(thicknessNm, cosIncidence)
  const backVisibility = backSurfaceVisibility(cosIncidence)
  return front.map((channel) => {
    const back = channel * backVisibility
    return channel + back * (1 - channel)
  })
}

// The table for given optics. Per row (one angle) the phase grows linearly
// with thickness, so each wavelength's phase is stepped by a rotation
// instead of a sine per texel: the same values, a few times faster, so a new
// bubble's own table costs about a millisecond.
function fillFilmLut(data, optics) {
  const cos = new Float64Array(SAMPLES)
  const sin = new Float64Array(SAMPLES)
  const stepCos = new Float64Array(SAMPLES)
  const stepSin = new Float64Array(SAMPLES)
  const w = optics.weights
  const toHalf = THREE.DataUtils.toHalfFloat
  const one = toHalf(1)
  const dx = FILM_LUT_MAX_NM / (WIDTH - 1)
  for (let y = 0; y < HEIGHT; y += 1) {
    const cosI = Math.max(1e-4, y / (HEIGHT - 1))
    const { cosT, airy } = interface_(cosI, optics.ior)
    for (let i = 0; i < SAMPLES; i += 1) {
      const k = (2 * Math.PI * optics.ior * cosT) / WAVELENGTHS[i]
      cos[i] = 1
      sin[i] = 0
      stepCos[i] = Math.cos(k * dx)
      stepSin[i] = Math.sin(k * dx)
    }
    for (let x = 0; x < WIDTH; x += 1) {
      let r = 0
      let g = 0
      let b = 0
      for (let i = 0; i < SAMPLES; i += 1) {
        const s = sin[i]
        const phase = airy * s * s
        const reflectance = phase / (1 + phase)
        r += w[i][0] * reflectance
        g += w[i][1] * reflectance
        b += w[i][2] * reflectance
        const c = cos[i]
        cos[i] = c * stepCos[i] - s * stepSin[i]
        sin[i] = s * stepCos[i] + c * stepSin[i]
      }
      const o = (y * WIDTH + x) * 4
      data[o] = toHalf(r)
      data[o + 1] = toHalf(g)
      data[o + 2] = toHalf(b)
      data[o + 3] = one
    }
  }
}

export function createFilmLut(optics = DEFAULT_OPTICS) {
  const data = new Uint16Array(WIDTH * HEIGHT * 4)
  fillFilmLut(data, optics)
  const texture = new THREE.DataTexture(data, WIDTH, HEIGHT, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.userData.opticsKey = optics.key
  texture.needsUpdate = true
  return texture
}

// Rewrites a table in place for a new bubble's optics (nothing to do when
// they are the same as the last bubble's).
export function updateFilmLut(texture, optics = DEFAULT_OPTICS) {
  if (!texture?.image?.data || texture.userData.opticsKey === optics.key) return false
  fillFilmLut(texture.image.data, optics)
  texture.userData.opticsKey = optics.key
  texture.needsUpdate = true
  return true
}
