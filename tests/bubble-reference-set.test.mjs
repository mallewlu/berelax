import assert from 'node:assert/strict'
import test from 'node:test'
import { createGenome } from '../src/bubble/core/genome.js'
import { BUBBLE_REFERENCES, bubbleReference } from '../src/bubble/core/referenceSet.js'

test('the visual reference set is stable, unique and covers the intended extremes', () => {
  assert.equal(BUBBLE_REFERENCES.length, 12)
  assert.equal(new Set(BUBBLE_REFERENCES.map(({ id }) => id)).size, 12)
  assert.equal(new Set(BUBBLE_REFERENCES.map(({ seed }) => seed)).size, 12)

  const genomes = Object.fromEntries(BUBBLE_REFERENCES.map(({ id, seed }) => [id, createGenome(seed)]))
  assert.ok(genomes.calm.flowSpeed < genomes.turbulent.flowSpeed)
  assert.ok(genomes.pastel.birthNm > 1700)
  assert.ok(genomes.thin.birthNm < 400)
  assert.ok(genomes.vivid.birthNm > 500 && genomes.vivid.birthNm < 700)
  assert.ok(genomes.bands.rare.includes('perfectBands'))
  assert.ok(genomes.eye.rare.includes('eye'))
  assert.ok(genomes.ghost.rare.includes('ghost'))
  assert.ok(genomes['early-black'].rare.includes('earlyBlack'))
  assert.ok(genomes.plumes.rare.includes('plumeStorm'))
  assert.ok(genomes.giant.rare.includes('giant'))
  assert.ok(genomes.baby.rare.includes('baby'))
  assert.equal(bubbleReference('missing'), null)
})
