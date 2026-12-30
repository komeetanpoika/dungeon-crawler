// The mountain's entrance as set tiles (renderer/pocket/strip.js,
// renderer/data/pocket/strip-mountain.json): plain land, painted in the tile
// editor and taken back by a command (tools/pocket/strip.mjs, strip-case.mjs),
// that no rule lays anew. The land behind it is laid round it. What the painted
// one has to be is asked here and nowhere else, and no more of it than checkStrip
// asks but the walk to the bowl; the painting and the command are tried on the
// entrance as the generator lays it, so whoever repaints the real one breaks
// none of it. Cells of a strip are [x, y] from its north-west corner, as the
// editor counts them; places on the region are [across, depth].
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { KALEVA_SEED } from '../renderer/pocket/kaleva.js'
import { KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { MOUNTAIN_PLAN } from '../renderer/pocket/plan-mountain.js'
import { JOIN, makeStrip, stripCell, stripFrom, layStrip, walkOf, checkStrip } from '../renderer/pocket/strip.js'
import { DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { MapBuilder } from '../renderer/terrain/lib.js'
import { setKind, kindAt } from '../renderer/pocket/kaleva-land.js'
import { TILE } from '../renderer/systems/entities.js'
import { splitTone } from '../renderer/data/kaleva-tones.js'
import { stripToCase, caseToStrip } from '../tools/pocket/strip-case.mjs'
import { entrance, stripText } from '../tools/pocket/strip.mjs'
import { given, layAll, landFile, stripFile, storedStrips } from '../tools/pocket/lay-land.mjs'
import { walkIn } from '../tools/pocket/walk-in.mjs'
import { breaksOff } from './helpers/breaks-off.js'
import { same, painted } from './helpers/strips.js'

const T = kalevaMouth('mountain'), LENGTH = T.mouth.length
// (moss and peat are the plain tile with a tone to its name)
const SKINS = new Set([...WILDS_SKINS, ...KALEVA_SKINS]), loads = name => SKINS.has(splitTone(name).skin)
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const ROCK = 'ow_mtn_lat_0_0'
// the painted entrance, and the one the generator lays today
const { strips, monuments } = given(), set = strips.mountain, unset = layRegion('mountain', null, monuments), own = stripFrom(unset)
const depthOf = (x, y) => T.adOf(own.x + x, own.y + y).d

// the region laid round the set one, its field before any edge was drawn, and
// the region finished
let land, field, deep
before(() => {
  land = layRegion('mountain', set, monuments)
  field = stripFrom(land)
  const o = layKalevaOutside({ mountain: land })
  joinLand(land, o)
  deep = finishKalevaDeep(land, finishKalevaOutside(o))
})

const joined = (x, y) => depthOf(x, y) >= LENGTH - JOIN
const cells = (f = () => true) => { const out = []; for (let y = 0; y < own.h; y++) for (let x = 0; x < own.w; x++) { const c = stripCell(own, x, y); if (c && f(c, x, y)) out.push([x, y]) } return out }
// a bare cell of grass well inside, and one with a small tree
const inside = (x, y) => { const d = depthOf(x, y); return d > 14 && d < 50 }
const bare = (c, x, y) => inside(x, y) && c.ground === 'ow_grass_0' && !c.prop
const [bx, by] = cells(bare)[40]
const [tx, ty] = cells((c, x, y) => inside(x, y) && c.prop === 'ow_tree_small')[0]

const after1 = (...strokes) => caseToStrip(painted(stripToCase(own), ...strokes), own)

test('to the editor and back with nothing painted: the same strip', () => {
  for (const strip of [set, own]) {
    const kase = stripToCase(strip)
    assert.deepEqual([kase.w, kase.h, kase.fixed, kase.look], [T.mouth.a1 - T.mouth.a0 + 1, LENGTH, true, DEFAULT_LOOK])
    // its scenery scattered as the game scatters it there (mouth-session.js mouthSceneryAt)
    const { X, Y } = T.toOutside(strip.x, strip.y)
    assert.deepEqual(kase.world, { offX: X, offY: Y, seed: KALEVA_SEED })
    // opened on the way in, not on the rock in its corner
    assert.deepEqual(kase.start, { x: 70, y: LENGTH - 1 - 24 })
    const back = caseToStrip(painted(kase), strip)
    same(back, strip)
    assert.ok(stripText(back) === stripText(strip), 'and written alike')
  }
  // painted all over to look like another: that other one
  const other = stripToCase(own), over = caseToStrip({ ...painted(stripToCase(set)), base: other.base, overlay: other.overlay, props: other.props }, set)
  same(over, own)
  assert.ok(stripText(over) === stripText(own))
  // a tree put up and taken away again leaves no trace
  const tree = after1(['overlay', bx, by, 'ow_tree_apple'])
  assert.ok(stripText(tree) !== stripText(own))
  assert.ok(stripText(caseToStrip(painted(stripToCase(tree), ['overlay', bx, by, null]), tree)) === stripText(own))
})

test('the tiles on offer are the game\'s own here, all the entrance is made of among them, and no edge or bank', () => {
  const { palette } = stripToCase(set)
  assert.deepEqual(palette.filter(n => !loads(n)), [])
  assert.deepEqual(set.names.filter(n => !palette.includes(n)), [])
  assert.deepEqual(palette.filter(n => /_edge_|_bank_|_shore_|_pond_|_k_|^ow_mtn_lat_(?!0_0$)|^ow_mtn_ridge/.test(n)), [])
  assert.equal(new Set(palette).size, palette.length)
  assert.ok(palette.length < 300, `${palette.length} to look through`)
})

test('a mountain or a tree painted shuts its cell, painted away opens it; a small stone never shuts one', () => {
  const way = (x, y, ...strokes) => { const b = new MapBuilder('strip', 'pocket', 'pocket', T.w, T.h); layStrip(b, after1(...strokes)); return b.walkG[own.y + y][own.x + x] }
  const on = (skin, ...more) => way(bx, by, ['overlay', bx, by, skin], ...more)
  const mark = (x, y, collision) => ['props', x, y, { collision }]
  assert.equal(way(bx, by), true, 'bare grass')
  for (const skin of [ROCK, 'ow_tree_small', 'ow_tree_pine_trunk', 'ow_bush_0', 'ow_prop_log', 'ow_tent_tan_00']) assert.equal(on(skin), false, skin)
  assert.equal(way(tx, ty), false, 'a tree that stands there')
  assert.equal(way(tx, ty, ['overlay', tx, ty, null]), true, 'the tree painted away')
  for (const skin of ['ow_rock_gray_0', 'ow_rock_gray_moss_1', 'ow_mtn_rock_3']) { assert.equal(on(skin), true, skin); assert.equal(on(skin, mark(bx, by, 'wall')), true, `${skin} marked shut`) }
  for (const skin of ['ow_deco_flower_0', 'ow_deco_reeds_0', 'ow_deco_skull', 'ow_kaleva_cairn', 'ow_kaleva_cairn_l']) assert.equal(on(skin), true, skin)
  // the ground: water shut, but where planks lie; all else open
  assert.equal(way(bx, by, ['base', bx, by, 'ow_water_0']), false)
  assert.equal(on('ow_pier_deck_h_1', ['base', bx, by, 'ow_water_0']), true, 'planks over water')
  assert.equal(on('ow_deco_reeds_0', ['base', bx, by, 'ow_water_0']), false, 'reeds in water')
  assert.equal(way(bx, by, ['base', bx, by, 'ow_dirt_0']), true)
  // a way set by hand goes before the picture's
  assert.equal(way(bx, by, mark(bx, by, 'wall')), false)
  assert.equal(way(tx, ty, mark(tx, ty, 'walkable')), true)
  assert.equal(walkOf('ow_grass_0', 'ow_prop_log', null), false)
})

test('the pictures alone tell the way: the entrance as the generator lays it has no cell marked', () => {
  assert.deepEqual(own.marks, [])
})

test('as the generator lays it, a trail leads from the city\'s road to a burnt-out fire and a tent', () => {
  const at = (a, d) => { const { x, y } = T.cell(a, d); return stripCell(own, x - own.x, y - own.y) }
  const gaps = [], { trail, fire } = MOUNTAIN_PLAN.strip
  for (let i = 1; i < trail.length; i++) for (let d = Math.max(3, trail[i - 1][1]); d <= trail[i][1]; d++) {
    // (between two of its points it lies between their columns; its last steps
    // go round the tent, and are one wide)
    const [lo, hi] = [trail[i - 1][0], trail[i][0]].sort((p, q) => p - q)
    const n = Array.from({ length: hi - lo + 2 }, (_, k) => at(lo + k, d)).filter(c => /^ow_dirt/.test(c.ground) && walkOf(c.ground, c.prop)).length
    if (n < (d > 35 ? 1 : 2)) gaps.push(`d ${d}: ${n} wide`)
  }
  assert.deepEqual(gaps, [])
  const by = [-4, -3, -2, -1, 0, 1, 2, 3, 4].flatMap(e => [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(k => at(fire[0] + k, fire[1] + e)?.prop))
  assert.ok(by.includes('ow_prop_campfire_cold') && by.some(p => /^ow_tent/.test(p ?? '')))
})

// ---- what is refused ----
const rowAt = d => own.h - 1 - d, propAt = (x, y) => stripCell(own, x, y)?.prop ?? ''
// rock across the whole entrance from depth d to e, each tree it cuts taken away whole
const wall = (d, e) => [
  ...cells((c, x, y) => y <= rowAt(d) && y >= rowAt(e)).map(([x, y]) => ['overlay', x, y, ROCK]),
  ...cells((c, x, y) => (y === rowAt(e) - 1 && /_top$/.test(c.prop)) || (y === rowAt(d) + 1 && /_trunk$/.test(c.prop))).map(([x, y]) => ['overlay', x, y, null]),
]
// a column with nothing standing about the line its last rows begin at
const [gx] = cells((c, x, y) => y === rowAt(LENGTH - JOIN) && [-1, 0, 1, 2].every(k => stripCell(own, x, y + k) && !propAt(x, y + k)))[0]
// the lowest cell of the entrance in a column: what would stand below it is not the entrance's
const foot = x => { for (let y = own.h - 1; ; y--) if (stripCell(own, x, y)) return y }
const REFUSED = [
  ['rock across the gap', wall(50, 51), 'nobody can get past here', d => d < 50],
  ['rock across before the switch', wall(4, 5), 'nobody can get past here', d => d < 4],
  ['rock all along its near edge', wall(0, 5), 'nobody can get past here', d => d < 3],
  ['the top half of a pine at the edge', [['overlay', 70, foot(70), 'ow_tree_pine_top']], 'half a tree', d => d === LENGTH - 1 - foot(70)],
  ['a trunk under the generator\'s rows', [['overlay', gx, rowAt(LENGTH - JOIN - 1), 'ow_tree_pine_trunk'], ['overlay', gx, rowAt(LENGTH - JOIN), 'ow_tree_pine_top']], 'half a tree', d => d === LENGTH - JOIN - 1],
  ['a tile nobody has', [['overlay', bx, by, 'ow_no_such_tile']], 'the game does not load this tile here', d => d === depthOf(bx, by)],
  ['a ground nobody has', [['base', bx, by, 'ow_no_such_ground']], 'the game does not load this tile here', d => d === depthOf(bx, by)],
  ['no ground at all', [['base', bx, by, null]], 'there is no ground here', d => d === depthOf(bx, by)],
  ['a single tile of mountain', [['overlay', bx, by, ROCK]], 'mountain has to stand two tiles thick, twelve or more together', d => d === depthOf(bx, by)],
]

// A throwaway home for an entrance: a strip, the three lands beside it, a file
// for the painting. `lay` keeps what it was asked to lay.
const homes = []
let stored
before(() => { stored = layAll() })
after(() => { for (const dir of homes) fs.rmSync(dir, { recursive: true, force: true }) })
function home(strip = own) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleva-strip-')), asked = []
  homes.push(dir)
  if (strip) fs.writeFileSync(stripFile('mountain', dir), stripText(strip))
  for (const name of ['mountain', 'marsh', 'strand']) fs.copyFileSync(landFile(name), landFile(name, dir))
  return { dir, cases: path.join(dir, 'strip-cases.generated.json'), own: () => own, lay: strips => { asked.push(strips); return stored }, asked }
}
const casesOf = h => JSON.parse(fs.readFileSync(h.cases, 'utf8'))
const paint = (h, ...strokes) => { const all = casesOf(h); all['strip-mountain'] = painted(all['strip-mountain'], ...strokes); fs.writeFileSync(h.cases, JSON.stringify(all)) }
const bytesOf = h => Object.fromEntries(fs.readdirSync(h.dir).sort().map(f => [f, fs.readFileSync(path.join(h.dir, f)).toString('base64')]))
const stripOf = h => storedStrips(h.dir).mountain

test('a strip is refused by cell and reason', () => {
  for (const [strip, which] of [[set, 'the painted one'], [own, 'the generator\'s']]) assert.deepEqual(checkStrip(strip, { T, loads }), [], `${which} is sound`)
  for (const [what, strokes, why, where] of REFUSED) {
    const h = home()
    entrance('open', 'mountain', h)
    paint(h, ...strokes)
    const was = bytesOf(h), r = entrance('take', 'mountain', h)
    assert.equal(r.ok, false, what)
    const found = r.faults.filter(f => f.why === why)
    assert.ok(found.length && found.every(f => where(f.d)), `${what}: ${JSON.stringify(r.faults.slice(0, 5))}`)
    assert.ok(r.faults.length === found.length, `${what}: for nothing else: ${JSON.stringify(r.faults.filter(f => f.why !== why).slice(0, 5))}`)
    // (said as the editor counts cells)
    const { a, d } = found[0]
    assert.ok(r.said.some(l => l.includes(`cell ${a - T.mouth.a0}, ${LENGTH - 1 - d}: ${why}`)), `${what}: ${r.said.join('\n')}`)
    const is = bytesOf(h)
    for (const f of Object.keys(was)) assert.ok(is[f] === was[f], `${what}: ${f} is as it was`)
    assert.equal(h.asked.length, 0, `${what}: no land laid`)
  }
})

test('a nook of a few tiles between trees is no way shut, one of six is', () => {
  // (a stretch of bare lawn four wide, where the switch out lies)
  const lawn = (x, d) => [0, 1, 2, 3].every(i => [8, 9, 10, 11, 12].every(e => { const c = stripCell(own, x + i, rowAt(d + e - 8)); return c && !c.prop && c.ground.startsWith('ow_grass') }))
  const x = Array.from({ length: own.w - 4 }, (_, i) => i).find(i => lawn(i, 8)), tree = (i, d) => ['overlay', x + i, rowAt(d), 'ow_tree_small']
  assert.deepEqual(checkStrip(after1(tree(0, 9), tree(2, 9), tree(1, 10)), { T, loads }), [], 'one tile between three trees')
  const pen = [9, 10, 11].flatMap(d => [tree(0, d), tree(3, d)]).concat([tree(1, 12), tree(2, 12)])
  assert.deepEqual(checkStrip(after1(...pen), { T, loads }).map(f => [f.d, f.why]), [[11, 'nobody can get past here']], 'six of them')
})

test('a glade that trees close all round is nobody\'s trap', () => {
  const ring = ORTHO.map(([dx, dy]) => ['overlay', bx + dx, by + dy, 'ow_tree_small'])
  assert.deepEqual(checkStrip(after1(...ring), { T, loads }), [])
})

// ---- the land round it ----
test('peat and moss are painted by the ground\'s name, and laid and taken back as they were', () => {
  const b = new MapBuilder('t', 'pocket', 'pocket', T.w, T.h)
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) b.g(x, y, 'ow_grass_0')
  const cells = { '10,20': 'ow_dirt_2~p', '11,20': 'ow_dirt_2', '12,20': 'ow_grass_0~m' }
  layStrip(b, makeStrip('mountain', (x, y) => ({ ground: cells[`${x},${y}`] ?? 'ow_grass_1', prop: null })))
  const at = x => { const X = own.x + x, Y = own.y + 20; return [b.palette[b.ground[Y][X]], kindAt(b, X, Y)] }
  assert.deepEqual([9, 10, 11, 12].map(at), [['ow_grass_1', 0], ['ow_dirt_2', 1], ['ow_dirt_2', 0], ['ow_grass_0', 2]])
  const back = stripFrom({ T, b })
  for (const [k, ground] of Object.entries(cells)) assert.equal(stripCell(back, ...k.split(',').map(Number)).ground, ground)
  // painted over with plain ground a cell is plain again
  setKind(b, own.x + 11, own.y + 20, 1)
  layStrip(b, makeStrip('mountain', () => ({ ground: 'ow_grass_0', prop: null })))
  assert.deepEqual([10, 11, 12].map(at), Array(3).fill(['ow_grass_0', 0]))
})

test('its last 8 rows are the generator\'s own', () => {
  // (if not, the plan has changed: npm run entrance -- join mountain)
  same(set, own, joined)
  assert.equal(JOIN, 8)
})

test('no later pass changes a cell of it', () => {
  same(field, set)
  assert.ok(cells().length > 8000, `${cells().length} cells`)
})

test('the land behind carries straight on', () => {
  // laid round the set entrance and laid with the generator's: the same land
  const { b } = unset, at = (m, x, y) => [m.palette[m.ground[y][x]], m.prop[y][x] < 0 ? '' : m.palette[m.prop[y][x]], m.walkG[y][x]].join(' ')
  const round = layRegion('mountain', set, monuments).b, off = []
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) if (T.adOf(x, y).d >= LENGTH && at(b, x, y) !== at(round, x, y)) off.push(`${x},${T.adOf(x, y).d}`)
  assert.ok(off.length <= 40, `${off.length} cells: ${off.slice(0, 20).join(' ')}`)
})

test('nobody is shut in: from every open cell deeper than 8 there is a way to the gap that never goes back past 8', () => {
  // (every one he can get to: a glade that trees close all round is not; and
  // but for a nook of a few tiles between trees)
  const walkedTo = may => {
    const c = T.cell(240, LENGTH + 20), seen = new Set(), stack = [], key = (x, y) => y * T.w + x
    const go = (x, y) => { if (deep.map[y]?.[x]?.tile === TILE.FLOOR && may(x, y) && !seen.has(key(x, y))) { seen.add(key(x, y)); stack.push([x, y]) } }
    for (let r = 0; !stack.length; r++) for (let x = c.x - r; x <= c.x + r; x++) go(x, c.y)
    while (stack.length) { const [x, y] = stack.pop(); for (const [dx, dy] of ORTHO) go(x + dx, y + dy) }
    return seen
  }
  const past = (x, y) => T.adOf(x, y).d > T.lines.out, on = walkedTo(past), all = walkedTo(() => true)
  assert.ok(on.size > 50000 && all.size > on.size, `${on.size} cells of ${all.size}`)
  // (beside the entrance lies the outside map's own land)
  const shut = new Set([...all].filter(i => { const x = i % T.w, y = Math.floor(i / T.w); return past(x, y) && T.inField(x, y) && !on.has(i) })), stretches = []
  for (const s of shut) {
    const all = [s]
    shut.delete(s)
    for (const i of all) for (const j of [i - 1, i + 1, i - T.w, i + T.w]) if (shut.delete(j)) all.push(j)
    stretches.push(all)
  }
  assert.deepEqual(stretches.filter(c => c.length >= 6).map(c => `${c.length} cells by ${c[0] % T.w},${T.adOf(c[0] % T.w, Math.floor(c[0] / T.w)).d}`), [])
})

// (3.75 tiles a second: 450 steps are two minutes)
for (const a of [174, 240, 305]) test(`from the entrance at ${a} he stands at the bowl within two minutes`, () => {
  const r = walkIn(deep.map, T, deep.laid, { startA: a, startD: 8 })
  assert.ok(r.ok, `lost by ${r.at.join(', ')} after ${r.steps} steps, looking for ${r.during}`)
  assert.ok(r.steps <= 450, `${r.steps} steps`)
})

// ---- the command ----
test('it is laid from the plan once, never over one that is there', () => {
  const h = home(null), r = entrance('make', 'mountain', h)
  assert.ok(r.ok, r.said.join('\n'))
  same(stripOf(h), own)
  same(h.asked[0].mountain, own)
  const was = bytesOf(h), again = entrance('make', 'mountain', h)
  assert.equal(again.ok, false)
  assert.match(again.said.join('\n'), /strip-mountain\.json is there already/)
  assert.deepEqual(Object.keys(was).filter(f => bytesOf(h)[f] !== was[f]), [])
})

test('opening again keeps painting not yet taken back', () => {
  const h = home(), first = entrance('open', 'mountain', h)
  assert.ok(first.ok)
  same(caseToStrip(casesOf(h)['strip-mountain'], own), own)
  paint(h, ['overlay', bx, by, 'ow_tree_small'], ['overlay', bx + 1, by, 'ow_tree_small'])
  const again = entrance('open', 'mountain', h)
  assert.ok(again.ok)
  assert.match(again.said.join('\n'), /2 cells painted before and not yet taken back/)
  assert.equal(casesOf(h)['strip-mountain'].overlay[by][bx], 'ow_tree_small', 'the tree is still there')
  // nothing painted: it is opened as it is stored now
  const h2 = home()
  entrance('open', 'mountain', h2)
  fs.writeFileSync(stripFile('mountain', h2.dir), stripText(after1(['overlay', bx, by, 'ow_bush_0'])))
  assert.doesNotMatch(entrance('open', 'mountain', h2).said.join('\n'), /not yet taken back/)
  assert.equal(casesOf(h2)['strip-mountain'].overlay[by][bx], 'ow_bush_0')
})

test('taken back: the strip is written, the land laid round it, and the painting is done with', () => {
  const h = home()
  assert.equal(entrance('take', 'mountain', h).ok, false, 'nothing was opened')
  entrance('open', 'mountain', h)
  // (a tile painted twice over is one cell; one painted as it was is none)
  paint(h, ['overlay', bx, by, 'ow_tree_small'], ['overlay', tx, ty, 'ow_tree_small'])
  const r = entrance('take', 'mountain', h)
  assert.ok(r.ok, r.said.join('\n'))
  assert.match(r.said.join('\n'), /1 cell painted/)
  same(stripOf(h), after1(['overlay', bx, by, 'ow_tree_small']))
  same(h.asked[0].mountain, stripOf(h))
  assert.deepEqual(casesOf(h), {})
  assert.equal(entrance('take', 'mountain', h).ok, false, 'nothing is left to take')
})

test('what was painted is kept beside, as it was, when it is opened again and when it is taken', () => {
  const h = home(), kept = path.join(h.dir, 'strip-cases.before.generated.json')
  entrance('open', 'mountain', h)
  assert.ok(!fs.existsSync(kept), 'nothing painted: nothing to keep')
  paint(h, ['overlay', bx, by, 'ow_tree_small'])
  const painting = fs.readFileSync(h.cases)
  for (const word of ['open', 'take']) {
    fs.rmSync(kept, { force: true })
    const r = entrance(word, 'mountain', h)
    assert.ok(r.ok && r.said.some(line => line.includes('strip-cases.before.generated.json')), `${word}: ${r.said.join('\n')}`)
    assert.ok(fs.readFileSync(kept).equals(painting), word)
  }
  // opened and closed with nothing painted, twice over: it is still there
  entrance('open', 'mountain', h); entrance('open', 'mountain', h)
  assert.ok(fs.readFileSync(kept).equals(painting))
  // and copied back it is the painting again
  fs.copyFileSync(kept, h.cases)
  assert.match(entrance('open', 'mountain', h).said.join('\n'), /1 cell painted before and not yet taken back/)
})

test('a write that breaks off leaves the painting as it was', () => {
  const h = home()
  entrance('open', 'mountain', h)
  paint(h, ['overlay', bx, by, 'ow_tree_small'])
  const painting = fs.readFileSync(h.cases)
  breaksOff(h.cases, () => assert.throws(() => entrance('take', 'mountain', h), /ENOSPC/))
  assert.ok(fs.readFileSync(h.cases).equals(painting))
  assert.ok(entrance('take', 'mountain', h).ok, 'and it is taken the next time')
})

test('what is painted in the last 8 rows is dropped, and pictures placed by hand too; it says so', () => {
  const h = home(), y = rowAt(LENGTH - JOIN), [x] = cells((c, x, y0) => y0 === y && c.ground === 'ow_grass_0' && !c.prop)[0]
  entrance('open', 'mountain', h)
  paint(h, ['overlay', bx, by, 'ow_tree_small'], ['overlay', x, y, 'ow_bush_0'], ['overlay', x, 0, 'ow_bush_0'])
  const all = casesOf(h)
  all['strip-mountain'].scenery = [{ pic: 'pine_a', x: 300, y: 500, flip: false }]
  fs.writeFileSync(h.cases, JSON.stringify(all))
  const r = entrance('take', 'mountain', h)
  assert.ok(r.ok, r.said.join('\n'))
  assert.match(r.said.join('\n'), /2 cells painted in the 8 rows at the top/)
  assert.match(r.said.join('\n'), /1 picture placed by hand/)
  same(stripOf(h), after1(['overlay', bx, by, 'ow_tree_small']))
})

test('only what was painted goes in: what else has changed in the entrance since it was opened stays', () => {
  const h = home()
  entrance('open', 'mountain', h)
  paint(h, ['overlay', bx, by, 'ow_tree_small'])
  fs.writeFileSync(stripFile('mountain', h.dir), stripText(after1(['overlay', tx, ty, null])))
  assert.ok(entrance('take', 'mountain', h).ok)
  same(stripOf(h), after1(['overlay', bx, by, 'ow_tree_small'], ['overlay', tx, ty, null]))
})

test('joined anew after a change of plan: the generator\'s rows, and nothing else of its', () => {
  const y = rowAt(LENGTH - 3), [x] = cells((c, x, y0) => y0 === y && c.ground === 'ow_grass_0' && !c.prop)[0], h = home()
  const bush = (s, ...at) => makeStrip(s.region, (cx, cy) => at.some(([ax, ay]) => ax === cx && ay === cy) ? { ground: 'ow_grass_0', prop: 'ow_bush_0' } : stripCell(s, cx, cy))
  h.own = () => bush(own, [x, y], [bx, by])
  const painting = after1(['overlay', tx, ty, null])
  fs.writeFileSync(stripFile('mountain', h.dir), stripText(painting))
  const r = entrance('join', 'mountain', h)
  assert.ok(r.ok, r.said.join('\n'))
  same(stripOf(h), bush(painting, [x, y]))
  same(h.asked[0].mountain, stripOf(h))
})

test('a region without an entrance of its own yet, or an unknown word, is answered in words', () => {
  for (const [command, region, says] of [['open', 'marsh', /marsh/], ['open', 'nowhere', /mountain/], ['paint', 'mountain', /make\|open\|take\|join/]]) {
    const h = home(), was = Object.keys(bytesOf(h)), r = entrance(command, region, h)
    assert.equal(r.ok, false, `${command} ${region}`)
    assert.match(r.said.join('\n'), says)
    assert.deepEqual(Object.keys(bytesOf(h)), was)
  }
})
