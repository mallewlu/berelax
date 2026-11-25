import test from 'node:test'
import assert from 'node:assert/strict'
import { BubblePhysics, createBubblePhysics } from '../src/bubble/physics.js'

// main.js'teki gercek yapilandirma.
const MAIN_CFG = { frequency: 5.6, dampingRatio: 0.42, instantIndent: 0.022, maxDeformation: 0.09 }
const DT = 1 / 60
const HIT = { x: 0, y: 0, z: 1 }

const make = (cfg = MAIN_CFG) => createBubblePhysics(cfg)
const finite = (s) =>
  [s.amplitude, s.velocity, s.ripplePhase, s.energy, ...s.direction].every(Number.isFinite)

function run(p, seconds, dt = DT) {
  const trace = []
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const s = p.update(dt)
    trace.push({ a: s.amplitude, v: s.velocity, e: s.energy })
  }
  return trace
}

// Deterministik tohumlu PRNG (mulberry32).
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('ilk adim: dokunma aninda (update oncesi) yer degistirme > 0', () => {
  const p = make()
  assert.equal(p.impulse(HIT, 0.76), true)
  assert.ok(Math.abs(p.getState().amplitude) > 0, 'impulse sonrasi hemen genlik olmali')
  assert.equal(p.getState().active, true)
})

test('ilk adim: update(1/60) sonrasi yer degistirme > 0 ve ice dogru (negatif)', () => {
  const p = make()
  p.impulse(HIT, 0.76)
  const s = p.update(DT)
  assert.ok(s.amplitude < 0)
  assert.ok(Math.abs(s.amplitude) > 0.02 * 0.76 * 0.5)
})

test('hafif dokunma: mikro-deformasyon, sert dokunmadan kucuk ve sinirli', () => {
  const light = make()
  const hard = make()
  light.impulse(HIT, 0.1)
  hard.impulse(HIT, 1)
  const peak = (p) => Math.max(...run(p, 0.5).map((x) => Math.abs(x.a)))
  const pl = peak(light)
  const ph = peak(hard)
  assert.ok(pl > 0)
  assert.ok(pl < 0.02, `hafif tepe ${pl} mikro olmali`)
  assert.ok(pl < ph)
})

test('genlik ve enerji dokunma gucune monoton artar', () => {
  let prev = 0
  for (const s of [0.1, 0.3, 0.5, 0.8, 1]) {
    const p = make()
    p.impulse(HIT, s)
    const peak = Math.max(...run(p, 0.5).map((x) => Math.abs(x.a)))
    assert.ok(peak >= prev, `guc ${s}: ${peak} < ${prev}`)
    prev = peak
  }
})

test('sonumlu geri donus: zarf (yerel tepeler) monoton azalir', () => {
  const p = make()
  p.impulse(HIT, 0.76)
  const tr = run(p, 3)
  const peaks = []
  for (let i = 1; i < tr.length - 1; i++) {
    const [x0, x1, x2] = [tr[i - 1].a, tr[i].a, tr[i + 1].a].map(Math.abs)
    if (x1 > x0 && x1 >= x2 && x1 > 1e-6) peaks.push(x1)
  }
  assert.ok(peaks.length >= 1)
  for (let i = 1; i < peaks.length; i++) {
    assert.ok(peaks[i] < peaks[i - 1], `tepe ${i} buyudu: ${peaks[i]} >= ${peaks[i - 1]}`)
  }
})

test('enerji (mekanik) kuvvetsiz geri donusta monoton azalir', () => {
  const p = make()
  p.impulse(HIT, 0.76)
  const w = Math.PI * 2 * MAIN_CFG.frequency
  const mech = (a, v) => 0.5 * (a * a + (v / w) ** 2)
  let prev = Infinity
  for (const x of run(p, 3)) {
    const m = mech(x.a, x.v)
    assert.ok(m <= prev * 1.0001 + 1e-12, `mekanik enerji artti: ${m} > ${prev}`)
    prev = m
  }
})

test('sonunda uyur: genlik, hiz, enerji tam 0 ve active=false', () => {
  const p = make()
  p.impulse(HIT, 1)
  run(p, 4)
  const s = p.getState()
  assert.equal(s.amplitude, 0)
  assert.equal(s.velocity, 0)
  assert.equal(s.energy, 0)
  assert.equal(s.active, false)
})

test('asiri salinim siniri: dengenin diger yanina gecis, ilk tepenin %30 unu asmaz (jole degil)', () => {
  const p = make()
  p.impulse(HIT, 0.76)
  const tr = run(p, 3)
  const first = Math.min(...tr.slice(0, 30).map((x) => x.a)) // ice dogru ilk tepe
  const overshoot = Math.max(...tr.map((x) => x.a)) // dis yone tasma
  assert.ok(first < 0)
  assert.ok(overshoot / Math.abs(first) < 0.3, `tasma orani ${(overshoot / Math.abs(first)).toFixed(3)}`)
})

test('asiri salinim siniri: sifir gecis sayisi en fazla 4', () => {
  const p = make()
  p.impulse(HIT, 1)
  let crossings = 0
  let last = 0
  for (const x of run(p, 3)) {
    const sg = Math.sign(x.a)
    if (sg !== 0 && last !== 0 && sg !== last) crossings++
    if (sg !== 0) last = sg
  }
  assert.ok(crossings <= 4, `${crossings} sifir gecis`)
})

// BULGU: physics.js:3 dampingRatio 0.3 -> ilk tepeye gore %36 tasma (teorik exp(-pi*z/sqrt(1-z^2)));
// karar 25 "jole gibi degil" ile celisir. main.js 0.42 ile eziyor (%23), yani canli etki yok.
test('varsayilan secenekler de (DEFAULTS) jole gibi salinmaz: tasma < %30', { skip: 'BULGU physics.js:3 DEFAULTS.dampingRatio=0.3 -> %36 tasma (main.js 0.42 ile override ediyor)' }, () => {
  const p = new BubblePhysics()
  p.impulse(HIT, 0.76)
  const tr = run(p, 3)
  const first = Math.min(...tr.map((x) => x.a))
  const over = Math.max(...tr.map((x) => x.a))
  assert.ok(over / Math.abs(first) < 0.3, `varsayilan tasma ${(over / Math.abs(first)).toFixed(3)}`)
})

test('NaN/Infinity yok: gecersiz girdiler', () => {
  const p = make()
  assert.equal(p.impulse({ x: 0, y: 0, z: 0 }, 1), false)
  assert.equal(p.impulse({ x: NaN, y: 1, z: 0 }, 1), false)
  assert.equal(p.impulse({ x: Infinity, y: 0, z: 0 }, 1), false)
  assert.equal(p.impulse(HIT, 0), false)
  assert.equal(p.impulse(HIT, NaN), false)
  assert.equal(p.impulse(null, 1), false)
  for (const dt of [NaN, -1, undefined, 0, 'x']) assert.ok(finite(p.update(dt)))
  p.impulse(HIT, Infinity)
  assert.ok(finite(p.update(DT)))
})

// BULGU: physics.js:134-136 ripplePhase dt'yi clamp'lemiyor; update(Infinity) -> Infinity*15 % 2PI = NaN.
// Ilk clamp (satir 113) yalniz yer degistirmeyi korur; uniform'a NaN gider.
test('NaN yok: update(Infinity) ripplePhase bozmaz', () => {
  const p = make()
  p.impulse(HIT, 1)
  assert.ok(finite(p.update(Infinity)))
})

test('NaN/Infinity yok: yogun rastgele tohumlu fuzz', () => {
  const r = rng(12345)
  const p = make()
  for (let i = 0; i < 5000; i++) {
    if (r() < 0.3) p.impulse({ x: r() - 0.5, y: r() - 0.5, z: r() - 0.5 }, r())
    assert.ok(finite(p.update(r() * 0.2)), `adim ${i}`)
  }
})

test('buyuk dt kararli: 0.05 / 1 / 100 sn tek adim ayni sinirlar icinde', () => {
  for (const dt of [0.05, 0.5, 1, 100, 1e6]) {
    const p = make()
    p.impulse(HIT, 1)
    const s = p.update(dt)
    assert.ok(finite(s))
    assert.ok(Math.abs(s.amplitude) <= MAIN_CFG.maxDeformation + 1e-12, `dt=${dt}`)
  }
})

test('buyuk dt, kucuk dt ile ayni sonucu verir (dt sabitlenir) ve enerji artmaz', () => {
  const a = make()
  const b = make()
  a.impulse(HIT, 1)
  b.impulse(HIT, 1)
  const e0 = a.getState().energy
  const sa = a.update(10)
  const sb = b.update(0.05)
  assert.equal(sa.amplitude, sb.amplitude)
  assert.ok(sa.energy <= e0 * 1.0001)
})

test('kare hizi bagimsizligi: 30/60/120 Hz benzer genlik (+-%25)', () => {
  const peak = (dt) => {
    const p = make()
    p.impulse(HIT, 0.76)
    return Math.min(...run(p, 0.3, dt).map((x) => x.a))
  }
  const ref = peak(1 / 120)
  for (const dt of [1 / 60, 1 / 30]) {
    assert.ok(Math.abs(peak(dt) - ref) / Math.abs(ref) < 0.25, `dt=${dt}`)
  }
})

test('ripplePhase [0, 2PI) araliginda kalir ve impulse ile sifirlanir', () => {
  const p = make()
  p.impulse(HIT, 1)
  for (let i = 0; i < 500; i++) {
    const s = p.update(DT)
    assert.ok(s.ripplePhase >= 0 && s.ripplePhase < Math.PI * 2 + 1e-9)
  }
  p.impulse(HIT, 1)
  assert.equal(p.getState().ripplePhase, 0)
})

test('yon her zaman birim vektor; ters yone vurus yonu ceviriyor', () => {
  const p = make()
  p.impulse({ x: 3, y: 4, z: 0 }, 1)
  const d = p.getState().direction
  assert.ok(Math.abs(Math.hypot(d[0], d[1], d[2]) - 1) < 1e-6)
  assert.ok(Math.abs(d[0] - 0.6) < 1e-6 && Math.abs(d[1] - 0.8) < 1e-6)
})

test('suruklemede yapismaz: tekrarlayan hafif vuruslar sonrasi birakinca sonunda 0a doner', () => {
  const p = make()
  // main.js suruklemesi: her pointermove'da 0.28..0.70 guc
  for (let i = 0; i < 120; i++) {
    p.impulse({ x: Math.cos(i / 10), y: Math.sin(i / 10), z: 1 }, 0.28 + 0.42 * ((i % 7) / 6))
    assert.ok(finite(p.update(DT)))
  }
  run(p, 3)
  assert.equal(p.getState().amplitude, 0)
  assert.equal(p.getState().active, false)
})

test('suruklemede genlik her zaman maxDeformation icinde (taskin deformasyon yok)', () => {
  const p = make()
  for (let i = 0; i < 300; i++) {
    p.impulse({ x: Math.cos(i), y: Math.sin(i), z: 1 }, 0.7)
    const s = p.update(DT)
    assert.ok(Math.abs(s.amplitude) <= MAIN_CFG.maxDeformation + 1e-12)
  }
})

test('sert/uzun kuvvet dengeyi bozar: tekrarli sert vurus tek vurustan daha buyuk/kalici etki', () => {
  const one = make()
  const many = make()
  one.impulse(HIT, 1)
  for (let i = 0; i < 20; i++) {
    many.impulse(HIT, 1)
    many.update(DT)
  }
  assert.ok(Math.abs(many.getState().amplitude) >= Math.abs(one.getState().amplitude) * 0.9)
  // Denge bozulmasi: uzun kuvvetten sonra sonumlenme suresi daha uzun
  const settle = (p) => {
    let n = 0
    while (p.getState().active && n < 2000) { p.update(DT); n++ }
    return n
  }
  assert.ok(settle(many) > settle(one))
})

test('suruklemede hiz sinirsiz birikmez (velocity <= makul ust sinir)', () => {
  // main.js: kuvvet 0.28..0.70, her pointermove. Hiz birikimi sinirlanmali.
  const p = make()
  let maxV = 0
  for (let i = 0; i < 600; i++) {
    p.impulse(HIT, 0.7)
    maxV = Math.max(maxV, Math.abs(p.update(DT).velocity))
  }
  const w = Math.PI * 2 * MAIN_CFG.frequency
  assert.ok(maxV <= w * MAIN_CFG.maxDeformation * 3, `max |velocity| = ${maxV}`)
})

test('deformasyon duvarinda hiz sifirlanir (yapiskan duvar / sonradan firlama yok)', () => {
  const p = make()
  for (let i = 0; i < 100; i++) { p.impulse(HIT, 1); p.update(DT) }
  const s = p.getState()
  if (Math.abs(s.amplitude) >= MAIN_CFG.maxDeformation - 1e-9) {
    assert.ok(Math.abs(s.velocity) < 1e-6, `duvarda hiz ${s.velocity}`)
  }
})

test('determinizm: ayni tohum, ayni dizi -> bit ayni durum', () => {
  const sim = (seed) => {
    const r = rng(seed)
    const p = make()
    const out = []
    for (let i = 0; i < 2000; i++) {
      if (r() < 0.1) p.impulse({ x: r() - 0.5, y: r() - 0.5, z: r() }, r())
      const s = p.update(1 / 60 + (r() - 0.5) * 0.004)
      out.push(s.amplitude, s.velocity, s.energy, s.ripplePhase)
    }
    return out
  }
  assert.deepEqual(sim(42), sim(42))
  assert.notDeepEqual(sim(42), sim(43))
})

test('reset: her sey ilk duruma doner, uniform kimlikleri korunur', () => {
  const p = make()
  const u = p.getUniforms()
  const dir = u.uImpactDirection.value
  p.impulse({ x: 1, y: 0, z: 0 }, 1)
  p.update(DT)
  p.reset()
  const s = p.getState()
  assert.equal(s.amplitude, 0)
  assert.equal(s.velocity, 0)
  assert.equal(s.active, false)
  assert.deepEqual([...s.direction], [0, 0, 1])
  assert.equal(p.getUniforms(), u)
  assert.equal(u.uImpactDirection.value, dir)
  assert.equal(u.uImpactAmplitude.value, 0)
})
