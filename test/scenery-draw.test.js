import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pictureBox, buildPictures, ready } from '../renderer/scenery/pictures.js'
import { drawItems, itemBox } from '../renderer/scenery/draw.js'
import { PICTURES, LOOKS } from '../renderer/data/scenery.js'
import { pixelCanvas } from './helpers/pixel-canvas.js'

// a canvas that writes down what is drawn on it
export function fakeCanvas() {
  const calls = []
  const ctx = {
    calls, imageSmoothingEnabled: true,
    drawImage: (...a) => calls.push(['drawImage', ...a]),
    translate: (...a) => calls.push(['translate', ...a]),
    scale: (...a) => calls.push(['scale', ...a]),
  }
  return { width: 0, height: 0, calls, getContext: () => ctx }
}
const DEFS = { pine: PICTURES.pine_a }
const PLAIN = { cover: 'front', recipes: { ow_tree_pine_trunk: { items: [{ pics: ['pine'] }] } } }
const sprites = { ow_tree_pine_top: { n: 'top' }, ow_tree_pine_trunk: { n: 'trunk' } }

test('a pine is 16 by 32 and stands on its trunk', () => {
  assert.deepEqual(pictureBox(PICTURES.pine_a), { w: 16, h: 32, fx: 8, fy: 31 })
})

test('a picture is its tiles, top row first, and has a mirror image', () => {
  const pics = buildPictures(sprites, fakeCanvas, DEFS)
  assert.equal(pics.pine.canvas.width, 16)
  assert.equal(pics.pine.canvas.height, 32)
  assert.deepEqual(pics.pine.canvas.calls, [['drawImage', sprites.ow_tree_pine_top, 0, 0, 16, 16], ['drawImage', sprites.ow_tree_pine_trunk, 0, 16, 16, 16]])
  assert.equal(pics['pine#flip'].fx, 7)
  assert.ok(pics['pine#flip'].canvas.calls.some(c => c[0] === 'scale' && c[1] === -1))
})

test('a picture stands with its foot on the item\'s point', () => {
  const pics = buildPictures(sprites, fakeCanvas, DEFS)
  const out = fakeCanvas()
  const n = drawItems(out.getContext(), [{ pic: 'pine', x: 40, y: 64, flip: false }], pics, 2, 0, 0)
  assert.equal(n, 1)
  assert.deepEqual(out.calls, [['drawImage', pics.pine.canvas, 64, 66, 32, 64]])
  assert.deepEqual(itemBox({ pic: 'pine', x: 40, y: 64, flip: false }, pics), { x0: 32, y0: 33, x1: 48, y1: 65 })
})

test('a flipped item draws the mirror image', () => {
  const pics = buildPictures(sprites, fakeCanvas, DEFS)
  const out = fakeCanvas()
  drawItems(out.getContext(), [{ pic: 'pine', x: 40, y: 64, flip: true }], pics, 2, 10, 4)
  assert.deepEqual(out.calls, [['drawImage', pics['pine#flip'].canvas, 56, 62, 32, 64]])
})

test('a tile that is not loaded leaves the picture out and the look not ready', () => {
  const pics = buildPictures({ ow_tree_pine_top: sprites.ow_tree_pine_top }, fakeCanvas, DEFS)
  assert.equal(pics.pine, undefined)
  assert.equal(ready(PLAIN, pics), false)
  assert.equal(ready(LOOKS.today, pics), true)
  assert.equal(ready(PLAIN, buildPictures(sprites, fakeCanvas, DEFS)), true)
  const out = fakeCanvas()
  assert.equal(drawItems(out.getContext(), [{ pic: 'pine', x: 0, y: 0, flip: false }], pics, 2), 0)
  assert.equal(out.calls.length, 0)
})

test('an item with a clip is drawn on its cells only, and a picture made to be cut says so, mirror and all', () => {
  const pics = buildPictures(sprites, fakeCanvas, { pine: { ...PICTURES.pine_a, cut: true } })
  assert.ok(pics.pine.cut && pics['pine#flip'].cut)
  assert.equal(buildPictures(sprites, fakeCanvas, DEFS).pine.cut, undefined)
  const calls = []
  const ctx = new Proxy({}, { get: (_, name) => (...a) => calls.push([name, ...a]) })
  drawItems(ctx, [{ pic: 'pine', x: 40, y: 64, flip: false, clip: [[2, 3], [3, 3]] }, { pic: 'pine', x: 8, y: 31, flip: false }], pics, 2, 10, 20)
  assert.deepEqual(calls.map(c => c[0]), ['save', 'beginPath', 'rect', 'rect', 'clip', 'drawImage', 'restore', 'drawImage'])
  // a cell is 16 art pixels: cell (2, 3) at two screen pixels to one, less the offset
  assert.deepEqual(calls[2], ['rect', 2 * 32 - 10, 3 * 32 - 20, 32, 32])
  assert.deepEqual(calls[3], ['rect', 3 * 32 - 10, 3 * 32 - 20, 32, 32])
})

test('many pictures on one sheet are drawn to the same screen pixels as each on its own', () => {
  // tiles of pixels all of their own, some with holes
  const tiles = {}
  let ink = 1
  for (const t of ['a0', 'a1', 'b0', 'b1', 'b2', 'b3', 'c0']) {
    const c = tiles[t] = pixelCanvas(16, 16)
    for (let i = 0; i < 256; i++) if ((i * 7 + ink) % 5) { ink++; c.data.set([ink & 255, ink >> 8 & 255, 9, 255], i * 4) }
  }
  const defs = { tall: { tiles: [['a0'], ['a1']], foot: [8, 31] }, wide: { tiles: [['b0', 'b1'], ['b2', null]], foot: [16, 23], cut: true }, one: { tiles: [['c0']], foot: [3, 15] }, gone: { tiles: [['nowhere']], foot: [8, 15] } }
  const made = [], canvas = () => { const c = pixelCanvas(); made.push(c); return c }
  const each = buildPictures(tiles, canvas, defs, 2), before = made.length
  const all = buildPictures(tiles, canvas, defs, 2, { oneSheet: true })
  assert.equal(made.length - before, 1, 'one canvas')
  assert.deepEqual(Object.keys(all).sort(), Object.keys(each).sort())
  for (const [n, p] of Object.entries(all)) assert.deepEqual([p.w, p.h, p.fx, p.fy, p.cut], ['w', 'h', 'fx', 'fy', 'cut'].map(k => each[n][k]), n)
  const items = Object.keys(defs).flatMap((pic, i) => [false, true].map(flip => ({ pic, x: 24 + 30 * i, y: 40 + (flip ? 38 : 0), flip })))
  for (const k of [2, 1]) {
    const [a, b] = [each, all].map(pictures => { const c = pixelCanvas(260, 180); drawItems(c.getContext(), items, pictures, k, 5, 3); return c })
    assert.ok(a.data.some(v => v), 'something is drawn')
    assert.ok(Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0, `at ${k} screen pixels to one`)
  }
})
