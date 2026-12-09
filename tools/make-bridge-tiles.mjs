// Builds the bridge looks' art into renderer/assets/tiles/ as 16x16 tiles
// named sc_br_* (renderer/data/scenery-bridges.js names and places them).
// Round 7, stage 2 of the scenery programme: three ways to draw a bridge,
// shown side by side for the user's pick. Nothing here is in the game's own
// look yet.
//
//   timber  (t)  tarred timber: planks on dark stringers, handrails, piles
//   stone   (s)  a road's bridge of dressed stone on arches; a footbridge of
//                great slabs on stone piers (a clapper bridge)
//   logs    (l)  round logs laid side by side and lashed with rope, on
//                stone-filled log cribs; a road's has kerb logs
//
// A deck tile is sc_br_<look><kind>_<b>_<n><e><s><w>:
//   kind  f a footbridge or a jetty, r a road's bridge
//   b     how the bridge runs: v east-west (its planks lie north-south, as
//         bridge-art.js names them), h north-south
//   n e s w   what lies on that side: 0 more deck (or the bank beside the
//         bridge), 1 open water, 2 the land the bridge comes ashore on (only
//         at the bridge's two ends)
//
//   node tools/make-bridge-tiles.mjs [--sheet out.png]
//
// Worked out from numbers alone: a second run writes the same files.
import { writePng } from './png-write.mjs'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const T = 16
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
const pick = (list, x, y, v) => list[Math.floor(hash(x, y, v) * list.length)]

const INK = '#3f2631', PALE = '#8ed4db'
// tarred timber: the deck's weathered planks, and the dark members that carry it
const TP = ['#a67c52', '#9a7149', '#b0875c'], TSEAM = '#6d4a2f', TL = '#7a5540', TM = '#5e3f2e', TD = '#4a3122'
const TRP = ['#96704a', '#8a6540', '#a07a52']
// the city's stone
const S1 = '#c0cbdc', S2 = '#a9b5ca', S3 = '#8b9bb4', S4 = '#5a6988', SDARK = '#35607c', SDEEP = '#2b4f69', MOSS = '#6aa35a'
// round logs, their cut ends, rope
const L1 = '#c99562', L2 = '#a9744a', L3 = '#8a5a3a', L4 = '#5e3b28', END = '#e3c592', RING = '#bf9460', ROPE = '#eadfb4', ROPED = '#b3a070'
const G1 = '#b9c4c5', G2 = '#a8b6b7', G3 = '#757f7f'   // the pack's grey rock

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
function timber(kind) {
  return (b, n, e, s, w) => {
    const g = new Img(), road = kind === 'r'
    planks(g, b, road ? TRP : TP, road ? 5 : 3)
    if (b === 'v') {
      if (w) g.cols(0, [INK, TL, TM, TD])
      if (e) g.cols(12, [TD, TL, TM, INK])
      if (n) g.rows(0, road ? [INK, TL, TM, TD, TSEAM] : [INK, TL, TM, TSEAM])
      if (s) g.rows(road ? 11 : 12, road ? [TD, TL, TM, TD, INK] : [TL, TM, TD, INK])
      // a jetty's end over water: a bollard on each corner
      if (w === 1 && n) block(g, 0, 0, 5, 5, TL, TM, TD)
      if (w === 1 && s) block(g, 0, 9, 5, 6, TL, TM, TD)
      if (e === 1 && n) block(g, 11, 0, 5, 5, TL, TM, TD)
      if (e === 1 && s) block(g, 11, 9, 5, 6, TL, TM, TD)
    } else {
      if (n) g.rows(0, [INK, TL, TM, TD])
      if (s === 2) g.rows(12, [TD, TL, TM, INK])
      if (s === 1) g.rows(11, [TL, TM, TD, TD, INK])
      // the handrail of a bridge that runs north-south is seen from above: a rail on posts along each side
      if (w) { g.cols(0, [INK, TL, TM, INK]); g.col(4, TSEAM) }
      if (e) g.cols(12, [INK, TL, TM, INK])
    }
    return g
  }
}
decks('tf', timber('f'))
decks('tr', timber('r'))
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
  // the south rail's two: the picture's bottom row is the deck's own, three pixels below the stringer's top
  const railS = new Img()
  railS.rows(5, [INK, TL, TM, INK])
  railS.row(10, TM); railS.row(11, INK)
  put('sc_br_t_rail_s', railS)
  const postS = new Img()
  block(postS, 6, 2, 5, 13, TL, TM, TD)
  postS.row(2, INK, 5, 11); postS.row(3, TL, 6, 10); postS.set(5, 3, INK); postS.set(11, 3, INK); postS.row(4, INK, 5, 11)
  put('sc_br_t_post_s', postS)
  // a post of the rail along a bridge that runs north-south, seen from above (on the rail, a cell's top)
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
    // (the south parapet is a picture: one walks behind it)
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
// a footbridge of great slabs of grey rock: one slab to a cell of the way, rough at its edges
function slab(b, n, e, s, w) {
  let g = new Img()
  // drawn as it runs east-west, turned for the other way
  const [N, E, S, W] = b === 'v' ? [n, e, s, w] : [w, s, e, n]
  const salt = 31 + N * 3 + S * 5
  g.rect(0, 0, T, T, G2)
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const r = hash(x, y, salt); if (r < 0.07) g.set(x, y, G1); else if (r < 0.11) g.set(x, y, G3) }
  // a crack, and the joint to the next slab: a lit edge on this one, a dark gap before the next
  for (let k = 0; k < 5; k++) g.set(5 + k + (k > 2 ? 1 : 0), 6 + (k >> 1), G3)
  g.col(0, G1); g.col(15, INK)
  // the rough edge over water: a notch here and there, an outline, a lit top; the south side shows the slab's thickness
  if (N) for (let x = 0; x < T; x++) { const d = hash(x >> 2, 7, salt) < 0.4 ? 1 : 0; for (let y = 0; y < d; y++) g.clear(x, y); g.set(x, d, INK); g.set(x, d + 1, G1) }
  if (S) for (let x = 0; x < T; x++) { const d = hash(x >> 2, 8, salt) < 0.4 ? 1 : 0; g.set(x, 12 - d, G3); g.set(x, 13 - d, G3); g.set(x, 14 - d, INK); for (let y = 15 - d; y < T; y++) g.clear(x, y) }
  if (W === 1) { for (let y = 0; y < T; y++) { g.clear(0, y); if (g.has(1, y)) g.set(1, y, INK) } }
  if (E === 1) { for (let y = 0; y < T; y++) { g.clear(15, y); if (g.has(14, y)) g.set(14, y, INK) } }
  if (b === 'h') {
    g = g.turned()
    // turned, the thick south side has become the east one; the slab's own south end shows its thickness instead
    if (s === 1) g.rows(13, [G3, INK])
  }
  return g
}
decks('sf', slab)
{
  // the north parapet's top, standing over the water behind it
  const top = new Img()
  top.rows(11, [INK, S1, S1, S2, INK]); for (const x of [5, 13]) top.col(x, S3, 12, 14)
  put('sc_br_s_wall_n', top)
  // the south parapet: its top, and the start of its outer face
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
  // a pier of stacked stones under a slab bridge, centred on a seam
  const pier = new Img()
  block(pier, 3, 0, 10, 4, G1, G2, G3); block(pier, 2, 3, 12, 4, G1, G2, G3); pier.set(8, 4, INK); pier.set(8, 5, INK)
  pier.row(7, PALE, 1, 14); pier.set(2, 8, PALE); pier.set(13, 8, PALE)
  put('sc_br_s_pier', pier)
  // the pier's head, seen north of the slabs
  const head = new Img()
  block(head, 4, 12, 8, 4, G1, G2, G3)
  put('sc_br_s_pier_n', head)
  // and where the bridge runs north-south: a pier's shoulder out to the west and to the east
  const side = new Img()
  block(side, 13, 4, 3, 8, G1, G2, G3)
  put('sc_br_s_pier_w', side)
  const east = new Img()
  block(east, 0, 4, 3, 9, G1, G2, G3); east.row(13, PALE, 0, 3)
  put('sc_br_s_pier_e', east)
}

// ---- logs ----------------------------------------------------------------------
// round logs side by side; drawn as the bridge runs east-west (the logs lie
// north-south), turned for the other way
function logsDeck(kind) {
  return (b, n, e, s, w) => {
    const road = kind === 'r'
    const [N, E, S, W] = b === 'v' ? [n, e, s, w] : [w, s, e, n]
    let g = new Img()
    for (let x = 0; x < T; x++) {
      const i = x >> 2, salt = road ? 43 : 41
      const grey = hash(i, 0, salt) < 0.3
      const tone = [grey ? '#c2a07a' : L1, grey ? '#ab8d6c' : L2, grey ? '#a08566' : '#9d6a42', L3][x % 4]
      // a log's two ends stand out past the lashing by a pixel or two, each its own way
      const top = N && !road ? Math.floor(hash(i, 1, salt) * 3) : 0
      const bottom = S && !road ? T - 1 - Math.floor(hash(i, 2, salt) * 2) : T - 1
      for (let y = top; y <= bottom; y++) g.set(x, y, tone)
      if (N && !road && x % 4 !== 3) g.set(x, top, INK)
      if (S && !road) {
        // the cut end of each log, seen from the south
        if (x % 4 !== 3) { g.set(x, bottom, INK); g.set(x, bottom - 1, x % 4 === 1 ? RING : END); g.set(x, bottom - 2, END); g.set(x, bottom - 3, x % 4 === 1 ? END : END) }
        else { g.set(x, bottom, INK); g.set(x, bottom - 1, INK) }
      }
      // a knot now and then
      const k = Math.floor(4 + hash(i, 3, salt) * 7)
      if (x % 4 === 1 && hash(i, 4, salt) < 0.6 && k > top + 5 && k < bottom - 5) g.set(x, k, L4)
    }
    if (!road) {
      // the lashing: a rope over the logs near each edge
      if (N) for (let x = 0; x < T; x++) { g.set(x, 5, x % 4 === 3 ? ROPED : ROPE); if (x % 4 !== 3) g.set(x, 6, L3) }
      if (S) for (let x = 0; x < T; x++) { g.set(x, 9, x % 4 === 3 ? ROPED : ROPE); if (x % 4 !== 3) g.set(x, 10, L3) }
    } else {
      // a road's bridge: a kerb log along each edge, the deck's cut ends under the south one
      if (N) { g.rows(0, [INK, L1, L2, L3, INK]); g.col(9, L4, 1, 3) }
      if (S) { g.rows(7, [INK, L1, L2, L3, INK]); g.col(5, L4, 8, 10); for (let x = 0; x < T; x++) { g.set(x, 12, x % 4 === 3 ? INK : END); g.set(x, 13, x % 4 === 3 ? INK : x % 4 === 1 ? RING : END); g.set(x, 14, x % 4 === 3 ? INK : END); g.set(x, 15, INK) } }
    }
    // the end of the way: a sleeper across it where it comes ashore, a last stout log over water
    if (W) g.cols(0, [INK, L1, L2, L3, INK], N && !road ? 2 : 0, S && !road ? 13 : 15)
    if (E) g.cols(11, [INK, L1, L2, L3, INK], N && !road ? 2 : 0, S && !road ? 13 : 15)
    if (b === 'h') {
      g = g.turned()
      if (s === 1) g.rows(13, [L3, L4, INK])
    }
    return g
  }
}
decks('lf', logsDeck('f'))
decks('lr', logsDeck('r'))
{
  // a crib: logs laid crosswise in a square and filled with stones, seen under the deck's south edge
  const crib = new Img()
  crib.rect(1, 0, 14, 4, INK); crib.row(0, L2, 2, 13); crib.row(1, L1, 2, 13); crib.row(2, L3, 2, 13)
  for (const x0 of [1, 10]) { crib.rect(x0, 3, 5, 5, INK); crib.rect(x0 + 1, 4, 3, 3, END); crib.set(x0 + 2, 5, RING) }
  crib.rect(6, 4, 4, 4, L4)
  for (const [x, y, c] of [[6, 5, G2], [7, 4, G1], [8, 5, G1], [9, 6, G3], [7, 6, G3]]) crib.set(x, y, c)
  crib.row(8, PALE, 0, 5); crib.row(8, PALE, 10, 15); crib.set(7, 9, PALE)
  put('sc_br_l_crib', crib)
  // its head north of the deck: the top logs and the stones in it
  const head = new Img()
  head.rect(1, 11, 14, 5, INK); head.row(12, L1, 2, 13); head.row(13, L2, 2, 13)
  for (const [x, c] of [[3, G1], [4, G2], [7, G1], [8, G1], [9, G3], [12, G2]]) { head.set(x, 14, c); head.set(x, 15, G3) }
  put('sc_br_l_crib_n', head)
  // and to the west and east of a bridge that runs north-south
  const west = new Img()
  west.rect(11, 2, 5, 12, INK); west.col(12, L1, 3, 12); west.col(13, L2, 3, 12)
  for (const [y, c] of [[4, G1], [5, G2], [8, G1], [9, G3], [11, G2]]) { west.set(14, y, c); west.set(15, y, G3) }
  put('sc_br_l_crib_w', west)
  const east = new Img()
  east.rect(0, 2, 5, 13, INK); east.col(2, L2, 3, 12); east.col(3, L3, 3, 12)
  for (const [y, c] of [[4, G1], [5, G2], [8, G1], [9, G3], [11, G2]]) { east.set(0, y, G3); east.set(1, y, c) }
  east.rect(0, 13, 4, 1, L4); east.row(15, PALE, 0, 5)
  put('sc_br_l_crib_e', east)
  // a flat stone to step from the bank onto the logs
  const step = new Img()
  block(step, 3, 6, 10, 6, G1, G2, G3); step.clear(3, 6); step.clear(12, 6); step.clear(3, 11); step.clear(12, 11)
  put('sc_br_l_step', step)
}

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
