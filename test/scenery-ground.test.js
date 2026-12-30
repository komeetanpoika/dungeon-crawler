import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LOOKS, PICTURES, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { GROUNDS, GROUND_PICTURES, QUARTERS, EDGE_STATES, quarterState } from '../renderer/data/scenery-ground.js'
import { sceneryOf, itemsIn, hidesOverlay, artOf, drift, CELL } from '../renderer/scenery/place.js'
import { pictureBox } from '../renderer/scenery/pictures.js'
import { readPng } from '../tools/png-read.mjs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { spotsOf, SEED } from '../tools/scenery-lab/spots.mjs'

const NAMES = Object.keys(GROUNDS)
const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
// the box of a one-tile picture's drawn pixels, in the tile: [x0, y0, x1, y1], the last two inclusive
const drawn = new Map()
function drawnBox(pic) {
  if (!drawn.has(pic)) {
    const img = readPng(path.join(TILES, `${PICTURES[pic].tiles[0][0]}.png`)), ch = img.pixels.length / (img.width * img.height)
    let x0 = 16, y0 = 16, x1 = -1, y1 = -1
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (ch < 4 || img.pixels[(y * 16 + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    drawn.set(pic, [x0, y0, x1, y1])
  }
  return drawn.get(pic)
}
// a map from rows of letters: g grass, e earth, w water; anything on a cell is given by `on`
function land(rows, on = {}) {
  const skin = { g: 'ow_grass_0', e: 'ow_dirt_0', w: 'ow_water_0', f: 'ow_grass_2' }
  return rows.map((row, y) => [...row].map((ch, x) => ({ tile: 1, skin: skin[ch], ...(on[`${x},${y}`] ?? {}) })))
}
const kindAt = rows => (x, y) => ({ g: 'grass', e: 'earth' })[rows[y]?.[x]] ?? null
const stateAt = (rows, x, y, q) => quarterState((ox, oy) => kindAt(rows)(x + ox, y + oy), ...QUARTERS[q])
const laid = (name, map, x, y) => sceneryOf(LOOKS[name], artOf(map), x, y, x, y, SEED)

test('three grounds, each a look of its own on the game\'s wood and peaks', () => {
  assert.deepEqual(NAMES, ['mended', 'meadow', 'rough'])
  for (const name of NAMES) {
    assert.equal(LOOKS[name].ground, GROUNDS[name].ground)
    assert.deepEqual(LOOKS[name].recipes, LOOKS.peaks.recipes, 'what stands is as the game draws it')
    for (const pic of GROUNDS[name].pictures) assert.ok(PICTURES[pic] && GROUND_PICTURES[pic], `${name} names ${pic}`)
    for (const pic of LOOKS.peaks.pictures) assert.ok(LOOKS[name].pictures.includes(pic))
  }
  assert.equal(LOOKS.peaks.ground, undefined, 'the game\'s look lays nothing on the ground')
})

test('a path laid in steps: the corners cut off, the fringes run out and the wedges lie on one slant', () => {
  // earth two cells wide stepping down to the east, grass either side
  const rows = [
    'gggggggg',
    'geegggggg',
    'ggeegggg',
    'gggeeggg',
    'ggggeegg',
    'gggggggg',
  ]
  // the upper edge: the earth cell at the step is cut off, the grass cell in the step gives up its corner
  assert.equal(stateAt(rows, 3, 2, 'ne'), 'out')
  assert.equal(stateAt(rows, 4, 2, 'sw'), 'wedge')
  assert.equal(stateAt(rows, 3, 2, 'se'), 'tb', 'east of the cut the fringe runs out towards the wedge')
  assert.equal(stateAt(rows, 4, 3, 'nw'), 'ta')
  // the lower edge, the same turned round
  assert.equal(stateAt(rows, 3, 3, 'sw'), 'out')
  assert.equal(stateAt(rows, 2, 3, 'ne'), 'wedge')
  // grass cells away from the earth, and earth with earth all round, show nothing
  assert.equal(stateAt(rows, 6, 1, 'sw'), null)
  for (const q of Object.keys(QUARTERS)) assert.equal(stateAt(['eee', 'eee', 'eee'], 1, 1, q), null)
})

test('where the edge does not run on slanted it is rounded: a lone corner, the end of a strip of grass', () => {
  // one cell of earth in grass: round all round
  for (const q of Object.keys(QUARTERS)) assert.equal(stateAt(['ggg', 'geg', 'ggg'], 1, 1, q), 'outr')
  // the corner of a square of earth
  const square = ['gggg', 'geeg', 'geeg', 'gggg']
  assert.equal(stateAt(square, 1, 1, 'nw'), 'outr')
  assert.equal(stateAt(square, 1, 1, 'ne'), 'sa', 'along its side a plain fringe')
  assert.equal(stateAt(square, 1, 1, 'sw'), 'sb')
  assert.equal(stateAt(square, 1, 1, 'se'), null)
  // one cell of earth standing out of a path's side: a round tab, not a point
  const tab = ['ggggg', 'ggegg', 'eeeee', 'ggggg']
  assert.equal(stateAt(tab, 2, 1, 'nw'), 'outr')
  assert.equal(stateAt(tab, 2, 1, 'ne'), 'outr')
  assert.equal(stateAt(tab, 2, 1, 'sw'), 'tb', 'below the round the fringe runs out to the wedge beside it')
  assert.equal(stateAt(tab, 1, 1, 'se'), 'wedge')
  // a strip of grass one cell wide ending in earth: a round end, and the earth beside it follows the round
  const strip = ['eeeee', 'eeeee', 'eegee', 'eegee', 'eegee']
  assert.equal(stateAt(strip, 2, 2, 'nw'), 'wedger')
  assert.equal(stateAt(strip, 2, 2, 'ne'), 'wedger')
  assert.equal(stateAt(strip, 2, 2, 'sw'), null)
  assert.equal(stateAt(strip, 2, 1, 'sw'), 'tar')
  assert.equal(stateAt(strip, 2, 1, 'se'), 'tar')
  assert.equal(stateAt(strip, 1, 2, 'ne'), 'tbr')
  assert.equal(stateAt(strip, 3, 2, 'nw'), 'tbr')
  assert.equal(stateAt(strip, 1, 3, 'ne'), 'sb', 'further down the strip the earth has a plain fringe')
})

test('a fringe that runs out is slanted exactly where the wedge it runs out to is', () => {
  // every 5x5 of grass and earth from a fixed run of numbers: the earth quarter and the grass corner agree
  let n = 0x2545F491, slanted = 0, round = 0
  const next = () => { n ^= n << 13; n ^= n >>> 17; n ^= n << 5; return (n >>> 0) / 4294967296 }
  for (let t = 0; t < 400; t++) {
    const rows = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => (next() < 0.5 ? 'g' : 'e')).join(''))
    for (const [q, [dx, dy]] of Object.entries(QUARTERS)) {
      const s = stateAt(rows, 2, 2, q)
      if (s !== 'ta' && s !== 'tar' && s !== 'tb' && s !== 'tbr') continue
      // the grass cell this fringe lies against, and its corner towards the earth across
      const [gx, gy] = s.startsWith('ta') ? [2, 2 + dy] : [2 + dx, 2]
      const corner = Object.keys(QUARTERS).find(k => QUARTERS[k][0] === (s.startsWith('ta') ? dx : -dx) && QUARTERS[k][1] === (s.startsWith('ta') ? -dy : dy))
      const wedge = stateAt(rows, gx, gy, corner)
      assert.equal(wedge, s.endsWith('r') ? 'wedger' : 'wedge', `${rows.join('/')} ${q} ${s}`)
      if (s.endsWith('r')) round++; else slanted++
    }
  }
  assert.ok(slanted > 20 && round > 20, `${slanted} slanted, ${round} round`)
})

test('every edge state has its pieces, two of each to a quarter', () => {
  for (const q of Object.keys(QUARTERS)) for (const s of EDGE_STATES) for (const v of [0, 1]) {
    assert.deepEqual(GROUND_PICTURES[`gr_${q}_${s}${v}`]?.tiles, [[`sc_gr_${q}_${s}${v}`]])
  }
})

test('mended: pieces on the ground where grass meets earth, nothing anywhere else, nothing standing', () => {
  const map = land(['ggggg', 'ggegg', 'geeeg', 'ggggw', 'gggww'])
  const at = (x, y) => laid('mended', map, x, y)
  assert.deepEqual(at(0, 0), [], 'grass away from earth')
  assert.deepEqual(at(4, 4), [], 'water')
  const top = at(2, 1)
  assert.deepEqual(top.map(i => i.pic.replace(/\d$/, '')).sort(), ['gr_ne_outr', 'gr_nw_outr', 'gr_se_tb', 'gr_sw_tb'], 'the tip of the earth: rounded, the fringes below running out')
  for (const it of top) assert.deepEqual([it.x, it.y, it.under, it.flip], [2 * CELL + 8, 1 * CELL + 15, true, false], 'laid square on its cell')
  assert.deepEqual(at(1, 1).map(i => i.pic.replace(/\d$/, '')), ['gr_se_wedge'], 'the grass cell in the bend')
  // earth against water has no fringe on that side: the fringes north and south run straight to it
  const shore = land(['ggg', 'gew', 'ggg'])
  assert.deepEqual(laid('mended', shore, 1, 1).map(i => i.pic.replace(/\d$/, '')).sort(), ['gr_ne_sa', 'gr_nw_outr', 'gr_se_sa', 'gr_sw_outr'])
  // the same cells, the same pieces
  assert.deepEqual(at(2, 1), top)
})

test('the ground hides no tile and is left out when only what stands is asked for', () => {
  const map = land(['ggg', 'geg', 'ggg'], { '1,1': { overlay: 'ow_rock_gray_0' } })
  for (const name of NAMES) {
    const nameAt = artOf(map)
    assert.equal(hidesOverlay(LOOKS[name], nameAt, 1, 1), false, 'a rock on earth stays the rock it was')
    assert.ok(sceneryOf(LOOKS[name], nameAt, 1, 1, 1, 1, SEED).length > 0)
    assert.deepEqual(sceneryOf(LOOKS[name], nameAt, 1, 1, 1, 1, SEED, false), [])
    assert.deepEqual(itemsIn(LOOKS[name], nameAt, 0, 0, 3, 3, 0, 0, SEED, null, false), [])
  }
})

test('what lies deeper is drawn first: the plain tile, then a drift, then the edges, then what stands', () => {
  const s = spotsOf('ground').find(p => p.id === 'meadow')
  const cells = generatePiece(SEED, s.wx, s.wy).cells
  const items = itemsIn(LOOKS.meadow, artOf(cells), 0, 0, PIECE, PIECE, s.wx * PIECE, s.wy * PIECE, SEED)
  const depth = it => (it.under === true ? 1 : it.under || 0)
  for (let i = 1; i < items.length; i++) assert.ok(depth(items[i - 1]) >= depth(items[i]), `${items[i - 1].pic} before ${items[i].pic}`)
  const of = d => new Set(items.filter(it => depth(it) === d).map(it => it.pic.replace(/_?\d$/, '')))
  assert.deepEqual([...of(3)].sort(), ['gr_earth', 'gr_plain'])
  assert.ok([...of(2)].some(p => p === 'gr_lite' || p === 'gr_deep'))
  assert.ok([...of(1)].some(p => p.includes('_out') || p.includes('_sa')))
  assert.ok([...of(0)].some(p => p.startsWith('gr_fl_')))
})

test('on real land: a drift lies on grass only, and what is scattered stands on open grass, drawn inside its cell', () => {
  let patches = 0, grown = 0
  for (const s of spotsOf('ground')) {
    const cells = generatePiece(SEED, s.wx, s.wy).cells
    const nameAt = artOf(cells)
    for (const name of ['meadow', 'rough']) {
      for (let y = 2; y < PIECE - 2; y++) for (let x = 2; x < PIECE - 2; x++) {
        for (const it of sceneryOf(LOOKS[name], nameAt, x, y, s.wx * PIECE + x, s.wy * PIECE + y, SEED)) {
          if (!it.pic.startsWith('gr_')) continue   // (the wood and the peaks: test/scenery-looks.test.js)
          const b = pictureBox(PICTURES[it.pic]), x0 = it.x - (it.flip ? b.w - 1 - b.fx : b.fx), y0 = it.y - b.fy
          if (it.under === 2 && b.w > CELL) {
            patches++
            for (let cy = Math.floor(y0 / CELL); cy <= Math.floor((y0 + b.h - 1) / CELL); cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor((x0 + b.w - 1) / CELL); cx++) {
              assert.ok(cells[cy][cx].skin.startsWith('ow_grass') && !cells[cy][cx].deco, `${name} at ${s.id}: ${it.pic} of ${x},${y} lies on ${cells[cy][cx].skin} at ${cx},${cy}`)
            }
          } else if (!it.under) {
            grown++
            const c = cells[y][x]
            assert.ok(c.skin.startsWith('ow_grass') && !c.overlay && !c.deco, `${name} at ${s.id}: ${it.pic} on ${c.skin} / ${c.overlay} at ${x},${y}`)
            // (a flipped picture: the box mirrored)
            const [px0, py0, px1, py1] = drawnBox(it.pic), fx0 = it.flip ? 15 - px1 : px0, fx1 = it.flip ? 15 - px0 : px1
            assert.ok(x0 + fx0 >= x * CELL && x0 + fx1 < (x + 1) * CELL && y0 + py0 >= y * CELL && y0 + py1 < (y + 1) * CELL, `${it.pic} at ${x},${y} is drawn outside its cell`)
          }
        }
      }
    }
  }
  assert.ok(patches > 500 && grown > 500, `${patches} patches, ${grown} things`)
})

test('the pack\'s tuft and flower cells go plain where a ground sets its own, and bare earth is swept', () => {
  const map = land(['ggggg', 'ggfgg', 'ggggg', 'eeeee', 'eeeee', 'eeeee'])
  assert.ok(laid('meadow', map, 2, 1).some(i => i.pic === 'gr_plain' && i.under === 3))
  assert.ok(!laid('meadow', map, 1, 1).some(i => i.pic === 'gr_plain'))
  assert.ok(laid('rough', map, 2, 4).some(i => i.pic === 'gr_earth' && i.under === 3))
  assert.ok(!laid('mended', map, 2, 4).length, 'mended leaves the pack\'s earth as it is')
})

test('drift: the same for a tile whoever asks, between 0 and 1, and slow over the land', () => {
  let lo = 1, hi = 0, step = 0
  for (let Y = -40; Y < 40; Y++) for (let X = -40; X < 40; X++) {
    const v = drift(X, Y, SEED, 1, 10)
    assert.equal(v, drift(X, Y, SEED, 1, 10))
    assert.ok(v >= 0 && v <= 1)
    lo = Math.min(lo, v); hi = Math.max(hi, v)
    step = Math.max(step, Math.abs(v - drift(X + 1, Y, SEED, 1, 10)), Math.abs(v - drift(X, Y + 1, SEED, 1, 10)))
  }
  assert.ok(lo < 0.2 && hi > 0.8, `it spans ${lo} to ${hi}`)
  assert.ok(step < 0.16, `one tile on it moves by at most ${step}`)
  assert.notEqual(drift(3, 4, SEED, 1, 10), drift(3, 4, SEED, 2, 10), 'another salt, another land')
  assert.notEqual(drift(3, 4, SEED, 1, 10), drift(3, 4, SEED + 1, 1, 10), 'another world, another land')
})

// (a landmark kept as one picture, render/sheet.js: its paving, the foot of its wall)
test('where a square of a big picture lies nothing grows up through it; what lies under it is as ever', () => {
  const N = 40, field = lies => Array.from({ length: N }, () => Array.from({ length: N }, (_, x) => ({ skin: x % 9 ? 'ow_grass_0' : 'ow_dirt_0', ...(lies && { lies }) })))
  const of = (look, map) => itemsIn(look, artOf(map), 0, 0, N, N, 0, 0, SEED)
  for (const [name, look] of Object.entries(LOOKS)) {
    const open = of(look, field()), covered = of(look, field('mn_keep_g_3_8'))
    if (name === DEFAULT_LOOK) assert.ok(open.filter(i => !i.under).length > 50, 'flowers and tufts on the open grass')
    assert.deepEqual(covered, open.filter(i => i.under), name)
  }
})
