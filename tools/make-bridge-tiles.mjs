// Builds the bridges' art into renderer/assets/tiles/ as 16x16 tiles named
// sc_br_* (renderer/data/scenery-bridges.js names and places them). Round 7,
// stage 2 of the scenery programme, the user's pick of three makes:
//
//   timber  (tf)  a trail's bridge: tarred planks on dark stringers, a
//                 handrail on the longer ones, piles
//   stone   (sr)  a road's bridge: flagstones between two parapets, on
//                 arches over open water
//
// A deck tile is sc_br_<make>_<b>_<n><e><s><w>:
//   b     how the bridge runs: v east-west (its planks lie north-south, as
//         bridge-art.js names them), h north-south
//   n e s w   what lies on that side: 0 more deck (or the bank beside the
//         bridge), 1 open water, 2 the land the bridge comes ashore on (only
//         at the bridge's two ends)
// sc_br_none is an empty tile: what a fillet (bridge-art.js) is drawn as.
//
//   node tools/make-bridge-tiles.mjs [--sheet out.png]
//
// Worked out from numbers alone: a second run writes the same files. Tiles
// of sc_br_* it no longer draws are removed.
import { writePng } from './png-write.mjs'
import { fileURLToPath } from 'node:url'
import { readdirSync, rmSync } from 'node:fs'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const T = 16
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
const pick = (list, x, y, v) => list[Math.floor(hash(x, y, v) * list.length)]

const INK = '#3f2631', PALE = '#8ed4db'
// tarred timber: the deck's weathered planks, and the dark members that carry it
const TP = ['#a67c52', '#9a7149', '#b0875c'], TSEAM = '#6d4a2f', TL = '#7a5540', TM = '#5e3f2e', TD = '#4a3122'
// the city's stone
const S1 = '#c0cbdc', S2 = '#a9b5ca', S3 = '#8b9bb4', S4 = '#5a6988', SDARK = '#35607c', SDEEP = '#2b4f69', MOSS = '#6aa35a'

class Img {
  constructor() { this.d = new Uint8Array(T * T * 4) }
  set(x, y, c) { if (!c || x < 0 || y < 0 || x >= T || y >= T) return; const [r, g, b] = typeof c === 'string' ? hex(c) : c; this.d.set([r, g, b, 255], (y * T + x) * 4) }
  clear(x, y) { if (x < 0 || y < 0 || x >= T || y >= T) return; this.d.fill(0, (y * T + x) * 4, (y * T + x) * 4 + 4) }
  has(x, y) { return x >= 0 && y >= 0 && x < T && y < T && this.d[(y * T + x) * 4 + 3] > 0 }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c) }
  row(y, c, x0 = 0, x1 = T - 1) { for (let x = x0; x <= x1; x++) this.set(x, y, c) }
  col(x, c, y0 = 0, y1 = T - 1) { for (let y = y0; y <= y1; y++) this.set(x, y, c) }
  rows(y, list, x0 = 0, x1 = T - 1) { list.forEach((c, i) => this.row(y + i, c, x0, x1)) }
  cols(x, list, y0 = 0, y1 = T - 1) { list.forEach((c, i) => this.col(x + i, c, y0, y1)) }
  // the same picture turned so that what ran east-west runs north-south
  turned() { const o = new Img(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) o.d.set(this.d.subarray((x * T + y) * 4, (x * T + y) * 4 + 4), (y * T + x) * 4); return o }
  empty() { return this.d.every(v => v === 0) }
}
// an ink-outlined block with a light top-left and a shaded bottom-right
function block(g, x, y, w, h, light, mid, dark) {
  g.rect(x, y, w, h, INK)
  g.rect(x + 1, y + 1, w - 2, h - 2, mid)
  g.row(y + 1, light, x + 1, x + w - 2)
  if (dark && h > 3) g.row(y + h - 2, dark, x + 1, x + w - 2)
}

const out = new Map()
const put = (name, g) => { if (out.has(name)) throw new Error(`drawn twice: ${name}`); out.set(name, g) }
const STATES = b => {
  // lateral sides: deck or water (0, 1); the two ends: deck, water or land (0, 1, 2)
  const list = []
  for (const n of b === 'v' ? [0, 1] : [0, 1, 2]) for (const e of b === 'v' ? [0, 1, 2] : [0, 1]) for (const s of b === 'v' ? [0, 1] : [0, 1, 2]) for (const w of b === 'v' ? [0, 1, 2] : [0, 1]) list.push([n, e, s, w])
  return list
}
const deckName = (lk, b, [n, e, s, w]) => `sc_br_${lk}_${b}_${n}${e}${s}${w}`
function decks(lk, draw) {
  for (const b of ['v', 'h']) for (const st of STATES(b)) put(deckName(lk, b, st), draw(b, ...st))
}

// ---- tarred timber -------------------------------------------------------------
// planks across the way the bridge runs; `b` v: the planks lie north-south
function planks(g, b, tones, salt) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const along = b === 'v' ? x : y, across = b === 'v' ? y : x
    const p = along >> 2
    let c = along % 4 === 3 ? TSEAM : tones[Math.floor(hash(p, 0, salt) * tones.length)]
    // a board's butt joint, and a worn patch here and there
    if (along % 4 !== 3 && across === Math.floor(3 + hash(p, 1, salt) * 10) && hash(p, 2, salt) < 0.5) c = TSEAM
    g.set(x, y, c)
  }
}
function timber(b, n, e, s, w) {
  const g = new Img()
  planks(g, b, TP, 3)
  if (b === 'v') {
    if (w) g.cols(0, [INK, TL, TM, TD])
    if (e) g.cols(12, [TD, TL, TM, INK])
    if (n) g.rows(0, [INK, TL, TM, TSEAM])
    if (s) g.rows(12, [TL, TM, TD, INK])
    // a jetty's end over water: a bollard on each corner
    if (w === 1 && n) block(g, 0, 0, 5, 5, TL, TM, TD)
    if (w === 1 && s) block(g, 0, 9, 5, 6, TL, TM, TD)
    if (e === 1 && n) block(g, 11, 0, 5, 5, TL, TM, TD)
    if (e === 1 && s) block(g, 11, 9, 5, 6, TL, TM, TD)
  } else {
    if (n) g.rows(0, [INK, TL, TM, TD])
    if (s === 2) g.rows(12, [TD, TL, TM, INK])
    if (s === 1) g.rows(11, [TL, TM, TD, TD, INK])
    if (w) g.cols(0, [INK, TL, TM, TSEAM])
    if (e) g.cols(12, [TSEAM, TL, TM, INK])
    if (n === 1 && w) block(g, 0, 0, 5, 5, TL, TM, TD)
    if (n === 1 && e) block(g, 11, 0, 5, 5, TL, TM, TD)
    if (s === 1 && w) block(g, 0, 9, 5, 6, TL, TM, TD)
    if (s === 1 && e) block(g, 11, 9, 5, 6, TL, TM, TD)
  }
  return g
}
decks('tf', timber)
put('sc_br_none', new Img())
// the handrail of a bridge that runs east-west, seen from the side: a rail
// on the north edge stands up over the water behind it, the one on the south
// edge in front of whoever walks the deck
{
  const rail = new Img()   // the picture's bottom row is the stringer's top
  rail.rows(8, [INK, TL, TM, INK])
  rail.row(13, TM); rail.row(14, INK)
  put('sc_br_t_rail', rail)
  const post = new Img()   // centred on a seam between two cells
  block(post, 6, 5, 5, 11, TL, TM, TD)
  post.row(5, INK, 5, 11); post.row(6, TL, 6, 10); post.set(5, 6, INK); post.set(11, 6, INK); post.row(7, INK, 5, 11)
  put('sc_br_t_post', post)
  // the south rail's two, hung eight pixels outside the deck's edge: the bar, and under it the outer beam
  // the posts stand on (it reaches as far down as the feet of someone pressed against the rail: a body
  // may pass the deck's edge by five pixels, systems/movement.js PLAYER_HALF)
  const railS = new Img()
  railS.rows(5, [INK, TL, TM, INK])
  railS.rows(10, [INK, TL, TM, TD, INK])
  put('sc_br_t_rail_s', railS)
  const postS = new Img()
  block(postS, 6, 2, 5, 13, TL, TM, TD)
  postS.row(2, INK, 5, 11); postS.row(3, TL, 6, 10); postS.set(5, 3, INK); postS.set(11, 3, INK); postS.row(4, INK, 5, 11)
  put('sc_br_t_post_s', postS)
  // the rail along a bridge that runs north-south, seen from above: a beam along the cell's west side, or its east
  const railW = new Img()
  railW.cols(0, [INK, '#9a6b4a', TL, INK]); railW.col(4, TSEAM)
  put('sc_br_t_rail_w', railW)
  const railE = new Img()
  railE.cols(12, [INK, '#9a6b4a', TL, INK])
  put('sc_br_t_rail_e', railE)
  // a post of that rail, seen from above (on the rail, at a cell's top)
  const postV = new Img()
  block(postV, 5, 9, 6, 7, TL, TM, TD)
  put('sc_br_t_post_v', postV)
  // a stout pile under the deck, with the water's ring round it
  const pile = new Img()
  pile.rect(5, 0, 6, 7, INK); pile.rect(6, 0, 4, 6, TM); pile.col(6, TL, 0, 5); pile.col(9, TD, 0, 5)
  pile.row(7, PALE, 3, 12); pile.set(4, 8, PALE); pile.set(11, 8, PALE)
  put('sc_br_t_pile', pile)
}

// ---- stone ---------------------------------------------------------------------
const SJ = '#99a6bd'   // a joint between flagstones
function paving(g, salt) {
  g.rect(0, 0, T, T, S2)
  // flagstones eight pixels square, every other course set off by half a stone
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const course = y >> 3, u = (x + (course % 2 ? 4 : 0)) % T
    if (y % 8 === 7 || u % 8 === 7) g.set(x, y, SJ)
    else if ((y % 8 === 0 || u % 8 === 0) && hash(u >> 3, course, salt) < 0.5) g.set(x, y, S1)
    else if (hash(x, y, salt) < 0.03) g.set(x, y, SJ)
  }
}
function stoneRoad(b, n, e, s, w) {
  let g = new Img()
  paving(g, 11)
  if (b === 'h') g = g.turned()
  if (b === 'v') {
    // the north parapet's inner face, in its own shade; its top is a picture
    if (n) { g.rows(0, [S3, S3, S3, S4]); for (const x of [3, 11]) g.col(x, S4, 0, 2) }
    // (the south parapet is a picture, laid over the water south of the deck)
    if (w === 1) { g.cols(0, [INK, S1, S1, INK]); g.col(4, S4) }
    if (e === 1) g.cols(12, [INK, S1, S1, INK])
  } else {
    if (w) { g.cols(0, [INK, S1, S1, INK]); g.col(4, S4); for (const y of [5, 13]) g.row(y, S3, 1, 2) }
    if (e) { g.cols(12, [INK, S1, S1, INK]); for (const y of [1, 9]) g.row(y, S3, 13, 14) }
    if (n === 1) g.rows(0, [INK, S1, S1, INK, S4])
    if (s === 1) g.rows(10, [INK, S1, S1, S3, S3, INK])
    // a capped pillar where a parapet comes ashore
    if (n === 2 && w) block(g, 0, 0, 6, 6, S1, S1, S3)
    if (n === 2 && e) block(g, 10, 0, 6, 6, S1, S1, S3)
    if (s === 2 && w) block(g, 0, 10, 6, 6, S1, S1, S3)
    if (s === 2 && e) block(g, 10, 10, 6, 6, S1, S1, S3)
  }
  return g
}
decks('sr', stoneRoad)
{
  // the north parapet's top, standing over the water behind it
  const top = new Img()
  top.rows(11, [INK, S1, S1, S2, INK]); for (const x of [5, 13]) top.col(x, S3, 12, 14)
  put('sc_br_s_wall_n', top)
  // the south parapet: its top, and the start of its outer face (laid eight pixels down: over the water)
  const south = new Img()
  south.rows(8, [INK, S1, S1, S2, INK, S3, S3, S3]); for (const x of [2, 10]) south.col(x, S3, 9, 11); for (const x of [6, 14]) south.col(x, S4, 13, 15)
  put('sc_br_s_wall_s', south)
  // a capped pillar at a parapet's end, centred on a seam
  const pillar = new Img()
  block(pillar, 4, 4, 8, 12, S2, S2, S3); block(pillar, 3, 3, 10, 4, S1, S1, S3)
  put('sc_br_s_pillar', pillar)
  // the south face over open water: half an arch to a cell, a pier where two arches meet
  const face = flip => {
    const g = new Img()
    for (let y = 0; y < 10; y++) for (let x = 0; x < T; x++) {
      const u = flip ? T - 1 - x : x   // the pier is at u = 0, the crown of the arch at u = 15
      const top = u < 4 ? 99 : 9.5 - 8 * Math.sqrt(Math.max(0, 1 - ((u - 16) / 12.5) ** 2))
      if (y >= top + 1) g.set(x, y, y - top < 3.2 ? SDEEP : SDARK)       // under the arch: dark, darkest at the top
      else if (y >= top) g.set(x, y, S1)                                  // the ring of the arch
      else g.set(x, y, (y % 4 === 3 || (x + (y >> 2) % 2 * 4) % 8 === 7) ? S4 : S3)
    }
    // the pier's foot stands out into the water
    for (let x = 0; x < T; x++) { const u = flip ? T - 1 - x : x; if (u < 4) { g.set(x, 10, S4); if (u < 3) g.set(x, 11, INK) } }
    g.row(11, PALE, flip ? 4 : 5, flip ? 10 : 11)
    return g
  }
  put('sc_br_s_arch_a', face(false)); put('sc_br_s_arch_b', face(true))
  // the south face by the bank: solid masonry
  const wall = new Img()
  for (let y = 0; y < 7; y++) for (let x = 0; x < T; x++) wall.set(x, y, (y % 4 === 3 || (x + (y >> 2) % 2 * 4) % 8 === 7) ? S4 : S3)
  wall.row(7, INK)
  for (const [x, y] of [[2, 5], [3, 6], [9, 6], [12, 5]]) wall.set(x, y, MOSS)
  put('sc_br_s_abut', wall)
}

for (const file of readdirSync(TILES)) if (file.startsWith('sc_br_') && !out.has(file.slice(0, -4))) rmSync(path.join(TILES, file))
for (const [name, g] of out) writePng(path.join(TILES, `${name}.png`), T, T, g.d)
console.log(`wrote ${out.size} bridge tiles (sc_br_*) to ${TILES}`)

const i = process.argv.indexOf('--sheet')
if (i > 0) {
  const names = [...out.keys()], cols = 36, K = 4, P = T * K + 2
  const W = cols * P, H = Math.ceil(names.length / cols) * P
  const sheet = new Uint8Array(W * H * 4)
  for (let p = 0; p < W * H; p++) sheet.set([...hex('#63c5cf'), 255], p * 4)
  names.forEach((name, k) => {
    const g = out.get(name), ox = (k % cols) * P, oy = Math.floor(k / cols) * P
    for (let y = 0; y < T * K; y++) for (let x = 0; x < T * K; x++) {
      const s = ((y / K | 0) * T + (x / K | 0)) * 4
      if (g.d[s + 3]) sheet.set(g.d.subarray(s, s + 4), ((oy + y) * W + ox + x) * 4)
    }
  })
  writePng(process.argv[i + 1], W, H, sheet)
}
