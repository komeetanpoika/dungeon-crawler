// The strand's heights (strand-heights.js) as they look from the south at one level of the
// sea, laid over the painted ground (render/beds.js), with whose ragged borders they run.
//
// Only what faces south shows its side, whole. To the north, the east and the west high ground ends
// in one thin line: no rock face there, no light line, no foam. The lower ground lies in a narrow
// shade east of it and at the foot of a side; a side that stands in the sea has foam there. Where the
// land slopes (`steep`) a height dies out, and what is left of a side too narrow to be read is left out.
//
// Everything is worked out in pieces of 16 by 16 tiles, each looked at a good way beyond its edges, so
// that nothing shows where two of them meet. Pure. DOM-free, and never part of the game.
import { noise, rnd } from './strand-noise.js'
import { W, H } from './plan-strand.js'
import { SEA, SHEET, WET, DRY, SALT, GRASS, HEATH, ROCK } from './strand-land.js'
import { headland, OVER, EACH, SHORE, HOLLOW, ISLE, LEAST } from './strand-heights.js'
import { COLOURS } from '../data/strand-beds.js'
import { raggedAt } from '../render/beds.js'

// what a dot is
export const WHAT = { none: 0, side: 1, line: 2, shade: 3, lip: 4, foam: 5 }
export const STOPS = 13   // dots: a side this high stops him
const TALL = 26           // of 64: a tile with more of them than this on such a side is shut

// the colours of a side: its lit edge, lit, half lit, in shade, its line
const FACES = {
  sand: ['#fdf4d6', '#e3c88f', '#cda96c', '#b28d58', '#77573a'], wet: ['#e4d2a8', '#c2a672', '#a98a58', '#8d6f47', '#5f4a31'],
  earth: ['#d6a06a', '#b67c4c', '#96603c', '#774a30', '#4a2c22'], rock: ['#e6dcd8', '#a99a9d', '#857680', '#685b68', '#3f3444'], salt: ['#ffffff', '#d3e2e8', '#a6c0cd', '#7e9fb2', '#54758a'],
}
const dot = (s, a = 255) => { const v = parseInt(s.slice(1), 16); return (a << 24 | (v & 255) << 16 | (v >> 8 & 255) << 8 | v >> 16) >>> 0 }
const F = Object.fromEntries(Object.entries(FACES).map(([k, list]) => [k, list.map(s => dot(s))]))
const C = Object.fromEntries(Object.entries(COLOURS).map(([k, list]) => [k, list.map(s => dot(s))]))
const KIND = { [SHEET]: 'wet', [WET]: 'wet', [DRY]: 'sand', [GRASS]: 'earth', [HEATH]: 'earth', [ROCK]: 'rock', [SALT]: 'salt' }
export const ROCK_SIDE = [...F.rock.slice(1, 4), ...F.salt.slice(2, 4)]   // the colours only a side of rock has
// what lies in the shade of a height, and at the foot of a side (its first two dots, its next two): thinned with the ground under it
const EAST = dot('#241752', 56), FOOT = [dot('#00001b', 77), dot('#000039', 36)]
// a plain dot of each ground, for the few that stand on an edge
const BODY = { [SHEET]: C.sheet[1], [WET]: C.wet[1], [DRY]: C.dry[1], [SALT]: C.salt[1], [GRASS]: C.grass[1], [HEATH]: C.heath[1], [ROCK]: C.rock[1] }

const P = 16, LEFT = 40, UP = 128, DOWN = 64   // tiles a piece; dots looked at beyond it: to either side, above, below
const WIDE = P * 16 + 2 * LEFT, HIGH = P * 16 + UP + DOWN, ALL = WIDE * HIGH
const clamp = (v, m) => (v < 0 ? 0 : v > m ? m : v)

// One level: { squares, what, tall }, each a Map by tile (y * W + x) of its 256 dots: their colours (0: nothing there), what
// they are (WHAT), and how high the side is they lie on (0: on none). `before`: the level under it, whose pieces are used
// again where nothing changed.
export function paintLevel(shore, heights, k, before = null) {
  const now = levelOf(shore, heights, k), out = { squares: new Map(), what: new Map(), tall: new Map(), pieces: new Map() }
  for (let y = 0; y < H; y += P) for (let x = 0; x < W; x += P) {
    const key = keyOf(now, x, y)
    if (!key) continue
    const old = before?.pieces.get(y * W + x), piece = old?.key === key ? old : { key, tiles: paintPiece(now, x, y) }
    out.pieces.set(y * W + x, piece)
    for (const { i, squares, what, tall } of piece.tiles) { out.squares.set(i, squares); out.what.set(i, what); if (tall) out.tall.set(i, tall) }
  }
  return out
}
// The tiles whose sides stop him, a byte a tile. `was`: those he could stand on before this ebb, if there are any: none of them is shut.
export function stopsAt({ tall }, was = null) {
  const out = new Uint8Array(W * H)
  for (const [i, dots] of tall) if (!was?.[i]) { let n = 0; for (let y = 1; y < 16; y += 2) for (let x = 1; x < 16; x += 2) if (dots[y * 16 + x] >= STOPS) n++; if (n > TALL) out[i] = 1 }
  return out
}

// How high every dot stands at level k, for whoever looks the sides over: (x0, y0) → { z, on, left, wide, X, Y }, the piece whose
// first tile that is and a good way round it, `wide` dots a row, from the dot (X, Y) on; good till the next is asked for. `z` its height,
// `on` its ground, `left` how much of a height is left there.
export function heightsAt(shore, heights, k) {
  const now = levelOf(shore, heights, k)
  return (x0, y0) => { const X = x0 * 16 - LEFT, Y = y0 * 16 - UP; raise(now, X, Y); return { z, on, left, wide: WIDE, X, Y } }
}

// ---- a level, a number a tile ----
// `on` the ground, `z` how high it stands, `headland` 1 (2: of white rock) on one that is joined to the land by now, `hollow` how
// much lower the ground lies before it, `ebb` which ebb that is; `shade` where a tall rock stands
function levelOf({ step, bed }, h, k) {
  const N = W * H, on = new Uint8Array(N), rest = new Uint8Array(N)
  for (let i = 0; i < N; i++) { if (step[i] <= k) on[i] = bed[i]; rest[i] = Math.max(0, h.until[i] - k) }
  return { k, step, on, rest, ledge: h.ledge, steep: h.steep, high: h.high, sunk: h.sunk, from: h.from, white: h.white, shade: h.shades[k] }
}
// what a piece is painted from, as a string; null where the ground all about it is level
function keyOf(now, x0, y0) {
  const { k, step, on, rest, ledge, steep, high, sunk, from, shade } = now, parts = []
  let level = true, one = -1
  for (let y = Math.max(0, y0 - 9); y < Math.min(H, y0 + P + 5); y++) for (let x = Math.max(0, x0 - 3); x < Math.min(W, x0 + P + 3); x++) {
    const i = y * W + x, g = on[i], hollow = sunk[i] > 0 && k > from[i] ? k - from[i] : 0
    if (one < 0) one = g
    if (g !== one || ledge[i] && g !== SEA || (high[i] > 5 && g !== SEA) || hollow || shade[i]) level = false
    parts.push(g, g === SEA ? 0 : Math.min(step[i], from[i] + 1), rest[i], hollow, shade[i])
  }
  return level ? null : String.fromCharCode(...parts)
}

// ---- a piece ----
// a dot of the window each: the ground, its height, how much of that is left where the land slopes, whether it is a headland's top,
// a tall rock's; and of a side: how far below its lip, how high all of it is, the dot of the lip; a dot that closes a slit
const on = new Uint8Array(ALL), z = new Float32Array(ALL), left = new Float32Array(ALL), hard = new Uint8Array(ALL), rock = new Uint8Array(ALL)
const down = new Uint8Array(ALL), rise = new Float32Array(ALL), lip = new Int32Array(ALL), fill = new Uint8Array(ALL)

function paintPiece(now, x0, y0) {
  const X0 = x0 * 16 - LEFT, Y0 = y0 * 16 - UP
  hard.fill(0); rock.fill(0); down.fill(0); fill.fill(0); rise.fill(0)
  raise(now, X0, Y0)
  sides()
  noSlits()
  noBits()
  noStubs()
  return dots(x0, y0, X0, Y0)
}

// how high every dot stands: between the middles of four tiles each ground and each ledge ends along the painted ground's border
// (is a dot, `a` to `e` as near to each of the four, inside what those tiles are of that count?)
const inside = (ia, ib, id, ie, a, b, d, e, rag) => 16 * ((ia ? a : 0) + (ib ? b : 0) + (id ? d : 0) + (ie ? e : 0) - 0.5) + rag > 0
// (is a tile, its ground `v` bared by ebb `s`, of the same sort as ground `g` of a headland?)
const alike = (g, v, s, ebb) => (g <= DRY ? v !== SEA && v <= DRY && s <= ebb : v === SEA || v > DRY)
function raise(now, X0, Y0) {
  const { k, step, ledge, steep, high, sunk, from, white, rest, shade } = now
  for (let cy = Math.floor((Y0 + 8) / 16); cy <= Math.floor((Y0 + HIGH + 8) / 16); cy++) for (let cx = Math.floor((X0 + 8) / 16); cx <= Math.floor((X0 + WIDE + 8) / 16); cx++) {
    const l = clamp(cx - 1, W - 1), r = clamp(cx, W - 1), u = clamp(cy - 1, H - 1) * W, v = clamp(cy, H - 1) * W, A = u + l, B = u + r, D = v + l, E = v + r
    const ga = now.on[A], gb = now.on[B], gd = now.on[D], ge = now.on[E], sa = step[A], sb = step[B], sd = step[D], se = step[E], la = ledge[A], lb = ledge[B], ld = ledge[D], le = ledge[E]
    const least = Math.min(ga, gb, gd, ge), most = Math.max(ga, gb, gd, ge), ledges = Math.max(la, lb, ld, le), rocks = shade[A] + shade[B] + shade[D] + shade[E]
    const plain = least === most && sa === sb && sb === sd && sd === se && la === lb && lb === ld && ld === le && rocks % 4 === 0
    const ebb = from[A] || from[B] || from[D] || from[E], pale = white[A] || white[B] || white[D] || white[E], still = Math.max(rest[A], rest[B], rest[D], rest[E])
    const bump = Math.max(high[A], high[B], high[D], high[E], sunk[A], sunk[B], sunk[D], sunk[E])
    const y0 = Math.max(0, Y0 - cy * 16 + 8), y1 = Math.min(16, Y0 + HIGH - cy * 16 + 8), x0 = Math.max(0, X0 - cx * 16 + 8), x1 = Math.min(16, X0 + WIDE - cx * 16 + 8)
    if (plain && !bump && !still && !rocks) {   // (level ground, as most of it is)
      const over = ga === SEA ? SHORE : (OVER[ga] ?? 0) + (EACH[ga] ?? 0) * la, h0 = steep[A], h1 = steep[B] - h0, h2 = steep[D] - h0, h3 = steep[E] - steep[D] - h1
      for (let j = y0; j < y1; j++) for (let i = x0, t = (cy * 16 - 8 + j - Y0) * WIDE + cx * 16 - 8 + i - X0, q = (j + 0.5) / 16; i < x1; i++, t++) { const p = (i + 0.5) / 16; on[t] = ga; z[t] = over; left[t] = h0 + h1 * p + h2 * q + h3 * p * q }
      continue
    }
    for (let j = y0; j < y1; j++) {
      const Y = cy * 16 - 8 + j, q = (j + 0.5) / 16
      for (let i = x0, t = (Y - Y0) * WIDE + cx * 16 - 8 + i - X0; i < x1; i++, t++) {
        const p = (i + 0.5) / 16, a = (1 - p) * (1 - q), b = p * (1 - q), d = (1 - p) * q, e = p * q, rag = plain ? 0 : raggedAt(cx * 16 - 8 + i, Y)
        let g = least
        if (!plain) for (let L = least + 1; L <= most; L++) if (inside(ga >= L, gb >= L, gd >= L, ge >= L, a, b, d, e, rag)) g = L
        if (rocks && (rocks === 4 || inside(shade[A], shade[B], shade[D], shade[E], a, b, d, e, rag))) rock[t] = 1
        on[t] = g
        left[t] = steep[A] * a + steep[B] * b + steep[D] * d + steep[E] * e
        const hollow = bump > 0 ? sunk[A] * a + sunk[B] * b + sunk[D] * d + sunk[E] * e : 0
        if (g === SEA) { z[t] = SHORE - hollow * HOLLOW * Math.max(0, k - ebb); continue }
        // which ebb bared it, and which ledge it is part of
        let s = plain ? sa : k, ledgeOf = plain ? la : 0
        if (!plain) {
          for (let m = 0; m < k; m++) if (inside(sa <= m, sb <= m, sd <= m, se <= m, a, b, d, e, rag)) { s = m; break }
          for (let m = 1; m <= ledges; m++) if (inside(la >= m, lb >= m, ld >= m, le >= m, a, b, d, e, rag)) ledgeOf = m
        }
        // the headland there, by those of the four tiles that are of the same sort of ground
        let head = 0
        if (bump > 5) {
          const pa = alike(g, ga, sa, ebb) ? a : 0, pb = alike(g, gb, sb, ebb) ? b : 0, pd = alike(g, gd, sd, ebb) ? d : 0, pe = alike(g, ge, se, ebb) ? e : 0
          head = (high[A] * pa + high[B] * pb + high[D] * pd + high[E] * pe) / Math.max(1e-6, pa + pb + pd + pe)
          head = headland(head)
        }
        if (head > 9 && s <= ebb) hard[t] = pale ? 2 : 1
        z[t] = (s <= ebb ? head : -hollow * HOLLOW * (s - ebb)) + (OVER[g] ?? 0) + (EACH[g] ?? 0) * ledgeOf
        if (still) z[t] = Math.max(LEAST, z[t] - ISLE * still)
      }
    }
  }
}
// down every column: the nearest edge above, and whether any side still reaches here
const edges = new Int32Array(HIGH)
function sides() {
  for (let x = 1; x < WIDE - 1; x++) for (let y = 1, n = 0; y < HIGH; y++) {
    const t = y * WIDE + x, q = t - WIDE
    if (n === 0 && z[q] === z[t]) continue
    const drop = z[q] - z[t]
    if (drop > 2.5 && drop * left[q] > 4 && !down[q] && on[q] !== SEA) edges[n++] = q
    if (!n) continue
    let m = 0, end = -1
    for (let i = 0; i < n; i++) {
      const l = edges[i], v = z[l] - z[t], row = l / WIDE | 0
      if (v > 2.5 && v * left[l] >= y - row) { edges[m++] = l; end = Math.max(end, row + v * left[l]) }
    }
    n = m
    if (!n) continue
    const l = edges[n - 1], row = l / WIDE | 0
    down[t] = Math.min(255, y - row); rise[t] = end - row; lip[t] = l
  }
}
// no drips and no slits: a side is at least six dots wide wherever one looks along it
function noSlits() {
  for (let y = 1; y < HIGH; y++) for (let x = 1, from = -1, gap = -1; x < WIDE; x++) {
    const t = y * WIDE + x, is = x < WIDE - 1 && down[t] > 0
    if (is) {
      if (from >= 0) continue
      if (gap > 0 && x - gap < 5) for (let u = gap; u < x; u++) { const q = y * WIDE + u; if (hard[q] === hard[y * WIDE + gap - 1] || !hard[q]) { down[q] = down[t]; rise[q] = rise[t]; lip[q] = lip[t] } }
      from = x
    } else if (from >= 0) {
      if (x - from < 6) for (let u = from; u < x; u++) { const q = y * WIDE + u; if (y + 1 < HIGH && down[q + WIDE] && down[q] <= 4) fill[q] = on[lip[q]]; down[q] = 0 } else gap = x
      from = -1
    }
  }
}
// bits of a side under twelve dots wide that hang on an edge running north are left out: from the south that edge is a line
const wide = new Uint8Array(ALL)
function noBits() {
  const bits = []
  wide.fill(0)
  for (let y = 0; y < HIGH; y++) for (let x = 0, from = -1; x <= WIDE; x++) {
    const is = x < WIDE && down[y * WIDE + x]
    if (is && from < 0) from = x
    if (is || from < 0) continue
    if (x - from >= 12) wide.fill(1, y * WIDE + from, y * WIDE + x); else bits.push([y, from, x])
    from = -1
  }
  for (const [y, a, b] of bits) {
    let by = false
    for (let v = 1; v <= 14 && !by; v++) for (let x = a; x < b && !by; x++) by = !!((y + v < HIGH && wide[(y + v) * WIDE + x]) || (y >= v && wide[(y - v) * WIDE + x]))
    if (!by) down.fill(0, y * WIDE + a, y * WIDE + b)
  }
}
// what is no more than a stub of a side is left out: a low bank under 22 dots wide, a ledge of rock under 30
const seen = new Uint8Array(ALL), mine = new Int32Array(ALL), about = [-1, 1, -WIDE, WIDE, -WIDE - 1, -WIDE + 1, WIDE - 1, WIDE + 1]
const sortOf = t => (hard[lip[t]] ? 2 : on[lip[t]] <= DRY ? 0 : 1)
function noStubs() {
  seen.fill(0)
  for (let s = 0; s < ALL; s++) {
    if (!down[s] || seen[s]) continue
    const as = sortOf(s)
    let n = 1, x0 = WIDE, x1 = 0, most = 0, rocky = false
    mine[0] = s; seen[s] = 1
    for (let k = 0; k < n; k++) {
      const t = mine[k], x = t % WIDE, l = lip[t]
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (rise[t] > most) most = rise[t]
      if (hard[l] || on[l] === ROCK || on[l] === SALT) rocky = true
      for (let d = 0; d < 8; d++) { const q = t + about[d]; if (q >= 0 && q < ALL && down[q] && !seen[q] && sortOf(q) === as) { seen[q] = 1; mine[n++] = q } }
    }
    // (a strip with side to its left and right is part of that)
    let shut = 0
    if (x1 - x0 < 12) for (let k = 0; k < n; k++) { const row = mine[k] - mine[k] % WIDE; if (down[row + x0 - 1] && down[row + x1 + 1]) shut++ }
    if (shut <= n / 2 && ((most < 22 && x1 - x0 + 1 < (rocky ? 30 : 22)) || n < 60)) for (let k = 0; k < n; k++) down[mine[k]] = 0
  }
}

// ---- its dots ----
const colour = new Uint32Array(P * P * 256), sort = new Uint8Array(P * P * 256), lines = new Set()
function dots(x0, y0, X0, Y0) {
  const side = P * 16
  colour.fill(0); sort.fill(0); lines.clear()
  for (const at of uneven()) for (let n = 0; n < 256; n++) {
    const ox = (at % P) * 16 + (n & 15), oy = (at / P | 0) * 16 + (n >> 4), t = (oy + UP) * WIDE + ox + LEFT, what = dotAt(t, X0 + LEFT + ox, Y0 + UP + oy)
    if (!ink) continue
    colour[oy * side + ox] = ink; sort[oy * side + ox] = what
    if (what === WHAT.line) lines.add(t)
  }
  noSpecks(side)
  return cut(x0, y0, side)
}
const drop = (q, t) => z[q] - z[t]
// the line of what stands at q: its own ground's, a headland's always rock's
const lineOf = q => F[hard[q] === 2 ? 'salt' : hard[q] && on[q] !== SALT ? 'rock' : KIND[on[q]]][4]
// ledges of the same ground: where no side of this height comes down close by further south, the ground slopes away unseen
const same = (q, t) => on[q] === on[t] && (on[t] === ROCK || on[t] === SALT)
const closeBy = (q, t) => { for (let j = 2; j <= 8; j += 2) { const f = q + j * WIDE; if (down[f]) return Math.abs(drop(f, t)) < 8 } return false }
// does high ground end at t, towards the dot q to the east or the west of it?
const ends = (q, t) => (down[q] || !same(q, t) || closeBy(q, t)) && (down[q] ? rise[q] > 6 && drop(lip[q], t) > 6 : drop(q, t) * left[q] > (on[q] <= DRY ? 13 : 5))

// What dot t of the window is (WHAT), and in `ink` its colour, 0 where the ground shows as it is; (X, Y) that dot on the map.
let ink = 0
function dotAt(t, X, Y) {
  ink = 0
  if (fill[t]) { ink = BODY[fill[t]]; return WHAT.none }
  const g = on[t], wet = g === SEA
  if (down[t]) {
    const l = lip[t], low = hard[l] === 1 && rise[t] < 19 && !wet && on[l] !== ROCK
    ink = sideDot(on[l], down[t], rise[t], X, Y, wet || g === SHEET, low ? 0 : hard[l])
    return WHAT.side
  }
  // the line where high ground ends to the east or the west (of two, the western one's)
  const east = ends(t + 1, t) ? t + 1 : ends(t - 1, t) ? t - 1 : 0
  if (east) { ink = lineOf(down[east] ? lip[east] : east); return WHAT.line }
  // (where rock ends beside other ground the painter has that line)
  const n = t - WIDE, s = t + WIDE
  if (g !== ROCK && (on[t - 1] === ROCK || on[t + 1] === ROCK || on[s] === ROCK || (on[n] === ROCK && !down[n]))) return WHAT.none
  // to the north
  if (drop(s, t) * left[s] > (on[s] <= DRY ? 13 : 5) && !same(s, t)) { ink = lineOf(s); return WHAT.line }
  // a cliff's edge is rock also where sand lies behind it: the sand begins a few dots back
  let what = WHAT.none, rim = false
  if (!wet && g <= DRY) for (let j = 1, q = s; j <= 9; j++, q += WIDE) {
    if (!down[q]) continue
    if (down[q] === 1 && hard[lip[q]] && on[lip[q]] <= DRY && rise[q] > 9) {
      const deep = 5 + 4 * noise(X / 7, 3.3, 461)
      if (j < deep) { rim = true; ink = j <= 2 ? F.rock[0] : j < deep - 1 ? BODY[ROCK] : F.rock[4]; what = WHAT.lip }
    }
    break
  }
  // the foot of a side
  let foot = 0
  for (let j = 1, q = n; j <= 4 && !foot; j++, q -= WIDE) if (down[q] && rise[q] > 5) foot = j
  if (foot && !wet) { if (!rim) { ink = FOOT[foot <= 2 ? 0 : 1]; what = WHAT.shade } return what }
  if (foot) { ink = foot <= 2 && noise(X / 5, 1.5, 401) > 0.26 ? C.foam[0] : noise(X / 4, Y / 3, 402) > 0.42 ? C.foam[1] : 0; if (ink) return WHAT.foam }
  // the shade a height throws to the east
  if (shaded(t)) { if (!rim) { ink = EAST; what = WHAT.shade } return what }
  if (wet || rim) return what
  // the light line along the edge of a side, and the grass bent over it
  let edge = 0
  for (let j = 1, q = s; j <= 6 && !edge; j++, q += WIDE) if (down[q] === 1 && rise[q] > 5) edge = j
  const green = g === GRASS ? C.grass : g === HEATH ? C.heath : null
  if (edge && edge <= 2) ink = green ? green[0] : F[KIND[g]][0]; else if (edge && green) ink = green[1]
  return ink ? WHAT.lip : WHAT.none
}
// The tiles of the piece (y * P + x) that anything can be painted on: those with a dot unlike the next within reach of what is looked at
// from them, some two tiles to the west and one to all other sides.
function uneven() {
  const across = P + 4, level = new Uint8Array(across * (P + 2)), out = []   // (from tile (-2, -1) of the piece)
  const flat = (x, y) => {
    const t0 = (y * 16 + UP) * WIDE + x * 16 + LEFT, g = on[t0], h = z[t0]
    for (let v = 0; v < 16; v++) for (let t = t0 + v * WIDE, e = t + 16; t < e; t++) if (on[t] !== g || z[t] !== h || down[t] || rock[t] || fill[t]) return 0
    return 1
  }
  for (let y = -1; y <= P; y++) for (let x = -2; x < P + 2; x++) level[(y + 1) * across + x + 2] = flat(x, y)
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const t0 = (y * 16 + UP) * WIDE + x * 16 + LEFT
    let still = true
    for (let v = -1; v <= 1 && still; v++) for (let u = -2; u <= 1 && still; u++) { const t = t0 + (v * WIDE + u) * 16; still = !!level[(y + v + 1) * across + x + u + 2] && z[t] === z[t0] && on[t] === on[t0] }
    if (!still) out.push(y * P + x)
  }
  return out
}
const BACK = Array.from({ length: 15 }, (_, n) => 2 * n + 2 + Math.round((2 * n + 2) * 0.35) * WIDE)   // the dot 2, 4, ... 30 to the west, and somewhat north
function shaded(t) {
  const h = z[t]
  for (let n = 0, j = 2; n < 15; n++, j += 2) {
    const q = t - BACK[n]
    if (q < 0) return false
    const d = z[q] - h
    if (d > 4 && (on[q] > DRY || d > 13) && d * left[q] * 0.46 >= j && !same(q, t)) return true
    if (rock[q] && j <= 24) return true
  }
  return false
}
// a line of a few dots that belongs to no side is a speck
function noSpecks(side) {
  const met = new Set()
  for (const t0 of lines) {
    if (met.has(t0)) continue
    const bit = [t0]
    let keep = false
    met.add(t0)
    for (const t of bit) {
      const x = t % WIDE - LEFT, y = (t / WIDE | 0) - UP
      if (x <= 0 || y <= 0 || x >= side - 1 || y >= side - 1) keep = true
      for (const d of about) { const q = t + d; if (down[q] || on[q] !== on[t]) keep = true; if (lines.has(q) && !met.has(q)) { met.add(q); bit.push(q) } }
    }
    if (!keep && bit.length < 14) for (const t of bit) { const o = ((t / WIDE | 0) - UP) * side + t % WIDE - LEFT; colour[o] = sort[o] = 0 }
  }
}
// the piece in tiles, those with anything on them
function cut(x0, y0, side) {
  const out = []
  for (let y = 0; y < Math.min(P, H - y0); y++) for (let x = 0; x < Math.min(P, W - x0); x++) {
    const squares = new Uint32Array(256), what = new Uint8Array(256), tall = new Uint8Array(256)
    let any = false, high = false
    for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) {
      const o = (y * 16 + v) * side + x * 16 + u, t = (y * 16 + v + UP) * WIDE + x * 16 + u + LEFT, d = v * 16 + u
      if (colour[o]) { squares[d] = colour[o]; what[d] = sort[o]; any = true }
      if (down[t] && !fill[t]) { tall[d] = Math.min(255, rise[t]); high = true }
    }
    if (any) out.push({ i: (y0 + y) * W + x0 + x, squares, what, tall: high ? tall : null })
  }
  return out
}

// ---- a dot of a side, `d` dots below its edge, `rise` dots high ----
// upright pieces of it, none as wide as the next: which one, how far across it (0..1), how wide it is
function piece(X, wide, s) {
  const at = c => (c + 0.2 + 0.6 * rnd(c, 3, s)) * wide
  let c = Math.floor(X / wide)
  if (X < at(c)) c--
  if (X >= at(c + 1)) c++
  return [c, (X - at(c)) / (at(c + 1) - at(c)), at(c + 1) - at(c)]
}
// `g` the ground on top, `head` 1 for a headland's, 2 for one of white rock; `wet` with water at its foot
function sideDot(g, d, rise, X, Y, wet, head) {
  const kind = KIND[g], white = head === 2 || (head && kind === 'salt'), T = F[head ? (white ? 'salt' : 'rock') : kind], above = rise - d
  if (above < (rise > 24 ? 2 : 1.3)) return T[4]
  if (kind === 'earth') {   // turf hangs over the edge
    const [c, u] = piece(X, 5.5, 410), hang = Math.min(rise * 0.5, 3 + 4.5 * rnd(c, 1, 411) * (1 - (2 * u - 1) ** 2)), green = g === GRASS ? C.grass : C.heath
    if (d < hang) return green[d < hang - 1.4 ? 2 : 3]
    if (d < hang + 1.5) return T[4]
  }
  const tall = rise > STOPS
  if (head || kind === 'rock') {
    if (wet && above < 5) return !white && (above < 3 || noise(X / 4, 7, 423) > 0.5) ? C.weed[1] : T[4]
    const [c, u, wide] = piece(X + 0.16 * d + 2.4 * noise(Y / 5, 4, 420), rise > 34 ? 21 : tall ? 15 : 10, 421)
    if (u * wide < 1.25 && d < rise * (0.45 + 0.8 * rnd(c, 9, 422))) return T[4]
    // ledges across it, lit, with their shade under them
    let under = -1
    for (let m = 0, n = rise > 34 ? 2 : rise > 17 ? 1 : 0; m < n; m++) {
      const q = d - rise * ((m + 0.36 + 0.34 * rnd(c, 11 + m, 424)) / n)
      if (q >= 0) under = q
      if (q >= 0 && q < 2.8) return T[q < 1.5 ? 0 : 4]
    }
    return u < 0.44 + 0.3 * rnd(c, 12, 425) + 0.12 * (noise(d / 4, c, 426) - 0.5) ? T[under > 0 && d > rise * 0.55 ? 2 : 1] : T[3]
  }
  if (kind === 'earth') {
    const [c, u, wide] = piece(X + 2 * noise(Y / 7, 2, 412), 17, 413)
    if (tall && rnd(c, 5, 414) > 0.45) {   // a stone in it
      const x = (u - 0.3 - 0.4 * rnd(c, 6, 415)) * wide, y = d - rise * (0.45 + 0.3 * rnd(c, 7, 416)), r = 2 + 2 * rnd(c, 8, 417)
      if (x * x + y * y * 1.6 < r * r) return C.rock[y < -0.25 * r ? 0 : 2]
      if (x * x + y * y * 1.6 < (r + 1.1) ** 2) return T[4]
    }
    return u < 0.62 ? T[d > rise * 0.7 ? 2 : 1] : T[3]
  }
  if (kind === 'salt') { const [, u, wide] = piece(X, 8, 430); return u * wide < 1 && d > 1.5 ? T[3] : above < 3 ? T[3] : u < 0.55 ? T[1] : T[2] }
  // sand slides: soft upright folds, a fan of it at the foot
  if (d < 1.4) return T[3]
  const [c, u] = piece(X + 2.2 * noise(Y / 9, 3, 440), tall ? 21 : 13, 441), fan = tall ? rise * (0.14 + 0.26 * rnd(c, 2, 442)) * Math.max(0, 1 - Math.abs(u - 0.5) * 2.1) : 0
  if (above < fan) return T[above > fan - 1.2 ? 0 : 1]
  return u < 0.6 + 0.16 * (noise(d / 5, c, 445) - 0.5) ? T[d > rise * 0.66 ? 2 : 1] : T[d > rise * 0.5 ? 3 : 2]
}

// ---- the squares ----
// Each different square once, 128 to a row, in the order they came: add(dots) → its name, 'tide_<n>'.
export function makeSheet() {
  const names = new Map(), list = []
  return {
    add(dots) {
      const key = String.fromCharCode(...new Uint16Array(dots.buffer, dots.byteOffset, 512))
      if (!names.has(key)) { names.set(key, `tide_${list.length}`); list.push(dots) }
      return names.get(key)
    },
    picture() {
      const width = 128 * 16, height = Math.max(1, Math.ceil(list.length / 128)) * 16, pixels = new Uint32Array(width * height)
      list.forEach((dots, n) => { for (let y = 0; y < 16; y++) pixels.set(dots.subarray(y * 16, y * 16 + 16), ((n >> 7) * 16 + y) * width + (n & 127) * 16) })
      return { width, height, pixels: new Uint8Array(pixels.buffer) }
    },
  }
}
