import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPatch, recipeSketch } from '../tools/scenery-lab/read-patch.mjs'
import { serializeGrid, placeScenery, nearestScenery, removeNearestScenery, sceneryWithin } from '../tools/tile-editor/painter-maps.js'

const blank = (w, h, v = null) => Array.from({ length: h }, () => Array.from({ length: w }, () => v))

// A hand-made record: 4x3 cells of grass, a pine trunk at (1, 1) and (2, 1),
// a bush at (3, 2). A cell's anchor (where a recipe's foot stands with no
// offset) is the middle of its bottom row: cell (1, 1) -> art pixel (24, 31).
function record(scenery) {
  const overlay = blank(4, 3)
  overlay[1][1] = 'ow_tree_pine_trunk'
  overlay[1][2] = 'ow_tree_pine_trunk'
  overlay[2][3] = 'ow_bush_round'
  return { w: 4, h: 3, base: blank(4, 3, 'ow_grass_0'), overlay, props: blank(4, 3), scenery }
}

test('a patch with nothing placed reads as nothing', () => {
  for (const map of [record([]), record(undefined), { w: 0, h: 0, base: [], overlay: [], props: [] }]) {
    const p = readPatch(map)
    assert.equal(p.perCell, 0)
    assert.deepEqual(p.spread, { dx: [0, 0], dy: [0, 0] })
    assert.deepEqual(p.mix, {})
    assert.equal(p.flipShare, 0)
    assert.equal(p.items, 0)
  }
})

test('density, spread, mix and mirror share are read from the placed pictures', () => {
  const p = readPatch(record([
    // three on the trunk at (1, 1): anchor (24, 31)
    { pic: 'pine_a', x: 24, y: 31, flip: false },   // dx 0, dy 0
    { pic: 'pine_a', x: 19, y: 28, flip: true },    // dx -5, dy -3
    { pic: 'fir_a', x: 29, y: 30, flip: false },    // dx 5, dy -1
    // one on the trunk at (2, 1): anchor (40, 31)
    { pic: 'pine_a', x: 42, y: 26, flip: true },    // dx 2, dy -5
  ]))
  assert.equal(p.items, 4)
  assert.equal(p.cells, 2)
  assert.equal(p.perCell, 2)
  assert.deepEqual(p.n, [1, 3])
  assert.deepEqual(p.spread, { dx: [-5, 5], dy: [-5, 0] })
  assert.deepEqual(p.mix, { pine_a: 0.75, fir_a: 0.25 })
  assert.equal(p.flipShare, 0.5)
})

test('a picture belongs to the nearest cell that holds something, or to the ground under its foot', () => {
  const p = readPatch(record([
    // the foot is in the grass cell (0, 1), 3 px left of the trunk's cell: still the trunk's
    { pic: 'pine_a', x: 13, y: 31, flip: false },   // dx -11 from (24, 31)
    // far from anything: the bare cell (0, 0) it stands in, anchor (8, 15)
    { pic: 'fern_0', x: 3, y: 4, flip: false },
    // on the bush at (3, 2): anchor (56, 47)
    { pic: 'round_a', x: 57, y: 46, flip: true },
  ]))
  assert.deepEqual(Object.keys(p.by).sort(), ['', 'ow_bush_round', 'ow_tree_pine_trunk'])
  assert.deepEqual(p.by.ow_tree_pine_trunk.spread, { dx: [-11, -11], dy: [0, 0] })
  assert.deepEqual(p.by.ow_tree_pine_trunk.mix, { pine_a: 1 })
  assert.deepEqual(p.by.ow_bush_round.spread, { dx: [1, 1], dy: [-1, -1] })
  assert.equal(p.by.ow_bush_round.flipShare, 1)
  assert.deepEqual(p.by[''].spread, { dx: [-5, -5], dy: [-11, -11] })
  assert.equal(p.by[''].cells, 1)
  // over all of them
  assert.equal(p.cells, 3)
  assert.equal(p.perCell, 1)
})

test('what is not a placed picture is passed over', () => {
  const p = readPatch(record([{ pic: 'pine_a', x: 24, y: 31, flip: false }, null, { x: 3, y: 3 }, { pic: 'pine_a', x: 'a', y: 2 }]))
  assert.equal(p.items, 1)
})

test('the sketch is a recipe for every kind of cell that roots pictures', () => {
  const lines = recipeSketch(readPatch(record([
    { pic: 'pine_a', x: 24, y: 31, flip: false },
    { pic: 'fir_a', x: 19, y: 28, flip: true },
    { pic: 'round_a', x: 57, y: 46, flip: false },
    { pic: 'fern_0', x: 3, y: 4, flip: false },
  ])))
  const text = lines.join('\n')
  assert.match(text, /ow_tree_pine_trunk: \{ items: \[\{ pics: \['fir_a', 'pine_a'\], n: \[2, 2\], dx: \[-5, 0\], dy: \[-3, 0\], flip: true \}\] \}/)
  assert.match(text, /ow_bush_round: \{ items: \[\{ pics: \['round_a'\], n: \[1, 1\], dx: \[1, 1\], dy: \[-1, -1\] \}\] \}/)
  // a picture on bare ground has no cell name a recipe could be keyed on: said, not sketched
  assert.match(text, /bare ground/)
  assert.ok(!/'fern_0'\]/.test(text))
})

// --- the hand-placed layer on the map record (tools/tile-editor/painter-maps.js) ---

test('a map with nothing placed is saved exactly as before', () => {
  const base = [['a']], overlay = [[null]]
  assert.deepEqual(Object.keys(serializeGrid(base, overlay)), ['w', 'h', 'base', 'overlay', 'props'])
  assert.deepEqual(Object.keys(serializeGrid(base, overlay, null, [])), ['w', 'h', 'base', 'overlay', 'props'])
})

test('placed pictures are saved on the record as scenery: [{ pic, x, y, flip }]', () => {
  const placed = [{ pic: 'pine_a', x: 24, y: 31, flip: true, under: false, extra: 1 }]
  const s = serializeGrid([['a']], [[null]], null, placed)
  assert.deepEqual(s.scenery, [{ pic: 'pine_a', x: 24, y: 31, flip: true }])
  placed[0].x = 99
  assert.equal(s.scenery[0].x, 24, 'a copy')
})

test('a click places the picture with its foot at the pointer, in whole art pixels', () => {
  const a = []
  const b = placeScenery(a, 'pine_a', 24.7, 31.2, true)
  assert.deepEqual(b, [{ pic: 'pine_a', x: 24, y: 31, flip: true }])
  assert.deepEqual(a, [], 'the list given is left alone')
  assert.deepEqual(placeScenery(b, 'fir_a', 5, 6).at(-1), { pic: 'fir_a', x: 5, y: 6, flip: false })
})

test('a right-click removes the nearest picture, and none when all are far', () => {
  const list = [{ pic: 'a', x: 10, y: 10, flip: false }, { pic: 'b', x: 40, y: 12, flip: false }, { pic: 'c', x: 12, y: 30, flip: false }]
  assert.equal(nearestScenery(list, 38, 14), 1)
  assert.equal(nearestScenery(list, 11, 11), 0)
  assert.equal(nearestScenery([], 1, 1), -1)
  assert.equal(nearestScenery(list, 200, 200, 24), -1)
  const less = removeNearestScenery(list, 38, 14, 24)
  assert.deepEqual(less.map(s => s.pic), ['a', 'c'])
  assert.equal(list.length, 3)
  assert.equal(removeNearestScenery(list, 200, 200, 24), list, 'nothing near: the same list')
})

test('a smaller map keeps only the pictures that still stand on it', () => {
  const list = [{ pic: 'a', x: 10, y: 10, flip: false }, { pic: 'b', x: 40, y: 12, flip: false }, { pic: 'c', x: 12, y: 40, flip: false }]
  assert.deepEqual(sceneryWithin(list, 2, 2).map(s => s.pic), ['a'])
  assert.deepEqual(sceneryWithin(list, 3, 3).map(s => s.pic), ['a', 'b', 'c'])
})
