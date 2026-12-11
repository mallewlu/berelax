import { createClient } from '@supabase/supabase-js'
import { createBubbleExperience } from '../bubble/core/bubbleExperience.js'
import { bubbleForTheme } from '../bubble/core/theme.js'
import { ageStage, createGenome, familyWords, newSeed, thicknessAt } from '../bubble/core/genome.js'
import { createExplorer, rareNames } from './explorer.js'
import { engineReadiness, flagReport } from './flagReport.js'
import { PAST_ENGINES, createPastEngine, pastEngine } from './engines.js'

// Public project URL and publishable key (the same ones api/olcum.js ships);
// every developer table is closed by RLS to anyone who is not a dev member.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://kpoeifwhechqofqybrbr.supabase.co'
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hmiqyHYMqITRcXILbvMsoA_0wPXxp34'
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'berelax-dev-auth' } })
const devEmail = (username) => `${username}@dev.berelax.space`

const $ = (id) => document.getElementById(id)
const buttons = [...document.querySelectorAll('[data-open]')]
const windows = [...document.querySelectorAll('.window')]
const hint = $('hint')
let bubble = null
let lastButton = null
let member = null // { username } once signed in as a developer
let mode = 'motor'
let engineId = null // null: the fixed engine; else a past engine (engines.js)

// Signed out, /dev shows the berelax.space front door (src/landing/); the
// bubble and its WebGL renderer start only for a signed-in developer.
let hintTimer = 0
// The dev screen is dark; the front door's mode comes back on sign-out.
let doorMode = null
function enterDev() {
  const root = document.documentElement
  if (!root.classList.contains('dev-in')) { doorMode = root.dataset.mode; root.dataset.mode = 'dark' }
  root.classList.add('dev-in')
  document.title = 'be relax · dev'
  if (bubble || engineId) return
  try { bubble = createBubbleExperience({ canvas: $('bubble'), detailMode: 'flow-full' }) }
  catch (error) { hint.textContent = 'baloncuk bu cihazda açılamadı.'; console.error(error) }
  hint.classList.remove('is-hidden')
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => hint.classList.add('is-hidden'), 5000)
}
function leaveDev() {
  const root = document.documentElement
  if (root.classList.contains('dev-in') && doorMode) root.dataset.mode = doorMode
  root.classList.remove('dev-in')
  document.title = 'Be Relax'
  stopWorker()
  mode = 'motor'
  engineId = null
  $('choices').hidden = true
  for (const edge of document.querySelectorAll('[data-edge]')) edge.hidden = true
  hint.hidden = false
  for (const panel of windows) if (panel.classList.contains('dev-only')) panel.hidden = true
  if (bubble) {
    bubble.dispose()
    bubble = null
    const old = $('bubble')
    old.replaceWith(old.cloneNode(false))
  }
}
// The logo turned a full circle here: already on /dev, so open the sign-in.
window.addEventListener('landing:spin', (event) => {
  if (member) return
  event.preventDefault()
  if ($('account').hidden) document.querySelector('.landing-login').click()
})

// ---- light mode (görünüm · aydınlık): darkbubble 1.0 / lightbubble 1.0, Lu 2026-12-11 ----
// The engine follows <html data-tema> itself (theme.js); this only sets it.
// Kept per device. Past engines are frozen copies without K4: while one is
// on screen the page stays dark and the switch says so.
const TEMA_KEY = 'berelax.dev.tema'
let lightWanted = false
try { lightWanted = localStorage.getItem(TEMA_KEY) === 'acik' } catch { /* storage unavailable */ }
function applyTema() {
  const canLight = engineId === null && typeof bubble?.setLight === 'function'
  const on = lightWanted && canLight
  if (on) document.documentElement.dataset.tema = 'acik'
  else delete document.documentElement.dataset.tema
  document.querySelector('meta[name="theme-color"]').content = on ? '#f6f6f6' : '#080808'
  if (canLight) bubble.setLight(on)
  const sw = $('tema')
  sw.setAttribute('aria-checked', String(on))
  sw.disabled = engineId !== null
  $('tema-note').textContent = engineId !== null ? 'eski motorda yok' : bubbleForTheme(on).name
}
$('tema').addEventListener('click', () => {
  lightWanted = !lightWanted
  try { if (lightWanted) localStorage.setItem(TEMA_KEY, 'acik'); else localStorage.removeItem(TEMA_KEY) } catch { /* ignore */ }
  applyTema()
})
applyTema()

// ---- windows: open over the same screen, never a new page ----
function closeWindows() {
  for (const panel of windows) panel.hidden = true
  for (const button of buttons) button.setAttribute('aria-expanded', 'false')
}
for (const button of buttons) button.addEventListener('click', () => {
  const panel = $(button.dataset.open)
  const show = panel.hidden
  closeWindows()
  if (!show) return
  panel.hidden = false
  button.setAttribute('aria-expanded', 'true')
  lastButton = button
  if (panel.id === 'info') renderInfo()
  if (panel.id === 'feedback') { $('note-where').textContent = `${mode === 'selection' ? 'baloncuk akışı' : engineId ? `${pastEngine(engineId).name} motoru` : 'sabit motor'} için not`; loadNotes() }
  panel.querySelector('.close').focus()
})
for (const panel of windows) panel.querySelector('.close').addEventListener('click', () => { closeWindows(); lastButton?.focus() })
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && windows.some((panel) => !panel.hidden)) { closeWindows(); lastButton?.focus() }
})

// Groups remember whether they were open (per device, best effort).
for (const group of document.querySelectorAll('details.group')) {
  const key = `berelax-dev-group-${group.dataset.group}`
  try { const saved = localStorage.getItem(key); if (saved !== null) group.open = saved === '1' } catch { /* storage unavailable */ }
  group.addEventListener('toggle', () => { try { localStorage.setItem(key, group.open ? '1' : '0') } catch { /* ignore */ } })
}

// ---- account ----
let signingUp = false
function setSignup(on) {
  signingUp = on
  $('account-title').textContent = on ? 'hesap oluştur' : 'giriş'
  $('repeat-row').hidden = !on
  $('code-row').hidden = !on
  $('password').autocomplete = on ? 'new-password' : 'current-password'
  $('auth-submit').textContent = on ? 'hesabı oluştur' : 'giriş yap'
  $('auth-switch').textContent = on ? 'zaten hesabım var' : 'hesap oluştur'
  $('auth-msg').textContent = ''
}
$('auth-switch').addEventListener('click', () => setSignup(!signingUp))
// Sign-up closes after the first developer: then the link is not shown.
fetch('/api/dev-signup').then((r) => (r.ok ? r.json() : null)).then((state) => { if (state && !state.open) $('auth-switch').hidden = true }).catch(() => {})
$('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const username = $('username').value.trim().toLowerCase()
  const password = $('password').value
  const msg = $('auth-msg')
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) { msg.textContent = 'kullanıcı adı 3–24 karakter: harf, rakam, . _ -'; return }
  if (signingUp && password.length < 10) { msg.textContent = 'şifre en az 10 karakter olmalı'; return }
  if (signingUp && password !== $('password2').value) { msg.textContent = 'şifreler aynı değil'; return }
  const code = $('code').value.trim()
  if (signingUp && !code) { msg.textContent = 'referans kodunu gir'; return }
  $('auth-submit').disabled = true
  msg.textContent = signingUp ? 'hesap açılıyor…' : 'giriş yapılıyor…'
  try {
    if (signingUp) {
      const res = await fetch('/api/dev-signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, code }) })
      if (!res.ok) { msg.textContent = (await res.json().catch(() => null))?.error ?? 'hesap açılamadı'; return }
    }
    const { error } = await supabase.auth.signInWithPassword({ email: devEmail(username), password })
    if (error) { msg.textContent = 'kullanıcı adı veya şifre yanlış'; return }
    $('password').value = ''; $('password2').value = ''; $('code').value = ''
  } catch { msg.textContent = 'bağlantı kurulamadı' }
  finally { $('auth-submit').disabled = false }
})
$('sign-out').addEventListener('click', () => supabase.auth.signOut())

async function refreshMember(session) {
  member = null
  if (session) {
    const { data } = await supabase.rpc('dev_username')
    if (data) member = { username: data }
  }
  const inside = Boolean(member)
  $('auth-form').hidden = inside
  $('signed-in').hidden = !inside
  $('who').textContent = member ? `@${member.username}` : ''
  $('account-button').textContent = inside ? 'hesap' : 'giriş'
  if (inside) $('account-title').textContent = 'hesap'
  else setSignup(signingUp)
  if (session && !inside) $('auth-msg').textContent = 'bu hesap geliştirici değil.'
  $('works-lock').hidden = inside
  for (const el of document.querySelectorAll('[data-mode], [data-engine], #note, #note-save')) el.disabled = !inside
  document.documentElement.classList.remove('dev-pending')
  if (inside) {
    const opening = !document.documentElement.classList.contains('dev-in')
    enterDev()
    // Signed in from the front door: the account window gives way to the dev screen.
    if (opening && !$('account').hidden) closeWindows()
    await loadQueue()
  }
  else leaveDev()
}
supabase.auth.onAuthStateChange((_event, session) => { setTimeout(() => refreshMember(session), 0) })

// ---- notes: stored in dev_notes, read back here and by Claude/Codex ----
async function loadNotes() {
  const list = $('notes')
  if (!member) { list.replaceChildren(); $('note-msg').textContent = 'not yazmak için giriş yap.'; return }
  $('note-msg').textContent = ''
  const { data, error } = await supabase.from('dev_notes').select('author,screen,body,created_at').order('created_at', { ascending: false }).limit(30)
  if (error) { $('note-msg').textContent = 'notlar okunamadı'; return }
  list.replaceChildren(...data.map((note) => {
    const li = document.createElement('li')
    const meta = document.createElement('small')
    meta.textContent = `${note.screen} · ${new Date(note.created_at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}`
    li.append(meta, note.body)
    return li
  }))
}
$('note-save').addEventListener('click', async () => {
  const body = $('note').value.trim()
  if (!body || !member) return
  $('note-save').disabled = true
  const snap = bubble?.snapshot?.()
  const { error } = await supabase.from('dev_notes').insert({
    screen: mode === 'selection' ? 'baloncuk-akisi' : 'guncel-motor',
    body,
    context: { seed: snap?.seed ?? null, age: snap ? Math.round(snap.ageSeconds) : null, width: innerWidth, height: innerHeight, touch: matchMedia('(pointer: coarse)').matches },
  })
  $('note-save').disabled = false
  if (error) { $('note-msg').textContent = 'kaydedilemedi'; return }
  $('note').value = ''
  $('note-msg').textContent = 'kaydedildi.'
  loadNotes()
})

// ---- bubble stream: novelty search, nothing chosen by taste ----
// Each next bubble is the one farthest from everything already seen and away
// from regions marked as looking wrong (explorer.js). "sonraki" counts the
// bubble as healthy; "işaretle" records a visual fault (reason + seed).
// Only the stream is steered: the engine still makes every kind of bubble.
// Kept in dev_state 'akis'; the old seç/geç record 'secim' is left as is.
const BACK_STEPS = 200
let queue = null
let explorer = null
let current = null // { seed, novelty, risk } of the bubble on screen
// The image-based stream runs in a worker (streamWorker.js) and keeps the
// next bubble ready; until it is ready, the genome search stands in.
let worker = null
let workerReady = false
let workerInitTimer = null
let asked = 0
const answers = new Map()
function stopWorker() {
  clearTimeout(workerInitTimer)
  workerInitTimer = null
  workerReady = false
  worker?.terminate()
  worker = null
  for (const resolve of answers.values()) resolve(null)
  answers.clear()
}
function startWorker() {
  if (worker || document.hidden || typeof OffscreenCanvas === 'undefined') return
  try {
    const instance = new Worker(new URL('./streamWorker.js', import.meta.url), { type: 'module' })
    worker = instance
    const watchInit = () => {
      clearTimeout(workerInitTimer)
      workerInitTimer = setTimeout(() => { if (worker === instance && !workerReady) stopWorker() }, 15000)
    }
    instance.onmessage = ({ data }) => {
      if (worker !== instance) return
      if (data.type === 'ready') {
        clearTimeout(workerInitTimer)
        workerInitTimer = null
        workerReady = true
      }
      else if (data.type === 'progress' && !workerReady) watchInit()
      else if (data.type === 'proposal') { answers.get(data.id)?.(data.proposal); answers.delete(data.id) }
      else if (data.type === 'error') { console.error('akış işçisi:', data.message); stopWorker() }
    }
    instance.onerror = () => { if (worker === instance) stopWorker() }
    instance.onmessageerror = () => { if (worker === instance) stopWorker() }
    watchInit()
    instance.postMessage({ type: 'init', seen: queue.healthy, flags: queue.flags })
  } catch (error) { console.error('akış işçisi başlatılamadı:', error); stopWorker() }
}
const askWorker = () => new Promise((resolve) => {
  if (!worker || !workerReady) { resolve(null); return }
  const id = ++asked
  const timer = setTimeout(() => { if (answers.has(id)) stopWorker() }, 15000)
  answers.set(id, (value) => { clearTimeout(timer); resolve(value) })
  try { worker.postMessage({ type: 'next', id }) } catch (error) {
    console.error('akış işçisine istek gönderilemedi:', error)
    stopWorker()
  }
})
async function topUp() {
  if (queue.queue.length) return
  if (workerReady) {
    setStatus('hazırlanıyor…')
    const pick = await askWorker()
    if (pick) { queue.queue.push({ seed: pick.seed, at: Date.now(), look: { novelty: pick.novelty, risk: pick.risk, wild: pick.wild } }); return }
  }
  const pick = explorer.propose(400)
  queue.queue.push({ seed: pick.seed, at: Date.now() })
}
async function loadQueue() {
  const { data: rows } = await supabase.from('dev_state').select('key,value').in('key', ['secim', 'akis'])
  const old = rows?.find((r) => r.key === 'secim')?.value
  const saved = rows?.find((r) => r.key === 'akis')?.value
  if (old?.version === 2) {
    await supabase.from('dev_state').upsert({ key: 'secim', value: { version: 1, lastDay: 0, queue: old.queue ?? [], history: old.legacy ?? [] }, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' })
  }
  const legacy = old?.version === 2 ? old.legacy ?? [] : old?.history ?? []
  queue = saved?.version === 2 ? saved : { version: 2, queue: [], seen: [], flags: [], legacy }
  // Everything ever looked at (old votes included) counts as seen; the queue
  // keeps only the bubble on screen, chosen fresh from what is known now.
  queue.healthy ??= [...legacy, ...queue.seen].map(({ seed }) => ({ seed }))
  queue.queue = queue.queue.slice(0, 1)
  explorer = createExplorer({ seen: queue.healthy, flags: queue.flags })
  if (mode === 'selection') startWorker()
  await topUp()
  await saveQueue()
}
// Status line under the stream: a short message and at most one action.
let statusHold = 0
function setStatus(text, actionLabel = '', action = null) {
  $('queue-status').textContent = text
  const button = $('status-action')
  button.hidden = !action
  button.textContent = actionLabel
  button.onclick = action
}
async function saveQueue() {
  const { error } = await supabase.from('dev_state').upsert({ key: 'akis', value: queue, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' })
  $('queue-status').dataset.error = error ? '1' : ''
}
function showQueue() {
  const entry = queue?.queue[0]
  const failed = $('queue-status').dataset.error === '1'
  if (failed) setStatus('kaydedilemedi', 'yeniden dene', async () => { await saveQueue(); showQueue() })
  else if (!statusHold) setStatus(`${queue?.healthy.length ?? 0} sağlıklı · ${queue?.flags.length ?? 0} işaretli`)
  $('next').disabled = !entry
  $('mark').disabled = !entry
  $('back').disabled = !queue?.seen.length
  if (entry && bubble && current?.seed !== entry.seed) { bubble.birth(entry.seed); bornAt = performance.now(); bakeMs = null }
  current = entry ? { seed: entry.seed, ...explorer.explain(entry.seed), look: entry.look ?? null } : null
  if (!$('info').hidden) renderInfo()
}
// healthy: looked at and not marked.
async function next(healthy = true) {
  if (mode !== 'selection' || !queue?.queue.length) return
  const entry = queue.queue.shift()
  queue.seen.push(entry)
  if (queue.seen.length > BACK_STEPS) queue.seen.shift()
  if (healthy) { queue.healthy.push({ seed: entry.seed }); explorer.noteSeen(entry.seed); worker?.postMessage({ type: 'seen', seed: entry.seed }) }
  $('next').disabled = $('mark').disabled = true
  await topUp()
  showQueue(); await saveQueue(); showQueue()
}
async function back() {
  const entry = queue?.seen.pop()
  if (!entry) return
  queue.queue.unshift(entry)
  showQueue(); await saveQueue(); showQueue()
}
// The bubble stays on screen while the reason is written.
function askMark() {
  if (mode !== 'selection' || !queue?.queue.length) return
  closeWindows()
  $('reason-text').value = ''
  $('reason').hidden = false
  $('reason-text').focus()
}
async function mark() {
  if ($('reason').hidden) return
  const reason = $('reason-text').value.trim()
  const seed = queue.queue[0]?.seed ?? null
  const snap = bubble?.snapshot?.()
  $('reason').hidden = true
  queue.flags.push({ seed, at: Date.now(), age: snap ? Math.round(snap.ageSeconds) : null, ...(reason ? { reason } : {}) })
  explorer.noteFlag(seed)
  worker?.postMessage({ type: 'flag', seed })
  await supabase.from('dev_notes').insert({ screen: 'baloncuk-akisi', body: `işaret: ${reason || '(neden yazılmadı)'}`, context: { seed, flag: true, age: snap ? Math.round(snap.ageSeconds) : null } })
  await next(false)
  // A few seconds to take the mark back (a mis-tap should cost nothing).
  clearTimeout(statusHold)
  setStatus('işaretlendi', 'geri al', () => undoMark(seed))
  statusHold = setTimeout(() => { statusHold = 0; showQueue() }, 6000)
}
async function undoMark(seed) {
  clearTimeout(statusHold); statusHold = 0
  const i = queue.flags.findLastIndex((f) => f.seed === seed)
  if (i < 0) return
  queue.flags.splice(i, 1)
  explorer = createExplorer({ seen: queue.healthy, flags: queue.flags })
  // Discard the worker's old mark memory as well as its prefetched candidate.
  stopWorker()
  startWorker()
  // The user may have navigated again while undo was available. Restore the
  // marked bubble itself, not whichever entry happens to be most recent.
  const queuedIndex = queue.queue.findIndex((entry) => entry.seed === seed)
  if (queuedIndex > 0) queue.queue.unshift(queue.queue.splice(queuedIndex, 1)[0])
  else if (queuedIndex < 0) {
    const markedIndex = queue.seen.findLastIndex((entry) => entry.seed === seed)
    if (markedIndex >= 0) queue.queue.unshift(queue.seen.splice(markedIndex, 1)[0])
  }
  showQueue(); await saveQueue(); showQueue()
  // Notes are append-only: the take-back is recorded next to the mark.
  await supabase.from('dev_notes').insert({ screen: 'baloncuk-akisi', body: 'işaret geri alındı', context: { seed, flag: false } })
}
$('reason-cancel').addEventListener('click', () => { $('reason').hidden = true })
$('reason-save').addEventListener('click', mark)
$('reason-text').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); mark() }
})
$('next').addEventListener('click', () => next())
$('back').addEventListener('click', back)
$('mark').addEventListener('click', askMark)
document.addEventListener('keydown', (event) => {
  if (mode !== 'selection' || windows.some((panel) => !panel.hidden)) return
  if (event.key === 'ArrowRight') next()
  else if (event.key === 'ArrowLeft') back()
})
// Edge strips take the swipe so the film itself stays free for touching:
// swipe left for the next bubble, right to go back.
for (const edge of document.querySelectorAll('[data-edge]')) {
  let start = null
  edge.addEventListener('pointerdown', (e) => { if (e.isPrimary) { start = { x: e.clientX, y: e.clientY }; edge.setPointerCapture(e.pointerId) } })
  edge.addEventListener('pointerup', (e) => {
    if (!start) return
    const dx = e.clientX - start.x, dy = e.clientY - start.y
    start = null
    if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.4) { if (dx < 0) next(); else back() }
  })
  edge.addEventListener('pointercancel', () => { start = null })
}

// ---- info: why this bubble, what it is, what it costs ----
let bornAt = performance.now()
let bakeMs = null
const frames = []
let lastFrame = performance.now()
;(function tick(now) {
  frames.push(now - lastFrame)
  lastFrame = now
  if (frames.length > 120) frames.shift()
  if (bakeMs === null && bubble?.debug?.uniforms?.uFullReady?.value === 1) bakeMs = now - bornAt
  requestAnimationFrame(tick)
})(performance.now())
const fmt = (n, d = 0) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d })
function row(label, value) {
  const li = document.createElement('li')
  const a = document.createElement('span'); a.textContent = label
  const b = document.createElement('span'); b.textContent = value
  li.append(a, b)
  return li
}
function renderInfo() {
  const snap = bubble?.snapshot?.()
  if (!snap) return
  const genome = createGenome(snap.seed)
  const why = []
  if (mode === 'selection' && current?.seed === snap.seed) {
    if (current.look) why.push(row('görüntüde yenilik', `%${fmt(current.look.novelty * 100)}${current.look.wild ? ' · serbest aday' : ''}`))
    why.push(row(current.look ? 'genomda yenilik' : 'yenilik', `%${fmt(current.novelty * 100)}`))
    why.push(row('hatalı bölgeye yakınlık', `%${fmt(current.risk * 100)}`))
    for (const n of current.news) why.push(row(`az gördüğün · ${n.label}`, `%${fmt(n.share * 100)} benzer`))
    if (!current.news.length) why.push(row('ilk baloncuk', 'henüz karşılaştırma yok'))
  } else why.push(row('mod', 'güncel motor · rastgele'))
  $('info-why').replaceChildren(...why)

  const mean = thicknessAt(genome, snap.ageSeconds).meanNm
  const tech = familyWords(genome).map((w) => { const [k, ...v] = w.split(': '); return row(k, v.join(': ')) })
  // Stage colours are named in water-film terms: a denser film shows each
  // colour on a thinner film (optical thickness n·d).
  tech.push(row('evre', `${ageStage(mean * (genome.filmIor ?? 1.333) / 1.333)} · ${fmt(mean)} nm`))
  tech.push(row('ışık · kırılma', `${genome.light ?? '—'} · n ${fmt(genome.filmIor ?? 1.333, 3)}`))
  tech.push(row('doğum kalınlığı', `${fmt(genome.birthNm)} nm`))
  tech.push(row('akış hızı', fmt(genome.flowSpeed, 3)))
  tech.push(row('nadir', rareNames(genome).join(', ') || 'yok'))
  tech.push(row('yaş', `${fmt(snap.ageSeconds)} sn`))
  const idRow = row('kimlik', snap.seed)
  const copy = document.createElement('button')
  copy.className = 'link'
  copy.textContent = 'kopyala'
  copy.onclick = async () => { try { await navigator.clipboard.writeText(snap.seed); copy.textContent = 'kopyalandı' } catch { copy.textContent = 'kopyalanamadı' } }
  idRow.append(copy)
  tech.push(idRow)
  $('info-tech').replaceChildren(...tech)

  const sorted = [...frames].sort((a, b) => a - b)
  const avg = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length)
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? avg
  const r = bubble.debug?.renderer
  const cost = [
    row('kare hızı', `${fmt(1000 / avg)} fps`),
    row('kare süresi', `${fmt(avg, 1)} ms · en yavaş %5: ${fmt(p95, 1)} ms`),
    row('çözünürlük', r ? `${fmt(r.getPixelRatio(), 2)}x / ekran ${fmt(devicePixelRatio, 2)}x` : '—'),
    row('çizim', r ? `${r.info.render.calls} çağrı · ${fmt(r.info.render.triangles)} üçgen` : '—'),
    row('gpu dokuları', r ? `${r.info.memory.textures} doku` : '—'),
    row('ince doku hazırlama', bakeMs === null ? 'sürüyor…' : `${fmt(bakeMs)} ms`),
  ]
  $('info-cost').replaceChildren(...cost)

  const flags = queue?.flags ?? []
  const ready = engineReadiness(flags)
  const marks = flagReport(flags).map((g) => row(g.label, `${g.count} işaret · ${g.clusters.length} bölge`))
  marks.push(row('gerçek motora geçiş', ready.ready ? 'hazır · onayını bekliyor' : `${ready.marks}/${ready.needed} işaret`))
  $('info-marks').replaceChildren(...marks)
}
setInterval(() => { if (!$('info').hidden) renderInfo() }, 1000)

// ---- engines: the fixed one, or a past one on the same seed, full screen ----
for (const engine of PAST_ENGINES) {
  const button = document.createElement('button')
  button.className = 'item feature'
  button.dataset.engine = engine.id
  button.disabled = true
  const name = document.createElement('span')
  name.textContent = engine.name
  const note = document.createElement('span')
  note.textContent = engine.note
  button.append(name, note)
  button.addEventListener('click', () => {
    if (!member) return
    closeWindows(); lastButton?.focus()
    switchEngine(engine.id)
  })
  $('past-engines').append(button)
}
let engineSwap = Promise.resolve()
let engineHintTimer = 0
function switchEngine(id) {
  engineSwap = engineSwap.then(async () => {
    if (id === engineId && bubble) return
    if (id) { mode = 'motor'; $('choices').hidden = true; for (const edge of document.querySelectorAll('[data-edge]')) edge.hidden = true; hint.hidden = false; stopWorker() }
    const seed = bubble?.genome?.seed ?? newSeed()
    // A fresh canvas: each engine makes its own WebGL renderer.
    bubble?.dispose()
    bubble = null
    const old = $('bubble')
    const canvas = old.cloneNode(false)
    old.replaceWith(canvas)
    try {
      bubble = id ? await createPastEngine(id, { canvas, seed }) : createBubbleExperience({ canvas, seed })
      engineId = id
    } catch (error) {
      hint.textContent = 'bu motor açılamadı.'
      console.error(error)
      if (id) return switchEngine(null)
    }
    for (const el of document.querySelectorAll('[data-engine], [data-mode="motor"]')) el.classList.toggle('is-current', (el.dataset.engine ?? null) === engineId)
    applyTema()
    // Which engine is on screen: said once, then the hint fades as on load.
    const shown = pastEngine(engineId)
    hint.textContent = (shown ? `${shown.name} · ${shown.note}` : 'sabit motor') + (shown && lightWanted ? ' · aydınlık yok' : '')
    hint.classList.remove('is-hidden')
    clearTimeout(engineHintTimer)
    engineHintTimer = setTimeout(() => hint.classList.add('is-hidden'), 4000)
    bornAt = performance.now(); bakeMs = null; current = null
  })
  return engineSwap
}

// Local check without signing in (vite dev only, not in the build).
if (import.meta.env.DEV) { window.__devEngine = switchEngine; window.__devBubble = () => bubble }

function setMode(next) {
  if (engineId) { switchEngine(null).then(() => setMode(next)); return }
  mode = next
  const selection = mode === 'selection'
  $('choices').hidden = !selection
  for (const edge of document.querySelectorAll('[data-edge]')) edge.hidden = !selection
  hint.hidden = selection
  if (selection) { startWorker(); showQueue() }
  else { stopWorker(); bubble?.birth(newSeed()); bornAt = performance.now(); bakeMs = null; current = null }
}
for (const button of document.querySelectorAll('[data-mode]')) button.addEventListener('click', () => {
  if (!member) return
  setMode(button.dataset.mode)
  closeWindows(); lastButton?.focus()
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopWorker()
  else if (mode === 'selection' && queue && member) startWorker()
})
window.addEventListener('pagehide', () => { clearTimeout(hintTimer); clearTimeout(engineHintTimer); stopWorker(); bubble?.dispose() }, { once: true })
