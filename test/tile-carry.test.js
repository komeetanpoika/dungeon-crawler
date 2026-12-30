// The tile cache carried across a swap of maps that hold the same cells
// only inside a rectangle (render/tile-layer.js rekey with `keep`): the
// pocket's mirage swaps its two maps where only sand is in view, and the
// chunks on screen are moved along instead of baked again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'
import { makeTileLayer, CHUNK } from '../renderer/render/tile-layer.js'

function fakeCanvas() {
  const calls = []
  const ctx = new Proxy({ calls, imageSmoothingEnabled: false }, {
    get(t, p, r) { return p in t ? Reflect.get(t, p, r) : (...a) => { calls.push([p, ...a]) } },
    set(t, p, v) { t[p] = v; return true },
  })
  return { width: 0, height: 0, ctx, getContext: () => ctx }
}
function openMap(w, h) {
  const map = createMap(w, h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map[y][x].tile = TILE.FLOOR
  return map
}
const S = 32, SHIFT = 2 * CHUNK
// the old map: seen from x 40 to 99, y 40 to 79. The new map lies SHIFT
// further east and is the same only inside `keep` (new-map cells).
const keep = { x0: 50 + SHIFT, y0: 36, x1: 95 + SHIFT, y1: 79 }
function pair() {
  const a = openMap(160, 160), b = openMap(160, 160)
  for (let y = 40; y < 80; y++) for (let x = 40; x < 100; x++) a[y][x].explored = true
  for (let y = keep.y0; y <= keep.y1; y++) for (let x = keep.x0; x <= keep.x1; x++) b[y][x].explored = !!a[y][x - SHIFT].explored
  return { a, b }
}
function drawnOld(a) {
  const layer = makeTileLayer(fakeCanvas)
  layer.draw(fakeCanvas().ctx, a, {}, S, 34 * S, 34 * S, 76 * S, 44 * S, 0.5)   // chunks 2..6 across, 2..4 down
  return layer
}
const bakes = chunk => chunk.ctx.calls.filter(c => c[0] === 'clearRect').length

test('carried chunks: whole in the kept rectangle they stay as they are; clear of it they are dropped', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  const mid = layer.chunks.get('4,3'), west = layer.chunks.get('2,3'), east = layer.chunks.get('6,3')
  assert.ok(mid && west && east)
  layer.rekey(a, b, SHIFT / CHUNK, 0, { keep })
  assert.equal(layer.map, b)
  assert.ok(layer.chunks.get('6,3') === mid && !mid.owed)
  assert.ok(![...layer.chunks.values()].includes(west), 'the chunk west of the rectangle is gone')
  assert.ok(![...layer.chunks.values()].includes(east), 'the chunk east of it too')
})

test('a chunk that reaches past the rectangle stays as it is where nothing was seen out there on either map', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  const north = layer.chunks.get('4,2'), south = layer.chunks.get('4,4')
  layer.rekey(a, b, SHIFT / CHUNK, 0, { keep })
  assert.ok(layer.chunks.get('6,2') === north && !north.owed, 'rows 32 to 35 were never seen')
  assert.ok(layer.chunks.get('6,4') === south && !south.owed, 'nor the rows below it its scenery is drawn from')
})

test('a chunk with seen ground past the rectangle keeps its picture and is baked again, one such chunk a frame', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  layer.rekey(a, b, SHIFT / CHUNK, 0, { keep })
  const owed = ['5,2', '7,2', '5,3', '7,3', '5,4', '7,4'].map(k => layer.chunks.get(k))
  const fresh = ['6,2', '6,3', '6,4'].map(k => layer.chunks.get(k))
  assert.ok(owed.every(c => c?.owed), 'the six chunks on the rectangle\'s west and east sides')
  const before = [...owed, ...fresh].map(bakes)
  const screen = fakeCanvas()
  const frame = () => layer.draw(screen.ctx, b, {}, S, keep.x0 * S, keep.y0 * S, (keep.x1 - keep.x0 + 1) * S, (keep.y1 - keep.y0 + 1) * S, 0.5)
  const again = () => [...owed, ...fresh].map((c, i) => bakes(c) - before[i])
  for (let n = 1; n <= 6; n++) {
    frame()
    assert.equal(again().slice(0, 6).reduce((s, v) => s + v, 0), n, `frame ${n}: ${n} of the six baked again`)
  }
  frame()
  assert.deepEqual(again(), [1, 1, 1, 1, 1, 1, 0, 0, 0], 'each once, and the chunks whole in the rectangle never')
  assert.ok(owed.every(c => !c.owed))
})

test('a chunk seen past the rectangle on the new map only is baked again too', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  b[34][70 + SHIFT].explored = true                 // above the rectangle, in chunk 6,2 of the new map
  const north = layer.chunks.get('4,2')
  layer.rekey(a, b, SHIFT / CHUNK, 0, { keep })
  assert.ok(layer.chunks.get('6,2') === north && north.owed)
})

test('without a rectangle rekey is the Wilds\' own: every chunk moves and none is marked', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  const n = layer.chunks.size
  layer.rekey(a, b, SHIFT / CHUNK, 0)
  assert.equal(layer.chunks.size, n)
  assert.ok([...layer.chunks.values()].every(c => !c.owed))
})

test('mending waits for a chunk that shows more in the same frame, but not two frames running', () => {
  const { a, b } = pair(), layer = drawnOld(a)
  // a strip of the rectangle not seen yet, in chunk 6,3 of the new map
  for (const m of [a, b]) for (let x = 0; x < 4; x++) m[60][(m === a ? 68 : 68 + SHIFT) + x].explored = false
  const layer2 = drawnOld(a)
  layer2.rekey(a, b, SHIFT / CHUNK, 0, { keep })
  const owed = ['5,2', '7,2', '5,3', '7,3', '5,4', '7,4'].map(k => layer2.chunks.get(k)), mid = layer2.chunks.get('6,3')
  const before = owed.map(bakes), midBefore = bakes(mid)
  const mended = () => owed.reduce((s, c, i) => s + bakes(c) - before[i], 0)
  const screen = fakeCanvas()
  const frame = () => layer2.draw(screen.ctx, b, {}, S, keep.x0 * S, keep.y0 * S, (keep.x1 - keep.x0 + 1) * S, (keep.y1 - keep.y0 + 1) * S, 0.5)
  b[60][68 + SHIFT].explored = true; frame()
  assert.equal(bakes(mid) - midBefore, 1, 'the chunk that shows more is baked')
  assert.equal(mended(), 0, 'and none that is owed one with it')
  b[60][69 + SHIFT].explored = true; frame()
  assert.equal(bakes(mid) - midBefore, 2)
  assert.equal(mended(), 1, 'the frame after, one is, whatever else is baked')
  frame(); assert.equal(mended(), 2)
  void layer
})
