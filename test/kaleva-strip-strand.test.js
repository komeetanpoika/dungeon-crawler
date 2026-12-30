// The strand's entrance as set tiles (renderer/data/pocket/strip-strand.json): what kaleva-strip.test.js asks of
// the mountain's and of painting in general, asked of this one where it is another: it has the strand's own grounds
// among its tiles, the sea on both sides, and in it the land goes over from the city's country to the strand's
// (strand-wood.js). As there, no more is asked of the painted one than that it is sound; the rest is tried on the
// entrance as its rules lay it. Tiles here are the strand's own, [x, y]; a row is counted from the city.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { layRegion, layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { KALEVA_SEED } from '../renderer/pocket/kaleva.js'
import { STRAND, ENTRANCE } from '../renderer/pocket/plan-strand.js'
import { JOIN, stripCell, stripFrom, checkStrip, walkOf } from '../renderer/pocket/strip.js'
import { bedsOn, makeTide } from '../renderer/pocket/kaleva-tide.js'
import { grassSkin } from '../renderer/pocket/plan-ground.js'
import { layStrandParts } from '../renderer/pocket/strand-dress.js'
import { sandSkinAt } from '../renderer/wilds/desert-art.js'
import { splitTone } from '../renderer/data/kaleva-tones.js'
import { COLOURS } from '../renderer/data/strand-beds.js'
import { readGrounds, makePainter } from '../renderer/render/beds.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { isWalkable } from '../renderer/systems/entities.js'
import { isGrowth } from '../renderer/pocket/plan-land.js'
import { stripToCase, caseToStrip, loads } from '../tools/pocket/strip-case.mjs'
import { entrance, stripText } from '../tools/pocket/strip.mjs'
import { given, landFile, stripFile, storedStrips } from '../tools/pocket/lay-land.mjs'
import { readPng } from '../tools/png-read.mjs'
import { same, painted } from './helpers/strips.js'
import { paperOf } from './helpers/paper.js'

const T = kalevaMouth('strand'), LENGTH = T.mouth.length, { x0, y0, x1, y1 } = ENTRANCE, PALE = 18, OWN = 30
const files = given(), set = files.strips.strand, unset = layRegion('strand', null, files.monuments, files), own = stripFrom(unset)
const at = (x, y, strip = own) => stripCell(strip, x - strip.x, y - strip.y), row = y => y - y0
// what a cell of it is: 'pale', 'grass', 'earth', 'water', or a ground of the strand's own
const FAMILY = [[/^ow_water/, 'water'], [/^ow_sand_ripple/, 'pale'], [/^ow_grass/, 'grass'], [/^ow_dirt/, 'earth']]
const groundOf = c => { if (!c) return null; const { skin, tone } = splitTone(c.ground); return tone ?? FAMILY.find(([is]) => is.test(skin))?.[1] ?? skin }
const cells = f => { const out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = at(x, y); if (c && f(c, x, y)) out.push([x, y]) } return out }
const joined = (x, y) => row(own.y + y) >= LENGTH - JOIN

// both maps with an entrance laid in, and what the painter is asked of them (as the game has it: kaleva-session.js)
function finished(strip) {
  const { deeps: { strand }, outside } = layKaleva({ ...files, strips: { strand: strip } }, ['strand']), { map, w, h, place, tides } = strand
  const tide = makeTide({ map, w, h, place, tides: tides.map(list => ({ at: list.map(t => t[0]), cell: i => list[i][1] })) })
  const field = bedsOn({ outside, regions: { strand: { map, tide, topology: T } } }), off = T.toOutside(0, 0)
  return { deep: map, outside: outside.map, field, tides, maps: [{ map, dx: 0, dy: 0 }, { map: outside.map, dx: off.X, dy: off.Y }] }
}
let laid
before(() => { laid = finished(own) })

test('it is sound, its last 8 rows the rules\' own', () => {
  assert.deepEqual(checkStrip(own, { T, loads }), [], 'as it is laid')
  assert.deepEqual(checkStrip(set, { T, loads }), [], 'as it is painted')
  // (if not, the plan has changed: npm run entrance -- join strand)
  same(set, own, joined)
})

test('to the editor and back it is the same entrance', () => {
  assert.ok(own.names.includes('ow_sand_0~dry') && own.names.includes('ow_sand_flat~wet') && own.names.some(n => /^ow_grass_\d~heath$/.test(n)), own.names.join(' '))
  for (const strip of [set, own]) {
    const kase = stripToCase(strip)
    assert.deepEqual([kase.w, kase.h], [x1 - x0 + 1, LENGTH])
    const back = caseToStrip(painted(kase), strip)
    same(back, strip)
    assert.ok(stripText(back) === stripText(strip), 'and written alike')
  }
  // its grounds are on offer, pale sand among them; no edge, bank or sea is
  const { palette } = stripToCase(set)
  for (const n of ['ow_sand_0~dry', 'ow_sand_flat~wet', 'ow_grass_0~heath', 'ow_sand_ripple_0_0', 'ow_sand_ripple_7_2', 'ow_dirt_0', 'ow_water_0', 'ow_tree_pine_top']) assert.ok(palette.includes(n), n)
  assert.deepEqual(palette.filter(n => /_edge_|_bank_|_shore_|_shade_|_pond_|_k_|~(sea|sheet|salt|rock|m|p)$/.test(n)), [])
  assert.deepEqual([...palette.filter(n => !loads(n)), ...set.names.filter(n => !palette.includes(n))], [])
  for (const n of ['ow_water_0~sea', 'ow_sand_0~wet', 'ow_sand_flat~dry', 'ow_dirt_0~heath', 'ow_sand_ripple_0_0~dry']) assert.equal(loads(n), false, n)
})

test('the command lays it from its plan, once', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleva-strip-')), home = { dir, cases: path.join(dir, 'strip-cases.generated.json'), lay: strips => { asked = strips; return { lands } } }
  const lands = Object.fromEntries(['mountain', 'marsh', 'strand'].map(name => [name, gunzipSync(fs.readFileSync(landFile(name)))]))
  let asked = null
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of ['mountain', 'marsh', 'strand']) fs.copyFileSync(landFile(name), landFile(name, dir))
  const r = entrance('make', 'strand', home)
  assert.ok(r.ok, r.said.join('\n'))
  same(storedStrips(dir).strand, own)
  same(asked.strand, own)
  assert.match(entrance('make', 'strand', home).said.join('\n'), /strip-strand\.json is there already/)
  assert.ok(fs.existsSync(stripFile('strand', dir)))
})

// four grounds in blocks of four by four tiles, each of them beside each other one, well inside the wood
const BLOCKS = [['pale', 'dry', 'wet', 'heath'], ['wet', 'heath', 'pale', 'dry']], BX = 236, BY = 116
const PAINT = { pale: 'ow_sand_ripple_2_0', dry: 'ow_sand_0~dry', wet: 'ow_sand_flat~wet', heath: 'ow_grass_0~heath' }
test('dry sand, wet sand, heath and pale sand painted side by side are laid so on both maps', () => {
  const what = (x, y) => BLOCKS[(y - BY) >> 2][(x - BX) >> 2], strokes = []
  for (let y = BY; y < BY + 8; y++) for (let x = BX; x < BX + 16; x++) strokes.push(['base', x - own.x, y - own.y, PAINT[what(x, y)]], ['overlay', x - own.x, y - own.y, null])
  const { maps, field } = finished(caseToStrip(painted(stripToCase(own), ...strokes), own))
  const paint = makePainter(readGrounds(readPng(new URL('../renderer/assets/kaleva/strand-grounds.png', import.meta.url).pathname), paperOf()))
  const number = s => { const [r, g, b] = [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); return (255 << 24 | b << 16 | g << 8 | r) >>> 0 }
  const colours = { dry: new Set(COLOURS.dry.map(number)), wet: new Set(COLOURS.wet.map(number)), heath: new Set(COLOURS.heath.map(number)) }
  for (const { map, dx, dy } of maps) {
    for (let y = BY; y < BY + 8; y++) for (let x = BX; x < BX + 16; x++) {
      const c = map[y + dy][x + dx], { skin, tone } = splitTone(PAINT[what(x, y)])
      // (against the wood's grass round it pale sand has the soft edge it always had)
      const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => /^ow_grass/.test(map[y + v + dy][x + u + dx].skin) && !map[y + v + dy][x + u + dx].bed)
      if (what(x, y) === 'pale' && rim) assert.match(c.skin, /^ow_sand_(edge|ripple)_/); else assert.equal(c.skin, skin, `${x},${y}`)
      assert.equal(c.bed ?? null, tone, `${x},${y}`)
      assert.ok(isWalkable(c.tile, c))
    }
    // and every border between them painted: by it lie dots of neither tile's own colours (pale sand's own tiles the painter leaves empty)
    const dots = new Uint32Array(16 * 8 * 256), wide = 16 * 16
    assert.ok(paint(field(map), BX + dx, BY + dy, 16, 8, dots))
    const met = new Set()
    const border = (a, b, along) => {
      let over = 0
      for (let i = 0; i < 64; i++) for (let j = -6; j < 6; j++) { const [u, v] = along(i, j), c = dots[v * wide + u], mine = j < 0 ? a : b; if (mine === 'pale' ? c : !colours[mine].has(c)) over++ }
      met.add([a, b].sort().join(' '))
      assert.ok(over >= 24, `${a} and ${b}: ${over} dots by the line`)
    }
    for (const r of [0, 1]) for (const c of [0, 1, 2]) border(BLOCKS[r][c], BLOCKS[r][c + 1], (i, j) => [(c + 1) * 64 + j, r * 64 + i])
    for (const c of [0, 1, 2, 3]) border(BLOCKS[0][c], BLOCKS[1][c], (i, j) => [c * 64 + i, 64 + j])
    assert.equal(met.size, 6, 'each beside each')
  }
})

test('water from row 30 on is the strand\'s sea, before it the city\'s', () => {
  let citys = 0, strands = 0
  for (const { map, dx, dy } of laid.maps) for (const [x, y] of cells(c => isWaterSkin(c.ground))) {
    const bed = map[y + dy][x + dx].bed ?? null
    if (row(y) >= OWN) { strands++; assert.equal(bed, 'sea', `${x},${y}`) } else { citys++; assert.equal(bed, null, `${x},${y}`) }
  }
  assert.ok(citys > 200 && strands > 2000, `${citys} ${strands}`)
})

test('the trail runs from the city\'s road through the wood and ends where the yellow sand begins', () => {
  const trail = new Set(cells(c => groundOf(c) === 'earth').map(([x, y]) => `${x},${y}`)), seen = new Set(), todo = []
  const go = (x, y) => { const k = `${x},${y}`; if (trail.has(k) && !seen.has(k)) { seen.add(k); todo.push([x, y]) } }
  // (the road's two lanes end before the field: kaleva-outside.js)
  let first = y0
  while (!at(239, first) || !at(240, first)) first++
  assert.ok(/^ow_road_/.test(laid.outside[first - 1 - 0 + T.toOutside(0, 0).Y][239 + T.toOutside(0, 0).X].skin), 'the road')
  go(239, first); go(240, first)
  assert.equal(seen.size, 2, 'it begins under the road')
  for (const [x, y] of todo) { go(x + 1, y); go(x - 1, y); go(x, y + 1); go(x, y - 1) }
  assert.equal(seen.size, trail.size, 'all of it is one trail')
  const end = Math.max(...todo.map(([, y]) => y))
  for (let y = first; y < end; y++) assert.ok(todo.filter(([, v]) => v === y).length >= 2, `row ${row(y)}: under two wide`)
  assert.ok(todo.every(([x, y]) => walkOf(at(x, y).ground, at(x, y).prop, at(x, y).open)))
  assert.ok(row(end) >= OWN && todo.filter(([, y]) => y === end).some(([x]) => groundOf(at(x, end + 1)) === 'dry'), `it ends in row ${row(end)}`)
  // trees to both sides of it, but for where the pale sand runs in and the last few rows
  const lone = []
  for (let y = y0 + PALE + 4; y < end - 6; y++) { const [x] = todo.find(([, v]) => v === y), tree = d => Array.from({ length: 16 }, (_, k) => at(x + d * (k + 1), y)?.prop).some(isGrowth); if (!tree(1) || !tree(-1)) lone.push(row(y)) }
  assert.ok(lone.length <= 8, `no wood beside it in rows ${lone}`)
})

test('the two sands never meet', () => {
  const pale = cells(c => groundOf(c) === 'pale'), yellow = cells(c => ['dry', 'wet'].includes(groundOf(c)))
  assert.ok(pale.length > 400 && yellow.length > 600, `${pale.length} ${yellow.length}`)
  assert.deepEqual(pale.filter(([, y]) => row(y) > PALE), [], 'pale sand too far in')
  assert.deepEqual(yellow.filter(([, y]) => row(y) < OWN), [], 'yellow sand too far out')
  // it runs out in tongues: how far in, column by column, differs by many tiles, and some reach nearly as far as they may
  const deep = Array.from({ length: x1 - x0 + 1 }, (_, i) => Math.max(0, ...pale.filter(([x]) => x === x0 + i).map(([, y]) => row(y))))
  assert.ok(deep.filter(d => d >= PALE - 3).length >= 8 && deep.filter(d => d > 0 && d <= 8).length >= 25, deep.join(' '))
  // and the wood comes down to the water between the two
  for (const y of [y0 + 22, y0 + 26]) { const land = cells((c, x, v) => v === y && groundOf(c) !== 'water').map(([x]) => x); for (const x of [Math.min(...land), Math.max(...land)]) assert.equal(groundOf(at(x, y)), 'grass', `${x},${y}`) }
})

test('no two grounds meet in a straight line for more than 7 tiles', () => {
  const long = [], name = (x, y) => groundOf(at(x, y)) ?? null
  for (const [dx, dy] of [[1, 0], [0, 1]]) for (let l = 0; l < 150; l++) {
    let was = null, n = 0
    for (let c = 0; c < 150; c++) {
      const x = x0 + (dx ? c : l), y = y0 + (dx ? l : c), p = name(x, y), q = name(x + dy, y + dx), met = p && q && p !== q && ![p, q].includes('earth') ? `${p} ${q}` : null
      n = met && met === was ? n + 1 : 1
      was = met
      if (met && n === 8) long.push(`${met} at ${x},${y}`)
    }
  }
  assert.deepEqual(long, [])
})

test('the wood\'s grass is the game\'s, tile for tile, and so is its pale sand', () => {
  for (const [x, y] of cells(c => ['grass', 'pale'].includes(groundOf(c)))) {
    const c = at(x, y), { X, Y } = T.toOutside(x, y)
    assert.equal(c.ground, groundOf(c) === 'grass' ? grassSkin(KALEVA_SEED, X, Y) : sandSkinAt(KALEVA_SEED, X, Y), `${x},${y}`)
  }
  // a wood it is: pines by the hundred, most of them tall
  const tall = cells(c => c.prop === 'ow_tree_pine_trunk').length, small = cells(c => c.prop === 'ow_tree_small').length
  assert.ok(tall > 600 && small > 100 && small < tall, `${tall} tall, ${small} small`)
  // first here and there on the sand, then more, then the wood
  const trees = (from, to) => { const land = cells((c, x, y) => row(y) >= from && row(y) < to && groundOf(c) !== 'water'); return land.filter(([x, y]) => isGrowth(at(x, y).prop)).length / land.length }
  assert.ok(trees(0, 6) > 0 && trees(0, 6) < trees(6, 14) && trees(6, 14) < trees(20, 34), [trees(0, 6), trees(6, 14), trees(20, 34)].map(v => v.toFixed(2)).join(' '))
})

test('the two shores change under a group of boulders, one on each side of the wood', () => {
  const groups = [[], []]
  for (const [x, y] of cells(c => /^ow_kaleva_stone_/.test(c.prop ?? ''))) groups[x < 240 ? 0 : 1].push([x, y])
  for (const g of groups) assert.ok(g.length >= 12 && g.every(([, y]) => Math.abs(row(y) - OWN) <= 5), `${g.length} tiles of boulders`)
  const near = (list, x, y, r) => list.some(([a, b]) => Math.hypot(a - x, b - y) <= r)
  for (const { map, dx, dy } of laid.maps) {
    const banks = [], beds = []
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (!at(x, y)) continue; const c = map[y + dy][x + dx]; if (c.bed) beds.push([x, y]); else if (/_(bank|shore|k)_/.test(c.skin)) banks.push([x, y]) }
    const close = banks.filter(([x, y]) => near(beds, x, y, 3))
    assert.ok(banks.length > 40 && close.length > 0, `${banks.length} ${close.length}`)
    assert.deepEqual(close.filter(([x, y]) => !near(groups.flat(), x, y, 3)), [], 'a bank by a bed, and no boulders there')
    // the last of the bank on either side is under a boulder or right beside one
    for (const side of [x => x < 240, x => x >= 240]) { const last = banks.filter(([x]) => side(x)).sort((a, b) => b[1] - a[1])[0]; assert.ok(near(groups.flat(), ...last, 1.5), `the bank ends at ${last}`) }
  }
})

test('no headland, no tall rock and no ebb in it', () => {
  assert.deepEqual(own.names.filter(n => /mtn|rock|~(salt|sheet|sea)/.test(n)), [])
  for (const list of laid.tides) for (const [i] of list) { const x = i % T.w, y = Math.floor(i / T.w); assert.ok(!T.inField(x, y), `an ebb changes ${x},${y}`) }
  // no side of a height, no thing or picture of the strand's lies or stands there
  for (const [x, y] of cells(() => true)) { const c = laid.deep[y][x]; assert.ok(!c.lies && !/^(shore|tide|mn)_/.test(c.overlay ?? ''), `${x},${y}: ${c.lies} ${c.overlay}`) }
})

test('what is painted there counts for the ways: a wood right across it shuts them', () => {
  const wall = []
  for (let x = x0; x <= x1; x++) for (const y of [120, 121]) wall.push(['overlay', x - own.x, y - own.y, 'ow_tree_small'])
  const open = layStrandParts({ ...files, strip: own }).openAt(0), shut = layStrandParts({ ...files, strip: caseToStrip(painted(stripToCase(own), ...wall), own) }).openAt(0)
  const [x, y] = STRAND.start
  assert.ok(open[y * T.w + x] && open[121 * T.w + 247])
  for (let u = x0; u <= x1; u++) assert.equal(shut[121 * T.w + u], 0, `${u},121`)
})
