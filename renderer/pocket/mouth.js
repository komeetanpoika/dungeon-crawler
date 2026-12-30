// A region with a fixed mouth (the design's "One land, two maps" and "The
// switch"). Where field.js (the older way) copies a box and lands him by where
// he crossed, a region here has ONE offset between its outside map and its
// deep, a whole number of STEPs each way (so a tile-cache chunk on one map is a
// whole chunk on the other): outside cell p and deep cell p + offset are the
// same place, for the field's depth in from the city (the mouth). Nothing is
// copied at a switch; this file is only the geometry. Pure and DOM-free: its
// functions take cells and nothing else (no window, no map, no randomness).
//
// Axes as field.js has them: `a` along the open side, `d` in from it, 0 on the
// field's first row (its box's edge toward the city) and negative in the pad
// towards the city. The side turns them into x and y (`spot`). Names: outside
// cells are (X, Y), deep cells (x, y); toDeep gives {x, y}, toOutside {X, Y}.
//
// The offset along centres the field on the deep. The offset towards the city
// is whole by one of two means: on the south side the pad (72 or more rows
// past d = 0) is the smallest that makes it whole; on the north and west the
// deep's d = 0 row is fixed by its far end (d = depth - 1 is its first row or
// column), so the few rows of slack lie on the far side, past d = depth - 1,
// where the country's barrier stands, and the pad is 72.
//
// The two switch lines are by `d` (the outside's `out`, the deep's `in`, two
// apart = HYST): fixed numbers, the same at every window size, and they hold
// across the mouth's whole band (inBand: the field and RIM beside it, should
// anybody get there), not the field alone. The shared zone
// is every outside cell a window of VIEW_MAX can show from a cell between them,
// widened to whole chunks, and is held by reference in both maps.
import { PAD, HYST, STEP } from './mirage.js'
import { SIGHT } from '../wilds/desert.js'
import { FIELDS, DEEPS, MAP, fieldAt } from './kaleva.js'

export const LINE = { out: 8, in: 10 }
export const MARGIN = 4
// how far beside the field, along, the mouth's band reaches (inBand)
export const RIM = 2
export const VIEW_MAX = { w: 2560, h: 1440 }
export { SIGHT }

const AXES = { N: { alongX: true, city: 1 }, S: { alongX: true, city: -1 }, W: { alongX: false, city: 1 } }
const clamp01 = v => Math.max(0, Math.min(1, v))
const down = (v, m) => Math.floor(v / m) * m

// What a window shows from its middle, in tiles: boxFor's numbers without its
// clamp (a clamp is for the pad of the older maps), plus 3.
export function reachFor(view) {
  const hw = Math.ceil(view.w / 64), hh = Math.ceil(view.h / 64)
  return { l: hw + 3 + 3, r: hw + 3 + 3, u: hh + 2 + 3, d: hh + 5 + 3 }
}

export function mouthTopology({ name, side, field, at, along, depth, W, H }) {
  if (HYST !== LINE.in - LINE.out) throw new Error('the lines lie HYST apart')
  const { alongX, city } = AXES[side]
  const alongOf = (x, y) => alongX ? x : y
  const towardOf = (x, y) => city * (alongX ? y : x)
  const spot = (al, t) => alongX ? { x: al, y: city * t } : { x: city * t, y: al }

  const fa0 = alongX ? field.x0 : field.y0, fa1 = alongX ? field.x1 : field.y1
  const tA = towardOf(field.x0, field.y0), tB = towardOf(field.x1, field.y1)
  const ft0 = Math.min(tA, tB), ft1 = Math.max(tA, tB)
  const length = ft1 - ft0 + 1

  // the deep's d = 0 row, in its towards-the-city coordinate, and the pad
  let rimT, pad
  if (city > 0) {
    pad = PAD
    rimT = depth - 1
    while ((rimT - ft1) % STEP !== 0) rimT++
  } else {
    pad = PAD
    while ((-pad - ft1) % STEP !== 0) pad++
    rimT = -pad
  }
  const cell = (a, d) => spot(a, rimT - d)
  const adOf = (x, y) => ({ a: alongOf(x, y), d: rimT - towardOf(x, y) })
  const tExtent = city > 0 ? rimT + 1 + pad : pad + depth
  const w = alongX ? along : tExtent, h = alongX ? tExtent : along

  // the offset: along centres the field on the deep's width; towards the city
  // is rimT - ft1 on the toward axis (d is the same number on both maps)
  const dAlong = STEP * Math.round(((along - 1) / 2 - (fa0 + fa1) / 2) / STEP)
  const dToward = rimT - ft1
  const dd = alongX ? { dx: dAlong, dy: city * dToward } : { dx: city * dToward, dy: dAlong }
  const offset = { dx: dd.dx, dy: dd.dy }
  const toDeep = (X, Y) => ({ x: X + offset.dx, y: Y + offset.dy })
  const toOutside = (x, y) => ({ X: x - offset.dx, Y: y - offset.dy })
  const mouth = { a0: fa0 + dAlong, a1: fa1 + dAlong, length }

  // the zone: a window of VIEW_MAX from any cell on the band between the lines
  // (the near edge wanders less than `out` in, so the band is the field's full
  // width), widened to whole chunks, clipped to the outside map
  const reach = reachFor(VIEW_MAX)
  const bandT0 = ft1 - LINE.in, bandT1 = ft1 - LINE.out
  const b = [spot(fa0, bandT0), spot(fa1, bandT1)]
  const bx0 = Math.min(b[0].x, b[1].x), bx1 = Math.max(b[0].x, b[1].x)
  const by0 = Math.min(b[0].y, b[1].y), by1 = Math.max(b[0].y, b[1].y)
  const zoneBox = {
    X0: Math.max(0, down(bx0 - reach.l, STEP)), Y0: Math.max(0, down(by0 - reach.u, STEP)),
    X1: Math.min(W, Math.ceil((bx1 + reach.r + 1) / STEP) * STEP) - 1,
    Y1: Math.min(H, Math.ceil((by1 + reach.d + 1) / STEP) * STEP) - 1,
  }
  const zone = (X, Y) => X >= zoneBox.X0 && X <= zoneBox.X1 && Y >= zoneBox.Y0 && Y <= zoneBox.Y1

  const inField = (x, y) => {
    const { X, Y } = toOutside(x, y)
    return adOf(x, y).d < length && !!at(X, Y)
  }
  // the mouth's band: the field's depth (0 <= d < length), its width and RIM
  // more on each side, on the outside map. Beside the field it is the
  // outside's land, which the deep holds and walks as the outside does: the
  // in line holds across all of it.
  const inBand = (x, y) => {
    const { a, d } = adOf(x, y), { X, Y } = toOutside(x, y)
    return d >= 0 && d < length && a >= mouth.a0 - RIM && a <= mouth.a1 + RIM && X >= 0 && Y >= 0 && X < W && Y < H
  }

  // where a deep tile stands on the outside, for the readout: 1 to 1 inside the
  // zone, else the same share along and deep (field.js)
  function outsideOf(x, y) {
    const o = toOutside(x, y)
    if (zone(o.X, o.Y)) return o
    const { a, d } = adOf(x, y)
    const sa = clamp01(a / (along - 1)), sd = clamp01(d / (depth - 1))
    const p = spot(Math.round(fa0 + sa * (fa1 - fa0)), Math.round(ft1 - sd * (ft1 - ft0)))
    return { X: p.x, Y: p.y }
  }
  const rimDepth = (x, y) => adOf(x, y).d
  const depthOf = (x, y) => clamp01(adOf(x, y).d / (depth - 1))

  return { kind: 'mouth', name, side, w, h, deep: { along, depth }, offset, cell, adOf, toDeep, toOutside, mouth,
    lines: { out: LINE.out, in: LINE.in }, inField, inBand, zone, zoneBox, outsideOf, depthOf, rimDepth, seam: () => null }
}

// The largest window, in pixels, that a switch shows exactly in region T:
// the one whose reach (reachFor) from every cell of the band between the
// lines (RIM beside the field included) stays inside the zone. Each side's
// room in tiles is given too.
export function exactWindow(T) {
  const z = T.zoneBox
  let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity
  for (const a of [T.mouth.a0 - RIM, T.mouth.a1 + RIM]) for (const d of [T.lines.out, T.lines.in]) {
    const c = T.cell(a, d), o = T.toOutside(c.x, c.y)
    X0 = Math.min(X0, o.X); X1 = Math.max(X1, o.X); Y0 = Math.min(Y0, o.Y); Y1 = Math.max(Y1, o.Y)
  }
  const room = { l: X0 - z.X0, r: z.X1 - X1, u: Y0 - z.Y0, d: z.Y1 - Y1 }
  // reachFor: l = r = ceil(w / 64) + 6, u = ceil(h / 64) + 5, d = ceil(h / 64) + 8
  const w = 64 * (Math.min(room.l, room.r) - 6), h = 64 * Math.min(room.u - 5, room.d - 8)
  return { w, h, room }
}

// One of the Kalevanlinna map's three regions, by name (kaleva.js).
export function kalevaMouth(name) {
  const field = FIELDS[name]
  return mouthTopology({ name, side: field.side, field, at: (x, y) => fieldAt(name, x, y), W: MAP.w, H: MAP.h, along: DEEPS[name].along, depth: DEEPS[name].depth })
}
