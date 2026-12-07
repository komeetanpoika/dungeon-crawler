import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { makeTileLayer, makeDirectTileLayer, CHUNK } from '../renderer/render/tile-layer.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { TILE } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'
import { LOOKS } from '../renderer/data/scenery.js'

// Canvases that write down what is drawn on them (as test/tile-layer.test.js).
function recordingCtx() {
  const calls = []
  const base = {
    calls,
    drawImage: (img, ...a) => calls.push({ name: 'drawImage', img, a }),
    clearRect: (...a) => calls.push({ name: 'clearRect', a }),
    fillRect: () => {},
    imageSmoothingEnabled: false,
  }
  return new Proxy(base, { get(t, p, r) { if (p in t) return Reflect.get(t, p, r); return () => {} }, set(t, p, v) { t[p] = v; return true } })
}
function fakeCanvas() {
  const ctx = recordingCtx()
  return { width: 0, height: 0, ctx, getContext: () => ctx }
}
const S = 32, CS = CHUNK * S
const SPR = { floor: 'FLOOR', grass: 'GRASS', ow_tree_pine_top: 'TOP', ow_tree_pine_trunk: 'TRUNK' }
const PICS = { pine: { canvas: 'PINE', w: 16, h: 32, fx: 8, fy: 31 }, 'pine#flip': { canvas: 'PINE<', w: 16, h: 32, fx: 7, fy: 31 } }
// the title's wood with its pictures: every pine one stand-in canvas
const MENU_PICS = Object.fromEntries(LOOKS.menu.pictures.flatMap(n => [[n, { canvas: 'PINE', w: 16, h: 32, fx: 8, fy: 31 }], [`${n}#flip`, { canvas: 'PINE<', w: 16, h: 32, fx: 7, fy: 31 }]]))
// one pine exactly where the tiles stood: no chance in it, so a test can say where
const PLAIN = { cover: 'front', recipes: { ow_tree_pine_trunk: { items: [{ pics: ['pine'] }] }, ow_tree_pine_top: { partOf: 'ow_tree_pine_trunk' } } }

function land(w = 40, h = 40, explored = true) {
  const map = createMap(w, h)
  for (const row of map) for (const t of row) { t.tile = TILE.FLOOR; t.skin = 'grass'; t.explored = explored; t.visible = explored }
  return map
}
function pine(map, x, y) { map[y - 1][x].overlay = 'ow_tree_pine_top'; map[y][x].overlay = 'ow_tree_pine_trunk' }
// the images baked into the chunk blitted at screen (sx, sy), and how often it was baked
function chunkAt(ctx, sx, sy) {
  const blit = ctx.calls.filter(c => c.name === 'drawImage' && c.a[0] === sx && c.a[1] === sy).at(-1)
  assert.ok(blit, `no chunk blitted at ${sx},${sy}`)
  const calls = blit.img.ctx.calls
  const from = calls.map(c => c.name).lastIndexOf('clearRect')
  return { baked: calls.slice(from + 1).filter(c => c.name === 'drawImage'), bakes: calls.filter(c => c.name === 'clearRect').length }
}
const draw = (layer, map, camX = 0, camY = 0, W = CS, H = CS * 2) => { const ctx = recordingCtx(); layer.draw(ctx, map, SPR, S, camX, camY, W, H, 0.65); return ctx }
const imgs = baked => baked.map(c => c.img)
const pines = baked => baked.filter(c => c.img === 'PINE' || c.img === 'PINE<')

describe('the tile layer bakes scenery', () => {
  it('today bakes exactly what no scenery bakes', () => {
    const map = land(); pine(map, 3, 5)
    const plain = makeTileLayer(fakeCanvas), today = makeTileLayer(fakeCanvas)
    today.setScenery({ look: LOOKS.today, pictures: PICS })
    assert.equal(today.scenery, null)
    assert.deepEqual(chunkAt(draw(today, map), 0, 0).baked, chunkAt(draw(plain, map), 0, 0).baked)
  })

  it('a recipe cell is drawn bare and its scenery once, where the tiles stood', () => {
    const map = land(); pine(map, 3, 5)
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: PLAIN, pictures: PICS })
    const { baked } = chunkAt(draw(layer, map), 0, 0)
    assert.ok(!imgs(baked).includes('TOP') && !imgs(baked).includes('TRUNK'))
    assert.deepEqual(pines(baked).map(c => c.a), [[3 * S, 4 * S, S, 2 * S]])
    assert.equal(baked.filter(c => c.img === 'GRASS').length, CHUNK * CHUNK)
    // scenery after every cell
    assert.equal(imgs(baked).at(-1), 'PINE')
  })

  it('a crown that crosses a chunk border is in both bakes', () => {
    const map = land(); pine(map, 3, CHUNK)   // trunk in the first row of chunk (0,1), top in the last of (0,0)
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: PLAIN, pictures: PICS })
    const ctx = draw(layer, map)
    assert.deepEqual(pines(chunkAt(ctx, 0, 0).baked).map(c => c.a), [[3 * S, (CHUNK - 1) * S, S, 2 * S]])
    assert.deepEqual(pines(chunkAt(ctx, 0, CS).baked).map(c => c.a), [[3 * S, -S, S, 2 * S]])
  })

  it('felling a tree at a border takes its crown out of the next chunk too', () => {
    const map = land(); pine(map, 3, CHUNK)
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: PLAIN, pictures: PICS })
    draw(layer, map)
    map[CHUNK][3].overlay = null
    map[CHUNK - 1][3].overlay = null
    markTileDirty(map, 3, CHUNK)   // only the trunk's cell is named
    const ctx = draw(layer, map)
    for (const sy of [0, CS]) {
      const c = chunkAt(ctx, 0, sy)
      assert.equal(c.bakes, 2)
      assert.equal(pines(c.baked).length, 0)
    }
  })

  it('a tree first seen from the next chunk shows its crown there, and its top is not hidden before', () => {
    const map = land(); pine(map, 3, CHUNK)
    for (let y = CHUNK; y < 40; y++) for (const t of map[y]) { t.explored = false; t.visible = false }
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: PLAIN, pictures: PICS })
    const before = chunkAt(draw(layer, map), 0, 0)
    assert.equal(pines(before.baked).length, 0)
    assert.ok(imgs(before.baked).includes('TOP'), 'the top keeps its tile while its trunk is unseen')
    map[CHUNK][3].explored = true
    const after = chunkAt(draw(layer, map), 0, 0)
    assert.equal(after.bakes, 2)
    assert.equal(pines(after.baked).length, 1)
    assert.ok(!imgs(after.baked).includes('TOP'))
  })

  it('the floor of a wood waits until all the ground it lies on is seen; the tree stands at once', () => {
    // a floor two cells square under each pine, its middle on the pine's cell
    const FLOORED = { cover: 'front', recipes: { ow_tree_pine_trunk: { items: [{ pics: ['floor'], under: true }, { pics: ['pine'] }] }, ow_tree_pine_top: { partOf: 'ow_tree_pine_trunk' } } }
    const pics = { ...PICS, floor: { canvas: 'FLOORPATCH', w: 32, h: 32, fx: 16, fy: 23 }, 'floor#flip': { canvas: 'FLOORPATCH', w: 32, h: 32, fx: 15, fy: 23 } }
    const map = land(); pine(map, 5, 5)
    map[5][6].explored = false   // the cell east of the trunk: the floor reaches onto it
    for (const make of [() => makeTileLayer(fakeCanvas), makeDirectTileLayer]) {
      map[5][6].explored = false
      const layer = make()
      layer.setScenery({ look: FLOORED, pictures: pics })
      const drawn = ctx => (layer.rekey.length ? chunkAt(ctx, 0, 0).baked : ctx.calls.filter(c => c.name === 'drawImage'))
      const before = drawn(draw(layer, map))
      assert.ok(!imgs(before).includes('FLOORPATCH'), 'a floor over unseen ground')
      assert.equal(pines(before).length, 1)
      map[5][6].explored = true
      const after = drawn(draw(layer, map))
      assert.ok(imgs(after).includes('FLOORPATCH'))
      assert.ok(imgs(after).indexOf('FLOORPATCH') < imgs(after).indexOf('PINE'), 'the floor lies under the tree')
    }
  })

  it('a picture made to be cut does not wait: it is drawn at once, on the cells seen so far', () => {
    const FLOORED = { cover: 'front', recipes: { ow_tree_pine_trunk: { items: [{ pics: ['floor'], under: true }, { pics: ['pine'] }] }, ow_tree_pine_top: { partOf: 'ow_tree_pine_trunk' } } }
    const pics = { ...PICS, floor: { canvas: 'FLOORPATCH', w: 32, h: 32, fx: 16, fy: 23, cut: true }, 'floor#flip': { canvas: 'FLOORPATCH', w: 32, h: 32, fx: 15, fy: 23, cut: true } }
    for (const make of [() => makeTileLayer(fakeCanvas), makeDirectTileLayer]) {
      const map = land(); pine(map, 5, 5)
      map[5][6].explored = false
      const layer = make()
      layer.setScenery({ look: FLOORED, pictures: pics })
      const drawn = ctx => (layer.rekey.length ? chunkAt(ctx, 0, 0).baked : ctx.calls.filter(c => c.name === 'drawImage'))
      const before = drawn(draw(layer, map))
      assert.ok(imgs(before).includes('FLOORPATCH'), 'the cut floor is not drawn while a cell under it is unseen')
      assert.ok(imgs(before).indexOf('FLOORPATCH') < imgs(before).indexOf('PINE'))
    }
  })

  it('a re-centred window keeps its bakes and its trees', () => {
    // the same land twice: `east` holds `west`'s cells 80 columns on, as after the window moved a piece
    const west = land(48, 16), east = land(128, 16, false)
    for (let x = 2; x < 14; x += 2) pine(west, x, 9)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 48; x++) east[y][x + 80] = west[y][x]
    const pictures = MENU_PICS
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: LOOKS.menu, pictures, offX: 400, offY: 80, seed: 7 })
    const first = chunkAt(draw(layer, west, 0, 0, CS, CS), 0, 0)
    assert.ok(pines(first.baked).length >= 12)
    layer.rekey(west, east, 5, 0)
    layer.setScenery({ look: LOOKS.menu, pictures, offX: 320, offY: 80, seed: 7 })
    const moved = chunkAt(draw(layer, east, 5 * CS, 0, CS, CS), 0, 0)
    assert.equal(moved.bakes, 1, 'not baked again')
    const fresh = makeTileLayer(fakeCanvas)
    fresh.setScenery({ look: LOOKS.menu, pictures, offX: 320, offY: 80, seed: 7 })
    assert.deepEqual(chunkAt(draw(fresh, east, 5 * CS, 0, CS, CS), 0, 0).baked, first.baked)
  })

  it('a map with no world bakes, and scenery taken away bakes as before', () => {
    const map = land(); pine(map, 3, 5)
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: LOOKS.menu, pictures: MENU_PICS })
    assert.ok(pines(chunkAt(draw(layer, map), 0, 0).baked).length >= 2)
    layer.setScenery(null)
    const plain = chunkAt(draw(layer, map), 0, 0)
    assert.equal(pines(plain.baked).length, 0)
    assert.ok(imgs(plain.baked).includes('TOP') && imgs(plain.baked).includes('TRUNK'))
  })

  it('pictures that are not built leave the game as it was', () => {
    const map = land(); pine(map, 3, 5)
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: LOOKS.menu, pictures: {} })
    assert.equal(layer.scenery, null)
    assert.ok(imgs(chunkAt(draw(layer, map), 0, 0).baked).includes('TRUNK'))
  })

  it('ground seen for the first time is baked a chunk a frame, a changed cell at once', () => {
    const map = land(64, 16)
    for (const cx of [0, 1, 2]) { pine(map, cx * CHUNK + 8, 5); map[9][cx * CHUNK + 8].explored = false }
    const layer = makeTileLayer(fakeCanvas)
    layer.setScenery({ look: PLAIN, pictures: PICS })
    const W = 3 * CS, look = () => { const ctx = draw(layer, map, 0, 0, W, CS); return [0, 1, 2].map(cx => chunkAt(ctx, cx * CS, 0).bakes) }
    assert.deepEqual(look(), [1, 1, 1])   // first sight: every chunk needs its image
    for (const cx of [0, 1, 2]) map[9][cx * CHUNK + 8].explored = true
    const sum = bakes => bakes.reduce((a, b) => a + b, 0)
    assert.equal(sum(look()), 4, 'one chunk the first frame')
    assert.equal(sum(look()), 5)
    assert.deepEqual(look(), [2, 2, 2], 'all of them within three frames')
    assert.deepEqual(look(), [2, 2, 2])
    // more seen in two chunks and a tree felled in the third: the felled one is not kept waiting
    for (const cx of [0, 1]) map[10][cx * CHUNK + 8].explored = false
    look(); look(); look()
    const before = look()
    for (const cx of [0, 1]) map[10][cx * CHUNK + 8].explored = true
    map[5][2 * CHUNK + 8].overlay = null; map[4][2 * CHUNK + 8].overlay = null
    markTileDirty(map, 2 * CHUNK + 8, 5)   // (mid-chunk: what the change reaches stays in its own chunk)
    const after = look()
    assert.equal(after[2], before[2] + 1, 'the felled tree shows the same frame')
    assert.equal(sum(after), sum(before) + 2)
  })

  it('the direct layer draws the same pictures in the same places', () => {
    const map = land(); pine(map, 3, 5); pine(map, 20, 20)
    const direct = makeDirectTileLayer()
    direct.setScenery({ look: PLAIN, pictures: PICS })
    const ctx = recordingCtx()
    direct.draw(ctx, map, SPR, S, 64, 32, 640, 480, 0.65)
    const drawn = ctx.calls.filter(c => c.name === 'drawImage')
    assert.ok(!imgs(drawn).includes('TOP') && !imgs(drawn).includes('TRUNK'))
    assert.deepEqual(pines(drawn).map(c => c.a), [[3 * S - 64, 4 * S - 32, S, 2 * S]])
  })
})
