import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { shadeBox, makeLightLayer } from '../renderer/render/light.js'
import { solidOf, shadowMap, lightLook } from '../renderer/systems/light.js'
import { LIGHT, LIGHTS } from '../renderer/data/light.js'
import { computeBlastTiles } from '../renderer/systems/fire.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { recordingCtx, fakeCanvas } from './helpers/recording-ctx.js'
import { generateInterior, specFor } from '../renderer/interior/index.js'
import { dressedLevel } from './helpers/dressed-level.js'

const S = 32, ART = 16   // a cell is 32 world px, 16 art pixels

// A w × h room of floor, explored and in sight, with a column at each [x, y]
// given. The map's edge stands for the walls (outside it counts as tall).
function room(w, h, columns = []) {
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ tile: TILE.FLOOR, explored: true, visible: true })))
  for (const [x, y] of columns) map[y][x].tile = TILE.COLUMN
  return map
}
// A white light at cell coordinates (cx, cy), reaching r tiles, of strength a.
const lightAt = (cx, cy, r, a = 1, o = {}) =>
  ({ x: cx * S, y: cy * S, r: r * S, rgb: [255, 255, 255], a, still: false, core: false, carrier: null, id: null, ...o })
// shadeBox over a buffer whose corner is the world's, covering the map (or
// `bufCells` cells), worked as one box.
function shade(map, lights, mul, { bufCells = [map[0].length, map.length], bodies = [], kind = 'dungeon' } = {}) {
  const w = bufCells[0] * ART, h = bufCells[1] * ART
  const mulData = new Uint8ClampedArray(w * h * 4), addData = new Uint8ClampedArray(w * h * 4)
  shadeBox({ ox: 0, oy: 0, w, h }, [0, 0, w, h], lights, solidOf(map, kind), bodies, map, mul, mulData, addData)
  return { mulData, addData }
}
// The byte of the art pixel at the middle of cell (x, y) in a buffer `cells` cells wide.
const cellCentre = (x, y, cells = 12) => ((y * ART + ART / 2) * cells * ART + x * ART + ART / 2) * 4
const red = (data, i) => data[i]
// The red of every art pixel of cell (x, y), summed.
function cellSum(data, x, y, cells = 12) {
  let sum = 0
  for (let ay = y * ART; ay < (y + 1) * ART; ay++) for (let ax = x * ART; ax < (x + 1) * ART; ax++) sum += data[(ay * cells * ART + ax) * 4]
  return sum
}

describe('shadeBox', () => {
  it('floor in the open is brighter than floor in a column’s shadow', () => {
    // 12 × 12 room, column at (8,5), light at cell (5,5); buffer covers the whole map at 2 px an art pixel
    const { mulData } = shade(room(12, 12, [[8, 5]]), [lightAt(5.5, 5.5, 6)], [0.4, 0.4, 0.6])
    assert.ok(red(mulData, cellCentre(5, 8)) > red(mulData, cellCentre(10, 5)) + 40)   // south of the light vs behind the column
    assert.equal(red(mulData, cellCentre(10, 5)), Math.round(0.4 * 255))               // full shadow is the flat dark
  })

  it('a wall’s face is lit from the south and keeps 30 % from the north', () => {
    // one wall cell at (6,5); the same light two cells south of it, then two
    // cells north; with no flat dark a pixel's red is the light it took
    const faceFrom = cy => {
      const map = room(12, 12); map[5][6].tile = TILE.WALL
      return cellSum(shade(map, [lightAt(6.5, cy, 6)], [0, 0, 0]).mulData, 6, 5)
    }
    const south = faceFrom(7.5), north = faceFrom(3.5)
    assert.ok(south > 16 * 16 * 100, `the face is lit from the south (${south})`)
    const ratio = north / south
    assert.ok(Math.abs(ratio - 0.3) < 0.05, `north / south = ${ratio.toFixed(3)}`)
  })

  it('an unexplored cell is untouched by light', () => {
    const map = room(12, 12, []); map[5][7].explored = false
    const { mulData, addData } = shade(map, [lightAt(5.5, 5.5, 6, 2.0)], [0.4, 0.4, 0.6])
    assert.equal(red(mulData, cellCentre(7, 5)), Math.round(0.4 * 255)); assert.equal(red(addData, cellCentre(7, 5)), 0)
    // the explored cell beside it, as near the light, is lit past daylight
    assert.equal(red(mulData, cellCentre(5, 7)), 255); assert.ok(red(addData, cellCentre(5, 7)) > 0)
  })

  it('a light at the map’s corner and a map smaller than the buffer do not throw', () => {
    const { mulData, addData } = shade(room(3, 3, []), [lightAt(0.1, 0.1, 6)], [0.4, 0.4, 0.6], { bufCells: [30, 20] })
    // the map is lit by it; a pixel off the map within the light's reach is the flat dark and takes nothing
    assert.ok(red(mulData, cellCentre(1, 1, 30)) > Math.round(0.4 * 255))
    assert.equal(red(mulData, cellCentre(4, 1, 30)), Math.round(0.4 * 255)); assert.equal(red(addData, cellCentre(4, 1, 30)), 0)
  })

  it('a body shades the floor just behind it, and not from the light it carries', () => {
    // a body at (7.5, 5.5) east of a light at (5.5, 5.5): cell (8,5) is just behind it
    const who = {}
    const body = { x: 7.5 * S, y: 5.5 * S, rad: 9, box: [7.5 * S - 6, 5.5 * S - 6, 7.5 * S + 6, 5.5 * S + 6], e: who }
    const open = cellSum(shade(room(12, 12), [lightAt(5.5, 5.5, 6)], [0, 0, 0]).mulData, 8, 5)
    const shaded = cellSum(shade(room(12, 12), [lightAt(5.5, 5.5, 6)], [0, 0, 0], { bodies: [body] }).mulData, 8, 5)
    assert.ok(shaded < open * 0.95, `shaded behind the body (${shaded} against ${open})`)
    const far = shade(room(12, 12), [lightAt(5.5, 5.5, 6)], [0, 0, 0], { bodies: [body] }).mulData
    assert.equal(cellSum(far, 10, 5), cellSum(shade(room(12, 12), [lightAt(5.5, 5.5, 6)], [0, 0, 0]).mulData, 10, 5), 'gone 44 px behind it')
    const carried = cellSum(shade(room(12, 12), [lightAt(5.5, 5.5, 6, 1, { carrier: who })], [0, 0, 0], { bodies: [body] }).mulData, 8, 5)
    assert.equal(carried, open, 'its own light is not shaded by it')
  })

  it('indoors a light in one room does not reach the next through the wall', () => {
    // house seed 1: three rooms side by side, walls down columns 4 and 9;
    // the light in the middle room at (6, 4), every cell seen
    const { map } = generateInterior(specFor({ seed: 1 }))
    for (const row of map) for (const c of row) c.explored = true
    const floor = (x, y) => map[y][x].tile !== TILE.WALL
    assert.ok(floor(6, 4) && floor(2, 4) && floor(10, 4) && floor(6, 8), 'the house is laid out as this test expects')
    assert.ok(!floor(4, 4) && !map[4][4].losClear && !floor(9, 4) && !map[4][9].losClear, 'a wall each side')
    const cells = map[0].length
    const { mulData } = shade(map, [lightAt(6.5, 4.5, 6)], [0, 0, 0], { kind: 'interior' })
    assert.ok(cellSum(mulData, 6, 8, cells) > 16 * 16 * 20, 'its own room is lit four cells off')
    assert.equal(cellSum(mulData, 10, 4, cells), 0, 'the room east, four cells off behind the wall, is not')
    assert.equal(cellSum(mulData, 2, 4, cells), 0, 'nor the room west')
  })
})

// ---- the layer ----------------------------------------------------------

const viewOf = (W = 400, H = 300, camX = 0, camY = 0) => ({ camX, camY, W, H, S })
const lookOf = (o = {}) => ({ dark: 0.4, ambient: [52, 56, 104], kind: 'dungeon', lights: [], mode: 'full', ...o })
const stateOf = (light, map = room(20, 15)) => ({ map, entities: [], player: { x: 3, y: 3, px: 3.5 * S, py: 3.5 * S }, light })
const pixelsOf = img => { let n = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i] > 0) n++; return n }

describe('makeLightLayer', () => {
  it('with no look the pass draws nothing', () => {
    const ctx = recordingCtx()
    let made = 0
    const layer = makeLightLayer(() => { made++; return fakeCanvas() })
    layer.draw(ctx, stateOf(undefined), viewOf())
    layer.draw(ctx, stateOf(null), viewOf())
    assert.equal(ctx.ops.length, 0)
    assert.equal(made, 0, 'no buffer is made')
    assert.equal(layer.stats.full, 0); assert.equal(layer.stats.plain, 0); assert.equal(layer.stats.ms, 0)
  })

  it('in a dark place with no light on screen it is one multiply fill', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    // a light far off the screen is dropped
    layer.draw(ctx, stateOf(lookOf({ lights: [lightAt(40, 40, 3)] })), viewOf())
    const fills = ctx.ops.filter(o => o.name === 'fill')
    assert.equal(fills.length, 1)
    assert.equal(fills[0].gco, 'multiply')
    // the ambient [52, 56, 104] at dark 0.4: 255 × (1 + (c / 255 − 1) × 0.4)
    assert.equal(fills[0].fillStyle, 'rgb(174,175,195)')
    assert.deepEqual(fills[0].args, ['evenodd'])
    assert.deepEqual(ctx.ops.filter(o => o.name === 'rect').map(o => o.args), [[0, 0, 400, 300]], 'the whole view, no hole')
    assert.equal(ctx.ops.some(o => o.name === 'drawImage' || o.name === 'putImageData'), false)
    assert.equal(ctx.globalCompositeOperation, 'source-over', 'ctx gco settled')
  })

  it('in a dark place a light is a hole in the fill, laid back with multiply and then color-dodge', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    layer.draw(ctx, stateOf(lookOf({ lights: [lightAt(5.5, 4.5, 3)] })), viewOf())
    const rects = ctx.ops.filter(o => o.name === 'rect').map(o => o.args)
    assert.equal(rects.length, 2, 'the view and the light\'s box')
    const blits = ctx.ops.filter(o => o.name === 'drawImage')
    assert.deepEqual(blits.map(b => b.gco), ['multiply', 'color-dodge'])
    for (const b of blits) {
      assert.equal(b.smooth, false)
      const [, , sw, sh, dx, dy, dw, dh] = b.a
      assert.deepEqual([dw, dh], [sw * 2, sh * 2], 'at 2×')
      assert.deepEqual([dx, dy, dw, dh], rects[1], 'over the hole in the fill')
    }
    assert.ok(ctx.ops.findIndex(o => o.name === 'fill') < ctx.ops.indexOf(blits[0]), 'the fill first')
    assert.ok(pixelsOf(blits[0].img.ctx.ops.find(o => o.name === 'putImageData').img) > 0)
    assert.equal(ctx.globalCompositeOperation, 'source-over', 'ctx gco settled')
    assert.equal(ctx.imageSmoothingEnabled, false)
  })

  it('by day a light adds and never multiplies', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    layer.draw(ctx, stateOf(lookOf({ dark: 0, ambient: [0, 0, 0], kind: 'open', lights: [lightAt(5.5, 4.5, 3)] })), viewOf())
    assert.equal(ctx.ops.some(o => o.gco === 'multiply'), false)
    assert.equal(ctx.ops.some(o => o.name === 'fill'), false)
    const blits = ctx.ops.filter(o => o.name === 'drawImage')
    assert.equal(blits.length, 1)
    assert.equal(blits[0].gco, 'color-dodge')
    assert.equal(blits[0].smooth, false)
    // what it lays on holds the light
    const put = blits[0].img.ctx.ops.find(o => o.name === 'putImageData')
    assert.ok(pixelsOf(put.img) > 0)
  })

  it('a light in the air has a glow at its heart', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    const ball = lightAt(5.5, 4.5, 3.8, 1.2, { core: true })
    layer.draw(ctx, stateOf(lookOf({ lights: [ball, lightAt(9.5, 4.5, 3)] })), viewOf(400, 300, 10, 6))
    const glows = ctx.ops.filter(o => o.name === 'drawImage' && o.gco === 'lighter')
    assert.equal(glows.length, 1, 'one glow, for the light with a core')
    const [dx, dy, dw, dh] = glows[0].a
    assert.ok(Math.abs(dx + dw / 2 - (ball.x - 10)) <= 2 && Math.abs(dy + dh / 2 - (ball.y - 6)) <= 2, 'centred on the light')
    assert.ok(dw < ball.r, 'smaller than the light\'s reach')
    assert.ok(glows[0].alpha <= 1)
  })

  it('a glow stays on its light’s art pixel, the one the lightmap lights it from, wherever the camera is', () => {
    // a light off the even pixels: its art pixel is (89, 72), its middle world px (179, 145)
    const ball = lightAt(5.5, 4.5, 3.8, 1.2, { core: true, x: 179, y: 145 })
    for (const cam of [0, 1, 1.5]) {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ lights: [ball] })), viewOf(400, 300, cam, cam))
      const glow = ctx.ops.find(o => o.name === 'drawImage' && o.gco === 'lighter')
      const [dx, dy, dw, dh] = glow.a
      // the map is drawn at world + round(-cam) (the tile layer rounds so): the glow's middle, in world px
      const shift = Math.round(-cam)
      assert.deepEqual([dx + dw / 2 - shift, dy + dh / 2 - shift], [179, 145], `camera at ${cam}`)
      // and the lightmap puts the light's art pixel on the same screen pixel as the glow's middle pixel
      const blit = ctx.ops.find(o => o.name === 'drawImage' && o.gco === 'multiply')
      const [ux0, uy0, , , bdx, bdy] = blit.a
      const ox = Math.floor(cam / 2) * 2, bx = Math.floor((ball.x - ox) / 2), by = Math.floor((ball.y - ox) / 2)
      assert.deepEqual([bdx + (bx - ux0) * 2, bdy + (by - uy0) * 2], [dx + dw / 2 - 1, dy + dh / 2 - 1], `camera at ${cam}`)
    }
  })

  it('lights over the cap are glow stamps; the stats say what was drawn and how long it took', () => {
    const ctx = recordingCtx()
    let t = 100
    const layer = makeLightLayer(fakeCanvas, { now: () => (t += 1.5) })
    const lights = [2, 5, 8, 11, 14, 17].map(cx => lightAt(cx + 0.5, 4.5, 2, 0.8))
    layer.draw(ctx, stateOf(lookOf({ lights })), viewOf(640, 300))
    assert.equal(layer.stats.full, 4); assert.equal(layer.stats.plain, 2)
    assert.equal(layer.stats.mode, 'full')
    assert.equal(layer.stats.ms, 1.5)
    const stamps = ctx.ops.filter(o => o.name === 'drawImage' && o.gco === 'lighter')
    assert.equal(stamps.length, 2, 'one stamp for each light over the cap')
  })

  it('the buffers follow the view’s size', () => {
    // every small canvas draws into one recorder, so the puts are in order
    const shared = recordingCtx()
    let made = 0
    const layer = makeLightLayer(() => { made++; return { width: 0, height: 0, getContext: () => shared } })
    const state = stateOf(lookOf({ lights: [lightAt(5.5, 4.5, 3)] }), room(40, 30))
    layer.draw(recordingCtx(), state, viewOf(400, 300))
    const first = made
    assert.ok(first > 0)
    layer.draw(recordingCtx(), state, viewOf(400, 300, 1, 1))
    assert.equal(made, first, 'a camera a pixel on keeps the same buffers')
    layer.draw(recordingCtx(), state, viewOf(800, 600))
    assert.ok(made > first, 'a larger view makes new ones')
    const puts = shared.ops.filter(o => o.name === 'putImageData')
    const a = puts[0].img, b = puts.at(-1).img
    assert.ok(a.width >= 200 && a.width <= 202 && a.height >= 150 && a.height <= 152, `${a.width} × ${a.height}`)
    assert.ok(b.width >= 400 && b.width <= 402 && b.height >= 300 && b.height <= 302, `${b.width} × ${b.height}`)
  })

  it('the lightmap keeps to the tile grid and to the world’s art pixels as the camera moves', () => {
    // a light at world (301, 200): its art pixel is (150, 100); the strip is
    // world art pixels 190..209 of its row, out on its rim where the dither steps
    const ball = lightAt(0, 0, 3.8, 1.2, { x: 301, y: 200 })
    const strips = []
    for (const camX of [0, 1, 1.5, 2.5]) {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ lights: [ball] }), room(40, 30)), viewOf(1200, 600, camX, 0))
      const blit = ctx.ops.find(o => o.name === 'drawImage' && o.gco === 'multiply')
      const [ux0, , , , dx] = blit.a
      const ox = Math.floor(camX / 2) * 2
      // the tile layer puts the map at world + Math.round(-camX): the box's world corner is ox + ux0 * 2
      assert.equal(dx, Math.round(ox + ux0 * 2 - camX), `on the tile grid with the camera at x ${camX}`)
      const put = blit.img.ctx.ops.find(o => o.name === 'putImageData').img
      const strip = []
      for (let ax = 190; ax < 210; ax++) strip.push(put.data[(100 * put.width + ax - ox / 2) * 4])
      strips.push(strip)
    }
    assert.ok(new Set(strips[0]).size > 1, `the strip is on the dithered rim (${strips[0].join(' ')})`)
    for (let i = 1; i < strips.length; i++) assert.deepEqual(strips[i], strips[0])
  })
})

// ---- what is kept between frames, what is plain, the watchdog -------------

// A shadowMap that counts its calls: how many times a light was worked out,
// and of those how many were worked to be kept (with no bodies: they are laid
// over kept work each frame, while a light worked anew always has at least
// the hero's body in its way).
function countingShadowMap() {
  const spy = (light, solid, bodies, out) => { spy.calls++; if (!bodies.length) spy.kept++; return shadowMap(light, solid, bodies, out) }
  spy.calls = 0
  spy.kept = 0
  return spy
}
// A layer whose small canvases all draw into one recorder.
function sharedLayer(opts) {
  const shared = recordingCtx()
  const layer = makeLightLayer(() => ({ width: 0, height: 0, getContext: () => shared }), opts)
  return { layer, shared }
}
// What a draw put into the light buffers (the dirty-rect puts: a ready-made
// picture is put whole), copied, since the layer reuses its images.
function drawPuts({ layer, shared }, state, view = viewOf()) {
  const from = shared.ops.length
  layer.draw(recordingCtx(), state, view)
  return shared.ops.slice(from).filter(o => o.name === 'putImageData' && o.args.length === 6).map(o => o.img.data.slice())
}
// How many pixels of two RGBA buffers differ.
function pixelsApart(a, b) {
  let n = 0
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++
  return n
}
const campfireAt = (cx, cy, o = {}) => lightAt(cx, cy, 4.5, 1, { rgb: [255, 160, 60], still: true, id: `c${cx},${cy}`, ...o })
// The ready-made pictures drawn whole (drawImage with 4 numbers), by composite op.
const picturesOf = (ctx, gco) => ctx.ops.filter(o => o.name === 'drawImage' && o.gco === gco && o.a.length === 4)

describe('makeLightLayer: lights that stand still', () => {
  it('a still light is worked out once', () => {
    const spy = countingShadowMap()
    const sl = sharedLayer({ shadowMap: spy })
    const state = stateOf(lookOf({ lights: [campfireAt(6.5, 5.5)] }))
    const first = drawPuts(sl, state), second = drawPuts(sl, state)
    assert.equal(spy.calls, 1)
    assert.equal(second.length, 2, 'it is still laid on: multiply and color-dodge')
    assert.equal(pixelsApart(first[0], second[0]), 0, 'the same light both frames')
  })

  it('a still light’s box is worked out again when a wall goes', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const map = room(20, 15, [[8, 5]])
    const state = stateOf(lookOf({ lights: [campfireAt(6.5, 5.5)] }), map)
    layer.draw(recordingCtx(), state, viewOf())
    map[5][8].tile = TILE.FLOOR; markTileDirty(map, 8, 5)
    layer.draw(recordingCtx(), state, viewOf())
    assert.equal(spy.calls, 2)
  })

  it('a kept box is not used on another map', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const mapA = room(20, 15), mapB = room(20, 15)
    const draw = (map, lights) => layer.draw(recordingCtx(), stateOf(lookOf({ lights }), map), viewOf())
    draw(mapA, [campfireAt(4.5, 4.5), campfireAt(9.5, 6.5)]); draw(mapA, [campfireAt(4.5, 4.5), campfireAt(9.5, 6.5)])
    assert.equal(spy.calls, 2)
    draw(mapB, [campfireAt(4.5, 4.5)])
    assert.equal(spy.calls, 3, 'the same id and place on another map is worked anew')
    draw(mapA, [campfireAt(9.5, 6.5)])
    assert.equal(spy.calls, 4, 'the first map’s boxes went when the second map was seen, one the second never had too')
  })

  it('a kept box lights as the light worked anew does, at the strength of the moment, and a body’s shadow follows the body', () => {
    const monster = { type: 'monster', x: 8, y: 5, px: 8.5 * S, py: 5.5 * S }
    const map = room(20, 15)
    const stateWith = light => ({ ...stateOf(lookOf({ lights: [light] }), map), entities: [monster] })
    const spy = countingShadowMap()
    const keeping = sharedLayer({ shadowMap: spy })
    drawPuts(keeping, stateWith(campfireAt(6.5, 5.5)))
    const kept = drawPuts(keeping, stateWith(campfireAt(6.5, 5.5, { a: 0.6 })))
    const anew = drawPuts(sharedLayer(), stateWith(campfireAt(6.5, 5.5, { a: 0.6, still: false, id: null })))
    assert.equal(spy.calls, 1)
    // the same up to a float's last bit, which may tip a pixel over a step (the body's shadow alone is about 40)
    assert.ok(pixelsApart(kept[0], anew[0]) <= 2 && pixelsApart(kept[1], anew[1]) <= 2,
      `kept and anew differ at ${pixelsApart(kept[0], anew[0])} + ${pixelsApart(kept[1], anew[1])} pixels`)
    monster.y = 7; monster.py = 7.5 * S
    const moved = drawPuts(keeping, stateWith(campfireAt(6.5, 5.5, { a: 0.6 })))
    const movedAnew = drawPuts(sharedLayer(), stateWith(campfireAt(6.5, 5.5, { a: 0.6, still: false, id: null })))
    assert.equal(spy.calls, 1, 'a body that moves does not rework the box')
    assert.ok(pixelsApart(moved[0], kept[0]) > 50, `the shadow moved (${pixelsApart(moved[0], kept[0])} pixels)`)
    assert.ok(pixelsApart(moved[0], movedAnew[0]) <= 2, `and lies where it does worked anew (${pixelsApart(moved[0], movedAnew[0])} apart)`)
  })

  // The hero's light drawn at a clock the test moves (ms), `ms` apart.
  function heroFrames(spy) {
    let t = 1000
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy, now: () => t })
    const state = stateOf(null)
    const hero = state.player
    const frame = (ms = 20) => {
      state.light = lookOf({ lights: [lightAt(hero.px / S, (hero.py - 4) / S, 3.2, 0.5, { carrier: hero, rgb: [255, 205, 150] })] })
      layer.draw(recordingCtx(), state, viewOf())
      t += ms
    }
    return { hero, frame }
  }

  it('the hero’s light is kept once he has stood 0.1 s, and worked anew while he walks', () => {
    const spy = countingShadowMap()
    const { hero, frame } = heroFrames(spy)
    for (let i = 0; i < 5; i++) frame()
    assert.equal(spy.calls, 5, 'standing under 0.1 s: worked anew each frame')
    assert.equal(spy.kept, 0, 'and nothing kept')
    frame(); frame(); frame()
    assert.equal(spy.calls, 6, 'at 0.1 s it is worked once to keep, then kept')
    assert.equal(spy.kept, 1)
    hero.px += 0.5; frame()
    assert.equal(spy.calls, 6, 'half a pixel on is the same art pixel')
    for (let i = 0; i < 3; i++) { hero.px += 2; frame() }
    assert.equal(spy.calls, 9, 'walking: worked anew every frame')
    for (let i = 0; i < 8; i++) frame()
    assert.equal(spy.calls, 14, 'standing again (from the last step’s frame): anew for 0.1 s, then kept again')
    assert.equal(spy.kept, 2)
  })

  it('a hero who creeps a pixel a frame (a slowed walk, a 144 Hz screen) never has a box worked to be thrown away', () => {
    const spy = countingShadowMap()
    const { hero, frame } = heroFrames(spy)
    for (let i = 0; i < 40; i++) { hero.px += 1; frame(7) }
    assert.equal(spy.calls, 40)
    assert.equal(spy.kept, 0, 'his art pixel holds two frames at a time, never 0.1 s')
  })

  it(`at most LIGHT.keep (${LIGHT.keep}) boxes are kept, the one longest unused goes first`, () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const map = room(20, 15)
    const fire = i => campfireAt(1.5 + (i % 7) * 2.5, 1.5 + Math.floor(i / 7) * 2.2, { id: `c${i}` })
    const draw = i => layer.draw(recordingCtx(), stateOf(lookOf({ lights: [fire(i)] }), map), viewOf(640, 480))
    const K = LIGHT.keep
    for (let i = 0; i < K; i++) draw(i)
    assert.equal(spy.calls, K)
    draw(0)
    assert.equal(spy.calls, K, 'the oldest is used again')
    draw(K)
    assert.equal(spy.calls, K + 1, `the ${K + 1}th`)
    draw(0)
    assert.equal(spy.calls, K + 1, 'the oldest, used again, is still kept')
    draw(1)
    assert.equal(spy.calls, K + 2, `the second-oldest, unused the longest, went when the ${K + 1}th came`)
  })

  // 30 is the owner's screen of torches and stairs; 45 is more than the store keeps
  for (const n of [30, 45]) {
    it(`${n} still lights in view are held whole: from the third frame none is worked anew`, () => {
      const spy = countingShadowMap()
      const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
      const map = room(20, 15)
      const lights = Array.from({ length: n }, (_, i) => campfireAt(1.2 + (i % 9) * 2, 1.2 + Math.floor(i / 9) * 2.8, { id: `c${i}`, r: 2 * S }))
      const state = stateOf(lookOf({ lights }), map)
      const frame = () => { layer.draw(recordingCtx(), state, viewOf(640, 480)); return { full: layer.stats.full, plain: layer.stats.plain } }
      assert.deepEqual(frame(), { full: LIGHT.cap, plain: n - LIGHT.cap }, 'the first frame: the cap\'s worth worked, the rest owed')
      assert.deepEqual(frame(), { full: n, plain: 0 }, 'the second: the owed ones worked over the cap')
      assert.equal(spy.calls, n)
      for (let i = 0; i < 8; i++) assert.deepEqual(frame(), { full: n, plain: 0 })
      assert.equal(spy.calls, n, 'kept, every one: none was put out by another in its own frame')
    })
  }

  it('a box where no pixel passes daylight lays no colour-dodge; one that does lays it', () => {
    // a torch's colour at 0.2 over the dark (0.68 at most) never passes 1, even stepped
    // up a band by the dither; a burst does, and so does a campfire at its heart.
    const blits = light => {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ lights: [light] })), viewOf())
      return ctx.ops.filter(o => o.name === 'drawImage').map(o => o.gco)
    }
    assert.deepEqual(blits(lightAt(6.5, 5.5, 3.4, 0.2, { rgb: [255, 170, 90] })), ['multiply'], 'one blit: the dark')
    assert.deepEqual(blits(lightAt(6.5, 5.5, 6.2, 1.9, { rgb: [255, 205, 130] })), ['multiply', 'color-dodge'], 'a burst: two')
    assert.deepEqual(blits(campfireAt(6.5, 5.5)), ['multiply', 'color-dodge'], 'a campfire at its strength: two')
  })

  it('a still light whose reach changes is worked anew', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const map = room(20, 15)
    const draw = r => layer.draw(recordingCtx(), stateOf(lookOf({ lights: [campfireAt(6.5, 5.5, { r: r * S })] }), map), viewOf())
    draw(4.5); draw(4.5)
    assert.equal(spy.calls, 1)
    draw(4)
    assert.equal(spy.calls, 2)
  })

  it('a kept box lights a cell explored after it was kept, with no rework', () => {
    const spy = countingShadowMap()
    const sl = sharedLayer({ shadowMap: spy })
    const map = room(20, 15); map[5][8].explored = false
    const state = stateOf(lookOf({ lights: [campfireAt(6.5, 5.5)] }), map)
    const at = ((5 * ART + ART / 2) * 201 + 8 * ART + ART / 2) * 4   // the middle of cell (8, 5) in a buffer 201 pixels wide
    const before = drawPuts(sl, state)[0]
    assert.equal(before[at], Math.round(0.6 * 255 + 0.4 * 52), 'unexplored: the flat dark')   // 255 × (1 + (52 / 255 − 1) × 0.4)
    map[5][8].explored = true
    const after = drawPuts(sl, state)[0]
    assert.ok(after[at] > before[at] + 20, `lit once explored (${after[at]})`)
    assert.equal(spy.calls, 1)
  })
})

describe('makeLightLayer: the cap and the lights that stand still', () => {
  // A 1-wide corridor down row 4 of a 40 × 9 map, every cell seen, the hero
  // three cells west of where a fireball has just burst: the game's own blast
  // and zone (16 tiles down the corridor: three zone lights). The corridor's
  // wall torches are left out (the lab's switch): this is the fire and the cap.
  function corridorFire() {
    const map = Array.from({ length: 9 }, (_, y) => Array.from({ length: 40 }, () => ({ tile: y === 4 ? TILE.FLOOR : TILE.WALL, explored: true, visible: true })))
    const tiles = computeBlastTiles(map, 20, 4)
    const state = { level: 2, map, entities: [], projectiles: [], strikes: [],
      fireZones: [{ tiles, age: 0.05 }], shockwaves: [{ px: 20.5 * S, py: 4.5 * S, t: 0.05, dur: 0.35, light: 'burst' }],
      player: { x: 17, y: 4, px: 17.5 * S, py: 4.5 * S } }
    const spy = countingShadowMap()
    let t = 0
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy, now: () => t })
    const frame = () => {
      state.light = lightLook(state, { placeLights: false })
      layer.draw(recordingCtx(), state, viewOf(1280, 288))
      state.shockwaves = state.shockwaves.filter(w => (w.t += 1 / 60) < w.dur)
      for (const z of state.fireZones) z.age += 1 / 60
      t += 17
      return { full: layer.stats.full, plain: layer.stats.plain }
    }
    return { state, spy, frame }
  }

  it('a fireball burst in a corridor: by the second frame no light is plain', () => {
    const { state, spy, frame } = corridorFire()
    assert.equal(lightLook(state, { placeLights: false }).lights.filter(l => l.still).length, 3, 'three zone lights')
    assert.deepEqual(frame(), { full: 4, plain: 1 }, 'the first frame: the hero’s, the burst, two zone lights; the third waits a frame')
    assert.deepEqual(frame(), { full: 5, plain: 0 }, 'the second: the two kept spend no place, so the third is worked')
    assert.equal(spy.calls, 7, 'each zone light worked once; the hero’s and the burst each frame')
    for (let i = 0; i < 30; i++) assert.equal(frame().plain, 0)
    assert.equal(spy.kept, 4, 'kept lights survive: each zone light worked once to keep, and the hero’s once he had stood 0.1 s')
  })

  it('a second fireball while a fire burns: only lights that move are ever over the cap', () => {
    const { state, frame } = corridorFire()
    frame(); frame()
    state.shockwaves = []
    state.projectiles = [{ px: 12.5 * S, py: 4.5 * S, shape: 'bolt', color: '#f97316', explodes: true }]
    assert.deepEqual(frame(), { full: 5, plain: 0 }, 'the hero’s, the shot and the three kept')
    // five sparks more: seven lights move, three over the cap; the fire's three stay full
    for (let i = 0; i < 5; i++) state.projectiles.push({ px: (8.5 + i) * S, py: 4.5 * S, shape: 'spark', color: '#22d3ee' })
    assert.deepEqual(frame(), { full: 7, plain: 3 })
  })

  it('a still light the cap leaves out is worked the next frame, whatever the lights that move ask', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy, now: () => 0 })   // the hero never stands 0.1 s
    const state = stateOf(null)
    const moving = [lightAt(3.5, 3.4, 3.2, 0.5, { carrier: state.player }), ...[6, 9, 12].map(cx => lightAt(cx + 0.5, 4.5, 2, 0.8))]
    const frame = () => {
      state.light = lookOf({ lights: [...moving, campfireAt(14.5, 9.5)] })
      layer.draw(recordingCtx(), state, viewOf(640, 480))
      return { full: layer.stats.full, plain: layer.stats.plain }
    }
    assert.deepEqual(frame(), { full: 4, plain: 1 }, 'four that move fill the cap: the fire is plain this frame')
    assert.deepEqual(frame(), { full: 5, plain: 0 }, 'and worked the next, over the cap')
    assert.deepEqual(frame(), { full: 5, plain: 0 }, 'then kept')
    assert.equal(spy.kept, 1)
    assert.equal(spy.calls, 4 * 3 + 1)
  })

  it('in plain mode the lights that stand still stay full, kept ones taking no place', () => {
    const spy = countingShadowMap()
    const sl = sharedLayer({ shadowMap: spy })
    const state = stateOf(null)
    const fires = [2, 5, 8, 11, 14, 17].map(cx => campfireAt(cx + 0.5, 9.5))
    const moving = [lightAt(3.5, 3.4, 3.2, 0.5, { carrier: state.player }), lightAt(6.5, 4.5, 3.8, 1.2, { core: true })]
    state.light = lookOf({ mode: 'plain', lights: [...moving, ...fires] })
    sl.layer.draw(recordingCtx(), state, viewOf(640, 480))
    assert.deepEqual([sl.layer.stats.full, sl.layer.stats.plain], [4, 4], 'four fires worked, two wait; both lights that move are plain')
    sl.layer.draw(recordingCtx(), state, viewOf(640, 480))
    assert.deepEqual([sl.layer.stats.full, sl.layer.stats.plain], [6, 2], 'all six fires full: four kept, two worked')
    assert.equal(spy.calls, 6)
  })
})

describe('makeLightLayer: plain lights and the watchdog', () => {
  it('a light over the cap is a stamp and an opening, not a box', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    // 144 px apart, so the boxes (130 px across) do not join
    const lights = [80, 224, 368, 512, 656, 800].map(x => lightAt(x / S, 4.5, 2, 0.8))
    layer.draw(ctx, stateOf(lookOf({ lights }), room(32, 15)), viewOf(1000, 300))
    assert.equal(layer.stats.full, 4); assert.equal(layer.stats.plain, 2)
    const fillAt = ctx.ops.findIndex(o => o.name === 'fill')
    assert.equal(ctx.ops.slice(0, fillAt).filter(o => o.name === 'rect').length, 5, 'the view and four boxes: no box for a plain light')
    // the two furthest from the middle are plain: at x 80 and 800, each opened round its art pixel's middle
    const openings = picturesOf(ctx, 'color-dodge')
    assert.deepEqual(openings.map(o => [o.a[0] + o.a[2] / 2, o.a[1] + o.a[3] / 2]).sort((p, q) => p[0] - q[0]), [[81, 145], [801, 145]])
    for (const o of openings) assert.equal(o.alpha, 0.8, 'at the light’s strength')
    assert.ok(fillAt < ctx.ops.indexOf(openings[0]), 'after the dark')
    for (const o of openings) {
      const glow = ctx.ops.slice(ctx.ops.indexOf(o)).find(p => p.name === 'drawImage' && p.gco === 'lighter')
      assert.deepEqual(glow.a, o.a, 'each opening, then its light’s glow, on the same square')
    }
    // colour-dodge by l / (f + l) turns the flat dark f into f + l: at the heart a white light's l is 1
    const pic = openings[0].img.ctx.ops.find(o => o.name === 'putImageData').img, n = pic.width, mid = ((n * n - 1) / 2) * 4
    const flat = [52, 56, 104].map(c => 1 + (c / 255 - 1) * 0.4)
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(pic.data[mid + c] - 255 / (flat[c] + 1)) <= 1, `channel ${c}: ${pic.data[mid + c]}`)
    assert.equal(pic.data[mid + 3], 255)
    assert.equal(pic.data[3], 0, 'nothing outside the circle')
  })

  it('a plain light is laid once, its strength cut at daylight', () => {
    const drawn = a => {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ mode: 'plain', lights: [lightAt(6.5, 4.5, 3.8, a)] })), viewOf())
      return { openings: picturesOf(ctx, 'color-dodge'), glows: picturesOf(ctx, 'lighter') }
    }
    const strong = drawn(1.9)
    assert.equal(strong.openings.length, 1, 'one opening')
    assert.equal(strong.glows.length, 1, 'one reach glow')
    assert.equal(strong.openings[0].alpha, 1); assert.equal(strong.glows[0].alpha, 1)
    const weak = drawn(0.6)
    assert.equal(weak.openings.length, 1); assert.equal(weak.glows.length, 1)
    assert.equal(weak.openings[0].alpha, 0.6); assert.equal(weak.glows[0].alpha, 0.6)
  })

  it('by day a plain light is a stamp and no opening', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    const lights = [2, 5, 8, 11, 14, 17].map(cx => lightAt(cx + 0.5, 4.5, 2, 0.8))
    layer.draw(ctx, stateOf(lookOf({ dark: 0, ambient: [0, 0, 0], kind: 'open', lights })), viewOf(640, 300))
    assert.equal(picturesOf(ctx, 'color-dodge').length, 0)
    assert.equal(picturesOf(ctx, 'lighter').length, 2)
  })

  it('in plain mode nothing is worked per pixel for a moving light', () => {
    const spy = countingShadowMap()
    const sl = sharedLayer({ shadowMap: spy })
    const state = stateOf(null)
    const lights = [lightAt(6.5, 4.5, 3.8, 1.2, { core: true }), lightAt(3.5, 3.4, 3.2, 0.5, { carrier: state.player })]
    state.light = lookOf({ mode: 'plain', lights })
    const ctx = recordingCtx()
    const from = sl.shared.ops.length
    sl.layer.draw(ctx, state, viewOf())
    assert.equal(sl.shared.ops.slice(from).filter(o => o.name === 'putImageData' && o.args.length === 6).length, 0, 'no light buffer put')
    assert.equal(spy.calls, 0)
    assert.equal(sl.layer.stats.mode, 'plain'); assert.equal(sl.layer.stats.full, 0); assert.equal(sl.layer.stats.plain, 2)
    // two openings, the hero's light's among them (the fireball's, of strength 1.2, laid once, cut at daylight)
    assert.equal(new Set(picturesOf(ctx, 'color-dodge').map(o => o.a.join())).size, 2, 'the hero’s light is plain too')
    // a still light keeps its kept box
    state.light = lookOf({ mode: 'plain', lights: [...lights, campfireAt(12.5, 6.5)] })
    assert.equal(drawPuts(sl, state).length, 2, 'one box: multiply and color-dodge')
    assert.equal(spy.calls, 1)
    assert.equal(sl.layer.stats.full, 1); assert.equal(sl.layer.stats.plain, 2)
  })

  it('a slow pass falls back to plain by itself, and says so', () => {
    let t = 0
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { now: () => (t += 5), shadowMap: spy })   // each draw takes 5 ms, one every 10 ms
    const state = stateOf(lookOf({ lights: [lightAt(6.5, 4.5, 3)] }))
    for (let i = 0; i < 150; i++) layer.draw(recordingCtx(), state, viewOf())
    assert.equal(layer.stats.mode, 'full', '1.5 s in')
    for (let i = 0; i < 60; i++) layer.draw(recordingCtx(), state, viewOf())
    assert.equal(layer.stats.mode, 'plain', '2.1 s in')
    const calls = spy.calls
    layer.draw(recordingCtx(), state, viewOf())
    assert.equal(spy.calls, calls, 'the moving light is no longer worked out')
    assert.equal(layer.stats.plain, 1)
  })

  // A recording context that also records save and restore, to see what a clip is held in.
  function nestingCtx() {
    const ctx = recordingCtx(), save = ctx.save, restore = ctx.restore
    ctx.save = () => { ctx.ops.push({ name: 'save' }); save() }
    ctx.restore = () => { ctx.ops.push({ name: 'restore' }); restore() }
    return ctx
  }

  it('a plain light’s opening and glow fall only on explored cells', () => {
    // a plain light at cell (5, 4), reaching 2 tiles; the cell east of it, (6, 4), never explored
    const map = room(20, 15); map[4][6].explored = false
    const ctx = nestingCtx()
    makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ mode: 'plain', lights: [lightAt(5.5, 4.5, 2, 0.8)] }), map), viewOf())
    const clipAt = ctx.ops.findIndex(o => o.name === 'clip')
    assert.ok(clipAt >= 0, 'a clip')
    const pathAt = ctx.ops.slice(0, clipAt).map(o => o.name).lastIndexOf('beginPath')
    const rects = ctx.ops.slice(pathAt, clipAt).filter(o => o.name === 'rect').map(o => o.args)
    // its reach (and the pictures' few px more) covers cells 3..7 of rows 2..6: the runs of explored cells there
    const runs = []
    for (let row = 2; row <= 6; row++) {
      if (row === 4) runs.push([3 * S, 4 * S, 3 * S, S], [7 * S, 4 * S, S, S])
      else runs.push([3 * S, row * S, 5 * S, S])
    }
    assert.deepEqual(rects, runs)
    assert.ok(!rects.some(([x, y, w, h]) => x < 7 * S && x + w > 6 * S && y < 5 * S && y + h > 4 * S), 'no rect over the unexplored cell')
    // the opening and the glow are drawn inside the clip, which is undone after them
    const saveAt = ctx.ops.slice(0, pathAt).map(o => o.name).lastIndexOf('save')
    const restoreAt = ctx.ops.findIndex((o, i) => i > clipAt && o.name === 'restore')
    assert.ok(saveAt >= 0 && restoreAt > clipAt)
    const inside = { ops: ctx.ops.slice(clipAt, restoreAt) }
    assert.equal(picturesOf(inside, 'color-dodge').length, 1, 'the opening')
    assert.equal(picturesOf(inside, 'lighter').length, 1, 'the glow')
    assert.equal(picturesOf(ctx, 'color-dodge').length + picturesOf(ctx, 'lighter').length, 2, 'and none outside it')
    let depth = 0
    for (const o of ctx.ops) { if (o.name === 'save') depth++; if (o.name === 'restore') depth--; assert.ok(depth >= 0) }
    assert.equal(depth, 0, 'every save restored')
    assert.equal(ctx.globalCompositeOperation, 'source-over'); assert.equal(ctx.globalAlpha, 1)
    // with every cell under it explored there is nothing to clip
    const open = recordingCtx()
    makeLightLayer(fakeCanvas).draw(open, stateOf(lookOf({ mode: 'plain', lights: [lightAt(5.5, 4.5, 2, 0.8)] })), viewOf())
    assert.equal(open.ops.filter(o => o.name === 'clip').length, 0)
    assert.equal(picturesOf(open, 'color-dodge').length, 1)
  })

  it('a plain light wholly over unexplored cells draws no opening and no glow, but a shot’s small core still shows', () => {
    const map = room(20, 15)
    for (let y = 0; y < 15; y++) for (let x = 0; x < 9; x++) map[y][x].explored = false
    const ctx = recordingCtx()
    makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ mode: 'plain', lights: [lightAt(5.5, 4.5, 2, 0.8)] }), map), viewOf())
    assert.equal(picturesOf(ctx, 'color-dodge').length, 0)
    assert.equal(picturesOf(ctx, 'lighter').length, 0)
    const shot = recordingCtx()
    makeLightLayer(fakeCanvas).draw(shot, stateOf(lookOf({ mode: 'plain', lights: [lightAt(5.5, 4.5, 2, 0.8, { core: true })] }), map), viewOf())
    assert.equal(picturesOf(shot, 'color-dodge').length, 0)
    const glows = picturesOf(shot, 'lighter')
    assert.equal(glows.length, 1, 'the core alone')
    assert.ok(glows[0].a[2] < 2 * S, 'small: the core, not the reach')
  })
})

// ---- fractional pixel ratios --------------------------------------------

describe('makeLightLayer: at a fractional pixel ratio', () => {
  // A kept light 3 tiles round in the open, and a plain light whose reach has
  // an unexplored cell in it (so a sight clip is made), in a 401 × 301 view
  // with the camera at (1, 1): the box's edges and the cells' fall on odd CSS
  // px, which at 1.5 (or 1.25) are not whole device pixels, and so is the
  // view's own right and bottom edge.
  const seamState = () => {
    const map = room(20, 15); map[4][11].explored = false
    return stateOf(lookOf({ mode: 'plain', lights: [campfireAt(5.5, 4.5, { r: 3 * S }), lightAt(10.5, 4.5, 2, 0.8)] }), map)
  }
  const seamView = dpr => ({ ...viewOf(401, 301, 1, 1), ...(dpr === undefined ? {} : { dpr }) })
  const whole = (v, dpr) => Math.abs(v * dpr - Math.round(v * dpr)) < 1e-9

  it('the fill’s holes, the blits and the sight clip all sit on whole device pixels, and a hole is its box’s blit', () => {
    for (const dpr of [1.5, 1.25]) {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, seamState(), seamView(dpr))
      const fillAt = ctx.ops.findIndex(o => o.name === 'fill')
      const holes = ctx.ops.slice(0, fillAt).filter(o => o.name === 'rect').map(o => o.args)
      const clipAt = ctx.ops.findIndex(o => o.name === 'clip')
      const clip = ctx.ops.slice(fillAt, clipAt).filter(o => o.name === 'rect').map(o => o.args)
      const blits = ctx.ops.filter(o => o.name === 'drawImage' && o.a.length === 8).map(o => ({ gco: o.gco, rect: o.a.slice(4) }))
      assert.equal(holes.length, 2, `${dpr}: the view and the kept light's box`)
      assert.ok(clip.length > 0, `${dpr}: a sight clip`)
      assert.deepEqual(blits.map(b => b.gco), ['multiply', 'color-dodge'])
      for (const [x, y, w, h] of [...holes, ...clip, ...blits.map(b => b.rect)]) {
        for (const e of [x, y, x + w, y + h]) assert.ok(whole(e, dpr), `${dpr}: an edge at ${e} CSS px is ${e * dpr} device px`)
      }
      assert.deepEqual(holes[0].slice(2).map(v => Math.round(v * dpr)), [Math.round(401 * dpr), Math.round(301 * dpr)],
        `${dpr}: the dark reaches the buffer's last device pixel`)
      assert.deepEqual(holes[1], blits[0].rect, `${dpr}: the hole is the blit's rect`)
      assert.deepEqual(blits[1].rect, blits[0].rect, `${dpr}: multiply and color-dodge on the same rect`)
    }
  })

  it('at ratio 1 and 2 it draws what it draws with no ratio given', () => {
    const plainOps = ctx => ctx.ops.map(o => JSON.stringify([o.name, o.gco ?? null, o.alpha ?? null, o.args ?? o.a ?? null]))
    const none = recordingCtx()
    makeLightLayer(fakeCanvas).draw(none, seamState(), seamView())
    for (const dpr of [1, 2]) {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, seamState(), seamView(dpr))
      assert.deepEqual(plainOps(ctx), plainOps(none), `at ${dpr}`)
    }
  })
})

// ---- what the dressing hangs and lays (systems/torches.js, lit by systems/light.js lightsOf) ----

describe('a light-giver of the dressing', () => {
  const stateOn = map => ({ level: 2, map, entities: [], projectiles: [], fireZones: [], shockwaves: [], strikes: [], player: { x: 1, y: 1, px: 48, py: 48 } })

  it('a torch hung on a face lights the floor south of it and the face, not the cell north of the wall', () => {
    // a 120 × 12 floor with a wall across row 5, every cell seen, a torch hung on it at column 40
    const W = 120, map = room(W, 12)
    for (let x = 0; x < W; x++) map[5][x].tile = TILE.WALL
    map[5][40].overlay = 'in_torch'
    const look = lightLook(stateOn(map))
    assert.deepEqual(look.fixtures.map(f => [f.name, f.x, f.y]), [['in_torch', 40, 5]])
    const light = look.lights.find(l => l.id === 't40,5')
    const flat = Math.round(0.4 * 255)
    const { mulData } = shade(map, [light], [0.4, 0.4, 0.6], { bufCells: [W, 12] })
    assert.ok(red(mulData, cellCentre(40, 7, W)) > flat + 40, `two cells south: ${red(mulData, cellCentre(40, 7, W))}`)
    assert.ok(cellSum(mulData, 40, 5, W) > 16 * 16 * flat * 1.5, 'its face is lit')
    assert.equal(cellSum(mulData, 40, 4, W), 16 * 16 * flat, 'the cell north of the wall is the flat dark')
  })

  it('a crystal lying on the floor lights the floor round it, its own cell too', () => {
    const map = room(12, 12)
    map[6][6].overlay = 'dg_cave_crystal_0'
    const light = lightLook(stateOn(map)).lights.find(l => l.id === 'f6,6')
    assert.ok(light, 'lit')
    const flat = Math.round(0.4 * 255)
    const { mulData } = shade(map, [light], [0.4, 0.4, 0.4])
    for (const [x, y] of [[6, 6], [5, 6], [7, 6], [6, 5], [6, 7]]) {
      assert.ok(mulData[cellCentre(x, y) + 2] > flat + 20, `(${x}, ${y}) in blue: ${mulData[cellCentre(x, y) + 2]}`)
    }
    assert.equal(red(mulData, cellCentre(10, 6)), flat, 'out of its reach (2 cells) the flat dark')
  })
})

// ---- the back of a wall, walked behind (dungeon/dress.js `over`) ----

describe('a hero behind a wall (on its back, under its top)', () => {
  // On a dressed level of each kind, the hero's light where he would stand on a back (render/light.js
  // shadeBox, every cell seen): eight backs a level, and every back whose wall is thin enough for a room
  // in front of it to be in his reach (3.2 cells) and wide enough (three cells each way under him) that
  // no straight line from him reaches the room in front but through the wall.
  let inFront = 0
  for (const [depth, seed] of [[1, 11], [2, 23], [5, 3]]) {
    it(`lights nothing of the room in front through the wall, and the top over him no more than a wall lit from behind (depth ${depth})`, () => {
      const { map } = dressedLevel(depth, seed)
      for (const row of map) for (const c of row) { c.explored = true; c.visible = true }
      const W = map[0].length, H = map.length, flat = [0.4, 0.4, 0.4], f0 = 102
      const { r, rgb, a } = LIGHTS.hero
      let n = 0
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (!map[y][x].over) continue
        let fy = y + 1
        while (fy < H && map[fy][x].tile === TILE.WALL) fy++
        const tall = (cx, cy) => map[cy]?.[cx] && (map[cy][cx].tile === TILE.WALL || map[cy][cx].over)
        const thin = fy < H && fy - y <= 3 && !map[fy][x].over && [-3, -2, -1, 0, 1, 2, 3].every(d => tall(x + d, y + 1))
        if (n >= 8 && !thin) continue
        n++
        const x0 = Math.max(0, x - 4), y0 = Math.max(0, y - 4), cw = Math.min(W, x + 5) - x0, ch = Math.min(H, y + 6) - y0
        const sub = map.slice(y0, y0 + ch).map(row => row.slice(x0, x0 + cw))
        const light = { x: (x - x0 + 0.5) * S, y: (y - y0 + 0.5) * S - 4, r: r * S, rgb, a, still: false, core: false, carrier: {}, id: null }
        const { mulData } = shade(sub, [light], flat, { bufCells: [cw, ch] })
        const most = (cx, cy) => { let m = 0; for (let ay = (cy - y0) * ART; ay < (cy - y0 + 1) * ART; ay++) for (let ax = (cx - x0) * ART; ax < (cx - x0 + 1) * ART; ax++) m = Math.max(m, mulData[(ay * cw * ART + ax) * 4]); return m }
        // (a wall lit from behind takes LIGHT.faceBack of the light: stepped in bands of 0.2, one band at most)
        assert.ok(most(x, y) <= f0 + Math.ceil(LIGHT.band * 255), `depth ${depth}, back (${x}, ${y}): the top over him is ${most(x, y)} over ${f0}`)
        if (!thin) continue
        inFront++
        for (let ry = fy; ry < Math.min(H, y + 6); ry++) for (let rx = Math.max(0, x - 3); rx <= Math.min(W - 1, x + 3); rx++) {
          if (map[ry][rx].tile === TILE.WALL || map[ry][rx].over) continue
          assert.equal(most(rx, ry), f0, `depth ${depth}, back (${x}, ${y}): (${rx}, ${ry}) in front of the wall is lit`)
        }
      }
      assert.ok(n >= 8, `depth ${depth}: ${n} backs`)
    })
  }
  it('some of those had a room in front within his reach', () => assert.ok(inFront > 5, `${inFront}`))
})

// ---- fixed lights (a wall torch, a stair glow): baked per chunk of 16 × 16 cells ----

const torchAt = (cx, cy, o = {}) => lightAt(cx, cy, 3.4, 0.9, { rgb: [255, 170, 90], still: true, fixed: true, id: `t${cx},${cy}`, ...o })
const flatOf = look => look.ambient.map(c => 1 + (c / 255 - 1) * look.dark)
const multiplyBlits = ctx => ctx.ops.filter(o => o.name === 'drawImage' && o.gco === 'multiply')
// A chunk's picture is 256 × 256 art pixels (the views here are of other sizes, so the boxes' buffers are not)
const isChunk = blit => blit.img.width === 256 && blit.img.height === 256
// What a chunk's canvas was last given (the image its lit parts are put from)
const chunkPicture = blit => blit.img.ctx.ops.filter(o => o.name === 'putImageData').at(-1).img
// What a box's buffer was given this frame (a dirty-rect put)
const boxPicture = blit => blit.img.ctx.ops.filter(o => o.name === 'putImageData' && o.args.length === 6).at(-1).img
const overlap = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]))

describe('makeLightLayer: fixed lights are baked', () => {
  it('a screen of five fixed lights: once baked, a frame works nothing, shades nothing, and is one fill and one blit a chunk', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const lights = [8, 12, 16, 20, 24].map(x => torchAt(x + 0.5, 3.5))
    const state = stateOf(lookOf({ lights }), room(40, 15))
    const view = viewOf(640, 300, 200, 0)   // over chunks (0, 0) and (1, 0)
    layer.draw(recordingCtx(), state, view)
    assert.equal(layer.stats.baked, 2, 'both chunks baked in the first frame')
    assert.equal(spy.calls, 5, 'each light looked round once')
    const ctx = recordingCtx()
    layer.draw(ctx, state, view)
    assert.equal(spy.calls, 5, 'no shadow map')
    assert.equal(layer.stats.shaded, 0, 'no pixel shaded')
    assert.equal(layer.stats.baked, 0)
    assert.equal(layer.stats.fixed, 5); assert.equal(layer.stats.full, 0); assert.equal(layer.stats.plain, 0)
    assert.equal(layer.stats.chunks, 2, 'two chunks laid')
    assert.equal(ctx.ops.filter(o => o.name === 'fill').length, 1, 'one fill')
    const blits = ctx.ops.filter(o => o.name === 'drawImage')
    assert.equal(blits.length, 2, 'one blit a chunk')
    for (const b of blits) { assert.ok(isChunk(b)); assert.equal(b.gco, 'multiply'); assert.equal(b.smooth, false) }
    assert.equal(ctx.ops.some(o => o.name === 'putImageData'), false)
  })

  it('the baked picture is what the per-pixel path draws for the same lights standing still, with no bodies', () => {
    const map = room(16, 16)
    for (let x = 0; x < 16; x++) if (x !== 9) map[6][x].tile = TILE.WALL   // a wall with a gap, the torches below it
    map[11][3].tile = TILE.COLUMN; map[13][11].explored = false
    const lights = [torchAt(4.5, 7.1), torchAt(12.5, 7.1)]
    const look = lookOf({ lights })
    const ctx = recordingCtx()
    makeLightLayer(fakeCanvas).draw(ctx, stateOf(look, map), viewOf(520, 520))
    const blits = multiplyBlits(ctx).filter(isChunk), baked = chunkPicture(blits[0]).data
    const still = lights.map(l => ({ ...l, fixed: false }))
    // (light past daylight is cut in both: the multiply image holds at most 255)
    const old = shade(map, still, flatOf(look), { bufCells: [16, 16] }).mulData, dark = shade(map, [], flatOf(look), { bufCells: [16, 16] }).mulData
    // what the frame shows: the chunk's picture where it is laid (camera at 0: screen px = 2 × art px), the fill elsewhere
    const laid = new Uint8Array(256 * 256)
    for (const b of blits) { const [u, v, w, h] = b.a; for (let y = v; y < v + h; y++) for (let x = u; x < u + w; x++) laid[y * 256 + x] = 1 }
    let apart = 0, lit = 0, n = 0
    for (let i = 0; i < 256 * 256; i++) {
      const shown = laid[i] ? baked : dark, j = i * 4
      if (shown[j] !== old[j] || shown[j + 1] !== old[j + 1] || shown[j + 2] !== old[j + 2]) apart++
      if (laid[i]) { n++; if (baked[j] !== dark[j]) lit++ }
    }
    assert.equal(apart, 0)
    assert.ok(lit > 2000, `and it holds the light (${lit} of the ${n} pixels laid)`)
  })

  it('a chunk baked again for a cell explored adds nothing up again and shades only where its lights reach', () => {
    const map = room(40, 15)
    map[5][6].explored = false
    const layer = makeLightLayer(fakeCanvas)
    const state = stateOf(lookOf({ lights: [torchAt(5.5, 5.5)] }), map)
    layer.draw(recordingCtx(), state, viewOf())
    assert.equal(layer.stats.baked, 1)
    assert.equal(layer.stats.summed, 1, 'its light added up')
    assert.equal(layer.stats.shadedBake, 109 * 109, 'shaded over the box its light reaches, not the chunk')
    map[5][6].explored = true
    const ctx = recordingCtx()
    layer.draw(ctx, state, viewOf())
    assert.equal(layer.stats.baked, 1)
    assert.equal(layer.stats.summed, 0, 'nothing added up again')
    assert.equal(layer.stats.shadedBake, 109 * 109)
    const blit = multiplyBlits(ctx).find(isChunk), puts = blit.img.ctx.ops.filter(o => o.name === 'putImageData')
    assert.deepEqual(puts.at(-1).args, [0, 0, 34, 34, 109, 109], 'and only that part is put')
  })

  it('a moving light over a baked chunk: its box starts from the bake, and no area is laid twice or missed', () => {
    const whole = (v, dpr) => Math.abs(v * dpr - Math.round(v * dpr)) < 1e-9
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const map = room(40, 30)
      const torch = torchAt(6.5, 6.5), ball = lightAt(9.5, 6.5, 3, 0.8)
      const look = lookOf({ lights: [torch, ball] })
      // the hero far off, so no body stands in the moving light
      const state = { ...stateOf(look, map), player: { x: 30, y: 25, px: 30.5 * S, py: 25.5 * S } }
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, state, { ...viewOf(641, 401, 1, 1), dpr })
      const blits = multiplyBlits(ctx)
      const chunks = blits.filter(isChunk), boxes = blits.filter(b => !isChunk(b))
      assert.equal(boxes.length, 1, `${dpr}: one box`)
      assert.ok(chunks.length >= 3, `${dpr}: the chunk laid round the box (${chunks.length} pieces)`)
      const rects = blits.map(b => b.a.slice(4))
      for (const [x, y, w, h] of rects) for (const e of [x, y, x + w, y + h]) assert.ok(whole(e, dpr), `${dpr}: an edge at ${e} CSS px is ${e * dpr} device px`)
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        assert.equal(overlap(rects[i], rects[j]), 0, `${dpr}: ${rects[i]} and ${rects[j]} both lay their dark`)
      }
      // the fill's holes are those very rects, cut to the view: nothing laid twice, nothing missed
      const fillAt = ctx.ops.findIndex(o => o.name === 'fill')
      const holes = ctx.ops.slice(0, fillAt).filter(o => o.name === 'rect').map(o => o.args).slice(1)
      const right = Math.round(641 * dpr) / dpr, bottom = Math.round(401 * dpr) / dpr
      const cut = ([x, y, w, h]) => { const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(right, x + w), y1 = Math.min(bottom, y + h); return [x0, y0, x1 - x0, y1 - y0] }
      const key = r => r.map(v => v.toFixed(6)).join(' ')
      assert.deepEqual(holes.map(key).sort(), rects.map(cut).filter(r => r[2] > 0 && r[3] > 0).map(key).sort(), `${dpr}: the holes are the blits`)
      assert.equal(chunks.reduce((n, b) => n + overlap(b.a.slice(4), boxes[0].a.slice(4)), 0), 0)
      // the box's picture (buffer pixel = world art pixel, the camera being at 1): where both lights
      // reach, both, as the per-pixel path has them together; where the moving one does not, the bake
      const box = boxPicture(boxes[0]), [ux0, uy0, , , dx, dy, dw, dh] = boxes[0].a
      const bw = box.width, both = shade(map, [{ ...torch, fixed: false }, ball], flatOf(look), { bufCells: [40, 30] }).mulData
      const bake = chunkPicture(chunks[0]).data
      let apart = 0, n = 0
      for (let y = uy0; y < uy0 + boxes[0].a[3]; y++) for (let x = ux0; x < ux0 + boxes[0].a[2]; x++) {
        const i = (y * bw + x) * 4, j = (y * 640 + x) * 4
        n++; if (box.data[i] !== both[j] || box.data[i + 1] !== both[j + 1] || box.data[i + 2] !== both[j + 2]) apart++
      }
      assert.ok(apart <= 4, `${dpr}: the box holds both lights (${apart} of ${n} pixels apart, a float's last bit tipping a step)`)
      const corner = (uy0 * bw + ux0) * 4, inBake = (uy0 * 256 + ux0) * 4   // the moving light does not reach its box's corner
      assert.deepEqual([...box.data.slice(corner, corner + 3)], [...bake.slice(inBake, inBake + 3)], `${dpr}: the box's corner is the bake`)
      // (in blue: the torch's red is past daylight there, and cut)
      const mid = ((6 * 16 + 8) * bw + 8 * 16 + 8) * 4 + 2, midBake = ((6 * 16 + 8) * 256 + 8 * 16 + 8) * 4 + 2
      assert.ok(box.data[mid] > bake[midBake], `${dpr}: between the two, brighter than the bake (${box.data[mid]} against ${bake[midBake]})`)
      // what passes daylight: by the torch, out of the moving light's reach, the box lays on none (its
      // chunk cut the fixed light at daylight, and the box's edge must not show)
      const dodge = ctx.ops.find(o => o.name === 'drawImage' && o.gco === 'color-dodge')
      if (dodge) assert.deepEqual([...boxPicture(dodge).data.slice((100 * bw + 104) * 4, (100 * bw + 104) * 4 + 3)], [0, 0, 0], `${dpr}: no dodge from the torch alone`)
      assert.equal(box.data[(100 * bw + 104) * 4], 255, `${dpr}: where the torch alone is past daylight`)
      void dx; void dy; void dw; void dh
    }
  })

  it('a chunk is laid only where its lights reach; the rest of it is the fill’s', () => {
    // one torch in the open: it reaches 54 art pixels each way of its art pixel (88, 88), under its 108.8 px
    const ctx = recordingCtx()
    makeLightLayer(fakeCanvas).draw(ctx, stateOf(lookOf({ lights: [torchAt(5.5, 5.5)] }), room(20, 15)), viewOf())
    const blits = multiplyBlits(ctx)
    assert.equal(blits.length, 1)
    assert.deepEqual(blits[0].a, [34, 34, 109, 109, 68, 68, 218, 218])
    const fillAt = ctx.ops.findIndex(o => o.name === 'fill')
    assert.deepEqual(ctx.ops.slice(0, fillAt).filter(o => o.name === 'rect').map(o => o.args), [[0, 0, 400, 300], [68, 68, 218, 218]])
    // a torch on a wall: nothing north of the wall's cell is lit, so nothing there is laid
    const walled = room(20, 15)
    for (let x = 0; x < 20; x++) walled[4][x].tile = TILE.WALL
    const c2 = recordingCtx()
    makeLightLayer(fakeCanvas).draw(c2, stateOf(lookOf({ lights: [torchAt(5.5, 5.1)] }), walled), viewOf())
    const [ux, uy, uw, uh] = multiplyBlits(c2)[0].a
    assert.ok(uy >= 62 && uy <= 64, `from the wall cell's top, art pixel 64 (${uy})`)
    assert.deepEqual([ux, uw], [34, 109])
    assert.ok(uy + uh <= 81 + 55, 'down to its reach')
    // two torches whose boxes meet are laid as one rect round both; apart, as two
    const rects = lights => {
      const c = recordingCtx()
      makeLightLayer(fakeCanvas).draw(c, stateOf(lookOf({ lights }), room(40, 15)), viewOf(1000, 400))
      return multiplyBlits(c).map(b => b.a.slice(4))
    }
    assert.deepEqual(rects([torchAt(5.5, 5.5), torchAt(9.5, 6.5)]), [[68, 68, 346, 250]])
    assert.equal(rects([torchAt(5.5, 5.5), torchAt(12.5, 5.5)]).length, 2)
  })

  it('a cell explored re-bakes its chunk alone, with no shadow map; a wall changed re-bakes with one', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const map = room(40, 15)
    map[7][27].explored = false   // under the second torch's light
    const state = stateOf(lookOf({ lights: [torchAt(5.5, 5.5), torchAt(25.5, 5.5)] }), map)
    const view = viewOf(1000, 400)
    layer.draw(recordingCtx(), state, view)
    assert.equal(layer.stats.baked, 2); assert.equal(spy.calls, 2)
    layer.draw(recordingCtx(), state, view)
    assert.equal(layer.stats.baked, 0)
    map[7][27].explored = true
    const ctx = recordingCtx()
    layer.draw(ctx, state, view)
    assert.equal(layer.stats.baked, 1, 'one chunk')
    assert.equal(spy.calls, 2, 'no shadow map')
    // each chunk's canvas, by where its blit lies (the chunk is the blit's left edge over 512)
    const canvasAt = cx => multiplyBlits(ctx).find(b => isChunk(b) && Math.floor(b.a[4] / 512) === cx).img
    const puts = cx => canvasAt(cx).ctx.ops.filter(o => o.name === 'putImageData').length
    assert.equal(puts(1), 2, 'the chunk with the cell, baked again'); assert.equal(puts(0), 1, 'the other, not')
    // one torch, a wall put up in its reach
    const spy1 = countingShadowMap()
    const one = makeLightLayer(fakeCanvas, { shadowMap: spy1 })
    const map1 = room(20, 15), state1 = stateOf(lookOf({ lights: [torchAt(5.5, 5.5)] }), map1)
    one.draw(recordingCtx(), state1, viewOf())
    map1[5][8].tile = TILE.WALL; markTileDirty(map1, 8, 5)
    one.draw(recordingCtx(), state1, viewOf())
    assert.equal(one.stats.baked, 1); assert.equal(spy1.calls, 2, 'the light looked round again, once')
  })

  it(`more chunks to bake than LIGHT.bakeFrame (${LIGHT.bakeFrame}): that many a frame, nearest the view's middle first, the rest flat until their turn`, () => {
    const lights = []
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 3; cx++) lights.push(torchAt(cx * 16 + 8.5, cy * 16 + 8.5))
    const layer = makeLightLayer(fakeCanvas)
    const state = stateOf(lookOf({ lights }), room(48, 32))   // 3 × 2 chunks, a torch in the middle of each
    const baked = [], laid = [], first = []
    for (let f = 0; f < 5; f++) {
      const ctx = recordingCtx()
      layer.draw(ctx, state, viewOf(1536, 1024))
      baked.push(layer.stats.baked)
      const chunks = multiplyBlits(ctx).filter(isChunk)
      laid.push(chunks.length)
      if (f === 0) first.push(...chunks.map(b => `${Math.floor(b.a[4] / 512)},${Math.floor(b.a[5] / 512)}`))
    }
    assert.deepEqual(baked, [2, 2, 2, 0, 0])
    assert.deepEqual(laid, [2, 4, 6, 6, 6], 'a chunk waiting is the flat dark')
    assert.deepEqual(first.sort(), ['1,0', '1,1'], 'the two nearest the middle first')
    // every chunk to bake again (the dark changed): one waiting its turn is laid as it was baked, not
    // flat for a frame (or a torch's pool would flash out each time a cell near it was explored)
    state.light = lookOf({ lights, dark: 0.5 })
    const ctx = recordingCtx()
    layer.draw(ctx, state, viewOf(1536, 1024))
    assert.equal(layer.stats.baked, 2)
    assert.equal(multiplyBlits(ctx).filter(isChunk).length, 6)
  })

  it('a box over two baked chunks starts from both bakes: it holds every light as the per-pixel path has them together', () => {
    const map = room(40, 20)
    // two torches by the chunks' border (x 16), each reaching into both, and a light that moves across it
    const west = torchAt(14.5, 6.5), east = torchAt(17.5, 6.5), ball = lightAt(16, 8.5, 3, 0.8)
    const look = lookOf({ lights: [west, east, ball] })
    const state = { ...stateOf(look, map), player: { x: 35, y: 18, px: 35.5 * S, py: 18.5 * S } }
    const ctx = recordingCtx()
    makeLightLayer(fakeCanvas).draw(ctx, state, viewOf(1280, 640))
    const blits = multiplyBlits(ctx), boxes = blits.filter(b => !isChunk(b))
    assert.equal(boxes.length, 1)
    const [ux0, uy0, bw0, bh0] = boxes[0].a
    assert.ok(ux0 < 256 && ux0 + bw0 > 256, `the box (${ux0} to ${ux0 + bw0}) crosses the border at 256`)
    assert.deepEqual([...new Set(blits.filter(isChunk).map(b => Math.floor(b.a[4] / 512)))].sort(), [0, 1], 'both chunks laid round it')
    const box = boxPicture(boxes[0]), bw = box.width
    const all = shade(map, [{ ...west, fixed: false }, { ...east, fixed: false }, ball], flatOf(look), { bufCells: [40, 20] }).mulData
    let apart = 0, n = 0, west0 = 0, east0 = 0
    for (let y = uy0; y < uy0 + bh0; y++) for (let x = ux0; x < ux0 + bw0; x++) {
      const i = (y * bw + x) * 4, j = (y * 640 + x) * 4
      n++
      if (box.data[i] !== all[j] || box.data[i + 1] !== all[j + 1] || box.data[i + 2] !== all[j + 2]) { apart++; if (x < 256) west0++; else east0++ }
    }
    assert.ok(apart <= 4, `${apart} of ${n} pixels apart (${west0} west of the border, ${east0} east)`)
  })

  it('a cell explored where no light of its chunk reaches bakes nothing; one under their light bakes the chunk again', () => {
    // one torch at (5.5, 5.5): its light reaches art pixels 34 to 143 each way, cells 2 to 8
    const map = room(40, 15)
    map[12][14].explored = false; map[5][7].explored = false
    const layer = makeLightLayer(fakeCanvas)
    const state = stateOf(lookOf({ lights: [torchAt(5.5, 5.5)] }), map)
    const baked = () => { layer.draw(recordingCtx(), state, viewOf()); return layer.stats.baked }
    assert.equal(baked(), 1)
    map[12][14].explored = true
    assert.equal(baked(), 0, 'cell (14, 12): out of the light')
    map[5][7].explored = true
    assert.equal(baked(), 1, 'cell (7, 5): under it')
    assert.equal(baked(), 0)
  })

  it('a chunk under the box of a light that moves or of one that stands still is baked before the others waiting, however far off', () => {
    const lights = []
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 3; cx++) lights.push(torchAt(cx * 16 + 8.5, cy * 16 + 8.5))
    // a fireball in chunk (0, 0) and a campfire in chunk (2, 1): the two farthest from the view's middle
    const ball = lightAt(4.5, 4.5, 3, 0.8), fire = campfireAt(36.5, 20.5)
    const layer = makeLightLayer(fakeCanvas)
    const state = { ...stateOf(lookOf({ lights: [...lights, ball, fire] }), room(48, 32)), player: { x: 20, y: 28, px: 20.5 * S, py: 28.5 * S } }
    const ctx = recordingCtx()
    layer.draw(ctx, state, viewOf(1536, 1024))
    assert.equal(layer.stats.baked, LIGHT.bakeFrame)
    const laid = [...new Set(multiplyBlits(ctx).filter(isChunk).map(b => `${Math.floor(b.a[4] / 512)},${Math.floor(b.a[5] / 512)}`))].sort()
    assert.deepEqual(laid, ['0,0', '2,1'])
  })

  it(`at most LIGHT.bakeKeep (${LIGHT.bakeKeep}) chunks' bakes are kept: the one laid longest ago goes first, never one laid this frame`, () => {
    assert.equal(LIGHT.bakeKeep, 48)
    // a row of chunks, a torch in each, the view over one chunk at a time
    const n = LIGHT.bakeKeep + 2
    const lights = Array.from({ length: n }, (_, cx) => torchAt(cx * 16 + 8.5, 8.5))
    const layer = makeLightLayer(fakeCanvas)
    const state = stateOf(lookOf({ lights }), room(n * 16, 16))
    const over = cx => { layer.draw(recordingCtx(), state, viewOf(512, 512, cx * 512, 0)); return layer.stats.baked }
    for (let cx = 0; cx < n; cx++) assert.equal(over(cx), 1, `chunk ${cx} baked as the view comes to it`)
    assert.equal(over(2), 0, 'chunk 2 is still kept')
    assert.equal(over(0), 1, 'chunk 0, laid longest ago, was let go (and 1 with it)')
    assert.equal(over(3), 1, 'then chunk 3, chunk 2 having been laid since')
    assert.equal(over(2), 0)
    // more chunks in view than may be kept: all of them are held
    const keep = LIGHT.bakeKeep
    LIGHT.bakeKeep = 2
    try {
      const three = makeLightLayer(fakeCanvas), s3 = stateOf(lookOf({ lights: lights.slice(0, 3) }), room(48, 16))
      const draw3 = () => { three.draw(recordingCtx(), s3, viewOf(1536, 512)); return three.stats.baked }
      assert.deepEqual([draw3(), draw3(), draw3(), draw3()], [2, 1, 0, 0], 'three in view, all three kept')
    } finally { LIGHT.bakeKeep = keep }
  })

  it('a body by a torch throws no shadow from it, and still throws one from a light that moves', () => {
    const map = room(20, 15)
    const monster = { type: 'monster', x: 8, y: 5, px: 8.5 * S, py: 5.5 * S }
    const torch = torchAt(6.5, 5.5), ball = lightAt(6.5, 5.5, 3, 0.8)
    const drawn = (entities, lights) => {
      const ctx = recordingCtx()
      makeLightLayer(fakeCanvas).draw(ctx, { ...stateOf(lookOf({ lights }), map), entities }, viewOf(400, 300))
      return multiplyBlits(ctx)
    }
    const bakeOf = blits => chunkPicture(blits.find(isChunk)).data
    assert.equal(pixelsApart(bakeOf(drawn([monster], [torch])), bakeOf(drawn([], [torch]))), 0, 'the torch: no shadow')
    const boxOf = blits => boxPicture(blits.find(b => !isChunk(b))).data
    const shaded = pixelsApart(boxOf(drawn([monster], [torch, ball])), boxOf(drawn([], [torch, ball])))
    assert.ok(shaded > 30, `the moving light: a shadow behind the body (${shaded} pixels)`)
  })

  it('a new map drops every bake', () => {
    const spy = countingShadowMap()
    const layer = makeLightLayer(fakeCanvas, { shadowMap: spy })
    const lights = [torchAt(5.5, 5.5)], mapA = room(20, 15), mapB = room(20, 15)
    const draw = map => { layer.draw(recordingCtx(), stateOf(lookOf({ lights }), map), viewOf()); return layer.stats.baked }
    assert.equal(draw(mapA), 1)
    assert.equal(draw(mapA), 0)
    assert.equal(draw(mapB), 1, 'the new map baked')
    assert.equal(draw(mapA), 1, 'and the first map’s bake is gone')
    assert.equal(spy.calls, 3)
  })

  it('fixed lights take no part by day, and none in plain mode is drawn plain', () => {
    const ctx = recordingCtx()
    const layer = makeLightLayer(fakeCanvas)
    layer.draw(ctx, stateOf(lookOf({ dark: 0, ambient: [0, 0, 0], lights: [torchAt(5.5, 5.5)] })), viewOf())
    assert.equal(ctx.ops.length, 0, 'cut at daylight, a fixed light by day shows nothing')
    const plain = recordingCtx()
    layer.draw(plain, stateOf(lookOf({ mode: 'plain', lights: [torchAt(5.5, 5.5)] })), viewOf())
    assert.equal(layer.stats.plain, 0); assert.equal(layer.stats.fixed, 1)
    assert.equal(plain.ops.filter(o => o.name === 'drawImage' && o.gco !== 'multiply').length, 0)
  })
})
