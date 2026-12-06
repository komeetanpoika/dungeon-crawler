import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  SIZE, MAX_W, MAX_H, idx, floodFill, validSize, canWrap, defaultFoot, resizeGrid,
  splitPieces, joinPieces, sanitizePictureName, pictureNameProblem, pictureEntry, imageDataToGrid,
} from '../tools/tile-editor/lib.js'
import { pictureDefsFromFile, pieceTile } from '../renderer/scenery/pictures.js'

const { tilePng, pngSize, writableTileName } = createRequire(import.meta.url)('../tools/tile-editor/tile-files.cjs')

// a w x h grid with a colour of its own in every pixel named by `on`
const drawn = (w, h, on) => Array.from({ length: w * h }, (_, i) => (on(i % w, Math.floor(i / w)) ? `#${(i % w).toString(16).padStart(2, '0')}${Math.floor(i / w).toString(16).padStart(2, '0')}00ff` : null))
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

test('a picture is a whole number of tiles, up to 48 by 64', () => {
  assert.equal(MAX_W, 48)
  assert.equal(MAX_H, 64)
  assert.ok(validSize(16, 16))
  assert.ok(validSize(32, 48))
  assert.ok(validSize(48, 64))
  assert.ok(!validSize(64, 64))
  assert.ok(!validSize(48, 80))
  assert.ok(!validSize(24, 32))
  assert.ok(!validSize(0, 16))
})

test('only a single tile wraps round its edges', () => {
  assert.ok(canWrap(16, 16))
  assert.ok(!canWrap(32, 16))
  assert.ok(!canWrap(16, 32))
})

test('a picture stands on the middle of its bottom row unless told otherwise', () => {
  assert.deepEqual(defaultFoot(16, 16), [8, 15])
  assert.deepEqual(defaultFoot(32, 48), [16, 47])
})

test('a 32x48 grid splits into 6 pieces and joins back identically', () => {
  const grid = drawn(32, 48, () => true)
  const pieces = splitPieces(grid, 32, 48)
  assert.equal(pieces.length, 6)
  assert.deepEqual(pieces.map(p => [p.col, p.row]), [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]])
  for (const p of pieces) assert.equal(p.grid.length, SIZE * SIZE)
  // the piece at column 1, row 2 starts at picture pixel (16, 32)
  assert.equal(pieces[5].grid[0], grid[idx(16, 32, 32)])
  assert.equal(pieces[5].grid[idx(15, 15)], grid[idx(31, 47, 32)])
  assert.ok(same(joinPieces(pieces, 32, 48), grid))
})

test('an empty piece is skipped and read back as empty', () => {
  // only the lower left tile and one pixel of the top right one are drawn
  const grid = drawn(32, 32, (x, y) => (x < 16 && y >= 16) || (x === 31 && y === 0))
  const pieces = splitPieces(grid, 32, 32)
  assert.deepEqual(pieces.map(p => !!p.grid), [false, true, true, false])
  const written = pieces.filter(p => p.grid)
  const entry = pictureEntry(32, 32, [8, 31], pieces)
  assert.deepEqual(entry, { w: 32, h: 32, foot: [8, 31], empty: [[0, 0], [1, 1]] })
  // the def names only the pieces that were written
  const def = pictureDefsFromFile({ oak: entry }).oak
  assert.deepEqual(def.tiles, [[null, 'sc_oak_1_0'], ['sc_oak_0_1', null]])
  // reading back: the written pieces by their place, nothing for the others
  const back = joinPieces(written, 32, 32)
  assert.ok(same(back, grid))
})

test('a picture with every piece drawn lists no empty ones', () => {
  const pieces = splitPieces(drawn(16, 32, () => true), 16, 32)
  assert.deepEqual(pictureEntry(16, 32, [8, 31], pieces), { w: 16, h: 32, foot: [8, 31] })
})

test('a picture name is plain lower case, and a piece is sc_<name>_<col>_<row>', () => {
  assert.equal(sanitizePictureName('Old Oak!'), 'old_oak')
  assert.equal(sanitizePictureName('sc_old_oak'), 'old_oak')
  assert.equal(sanitizePictureName('  '), null)
  assert.equal(pieceTile('old_oak', 1, 2), 'sc_old_oak_1_2')
})

test('a name clash with an existing tile that is not an sc_ tile is refused', () => {
  const onDisk = ['ow_tree_small', 'custom_moss', 'tile_0097', 'sc_fir_a_0_0', 'sc_fir_a_1_0']
  assert.match(pictureNameProblem('ow_tree_small', onDisk), /ow_tree_small/)
  assert.match(pictureNameProblem('custom_moss', onDisk), /custom_moss/)
  assert.ok(pictureNameProblem('', onDisk))
  assert.ok(pictureNameProblem(null, onDisk))
  // a new name, and a picture that is redrawn (its sc_ pieces are there already)
  assert.equal(pictureNameProblem('old_oak', onDisk), null)
  assert.equal(pictureNameProblem('fir_a', onDisk), null)
})

test('a grid grows and shrinks standing on the middle of its bottom row', () => {
  const tile = drawn(16, 16, () => true)
  const big = resizeGrid(tile, 16, 16, 32, 48)
  assert.equal(big.length, 32 * 48)
  // the tile's top left pixel now sits 8 in and 32 down
  assert.equal(big[idx(8, 32, 32)], tile[0])
  assert.equal(big[idx(23, 47, 32)], tile[idx(15, 15)])
  assert.equal(big[idx(7, 47, 32)], null)
  assert.equal(big[idx(8, 31, 32)], null)
  assert.ok(same(resizeGrid(big, 32, 48, 16, 16), tile))
})

test('a fill keeps inside a picture of any size and never wraps there', () => {
  const grid = new Array(32 * 48).fill(null)
  const out = floodFill(grid, 0, 0, '#ff0000ff', false, 32, 48)
  assert.equal(out.length, 32 * 48)
  assert.ok(out.every(c => c === '#ff0000ff'))
  // a wall down column 16 holds the fill to the left half
  const walled = grid.slice()
  for (let y = 0; y < 48; y++) walled[idx(16, y, 32)] = '#000000ff'
  const half = floodFill(walled, 0, 0, '#ff0000ff', false, 32, 48)
  assert.equal(half[idx(15, 47, 32)], '#ff0000ff')
  assert.equal(half[idx(17, 0, 32)], null)
})

test('pixels read from an image keep their colour, clear ones are empty', () => {
  const data = new Uint8ClampedArray(4 * 4)
  data.set([255, 0, 0, 255], 0)
  data.set([0, 255, 0, 128], 8)
  assert.deepEqual(imageDataToGrid(data, 4), ['#ff0000ff', null, '#00ff0080', null])
})

// --- what the editor may write into the tiles folder (main.cjs) ---

// the first 24 bytes of a PNG of the given size (all pngSize reads)
function pngHead(w, h) {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}
const url = buf => `data:image/png;base64,${buf.toString('base64')}`

test('the size of a PNG is read from its header', () => {
  assert.deepEqual(pngSize(pngHead(16, 16)), { w: 16, h: 16 })
  assert.deepEqual(pngSize(pngHead(32, 48)), { w: 32, h: 48 })
  assert.equal(pngSize(Buffer.from('not a png at all, just some text')), null)
})

test('the editor writes custom_ tiles and picture pieces, nothing else', () => {
  assert.ok(writableTileName('custom_moss_floor'))
  assert.ok(writableTileName('sc_old_oak_1_2'))
  assert.ok(!writableTileName('ow_tree_small'))
  assert.ok(!writableTileName('tile_0097'))
  assert.ok(!writableTileName('sc_pine_b_top'))
  assert.ok(!writableTileName('sc_../x_0_0'))
  assert.ok(!writableTileName('custom_Moss'))
})

test('every PNG the editor writes is 16x16', () => {
  assert.equal(tilePng('sc_old_oak_0_0', url(pngHead(16, 16))).length, 33)
  assert.throws(() => tilePng('sc_old_oak_0_0', url(pngHead(32, 48))), /16x16/)
  assert.throws(() => tilePng('custom_big', url(pngHead(16, 32))), /16x16/)
  assert.throws(() => tilePng('ow_tree_small', url(pngHead(16, 16))), /Invalid tile name/)
  assert.throws(() => tilePng('custom_x', 'data:image/jpeg;base64,AAAA'), /PNG/)
})
