// The pike's marsh as the rules lay it (renderer/pocket/kaleva-marsh.js, its
// numbers in plan-marsh.js): the five places and the five small things on the
// finished land, the trail that ends at the first of them, the pond with its pier
// and the jetty by the church; and that nothing is left on any map of the marsh it
// was before. Then its ground and growth (marsh-dress.js): moss, black peat and dark
// water, dark conifers and golden birches, all of it by the country it lies in. The
// maze itself: kaleva-maze.test.js. That both maps hold one land at its mouth, and
// where one switches: kaleva-join.test.js, kaleva-run.test.js. Cells are the region's,
// (x, y): x is 485 less the tiles in from the city, north at the top.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { MARSH_PLAN as P } from '../renderer/pocket/plan-marsh.js'
import { makePlan } from '../renderer/pocket/plan.js'
import { patches } from '../renderer/pocket/maze.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { fieldAt } from '../renderer/pocket/kaleva.js'
import { STAMPS, KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { signLines, stampCells } from '../renderer/pocket/kaleva-chain.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { SHADES } from '../renderer/data/kaleva-tones.js'
import { isWaterSkin, TREE_PAIRS } from '../renderer/terrain/lib.js'
import { isBankSkin } from '../renderer/wilds/shore-art.js'
import { TILE } from '../renderer/systems/entities.js'
import { narrowest, path } from '../tools/pocket/maze-checks.mjs'
import { given } from '../tools/pocket/lay-land.mjs'
import { makeShoreCheck } from '../tools/wilds/shore-lines.mjs'
import { longestLevel } from '../tools/pocket/longest-level.mjs'

const T = kalevaMouth('marsh'), W = T.w, H = T.h, MOUTH = T.mouth.length
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]], ROUND = [...ORTHO, [1, 1], [1, -1], [-1, 1], [-1, -1]]
// the design's numbers: each place's north-west tile and its size
const PLACES = { birch: [332, 244, 17, 14], peat: [203, 115, 24, 13], sunken: [119, 233, 19, 16], faces: [235, 295, 15, 10], landing: [222, 230, 18, 16] }
// each small thing's middle, and the tip of the wrong turn it lies by
const SMALL = { camp: [[315, 296], [313, 305]], graves: [[185, 263], [175, 262]], shrine: [[127, 180], [115, 177]], cutter: [[167, 299], [170, 305]], statue: [[263, 274], [274, 265]] }
const POND = [221, 238]

const files = given(), { strips, monuments } = files
let laid, deep, reached, plan, main
const cell = (x, y) => deep.map[y]?.[x], open = (x, y) => cell(x, y)?.tile === TILE.FLOOR, wet = (x, y) => isWaterSkin(cell(x, y)?.skin)
const isPlank = (x, y) => /^ow_pier_/.test(cell(x, y)?.overlay ?? '')
const apart = ([x, y], [X, Y]) => Math.hypot(x - X, y - Y)
// a byte a cell of the region: whether `is` holds there
const bytes = is => Uint8Array.from({ length: W * H }, (_, i) => (is(i % W, Math.floor(i / W)) ? 1 : 0))
// what is walked to from the entrance, on the marsh's side of the city's
function flood(from) {
  const seen = new Uint8Array(W * H), all = [[from.x, from.y]]
  assert.ok(open(from.x, from.y), 'the entrance is walked on')
  seen[from.y * W + from.x] = 1
  for (const [x, y] of all) for (const [dx, dy] of ORTHO) {
    const X = x + dx, Y = y + dy
    if (open(X, Y) && T.adOf(X, Y).d >= 0 && !seen[Y * W + X]) { seen[Y * W + X] = 1; all.push([X, Y]) }
  }
  return (x, y) => seen[y * W + x] === 1
}
before(() => {
  laid = layKaleva(files)
  deep = laid.deeps.marsh
  reached = flood(T.cell(245, T.lines.in))
  plan = makePlan(P, T, monuments)
  const start = P.maze.start[1] * W + P.maze.start[0]
  main = new Set(patches(bytes((x, y) => !wet(x, y) || isPlank(x, y)), W).find(p => p.includes(start)))
})
// land of the far bank: water lies between it and all he can come to
const yonder = (x, y) => !wet(x, y) && !main.has(y * W + x)
// the marsh's own cells: its entrance and all that lies past it (beside the entrance the city's land shows)
function* own() { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (T.adOf(x, y).d >= MOUTH || T.inField(x, y)) yield [x, y] }
// what lies past the entrance, with how deep in
function* past() { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const { d } = T.adOf(x, y); if (d >= MOUTH) yield [x, y, d] } }
// what the plan says of a tile
const says = (x, y) => plan.at(...plan.tileOf(x, y))
const isTree = c => /^ow_(tree|deadtree)_/.test(c?.overlay ?? '')
const isLand = c => /^ow_(grass|dirt)/.test(c.skin)
// how dark a tile of open water is drawn, 0 to 1; null for any other
const shadeOf = c => (/^ow_water_[01]$/.test(c.skin) ? +(/^w(\d)/.exec(c.tone ?? '')?.[1] ?? 0) / SHADES : null)
// the five drawings' tiles, and the five small things'
const drawn = () => Object.entries(PLACES).flatMap(([id, [x, y]]) => monuments[id].cells.map(c => [x + c.dx, y + c.dy]))
const finds = () => Object.entries(SMALL).flatMap(([id, [[x, y]]]) => stampCells(STAMPS[id], x, y).map(c => [c.x, c.y]))

test('the five places stand where the numbers say, every square of them, and nothing else on them', () => {
  assert.deepEqual(deep.monuments, Object.entries(PLACES).map(([id, [x, y]]) => ({ id, x, y })))
  for (const [id, [x, y, w, h]] of Object.entries(PLACES)) {
    const m = monuments[id]
    assert.deepEqual([m.w, m.h], [w, h], id)
    for (const c of m.cells) {
      const X = x + c.dx, Y = y + c.dy, t = cell(X, Y), at = `${id} ${c.dx},${c.dy}`
      assert.deepEqual([t.lies ?? null, isPlank(X, Y) ? null : t.overlay ?? null, !!t.over, t.deco ?? null], [c.lies, c.stands, !!c.stands, null], at)
      // (where the drawing leaves the tile to the land: walked on, or the land's own water)
      if (c.kind === 'land') { assert.ok(open(X, Y) || wet(X, Y), `${at}: nothing to see stops him`); continue }
      assert.equal(open(X, Y), c.kind === 'open', `${at}: ${c.kind}`)
      assert.equal(wet(X, Y), c.kind === 'water', `${at}: ${c.kind} on ${t.skin}`)
    }
  }
})

test('nothing else built within 15 tiles of a place, or on the right way', () => {
  // (all that stands but what grows or lies about, the planks, the trail's boards and the five drawings)
  const wild = /^(mn|sc)_|^ow_(tree|deadtree|bush|deco|lily|mushroom|stump|rock|boards|pier|prop_fillet)/
  const built = [...own()].filter(([x, y]) => { const { skin, overlay } = cell(x, y); return (overlay && !wild.test(overlay)) || /cobble/.test(skin) })
  assert.ok(built.length > 60, `${built.length} tiles`)
  const way = path(bytes(open), W, P.maze).map(i => [i % W, Math.floor(i / W)]), five = drawn()
  assert.ok(way.length > 400 && apart(way[0], P.maze.start) === 0 && apart(way.at(-1), P.maze.goal) === 0)
  const boxes = [...Object.entries(SMALL).map(([id, [at]]) => [at, Math.max(STAMPS[id].w, STAMPS[id].h) / 2 + 1]), [[430, 240], 6]]   // (and the fire in the entrance)
  for (const p of built) {
    const at = `${cell(...p).overlay ?? cell(...p).skin} at ${p}`
    assert.ok(boxes.some(([q, r]) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) <= r), `${at}: none of the small things'`)
    for (const q of five) assert.ok(apart(p, q) > 15, `${at}: ${apart(p, q).toFixed(1)} from a place`)
    // (five clear tiles are the way's own)
    for (const q of way) assert.ok(apart(p, q) > 5, `${at}: ${apart(p, q).toFixed(1)} from the right way`)
  }
})

test('the five small things stand whole, on dry land, near the dead end each belongs to', () => {
  assert.deepEqual(deep.finds, Object.entries(SMALL).map(([id, [[x, y]]]) => ({ id, x, y })))
  for (const [id, [[x, y], tip]] of Object.entries(SMALL)) {
    const stamp = STAMPS[id], cells = stampCells(stamp, x, y)
    assert.ok(P.maze.ends.some(e => apart(e, tip) === 0) && apart([x, y], tip) <= 15, `${id}: ${apart([x, y], tip).toFixed(1)} from its wrong turn's end`)
    for (const { x: X, y: Y, spec } of cells) {
      const t = cell(X, Y), { skin, ground, on, solid = stamp.solid } = typeof spec === 'string' ? { skin: spec } : spec, at = `${id} ${X - x},${Y - y}`
      assert.equal(ground ? t.skin : t.overlay, skin, at)
      if (on) assert.equal(t.skin, on, `${at}: what it stands on`)
      assert.ok(!wet(X, Y), `${at}: in the water`)
      // (a roof's top is walked behind)
      assert.equal(open(X, Y), !solid || !!t.over, at)
      if (!ground) assert.equal(solid, !/bedroll/.test(skin), `${at}: ${skin}`)
    }
    assert.ok(cells.some(c => ORTHO.some(([dx, dy]) => reached(c.x + dx, c.y + dy))), `${id}: nobody gets to it`)
  }
})

test('the shores beside the places are slanted as any other is', () => {
  // (by a landmark of the kit, or a place with a floor of its own, the shore within 3 tiles is left square)
  const slanted = Object.keys(PLACES).filter(id => {
    const [x, y] = PLACES[id]
    return monuments[id].cells.some(c => { for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (isBankSkin(cell(x + c.dx + u, y + c.dy + v)?.skin)) return true; return false })
  })
  assert.deepEqual(slanted, ['peat', 'sunken', 'faces', 'landing'], 'all but the birch, which has no such shore')
})

test('one trail runs from the gate to the bog and on as boards to the birch, where it ends', () => {
  const { pts, boards } = P.course, board = [], earth = []
  for (const [x, y] of own()) {
    const c = cell(x, y), { d } = T.adOf(x, y)
    if (c.overlay === 'ow_boards') board.push([x, y])
    else if (d >= MOUTH && c.skin.startsWith('ow_dirt') && !c.tone && !c.lies) earth.push([x, y])
  }
  assert.deepEqual([pts[0][1], boards, pts.at(-1)[1]], [96, 124, 147])
  // (its last tile south is the birch's own mud)
  assert.deepEqual(board.map(p => p.join()).sort(), Array.from({ length: 24 }, (_, i) => [[338 + i, 245], [338 + i, 246]]).flat().map(p => p.join()).filter(p => p !== '338,246').sort())
  assert.ok(board.every(p => open(...p) && reached(...p)))
  assert.ok(drawn().some(q => apart(q, [338, 245]) === 1), 'they end at the birch\'s drawing')
  // bare earth, two wide, from the gate to them and nowhere else
  for (let d = MOUTH; d < boards; d++) {
    const row = earth.filter(([x]) => x === 485 - d).map(([, y]) => y)
    assert.ok(row.length >= 2 && row.length <= 3 && row.at(-1) - row[0] === row.length - 1 && row.every(y => Math.abs(y - 245) <= 3), `${d} deep: ${row}`)
  }
  assert.deepEqual(earth.filter(([x]) => 485 - x >= boards), [])
})

test('pier and jetty are walked to their ends, open water round them, and are the only planks', () => {
  const planks = [...own()].filter(p => isPlank(...p)), pier = planks.filter(([x]) => x > 200), jetty = planks.filter(([x]) => x <= 200)
  assert.deepEqual(pier, Array.from({ length: 8 }, (_, i) => [223 + i, 238]), 'one board wide from the bank to its end')
  // nine rows of two from (133, 237) south, boards as far as the lake goes, the shore after that
  for (let y = 237; y < 246; y++) for (const x of [133, 134]) assert.ok(open(x, y) && reached(x, y) && isPlank(x, y) !== !jetty.some(p => apart(p, [x, y]) === 0), `${x},${y}`)
  assert.ok(jetty.every(([x, y]) => (x === 133 || x === 134) && y >= 237 && y <= 245) && [237, 238, 239].every(y => isPlank(133, y) && isPlank(134, y)), `${jetty.join(' ')}`)
  for (const [x, y] of planks) {
    assert.ok(open(x, y) && reached(x, y) && isWaterSkin(cell(x, y).skin), `${x},${y}`)
    // (at the foot of either the shore begins)
    if (x > 200 ? x > 228 : y > 238) continue
    for (const [dx, dy] of ROUND) if (!isPlank(x + dx, y + dy)) assert.ok(wet(x + dx, y + dy) && !open(x + dx, y + dy), `${x + dx},${y + dy} beside the plank at ${x},${y}: ${cell(x + dx, y + dy).skin}`)
  }
})

test('the pond is round, and the points the quest will ask for are named and can be used', () => {
  for (let y = 222; y <= 254; y++) for (let x = 205; x <= 237; x++) {
    const r = apart([x, y], POND)
    if (r <= 7) assert.ok(wet(x, y), `${x},${y}: land in the pond`)
    if (r > 9.5 && r <= 12) assert.ok(!wet(x, y), `${x},${y}: water beyond it`)
  }
  const at = Object.fromEntries(deep.place.points.map(p => [p.label, [p.x, p.y]])), lairs = Object.keys(at).filter(k => k.startsWith('lair'))
  assert.deepEqual([deep.place.id, deep.place.x, deep.place.y], ['sampo_marsh', 231, 238])
  assert.deepEqual(Object.keys(at).sort(), ['bell', 'jetty', 'lair 1', 'lair 2', 'lair 3', 'lair 4', 'lair 5', 'pier bank', 'pier end'])
  assert.deepEqual([at['pier end'], at['pier bank'], at.jetty], [[223, 238], [231, 238], [133, 237]])
  for (const k of ['pier end', 'pier bank', 'jetty']) assert.ok(reached(...at[k]), `${k}: not walked to`)
  for (const k of lairs) {
    const [x, y] = at[k]
    assert.ok(wet(x, y) && !open(x, y) && !cell(x, y).overlay && apart(at[k], POND) <= 7, `${k} at ${x},${y}: no open water`)
    assert.ok(ORTHO.some(([dx, dy]) => isPlank(x + dx, y + dy)), `${k}: not beside the pier`)
  }
  assert.equal(cell(...at.bell).overlay, 'mn_sunken_s_10_6', 'the square of the tower the bell hangs in')
})

test('no stake and no old birch on any of the four maps, and no plank by the entrance', () => {
  const old = /kaleva_(stake|birch)/, left = []
  for (const [name, { map }] of [['outside', laid.outside], ...Object.entries(laid.deeps)]) map.forEach((row, y) => row.forEach((c, x) => { for (const n of [c.skin, c.overlay, c.deco]) if (n && old.test(n)) left.push(`${name} ${x},${y}: ${n}`) }))
  assert.deepEqual(left, [])
  assert.deepEqual([...KALEVA_SKINS, ...fs.readdirSync(new URL('../renderer/assets/tiles/', import.meta.url))].filter(n => old.test(n)), [], 'nor their pictures')
  // (the way in began with a row of duckboards across it, 76 tiles in)
  let n = 0
  laid.outside.map.forEach((row, Y) => row.forEach((c, X) => { if (fieldAt('marsh', X, Y)) { n++; assert.ok(!/^ow_pier/.test(c.overlay ?? ''), `outside ${X},${Y}`) } }))
  for (const [x, y] of own()) if (T.adOf(x, y).d < 130) assert.ok(!isPlank(x, y), `${x},${y}`)
  assert.ok(n > 8000, `${n} cells of the field`)
})

test('the signpost says it in two lines that fit', () => {
  const lines = signLines('marsh'), others = ['mountain', 'strand'].flatMap(signLines)
  assert.deepEqual(lines, ['The pike\'s marsh.', 'Past the bitten birch, the boat, the church and the stone faces. Then the pond.'])
  assert.ok(lines.every(l => l.length <= Math.max(...others.map(o => o.length))), 'no longer than the signs that stand')
})

test('he stays well inside: no way comes near the region\'s three far sides', () => {
  let n = 0
  for (const [x, y] of own()) {
    if (!reached(x, y)) continue
    n++
    const { a, d } = T.adOf(x, y)
    assert.ok(a >= 60 && a < T.deep.along - 60 && d <= P.end, `he gets to ${x},${y}`)
  }
  assert.ok(n > 18000, `${n} cells`)
})

test('every skin laid is one the game loads', () => {
  const known = new Set([...WILDS_SKINS, ...KALEVA_SKINS]), bad = new Set()
  for (const m of Object.values(monuments)) for (const c of m.cells) for (const n of [c.lies, c.stands]) if (n) known.add(n)
  for (const row of deep.map) for (const c of row) for (const n of [c.skin, c.overlay, c.deco, c.lies]) if (n && !known.has(n)) bad.add(n)
  assert.deepEqual([...bad], [])
})

// ---- its ground and growth ----
test('five clear tiles on the right way, three on the wrong ones, trees counted', () => {
  // (a small thing stands at the end of its wrong turn: he has come to it)
  const things = new Set(finds().map(p => p.join())), on = bytes((x, y) => open(x, y) || things.has(`${x},${y}`)), { start, goal, ends } = P.maze
  assert.ok(narrowest(on, W, { start, goal }) >= 5, `${narrowest(on, W, { start, goal })} on the right way`)
  for (const end of ends) assert.ok(narrowest(on, W, { start, goal: end }) >= 3, `${narrowest(on, W, { start, goal: end })} on the way to ${end}`)
})

test('it darkens as he goes in: lawn and blue water by the city, moss, peat and dark water farther in', () => {
  // by 40 tiles of depth: how much of what he walks on is moss or peat, and how dark the open water is
  const bands = []
  for (const [x, y, d] of past()) {
    const q = bands[Math.floor((d - MOUTH) / 40)] ??= { land: 0, bog: 0, water: 0, shade: 0 }, c = cell(x, y), shade = shadeOf(c)
    if (shade !== null) { q.water++; q.shade += shade; if (d < 98) assert.equal(c.tone, undefined, `${x},${y}: dark water ${d} tiles in`) }
    else if (reached(x, y) && isLand(c)) { q.land++; if (c.tone === 'p' || c.tone === 'm') q.bog++ }
  }
  const bog = bands.filter(q => q.land > 500).map(q => q.bog / q.land), shade = bands.map(q => q.shade / q.water)
  for (const [what, list] of [['moss and peat', bog], ['the shade of the water', shade]]) {
    const all = `${what}: ${list.map(v => v.toFixed(2)).join(' ')}`
    list.forEach((v, i) => assert.ok(i === 0 || v >= list[i - 1] - 0.1, all))
    assert.ok(list[0] < 0.6 && list.slice(3).every(v => v > 0.85), all)
  }
  // both of the bog's grounds, neither of them rare
  const of = tone => [...past()].filter(([x, y]) => reached(x, y) && isLand(cell(x, y)) && cell(x, y).tone === tone).length
  assert.ok(of('p') > 2500 && of('m') > 1.2 * of('p'), `${of('p')} of peat, ${of('m')} of moss`)
})

test('no bright lawn past the boat', () => {
  const lawn = bytes((x, y) => T.adOf(x, y).d >= 200 && cell(x, y).skin.startsWith('ow_grass') && cell(x, y).tone !== 'm')
  for (const p of patches(lawn, W)) assert.ok(p.length <= 40, `${p.length} tiles at ${p[0] % W},${Math.floor(p[0] / W)}`)
})

test('its banks run on whole wherever something stands by the water', () => {
  // the Wilds' own judge of a shore: a gap in the bank, a step, a line that leads nowhere
  const faults = makeShoreCheck()((x, y) => deep.map[y]?.[x] ?? null), torn = []
  for (const [x, y] of own()) for (const { what } of faults(x, y)) torn.push(`${what} at ${x},${y}`)
  assert.deepEqual(torn, [])
})

test('no two grounds meet in a straight line, nor two shades of water', () => {
  // (the ground under the five drawings is not seen, nor under the boards)
  const under = new Set(drawn().map(p => p.join())), seen = deep.map.map((row, y) => row.map((c, x) => (under.has(`${x},${y}`) || c.overlay === 'ow_boards' ? {} : c)))
  const far = longestLevel(seen, { x0: 0, y0: 0, x1: 485 - MOUTH, y1: H - 1 })
  assert.ok(far.tiles > 0 && far.tiles <= 7, `${far.grounds} for ${far.tiles} tiles from ${far.x},${far.y}`)
})

test('the water begins to darken along a line that wanders, not a ruled one with notches in it', () => {
  // row by row, coming in from the city: the first tile darker than the pack's blue, where light water lies beside it (not a bank)
  const first = Array.from({ length: H }, (_, y) => {
    for (let x = 485 - MOUTH; x > 300; x--) if (shadeOf(cell(x, y))) return shadeOf(cell(x + 1, y)) === 0 ? x : null
    return null
  })
  const spans = []
  for (let y = 0; y + 30 <= H; y++) {
    const xs = first.slice(y, y + 30).filter(x => x !== null)
    if (xs.length >= 20) spans.push([Math.max(...xs) - Math.min(...xs), y])
  }
  assert.ok(spans.length >= 10, `${spans.length} stretches of thirty rows`)
  const [least, y] = spans.reduce((p, q) => (q[0] < p[0] ? q : p))
  assert.ok(least >= 8, `for thirty rows from ${y} on it keeps within ${least} tiles`)
})

test('lawn, moss and peat lie in patches, none a speck', () => {
  // (as laid, before the banks are drawn over their rims)
  const { b } = laid.lands.marsh, small = [], sizes = []
  const ground = (x, y) => { const g = b.palette[b.ground[y][x]], k = b.kinds[y][x]; return /^ow_(grass|dirt)/.test(g) ? ['', 'peat', 'moss'][k] || (g.startsWith('ow_grass') ? 'lawn' : 'trail') : null }
  for (const g of ['lawn', 'moss', 'peat']) for (const p of patches(bytes((x, y) => ground(x, y) === g), W)) {
    sizes.push(p.length)
    if (p.length < 12 && p.every(i => T.adOf(i % W, 0).d >= MOUTH)) small.push(`${p.length} of ${g} at ${p[0] % W},${Math.floor(p[0] / W)}`)
  }
  assert.ok(sizes.length > 60, `${sizes.length} patches`)
  assert.deepEqual(small, [])
})

test('as many trees as in the pictures, and no screen fuller than the mountain\'s fullest', () => {
  // (a screen: 40 x 22 tiles)
  const fullest = map => {
    const w = map[0].length, sum = [new Int32Array(w + 1)]
    let most = 0
    map.forEach((row, y) => { const now = new Int32Array(w + 1); let n = 0; row.forEach((c, x) => { if (isTree(c)) n++; now[x + 1] = sum[y][x + 1] + n }); sum.push(now) })
    for (let y = 22; y <= map.length; y++) for (let x = 40; x <= w; x++) most = Math.max(most, sum[y][x] - sum[y - 22][x] - sum[y][x - 40] + sum[y - 22][x - 40])
    return most
  }
  const trees = [...past()].filter(([x, y]) => isTree(cell(x, y))).length, here = fullest(deep.map), there = fullest(laid.deeps.mountain.map)
  assert.ok(trees >= 32000 && trees <= 39000, `${trees} cells with a tree`)
  assert.ok(here > 300 && here < there, `${here} on the marsh's fullest screen, ${there} on the mountain's`)
})

test('the far bank is a dark wood down to the water, golden here and there, and nobody gets there', () => {
  const near = { all: 0, trees: 0 }, inner = { all: 0, trees: 0 }
  let golden = 0
  for (const [x, y] of past()) {
    if (!yonder(x, y)) continue
    const c = cell(x, y), at = `${x},${y}`, q = ROUND.some(([dx, dy]) => wet(x + dx, y + dy)) ? near : inner
    assert.ok(!open(x, y) && !reached(x, y), `${at} is walked on`)
    assert.ok(!c.overlay || /^ow_(tree_spruce|tree_birch|deco_tallreed)$/.test(c.overlay), `${at}: ${c.overlay}`)
    if (isLand(c)) assert.equal(c.tone, 'm', at)
    q.all++
    if (isTree(c)) q.trees++
    if (c.overlay === 'ow_tree_birch') golden++
  }
  for (const [what, q] of [['by the water', near], ['farther in', inner]]) assert.ok(q.all > 2000 && q.trees > 0.4 * q.all && q.trees < 0.48 * q.all, `${what}: ${q.trees} trees on ${q.all} tiles`)
  assert.ok(golden > 0.05 * inner.trees && golden < 0.25 * inner.trees, `${golden} birches`)
})

test('the green wood by the city gives way to the dark one', () => {
  const green = /^ow_tree_(small(_\d)?|pine_top|pine_trunk)$/, by = { near: [0, 0], far: [0, 0] }
  for (const [x, y, d] of past()) {
    const o = cell(x, y).overlay ?? ''
    if (yonder(x, y) || !isTree(cell(x, y))) continue
    if (d <= 100) assert.ok(o !== 'ow_tree_spruce', `a spruce ${d} tiles in, at ${x},${y}`)
    if (d >= 160) assert.ok(!green.test(o), `${o} ${d} tiles in, at ${x},${y}`)
    const q = by[d < 130 ? 'near' : 'far']
    if (green.test(o)) q[0]++; else if (o === 'ow_tree_spruce') q[1]++
  }
  assert.ok(by.near[0] > by.near[1] && by.near[1] > 0 && by.far[1] > 5 * by.far[0], JSON.stringify(by))
})

test('what grows belongs to its country: birches, bog pines in groups, reeds in beds along the water', () => {
  const at = { ow_tree_birch: [], ow_tree_bogpine: [], ow_deco_tallreed: [] }
  for (const [x, y] of past()) { const o = cell(x, y).overlay; if (at[o] && !yonder(x, y)) at[o].push([x, y]) }
  const { ow_tree_birch: birches, ow_tree_bogpine: pines, ow_deco_tallreed: reeds } = at
  assert.ok(birches.length > 100 && birches.every(([x, y]) => /birch|carr/.test(says(x, y).kind)), `${birches.length} birches`)
  for (const [x, y] of pines) assert.ok(/^(mire|peatbog)$/.test(says(x, y).kind) && /m$/.test(cell(x, y).tone ?? ''), `a bog pine at ${x},${y}: ${says(x, y).kind}, ${cell(x, y).tone}`)
  const alone = pines.filter(p => !pines.some(q => p !== q && apart(p, q) < 5))
  assert.ok(pines.length > 100 && alone.length < 0.06 * pines.length, `${alone.length} of ${pines.length} pines stand alone`)
  // in the shallows they stop him as the water does, on the shore he walks through them
  let ashore = 0
  for (const [x, y] of reeds) {
    const near = (r, is) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (is(x + u, y + v)) return true; return false }
    if (wet(x, y)) assert.ok(!open(x, y) && near(2, (X, Y) => !wet(X, Y)), `reeds out in the water at ${x},${y}`)
    else { ashore++; assert.ok(open(x, y) && near(1, wet), `reeds at ${x},${y}`) }
  }
  assert.ok(ashore > 300 && reeds.length - ashore > 150, `${reeds.length} beds of reed, ${ashore} of them ashore`)
})

test('dead trunks are few, in black bog and in the drowned wood\'s water', () => {
  const dead = [], trees = [...past()].filter(([x, y]) => isTree(cell(x, y))).length
  for (const [x, y] of past()) if (/^ow_(deadtree|deco_deadwood)/.test(cell(x, y).overlay ?? '')) dead.push([x, y])
  for (const [x, y] of dead) {
    const { overlay } = cell(x, y), { kind } = says(x, y)
    assert.ok(!open(x, y) && (overlay === 'ow_deadtree_mire' ? kind === 'peatbog' && !wet(x, y) : overlay === 'ow_deadtree_wet' && kind === 'carr' && wet(x, y)), `${overlay} at ${x},${y}, ${kind}`)
  }
  const inWater = dead.filter(p => wet(...p)).length
  assert.ok(inWater > 30 && dead.length - inWater > 15 && 60 * dead.length < trees, `${dead.length} dead, ${inWater} in the water, of ${trees} trees`)
})

test('nothing to hop over on lies in the water', () => {
  // (rocks in a ring of water would look like a way across it)
  const given = new Set(drawn().map(p => p.join()))
  for (const [x, y] of past()) if (wet(x, y) && !isPlank(x, y) && !given.has(`${x},${y}`)) assert.ok([undefined, null, 'ow_deco_tallreed', 'ow_deadtree_wet'].includes(cell(x, y).overlay), `${cell(x, y).overlay} at ${x},${y}`)
})

test('what stops him is seen', () => {
  const things = new Set([...drawn(), ...finds()].map(p => p.join()))
  for (const [x, y] of past()) {
    if (!reached(x, y)) continue
    for (const [dx, dy] of ROUND) {
      const X = x + dx, Y = y + dy
      if (open(X, Y) || wet(X, Y) || things.has(`${X},${Y}`)) continue
      assert.match(cell(X, Y).overlay ?? 'nothing', /^ow_(tree|deadtree|bush)_/, `${X},${Y}, beside ${x},${y}`)
    }
  }
})

test('no half of a tree', () => {
  for (const [x, y] of past()) for (const [top, trunk] of TREE_PAIRS) {
    const o = cell(x, y).overlay
    if (o === trunk) assert.equal(cell(x, y - 1).overlay, top, `a trunk at ${x},${y}`)
    // (an autumn tree's top is a small tree by itself)
    if (o === top && top !== 'ow_tree_autumn_top') assert.equal(cell(x, y + 1).overlay, trunk, `a top at ${x},${y}`)
  }
})
