// Pure helpers for the tile editor. No DOM — unit-tested with node --test.

import { pieceTile } from '../../renderer/scenery/pictures.js'
import { splitTone } from '../../renderer/data/kaleva-tones.js'
import { addTones } from '../../renderer/render/tones.js'
import { drawSprite } from '../../renderer/render/sheet.js'

export const SIZE = 16
// A scenery picture is a whole number of tiles: up to three wide, four tall.
export const MAX_W = 48
export const MAX_H = 64

// The picture of ground in other colours ('ow_dirt_2~p', data/kaleva-tones.js), on a
// canvas of its own: `plain` is the tile it is made from. `makeCanvas(w, h)` an empty one.
export function toneTile(plain, name, makeCanvas) {
  const sprites = { [splitTone(name).skin]: plain }, canvas = makeCanvas(SIZE, SIZE)
  addTones(sprites, [name], makeCanvas)
  drawSprite(canvas.getContext('2d'), sprites[name], 0, 0, SIZE, SIZE)
  return canvas
}

// `w` is the width of the grid the pixel is in (a tile's unless given).
export function idx(x, y, w = SIZE) { return y * w + x }

export function wrapIndex(i, n = SIZE) { return ((i % n) + n) % n }

// User-typed name → 'custom_<slug>' or null if nothing usable remains.
export function sanitizeTileName(raw) {
  const cleaned = String(raw).toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!cleaned) return null
  return `custom_${cleaned.replace(/^custom_/, '')}`
}

// Live hint for the tile-name input: what it will save as, or why it can't.
export function tileNameHint(raw) {
  const name = sanitizeTileName(raw)
  return name
    ? { valid: true, text: `saves as: ${name}.png` }
    : { valid: false, text: '⚠ enter a tile name' }
}

// grid: Array(SIZE*SIZE) of '#rrggbbaa' strings (null = transparent).
// Returns a new grid; with wrap, neighbor lookup goes around the edges so
// fills behave seamlessly like the final tiled texture.
// `w`, `h`: the grid's size (a tile's unless given).
export function floodFill(grid, x, y, color, wrap = false, w = SIZE, h = SIZE) {
  const target = grid[idx(x, y, w)]
  if (target === color) return grid
  const out = grid.slice()
  const stack = [[x, y]]
  const seen = new Set()
  while (stack.length) {
    const [cx, cy] = stack.pop()
    const key = cx + ',' + cy
    if (seen.has(key)) continue
    seen.add(key)
    if (out[idx(cx, cy, w)] !== target) continue
    out[idx(cx, cy, w)] = color
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let nx = cx + dx, ny = cy + dy
      if (wrap) { nx = wrapIndex(nx, w); ny = wrapIndex(ny, h) }
      else if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue
      stack.push([nx, ny])
    }
  }
  return out
}

export function rgbaToHex(r, g, b, a = 255) {
  return '#' + [r, g, b, a].map(v => v.toString(16).padStart(2, '0')).join('')
}

export function hexToRgba(hex) {
  const h = hex.slice(1)
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) : 255
  return [r, g, b, a]
}

// --- Pictures larger than a tile (scenery pictures) ---
//
// A picture is drawn as one grid of w x h pixels and kept on disk as 16x16
// pieces, sc_<name>_<col>_<row>.png, so every file in the tiles folder stays
// one size (the web build's tile sheet carries only that size). Its entry in
// renderer/data/scenery-pictures.json is { w, h, foot: [x, y], empty? }:
// the foot is the pixel that stands on the ground, and `empty` lists the
// [col, row] of pieces with nothing drawn, which are not written.

export const validSize = (w, h) =>
  Number.isInteger(w) && Number.isInteger(h) && w >= SIZE && h >= SIZE && w <= MAX_W && h <= MAX_H && w % SIZE === 0 && h % SIZE === 0

// Drawing past an edge comes back on the other side only for a single tile,
// which repeats; a picture stands alone.
export const canWrap = (w, h) => w === SIZE && h === SIZE

// Where a picture stands unless told otherwise: the middle of its bottom row.
export const defaultFoot = (w, h) => [w / 2, h - 1]

// The grid at another size, the drawing kept standing on the middle of the
// bottom row (a tile grown into a tree keeps its trunk where the foot is).
export function resizeGrid(grid, w, h, nw, nh) {
  const out = new Array(nw * nh).fill(null)
  const dx = (nw - w) / 2, dy = nh - h
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tx = x + dx, ty = y + dy
    if (tx < 0 || tx >= nw || ty < 0 || ty >= nh) continue
    out[idx(tx, ty, nw)] = grid[idx(x, y, w)]
  }
  return out
}

// The 16x16 pieces of a w x h grid, row by row: [{ col, row, grid }], with
// grid null for a piece nothing is drawn on.
export function splitPieces(grid, w, h) {
  const out = []
  for (let row = 0; row < h / SIZE; row++) for (let col = 0; col < w / SIZE; col++) {
    const piece = new Array(SIZE * SIZE).fill(null)
    let any = false
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const c = grid[idx(col * SIZE + x, row * SIZE + y, w)] ?? null
      if (c) any = true
      piece[idx(x, y)] = c
    }
    out.push({ col, row, grid: any ? piece : null })
  }
  return out
}

// A w x h grid from its pieces; a piece missing or empty leaves its square empty.
export function joinPieces(pieces, w, h) {
  const out = new Array(w * h).fill(null)
  for (const p of pieces) {
    if (!p.grid) continue
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) out[idx(p.col * SIZE + x, p.row * SIZE + y, w)] = p.grid[idx(x, y)] ?? null
  }
  return out
}

// The picture's entry in scenery-pictures.json, from its split pieces.
export function pictureEntry(w, h, foot, pieces) {
  const empty = pieces.filter(p => !p.grid).map(p => [p.col, p.row])
  return { w, h, foot: [foot[0], foot[1]], ...(empty.length ? { empty } : {}) }
}

// User-typed name -> a picture's name, or null if nothing usable remains.
export function sanitizePictureName(raw) {
  const cleaned = String(raw ?? '').toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^sc_/, '')
  return cleaned || null
}

// Why a picture may not be saved under `name` (null: it may). `tileNames`
// are the tiles on disk. A picture never takes the name of a tile: the two
// would pass for each other wherever art is named. (A name never starts
// with sc_, so a tile it clashes with is never one of the scenery's own;
// and a picture's pieces, always sc_<name>_<col>_<row>, can only ever
// replace pieces. Redrawing a picture whose pieces exist is the point.)
export function pictureNameProblem(name, tileNames) {
  if (!name || sanitizePictureName(name) !== name) return 'enter a picture name'
  if (tileNames.includes(name)) return `${name} is a tile already: choose another name`
  return null
}

// A row of RGBA bytes (an ImageData's) as a grid of n pixels: '#rrggbbaa',
// or null where nothing is drawn.
export function imageDataToGrid(data, n) {
  const grid = new Array(n).fill(null)
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3]
    if (a > 0) grid[i] = rgbaToHex(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], a)
  }
  return grid
}
