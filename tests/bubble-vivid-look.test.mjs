import assert from 'node:assert/strict'
import test from 'node:test'
import { FILM_LUT_MAX_NM, FILM_OPTICAL_CALIBRATION, filmReflectanceRgb } from '../src/bubble/core/filmLut.js'

// The vivid/clear choice is made on smooth film thickness, not on chroma.
// These tests lock in that choice: no grey stripes inside the colourful
// orders, transparent look only for near-grey film.

const { colourFromNm, greyFromNm, clearSaturation, clearGain, vividEnvironmentIntensity } = FILM_OPTICAL_CALIBRATION

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
const chroma = (rgb) => Math.max(...rgb) - Math.min(...rgb)

// GLSL smoothstep, mirrored in JS.
function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

// Same expression as the fragment shader's `vivid` weight (with uVivid = 1).
const vividWeight = (nm) =>
  smoothstep(colourFromNm[0], colourFromNm[1], nm) * (1 - smoothstep(greyFromNm[0], greyFromNm[1], nm))

test('vivid/clear thickness ranges are ordered and the clear look is a sane tint', () => {
  assert.ok(colourFromNm[0] > 0)
  assert.ok(colourFromNm[0] < colourFromNm[1], `colourFromNm ${colourFromNm}`)
  assert.ok(colourFromNm[1] < greyFromNm[0], `colour ${colourFromNm} overlaps grey ${greyFromNm}`)
  assert.ok(greyFromNm[0] < greyFromNm[1], `greyFromNm ${greyFromNm}`)
  assert.ok(greyFromNm[1] <= FILM_LUT_MAX_NM, `greyFromNm ${greyFromNm} beyond LUT ${FILM_LUT_MAX_NM}`)
  for (const [name, gain] of Object.entries({ clearGain, vividEnvironmentIntensity })) {
    assert.ok(gain > 0 && gain <= 1, `${name} ${gain}`)
  }
  assert.ok(clearSaturation >= 1, `clearSaturation ${clearSaturation}`)
})

test('colourful orders are drawn fully vivid with no dips (grey-stripe regression)', () => {
  for (let nm = 150; nm <= 650; nm += 5) {
    assert.ok(vividWeight(nm) > 0.999, `${nm} nm vivid ${vividWeight(nm)}`)
  }
})

test('near-grey film (thin silver/black and pale high orders) is drawn clear', () => {
  for (let nm = 4; nm <= 90; nm += 2) {
    assert.ok(vividWeight(nm) < 1e-6, `${nm} nm vivid ${vividWeight(nm)}`)
  }
  for (let nm = 820; nm <= FILM_LUT_MAX_NM; nm += 10) {
    assert.ok(vividWeight(nm) < 1e-6, `${nm} nm vivid ${vividWeight(nm)}`)
  }
  // Transitions are monotonic, so no region flickers between the two looks.
  for (let nm = colourFromNm[0]; nm < colourFromNm[1]; nm += 1) {
    assert.ok(vividWeight(nm + 1) >= vividWeight(nm))
  }
  for (let nm = greyFromNm[0]; nm < greyFromNm[1]; nm += 1) {
    assert.ok(vividWeight(nm + 1) <= vividWeight(nm))
  }
})

test('film physics justifies the cut: colourful orders are far more chromatic than high orders', () => {
  const colourful = []
  const pale = []
  for (let nm = 150; nm <= 650; nm += 5) colourful.push(chroma(filmReflectanceRgb(nm, 1)))
  for (let nm = 1000; nm <= FILM_LUT_MAX_NM; nm += 5) pale.push(chroma(filmReflectanceRgb(nm, 1)))
  assert.ok(mean(colourful) > mean(pale) * 4, `colourful ${mean(colourful)} vs pale ${mean(pale)}`)
})

test('the fragment shader is built from the calibration and no longer gates on chroma', async () => {
  const { zoomFragmentShader: source } = await import('../src/bubble/core/shader.js')
  assert.equal(typeof source, 'string')
  const define = (name) => {
    const match = source.match(new RegExp(`#define ${name} (.+)`))
    assert.ok(match, `missing #define ${name}`)
    return match[1].trim()
  }
  const vec2 = (text) => {
    const match = text.match(/^vec2\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/)
    assert.ok(match, `not a vec2: ${text}`)
    return [Number(match[1]), Number(match[2])]
  }
  assert.deepEqual(vec2(define('COLOUR_FROM_NM')), [...colourFromNm])
  assert.deepEqual(vec2(define('GREY_FROM_NM')), [...greyFromNm])
  assert.equal(Number(define('CLEAR_SATURATION')), clearSaturation)
  assert.equal(Number(define('CLEAR_GAIN')), clearGain)
  assert.ok(!/GREY_CHROMA|COLOUR_CHROMA/.test(source), 'shader still references chroma thresholds')
})
