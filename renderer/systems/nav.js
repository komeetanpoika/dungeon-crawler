// Grid navigation for enemy AI: walkability + clearance, and (in later
// sections of this file) Dijkstra flow fields and clearance-aware A*.
// Pure — no DOM, no game state. The nav grid caches on map._nav; whatever
// changes the ways of a map at runtime calls dropNav.
import { isWalkable } from './entities.js'
import { edgeFree, stopsAt } from './fine.js'
import { PLAYER_HALF } from './movement.js'
import { onGround, keepsOn } from './ground.js'

const S = 32
const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
]

// Pixel-space AABB corner check — the same rule game.js/crab.js/cyclops.js
// have each been duplicating locally.
// With `ward` true a warded city cell (cell.ward) counts as a wall.
// A cell with a finer line of its own is asked as movement.js asks it.
export function canMoveTo(map, px, py, half, ward = false) {
  // The body covers [px - half, px + half): its far edge touching a wall's
  // near edge is not overlap, or a tile-wide body (half 16: the ogre) could
  // never stand at the centre of a tile beside a wall to its east or south,
  // and was wedged there for good (escapeMove walks it to that same centre).
  // (asked hundreds of times a frame: no arrays made)
  const hi = half - 1e-6
  const x0 = Math.floor((px - half) / S), x1 = Math.floor((px + hi) / S)
  const y0 = Math.floor((py - half) / S), y1 = Math.floor((py + hi) / S)
  const a = open(map, x0, y0, ward)
  if (!a) return false
  const b = x1 === x0 ? a : open(map, x1, y0, ward)
  if (!b) return false
  const c = y1 === y0 ? a : open(map, x0, y1, ward)
  if (!c) return false
  const d = y1 === y0 ? b : x1 === x0 ? c : open(map, x1, y1, ward)
  if (!d) return false
  return (a | b | c | d) & FINE ? edgeFree(map, px, py, half) : true
}
// 0 a cell that stops one, OPEN one that does not, FINE one with a line of its own.
const OPEN = 1, FINE = 2
function open(map, x, y, ward) {
  const t = map[y]?.[x]
  if (!t || (ward && t.ward)) return 0
  return t.edge !== undefined ? FINE : isWalkable(t.tile, t) ? OPEN : 0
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
  if (ward) return map._navWard ?? (map._navWard = buildNavGrid(map).warded ? gridOf(map, true) : buildNavGrid(map))
  return map._nav ?? (map._nav = gridOf(map, false))
}

// The distances in two sweeps, down and up: what a flood from every blocked
// tile (and from beyond the edge) would give, in a tenth of the time. A
// Wilds window is 57600 tiles. Some rows at a time (tickNav).
const ROWS = 16
function* gridSteps(map, ward) {
  const h = map.length, w = map[0].length, n = w * h
  const walk = new Uint8Array(n), clear = new Int16Array(n)
  let warded = false   // is any cell warded?
  for (let y = 0; y < h; y += ROWS) { if (sweepDown(map, ward, walk, clear, y, Math.min(h, y + ROWS))) warded = true; yield }
  for (let y = h; y > 0; y -= 4 * ROWS) { sweepUp(clear, w, h, y - 1, Math.max(0, y - 4 * ROWS)); yield }
  return { w, h, walk, clear, warded }
}
function sweepDown(map, ward, walk, clear, y0, y1) {
  const w = map[0].length
  let warded = false
  for (let y = y0, i = y0 * w; y < y1; y++) {
    const row = map[y]
    for (let x = 0; x < w; x++, i++) {
      const c = row[x]
      if (c.ward) { warded = true; if (ward) continue }
      if (!isWalkable(c.tile, c)) continue
      walk[i] = 1
      // (out of bounds counts as blocked: a border tile is 1 away from it)
      if (y === 0 || x === 0 || x === w - 1) { clear[i] = 1; continue }
      const a = clear[i - w - 1], b = clear[i - w], c2 = clear[i - w + 1], d = clear[i - 1]
      const ab = a < b ? a : b, cd = c2 < d ? c2 : d
      clear[i] = (ab < cd ? ab : cd) + 1
    }
  }
  return warded
}
function sweepUp(clear, w, h, yFrom, yTo) {
  for (let y = yFrom, i = (yFrom + 1) * w - 1; y >= yTo; y--) for (let x = w - 1; x >= 0; x--, i--) {
    if (clear[i] <= 1) continue
    if (y === h - 1) { clear[i] = 1; continue }
    const a = clear[i + w + 1], b = clear[i + w], c = clear[i + w - 1], d = clear[i + 1]
    const ab = a < b ? a : b, cd = c < d ? c : d, m = (ab < cd ? ab : cd) + 1
    if (m < clear[i]) clear[i] = m
  }
}
const whole = steps => { for (;;) { const s = steps.next(); if (s.done) return s.value } }
const gridOf = (map, ward) => whole(gridSteps(map, ward))

// Which stretch of joined tiles each tile passable at `clearance` lies in
// (0: not passable), kept on the grid. A step at a corner needs both of its
// sides free (diagOk), so tiles are joined when they are side by side. Two
// tiles of different stretches have no path, which a search only finds out
// by going over everything it can reach.
const stretches = (nav, clearance) => nav.stretches?.[clearance] ?? whole(stretchSteps(nav, clearance))
const JOINED = 6000   // tiles a step
function* stretchSteps(nav, clearance) {
  const { w, h, clear } = nav, n = w * h
  const id = new Int32Array(n), stack = new Int32Array(n)
  let next = 0, left = JOINED
  for (let s = 0; s < n; s++) {
    if (id[s] || clear[s] < clearance) continue
    let top = 0
    id[s] = ++next
    stack[top++] = s
    while (top) {
      if (--left <= 0) { left = JOINED; yield }
      const i = stack[--top], x = i % w
      if (x > 0 && !id[i - 1] && clear[i - 1] >= clearance) { id[i - 1] = next; stack[top++] = i - 1 }
      if (x < w - 1 && !id[i + 1] && clear[i + 1] >= clearance) { id[i + 1] = next; stack[top++] = i + 1 }
      if (i >= w && !id[i - w] && clear[i - w] >= clearance) { id[i - w] = next; stack[top++] = i - w }
      if (i < n - w && !id[i + w] && clear[i + w] >= clearance) { id[i + w] = next; stack[top++] = i + w }
    }
  }
  return (nav.stretches ??= [])[clearance] = id
}

// The Wilds window moved (wilds/session.js): `to` shows the land `from` did,
// moved by (dx, dy) tiles, and new land at its edge. It gets the grids of
// `from`, moved, in place of having its own made in that same frame. The new
// land, most of a piece away from the hero, is blocked in them until the
// map's own are done: tickNav goes on with those a little every frame, so
// only a game that calls it may call this. Whoever is to find their way in
// the new land waits for `to._navJob` to be null (wilds/session.js settle).
export function moveNav(from, to, dx, dy) {
  if (!from._nav) return
  to._nav = movedGrid(from._nav, dx, dy)
  if (from._navWard) to._navWard = from._navWard === from._nav ? to._nav : movedGrid(from._navWard, dx, dy)
  to._navJob = ownGrids(to)
}
function movedGrid({ w, h, walk, clear, warded, stretches }, dx, dy) {
  const x0 = Math.max(0, dx), x1 = Math.min(w, w + dx), y0 = Math.max(0, dy), y1 = Math.min(h, h + dy)
  const moved = a => {
    const out = new a.constructor(w * h)
    if (x0 < x1) for (let y = y0; y < y1; y++) { const at = (y - dy) * w - dx; out.set(a.subarray(at + x0, at + x1), y * w + x0) }
    return out
  }
  return { w, h, walk: moved(walk), clear: moved(clear), warded, stretches: stretches?.map(moved) }
}
// The map's own grids, put in the place of the moved ones when both are whole.
function* ownGrids(map) {
  const { _nav: was, _navWard: wasWard } = map
  const own = function* (old, ward) {
    const nav = yield* gridSteps(map, ward)
    for (const c of Object.keys(old.stretches ?? [])) yield* stretchSteps(nav, Number(c))
    return nav
  }
  const nav = yield* own(was, false)
  const warded = !wasWard ? null : nav.warded ? yield* own(wasWard, true) : nav
  map._nav = nav
  if (warded) map._navWard = warded
  map._navJob = null
}
// Once a frame: go on with the map's own grids for `ms` or so.
export function tickNav(map, ms = 1.5, now = () => performance.now()) {
  if (!map?._navJob) return
  const t0 = now()
  do map._navJob.next()
  while (map._navJob && now() - t0 < ms)
}
// The ways of the map changed under its grids (a gate let down): they are
// made anew when next asked for. On a map that tickNav is called for (one
// that came of moveNav) they serve as they are until new ones are done.
export function dropNav(map) {
  if (map._navJob !== undefined && map._nav) { map._navJob = ownGrids(map); return }
  delete map._nav
  delete map._navWard
}

// One cell of a map changed (a tree felled): put right the cell's entries in
// the map's grids as they stand, as a fresh buildNavGrid would have them.
// Only the pocket's watcher calls this (pocket/mouth-session.js); every other
// map still drops or keeps its grids whole. A cell that opens raises the
// clearance of the cells it alone was nearest blocked to (found ring by ring,
// then worked again from their unchanged edge); one that closes lowers it
// outward from itself. (Which tiles are joined, `stretches`, is worked out anew
// when a way is next asked for: some ms on a map of 480 x 558.)
export function patchNavCell(map, x, y) {
  // (grids being made anew may have gone over the cell already: begun again)
  if (map._navJob) map._navJob = ownGrids(map)
  const done = new Set()
  for (const [grid, ward] of [[map._nav, false], [map._navWard, true]]) {
    if (!grid || done.has(grid)) continue
    done.add(grid)
    if (patchGrid(map, grid, x, y, ward)) grid.stretches = undefined
  }
}

// (whether anything changed)
function patchGrid(map, { w, h, walk, clear }, x, y, ward) {
  const i = y * w + x, c = map[y][x]
  const now = isWalkable(c.tile, c) && !(ward && c.ward) ? 1 : 0
  if (walk[i] === now) return false
  walk[i] = now
  if (!now) {
    clear[i] = 0
    const qx = [x], qy = [y]
    for (let head = 0; head < qx.length; head++) {
      const cx = qx[head], cy = qy[head], d = clear[cy * w + cx] + 1
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const ni = ny * w + nx
        if (clear[ni] > d) { clear[ni] = d; qx.push(nx); qy.push(ny) }
      }
    }
    return true
  }
  // opened: the cells it was a nearest blocked cell of (at chebyshev distance
  // r with clearance r), ring by ring until a ring has none
  const hit = [i]
  for (let r = 1; ; r++) {
    const n = hit.length
    for (let dy = -r; dy <= r; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      const step = Math.abs(dy) === r ? 1 : 2 * r
      for (let dx = -r; dx <= r; dx += step) {
        const nx = x + dx
        if (nx >= 0 && nx < w && clear[ny * w + nx] === r) hit.push(ny * w + nx)
      }
    }
    if (hit.length === n) break
  }
  for (const k of hit) clear[k] = -1
  // each from its unchanged neighbours (or the edge of the map), lowest first
  const buckets = []
  const put = (k, v) => { (buckets[v] ??= []).push(k) }
  for (const k of hit) {
    const kx = k % w, ky = (k - kx) / w
    let best = kx === 0 || ky === 0 || kx === w - 1 || ky === h - 1 ? 1 : Infinity
    for (const [dx, dy] of DIRS) {
      const nx = kx + dx, ny = ky + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const v = clear[ny * w + nx]
      if (v >= 0 && v + 1 < best) best = v + 1
    }
    if (best < Infinity) put(k, best)
  }
  for (let v = 0; v < buckets.length; v++) {
    for (const k of buckets[v] ?? []) {
      if (clear[k] !== -1) continue
      clear[k] = v
      const kx = k % w, ky = (k - kx) / w
      for (const [dx, dy] of DIRS) {
        const nx = kx + dx, ny = ky + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        if (clear[ny * w + nx] === -1) put(ny * w + nx, v + 1)
      }
    }
  }
  return true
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

// The nearest tile that will do, `will(x, y)`, on foot from (px, py): in steps
// of a quarter tile, at most `reach` tiles away; null when there is none. For
// whoever or whatever is on a cell that is a wall to the grid and has a finer
// line (fine.js): a search in rings, as nearestPassable makes, could find the
// far side of the very wall it lies at. `half` is the body's half-size, the
// hero's unless told; with 0 it goes where a shot does.
export function footing(map, px, py, will, { reach = 4, half = PLAYER_HALF } = {}) {
  const step = S / 4, n = reach * 4, w = 2 * n + 1, ways = DIRS.slice(0, 4)
  const fits = (x, y) => half ? canMoveTo(map, x, y, half) : !stopsAt(map, x, y)
  const seen = new Uint8Array(w * w), queue = [n * w + n]
  seen[queue[0]] = 1
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i] % w, r = (queue[i] / w) | 0
    const x = Math.floor((px + (c - n) * step) / S), y = Math.floor((py + (r - n) * step) / S)
    if (will(x, y)) return { x, y }
    for (const [dx, dy] of ways) {
      const nc = c + dx, nr = r + dy, k = nr * w + nc
      if (nc < 0 || nr < 0 || nc >= w || nr >= w || seen[k]) continue
      seen[k] = 1
      if (fits(px + (nc - n) * step, py + (nr - n) * step)) queue.push(k)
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
      if (k[p] <= key) break
      k[i] = k[p]; v[i] = v[p]; i = p
    }
    k[i] = key; v[i] = val
  }
  pop() {
    const k = this.k, v = this.v
    const top = v[0], key = k.pop(), val = v.pop(), n = k.length
    if (!n) return top
    let i = 0
    for (;;) {
      const l = 2 * i + 1, r = l + 1
      if (l >= n) break
      // (the left one on a tie, and neither when none is less)
      const m = r < n && k[r] < k[l] ? r : l
      if (!(k[m] < key)) break
      k[i] = k[m]; v[i] = v[m]; i = m
    }
    k[i] = key; v[i] = val
    return top
  }
}

// A diagonal move is legal only when both orthogonal neighbours are passable
// (no corner cutting — a body would clip the corner tile).
function diagOk(nav, x, y, dx, dy, clearance) {
  return !(dx && dy) || (passable(nav, x + dx, y, clearance) && passable(nav, x, y + dy, clearance))
}

// A* scratch arrays, kept and reused by every search: on a 240x240 Wilds
// window two fresh arrays per call would be most of a megabyte, several times
// a second per pathing enemy.
let scratchG = new Float64Array(0), scratchCame = new Int32Array(0)
function scratch(n) {
  if (n > scratchG.length) { scratchG = new Float64Array(n); scratchCame = new Int32Array(n) }
  scratchG.fill(Infinity, 0, n)
  scratchCame.fill(-1, 0, n)
}

// A* over tiles passable at `clearance`, octile heuristic. Returns waypoints
// from the first step to the target (start excluded), [] if already there,
// or null when unreachable.
// `ground` (systems/ground.js): one who stands on it looks for ways on it
// alone, and there is none to a tile off it.
export function findPath(nav, sx, sy, tx, ty, clearance = 1, ground = null) {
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
  const id = stretches(nav, clearance)
  if (id[sy * w + sx] !== id[ty * w + tx]) return null
  // (the search's cells are numbered in the ground's box, or in the whole map)
  const kept = ground && onGround(ground, sx, sy) ? ground : null
  if (kept && !onGround(kept, tx, ty)) return null
  const bx = kept ? kept.at.x : 0, by = kept ? kept.at.y : 0, bw = kept ? kept.w : w
  scratch(bw * (kept ? kept.h : h))
  const g = scratchG, came = scratchCame
  const hcost = (x, y) => {
    const ax = Math.abs(x - tx), ay = Math.abs(y - ty)
    return Math.max(ax, ay) + (SQRT2 - 1) * Math.min(ax, ay)
  }
  const heap = new MinHeap()
  const start = (sy - by) * bw + sx - bx, goal = (ty - by) * bw + tx - bx
  g[start] = 0
  heap.push(hcost(sx, sy), start)
  while (heap.size) {
    const i = heap.pop()
    if (i === goal) break
    const x = i % bw + bx, y = ((i / bw) | 0) + by
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (!passable(nav, nx, ny, clearance) || !diagOk(nav, x, y, dx, dy, clearance)) continue
      if (kept && !keepsOn(kept, x, y, dx, dy)) continue
      const ni = (ny - by) * bw + nx - bx
      const ng = g[i] + (dx && dy ? SQRT2 : 1)
      if (ng < g[ni] - 1e-9) { g[ni] = ng; came[ni] = i; heap.push(ng + hcost(nx, ny), ni) } // epsilon guards float-accumulation ties so relaxation is strict
    }
  }
  if (came[goal] === -1) return null
  const path = []
  for (let i = goal; i !== start; i = came[i]) path.push({ x: i % bw + bx, y: ((i / bw) | 0) + by })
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
