import assert from 'node:assert/strict'
import test from 'node:test'
import { IMPULSE_REACH, MAX_BLOBS, createFilmFlow } from '../src/bubble/core/filmFlow.js'
import { createModalTouch } from '../src/bubble/core/modalTouch.js'

const slots = () =>
  Array.from({ length: MAX_BLOBS }, () => {
    const v = { x: 0, y: 0, z: 0, w: 0 }
    v.set = (x, y, z, w) => Object.assign(v, { x, y, z, w })
    return v
  })

test('film momentum carries the requested distance, then dies out within ~2 s', () => {
  const film = createFilmFlow()
  const blob = film.impulse([0, 0, 1], [1, 0, 0], 0.1, 0.1)
  const speed0 = Math.hypot(...blob.u)
  assert.ok(Math.abs(speed0 * IMPULSE_REACH - 0.1) < 1e-6)
  for (let i = 0; i < 150; i += 1) film.update(1 / 60)
  assert.equal(film.blobs.length, 0, 'gone after 2.5 s')
})

test('momentum stays tangent to the sphere while it glides', () => {
  const film = createFilmFlow()
  const blob = film.impulse([0, 0, 1], [1, 0.2, 0], 0.2, 0.1)
  for (let i = 0; i < 30; i += 1) {
    film.update(1 / 60)
    const radial = blob.u[0] * blob.c[0] + blob.u[1] * blob.c[1] + blob.u[2] * blob.c[2]
    assert.ok(Math.abs(radial) < 1e-9)
    assert.ok(Math.abs(Math.hypot(...blob.c) - 1) < 1e-9)
  }
})

test('a press keeps a weak outflow while held and fades after release', () => {
  const film = createFilmFlow()
  const source = film.press([0, 1, 0], 0.1, 1)
  const s0 = source.s
  for (let i = 0; i < 120; i += 1) film.update(1 / 60)
  assert.ok(source.held && source.s < s0 && source.s > 0)
  film.release(source)
  for (let i = 0; i < 120; i += 1) film.update(1 / 60)
  assert.ok(!film.blobs.includes(source))
})

test('presses differ from one another', () => {
  const film = createFilmFlow()
  const radii = new Set()
  for (let i = 0; i < 6; i += 1) radii.add(film.press([0, 0, 1], 0.1, 1).r0.toFixed(4))
  assert.ok(radii.size >= 5)
})

test('a long scribble never overflows the uniform buffer and stays finite', () => {
  const film = createFilmFlow()
  for (let i = 0; i < 500; i += 1) {
    film.impulse([Math.sin(i), Math.cos(i), 0.5], [1, 0, 0], 0.05, 0.1)
    film.update(1 / 120)
    assert.ok(film.blobs.length <= MAX_BLOBS)
  }
  film.update(Number.NaN)
  film.update(-1)
  const a = slots()
  const b = slots()
  const count = film.write(a, b)
  assert.ok(count <= MAX_BLOBS)
  for (const v of [...a, ...b]) assert.ok([v.x, v.y, v.z, v.w].every(Number.isFinite))
})

test('a resting finger keeps the dent; it rings back only after lifting', () => {
  const modal = createModalTouch()
  const slot = modal.touch([0, 0, 1], 0.7, true)
  const dent = modal.displacementAtPole(slot)
  for (let i = 0; i < 60; i += 1) modal.update(1 / 60)
  assert.ok(Math.abs(modal.displacementAtPole(slot) - dent) < 1e-6, 'still pressed after 1 s')
  modal.moveTo(slot, [0, 1, 0])
  assert.deepEqual(slot.axis, [0, 1, 0])
  modal.release(slot)
  for (let i = 0; i < 30; i += 1) modal.update(1 / 60)
  assert.ok(Math.abs(modal.displacementAtPole(slot)) < Math.abs(dent) * 0.05, 'recovered within 0.5 s')
})

test('a grabbing finger carries the film at its speed and stops when it stops', () => {
  const film = createFilmFlow()
  const grab = film.grab([0, 0, 1], 0.1)
  film.drive(grab, [0, 0, 1], [2, 0, 0])
  for (let i = 0; i < 6; i += 1) film.update(1 / 120)
  assert.ok(Math.abs(grab.u[0] - 2) < 0.6, `follows within ~50 ms: ${grab.u[0]}`)
  for (let i = 0; i < 60; i += 1) film.update(1 / 120)
  assert.ok(Math.hypot(...grab.u) < 0.05, 'finger rests, film rests')
  film.drive(grab, [0, 0, 1], [50, 0, 0])
  for (let i = 0; i < 20; i += 1) film.update(1 / 240)
  assert.ok(Math.hypot(...grab.u) <= 6 + 1e-9, 'speed capped')
  film.release(grab)
  for (let i = 0; i < 200; i += 1) film.update(1 / 60)
  assert.ok(!film.blobs.includes(grab), 'released momentum dies out')
})

test('vortices: none for ordinary bubbles, one eye or a co-rotating twin for rare ones', async () => {
  const { vortexState } = await import('../src/bubble/core/filmVortices.js')
  const base = { vortexRadius: 0.25, vortexSpin: 2, vortexLatitude: 0.2, vortexLongitude: 1 }
  assert.deepEqual(vortexState({ ...base, vortices: 0 }, 5), [])
  const eye = vortexState({ ...base, vortices: 1 }, 5)
  assert.equal(eye.length, 1)
  const twin = vortexState({ ...base, vortices: 2 }, 5)
  assert.equal(twin.length, 2)
  assert.equal(Math.sign(twin[0].spin), Math.sign(twin[1].spin))
  for (let t = 0; t < 600; t += 7.3) {
    for (const v of vortexState({ ...base, vortices: 2 }, t)) {
      assert.ok(Math.abs(Math.hypot(...v.c) - 1) < 1e-9)
      assert.ok(Number.isFinite(v.spin) && v.r > 0)
    }
  }
  const a = vortexState({ ...base, vortices: 1 }, 0)[0].c
  const b = vortexState({ ...base, vortices: 1 }, 60)[0].c
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.02, 'the eye wanders')
})
