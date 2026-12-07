// Builds the plain ground's own art into renderer/assets/tiles/ as 16x16
// pieces named sc_gr_* (renderer/data/scenery-ground.js composes and places them):
//
//   - the meeting of grass and bare earth, in the manner of the pack's own
//     dirt patch (ow_patch_*: grass two pixels into the earth, a dark line
//     where grass lies north of it), cut by quarter of a cell so that any
//     shape of earth can be edged, and a run of steps becomes a slant;
//   - drifts: round patches of lighter and deeper grass with a frayed rim;
//   - what grows in a meadow: tufts, flowers of four colours (the pack's
//     yellow flower in other hues), tall grass, seed heads, pebbles.
//
//   node tools/make-ground-tiles.mjs [--sheet out.png]   (--sheet: also one picture of them all)
//
// Everything is worked out from numbers, none of it random: a second run
// writes the same files.
import { writePng } from './png-write.mjs'
import { QUARTERS, EDGE_STATES, quarterState } from '../renderer/data/scenery-ground.js'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

// the pack's ground colours
export const GRASS = '#84c669', GRASS_DARK = '#65a556', GRASS_LIGHT = '#8bd87d'
export const EARTH = '#eaa56c', EARTH_DARK = '#cf8254', EARTH_LIGHT = '#fec99c'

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
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }

// ---- where grass meets bare earth ------------------------------------------
// A cell is cut in four quarters. What a quarter of an earth cell shows goes
// by its two neighbours on that corner (A: north or south, B: east or west)
// and the one across the corner (D):
//   out   grass at A and at B: the corner is cut off at 45 degrees
//   sa/sb grass at A (or B) only: a fringe FRINGE pixels deep along that side
//   ta/tb the same, but earth lies across the corner: the grass cell at A (or
//         B) then has earth on two sides and gives up its own corner (wedge),
//         so this fringe runs out towards the corner
// and a quarter of a grass cell with earth at A and at B is a `wedge` of earth.
// The lines are chosen so that out, ta/tb and wedge lie on one 45 degree
// line: a path drawn in steps gets a straight slanted edge.
// (renderer/data/scenery-ground.js holds the rule, `edgeState`, and uses it too.)
export const FRINGE = 2
// now and then the fringe is a pixel deeper, two pixels along: never at the
// ends of a quarter, where it meets the next piece
const bump = (i, v, salt) => (i >= 2 && i <= 5 && hash(i >> 1, salt, v) < 0.3 ? 1 : 0)

// Is pixel (x, y) of cell (cx, cy) grass? `kind(cx, cy)` is 'grass', 'earth' or null.
function grassAt(kind, cx, cy, x, y, v) {
  const me = kind(cx, cy)
  if (me !== 'grass' && me !== 'earth') return null
  const dx = x >= 8 ? 1 : -1, dy = y >= 8 ? 1 : -1
  const a = dy > 0 ? 15 - y : y, b = dx > 0 ? 15 - x : x     // pixels in from side A, from side B
  const u = 7 - b, w = 7 - a                                  // pixels out from the middle lines
  const state = quarterState((ox, oy) => kind(cx + ox, cy + oy), dx, dy)
  const salt = (dx > 0 ? 1 : 0) + (dy > 0 ? 2 : 0)
  switch (state) {
    case 'out': return a + b < 8 + FRINGE
    case 'outr': return Math.hypot(x - 7.5, y - 7.5) > 8 - FRINGE
    case 'sa': return a < FRINGE + bump(u, v, salt)
    case 'sb': return b < FRINGE + bump(w, v, salt + 4)
    case 'ta': return a + u < FRINGE
    case 'tb': return b + w < FRINGE
    case 'wedge': return !(a + b < 7 - FRINGE)
    // rounded: a circle round the middle of the grass cell, FRINGE pixels wider than it
    case 'tar': return Math.hypot(x - 7.5, y - 7.5 - 16 * dy) <= 8 + FRINGE
    case 'tbr': return Math.hypot(x - 7.5 - 16 * dx, y - 7.5) <= 8 + FRINGE
    case 'wedger': return Math.hypot(x - 7.5, y - 7.5) <= 8 + FRINGE
    default: return me === 'grass'
  }
}

// One piece: the quarter `q` in `state`, on a clear tile. Painted: the grass
// that lies on an earth cell, the earth that lies on a grass cell, and the
// dark line of a grass rim that has earth south of it.
function edgePiece(q, state, v) {
  const [dx, dy] = QUARTERS[q]
  // a 3x3 neighbourhood that puts the middle cell's quarter in this state
  const grid = [[null, null, null], [null, null, null], [null, null, null]]
  const set = (ox, oy, k) => { grid[1 + oy][1 + ox] = k }
  const me = state.startsWith('wedge') ? 'grass' : 'earth', other = me === 'grass' ? 'earth' : 'grass'
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) set(ox, oy, me)
  if (state === 'out') { set(0, dy, 'grass'); set(dx, 0, 'grass'); set(dx, dy, 'grass') }
  if (state === 'wedge') { set(0, dy, 'earth'); set(dx, 0, 'earth'); set(dx, dy, 'earth'); set(-dx, dy, 'earth'); set(dx, -dy, 'grass') }
  if (state === 'outr' || state === 'wedger') { set(0, dy, other); set(dx, 0, other); set(dx, dy, other); set(-dx, dy, other); set(dx, -dy, other) }
  if (state === 'sa') { set(-dx, dy, 'grass'); set(0, dy, 'grass'); set(dx, dy, 'grass') }
  if (state === 'sb') { set(dx, -dy, 'grass'); set(dx, 0, 'grass'); set(dx, dy, 'grass') }
  if (state === 'ta') { set(-dx, dy, 'grass'); set(0, dy, 'grass'); set(-dx, 0, 'grass') }
  if (state === 'tar') { set(-dx, dy, 'grass'); set(0, dy, 'grass') }
  if (state === 'tb') { set(dx, -dy, 'grass'); set(dx, 0, 'grass'); set(0, -dy, 'grass') }
  if (state === 'tbr') { set(dx, -dy, 'grass'); set(dx, 0, 'grass') }
  const kind = (cx, cy) => grid[cy]?.[cx] ?? null
  const got = quarterState((ox, oy) => kind(1 + ox, 1 + oy), dx, dy)
  if (got !== state) throw new Error(`the neighbourhood drawn for ${q} ${state} is a ${got}`)
  const g = (X, Y) => grassAt(kind, Math.floor(X / 16), Math.floor(Y / 16), ((X % 16) + 16) % 16, ((Y % 16) + 16) % 16, v)
  const out = new Uint8Array(16 * 16 * 4)
  const x0 = dx > 0 ? 8 : 0, y0 = dy > 0 ? 8 : 0
  for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) {
    const X = 16 + x, Y = 16 + y, here = g(X, Y)
    let c = null
    if (here && g(X, Y + 1) === false && hash(X >> 1, Y, v + 7) < 0.8) c = GRASS_DARK          // shade under grass that lies north
    else if (here && (g(X - 1, Y) === false || g(X + 1, Y) === false) && hash(X, Y >> 1, v + 9) < 0.16) c = GRASS_DARK   // a notch in a side
    else if (me === 'earth' && here) c = GRASS
    else if (me === 'grass' && !here) c = EARTH
    if (c) out.set([...hex(c), 255], (y * 16 + x) * 4)
  }
  return out
}

// ---- drifts: patches of another green ---------------------------------------
// A round patch, 32x32, its rim frayed by a fixed dither so patches side by
// side run together (the manner of the floor of a wood, make-scenery-tiles).
function patch([rim, inner], v) {
  const w = 32, out = new Uint8Array(w * w * 4)
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 14.5)
    if (d > 1) continue
    if (d > 0.6 && hash(x, y, v) < (d - 0.6) / 0.4) continue
    const c = d < 0.55 && hash(x + 91, y + 17, v) < 0.45 ? inner : rim
    out.set([...hex(c), 255], (y * w + x) * 4)
  }
  return out
}
export const DRIFTS = {
  lite: ['#8ccd6f', '#93d375'],    // sunlit grass
  deep: ['#7cbf63', '#75b85e'],    // lusher grass
  lush: ['#74b85d', '#6aae57'],    // rank grass, under the tall stuff
}

// ---- small things, drawn by hand --------------------------------------------
// Rows of a sprite, set on the tile with its bottom row on row `base` and its
// middle on the tile's. Letters name colours in `pal`.
function sprite(rows, pal, base = 15) {
  const out = new Uint8Array(16 * 16 * 4)
  const w = Math.max(...rows.map(r => r.length)), x0 = Math.floor((16 - w) / 2), y0 = base - rows.length + 1
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (pal[ch]) out.set([...hex(pal[ch]), 255], ((y0 + r) * 16 + x0 + c) * 4) }))
  return out
}
const GREENS = { L: GRASS_LIGHT, D: GRASS_DARK }
// the pack's own tufts (ow_grass_1), one to a picture, and two more
const TUFTS = [
  ['LL.LL', 'LL.LL', 'DD.DD', '..D..'],
  ['D.D', '.D.'],
  ['L...L', 'D.L.D', '.DDD.'],
  ['.L.', 'LD.', 'D.L', '.DD'],
]
// the pack's flower (ow_grass_2): petals P, their shade o, heart W, leaf D
const FLOWER = ['..PP..', '.oPPo.', 'PPWWPP', 'PPWWPP', 'DoPPoD', '..PP..', '..DD..']
const BUD = ['.P.', 'PWP', '.P.', '.D.']
export const FLOWERS = {
  y: { P: '#fdbe53', o: '#e38628', W: '#ffffff' },   // the pack's own
  w: { P: '#f7f3e6', o: '#cfc8b0', W: '#fdbe53' },
  p: { P: '#f7b3c5', o: '#e86a92', W: '#fff3c4' },
  b: { P: '#9fd0f0', o: '#5b93cf', W: '#ffffff' },
}
// tall grass: a soft outline (a), blades (b, c), seed heads (s)
const TALL_PAL = { a: '#3b8e49', b: '#55a352', c: '#74bc5e', s: '#e6d28a', t: '#c9ae5e' }
const TALL = [
  ['...a....a....', '..aca..aca.a.', '..aba..abaaca', '.a.abaabb.aba', 'aca.abbbbabba', 'abbaabbcbbba.', '.abbbbccbbba.', '..aabbccbbaa.', '....aaaaaa...'],
  ['....a...', '.a.aca..', 'acaaba.a', 'abaabaac', '.abbbbab', '.abbcbba', '..abcba.', '...aaa..'],
  ['..a...a..', '.aca.aca.', '.abaaaba.', 'a.abbba.a', 'ca.abbaac', 'baabbcbab', '.abbccbba', '..aabbaa.', '...aaaa..'],
]
const SEED = [
  ['.s...s...', '.t..sts..', '.a..ata.s', '.a...a..t', 'aca..a.aa', 'abaaacaa.', '.abbabba.', '..aabaa..', '...aaa...'],
  ['...s...', '..sts..', '...t.s.', '.s.a.t.', '.t.a.a.', '.aacaa.', '.abbba.', '..aaa..'],
]
const PEBBLES = [
  ['.hh..', 'hgg.h', '.kk.k'],
  ['hh.', 'gg.', 'kk.'],
]
const PEBBLE_PAL = { h: '#d7dce0', g: '#a9b2b8', k: '#6f8a66' }
// on bare earth: a stone with its shade and trodden specks, as the pack's
// earth has them, and a sprig of grass
const EARTH_BITS = [
  ['ll', 'll', 'dd'],
  ['d..', '...', '..d'],
  ['dd.', 'dd.', '...', '..d'],
]
const EARTH_PAL = { l: EARTH_LIGHT, d: EARTH_DARK }
const SPRIG = ['G.G', 'DGD', '.D.']

// ---- write -------------------------------------------------------------------
for (const q of Object.keys(QUARTERS)) for (const state of EDGE_STATES) for (const v of [0, 1]) write(`sc_gr_${q}_${state}${v}`, 16, 16, edgePiece(q, state, v))
for (const [name, tones] of Object.entries(DRIFTS)) for (const v of [0, 1]) write(`sc_gr_${name}_${v}`, 32, 32, patch(tones, v))
TUFTS.forEach((rows, i) => write(`sc_gr_tuft_${i}`, 16, 16, sprite(rows, GREENS, 12)))
for (const [c, pal] of Object.entries(FLOWERS)) {
  write(`sc_gr_fl_${c}0`, 16, 16, sprite(FLOWER, { ...pal, D: GRASS_DARK }, 12))
  write(`sc_gr_fl_${c}1`, 16, 16, sprite(BUD, { ...pal, D: GRASS_DARK }, 11))
}
TALL.forEach((rows, i) => write(`sc_gr_tall_${i}`, 16, 16, sprite(rows, TALL_PAL)))
SEED.forEach((rows, i) => write(`sc_gr_seed_${i}`, 16, 16, sprite(rows, TALL_PAL)))
PEBBLES.forEach((rows, i) => write(`sc_gr_peb_${i}`, 16, 16, sprite(rows, PEBBLE_PAL, 12)))
EARTH_BITS.forEach((rows, i) => write(`sc_gr_bit_${i}`, 16, 16, sprite(rows, EARTH_PAL, 11)))
write('sc_gr_sprig', 16, 16, sprite(SPRIG, { G: GRASS, D: GRASS_DARK }, 11))
console.log(`wrote ${written.length} tiles into ${TILES}`)

// one picture of them all, eight times the size, on grass and on earth by turns
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const cols = 16, k = 8, rows = Math.ceil(written.length / cols), W = cols * 17 * k, H = rows * 17 * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([40, 40, 48, 255], p * 4)
  written.forEach(({ file, piece }, n) => {
    const ox = (n % cols) * 17 * k, oy = Math.floor(n / cols) * 17 * k
    const under = hex(/_wedger?\d|_(lite|deep|lush)_|tuft|_fl_|tall|seed|peb/.test(file) ? GRASS : EARTH)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const px = piece[(y * 16 + x) * 4 + 3] ? piece.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4) : [...under, 255]
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sheet.set(px, ((oy + y * k + dy) * W + ox + x * k + dx) * 4)
    }
  })
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1])
}
