// The Kalevanlinna map's own scenery (renderer/data/scenery-kaleva.js): dead
// trees of three woods in eight shapes, and copper in the peaks round the bowl,
// on top of whatever look the game draws, and no other map's look touched.
// Where they stand on the land: kaleva-few.test.js, kaleva-monuments.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { LOOKS, DEFAULT_LOOK, PICTURES, pictureTiles, isMass } from '../renderer/data/scenery.js'
import { sceneryOf, artOf, nearOf, itemsIn, roll, fitsBox, picturesOf } from '../renderer/scenery/place.js'
import { groundInTones } from '../renderer/data/scenery-tones.js'
import { pictureBox } from '../renderer/scenery/pictures.js'
import { setLook } from '../renderer/scenery/look.js'
import { MTN, isMassSkin } from '../renderer/terrain/mountain.js'
import { isRock } from '../renderer/pocket/stones.js'
import { LOS_TALL_PREFIXES } from '../renderer/systems/openmap.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'
import { TILE } from '../renderer/systems/entities.js'
import { KALEVA_SEED } from '../renderer/pocket/kaleva.js'
import { KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { Renderer } from '../renderer/render/canvas.js'
import { cellOf } from '../renderer/wilds/piece.js'
import { makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { fakeCanvas } from './helpers/recording-ctx.js'
import { readPng } from '../tools/png-read.mjs'

// what every look and the game's list of tiles are before the map's scenery is so much as read
const LOOKS_BEFORE = Object.entries(LOOKS).map(([name, look]) => ({ name, was: { ...look }, recipes: { ...look.recipes }, pictures: look.pictures?.slice() })), TILES_BEFORE = pictureTiles()
const { KALEVA_PICTURES, SHEET_PICTURES, MARSH_PICTURES, KALEVA_SCENERY, kalevaLook, copperOf } = await import('../renderer/data/scenery-kaleva.js')

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// the approved sheet of dead trees: what a cell's name draws, and how often
const DRAWS = {
  ow_deadtree_kelo: { kelo_snag: 3, kelo_fork: 3, kelo_gnarl: 3, kelo_spine: 2, kelo_lean: 2, kelo_twin: 1 },
  ow_deco_deadwood_kelo: { kelo_stump: 2, kelo_log: 2 },
  ow_deadtree_bog: { birch_snag: 4, bark_snag: 1, bark_fork: 2, bark_spine: 3, birch_lean: 2, birch_twin: 3 },
  ow_deco_deadwood_bog: { birch_stump: 2, bark_log: 2 },
  ow_deadtree_char: { char_snag: 3, char_fork: 3, char_gnarl: 2, char_spine: 2 },
  ow_deco_deadwood_char: { char_stump: 2, char_log: 1 },
}
const STANDS = Object.keys(DRAWS).filter(n => n.startsWith('ow_deadtree_')), LIES = Object.keys(DRAWS).filter(n => n.startsWith('ow_deco_'))
const look = kalevaLook(LOOKS[DEFAULT_LOOK])
// nine tiles by nine of one ground, `skin`, `overlay` on its middle and `round` on the rest
const field = (overlay, { skin = 'ow_grass_0', round = null } = {}) =>
  Array.from({ length: 9 }, (_, y) => Array.from({ length: 9 }, (_, x) => ({ tile: TILE.FLOOR, skin, overlay: x === 4 && y === 4 ? overlay : round })))
const PEAKS = picturesOf(LOOKS[DEFAULT_LOOK]).filter(p => /^pk_[mnl]\d$/.test(p))
const ROCK = [...MTN.lat.flat(), ...Object.values(MTN.ridge).flat()]

test('twenty-two pictures of dead trees in eight shapes, and every peak with copper in it, each within a chunk\'s margin', () => {
  const trees = Object.keys(SHEET_PICTURES).filter(n => n.startsWith('bare_'))
  assert.deepEqual(trees.map(n => n.slice(5)).sort(), Object.values(DRAWS).flatMap(d => Object.keys(d)).sort())
  assert.equal(trees.length, 22)
  assert.deepEqual([...new Set(trees.map(n => n.split('_')[2]))].sort(), ['fork', 'gnarl', 'lean', 'log', 'snag', 'spine', 'stump', 'twin'])
  assert.equal(PEAKS.length, 9)
  for (const p of PEAKS) assert.deepEqual(pictureBox(SHEET_PICTURES[`${p}_cu`]), pictureBox(PICTURES[p]), `${p}: as large, on the same foot`)
  assert.equal(Object.keys(SHEET_PICTURES).length, 31)
  for (const [n, def] of Object.entries(KALEVA_PICTURES)) assert.ok(fitsBox(pictureBox(def)), `${n} would be cut where two chunks meet`)
})

for (const [file, PICS] of [['scenery', SHEET_PICTURES], ['marsh', MARSH_PICTURES]]) test(`the sheet ${file}.png has every one of its pictures, on squares of its own`, () => {
  const sheet = readPng(fileURLToPath(new URL(`../renderer/assets/kaleva/${file}.png`, import.meta.url))), taken = new Set()
  const drawn = (x, y) => sheet.pixels[(y * sheet.width + x) * 4 + 3] > 127
  for (const [n, def] of Object.entries(PICS)) {
    const { w, h, fx, fy } = pictureBox(def), at = def.tiles.flat().map(t => /^\w+_(\d+)_(\d+)$/.exec(t).slice(1).map(Number)), [X, Y] = at[0].map(v => v * 16)
    def.tiles.flat().forEach((t, i) => {
      assert.ok(!taken.has(t), `${n}: ${t} is another's too`)
      taken.add(t)
      assert.deepEqual(at[i], [at[0][0] + i % (w / 16), at[0][1] + Math.floor(i / (w / 16))], `${n}: ${t}`)
    })
    assert.ok(X + w <= sheet.width && Y + h <= sheet.height, `${n} lies off the sheet`)
    let ink = 0, foot = Infinity
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (drawn(X + x, Y + y)) { ink++; foot = Math.min(foot, Math.hypot(x - fx, y - fy)) }
    assert.ok(ink > (h > 16 ? 120 : 12), `${n}: ${ink} pixels of it`)
    // (a snow peak's foot is a gap between its rocks)
    assert.ok(foot < 4 || /_rings|_puddle/.test(n), `${n} stands ${foot.toFixed(1)} pixels from its foot`)
  }
})

test('each kind draws its own pictures by their weights', () => {
  for (const [name, often] of Object.entries(DRAWS)) {
    const art = artOf(field(name)), met = {}, all = Object.values(often).reduce((a, b) => a + b)
    for (let i = 0; i < 2000; i++) {
      const items = sceneryOf(look, art, 4, 4, 80040 + i % 50, 79978 + Math.floor(i / 50), KALEVA_SEED, false)
      assert.equal(items.length, 1, name)
      met[items[0].pic] = (met[items[0].pic] ?? 0) + 1
    }
    assert.deepEqual(Object.keys(met).sort(), Object.keys(often).map(p => `bare_${p}`).sort(), name)
    for (const [p, n] of Object.entries(often)) {
      const want = 2000 * n / all, got = met[`bare_${p}`]
      assert.ok(Math.abs(got - want) < 0.3 * want, `${name}: ${p} ${got} times, not about ${Math.round(want)}`)
    }
  }
})

test('a standing one is felled in two blows for its dead wood, a lying one is nothing to fell', () => {
  for (const name of STANDS) {
    const map = field(name)
    map[4][4].tile = TILE.WALL
    assert.deepEqual(harvest(map, 4, 4, { chop: 1 }), { felled: false, yield: 0, kind: 'tree', drop: null }, name)
    assert.deepEqual(harvest(map, 4, 4, { chop: 1 }), { felled: true, yield: 1, kind: 'tree', drop: 'deadwood' }, name)
    assert.equal(map[4][4].tile, TILE.FLOOR)
  }
  for (const name of LIES) assert.equal(resolveHarvest(field(name), 4, 4), null, name)
})

// ---- the marsh's: the user's pick of 2026-12-25, dark tall conifers and golden birches ----
const SHEET = readPng(fileURLToPath(new URL('../renderer/assets/kaleva/marsh.png', import.meta.url)))
// a picture's pixels, [r, g, b] or null, by art pixel
function pixelsOf(name) {
  const def = MARSH_PICTURES[name], { w, h } = pictureBox(def), [X, Y] = /_(\d+)_(\d+)$/.exec(def.tiles[0][0]).slice(1).map(v => v * 16)
  const at = (x, y) => { const i = ((Y + y) * SHEET.width + X + x) * 4; return x < 0 || y < 0 || x >= w || y >= h || SHEET.pixels[i + 3] < 128 ? null : [...SHEET.pixels.subarray(i, i + 3)] }
  const all = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) all.push({ x, y, c: at(x, y) })
  return { at, all }
}
const light = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b
const ofKind = k => Object.keys(MARSH_PICTURES).filter(n => new RegExp(`^marsh_${k}_?\\w*\\d$`).test(n))
const MARSH = { birch: 8, pine: 4, spruce: 4, dead: 6, reed: 4, cotton: 5, berry: 3, heath: 4, sedge: 4, puddle: 3, cushion: 6, log: 16 }

test('the marsh\'s pictures: how many of each, few colours, and what stands is told from its ground', () => {
  for (const [k, n] of Object.entries(MARSH)) assert.equal(ofKind(k).length, n, k)
  assert.equal(Object.keys(MARSH_PICTURES).length, Object.values(MARSH).reduce((a, b) => a + b) + 1, 'and the rings round what stands in water')
  const GROUNDS = { moss: light([0x97, 0xa6, 0x58]), peat: light([0x7a, 0x5b, 0x4b]), lawn: light([0x84, 0xc6, 0x69]) }
  for (const n of Object.keys(MARSH_PICTURES)) {
    const { at, all } = pixelsOf(n)
    assert.ok(new Set(all.map(p => p.c.join())).size <= 6, `${n}: more than six colours`)
    if (!/_(birch|pine|spruce|dead)_/.test(n)) continue
    // a dark line all round, two pixels thick, that is far from every ground it may stand on ...
    const ink = p => p && light(p) < 50, round = all.filter(({ x, y }) => ORTHO.some(([dx, dy]) => !at(x + dx, y + dy)))
    assert.ok(round.every(p => ink(p.c)), `${n}: its outline is broken`)
    for (const [g, l] of Object.entries(GROUNDS)) assert.ok(l - light(round[0].c) >= 40, `${n} on ${g}`)
    // ... and inside it leaves and bark of other colours than the moss
    for (const c of new Set(all.filter(p => !ink(p.c)).map(p => p.c.join()))) { const far = Math.hypot(...c.split(',').map((v, k) => v - [0x97, 0xa6, 0x58][k])); assert.ok(far >= 40, `${n}: ${c} on moss: ${far.toFixed(0)}`) }
  }
  // the tall ones are tall: a pine or a spruce of four tiles, a birch of two
  const tall = n => { const ys = pixelsOf(n).all.map(p => p.y); return Math.max(...ys) - Math.min(...ys) + 1 }
  assert.ok(Math.max(...ofKind('pine').map(tall)) >= 64 && Math.max(...ofKind('spruce').map(tall)) >= 56 && Math.max(...ofKind('birch').map(tall)) <= 32)
})

test('each of the marsh\'s kinds draws its own pictures', () => {
  const met = (name, map = field(name)) => {
    const art = artOf(map), n = {}
    for (let i = 0; i < 1500; i++) for (const it of sceneryOf(look, art, 4, 4, 80040 + i % 50, 79978 + Math.floor(i / 50), KALEVA_SEED, false)) n[it.pic] = (n[it.pic] ?? 0) + 1
    return n
  }
  const same = (name, want) => assert.deepEqual(Object.keys(met(name)).sort(), want.slice().sort(), name)
  same('ow_tree_birch', ofKind('birch')); same('ow_tree_bogpine', ofKind('pine')); same('ow_tree_spruce', ofKind('spruce')); same('ow_deadtree_mire', ofKind('dead')); same('ow_deco_tallreed', ofKind('reed'))
  same('ow_deadtree_wet', [...ofKind('dead'), 'marsh_rings'])
  // the second pine twice as often as another
  const pines = met('ow_tree_bogpine')
  for (const n of ['marsh_pine_0', 'marsh_pine_2', 'marsh_pine_3']) assert.ok(pines.marsh_pine_1 > 1.6 * pines[n] && pines.marsh_pine_1 < 2.5 * pines[n], `${n}: ${pines[n]} to ${pines.marsh_pine_1}`)
  // the mountain's dead trees keep their look
  assert.ok(Object.keys(met('ow_deadtree_bog')).every(n => n.startsWith('bare_')))
})

test('a walk of logs lies across the way it runs, whole at its edges', () => {
  const lay = rows => { const m = field(null); rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '=') m[2 + y][2 + x].overlay = 'ow_boards' })); return m }
  const at = (m, x, y) => { const s = sceneryOf(look, artOf(m), x, y, 80100, 80100, KALEVA_SEED, false); assert.ok(s.length === 1 && s[0].under > 1, 'it lies on the ground, over its patches'); return s[0].pic.replace(/\d$/, '') }
  const ew = lay(['.....', '=====', '=====']), ns = lay(['.==..', '.==..', '.==..', '.==..', '.==..']), one = lay(['.....', '.....', '====='])
  assert.deepEqual([at(ew, 4, 3), at(ew, 4, 4)], ['marsh_log_ew_lo', 'marsh_log_ew_hi'])
  assert.deepEqual([at(ns, 3, 4), at(ns, 4, 4)], ['marsh_log_ns_lo', 'marsh_log_ns_hi'])
  assert.equal(at(one, 4, 4), 'marsh_log_ew_one')
})

test('what grows on the bog by itself: on moss and peat, off the trails and boards, and nowhere else', () => {
  const PLANTS = /^marsh_(cotton|berry|heath|sedge|puddle|cushion)_/, bog = tone => { const m = field(null, { skin: tone === 'p' ? 'ow_dirt_0' : 'ow_grass_0' }); for (const c of m.flat()) c.tone = tone; return m }
  const grown = m => { const art = artOf(m), n = {}; for (let i = 0; i < 6000; i++) for (const it of sceneryOf(look, art, 4, 4, 80040 + i % 100, 79978 + Math.floor(i / 100), KALEVA_SEED)) n[it.pic.replace(/_\d$/, '')] = (n[it.pic.replace(/_\d$/, '')] ?? 0) + 1; return n }
  const moss = grown(bog('m')), peat = grown(bog('p')), plants = o => Object.keys(o).filter(k => PLANTS.test(`${k}_`)).sort()
  assert.deepEqual(plants(moss), ['marsh_berry', 'marsh_cotton', 'marsh_heath', 'marsh_sedge'])
  assert.deepEqual(plants(peat), ['marsh_cotton', 'marsh_cushion', 'marsh_puddle', 'marsh_sedge'])
  // few and gathered: most of the ground is bare
  for (const [what, o] of [['moss', moss], ['peat', peat]]) { const n = plants(o).reduce((s, k) => s + o[k], 0); assert.ok(n > 400 && n < 2400, `${n} plants on 6000 tiles of ${what}`) }
  // drifts of red, golden and deep moss in the moss
  for (const t of ['r', 'o', 'd']) assert.ok(Object.keys(moss).some(k => k.startsWith('gr_lite') && k.endsWith(`~${t}`)), t)
  assert.ok(!Object.keys(peat).some(k => /~[rod]$/.test(k)))
  for (const tone of ['m', 'p']) { const m = bog(tone); m[4][4].overlay = 'ow_boards'; assert.deepEqual(plants(grown(m)), [], 'nothing grows through the boards') }
  assert.deepEqual([...plants(grown(field(null))), ...plants(grown(field(null, { skin: 'ow_dirt_0' })))], [], 'none on a lawn or a trail')
})

test('one sees over the reeds and through the trees, and past what stands in water', () => {
  const sees = (ground, prop) => { const { losClear, losSoft, tile } = cellOf(ground, prop, false); assert.equal(tile, TILE.WALL); return losClear ? 'clear' : losSoft ? 'soft' : 'not at all' }
  assert.equal(sees('ow_water_0', 'ow_deco_tallreed'), 'clear')
  for (const n of ['ow_tree_birch', 'ow_tree_bogpine', 'ow_tree_spruce', 'ow_deadtree_mire', 'ow_deadtree_wet']) assert.equal(sees('ow_water_0', n), 'soft', n)
})

// (for the entrance's editor, and for the look `today`, which draws no scenery)
test('each kind has a plain tile of its own too', () => {
  const seen = new Set()
  for (const name of [...STANDS, ...LIES, 'ow_tree_birch', 'ow_tree_bogpine', 'ow_tree_spruce', 'ow_deadtree_mire', 'ow_deadtree_wet', 'ow_deco_tallreed', 'ow_boards']) {
    assert.ok(KALEVA_SKINS.includes(name), `${name} is not loaded`)
    const { width, height, pixels } = readPng(fileURLToPath(new URL(`../renderer/assets/tiles/${name}.png`, import.meta.url)))
    assert.deepEqual([width, height], [16, 16], name)
    let ink = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 127) ink++
    assert.ok(ink > 30 && ink < (name === 'ow_boards' ? 257 : 200), `${name}: ${ink} pixels of it`)
    seen.add(Buffer.from(pixels).toString('base64'))
  }
  assert.equal(seen.size, 13, 'no two alike')
})

test('copper rock is rock', () => {
  assert.equal(copperOf('ow_mtn_lat_3_7'), 'ow_mtn_lat_3_7_cu')
  for (const n of ROCK) {
    const cu = copperOf(n)
    assert.ok(isRock(cu) && isMass(cu) && isMassSkin(cu) && LOS_TALL_PREFIXES.some(p => cu.startsWith(p)), cu)
    assert.equal(resolveHarvest(field(cu), 4, 4), null, `${cu} can be mined`)
  }
  // in the midst of a massif and at its rim: as many pictures as the plain rock has there, in the same places
  const round = 'ow_mtn_lat_0_0', skin = 'ow_mtn_ground_0', bare = m => { for (let x = 0; x < 9; x++) m[5][x].overlay = null; return m }
  for (const of of [m => m, bare]) for (const n of ['ow_mtn_lat_0_0', 'ow_mtn_lat_4_5', 'ow_mtn_ridge_dr_2']) {
    const plain = artOf(of(field(n, { skin, round }))), copper = artOf(of(field(copperOf(n), { skin, round })))
    let veined = 0
    for (let i = 0; i < 400; i++) {
      const at = [4, 4, 80200 + i % 20, 80200 + Math.floor(i / 20), KALEVA_SEED, false], a = sceneryOf(look, plain, ...at), b = sceneryOf(look, copper, ...at)
      assert.ok(a.length > 0)
      assert.deepEqual(b.map(({ pic, ...it }) => ({ ...it, pic: pic.replace(/_cu$/, '') })), a)
      for (const it of b) { assert.equal(it.pic.endsWith('_cu'), PEAKS.includes(it.pic.replace(/_cu$/, '')), it.pic); if (it.pic.endsWith('_cu')) veined++ }
    }
    assert.ok(veined > 60, `${n}: ${veined} veined peaks on 400 tiles`)
  }
})

test('no other map\'s look is changed', () => {
  // (key by key: told apart by what they are, never printed whole)
  const same = (now, before, what) => { assert.equal(Object.keys(now).join(), Object.keys(before).join(), what); for (const k in now) assert.ok(now[k] === before[k], `${what}: ${k}`) }
  assert.deepEqual(Object.keys(LOOKS), LOOKS_BEFORE.map(b => b.name))
  for (const { name, was, recipes, pictures } of LOOKS_BEFORE) {
    kalevaLook(LOOKS[name])
    same(LOOKS[name], was, name)
    same(LOOKS[name].recipes, recipes, `${name}'s recipes`)
    assert.deepEqual(LOOKS[name].pictures, pictures, name)
  }
  assert.deepEqual(pictureTiles(), TILES_BEFORE)
  assert.deepEqual(Object.keys(KALEVA_PICTURES).filter(n => n in PICTURES), [], 'a picture of the game\'s own by the same name')
})

test('the map\'s look is the game\'s with these added, one object however often it is asked for', () => {
  const own = LOOKS[DEFAULT_LOOK]
  assert.ok(look !== own && kalevaLook(own) === look && kalevaLook(LOOKS.deepwood) !== look)
  for (const k of ['art', 'rails', 'cover']) assert.ok(look[k] === own[k], k)   // (`ground`: kaleva-tones.test.js)
  for (const k in own.recipes) assert.ok(look.recipes[k] === own.recipes[k], k)
  assert.deepEqual(picturesOf(look).toSorted(), [...picturesOf(own), ...Object.keys(KALEVA_PICTURES)].sort())
})

// The renderer's side: `mapScenery`, which game.js sets on this map and on no other.
test('the renderer draws a map\'s own scenery while it is on that map, its pictures built once', () => {
  const renderer = new Renderer(fakeCanvas(), { tileLayer: makeDirectTileLayer(), weatherLayer: null }), made = []
  const defs = { ...PICTURES, ...KALEVA_PICTURES }
  renderer.sprites = Object.fromEntries(pictureTiles(defs).map(t => [t, { t }]))
  globalThis.document = { createElement: () => { const c = fakeCanvas(); made.push(c); return c } }
  globalThis.saveAPI = { loadSceneryPictures: async () => ({}) }
  try {
    setLook(null)
    const plain = renderer.sceneryNow(), base = made.length
    assert.ok(plain.look === LOOKS[DEFAULT_LOOK] && !plain.pictures.bare_kelo_snag)
    renderer.mapScenery = KALEVA_SCENERY
    const here = renderer.sceneryNow()
    assert.ok(here.look === look && picturesOf(look).every(p => here.pictures[p]?.canvas))
    assert.equal(made.length - base, 1, 'its own pictures and their mirror images, all on one sheet')
    const again = renderer.sceneryNow()
    assert.ok(again.look === here.look && again.pictures === here.pictures, 'the tile layer drops its chunks when either changes')
    renderer.mapScenery = null
    const away = renderer.sceneryNow()
    assert.ok(away.look === plain.look && away.pictures === plain.pictures)
    // the look that draws no scenery draws none here either
    setLook('today')
    renderer.mapScenery = KALEVA_SCENERY
    assert.equal(renderer.sceneryNow(), null)
  } finally { setLook(null); delete globalThis.saveAPI; delete globalThis.document }
})

// ---- ground that is painted (data/strand-beds.js; render/beds.js) ----
const square = at => Array.from({ length: 14 }, (_, y) => Array.from({ length: 14 }, (_, x) => ({ tile: TILE.FLOOR, ...at(x, y) })))
const laid = (map, painted, x0, x1) => itemsIn(look, artOf(map, painted), x0, 0, x1, 14, 0, 0, KALEVA_SEED)
test('beside painted ground the look lays no edge of its own, and on it nothing', () => {
  const edge = /^(gr_(nw|ne|sw|se)_|ds_|rd_)/
  for (const [skin, bed, plain] of [['ow_grass_0', 'dry', 'ow_sand_0'], ['ow_grass_1', 'rock', 'ow_mtn_ground_2'], ['ow_dirt_0', 'wet', 'ow_sand_flat'], ['ow_dirt_1', 'heath', 'ow_grass_0'], ['ow_sand_0', 'heath', 'ow_grass_1'], ['ow_sand_0', 'sea', 'ow_water_0'], ['ow_water_0', 'sea', 'ow_water_1']]) {
    const map = square(x => (x < 7 ? { skin } : { skin: plain, bed })), alone = square(() => ({ skin }))
    assert.deepEqual(laid(map, true, 7, 14), [], `${bed}: nothing on it`)
    assert.deepEqual(laid(map, true, 0, 7), laid(alone, false, 0, 7), `${skin} beside ${bed}`)
    // (and where the painter cannot run, the ground is what its tiles are)
    assert.deepEqual(laid(map, false, 0, 14), laid(square(x => ({ skin: x < 7 ? skin : plain })), false, 0, 14))
  }
  // open water goes by how far off land is, and has nothing of a shore's
  const shore = laid(square(x => (x < 9 ? { skin: `ow_water_${x & 1}` } : { skin: 'ow_sand_0', bed: 'dry' })), true, 6, 9)
  assert.deepEqual([...new Set(shore.map(it => /^wt_(mid|deep)_/.exec(it.pic)?.[1]))].sort(), ['deep', 'mid'])
  assert.ok(shore.every(it => it.x < 8 * 16), 'none of its depth on the cells by the sand')
  // what a cell carries is drawn as ever: a painted ground is no reason to lose the tree on it
  const tree = square((x, y) => ({ skin: 'ow_sand_0', bed: 'dry', overlay: x === 5 && y === 9 ? 'ow_deadtree_kelo' : undefined }))
  assert.equal(laid(tree, true, 0, 14).length, 1)
})
test('where no ground is painted the look asks for what it asked before', () => {
  const skins = ['ow_grass_0', 'ow_grass_1', 'ow_dirt_0', 'ow_dirt_3', 'ow_sand_0', 'ow_sand_flat', 'ow_water_0', 'ow_water_1', 'ow_mtn_ground_1'], tones = [null, null, null, 'p', 'm', 'w1', 'w3'], game = groundInTones(LOOKS[DEFAULT_LOOK].ground)
  let n = 0
  for (let i = 0; i < 2000; i++) {
    const at = (x, y, s, of) => of[Math.floor(roll(x >> 1, y >> 1, i, s) * of.length)], cells = Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => ({ skin: at(x, y, 1, skins), tone: at(x, y, 2, tones) })))
    for (const painted of [false, true]) {
      const near = nearOf(artOf(cells, painted), 3, 3), mine = look.ground(near, cells[3][3].skin, i, 7 * i, KALEVA_SEED)
      assert.deepEqual(mine, game(near, cells[3][3].skin, i, 7 * i, KALEVA_SEED))
      n += mine.length
    }
  }
  assert.ok(n > 2000)
})
