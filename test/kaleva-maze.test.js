// The marsh's maze (renderer/pocket/maze.js, its strokes in plan-marsh.js): the
// rings open where the list says and nowhere else, the wrong turns end where the
// list says, and all of it is easy to walk. The land as laid, its trees counted,
// is asked the same in kaleva-marsh-maze.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layMaze } from '../renderer/pocket/maze.js'
import { MARSH_MAZE } from '../renderer/pocket/plan-marsh.js'
import { noiseOf } from '../renderer/pocket/plan.js'
import { SCREENS, flood, ways, deadEnds, shutRing, insideOf, joins, nearest, leastWater, narrowest, walker } from '../tools/pocket/maze-checks.mjs'

const W = 558, H = 480, SEED = 80808, PACE = 3.75
const { start, goal, rings, ends, tips } = MARSH_MAZE
const lay = (seed, maze = MARSH_MAZE) => layMaze(maze, { w: W, h: H, noise: noiseOf(seed) })
const m = lay(SEED), cell = ([x, y]) => y * W + x
const apart = ([x, y], [X, Y]) => Math.hypot(x - X, y - Y)

test('every tile of land is reached from the start', () => {
  const seen = flood(m.land, W, start)
  assert.ok(m.land[cell(goal)] && m.land[cell(start)])
  assert.ok(m.land.every((v, i) => !v || seen[i]))
  assert.ok(m.land.reduce((a, v) => a + v, 0) > 15000)
})

test('each ring is shut but for its openings, and each of those is open', () => {
  assert.deepEqual(rings.map(r => [r.r, r.opens.length]), [[97, 3], [75, 2], [53, 1], [31, 1]])
  for (const ring of rings) {
    const inside = insideOf(MARSH_MAZE, m.crisp, ring, W, H), seen = flood(shutRing(m.land, MARSH_MAZE, m.crisp, ring, ring.opens, W), W, start)
    assert.ok(!inside.some((v, i) => v && seen[i]), `ring ${ring.r}: a way in that is not in the list`)
    // (one of them, at 153°, leads out again to a spit: it is asked for what it joins, not for a way from the start)
    for (const o of ring.opens) {
      assert.ok(joins(m.land, MARSH_MAZE, m.crisp, ring, o, W), `ring ${ring.r}: shut at ${o[0]}`)
      assert.ok(!joins(shutRing(m.land, MARSH_MAZE, m.crisp, ring, [o], W), MARSH_MAZE, m.crisp, ring, o, W), `ring ${ring.r}: ${o[0]} filled is shut`)
    }
  }
})

test('thirteen dead ends where the list has them', () => {
  const found = deadEnds(m.land, W, { start, goal }), left = ends.slice()
  assert.equal(ends.length, 13)
  for (const e of found) {
    const k = left.findIndex(p => apart(p, [e.x, e.y]) <= 4)
    assert.ok(k >= 0, `a wrong turn to ${e.x}, ${e.y}, ${e.long.toFixed(0)} tiles long, that is not in the list`)
    left.splice(k, 1)
  }
  assert.deepEqual(left, [], 'every one of the list is there')
  const longest = Math.max(...found.map(e => e.long))
  assert.ok(longest > 60 && longest <= 82, `the longest is ${longest.toFixed(1)} tiles`)
})

test('at least six tiles of water between shores far apart on foot', () => {
  const l = leastWater(m.land, W, { apart: 30 })
  assert.ok(l >= 6, `${l} tiles`)
  // (and the tool sees a strait: a spit laid across a ring but for two tiles)
  const on = m.land.slice()
  for (let x = 262; x < 276; x++) for (let y = 236; y < 240; y++) on[cell([x, y])] = x === 268 || x === 269 ? 0 : 1
  assert.ok(leastWater(on, W, { apart: 30 }) <= 2)
})

test('five tiles wide on the right way, three on the wrong ones', () => {
  assert.ok(narrowest(m.land, W, { start, goal }) >= 5)
  for (const end of ends) assert.ok(narrowest(m.land, W, { start, goal: end }) >= 3, `to ${end}`)
})

test('the shortest way takes between 2:20 and 2:45', () => {
  const s = ways(m.land, W, start).d[cell(goal)] / PACE
  assert.ok(s >= 140 && s <= 165, `${s.toFixed(0)} s`)
})

// (the places' corners and sizes, as the spec has them)
test('nobody gets to the pond without coming near each place', () => {
  for (const [id, x, y, w, h, n] of [['birch', 332, 244, 17, 14, 9], ['peat', 203, 115, 24, 13, 0], ['church', 119, 233, 19, 16, 0], ['faces', 235, 295, 15, 10, 5]])
    assert.ok(nearest(m.land, W, { start, goal, box: [x, y, x + w - 1, y + h - 1] }) <= n, id)
})

test('a dark wood only behind water', () => {
  let n = 0
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x
    if (!m.wild[i]) continue
    n++
    assert.ok(![i, i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1].some(j => m.land[j]), `${x}, ${y}`)
  }
  assert.ok(n > 60000, `${n} cells`)
})

test('a lane leads to the pond, to every end and to every tip', () => {
  for (const p of [goal, ...ends, ...tips]) {
    let d = Infinity
    for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) d = Math.min(d, m.lane[cell([p[0] + x, p[1] + y])])
    assert.ok(d < 1, `${p}: ${d}`)
  }
  assert.ok(m.lane.every((v, i) => v > 0 || m.land[i]), 'and never over water')
  assert.throws(() => lay(SEED, { ...MARSH_MAZE, ends: [[60, 60]] }), /no land by the end at 60, 60/)
})

test('two mazes side by side do not disturb each other; the same strokes, the same land', () => {
  const other = lay(SEED + 1, { ...MARSH_MAZE, ends: [] }), again = lay(SEED), differ = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0)
  for (const k of ['land', 'wild', 'lane']) assert.equal(differ(m[k], again[k]), 0, k)
  assert.ok(differ(m.land, other.land) > 1000)
})

test('somebody who has never been there finds the pond', () => {
  const places = [[337, 248, 343, 253], [228, 235, 233, 240]]
  for (const screen of Object.values(SCREENS)) {
    const a = walker(m.land, W, { start, screen, seed: 3, places }), b = walker(m.land, W, { start, screen, seed: 3, places })
    assert.ok(a.seconds > 140 && a.seconds < 600, `${a.seconds} s`)
    assert.ok(a.longest > 0 && a.longest <= a.seconds)
    assert.deepEqual(a, b)
  }
  // (and one who cannot get there says so)
  const shut = shutRing(m.land, MARSH_MAZE, m.crisp, rings[3], rings[3].opens, W)
  assert.equal(walker(shut, W, { start, screen: SCREENS.computer, seed: 3, places: [[222, 237, 224, 239]] }).seconds, Infinity)
})
