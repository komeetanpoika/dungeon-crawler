// Builds the mountain art of the scenery looks into renderer/assets/tiles/
// as 16x16 pieces named sc_<picture>_<col>_<row> (a picture of one tile:
// sc_<picture>), which renderer/data/scenery.js composes:
//
//   peaks   sc_pk_*   peaks in the pack's manner (flat greys, an ink
//                     outline, lit from the top left), in three sizes, the
//                     great ones under snow; and the dark foot they stand on
//
//   node tools/make-mountain-pictures.mjs [--sheet out.png]   (--sheet: also one picture of them all, to look at)
//
// Everything is worked out from numbers, none of it random: a second run
// writes the same files.
import { writePng } from './png-write.mjs'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const INK = '#3f2631'

// numbers that look random and are not: the same for the same seed
function dice(seed) {
  let s = (seed * 2654435761) >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let t = s ^ (s >>> 15); t = Math.imul(t, 0x2c1b3c6d)
    t ^= t >>> 12; t = Math.imul(t, 0x297a2d39)
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296
  }
}

const written = [], pictures = []
function write(name, w, h, rgba) {
  pictures.push({ name, w, h, rgba })
  // a picture larger than a tile goes out as 16x16 pieces; an empty piece is not written
  for (let r = 0; r < h / 16; r++) for (let c = 0; c < w / 16; c++) {
    const piece = new Uint8Array(16 * 16 * 4)
    let any = false
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const s = ((r * 16 + y) * w + c * 16 + x) * 4
      if (rgba[s + 3]) any = true
      piece.set(rgba.subarray(s, s + 4), (y * 16 + x) * 4)
    }
    // (written even when empty: data/scenery.js names every piece of a mountain picture)
    void any
    const file = w === 16 && h === 16 ? `${name}.png` : `${name}_${c}_${r}.png`
    writePng(path.join(TILES, file), 16, 16, piece)
    written.push(file)
  }
}

// A body of colour codes (0 nothing) painted with a palette and given the
// pack's outline: two pixels of ink to either side, one above and below.
function inked(body, w, h, palette, { foot = true } = {}) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : body[y * w + x])
  const out = new Uint8Array(w * h * 4), ink = hex(INK)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = at(x, y)
    if (b) { out.set([...palette[b], 255], (y * w + x) * 4); continue }
    const near = at(x - 1, y) || at(x + 1, y) || at(x - 2, y) || at(x + 2, y) || at(x, y - 1) || (foot && at(x, y + 1)) || at(x - 1, y - 1) || at(x + 1, y - 1) || (foot && (at(x - 1, y + 1) || at(x + 1, y + 1)))
    if (near) out.set([...ink, 255], (y * w + x) * 4)
  }
  return out
}

// ---- peaks -----------------------------------------------------------------
// The pack's own rock greys, and two more: a mid tone and a deep one.
const ROCK = { lit: '#b9c4c5', light: '#a8b6b7', mid: '#8f9c9d', dark: '#757f7f', deep: '#5f696b', snow: '#ffffff', snowDark: '#d3e0e6' }
const PEAK_PAL = [null, hex(ROCK.light), hex(ROCK.dark), hex(ROCK.lit), hex(ROCK.deep), hex(ROCK.snow), hex(ROCK.snowDark), hex(ROCK.mid)]
const LIGHT = 1, DARK = 2, LIT = 3, DEEP = 4, SNOW = 5, SNOWDARK = 6, MID = 7

// One horn of a peak: a jagged triangle from its tip (px, py) down to the
// row `base`, `half` wide there, the ridge running down from the tip; left
// of the ridge in the light, right of it in shade.
function horn(body, w, h, roll, { px, py, base, half, snow = 0, lean = 0, bend = 0.9 }) {
  let nl = 0, nr = 0, ridge = px, hold = 0
  for (let y = py; y <= base; y++) {
    const t = (y - py) / Math.max(1, base - py)
    // steep at the tip, flaring at the foot
    const reach = 0.6 + Math.pow(t, bend) * (half - 0.6)
    if (hold-- <= 0) { nl = Math.round((roll() - 0.5) * 2.4 * Math.min(1, t * 3)); nr = Math.round((roll() - 0.5) * 2.4 * Math.min(1, t * 3)); hold = 1 + Math.floor(roll() * 3); ridge += roll() < 0.5 ? 0 : (roll() < 0.5 + lean ? 1 : -1) }
    const x0 = Math.round(px - reach + nl), x1 = Math.round(px + reach + nr)
    ridge = Math.max(x0 + 1, Math.min(x1 - 1, ridge))
    // the snow line: a zigzag under the tip
    const line = py + snow + ((y + px) % 2)
    for (let x = Math.max(1, x0); x <= Math.min(w - 2, x1); x++) {
      if (y < 0 || y >= h) continue
      const lit = x < ridge
      const snowy = snow && y <= line - Math.abs((x % 4) - 1.5) + 1
      body[y * w + x] = snowy ? (lit ? SNOW : SNOWDARK) : lit ? LIGHT : DARK
    }
  }
}
// The marks on a peak's faces: a few streaks of the next tone, running down
// and away from the ridge, so a face is not one flat field.
function streaks(body, w, h, roll, n) {
  for (let i = 0; i < n * 6; i++) {
    let x = 2 + Math.floor(roll() * (w - 4)), y = 3 + Math.floor(roll() * (h - 6))
    const c = body[y * w + x]
    if (c !== LIGHT && c !== DARK) continue
    const to = c === LIGHT ? (roll() < 0.6 ? MID : LIT) : DEEP, dir = c === LIGHT ? -1 : 1, len = 2 + Math.floor(roll() * (w > 20 ? 5 : 3))
    for (let k = 0; k < len; k++) {
      if (body[y * w + x] === c) body[y * w + x] = to
      y++
      if (k % 2) x += dir
      if (y >= h - 1 || x < 1 || x >= w - 1) break
    }
  }
}
function peak(w, h, seed, { snow = 0, horns = 1, top = 2, bend = 0.9 } = {}) {
  const roll = dice(seed), body = new Uint8Array(w * h)
  const base = h - 2, cx = w / 2 - 0.5
  const px = Math.round(cx + (roll() - 0.5) * w * 0.16)
  // the shoulders first (behind), then the main horn over them
  const list = []
  for (let i = 1; i < horns; i++) {
    const side = i % 2 ? 1 : -1, off = (0.2 + roll() * 0.12) * w * side
    list.push({ px: Math.round(cx + off), py: Math.round(2 + h * (0.28 + roll() * 0.2)), base, half: w * (0.2 + roll() * 0.06), snow: 0, lean: side * 0.2 })
  }
  for (const s of list) horn(body, w, h, roll, s)
  horn(body, w, h, roll, { px, py: top, base, half: w * (horns > 1 ? 0.34 : 0.44) - 1, snow, bend })
  streaks(body, w, h, roll, Math.round(w / 8))
  // the foot: its last row drawn in, so it does not end on a ruled line
  for (let x = 0; x < w; x++) if (roll() < 0.3) body[base * w + x] = 0
  return inked(body, w, h, PEAK_PAL)
}

// The dark foot a range stands on: a round patch 32x32, its rim frayed by a
// fixed dither so patches side by side run together (as the floor of a wood).
function foot(colours, v) {
  const w = 32, out = new Uint8Array(w * w * 4)
  const hash = (x, y) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5)
    if (d > 1) continue
    if (d > 0.8 && hash(x, y) < (d - 0.8) / 0.2) continue
    const c = hash(x + 91, y + 17) < 0.12 ? colours[1] : colours[0]
    out.set([...hex(c), 255], (y * w + x) * 4)
  }
  return out
}

for (let v = 0; v < 4; v++) write(`sc_pk_s${v}`, 16, 16, peak(16, 16, 11 + v, { top: 3 + (v % 3), bend: 0.55 }))
for (let v = 0; v < 4; v++) write(`sc_pk_m${v}`, 32, 32, peak(32, 32, 31 + v, { horns: v % 2 ? 2 : 1, top: 2 + 3 * (v >> 1), bend: [0.65, 0.9, 0.75, 1][v] }))
for (let v = 0; v < 2; v++) write(`sc_pk_n${v}`, 32, 32, peak(32, 32, 51 + v, { horns: 1 + v, snow: 7 }))
for (let v = 0; v < 3; v++) write(`sc_pk_l${v}`, 48, 48, peak(48, 48, 71 + v, { horns: 2 + (v % 2), snow: 11 }))
for (let v = 0; v < 2; v++) write(`sc_pk_foot${v}`, 32, 32, foot(['#6a6f6f', '#5f6465'], v))
console.log(`wrote ${written.length} tiles into ${TILES}`)

// one picture of them all, six times the size, on the mountain's own ground colour
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const k = 6, pad = 4
  const W = pictures.reduce((n, p) => n + p.w + pad, pad) * k, H = (Math.max(...pictures.map(p => p.h)) + 2 * pad) * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([0x7c, 0x6c, 0x5e, 255], p * 4)
  let ox = pad
  for (const p of pictures) {
    const oy = H / k - pad - p.h
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const s = (y * p.w + x) * 4
      if (!p.rgba[s + 3]) continue
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sheet.set(p.rgba.subarray(s, s + 4), (((oy + y) * k + dy) * W + (ox + x) * k + dx) * 4)
    }
    ox += p.w + pad
  }
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1])
}
