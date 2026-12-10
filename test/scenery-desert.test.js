// The desert's looks (round 8 of the scenery programme, data/scenery-desert.js):
// what each lays on the desert's ground and stands in place of its plants and
// rocks, on the gallery's own desert spots. The rules every look keeps
// (pictures in their room, nothing over a way or over what is to stay in
// sight) are test/scenery-looks.test.js's, which walks these looks too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { DESERTS, DESERT_PICTURES, isTrail, isHardpan, isLooseSand } from '../renderer/data/scenery-desert.js'
import { artOf, sceneryOf, itemsIn, nearOf, CELL } from '../renderer/scenery/place.js'
import { SPOTS, SEED, spotsOf } from '../tools/scenery-lab/spots.mjs'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { HARDPAN_SKINS, HARDPAN_EDGES, washAt, WASH } from '../renderer/wilds/desert-art.js'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
// (`drylands` is the pick, the giants on the windworn's ground: the game's look)
const NAMES = ['giants', 'windworn', 'drylands']
const pieces = ['wash', 'scrub', 'hardpan', 'dvillage', 'oasis'].map(id => { const spot = SPOTS.find(s => s.id === id); return { spot, cells: generatePiece(SEED, spot.wx, spot.wy).cells } })
const each = (p, f) => { for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) f(x, y, p.cells[y][x]) }
// (with the pieces where a trail crosses clay, leaves the sand as a path of earth, and runs into a well's green)
const mended = [...pieces, ...['dclay', 'dearth', 'dgrass'].map(id => { const spot = SPOTS.find(q => q.id === id); return { spot, cells: generatePiece(SEED, spot.wx, spot.wy).cells } })]
const at = (look, p, x, y) => sceneryOf(LOOKS[look], artOf(p.cells), x, y, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y, SEED)

test('the desert has its spots and its looks, and the pick is the game\'s', () => {
  assert.ok(spotsOf('desert').length >= 12)
  for (const name of NAMES) {
    assert.ok(LOOKS[name], name)
    assert.ok(DESERTS[name].pictures.every(p => PICTURES[p]), name)
    assert.equal(typeof LOOKS[name].about, 'string')
  }
  assert.equal(DEFAULT_LOOK, 'townstone')
  for (const [name, def] of Object.entries(DESERT_PICTURES)) for (const t of def.tiles.flat()) assert.ok(fs.existsSync(path.join(TILES, `${t}.png`)), `${name}: ${t}.png`)
})

test('a desert look keeps everything the game\'s look draws off the desert', () => {
  // a piece of forest: the same items, in the same order
  const s = SPOTS.find(q => q.id === 'deep'), cells = generatePiece(SEED, s.wx, s.wy).cells
  const all = name => itemsIn(LOOKS[name], artOf(cells), 20, 20, 44, 44, s.wx * PIECE, s.wy * PIECE, SEED)
  for (const name of NAMES) assert.deepEqual(all(name), all('crossings'), name)
})

test('giants: a cactus is a saguaro, two cells tall where the cell north is free; palms get a whole crown where there is room', () => {
  let tall = 0, short = 0, great = 0, crowns = 0, cacti = 0
  for (const p of pieces) each(p, (x, y, c) => {
    if (c.overlay === 'ow_cactus') {
      cacti++
      const pics = at('giants', p, x, y).filter(it => !it.under).map(it => it.pic)
      assert.ok(pics.length >= 1, `a cactus at ${p.spot.id} ${x},${y} is drawn by nothing`)
      const north = p.cells[y - 1]?.[x]
      if (pics.some(n => n.startsWith('ds_sag_'))) { tall++; assert.ok(!north?.overlay || /^ow_(tree|deadtree|bush|shrub|deco|rock|outcrop|landmark_palm)/.test(north.overlay), `a tall saguaro under ${north?.overlay}`) }
      else short++
      if (pics.some(n => n.startsWith('ds_sagx_'))) great++
    }
    if (c.overlay === 'ow_tree_palm' && at('giants', p, x, y).some(it => it.pic.startsWith('ds_palm_'))) crowns++
  })
  assert.ok(cacti > 20 && tall > cacti * 0.6, `${tall} of ${cacti} saguaros stand tall`)
  assert.ok(great >= 1, 'no great saguaro on four pieces')
  assert.ok(crowns >= 5, `${crowns} palms with a whole crown`)
  void short
})

test('giants: every picture that stands has its shade under it', () => {
  for (const name of ['giants']) for (const p of pieces) each(p, (x, y, c) => {
    if (!/^ow_(cactus|rock_brown|shrub_dry)/.test(c.overlay ?? '') || !LOOKS[name].recipes[c.overlay]) return
    const items = at(name, p, x, y)
    if (items.some(it => !it.under && it.pic.startsWith('ds_'))) assert.ok(items.some(it => it.under && it.pic.startsWith('ds_sh_')), `${name}: no shade at ${p.spot.id} ${x},${y}`)
  })
})

const isSandy = n => /^ow_(sand_|dune_|hardpan)/.test(n ?? ''), isGrassy = n => /^ow_grass/.test(n ?? ''), isEarth = n => /^ow_dirt/.test(n ?? '')
const beside = (p, x, y, f) => [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => f(p.cells[y + dy]?.[x + dx]?.skin))
// trodden pale: a trail, or earth with sand beside it
const paleCell = (p, x, y) => isTrail(p.cells[y]?.[x]?.skin) || (isEarth(p.cells[y]?.[x]?.skin) && beside(p, x, y, isSandy))

test('windworn: every trail cell is trodden pale and its edge mended against sand, clay and grass; every hardpan cell is clay', () => {
  let trails = 0, edged = 0, clay = 0, wedges = 0, onClay = 0, onGrass = 0, verges = 0
  for (const p of mended) each(p, (x, y, c) => {
    const items = at('windworn', p, x, y), pics = items.map(it => it.pic)
    if (isTrail(c.skin)) {
      trails++
      if (!c.deco) assert.ok(pics.some(n => n.startsWith('ds_trail_')), `a trail cell left orange at ${p.spot.id} ${x},${y}`)
      // its corners given up to sand (ds_tr_*) only with sand or clay beside it, to grass (the meadow's gr_*) only with grass beside it
      if (pics.some(n => n.startsWith('ds_tr_'))) { edged++; assert.ok(beside(p, x, y, isSandy), `a sand edge on a trail cell with no sand beside it at ${p.spot.id} ${x},${y}`) }
      if (pics.some(n => /^gr_(nw|ne|sw|se)_/.test(n))) { edged++; assert.ok(beside(p, x, y, isGrassy), `a grass edge on a trail cell with no grass beside it at ${p.spot.id} ${x},${y}`) }
    } else if (pics.some(n => /^ds_tr_.*_wedge/.test(n))) {
      // a wedge of trail lies on sand, clay or grass, in a corner between two trodden cells, and never on a road's verge
      wedges++
      assert.ok((isSandy(c.skin) || isGrassy(c.skin)) && !/^ow_deco_road_/.test(c.deco ?? ''), `a wedge of trail on ${c.skin} / ${c.deco}`)
      assert.ok([[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([dx, dy]) => paleCell(p, x + dx, y + dy)).length >= 2, `a wedge with no two trodden cells beside it at ${p.spot.id} ${x},${y}`)
      if (isHardpan(c.skin)) onClay++
      if (isGrassy(c.skin)) onGrass++
    }
    if (isHardpan(c.skin)) {
      clay++
      assert.ok(pics.includes(`ds_hp_${c.skin.slice('ow_hardpan_'.length)}`), `hardpan left orange at ${p.spot.id} ${x},${y}`)
      // (a road's verge on the clay is laid again over it: the clay's picture would hide it)
      if (/^ow_deco_road_sand_/.test(c.deco ?? '')) { verges++; assert.ok(pics.includes(`ds_rv_${c.deco.slice('ow_deco_road_sand_'.length)}`), `a road's verge hidden under the clay at ${p.spot.id} ${x},${y}`) }
    }
    // what lies on the ground lies under what stands and under people
    for (const it of items) if (/^ds_(trail|tr|hp|pale|warm|grav|rip|sh|fade)_/.test(it.pic)) assert.ok(it.under, `${it.pic} is not laid on the ground`)
  })
  assert.ok(trails > 300 && edged > trails * 0.3 && clay > 300 && wedges > 20, `${trails} trail cells, ${edged} edged, ${clay} of clay, ${wedges} wedges`)
  assert.ok(onClay >= 10 && onGrass >= 5, `${onClay} wedges on clay, ${onGrass} on grass`)
  assert.ok(verges >= 10, `${verges} verges on clay`)
  // a clay tile for every hardpan tile the generator can lay
  for (const skin of [...HARDPAN_SKINS, ...HARDPAN_EDGES]) assert.ok(PICTURES[`ds_hp_${skin.slice('ow_hardpan_'.length)}`], skin)
})

test('windworn: no trail meets sand, clay or grass in a bare step: every inner corner of its edge has its wedge', () => {
  // an inner corner: a cell of sand, clay or grass with a trodden cell north or south of it and one east or west
  let corners = 0
  for (const p of mended) each(p, (x, y, c) => {
    if (paleCell(p, x, y) || !(isSandy(c.skin) || isGrassy(c.skin)) || /^ow_deco_road_/.test(c.deco ?? '')) return
    const pics = at('windworn', p, x, y).map(it => it.pic)
    for (const [q, dx, dy] of [['nw', -1, -1], ['ne', 1, -1], ['sw', -1, 1], ['se', 1, 1]]) {
      if (!paleCell(p, x + dx, y) || !paleCell(p, x, y + dy)) continue
      corners++
      assert.ok(pics.some(n => n.startsWith(`ds_tr_${q}_wedge`)), `a bare inner corner (${q}) on ${c.skin} at ${p.spot.id} ${x},${y}`)
    }
  })
  assert.ok(corners > 150, `${corners} inner corners`)
})

test('windworn: a path of earth with sand beside it is trodden pale, and the pale thins out over the earth that runs on', () => {
  let pale = 0, fades = 0, far = 0
  for (const p of mended) each(p, (x, y, c) => {
    if (!isEarth(c.skin)) return
    const pics = at('windworn', p, x, y).map(it => it.pic)
    if (beside(p, x, y, isSandy)) { pale++; assert.ok(pics.some(n => n.startsWith('ds_trail_')), `earth left orange beside sand at ${p.spot.id} ${x},${y}`) }
    else {
      assert.ok(!pics.some(n => n.startsWith('ds_trail_')), `earth among grass trodden pale at ${p.spot.id} ${x},${y}`)
      const sides = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']].filter(([dx, dy]) => paleCell(p, x + dx, y + dy)).map(s => `ds_fade_${s[2]}`)
      assert.deepEqual(pics.filter(n => n.startsWith('ds_fade_')).sort(), sides.sort(), `the fade at ${p.spot.id} ${x},${y}`)
      if (sides.length) fades++; else far++
    }
  })
  assert.ok(pale >= 20 && fades >= 5 && far >= 20, `${pale} pale, ${fades} fading, ${far} left as earth`)
})

test('windworn: drifts, gravel and ripples lie only on rippled sand with nothing on it, and what stands is left as its tile', () => {
  let laid = 0
  for (const p of pieces) each(p, (x, y, c) => {
    for (const it of at('windworn', p, x, y)) {
      if (/^ds_(grav|rip|tuft)_/.test(it.pic) && !isHardpan(c.skin)) { laid++; assert.ok(c.skin.startsWith('ow_sand_ripple_') && !c.overlay && !c.deco, `${it.pic} on ${c.skin} / ${c.overlay}`) }
      if (/^ds_(pale|warm)_/.test(it.pic)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) assert.ok((p.cells[y + dy]?.[x + dx]?.skin ?? '').startsWith('ow_sand_ripple_'), `a drift reaches onto ${p.cells[y + dy]?.[x + dx]?.skin}`)
    }
  })
  assert.ok(laid > 100, `${laid} things laid on the sand`)
  assert.deepEqual(DESERTS.windworn.recipes, {})
})

test('drylands, the pick: what stands is the giants\', the ground is the windworn\'s, and nothing has two shades', () => {
  // (shades apart: a picture brings its own, and the windworn's round shade lies only under what stays a tile)
  const key = it => `${it.pic}@${it.x},${it.y}`, shade = it => it.pic.startsWith('ds_sh_')
  let stood = 0, laid = 0
  for (const p of pieces) each(p, (x, y, c) => {
    const here = at('drylands', p, x, y)
    const want = [...at('giants', p, x, y).filter(it => !it.under), ...at('windworn', p, x, y).filter(it => !shade(it))]
    // (what the game's own look stands there, a dead tree's picture, is in both)
    assert.deepEqual([...new Set(here.filter(it => !shade(it)).map(key))].sort(), [...new Set(want.map(key))].sort(), `at ${p.spot.id} ${x},${y}`)
    stood += here.filter(it => !it.under).length; laid += here.filter(it => it.under).length
    const shades = here.filter(shade).length
    assert.ok(shades <= 1, `${shades} shades under ${c.overlay} at ${p.spot.id} ${x},${y}`)
    if (/^ow_(cactus|rock_brown|shrub|deadtree)/.test(c.overlay ?? '')) assert.equal(shades, 1, `no shade under ${c.overlay} at ${p.spot.id} ${x},${y}`)
  })
  assert.ok(stood > 200 && laid > 2000, `${stood} standing, ${laid} laid`)
})

test('drylands: the bed of a dry wash is strewn with gravel, a flat of hardpan is all but bare', () => {
  let bed = 0, bedGravel = 0, flat = 0, flatGravel = 0
  for (const p of pieces) each(p, (x, y, c) => {
    if (!isHardpan(c.skin) || c.overlay) return
    const gravel = at('drylands', p, x, y).filter(it => it.pic.startsWith('ds_grav_')).length
    if (washAt(SEED, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y) < WASH.bed) { bed++; bedGravel += gravel } else { flat++; flatGravel += gravel }
  })
  assert.ok(bed > 300 && flat > 300, `${bed} bed cells, ${flat} flat cells`)
  assert.ok(bedGravel > bed * 0.35 && flatGravel < flat * 0.1, `${bedGravel} on ${bed} bed cells, ${flatGravel} on ${flat} flat cells`)
})

test('a desert look places the same things twice, and reads no cell beyond its reach', () => {
  const p = pieces[0], nameAt = artOf(p.cells)
  for (const name of NAMES) {
    const all = () => itemsIn(LOOKS[name], nameAt, 20, 20, 60, 60, p.spot.wx * PIECE, p.spot.wy * PIECE, SEED)
    assert.deepEqual(all(), all())
    assert.ok(all().every(it => Number.isInteger(it.x) && Number.isInteger(it.y) && it.x >= 18 * CELL && it.y >= 16 * CELL))
  }
  void nearOf
})
