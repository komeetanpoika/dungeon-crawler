// The mirage: the pocket's second test map (docs: pocket.md). A desert with
// an open edge: no ridge, no gates. You walk onto the sand anywhere, and
// where nothing but sand is left in view the map under you is swapped for
// the deep, a desert many times the size. Nothing on screen tells: the sand
// in view is carried across. The way back is the same trick the other way.
//
// This file is the layout and the maths, pure and DOM-free:
//   - the desert's shape on the outside map (desertAt)
//   - a window's box (boxFor): the cells it can show round the hero
//   - the core (topology.core): the outside cells whose box holds only plain
//     sand. Standing there he is switched to the deep.
//   - where a crossing lands (enterAt, exitNear, exitFar): by the direction
//     from the desert's middle, so the side you came in by is the side you
//     are on; and near the last crossing by that crossing's own offset, so
//     turning round retraces your steps tile for tile.
// Coordinates are tiles; north is negative Y.
import { plainTable, HYST } from './plain.js'

export const MIRAGE_SEED = 11
export const OUTSIDE = 240
// The desert: a rounded square about DESERT.r from its middle, its edge
// wandering by DESERT.wobble either way.
export const DESERT = { cx: 140, cy: 120, r: 48, wobble: 4.5 }
// (level with the desert's middle: the path runs straight east to the sand)
export const SPAWN = { x: 62, y: 120 }
// The deep: DEEP tiles across, with PAD tiles of sand all round it for what
// a window shows past its rim (the sand carried in from the outside lies
// there). Level sand for BAND tiles in from the rim: what is carried across
// is never a dune or a tall thing cut in two.
export const DEEP = 720
export const PAD = 72
export const BAND = 64
// He is switched out HYST + 1 tiles out of the core (turning round) or at
// least that far past the rim (elsewhere): plain.js, where the core is.
export { HYST }
// The deep's sand and scenery are drawn as if it lay this far off, so they
// are not the outside's own again.
export const VIRTUAL = 100000
// A crossing moves him a whole number of STEP tiles each way: the tile
// cache's chunk (render/tile-layer.js CHUNK; a test holds them equal), so
// the chunks drawn on screen are moved along with the cells and not drawn
// again, which would be a stutter in open sand. For that the way in lands
// up to STEP - 1 tiles in from the rim, and the way out waits, for up to
// STEP steps past the rim, for a step that fits.
export const STEP = 16
// How near the last crossing the next one keeps its offset: REACH on the
// way out, NEAR_IN on the way in (less than the core is wide, so an old
// way in is not used from the core's other side).
export const REACH = 16, NEAR_IN = 6

const edgeR = a => DESERT.r + DESERT.wobble * (0.45 * Math.sin(3 * a + 1.3) + 0.3 * Math.sin(5 * a + 4.1) + 0.25 * Math.sin(11 * a + 0.7))
export function desertAt(X, Y) {
  const dx = X - DESERT.cx, dy = Y - DESERT.cy
  if (!dx && !dy) return true
  return Math.abs(dx) ** 3 + Math.abs(dy) ** 3 <= edgeR(Math.atan2(dy, dx)) ** 3
}

// What a window of view.w by view.h pixels can show round the hero, in
// tiles each way, and a little more: the camera's shake, a picture that
// overhangs its cell (scenery/place.js BOX: 2 to the side, 4 up from a cell
// below the window, 1 down).
export function boxFor(view) {
  const hw = Math.ceil(view.w / 64), hh = Math.ceil(view.h / 64)
  // (he may stand HYST + STEP + 1 past the rim, and the box and its margin must still be on the map)
  const cap = v => Math.min(v, PAD - (HYST + STEP + 1) - (HYST + 1) - 6)
  return { l: cap(hw + 3), r: cap(hw + 3), u: cap(hh + 2), d: cap(hh + 5) }
}

const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

export function mirageTopology({ deep = DEEP } = {}) {
  const w = deep + 2 * PAD, half = (deep - 1) / 2, mid = PAD + half
  // plain sand, the core and the fit for a big window (plain.js); the fit
  // keeps the desert's middle in the core
  const { plain, clear, clearBox, core, fit } = plainTable(OUTSIDE, OUTSIDE, desertAt, { x: DESERT.cx, y: DESERT.cy })

  const rimDepth = (x, y) => Math.min(x - PAD, y - PAD, PAD + deep - 1 - x, PAD + deep - 1 - y)
  const lo = PAD, hi = PAD + deep - 1
  const onRim = v => Math.max(lo, Math.min(hi, Math.round(v)))
  // the deep coordinate nearest qv that is whole steps from outside coordinate pv, not past the rim
  const snapIn = (pv, qv) => { let v = pv + STEP * Math.round((qv - pv) / STEP); while (v < lo) v += STEP; while (v > hi) v -= STEP; return v }

  // The deep cell for outside cell p, just come into the core from `from`:
  // by the last crossing's offset if that was near, else by the direction
  // from the desert's middle, whole steps away and just inside the rim.
  function enterAt(p, from = p, anchor = null) {
    if (anchor && cheb(p, anchor.p) <= NEAR_IN) return { x: p.x + anchor.q.x - anchor.p.x, y: p.y + anchor.q.y - anchor.p.y }
    let dx = p.x - DESERT.cx, dy = p.y - DESERT.cy
    if (!dx && !dy) { dx = from.x - DESERT.cx; dy = from.y - DESERT.cy }
    if (!dx && !dy) dx = -1
    const m = Math.max(Math.abs(dx), Math.abs(dy))
    return { x: snapIn(p.x, onRim(mid + dx / m * half)), y: snapIn(p.y, onRim(mid + dy / m * half)) }
  }

  // The way out near the last crossing: the outside cell his deep cell q
  // stands for by that crossing's offset, and whether he is out: HYST + 1
  // steps out of the core. Null far from that crossing.
  function exitNear(q, box, anchor) {
    if (!anchor || cheb(q, anchor.q) > REACH) return null
    const p = { x: q.x - (anchor.q.x - anchor.p.x), y: q.y - (anchor.q.y - anchor.p.y) }
    // (no core cell within HYST of it; its box is then still all sand, the
    // core's being G = HYST + 1 wider each way)
    for (let dy = -HYST; dy <= HYST; dy++) for (let dx = -HYST; dx <= HYST; dx++) if (core(p.x + dx, p.y + dy, box)) return { p, out: false }
    return { p, out: true }
  }

  // The way out anywhere else, for deep cell q past the rim: the outside
  // cell by the core's edge in his direction from the middle, clear of the
  // core, with nothing but plain sand in the box. `whole`: it is whole
  // steps from q. Where no such cell is near he walks on (null), and after
  // STEP more steps is let out where the direction says, whole or not.
  function exitFar(q, box) {
    const depth = rimDepth(q.x, q.y)
    if (depth >= -HYST) return null
    const dx = q.x - mid, dy = q.y - mid, m = Math.max(Math.abs(dx), Math.abs(dy)) || 1
    const at = t => ({ x: Math.round(DESERT.cx + dx / m * t), y: Math.round(DESERT.cy + dy / m * t) })
    const ring = p => !core(p.x, p.y, box) && clearBox(p.x, p.y, box)
    let t = 0
    while (t < OUTSIDE && core(at(t).x, at(t).y, box)) t++
    let p0 = at(t)
    for (let k = HYST; k > 0; k--) if (ring(at(t + k))) { p0 = at(t + k); break }
    const kx = Math.round((q.x - p0.x) / STEP), ky = Math.round((q.y - p0.y) / STEP)
    // (the nearest such cell, a step at most from where the direction says: by
    // a corner of the core the ring's next whole row or column is that far)
    // And on his side: along the way he walks out, at least half as far
    // from the desert's middle as the core's edge is there (a big window's
    // core is small, and a cell beside it is no cell beyond it).
    const across = Math.abs(dx) >= Math.abs(dy), sign = Math.sign(across ? dx : dy) || 1
    const far = p => (across ? p.x - DESERT.cx : p.y - DESERT.cy) * sign
    const least = Math.max(1, Math.ceil(far(at(t)) / 2))
    let best = null, bd = STEP + 1
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = { x: q.x - (kx + i) * STEP, y: q.y - (ky + j) * STEP }
      const d = cheb(p, p0)
      if (d < bd && far(p) >= least && ring(p)) { bd = d; best = p }
    }
    if (best) return { p: best, whole: true }
    return depth < -HYST - STEP ? { p: p0, whole: false } : null
  }

  // Where a deep tile stands on the map, for the readout: the rim a dozen
  // tiles in from the desert's edge, the middle in the middle.
  const outsideOf = (x, y) => ({ X: DESERT.cx + (x - mid) / half * (DESERT.r - 12), Y: DESERT.cy + (y - mid) / half * (DESERT.r - 12) })
  const depthOf = (x, y) => Math.max(0, Math.min(1, (rimDepth(x, y) - BAND) / (Math.floor(half) - BAND)))

  return { kind: 'mirage', w, h: w, deep, square: { x0: PAD, y0: PAD, size: deep }, gates: [],
    plain, clear, clearBox, core, fit, rimDepth, enterAt, exitNear, exitFar, outsideOf, depthOf, seam: () => null }
}
