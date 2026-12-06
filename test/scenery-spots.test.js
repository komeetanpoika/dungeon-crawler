import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SPOTS, SEED, SPOT_MARGIN, SIZES, spotById, viewStats } from '../tools/scenery-lab/spots.mjs'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE, pieceBiome } from '../renderer/wilds/layout.js'
import { isWalkable } from '../renderer/systems/entities.js'

test('the gallery has its spots, each with its own id: the first six of round 1, then the other lands', () => {
  assert.deepEqual(SPOTS.map(s => s.id), ['deep', 'edge', 'trail', 'village', 'autumn', 'marsh', 'foothill', 'coast', 'oasis'])
  assert.ok(spotById('deep') === SPOTS[0])
  assert.equal(spotById('nowhere'), null)
})

test('a desktop view never leaves the spot\'s piece', () => {
  assert.ok(SPOT_MARGIN * 32 >= SIZES.desktop.w / 2)
  for (const s of SPOTS) for (const v of [s.x, s.y]) assert.ok(v >= SPOT_MARGIN && v <= PIECE - SPOT_MARGIN, s.id)
})

test('every spot stands on walkable ground in the land its title says, among trees', () => {
  for (const s of SPOTS) {
    const piece = generatePiece(SEED, s.wx, s.wy)
    const c = piece.cells[s.y][s.x]
    assert.ok(isWalkable(c.tile, c), `${s.id} is not walkable`)
    assert.equal(pieceBiome(SEED, s.wx, s.wy), s.land, s.id)
    if (!s.sparse) assert.ok(viewStats(piece.cells, s.x, s.y).trees > 0.15, `${s.id} has few trees`)
  }
  const stats = id => { const s = spotById(id); return viewStats(generatePiece(SEED, s.wx, s.wy).cells, s.x, s.y) }
  assert.ok(stats('deep').trees > 0.45)
  assert.ok(stats('trail').paths > 0.05)
})
