import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SPOTS, SEED, SPOT_MARGIN, SIZES, spotById, spotsOf, viewStats } from '../tools/scenery-lab/spots.mjs'
import { generatePiece } from '../renderer/wilds/piece.js'
import { pieceOfSpot } from '../tools/scenery-lab/piece.mjs'
import { PIECE, pieceBiome } from '../renderer/wilds/layout.js'
import { isWalkable } from '../renderer/systems/entities.js'

test('the gallery has its spots, each with its own id: the first six of round 1, then the other lands', () => {
  assert.deepEqual(spotsOf('woods').map(s => s.id), ['deep', 'edge', 'trail', 'village', 'autumn', 'marsh', 'foothill', 'coast', 'oasis'])
  assert.deepEqual(spotsOf('mountains').map(s => s.id), ['foothill', 'range', 'mrim', 'pass', 'cave', 'lake', 'mdesert'])
  assert.equal(spotsOf('all').length, new Set(SPOTS.map(s => s.id)).size)
  assert.deepEqual(spotsOf('deep'), [])
  assert.ok(spotById('deep') === SPOTS[0])
  assert.equal(spotById('nowhere'), null)
})

test('a desktop view never leaves the spot\'s piece', () => {
  assert.ok(SPOT_MARGIN * 32 >= SIZES.desktop.w / 2)
  for (const s of SPOTS) for (const v of [s.x, s.y]) assert.ok(v >= SPOT_MARGIN && v <= PIECE - SPOT_MARGIN, s.id)
})

test('every spot stands on walkable ground in the land its title says, among trees', () => {
  for (const s of SPOTS) {
    const piece = pieceOfSpot(SEED, s)
    const c = piece.cells[s.y][s.x]
    assert.ok(isWalkable(c.tile, c), `${s.id} is not walkable`)
    assert.equal(pieceBiome(SEED, s.wx, s.wy), s.land, s.id)
    if (s.set === 'mountains') {
      // a mountain spot has a fifth of its view under rock
      let mass = 0
      for (let j = s.y - 11; j < s.y + 11; j++) for (let i = s.x - 20; i < s.x + 20; i++) if (piece.cells[j][i].overlay?.startsWith('ow_mtn_lat')) mass++
      assert.ok(mass / 880 > 0.2, `${s.id} has little rock`)
    } else if (s.set === 'village') {
      // a village spot has buildings, fences or props in view
      let kit = 0
      for (let j = s.y - 11; j < s.y + 11; j++) for (let i = s.x - 20; i < s.x + 20; i++) if (/^ow_(house|roof|fence|well|tent|ruin|prop_|brick|castle)/.test(piece.cells[j][i].overlay ?? '')) kit++
      assert.ok(kit >= 12, `${s.id} holds little of the village kit (${kit})`)
    } else if (s.set === 'ground') {
      // a ground spot is mostly open grass and bare earth
      const v = viewStats(piece.cells, s.x, s.y)
      assert.ok(v.open + v.paths > 0.5, `${s.id} has little open ground`)
    } else if (s.set === 'water') {
      // a water spot has water in view, and banks
      let wet = 0, rim = 0
      for (let j = s.y - 11; j < s.y + 11; j++) for (let i = s.x - 20; i < s.x + 20; i++) {
        const g = piece.cells[j][i].skin ?? ''
        if (/^ow_(water|pond_|shore_|mud_)/.test(g)) wet++
        if (/^ow_(pond_|shore_|mud_|bank_)/.test(g)) rim++
      }
      assert.ok(wet / 880 > 0.05 && rim >= 20, `${s.id} holds little water (${wet} cells, ${rim} of bank)`)
    } else if (s.set === 'bridges') {
      // a bridge spot has a bridge's deck in view
      let deck = 0
      for (let y = s.y - 11; y < s.y + 11; y++) for (let x = s.x - 20; x < s.x + 20; x++) if ((piece.cells[y]?.[x]?.overlay ?? '').startsWith('ow_pier_deck_')) deck++
      assert.ok(deck >= 6, `${s.id} holds no bridge (${deck} deck cells)`)
    } else if (s.set === 'desert') {
      // a desert spot is mostly sand, hardpan and the desert's ways
      let dry = 0
      for (let y = s.y - 11; y < s.y + 11; y++) for (let x = s.x - 20; x < s.x + 20; x++) if (/^ow_(sand|dune|hardpan|path_sand|road_sand|pave_sand)/.test(piece.cells[y]?.[x]?.skin ?? '')) dry++
      assert.ok(dry / 880 > 0.4, `${s.id} holds little desert (${dry} cells)`)
    } else if (s.set === 'roads') {
      // a roads spot stands on a road or a village's street, with a good stretch of it (or of the city's streets) in view
      assert.match(c.skin ?? '', /^ow_(road_|cobble|pave)/, `${s.id} is not on a road`)
      let way = 0
      for (let y = s.y - 11; y < s.y + 11; y++) for (let x = s.x - 20; x < s.x + 20; x++) if (/^ow_(road_|cobble|pave|city_pave)/.test(piece.cells[y]?.[x]?.skin ?? '')) way++
      assert.ok(way >= 60, `${s.id} holds little road (${way} cells)`)
    } else if (!s.sparse) assert.ok(viewStats(piece.cells, s.x, s.y).trees > 0.15, `${s.id} has few trees`)
  }
  const stats = id => { const s = spotById(id); return viewStats(generatePiece(SEED, s.wx, s.wy).cells, s.x, s.y) }
  assert.ok(stats('deep').trees > 0.45)
  assert.ok(stats('trail').paths > 0.05)
})
