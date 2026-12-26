// The path finding as it was before it was made faster (2026-12-26), kept as
// the reference test/nav-same.test.js holds renderer/systems/nav.js to.
// Grid navigation for enemy AI: walkability + clearance, and (in later
// sections of this file) Dijkstra flow fields and clearance-aware A*.
// Pure — no DOM, no game state. The nav grid caches on map._nav; tiles do
// not change at runtime today (set map._nav = null if that ever changes).
import { isWalkable } from '../../renderer/systems/entities.js'

const S = 32
const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
]

// Pixel-space AABB corner check — the same rule game.js/crab.js/cyclops.js
// have each been duplicating locally.
// With `ward` true a warded city cell (cell.ward) counts as a wall.
export function canMoveTo(map, px, py, half, ward = false) {
  // The body covers [px - half, px + half): its far edge touching a wall's
  // near edge is not overlap, or a tile-wide body (half 16: the ogre) could
  // never stand at the centre of a tile beside a wall to its east or south,
  // and was wedged there for good (escapeMove walks it to that same centre).
  const hi = half - 1e-6
  const corners = [
    [px - half, py - half], [px + hi, py - half],
    [px - half, py + hi], [px + hi, py + hi],
  ]
  return corners.every(([cx, cy]) => {
    const t = map[Math.floor(cy / S)]?.[Math.floor(cx / S)]
    return t && isWalkable(t.tile, t) && !(ward && t.ward)
  })
}

// Clearance class an entity of pixel half-size `half` needs on a tile:
// 1 = fits within a single tile, 2 = also needs the 8 surrounding tiles free.
export function clearanceFor(half) {
  return 1 + Math.max(0, Math.ceil((half - S / 2) / S))
}

// clear[i] = chebyshev distance (tiles) to the nearest blocked tile or map
// edge; blocked tiles are 0. Multi-source BFS over 8 neighbours.
// `{ ward: true }` is the grid for warded entities (monsters): cells with
// cell.ward are blocked like walls. Cached on map._navWard; a map with no
// warded cells shares the plain grid.
export function buildNavGrid(map, { ward = false } = {}) {
  if (ward) return map._navWard ?? (map._navWard = buildWardGrid(map))
  if (map._nav) return map._nav
  const h = map.length, w = map[0].length
  const walk = new Uint8Array(w * h)
  const clear = new Int16Array(w * h).fill(-1)
  const qx = [], qy = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    walk[i] = isWalkable(map[y][x].tile, map[y][x]) ? 1 : 0
    if (!walk[i]) { clear[i] = 0; qx.push(x); qy.push(y) }
  }
  // out-of-bounds counts as blocked: walkable border tiles start at distance 1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
      const i = y * w + x
      if (walk[i] && clear[i] === -1) { clear[i] = 1; qx.push(x); qy.push(y) }
    }
  }
  for (let head = 0; head < qx.length; head++) {
    const x = qx[head], y = qy[head], d = clear[y * w + x]
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const ni = ny * w + nx
      if (clear[ni] === -1) { clear[ni] = d + 1; qx.push(nx); qy.push(ny) }
    }
  }
  map._nav = { w, h, walk, clear }
  return map._nav
}

function buildWardGrid(map) {
  if (!map.some(row => row.some(c => c.ward))) return buildNavGrid(map)
  const h = map.length, w = map[0].length
  const walk = new Uint8Array(w * h)
  const clear = new Int16Array(w * h).fill(-1)
  const qx = [], qy = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = map[y][x]
    walk[i] = isWalkable(c.tile, c) && !c.ward ? 1 : 0
    if (!walk[i]) { clear[i] = 0; qx.push(x); qy.push(y) }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
      const i = y * w + x
      if (walk[i] && clear[i] === -1) { clear[i] = 1; qx.push(x); qy.push(y) }
    }
  }
  for (let head = 0; head < qx.length; head++) {
    const x = qx[head], y = qy[head], d = clear[y * w + x]
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const ni = ny * w + nx
      if (clear[ni] === -1) { clear[ni] = d + 1; qx.push(nx); qy.push(ny) }
    }
  }
  return { w, h, walk, clear }
}

export function passable(nav, x, y, clearance = 1) {
  return x >= 0 && y >= 0 && x < nav.w && y < nav.h && nav.clear[y * nav.w + x] >= clearance
}

// Nearest tile passable at `clearance`, scanning outward in chebyshev rings.
export function nearestPassable(nav, x, y, clearance = 1, maxR = 6) {
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        if (passable(nav, x + dx, y + dy, clearance)) return { x: x + dx, y: y + dy }
      }
    }
  }
  return null
}

const SQRT2 = Math.SQRT2

// Small binary min-heap keyed on cost; shared by Dijkstra and A*.
class MinHeap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) {
    const k = this.k, v = this.v
    let i = k.length; k.push(key); v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= k[i]) break
      ;[k[p], k[i]] = [k[i], k[p]]; ;[v[p], v[i]] = [v[i], v[p]]; i = p
    }
  }
  pop() {
    const k = this.k, v = this.v
    const top = v[0], last = k.length - 1
    k[0] = k[last]; v[0] = v[last]; k.pop(); v.pop()
    let i = 0
    for (;;) {
      const l = 2 * i + 1, r = l + 1
      let m = i
      if (l < k.length && k[l] < k[m]) m = l
      if (r < k.length && k[r] < k[m]) m = r
      if (m === i) break
      ;[k[m], k[i]] = [k[i], k[m]]; ;[v[m], v[i]] = [v[i], v[m]]; i = m
    }
    return top
  }
}

// A diagonal move is legal only when both orthogonal neighbours are passable
// (no corner cutting — a body would clip the corner tile).
function diagOk(nav, x, y, dx, dy, clearance) {
  return !(dx && dy) || (passable(nav, x + dx, y, clearance) && passable(nav, x, y + dy, clearance))
}

// A* over tiles passable at `clearance`, octile heuristic. Returns waypoints
// from the first step to the target (start excluded), [] if already there,
// or null when unreachable.
// A* scratch arrays, reused while the grid size stays the same: on a 240x240
// Wilds window two fresh arrays per call would be most of a megabyte, several
// times a second per pathing enemy.
let scratchN = 0, scratchG = null, scratchCame = null
function scratch(n) {
  if (n !== scratchN) { scratchN = n; scratchG = new Float64Array(n); scratchCame = new Int32Array(n) }
  scratchG.fill(Infinity)
  scratchCame.fill(-1)
}

export function findPath(nav, sx, sy, tx, ty, clearance = 1) {
  const { w, h } = nav
  if (!passable(nav, sx, sy, clearance)) {
    const alt = nearestPassable(nav, sx, sy, clearance)
    if (!alt) return null
    sx = alt.x; sy = alt.y
  }
  if (!passable(nav, tx, ty, clearance)) {
    const alt = nearestPassable(nav, tx, ty, clearance)
    if (!alt) return null
    tx = alt.x; ty = alt.y
  }
  if (sx === tx && sy === ty) return []
  scratch(w * h)
  const g = scratchG, came = scratchCame
  const hcost = (x, y) => {
    const ax = Math.abs(x - tx), ay = Math.abs(y - ty)
    return Math.max(ax, ay) + (SQRT2 - 1) * Math.min(ax, ay)
  }
  const heap = new MinHeap()
  const start = sy * w + sx, goal = ty * w + tx
  g[start] = 0
  heap.push(hcost(sx, sy), start)
  while (heap.size) {
    const i = heap.pop()
    if (i === goal) break
    const x = i % w, y = (i / w) | 0
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (!passable(nav, nx, ny, clearance) || !diagOk(nav, x, y, dx, dy, clearance)) continue
      const ni = ny * w + nx
      const ng = g[i] + (dx && dy ? SQRT2 : 1)
      if (ng < g[ni] - 1e-9) { g[ni] = ng; came[ni] = i; heap.push(ng + hcost(nx, ny), ni) } // epsilon guards float-accumulation ties so relaxation is strict
    }
  }
  if (came[goal] === -1) return null
  const path = []
  for (let i = goal; i !== start; i = came[i]) path.push({ x: i % w, y: (i / w) | 0 })
  return path.reverse()
}

// Dijkstra distances from (tx,ty) over tiles passable at `clearance`.
// Chasers walk downhill on this field; fleeing enemies walk uphill.
// `limit` stops the search that many path-tiles out (cells beyond stay
// Infinity): on a big map nothing that far away is chasing anyway. A limited
// field notes the cells it set in `touched`; handed back as `reuse` (a field
// of the same size), only those cells are put back to Infinity and its array
// is filled again in place, which on a 240x240 Wilds window saves a fresh
// half-megabyte array on every rebuild. The distances are the same either way.
export function buildFlowField(nav, tx, ty, clearance = 1, limit = Infinity, reuse = null) {
  const { w, h } = nav
  let dist, touched = null
  if (reuse?.touched && reuse.w === w && reuse.h === h) {
    dist = reuse.dist; touched = reuse.touched
    for (let k = 0; k < touched.length; k++) dist[touched[k]] = Infinity
    touched.length = 0
  } else {
    dist = new Float64Array(w * h).fill(Infinity)
    if (limit !== Infinity) touched = []
  }
  const field = { dist, w, h, x: tx, y: ty, clearance }
  if (touched) field.touched = touched
  if (!passable(nav, tx, ty, clearance)) {
    const alt = nearestPassable(nav, tx, ty, clearance)
    if (!alt) return field
    tx = alt.x; ty = alt.y
    field.x = tx; field.y = ty
  }
  const heap = new MinHeap()
  dist[ty * w + tx] = 0
  touched?.push(ty * w + tx)
  heap.push(0, ty * w + tx)
  while (heap.size) {
    const i = heap.pop()
    const x = i % w, y = (i / w) | 0
    const d = dist[i]
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (!passable(nav, nx, ny, clearance) || !diagOk(nav, x, y, dx, dy, clearance)) continue
      const nd = d + (dx && dy ? SQRT2 : 1)
      if (nd > limit) continue
      const ni = ny * w + nx
      if (nd < dist[ni] - 1e-9) {
        if (touched && dist[ni] === Infinity) touched.push(ni)
        dist[ni] = nd; heap.push(nd, ni)
      }
    }
  }
  return field
}

// Best neighbouring tile strictly downhill/uphill on the field, or null when
// no neighbour improves (down: standing on the target; up: cornered).
export function fieldStep(field, nav, x, y, clearance = 1, dir = 'down') {
  if (x < 0 || y < 0 || x >= nav.w || y >= nav.h) return null
  const cur = field.dist[y * nav.w + x]
  let best = null, bestD = cur
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy
    if (!passable(nav, nx, ny, clearance) || !diagOk(nav, x, y, dx, dy, clearance)) continue
    const d = field.dist[ny * nav.w + nx]
    if (!isFinite(d)) continue
    if (dir === 'down' ? d < bestD - 1e-9 : d > bestD + 1e-9) { bestD = d; best = { x: nx, y: ny } }
  }
  return best
}
