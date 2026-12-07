// Builds the water's own art into renderer/assets/tiles/ as 16x16 pieces
// named sc_wt_* (renderer/data/scenery-water.js composes and places them):
//
//   - depth: round patches of deeper and of deep blue with a dithered rim, a
//     plain deep tile, glints, stones seen on the bed;
//   - the pack's rocks in the water cut out of their square of blue;
//   - what grows: rushes, cattails, small lily pads, duckweed; a pile for a
//     bridge to stand on; shells, a starfish and driftwood for the sand;
//   - what moves: wave marks, white caps, the swash, and for every sand
//     shore tile its pale rim drawn again as breaking foam (read from the
//     tile itself, so the foam lies on the line the shore is drawn with).
//
//   node tools/make-water-tiles.mjs [--sheet out.png]   (--sheet: also one picture of them all)
//
// Everything is worked out from numbers and from the tiles on disk, none of
// it random: a second run writes the same files.
import { writePng } from './png-write.mjs'
import { readPng } from './png-read.mjs'
import { DECK_SKINS, DECK_CUT_SKINS, DECK_UNDER_SKINS, FILLET_SKINS } from '../renderer/wilds/bridge-art.js'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }

// the pack's water: its blue, and the pale blue of its specks and of the rim along a bank
export const WATER = '#63c5cf', PALE = '#8ed4db'
// deeper water, and what a speck is on each
export const MID = '#53b7c9', MID_SPECK = '#6cc8d3', DEEP = '#42a2c0', DEEP_SPECK = '#58b4ca'
const FOAM = '#f6fcfc', SPRAY = '#c9edf0'

const written = []
function write(name, w, h, rgba) {
  // a picture larger than a tile goes out as 16x16 pieces; an empty piece is not written
  for (let r = 0; r < h / 16; r++) for (let c = 0; c < w / 16; c++) {
    const piece = new Uint8Array(16 * 16 * 4)
    let any = false
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const s = ((r * 16 + y) * w + c * 16 + x) * 4
      if (rgba[s + 3]) any = true
      piece.set(rgba.subarray(s, s + 4), (y * 16 + x) * 4)
    }
    if (!any) continue
    const file = w === 16 && h === 16 ? `${name}.png` : `${name}_${c}_${r}.png`
    writePng(path.join(TILES, file), 16, 16, piece)
    written.push({ file, piece })
  }
}
const fill = (w, h, at) => { const out = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x, y); if (c) out.set(typeof c === 'string' ? [...hex(c), 255] : c, (y * w + x) * 4) } return out }
// Rows of a sprite, set on a tile `h` pixels tall with its bottom row on row
// `base` and its middle on the tile's. Letters name colours in `pal`.
function sprite(rows, pal, base = 15, h = 16) {
  const out = new Uint8Array(16 * h * 4)
  const w = Math.max(...rows.map(r => r.length)), x0 = Math.floor((16 - w) / 2), y0 = base - rows.length + 1
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (pal[ch]) out.set([...hex(pal[ch]), 255], ((y0 + r) * 16 + x0 + c) * 4) }))
  return out
}

// ---- depth -------------------------------------------------------------------
// A round patch, 32x32, its middle on the middle of a cell. Solid as far as
// covers the cell and the gap to the next patch; then a ring of chequer and a
// ring of one pixel in four, both on the world's own pixel grid (a patch is
// laid on whole cells), so patches side by side run together. The rim
// wanders a pixel or so, differently in each variant.
function patch(tone, speck, v) {
  return fill(32, 32, (x, y) => {
    const dx = x - 15.5, dy = y - 15.5, a = Math.atan2(dy, dx)
    const d = Math.hypot(dx, dy) - 0.6 * Math.sin(3 * a + v * 2.1) - 0.3 * Math.sin(5 * a + v)
    if (d > 15) return null
    if (d > 13.6 && (x & 1 || y & 1)) return null
    if (d > 12.2 && (x + y) & 1) return null
    return d < 11 && hash(x, y, v + 40) < 0.012 ? speck : tone
  })
}
const plain = (tone, speck, v) => fill(16, 16, (x, y) => (hash(x, y, v + 50) < 0.012 ? speck : tone))

const BED = { m: MID, d: DEEP }
const STONES = [
  ['.mmm.', 'mmmmm', '.ddd.'],
  ['.mm.', 'mmmm', 'mmmm', '.dd.'],
  ['mm..', 'mmd.', '.d.m', '...d'],
]
const GLINT = { w: '#ffffff', l: PALE }
const GLINTS = [
  ['.l.', 'lwl', '.l.'],
  ['ll..l'],
  ['l.ww.l'],
]

// the pack's rock in the water, its square of plain blue taken away (the
// pale ring round its foot stays)
function cutOut(name) {
  const img = readPng(path.join(TILES, `${name}.png`)), src = img.data ?? img.rgba ?? img.pixels
  const [r, g, b] = hex(WATER)
  return fill(16, 16, (x, y) => { const p = src.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4); return p[3] && !(p[0] === r && p[1] === g && p[2] === b) ? [...p] : null })
}

// ---- what grows --------------------------------------------------------------
// the pack's own greens (its lily pads and reeds), its reed's cream and its browns
const GROWN = { g: '#79b742', G: '#8dc435', d: '#639535', k: '#4b6e2a', c: '#e6dabf', C: '#eee6d2', h: '#6d4a2f', H: '#8f673f', w: PALE }
const RUSHES = [
  ['..g...G...', '.gG..gG..g', '.dG..dG.gG', 'g.dG.dGgG.', 'dG.dGdGdG.', '.dGdGGGG..', '..dkGGGk..', '.w.kkkk.w.'],
  ['...G..g.', '.g.G.gG.', '.dG.GdG.', 'g.dGGG.G', 'dG.dGGGd', '.dGkGGk.', 'w.kkkk.w'],
]
// a cattail stands a cell and a half tall: a spike, the brown head, the stalk, blades at its foot
const CATS = [
  ['.....c....', '.....c....', '....hH....', '....hH....', '....hH..c.', '....hH..c.', '....hH.hH.', '.....c.hH.', '.c...c.hH.', '.c...c.hH.', 'hH...c..c.', 'hH...c..c.', 'hH.g.c..c.', 'hH.dGc..cg', '.c.dGc.gcG', '.c..dGgGc.', '.cg.dGGdc.', 'gcdG.dGdcG', 'dGdGgdGdGd', '.dGGGGGGd.', '..dkGGkk..', '.w.kkkk.w.'],
  ['...c....', '...c....', '..hH....', '..hH....', '..hH....', '..hH..c.', '..hH..c.', '...c.hH.', '...c.hH.', '...c.hH.', '.g.c.hH.', '.dGc..c.', '..dGg.c.', 'g.dGdGcg', 'dG.dGdcG', '.dGGGGGd', '..dkGkk.', '.w.kkk.w'],
]
const PADS = [
  ['.GGG.', 'GGGgd', 'gG.gd', '.ggd.'],
  ['.GG..', 'GGg..', '.gd.G', '...Gg'],
]
// duckweed: a few rafts of green specks, thick in the middle
function weed(v) {
  const rafts = [0, 1, 2].map(i => [3 + hash(i, 1, v + 60) * 10, 3 + hash(i, 2, v + 60) * 10, 2.5 + hash(i, 3, v + 60) * 2.5])
  return fill(16, 16, (x, y) => {
    const near = Math.min(...rafts.map(([cx, cy, r]) => Math.hypot(x - cx, (y - cy) * 1.4) / r))
    if (near > 1) return null
    const h = hash(x, y, v + 61)
    return h < 0.75 - near * 0.45 ? (hash(x, y, v + 62) < 0.6 ? GROWN.G : GROWN.g) : null
  })
}
const PILE = ['hHH', 'hHH', 'hHH', 'khH', 'khH', 'wkw']
const BEACH = { s: '#f6ede0', p: '#e8b9a6', o: '#e9944f', O: '#f3b06a', b: '#a8947c', B: '#c4b199', k: '#8a7763' }
const SHELLS = [
  ['.ss.', 'spsp', '.pp.'],
  ['..O..', '.oO..', 'OOOOo', '.oOo.', 'o...o'],
  ['.BBBBBB.', 'bbkbbbBB', '.kk..bb.'],
]

// ---- what moves --------------------------------------------------------------
const SEA = { L: '#b9e7ea', m: '#4fb1c5', W: FOAM, s: SPRAY }
const WAVES = [
  ['..LLLL..', 'LL....LL', '.mmmmmm.'],
  ['.LLL.', 'L...L', '.mmm.'],
  ['.LL.....', 'L..LL..L', '.mm..LL.', '...mm...'],
  ['LLLLL', '.mmm.'],
]
const CAPS = [
  ['..WWW...', '.WWsWWW.', 'LL.LLLLL', '.mmmmmm.'],
  ['.WW..', 'WWsW.', 'L.LLL', '.mmm.'],
]
// the swash: a broken pale line across the cell (h) or down it (v), wandering a pixel
function swash(v, down) {
  return fill(16, 16, (x, y) => {
    const along = down ? y : x, across = down ? x : y
    const line = 8 + (hash(along >> 2, 3, v + 70) < 0.4 ? 1 : 0)
    if (across !== line) return null
    return hash(along >> 1, 7, v + 71) < 0.3 ? null : hash(along, 9, v + 72) < 0.25 ? SPRAY : PALE
  })
}
// A sand shore's pale rim as breaking foam: the rim's own pixels turned
// white, with gaps, and spray on the water beside them now and then.
function foam(name) {
  const img = readPng(path.join(TILES, `${name}.png`)), src = img.data ?? img.rgba ?? img.pixels
  const isA = (x, y, c) => { if (x < 0 || y < 0 || x > 15 || y > 15) return false; const p = (y * 16 + x) * 4, [r, g, b] = hex(c); return src[p + 3] > 0 && src[p] === r && src[p + 1] === g && src[p + 2] === b }
  let rim = 0
  const out = fill(16, 16, (x, y) => {
    if (isA(x, y, PALE)) { rim++; return hash(x >> 1, y >> 1, 80) < 0.22 ? null : FOAM }
    if (isA(x, y, WATER) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => isA(x + a, y + b, PALE)) && hash(x, y, 81) < 0.22) return SPRAY
    return null
  })
  return { out, rim }
}

// ---- under a bridge ----------------------------------------------------------
// The shade a deck throws (the sun north-west, the village's shade): read
// from each deck tile, so it follows a slanted edge. `south`: on the cell
// south of it, under the planks that reach its bottom row; `east`: on the
// cell east of it; `self`: on the water that shows in the tile itself, below
// and beside a slanted beam.
const SHADE = [38, 46, 60, 84]
const DECKS = [...DECK_SKINS, ...DECK_CUT_SKINS, ...DECK_UNDER_SKINS, ...FILLET_SKINS]
function deckShades(name) {
  const src = readPng(path.join(TILES, `${name}.png`)).pixels
  const solid = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && src[(y * 16 + x) * 4 + 3] > 0
  const band = (d, x, y) => (d <= 2 ? SHADE : d === 3 && (x + y) & 1 ? SHADE : null)
  const any = px => px.some((v, i) => i % 4 === 3 && v)
  const south = fill(16, 16, (x, y) => (solid(x, 15) ? band(y + 1, x, y) : null))
  const east = fill(16, 16, (x, y) => (solid(15, y) ? band(x + 1, x, y) : null))
  const self = fill(16, 16, (x, y) => {
    if (solid(x, y)) return null
    let d = 9
    for (let i = 1; i <= 3; i++) if (solid(x, y - i) || solid(x - i, y)) { d = i; break }
    return band(d, x, y)
  })
  return { south: any(south) && south, east: any(east) && east, self: any(self) && self }
}

// ---- write -------------------------------------------------------------------
for (const v of [0, 1]) {
  write(`sc_wt_mid_${v}`, 32, 32, patch(MID, MID_SPECK, v))
  write(`sc_wt_deep_${v}`, 32, 32, patch(DEEP, DEEP_SPECK, v + 2))
  write(`sc_wt_deep_t${v}`, 16, 16, plain(DEEP, DEEP_SPECK, v))
  write(`sc_wt_weed_${v}`, 16, 16, weed(v))
  write(`sc_wt_swash_h${v}`, 16, 16, swash(v, false))
  write(`sc_wt_swash_v${v}`, 16, 16, swash(v, true))
}
STONES.forEach((rows, i) => write(`sc_wt_stone_${i}`, 16, 16, sprite(rows, BED, 12)))
GLINTS.forEach((rows, i) => write(`sc_wt_glint_${i}`, 16, 16, sprite(rows, GLINT, 12)))
for (const c of ['gray', 'brown']) for (const i of [0, 1, 2]) write(`sc_wt_rock_${c}_${i}`, 16, 16, cutOut(`ow_rock_water_${c}_${i}`))
// (many decks throw the same shade: one tile for each shape, numbered, and
// a table of which deck throws which: a generated file the look reads)
const shades = { south: {}, east: {}, self: {} }, shapes = new Map()
for (const name of DECKS) for (const [side, px] of Object.entries(deckShades(name))) {
  if (!px) continue
  const key = px.join(',')
  if (!shapes.has(key)) { shapes.set(key, `sc_wt_shade_${shapes.size}`); write(shapes.get(key), 16, 16, px) }
  shades[side][name] = shapes.get(key)
}
writeFileSync(path.resolve(TILES, '../../data/scenery-water-decks.js'), `// Generated by tools/make-water-tiles.mjs from the deck tiles: the tile of\n// shade each of them throws south, east, or on the water in its own cell.\n// Do not edit.\nexport const DECK_SHADE = ${JSON.stringify(shades, null, 1)}\n`)
const { FOAM_TILES } = await import('../renderer/data/scenery-water.js')
RUSHES.forEach((rows, i) => write(`sc_wt_rush_${i}`, 16, 16, sprite(rows, GROWN)))
CATS.forEach((rows, i) => write(`sc_wt_cat_${i}`, 16, 32, sprite(rows, GROWN, 31, 32)))
PADS.forEach((rows, i) => write(`sc_wt_pad_${i}`, 16, 16, sprite(rows, GROWN, 12)))
write('sc_wt_pile', 16, 16, sprite(PILE, GROWN, 6))
SHELLS.forEach((rows, i) => write(`sc_wt_shell_${i}`, 16, 16, sprite(rows, BEACH, 12)))
WAVES.forEach((rows, i) => write(`sc_wt_wave_${i}`, 16, 16, sprite(rows, SEA, 12)))
CAPS.forEach((rows, i) => write(`sc_wt_cap_${i}`, 16, 16, sprite(rows, SEA, 12)))
let bare = 0
for (const [skin, tile] of Object.entries(FOAM_TILES)) {
  const { out, rim } = foam(skin)
  if (!rim) bare++
  // (a tile with no rim in it still gets its file, clear: the look names one for every sand shore)
  writePng(path.join(TILES, `${tile}.png`), 16, 16, out)
  written.push({ file: `${tile}.png`, piece: out })
}
console.log(`wrote ${written.length} tiles into ${TILES} (${Object.keys(FOAM_TILES).length} of foam, ${bare} of them with no rim to foam)`)

// one picture of them all, eight times the size, on water (the foam on sand's own colour)
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const cols = 16, k = 8, rows = Math.ceil(written.length / cols), W = cols * 17 * k, H = rows * 17 * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([40, 40, 48, 255], p * 4)
  written.forEach(({ file, piece }, n) => {
    const ox = (n % cols) * 17 * k, oy = Math.floor(n / cols) * 17 * k
    const under = hex(/shell/.test(file) ? '#e6dabf' : /sh_e|pile/.test(file) ? WATER : /deep|glint/.test(file) ? (/deep/.test(file) ? WATER : DEEP) : WATER)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const p = piece.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4), a = p[3] / 255
      const px = [0, 1, 2].map(c => Math.round(p[c] * a + under[c] * (1 - a)))
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sheet.set([...px, 255], ((oy + y * k + dy) * W + ox + x * k + dx) * 4)
    }
  })
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1])
}
