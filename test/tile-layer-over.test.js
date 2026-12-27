// The tile layer when the map under it is taken for another that has most of the
// same cells (render/tile-layer.js rekey, `another`: endless/session.js
// crossOver): what is the same keeps its picture, what is not is baked anew, a
// little a frame, and on the screen the old picture stays until the new one is
// done, and then fades into it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTileLayer, CHUNK, FADE_MS } from '../renderer/render/tile-layer.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { LOOKS } from '../renderer/data/scenery.js'
import { generatePiece } from '../renderer/wilds/piece.js'

const S = 32, CS = CHUNK * S
let made = 0
function canvas() {
  const calls = []
  const ctx = new Proxy({ calls, globalAlpha: 1, drawImage: (img, ...a) => calls.push([img, ...a]), clearRect: () => { calls.length = 0 } },
    { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} }, set(t, p, v) { t[p] = v; return true } })
  return { id: ++made, width: 0, height: 0, ctx, getContext: () => ctx }
}
const sprites = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? `tile:${k}` : undefined), has: () => true })
const LOOK = LOOKS.townstone
const pictures = Object.fromEntries(LOOK.pictures.flatMap(n => [n, `${n}#flip`]).map(n => [n, { canvas: `pic:${n}`, w: 32, h: 48, fx: 16, fy: 47 }]))
const cells = JSON.stringify(generatePiece(7, 0, 0).cells)
const land = () => { const map = JSON.parse(cells); for (const row of map) for (const c of row) c.explored = c.visible = true; return map }
// `now` is the layer's clock, in ms; a frame's work ahead of the screen ends after a step
function layerFor(offX = 0) {
  const l = makeTileLayer(canvas)
  l.now = 0
  l.clock = () => (l.now += 0.001) + (l.busy = (l.busy ?? 0) + 3)
  l.setScenery({ look: LOOK, pictures, offX, offY: 0, seed: 7 })
  return l
}
// what a frame lays on the screen: [canvas, x, y, alpha, ...]
function frame(l, map, cx, cy, w, h) {
  const out = [], ctx = new Proxy({ globalAlpha: 1 }, { get: (t, p) => p === 'drawImage' ? (img, x, y) => out.push({ img, x, y, alpha: t.globalAlpha }) : p in t ? t[p] : () => {}, set(t, p, v) { t[p] = v; return true } })
  l.busy = 0
  l.draw(ctx, map, sprites, S, cx * CS, cy * CS, w * CS, h * CS, 0.65)
  return out
}
const image = (l, key) => JSON.stringify(l.chunks.get(key).ctx.calls)
const fresh = (map, key, offX = 0) => { const l = layerFor(offX), [cx, cy] = key.split(',').map(Number); frame(l, map, cx, cy, 1, 1); return image(l, key) }
const tree = c => Object.assign(c, { tile: TILE.WALL, overlay: 'ow_tree_small', deco: null, over: undefined })
const SAME = { another: { offX: 0, offY: 0 } }
const VIEW = [1, 1, 3, 2], SHOWN = ['1,1', '2,1', '3,1', '1,2', '2,2', '3,2']

test('over onto the same ground, nothing is drawn anew', () => {
  const was = land(), map = land(), l = layerFor()
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const held = new Map([...l.chunks].map(([k, c]) => [k, c.canvas])), n = made
  l.rekey(was, map, 0, 0, SAME)
  const drawn = frame(l, map, ...VIEW)
  for (const key of SHOWN) assert.equal(l.chunks.get(key).canvas, held.get(key))
  assert.ok(drawn.every(d => d.alpha === 1) && drawn.length === 6)
  assert.equal(made, n)
})

// (each of those cells is open ground or a well in this piece)
test('where the ground is another it is baked anew, a little a frame, and in the end every picture is right', () => {
  const was = land(), map = land(), l = layerFor()
  // (a tree in every chunk but the middle one of the upper row; and one off the screen to the west)
  for (const [x, y] of [[20, 24], [56, 20], [22, 40], [40, 40], [56, 40], [8, 24]]) tree(map[y][x])
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const before = Object.fromEntries(SHOWN.map(k => [k, l.chunks.get(k).canvas]))
  l.rekey(was, map, 0, 0, SAME)
  let turned = 0, frames = 0, first = 0
  for (; turned < 5; frames++) {
    assert.ok(frames < 2000, `only ${turned} chunks baked anew`)
    const drawn = frame(l, map, ...VIEW), now = SHOWN.filter(k => l.chunks.get(k).canvas !== before[k])
    assert.ok(now.length - turned <= 1, `${now.length - turned} chunks baked anew in one frame`)
    // (every frame shows every chunk: the old picture of one that is not done)
    for (const k of SHOWN) assert.ok(drawn.some(d => (d.img === l.chunks.get(k).canvas || d.img === before[k]) && d.alpha === 1), `nothing of ${k} is shown`)
    if (now.length && !first) first = frames
    turned = now.length
  }
  assert.ok(first > 5, `the first of them took ${first} frames: that is no little a frame`)
  assert.equal(l.chunks.get('2,1').canvas, before['2,1'])
  for (const key of SHOWN) assert.ok(image(l, key) === fresh(map, key), `the chunk ${key} is not as it is made anew`)
  // the one off the screen is right before he sees it
  for (let i = 0; i < 400; i++) frame(l, map, ...VIEW)
  assert.ok(l.chunks.get('0,1').marks >= 0 && image(l, '0,1') === fresh(map, '0,1'))
})

test('on the screen the old picture fades into the new one, and off it there is nothing to fade', () => {
  const was = land(), map = land(), l = layerFor()
  tree(map[24][40]); tree(map[24][8])
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const old = l.chunks.get('2,1').canvas, west = l.chunks.get('0,1').canvas
  l.rekey(was, map, 0, 0, SAME)
  const alphas = []
  let now = old
  for (let i = 0; l.chunks.get('2,1').canvas === old; i++) { frame(l, map, ...VIEW); assert.ok(i < 2000) }
  for (let i = 0; i < 12; i++) {
    const drawn = frame(l, map, ...VIEW)
    now = l.chunks.get('2,1').canvas
    const at = drawn.findIndex(d => d.img === now)
    assert.ok(at >= 0 && drawn[at].alpha === 1)
    const over = drawn[at + 1]
    if (over?.img === old) { assert.deepEqual([over.x, over.y], [drawn[at].x, drawn[at].y]); alphas.push(over.alpha) } else assert.ok(!drawn.some(d => d.img === old))
    l.now += FADE_MS / 8
  }
  assert.notEqual(now, old)
  assert.ok(alphas.length >= 7 && alphas.length <= 9 && alphas[0] > 0.95, String(alphas))
  for (let i = 1; i < alphas.length; i++) assert.ok(alphas[i] < alphas[i - 1])
  // he looks west: that chunk is right at once, whole
  l.now += FADE_MS
  const drawn = frame(l, map, 0, 1, 3, 2)
  assert.ok(!drawn.some(d => d.alpha < 1))
  assert.ok(image(l, '0,1') === fresh(map, '0,1') && drawn.some(d => d.img === l.chunks.get('0,1').canvas))
  assert.ok(west)
})

test('what he would see changed first is baked first', () => {
  const was = land(), map = land(), l = layerFor()
  // (a corner of every chunk but one off the screen's rim: that one's change is in the middle of the screen)
  for (const [x, y] of [[17, 17], [62, 17], [17, 46], [35, 46], [62, 46]]) tree(map[y][x])
  tree(map[30][40])
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const before = Object.fromEntries(SHOWN.map(k => [k, l.chunks.get(k).canvas]))
  l.rekey(was, map, 0, 0, SAME)
  let first = null
  for (let i = 0; !first; i++) { assert.ok(i < 2000); frame(l, map, ...VIEW); first = SHOWN.find(k => l.chunks.get(k).canvas !== before[k]) }
  assert.equal(first, '2,1')
})

test('a cell that changes while its chunk is being baked for the other map is in the picture', () => {
  const was = land(), map = land(), l = layerFor()
  tree(map[24][40])
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const old = l.chunks.get('2,1').canvas
  l.rekey(was, map, 0, 0, SAME)
  for (let i = 0; i < 6; i++) frame(l, map, ...VIEW)
  assert.equal(l.chunks.get('2,1').canvas, old)
  tree(map[26][36]); markTileDirty(map, 36, 26)
  for (let i = 0; i < 600; i++) frame(l, map, ...VIEW)
  assert.ok(image(l, '2,1') === fresh(map, '2,1'))
})

test('the other map may lie elsewhere under the same ground', () => {
  // (its first column of chunks is new land, and its last one of the old map gone)
  const was = land(), map = land().map((row, y) => [...land()[y].slice(0, CHUNK).map(tree), ...row.slice(0, row.length - CHUNK)])
  const l = layerFor()
  for (let i = 0; i < 400; i++) frame(l, was, ...VIEW)
  const held = l.chunks.get('2,2').canvas
  l.rekey(was, map, 1, 0, { another: { offX: -CHUNK, offY: 0 } })
  l.setScenery({ look: LOOK, pictures, offX: -CHUNK, offY: 0, seed: 7 })
  for (let i = 0; i < 600; i++) frame(l, map, 2, 1, 3, 2)
  assert.equal(l.chunks.get('3,2').canvas, held)
  for (const key of ['2,1', '3,1', '4,1', '2,2', '4,2']) assert.ok(image(l, key) === fresh(map, key, -CHUNK), key)
})

test('a cell that is dressed as another place of the world has its flowers, and is no change where it is that place', () => {
  // (the same land, but every cell of `copy` says that it is a cell sixteen further east than it lies)
  const real = land(), copy = land()
  copy.forEach((row, y) => row.forEach((c, x) => { c.place = { X: x, Y: y } }))
  const l = layerFor(-CHUNK)
  for (let i = 0; i < 400; i++) frame(l, copy, ...VIEW)
  assert.ok(image(l, '2,1') === fresh(real, '2,1'))
  const held = l.chunks.get('2,1').canvas
  l.rekey(copy, real, 0, 0, { another: { offX: 0, offY: 0 } })
  l.setScenery({ look: LOOK, pictures, offX: 0, offY: 0, seed: 7 })
  for (let i = 0; i < 400; i++) frame(l, real, ...VIEW)
  assert.equal(l.chunks.get('2,1').canvas, held)
  // on a map where the same cell lies elsewhere it is dressed otherwise, though it looks the same
  l.rekey(real, copy.map(row => row.map(({ place, ...c }) => c)), 0, 0, { another: { offX: CHUNK, offY: 0 } })
  assert.ok(l.chunks.get('2,1').turns !== undefined)
})

test('what lies on the ground is laid over it and under the fog', () => {
  const map = land(), l = layerFor(), order = []
  for (const row of map) for (const c of row) c.visible = false
  const ctx = new Proxy({}, { get: (t, p) => p in t ? t[p] : p === 'drawImage' ? () => order.push('ground') : p === 'fillRect' ? () => order.push('fog') : () => {}, set(t, p, v) { t[p] = v; return true } })
  l.busy = 0
  l.draw(ctx, map, sprites, S, CS, CS, CS, CS, 0.65, 0, 1, true, () => order.push('track'))
  assert.equal(order.indexOf('track'), 1)
  assert.deepEqual([...new Set(order)], ['ground', 'track', 'fog'])
})
