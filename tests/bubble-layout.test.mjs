import assert from 'node:assert/strict'
import test from 'node:test'
import { insetsAvoiding } from '../src/bubble/core/layout.js'

test('interface clear of the bubble changes nothing', () => {
  // A wide desktop screen, small labels in the corners.
  const inset = insetsAvoiding([{ left: 26, top: 26, right: 140, bottom: 40 }, { left: 26, top: 760, right: 360, bottom: 860 }], 1440, 900)
  assert.deepEqual(inset, { top: 0, right: 0, bottom: 0, left: 0 })
})

test('a text block over the bubble on a small phone pushes it up', () => {
  // iPhone SE-like visible area with Safari bars; intro block at the bottom.
  const inset = insetsAvoiding([{ left: 22, top: 420, right: 340, bottom: 530 }], 375, 553)
  assert.ok(inset.bottom > 120, JSON.stringify(inset))
  assert.equal(inset.left, 0)
})

test('sideways phone: the block at the bottom-left moves the bubble aside, not down', () => {
  const inset = insetsAvoiding([{ left: 22, top: 230, right: 340, bottom: 350 }], 812, 375)
  assert.ok(inset.left > 300, JSON.stringify(inset))
  assert.equal(inset.bottom, 0)
})

test('moving away from one element never lands the bubble on another', () => {
  // Small phone lab: a button column at the top right, a HUD at the bottom.
  const buttons = { left: 240, top: 14, right: 361, bottom: 166 }
  const hud = { left: 14, top: 495, right: 361, bottom: 541 }
  const width = 375
  const height = 553
  const inset = insetsAvoiding([hud, buttons], width, height)
  const w = width - inset.left - inset.right
  const h = height - inset.top - inset.bottom
  const r = (0.78 * Math.min(w, h)) / 2
  const cx = inset.left + w / 2
  const cy = inset.top + h / 2
  for (const rect of [hud, buttons]) {
    const x = Math.max(rect.left, Math.min(cx, rect.right))
    const y = Math.max(rect.top, Math.min(cy, rect.bottom))
    assert.ok(Math.hypot(x - cx, y - cy) >= r, JSON.stringify({ inset, rect }))
  }
  assert.ok(r > 100, 'still a good-sized bubble')
})
