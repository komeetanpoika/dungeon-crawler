// Where a way crosses from one Wilds piece to the next, and whether it can.
// A gate is a property of its edge, decided from the frame's water alone
// (water-field.js worldWet: the same whatever either piece was dealt), so the
// two pieces sharing the edge always agree on it.
//
// The edge's hashed offset (20..59, as it always was) is where the gate would
// go. It moves to the nearest offset whose corridor (lanes g-1..g+2) is dry
// across both frames, where the edge has one: most bridges in the frame never
// arise. Failing that, to the nearest offset whose two path lanes can be
// crossed: each lane's twelve frame cells with land at both ends and no run of
// water longer than CAP (a footbridge in the frame). Failing that, it stays.
// A path's gate that cannot be crossed is shut: no corridor on either side. A
// road's gate is always open (the user: roads always arrive; their bridge may
// be as long as it must, and may turn).
//
// (The bridges round, 2026-12-07; spec rules 5, 7 and 7a.)
import { PIECE, FRAME, biomeSampler } from './layout.js'
import { roadSides } from './roads.js'
import { worldWet } from './water-field.js'
import { hashInt } from './rand.js'

export const GATE_LO = 20, GATE_SPAN = 40
// the longest run of water a footbridge spans (spec rule 2)
export const CAP = 8
const CACHE_MAX = 4000
const cache = new Map()

// An edge by its own name: the piece west of it and 'E', or north of it and 'S'.
const edgeOf = (wx, wy, side) =>
  side === 'E' ? [wx, wy, 'E'] : side === 'W' ? [wx - 1, wy, 'E'] : side === 'S' ? [wx, wy, 'S'] : [wx, wy - 1, 'S']

function decide(seed, ex, ey, axis) {
  const g0 = GATE_LO + hashInt(seed, ex, ey, axis === 'E' ? 321 : 322) % GATE_SPAN
  // the frame band: world tiles of lanes GATE_LO-1 .. GATE_LO+GATE_SPAN+1, FRAME each side of the edge
  const lo = GATE_LO - 1, hi = GATE_LO + GATE_SPAN + 1
  const at = (o, k) => axis === 'E' ? [(ex + 1) * PIECE + k, ey * PIECE + o] : [ex * PIECE + o, (ey + 1) * PIECE + k]
  const [ax, ay] = at(lo, -FRAME), [bx, by] = at(hi, FRAME - 1)
  const country = biomeSampler(seed, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))
  const dry = [], cross = []
  for (let o = lo; o <= hi; o++) {
    let allDry = true, run = 0, ok = true, first = false, last = false
    for (let k = -FRAME; k < FRAME; k++) {
      const [X, Y] = at(o, k)
      const w = worldWet(seed, X, Y, country)
      if (w) allDry = false
      if (k === -FRAME) first = w
      if (k === FRAME - 1) last = w
      run = w ? run + 1 : 0
      if (run > CAP) ok = false
    }
    dry[o] = allDry
    cross[o] = ok && !first && !last
  }
  const isDry = g => dry[g - 1] && dry[g] && dry[g + 1] && dry[g + 2]
  const crossable = g => cross[g] && cross[g + 1]
  // the offset nearest g0 that `want` takes (the lower of two equally near)
  const nearest = want => {
    for (let d = 0; d < GATE_SPAN; d++) for (const g of [g0 - d, g0 + d]) if (g >= GATE_LO && g < GATE_LO + GATE_SPAN && want(g)) return g
    return null
  }
  const g = nearest(isDry) ?? nearest(crossable) ?? g0
  const road = roadSides(seed, ex, ey)[axis]
  const lanes = road ? [g - 1, g, g + 1, g + 2] : [g, g + 1]
  return Object.freeze({ at: g, open: road || crossable(g), road, wet: lanes.some(o => !dry[o]) })
}

// The gate on `side` of piece (wx, wy): `at` its offset along the edge,
// `open` whether a way may cross there, `road` whether a road does, `wet`
// whether water lies under its worn lanes in the frame (a bridge there).
export function gateState(seed, wx, wy, side) {
  const [ex, ey, axis] = edgeOf(wx, wy, side)
  const key = `${seed}:${ex},${ey},${axis}`
  let s = cache.get(key)
  if (s === undefined) {
    if (cache.size >= CACHE_MAX) cache.clear()
    cache.set(key, s = decide(seed, ex, ey, axis))
  }
  return s
}

// Where the path crosses a piece edge, as an offset along that edge.
export const gateAt = (seed, wx, wy, side) => gateState(seed, wx, wy, side).at
