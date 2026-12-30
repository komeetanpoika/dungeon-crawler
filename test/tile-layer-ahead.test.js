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
import { mulberry32 } from '../renderer/wilds/rand.js'
import { createHash } from 'node:crypto'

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

test('a tree felled in the very frame the map is moved is gone from its picture', () => {
  // (at a corner of four chunks, all of them well inside the map before and after)
  const a = field(96, 80, (x, y) => (x + 2 * y) % 5 ? 'ow_tree_small' : null), l = layerFor(still)
  draw(l, a, 1, 1, 3, 3)
  assert.ok(a[33][50].overlay)
  delete a[33][50].overlay
  markTileDirty(a, 50, 33)
  // the same cells a chunk further west on a new map, before anybody drew the old one again
  const b = a.map(row => row.slice(CHUNK)), world = { look: LOOK, pictures, offX: CHUNK, offY: 0, seed: 7 }
  l.rekey(a, b, -1, 0)
  l.setScenery(world)
  draw(l, b, 1, 1, 2, 2)
  const anew = makeTileLayer(canvas); anew.clock = still; anew.setScenery(world)
  draw(anew, b, 1, 1, 2, 2)
  for (const [cx, cy] of [[1, 1], [2, 1], [1, 2], [2, 2]]) assert.ok(image(l, cx, cy) === image(anew, cx, cy), `chunk ${cx},${cy}`)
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

test('cells that change: only what reads them is worked out again, and every picture is the one made anew', () => {
  const map = land()   // (home: houses, roads and woods)
  let asked = 0
  const look = { ...LOOK, ground: (...a) => { asked++; return LOOK.ground(...a) } }
  const l = makeTileLayer(canvas); l.clock = still
  l.setScenery({ look, pictures, offX: 0, offY: 0, seed: 7 })
  draw(l, map, 0, 0, 5, 5)
  const whole = asked
  const rnd = mulberry32(3), at = n => Math.floor(rnd() * n)
  const change = (x, y, to) => { const c = map[y][x]; for (const [k, v] of Object.entries(to)) if (v === null) delete c[k]; else c[k] = v; markTileDirty(map, x, y) }
  // (a cell of the kind asked for, or any, should none be left)
  const picked = is => { let x, y; for (let n = 0; n < 5000; n++) { x = 1 + at(78); y = 1 + at(78); if (is(map[y][x])) break } return [x, y] }
  const kinds = {
    fell: () => { const [x, y] = picked(c => /tree_pine_trunk/.test(c.overlay ?? '')); change(x, y, { overlay: 'ow_stump' }); change(x, y - 1, { overlay: null }) },
    clear: () => { const [x, y] = picked(c => c.overlay); change(x, y, { overlay: null }) },
    pull: () => { const [x, y] = picked(c => /^ow_(house|roof)_/.test(c.overlay ?? '')); change(x, y, { overlay: null }) },
    tread: () => { const [x, y] = picked(c => /^ow_grass/.test(c.skin)); change(x, y, { skin: 'ow_dirt_1' }) },
    plant: () => { const [x, y] = picked(c => !c.overlay); change(x, y, { overlay: 'ow_tree_small' }) },
  }
  const names = Object.keys(kinds)
  let most = 0
  for (let i = 0; i < 24; i++) {
    const kind = names[i % names.length]
    // (now and then many at once, as when a land is laid anew)
    for (let n = i % 9 === 8 ? 40 : 1; n > 0; n--) kinds[kind]()
    asked = 0
    draw(l, map, 0, 0, 5, 5)
    if (kind === 'fell' && i % 9 !== 8) most = Math.max(most, asked)
    const anew = layerFor(still)
    draw(anew, map, 0, 0, 5, 5)
    for (let cy = 0; cy < 5; cy++) for (let cx = 0; cx < 5; cx++) assert.ok(image(l, cx, cy) === image(anew, cx, cy), `chunk ${cx},${cy} after change ${i} (${kind})`)
  }
  // (a tree in a chunk's corner is read by four chunks)
  assert.ok(most <= whole / 25, `felling one tree looked over ${most} cells, a whole chunk is ${Math.round(whole / 25)}`)
})

// Every chunk of `map` as `l` holds it after the cells of `change(map)` ([x, y]
// each) went, against the same drawn by a layer that never saw it before.
function changedAsAnew(look, map, change) {
  const lay = () => { const l = makeTileLayer(canvas); l.clock = still; l.setScenery({ look, pictures, offX: 0, offY: 0, seed: 7 }); return l }
  const w = map[0].length / CHUNK, h = map.length / CHUNK, l = lay()
  draw(l, map, 0, 0, w, h)
  for (const [x, y] of change(map)) { delete map[y][x].overlay; markTileDirty(map, x, y); draw(l, map, 0, 0, w, h) }
  const anew = lay()
  draw(anew, map, 0, 0, w, h)
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) if (image(l, cx, cy) !== image(anew, cx, cy)) return `chunk ${cx},${cy}`
  return null
}
const field = (w, h, overlay) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ({ tile: TILE.FLOOR, skin: 'ow_grass_0', explored: true, visible: true, ...(overlay(x, y) && { overlay: overlay(x, y) }) })))

test('a house is dressed alike when its corner goes, however far from the corner a cell of it lies', () => {
  // houses nine wide, three to a row: a wall's look is read from its house's north-west corner
  const house = (x, y) => (x % 12 < 9 && y % 6 < 3 ? (y % 6 < 2 ? 'ow_roof_red_m' : 'ow_house_wall_stone_m') : null)
  const map = field(48, 48, house), corners = []
  for (let y = 0; y < 48; y += 6) for (let x = 0; x < 48; x += 12) corners.push([x, y])
  assert.equal(changedAsAnew(LOOK, map, () => corners), null)
})

test('two trees that stand on one spot keep their order when a cell by them changes', () => {
  // each cell puts one picture on its own foot and one on the next cell's, turned either way
  const look = { cover: 'front', recipes: { ow_tree_small: { items: [{ pics: ['pine_b'], flip: true }, { pics: ['pine_b'], dx: [16, 16], flip: true }] } } }
  const map = field(32, 32, () => 'ow_tree_small')
  assert.equal(changedAsAnew(look, map, () => [[5, 5], [20, 9], [15, 16], [30, 30]]), null)
})

// The Kalevanlinna map's side of it (pocket/mouth-session.js): two maps that hold the
// same cells in one box, each told by `offAt` where in the world its cells lie.
const SHIFT = 2 * CHUNK
function twoMaps() {
  const outside = land((x, y) => x >= 14 && x < 66 && y >= 12 && y < 60)
  const deep = land(() => false, [7, 1, 0]).map(row => [...row, ...row.map(c => ({ ...c }))])
  const keep = { x0: 20 + SHIFT, y0: 8, x1: 59 + SHIFT, y1: 55 }
  for (let y = keep.y0; y <= keep.y1; y++) for (let x = keep.x0; x <= keep.x1; x++) deep[y][x] = outside[y][x - SHIFT]
  for (let y = 40; y < 70; y++) for (let x = keep.x1 + 1; x < keep.x1 + 12; x++) deep[y][x].explored = true   // (seen in there on an earlier visit)
  return { outside, deep, keep }
}
test('carried over a switch, a chunk keeps its picture, and what one is owed is baked one a frame', () => {
  const { outside, deep, keep } = twoMaps()
  let on = outside
  const offAt = () => (on === outside ? { offX: 0, offY: 0 } : { offX: -SHIFT, offY: 0 })
  const placed = clock => { const l = makeTileLayer(canvas); l.clock = clock; l.setScenery({ look: LOOK, pictures, seed: 7, offAt }); return l }
  const l = placed(spent())
  for (let i = 0; i < 4; i++) draw(l, outside, 1, 1, 3, 2)
  const was = new Map([...l.chunks].map(([k, c]) => [k, c]))
  on = deep
  l.rekey(outside, deep, SHIFT / CHUNK, 0, { keep })
  const inside = l.chunks.get('4,1'), rim = l.chunks.get('5,2')
  assert.ok(inside && inside === was.get('2,1') && !inside.owed)
  assert.ok(rim && rim === was.get('3,2') && rim.owed && rim.scene === null, 'seen past the box on the other map')
  const before = JSON.stringify(rim.ctx.calls), scene = inside.scene
  draw(l, deep, 3, 1, 3, 2)
  assert.ok(l.chunks.get('4,1') === inside && inside.scene === scene, 'nothing of it worked out again')
  for (let i = 0; i < 6; i++) draw(l, deep, 3, 1, 3, 2)
  assert.ok([...l.chunks.values()].every(c => !c.owed))
  assert.notEqual(JSON.stringify(rim.ctx.calls), before)
  const anew = placed(spent())
  draw(anew, deep, 3, 1, 3, 2)
  for (const [cx, cy] of [[3, 1], [4, 1], [5, 1], [3, 2], [4, 2], [5, 2]]) assert.ok(image(l, cx, cy) === image(anew, cx, cy), `${cx},${cy}`)
})

test('what stands on a cell is found by its place in the world: offAt before the map\'s own offset', () => {
  const map = land(), flat = makeTileLayer(canvas), told = makeTileLayer(canvas)
  flat.clock = told.clock = spent()
  flat.setScenery({ look: LOOK, pictures, seed: 7, offX: 160, offY: -80 })
  told.setScenery({ look: LOOK, pictures, seed: 7, offX: 3, offY: 5, offAt: () => ({ offX: 160, offY: -80 }) })
  draw(flat, map, 1, 1); draw(told, map, 1, 1)
  assert.ok(image(flat, 1, 1) === image(told, 1, 1))
  const items = l => JSON.stringify(l.standing(map, 16, 16, 32, 32))
  assert.ok(items(flat) === items(told) && items(flat).length > 200)
  const own = makeTileLayer(canvas)
  own.clock = spent()
  own.setScenery({ look: LOOK, pictures, seed: 7, offX: 0, offY: 0 })
  draw(own, map, 1, 1)
  assert.ok(items(own) !== items(flat), 'elsewhere in the world they stand otherwise')
})

test('a square of a big picture lies over the ground and under all that stands, laid at once or in steps', () => {
  const map = land(), slow = layerFor(spent()), once = layerFor(spent())
  for (const [x, y] of [[33, 18], [34, 18], [40, 27]]) map[y][x].lies = 'square'
  let frames = 0
  while (!(slow.chunks.get('2,1')?.marks >= 0)) { draw(slow, map, 1, 1); assert.ok(frames++ < 2000) }
  draw(once, map, 2, 1)
  assert.ok(image(slow, 2, 1) === image(once, 2, 1))
  const names = JSON.parse(image(once, 2, 1)).map(c => String(c[0])), under = once.chunks.get('2,1').scene.items.filter(it => it.under).length
  const pics = names.flatMap((n, i) => (n.startsWith('pic:') ? [i] : [])), squares = names.flatMap((n, i) => (n === 'tile:square' ? [i] : []))
  assert.equal(squares.length, 3)
  assert.ok(under > 0 && pics.length > under)
  assert.ok(squares.every(i => i > pics[under - 1] && i < pics[under]), 'after the last on the ground, before the first that stands')
})

test('painted ground: a chunk baked ahead in steps, others baked for the screen between them, is the one baked at once', () => {
  const map = land((x, y) => x < 47 || y > 60), bed = (x, y) => ((x >> 2) + (y >> 2)) % 3 ? 'dry' : null
  // each dot painted says which cell it is of
  const beds = { key: 1, field: () => ({ bed }), paint(field, x0, y0, w, h, out) { for (let i = 0; i < out.length; i++) out[i] = 1 + x0 + (i % (w * 16) >> 4) + 1000 * (y0 + (Math.floor(i / (w * 16)) >> 4)); return true } }
  const paper = () => {
    const c = canvas(), { drawImage } = c.ctx
    c.ctx.createImageData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
    c.ctx.putImageData = img => { c.holds = createHash('sha1').update(img.data).digest('hex') }
    c.ctx.drawImage = (img, ...a) => drawImage(img?.holds ?? img, ...a)
    return c
  }
  const layerWith = clock => { const l = makeTileLayer(paper); l.clock = clock; l.setScenery({ look: LOOK, pictures, offX: 0, offY: 0, seed: 7 }); l.setBeds(beds); return l }
  const slow = layerWith(spent()), once = layerWith(spent())
  let frames = 0
  for (; !(slow.chunks.get('2,1')?.marks >= 0); frames++) { map[16 + frames % 16][47].explored = true; draw(slow, map, 1, 1, 1, 1); assert.ok(frames < 2000) }
  draw(once, map, 2, 1); draw(slow, map, 2, 1)
  assert.ok(frames > 20 && image(slow, 2, 1) === image(once, 2, 1))
  assert.equal(new Set(JSON.parse(image(once, 2, 1)).map(c => c[0]).filter(n => /^[0-9a-f]{40}$/.test(n))).size, 4)
})
