// The strand's steep coast (the Kalevanlinna map's third region). Seen from the south only what faces south shows its
// side, so a cliff is a stretch of the south shore: blocks of rock three tiles high, in runs of three tiles, each run up to two
// rows further out or in than the one beside it, with turf, heather or bare rock to its very edge. It stops him. At both ends it
// goes down to the beach step by step (PIECES), and the sand comes out before its foot.
// And the ways: from landmark to landmark, dry all the way, down the middle of the land. Pure in the plan; DOM-free,
// and never part of the game.
import { distances, patches, spread } from './maze.js'
import { askew } from './strand-noise.js'
import { W, H, ORDER, ENTRANCE, deckOf } from './plan-strand.js'
import { SALT, GRASS, HEATH, ROCK, LANDS, LAND, broad, beside, settleWater, settleGround } from './strand-land.js'

const N = W * H
export const TALL = 3, RUN = 3          // tiles: how high a cliff is, and how wide a run of its blocks
const STEP = 2                          // rows from one run to the next, at most
// What a cliff is put together from, a piece to a run, by what stops him of it, from the upper row down: every tile with rock on a
// quarter of it or more, but for the last low stones of an end, which he steps on. An end is two of them, or one where the cliff is
// short. `turf`: the columns in which what grows on top goes to the edge; `sand`: those with the beach before their foot.
// How they look: assets/kaleva/strand-cliffs.png (kaleva-strand.js).
export const PIECES = {
  whole: { side: ['###', '###', '###'], turf: '###', sand: '...' },
  west2: { side: ['...', '..#', '.##'], turf: '..#', sand: '##.' },
  west1: { side: ['..#', '###', '###'], turf: '###', sand: '...' },
  wests: { side: ['...', '.##', '.##'], turf: '.##', sand: '#..' },
  east1: { side: ['#..', '###', '###'], turf: '###', sand: '...' },
  east2: { side: ['...', '#..', '##.'], turf: '#..', sand: '.##' },
  easts: { side: ['...', '##.', '##.'], turf: '##.', sand: '..#' },
}
// the row (1 to TALL) its edge is on in a column of a piece, 0 where nothing of it stops him
const edgeOf = (piece, u) => PIECES[piece].side.findIndex(row => row[u] === '#') + 1
const ENDS = 4                          // runs: a cliff this long goes down in two pieces at each end
const LEAST = 2                         // runs: a shorter cliff is none
const DEEP = 7                          // tiles of land there must be behind its edge
const SCRAP = 40                        // tiles
const OFF_THE_WAY = 3                   // tiles from the middle of a way

// { face, cliffs, ways, lane }: `face` a byte a tile, 1 to TALL on a cliff's side, from the upper row down, else 0; `cliffs`
// each a list of its runs { x, w, y, top, white, piece }, `y` the lowest row of the side and `top` the rank of the ground on it; `ways`
// from landmark to landmark, each a list of tiles, and `lane`, how far each tile is from the middle of one. The land of `shore` is changed with them, and settled.
export function layCliffs(plan, shore, rocks = []) {
  const { land, kind, bed, country } = shore, noise = (salt, x, y, freq) => askew(plan.seed, 300 + salt, x, y, freq)
  const feet = rocks.map(r => r.cells.filter(c => c.kind === 'stop').map(c => (r.y + c.dy) * W + r.x + c.dx))
  const ways = waysOver(plan, shore, rocks, feet), lane = distances(ways.on, W), kept = keptFor(plan, rocks)
  const face = new Uint8Array(N), cliffs = []

  // where the land ends in water to the south, by runs: the row it ends on in the middle of the three, if they lie near each other
  const ends = Array.from({ length: Math.floor(W / RUN) }, (_, n) => {
    const x = n * RUN, rows = [0, 1, 2].map(k => { const out = []; for (let y = ENTRANCE.y1 + DEEP + 4; y < H - 8; y++) if (land[y * W + x + k] && !land[(y + 1) * W + x + k]) out.push(y); return out })
    return rows[1].flatMap(y => { const a = rows[0].find(v => Math.abs(v - y) <= 3), c = rows[2].find(v => Math.abs(v - y) <= 3); return a === undefined || c === undefined ? [] : [{ x, y: [a, y, c].sort((p, q) => p - q)[1] }] })
  })
  const headland = (x, y) => plan.headlands.some(h => Math.abs(x - h.x) <= h.rx && y > h.y - 2 && y <= h.y + h.ry + 6)
  // whether there is room for a run, and whether one is wanted there
  const room = ({ x, y }) => {
    for (let u = x - 1; u <= x + RUN; u++) for (let v = y - DEEP; v <= y + 3; v++) if (kept[v * W + u]) return false
    for (let u = x; u < x + RUN; u++) for (let v = y - DEEP; v <= y - 3; v++) if (!land[v * W + u]) return false
    for (let u = x - 1; u <= x + RUN; u++) for (let v = y - TALL; v <= y + 1; v++) if (lane[v * W + u] < OFF_THE_WAY) return false
    return true
  }
  const wanted = r => room(r) && (headland(r.x + 1, r.y) || noise(1, r.x, r.y, 1 / 23) > plan.steep)
  // from run to run as long as it goes on, then one more at either side for it to go down in, where a beach is left beyond that
  const used = new Set()
  const by = (n, y, is) => (ends[n] ?? []).filter(e => !used.has(e) && Math.abs(e.y - y) <= STEP + 2 && is(e)).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0]
  const lone = (n, y) => !(ends[n] ?? []).some(e => Math.abs(e.y - y) <= 2 * STEP + 4 && (used.has(e) || wanted(e)))
  ends.forEach((list, n) => list.forEach(first => {
    if (used.has(first) || !wanted(first)) return
    const chain = [{ ...first }]
    let m = n + 1
    used.add(first)
    for (let next; (next = by(m, chain.at(-1).y, wanted)); m++) {
      const last = chain.at(-1), run = { x: next.x, y: Math.max(last.y - STEP, Math.min(last.y + STEP, next.y)) }, d = noise(5, next.x, next.y, 1 / 4) > 0.5 ? 1 : -1
      used.add(next)
      // (no more than two of them stand level: the third goes a row out or in, where there is room)
      if (chain.length > 1 && chain.slice(-2).every(r => r.y === run.y)) run.y = [d, -d].map(by => run.y + by).find(y => room({ x: run.x, y })) ?? run.y
      chain.push(run)
    }
    if (chain.length < LEAST) return
    const mid = chain[chain.length >> 1], c = LANDS[country[(mid.y - 4) * W + mid.x + 1]], v = noise(2, mid.x, mid.y, 1 / 9)
    const top = c === 'salt' ? SALT : c === 'skerry' ? (v > 0.55 ? HEATH : ROCK) : v > 0.62 ? GRASS : v > 0.3 ? HEATH : ROCK
    const west = lone(n - 2, chain[0].y) && by(n - 1, chain[0].y, room), east = lone(m + 1, chain.at(-1).y) && by(m, chain.at(-1).y, room)
    if (west) { used.add(west); chain.unshift({ x: west.x, y: chain[0].y }) }
    if (east) { used.add(east); chain.push({ x: east.x, y: chain.at(-1).y }) }
    const last = chain.length - 1, long = chain.length >= ENDS
    // (an end of two pieces goes down in one line, one of a single piece stands a row off at most)
    for (const [end, next] of [[0, 1], [last, last - 1]]) { const to = chain[next].y; chain[end].y = long ? to : Math.max(to - 1, Math.min(to + 1, chain[end].y)) }
    const piece = k => (k === 0 ? (long ? 'west2' : 'wests') : k === last ? (long ? 'east2' : 'easts') : long && k === 1 ? 'west1' : long && k === last - 1 ? 'east1' : 'whole')
    cliffs.push(chain.map((r, k) => ({ ...r, w: RUN, top, white: c === 'salt', piece: piece(k) })))
  }))

  // the land goes out to each run's edge and no further; at both ends of a cliff the beach comes out before its foot
  const columns = cliff => cliff.flatMap(r => Array.from({ length: RUN }, (_, k) => ({ ...r, u: r.x + k, edge: edgeOf(r.piece, k), turf: PIECES[r.piece].turf[k] === '#', sand: PIECES[r.piece].sand[k] === '#', side: PIECES[r.piece].side.map(row => row[k] === '#') })))
  const all = cliffs.map(columns)
  for (const cliff of all) {
    for (const { u, y, sand } of cliff) { for (let v = y - TALL - 1; v <= y; v++) land[v * W + u] = 1; if (!sand) for (let v = y + 1; v <= y + 4; v++) land[v * W + u] = 0 }
    for (const [{ u, y }, d] of [[cliff[0], -1], [cliff.at(-1), 1]]) for (const n of [1, 2]) for (let v = y - DEEP; v <= y; v++) if (!kept[v * W + u + n * d]) land[v * W + u + n * d] = 1
    for (const { u, y, side } of cliff) side.forEach((is, k) => { if (is) face[(y - TALL + 1 + k) * W + u] = k + 1 })
  }
  broad(land, i => face[i] > 0 || face[i + W] > 0 || kept[i] === 1)
  // (a scrap of beach shut off between a cliff's end and the water goes)
  for (const p of patches(Uint8Array.from(land, (v, i) => (v && !face[i] ? 1 : 0)), W)) if (p.length < SCRAP && !p.some(i => kept[i])) for (const i of p) land[i] = 0
  settleWater(shore)
  // what grows on a cliff goes to its edge, and less and less far back towards its ends
  const held = new Uint8Array(N)
  for (const cliff of all) {
    const grown = cliff.filter(c => c.turf)
    grown.forEach(({ u, y, top, edge }, n) => {
      const row = y - TALL + edge, off = Math.min(n, grown.length - 1 - n), deep = Math.min(3 + Math.round(12 * noise(3, u, y, 1 / 8)), 2 + Math.round(off * 1.4 + noise(4, u, y, 1 / 3)))
      for (let v = row - deep; v <= y; v++) if (land[v * W + u] && !kept[v * W + u]) { bed[v * W + u] = top; if (v >= row - 1) held[v * W + u] = 1 }
    })
  }
  settleGround(shore, i => held[i] === 1)
  // under the row its edge is on goes on what grows on top, under the others lies what lies before them
  for (const cliff of all) for (const { u, y, top, turf, edge, sand } of cliff) if (edge) for (let v = y; v > y - TALL + edge - 1; v--) {
    if (turf && v === y - TALL + edge) bed[v * W + u] = top
    else if (!sand) bed[v * W + u] = bed[(y + 1) * W + u]
  }
  return { face, cliffs, ways: ways.legs, lane }
}

// what no cliff comes to: the places, the pier, the tall rocks, the entrance
function keptFor(plan, rocks) {
  const kept = new Uint8Array(N), box = (x0, y0, x1, y1) => { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) kept[y * W + x] = 1 }
  for (const { x, y, w, h } of Object.values(plan.places)) box(x - w / 2 - 2, y - h / 2 - 2, x + w / 2 + 2, y + h / 2 + 3)
  for (const [x, y] of deckOf(plan)) box(x - 6, y - 5, x + 3, y + 5)
  for (const r of rocks) box(r.x - 1, r.y, r.x + r.w, r.y + r.h)
  box(0, 0, W - 1, ENTRANCE.y1 + 4)
  return kept
}

// ---- the ways ----
// From landmark to landmark over dry land, the shortest and, since that hugs the water at every bend, the clear one down the
// middle and round the tall rocks as well; and the short cut home, through the shallows.
function waysOver(plan, { land, kind }, rocks, feet) {
  const stops = new Uint8Array(N), hid = new Uint8Array(N), on = new Uint8Array(N), deck = new Set(deckOf(plan).map(([x, y]) => y * W + x))
  for (const list of feet) for (const i of list) stops[i] = 1
  const open = but => Uint8Array.from(land, (v, i) => ((v || deck.has(i)) && !stops[i] && !but?.[i] ? 1 : 0))
  const path = (from, goal) => { const out = []; for (let i = goal; i >= 0; i = from[i]) out.push(i); return out.reverse() }
  const start = plan.start[1] * W + plan.start[0], legs = []
  let here = start
  for (const name of ORDER) {
    const { d, from } = spread(open(), W, [here]), goal = name === 'pier' ? plan.pier.to[1] * W + plan.pier.to[0] : before(d, plan.places[name])
    if (goal < 0 || d[goal] === Infinity) throw new Error(`strand-cliffs: no dry way to the ${name}`)
    legs.push(path(from, goal)); here = goal
  }
  const home = spread(Uint8Array.from(kind, (v, i) => ((v || deck.has(i)) && !stops[i] ? 1 : 0)), W, [start])
  for (const l of [...legs, path(home.from, plan.pier.to[1] * W + plan.pier.to[0])]) for (const i of l) on[i] = 1
  // (what lies hidden behind a tall rock is no way either)
  for (const r of rocks) for (const c of r.cells) hid[(r.y + c.dy) * W + r.x + c.dx] = 1
  const clear = legs.map(l => middle(open(hid), l[0], l.at(-1)))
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
  const room = distances(open.map(v => 1 - v), W), cost = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), due = []
  const push = (c, i) => { (due[Math.floor(c)] ??= []).push([c, i]) }
  cost[a] = 0; push(0, a)
  for (let k = 0; k < due.length; k++) for (const [c, i] of due[k] ?? []) {
    if (c > cost[i]) continue
    if (i === b) { due.length = 0; break }
    for (const j of beside(i)) {
      if (j < 0 || j >= N || (!open[j] && j !== b)) continue
      const e = c + 1 + (room[j] < 5 ? 40 * (5 - room[j]) : 0)
      if (e < cost[j]) { cost[j] = e; from[j] = i; push(e, j) }
    }
  }
  const out = []
  if (cost[b] < Infinity) for (let i = b; i >= 0; i = from[i]) out.push(i)
  return out.reverse()
}
