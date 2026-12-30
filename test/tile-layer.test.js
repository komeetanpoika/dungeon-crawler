import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { makeTileLayer, CHUNK, HUE_BUDGET } from '../renderer/render/tile-layer.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { TILE } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'

// A canvas stub whose ctx records drawImage / fillRect calls. Chunk canvases
// and the screen ctx share the shape so tests can tell bakes from blits.
function recordingCtx() {
  const calls = []
  let fillStyle = ''
  const base = {
    calls,
    drawImage: (img, ...a) => calls.push({ name: 'drawImage', img, a }),
    fillRect: (...a) => calls.push({ name: 'fillRect', a, fillStyle }),
    clearRect: (...a) => calls.push({ name: 'clearRect', a }),
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    get fillStyle() { return fillStyle }, set fillStyle(v) { fillStyle = v },
    imageSmoothingEnabled: false,
  }
  return new Proxy(base, {
    get(t, p, r) { if (p in t) return Reflect.get(t, p, r); return () => {} },
  })
}
let nextId = 0
function fakeCanvas() {
  const ctx = recordingCtx()
  return { id: nextId++, width: 0, height: 0, ctx, getContext: () => ctx }
}

const S = 32
const SPR = { floor: 'FLOOR', wall: 'WALL', stair: 'STAIR' }

// 40x20 floor map: three chunks wide, two tall.
function floorMap() {
  const map = createMap(40, 20)
  for (const row of map) for (const t of row) { t.tile = TILE.FLOOR; t.explored = false; t.visible = false }
  return map
}
function explore(map, x0, y0, x1, y1, visible = true) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { map[y][x].explored = true; map[y][x].visible = visible }
}
const blits = ctx => ctx.calls.filter(c => c.name === 'drawImage')
const fogs = ctx => ctx.calls.filter(c => c.name === 'fillRect')

describe('tile layer chunks', () => {
  it('bakes only explored tiles (plus stairs) and blits one image per visible chunk', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    map[10][20].tile = TILE.STAIR   // unexplored stair in chunk (1,0)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    // view 640x480 covers chunks x 0..1, y 0..0 (chunk = 512px)
    const b = blits(ctx)
    assert.equal(b.length, 2)
    assert.deepEqual(b.map(c => c.a.slice(0, 2)), [[0, 0], [CHUNK * S, 0]])
    const chunk00 = b[0].img, chunk10 = b[1].img
    assert.equal(blits(chunk00.ctx).length, 15)                // 5x3 explored floors
    assert.deepEqual(blits(chunk10.ctx).map(c => c.img), ['STAIR'])
    assert.deepEqual(blits(chunk10.ctx)[0].a.slice(0, 2), [4 * S, 10 * S])   // stair at map (20,10) is chunk-local (4,10)
  })

  it('does not rebake an unchanged chunk on the next frame', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    const chunk = blits(ctx)[0].img
    const before = chunk.ctx.calls.length
    layer.draw(ctx, map, SPR, S, 3, 7, 640, 480, 0.65)
    assert.equal(chunk.ctx.calls.length, before)
    assert.deepEqual(blits(ctx)[2].a.slice(0, 2), [-3, -7])   // same canvas, camera-shifted
    assert.equal(blits(ctx)[2].img, chunk)
  })

  it('rebakes a chunk when one of its tiles becomes explored', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    const chunk = blits(ctx)[0].img
    map[5][5].explored = true
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    assert.equal(blits(chunk.ctx).length, 15 + 16)   // first bake + rebake with one more tile
  })

  it('rebakes a chunk whose tile was marked dirty by a system', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 40, 20)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    const [c00, c10] = blits(ctx).map(c => c.img)
    map[2][2].tile = TILE.WALL
    markTileDirty(map, 2, 2)
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    assert.equal(blits(c00.ctx).length, 2 * CHUNK * CHUNK)     // rebaked
    assert.equal(blits(c00.ctx).filter(c => c.img === 'WALL').length, 1)
    assert.equal(blits(c10.ctx).length, CHUNK * CHUNK)         // untouched
  })

  it('drops every chunk when the map changes identity', () => {
    const layer = makeTileLayer(fakeCanvas)
    const a = floorMap(), b = floorMap()
    explore(a, 0, 0, 40, 20); explore(b, 0, 0, 40, 20)
    const ctx = recordingCtx()
    layer.draw(ctx, a, SPR, S, 0, 0, 640, 480, 0.65)
    const chunkA = blits(ctx)[0].img
    layer.draw(ctx, b, SPR, S, 0, 0, 640, 480, 0.65)
    assert.notEqual(blits(ctx)[2].img, chunkA)
    layer.draw(ctx, a, SPR, S, 0, 0, 640, 480, 0.65)
    assert.notEqual(blits(ctx)[4].img, chunkA)   // not held onto across maps
  })
})

describe('tile layer fog', () => {
  it('fogs explored-but-unseen tiles as one rect per horizontal run', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 10, 1, false)     // row 0: cols 0..9 explored, none visible
    map[0][4].visible = true             // breaks the run into 0..3 and 5..9
    map[0][7].tile = TILE.STAIR          // stairs are never fogged: 5..6 and 8..9
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    const f = fogs(ctx)
    assert.deepEqual(f.map(c => c.a), [[0, 0, 4 * S, S], [5 * S, 0, 2 * S, S], [8 * S, 0, 2 * S, S]])
    assert.ok(f.every(c => c.fillStyle === 'rgba(0,0,0,0.65)'))
  })

  it('draws no fog over unexplored or visible tiles', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 10, 2, true)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65)
    assert.equal(fogs(ctx).length, 0)
  })

  it('offsets fog rects by the camera like the tiles', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 3, 2, 6, 3, false)
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 10.4, 20.6, 640, 480, 0.65)
    assert.deepEqual(fogs(ctx)[0].a, [Math.round(3 * S - 10.4), Math.round(2 * S - 20.6), 3 * S, S])
  })
})

// ── The mushroom trip ──────────────────────────────────────────────────────
// A trip recolours the world itself. The baked chunks stay in their own
// colours — they outlive the trip — and a hue-rotated copy of each is blitted
// instead, rebuilt one chunk a frame so the software canvas never stalls. Each
// chunk carries its own offset, so the world shifts in patches rather than as
// one flat sheet.

const hueBuilds = layer => [...layer.chunks.values()].filter(c => c.hued).length

describe('tile layer under a trip', () => {
  const setup = () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 40, 20)
    return { layer, map }
  }

  it('blits the plain chunks when nobody is tripping', () => {
    const { layer, map } = setup()
    const ctx = recordingCtx()
    layer.draw(ctx, map, SPR, S, 0, 0, 640, 480, 0.65, 0)
    assert.equal(hueBuilds(layer), 0)
    for (const b of blits(ctx)) assert.ok([...layer.chunks.values()].some(c => c.canvas === b.img))
  })

  it('builds a recoloured copy and blits that instead', () => {
    const { layer, map } = setup()
    const ctx = recordingCtx()
    // A view wide enough to hold more chunks than one frame's budget.
    layer.draw(ctx, map, SPR, S, 0, 0, 1600, 1100, 0.65, 90)
    assert.equal(hueBuilds(layer), HUE_BUDGET, 'only a couple of chunks recoloured per frame')
    const hued = [...layer.chunks.values()].find(c => c.hued)
    assert.ok(blits(ctx).some(b => b.img === hued.hued), 'the recoloured copy is what reaches the screen')
    assert.ok(hued.hued.ctx.calls.some(c => c.name === 'drawImage' && c.img === hued.canvas),
      'recoloured from the bake, not from the tiles again')
  })

  it('recolours the rest over the following frames', () => {
    const { layer, map } = setup()
    for (let i = 0; i < 4; i++) layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    assert.equal(hueBuilds(layer), 2, 'both visible chunks recoloured, one per frame')
  })

  it('holds a copy steady until the hue has moved a step', () => {
    const { layer, map } = setup()
    for (let i = 0; i < 6; i++) layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    const before = [...layer.chunks.values()].map(c => c.hued?.ctx.calls.length)
    layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 92)
    assert.deepEqual([...layer.chunks.values()].map(c => c.hued?.ctx.calls.length), before, 'no rebuild for 2°')
  })

  it('turns the whole world as one, so no seam shows between chunks', () => {
    const { layer, map } = setup()
    for (let i = 0; i < 4; i++) layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    const steps = [...layer.chunks.values()].filter(c => c.hued).map(c => c.hueStep)
    assert.ok(steps.length > 1, 'more than one chunk in view')
    assert.equal(new Set(steps).size, 1, 'all at the same colour')
  })

  it('drops the recoloured copies when the trip ends', () => {
    const { layer, map } = setup()
    for (let i = 0; i < 4; i++) layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    assert.ok(hueBuilds(layer) > 0)
    layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 0)
    assert.equal(hueBuilds(layer), 0, 'the memory goes back with the colours')
  })

  it('re-bakes and re-colours a chunk whose tiles changed mid-trip', () => {
    const { layer, map } = setup()
    for (let i = 0; i < 4; i++) layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    const chunk = layer.chunks.get('0,0')
    const before = chunk.hued.ctx.calls.length
    markTileDirty(map, 2, 2)
    layer.draw(recordingCtx(), map, SPR, S, 0, 0, 640, 480, 0.65, 90)
    assert.ok(chunk.hued.ctx.calls.length > before, 'the felled tree shows in its new colour too')
  })
})

// ---- cells that are walked under (wilds/over.js) ---------------------------------
import { makeDirectTileLayer, MAX_CHUNKS } from '../renderer/render/tile-layer.js'
import { drawTile } from '../renderer/render/tiles.js'

const TOP = { ...SPR, grass: 'GRASS', roof: 'ROOF', masonry: 'MASONRY' }
// a floor map whose cell (x, y) is a roof's top row: grass under, roof over
function roofAt(map, x, y, extra = {}) {
  Object.assign(map[y][x], { tile: TILE.FLOOR, skin: 'grass', overlay: 'roof', over: true, ...extra })
  return map[y][x]
}
const imgs = ctx => blits(ctx).map(c => c.img)

describe('drawTile by part', () => {
  const cell = { tile: TILE.FLOOR, skin: 'grass', deco: 'masonry', overlay: 'roof', over: true }
  const draw = (c, part) => { const ctx = recordingCtx(); drawTile(ctx, c.tile, 0, 0, S, TOP, c, part); return imgs(ctx) }
  it('a cell walked under: its ground under, its art over, all of it by default', () => {
    assert.deepEqual(draw(cell, 'under'), ['GRASS'])
    assert.deepEqual(draw(cell, 'over'), ['MASONRY', 'ROOF'])
    assert.deepEqual(draw(cell), ['GRASS', 'MASONRY', 'ROOF'])
  })
  it('any other cell: whole under, nothing over', () => {
    const plain = { tile: TILE.WALL, skin: 'grass', overlay: 'roof' }
    assert.deepEqual(draw(plain, 'under'), ['GRASS', 'ROOF'])
    assert.deepEqual(draw(plain, 'over'), [])
    assert.deepEqual(draw({ tile: TILE.FLOOR }, 'over'), [])
  })
})

describe('tile layer tops', () => {
  const setup = () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    return { layer, map }
  }
  const frame = (layer, map, hue = 0) => {
    const ctx = recordingCtx(), over = recordingCtx()
    layer.draw(ctx, map, TOP, S, 0, 0, 640, 480, 0.65, hue)
    layer.drawOver(over, map, TOP, S, 0, 0, 640, 480, 0.65, hue)
    return { ctx, over }
  }

  it('bakes the art of a walked-under cell into a second image, drawn by drawOver', () => {
    const { layer, map } = setup()
    roofAt(map, 2, 1)
    const { ctx, over } = frame(layer, map)
    const chunk = layer.chunks.get('0,0')
    assert.ok(!imgs(chunk.ctx).includes('ROOF'), 'the roof is not in the ground')
    assert.equal(imgs(chunk.ctx).filter(i => i === 'GRASS').length, 1)
    assert.deepEqual(imgs(chunk.top.ctx), ['ROOF'])
    assert.deepEqual(blits(chunk.top.ctx)[0].a.slice(0, 2), [2 * S, 1 * S])
    assert.equal(blits(ctx).length, 2, 'draw blits the ground only')
    assert.deepEqual(imgs(over), [chunk.top.canvas])
    assert.deepEqual(blits(over)[0].a, [2 * S, S, S, S, 2 * S, S, S, S], 'only the strip that holds the roof')
  })

  it('blits a top as one strip per run of cells along a row, at the camera\'s offset', () => {
    const { layer, map } = setup()
    for (const [x, y] of [[1, 1], [2, 1], [3, 1], [1, 2], [4, 2]]) roofAt(map, x, y)
    layer.draw(recordingCtx(), map, TOP, S, 5, 7, 640, 480, 0.65)
    const over = recordingCtx()
    layer.drawOver(over, map, TOP, S, 5, 7, 640, 480, 0.65)
    assert.deepEqual(blits(over).map(b => b.a), [
      [S, S, 3 * S, S, S - 5, S - 7, 3 * S, S],
      [S, 2 * S, S, S, S - 5, 2 * S - 7, S, S],
      [4 * S, 2 * S, S, S, 4 * S - 5, 2 * S - 7, S, S],
    ])
  })

  it('keeps no second image for a chunk without one, and drawOver draws nothing', () => {
    const { layer, map } = setup()
    const { over } = frame(layer, map)
    assert.equal(layer.chunks.get('0,0').top, null)
    assert.equal(over.calls.length, 0)
  })

  it('leaves an unexplored one out of both', () => {
    const { layer, map } = setup()
    roofAt(map, 8, 8)
    frame(layer, map)
    assert.equal(layer.chunks.get('0,0').top, null)
  })

  it('fogs a walked-under cell once, after its top', () => {
    const { layer, map } = setup()
    roofAt(map, 2, 1, { visible: false })
    roofAt(map, 3, 1, { visible: false })
    map[1][0].visible = false
    const { ctx, over } = frame(layer, map)
    assert.deepEqual(fogs(ctx).map(c => c.a), [[0, S, S, S]], 'the ground pass fogs only the plain cell')
    assert.deepEqual(fogs(over).map(c => c.a), [[2 * S, S, 2 * S, S]])
    assert.ok(over.calls.findIndex(c => c.name === 'fillRect') > over.calls.findIndex(c => c.name === 'drawImage'), 'fog after the top')
    map[1][2].visible = map[1][3].visible = true
    assert.equal(fogs(frame(layer, map).over).length, 0)
  })

  it('rebakes the top when its cell is marked dirty, and drops it when the last one goes', () => {
    const { layer, map } = setup()
    const cell = roofAt(map, 2, 1)
    frame(layer, map)
    const top = layer.chunks.get('0,0').top
    cell.overlay = 'masonry'
    markTileDirty(map, 2, 1)
    frame(layer, map)
    assert.ok(layer.chunks.get('0,0').top === top, 'the same canvas')
    assert.equal(imgs(top.ctx).at(-1), 'MASONRY')
    delete cell.over
    markTileDirty(map, 2, 1)
    frame(layer, map)
    assert.equal(layer.chunks.get('0,0').top, null)
  })

  it('moves with its chunk when the window re-centres', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 40, 20)
    roofAt(map, 2, 1)
    frame(layer, map)
    const top = layer.chunks.get('0,0').top
    layer.rekey(map, map, 1, 0)
    assert.ok(layer.chunks.get('1,0').top === top)
  })

  it('counts a top as a canvas of the cache', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = createMap(CHUNK * 12, CHUNK * 12)
    for (const row of map) for (const t of row) { t.tile = TILE.FLOOR; t.explored = true; t.visible = true }
    for (let cy = 0; cy < 12; cy++) for (let cx = 0; cx < 12; cx++) roofAt(map, cx * CHUNK + 1, cy * CHUNK + 1)
    const CS = CHUNK * S
    for (let cy = 0; cy < 12; cy++) for (let cx = 0; cx < 11; cx++) {
      layer.draw(recordingCtx(), map, TOP, S, cx * CS, cy * CS, 640, 480, 0.65)
      assert.ok(layer.canvases() <= MAX_CHUNKS, `canvases held: ${layer.canvases()}`)
    }
    assert.ok(layer.chunks.size <= MAX_CHUNKS / 2)
  })

  it('turns colour in a trip in the same frame as its chunk\'s ground', () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 40, 20)
    roofAt(map, 2, 1)
    const chunk = layer.chunks.get.bind(layer.chunks)
    for (let i = 0; i < 5; i++) {
      frame(layer, map, 90)
      assert.equal(!!chunk('0,0').top.hued, !!chunk('0,0').hued, `frame ${i}: the roof is never two colours`)
      assert.ok([...layer.chunks.values()].filter(c => c.hued).length <= HUE_BUDGET * (i + 1), 'the ground keeps to its budget')
    }
    const c = chunk('0,0')
    assert.ok(c.top.hued && c.top.hueStep === c.hueStep)
    assert.deepEqual(imgs(frame(layer, map, 90).over), [c.top.hued])
    // the hue moves a step: the top keeps its old colour until the ground has the new one
    frame(layer, map, 120)
    assert.equal(c.top.hueStep, c.hueStep)
    frame(layer, map, 0)
    assert.equal(c.top.hued, null)
  })
})

describe('the direct tile layer', () => {
  it('draws a walked-under cell in the same two parts', () => {
    const layer = makeDirectTileLayer()
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    roofAt(map, 2, 1, { visible: false })
    const ctx = recordingCtx(), over = recordingCtx()
    layer.draw(ctx, map, TOP, S, 0, 0, 640, 480, 0.65)
    layer.drawOver(over, map, TOP, S, 0, 0, 640, 480, 0.65)
    assert.ok(!imgs(ctx).includes('ROOF') && imgs(ctx).includes('GRASS'))
    assert.equal(fogs(ctx).length, 0)
    assert.deepEqual(imgs(over), ['ROOF'])
    assert.deepEqual(fogs(over).map(c => c.a), [[2 * S, S, S, S]])
  })
})

// ---- a square of a big picture lying on a tile (`lies`, render/sheet.js) ----------
describe('what lies on a tile', () => {
  // one tree with a floor of its own under it, drawn as scenery
  const LOOK = { cover: 'front', recipes: { tree: { items: [{ pics: ['patch'], under: true }, { pics: ['crown'] }] } } }
  const picture = canvas => ({ canvas, w: 16, h: 16, fx: 8, fy: 15 })
  const PICS = { patch: picture('PATCH'), 'patch#flip': picture('PATCH'), crown: picture('CROWN'), 'crown#flip': picture('CROWN') }
  const LIES = { grass: 'GRASS', tree: 'TREE', square: 'SQUARE', arch: 'ARCH', stone: 'STONE' }
  const LAYERS = [['cached', () => makeTileLayer(fakeCanvas)], ['direct', makeDirectTileLayer]]
  // a 3 x 3 map of grass, all of it seen, and what was drawn of it under the people and over them
  function drawn(make, dress, look = null) {
    const map = createMap(3, 3)
    for (const row of map) for (const t of row) { t.tile = TILE.FLOOR; t.skin = 'grass'; t.explored = true; t.visible = true }
    dress(map)
    const layer = make()
    if (look) layer.setScenery({ look, pictures: PICS })
    const under = recordingCtx(), over = recordingCtx()
    layer.draw(under, map, LIES, S, 0, 0, 3 * S, 3 * S, 0.65)
    layer.drawOver(over, map, LIES, S, 0, 0, 3 * S, 3 * S, 0.65)
    const chunk = layer.chunks?.get('0,0')
    const of = ctx => imgs(ctx).filter(i => i !== 'GRASS')
    return chunk ? { under: of(chunk.ctx), over: chunk.top ? of(chunk.top.ctx) : [] } : { under: of(under), over: of(over) }
  }

  for (const [name, make] of LAYERS) {
    it(`covers its ground and the wood's floor on it, and nothing that stands (${name})`, () => {
      const dress = map => { map[1][1].overlay = 'tree'; map[1][1].lies = 'square'; map[1][2].overlay = 'stone' }
      assert.deepEqual(drawn(make, dress, LOOK).under, ['PATCH', 'SQUARE', 'STONE', 'CROWN'])
      const plain = map => { map[1][1].lies = 'square' }
      assert.deepEqual(drawn(make, plain).under, ['SQUARE'], 'without scenery: on the ground, once')
      assert.deepEqual(drawn(make, map => { plain(map); map[1][1].explored = false }).under, [], 'not on a tile nobody has seen')
    })

    it(`is in the layer under the people, the overlay in the one over them (${name})`, () => {
      const dress = map => { Object.assign(map[1][1], { lies: 'square', overlay: 'arch', over: true }) }
      for (const look of [null, LOOK]) assert.deepEqual(drawn(make, dress, look), { under: ['SQUARE'], over: ['ARCH'] })
    })

    it(`a square nobody has loaded is left out (${name})`, () => {
      assert.deepEqual(drawn(make, map => { map[1][1].lies = 'nowhere' }).under, [])
    })
  }
})

// ---- land guessed behind a dune (systems/entities.js computePlayerFOV) ----------
import { guessSkin, GUESS_SAND } from '../renderer/render/tiles.js'

describe('land guessed behind a dune', () => {
  const RIPPLE = 'ow_sand_ripple_2_0', DUNE = 'ow_dune_1022_0', SHADE = 'ow_sand_shade_2211_2_0'
  const D = {
    ...TOP, [RIPPLE]: 'RIPPLE', [DUNE]: 'DUNE', [SHADE]: 'SHADE', ow_road_sand_0: 'ROAD', ow_water_0: 'WATER',
    ow_tree_palm: 'PALM', ow_deco_scrub_0: 'SCRUB', [GUESS_SAND]: 'PLAIN',
  }
  // the explored corner of floorMap, plus cells only guessed at
  const setup = () => {
    const layer = makeTileLayer(fakeCanvas)
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    return { layer, map }
  }
  const guess = (map, x, y, cell) => Object.assign(map[y][x], { tile: TILE.FLOOR, guessed: true, ...cell })
  const frame = (layer, map) => {
    const ctx = recordingCtx(), over = recordingCtx()
    layer.draw(ctx, map, D, S, 0, 0, 640, 480, 0.65)
    layer.drawOver(over, map, D, S, 0, 0, 640, 480, 0.65)
    return { ctx, over }
  }
  // what the chunk's last bake drew besides the explored floors
  const baked = chunk => {
    const calls = chunk.ctx.calls, from = calls.findLastIndex(c => c.name === 'clearRect')
    return calls.slice(from + 1).filter(c => c.name === 'drawImage' && c.img !== 'FLOOR')
  }

  it('desert ground shows as it is, any other ground as plain sand', () => {
    for (const skin of [RIPPLE, DUNE, SHADE, 'ow_sand_slip_1', 'ow_sand_0', 'ow_hardpan_cracked_5_2', 'ow_hardpan_edge_3_0_1'])
      assert.equal(guessSkin({ skin }), skin)
    for (const skin of ['ow_road_sand_0', 'ow_path_sand_1', 'ow_water_0', 'ow_grass_1', 'ow_cobble_0', 'ow_outcrop_5', 'ow_sand_edge_1_0_2', undefined])
      assert.equal(guessSkin({ skin }), GUESS_SAND, `${skin}`)
  })

  it('bakes a guessed cell as its ground alone: no deco, no overlay', () => {
    const { layer, map } = setup()
    guess(map, 8, 8, { tile: TILE.WALL, skin: RIPPLE, deco: 'ow_deco_scrub_0', overlay: 'ow_tree_palm' })
    guess(map, 9, 8, { skin: DUNE })
    guess(map, 10, 8, { skin: SHADE })
    guess(map, 11, 8, { skin: 'ow_road_sand_0', deco: 'ow_deco_scrub_0' })
    guess(map, 12, 8, { tile: TILE.WALL, skin: 'ow_water_0' })
    frame(layer, map)
    const b = baked(layer.chunks.get('0,0'))
    assert.deepEqual(b.map(c => c.img), ['RIPPLE', 'DUNE', 'SHADE', 'PLAIN', 'PLAIN'])
    assert.deepEqual(b.map(c => c.a.slice(0, 2)), [8, 9, 10, 11, 12].map(x => [x * S, 8 * S]))
  })

  it('a chunk rebakes for one more guessed cell, and the fog covers it', () => {
    const { layer, map } = setup()
    guess(map, 8, 8, { skin: RIPPLE })
    frame(layer, map)
    const chunk = layer.chunks.get('0,0')
    const bakes = () => chunk.ctx.calls.filter(c => c.name === 'clearRect').length
    assert.equal(bakes(), 1)
    frame(layer, map)
    assert.equal(bakes(), 1, 'nothing new, no bake')
    guess(map, 9, 8, { skin: DUNE })
    const { ctx } = frame(layer, map)
    assert.equal(bakes(), 2)
    assert.deepEqual(baked(chunk).map(c => c.img), ['RIPPLE', 'DUNE'])
    assert.deepEqual(fogs(ctx).map(c => c.a), [[8 * S, 8 * S, 2 * S, S]], 'one run over both, at the fog of a cell out of sight')
    assert.ok(fogs(ctx).every(c => c.fillStyle === 'rgba(0,0,0,0.65)'))
  })

  it('once seen, the same chunk bakes the real art', () => {
    const { layer, map } = setup()
    const cell = guess(map, 8, 8, { tile: TILE.WALL, skin: 'ow_road_sand_0', overlay: 'ow_tree_palm' })
    frame(layer, map)
    const chunk = layer.chunks.get('0,0')
    cell.explored = cell.visible = true
    const { ctx } = frame(layer, map)
    assert.ok(layer.chunks.get('0,0') === chunk)
    assert.deepEqual(baked(chunk).map(c => c.img), ['ROAD', 'PALM'])
    assert.equal(fogs(ctx).length, 0)
    cell.visible = false   // out of sight again: remembered as it is, fogged as before
    assert.deepEqual(fogs(frame(layer, map).ctx).map(c => c.a), [[8 * S, 8 * S, S, S]])
    assert.deepEqual(baked(chunk).map(c => c.img), ['ROAD', 'PALM'])
  })

  it('a walked-under cell only guessed at is ground, fogged with the ground, with no top', () => {
    const { layer, map } = setup()
    roofAt(map, 8, 8, { skin: RIPPLE, guessed: true })
    const { ctx, over } = frame(layer, map)
    const chunk = layer.chunks.get('0,0')
    assert.deepEqual(baked(chunk).map(c => c.img), ['RIPPLE'])
    assert.equal(chunk.top, null)
    assert.deepEqual(fogs(ctx).map(c => c.a), [[8 * S, 8 * S, S, S]])
    assert.equal(over.calls.length, 0)
  })

  it('the direct layer draws it the same', () => {
    const layer = makeDirectTileLayer()
    const map = floorMap()
    guess(map, 8, 8, { tile: TILE.WALL, skin: 'ow_water_0', overlay: 'ow_tree_palm' })
    roofAt(map, 9, 8, { skin: DUNE, guessed: true })
    const ctx = recordingCtx(), over = recordingCtx()
    layer.draw(ctx, map, D, S, 0, 0, 640, 480, 0.65)
    layer.drawOver(over, map, D, S, 0, 0, 640, 480, 0.65)
    assert.deepEqual(imgs(ctx), ['PLAIN', 'DUNE'])
    assert.deepEqual(fogs(ctx).map(c => c.a), [[8 * S, 8 * S, 2 * S, S]])
    assert.equal(over.calls.length, 0)
  })
})

// ---- no sight fog where the light pass draws the dark (render/canvas.js) ----------
// A dark dungeon's own dark and the hero's light already say what is out of
// sight: the Renderer asks for no sight fog there (`sightFog` false), and a
// cell explored but out of sight is drawn as it is. Land only guessed at and
// the stairs are what they always were.

describe('tile layer: no sight fog', () => {
  // row 0 of the explored corner out of sight, a walked-under cell out of sight
  // at (2, 1), and a cell only guessed at, (8, 8)
  const setup = () => {
    const map = floorMap()
    explore(map, 0, 0, 5, 3)
    for (let x = 0; x < 5; x++) map[0][x].visible = false
    roofAt(map, 2, 1, { visible: false })
    Object.assign(map[8][8], { guessed: true })
    return map
  }
  const frame = (layer, map, ...sightFog) => {
    const ctx = recordingCtx(), over = recordingCtx()
    layer.draw(ctx, map, TOP, S, 0, 0, 640, 480, 0.65, 0, 1, ...sightFog)
    layer.drawOver(over, map, TOP, S, 0, 0, 640, 480, 0.65, 0, 1, null, ...sightFog)   // (null: no top seen through)
    return { ground: fogs(ctx).map(c => c.a), over: fogs(over).map(c => c.a) }
  }

  for (const [name, make] of [['the cached layer', () => makeTileLayer(fakeCanvas)], ['the direct layer', () => makeDirectTileLayer()]]) {
    it(`${name}: a cell out of sight gets no fog, one only guessed at still does`, () => {
      const got = frame(make(), setup(), false)
      assert.deepEqual(got.ground, [[8 * S, 8 * S, S, S]], 'only the guessed cell')
      assert.deepEqual(got.over, [], 'nor the walked-under cell out of sight')
    })

    it(`${name}: asked for sight fog, or not told, the fog is as it was`, () => {
      const today = { ground: [[0, 0, 5 * S, S], [8 * S, 8 * S, S, S]], over: [[2 * S, S, S, S]] }
      assert.deepEqual(frame(make(), setup()), today)
      assert.deepEqual(frame(make(), setup(), true), today)
    })
  }
})

// ---- ground in other colours (data/kaleva-tones.js) --------------------------------
describe('tile layer: a cell with a tone', () => {
  const spr = { floor: 'FLOOR', ow_dirt_0: 'EARTH', 'ow_dirt_0~p': 'PEAT', ow_grass_0: 'GRASS', roof: 'ROOF' }
  const setup = () => {
    const map = floorMap()
    explore(map, 0, 0, 4, 1)
    Object.assign(map[0][0], { skin: 'ow_dirt_0' })
    Object.assign(map[0][1], { skin: 'ow_dirt_0', tone: 'p' })
    Object.assign(map[0][2], { skin: 'ow_grass_0', tone: 'm' })                    // (no square of it: its plain tile)
    Object.assign(map[0][3], { skin: 'ow_dirt_0', tone: 'p', overlay: 'roof', over: true })
    return map
  }
  for (const [name, make] of [['the cached layer', () => makeTileLayer(fakeCanvas)], ['the direct layer', () => makeDirectTileLayer()]]) {
    it(`${name}: is drawn from its own square, and by its plain tile while there is none`, () => {
      const layer = make(), ctx = recordingCtx()
      layer.draw(ctx, setup(), spr, S, 0, 0, 640, 480, 0.65)
      const drawn = layer.chunks ? blits(blits(ctx)[0].img.ctx) : blits(ctx)
      assert.deepEqual(drawn.map(c => c.img).filter(i => typeof i === 'string'), ['EARTH', 'PEAT', 'GRASS', 'PEAT'])
    })
  }
})

// Ground that is painted (setBeds; render/beds.js). The painter here says of every cell it
// is asked for its own number; the canvases keep what is put on them.
describe('tile layer: painted ground', () => {
  const numberOf = (x, y) => 1 + x + 100 * y
  function canvas() {
    const c = fakeCanvas(), { drawImage } = c.ctx
    c.ctx.createImageData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
    c.ctx.putImageData = img => { c.holds = new Uint32Array(img.data.slice().buffer) }
    c.ctx.drawImage = (img, ...a) => { drawImage(img, ...a); c.ctx.calls.at(-1).dots = img?.holds }
    return c
  }
  // odd columns have a bed
  const bed = (x, y) => (x % 2 && y < 20 ? 'dry' : null)
  const beds = (key = 'a', more = {}) => ({ key, field: () => ({ bed }), paint(field, x0, y0, w, h, out) { for (let i = 0; i < out.length; i++) out[i] = numberOf(x0 + (i % (w * 16) >> 4), y0 + (Math.floor(i / (w * 16)) >> 4)); return true }, ...more })
  const strips = chunk => blits(chunk.ctx).filter(c => c.dots)
  // what the cell (c, r) of a chunk was painted with: its number if whole, 0 if clear, else null
  function on(chunk, c, r) {
    const { dots, a } = strips(chunk).find(s => s.a[1] === (r >> 2) * 4 * S), seen = new Set()
    assert.deepEqual(a, [0, (r >> 2) * 4 * S, CHUNK * S, 4 * S])
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) seen.add(dots[((r % 4) * 16 + y) * 256 + c * 16 + x])
    return seen.size === 1 ? [...seen][0] : null
  }

  it('paints the cells that were seen and no other, the ones with a bed without their tile', () => {
    const layer = makeTileLayer(canvas), map = floorMap()
    explore(map, 0, 0, 5, 3)
    layer.setBeds(beds())
    layer.draw(recordingCtx(), map, SPR, S, 0, 0, 512, 512, 0.65)
    const chunk = layer.chunks.get('0,0')
    assert.deepEqual(blits(chunk.ctx).filter(c => c.img === 'FLOOR').map(c => [c.a[0] / S, c.a[1] / S]), [0, 1, 2].flatMap(y => [[0, y], [2, y], [4, y]]))
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) assert.equal(on(chunk, c, r), c < 5 && r < 3 ? numberOf(c, r) : 0, `${c},${r}`)
    assert.equal(chunk.ctx.imageSmoothingEnabled, false)
  })

  it('paints the last rows of a map that is no whole number of chunks high', () => {
    const layer = makeTileLayer(canvas), map = floorMap()   // (20 high: 4 rows into its second chunk)
    map.length = 18
    explore(map, 0, 16, 5, 18)
    layer.setBeds(beds())
    layer.draw(recordingCtx(), map, SPR, S, 0, CHUNK * S, 512, 512, 0.65)
    assert.equal(on(layer.chunks.get('0,1'), 3, 1), numberOf(3, 17))
  })

  it('lays the tiles and the look\'s own ground on them, the painted ground over both, what lies on that, squares of big pictures, and what stands', () => {
    const picture = n => ({ canvas: n, w: 16, h: 16, fx: 8, fy: 15 })
    const look = { recipes: { tree: { items: [{ pics: ['crown'] }] } }, ground: near => [{ pics: [near.bed?.(0, 0) ? 'shell' : 'moss'], under: true }], pictures: ['crown', 'moss', 'shell'] }
    const map = floorMap(), sprites = { ...SPR, square: 'SQUARE', rock: 'ROCK', earth: 'FLOOR' }
    explore(map, 0, 0, 16, 16)
    map.forEach((row, y) => row.forEach((t, x) => Object.assign(t, { skin: 'earth', bed: bed(x, y) })))
    map[2][3].overlay = 'tree'; map[2][5].overlay = 'rock'; map[2][4].lies = 'square'
    const order = scenery => {
      const layer = makeTileLayer(canvas)
      if (scenery) layer.setScenery({ look, pictures: Object.fromEntries(look.pictures.flatMap(n => [[n, picture(n)], [`${n}#flip`, picture(n)]])) })
      layer.setBeds(beds())
      layer.draw(recordingCtx(), map, sprites, S, 0, 0, 512, 512, 0.65)
      const names = blits(layer.chunks.get('0,0').ctx).map(c => (c.dots ? 'painted' : c.img))
      return names.filter((n, i) => n !== names[i - 1])
    }
    assert.deepEqual(order(true), ['FLOOR', 'moss', 'painted', 'shell', 'SQUARE', 'ROCK', 'crown'])
    assert.deepEqual(order(false), ['FLOOR', 'painted', 'SQUARE', 'ROCK'])
  })

  it('lays every picture anew when the ground is another (`key`), and none when the map is', () => {
    const layer = makeTileLayer(canvas), map = floorMap(), other = map.map(row => [...row])
    explore(map, 0, 0, 40, 20)
    const draw = m => { layer.draw(recordingCtx(), m, SPR, S, 0, 0, 512, 512, 0.65); return layer.chunks.get('0,0').canvas }
    const { paint } = beds(), set = (key, more) => layer.setBeds({ ...beds(key), paint, ...more })
    set('level 0')
    const was = draw(map)
    set('level 0', { field: m => (m === other ? { bed } : null) })
    layer.rekey(map, other, 0, 0)
    assert.ok(draw(other) === was)
    const laid = strips({ ctx: was.ctx }).length
    set('level 1')
    assert.ok(draw(other) === was && strips({ ctx: was.ctx }).length === laid + 4)
    // (a map with no such ground, and none at all: the tiles alone)
    set('level 1', { field: () => null })
    layer.drop()
    assert.equal(strips({ ctx: draw(other).ctx }).length, 0)
    set('level 1')
    layer.drop()
    draw(other)
    layer.setBeds(null)
    assert.deepEqual([layer.chunks.size, strips({ ctx: draw(other).ctx }).length], [0, 0])
  })
})

describe('tile layer laid ahead', () => {
  const box = { x0: 0, y0: 0, x1: 39, y1: 19 }
  it('warm lays the pieces of a box, some ms a call; then draw lays none', () => {
    const layer = makeTileLayer(fakeCanvas), map = floorMap(), ctx = recordingCtx()
    explore(map, 0, 0, 40, 20)
    let clock = 0, calls = 1
    layer.clock = () => clock++
    layer.setBeds({ paint: () => false, field: () => ({ rank: () => -1, bed: () => null }), key: 0 })   // (laid in steps)
    while (!layer.warm(map, S, SPR, box, 2)) { calls++; assert.ok(calls < 500) }
    assert.ok(calls > 5, `${calls} calls`)
    assert.equal(layer.chunks.size, 6)
    const laid = [...layer.chunks.values()].map(c => c.ctx.calls.length)
    assert.ok(layer.warm(map, S, SPR, box, 0), 'nothing left to do')
    layer.draw(ctx, map, SPR, S, 0, 0, 1280, 640, 0.65)
    assert.deepEqual([...layer.chunks.values()].map(c => c.ctx.calls.length), laid)
    // more of it seen: that piece again
    const fresh = floorMap(); explore(fresh, 0, 0, 30, 20)
    layer.draw(ctx, fresh, SPR, S, 0, 0, 1280, 640, 0.65)
    explore(fresh, 30, 0, 40, 20)
    assert.ok(!layer.warm(fresh, S, SPR, box, 0))
  })
  it('with `all` what he has not seen is laid too, and seeing it lays nothing anew', () => {
    const layer = makeTileLayer(fakeCanvas, { all: true }), map = floorMap()
    assert.ok(layer.warm(map, S, SPR, { x0: 0, y0: 0, x1: 15, y1: 15 }, Infinity))
    const [chunk] = layer.chunks.values()
    assert.equal(blits(chunk.ctx).length, 256)
    explore(map, 0, 0, 9, 9)
    const n = chunk.ctx.calls.length
    assert.ok(layer.warm(map, S, SPR, { x0: 0, y0: 0, x1: 15, y1: 15 }, 0))
    assert.equal(chunk.ctx.calls.length, n)
  })
})

describe('the ground of a map is another', () => {
  it('drops the bakes when the key is another, with a painter or without', () => {
    for (const paint of [null, () => false]) {
      const layer = makeTileLayer(fakeCanvas), map = floorMap(), field = () => ({ rank: () => -1, bed: () => null })
      explore(map, 0, 0, 16, 16)
      const at = key => { layer.setBeds({ paint, field, key }); layer.draw(recordingCtx(), map, SPR, S, 0, 0, 512, 512, 0.65); return layer.chunks.get('0,0') }
      const first = at(0), n = first.ctx.calls.length
      assert.ok(at(0) === first && first.ctx.calls.length === n)
      // laid anew on the canvas it has (another would be a megabyte to make, and one to throw away, for each)
      const next = at(1)
      assert.ok(next.canvas === first.canvas && next.ctx.calls.length > 1.9 * n)
      const m = next.ctx.calls.length
      assert.ok(at(1).ctx.calls.length === m)
      layer.setBeds(null)
      assert.equal(layer.chunks.size, 0)
    }
  })
})
