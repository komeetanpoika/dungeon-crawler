// A region whose plan asks for water (renderer/pocket/plan.js: `wet`, `maze`,
// `course`) and what is laid from it (plan-land.js, planned-deep.js), on a small
// plan of this file's own in the marsh's frame: a ring of water with two openings,
// and an arm of land that runs out over the region's end and back in, so that its
// far half hangs on nothing. The marsh itself: kaleva-marsh.test.js. Cells are the
// region's, (x, y); in a plan [y, 485 - x].
import { test, describe, before } from 'node:test'
import assert from 'node:assert/strict'
import { makePlan } from '../renderer/pocket/plan.js'
import { layPlannedDeep } from '../renderer/pocket/planned-deep.js'
import { disc, distances, line, ring } from '../renderer/pocket/maze.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { readMonument } from '../renderer/pocket/monuments.js'
import { setWater, kindAt, PEAT } from '../renderer/pocket/kaleva-land.js'
import { isRock } from '../renderer/pocket/stones.js'
import { CHAINS } from '../renderer/pocket/kaleva-chain.js'
import { MAP, fieldAt } from '../renderer/pocket/kaleva.js'
import { MOUNTAIN_PLAN } from '../renderer/pocket/plan-mountain.js'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { readLand } from '../renderer/pocket/land-file.js'
import { isWaterSkin, TREE_PAIRS } from '../renderer/terrain/lib.js'
import { given, storedLand } from '../tools/pocket/lay-land.mjs'

const T = kalevaMouth('marsh'), W = T.w, H = T.h, MOUTH = T.mouth.length
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const C = [330, 245], BANK = [303, 242], PIER = [300, 301, 302], FAR_HALF = [275, 175]
const spot = (x, y) => [y, 485 - x]

// a place of four by four tiles over the ring's western shore: the maze has land
// in its two left columns and water in the others, and its letters say otherwise
const TOWER = { id: 'birch', x: 293, y: 236 }
const letters = ['~...', '~...', '##..', '....']
function tower() {
  const pic = on => { const pixels = new Uint8Array(64 * 64 * 4); if (on) for (let i = 0; i < pixels.length; i += 4) pixels.set([120, 110, 100, 255], i); return { width: 64, height: 64, pixels } }
  return readMonument('birch', ['floor land', ...letters, ''].join('\n'), { ground: pic(true), stands: pic(false) }, { w: 4, h: 4, reach: 1 })
}

const TOY = {
  seed: 4711, world: { X: 80010, Y: 80040 }, end: 240, wet: true,
  lands: [['wetmeadow', 245, 40], ['birch', 245, 112], ['carr', ...spot(...C)], ['mire', 245, 215]],
  ridges: [], gaps: [], ways: [], waters: [], small: [], cairns: [], finds: [],
  strip: {
    walls: { left: [[190, 0], [200, 96]], right: [[305, 0], [290, 96]] }, crags: [], groves: [],
    pond: { r: 4, pts: [[272, 14], [280, 12]] }, trail: [[245, 0], [240, 54]], fire: [240, 55], gate: 245,
  },
  maze: {
    far: 12, still: [], open: [], start: [389, 245], goal: C, ends: [[330, 285]],
    strokes: [
      ['+', disc(C, 46)], ...ring(C, { r: 29, half: 4, opens: [[90, 10], [215, 10]] }),
      ['+', line(28, [392, 245], [420, 245])], ['+', line(11, [366, 245], [392, 245])],
      ['+', line(6, [292, 245], [190, 245], [190, 178], [284, 178])],
    ],
  },
  mains: [['rest', 240, 55]],
  monuments: [['birch', ...spot(TOWER.x, TOWER.y)]],
  landmarks: [{ id: 'birch', x: 237, d: 191 }],
  place: { x: spot(...BANK)[0], d: spot(...BANK)[1] },
  // out of the gate, a bend in the trail, and boards from depth 110 on
  course: { pts: [[245, 96], [249, 103], [246, 110], [246, 118]], boards: 110 },
}
// A country round it. Its pier runs three planks out over the ring's water; and it
// plants a grove on every tile it can, trees of one tile and of two.
const told = {}
const country = {
  name: 'marsh', barrier: setWater, plan: TOY,
  place(b, { x, y }) {
    for (const px of PIER) { setWater(b, px, y); b.p(px, y, 'ow_pier_log', { walkable: true }); b.unblock(px, y) }
    return [{ label: 'bank', x, y }]
  },
  dress(ctx) {
    Object.assign(told, ctx)
    const { b, may } = ctx, bare = (x, y) => may(x, y) && b.prop[y][x] < 0 && !isWaterSkin(b.palette[b.ground[y][x]])
    for (let y = 0; y + 1 < H; y += 2) for (let x = 0; x < W; x++) {
      if (x % 2 && bare(x, y) && bare(x, y + 1)) { b.p(x, y, 'ow_tree_pine_top'); b.p(x, y + 1, 'ow_tree_pine_trunk') }
      else for (const Y of [y, y + 1]) if (bare(x, Y)) b.p(x, Y, 'ow_tree_spruce')
    }
  },
}

let land, b, plan
before(() => {
  const monuments = { birch: tower() }
  land = layPlannedDeep(T, country, { monuments })
  b = land.b
  plan = makePlan(TOY, T, monuments)
})
const ground = (x, y) => b.palette[b.ground[y][x]], prop = (x, y) => (b.prop[y][x] < 0 ? null : b.palette[b.prop[y][x]])
const wet = (x, y) => isWaterSkin(ground(x, y)), depth = (x, y) => T.adOf(x, y).d
const says = (x, y) => plan.at(...plan.tileOf(x, y))
const cells = (from = MOUTH) => { const all = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (depth(x, y) >= from) all.push([x, y]); return all }
const inTower = (x, y) => letters[y - TOWER.y]?.[x - TOWER.x]
const isPier = (x, y) => y === BANK[1] && PIER.includes(x)
// what is got to from the entrance over cells `may` says
function flood(may) {
  const at = T.cell(245, T.lines.in), seen = new Uint8Array(W * H), all = [[at.x, at.y]]
  seen[at.y * W + at.x] = 1
  for (const [x, y] of all) for (const [dx, dy] of ORTHO) {
    const X = x + dx, Y = y + dy
    if (b.in(X, Y) && !seen[Y * W + X] && may(X, Y)) { seen[Y * W + X] = 1; all.push([X, Y]) }
  }
  return (x, y) => seen[y * W + x] === 1
}
const few = list => [list.length, list.slice(0, 6).join(' ')]

test('the land is the maze\'s, cell for cell, and nobody meets a wall of rock', () => {
  const { maze } = plan, off = [], rock = []
  let n = 0
  for (const [x, y] of cells()) {
    const i = y * W + x, letter = inTower(x, y)
    if (letter || x < 284 || y < 196 || y > 294 || says(x, y).rim > 0) continue
    n++
    // (the maze knows nothing of the entrance: within 20 of it its far bank may be water)
    if (wet(x, y) !== !(maze.land[i] || maze.wild[i]) && !(maze.wild[i] && depth(x, y) < MOUTH + 20)) off.push(`${x},${y}`)
  }
  assert.deepEqual(few(off), [0, ''], `of ${n}`)
  assert.ok(n > 9000, `${n} cells looked at`)
  for (const [x, y] of cells(0)) if (isRock(prop(x, y)) || /^ow_mtn_/.test(ground(x, y))) rock.push(`${x},${y}`)
  assert.deepEqual(few(rock), [0, ''])
})

test('a place kept as pictures has its water and its ground where its letters say, whatever the maze has there', () => {
  const { maze } = plan, was = { water: 0, land: 0 }
  letters.forEach((row, dy) => [...row].forEach((letter, dx) => {
    const x = TOWER.x + dx, y = TOWER.y + dy
    if (letter === '~' && maze.land[y * W + x]) was.land++
    if (letter !== '~' && !maze.land[y * W + x]) was.water++
    assert.equal(wet(x, y), letter === '~', `${x},${y}`)
    if (letter !== '~') assert.match(ground(x, y), /^ow_grass/, `${x},${y}: the land's own ground`)
    assert.equal(b.walkG[y][x], letter === '.', `${x},${y}`)
  }))
  assert.ok(was.land >= 2 && was.water >= 6, JSON.stringify(was))
})

test('what the country laid at the place stands in the maze\'s water as it did', () => {
  for (const x of PIER) assert.ok(wet(x, BANK[1]) && prop(x, BANK[1]) === 'ow_pier_log' && b.walkG[BANK[1]][x], `${x}`)
  for (const x of PIER) for (const y of [BANK[1] - 1, BANK[1] + 1]) assert.ok(wet(x, y) && !b.walkG[y][x], `${x},${y}`)
  assert.ok(wet(PIER[0] - 1, BANK[1]) && !wet(...BANK))
})

test('the region ends in water on every side, and what water cuts off is water', () => {
  const reached = flood((x, y) => !wet(x, y) || isPier(x, y)), dry = [], alone = []
  for (const [x, y] of cells()) {
    const { a, d } = T.adOf(x, y)
    if (!wet(x, y) && (a < 20 || a > 459 || d > 262)) dry.push(`${x},${y}`)
    if (!wet(x, y) && !reached(x, y) && !says(x, y).wild) alone.push([x, y])
  }
  assert.deepEqual(few(dry), [0, ''])
  // (the arm's far half: the maze has land there, well inside the region)
  const [x, y] = FAR_HALF
  assert.ok(plan.maze.land[y * W + x] && says(x, y).rim < 0.2 && !says(x, y).wet)
  assert.ok(wet(x, y) && reached(275, 245), 'its near half is walked out on')
  // (the far bank's own shore may be a tile off the maze's, where that was ragged)
  assert.ok(alone.every(([X, Y]) => told.far(X, Y)) && alone.length < 60, few(alone).join(': '))
  // no bridge to it, and none anywhere but the country's own planks
  assert.deepEqual(cells().filter(([X, Y]) => /^ow_pier/.test(prop(X, Y) ?? '')).map(([X]) => X), PIER)
})

test('the far bank is land that nobody walks on, water all along before it', () => {
  const walked = flood((x, y) => !wet(x, y) || isPier(x, y)), near = new Uint8Array(W * H)
  for (const [x, y] of cells(0)) if (walked(x, y)) near[y * W + x] = 1
  const off = distances(near, W)
  let n = 0
  for (const [x, y] of cells()) {
    if (!told.far(x, y)) { assert.ok(!says(x, y).wild || wet(x, y), `${x},${y}`); continue }
    n++
    assert.ok(!wet(x, y) && !b.walkG[y][x], `${x},${y}`)
    assert.ok(off[y * W + x] >= 6, `${x},${y}: ${off[y * W + x]} from land that is walked on`)
  }
  assert.ok(n > 20000, `${n} cells`)
  assert.ok(land.blocked.length < 5, `and it is no hollow that trees shut in: ${land.blocked}`)
})

test('the trail leaves the entrance by one gate on its east side and no other trail is laid', () => {
  const open = [], first = plan.pieceOf(0, 0), last = plan.pieceOf(W - 1, H - 1)
  for (let wy = first.wy - 1; wy <= last.wy + 1; wy++) for (let wx = first.wx - 1; wx <= last.wx + 1; wx++) for (const side of ['N', 'E', 'S', 'W']) if (plan.gate(wx, wy, side).open) open.push([wx, wy, side, plan.gate(wx, wy, side).at])
  // (the last piece before the entrance's own: its east side, the entrance's west; 245 on the region is 45 on it)
  const { wx, wy } = plan.pieceOf(389, 245)
  assert.deepEqual(open, [[wx, wy, 'E', 45], [wx + 1, wy, 'W', 45]])
  // past the entrance: two tiles wide, each row joined to the one before, then boards in one straight row to its end
  let was = null, n = 0
  for (let d = MOUTH - 6; d <= 118; d++) {
    const on = []
    for (let a = 200; a < 292; a++) { const { x, y } = T.cell(a, d); if (told.trail(x, y)) on.push(a) }
    assert.equal(on.length, 2, `${d} deep: ${on}`)
    assert.ok(on[1] === on[0] + 1 && (!was || Math.abs(on[0] - was[0]) <= 1), `${d} deep: ${on} after ${was}`)
    if (d >= 110) assert.deepEqual(on, [246, 247], `${d} deep`)
    for (const a of on) {
      const { x, y } = T.cell(a, d)
      n++
      assert.match(ground(x, y), /^ow_dirt/, `${x},${y}`)
      assert.equal(prop(x, y), d >= 110 ? 'ow_boards' : null, `${x},${y}`)
      // (peat under the boards; the first lie on the trail's own end)
      assert.equal(kindAt(b, x, y), d > 110 ? PEAT : 0, `${x},${y}`)
      assert.ok(b.walkG[y][x], `${x},${y}`)
    }
    was = on
  }
  const other = cells().filter(([x, y]) => (/^ow_dirt/.test(ground(x, y)) || prop(x, y) === 'ow_boards') && !told.trail(x, y))
  assert.deepEqual(few(other), [0, ''])
  assert.ok(n === 58 && cells().filter(([x, y]) => told.trail(x, y)).length === 46)
})

test('a course drawn into the water is no ford: the laying stops and says where', () => {
  // (straight on from the gate the ring's water lies 135 to 138 in)
  const plan = { ...TOY, course: { pts: [[245, 96], [246, 140]], boards: 140 } }
  assert.throws(() => layPlannedDeep(T, { ...country, plan, dress: null }, { monuments: { birch: tower() } }), /the course runs into the water at 24[67], 135/)
})

test('a grove planted on a lane is taken up, whichever pass planted it', () => {
  const walked = flood((x, y) => b.walkG[y][x]), standing = [], half = []
  let trees = 0
  for (const [x, y] of cells()) {
    const p = prop(x, y)
    for (const [top, trunk] of TREE_PAIRS) if ((p === top && top !== 'ow_tree_autumn_top' && prop(x, y + 1) !== trunk) || (p === trunk && prop(x, y - 1) !== top)) half.push(`${x},${y}`)
    if (wet(x, y) || inTower(x, y) || says(x, y).wild) continue
    if (/^ow_(tree|deadtree|bush)_/.test(p ?? '')) trees++
    if ((says(x, y).lane < 3.4 || told.trail(x, y)) && !b.walkG[y][x]) standing.push(`${x},${y} ${p}`)
  }
  assert.deepEqual(few(standing), [0, ''])
  assert.deepEqual(few(half), [0, ''])
  assert.ok(trees > 3000, `${trees} trees stand beside them`)
  for (const [x, y] of [C, [330, 283], [368, 246]]) assert.ok(walked(x, y), `${x},${y} is walked to`)
})

test('a mark that is a picture has no stamp and no markers', () => {
  const [mark] = land.laid.marks
  assert.deepEqual(mark, { id: 'birch', name: CHAINS.marsh.marks.find(([id]) => id === 'birch')[1], a: 237, d: 191, to: { a: BANK[1], d: 485 - BANK[0] } })
  assert.ok(!cells(0).some(([x, y]) => /^ow_kaleva_/.test(prop(x, y) ?? '')))
  assert.ok(land.monuments.length === 1 && land.monuments[0].x === TOWER.x)
})

describe('the marsh\'s kinds of country', () => {
  const at = kind => { const p = makePlan({ ...TOY, maze: null, monuments: [], lands: [[kind, 245, 160]] }, T), [X, Y] = p.tileOf(325, 245); return { ...p.at(X, Y), country: p.country(X, Y), wood: p.trees(X, Y) } }
  test('from open bog to the drowned wood ever more trees, and the far bank the thickest', () => {
    const wood = ['mire', 'peatbog', 'reeds', 'wetmeadow', 'birch', 'drypines', 'carr'].map(k => at(k).wood)
    assert.ok(wood[0] === wood[1] && wood[1] === wood[2] && wood[0] < -0.3, 'none in the open bog')
    for (let i = 3; i < wood.length; i++) assert.ok(wood[i] > wood[i - 1], wood.join(' '))
    const far = cells().find(([x, y]) => says(x, y).wild && says(x, y).toPlace > 40), { kind } = says(...far)
    assert.ok(kind === 'wildwood' && plan.trees(...plan.tileOf(...far)) > wood.at(-1))
  })
  test('how much of each is bog, shared where two meet', () => {
    const bog = ['drypines', 'wetmeadow', 'birch', 'carr', 'mire'].map(k => at(k).boggy)
    assert.ok(bog[0] === 0 && bog[4] === 1)
    for (let i = 1; i < bog.length; i++) assert.ok(bog[i] > bog[i - 1], bog.join(' '))
    const p = makePlan({ ...TOY, maze: null, monuments: [], lands: [['drypines', 205, 160], ['mire', 285, 160]] }, T)
    const across = Array.from({ length: 41 }, (_, i) => { const c = T.cell(205 + 2 * i, 160); return p.at(...p.tileOf(c.x, c.y)).boggy })
    assert.ok(across[0] < 0.2 && across[40] > 0.8 && across.some(v => v > 0.35 && v < 0.65), across.map(v => v.toFixed(1)).join(' '))
  })
  test('the birches\' country is golden', () => assert.deepEqual([at('birch').country, at('carr').country], ['autumn', 'forest']))
  test('no wood is burnt round a place without a crater', () => assert.ok(!cells(0).some(([x, y]) => /_char$/.test(prop(x, y) ?? ''))))
})

// ---- and the mountain, whose plan asks for none of it ----
test('a plan that asks for none of this is the plan it was', () => {
  const { strips, monuments } = given(), M = kalevaMouth('mountain'), p = makePlan(MOUNTAIN_PLAN, M, monuments)
  for (const [x, d] of [[240, 100], [372, 252], [224, 254]]) { const c = M.cell(x, d), v = p.at(...p.tileOf(c.x, c.y)); assert.deepEqual([v.boggy, v.lane, v.wild], [0, 99, false]) }
  assert.equal(p.maze, null)
  // the land it lays is the stored one, but where its map looks into the marsh's entrance
  const laid = layRegion('mountain', strips.mountain, monuments), o = layKalevaOutside({ mountain: laid })
  joinLand(laid, o)
  const { map } = finishKalevaDeep(laid, finishKalevaOutside(o)), stored = readLand(storedLand().mountain).inside({ map: Array.from({ length: MAP.h }, () => []) })
  const off = []
  let n = 0
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    const { X, Y } = M.toOutside(x, y)
    if (M.zone(X, Y) || [-3, 0, 3].some(v => [-3, 0, 3].some(u => fieldAt('marsh', X + u, Y + v)))) continue
    n++
    if (JSON.stringify(map[y][x]) !== JSON.stringify(stored.map[y][x])) off.push(`${x},${y}`)
  }
  assert.deepEqual(few(off), [0, ''], `of ${n}`)
  assert.ok(n > 200000)
})
