// A maze of water written down as strokes (plan-marsh.js: some thirty lines of
// numbers), and the land and water they make. Region cells, (x, y).
//
// A stroke is ['+', shape], land, or ['-', shape], water; they are laid one
// over the other, the later over the earlier. A shape says of a point how far
// inside it lies, over 0 inside. The strokes are crisp: a ring is a true
// circle. Then the whole sheet is bent by slow noise, so nothing looks ruled
// and nothing that is joined comes apart.
//
// Pure in (maze, size, noise). DOM-free, and never part of the game: the land
// is laid ahead of time (tools/pocket/lay-land.mjs).
import { distances } from './distance.js'

const RAD = Math.PI / 180, SLANT = Math.SQRT2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }

// ---- shapes ----
// the point `deg` round c and r out from it (0 east, 90 north)
export const at = (c, r, deg) => [c[0] + r * Math.cos(deg * RAD), c[1] - r * Math.sin(deg * RAD)]
export const disc = (c, r) => (x, y) => r - Math.hypot(x - c[0], y - c[1])
export const oval = (c, rx, ry) => (x, y) => (1 - Math.hypot((x - c[0]) / rx, (y - c[1]) / ry)) * Math.min(rx, ry)
// `half` to either side of a run of points
export const line = (half, ...pts) => (x, y) => {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], vx = pts[i][0] - ax, vy = pts[i][1] - ay, L = vx * vx + vy * vy
    const t = L ? clamp(((x - ax) * vx + (y - ay) * vy) / L, 0, 1) : 0
    best = Math.min(best, Math.hypot(x - ax - t * vx, y - ay - t * vy))
  }
  return half - best
}
// a band along a run of points [x, y, half], each with how far it reaches to either side there
export const band = (...pts) => (x, y) => {
  let best = -Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay, a] = pts[i - 1], vx = pts[i][0] - ax, vy = pts[i][1] - ay, L = vx * vx + vy * vy
    const t = L ? clamp(((x - ax) * vx + (y - ay) * vy) / L, 0, 1) : 0
    best = Math.max(best, a + (pts[i][2] - a) * t - Math.hypot(x - ax - t * vx, y - ay - t * vy))
  }
  return best
}
// `half` to either side of the circle r, from the angle `from` up to `to`; its
// round ends lie inside those angles
export const arc = (c, r, half, from, to) => {
  const a0 = from + half / r / RAD, a1 = to - half / r / RAD, ends = [at(c, r, a0), at(c, r, a1)]
  return (x, y) => {
    const dx = x - c[0], dy = c[1] - y
    let t = Math.atan2(dy, dx) / RAD
    while (t < a0) t += 360
    while (t >= a0 + 360) t -= 360
    return half - (t <= a1 ? Math.abs(Math.hypot(dx, dy) - r) : Math.min(...ends.map(e => Math.hypot(x - e[0], y - e[1]))))
  }
}
// the strokes of a ring of water, one from each opening to the next; an opening
// is [the angle of its middle, how many tiles wide]
export function ring(c, { r, half, opens }) {
  const gaps = opens.slice().sort((p, q) => p[0] - q[0]), wide = v => v / 2 / r / RAD
  return gaps.map(([deg, width], i) => {
    const [next, nextWidth] = gaps[(i + 1) % gaps.length], from = deg + wide(width)
    let to = next - wide(nextWidth)
    while (to <= from) to += 360
    return ['-', arc(c, r, half, from, to)]
  })
}

// ---- on a map of cells, a byte each, w to a row ----
export { distances }   // (how far each cell is from the nearest that `is`)
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SLANT], [1, -1, SLANT], [-1, 1, SLANT], [-1, -1, SLANT]]
// the shortest ways from the cells `starts` over what is `on`: eight ways, no
// corner cut. `d` how far (Infinity: not reached), `from` the cell before. A
// step onto cell j counts cost(j) times its length.
export function spread(on, w, starts, cost = null) {
  const N = on.length, h = N / w, d = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), due = [[]]
  for (const i of starts) { d[i] = 0; due[0].push(i) }
  // (what is due at each half tile, in turn)
  for (let b = 0; b < due.length; b++) for (const i of due[b] ?? []) {
    if (Math.floor(d[i] * 2) !== b) continue
    const x = i % w, y = (i - x) / w
    for (const [dx, dy, l] of STEPS) {
      const X = x + dx, Y = y + dy, j = Y * w + X
      if (X < 0 || Y < 0 || X >= w || Y >= h || !on[j] || (dx && dy && !(on[y * w + X] && on[Y * w + x]))) continue
      const v = d[i] + l * (cost ? cost(j) : 1)
      if (v < d[j] - 1e-4) { d[j] = v; from[j] = i; (due[Math.floor(v * 2)] ??= []).push(j) }
    }
  }
  return { d, from }
}
// the patches of what `is`, side by side and of one value, each a list of cells
export function patches(is, w) {
  const seen = new Uint8Array(is.length), out = []
  for (let s = 0; s < is.length; s++) {
    if (!is[s] || seen[s]) continue
    const patch = [s]
    seen[s] = 1
    for (const i of patch) {
      const x = i % w
      for (const j of [x && i - 1, x < w - 1 && i + 1, i - w, i + w]) if (j !== false && j >= 0 && j < is.length && is[j] === is[s] && !seen[j]) { seen[j] = 1; patch.push(j) }
    }
    out.push(patch)
  }
  return out
}

// ---- the maze ----
const PUDDLE = 24, COPSE = 40        // water, or far bank, of fewer cells than this is none
const other = v => v ? 0 : 1

// maze: { strokes, still, open, far, start, goal, ends }
//   still   [x, y, r]: not bent within r, all of it 24 further out
//   far     how wide the water is before a dark wood stands on its far side
//   open    shapes of water with no far bank in it
//   ends    where the wrong turns end
//   tips    where land ends that is no turn: a lane leads there too, or a few trees
//           would make it one
// `noise(salt, x, y, freq)`: 0 to 1.
// Hands back `land` and `wild` (the far bank) a byte a cell, `lane` how far each
// cell is from the nearest lane (where nothing may grow that stops one), and
// `crisp(x, y)`: the point of the strokes' sheet that lies at a cell.
export function layMaze(maze, { w, h, noise }) {
  const N = w * h, S = maze.start[1] * w + maze.start[0], G = maze.goal[1] * w + maze.goal[0]
  const crisp = (x, y) => {
    let k = 1
    for (const [sx, sy, r] of maze.still) k = Math.min(k, smooth((Math.hypot(x - sx, y - sy) - r) / 24))
    const n = (salt, freq) => noise(salt, x, y, freq) - 0.5, shore = (0.3 + 0.7 * k) * 4
    return [
      x + k * (30 * n(301, 1 / 44) + 9 * n(302, 1 / 14)) + shore * n(303, 1 / 5),
      y + k * (30 * n(304, 1 / 44) + 9 * n(305, 1 / 14)) + shore * n(306, 1 / 5),
    ]
  }
  const land = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    const [u, v] = crisp(i % w, Math.floor(i / w))
    for (const [op, shape] of maze.strokes) if (shape(u, v) > 0) land[i] = op === '+' ? 1 : 0
  }
  // a spike of land or water one cell wide goes
  for (let round = 0; round < 3; round++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, beside = land[i - 1] + land[i + 1] + land[i - w] + land[i + w]
    if (land[i] ? beside <= 1 : beside >= 3) land[i] ^= 1
  }
  // land no way leads to is water, a puddle is land
  const reached = spread(land, w, [S]).d
  for (let i = 0; i < N; i++) if (reached[i] === Infinity) land[i] = 0
  for (const p of patches(land.map(other), w)) if (p.length < PUDDLE) for (const i of p) land[i] = 1

  // the far bank, its shore ragged
  const wild = new Uint8Array(N), off = distances(land, w)
  for (let i = 0; i < N; i++) {
    const x = i % w, y = (i - x) / w, n = (salt, freq) => noise(salt, x, y, freq) - 0.5
    if (off[i] > maze.far + 7 * n(310, 1 / 17) + 4 * n(311, 1 / 6) && !maze.open.some(f => f(x, y) + 10 * n(312, 1 / 13) > 0)) wild[i] = 1
  }
  for (const p of patches(wild, w)) if (p.length < COPSE) for (const i of p) wild[i] = 0

  // The lanes: from the start to the goal and to the end of every wrong turn,
  // off the middle of the land, now to one side and now to the other.
  const inland = distances(land.map(other), w)
  const lanes = spread(land, w, [S], i => {
    const x = i % w, y = (i - x) / w, side = 2 + 9 * noise(320, x, y, 1 / 11)
    return 1 + 1.6 * Math.abs(Math.min(inland[i], 14) - Math.min(7, side)) / 3 + (inland[i] < 3 ? 3 : 0)
  })
  // (at its very tip a lane would run into the water: it ends on the nearest tile that is not on the shore)
  const roomy = ([x, y]) => {
    let best = null
    for (let Y = Math.max(0, y - 9); Y <= Math.min(h - 1, y + 9); Y++) for (let X = Math.max(0, x - 9); X <= Math.min(w - 1, x + 9); X++) {
      const i = Y * w + X, d = Math.hypot(X - x, Y - y)
      if (inland[i] > 1.5 && (!best || d < best.d)) best = { i, d }
    }
    if (!best) throw new Error(`maze: no land by the end at ${x}, ${y}`)
    return best.i
  }
  const on = new Uint8Array(N)
  for (const end of [G, ...[...maze.ends, ...maze.tips ?? []].map(roomy)]) for (let i = end; i >= 0 && !on[i]; i = lanes.from[i]) on[i] = 1
  return { w, h, land, wild, lane: distances(on, w), crisp }
}
