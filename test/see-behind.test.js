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
