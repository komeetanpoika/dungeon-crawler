// The lagoon round the strand's islet on the outside map (kaleva.js BODIES): a round
// water with shallows before its shore, and a beach round that, which one walks all
// the way round; for a stretch in the south-east there is no beach but shallows
// alone, and he wades. Deep water lies between it and the islet. Outside the beach
// is the sea. All of it is the strand's own ground (data/strand-beds.js).
//
// In the strand itself as much of it is seen as both maps hold; there its two arms
// run out in points (`arms`, asked by strand-wood.js, which lays them).
//
//   lagoon(x, y)     what lies on a tile of the outside map: 'sea', 'shoal', 'wet',
//                    'dry', or null for what is not the lagoon's
//                    (makeLagoon makes it)
//   STONES_BY        boulders where its beach and the city's shore meet: [which
//                    (kaleva-kit.js STONES), x, y], the north-west tile of each
// Pure; DOM-free.
import { MAP, FIELDS, axesOf, bodyAt, fieldAt, BODIES, MARGIN } from './kaleva.js'

// its middle, how far in from the city, and how wide its water is from there
const MID = 30, WIDE = 32, HIGH = 29
const BEACH = 5.6, WADE = 3, SHORE = 2, OFF = 5        // tiles: the beach, the shallows inside it, those outside it, and the strand's own sea past them
const GAP = { from: 0.5, to: 1.02 }                    // where the beach is under water, as an angle from the east, turning south
const ROUND = 8                                        // the corner between the beach and the city's shore is filled as round as that
const ARM = 9                                          // rows an arm takes to run out, past what both maps hold
const APART = 2                                        // tiles of deep water at least between the islet's own and the lagoon's shallows
const Y0 = FIELDS.strand.y0, CLOSED = 5                 // rows in from the city from which the deep water shuts him off the islet
const LAND = 1, SHOAL = 2, SEA = 3, CITY = 4

// how far out from the lagoon's shore a point lies, in tiles, under 0 in its water
function outOf(v, d) {
  const a = v / WIDE, b = (d - MID) / HIGH, t = Math.atan2(b, a)
  return (Math.hypot(a, b) - 1) * (WIDE + HIGH) / 2 - 0.9 * Math.sin(3 * t + 0.6) - 0.6 * Math.sin(7 * t + 2)
}

const box = { x0: 140, y0: Y0 - 12, x1: 243, y1: MAP.h - 1 }, W = box.x1 - box.x0 + 1, H = box.y1 - box.y0 + 1
// every tile of the box: what it is, before the ground by the water is told from the rest
function lay(seaAt, arms) {
  // `off` tiles from the beach, and so many rows from the city's shore
  const corner = (x, y, off) => { let k = 0.5; while (k < ROUND && seaAt(x, y - Math.ceil(k))) k++; return off < ROUND && k < ROUND && (ROUND - off) ** 2 + (ROUND - k) ** 2 > ROUND ** 2 }
  const kind = new Uint8Array(W * H), far = BODIES.strand.share + MARGIN, body = Uint8Array.from(kind, (_, i) => (bodyAt('strand', box.x0 + i % W, box.y0 + Math.floor(i / W)) ? 1 : 0))
  for (let i = 0; i < W * H; i++) {
    const x = box.x0 + i % W, y = box.y0 + Math.floor(i / W), { v, d } = axesOf('strand', x, y)
    if (body[i]) {
      // (the islet's own end, a round beach: its shallows are worked out below)
      if (!arms && !fieldAt('strand', x, y)) kind[i] = (v / 14.5) ** 2 + ((d - far + 2) / 8.6) ** 2 < 1 ? LAND : SEA
      continue
    }
    // (an arm bends inwards from where the two maps part, thinner and thinner)
    const past = arms ? Math.max(0, d - far) : 0, out = outOf(v * (1 + 0.02 * past), d - past), thin = past / ARM * BEACH / 2
    if (out < 0) kind[i] = out > -WADE ? SHOAL : SEA
    else if (out < BEACH) kind[i] = out < thin || out > BEACH - thin ? SEA : !arms && Math.atan2(d - MID, v) > GAP.from && Math.atan2(d - MID, v) < GAP.to ? SHOAL : seaAt(x, y) || out < BEACH - 1 ? LAND : CITY
    else if (out < BEACH + SHORE + OFF) kind[i] = seaAt(x, y) ? (corner(x, y, out - BEACH) ? LAND : SEA) : CITY
    if (past && kind[i] === SHOAL) kind[i] = SEA
  }
  broad(kind, LAND, SEA)
  // shallows before every beach; deep water round the islet's own, past the line where the maps change over; no speck of either
  for (let r = 0; r < SHORE; r++) grow(kind, i => kind[i] === SEA, r ? [LAND, SHOAL] : [LAND], SHOAL)
  const deep = body.slice()
  for (let r = 0; r < APART; r++) { const was = deep.slice(); for (let i = 0; i < W * H; i++) if (!was[i] && around(i).some(j => was[j])) deep[i] = 1 }
  for (let i = 0; i < W * H; i++) if (deep[i] && !body[i] && kind[i] === SHOAL && Math.floor(i / W) + box.y0 > Y0 + CLOSED) kind[i] = SEA
  broad(kind, SEA, SHOAL)
  return kind
}
// what is `of` and part of no square of two by two goes over to `to`
function broad(kind, of, to) {
  const is = (x, y) => x < 0 || y < 0 || x >= W || y >= H || kind[y * W + x] === of, go = []
  for (let i = 0; i < W * H; i++) if (kind[i] === of) {
    const x = i % W, y = Math.floor(i / W)
    if (![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([u, v]) => is(x + u, y + v) && is(x + u + 1, y + v) && is(x + u, y + v + 1) && is(x + u + 1, y + v + 1))) go.push(i)
  }
  for (const i of go) kind[i] = to
}
// the tiles that `may` and lie by one of `by` become `to`
function grow(kind, may, by, to) {
  const was = kind.slice()
  for (let i = 0; i < W * H; i++) if (may(i) && around(i).some(j => by.includes(was[j]))) kind[i] = to
}
// Where the beach comes to the city's shore the two waters are not drawn alike.
export const STONES_BY = [['a', 156, Y0 + 1], ['c', 160, Y0 + 3], ['d', 153, Y0 + 3], ['b', 217, Y0 - 1], ['d', 221, Y0 - 1], ['c', 223, Y0]]
const around = i => {
  const x = i % W, y = Math.floor(i / W), out = []
  for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && x + u >= 0 && x + u < W && y + v >= 0 && y + v < H) out.push(i + v * W + u)
  return out
}

// `seaAt(x, y)`: whether the outside has the sea there, where no lagoon is; `arms`: as the strand itself has it
export function makeLagoon(seaAt, { arms = false } = {}) {
  const kind = lay(seaAt, arms), water = i => kind[i] === SHOAL || kind[i] === SEA
  return (x, y) => {
    if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) return null
    const i = (y - box.y0) * W + x - box.x0
    return kind[i] === SEA ? 'sea' : kind[i] === SHOAL ? 'shoal' : kind[i] === LAND ? (around(i).some(water) ? 'wet' : 'dry') : null
  }
}
