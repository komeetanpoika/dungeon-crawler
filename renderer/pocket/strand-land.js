// The strand's land from its plan (plan-strand.js): what is land, what is shallow and what is deep
// water, and what ground the land is. The plan's shapes are crisp; they are bent by slow noise,
// less about the landmarks, and then laid out on the grid: nothing is narrower than two tiles,
// and wet sand always lies between land and water. Pure in the plan. DOM-free, and never part of
// the game.
import { spread, patches } from './maze.js'
import { askew } from './strand-noise.js'
import { RANKS } from '../data/strand-beds.js'
import { W, H } from './plan-strand.js'

export const LANDS = ['pines', 'dunes', 'flat', 'skerry', 'salt']
export const [SEA, SHOAL, WET, DRY, EARTH, SALT, GRASS, HEATH, ROCK] = RANKS.keys()
export const DEEP = 0, SHALLOW = 1, LAND = 2
const N = W * H
const PUDDLE = 24, ISLET = 40, SPECK = 14   // tiles: water, land, or a patch of one ground, that is smaller goes over to what lies about it
const TOP = 82                              // the strand's first row
const BY_THE_SHORE = 2                      // tiles of shallow water before every shore
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t) }
export const beside = i => [i - 1, i + 1, i - W, i + W]
const AROUND = [-W - 1, -W, 1 - W, -1, 1, W - 1, W, W + 1]

// { w, h, kind, bed, country, water }, a byte a tile each: `kind` DEEP, SHALLOW or LAND; `bed` its rank (strand-beds.js);
// `country` a number in LANDS; `water` 1 where the plan has deep water kept.
export function layShore(plan) {
  const noise = (salt, x, y, freq) => askew(plan.seed, salt, x, y, freq) - 0.5
  const { land, shallows, water } = shapes(plan, noise)
  const country = Uint8Array.from({ length: N }, (_, i) => countryAt(plan.lands, i % W, Math.floor(i / W), noise))
  const shore = { w: W, h: H, land, shallows, water, country, kind: new Uint8Array(N), bed: new Uint8Array(N) }
  settleWater(shore)
  grounds(plan, shore, noise)
  return shore
}

// ---- land and water ----
function shapes({ shore: { land: lands, shallows: shoals, isles, minus, keep, still }, start }, noise) {
  // the point of the plan that lies at a tile (the wood is hardly bent)
  const bent = (x, y) => {
    let k = smooth((y - 118) / 40)
    for (const [a, b, r] of still) k = Math.min(k, smooth((Math.hypot(x - a, y - b) - r) / 22))
    const n = (salt, freq) => noise(salt, x, y, freq), shore = 5 * (0.35 + 0.65 * k)
    return [
      x + k * (24 * n(1, 1 / 42) + 11 * n(2, 1 / 15)) + shore * n(3, 1 / 6),
      y + k * (24 * n(4, 1 / 42) + 11 * n(5, 1 / 15)) + shore * n(6, 1 / 6),
    ]
  }
  const land = new Uint8Array(N), shallows = new Uint8Array(N), water = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    const [u, v] = bent(i % W, Math.floor(i / W)), over = f => f(u, v) > 0, isle = isles.some(over)
    water[i] = minus.some(over) || (!isle && keep.some(over)) ? 1 : 0
    land[i] = !water[i] && (isle || lands.some(over)) ? 1 : 0
    shallows[i] = !water[i] && !land[i] && shoals.some(over) ? 1 : 0
  }
  broad(land)
  for (const p of patches(land.map(v => 1 - v), W)) if (p.length < PUDDLE) for (const i of p) land[i] = 1
  for (const p of patches(land, W)) if (p.length < ISLET) for (const i of p) { land[i] = 0; shallows[i] = 1 }
  // land no way leads to, over land or shallows, is water
  const way = spread(land.map((v, i) => v | shallows[i]), W, [start[1] * W + start[0]]).d
  for (let i = 0; i < N; i++) if (way[i] === Infinity) land[i] = shallows[i] = 0
  return { land, shallows, water }
}
// Nothing of it, and nothing it leaves out, narrower than two tiles: what is part of no square of two by two goes. `held(i)`:
// a tile that stays as it is.
export function broad(on, held = () => false) {
  const square = (i, v) => [[0, 1, W, W + 1], [-1, 0, W - 1, W], [-W, 1 - W, 0, 1], [-W - 1, -W, -1, 0]].some(q => q.every(d => on[i + d] === v))
  for (let round = 0, moved = 1; moved && round < 8; round++) {
    moved = 0
    for (const v of [1, 0]) {
      const go = []
      for (let i = W + 1; i < N - W - 1; i++) if (on[i] === v && !held(i) && !square(i, v)) go.push(i)
      for (const i of go) { on[i] = 1 - v; moved++ }
    }
  }
  return on
}

// What is shallow: where the plan says so, and before every shore, but where it keeps the water deep; and so the `kind` of every tile.
export function settleWater(shore) {
  const { land, shallows, water, kind } = shore
  let near = land.slice()
  for (let r = 0; r < BY_THE_SHORE; r++) { const next = near.slice(); for (let i = W + 1; i < N - W - 1; i++) if (!near[i] && AROUND.some(d => near[i + d])) next[i] = 1; near = next }
  const stood = broad(Uint8Array.from(land, (v, i) => (v || shallows[i] || (near[i] && !water[i]) ? 1 : 0)), i => land[i] === 1)
  for (const p of patches(stood.map(v => 1 - v), W)) if (p.length < PUDDLE) for (const i of p) stood[i] = 1
  for (let i = 0; i < N; i++) kind[i] = land[i] ? LAND : stood[i] ? SHALLOW : DEEP
}

// ---- what ground it is ----
function countryAt(lands, x, y, noise) {
  const X = x + 26 * noise(11, x, y, 1 / 30) + 10 * noise(12, x, y, 1 / 9), Y = y + 26 * noise(13, x, y, 1 / 30) + 10 * noise(14, x, y, 1 / 9)
  let best = null, least = Infinity
  for (const [name, a, b] of lands) { const d = Math.hypot(X - a, (Y - b) * 1.15); if (d < least) { least = d; best = name } }
  return LANDS.indexOf(best)
}
// by its country and by how many tiles the water is off
function groundAt(country, d, x, y, noise) {
  const n = (salt, freq) => noise(salt, x, y, freq), f = 0.2 * n(25, 1 / 7), rag = 4 * n(24, 1 / 9)
  const p = 0.5 + n(21, 1 / 17) + f, q = 0.5 + n(22, 1 / 11) + f, r = 0.5 + n(23, 1 / 26) + f
  switch (LANDS[country]) {
    case 'pines': return d < 4.4 + rag ? DRY : p > 0.66 ? HEATH : GRASS
    case 'dunes': return d > 6 + rag && p > 0.6 ? (q > 0.5 ? HEATH : GRASS) : DRY
    case 'flat': return p > 0.62 && d > 5 + rag ? (r > 0.52 ? HEATH : GRASS) : q > 0.3 || d < 4 ? DRY : WET
    case 'skerry': return p + 0.012 * Math.min(d, 9) > 0.47 && d > 2 ? (q > 0.6 && d > 4 ? HEATH : ROCK) : DRY
    default: return p > 0.36 && d > 2 + rag * 0.3 ? SALT : DRY
  }
}
function grounds(plan, { land, country, bed }, noise) {
  const off = fromWater(land)
  const own = Object.values(plan.places).filter(p => p.on).map(({ x, y, on }) => ({ x, y, ...on, bed: RANKS.indexOf(on.bed) }))
  for (let i = 0; i < N; i++) {
    if (!land[i]) { bed[i] = SEA; continue }
    const x = i % W, y = Math.floor(i / W), at = own.find(p => Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry) < 1 + 0.5 * noise(41, x, y, 1 / 7))
    bed[i] = at ? at.bed : groundAt(country[i], off[i], x, y, noise)
  }
}
const fromWater = land => { const d = new Float32Array(N).fill(99); let edge = []; for (let i = 0; i < N; i++) if (!land[i]) { d[i] = 0; edge.push(i) } for (let r = 1; edge.length && r < 24; r++) { const next = []; for (const i of edge) for (const j of beside(i)) if (j >= 0 && j < N && d[j] === 99) { d[j] = r; next.push(j) } edge = next } return d }

// The last word on the ground, once the cliffs stand (strand-cliffs.js): the water by its kind; what is new land is sand; wet sand on every
// land tile by the water; beyond it a tile of dry sand before anything else grows; no ground narrower than two tiles, and no speck of one.
// `held(i)`: a tile of a cliff's side, or of its top's edge, whose ground stays.
export function settleGround({ kind, bed }, held) {
  const free = i => kind[i] === LAND && !held(i)
  const by = (i, is) => AROUND.some(d => is(i + d))
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < N; i++) if (free(i) && bed[i] < DRY) bed[i] = DRY
    const blocks = i => [[0, 1, W, W + 1], [-1, 0, W - 1, W], [-W, 1 - W, 0, 1], [-W - 1, -W, -1, 0]].some(q => q.every(d => kind[i + d] === LAND && bed[i + d] === bed[i]))
    for (let i = W + 1; i < N - W - 1; i++) if (free(i) && !blocks(i)) {
      const n = new Uint8Array(RANKS.length)
      for (const d of AROUND) if (kind[i + d] === LAND && bed[i + d] !== bed[i]) n[bed[i + d]] += Math.abs(d) === 1 || Math.abs(d) === W ? 3 : 1
      if (Math.max(...n)) bed[i] = n.indexOf(Math.max(...n))
    }
    for (const p of patches(Uint8Array.from(bed, (v, i) => (kind[i] === LAND ? v : 0)), W)) if (p.length < SPECK && free(p[0])) {
      const n = new Uint16Array(RANKS.length)
      for (const i of p) for (const j of beside(i)) if (kind[j] === LAND && bed[j] !== bed[p[0]]) n[bed[j]]++
      if (Math.max(...n)) { const to = n.indexOf(Math.max(...n)); for (const i of p) if (free(i)) bed[i] = to }
    }
    for (let i = W + 1; i < N - W - 1; i++) if (free(i) && by(i, j => kind[j] !== LAND)) bed[i] = WET
    for (let i = W + 1; i < N - W - 1; i++) if (free(i) && bed[i] > DRY && by(i, j => bed[j] === WET && kind[j] === LAND)) bed[i] = DRY
  }
  for (let i = 0; i < N; i++) if (kind[i] !== LAND) bed[i] = kind[i] === SHALLOW ? SHOAL : SEA
}
export { TOP }
