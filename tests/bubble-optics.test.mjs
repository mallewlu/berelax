import assert from 'node:assert/strict'
import test from 'node:test'
import {
  FILM_LUT_MAX_NM,
  FILM_OPTICAL_CALIBRATION,
  backSurfaceVisibility,
  filmReflectanceRgb,
  twoSurfaceReflectanceRgb,
} from '../src/bubble/core/filmLut.js'

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

test('a zero-thickness film disappears and all reflectance stays physical', () => {
  assert.deepEqual(filmReflectanceRgb(0, 1), [0, 0, 0])
  for (let thickness = 0; thickness <= FILM_LUT_MAX_NM; thickness += 17) {
    for (const cosI of [0, 0.05, 0.2, 0.5, 0.8, 1]) {
      for (const channel of filmReflectanceRgb(thickness, cosI)) {
        assert.ok(Number.isFinite(channel))
        assert.ok(channel >= 0 && channel <= 1, `${thickness} nm, cos ${cosI}: ${channel}`)
      }
    }
  }
})

test('normal-incidence soap film remains mostly transparent on average', () => {
  const samples = []
  for (let thickness = 4; thickness <= FILM_LUT_MAX_NM; thickness += 8) {
    samples.push(mean(filmReflectanceRgb(thickness, 1)))
  }
  assert.ok(mean(samples) < 0.09, `mean normal reflectance ${mean(samples)}`)
})

test('grazing angles produce the bright soap-film rim', () => {
  const normal = []
  const grazing = []
  for (let thickness = 20; thickness <= FILM_LUT_MAX_NM; thickness += 20) {
    normal.push(mean(filmReflectanceRgb(thickness, 1)))
    grazing.push(mean(filmReflectanceRgb(thickness, 0.08)))
  }
  assert.ok(mean(grazing) > mean(normal) * 4, `${mean(grazing)} vs ${mean(normal)}`)
})

test('thin-film interference creates chromatic, not grey, reflections', () => {
  const chroma = [180, 260, 420, 620, 900].map((thickness) => {
    const rgb = filmReflectanceRgb(thickness, 0.75)
    return Math.max(...rgb) - Math.min(...rgb)
  })
  assert.ok(chroma.some((value) => value > 0.025), chroma.join(', '))
})

test('far surface stays subordinate at the centre and returns toward the rim', () => {
  assert.equal(backSurfaceVisibility(1), FILM_OPTICAL_CALIBRATION.backSurfaceCentre)
  assert.equal(backSurfaceVisibility(0), FILM_OPTICAL_CALIBRATION.backSurfaceRim)
  assert.ok(backSurfaceVisibility(0.2) > backSurfaceVisibility(0.8))
})

test('two film surfaces remain transparent through the centre', () => {
  const centre = []
  for (let thickness = 4; thickness <= FILM_LUT_MAX_NM; thickness += 8) {
    const reflected = twoSurfaceReflectanceRgb(thickness, 1)
    reflected.forEach((channel) => assert.ok(channel >= 0 && channel <= 1))
    centre.push(mean(reflected))
  }
  assert.ok(mean(centre) < 0.14, `mean two-surface centre reflectance ${mean(centre)}`)
})

test('two-surface shell keeps a stronger rim than centre', () => {
  const centre = []
  const rim = []
  for (let thickness = 20; thickness <= FILM_LUT_MAX_NM; thickness += 20) {
    centre.push(mean(twoSurfaceReflectanceRgb(thickness, 1)))
    rim.push(mean(twoSurfaceReflectanceRgb(thickness, 0.08)))
  }
  assert.ok(mean(rim) > mean(centre) * 3.5, `${mean(rim)} vs ${mean(centre)}`)
})
