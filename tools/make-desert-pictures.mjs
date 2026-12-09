// Builds the desert's art of the scenery looks (round 8) into
// renderer/assets/tiles/ as 16x16 pieces named sc_ds_* (a picture larger than
// a tile: sc_ds_<picture>_<col>_<row>), which renderer/data/scenery-desert.js
// composes and places:
//
//   what stands   saguaros one, two and three cells tall, organ pipes, barrel
//                 cacti, prickly pear, date palms with a whole crown,
//                 boulders: in the hand of the game's trees and peaks (flat
//                 tones, an ink outline, lit from the top left)
//   the ground    a trodden trail and the pieces that mend its edge against
//                 the sand (the rule of data/scenery-ground.js, by quarter of
//                 a cell), every hardpan tile again in baked clay, drifts of
//                 paler and warmer sand, gravel, wind ripples, dry tufts; the
//                 trail's colour thinning out over a path of earth
//   shade         under what stands (the sun is in the north-west, as in the
//                 village: data/scenery-village.js)
//
//   node tools/make-desert-pictures.mjs [--sheet out.png]   (--sheet: also one picture of them all)
//
// Everything is worked out from numbers, none of it random: a second run
// writes the same files.
import { writePng } from './png-write.mjs'
import { readPng } from './png-read.mjs'
import { QUARTERS, EDGE_STATES, quarterState } from '../renderer/data/scenery-ground.js'
import { HARDPAN_SKINS, HARDPAN_EDGES } from '../renderer/wilds/desert-art.js'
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
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }

const written = [], pictures = []
function write(name, w, h, rgba, on = 'sand') {
  pictures.push({ name, w, h, rgba, on })
  // a picture larger than a tile goes out as 16x16 pieces (written even when
  // empty: data/scenery-desert.js names every piece of a picture)
  for (let r = 0; r < h / 16; r++) for (let c = 0; c < w / 16; c++) {
    const piece = new Uint8Array(16 * 16 * 4)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const s = ((r * 16 + y) * w + c * 16 + x) * 4
      piece.set(rgba.subarray(s, s + 4), (y * 16 + x) * 4)
    }
    const file = w === 16 && h === 16 ? `${name}.png` : `${name}_${c}_${r}.png`
    writePng(path.join(TILES, file), 16, 16, piece)
    written.push(file)
  }
}

// ---- a body of colour codes, and its outline ----------------------------------
const mk = (w, h) => ({ w, h, b: new Uint8Array(w * h) })
const put = (p, x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < p.w && y < p.h) p.b[y * p.w + x] = c }
const at = (p, x, y) => (x < 0 || y < 0 || x >= p.w || y >= p.h ? 0 : p.b[y * p.w + x])
// painted with a palette (code -> '#rrggbb') and given the pack's outline: a
// pixel of ink round it (`open`: codes that take no outline: a flower, a spine)
function inked(p, pal, { foot = true, open = [] } = {}) {
  const { w, h } = p, out = new Uint8Array(w * h * 4), ink = hex(INK)
  const solid = (x, y) => { const c = at(p, x, y); return c && !open.includes(c) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(p, x, y)
    if (c) { out.set([...hex(pal[c]), 255], (y * w + x) * 4); continue }
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || (foot && solid(x, y + 1))) out.set([...ink, 255], (y * w + x) * 4)
  }
  return out
}
const plain = (p, pal) => { const out = new Uint8Array(p.w * p.h * 4); for (let i = 0; i < p.b.length; i++) if (p.b[i]) out.set([...hex(pal[p.b[i]]), 255], i * 4); return out }

// ---- cacti ---------------------------------------------------------------------
// the pack's cactus greens and one deeper; a flower's yellow and pink, a fruit's red
const CACTUS = [null, '#88bd32', '#7bad2c', '#648c32', '#4f7a2e', '#ffe680', '#f08aa8', '#d04648']
const LIT = 1, MID = 2, DARK = 3, DEEP = 4, YEL = 5, PINK = 6, RED = 7
// One limb: columns x0..x1 from row y0 down to y1, its top rounded: lit down
// its left side, ribbed, deep down its right.
function limb(p, x0, x1, y0, y1) {
  const n = x1 - x0 + 1
  for (let x = x0; x <= x1; x++) {
    const i = x - x0
    const c = i === 0 ? LIT : i === n - 1 ? DEEP : (n >= 6 ? i % 3 === 2 : i % 2 === 0) ? DARK : MID
    const cut = n >= 6 ? (i === 0 || i === n - 1 ? 2 : i === 1 || i === n - 2 ? 1 : 0) : n >= 3 ? (i === 0 || i === n - 1 ? 1 : 0) : 0
    for (let y = y0 + cut; y <= y1; y++) put(p, x, y, c)
  }
}
// an arm: out of the trunk at row `ya` to the side `dir`, `reach` pixels, then up to row `top`
function arm(p, edge, dir, ya, reach, top, aw) {
  const xo = edge + dir * reach                       // the arm's outer column
  const x0 = dir > 0 ? xo - aw + 1 : xo, x1 = x0 + aw - 1
  for (let y = ya; y < ya + aw; y++) for (let x = Math.min(edge, xo); x <= Math.max(edge, xo); x++) put(p, x, y, y === ya + aw - 1 ? DARK : MID)
  limb(p, x0, x1, top, ya + aw - 1)
  put(p, xo, ya + aw - 1, 0)                          // the elbow rounded
}
function saguaro(w, h, seed, { tw = 5, aw = 3, arms = 2 } = {}) {
  const roll = dice(seed), p = mk(w, h)
  const x0 = Math.round(w / 2 - tw / 2), x1 = x0 + tw - 1, top = 1, base = h - 2
  limb(p, x0, x1, top, base)
  const sides = roll() < 0.5 ? [-1, 1] : [1, -1]
  for (let i = 0; i < arms; i++) {
    const dir = sides[i % 2], span = base - top
    const ya = Math.round(top + span * (i === 0 ? 0.42 + roll() * 0.1 : 0.58 + roll() * 0.12))
    const reach = Math.min(dir < 0 ? x0 - 1 : w - 2 - x1, aw + 1 + (w > 16 ? 2 + Math.floor(roll() * 2) : 0))
    const up = Math.round(span * (0.2 + roll() * 0.16))
    arm(p, dir < 0 ? x0 : x1, dir, ya, reach, ya - up, aw)
  }
  put(p, x0 + (tw >> 1), top, YEL)                    // a flower on its crown
  if (roll() < 0.6) put(p, x0 + (tw >> 1) - 1, top, PINK)
  return inked(p, CACTUS, { open: [YEL, PINK] })
}
// organ pipes: a clump of thin columns out of one foot, the tallest in the middle
function pipes(w, h, seed) {
  const roll = dice(seed), p = mk(w, h), base = h - 2
  // (three pixels of stem and one of air: the ink between them makes them stems)
  const n = 3 + Math.floor(roll() * 2), span = h - 5, x0 = Math.floor((w - (n * 4 - 1)) / 2)
  const tallest = Math.floor(roll() * n)
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 4
    // (no neat gable: each its own height, the tallest wherever it falls)
    const top = base - Math.round(span * (i === tallest ? 1 : 0.42 + roll() * 0.42))
    limb(p, x, x + 2, top, base)
    if (roll() < 0.6) put(p, x + 1, top, YEL)
  }
  return inked(p, CACTUS, { open: [YEL] })
}
// a barrel cactus: a ribbed ball, flowers in a ring on its crown
function barrel(seed, { r = 4.5, cx = 7.5, body = null, cy = 10 } = {}) {
  const roll = dice(seed), p = body ?? mk(16, 16)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = (x - cx) / r, dy = (y - cy) / (r * 1.05)
    if (dx * dx + dy * dy > 1) continue
    const i = Math.round(x - cx + 8)
    put(p, x, y, dx < -0.62 ? LIT : dx > 0.6 ? DEEP : i % 2 ? DARK : MID)
  }
  const top = Math.round(cy - r * 1.05)
  const f = roll() < 0.5 ? PINK : YEL
  put(p, cx - 0.5, top, f); put(p, cx + 0.5, top, f)
  if (r > 4) put(p, cx - 0.5 + (roll() < 0.5 ? -2 : 2), top + 1, f)
  return p
}
// prickly pear: flat pads grown one on another, fruit along their rims
function pear(w, h, seed, n) {
  const roll = dice(seed), p = mk(w, h)
  const pads = [{ x: w / 2 - 0.5 + (roll() - 0.5) * 2, y: h - 5.5, rx: 3.4, ry: 3.6 }]
  for (let i = 1; i < n; i++) {
    const from = pads[Math.floor(roll() * Math.min(pads.length, 3 + i / 2))]
    const a = -Math.PI / 2 + (roll() - 0.5) * 2.4, d = 4.6 + roll() * 1.6
    const pad = { x: from.x + Math.cos(a) * d * 1.15, y: from.y + Math.sin(a) * d * 0.85, rx: 2.6 + roll() * 0.9, ry: 3 + roll() * 0.9 }
    if (pad.x - pad.rx < 1.5 || pad.x + pad.rx > w - 2.5 || pad.y - pad.ry < 1.5 || pad.y + pad.ry > h - 2) { continue }
    pads.push(pad)
  }
  // (the far ones first: a pad lower on the picture stands before one higher up)
  pads.sort((a, b) => a.y - b.y)
  for (const d of pads) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ex = (x - d.x) / d.rx, ey = (y - d.y) / d.ry, q = ex * ex + ey * ey
      if (q > 1) continue
      // a pad's rim against the one behind it is dark, its top left lit
      put(p, x, y, q > 0.62 ? (ex + ey > 0.25 ? DEEP : ex + ey < -0.5 ? LIT : DARK) : (x + y) % 3 === 0 && q < 0.4 ? DARK : MID)
    }
    if (roll() < 0.7) put(p, d.x + (roll() - 0.5) * d.rx, d.y - d.ry, RED)
    if (roll() < 0.35) put(p, d.x - d.rx * 0.7, d.y - d.ry * 0.7, roll() < 0.5 ? RED : YEL)
  }
  return inked(p, CACTUS, { open: [RED, YEL] })
}

// ---- palms ---------------------------------------------------------------------
// the game's own palm colours (the tree pack's greens, the date palm's trunk)
const PALM = [null, '#9bd876', '#84c669', '#479f4a', '#2f7a3c', '#b48355', '#8f673f', '#6f4f33', '#c66527', '#e9ac35']
const P_LIT = 1, P_LEAF = 2, P_DARK = 3, P_DEEP = 4, T_LIT = 5, T_MID = 6, T_DARK = 7, DATE = 8, DATE_LIT = 9
// one frond: an arc out from (cx, cy) along angle a, sagging; its ribs hang
// under it like a comb
function frond(p, cx, cy, a, len, sag, back) {
  const steps = Math.round(len * 2)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = cx + Math.cos(a) * len * t, y = cy + Math.sin(a) * len * t * 0.8 + sag * t * t
    const th = t < 0.15 ? 2 : t < 0.8 ? 3 : t < 0.93 ? 2 : 1
    for (let k = 0; k < th; k++) put(p, x, y + k - (th >> 1), k === 0 ? (back ? P_LEAF : P_LIT) : k === th - 1 && th > 1 ? (back ? P_DEEP : P_DARK) : back ? P_DARK : P_LEAF)
    // leaflets, every other pixel along it
    if (t > 0.2 && Math.round(x) % 2 === 0) put(p, x, y + (th >> 1) + 1, back ? P_DEEP : P_DARK)
  }
}
function palm(w, h, seed, { crownY, len, lean = 0 }) {
  const roll = dice(seed), p = mk(w, h), base = h - 2
  const cx = w / 2 - 0.5 + lean
  // the trunk: three pixels wide, four at its foot, leaning a little, ringed
  for (let y = base; y >= crownY; y--) {
    const t = (base - y) / (base - crownY)
    const x = w / 2 - 0.5 + lean * Math.sin(t * Math.PI / 2) + Math.sin(t * 3 + seed) * 0.6
    const wide = y > base - 2 ? 2 : 1.5
    for (let dx = -wide; dx <= wide; dx++) {
      const xx = Math.round(x + dx)
      put(p, xx, y, y % 3 === 0 ? T_DARK : dx < -0.6 ? T_LIT : dx > 0.6 ? T_DARK : T_MID)
    }
  }
  // the fronds: those that stand up behind first, then the ones that hang before them
  const up = [-2.2, -1.57 + (roll() - 0.5) * 0.3, -0.95]
  const out = [-3.0, -2.62, -0.52, -0.14, Math.PI + 0.35, -0.35 + Math.PI * 2 * 0 + 0.7]
  for (const a of up) frond(p, cx, crownY, a + (roll() - 0.5) * 0.15, len * (0.8 + roll() * 0.15), len * 0.25, true)
  for (const a of out) frond(p, cx, crownY, a + (roll() - 0.5) * 0.12, len * (0.92 + roll() * 0.12), len * (a > 0 && a < Math.PI ? 0.25 : 0.55), false)
  // the heart, and a bunch of dates under it
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(p, cx + dx, crownY + dy, dy < 0 ? P_LEAF : P_DARK)
  for (const [dx, dy, c] of [[-2, 2, DATE], [-1, 3, DATE], [-2, 3, DATE_LIT], [2, 2, DATE], [2, 3, DATE]]) put(p, cx + dx, crownY + dy, c)
  return inked(p, PALM)
}

// ---- rocks -----------------------------------------------------------------------
// the pack's rock browns and one deeper, and the sandstone's banding
const STONE = [null, '#c8a480', '#b98b5e', '#8f673f', '#6f4f33', '#a8744a', '#dcbf9d']
const S_LIT = 1, S_MID = 2, S_DARK = 3, S_DEEP = 4, S_BAND = 5, S_TOP = 6
// a boulder: a lump with a flat foot, lit from the top left in facets, banded like the outcrops
function boulder(p, seed, cx, cy, rx, ry) {
  const roll = dice(seed)
  const lump = Array.from({ length: 8 }, () => 0.82 + roll() * 0.3)
  const rAt = a => { const k = ((a + Math.PI) / (2 * Math.PI)) * 8, i = Math.floor(k) % 8, f = k - Math.floor(k); return lump[i] * (1 - f) + lump[(i + 1) % 8] * f }
  const foot = cy + ry * 0.72
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (y > foot) continue
    const ex = (x - cx) / rx, ey = (y - cy) / ry, d = Math.hypot(ex, ey)
    if (d > rAt(Math.atan2(ey, ex))) continue
    // light from the top left, broken into facets three pixels across
    const light = -(ex * 0.65 + ey * 0.8) + (hash(Math.floor((x + y) / 3), Math.floor((x - y) / 4), seed) - 0.5) * 0.5
    let c = light > 0.42 ? S_LIT : light > -0.12 ? S_MID : light > -0.6 ? S_DARK : S_DEEP
    if (c === S_LIT && ey < -0.55 && hash(x >> 1, y, seed + 3) < 0.5) c = S_TOP
    if ((c === S_MID || c === S_LIT) && rx > 6 && (y + Math.round(Math.sin(x / 3 + seed) * 0.8)) % 5 === 0) c = S_BAND
    put(p, x, y, c)
  }
}
function rock(w, h, seed, lumps) {
  const p = mk(w, h)
  for (const [i, l] of lumps.entries()) boulder(p, seed * 7 + i, ...l)
  return inked(p, STONE)
}

// The village's shade (tools/make-village-tiles.mjs): one see-through dark, its far edge dithered.
const SHADE = [38, 46, 60, 84]
function shadeOf(w, h, inside) {
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = inside(x, y)
    if (d <= 0.8 || (d <= 1 && (x + y) & 1)) out.set(SHADE, (y * w + x) * 4)
  }
  return out
}

// ---- the trail and its edge against the sand -----------------------------------------
export const SAND = '#e6dabf', SAND_DARK = '#d9caa9', SAND_LIGHT = '#eee6d2'
export const TRAIL = '#dfc69c', TRAIL_DARK = '#cdb083', TRAIL_LIGHT = '#eadbb8'
function trail(v) {
  const out = new Uint8Array(16 * 16 * 4)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const r = hash(x, y, v + 40)
    // trodden: flecks of darker and lighter, and here and there the print of a foot
    const c = r < 0.035 ? TRAIL_DARK : r > 0.975 ? TRAIL_LIGHT : TRAIL
    out.set([...hex(c), 255], (y * 16 + x) * 4)
  }
  for (const [x, y] of v ? [[4, 3], [11, 10]] : [[10, 4], [3, 11]]) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [1, 2]]) out.set([...hex(TRAIL_DARK), 255], ((y + dy) * 16 + x + dx) * 4)
  return out
}
// Where a trodden trail runs on as a path of earth (the green lands' orange): the trail's
// colour thinning out over the earth cell from the side the trail lies on, in an ordered dither.
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
function fade(side) {
  const out = new Uint8Array(16 * 16 * 4)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = side === 'n' ? y : side === 's' ? 15 - y : side === 'w' ? x : 15 - x
    if (1 - d / 13 > (BAYER[y & 3][x & 3] + 0.5) / 16) out.set([...hex(hash(x, y, 43) < 0.04 ? TRAIL_DARK : TRAIL), 255], (y * 16 + x) * 4)
  }
  return out
}
// (the geometry of tools/make-ground-tiles.mjs: `sand` plays the grass, the trail the earth)
const FRINGE = 2
const bump = (i, v, salt) => (i >= 2 && i <= 5 && hash(i >> 1, salt, v) < 0.3 ? 1 : 0)
function sandAt(kind, cx, cy, x, y, v) {
  const me = kind(cx, cy)
  if (me !== 'grass' && me !== 'earth') return null
  const dx = x >= 8 ? 1 : -1, dy = y >= 8 ? 1 : -1
  const a = dy > 0 ? 15 - y : y, b = dx > 0 ? 15 - x : x
  const u = 7 - b, w = 7 - a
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
    case 'tar': return Math.hypot(x - 7.5, y - 7.5 - 16 * dy) <= 8 + FRINGE
    case 'tbr': return Math.hypot(x - 7.5 - 16 * dx, y - 7.5) <= 8 + FRINGE
    case 'wedger': return Math.hypot(x - 7.5, y - 7.5) <= 8 + FRINGE
    default: return me === 'grass'
  }
}
function edgePiece(q, state, v) {
  const [dx, dy] = QUARTERS[q]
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
  const g = (X, Y) => sandAt(kind, Math.floor(X / 16), Math.floor(Y / 16), ((X % 16) + 16) % 16, ((Y % 16) + 16) % 16, v)
  const out = new Uint8Array(16 * 16 * 4)
  const x0 = dx > 0 ? 8 : 0, y0 = dy > 0 ? 8 : 0
  for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) {
    const X = 16 + x, Y = 16 + y, here = g(X, Y)
    let c = null
    // loose sand lies a little higher than the trodden trail: a line of shade where it lies north of it
    if (!here && g(X, Y - 1) === true && hash(X >> 1, Y, v + 7) < 0.7) c = TRAIL_DARK
    else if (me === 'earth' && here) c = hash(X, Y, v + 11) < 0.08 ? SAND_DARK : SAND
    else if (me === 'grass' && !here) c = TRAIL
    if (c) out.set([...hex(c), 255], (y * 16 + x) * 4)
  }
  return out
}

// ---- hardpan in baked clay -------------------------------------------------------------
// Every hardpan tile again, its oranges turned to pale baked clay (the cracks
// stay brown, the sand in an edge tile stays sand): what was the loudest
// ground of the game becomes its quietest.
const CLAY = { '#c66527': '#d7ae84', '#b65e26': '#caa076', '#914a1e': '#9c7350', '#d27134': '#e1bd96', '#cb942a': '#c9a771', '#e9ac35': '#ecd3a0', '#d18e5c': '#dcbc97', '#d9ab82': '#e1cbaa' }
function clay(name) {
  const src = readPng(path.join(TILES, `${name}.png`)).pixels, out = new Uint8Array(src)
  for (let i = 0; i < src.length; i += 4) {
    const h = '#' + [src[i], src[i + 1], src[i + 2]].map(n => n.toString(16).padStart(2, '0')).join('')
    if (CLAY[h]) out.set(hex(CLAY[h]), i)
  }
  return out
}

// ---- what lies on the sand -----------------------------------------------------------------
// a round patch 32x32 of another tone, its rim frayed (the manner of the meadow's drifts)
function patch([rim, inner], v, fill = 1) {
  const w = 32, out = new Uint8Array(w * w * 4)
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 14.5)
    if (d > 1) continue
    if (d > 0.5 && hash(x, y, v) < (d - 0.5) / 0.5) continue
    if (fill < 1 && hash(x + 7, y + 3, v + 5) > fill) continue
    const c = d < 0.5 && hash(x + 91, y + 17, v) < 0.4 ? inner : rim
    out.set([...hex(c), 255], (y * w + x) * 4)
  }
  return out
}
function sprite(rows, pal, base = 15) {
  const out = new Uint8Array(16 * 16 * 4)
  const w = Math.max(...rows.map(r => r.length)), x0 = Math.floor((16 - w) / 2), y0 = base - rows.length + 1
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (pal[ch]) out.set([...hex(pal[ch]), 255], ((y0 + r) * 16 + x0 + c) * 4) }))
  return out
}
// gravel: a handful of small stones, each with its shade
function gravel(v) {
  const roll = dice(900 + v), out = new Uint8Array(16 * 16 * 4)
  const dot = (x, y, c) => out.set([...hex(c), 255], (y * 16 + x) * 4)
  for (let i = 0; i < 4 + v; i++) {
    const x = 1 + Math.floor(roll() * 13), y = 2 + Math.floor(roll() * 11), big = roll() < 0.4
    const c = roll() < 0.5 ? '#c8a480' : '#b9a889'
    dot(x, y, c); if (big) dot(x + 1, y, c)
    dot(x, y + 1, '#b4a07b'); if (big) dot(x + 1, y + 1, '#a8946c')
  }
  return out
}
// the wind's ripples: short lines square to the wind (which blows to the south-east), a light above each
function ripples(v) {
  const roll = dice(950 + v), out = new Uint8Array(16 * 16 * 4)
  const dot = (x, y, c) => { if (x >= 0 && y >= 0 && x < 16 && y < 16) out.set([...hex(c), 255], (y * 16 + x) * 4) }
  for (let i = 0; i < 3; i++) {
    const x0 = 1 + Math.floor(roll() * 6), y0 = 5 + i * 4 + Math.floor(roll() * 2), len = 6 + Math.floor(roll() * 5)
    for (let k = 0; k < len; k++) {
      const x = x0 + k, y = y0 - Math.round(k * 0.5 + Math.sin(k / 2 + v) * 0.6)
      dot(x, y, SAND_DARK); dot(x, y - 1, SAND_LIGHT)
    }
  }
  return out
}
const DRY = { l: '#c2b277', m: '#a39255', d: '#7e6f3b' }
const GREEN = { l: '#a9c26a', m: '#86a850', d: '#5f8540' }
const TUFTS = [
  ['l.l.l', 'mlmlm', '.dmd.'],
  ['.l..', 'lm.l', 'mdlm', '.dd.'],
  ['l...l', 'm.l.m', '.mdm.', '..d..'],
]

// ---- write ---------------------------------------------------------------------------------
// what stands
for (let v = 0; v < 3; v++) write(`sc_ds_sag_${v}`, 16, 32, saguaro(16, 32, 11 + v * 5, { tw: 5, aw: 3, arms: v === 0 ? 1 : 2 }))
for (let v = 0; v < 2; v++) write(`sc_ds_sagx_${v}`, 32, 48, saguaro(32, 48, 31 + v * 3, { tw: 8, aw: 5, arms: 2 }))
for (let v = 0; v < 2; v++) write(`sc_ds_sags_${v}`, 16, 16, saguaro(16, 16, 61 + v, { tw: 4, aw: 3, arms: 1 + v }))
for (let v = 0; v < 2; v++) write(`sc_ds_pipe_${v}`, 16, 32, pipes(16, 32, 21 + v))
for (let v = 0; v < 2; v++) write(`sc_ds_pipes_${v}`, 16, 16, pipes(16, 16, 25 + v))
write('sc_ds_bar_0', 16, 16, inked(barrel(41), CACTUS, { open: [YEL, PINK] }))
write('sc_ds_bar_1', 16, 16, inked(barrel(42, { r: 3.4, cy: 11 }), CACTUS, { open: [YEL, PINK] }))
write('sc_ds_bar_2', 16, 16, inked(barrel(44, { r: 3, cx: 10.5, cy: 11.4, body: barrel(43, { r: 3.8, cx: 5.5, cy: 10.4 }) }), CACTUS, { open: [YEL, PINK] }))
for (let v = 0; v < 2; v++) write(`sc_ds_pear_${v}`, 16, 16, pear(16, 16, 51 + v, 4))
for (let v = 0; v < 2; v++) write(`sc_ds_pearx_${v}`, 32, 32, pear(32, 32, 55 + v, 11))
for (let v = 0; v < 2; v++) write(`sc_ds_palm_${v}`, 32, 48, palm(32, 48, 71 + v, { crownY: 14, len: 14, lean: v ? -2 : 2 }))
for (let v = 0; v < 2; v++) write(`sc_ds_palms_${v}`, 32, 32, palm(32, 32, 75 + v, { crownY: 12, len: 12, lean: v ? 1 : -1 }))
write('sc_ds_rock_0', 16, 16, rock(16, 16, 81, [[7.5, 10, 5.5, 4.5]]))
write('sc_ds_rock_1', 16, 16, rock(16, 16, 82, [[5.5, 10.5, 4, 3.6], [10.5, 11, 3.6, 3.2]]))
write('sc_ds_rock_2', 16, 16, rock(16, 16, 83, [[8, 9, 4.6, 5.4]]))
write('sc_ds_boulder_0', 32, 32, rock(32, 32, 84, [[14, 20, 11, 10], [23, 25, 6, 5]]))
write('sc_ds_boulder_1', 32, 32, rock(32, 32, 85, [[9, 24, 6.5, 5.5], [19, 19, 10, 10.5]]))
// shade: under a low thing, under a wide one, and the long shade of a tall one
write('sc_ds_sh_0', 16, 16, shadeOf(16, 16, (x, y) => Math.hypot((x - 9.5) / 6, (y - 13.8) / 2.2)))
write('sc_ds_sh_1', 32, 16, shadeOf(32, 16, (x, y) => Math.hypot((x - 18) / 12, (y - 12.5) / 3.2)))
write('sc_ds_sh_2', 32, 16, shadeOf(32, 16, (x, y) => { const t = Math.max(0, Math.min(1, (x - 14) / 15)); return Math.hypot((x - (14 + 15 * t)) / 3, (y - (11 + 3 * t)) / (3 - 1.2 * t)) }))
// the ground
for (const v of [0, 1]) write(`sc_ds_trail_${v}`, 16, 16, trail(v), 'trail')
for (const side of ['n', 'e', 's', 'w']) write(`sc_ds_fade_${side}`, 16, 16, fade(side), 'earth')
for (const q of Object.keys(QUARTERS)) for (const state of EDGE_STATES) for (const v of [0, 1]) write(`sc_ds_tr_${q}_${state}${v}`, 16, 16, edgePiece(q, state, v), state.startsWith('wedge') ? 'sand' : 'trail')
for (const skin of [...HARDPAN_SKINS, ...HARDPAN_EDGES]) write(`sc_ds_hp_${skin.slice('ow_hardpan_'.length)}`, 16, 16, clay(skin))
for (const v of [0, 1]) write(`sc_ds_pale_${v}`, 32, 32, patch(['#ebe1ca', '#efe7d3'], 60 + v))
for (const v of [0, 1]) write(`sc_ds_warm_${v}`, 32, 32, patch(['#e1d2b2', '#dccba8'], 62 + v))
for (let v = 0; v < 4; v++) write(`sc_ds_grav_${v}`, 16, 16, gravel(v))
for (let v = 0; v < 3; v++) write(`sc_ds_rip_${v}`, 16, 16, ripples(v))
TUFTS.forEach((rows, i) => write(`sc_ds_tuft_${i}`, 16, 16, sprite(rows, DRY, 12)))
// what grows
console.log(`wrote ${written.length} tiles into ${TILES}`)

// one picture of what was drawn (the hardpan left out), six times the size, each on the ground it lies on
const i = process.argv.indexOf('--sheet')
if (i >= 0) {
  const k = 6, pad = 3, show = pictures.filter(p => !p.name.startsWith('sc_ds_hp_') && !/sc_ds_tr_(ne|sw|se)_/.test(p.name))
  const rowW = 300, rows = []
  let row = [], used = pad
  for (const p of show) { if (used + p.w + pad > rowW) { rows.push(row); row = []; used = pad } row.push(p); used += p.w + pad }
  rows.push(row)
  const W = rowW * k, H = rows.reduce((n, r) => n + Math.max(...r.map(p => p.h)) + pad, pad) * k
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([...hex(SAND), 255], p * 4)
  let oy = pad
  for (const r of rows) {
    const tall = Math.max(...r.map(p => p.h))
    let ox = pad
    for (const p of r) {
      const under = p.on === 'trail' ? hex(TRAIL) : null
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const s = (y * p.w + x) * 4, a = p.rgba[s + 3]
        if (!a && !under) continue
        const base = under ?? hex(SAND)
        const px = a ? [0, 1, 2].map(c => Math.round((p.rgba[s + c] * a + base[c] * (255 - a)) / 255)) : base
        for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) sheet.set([...px, 255], (((oy + tall - p.h + y) * k + dy) * W + (ox + x) * k + dx) * 4)
      }
      ox += p.w + pad
    }
    oy += tall + pad
  }
  writePng(process.argv[i + 1], W, H, sheet)
  console.log('sheet:', process.argv[i + 1])
}
