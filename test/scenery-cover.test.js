import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { coverItems } from '../renderer/scenery/draw.js'
import { itemsIn } from '../renderer/scenery/place.js'
import { Renderer } from '../renderer/render/canvas.js'
import { makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { TILE } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'

const PICS = { pine: { canvas: 'PINE', w: 16, h: 32, fx: 8, fy: 31 }, 'pine#flip': { canvas: 'PINE<', w: 16, h: 32, fx: 7, fy: 31 } }
const recipes = { ow_tree_pine_trunk: { items: [{ pics: ['pine'] }] }, ow_tree_pine_top: { partOf: 'ow_tree_pine_trunk' } }
const GHOST = { cover: 'ghost', recipes }, FRONT = { cover: 'front', recipes }

// someone in cell (x, y): their box and foot in art pixels, as Renderer.drawCover reckons them
const person = (x, y) => ({ box: { x0: x * 16 - 1, y0: y * 16 - 4, x1: x * 16 + 17, y1: y * 16 + 17 }, footY: y * 16 + 15 })
// a pine whose trunk is in cell (x, y)
const pineAt = (x, y) => ({ pic: 'pine', x: x * 16 + 8, y: y * 16 + 15, flip: false, under: false })

describe('who stands behind a crown', () => {
  it('a pine rooted south of someone, crown in their cell, covers them', () => {
    const p = person(5, 5)
    assert.equal(coverItems([pineAt(5, 6)], PICS, p.box, p.footY).length, 1)
  })
  it('a pine rooted in their own row or north of them does not', () => {
    const p = person(5, 5)
    assert.equal(coverItems([pineAt(6, 5), pineAt(5, 4), pineAt(5, 3)], PICS, p.box, p.footY).length, 0)
  })
  it('a pine two columns away does not', () => {
    const p = person(5, 5)
    assert.equal(coverItems([pineAt(7, 6), pineAt(3, 6)], PICS, p.box, p.footY).length, 0)
  })
  it('a rail at the south edge of their own cell stands in front of them, wherever in the cell they are', () => {
    const rail = { pic: 'pine', x: 5 * 16 + 8, y: 5 * 16 + 15, flip: false, under: false, rail: true }
    const p = person(5, 5)
    assert.equal(coverItems([rail], PICS, p.box, p.footY).length, 1, 'at the cell\'s bottom row')
    assert.equal(coverItems([rail], PICS, p.box, p.footY - 9).length, 1, 'in the middle of the cell')
    assert.equal(coverItems([{ ...rail, rail: false }], PICS, p.box, p.footY).length, 0, 'what is no rail, on their own row, does not')
    // a body is wider than what it may not walk into: their foot can pass the cell's edge by some pixels
    for (const past of [1, 3, 7]) assert.equal(coverItems([rail], PICS, p.box, p.footY + past).length, 1, `their foot ${past} px past the rail`)
    assert.equal(coverItems([rail], PICS, p.box, p.footY + 8).length, 0, 'someone whose middle is south of it is in front of it')
    const north = person(5, 6)
    assert.equal(coverItems([rail], PICS, north.box, north.footY).length, 0, 'nor a rail north of them')
  })
  it('what lies on the ground covers no one', () => {
    const p = person(5, 5)
    assert.equal(coverItems([{ ...pineAt(5, 6), under: true }], PICS, p.box, p.footY).length, 0)
  })
})

describe('Renderer.drawCover', () => {
  const S = 32
  function scene(look) {
    const map = createMap(20, 20)
    for (const row of map) for (const t of row) { t.tile = TILE.FLOOR; t.skin = 'grass'; t.explored = true; t.visible = true }
    map[5][5].overlay = 'ow_tree_pine_top'; map[6][5].overlay = 'ow_tree_pine_trunk'
    const calls = []
    const ctx = new Proxy({ calls, drawImage: (...a) => calls.push(['drawImage', ...a]), rect: (...a) => calls.push(['rect', ...a]) },
      { get(t, p, r) { if (p in t) return Reflect.get(t, p, r); return () => {} }, set(t, p, v) { calls.push(['set', p, v]); return true } })
    const tileLayer = makeDirectTileLayer()
    tileLayer.setScenery({ look, pictures: PICS })
    const renderer = new Renderer({ width: 640, height: 480, getContext: () => ctx }, { tileLayer, weatherLayer: null })
    renderer.camX = 0; renderer.camY = 0
    calls.length = 0
    return { map, ctx, calls, renderer }
  }
  // (standing in the top's own cell is not possible in play; it is where a crown is thickest)
  it('draws the crown over someone behind it, see-through and cut to their box', () => {
    const { map, ctx, calls, renderer } = scene(GHOST)
    assert.equal(renderer.drawCover(ctx, map, 5 * S + S / 2, 5 * S + S / 2), 1)
    assert.deepEqual(calls.find(c => c[0] === 'rect'), ['rect', 5 * S - 2, 5 * S - 8, S + 4, S + 10])
    assert.ok(calls.some(c => c[0] === 'set' && c[1] === 'globalAlpha' && c[2] > 0.3 && c[2] < 0.8))
    assert.deepEqual(calls.find(c => c[0] === 'drawImage'), ['drawImage', 'PINE', 5 * S, 5 * S, S, 2 * S])
  })
  it('draws nothing for someone in the open, in a look that puts people in front, or in a trip', () => {
    const open = scene(GHOST)
    assert.equal(open.renderer.drawCover(open.ctx, open.map, 12 * S + 16, 12 * S + 16), 0)
    const front = scene(FRONT)
    assert.equal(front.renderer.drawCover(front.ctx, front.map, 5 * S + 16, 5 * S + 16), 0)
    const trip = scene(GHOST)
    trip.renderer.coverOff = true
    assert.equal(trip.renderer.drawCover(trip.ctx, trip.map, 5 * S + 16, 5 * S + 16), 0)
    for (const s of [open, front, trip]) assert.equal(s.calls.filter(c => c[0] === 'drawImage').length, 0)
  })
  it('draws a rail over whoever walks its cell, solid (the user: no translucency behind a bridge\'s railing)', () => {
    const BAR = { bar: { canvas: 'BAR', w: 16, h: 16, fx: 8, fy: 15 } }
    const look = { cover: 'ghost', recipes, rails: near => (near(0, 0) === 'deck' ? [{ pics: ['bar'], dx: [0, 0], dy: [0, 0], rail: true }] : []) }
    const { map, ctx, calls, renderer } = scene(look)
    renderer.tileLayer.setScenery({ look, pictures: { ...PICS, ...BAR } })
    map[5][5].overlay = null; map[6][5].overlay = null; map[8][8].overlay = 'deck'
    calls.length = 0
    assert.equal(renderer.drawCover(ctx, map, 8 * S + S / 2, 8 * S + S / 2), 1)
    assert.deepEqual(calls.find(c => c[0] === 'drawImage'), ['drawImage', 'BAR', 8 * S, 8 * S, S, S])
    assert.equal(calls.filter(c => c[0] === 'set' && c[1] === 'globalAlpha').length, 0, 'not see-through')
    assert.deepEqual(calls.find(c => c[0] === 'rect'), ['rect', 8 * S - 2, 8 * S - 8, S + 4, S + 10], 'cut to their box')
    // and nobody is covered by the rail of the next cell
    calls.length = 0
    assert.equal(renderer.drawCover(ctx, map, 8 * S + S / 2, 9 * S + S / 2), 0)
  })
  it('a look with no rails lays nothing for the cover from the ground', () => {
    const { map } = scene(GHOST)
    const look = { cover: 'ghost', recipes: {}, ground: () => [{ pics: ['pine'] }] }
    assert.equal(itemsIn(look, Object.assign((x, y) => map[y]?.[x]?.overlay ?? null, { ground: () => 'grass' }), 3, 5, 8, 10, 0, 0, 0, null, false).length, 0)
  })
  it('itemsIn round the person finds the tree', () => {
    const { map } = scene(GHOST)
    assert.equal(itemsIn(GHOST, (x, y) => map[y]?.[x]?.overlay ?? null, 3, 5, 8, 10).length, 1)
  })
})
