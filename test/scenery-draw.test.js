import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pictureBox, buildPictures, ready } from '../renderer/scenery/pictures.js'
import { drawItems, itemBox } from '../renderer/scenery/draw.js'
import { PICTURES, LOOKS } from '../renderer/data/scenery.js'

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
