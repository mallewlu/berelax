import assert from 'node:assert/strict'
import test from 'node:test'
import { AIR_DENSITY, bodyConstants, bodyState, createBody, dragForce } from '../src/bubble/core/bubbleBody.js'

const genome = ({ radius = 1.2, birth = {} } = {}) => ({ radius, birth: { glycerin: 0.2, surfactant: 0.5, thermal: 0, ...birth } })

test('drag follows Stokes at low speed', () => {
  const r = 0.03
  const v = 1e-7
  const stokes = 6 * Math.PI * 1.81e-5 * r * v
  assert.ok(Math.abs(dragForce(v, r) / stokes - 1) < 0.01)
})

test('a thicker film is a heavier, faster-falling bubble; inertia is mostly air', () => {
  const c = bodyConstants(genome())
  const thin = bodyState(c, 200)
  const thick = bodyState(c, 1500)
  assert.ok(thick.weight > thin.weight * 5)
  assert.ok(thick.terminal > thin.terminal * 1.8)
  assert.ok(thick.squash > thin.squash && thick.swayHz > thin.swayHz)
  // Air inside plus added mass outweigh the film many times over.
  const air = AIR_DENSITY * c.volume * 1.5
  assert.ok(air > thick.filmMass * 5)
  // A real 3 cm bubble falls at roughly 0.1 to 0.4 m/s.
  const ref = bodyState(bodyConstants(genome({ radius: 1.2 })), 500)
  assert.ok(ref.terminal > 0.1 && ref.terminal < 0.4, `${ref.terminal}`)
  assert.ok(ref.reynolds > 100 && ref.reynolds < 2000)
})

test('warm breath lifts a fresh bubble', () => {
  const c = bodyConstants(genome({ birth: { thermal: 1 } }))
  assert.ok(bodyState(c, 500, c.warmK).weight < bodyState(c, 500, 0).weight)
})

test('free fall in still air reaches the terminal speed', () => {
  const g = genome()
  const body = createBody(g, 600)
  // Remove the carrying updraft by flying far above it.
  body.position[1] = 100
  for (let i = 0; i < 60 * 15; i += 1) body.update(1 / 60, 600)
  const expected = body.state.terminal
  assert.ok(Math.abs(-body.velocity[1] / expected - 1) < 0.03, `${-body.velocity[1]} vs ${expected}`)
})

test('after a push up, a heavy bubble settles back faster than a light one', () => {
  const settle = (nm) => {
    const body = createBody(genome(), nm)
    body.push([0, 0.15, 0])
    let peak = 0
    let t = 0
    for (; t < 30; t += 1 / 60) {
      body.update(1 / 60, nm)
      peak = Math.max(peak, body.position[1])
      if (peak > 0 && body.position[1] < peak * 0.2 && body.velocity[1] < 0) break
    }
    return t
  }
  assert.ok(settle(1500) < settle(250), `${settle(1500)} vs ${settle(250)}`)
})

test('stable and frame-rate independent', () => {
  const run = (fps) => {
    const body = createBody(genome(), 500)
    body.push([0.05, 0.1, 0])
    for (let i = 0; i < fps * 3; i += 1) body.update(1 / fps, 500, (t) => [0.02 * Math.sin(t), 0, 0])
    return body.position.slice()
  }
  const a = run(30)
  const b = run(144)
  for (let i = 0; i < 3; i += 1) assert.ok(Math.abs(a[i] - b[i]) < 2e-3, `${a} vs ${b}`)
  const body = createBody(genome(), 500)
  body.update(Number.NaN, 500)
  body.update(1e9, Number.NaN)
  assert.ok(body.position.every(Number.isFinite))
})

test('a thinning (lighter) bubble stays put, even when ageing is fast-forwarded', () => {
  const body = createBody(genome(), 1500)
  let fastest = 0
  let previous = 0
  for (let i = 0; i < 60 * 10; i += 1) {
    body.update(1 / 60, 1500 - i * 2) // thins to 300 nm in 10 s
    fastest = Math.max(fastest, Math.abs(body.position[1] - previous) * 60)
    previous = body.position[1]
  }
  assert.ok(fastest < 0.002, `${fastest} m/s`)
  assert.ok(Math.abs(body.position[1]) < 0.002)
})
