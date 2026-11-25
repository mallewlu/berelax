import assert from 'node:assert/strict'
import test from 'node:test'
import { createGenome } from '../src/bubble/core/genome.js'

// The genome's cause-effect links must follow real film physics. These tests
// compare bubbles born under opposite conditions; each link must point the
// physical way by a clear margin.

const all = Array.from({ length: 30000 }, (_, i) => createGenome(`seed-${i}`))
const where = (test) => all.filter(test)
const share = (list, test) => list.filter(test).length / Math.max(1, list.length)
const mean = (list, value) => list.reduce((sum, g) => sum + value(g), 0) / Math.max(1, list.length)
const birth = (key, lo, hi) => (g) => g.birth[key] >= lo && g.birth[key] <= hi

test('warm, dry air drives convection plumes; cold humid air suppresses them', () => {
  const warmDry = where((g) => g.birth.thermal > 0.6 && g.birth.humidity < 0.4)
  const coldHumid = where((g) => g.birth.thermal < 0.15 && g.birth.humidity > 0.6)
  assert.ok(share(warmDry, (g) => g.character === 'tüy') > 3 * share(coldHumid, (g) => g.character === 'tüy'))
})

test('still air stratifies into bands, drafts marble the film', () => {
  const still = where(birth('draft', 0, 0.2))
  const draughty = where(birth('draft', 0.7, 1))
  assert.ok(share(still, (g) => g.character === 'katman') > 3 * share(draughty, (g) => g.character === 'katman'))
  assert.ok(share(draughty, (g) => g.character === 'mermer') > 3 * share(still, (g) => g.character === 'mermer'))
})

test('capillarity: runny film is hairier, glycerin and surfactant calm it', () => {
  assert.ok(mean(where(birth('glycerin', 0, 0.15)), (g) => g.hair) > mean(where(birth('glycerin', 0.6, 1)), (g) => g.hair) + 0.15)
  assert.ok(mean(where(birth('surfactant', 0, 0.35)), (g) => g.hair) > mean(where(birth('surfactant', 0.65, 1)), (g) => g.hair))
})

test('drainage placement follows viscosity in still air', () => {
  const runny = where((g) => g.birth.glycerin < 0.2 && g.birth.draft < 0.6)
  const viscous = where((g) => g.birth.glycerin > 0.55 && g.birth.draft < 0.6)
  assert.ok(share(runny, (g) => g.familyDigits[5] === 2) > 0.8) // alt havuz
  assert.ok(share(viscous, (g) => g.familyDigits[5] === 1) > 0.8) // ince tepe
})

test('surfactant (micelles) makes films stratify into sharper colour domains', () => {
  assert.ok(mean(where(birth('surfactant', 0.65, 1)), (g) => g.familyDigits[6]) > mean(where(birth('surfactant', 0, 0.35)), (g) => g.familyDigits[6]) + 1)
})

test('glycerin slows the film flow', () => {
  assert.ok(mean(where(birth('glycerin', 0, 0.15)), (g) => g.flowSpeed) > mean(where(birth('glycerin', 0.6, 1)), (g) => g.flowSpeed))
})
