import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BUBBLE_STATE_VERSION,
  GENOME_VERSION,
  RENDER_VERSION,
  bubbleClock,
  createBubbleIdentity,
  ownBubble,
  parseBubbleIdentity,
  serializeBubbleIdentity,
} from '../src/bubble/core/bubbleIdentity.js'

test('a Bubble identity round-trips without changing its individual', () => {
  const identity = createBubbleIdentity({ seed: '0123456789abcdef', birthAtMs: 1000, ownedAtMs: 5000 })
  assert.deepEqual(parseBubbleIdentity(serializeBubbleIdentity(identity)), identity)
  assert.equal(identity.stateVersion, BUBBLE_STATE_VERSION)
  assert.equal(identity.genomeVersion, GENOME_VERSION)
  assert.equal(identity.renderVersion, RENDER_VERSION)
})

test('the clock resumes from birth and ownership timestamps', () => {
  const identity = createBubbleIdentity({ seed: 'clock', birthAtMs: 10_000, ownedAtMs: 25_000 })
  assert.deepEqual(bubbleClock(identity, 40_000), { ageSeconds: 30, ownedAtSeconds: 15 })
})

test('ownership is immutable and cannot predate birth', () => {
  const born = createBubbleIdentity({ seed: 'owned', birthAtMs: 10_000 })
  const owned = ownBubble(born, 5_000)
  assert.equal(owned.ownedAtMs, 10_000)
  assert.equal(ownBubble(owned, 99_000), owned)
})

test('unknown, corrupt and incomplete identities fail closed', () => {
  assert.equal(parseBubbleIdentity('{oops'), null)
  assert.equal(parseBubbleIdentity({ stateVersion: 999, seed: 'old' }), null)
  assert.equal(parseBubbleIdentity({ stateVersion: 1 }), null)
})
