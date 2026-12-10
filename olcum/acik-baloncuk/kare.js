// Kare hızı: aynı tohum, aynı tuval (462 css px), koyu ve açık sırayla 8'er sn.
// Yalnız createBubbleExperience'ı çağırır: değişiklik öncesi motorda da çalışır
// (orada data-tema hiçbir şey değiştirmez, "acik" turları da koyudur).
import { createBubbleExperience } from '../../src/bubble/core/bubbleExperience.js'

// Tohum koda yazılmaz (bir hesabın baloncuğu olabilir): ?tohum=…
const SEED = new URLSearchParams(location.search).get('tohum') || undefined
const $ = (id) => document.getElementById(id)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const etiket = new URLSearchParams(location.search).get('etiket') || 'kare-hizi'

const engine = createBubbleExperience({ canvas: $('live'), seed: SEED, detailMode: 'flow-full', anchorCenter: true, shapeStill: true })
for (let i = 0; i < 100 && !engine.ready; i++) await wait(100)
await wait(3000)
const rounds = []
for (const mode of ['koyu', 'acik', 'koyu', 'acik', 'koyu', 'acik']) {
  if (mode === 'acik') document.documentElement.dataset.tema = 'acik'
  else delete document.documentElement.dataset.tema
  await wait(1000)
  $('durum').textContent = `ölçülüyor: ${mode}`
  const t = []
  let last = performance.now()
  const end = last + 8000
  await new Promise((done) => {
    const tick = (now) => { t.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); else done() }
    requestAnimationFrame(tick)
  })
  t.sort((a, b) => a - b)
  const s = engine.stats()
  rounds.push({ mode, kare: t.length, fps: +(1000 / (t.reduce((a, b) => a + b, 0) / t.length)).toFixed(1), p50ms: +t[t.length >> 1].toFixed(2), p95ms: +t[Math.floor(0.95 * t.length)].toFixed(2), enUzunMs: +t[t.length - 1].toFixed(1), renderScale: s.renderScale, gpuMs: s.gpuMs, acikGecis: Boolean(engine.debug.lightPass?.()?.display) })
}
engine.dispose()
const out = { etiket, ua: navigator.userAgent, dpr: devicePixelRatio, rounds }
$('sonuc').textContent = JSON.stringify(out, null, 2)
$('durum').textContent = 'bitti'
try { await fetch(`http://127.0.0.1:5199/?ad=${etiket}.json`, { method: 'POST', body: JSON.stringify(out, null, 2) }) } catch { /* kaydedici yoksa yalnız ekranda */ }
window.__sonuc = out
