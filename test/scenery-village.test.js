import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK, pictureTiles } from '../renderer/data/scenery.js'
import { VILLAGES, VILLAGE_PICTURES, isBuilding, castsBlob, houseHas } from '../renderer/data/scenery-village.js'
import { sceneryOf, hidesOverlay, artOf, nearOf, CELL } from '../renderer/scenery/place.js'
import { dressed, makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { TILE } from '../renderer/systems/entities.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { spotsOf, SEED } from '../tools/scenery-lab/spots.mjs'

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

test('the village looks, each the meadow with the kit dressed', () => {
  assert.deepEqual(NAMES, ['grounded', 'homely', 'thatched', 'hamlet'])
  for (const name of NAMES) {
    assert.deepEqual(LOOKS[name].recipes, LOOKS.meadow.recipes)
    for (const pic of [...LOOKS.meadow.pictures, ...VILLAGES[name].pictures]) assert.ok(LOOKS[name].pictures.includes(pic) && PICTURES[pic], `${name}: ${pic}`)
  }
  assert.equal(LOOKS.grounded.art, undefined)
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

test('thatched: every red roof tile is drawn as thatch, each on disk and a picture the look waits for', () => {
  const near = () => null
  const red = ['ow_roof_gable_red', 'ow_roof_red_chim', 'ow_roof_red_el', 'ow_roof_red_em', 'ow_roof_red_er', 'ow_roof_red_l', 'ow_roof_red_m', 'ow_roof_red_r']
  for (const from of red) {
    const to = LOOKS.thatched.art(near, from, 0, 0, 7)
    assert.match(to, /^sc_vl_thatch_/)
    assert.ok(fs.existsSync(path.join(TILES, `${from}.png`)), from)
    assert.ok(fs.existsSync(path.join(TILES, `${to}.png`)), to)
    assert.ok(pictureTiles().includes(to), `${to} is loaded with the pictures`)
    for (const look of ['thatched', 'hamlet']) assert.ok(LOOKS[look].pictures.includes(to.slice(3)), `${look} waits for ${to}`)
  }
  assert.equal(LOOKS.thatched.art(near, 'ow_roof_blue_l', 0, 0, 7), undefined, 'slate stays slate')
  assert.equal(LOOKS.meadow.art, undefined)
  for (const p of Object.values(VILLAGE_PICTURES)) assert.ok(fs.existsSync(path.join(TILES, `${p.tiles[0][0]}.png`)))
})

test('hamlet: what a house has, every cell of it agrees on, and the houses differ', () => {
  // (the game's look since round 6 is the hamlet with the water dressed; since round 8 the desert's
  // plants have recipes of their own beside the hamlet's)
  for (const [tile, recipe] of Object.entries(LOOKS.hamlet.recipes)) assert.ok(LOOKS[DEFAULT_LOOK].recipes[tile] === recipe, tile)
  const tally = { thatch: 0, tile: 0, green: 0, beds: 0 }
  for (let n = 0; n < 80; n++) {
    const map = yard(7, 6, HOUSE), nameAt = artOf(map), X0 = n * 9, Y0 = n * 5
    const near = (x, y) => nearOf(nameAt, x, y)
    // the roof: all eight cells thatch, or none
    const roof = Object.keys(HOUSE).filter(k => HOUSE[k].startsWith('ow_roof_')).map(k => k.split(',').map(Number))
    const as = roof.map(([x, y]) => LOOKS.hamlet.art(near(x, y), nameAt(x, y), X0 + x, Y0 + y, 7))
    const thatch = as.filter(Boolean).length
    assert.ok(thatch === 0 || thatch === roof.length, `house ${n}: ${thatch} of ${roof.length} roof cells thatched`)
    tally[thatch ? 'thatch' : 'tile']++
    for (const [x, y] of roof) assert.equal(houseHas('thatch', near(x, y), X0 + x, Y0 + y, 7), !!thatch)
    // the walls, and the ground under a window, answer for the same house
    for (const what of ['green', 'beds']) {
      const says = [houseHas(what, near(2, 3), X0 + 2, Y0 + 3, 7), houseHas(what, near(4, 3), X0 + 4, Y0 + 3, 7), houseHas(what, near(3, 1), X0 + 3, Y0 + 1, 7), houseHas(what, near(4, 4), X0 + 4, Y0 + 4, 7, 0, -1)]
      assert.ok(says.every(v => v === says[0]), `house ${n}: ${what} ${says}`)
      if (says[0]) tally[what]++
    }
    const at = (x, y) => sceneryOf(LOOKS.hamlet, nameAt, x, y, X0 + x, Y0 + y, 7)
    if (!houseHas('green', near(2, 3), X0 + 2, Y0 + 3, 7)) for (const [x, y] of [[2, 3], [2, 2], [3, 2], [4, 2]]) assert.ok(!at(x, y).some(i => /^vl_(ivy|moss)/.test(i.pic)), `house ${n}: bare walls`)
    // (the meadow scatters flowers of its own: the bed is what the hamlet lays beyond them)
    const meadow = sceneryOf(LOOKS.meadow, nameAt, 4, 4, X0 + 4, Y0 + 4, 7).length
    if (!houseHas('beds', near(4, 3), X0 + 4, Y0 + 3, 7)) assert.ok(!at(4, 4).slice(meadow).some(i => i.pic.startsWith('gr_fl_')), `house ${n}: no bed`)
    // the shade and the doorstep are on every house
    assert.ok(at(3, 4).some(i => i.pic === 'vl_sh_s') && at(3, 4).some(i => i.pic === 'vl_step'))
  }
  for (const [what, n] of Object.entries(tally)) assert.ok(n >= 22 && n <= 58, `${what}: ${n} of 80 houses`)
})

test('a house\'s corner is found from any of its cells, and from the ground under it', () => {
  const map = yard(9, 7, { ...HOUSE, '6,2': 'ow_roof_blue_l', '7,2': 'ow_roof_blue_r', '6,3': 'ow_house_wall_brown_l', '7,3': 'ow_house_door_2' })
  const nameAt = artOf(map)
  for (const key of Object.keys(HOUSE)) {
    const [x, y] = key.split(',').map(Number)
    assert.deepEqual(nearOf(nameAt, x, y).corner(isBuilding), [2 - x, 1 - y], key)
  }
  assert.deepEqual(nearOf(nameAt, 4, 4).corner(isBuilding, 0, -1), [-2, -3], 'from under the window')
  assert.deepEqual(nearOf(nameAt, 7, 3).corner(isBuilding), [-1, -1], 'the house beside it is another')
  assert.deepEqual(nearOf(nameAt, 0, 0).corner(isBuilding), [0, 0], 'no house: the cell itself')
})

test('a look\'s art: the tile layer draws the name it gives in place of the cell\'s own, under and over', () => {
  const sprites = { ow_grass_0: 'GRASS', ow_roof_red_l: 'RED', sc_vl_thatch_l: 'THATCH' }
  // a roof cell drawn on the ground pass, one that is walked under, and one the look leaves alone
  const map = yard(3, 2, { '0,0': 'ow_roof_red_l', '1,0': 'ow_roof_red_l', '2,1': 'ow_roof_red_l' })
  for (const row of map) for (const c of row) { c.explored = true; c.visible = true }
  map[0][1].tile = TILE.FLOOR; map[0][1].over = true
  const drawn = []
  const ctx = new Proxy({}, { get: (t, p) => (p === 'drawImage' ? img => drawn.push(img) : typeof p === 'string' && /^(fillStyle|globalAlpha|filter|globalCompositeOperation|imageSmoothingEnabled)$/.test(p) ? 1 : () => {}), set: () => true })
  const art = (near, name, X, Y) => (Y === 0 && name === 'ow_roof_red_l' ? 'sc_vl_thatch_l' : undefined)
  for (const [what, look, tiles, want] of [['no art', {}, sprites, { RED: 3, THATCH: 0 }], ['art', { art }, sprites, { RED: 1, THATCH: 2 }], ['art, its tile not loaded', { art }, { ow_grass_0: 'GRASS', ow_roof_red_l: 'RED' }, { RED: 3, THATCH: 0 }]]) {
    const layer = makeDirectTileLayer()
    // (a look with no recipe at all is no scenery to the layer: one that touches nothing here)
    layer.setScenery({ look: { recipes: { ow_nothing: [] }, pictures: [], ...look }, pictures: {} })
    drawn.length = 0
    layer.draw(ctx, map, tiles, 32, 0, 0, 96, 64, 0.65)
    layer.drawOver(ctx, map, tiles, 32, 0, 0, 96, 64, 0.65)
    for (const [img, n] of Object.entries(want)) assert.equal(drawn.filter(d => d === img).length, n, `${what}: ${img}`)
  }
  assert.equal(map[0][0].overlay, 'ow_roof_red_l', 'the cell is not changed')
  const sc = { look: { art }, offX: 0, offY: 0, seed: 0 }
  const d = dressed(sc, artOf(map), map[0][1], 1, 0, sprites)
  assert.deepEqual([d.overlay, d.over, d.skin], ['sc_vl_thatch_l', true, 'ow_grass_0'], 'the cell as drawn keeps all else of the cell')
  assert.equal(dressed(sc, artOf(map), map[1][2], 2, 1, sprites), map[1][2])
})

test('on real land no roof is half thatch: side by side and one under the other, red roof cells agree', () => {
  let roofs = 0, thatch = 0
  for (const spot of spotsOf('village')) {
    const cells = generatePiece(SEED, spot.wx, spot.wy).cells, nameAt = artOf(cells), red = n => /^ow_roof_(red_|gable_red)/.test(n ?? '')
    const as = (x, y) => !!LOOKS.hamlet.art(nearOf(nameAt, x, y), nameAt(x, y), spot.wx * PIECE + x, spot.wy * PIECE + y, SEED)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      if (!red(nameAt(x, y))) continue
      roofs++
      if (as(x, y)) thatch++
      for (const [dx, dy] of [[1, 0], [0, 1]]) if (red(nameAt(x + dx, y + dy))) assert.equal(as(x + dx, y + dy), as(x, y), `${spot.id}: the roof at ${x},${y} and at ${x + dx},${y + dy}`)
    }
  }
  assert.ok(roofs > 40 && thatch > roofs * 0.2 && thatch < roofs * 0.8, `${thatch} of ${roofs} red roof cells thatched`)
})
