import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, pictureTiles, swapTiles } from '../renderer/data/scenery.js'
import { VILLAGES, VILLAGE_PICTURES, isBuilding, castsBlob } from '../renderer/data/scenery-village.js'
import { sceneryOf, hidesOverlay, artOf, CELL } from '../renderer/scenery/place.js'
import { swapped, makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { TILE } from '../renderer/systems/entities.js'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const NAMES = Object.keys(VILLAGES)
// grass everywhere, with what stands on the cells given as { 'x,y': overlay }
function yard(w, h, on) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ({ tile: on[`${x},${y}`] ? TILE.WALL : TILE.FLOOR, skin: 'ow_grass_0', ...(on[`${x},${y}`] && { overlay: on[`${x},${y}`] }) })))
}
// a house three cells wide at columns 2..4: roof rows 1 and 2, its wall on row 3, the door in the middle
const HOUSE = {
  '2,1': 'ow_roof_red_l', '3,1': 'ow_roof_red_chim', '4,1': 'ow_roof_red_r',
  '2,2': 'ow_roof_red_el', '3,2': 'ow_roof_gable_red', '4,2': 'ow_roof_red_er',
  '2,3': 'ow_house_wall_stone_l', '3,3': 'ow_house_door_2', '4,3': 'ow_house_win_stone',
}
const village = (name, map, x, y) => sceneryOf({ recipes: {}, ground: VILLAGES[name].ground }, artOf(map), x, y, x, y, 7)
const pics = items => items.map(i => i.pic).sort()

test('three village looks, each the game\'s look with the kit dressed', () => {
  assert.deepEqual(NAMES, ['grounded', 'homely', 'thatched'])
  for (const name of NAMES) {
    assert.deepEqual(LOOKS[name].recipes, LOOKS.meadow.recipes)
    for (const pic of [...LOOKS.meadow.pictures, ...VILLAGES[name].pictures]) assert.ok(LOOKS[name].pictures.includes(pic) && PICTURES[pic], `${name}: ${pic}`)
  }
  assert.equal(LOOKS.meadow.swap, undefined)
  assert.equal(LOOKS.grounded.swap, undefined)
  // a village look lays all the meadow lays, and its own after it
  const map = yard(7, 6, HOUSE)
  const meadow = sceneryOf(LOOKS.meadow, artOf(map), 3, 4, 3, 4, 7), grounded = sceneryOf(LOOKS.grounded, artOf(map), 3, 4, 3, 4, 7)
  assert.deepEqual(grounded.slice(0, meadow.length), meadow)
  assert.ok(grounded.length > meadow.length)
})

test('shade lies south and east of a building, slanted in at its ends, and on no cell of the building', () => {
  const map = yard(7, 6, HOUSE)
  const at = (x, y) => pics(village('grounded', map, x, y).filter(i => i.pic.startsWith('vl_sh')))
  assert.deepEqual(at(2, 4), ['vl_sh_sl'], 'under the west end of the wall')
  assert.deepEqual(at(3, 4), ['vl_sh_s'])
  assert.deepEqual(at(4, 4), ['vl_sh_s'])
  assert.deepEqual(at(5, 4), ['vl_sh_c'], 'past the south-east corner')
  assert.deepEqual(at(5, 1), ['vl_sh_et'], 'east of the roof\'s top row')
  assert.deepEqual(at(5, 2), ['vl_sh_e'])
  assert.deepEqual(at(5, 3), ['vl_sh_e'])
  for (const [x, y] of [[1, 2], [3, 0], [1, 4], [6, 3], [5, 0]]) assert.deepEqual(at(x, y), [], `no shade at ${x},${y}`)
  for (const key of Object.keys(HOUSE)) { const [x, y] = key.split(',').map(Number); assert.deepEqual(village('grounded', map, x, y), [], `nothing on the house at ${key}`) }
  for (const it of village('grounded', map, 3, 4)) assert.deepEqual([it.x, it.y, !!it.under], [3 * CELL + 8, 4 * CELL + 15, true], 'laid square on its cell, on the ground')
})

test('a fence shades the cell south of it, a barrel its own; the grass before a door is worn', () => {
  const map = yard(7, 6, { ...HOUSE, '0,1': 'ow_fence_side_l', '0,2': 'ow_fence_bl', '6,5': 'ow_prop_barrel_0', '6,0': 'ow_prop_fillet_h_ne_f' })
  assert.deepEqual(pics(village('grounded', map, 0, 3)), ['vl_sh_thin'])
  assert.deepEqual(pics(village('grounded', map, 0, 2)), [], 'a fence cell under a fence cell takes none')
  assert.deepEqual(pics(village('grounded', map, 6, 5)), ['vl_sh_blob'])
  assert.deepEqual(pics(village('grounded', map, 6, 0)), [], 'a road\'s fillet is no barrel')
  assert.ok(castsBlob('ow_well') && castsBlob('ow_sign') && !castsBlob('ow_prop_bedroll_0') && !castsBlob('ow_well_top'))
  assert.deepEqual(pics(village('grounded', map, 3, 4)), ['vl_sh_s', 'vl_step'])
  assert.equal(village('grounded', map, 3, 4).find(i => i.pic === 'vl_step').under, 2, 'the step lies under the shade')
  // a path already leads to the door: no step on earth
  map[4][3].skin = 'ow_dirt_0'
  assert.deepEqual(pics(village('grounded', map, 3, 4)), ['vl_sh_s'])
  assert.ok(isBuilding('ow_brick') && isBuilding('ow_house_mill_l') && !isBuilding('ow_fence_m') && !isBuilding(null))
  // a windmill tapers: shade under its foot, none in a square beside it
  const mill = yard(6, 5, { '1,1': 'ow_roof_mill_er', '1,2': 'ow_house_mill_r', '1,3': 'ow_house_mill_wr' })
  assert.deepEqual(pics(village('grounded', mill, 1, 4)), ['vl_sh_sl'])
  for (const [x, y] of [[2, 1], [2, 2], [2, 3], [2, 4]]) assert.deepEqual(pics(village('grounded', mill, x, y)), [], `beside the mill at ${x},${y}`)
})

test('homely: flowers under a window, ivy up a wall\'s end, moss on the eaves, each by chance', () => {
  let beds = 0, ivy = 0, moss = 0
  for (let n = 0; n < 60; n++) {
    // (the chance goes by the world tile: the same house set down in sixty places)
    const map = yard(7, 6, HOUSE), nameAt = artOf(map), look = { recipes: {}, ground: VILLAGES.homely.ground }
    const at = (x, y) => sceneryOf(look, nameAt, x, y, x + n * 9, y + n * 5, 7)
    const bed = at(4, 4).filter(i => i.pic.startsWith('gr_fl_'))
    if (bed.length) { beds++; for (const it of bed) assert.ok(!it.under && it.y <= 4 * CELL + 10, 'the flowers stand at the wall\'s foot') }
    assert.ok(!at(3, 4).some(i => i.pic.startsWith('gr_fl_')), 'none before the door')
    const left = at(2, 3)
    if (left.length) { ivy++; assert.deepEqual(pics(left), ['vl_ivy_l']) }
    if (at(2, 2).some(i => i.pic.startsWith('vl_moss_'))) moss++
    assert.ok(!at(2, 1).length, 'nothing on the roof\'s top row but its tile')
  }
  assert.ok(beds > 25 && beds < 55, `${beds} beds`)
  assert.ok(ivy > 12 && ivy < 40, `${ivy} ivies`)
  assert.ok(moss > 6 && moss < 32, `${moss} mosses`)
  for (const name of NAMES) assert.equal(hidesOverlay(LOOKS[name], artOf(yard(7, 6, HOUSE)), 2, 3), false, 'the wall stays the wall')
})

test('thatched: the red roof\'s tiles are drawn as thatch, every one on disk and loaded with the pictures', () => {
  const swap = LOOKS.thatched.swap
  assert.deepEqual(Object.keys(swap).sort(), ['ow_roof_gable_red', 'ow_roof_red_chim', 'ow_roof_red_el', 'ow_roof_red_em', 'ow_roof_red_er', 'ow_roof_red_l', 'ow_roof_red_m', 'ow_roof_red_r'])
  for (const [from, to] of Object.entries(swap)) {
    assert.ok(fs.existsSync(path.join(TILES, `${from}.png`)), from)
    assert.ok(fs.existsSync(path.join(TILES, `${to}.png`)), to)
    assert.ok(pictureTiles().includes(to) && swapTiles().includes(to))
  }
  for (const p of Object.values(VILLAGE_PICTURES)) assert.ok(fs.existsSync(path.join(TILES, `${p.tiles[0][0]}.png`)))
})

test('a swap: the tile layer draws the second tile wherever a cell holds the first, under and over', () => {
  const sprites = { ow_grass_0: 'GRASS', ow_roof_red_l: 'RED', sc_vl_thatch_l: 'THATCH' }
  const view = swapped(sprites, { ow_roof_red_l: 'sc_vl_thatch_l' })
  assert.equal(view.ow_roof_red_l, 'THATCH')
  assert.equal(view.ow_grass_0, 'GRASS')
  assert.equal(view.nothing, undefined)
  assert.equal(swapped(sprites, undefined), sprites, 'no swap, the table itself')
  assert.equal(swapped(sprites, LOOKS.thatched.swap), swapped(sprites, LOOKS.thatched.swap), 'one view kept')
  sprites.later = 'LATER'
  assert.equal(view.later, 'LATER', 'a sprite loaded afterwards is seen')
  // drawn through a layer: a roof cell on the ground pass, another that is walked under
  const map = yard(3, 2, { '0,0': 'ow_roof_red_l', '1,0': 'ow_roof_red_l' })
  for (const row of map) for (const c of row) { c.explored = true; c.visible = true }
  map[0][1].tile = TILE.FLOOR; map[0][1].over = true
  const drawn = []
  const ctx = new Proxy({}, { get: (t, p) => (p === 'drawImage' ? img => drawn.push(img) : typeof p === 'string' && /^(fillStyle|globalAlpha|filter|globalCompositeOperation|imageSmoothingEnabled)$/.test(p) ? 1 : () => {}), set: () => true })
  for (const swap of [null, { ow_roof_red_l: 'sc_vl_thatch_l' }]) {
    const layer = makeDirectTileLayer()
    // (a look with no recipe at all is no scenery to the layer: one that touches nothing here)
    layer.setScenery({ look: { recipes: { ow_nothing: [] }, pictures: [], ...(swap && { swap }) }, pictures: {} })
    drawn.length = 0
    layer.draw(ctx, map, sprites, 32, 0, 0, 96, 64, 0.65)
    layer.drawOver(ctx, map, sprites, 32, 0, 0, 96, 64, 0.65)
    assert.equal(drawn.filter(d => d === (swap ? 'THATCH' : 'RED')).length, 2, `${swap ? 'thatch' : 'red'} on both roof cells`)
    assert.equal(drawn.filter(d => d === (swap ? 'RED' : 'THATCH')).length, 0)
  }
})
