// One approved engine (Lu 2026-12-11): every bubble surface comes through
// src/bubble/engine.js. Past engines live only in /dev's motorlar comparison.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else out.push(path)
  }
  return out
}
const rel = (p) => relative(root, p)

test('surfaces import the engine only through src/bubble/engine.js', () => {
  const offenders = []
  for (const dir of ['src', 'dev', 'ios', 'kart'].map((d) => join(root, d)).filter(existsSync)) {
    for (const file of walk(dir)) {
      const r = rel(file)
      if (!/\.(m?js|jsx|html)$/.test(r)) continue
      if (r.startsWith('src/bubble/core/') || r === 'src/bubble/engine.js') continue
      if (r.startsWith('src/dev/motorlar/')) continue // past engines, chosen in /dev only
      if (/core\/bubbleExperience(\.js)?['"]/.test(readFileSync(file, 'utf8'))) offenders.push(r)
    }
  }
  assert.deepEqual(offenders, [], 'import createBubble from src/bubble/engine.js instead')
})

test('past engine copies exist only under src/dev/motorlar', () => {
  const copies = walk(join(root, 'src'))
    .map(rel)
    .filter((r) => r.endsWith('/bubbleExperience.js') && r !== 'src/bubble/core/bubbleExperience.js')
  assert.ok(copies.every((r) => r.startsWith('src/dev/motorlar/')), copies.join(', '))
})

// Frozen builds in public/ carry their own old engine. These were built before
// the rule and still serve pages; each waits for Lu's decision (rebuild on the
// approved engine, or retire). No new one may appear.
const FROZEN_WAITING = ['bubble-galeri', 'bubble-karsilastir', 'bubble-kimlik', 'bubble-lab', 'bubblefeed', 'meetbubble']
test('no new frozen engine builds in public/', () => {
  const pub = join(root, 'public')
  const found = readdirSync(pub).filter((d) => {
    const dir = join(pub, d)
    if (!statSync(dir).isDirectory()) return false
    return walk(dir).some((f) => f.endsWith('.js') && /uEnvIntensity|FILM_OPTICAL/.test(readFileSync(f, 'utf8')))
  })
  assert.deepEqual(found.filter((d) => !FROZEN_WAITING.includes(d)), [])
})
