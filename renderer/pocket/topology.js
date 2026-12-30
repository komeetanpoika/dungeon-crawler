// The one swappable piece of a pocket region: how its inside relates to its
// outside. Everything the game knows about where things are inside goes
// through a topology object (the design's interface):
//
//   w, h, square            the inside map's size and the funnel's square in it
//   outsideOf(ix, iy)       the outside tile this inside tile stands for (floats)
//   depthOf(ix, iy)         0 in a gate's copy, 1 at the deepest
//   lookAt(ix, iy)          copy the outside tile { copy: true, X, Y }, or draw
//                           the deep at virtual coordinates { copy: false, X, Y }
//   gates                   [{ id, side, outside, inside, offset }]
//   patchOf(ix, iy)         the nearest gate's patch holding the tile, or null
//   boxOf(ix, iy)           the gate whose box holds the tile, or null: the
//                           part of the inside kept like the outside, cell
//                           for cell, as far as a wide window shows
//   boxOfOutside(X, Y)      the same, asked of an outside tile
//   exitAt(ix, iy)          stepping here returns you outside, or null
//   seam(ix, iy, nx, ny)    a step that lands somewhere else, or null
//
// The funnel is honest: square radius maps to square radius and the angle
// round the centre is kept, so the inside's east rim stands for the region's
// east edge. A topology that lies (later) answers `seam` instead.
import { REGION, GATES, gateCell, inRegion } from './layout.js'

export const INSIDE = 320, COPY = 24, BLEND = 8
// A patch's band: the ring OUT_BLEND wide round a gate's copy that still
// counts as the gate's (no dunes, depth 0, the scenery's offset).
export const OUT_BLEND = 16
// Sideways a copy covers a tile a step and the funnel's rim a quarter of
// one, so beside a patch outsideOf holds the copy's edge until the funnel
// catches up, and lets go of it over HOLD tiles of depth past the copy.
export const HOLD = 48
// ...and sideways between HOLD_NEAR and HOLD_FAR steps from the gate's line,
// so one gate's hold has all but gone where another gate is the nearer
// (about a tenth of it is left there: under a tile's step in the answer).
export const HOLD_NEAR = 80, HOLD_FAR = 112
// The outside ground a step covers at the very middle.
export const DEEP_STEP = 0.07
// A gate's box: how far from a gate, across and down, the two maps are kept
// alike cell for cell, so that a window showing more than a copy still
// shows nothing change at the switch (2816 by 1664 px at 32 px a tile).
// Beyond a copy the box holds, out of the region, the outside's land (copied
// when the inside is built) and, under the copy, the inside's (session.js
// makes the outside's ground there, which nobody walks, a picture of it).
export const VIEW = { w: 44, h: 26 }
export const PAD = Math.max(VIEW.w, VIEW.h, COPY) + 2
// The deep is drawn at (ix + VIRTUAL, iy + VIRTUAL): far from any tile the
// outside or the Wilds use.
export const VIRTUAL = 100000

const smooth = t => t * t * (3 - 2 * t)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
// The funnel's curve: how far in from the region's rim (outside tiles) you
// stand after `s` inside steps in from the square's rim, of `H` to the
// middle, which is `R` outside tiles in. A tile a step through a copy's
// depth (so the funnel and a gate's copy agree on a gate's line), then each
// step covers less, easing down to DEEP_STEP: the invisible line past which
// the ground opens up.
function funnelCurve(H, R) {
  const lin = COPY + 1, span = H - lin, rest = R - lin
  // rest = DEEP_STEP * span + (1 - DEEP_STEP) * L * (1 - exp(-span / L)), solved for L
  const eased = L => DEEP_STEP * span + (1 - DEEP_STEP) * L * (1 - Math.exp(-span / L))
  let lo = 1e-6, hi = 1e6
  if (rest <= eased(lo)) return s => s <= lin ? s : lin + (s - lin) * rest / span   // no room to ease: a straight line
  for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (eased(m) < rest) lo = m; else hi = m }
  const L = Math.sqrt(lo * hi)
  return s => s <= lin ? s : lin + DEEP_STEP * (s - lin) + (1 - DEEP_STEP) * L * (1 - Math.exp(-(s - lin) / L))
}
// which way is in, by the side a gate stands on; sideways is the other axis, positive
const INTO = { W: [1, 0], E: [-1, 0], N: [0, 1], S: [0, -1] }

export function funnelTopology(region = REGION, gates = GATES) {
  const H = INSIDE / 2, R = region.size / 2
  const w = INSIDE + 2 * PAD, h = w
  const square = { x0: PAD, y0: PAD, size: INSIDE }
  const cx = region.x0 + R, cy = region.y0 + R
  const mid = PAD + H
  const curve = funnelCurve(H, R)
  // outside distance from the centre (as a share of the region's half side) for a square radius rho
  const profile = rho => 1 - curve((1 - rho) * H) / R

  const along = at => Math.floor((at + 0.5) / region.size * INSIDE)
  const placed = gates.map(g => {
    const outside = gateCell(g, region)
    const last = INSIDE - 1
    const inside = g.side === 'W' ? { x: PAD, y: PAD + along(g.at) }
      : g.side === 'E' ? { x: PAD + last, y: PAD + along(g.at) }
      : g.side === 'N' ? { x: PAD + along(g.at), y: PAD }
      : { x: PAD + along(g.at), y: PAD + last }
    return { id: g.id, side: g.side, outside, inside, offset: { dx: outside.X - inside.x, dy: outside.Y - inside.y } }
  })

  const squareRadius = (ix, iy) => {
    const u = (ix + 0.5 - mid) / H, v = (iy + 0.5 - mid) / H
    return { u, v, rho: Math.max(Math.abs(u), Math.abs(v)) }
  }
  // in tile coordinates, as a copy's are: a whole number is a tile's middle
  const funnel = (ix, iy) => {
    const { u, v, rho } = squareRadius(ix, iy)
    if (rho < 1e-9) return { X: cx - 0.5, Y: cy - 0.5 }
    const k = profile(Math.min(rho, 1)) * R / rho
    return { X: cx + u * k - 0.5, Y: cy + v * k - 0.5 }
  }
  // the nearest gate and its Chebyshev distance, whatever the distance
  const nearest = (ix, iy) => {
    let best = null
    for (const gate of placed) {
      const d = Math.max(Math.abs(ix - gate.inside.x), Math.abs(iy - gate.inside.y))
      if (!best || d < best.d) best = { gate, d }
    }
    return best
  }
  const copyOf = (gate, ix, iy) => ({ X: gate.outside.X + ix - gate.inside.x, Y: gate.outside.Y + iy - gate.inside.y })

  // Past a copy the funnel answers. Inwards it agrees with the copy already
  // (the curve is a tile a step that far). Sideways it does not: a copy
  // covers a tile a step, the funnel's rim a quarter of one, and the funnel
  // draws a gate's line towards the middle. So sideways the copy is held on
  // to: a tile a step to the copy's edge, then still until the funnel has
  // caught up; and under the copy the hold lets go over HOLD tiles of depth.
  // Each part only ever grows with a step away from the gate's line, so the
  // answer never runs backwards along the line, nor across it for HOLD_NEAR
  // steps. Beyond that the hold is let go (the funnel has all but caught up
  // by the ridge; 10 to 50 tiles deep the answer eases back there by up to
  // 14 tiles: the crease a 1:1 copy on a stretched rim has to leave
  // somewhere). Written for this layout: two gates on one side, or on
  // facing sides, would need the hold thought through again.
  function outsideOf(ix, iy) {
    const n = nearest(ix, iy)
    if (n && n.d <= COPY) return copyOf(n.gate, ix, iy)
    const f = funnel(ix, iy)
    if (!n) return f
    const g = n.gate, [px, py] = INTO[g.side], ax = Math.abs(py), ay = Math.abs(px)
    const rx = ix - g.inside.x, ry = iy - g.inside.y
    const s = rx * px + ry * py, a = rx * ax + ry * ay
    const hold = (1 - smooth(clamp((s - COPY) / HOLD, 0, 1))) * (1 - smooth(clamp((Math.abs(a) - HOLD_NEAR) / (HOLD_FAR - HOLD_NEAR), 0, 1)))
    if (hold <= 0 || s < 0) return f
    const fAlong = (f.X - g.outside.X) * ax + (f.Y - g.outside.Y) * ay
    const copied = Math.abs(a) <= COPY ? a : a > 0 ? Math.max(fAlong, COPY) : Math.min(fAlong, -COPY)
    const shift = (copied - fAlong) * hold
    return { X: f.X + shift * ax, Y: f.Y + shift * ay }
  }

  function depthOf(ix, iy) {
    const { rho } = squareRadius(ix, iy)
    const n = nearest(ix, iy)
    const away = n ? clamp((n.d - COPY - OUT_BLEND) / 16, 0, 1) : 1
    return Math.min(smooth(clamp((1 - rho) / 0.6, 0, 1)), away)
  }

  // A gate's box. An outside cell is one gate's only: its copy's first,
  // else the gate it lies nearest as a window is shaped.
  const viewDist = (dx, dy) => Math.max(Math.abs(dx) / VIEW.w, Math.abs(dy) / VIEW.h)
  function ownerOf(X, Y) {
    let best = null, bd = Infinity
    for (const gate of placed) {
      const dx = X - gate.outside.X, dy = Y - gate.outside.Y
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= COPY) return gate
      const d = viewDist(dx, dy)
      if (d <= 1 && d < bd) { bd = d; best = gate }
    }
    return best
  }
  function boxOf(ix, iy) {
    for (const gate of placed) {
      const rx = ix - gate.inside.x, ry = iy - gate.inside.y
      if (viewDist(rx, ry) > 1) continue
      const X = gate.outside.X + rx, Y = gate.outside.Y + ry
      if (ownerOf(X, Y) !== gate) continue
      if (Math.max(Math.abs(rx), Math.abs(ry)) <= COPY) return gate
      // past the copy: land outside the region on the gate's outer side, the region's own under the copy
      const [px, py] = INTO[gate.side]
      if ((rx * px + ry * py < 0) !== inRegion(X, Y, region)) return gate
    }
    return null
  }
  function boxOfOutside(X, Y) {
    const gate = ownerOf(X, Y)
    return gate && boxOf(X - gate.offset.dx, Y - gate.offset.dy) === gate ? gate : null
  }

  function lookAt(ix, iy) {
    const n = nearest(ix, iy)
    if (n && n.d <= COPY) return { copy: true, ...copyOf(n.gate, ix, iy) }
    // the land outside a gate, past its copy, as far as its box reaches
    const gate = boxOf(ix, iy)
    if (gate) { const c = copyOf(gate, ix, iy); if (!inRegion(c.X, c.Y, region)) return { copy: true, ...c } }
    return { copy: false, X: ix + VIRTUAL, Y: iy + VIRTUAL }
  }

  function patchOf(ix, iy) {
    const n = nearest(ix, iy)
    return n && n.d <= COPY + OUT_BLEND ? n : null
  }

  function exitAt(ix, iy) {
    const n = nearest(ix, iy)
    if (!n || n.d > COPY) return null
    const { X, Y } = copyOf(n.gate, ix, iy)
    return inRegion(X, Y, region) ? null : { gate: n.gate.id, X, Y }
  }

  const seam = () => null

  return { w, h, square, gates: placed, outsideOf, depthOf, lookAt, patchOf, boxOf, boxOfOutside, exitAt, seam }
}
