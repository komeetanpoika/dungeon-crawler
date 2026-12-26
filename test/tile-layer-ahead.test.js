// The tile layer works ahead of the hero (render/tile-layer.js): what stands
// in a chunk is worked out once, and the chunks past the screen's edge are
// baked a little at a time. What is seen on the screen is what it always was.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTileLayer, CHUNK, MAX_CHUNKS } from '../renderer/render/tile-layer.js'
import { itemsIn, artOf, BOX } from '../renderer/scenery/place.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { TILE } from '../renderer/systems/entities.js'
import { LOOKS } from '../renderer/data/scenery.js'
import { generatePiece } from '../renderer/wilds/piece.js'

const S = 32, CS = CHUNK * S
function recordingCtx() {
  const calls = []
  return new Proxy({ calls, globalAlpha: 1, drawImage: (img, ...a) => calls.push([img, ...a]), clearRect: () => { calls.length = 0 } },
    { get(t, p, r) { return p in t ? Reflect.get(t, p, r) : () => {} }, set(t, p, v) { t[p] = v; return true } })
}
let made = 0
const canvas = () => { const ctx = recordingCtx(); made++; return { width: 0, height: 0, ctx, getContext: () => ctx } }
const sprites = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? `tile:${k}` : undefined), has: () => true })
const LOOK = LOOKS.townstone
const pictures = Object.fromEntries(LOOK.pictures.flatMap(n => [n, `${n}#flip`]).map(n => [n, { canvas: `pic:${n}`, w: 32, h: 48, fx: 16, fy: 47 }]))
const pieces = new Map()
// a real piece of the Wilds; explored as `seen(x, y)` says
function land(seen = () => true, args = [7, 0, 0]) {
  const key = String(args)
  if (!pieces.has(key)) pieces.set(key, JSON.stringify(generatePiece(...args).cells))
  const map = JSON.parse(pieces.get(key))
  map.forEach((row, y) => row.forEach((c, x) => { c.explored = c.visible = seen(x, y) }))
  return map
}
const layerFor = clock => { const l = makeTileLayer(canvas); l.clock = clock; l.setScenery({ look: LOOK, pictures, offX: 0, offY: 0, seed: 7 }); return l }
const draw = (l, map, cx, cy, w = 1, h = 1) => l.draw(recordingCtx(), map, sprites, S, cx * CS, cy * CS, w * CS, h * CS, 0.65)
const still = () => 0                                    // time never passes: all there is ahead is done in one frame
const spent = () => { let t = 0; return () => (t += 100) }   // one step uses up a frame
const image = (l, cx, cy) => JSON.stringify(l.chunks.get(`${cx},${cy}`).ctx.calls)

test('a chunk baked ahead, in small steps, is the chunk baked at once', () => {
  const map = land(), slow = layerFor(spent()), once = layerFor(spent())
  let frames = 0
  while (!(slow.chunks.get('2,1')?.marks >= 0)) { draw(slow, map, 1, 1); assert.ok(frames++ < 2000) }
  assert.ok(frames > 20, `spread over ${frames} frames`)
  draw(once, map, 2, 1)
  assert.ok(image(slow, 2, 1) === image(once, 2, 1))
  assert.ok(JSON.parse(image(once, 2, 1)).some(c => String(c[0]).startsWith('pic:')), 'with scenery in it')
})

test('on screen before it is done, a chunk is finished in that frame', () => {
  const map = land(), slow = layerFor(spent()), once = layerFor(spent())
  for (let i = 0; i < 30; i++) draw(slow, map, 1, 1)
  const half = slow.job.key.split(',').map(Number)
  assert.equal(slow.chunks.get(slow.job.key).marks, -1)
  draw(slow, map, ...half); draw(once, map, ...half)
  assert.ok(image(slow, ...half) === image(once, ...half))
})

test('more of a chunk seen: baked again from what is kept, the same as anew', () => {
  const far = { x: 10 }, map = land((x, y) => x < far.x), kept = layerFor(spent())
  draw(kept, map, 1, 1)
  let scene = null
  for (far.x = 20; far.x < 40; far.x += 7) {
    map.forEach(row => row.forEach((c, x) => { if (x < far.x) c.explored = true }))
    for (let i = 0; i < 5; i++) draw(kept, map, 1, 1)
    const anew = layerFor(spent())
    draw(anew, map, 1, 1)
    assert.ok(image(kept, 1, 1) === image(anew, 1, 1), `seen to ${far.x}`)
    scene ??= kept.chunks.get('1,1').scene
    assert.ok(scene && kept.chunks.get('1,1').scene === scene, 'worked out once')
  }
})

test('a changed cell: worked out anew, ahead of the screen too', () => {
  const map = land(), l = layerFor(still)
  draw(l, map, 1, 1)
  // fell a tree one chunk off the screen
  let at = null
  for (let y = 18; y < 30 && !at; y++) for (let x = 34; x < 46 && !at; x++) if (/trunk/.test(map[y][x].overlay ?? '')) at = { x, y }
  assert.ok(at, 'a tree in chunk 2,1')
  delete map[at.y][at.x].overlay
  markTileDirty(map, at.x, at.y)
  draw(l, map, 1, 1); draw(l, map, 2, 1)
  const anew = layerFor(still)
  draw(anew, map, 2, 1)
  assert.ok(image(l, 2, 1) === image(anew, 2, 1))
})

test('standing: what itemsIn says stands there, before and after a change', () => {
  const map = land((x, y) => (x + y) % 11 !== 0), l = layerFor(still)
  const nameAt = artOf(map), seen = (x, y) => !!map[y]?.[x]?.explored
  const check = () => { for (let y = 0; y < 76; y += 9) for (let x = 0; x < 76; x += 7) {
    const at = [x - 1 - BOX.side, y, x + 2 + BOX.side, y + 2 + BOX.up]
    const strip = a => JSON.stringify(a)
    assert.ok(strip(l.standing(map, ...at)) === strip(itemsIn(LOOK, nameAt, ...at, 0, 0, 7, seen, false)), `${x},${y}`)
  } }
  draw(l, map, 1, 1); check(); check()
  for (let y = 20; y < 40; y++) for (let x = 20; x < 40; x++) if (map[y][x].overlay) { delete map[y][x].overlay; markTileDirty(map, x, y) }
  draw(l, map, 1, 1); check()
})

test('the window moved: a chunk that lay at its edge is worked out again', () => {
  const west = land(() => true, [7, 0, 0]), east = land(() => true, [7, 1, 0]), far = land(() => true, [7, 2, 0])
  const a = west.map((row, y) => [...row, ...east[y]]), b = east.map((row, y) => [...row, ...far[y]])
  const l = layerFor(still)
  draw(l, a, 9, 1)   // the last column of chunks, with nothing known beyond it
  l.rekey(a, b, -5, 0)
  l.setScenery({ look: LOOK, pictures, offX: 80, offY: 0, seed: 7 })
  assert.ok(l.chunks.get('4,1').scene === null)
  markTileDirty(b, 70, 20)   // (elsewhere)
  l.chunks.get('4,1').marks = -1
  draw(l, b, 4, 1)
  const anew = makeTileLayer(canvas); anew.clock = still
  anew.setScenery({ look: LOOK, pictures, offX: 80, offY: 0, seed: 7 })
  draw(anew, b, 4, 1)
  assert.ok(image(l, 4, 1) === image(anew, 4, 1))
})

test('a large screen: the bakes ahead stop, and never push one another out', () => {
  const one = land(), map = Array.from({ length: 240 }, (_, y) => Array.from({ length: 240 }, (_, x) => one[y % 80][x % 80]))
  for (const row of one) for (const c of row) if (c.overlay) c.over = true   // (every chunk with a top: two canvases)
  const l = layerFor(still)
  for (let i = 0; i < 4; i++) draw(l, map, 3, 3, 6, 4)
  assert.ok(l.canvases() <= MAX_CHUNKS, `${l.canvases()} held`)
  const before = made
  for (let i = 0; i < 20; i++) draw(l, map, 3, 3, 6, 4)
  assert.equal(made, before, 'nothing more is made while the view stands still')
})
