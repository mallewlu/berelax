import assert from 'node:assert/strict'
import test from 'node:test'
import { ruptureDurationSeconds, weakestFilmPoint } from '../src/bubble/core/ruptureOrigin.js'

const film = (width, height, nm = 500) => {
  const values = new Float32Array(width * height * 4)
  for (let i = 0; i < width * height; i++) values[i * 4] = nm
  return values
}

const setNm = (values, width, x, y, nm) => {
  values[(y * width + ((x % width) + width) % width) * 4] = nm
}

test('rupture starts in the thinnest coherent film region', () => {
  const width = 16
  const height = 8
  const values = film(width, height)
  for (let y = 3; y <= 5; y++) for (let x = 5; x <= 7; x++) setNm(values, width, x, y, 40)
  const weak = weakestFilmPoint(values, width, height, 1)
  assert.ok(weak.texel[0] >= 5 && weak.texel[0] <= 7, weak.texel)
  assert.ok(weak.texel[1] >= 3 && weak.texel[1] <= 5, weak.texel)
  assert.ok(weak.thicknessNm < 100, weak.thicknessNm)
  assert.ok(Math.abs(Math.hypot(...weak.direction) - 1) < 1e-12)
})

test('the weakness search respects the longitude seam', () => {
  const width = 16
  const height = 8
  const values = film(width, height)
  for (const x of [15, 0, 1]) for (let y = 3; y <= 5; y++) setNm(values, width, x, y, 30)
  const weak = weakestFilmPoint(values, width, height, 1)
  assert.ok(weak.texel[0] === 0 || weak.texel[0] === 15 || weak.texel[0] === 1, weak.texel)
})

test('isolated bad texels do not outrank a genuinely thin region', () => {
  const width = 16
  const height = 8
  const values = film(width, height)
  setNm(values, width, 2, 2, 0)
  for (let y = 3; y <= 5; y++) for (let x = 9; x <= 11; x++) setNm(values, width, x, y, 80)
  const weak = weakestFilmPoint(values, width, height, 1)
  assert.ok(weak.texel[0] >= 9 && weak.texel[0] <= 11, weak.texel)
})

test('Taylor-Culick scaling: a larger or thicker bubble retracts more slowly', () => {
  const reference = ruptureDurationSeconds(1, 400)
  assert.ok(Math.abs(reference - 0.07) < 1e-12)
  assert.ok(ruptureDurationSeconds(1, 800) > reference)
  assert.ok(ruptureDurationSeconds(1.2, 400) > reference)
  assert.ok(ruptureDurationSeconds(0.7, 80) >= 0.045)
  assert.ok(ruptureDurationSeconds(1.3, 2000) <= 0.13)
})
