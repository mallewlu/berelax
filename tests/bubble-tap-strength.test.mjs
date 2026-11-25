import assert from 'node:assert/strict'
import test from 'node:test'
import { GENTLE, createTapSense, strengthFromPeak } from '../src/bubble/core/tapStrength.js'

test('a firmer tap is a stronger touch, within 0.25..1', () => {
  assert.equal(strengthFromPeak(0), 0.25)
  assert.ok(strengthFromPeak(0.3) < strengthFromPeak(1.5))
  assert.ok(strengthFromPeak(1.5) < strengthFromPeak(5))
  assert.equal(strengthFromPeak(100), 1)
  assert.ok(GENTLE > strengthFromPeak(0.1) && GENTLE < strengthFromPeak(3))
})

test('the spike is measured above the hand tremor just before the tap', () => {
  const sense = createTapSense()
  // 60 Hz motion samples: tremor around 0.15, a tap spike of 2.2 at 1000 ms.
  for (let t = 0; t < 1200; t += 16) sense.add(t, 0.15 + 0.03 * Math.sin(t))
  sense.add(1010, 2.35)
  const peak = sense.peakAround(1000)
  assert.ok(Math.abs(peak - 2.2) < 0.1, `${peak}`)
  // A spike long before the tap does not count.
  assert.ok(sense.peakAround(400) < 0.1)
})

test('no motion data: no measurement (the gentle constant is used)', () => {
  const sense = createTapSense()
  assert.equal(sense.peakAround(1000), null)
  assert.equal(sense.active, false)
})
