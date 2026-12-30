// The strand's land from its plan (plan-strand.js): which ebb bares a tile, and what
// ground it is once it lies dry. The plan's shapes are crisp; they are bent by slow noise,
// less about the landmarks, so that nothing looks ruled and nothing that is joined
// comes apart. Pure in the plan. DOM-free, and never part of the game.
import { distances, spread, patches } from './maze.js'
import { askew } from './strand-noise.js'
import { RANKS } from '../data/strand-beds.js'
import { W, H } from './plan-strand.js'

export const NEVER = 99
export const LANDS = ['pines', 'dunes', 'flat', 'skerry', 'salt']
export const [SEA, SHEET, WET, DRY, EARTH, SALT, GRASS, HEATH, ROCK] = RANKS.keys()
const N = W * H
const PUDDLE = 20, SPECK = 14   // water, or a patch of one ground, of fewer tiles goes over to what lies about it
const LEVEL = 7                 // tiles two grounds may meet in a straight line
const TOP = 82, FIRST = 163     // the strand's first row, and the first an ebb bares
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t) }
const beside = i => [i - 1, i + 1, i - W, i + W]

// { w, h, step, bed, country }, a byte a tile each: `step` 0 dry from the first, 1 to 5
// the ebb that bares it, NEVER; `bed` its rank (strand-beds.js) once it is bare, 0 where it never
// is; `country` a number in LANDS.
export function layShore(plan) {
  const noise = (salt, x, y, freq) => askew(plan.seed, salt, x, y, freq) - 0.5
  const step = steps(plan.shore, plan.start, noise), last = Math.max(...plan.shore.steps.map(([k]) => k))
  const country = Uint8Array.from({ length: N }, (_, i) => countryAt(plan.lands, i % W, Math.floor(i / W), noise))
  const bed = grounds(plan.places, step, country, noise)
  greenless(step, bed)
  unruled(step, bed, last)
  return { w: W, h: H, step, bed, country }
}

// ---- which ebb bares it ----
function steps({ steps: strokes, isles, minus, keep, still }, start, noise) {
  const step = new Uint8Array(N).fill(NEVER), last = Math.max(...strokes.map(([k]) => k))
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
  for (let i = 0; i < N; i++) {
    const [u, v] = bent(i % W, Math.floor(i / W)), over = f => f(u, v) > 0
    for (const [k, f] of strokes) if (k < step[i] && over(f)) step[i] = k
    if (isles.some(over)) step[i] = 0
    if (minus.some(over) || (step[i] > 0 && keep.some(over))) step[i] = NEVER
  }
  // at every level: no spike of land or water a tile wide, no puddle
  for (let k = 0; k <= last; k++) {
    const dry = i => step[i] <= k
    for (let round = 0; round < 3; round++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, about = beside(i).filter(dry).length
      if (dry(i) ? about <= 1 : about >= 3) step[i] = !dry(i) ? k : k < last ? k + 1 : NEVER
    }
    for (const p of patches(step.map(v => (v <= k ? 0 : 1)), W)) if (p.length < PUDDLE) for (const i of p) step[i] = k
  }
  // land no way leads to at the last is water
  const way = spread(step.map(v => (v <= last ? 1 : 0)), W, [start[1] * W + start[0]]).d
  for (let i = 0; i < N; i++) if (way[i] === Infinity) step[i] = NEVER
  return step
}

// ---- what ground it is ----
function countryAt(lands, x, y, noise) {
  const X = x + 26 * noise(11, x, y, 1 / 30) + 10 * noise(12, x, y, 1 / 9), Y = y + 26 * noise(13, x, y, 1 / 30) + 10 * noise(14, x, y, 1 / 9)
  let best = null, least = Infinity
  for (const [name, a, b] of lands) { const d = Math.hypot(X - a, (Y - b) * 1.15); if (d < least) { least = d; best = name } }
  return LANDS.indexOf(best)
}
// by its country and by how many tiles the water is off at the last
function groundAt(country, d, x, y, noise) {
  const n = (salt, freq) => noise(salt, x, y, freq), f = 0.34 * n(25, 1 / 5), rag = 5 * n(24, 1 / 6)
  const p = 0.5 + n(21, 1 / 17) + f, q = 0.5 + n(22, 1 / 9) + f, r = 0.5 + n(23, 1 / 26) + f
  switch (LANDS[country]) {
    case 'pines': return d < 1.6 ? WET : d < 4.4 + rag ? DRY : p > 0.66 ? HEATH : GRASS
    case 'dunes': return d < 2.3 + rag * 0.4 ? WET : d > 6 + rag && p > 0.62 ? (q > 0.5 ? HEATH : GRASS) : DRY
    case 'flat': return r > 0.6 && d > 3.4 + rag * 0.5 && q > 0.42 ? DRY : p > 0.6 && d > 2.2 ? SHEET : WET
    case 'skerry': return p + 0.012 * Math.min(d, 9) > 0.47 ? (q > 0.7 && d > 4 ? HEATH : ROCK) : d > 3 && r > 0.5 ? DRY : WET
    default: return p > 0.36 && d > 1.4 + rag * 0.3 ? SALT : q > 0.68 && d > 2 ? SHEET : WET
  }
}
function grounds(places, step, country, noise) {
  const land = step.map(v => (v === NEVER ? 0 : 1)), off = distances(land.map(v => 1 - v), W), bed = new Uint8Array(N)
  const own = Object.values(places).filter(p => p.on).map(({ x, y, on }) => ({ x, y, ...on, bed: RANKS.indexOf(on.bed), but: (on.but ?? []).map(n => RANKS.indexOf(n)) }))
  for (let i = 0; i < N; i++) if (land[i]) {
    const x = i % W, y = Math.floor(i / W), g = groundAt(country[i], off[i], x, y, noise)
    const at = own.find(p => Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry) < 1 + 0.5 * noise(41, x, y, 1 / 7))
    bed[i] = at && !at.but.includes(g) ? at.bed : g
  }
  // no spike a tile wide, no speck of one ground in another
  const most = (cells, but) => {
    const n = new Map()
    let best = null
    for (const j of cells) if (land[j] && bed[j] !== but) { n.set(bed[j], (n.get(bed[j]) ?? 0) + 1); if (best === null || n.get(bed[j]) > n.get(best)) best = bed[j] }
    return best === null ? null : { bed: best, n: n.get(best) }
  }
  for (let round = 0; round < 3; round++) for (let i = W; i < N - W; i++) if (land[i]) { const m = most(beside(i), bed[i]); if (m?.n >= 3) bed[i] = m.bed }
  for (let round = 0; round < 4; round++) for (const p of patches(bed, W)) if (p.length < SPECK) { const m = most(p.flatMap(beside), bed[p[0]]); if (m) for (const i of p) bed[i] = m.bed }
  return bed
}

// Grass and heather grow only where the sea never was: elsewhere a patch of them is
// what lies most about it, or rock.
export const GREEN = v => v === GRASS || v === HEATH
export function greenless(step, bed) {
  for (const p of patches(bed.map((v, i) => (GREEN(v) && step[i] > 0 ? 1 : 0)), W)) {
    const n = new Uint32Array(RANKS.length)
    for (const j of p.flatMap(beside)) if (bed[j] !== SEA && !GREEN(bed[j])) n[bed[j]]++
    const most = Math.max(...n)
    for (const i of p) bed[i] = most ? n.indexOf(most) : ROCK
  }
}

// ---- no straight lines ----
// Where two grounds meet in a straight line for more than LEVEL tiles, at any level of the
// sea, the line is cut into pieces of some five tiles and every other one moved by one. A
// shore moves out into open water, or, where there is a shore across from it, back into broad land.
export function unruled(step, bed, last) {
  const at = (i, k) => (step[i] <= k ? bed[i] : SEA)
  // is it all sea (or all land) from i on, n tiles that way and three across?
  const free = (i, d, n, k, sea) => {
    const across = Math.abs(d) === 1 ? W : 1
    for (let j = 1; j <= n; j++) for (const s of [-across, 0, across]) if ((at(i + d * j + s, k) === SEA) !== sea) return false
    return true
  }
  // one tile goes over to the ground across the line, `d` the way there
  const over = (i, d, k) => {
    const j = i + d, mine = at(i, k), its = at(j, k)
    if (GREEN(its) && (mine === SEA ? k : step[i])) return false
    if (mine === SEA) {   // land comes in, bared by this ebb
      if ((k && i < FIRST * W) || !free(i, -d, 3, k, true)) return false
      step[i] = k; bed[i] = its
    } else if (its === SEA) {
      if (!free(i, -d, 9, k, false)) return false
      step[i] = step[j]
      if (step[i] === NEVER) bed[i] = SEA
    } else bed[i] = its
    return true
  }
  for (let round = 0, moved = 1; moved && round < 6; round++) {
    moved = 0
    for (let k = 0; k <= last; k++) for (const rows of [true, false]) {
      const [along, across] = rows ? [1, W] : [W, 1], [lines, long] = rows ? [H - 1, W] : [W - 1, H]
      for (let l = rows ? TOP : 0; l < lines; l++) {
        // what meets at a place of the line, 0 where it is the same ground
        const met = c => { if (c >= long) return 0; const i = l * across + c * along, p = at(i, k), q = at(i + across, k); return p === q ? 0 : p * 16 + q + 1 }
        for (let c = rows ? 0 : TOP, from = c, was = 0; c <= long; c++) {
          const now = met(c)
          if (now === was) continue
          const n = c - from, pieces = Math.ceil(n / 6)
          if (was && n > LEVEL) for (let e = 0; e < n; e++) if (Math.floor(e * pieces / n) & 1) {
            const i = l * across + (from + e) * along
            if (over(i, across, k) || over(i + across, -across, k)) moved++
          }
          was = now; from = c
        }
      }
    }
  }
}
