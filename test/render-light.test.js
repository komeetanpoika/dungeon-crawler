import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { shadeBox, makeLightLayer } from '../renderer/render/light.js'
import { solidOf } from '../renderer/systems/light.js'
import { TILE } from '../renderer/systems/entities.js'
import { recordingCtx, fakeCanvas } from './helpers/recording-ctx.js'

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
function shade(map, lights, mul, { bufCells = [map[0].length, map.length], bodies = [] } = {}) {
  const w = bufCells[0] * ART, h = bufCells[1] * ART
  const mulData = new Uint8ClampedArray(w * h * 4), addData = new Uint8ClampedArray(w * h * 4)
  shadeBox({ ox: 0, oy: 0, w, h }, [0, 0, w, h], lights, solidOf(map, 'dungeon'), bodies, map, mul, mulData, addData)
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
})
