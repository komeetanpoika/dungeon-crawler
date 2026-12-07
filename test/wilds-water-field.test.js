// The water of the frame, as a pure function of the world tile: what lets an
// edge decide where its gate goes and whether water shuts it, the same from
// both pieces and whatever either was dealt (wilds/gates.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTerrain } from '../renderer/wilds/terrain.js'
import { PIECE, FRAME, MARGIN, biomeSampler } from '../renderer/wilds/layout.js'
import { worldWet, wetBy } from '../renderer/wilds/water-field.js'

const SEED = 7
// lake country, sea country and home; each in two deals
const PIECES = [[0, 0], [2, 3], [-4, 0], [4, 2], [-1, -2]]

test('worldWet is rawKind\'s water in every frame and margin cell, whatever the deal', () => {
  let asked = 0, wrong = 0, wet = 0
  for (const [wx, wy] of PIECES) for (const deal of [0, 2]) {
    const t = makeTerrain(SEED, wx, wy, deal)
    const X0 = wx * PIECE, Y0 = wy * PIECE
    for (let y = -MARGIN; y < PIECE + MARGIN; y++) for (let x = -MARGIN; x < PIECE + MARGIN; x++) {
      const inner = x >= 0 && y >= 0 && x < PIECE && y < PIECE && Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) >= FRAME
      if (inner) continue
      asked++
      const a = t.rawKind(x, y) === 'water', b = worldWet(SEED, X0 + x, Y0 + y)
      if (a) wet++
      if (a !== b) wrong++
    }
  }
  assert.ok(wet > 1000, `the sample holds water (${wet} wet cells of ${asked})`)
  assert.equal(wrong, 0, `${wrong} of ${asked} frame cells disagree`)
})

test('a sampler gives the same answers as the lone call', () => {
  const country = biomeSampler(SEED, 2 * PIECE - 10, 3 * PIECE - 10, 3 * PIECE + 10, 4 * PIECE + 10)
  let wrong = 0
  for (let Y = 3 * PIECE - 10; Y <= 4 * PIECE + 10; Y += 3) for (let X = 2 * PIECE - 10; X <= 3 * PIECE + 10; X += 3)
    if (worldWet(SEED, X, Y, country) !== worldWet(SEED, X, Y)) wrong++
  assert.equal(wrong, 0)
})

test('the thresholds: sea is wetter than the woods, desert and mountains never wet', () => {
  assert.equal(wetBy('sea', 0.5, 0), true)
  assert.equal(wetBy('forest', 0.5, 0), false)
  assert.equal(wetBy('forest', 0.8, 0), true)
  assert.equal(wetBy('marsh', 0, 0.7), true)
  assert.equal(wetBy('marsh', 0.99, 0.5), false)
  assert.equal(wetBy('desert', 1, 1), false)
  assert.equal(wetBy('mountain', 1, 1), false)
})
