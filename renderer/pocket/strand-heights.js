// How high the strand's land stands (the Kalevanlinna map's third region): the headlands
// of its plan, rock that drops straight into the sea, with turf on it where dunes and
// heath are; ledges on bare rock; low terraces on the salt. This is what is the same at
// every level of the sea, a number a tile. How it looks from the south at one level:
// strand-sides.js. Pure in the plan. DOM-free, and never part of the game.
import { distances, spread, patches } from './maze.js'
import { askew } from './strand-noise.js'
import { W, H, ORDER, ENTRANCE, deckOf } from './plan-strand.js'
import { SEA, SHEET, WET, DRY, SALT, GRASS, HEATH, ROCK, LANDS, GREEN, greenless, unruled } from './strand-land.js'

const N = W * H
const CLIFF = 9, WALL = 12   // dots: ground of a headland that stands higher than this is its top; how high it is over the next tile that looks like a wall there
// How far each ground stands over wet sand, in dots, and `EACH` a ledge of rock, a terrace of salt. The sea lies lower.
export const OVER = { [DRY]: 6, [GRASS]: 14, [HEATH]: 14, [ROCK]: 13, [SALT]: 4.8 }, EACH = { [ROCK]: 17, [SALT]: 8 }, SHORE = -4
export const HOLLOW = 0.17         // of what `sunk` says, so much lower for each ebb after a headland's own
export const ISLE = 6.5, LEAST = 8 // a headland's top that is an isle stands so much lower for each ebb to come, and never lower than this
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t) }
const beside = i => [i - 1, i + 1, i - W, i + W]

// The heights of the land `bare` (strand-land.js layShore), round the feet of the tall `rocks`
// (strand-rocks.js). A number a tile each:
//   shore   the land with the headlands on it: some tiles of `step` and `bed` are others now
//   top     1 on the top of a headland
//   high    how high a headland stands over its shore there, in dots, and `from` the ebb that joins it to the land
//   white   1 where it is one of white rock
//   sunk    how much lower the ground lies before a headland, for its side to stand the taller
//   until   the ebb that joins it, for a headland's top that stands as an isle till then; else 0
//   ledge   0..3, the ledge of the rock, or terrace of the salt, it is part of
//   steep   0..1, how much of a height is left there: by the ways the land slopes
//   shades  at each level of the sea, 1 where a tall rock stands and throws its shade
//   lane    how far it is to the middle of a way, in tiles; `ways` those, one after the other, each a list of tiles
export function layHeights(plan, bare, rocks = []) {
  const noise = (salt, x, y, freq) => askew(plan.seed, 300 + salt, x, y, freq), last = Math.max(...plan.shore.steps.map(([k]) => k))
  const step = bare.step.slice(), bed = bare.bed.slice(), feet = rocks.map(r => r.cells.filter(c => c.kind === 'stop').map(c => (r.y + c.dy) * W + r.x + c.dx))
  const ways = waysOver(plan, step, rocks, feet), lane = distances(ways.on, W)
  const h = headlands(plan, step, lane, noise)
  dressHeadlands(h, step, bed, bare.country, lane, noise, last)
  heather(plan, h, step, bed, noise, last)
  const until = isles(h, step, bed, last)
  greenless(step, bed)
  settle(h, step, bed, last)
  unruled(step, bed, last)
  greenless(step, bed)
  settle(h, step, bed, last)
  const sunk = hollows(h, step, bed, last), about = aboutPlaces(plan)
  const top = Uint8Array.from(h.high, (v, i) => (v > CLIFF && bed[i] > DRY && step[i] <= last ? 1 : 0))
  turns(until, step, bed, bare)
  const ledge = ledges(bed, step, about, noise, last, plan.level ?? [])
  return {
    shore: { ...bare, step, bed }, top, high: h.high, from: h.from, white: h.white, sunk, until,
    ledge, steep: slopes({ step, bed }, h, ledge, lane, noise, last),
    shades: Array.from({ length: last + 1 }, (_, k) => { const at = new Uint8Array(N); rocks.forEach((r, n) => { for (const i of feet[n]) at[i - Math.round(r.sea[k] / 16) * W] = 1 }); return at }),
    ways: ways.legs, lane,
  }
}

// How high each tile stands at level k of the sea, over wet sand, in dots; the sea lies lower. A headland whose ebb is still to come
// stands lower too, a little for each, but never quite down.
export function heightOf(shore, { high, sunk, from, until, ledge }, k) {
  return Float32Array.from(shore.step, (v, i) => {
    if (v > k) return SHORE - sunk[i] * HOLLOW * Math.max(0, k - from[i])
    const land = v <= from[i] ? headland(high[i]) : -sunk[i] * HOLLOW * (v - from[i]), z = land + (OVER[shore.bed[i]] ?? 0) + (EACH[shore.bed[i]] ?? 0) * ledge[i]
    return until[i] > k ? Math.max(LEAST, z - ISLE * (until[i] - k)) : z
  })
}
// (a headland's outermost, up to CLIFF, is a slope)
export const headland = h => (h > CLIFF ? h : h > 5 ? (h - 5) * 2.25 : 0)

// ---- the ways ----
// From landmark to landmark as the sea lets him, the shortest and, since that hugs the water at every bend, the
// clear one down the middle and round the tall rocks as well; and the shortest way home at the last.
function waysOver(plan, step, rocks, feet) {
  const stops = new Uint8Array(N), hid = new Uint8Array(N), on = new Uint8Array(N), deck = new Set(deckOf(plan).map(([x, y]) => y * W + x))
  for (const list of feet) for (const i of list) stops[i] = 1
  const open = (k, but) => Uint8Array.from(step, (v, i) => ((v <= k || (deck.has(i) && k >= 4)) && !stops[i] && !but?.[i] ? 1 : 0))
  const path = (from, goal) => { const out = []; for (let i = goal; i >= 0; i = from[i]) out.push(i); return out.reverse() }
  const legs = []
  let here = plan.start[1] * W + plan.start[0]
  ORDER.forEach((name, k) => {
    const { d, from } = spread(open(k), W, [here]), goal = name === 'pier' ? plan.pier.to[1] * W + plan.pier.to[0] : before(d, plan.places[name])
    if (goal < 0 || d[goal] === Infinity) return
    legs.push(path(from, goal)); here = goal
  })
  const home = spread(open(5), W, [plan.start[1] * W + plan.start[0]])
  for (const l of [...legs, path(home.from, plan.pier.to[1] * W + plan.pier.to[0])]) for (const i of l) on[i] = 1
  // (what lies hidden behind a tall rock is no way either)
  for (const r of rocks) for (const c of r.cells) hid[(r.y + c.dy) * W + r.x + c.dx] = 1
  const clear = legs.map((l, k) => middle(open(k, hid), l[0], l.at(-1)))
  for (const l of clear) for (const i of l) on[i] = 1
  return { on, legs: clear.map((l, k) => (l.length ? l : legs[k])) }
}
// the tile he comes to before a landmark: the nearest in reach to the one below its middle
function before(d, { x, y, h }) {
  let best = -1, least = 16
  for (let v = -16; v <= 16; v++) for (let u = -16; u <= 16; u++) { const i = (Math.round(y + h / 2 - 1) + v) * W + x + u, off = Math.hypot(u, v); if (d[i] < Infinity && off < least) { least = off; best = i } }
  return best
}
// from a to b down the middle of what is open: dear where the edge of it is nearer than five tiles
function middle(open, a, b) {
  const room = distances(open.map(v => 1 - v), W), cost = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), heap = []
  const push = (c, i) => { heap.push([c, i]); for (let n = heap.length - 1; n;) { const m = (n - 1) >> 1; if (heap[m][0] <= heap[n][0]) break; [heap[n], heap[m]] = [heap[m], heap[n]]; n = m } }
  const pop = () => {
    const first = heap[0], end = heap.pop()
    if (heap.length) for (let n = heap[0] = end, at = 0; n;) { let m = 2 * at + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[at][0] <= heap[m][0]) break; [heap[at], heap[m]] = [heap[m], heap[at]]; at = m }
    return first
  }
  cost[a] = 0; push(0, a)
  while (heap.length) {
    const [c, i] = pop()
    if (c > cost[i]) continue
    if (i === b) break
    for (const j of beside(i)) {
      if (j < 0 || j >= N || (!open[j] && j !== b)) continue
      const e = c + 1 + (room[j] < 5 ? 40 * (5 - room[j]) : 0)
      if (e < cost[j]) { cost[j] = e; from[j] = i; push(e, j) }
    }
  }
  const out = []
  if (cost[b] < Infinity) for (let i = b; i >= 0; i = from[i]) out.push(i)
  return out
}

// ---- the headlands ----
// { high, whole, from, white }: `high` falls off to all sides, ragged; `whole` the same before any of it is taken away again
function headlands({ headlands }, step, lane, noise) {
  const high = new Float32Array(N), from = new Uint8Array(N), white = new Uint8Array(N)
  for (const { x, y, rx, ry, high: most, from: ebb, white: pale = false } of headlands) for (let v = Math.max(0, Math.floor(y - ry)); v <= y + ry; v++) for (let u = Math.floor(x - rx); u <= x + rx; u++) {
    const i = v * W + u, d = Math.hypot((u - x) / rx, (v - y) / ry) + 0.24 * (noise(12, u, v, 1 / 9) - 0.5), z = most * smooth((1 - d) / 0.34) * smooth((v - 147) / 20)
    if (z > high[i]) { high[i] = z; from[i] = ebb; white[i] = pale ? 1 : 0 }
  }
  return { high, whole: high.slice(), from, white }
}
// Rock along their edge, turf on them where dunes and heath are.
function dressHeadlands({ high, from }, step, bed, country, lane, noise, last) {
  const was = bed.slice(), land = i => step[i] <= last, off = Array.from({ length: last + 1 }, (_, s) => distances(Uint8Array.from(step, v => (v > s ? 1 : 0)), W))
  for (let i = 0; i < N; i++) if (land(i) && high[i] > CLIFF && step[i] <= from[i] && lane[i] >= 3 && was[i] !== SALT && !GREEN(was[i])) {
    const x = i % W, y = (i - x) / W
    if (off[from[i]][i] > (2.4 + 5 * noise(9, x, y, 1 / 7)) * smooth((high[i] - 6 - 10 * noise(14, x, y, 1 / 5)) / 14)) continue
    const c = LANDS[country[i]]
    bed[i] = c === 'flat' || c === 'skerry' ? ROCK : c === 'salt' ? SALT : noise(10, x, y, 1 / 9) > 0.44 ? HEATH : GRASS
  }
  for (let round = 0; round < 3; round++) { const now = bed.slice(); for (let i = W; i < N - W; i++) if (land(i) && now[i] !== was[i] && beside(i).filter(j => land(j) && now[j] === now[i]).length < 2) bed[i] = was[i] }
  // a cliff's edge is rock: where sand lies in it for four tiles at most, the rock runs through, three rows deep
  const on = (i, s) => land(i) && step[i] <= s && high[i] > CLIFF
  let row = null
  for (let r = 0; r < 3; r++) {
    const now = []
    for (let i = W; i < N - W; i++) {
      if (!on(i, from[i]) || bed[i] > DRY || !(r ? row.has(i + W) : dropsSouth(i, step, high, from, last))) continue
      const to = d => { for (let j = 1; j <= 4; j++) { const q = i + d * j; if (!on(q, from[i])) return 0; if (bed[q] > DRY) return j } return 0 }
      const a = to(-1), b = to(1)
      if (a && b && a + b <= 5) now.push([i, bed[i - a] === SALT ? SALT : ROCK])
    }
    for (const [i, v] of now) bed[i] = v
    row = new Set(now.map(([i]) => i))
  }
}
// does the headland end here towards the south?
const dropsSouth = (i, step, high, from, last) => { const s = i + W; return step[s] > last || step[s] > from[i] || high[s] < high[i] - CLIFF }

// Heather where the plan has it, ragged: it stays on what is an isle at high water.
function heather({ headlands }, { high }, step, bed, noise, last) {
  for (const { heath } of headlands) if (heath) for (let i = 0; i < N; i++) if (step[i] <= last && high[i] > CLIFF && bed[i] > DRY) {
    const x = i % W, y = (i - x) / W, bent = salt => 7 * (noise(salt, x, y, 1 / 6) - 0.5)
    if (heath(x + bent(15), y + bent(16)) > 0) bed[i] = HEATH
  }
}

// What stands high was never under the sea: the top of a headland that a later ebb joins to the land is an isle
// till then. `step` is set right, and the ebb handed back that ends each.
function isles({ high, from }, step, bed, last) {
  const isle = new Uint8Array(N), until = new Uint8Array(N), later = (i, s) => step[i] > 0 && step[i] <= s && bed[i] > DRY
  // (the rock behind its lip belongs to it)
  for (let i = 8 * W; i < N; i++) if (high[i] >= (bed[i] === ROCK ? 8 : 20) && later(i, from[i])) for (let j = 0; j <= 5 && later(i - j * W, from[i]); j++) isle[i - j * W] = 1
  for (let round = 0; round < 3; round++) for (let i = W; i < N - W; i++) {
    const n = beside(i).filter(j => isle[j]).length
    if (!isle[i] && n >= 3 && step[i] <= last && bed[i] > DRY) isle[i] = 1; else if (isle[i] && n < 2) isle[i] = 0
  }
  for (const p of patches(isle, W)) if (p.length >= 30) { const ebb = Math.max(...p.map(i => from[i])); for (const i of p) { step[i] = 0; until[i] = ebb } }
  return until
}

// Its edges have been moved since: what is part of an isle now has the turn of the rest, what is none any more has none.
function turns(until, step, bed, bare) {
  for (let i = 0; i < N; i++) if (until[i] && (step[i] > 0 || bed[i] <= DRY)) { until[i] = 0; if (bed[i] <= DRY) step[i] = bare.step[i] }
  for (let round = 0; round < 6; round++) for (let i = W; i < N - W; i++) if (step[i] === 0 && bare.step[i] > 0 && !until[i]) until[i] = Math.max(...beside(i).map(j => until[j]))
}

// No speck of rock, heath, grass or salt, no sliver of other ground up on a headland; and sand is never the top of a cliff:
// at a headland's end it lies low beside the rock, in the middle of one it is rock.
function settle({ high, from }, step, bed, last) {
  const land = i => step[i] <= last
  const most = (p, counts) => {
    const mine = new Set(p), n = new Uint32Array(ROCK + 1)
    for (const i of p) for (const j of beside(i)) if (!mine.has(j) && counts(i, j)) n[bed[j]]++
    const top = Math.max(...n)
    if (top) for (const i of p) bed[i] = n.indexOf(top)
  }
  for (const g of [ROCK, HEATH, GRASS, SALT]) for (const p of patches(bed.map((v, i) => (v === g && land(i) ? 1 : 0)), W)) if (p.length < 15) most(p, (i, j) => land(j) && allowed(bed[j], p, step))
  for (const g of [DRY, WET, SHEET, HEATH, GRASS]) for (const p of patches(bed.map((v, i) => (v === g && land(i) && high[i] > 5 && step[i] <= from[i] ? 1 : 0)), W)) {
    if (p.length >= 16) continue
    const mine = new Set(p)
    if (p.some(i => beside(i).some(j => !mine.has(j) && bed[j] === g && step[j] <= from[i]))) continue
    most(p, (i, j) => step[j] <= from[i] && allowed(bed[j], p, step))
  }
  for (let round = 0; round < 24; round++) for (let i = W; i < N - W; i++) {
    if (!land(i) || bed[i] > DRY || high[i] <= 5 || step[i] > from[i] || !dropsSouth(i, step, high, from, last)) continue
    const rock = j => land(j) && step[j] <= from[i] && high[j] > CLIFF && bed[j] > DRY
    if (rock(i - 1) && rock(i + 1)) bed[i] = bed[i - 1]; else high[i] = 0
  }
}
// (nothing green comes to where the sea was)
const allowed = (g, p, step) => !GREEN(g) || p.every(i => step[i] === 0)

// How much of a height is left: by the ways the land slopes, and here and there besides; the entrance, set by hand, lies level,
// and behind it the heights come up over a few tiles; and what a later ebb bares never comes up as a wall over ground he stood on
// before it.
function slopes({ step, bed }, { from }, ledge, lane, noise, last) {
  const steep = Float32Array.from(lane, (d, i) => Math.min(smooth((d - 2.6) / 3.4), smooth((0.86 - noise(3, i % W, Math.floor(i / W), 1 / 9)) / 0.14), smooth((Math.floor(i / W) - ENTRANCE.y1 - 1) / 6)))
  const over = i => (OVER[bed[i]] ?? 0) + (EACH[bed[i]] ?? 0) * ledge[i]
  for (let i = 0, s = W; s < N; i++, s++) if (step[i] <= last && step[i] > from[i] && step[s] < step[i] && over(i) - over(s) >= WALL) steep[i] = steep[s] = 0
  return steep
}

// The ground before a headland lies lower, so that its side stands taller; that hollow ends where the rock does.
function hollows({ high, whole, from }, step, bed, last) {
  const before = new Uint8Array(N), sunk = new Float32Array(N), land = i => step[i] <= last && step[i] <= from[i]
  for (let i = 0; i < N; i++) if (whole[i] > 0) for (let j = 0, c = i; j <= 28 && c >= 0 && whole[c] > 0; j++, c -= W) if (land(c)) { before[i] = high[c] > CLIFF && bed[c] > DRY ? 1 : 0; break }
  for (let i = 8; i < N - 8; i++) if (before[i]) { let d = 1; while (d < 7 && before[i - d] && before[i + d]) d++; sunk[i] = whole[i] * smooth((d - 1) / 5) }
  return sunk
}

// ---- ledges ----
// how near a landmark, 0..1: its own ground is nearly level
function aboutPlaces({ places, pier }) {
  const about = new Float32Array(N), boxes = [...Object.values(places).map(({ x, y, w, h }) => [x, y, w / 2 + 3, h / 2 + 3]), [...pier.from, 16, 9]]
  for (const [x, y, rx, ry] of boxes) for (let i = 0; i < N; i++) about[i] = Math.max(about[i], smooth(2.1 - 1.5 * Math.hypot((i % W - x) / rx, (Math.floor(i / W) - y) / ry)))
  return about
}
// up from the edge of the rock, and of the salt
function ledges(bed, step, about, noise, last, level) {
  const land = i => step[i] <= last, within = g => distances(Uint8Array.from(bed, (v, i) => (v !== g || !land(i) ? 1 : 0)), W), rock = within(ROCK), salt = within(SALT), ledge = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i - x) / W
    let v = rock[i] > 0 ? 0.1 + 0.16 * Math.min(rock[i], 10) + 2.7 * (noise(1, x, y, 1 / 17) - 0.42) : salt[i] > 0 ? 0.12 * Math.min(salt[i], 7) + 3 * (noise(2, x, y, 1 / 16) - 0.42) : 0
    if (about[i] > 0) v = v * (1 - about[i]) + about[i] * (bed[i] === ROCK ? 1.5 : 0.4)
    ledge[i] = Math.floor(Math.max(0, Math.min(3.4, v)))
  }
  for (let round = 0; round < 4; round++) for (let i = W; i < N - W; i++) if (land(i)) {
    const same = beside(i).filter(j => land(j) && bed[j] === bed[i])
    if (same.filter(j => ledge[j] > ledge[i]).length >= 3) ledge[i]++; else if (ledge[i] && same.filter(j => ledge[j] < ledge[i]).length >= 3) ledge[i]--
  }
  for (let l = 3; l > 0; l--) for (const p of patches(Uint8Array.from(ledge, (v, i) => (v >= l && land(i) ? 1 : 0)), W)) if (p.length < 26) for (const i of p) ledge[i] = l - 1
  for (const [x0, y0, x1, y1] of level) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ledge[y * W + x] = 0
  return ledge
}
