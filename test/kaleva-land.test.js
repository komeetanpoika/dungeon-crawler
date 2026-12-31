// What the Kalevanlinna map's countries share (renderer/pocket/kaleva-land.js):
// the strand's beds as kinds of ground, the passes that draw banks and edges kept
// off them, and the pier into water on a small map.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MOSS, PEAT, bedded, groundName, keepBeds, kindAt, kindFor, kindOf, layNamed, pierInto, pondDisc, setKind, setShade, toneCells, wetAt } from '../renderer/pocket/kaleva-land.js'
import { BEDS, plainFor } from '../renderer/data/strand-beds.js'
import { cellsOf } from '../renderer/pocket/outside.js'
import { MapBuilder, isWaterSkin, mulberry32, shoreline } from '../renderer/terrain/lib.js'
import { stampGroundEdge, stampMountainRim } from '../renderer/terrain/mountain.js'
import { stampSandEdge } from '../renderer/terrain/beach.js'

const ALL = ['sea', 'shoal', 'wet', 'dry', 'salt', 'heath', 'rock']
const land = (w, h, ground) => {
  const b = new MapBuilder('t', 'pocket', 'pocket', w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.g(x, y, ground)
  return b
}
const lay = (b, x, y, bed) => { b.g(x, y, plainFor(bed, x, y)); setKind(b, x, y, kindFor(bed)) }
const finished = b => { const map = cellsOf(b); toneCells(map, b); return map }

test('the strand\'s seven grounds are kinds 3 to 9: in a name, laid by it, and a finished cell\'s bed', () => {
  assert.deepEqual(BEDS, ALL)
  const b = land(12, 5, 'ow_dirt_0'), again = land(12, 5, 'ow_grass_0')
  ALL.forEach((bed, i) => {
    const x = 2 + i, skin = plainFor(bed, x, 2)
    lay(b, x, 2, bed)
    assert.equal(kindAt(b, x, 2), 3 + i)
    assert.equal(groundName(b, x, 2), `${skin}~${bed}`)
    assert.deepEqual(kindOf(`${skin}~${bed}`), { skin, kind: 3 + i })
    layNamed(again, x, 2, `${skin}~${bed}`)
    assert.deepEqual([again.palette[again.ground[2][x]], kindAt(again, x, 2)], [skin, 3 + i])
  })
  const map = finished(b)
  map.forEach((row, y) => row.forEach((c, x) => {
    const bed = y === 2 ? ALL[x - 2] : undefined
    assert.equal(c.bed, bed, `${x},${y}`)
    assert.ok(!('tone' in c) && (bed || !('bed' in c)), `${x},${y}: ${JSON.stringify(c)}`)
  }))
})

test('peat, moss and dark water keep their tones beside the beds, and no bank or rim takes a bed for either', () => {
  // a bank with a bed two tiles off, one with peat there as well, and the rim of bare stone among heath with a corner of moss
  const b = land(26, 7, 'ow_road_sand_0')
  b.g(3, 3, 'ow_bank_grass_n_u'); lay(b, 5, 3, 'heath'); lay(b, 1, 3, 'rock')
  b.g(11, 3, 'ow_bank_grass_n_u'); lay(b, 13, 3, 'dry'); b.g(9, 3, 'ow_dirt_0'); setKind(b, 9, 3, PEAT)
  b.g(20, 3, 'ow_mtn_edge_1_0_1')
  for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (u || v) lay(b, 20 + u, 3 + v, 'heath')
  b.g(19, 2, 'ow_grass_0'); setKind(b, 19, 2, MOSS)
  b.g(24, 5, 'ow_water_0'); b.block(24, 5); setShade(b, 24, 5, 4)
  const map = finished(b)
  assert.equal(map[3][3].tone, undefined, 'the bank with beds alone')
  assert.equal(map[3][11].tone, 'p', 'the bank with peat')
  assert.equal(map[3][20].tone, undefined, 'the rim: more lawn than moss, the heath among it')
  assert.equal(map[5][24].tone, 'w4')
  assert.deepEqual([map[3][9].tone, map[2][19].tone], ['p', 'm'])
  assert.deepEqual([map[3][3].bed, map[3][11].bed, map[3][20].bed, map[3][5].bed], [undefined, undefined, undefined, 'heath'])
})

// Water, sand, lawn, earth and a hill as the game's own country has them, side by
// side in bands, and the strand's grounds over the right half of it.
function shore(beds) {
  const b = land(44, 30, 'ow_sand_ripple_0')
  for (let y = 0; y < 30; y++) for (let x = 0; x < 44; x++) {
    const wobble = (x * 7 + y * 5) % 4 < 2 ? 1 : 0
    if (y < 6 + wobble) { b.g(x, y, `ow_water_${(x + y) & 1}`); b.block(x, y) }
    else if (y > 12 + wobble && y < 19) b.g(x, y, 'ow_grass_0')
    else if (y >= 19) b.g(x, y, y > 24 ? 'ow_mtn_ground_0' : 'ow_dirt_0')
    if (y > 25 && x % 12 > 2 && x % 12 < 9) b.p(x, y, 'ow_mtn_lat_0_0')
    if (beds && x >= 22 + wobble && (x + y) % 11) lay(b, x, y, ALL[(x >> 2) % 7])
  }
  return b
}
const passes = b => { stampMountainRim(b, mulberry32(5)); stampGroundEdge(b); stampSandEdge(b); shoreline(b) }
const cell = (b, x, y) => [b.palette[b.ground[y][x]], b.prop[y][x] < 0 ? null : b.palette[b.prop[y][x]], b.walkG[y][x]].join(' ')

test('what draws banks and edges leaves every bed and the cells round one as they are, and draws the rest as ever', () => {
  const before = shore(true), alone = shore(true), kept = shore(true)
  passes(alone)
  keepBeds(kept, () => passes(kept))
  let beds = 0, spared = 0, drawn = 0
  for (let y = 0; y < 30; y++) for (let x = 0; x < 44; x++) {
    let by = false
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) by ||= kindAt(before, x + u, y + v) > MOSS
    assert.equal(bedded(before, x, y), by, `${x},${y}`)
    assert.equal(cell(kept, x, y), cell(by ? before : alone, x, y), `${x},${y}`)
    if (by) { beds++; if (cell(alone, x, y) !== cell(before, x, y)) spared++ } else if (cell(alone, x, y) !== cell(before, x, y)) drawn++
  }
  assert.ok(beds > 500 && spared > 40 && drawn > 40, `${beds} on or by a bed, ${spared} of them the passes would have drawn; ${drawn} others drawn`)
})

test('a land with no bed is drawn as the passes draw it', () => {
  const alone = shore(false), kept = shore(false)
  setKind(kept, 5, 15, MOSS); setKind(kept, 6, 21, PEAT)
  assert.ok(!bedded(kept, 5, 15) && !bedded(alone, 5, 15), 'peat and moss are none')
  passes(alone)
  keepBeds(kept, () => passes(kept))
  for (let y = 0; y < 30; y++) for (let x = 0; x < 44; x++) assert.equal(cell(kept, x, y), cell(alone, x, y), `${x},${y}`)
})

test('the pier runs from the bank to two short of the middle over open water, the lairs round its end', () => {
  const b = land(40, 30, 'ow_dirt_0')
  const at = (u, v) => ({ x: 5 + u, y: 15 + v })
  pondDisc(b, at, 10, 8, 570)
  const points = pierInto(b, at, 10)
  assert.deepEqual(points.map(p => p.label), ['pier end', 'pier bank', 'lair 1', 'lair 2', 'lair 3', 'lair 4', 'lair 5'])
  assert.deepEqual([points[0].x, points[0].y, points[1].x, points[1].y], [13, 15, 5, 15])
  for (let x = 6; x <= 13; x++) {
    assert.equal(b.palette[b.prop[15][x]], 'ow_pier_log', `${x}`)
    assert.ok(b.walkable(x, 15) && wetAt(b, x, 15), `${x}: a plank over water`)
  }
  for (const p of points.slice(2)) assert.ok(isWaterSkin(b.palette[b.ground[p.y][p.x]]) && !b.walkable(p.x, p.y), `${p.label}: open water`)
  assert.ok(isWaterSkin(b.palette[b.ground[15][15]]) && !wetAt(b, 2, 15), 'the middle is water and behind the bank is land')
})
