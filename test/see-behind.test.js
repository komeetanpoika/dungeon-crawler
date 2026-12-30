import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BEHIND, behindShare, seeTargets, stepSee, seeKey } from '../renderer/render/see-behind.js'
import { makeTileLayer, makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { tintOver } from '../renderer/render/canvas.js'
import { TILE } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'

const S = 32
// floor everywhere, a wall along row 5 whose back (row 4, columns 2 to 12) is walked under
function hall() {
  const map = createMap(16, 8)
  for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true }
  for (let x = 2; x <= 12; x++) { map[4][x].over = true; map[4][x].overlay = 'top'; map[5][x].tile = TILE.WALL }
  return map
}
const body = (cellX, py) => ({ px: (cellX + 0.5) * S, py })

test('how far behind: the share of the body\'s box on walked-under cells', () => {
  const map = hall(), rowTop = 4 * S
  assert.equal(behindShare(map, 5.5 * S, rowTop - S / 2, S), 0, 'standing on the cell north of the wall')
  assert.equal(behindShare(map, 5.5 * S, rowTop + S / 2, S), 1, 'standing on the back itself')
  assert.equal(behindShare(map, 5.5 * S, rowTop - S / 2 + 8, S), 0.25, 'a quarter of the way in')
  assert.equal(behindShare(map, 6 * S, rowTop - S / 2 + 16, S), 0.5, 'across two cells of the wall')
  assert.equal(behindShare(map, 2 * S, rowTop + S / 2, S), 0.5, 'half off the wall\'s west end')
  assert.equal(behindShare(map, 5.5 * S, 99 * S, S), 0, 'off the map')
})

test('the wall opens past 40 % behind, not before', () => {
  const map = hall(), rowTop = 4 * S
  assert.equal(BEHIND.engage, 0.4)
  const at = px => body(5, rowTop - S / 2 + px)
  assert.equal(seeTargets(map, [at(12)], S).size, 0, '12 of 32 pixels behind: the wall stays solid')
  const open = seeTargets(map, [at(14)], S)
  assert.ok(open.size > 0, '14 of 32 pixels behind: it opens')
  assert.equal(open.get(seeKey(5, 4)), BEHIND.opacity)
})

test('the stretch over him opens: full near him, feathered along the wall, solid beyond', () => {
  const map = hall()
  const open = seeTargets(map, [body(6, 4.5 * S)], S)
  for (const x of [5, 6, 7]) assert.equal(open.get(seeKey(x, 4)), BEHIND.opacity, `the top at ${x}`)
  const two = open.get(seeKey(8, 4)), three = open.get(seeKey(9, 4))
  assert.ok(two > BEHIND.opacity && two < three && three < 1, `feathered: ${two}, ${three}`)
  assert.equal(open.get(seeKey(10, 4)), undefined, 'four cells along the wall is solid')
  assert.equal(open.get(seeKey(4, 4)), two, 'the same west of him')
  for (const key of open.keys()) assert.equal(Math.floor(key / 65536), 4, 'only tops: nothing of another row')
  // two members under one wall: each top takes the more open of the two
  const both = seeTargets(map, [body(4, 4.5 * S), body(9, 4.5 * S)], S)
  for (const x of [3, 4, 5, 8, 9, 10]) assert.equal(both.get(seeKey(x, 4)), BEHIND.opacity)
  // a member in the open opens nothing
  assert.equal(seeTargets(map, [body(6, 2.5 * S), null], S).size, 0)
})

test('a rim that steps: the top a row down beside him opens with his own, another wall\'s does not', () => {
  const map = hall()
  map[5][13].tile = TILE.FLOOR; map[5][13].over = true        // the wall steps down east of column 12
  map[1][6].over = true                                        // another wall's back, three rows north
  const open = seeTargets(map, [body(12, 4.5 * S)], S)
  assert.equal(open.get(seeKey(13, 5)), BEHIND.opacity)
  assert.equal(open.get(seeKey(6, 1)), undefined)
})

// ---- squares of a big picture (`hides`, `thing`: pocket/monuments.js) ----------------
// floor everywhere; `mark(x0, y0, x1, y1, fields)` puts tops on a block of cells
function open16() {
  const map = createMap(16, 12)
  for (const row of map) for (const c of row) { c.tile = TILE.FLOOR; c.explored = true; c.visible = true }
  const mark = (x0, y0, x1, y1, fields) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) Object.assign(map[y][x], { over: true, overlay: 'top', ...fields }) }
  return { map, mark }
}
const at = (x, y) => ({ px: x * S, py: y * S })
const LOWER = 0xff00   // painted on the lower half of its tile: the small squares 1 << (row * 4 + col) of rows 2 and 3

test('a top painted over half its tile hides half, and only where it is painted', () => {
  const { map, mark } = open16()
  mark(5, 4, 5, 4, { hides: LOWER })
  assert.equal(behindShare(map, 5.5 * S, 4.5 * S, S), 0.5, 'the whole body on the tile')
  assert.equal(behindShare(map, 5.5 * S, 4 * S, S), 0, 'his lower half on the part with nothing painted')
  assert.equal(behindShare(map, 5.5 * S, 5 * S, S), 0.5, 'his upper half on the painted part')
  assert.equal(behindShare(map, 5.75 * S, 5 * S, S), 0.375, 'and a quarter of him beside it')
  mark(5, 4, 5, 4, { hides: 0xffff })
  assert.equal(behindShare(map, 5.5 * S, 4.5 * S, S), 1)
  mark(5, 4, 5, 4, { hides: 0 })
  assert.equal(behindShare(map, 5.5 * S, 4.5 * S, S), 0, 'nothing painted on it hides nobody')
})

test('a thing opens as a whole, and nothing beside it', () => {
  const { map, mark } = open16()
  mark(3, 2, 5, 6, { thing: 4 })
  mark(6, 2, 6, 6, { thing: 5 })
  const open = seeTargets(map, [at(4.5, 3.5)], S)
  assert.equal(open.size, 15)
  for (let y = 2; y <= 6; y++) for (let x = 3; x <= 5; x++) assert.equal(open.get(seeKey(x, y)), BEHIND.opacity, `${x},${y}`)
  assert.equal(seeTargets(map, [at(4.5, 1.7)], S).size, 0, 'a fifth of him behind it: solid')
})

test('0 never opens, but counts as hiding him', () => {
  const { map, mark } = open16()
  mark(2, 4, 9, 4, { thing: 0 })
  assert.equal(seeTargets(map, [at(5.5, 4.5)], S).size, 0, 'whole under it: it stays solid')
  mark(5, 3, 5, 3, { thing: 4 })
  // half of him on row 4 (0), a fifth on column 5 of row 3 (4)
  const open = seeTargets(map, [at(6.1, 4)], S)
  assert.deepEqual([...open], [[seeKey(5, 3), BEHIND.opacity]])
  assert.equal(seeTargets(map, [at(6.4, 3.7)], S).size, 0, 'a fifth under 0 and a twelfth under 4: under the 40 %')
})

test('beside a thing the city\'s rule goes on, for the tiles that are none', () => {
  const { map, mark } = open16()
  mark(2, 4, 6, 4, {})
  mark(7, 4, 8, 6, { thing: 4 })
  const wall = seeTargets(map, [at(5.5, 4.5)], S)
  assert.deepEqual([4, 5, 6].map(x => wall.get(seeKey(x, 4))), [BEHIND.opacity, BEHIND.opacity, BEHIND.opacity], 'the wall opens near him')
  assert.ok(wall.get(seeKey(3, 4)) > BEHIND.opacity, 'and is feathered along it, as today')
  assert.equal(wall.get(seeKey(7, 4)), undefined, 'the thing next to him is not over him: solid')
  const thing = seeTargets(map, [at(8.5, 4.5)], S)
  assert.equal(thing.size, 6, 'under the thing alone, the thing alone opens')
  assert.equal(thing.get(seeKey(6, 4)), undefined)
  const both = seeTargets(map, [at(7, 4.5)], S)
  assert.equal(both.get(seeKey(6, 4)), BEHIND.opacity)
  assert.equal(both.get(seeKey(8, 6)), BEHIND.opacity, 'half under each: both')
})

test('a thing he stands in front of stays solid, though its lowest tile reaches over him', () => {
  const { map, mark } = open16()
  mark(5, 2, 5, 3, { thing: 4 })
  mark(5, 4, 5, 4, { thing: 4, hides: 0x00ff })   // its last tile is painted on the upper half only
  mark(3, 5, 8, 5, { thing: 0 })                   // and a low wall runs before both of them
  assert.ok(behindShare(map, 5.5 * S, 5 * S, S) > BEHIND.engage)
  assert.equal(seeTargets(map, [at(5.5, 5)], S).size, 0)
})

test('what stands up out of a thing, as a flame out of its bowl, hides him with it and opens with it', () => {
  const { map, mark } = open16()
  mark(5, 6, 5, 6, { thing: 7 })
  const flame = { x0: 5 * S, y0: 4 * S, x1: 6 * S, y1: 6 * S, thing: 7 }
  assert.equal(behindShare(map, 5.5 * S, 5 * S, S, null, [flame]), 1)
  assert.equal(seeTargets(map, [at(5.5, 5)], S).size, 0, 'no flame: nothing is over him')
  assert.deepEqual([...seeTargets(map, [at(5.5, 5)], S, new Map(), [flame])], [[seeKey(5, 6), BEHIND.opacity]])
  assert.equal(seeTargets(map, [at(6.2, 5)], S, new Map(), [flame]).size, 0, 'under a third of him behind it: solid')
})

test('the fade: a top goes see-through and back in a fraction of a second, and is forgotten when solid', () => {
  const now = new Map(), want = new Map([[seeKey(5, 4), BEHIND.opacity]])
  stepSee(now, want, BEHIND.fade / 2)
  const half = now.get(seeKey(5, 4))
  assert.ok(Math.abs(half - (1 + BEHIND.opacity) / 2) < 1e-9, `half way: ${half}`)
  stepSee(now, want, 1)
  assert.equal(now.get(seeKey(5, 4)), BEHIND.opacity, 'never past what was asked')
  stepSee(now, new Map(), BEHIND.fade / 2)
  assert.ok(now.get(seeKey(5, 4)) > BEHIND.opacity && now.get(seeKey(5, 4)) < 1)
  stepSee(now, new Map(), 1)
  assert.equal(now.size, 0)
  stepSee(now, want, 0)
  assert.equal(now.get(seeKey(5, 4)), 1, 'no time, no change')
})

// a ctx that records what it draws with the opacity it was drawn at
function alphaCtx() {
  const calls = []
  const state = { globalAlpha: 1, fillStyle: '' }
  return new Proxy({ calls }, {
    get(t, p) {
      if (p === 'calls') return calls
      if (p in state) return state[p]
      if (p === 'drawImage') return (img, ...a) => calls.push({ name: 'drawImage', img, a, alpha: state.globalAlpha })
      if (p === 'fillRect') return (...a) => calls.push({ name: 'fillRect', a, alpha: state.globalAlpha, fillStyle: state.fillStyle })
      return () => {}
    },
    set(t, p, v) { state[p] = v; return true },
  })
}

test('drawOver draws a strip in pieces where a top is seen through, each at its opacity, and leaves the rest whole', () => {
  const sprites = { floor: 'FLOOR', top: 'TOP' }
  for (const make of [() => makeTileLayer(() => { const ctx = alphaCtx(); return { width: 0, height: 0, getContext: () => ctx } }), makeDirectTileLayer]) {
    const map = hall(), layer = make()
    layer.draw(alphaCtx(), map, sprites, S, 0, 0, 640, 480, 0.65)
    const see = new Map([[seeKey(5, 4), 0.4], [seeKey(6, 4), 0.4], [seeKey(7, 4), 0.7]])
    const over = alphaCtx()
    layer.drawOver(over, map, sprites, S, 0, 0, 640, 480, 0.65, 0, 1, see)
    const drawn = over.calls.filter(c => c.name === 'drawImage')
    // by screen x: what opacity each cell of the wall was drawn at
    const at = new Map()
    for (const c of drawn) {
      const [dx, w] = c.a.length === 8 ? [c.a[4], c.a[6]] : [c.a[0], c.a[2]]
      for (let x = dx; x < dx + w; x += S) at.set(x / S, c.alpha)
    }
    assert.deepEqual([...at].sort((a, b) => a[0] - b[0]), [[2, 1], [3, 1], [4, 1], [5, 0.4], [6, 0.4], [7, 0.7], [8, 1], [9, 1], [10, 1], [11, 1], [12, 1]])
    assert.equal(over.globalAlpha, 1, 'the opacity is put back')
    // without anybody behind: as before
    const plain = alphaCtx()
    layer.drawOver(plain, map, sprites, S, 0, 0, 640, 480, 0.65)
    assert.ok(plain.calls.filter(c => c.name === 'drawImage').every(c => c.alpha === 1))
  }
})

test('a top that is seen through takes as much of the depth\'s tint as there is of it', () => {
  const map = hall(), ctx = alphaCtx()
  tintOver(ctx, map, 'rgba(60,10,0,0.35)', S, 0, 0, 640, 480, new Map([[seeKey(5, 4), 0.4]]))
  assert.deepEqual(ctx.calls.map(c => [c.a[0] / S, c.a[2] / S, c.alpha]), [[2, 3, 1], [5, 1, 0.4], [6, 7, 1]])
  assert.equal(ctx.globalAlpha, 1)
})
