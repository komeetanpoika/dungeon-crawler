// The bridges as the game draws them (round 7, stage 2): a road crosses on
// stone, a trail on timber, and the longer timber bridges have a handrail.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { BRIDGES, BRIDGE_PICTURES, BRIDGE_TILES, lieOf } from '../renderer/data/scenery-bridges.js'
import { DECK_SHADE } from '../renderer/data/scenery-water-decks.js'
import { sceneryOf, artOf, nearOf, fitsBox } from '../renderer/scenery/place.js'
import { pictureBox } from '../renderer/scenery/pictures.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { spotsOf, SEED } from '../tools/scenery-lab/spots.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const onDisk = tile => fs.existsSync(path.join(TILES, `${tile}.png`))
const LOOK = BRIDGES.crossings

// A map of open water with land where `land(x, y)` says so, and deck on the
// cells of `decks` ([x0, y0, x1, y1] rectangles, both ends included). `on`
// names other overlays as { 'x,y': name }. `land` may name the ground it is.
function sea(w, h, land, decks, on = {}) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
    const deck = decks.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)
    const ground = !deck && land(x, y)   // (true: grass; or the ground's own name)
    return { skin: ground ? (typeof ground === 'string' ? ground : 'ow_grass_0') : 'ow_water_0', ...(deck && { overlay: 'ow_pier_deck_v_0' }), ...(on[`${x},${y}`] && { overlay: on[`${x},${y}`] }) }
  }))
}
// a bridge east to west over a sound: land west of x 4 and east of x `4 + long - 1`
const sound = (long, lanes, on) => sea(20, 16, x => x < 4 || x > 3 + long, [[4, 6, 3 + long, 5 + lanes]], on)
// a bridge north to south over one: land north of y 4 and south of it
const strait = (long, lanes) => sea(16, 20, (x, y) => y < 4 || y > 3 + long, [[6, 4, 5 + lanes, 3 + long]])
const lie = (map, x, y) => lieOf(nearOf(artOf(map), x, y))
const art = (map, x, y) => LOOK.art(nearOf(artOf(map), x, y), map[y][x].overlay)
const pics = (map, x, y, ground = LOOK.ground) => sceneryOf({ recipes: {}, ground }, artOf(map), x, y, x, y, SEED).map(i => i.pic)
const allPics = map => map.flatMap((row, y) => row.flatMap((_, x) => pics(map, x, y)))

test('a deck cell knows the way its bridge runs, and what lies on each side of it', () => {
  const ew = sound(6, 2)
  assert.deepEqual(lie(ew, 6, 6), { b: 'v', road: false, n: 1, e: 0, s: 0, w: 0 })
  assert.deepEqual(lie(ew, 6, 7), { b: 'v', road: false, n: 0, e: 0, s: 1, w: 0 })
  assert.deepEqual(lie(ew, 4, 6), { b: 'v', road: false, n: 1, e: 0, s: 0, w: 2 }, 'the west end comes ashore')
  assert.deepEqual(lie(ew, 9, 7), { b: 'v', road: false, n: 0, e: 2, s: 1, w: 0 })
  const ns = strait(6, 2)
  assert.deepEqual(lie(ns, 6, 6), { b: 'h', road: false, n: 0, e: 0, s: 0, w: 1 })
  assert.deepEqual(lie(ns, 7, 4), { b: 'h', road: false, n: 2, e: 1, s: 0, w: 0 })
  assert.equal(lie(ew, 2, 6), null, 'not a deck cell')
})

test('three cells across is a road\'s bridge, to the tip of a lane that runs on past the others', () => {
  const road = sound(8, 3)
  for (let x = 4; x <= 11; x++) for (let y = 6; y <= 8; y++) assert.equal(lie(road, x, y).road, true, `${x},${y}`)
  // the north lane three cells longer at its east end (a slanted bank)
  const stepped = sea(24, 16, x => x < 4, [[4, 6, 14, 6], [4, 7, 11, 8]])
  for (let x = 4; x <= 14; x++) assert.equal(lie(stepped, x, 6).road, true, `the long lane at ${x}`)
  assert.equal(lie(sound(8, 2), 6, 6).road, false)
  assert.equal(lie(sound(8, 1), 6, 6).road, false)
})

test('a road\'s bridge is a road\'s where some of its lanes lie on the bank: the road\'s own ground counts as its way', () => {
  const ROAD = 'ow_road_dirt_0'
  const roads = (map, cells) => { for (const [x, y] of cells) assert.equal(lie(map, x, y).road, true, `${x},${y}`) }
  const span = (x0, y0, x1, y1) => { const out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]); return out }
  // three across and two long, north to south between two banks of road
  roads(sea(16, 16, (x, y) => (y < 6 || y > 7) && ROAD, [[6, 6, 8, 7]]), span(6, 6, 8, 7))
  // one lane over the water, the road's other two on the bank south of it
  roads(sea(20, 16, (x, y) => ((x < 4 || x > 9 || y > 6) && y >= 6 && y <= 8 ? ROAD : y > 8), [[4, 6, 9, 6]]), span(4, 6, 9, 6))
  // the north lane five cells longer than the others, along the bank they end on
  roads(sea(24, 16, (x, y) => (y >= 6 && y <= 8 && (x > 16 || (x > 11 && y > 6)) ? ROAD : x < 4), [[4, 6, 16, 6], [4, 7, 11, 8]]), span(4, 6, 16, 6))
  // a trail's two lanes are a footbridge still, though the banks they land on are a road's
  const trail = sea(20, 16, x => (x < 4 || x > 9) && ROAD, [[4, 6, 9, 7]])
  for (const [x, y] of span(4, 6, 9, 7)) assert.equal(lie(trail, x, y).road, false, `${x},${y}`)
})

test('the south rail and the south parapet stand in front of whoever walks the bridge', () => {
  const look = LOOKS.crossings
  const front = (map, x, y) => sceneryOf(look, artOf(map), x, y, x, y, SEED, false)
  const baked = (map, x, y) => sceneryOf(look, artOf(map), x, y, x, y, SEED)
  const timber = sound(6, 2), stone = sound(8, 3)
  assert.deepEqual(front(timber, 4, 7).map(i => i.pic).sort(), ['br_t_post_s', 'br_t_rail_s'])
  assert.deepEqual(front(stone, 4, 8).map(i => i.pic).sort(), ['br_s_pillar', 'br_s_wall_s'])
  assert.deepEqual(front(stone, 6, 8).map(i => i.pic), ['br_s_wall_s'])
  // not the north ones (whoever walks there is in front of them), nor what is under the bridge
  assert.deepEqual(front(timber, 6, 6), []); assert.deepEqual(front(stone, 6, 6), []); assert.deepEqual(front(timber, 6, 8), [])
  // the bridge's side under the parapet too: a foot can pass the deck's edge by a few pixels
  assert.match(front(stone, 6, 9).map(i => i.pic).join(), /^br_s_arch_[ab]$/)
  assert.equal(front(stone, 6, 9)[0].rail, true)
  // each where the bake drew it
  for (const [map, x, y] of [[timber, 4, 7], [stone, 4, 8]]) for (const it of front(map, x, y)) {
    assert.equal(it.rail, true)
    assert.ok(baked(map, x, y).some(b => b.pic === it.pic && b.x === it.x && b.y === it.y), `${it.pic} at ${it.x},${it.y}`)
  }
})

test('a road crosses on stone, a trail on timber', () => {
  assert.equal(art(sound(6, 2), 6, 6), 'sc_br_tf_v_1000')
  assert.equal(art(sound(6, 2), 4, 7), 'sc_br_tf_v_0012')
  assert.equal(art(strait(6, 2), 6, 6), 'sc_br_tf_h_0001')
  assert.equal(art(sound(8, 3), 6, 6), 'sc_br_sr_v_1000')
  assert.equal(art(sound(8, 3), 6, 7), 'sc_br_sr_v_0000')
  // what is no deck is left alone
  assert.equal(LOOK.art(nearOf(artOf(sound(6, 2)), 2, 6), 'ow_tree_0'), undefined)
})

test('a slanted deck cell is drawn square, and the fillet beside it not at all', () => {
  const map = sound(6, 2, { '6,6': 'ow_pier_deck_v_nwc', '7,7': 'ow_pier_deck_v_nwu1', '6,5': 'ow_prop_fillet_v_nw_c' })
  assert.equal(art(map, 6, 6), 'sc_br_tf_v_1000')
  assert.equal(art(map, 7, 7), 'sc_br_tf_v_0010')
  assert.equal(art(map, 6, 5), 'sc_br_none')
  assert.equal(lie(map, 6, 6).n, 1, 'the water a fillet lies on is water still')
})

test('some bridges have rails: a timber bridge of two lanes and four cells or more', () => {
  const long = sound(6, 2)
  for (let x = 4; x <= 9; x++) {
    assert.ok(pics(long, x, 6).includes('br_t_rail'), `north rail at ${x}`)
    assert.ok(pics(long, x, 7).includes('br_t_rail_s'), `south rail at ${x}`)
  }
  assert.ok(pics(long, 4, 6).includes('br_t_post') && pics(long, 9, 6).includes('br_t_post'), 'a post at each end')
  // the south rail hangs outside the deck's edge, at the feet of whoever stands there
  assert.equal(sceneryOf(LOOKS.crossings, artOf(long), 6, 7, 6, 7, SEED).find(i => i.pic === 'br_t_rail_s').y, 7 * 16 + 15 + 8)
  assert.ok(allPics(sound(4, 2)).includes('br_t_rail'), 'four cells is long enough')
  const none = map => assert.deepEqual(allPics(map).filter(p => /^br_t_(rail|post)/.test(p)), [])
  none(sound(3, 2))   // short
  none(sound(8, 1))   // one lane
  none(strait(3, 2))
  // a landing two lanes wide and two cells long, with one lane running on: too short a pair
  none(sea(20, 16, x => x < 4 || x > 9, [[4, 6, 5, 6], [4, 7, 9, 7]]))
  // two lanes for five cells and one of them running on alone: railed where they are two, bare beyond
  const tail = sea(24, 16, x => x < 4 || x > 14, [[4, 6, 8, 6], [4, 7, 14, 7]])
  assert.ok(pics(tail, 6, 6).includes('br_t_rail') && pics(tail, 6, 7).includes('br_t_rail_s'))
  assert.deepEqual(pics(tail, 11, 7).filter(p => /^br_t_(rail|post)/.test(p)), [])
  const ns = strait(6, 2)
  for (let y = 4; y <= 9; y++) {
    assert.ok(pics(ns, 6, y).includes('br_t_rail_w'), `west rail at ${y}`)
    assert.ok(pics(ns, 7, y).includes('br_t_rail_e'), `east rail at ${y}`)
  }
})

test('a timber bridge stands on piles, railed or not', () => {
  for (const map of [sound(6, 2), sound(3, 2), sound(8, 1)]) {
    const under = map.flatMap((row, y) => row.flatMap((_, x) => (map[y][x].overlay ? [] : pics(map, x, y))))
    assert.ok(under.includes('br_t_pile'))
  }
})

test('a road\'s bridge has its parapets from bank to bank, arches under it, and a pillar wherever a parapet ends', () => {
  const road = sound(8, 3)
  for (let x = 4; x <= 11; x++) {
    assert.ok(pics(road, x, 6).includes('br_s_wall_n'), `north parapet at ${x}`)
    assert.ok(pics(road, x, 8).includes('br_s_wall_s'), `south parapet at ${x}`)
    assert.ok(/^br_s_arch_[ab]$/.test(pics(road, x, 9).find(p => p.startsWith('br_s_')) ?? ''), `an arch under ${x}`)
  }
  // The south parapet stands out over the water, as the north one does: whoever walks the south lane to
  // its edge stands against it, not in it. (The user, walking the bridges: the hero could step past it.)
  const at = (map, x, y, pic) => sceneryOf(LOOKS.crossings, artOf(map), x, y, x, y, SEED).find(i => i.pic === pic)
  assert.equal(at(road, 6, 8, 'br_s_wall_s').y, 8 * 16 + 15 + 8, 'the parapet: the upper half of the water cell')
  assert.equal(at(road, 4, 8, 'br_s_pillar').y, 8 * 16 + 15 + 8)
  assert.equal((at(road, 6, 9, 'br_s_arch_a') ?? at(road, 6, 9, 'br_s_arch_b')).y, 9 * 16 + 15 + 8, 'the arches below it')
  // where the water is one cell wide the side is solid masonry, within that cell
  const narrow = sea(20, 16, (x, y) => x < 4 || x > 11 || y > 9, [[4, 6, 11, 8]])
  assert.equal(at(narrow, 6, 9, 'br_s_abut').y, 9 * 16 + 15 + 8)
  assert.ok(!pics(narrow, 6, 9).some(p => p.startsWith('br_s_arch')))
  const pillars = (map, x, y) => pics(map, x, y).filter(p => p === 'br_s_pillar').length
  assert.equal(pillars(road, 4, 6), 1); assert.equal(pillars(road, 11, 8), 1)
  for (let x = 5; x <= 10; x++) assert.equal(pillars(road, x, 6) + pillars(road, x, 8), 0, `none in mid-bridge at ${x}`)
  // round a square corner, east and then south to the land: a pillar where each parapet ends at the turn, none along it
  const bend = sea(24, 24, (x, y) => x < 4 || y > 15, [[4, 6, 14, 8], [12, 9, 14, 15]])
  assert.equal(pillars(bend, 14, 6), 1, 'the north parapet\'s east end, over the water')
  assert.equal(pillars(bend, 11, 8), 1, 'the south parapet\'s end at the inner corner')
  for (let x = 5; x <= 13; x++) assert.equal(pillars(bend, x, 6), 0, `none along the north parapet at ${x}`)
  for (let x = 5; x <= 10; x++) assert.equal(pillars(bend, x, 8), 0, `none along the south parapet at ${x}`)
  // and of a rail: a post at each end, and between them only clear of the ends
  const posts = (map, y) => map[y].flatMap((_, x) => pics(map, x, y)).filter(p => p === 'br_t_post').length
  assert.equal(posts(sound(4, 2), 6), 2 + 1, 'four cells: the two ends and one between')
})

test('no shade is laid for a fillet that is not drawn', () => {
  const fillet = Object.keys(DECK_SHADE.south).find(n => n.startsWith('ow_prop_fillet_'))
  if (!fillet) return
  // (asked under the whole look: the shade is the water's, the bridges only take this one away)
  const map = sea(20, 16, () => false, [[6, 3, 9, 4]], { '6,5': fillet })
  const south = look => sceneryOf(LOOKS[look], artOf(map), 6, 6, 6, 6, SEED).map(i => i.pic).filter(p => p.startsWith('wt_shade_'))
  assert.ok(south('waterside').length > 0, 'the water lays it')
  assert.deepEqual(south('crossings'), [])
})

test('placed the same twice', () => {
  const map = sound(8, 3)
  assert.deepEqual(allPics(map), allPics(map))
})

test('the game draws the crossings; the makes not picked are gone', () => {
  assert.equal(DEFAULT_LOOK, 'crossings')
  for (const name of ['timber', 'stone', 'logs', 'mixed']) assert.equal(LOOKS[name], undefined, name)
  assert.ok(LOOKS.waterside, 'the game before the bridges stays, to compare with')
})

test('every tile and picture the look can name is on disk, and no other bridge tile is', () => {
  for (const tile of BRIDGE_TILES) assert.ok(onDisk(tile), tile)
  for (const p of LOOK.pictures) assert.ok(PICTURES[p] && BRIDGE_PICTURES[p], p)
  const named = new Set(Object.values(BRIDGE_PICTURES).flatMap(d => d.tiles.flat()))
  for (const file of fs.readdirSync(TILES)) if (file.startsWith('sc_br_')) assert.ok(named.has(file.slice(0, -4)), `${file} is drawn but never named`)
  for (const [name, def] of Object.entries(BRIDGE_PICTURES)) assert.ok(fitsBox(pictureBox(def)), `${name} fits the room a chunk bakes`)
})

test('on the world\'s own bridges every deck cell has its tile, and some footbridges are railed, some bare', () => {
  const seen = new Set()
  let railed = 0, bare = 0, stone = 0
  for (const s of spotsOf('bridges')) {
    if (seen.has(`${s.wx},${s.wy}`)) continue
    seen.add(`${s.wx},${s.wy}`)
    const cells = generatePiece(SEED, s.wx, s.wy).cells, nameAt = artOf(cells)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const o = cells[y][x].overlay
      if (typeof o !== 'string' || !o.startsWith('ow_pier_deck_')) continue
      const tile = LOOK.art(nearOf(nameAt, x, y), o)
      assert.ok(tile && onDisk(tile), `${s.id} ${x},${y}: ${o} -> ${tile}`)
      if (tile.startsWith('sc_br_sr_')) { stone++; continue }
      const rail = sceneryOf({ recipes: {}, ground: LOOK.ground }, nameAt, x, y, s.wx * PIECE + x, s.wy * PIECE + y, SEED).some(i => /^br_t_rail/.test(i.pic))
      if (rail) railed++; else bare++
    }
  }
  assert.ok(stone > 50 && railed > 10 && bare > 10, `stone ${stone}, railed ${railed}, bare ${bare}`)
})
