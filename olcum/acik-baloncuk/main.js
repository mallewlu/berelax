// Açık baloncuk ölçümü (2026-12-10). Yalnız yerel; derlemeye girmez.
// A) Figma'nın koyu rasteri (61:177 gizli dolgu, dcbc2fe1…) motorun GLSL
//    geçişinden ve aday.js'ten geçer: port birebir mi? Ayrıca Vault K4
//    (9352c5ca…) ve Figma'nın şu an gösterdiği K3 (3d2fbb6f…) ile.
// B) Canlı motor, aynı tohum, aynı kare: koyu çizim → aday.js (CPU) ile
//    motorun açık çizimi (data-tema="acik"): uçtan uca.
// Kare hızı: kare.html.
import * as THREE from 'three'
import { createDisplayGrade, LIGHT_LOOKS } from '../../src/bubble/core/lightGround.js'
import { createBubbleExperience } from '../../src/bubble/core/bubbleExperience.js'
import * as aday from './ref/aday.js'

// Tohum koda yazılmaz (bir hesabın baloncuğu olabilir): ?tohum=…
const SEED = new URLSearchParams(location.search).get('tohum') || undefined
const $ = (id) => document.getElementById(id)
const say = (t) => ($('durum').textContent = t)
const out = {}

async function save(name, body) {
  try {
    await fetch(`http://127.0.0.1:5199/?ad=${encodeURIComponent(name)}`, { method: 'POST', body })
  } catch { /* kaydedici yoksa yalnız ekranda */ }
}

async function pixels(url) {
  const blob = await (await fetch(url)).blob()
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const x = c.getContext('2d')
  x.drawImage(bmp, 0, 0)
  return x.getImageData(0, 0, bmp.width, bmp.height)
}

// Motorun açık geçişi (createDisplayGrade, aynı shader) bir resme.
function gpuGrade(img, look, circle) {
  const { width: w, height: h } = img
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, preserveDrawingBuffer: true })
  r.setPixelRatio(1)
  r.setSize(w, h, false)
  const tex = new THREE.DataTexture(new Uint8Array(img.data), w, h, THREE.RGBAFormat)
  tex.colorSpace = THREE.NoColorSpace
  tex.minFilter = tex.magFilter = THREE.NearestFilter
  tex.needsUpdate = true
  const grade = createDisplayGrade(look)
  // DataTexture satır 0 = resmin üstü = vUv.y 0: disk aday.js koordinatında.
  grade.render(r, tex, w, h, circle)
  const buf = new Uint8Array(w * h * 4)
  const gl = r.getContext()
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
  grade.dispose(); tex.dispose(); r.dispose()
  return unpremultiply(new ImageData(new Uint8ClampedArray(buf.buffer), w, h))
}

function unpremultiply(img) {
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a > 0 && a < 255) for (let k = 0; k < 3; k++) d[i + k] = Math.round((d[i + k] * 255) / a)
  }
  return img
}

// Disk içi (kenardan 2 px içeri) fark: kanal başına |Δ| (0–255) ve Oklab ΔE.
function diff(a, b, circle) {
  const w = a.width
  let n = 0, sum = 0, max = 0, over1 = 0, over2 = 0, over8 = 0
  const dE = []
  for (let y = 0; y < a.height; y++) for (let x = 0; x < w; x++) {
    if (Math.hypot(x + 0.5 - circle.x, y + 0.5 - circle.y) > circle.r - 2) continue
    const i = (y * w + x) * 4
    let m = 0
    for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a.data[i + k] - b.data[i + k]))
    sum += m; max = Math.max(max, m); n++
    if (m > 1) over1++
    if (m > 2) over2++
    if (m > 8) over8++
    if ((x + y) % 3 === 0) {
      const la = aday.oklab([a.data[i], a.data[i + 1], a.data[i + 2]].map((v) => lin(v / 255)))
      const lb = aday.oklab([b.data[i], b.data[i + 1], b.data[i + 2]].map((v) => lin(v / 255)))
      dE.push(Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]))
    }
  }
  dE.sort((p, q) => p - q)
  const f = (v) => +v.toFixed(4)
  return { pikselSayisi: n, ortalamaKanalFarki: f(sum / n), enBuyukKanalFarki: max, oran_gt1: f(over1 / n), oran_gt2: f(over2 / n), oran_gt8: f(over8 / n), dE_ort: f(dE.reduce((s, v) => s + v, 0) / dE.length), dE_p99: f(dE[Math.floor(0.99 * (dE.length - 1))]) }
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const GROUND_LAB = aday.oklab([0xf6, 0xf6, 0xf6].map((v) => lin(v / 255)))
const stats = (img, c) => Object.fromEntries(Object.entries(aday.measure(img, c, GROUND_LAB)).map(([k, v]) => [k, +v.toFixed(4)]))

function show(row, img, caption, dark = false) {
  const fig = document.createElement('figure')
  if (dark) fig.className = 'koyu'
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d').putImageData(img, 0, 0)
  fig.append(c, Object.assign(document.createElement('figcaption'), { textContent: caption }))
  $(row).append(fig)
  return c
}

async function pngOf(img) {
  const c = new OffscreenCanvas(img.width, img.height)
  c.getContext('2d').putImageData(img, 0, 0)
  return c.convertToBlob({ type: 'image/png' })
}

async function figmaTier() {
  say('A: Figma rasteri…')
  const dark = await pixels('./ref/koyu-dcbc.png')
  const k4 = await pixels('./ref/k4-9352.png')
  const k3 = await pixels('./ref/gorunen-3d2f.png')
  const circle = aday.findCircle(dark)
  out.figmaDisk = circle
  out.figmaKoseKoyu = Array.from(dark.data.slice(0, 4))
  const cpuK4 = aday.render(dark, 'kenarRenkli', circle)
  const gpuK4 = gpuGrade(dark, LIGHT_LOOKS.kenarRenkli, circle)
  const gpuK3 = gpuGrade(dark, LIGHT_LOOKS.kenarCizgi, circle)
  out.A = {
    'GLSL K4 ↔ aday.js K4 (aynı koyu raster)': diff(gpuK4, cpuK4, circle),
    'GLSL K4 ↔ Vault K4 9352c5ca (Lu’nun seçtiği)': diff(gpuK4, k4, circle),
    'aday.js K4 ↔ Vault K4 9352c5ca': diff(cpuK4, k4, circle),
    'GLSL K3 ↔ Figma görünen 3d2fbb6f (K3)': diff(gpuK3, k3, circle),
    'Vault K4 ↔ Figma görünen K3': diff(k4, k3, circle),
  }
  out.A_olcu = { koyu: stats(dark, circle), vaultK4: stats(k4, circle), glslK4: stats(gpuK4, circle), figmaGorunenK3: stats(k3, circle) }
  show('figma', dark, 'Figma koyu raster (gizli dolgu)', true)
  show('figma', k4, 'Vault K4 (Lu’nun seçimi, 9352c5ca)')
  show('figma', gpuK4, 'Motorun GLSL geçişi, K4, aynı raster')
  show('figma', k3, 'Figma şu an görünen (K3, 3d2fbb6f)')
  await save('A-glsl-k4.png', await pngOf(gpuK4))
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function grab(canvas, onBlack) {
  const c = document.createElement('canvas')
  c.width = canvas.width
  c.height = canvas.height
  const x = c.getContext('2d')
  if (onBlack) { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height) }
  x.drawImage(canvas, 0, 0)
  return x.getImageData(0, 0, c.width, c.height)
}

async function liveTier() {
  say('B: canlı motor, aynı tohum…')
  const canvas = $('live')
  // ?kart=1: the card's and the site's options (floats, squashes, breathes).
  const free = new URLSearchParams(location.search).get('kart') === '1'
  const engine = createBubbleExperience({ canvas, seed: SEED, detailMode: 'flow-full', anchorCenter: !free, shapeStill: !free })
  for (let i = 0; i < 100 && !engine.ready; i++) await wait(100)
  await wait(free ? 8000 : 4000)
  engine.debug.pause(true)
  await wait(100)
  engine.debug.renderOnce()
  const dark = grab(canvas, true)
  document.documentElement.dataset.tema = 'acik'
  await wait(50) // MutationObserver
  const pass = engine.debug.lightPass()
  engine.debug.renderOnce()
  const light = unpremultiply(grab(canvas, false))
  if (!pass?.display) throw new Error('açık geçiş açılmadı (bayrak: ?acikBaloncuk=1)')
  const H = canvas.height
  const disk = { x: pass.disk.x, y: H - pass.disk.y, r: pass.disk.r }
  // Coverage outside the disk mask: dark pixels that show (> 4/255) beyond r + 1.5.
  let outside = 0, maxOut = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < canvas.width; x++) {
    const dd = Math.hypot(x + 0.5 - disk.x, y + 0.5 - disk.y) - disk.r
    if (dd <= 1.5) continue
    const i = (y * canvas.width + x) * 4
    if (Math.max(dark.data[i], dark.data[i + 1], dark.data[i + 2]) > 4) { outside++; maxOut = Math.max(maxOut, dd) }
  }
  out.maskeDisi = { piksel: outside, enUzakPx: +maxOut.toFixed(1), serbest: free }
  out.canliDisk = { motor: disk, findCircle: aday.findCircle(dark), tampon: [canvas.width, canvas.height], renderScale: engine.stats().renderScale }
  const cpu = aday.render(dark, 'kenarRenkli', disk)
  out.B = { 'motor açık (data-tema=acik) ↔ aday.js(motorun koyu karesi)': diff(light, cpu, disk) }
  out.B_olcu = { koyu: stats(dark, disk), motorAcik: stats(light, disk), vaultK4: out.A_olcu.vaultK4 }
  show('canli', dark, `Canlı motor, koyu (tohum ${SEED})`, true)
  const lc = show('canli', light, 'Canlı motor, açık geçiş (K4), aynı kare')
  lc.style.background = '#f6f6f6'
  await save('B-canli-koyu.png', await pngOf(dark))
  await save('B-canli-acik.png', await pngOf(light))
  // geri koyu: aynı motor, yeniden yaratılmadan; kareler dururken de çizilir
  delete document.documentElement.dataset.tema
  await wait(50)
  out.B_geriKoyu = !engine.debug.lightPass()
  const back = grab(canvas, true)
  let same = 0
  for (let i = 0; i < back.data.length; i += 4) if (back.data[i] === dark.data[i] && back.data[i + 1] === dark.data[i + 1] && back.data[i + 2] === dark.data[i + 2]) same++
  out.B_durgunTemaDegisimi = { renderOnceOlmadanKoyuyaDondu: same / (back.data.length / 4) }
  engine.dispose()
}

try {
  await figmaTier()
  await liveTier()
  $('sonuc').textContent = JSON.stringify(out, null, 2)
  await save('sonuc.json', JSON.stringify(out, null, 2))
  say('bitti')
  window.__sonuc = out
} catch (e) {
  say(`hata: ${e.message}`)
  console.error(e)
  window.__sonuc = { hata: String(e.stack || e) }
}
