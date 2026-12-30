// Builds the Kalevanlinna map's few new pictures into renderer/assets/tiles/
// (the kit that lays them is renderer/pocket/kaleva-kit.js). The mountain's
// pointer, which leans the way to go, and its marker, the same thing standing
// upright: a cairn with a pointing slab (drawn leaning west, `_l`, and mirrored,
// `_r`). And its three landmarks the art folder has nothing that reads for: the
// split boulder, the leaning stone and the slag heaps, each a picture several cells
// big cut into tiles named by column and row (`_<c><r>`; a cell the picture
// leaves empty gets no tile). Everything stands on transparency: a tile is
// laid as a prop over the region's own ground. Last, four of the strand's boulders
// cut from its sheet of things, the shade before their foot under them.
//
// The pictures are pixel maps as in make-sampo-tiles.mjs, but drawn by a few
// shape helpers rather than typed: a boulder 64 pixels wide is easier said as an
// ellipse.
//
//   node tools/make-kaleva-tiles.mjs
import { writePng } from './png-write.mjs'
import { readPng } from './png-read.mjs'
import { STONES, stoneSkin } from '../renderer/pocket/kaleva-kit.js'
import { THINGS, SHADES } from '../renderer/data/strand-things.js'

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const INK = '#3f2631'
function tile(name, rows, palette) {
  const rgba = new Uint8Array(16 * 16 * 4)
  if (rows.length !== 16 || rows.some(r => r.length !== 16)) throw new Error(`${name}: not 16x16`)
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    if (!palette[ch]) throw new Error(`${name}: no colour for "${ch}"`)
    rgba.set([...hex(palette[ch]), 255], (y * 16 + x) * 4)
  }))
  const out = new URL(`../renderer/assets/tiles/${name}.png`, import.meta.url).pathname
  writePng(out, 16, 16, rgba)
  console.log(`wrote ${out}`)
}

// ---- shape helpers on a grid of palette letters ('.' is transparent) ----------
const grid = (w, h) => Array.from({ length: h }, () => new Array(w).fill('.'))
const put = (g, x, y, ch) => { if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = ch }
const at = (g, x, y) => g[y]?.[x] ?? '.'
// every cell of the grid for which shade(x, y) gives a letter
const fill = (g, shade) => g.forEach((row, y) => row.forEach((_, x) => { const ch = shade(x, y); if (ch) row[x] = ch }))
// a line from (x0, y0) to (x1, y1), one letter for each pixel across it, west to east
function line(g, x0, y0, x1, y1, across) {
  const n = Math.max(Math.abs(y1 - y0), Math.abs(x1 - x0)) * 2
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t)
    across.forEach((ch, k) => put(g, x + k, y, ch))
  }
}
// an ink line round everything drawn so far (four-way, so it stays one pixel thin)
function ink(g) {
  const edge = []
  g.forEach((row, y) => row.forEach((ch, x) => {
    if (ch !== '.') return
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !'.k'.includes(at(g, x + dx, y + dy)))) edge.push([x, y])
  }))
  for (const [x, y] of edge) g[y][x] = 'k'
}
const mirror = g => g.map(r => [...r].reverse())
const rowsOf = g => g.map(r => r.join(''))
const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
// cut a picture into tiles `${prefix}_<c><r>`, leaving out the empty ones
function cut(prefix, g, palette) {
  const cols = g[0].length / 16, rows = g.length / 16, names = []
  for (let r = 0; r < rows; r++) {
    const line = []
    for (let c = 0; c < cols; c++) {
      const part = g.slice(r * 16, r * 16 + 16).map(row => row.slice(c * 16, c * 16 + 16))
      if (part.every(row => row.every(ch => ch === '.'))) { line.push(null); continue }
      const name = `${prefix}_${c}${r}`
      tile(name, rowsOf(part), palette)
      line.push(name)
    }
    names.push(line)
  }
  console.log(`${prefix}: ${JSON.stringify(names)}`)
}

// ---- the mountain: a cairn, its top slab pointing ----------------------------
const MOUNTAIN = { k: INK, l: '#d3dbdc', m: '#a8b6b7', d: '#7f8a8b' }
const stone = (cx, cy, rx, ry) => (x, y) => {
  const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry
  if (nx * nx + ny * ny > 1) return null
  return ny < -0.35 ? 'l' : ny < 0.45 ? 'm' : 'd'
}
function cairn(slab) {
  const g = grid(16, 16)
  if (slab) {
    fill(g, stone(10.5, 13, 4.5, 2.4))
    fill(g, stone(10.5, 9.6, 3.5, 1.9))
    // the slab: flat on the stack and running out west to a point
    fill(g, (x, y) => {
      if (y < 5 || y > 7 || x > 13) return null
      const tip = y === 6 ? 1 : y === 5 ? 4 : 3
      return x < tip ? null : y === 5 ? 'l' : y === 6 ? 'm' : 'd'
    })
    fill(g, stone(11.5, 3.6, 2.2, 1.5))
  } else {
    fill(g, stone(8, 13, 5, 2.4))
    fill(g, stone(8, 9.6, 4, 2))
    fill(g, stone(8, 6.6, 3, 1.7))
    fill(g, stone(8, 3.9, 2, 1.4))
  }
  ink(g)
  return g
}

tile('ow_kaleva_cairn_l', rowsOf(cairn(true)), MOUNTAIN)
tile('ow_kaleva_cairn_r', rowsOf(mirror(cairn(true))), MOUNTAIN)
tile('ow_kaleva_cairn', rowsOf(cairn(false)), MOUNTAIN)

// ---- the split boulder: 4 x 3 cells, the cleft down column 2 left empty ------
// A great rounded rock cleft in two, the eastern piece the smaller: lit from
// the north-west, its two faces in the cleft in shade, a few cracks.
const BOULDER = { k: INK, l: '#c3cecf', m: '#a8b6b7', d: '#8f9c9d', f: '#6c7677', c: '#5f696b' }
{
  const g = grid(64, 48)
  const half = (cx, cy, rx, ry, keep, faceAt) => (x, y) => {
    if (!keep(x) || y > 46) return null
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry
    if (nx * nx + ny * ny > 1) return null
    if (Math.abs(x - faceAt) < 3) return 'f'
    const lit = -nx * 0.55 - ny * 0.85
    return lit > 0.5 ? 'l' : lit > -0.25 ? 'm' : 'd'
  }
  fill(g, half(31, 27, 29, 21, x => x <= 30, 30))
  fill(g, half(48, 31, 15, 17, x => x >= 49, 49))
  // cracks
  for (const [x0, y0, x1, y1] of [[10, 20, 16, 28], [16, 28, 14, 36], [22, 13, 25, 19], [55, 26, 59, 33]]) line(g, x0, y0, x1, y1, ['c'])
  ink(g)
  cut('ow_kaleva_boulder', g, BOULDER)
}

// ---- the leaning stone: 2 x 3 cells, an old standing stone heeled over ------
// A tall rough slab of weathered stone, its foot heaved out of the ground on
// the east and its top leaning well over to the west, towards the slag heaps;
// lit from the west (so not a mirror image of one that leans east), lichen on
// it. Warmer than the boulder's grey, so the two are not mistaken.
const LEANING = { k: INK, l: '#dcd7ca', m: '#b5ae9f', d: '#878174', c: '#6b665c', g: '#97a265', e: '#4c5354' }
{
  const g = grid(32, 48)
  const cx = y => 23 - (46 - y) * 0.33, hw = y => 5.6 - (46 - y) * 0.035
  fill(g, (x, y) => {
    if (y < 3 || y > 45) return null
    // a rounded top over its last five rows
    const w = hw(y) * (y < 8 ? Math.sqrt(1 - ((8 - y) / 5.2) ** 2) : 1)
    const u = (x + 0.5 - cx(y)) / w
    if (Math.abs(u) > 1) return null
    if (hash(x, y, 9) < 0.05 && Math.abs(u) < 0.7) return 'g'
    return u < -0.4 ? 'l' : u < 0.35 ? 'm' : 'd'
  })
  for (const [x0, y0, x1, y1] of [[14, 18, 16, 25], [19, 33, 17, 39]]) line(g, x0, y0, x1, y1, ['c'])
  // the heaved earth round its foot
  for (let x = 14; x <= 29; x++) for (const y of [46, 47]) if (at(g, x, y) === '.' && (y === 46 ? x < 17 || x > 26 : x > 15 && x < 28)) put(g, x, y, 'e')
  ink(g)
  cut('ow_kaleva_leaning', g, LEANING)
}

// ---- the slag heaps: 5 x 3 cells, three heaps of clinker ----------------------
// Black and rust-brown mounds, lumpy along their tops, with glassy glints.
const SLAG = { k: INK, a: '#332d30', b: '#4b4245', c: '#665a59', r: '#87492c', o: '#b0683a', g: '#8fa6c6', w: '#e3ecf7' }
{
  const g = grid(80, 48)
  const heap = (cx, hw, h, salt) => (x, y) => {
    const dx = Math.abs(x + 0.5 - cx) / hw
    if (dx > 1 || y > 46) return null
    const lump = (hash(x >> 1, 0, salt) - 0.5) * 3
    const top = 46 - h * (1 - Math.pow(dx, 1.7)) + lump
    if (y < top) return null
    const v = hash(x, y, salt + 7), side = (x + 0.5 - cx) / hw
    if (v < 0.012) return 'w'
    if (v < 0.04) return 'g'
    if (v < 0.14) return y - top < 3 ? 'o' : 'r'
    return y - top < 2 && side < 0.2 ? 'c' : side < -0.3 ? (v < 0.6 ? 'c' : 'b') : side < 0.35 ? (v < 0.55 ? 'b' : 'a') : 'a'
  }
  fill(g, heap(25, 23, 37, 1))
  fill(g, heap(57, 15, 25, 2))
  fill(g, heap(73, 6, 12, 3))
  ink(g)
  cut('ow_kaleva_slag', g, SLAG)
}

// ---- the strand's boulders, as they stand on its sheet (strand-things.png) ------
{
  const SHEET = readPng(new URL('../renderer/assets/kaleva/strand-things.png', import.meta.url).pathname), T = 16
  const dot = (x, y) => SHEET.pixels.subarray((y * SHEET.width + x) * 4, (y * SHEET.width + x) * 4 + 4)
  for (const [id, thing] of Object.entries({ a: 'boulder5', b: 'boulder8', c: 'boulder2', d: 'boulder1' })) {
    const { at: [col, row], w, h } = THINGS[thing], [sc, sr] = SHADES[w]
    if (STONES[id][0] !== w || STONES[id][1] !== h) throw new Error(`${thing} is ${w} by ${h} tiles`)
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const rgba = new Uint8Array(T * T * 4)
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const its = dot((col + c) * T + x, (row + r) * T + y)
        rgba.set(its[3] || r < h - 1 ? its : dot((sc + c) * T + x, sr * T + y), (y * T + x) * 4)
      }
      const out = new URL(`../renderer/assets/tiles/${stoneSkin(id, c, r)}.png`, import.meta.url).pathname
      writePng(out, T, T, rgba)
      console.log(`wrote ${out}`)
    }
  }
}
