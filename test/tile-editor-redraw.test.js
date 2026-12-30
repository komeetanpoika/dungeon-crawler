// The Build tab's redraws (tools/tile-editor/redraw.js): one a frame however
// much was touched, and only of the cells that no longer look as they did.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRedraw, makeStanding } from '../tools/tile-editor/redraw.js'
import { itemsIn, sceneryOf, rootOf, BOX, REACH } from '../renderer/scenery/place.js'
import { LOOKS, DEFAULT_LOOK } from '../renderer/data/scenery.js'

// a redraw whose frames are run by hand
function byHand() {
  const drawn = [], asked = []
  const redraw = makeRedraw({ draw: box => drawn.push(box), frame: f => asked.push(f) })
  return { redraw, drawn, asked, run: () => { for (const f of asked.splice(0)) f() } }
}

test('two cells touched make one draw, of the box round both', () => {
  const { redraw, drawn, asked, run } = byHand()
  redraw.touch(3, 4)
  redraw.touch(6, 5)
  assert.deepEqual(drawn, [], 'nothing before the frame')
  assert.equal(asked.length, 1, 'one frame asked for')
  run()
  assert.deepEqual(drawn, [{ x0: 3, y0: 4, x1: 6, y1: 5 }])
})

test('everything asked for forty times is drawn once', () => {
  const { redraw, drawn, run } = byHand()
  for (let i = 0; i < 40; i++) redraw.all()
  run()
  assert.deepEqual(drawn, [null])
})

test('everything beside a touched cell is everything, whichever came first', () => {
  for (const order of [['touch', 'all'], ['all', 'touch']]) {
    const { redraw, drawn, run } = byHand()
    for (const what of order) redraw[what](2, 2)
    run()
    assert.deepEqual(drawn, [null])
  }
})

test('nothing touched, nothing drawn: a frame starts afresh', () => {
  const { redraw, drawn, asked, run } = byHand()
  run()
  assert.equal(asked.length, 0)
  redraw.all()
  run()
  run()
  assert.deepEqual(drawn, [null])
  redraw.touch(1, 1)
  run()
  assert.deepEqual(drawn, [null, { x0: 1, y0: 1, x1: 1, y1: 1 }])
})

test('what is touched while drawing is drawn in the next frame', () => {
  const drawn = [], asked = []
  const redraw = makeRedraw({ draw: box => { drawn.push(box); if (drawn.length === 1) redraw.touch(9, 9) }, frame: f => asked.push(f) })
  redraw.touch(1, 1)
  asked.shift()()
  assert.equal(asked.length, 1)
  asked.shift()()
  assert.deepEqual(drawn, [{ x0: 1, y0: 1, x1: 1, y1: 1 }, { x0: 9, y0: 9, x1: 9, y1: 9 }])
})

// A small country with all that a recipe reads from afar: a road along its
// length to a town's stone, a house to its corner; water, woods, stone.
const W = 64, H = 48, LOOK = LOOKS[DEFAULT_LOOK]
function country() {
  const grid = f => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => f(x, y)))
  const base = grid((x, y) => (y >= 20 && y <= 22 ? 'ow_road_grass_0' : x > 48 ? 'ow_water_0' : 'ow_grass_0'))
  const over = grid((x, y) => (x >= 20 && x < 28 && y >= 28 && y < 36 ? 'ow_house_0' : (x * 7 + y * 11) % 5 === 0 && y > 24 && x < 48 ? 'ow_tree_small' : null))
  const nameAt = (x, y) => over[y]?.[x] ?? null
  nameAt.ground = (x, y) => base[y]?.[x] ?? null
  // what the game's own code says of a cell, worked out afresh
  const fresh = (x, y) => JSON.stringify([!!nameAt(x, y) && !rootOf(LOOK, nameAt, x, y), sceneryOf(LOOK, nameAt, x, y, 80000 + x, 80000 + y, 7)])
  return { base, over, map: { look: LOOK, nameAt, w: W, h: H, offX: 80000, offY: 80000, seed: 7 }, now: () => grid(fresh) }
}
const everything = { x0: 0, y0: 0, x1: W - 1, y1: H - 1 }

test('after a cell is painted only what came out differently is drawn again, and all of that', () => {
  const { base, over, map, now } = country(), standing = makeStanding()
  assert.deepEqual(standing.work(map, null), everything)
  let was = now(), farthest = 0
  for (const [layer, x, y, name] of [
    [over, 35, 30, null], [over, 36, 31, 'ow_tree_small'], [over, 12, 44, 'ow_pine_bottom'], [over, 12, 43, 'ow_pine_top'], [over, 12, 44, null],
    [base, 50, 30, 'ow_grass_0'], [base, 46, 40, 'ow_water_0'], [base, 10, 40, 'ow_mtn_ground_0'], [base, 40, 21, 'ow_grass_0'],
    [base, 30, 21, 'ow_city_pave_cobble_0'], [base, 12, 20, 'ow_city_pave_cobble_0'], [base, 30, 21, 'ow_road_grass_0'],
    [over, 20, 28, null], [over, 27, 35, null], [over, 19, 28, 'ow_house_0'], [over, 20, 27, 'ow_roof_0'], [over, 0, 0, 'ow_tree_small'], [over, 63, 47, 'ow_tree_small'],
  ]) {
    layer[y][x] = name
    const at = standing.work(map, { x0: x, y0: y, x1: x, y1: y }), is = now(), what = `${name} at ${x},${y}`
    assert.ok(at.x0 >= 0 && at.y0 >= 0 && at.x1 < W && at.y1 < H, `${what}: the box stays on the map`)
    assert.ok(x >= at.x0 && x <= at.x1 && y >= at.y0 && y <= at.y1, `${what}: the cell itself is drawn again`)
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
      if (is[cy][cx] === was[cy][cx]) continue
      farthest = Math.max(farthest, Math.abs(cx - x), Math.abs(cy - y))
      // (its pictures, the old and the new, stand within BOX of it)
      const x0 = Math.max(0, cx - BOX.side), x1 = Math.min(W - 1, cx + BOX.side), y0 = Math.max(0, cy - BOX.up), y1 = Math.min(H - 1, cy + BOX.down)
      assert.ok(x0 >= at.x0 && x1 <= at.x1 && y0 >= at.y0 && y1 <= at.y1, `${what} changes what stands at ${cx},${cy}, and only ${JSON.stringify(at)} is drawn again`)
    }
    // what it kept is what is there now, everywhere
    assert.deepEqual(standing.items(everything), itemsIn(LOOK, map.nameAt, 0, 0, W, H, map.offX, map.offY, map.seed), what)
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) assert.equal(standing.own(cx, cy), JSON.parse(is[cy][cx])[0], `${what}: ${cx},${cy}`)
    was = is
  }
  assert.ok(farthest > REACH, `one painted cell changed another ${farthest} cells away: farther than the ${REACH} the game's own mending reaches`)
})

test('one tree is a small thing to draw', () => {
  const { over, map } = country(), standing = makeStanding()
  standing.work(map, null)
  over[31][36] = 'ow_tree_small'
  const at = standing.work(map, { x0: 36, y0: 31, x1: 36, y1: 31 }), cells = (at.x1 - at.x0 + 1) * (at.y1 - at.y0 + 1)
  assert.ok(cells <= 11 * 12, `${cells} cells`)
})

test('what stands round some cells comes back to front, with all that can reach them', () => {
  const { map } = country(), standing = makeStanding(), at = { x0: 30, y0: 28, x1: 34, y1: 31 }
  standing.work(map, null)
  assert.deepEqual(standing.items(at), itemsIn(LOOK, map.nameAt, at.x0 - BOX.side, at.y0 - BOX.down, at.x1 + 1 + BOX.side, at.y1 + 1 + BOX.up, map.offX, map.offY, map.seed))
})
