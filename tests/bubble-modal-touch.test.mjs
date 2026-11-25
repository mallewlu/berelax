import assert from 'node:assert/strict'
import test from 'node:test'
import { createModalTouch, MODES } from '../src/bubble/core/modalTouch.js'

// "Not jelly" contract (docs/BUBBLE_GENESIS_MVP.md, decisions 25-26).

function trace(strength = 0.7, dt = 1 / 120, seconds = 0.6) {
  const model = createModalTouch()
  const slot = model.touch([0, 0, 1], strength)
  const samples = [model.displacementAtPole(slot)]
  for (let t = 0; t < seconds; t += dt) {
    model.update(dt)
    samples.push(model.displacementAtPole(slot))
  }
  return samples
}

test('ilk karede çukur var (içe doğru)', () => {
  assert.ok(trace()[0] < -0.005)
})

test('tepe genlik yarıçapın %5 sınırını aşmaz, sert dokunuşta bile', () => {
  for (const strength of [0.1, 0.5, 1, 5]) {
    for (const value of trace(strength)) assert.ok(Math.abs(value) <= 0.05 + 1e-9)
  }
})

test('aşım ilk çukurun %20 sinden küçük', () => {
  const samples = trace()
  const dent = Math.abs(samples[0])
  const overshoot = Math.max(...samples.filter((value) => value > 0), 0)
  assert.ok(overshoot / dent < 0.2, `aşım %${((overshoot / dent) * 100).toFixed(1)}`)
})

test('en fazla 2 görünür salınım (çukurun %2 sinden büyük sıfır geçişi)', () => {
  const samples = trace()
  const threshold = Math.abs(samples[0]) * 0.02
  let crossings = 0
  let sign = Math.sign(samples[0])
  for (const value of samples) {
    if (Math.abs(value) > threshold && Math.sign(value) !== sign) {
      crossings += 1
      sign = Math.sign(value)
    }
  }
  assert.ok(crossings <= 2, `${crossings} geçiş`)
})

test('250 ms içinde %95 toparlanır', () => {
  const dt = 1 / 120
  const samples = trace(0.7, dt)
  const dent = Math.abs(samples[0])
  const index = Math.ceil(0.25 / dt)
  assert.ok(Math.abs(samples[index]) < dent * 0.05)
})

test('temel mod jöle bölgesinin üstünde (>= 10 Hz)', () => {
  assert.ok(Math.min(...MODES.map((mode) => mode.hz)) >= 10)
})

test('30, 60 ve 120 Hz kare hızlarında aynı sonuç (kare hızından bağımsız)', () => {
  const at = (dt) => {
    const samples = trace(0.7, dt, 0.1)
    return samples[Math.round(0.1 / dt)]
  }
  const reference = at(1 / 120)
  for (const dt of [1 / 30, 1 / 60]) assert.ok(Math.abs(at(dt) - reference) < 1e-4)
})

test('çok büyük dt ve NaN girdilerinde kararlı', () => {
  const model = createModalTouch()
  const slot = model.touch([0, 0, 1], 1)
  model.update(10)
  model.update(Number.NaN)
  assert.ok(Number.isFinite(model.displacementAtPole(slot)))
})

test('a 60 Hz phone never shows ringing it cannot sample; a held dent stays whole', async () => {
  const { MODES, createModalTouch: create } = await import('../src/bubble/core/modalTouch.js')
  const modal = create()
  const slot = modal.touch([0, 0, 1], 0.7)
  for (let i = 0; i < 3; i += 1) modal.update(1 / 240)
  const shown60 = modal.displayed(slot, 60)
  MODES.forEach((mode, i) => {
    if (mode.hz >= 30) assert.equal(shown60[i], 0, `${mode.hz} Hz hidden at 60 Hz`)
  })
  const shown120 = modal.displayed(slot, 120)
  assert.ok(shown120.filter((x) => x !== 0).length > shown60.filter((x) => x !== 0).length, 'a 120 Hz screen shows more')
  const held = modal.touch([0, 1, 0], 0.7, true)
  assert.deepEqual(modal.displayed(held, 60), Array.from(held.x))
})

test('a measured tap re-scales the dent, never past the 5% limit', async () => {
  const { createModalTouch: create } = await import('../src/bubble/core/modalTouch.js')
  const modal = create()
  const slot = modal.touch([0, 0, 1], 0.42, true)
  const before = modal.displacementAtPole(slot)
  modal.scale(slot, 1.5)
  assert.ok(Math.abs(modal.displacementAtPole(slot) - before * 1.5) < 1e-9)
  modal.scale(slot, 50)
  assert.ok(Math.abs(modal.displacementAtPole(slot)) <= 0.05 + 1e-9)
  modal.scale(slot, 0.2)
  for (let i = 0; i < 30; i += 1) modal.update(1 / 60)
  assert.ok(Math.abs(modal.displacementAtPole(slot)) < 0.05, 'the held dent keeps its new depth')
})
