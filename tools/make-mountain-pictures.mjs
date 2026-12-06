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
import { readPng } from './png-read.mjs'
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
// ---- the massif: the concept sheet's own heaps of cones, at their size -------
// assets/mountainpass2.png (the sheet the mountain tiles were cut from,
// tools/extract-mountain-tiles.mjs) draws its fill as heaps of cones about
// 62 px across. The tiles shrink a cone to a few pixels; here a heap is kept
// whole and stood as one picture: three cells wide (nearly the size it was
// drawn at), two, or one.
const SHEET = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/mountainpass2.png')
function massif() {
  const src = readPng(SHEET), ch = src.pixels.length / (src.width * src.height)
  const px = (x, y) => { const i = (y * src.width + x) * ch; return [src.pixels[i], src.pixels[i + 1], src.pixels[i + 2]] }
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
  const BG = [21, 24, 29], isArt = (x, y) => far(px(x, y), BG) > 40
  const runs = (n, on) => { const out = []; let start = -1; for (let i = 0; i <= n; i++) { const v = i < n && on(i); if (v && start < 0) start = i; if (!v && start >= 0) { if (i - start >= 40) out.push([start, i - 1]); start = -1 } } return out }
  // the sheet's rows of cells, then the cells of a row (as the tile cutter finds them)
  const bands = runs(src.height, y => { for (let x = 30; x < 95; x += 3) if (isArt(x, y)) return true; return false }).slice(0, 6)
  const cellsOf = ([y0, y1]) => runs(src.width, x => { for (let y = y0; y <= y1; y += 3) if (isArt(x, y)) return true; return false }).map(([x0, x1]) => ({ x0: x0 + 2, y0: y0 + 2, x1: x1 - 2, y1: y1 - 2 }))
  // one cell with its own backdrop keyed out from the border in, cut to what is left
  function heap({ x0, y0, x1, y1 }) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1, ring = []
    for (let x = 0; x < w; x++) ring.push(px(x0 + x, y0), px(x0 + x, y1))
    for (let y = 0; y < h; y++) ring.push(px(x0, y0 + y), px(x1, y0 + y))
    const bd = [0, 1, 2].map(c => ring.map(p => p[c]).sort((a, b) => a - b)[ring.length >> 1])
    const solid = new Uint8Array(w * h).fill(1), stack = []
    for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x)
    for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1)
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w
      if (!solid[p] || far(px(x0 + x, y0 + y), bd) >= 30) continue
      solid[p] = 0
      if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (y > 0) stack.push(p - w); if (y < h - 1) stack.push(p + w)
    }
    // the heap alone: specks the keying left beside it go (whatever is not joined to the largest piece)
    const piece = new Int32Array(w * h), sizes = [0]
    for (let p0 = 0; p0 < w * h; p0++) {
      if (!solid[p0] || piece[p0]) continue
      const id = sizes.length, todo = [p0]
      sizes.push(0)
      piece[p0] = id
      while (todo.length) {
        const p = todo.pop(), x = p % w, y = (p - x) / w
        sizes[id]++
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && solid[q] && !piece[q]) { piece[q] = id; todo.push(q) }
      }
    }
    const main = sizes.indexOf(Math.max(...sizes))
    for (let p = 0; p < w * h; p++) if (piece[p] !== main) solid[p] = 0
    let ax = w, ay = h, bx = -1, by = -1
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid[y * w + x]) { ax = Math.min(ax, x); ay = Math.min(ay, y); bx = Math.max(bx, x); by = Math.max(by, y) }
    return { w: bx - ax + 1, h: by - ay + 1, at: (x, y) => (solid[(ay + y) * w + ax + x] ? px(x0 + ax + x, y0 + ay + y) : null) }
  }
  // a heap drawn `wide` art pixels across on a canvas W x H, standing on its bottom row
  function stand(f, wide, W, H) {
    const k = f.w / wide, tall = Math.min(H - 1, Math.round(f.h / k)), ox = Math.floor((W - wide) / 2), oy = H - 1 - tall
    const out = new Uint8Array(W * H * 4)
    for (let Y = 0; Y < tall; Y++) for (let X = 0; X < wide; X++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let y = Math.floor(Y * k); y < Math.max(Math.floor(Y * k) + 1, Math.floor((Y + 1) * k)); y++) for (let x = Math.floor(X * k); x < Math.max(Math.floor(X * k) + 1, Math.floor((X + 1) * k)); x++) {
        n++
        const c = x < f.w && y < f.h ? f.at(x, y) : null
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++ }
      }
      if (a * 2 >= n) out.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), 255], ((oy + Y) * W + ox + X) * 4)
    }
    return out
  }
  const rows = bands.map(cellsOf)
  const heaps = [...rows[3], ...rows[4]].map(heap)   // the two full rows of heaps
  ;[0, 3, 6, 9, 16, 20].forEach((n, v) => write(`sc_mf_l${v}`, 48, 48, stand(heaps[n], 46, 48, 48)))
  ;[1, 4, 7, 10, 17, 21].forEach((n, v) => write(`sc_mf_m${v}`, 32, 32, stand(heaps[n], 31, 32, 32)))
  ;[2, 5, 8, 11].forEach((n, v) => write(`sc_mf_s${v}`, 16, 16, stand(heaps[n], 16, 16, 16)))
}
massif()
for (let v = 0; v < 2; v++) write(`sc_mf_foot${v}`, 32, 32, foot(['#4a4039', '#3f3631'], v))
// ---- cliffs: a tableland ----------------------------------------------------
// The mass as a raised table of rock seen from the south: a flat top, and a
// face a cell and a half tall along every southern rim. One tile to a cell,
// named for what the cell is (`face`: the mass ends south of it; `brow`: one
// cell further in, half top and half face; `top`), whether the mass ends
// north of it (n), and what lies west and east of it (o open, f face,
// b brow, t top): where the two differ a line is drawn between them.
const CL = { top: '#98a88c', speck: '#88997e', lit: '#b9c7aa', face: '#857362', faceDark: '#6c5b4d', deep: '#54463c' }
const FACE_ROWS = { f: 16, b: 8, t: 0 }
function cliff(kind, n, wt, et, v = 0) {
  const out = new Uint8Array(16 * 16 * 4), ink = hex(INK)
  const hash = (x, y) => { let k = (x * 374761393 + y * 668265263 + v * 1013904223) | 0; k = (k ^ (k >>> 13)) * 1274126177; return ((k ^ (k >>> 16)) >>> 0) / 4294967296 }
  // (a wall one cell thick keeps a strip of top above its face)
  const faceFrom = 16 - (kind === 'f' && n ? 12 : FACE_ROWS[kind])
  const mine = y => (y >= faceFrom ? 'face' : 'top')
  const theirs = (t, y) => (t === 'o' ? 'open' : y >= 16 - FACE_ROWS[t] ? 'face' : 'top')
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const m = mine(y)
    let c
    if (m === 'top') {
      c = faceFrom < 16 && y === faceFrom - 1 ? CL.lit : hash(x >> 1, y >> 1) < 0.1 ? CL.speck : hash(x + 40, y + 9) < 0.02 ? CL.lit : CL.top
    } else {
      // the face: bands two pixels wide, each darker or lighter for a stretch, the foot in shade
      const band = hash(x >> 1, 77 + ((y + (hash(x >> 1, 3) * 6 | 0)) >> 3))
      c = y >= 14 ? CL.deep : band < 0.4 ? CL.faceDark : CL.face
      if (y === faceFrom && faceFrom > 0) c = CL.faceDark
    }
    // a line where this cell and the one beside it differ; and where the top
    // ends in the open (north, or to a side) a lip of rock three pixels
    // thick, so the top reads as walled and not as ground one could step onto
    const side = x === 0 ? wt : x === 15 ? et : null
    if (side && theirs(side, y) !== m) c = INK
    if (m === 'top') {
      const lipW = wt === 'o' && x < 4, lipE = et === 'o' && x > 11, lipN = n && y < 4
      if (lipW || lipE || lipN) {
        const d = Math.min(lipN ? y : 9, lipW ? x : 9, lipE ? 15 - x : 9)
        c = d === 0 ? INK : d === 3 ? CL.deep : d === 1 ? CL.face : CL.faceDark
      }
    }
    if (kind === 'f' && y === 15) c = INK
    out.set([...(c === INK ? ink : hex(c)), 255], (y * 16 + x) * 4)
  }
  return out
}
for (const kind of ['f', 'b', 't']) for (const n of [0, 1]) for (const wt of 'ofbt') for (const et of 'ofbt') write(`sc_cl_${kind}${n}${wt}${et}`, 16, 16, cliff(kind, n, wt, et))
for (const v of [1, 2]) write(`sc_cl_t0tt_${v}`, 16, 16, cliff('t', 0, 't', 't', v))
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
