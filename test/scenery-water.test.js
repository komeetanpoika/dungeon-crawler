import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { WATERS, WATER_PICTURES, FOAM_TILES, ringsOf, isPlain, isWet, landAt } from '../renderer/data/scenery-water.js'
import { DECK_SHADE } from '../renderer/data/scenery-water-decks.js'
import { sceneryOf, artOf, nearOf } from '../renderer/scenery/place.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { spotsOf, SEED } from '../tools/scenery-lab/spots.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const NAMES = Object.keys(WATERS)
const onDisk = tile => fs.existsSync(path.join(TILES, `${tile}.png`))
// a lake: open water everywhere but a rim of bank cells round the map's edge
// cells, and whatever `on` puts on cells as { 'x,y': { skin?, overlay? } }
function lake(w, h, on = {}) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ({
    skin: x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 'ow_pond_10' : 'ow_water_0', ...on[`${x},${y}`],
  })))
}
const water = (name, map, x, y, X = x, Y = y) => sceneryOf({ recipes: {}, ground: WATERS[name].ground }, artOf(map), x, y, X, Y, SEED)
const pics = items => items.map(i => i.pic)
// the pieces of the water spots, once
const pieces = [...new Map(spotsOf('water').map(s => [`${s.wx},${s.wy}`, s])).values()].map(s => ({ spot: s, cells: generatePiece(SEED, s.wx, s.wy).cells }))
function eachItem(name, fn) {
  for (const p of pieces) {
    const nameAt = artOf(p.cells)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const X = p.spot.wx * PIECE + x, Y = p.spot.wy * PIECE + y
      for (const it of sceneryOf({ recipes: {}, ground: WATERS[name].ground }, nameAt, x, y, X, Y, SEED)) fn(it, nameAt, x, y, X, Y, p)
    }
  }
}

test('the water looks, each the game\'s look with the water dressed', () => {
  assert.deepEqual(NAMES, ['deeps', 'reedbank', 'swell', 'waterside'])
  for (const name of NAMES) {
    assert.deepEqual(LOOKS[name].recipes, LOOKS.hamlet.recipes)
    for (const pic of [...LOOKS.hamlet.pictures, ...WATERS[name].pictures]) assert.ok(LOOKS[name].pictures.includes(pic) && PICTURES[pic], `${name}: ${pic}`)
  }
  for (const [pic, def] of Object.entries(WATER_PICTURES)) for (const tile of def.tiles.flat()) assert.ok(onDisk(tile), `${pic}: ${tile}`)
  // a water look lays all the hamlet lays, and its own after it; and keeps its thatch
  const map = lake(9, 9)
  for (const name of NAMES) {
    const base = sceneryOf(LOOKS.hamlet, artOf(map), 4, 4, 4, 4, SEED), got = sceneryOf(LOOKS[name], artOf(map), 4, 4, 4, 4, SEED)
    assert.deepEqual(got.slice(0, base.length), base)
    assert.equal(typeof LOOKS[name].art, 'function')
  }
  assert.equal(LOOKS.deeps.art(nearOf(artOf(map), 4, 4), 'ow_rock_water_gray_1', 4, 4, SEED), 'sc_wt_rock_gray_1')
})

test('how far out open water lies: rings of open water round a cell, the map\'s edge counting as more water', () => {
  const map = lake(12, 12)
  const rings = (x, y) => ringsOf(nearOf(artOf(map), x, y))
  assert.equal(rings(1, 1), 0)
  assert.equal(rings(2, 2), 1)
  assert.equal(rings(3, 5), 2)
  assert.equal(rings(5, 5), 3)
  // one bank cell three cells off brings the fourth ring's cell down to 2
  assert.equal(ringsOf(nearOf(artOf(lake(12, 12, { '8,5': { skin: 'ow_mud_10' } })), 5, 5)), 2)
  // open water to the edge of a map is deep to the edge
  const sea = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({ skin: 'ow_water_1' })))
  assert.equal(ringsOf(nearOf(artOf(sea), 0, 0)), 3)
})

test('deeps: deeper water only on open water, with open water all round it, so no bank is ever under a patch', () => {
  const map = lake(12, 12)
  assert.deepEqual(pics(water('deeps', map, 0, 5)), [])
  assert.ok(pics(water('deeps', map, 2, 2)).some(p => p.startsWith('wt_mid_')))
  assert.ok(pics(water('deeps', map, 3, 5)).some(p => /^wt_deep_\d$/.test(p)))
  assert.ok(pics(water('deeps', map, 5, 5)).some(p => p.startsWith('wt_deep_t')))
  for (const name of ['deeps', 'waterside']) {
    let patches = 0
    eachItem(name, (it, nameAt, x, y) => {
      if (!/^wt_(mid|deep)_/.test(it.pic)) return
      patches++
      assert.ok(it.under, it.pic)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const g = nameAt.ground(x + dx, y + dy); assert.ok(g === null || isPlain(g), `${it.pic} at ${x},${y} lies by ${g}`) }
    })
    assert.ok(patches > 1000, name)
  }
})

test('reedbank: what grows keeps clear of bridges, piers and boats, and off whatever stands on a cell', () => {
  const built = n => typeof n === 'string' && /^ow_(pier_|prop_fillet_|boat)/.test(n)
  for (const name of ['reedbank', 'waterside']) {
  let reeds = 0, pads = 0
  eachItem(name, (it, nameAt, x, y, X, Y) => {
    // (the shade and the piles of a bridge, and in the pick the water's own depth, lie where they lie)
    if (/^wt_(shade_|pile$|mid_|deep_|stone_|glint_)/.test(it.pic)) return
    assert.equal(nameAt(x, y), null, `${it.pic} on ${nameAt(x, y)}`)
    const g = nameAt.ground(x, y)
    if (/^wt_(reed|rush|cat)_/.test(it.pic)) {
      reeds++
      assert.ok(isWet(g), `${it.pic} on ${g}`)
      assert.ok(!g.startsWith('ow_shore_'), `${it.pic} on a sand shore`)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) assert.ok(!built(nameAt(x + dx, y + dy)), `${it.pic} at ${x},${y} by ${nameAt(x + dx, y + dy)}`)
    }
    if (/^wt_(lily|pad)_/.test(it.pic)) {
      pads++
      assert.ok(isPlain(g) && it.under, `${it.pic} on ${g}`)
      assert.ok(!['sea', 'desert'].includes(landAt(X, Y, SEED)), `${it.pic} on salt water`)
    }
  })
  assert.ok(reeds > 200 && pads > 100, `${name}: ${reeds} reeds, ${pads} pads`)
  }
})

test('the pick, waterside, is the game\'s look: the depth and the grown banks together, the shade laid once', () => {
  assert.equal(DEFAULT_LOOK, 'crossings')
  assert.equal(LOOKS.waterside.art(nearOf(artOf(lake(9, 9)), 4, 4), 'ow_rock_water_brown_0', 4, 4, SEED), 'sc_wt_rock_brown_0')
  const p = pieces[0], nameAt = artOf(p.cells)
  const key = it => `${it.pic}@${it.x},${it.y}${it.flip ? 'f' : ''}`
  let n = 0
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    const X = p.spot.wx * PIECE + x, Y = p.spot.wy * PIECE + y
    const lay = name => sceneryOf({ recipes: {}, ground: WATERS[name].ground }, nameAt, x, y, X, Y, SEED).map(key)
    const both = lay('waterside'), deep = lay('deeps'), reed = lay('reedbank')
    // everything either lays, the shade (which both lay) once
    assert.deepEqual([...both].sort(), [...deep, ...reed.filter(k => !k.startsWith('wt_shade_'))].sort(), `${x},${y}`)
    n += both.length
  }
  assert.ok(n > 1000)
})

test('swell: every sand shore tile has its foam, and the wave marks lie on open water', () => {
  for (const [skin, tile] of Object.entries(FOAM_TILES)) assert.ok(onDisk(skin) && onDisk(tile), skin)
  let foam = 0, waves = 0
  eachItem('swell', (it, nameAt, x, y) => {
    const g = nameAt.ground(x, y)
    if (it.pic.startsWith('wt_foam_')) { foam++; assert.equal(it.pic, `wt_foam_${g.slice(3)}`); assert.ok(PICTURES[it.pic], it.pic) }
    if (/^wt_(wave|cap|swash)_/.test(it.pic)) { waves++; assert.ok(isPlain(g) && it.under && !nameAt(x, y), `${it.pic} on ${g}`) }
  })
  assert.ok(foam > 500 && waves > 1000, `${foam} foam, ${waves} marks`)
  // and on real land no sand shore cell goes without
  for (const p of pieces) for (const row of p.cells) for (const c of row) if (/^ow_(shore_|bank_sand_)/.test(c.skin ?? '')) assert.ok(FOAM_TILES[c.skin], c.skin)
})

test('a deck shades the water south and east of it, by a tile read from the deck\'s own', () => {
  for (const side of ['south', 'east', 'self']) for (const [deck, tile] of Object.entries(DECK_SHADE[side])) assert.ok(onDisk(deck) && onDisk(tile) && PICTURES[tile.slice(3)], `${side} ${deck}`)
  const map = lake(9, 9, { '4,4': { overlay: 'ow_pier_deck_h_0' }, '5,4': { overlay: 'ow_pier_deck_h_0' } })
  for (const name of NAMES) {
    assert.ok(pics(water(name, map, 4, 5)).includes(DECK_SHADE.south.ow_pier_deck_h_0.slice(3)), `${name}: south`)
    assert.ok(pics(water(name, map, 6, 4)).includes(DECK_SHADE.east.ow_pier_deck_h_0.slice(3)), `${name}: east`)
    // none under the planks themselves, none north or west
    for (const [x, y] of [[4, 4], [4, 3], [3, 4]]) assert.ok(!pics(water(name, map, x, y)).some(p => p.startsWith('wt_shade_')), `${name}: ${x},${y}`)
  }
})

test('the water is placed the same twice', () => {
  const p = pieces[0], nameAt = artOf(p.cells)
  for (const name of NAMES) for (let y = 20; y < 60; y++) for (let x = 20; x < 60; x++) {
    const X = p.spot.wx * PIECE + x, Y = p.spot.wy * PIECE + y
    assert.deepEqual(sceneryOf(LOOKS[name], nameAt, x, y, X, Y, SEED), sceneryOf(LOOKS[name], nameAt, x, y, X, Y, SEED))
  }
})
