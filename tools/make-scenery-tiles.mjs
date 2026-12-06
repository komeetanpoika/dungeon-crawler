// Builds the scenery's own art into renderer/assets/tiles/ as 16x16 pieces
// named sc_<picture>_<col>_<row> (renderer/data/scenery.js composes them):
//
//   - the pack's trees in deeper greens and oranges (tones b and c), so a
//     wood has near and far in it and stands off the grass, whose colour the
//     pack's own trees share;
//   - a great fir, two cells wide and three tall, drawn here in the pack's
//     manner (ink outline, a light crown over a dark skirt), per tone;
//   - the floor of a wood: a patch of darker ground with a frayed rim.
//
//   node tools/make-scenery-tiles.mjs [--sheet out.png]   (--sheet: also one picture of them all, to look at)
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

export const INK = '#3f2631'
// light crown, dark skirt: tone a is the pack's own
export const GREEN = { a: ['#84c669', '#479f4a'], b: ['#6ab45a', '#3b8e49'], c: ['#55a352', '#2f7d47'] }
export const AUTUMN = { a: ['#fdbe53', '#e38628'], b: ['#f0a640', '#c96f24'], c: ['#e09035', '#b25c22'] }
const WOOD = ['#bd6c4a', '#eaa56c']
const FLOOR = { green: ['#74b95f', '#69ae58'], autumn: ['#8dbb5c', '#9aa94e'] }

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

// ---- the pack's trees in other tones --------------------------------------
function recolour(src, dst, from, to) {
  const img = readPng(path.join(TILES, `${src}.png`))
  const px = img.pixels, ch = px.length / (img.width * img.height)
  const swap = new Map(from.map((f, i) => [f, hex(to[i])]))
  const out = new Uint8Array(16 * 16 * 4)
  for (let i = 0; i < 256; i++) {
    const a = ch === 4 ? px[i * 4 + 3] : 255
    if (!a) continue
    const rgb = swap.get(key(px[i * ch], px[i * ch + 1], px[i * ch + 2])) ?? [px[i * ch], px[i * ch + 1], px[i * ch + 2]]
    out.set([...rgb, a], i * 4)
  }
  write(dst, 16, 16, out)
}

// ---- the great fir ---------------------------------------------------------
// Tiers from the tip down: [first row, last row, half-width at the first, at the last].
const FIR = { w: 32, h: 48, tiers: [[3, 13, 1, 6], [10, 23, 3, 9], [19, 33, 5, 12], [29, 41, 7, 13]], trunk: [42, 46] }
function fir([light, dark]) {
  const { w, h, tiers, trunk } = FIR
  const body = new Uint8Array(w * h)   // 0 none, 1 light, 2 dark, 3 wood, 4 wood lit
  const cx = w / 2
  // from the lowest tier up, so each skirt hangs over the tier under it
  tiers.map((tier, t) => [tier, t]).reverse().forEach(([[y0, y1, a, b], t]) => {
    for (let y = y0; y <= y1; y++) {
      const f = (y - y0) / (y1 - y0)
      let half = Math.round(a + (b - a) * f)
      // the skirt's hem: rounded in at the last rows, and toothed
      if (y === y1) half -= 2
      if (y === y1 - 1) half -= 1
      for (let x = Math.floor(cx - half); x < Math.ceil(cx + half); x++) {
        const hem = y === y1 && ((x + t) % 4 === 0)
        if (hem && t === tiers.length - 1) continue
        body[y * w + x] = y >= y1 - 2 || (t === tiers.length - 1 && f > 0.5) || hem ? 2 : 1
      }
    }
  })
  // a little of the skirt's colour up in the crown, as the pack's pine has
  for (const [x, y] of [[15, 8], [17, 17], [13, 19], [19, 27], [11, 29], [14, 26], [21, 37], [9, 38]]) if (body[y * w + x] === 1) body[y * w + x] = 2
  for (const [x, y] of [[13, 22], [18, 32], [10, 33], [22, 40], [12, 41]]) if (body[y * w + x] === 2) body[y * w + x] = 1
  for (let y = trunk[0]; y <= trunk[1]; y++) for (let x = cx - 2; x < cx + 2; x++) body[y * w + x] = y === trunk[0] ? 3 : 4
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : body[y * w + x])
  const out = new Uint8Array(w * h * 4)
  const colour = [null, hex(light), hex(dark), hex(WOOD[0]), hex(WOOD[1])], ink = hex(INK)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = at(x, y)
    if (b) { out.set([...colour[b], 255], (y * w + x) * 4); continue }
    // the outline: two pixels to either side, one above and below, as the pack draws it
    const near = at(x - 1, y) || at(x + 1, y) || at(x - 2, y) || at(x + 2, y) || at(x, y - 1) || at(x, y + 1) || at(x - 1, y - 1) || at(x + 1, y - 1) || at(x - 1, y + 1) || at(x + 1, y + 1)
    if (near && y < h - 1) out.set([...ink, 255], (y * w + x) * 4)
  }
  return out
}

// ---- the floor of a wood ---------------------------------------------------
// A patch of darker ground, 32x32, round, its rim frayed by a fixed dither so
// patches side by side run together. `v` turns the fray.
function floor([rim, inner], v) {
  const w = 32, out = new Uint8Array(w * w * 4)
  const hash = (x, y) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 14.5)
    if (d > 1) continue
    if (d > 0.72 && hash(x, y) < (d - 0.72) / 0.28) continue
    const c = d < 0.5 && hash(x + 91, y + 17) < 0.5 ? inner : rim
    out.set([...hex(c), 255], (y * w + x) * 4)
  }
  return out
}

// ---- undergrowth: a fern, 16x16 ---------------------------------------------
const FERN = [
  ['................', '................', '................', '................', '................', '................',
   '................', '....a......a....', '...aba....aba...', '...abba..abba...', '....abbaabba....', '..aa.abbbba.aa..',
   '.abbaabbbbaabba.', '..abbbbccbbbba..', '...aabbccbbaa...', '.....aaaaaa.....'],
  ['................', '................', '................', '................', '................', '................',
   '................', '................', '......a..a......', '.....aba.aba....', '..a..abbabba.a..', '.aba.abbbba.aba.',
   '.abbaabccbaabba.', '..abbbbccbbbba..', '...aabbbbbbaa...', '.....aaaaaa.....'],
]
function fern(rows, [light, dark]) {
  const out = new Uint8Array(16 * 16 * 4), pal = { a: hex('#2f6b3f'), b: hex(dark), c: hex(light) }
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') out.set([...pal[ch], 255], (y * 16 + x) * 4) }))
  return out
}

for (const tone of ['b', 'c']) {
  recolour('ow_tree_pine_top', `sc_pine_${tone}_top`, GREEN.a, GREEN[tone])
  recolour('ow_tree_pine_trunk', `sc_pine_${tone}_trunk`, GREEN.a, GREEN[tone])
  recolour('ow_tree_small', `sc_small_${tone}`, GREEN.a, GREEN[tone])
  recolour('ow_bush_round', `sc_round_${tone}`, GREEN.a, GREEN[tone])
  recolour('ow_tree_autumn_top', `sc_autumn_${tone}_top`, AUTUMN.a, AUTUMN[tone])
  recolour('ow_tree_autumn_trunk', `sc_autumn_${tone}_trunk`, AUTUMN.a, AUTUMN[tone])
  recolour('ow_tree_small_autumn', `sc_asmall_${tone}`, AUTUMN.a, AUTUMN[tone])
}
for (const tone of ['a', 'b', 'c']) {
  write(`sc_fir_${tone}`, FIR.w, FIR.h, fir(GREEN[tone]))
  write(`sc_afir_${tone}`, FIR.w, FIR.h, fir(AUTUMN[tone]))
}
for (const v of [0, 1]) {
  write(`sc_floor_${v}`, 32, 32, floor(FLOOR.green, v))
  write(`sc_afloor_${v}`, 32, 32, floor(FLOOR.autumn, v))
  write(`sc_fern_${v}`, 16, 16, fern(FERN[v], GREEN.b))
}
console.log(`wrote ${written.length} tiles into ${TILES}`)

// one picture of them all, eight times the size, on grass
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const cols = 12, k = 8, rows = Math.ceil(written.length / cols), W = cols * 17 * k, H = rows * 17 * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([0x84, 0xc6, 0x69, 255], p * 4)
  written.forEach(({ piece }, n) => {
    const ox = (n % cols) * 17 * k, oy = Math.floor(n / cols) * 17 * k
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (!piece[(y * 16 + x) * 4 + 3]) continue
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sheet.set(piece.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4), ((oy + y * k + dy) * W + ox + x * k + dx) * 4)
    }
  })
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1], written.map(w => w.file).join(' '))
}
