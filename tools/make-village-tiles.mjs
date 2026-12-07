// Builds the village kit's own art into renderer/assets/tiles/ as 16x16
// tiles named sc_vl_* (renderer/data/scenery-village.js places them):
//
//   - shade: see-through dark laid on whatever ground lies south and east
//     of a building, south of a fence, under a barrel;
//   - a doorstep: grass worn to earth before a door;
//   - ivy for a wall's end, moss for the eaves;
//   - thatch: the pack's red roof with its tiles taken off and reed laid on
//     (the outline, the ridge's shape, the chimney and the gable stay).
//
//   node tools/make-village-tiles.mjs [--sheet out.png]
//
// Everything is worked out from numbers, none of it random: a second run
// writes the same files.
import { readPng } from './png-read.mjs'
import { writePng } from './png-write.mjs'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const key = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }

const written = []
function write(name, rgba) {
  writePng(path.join(TILES, `${name}.png`), 16, 16, rgba)
  written.push({ name, rgba })
}
// a tile from a rule: at(x, y) gives [r, g, b, a] or null
function tile(at) {
  const out = new Uint8Array(16 * 16 * 4)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = at(x, y); if (c) out.set(c, (y * 16 + x) * 4) }
  return out
}

// ---- shade -------------------------------------------------------------------
// One dark, see-through, whatever it lies on; its far edge is every other pixel.
const SHADE = [38, 46, 60, 84]
const DEEP = 4, WIDE = 3                                  // pixels south of a wall, east of one
const edge = (x, y) => ((x + y) & 1 ? SHADE : null)
const south = (x, y, from = 0) => (x < from + y ? null : y < DEEP ? SHADE : y === DEEP ? edge(x, y) : null)
const east = (x, y, from = 0) => (y < from + x ? null : x < WIDE ? SHADE : x === WIDE ? edge(x, y) : null)
const SHADES = {
  sc_vl_sh_s: (x, y) => south(x, y, -16),                 // along a wall's foot
  sc_vl_sh_sl: (x, y) => south(x, y, 0),                  // its west end: the shade starts slanted
  sc_vl_sh_e: (x, y) => east(x, y, -16),                  // along a wall's east side
  sc_vl_sh_et: (x, y) => east(x, y, 0),                   // its north end
  sc_vl_sh_c: (x, y) => (x < WIDE && y < DEEP && x + y < WIDE + DEEP - 2 ? SHADE : null),   // past the south-east corner
  sc_vl_sh_thin: (x, y) => (y < 2 ? SHADE : y === 2 ? edge(x, y) : null),
  sc_vl_sh_blob: (x, y) => { const d = Math.hypot((x - 8.5) / 7, (y - 13.5) / 2.6); return d <= 0.8 ? SHADE : d <= 1 ? edge(x, y) : null },
}

// ---- the doorstep -------------------------------------------------------------
const EARTH = hex('#eaa56c'), EARTH_DARK = hex('#cf8254'), GRASS_DARK = hex('#65a556')
const step = (x, y) => {
  const d = Math.hypot((x - 7.5) / 6.2, y / 6.4)
  if (d > 1.12) return null
  if (d > 0.94) return hash(x, y, 3) < 0.55 ? [...GRASS_DARK, 255] : null
  return [...((x === 5 && y === 3) || (x === 10 && y === 2) ? EARTH_DARK : EARTH), 255]
}

// ---- ivy and moss ---------------------------------------------------------------
const LEAF = { a: '#2f6b3f', b: '#479f4a', c: '#84c669' }
// up the west end of a wall, from its foot (the east end is this mirrored)
const IVY = ['................', '................', '................', '..b.............', '.bcb............', '.abb............', '..ab.b..........', '.bcbbcb.........',
  '.bbabb..........', '..bcb.b.........', '.babbbcb........', '.bcb.abb........', '.abbb.b.........', '..abcb..........', '.bbbab..........', '.abba...........']
const MOSS = [
  ['..b.bb..', '.bcbbcb.', 'bbbabbbb', '.ab.bba.'],
  ['.bb..b.', 'bcbb.cb', '.abbbba'],
]
function sprite(rows, pal, x0 = 0, y0 = 0, mirror = false) {
  return tile((x, y) => {
    const row = rows[y - y0]
    const ch = row?.[mirror ? row.length - 1 - (x - x0) : x - x0]
    return pal[ch] ? [...hex(pal[ch]), 255] : null
  })
}

// ---- thatch ----------------------------------------------------------------------
// The red roof's own colours go, reed comes: a straw body with darker and
// lighter reeds a few pixels long, and a course line every sixth row. The
// ridge's light band becomes the bound ridge of a thatch.
const ROOF_RED = new Set(['#c34b35', '#f28462', '#fcbc8f'])
const RIDGE = { '#c0cbdc': '#b08a3e', '#8b9bb4': '#8a6a2e' }
const REED = { body: '#d1ab55', dark: '#aa8437', light: '#e9cd80', course: '#93702f' }
function reed(x, y, salt) {
  if (y % 6 === 5 && hash(x >> 1, y, salt) > 0.2) return REED.course
  const h = hash(x, y >> 2, salt)
  return h < 0.2 ? REED.dark : h > 0.86 ? REED.light : REED.body
}
function thatch(src, salt, { ridge = true } = {}) {
  const img = readPng(path.join(TILES, `${src}.png`)), px = img.pixels, ch = px.length / (img.width * img.height)
  return tile((x, y) => {
    const i = (y * 16 + x) * ch, a = ch === 4 ? px[i + 3] : 255
    if (!a) return null
    const c = key(px[i], px[i + 1], px[i + 2])
    if (ROOF_RED.has(c)) return [...hex(reed(x, y, salt)), a]
    // (only the band along the top: the chimney's and the gable's stone stay stone)
    if (ridge && y <= 3 && RIDGE[c]) return [...hex(RIDGE[c]), a]
    return [px[i], px[i + 1], px[i + 2], a]
  })
}

// ---- write -----------------------------------------------------------------------
for (const [name, at] of Object.entries(SHADES)) write(name, tile(at))
write('sc_vl_step', tile(step))
write('sc_vl_ivy_l', sprite(IVY, LEAF))
write('sc_vl_ivy_r', sprite(IVY, LEAF, 0, 0, true))
MOSS.forEach((rows, i) => write(`sc_vl_moss_${i}`, sprite(rows, LEAF, 4, 9)))
// (each along a row draws the same reed: the tiles of one roof run together)
for (const p of ['l', 'm', 'r']) write(`sc_vl_thatch_${p}`, thatch(`ow_roof_red_${p}`, 1))
write('sc_vl_thatch_chim', thatch('ow_roof_red_chim', 1, { ridge: false }))
for (const p of ['el', 'em', 'er']) write(`sc_vl_thatch_${p}`, thatch(`ow_roof_red_${p}`, 2, { ridge: false }))
write('sc_vl_thatch_gable', thatch('ow_roof_gable_red', 2, { ridge: false }))
console.log(`wrote ${written.length} tiles into ${TILES}`)

// one picture of them all, twelve times the size, on grass
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const cols = 10, k = 12, rows = Math.ceil(written.length / cols), W = cols * 17 * k, H = rows * 17 * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([0x84, 0xc6, 0x69, 255], p * 4)
  written.forEach(({ rgba }, n) => {
    const ox = (n % cols) * 17 * k, oy = Math.floor(n / cols) * 17 * k
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const s = (y * 16 + x) * 4, a = rgba[s + 3] / 255
      if (!a) continue
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
        const d = ((oy + y * k + dy) * W + ox + x * k + dx) * 4
        for (let c = 0; c < 3; c++) sheet[d + c] = Math.round(rgba[s + c] * a + sheet[d + c] * (1 - a))
      }
    }
  })
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1])
}
