// How a way gets from one place to another in a Wilds piece: by land where it
// can, and over water only by a bridge somebody would have built. Pure and
// DOM-free: it reads a grid of cell kinds and returns cells; terrain.js lays
// them. (The bridges round, 2026-12-07; spec rules 1-4 and 6.)
//
// A way is `width` cells wide and is searched by the top-left cell of its
// width x width footprint (a node). A footpath never steps on water. It may
// take a span: from a node it came to moving straight, on over the water in
// the same line to the first dry footprint, and one more step beyond it, so a
// bridge is come to and left square on. The water under a span is at most
// `cap` cells long in every lane, touches no deck already in the grid and no
// other span of the same way, and costs as much as a long walk (TOLL), so a
// pond is walked round and a river is bridged once, where it is narrow. Deck
// already in the grid is ground: a second way walks the first one's bridge.
//
// A road always arrives (the user: "road bridge may turn"): it steps on
// water at a price, in straight legs, and pays heavily for a corner on the
// water (and more for one that ends a leg shorter than the road is wide), so
// it takes as few as its gates allow and never a stair.

export const COST = {
  TOLL: 80,          // a new span, in cells of walking (tuned: 26 footbridges in seed 7's 9x9 at 40, 23 at 80, 22 from 120 up)
  SPAN_CELL: 4,      // each water cell of a new span
  BANK: 2,           // a step within a cell of water (the banks keep their reeds)
  MASS: 3,           // a step cut through mountain rock
  WIGGLE: 1.5,       // times grid.wiggle(x, y) in 0..1: the way wanders a little
  LINE: 0.03,        // a step, per cell it lies off the straight line between the ends (at most 20 cells' worth)
  ROAD_WATER: 8,     // a road's step on water
  ROAD_TOLL: 60,     // a road's step from land onto water
  WATER_TURN: 200,   // a road's corner on the water
  SHORT_LEG: 150,    // more for a corner that ends a leg shorter than the road is wide
  CAP: 8,            // the longest water a footbridge spans (spec rule 2)
  SPANS: 2,          // the most spans one way takes
}

const LAND = 0, WATER = 1, DECK = 2, MASS = 3, OUT = 4
const KIND = { land: LAND, water: WATER, deck: DECK, mass: MASS, out: OUT }
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]
const NONE = 4            // the direction of a way that has not moved yet
const DRY = 0, WET = 1, OFF = 2

// The grid read once: each cell's kind, and for each node whether its
// footprint is dry, wet (water in it) or off the ground a way may use. Kept
// by grid object and width: a caller whose ground has changed hands over a
// new grid.
const surveys = new WeakMap()
function survey(grid, width) {
  let by = surveys.get(grid)
  if (!by) surveys.set(grid, by = [])
  return by[width] ??= read(grid, width)
}
function read(grid, width) {
  const { w, h } = grid, n = w * h
  const kind = new Uint8Array(n)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) kind[i] = KIND[grid.at(x, y)] ?? OUT
  // (a cell is by water, or by deck, when it or one of the eight round it is)
  const byWater = new Uint8Array(n), byDeck = new Uint8Array(n)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const k = kind[i]
    if (k !== WATER && k !== DECK) continue
    const mark = k === WATER ? byWater : byDeck
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) mark[ny * w + nx] = 1
    }
  }
  const foot = new Uint8Array(n), bank = new Uint8Array(n), rock = new Uint8Array(n)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let f = DRY
    for (let b = 0; b < width && f !== OFF; b++) for (let a = 0; a < width; a++) {
      if (x + a >= w || y + b >= h) { f = OFF; break }
      const j = i + b * w + a, k = kind[j]
      if (k === OUT) { f = OFF; break }
      if (k === WATER) f = WET
      else if (k === MASS) rock[i] = 1
      if (byWater[j]) bank[i] = 1
    }
    foot[i] = f
  }
  return { w, h, n, width, kind, byDeck, foot, bank, rock, spans: new Array(n * 4) }
}

// The span a way at node (x, y) may take in direction d, or null: `k` steps
// to the first dry footprint beyond the water, `cells` the water it bridges
// (as cell indices), `len` its length along the span.
function spanFrom(S, x, y, d, cap) {
  const at = (y * S.w + x) * 4 + d
  const known = S.spans[at]
  if (known !== undefined) return known
  return S.spans[at] = findSpan(S, x, y, d, cap)
}
function findSpan(S, x, y, d, cap) {
  const { w, h, width, kind, byDeck, foot } = S
  const dx = DX[d], dy = DY[d]
  const footAt = s => {
    const nx = x + dx * s, ny = y + dy * s
    return nx < 0 || ny < 0 || nx >= w || ny >= h ? OFF : foot[ny * w + nx]
  }
  let k = 1
  for (; ; k++) {
    const f = footAt(k)
    if (f === OFF) return null
    if (f === DRY) break
    // (water as long as the cap lies under cap + width - 1 footprints)
    if (k > cap + width - 1) return null
  }
  // no water to cross, or no ground to step onto beyond the far bank
  if (k === 1 || footAt(k + 1) !== DRY) return null
  const x0 = Math.min(x + dx, x + dx * (k - 1)), x1 = Math.max(x + dx, x + dx * (k - 1)) + width - 1
  const y0 = Math.min(y + dy, y + dy * (k - 1)), y1 = Math.max(y + dy, y + dy * (k - 1)) + width - 1
  const cells = []
  let lo = Infinity, hi = -Infinity
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const j = cy * w + cx
    if (kind[j] !== WATER) continue
    if (byDeck[j]) return null          // spans keep apart (rule 4)
    cells.push(j)
    const t = dx ? cx : cy
    if (t < lo) lo = t
    if (t > hi) hi = t
  }
  return { k, cells, len: hi - lo + 1, d }
}
// whether two spans keep a cell of water between them
function apart(a, b, w) {
  for (const i of a.cells) {
    const ix = i % w, iy = (i - ix) / w
    for (const j of b.cells) {
      const jx = j % w, jy = (j - jx) / w
      if (Math.abs(ix - jx) <= 1 && Math.abs(iy - jy) <= 1) return false
    }
  }
  return true
}

const inGrid = (S, p) => p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h
const DIRS = { E: 0, S: 1, W: 2, N: 3 }

// The cells a way of that width could come to from `from`: over land, deck
// and rock, and by spans of at most `cap` (cap 0: by land alone). One byte a
// cell (1: reached). (`leave`: as for route.)
export function reachOver(grid, from, { cap = COST.CAP, width = 1, leave = null } = {}) {
  const S = survey(grid, width)
  const { w, h, n, foot } = S
  const out = new Uint8Array(n)
  if (!inGrid(S, from) || foot[from.y * w + from.x] !== DRY) return out
  const seen = new Uint8Array(n)
  const stack = []
  const visit = node => { if (!seen[node]) { seen[node] = 1; stack.push(node) } }
  // over the water in line beyond the dry node (px, py), if a span runs there
  const across = (px, py, d) => {
    // (a survey keeps the spans it found for the footbridge's cap: none is asked for here with another)
    const sp = cap > 0 ? spanFrom(S, px, py, d, cap) : null
    if (sp) visit((py + DY[d] * (sp.k + 1)) * w + px + DX[d] * (sp.k + 1))
  }
  visit(from.y * w + from.x)
  if (leave) across(from.x, from.y, DIRS[leave])
  while (stack.length) {
    const node = stack.pop(), x = node % w, y = (node - x) / w
    for (let b = 0; b < width; b++) for (let a = 0; a < width; a++) out[node + b * w + a] = 1
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || foot[ny * w + nx] !== DRY) continue
      visit(ny * w + nx)
      across(nx, ny, d)
    }
  }
  return out
}

// A way from node `from` to node `to`, or null when there is none.
//   leave:  'N' | 'E' | 'S' | 'W', the way it is already going at `from` (in
//           from a gate): a footpath may span the water straight ahead, a
//           road on water goes on straight for its width before it turns
//   arrive: the same for the way a road must be going at `to` (out by a gate)
// It gives
//   cells: every cell the way covers, in order, each { x, y, dir } with dir
//          'h' or 'v', the way it was going when it first covered the cell
//   nodes: the footprint's top-left cell step by step
//   spans: the new water runs of a footpath, each { x, y, dir, len, cells }
//          (x, y its first water cell; a road's water is in `cells` alone)
export function route(grid, from, to, { width = 1, cap = COST.CAP, road = false, leave = null, arrive = null } = {}) {
  const S = survey(grid, width)
  const { w, h, n, foot, bank, rock } = S
  if (!inGrid(S, from) || !inGrid(S, to)) return null
  const start = from.y * w + from.x, goal = to.y * w + to.x
  const usable = f => f === DRY || (road && f === WET)
  if (!usable(foot[start]) || !usable(foot[goal])) return null
  const d0 = leave ? DIRS[leave] : NONE, d1 = arrive ? DIRS[arrive] : NONE

  // A footpath's state is (node, spans taken so far). A span is one edge:
  // from a node, by the dry node next to it, over the water in the same
  // line and one step beyond, so the way is straight for a cell at each end.
  // A road's state on the water is (node, the direction it came by, steps
  // since it turned or left the land, up to its width: a shorter leg costs it
  // more); on land, where it turns freely, the node alone. One more state,
  // END, is a road come to `to` the way `arrive` asks.
  const D = road ? 5 : 1, K = road ? width + 1 : COST.SPANS + 1
  const size = n * D * K, END = size
  const g = new Float64Array(size + 1).fill(Infinity)
  const parent = new Int32Array(size + 1).fill(-1)
  const done = new Uint8Array(size + 1)
  const via = road ? null : new Array(size)    // the span that led to a state: { sp, p } (p the node it leaves from)
  const last = road ? null : new Array(size)   // the last span on the way to it
  const gx = to.x, gy = to.y
  const lx = to.x - from.x, ly = to.y - from.y, llen = Math.hypot(lx, ly)
  const wig = grid.wiggle ? new Float32Array(n).fill(-1) : null
  const landStep = (node, x, y) => {
    let c = 1 + (bank[node] ? COST.BANK : 0) + (rock[node] ? COST.MASS : 0)
    if (wig) { if (wig[node] < 0) wig[node] = COST.WIGGLE * grid.wiggle(x, y); c += wig[node] }
    if (llen > 0) c += COST.LINE * Math.min(20, Math.abs((x - from.x) * ly - (y - from.y) * lx) / llen)
    return c
  }

  // a binary heap of (f, state); a state may lie in it more than once
  const hf = [], hs = []
  const push = (f, s) => {
    let i = hf.length
    hf.push(f); hs.push(s)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (hf[p] <= f) break
      hf[i] = hf[p]; hs[i] = hs[p]; i = p
    }
    hf[i] = f; hs[i] = s
  }
  const pop = () => {
    const top = hs[0], f = hf.pop(), s = hs.pop(), len = hf.length
    if (len) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= len) break
        if (c + 1 < len && hf[c + 1] < hf[c]) c++
        if (hf[c] >= f) break
        hf[i] = hf[c]; hs[i] = hs[c]; i = c
      }
      hf[i] = f; hs[i] = s
    }
    return top
  }
  const relax = (s0, s, c, nx, ny) => {
    if (c >= g[s]) return false
    g[s] = c
    parent[s] = s0
    push(c + Math.abs(nx - gx) + Math.abs(ny - gy), s)
    return true
  }
  // a footpath's span from the dry node (px, py) on in direction d, reached from state s at cost c
  const across = (s, c, e, px, py, d) => {
    const sp = spanFrom(S, px, py, d, cap)
    if (!sp || (last[s] && !apart(last[s], sp, w))) return
    const tx = px + DX[d] * (sp.k + 1), ty = py + DY[d] * (sp.k + 1), t = (ty * w + tx) * K + e + 1
    if (relax(s, t, c + COST.TOLL + COST.SPAN_CELL * sp.cells.length + sp.k + 1, tx, ty)) { via[t] = { sp, p: py * w + px }; last[t] = sp }
  }

  const s0 = (start * D + (road ? (foot[start] === WET ? d0 : NONE) : 0)) * K
  g[s0] = 0
  push(0, s0)
  let end = -1
  while (hf.length) {
    const s = pop()
    if (done[s]) continue
    done[s] = 1
    if (s === END) { end = s; break }
    const e = s % K, rest = (s - e) / K, dir = road ? rest % D : NONE, node = (rest - (road ? dir : 0)) / D
    if (node === goal && (d1 === NONE || node === start)) { end = s; break }
    const x = node % w, y = (node - x) / w, here = foot[node]
    if (!road && s === s0 && d0 !== NONE) across(s, 0, 0, x, y, d0)
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const nn = ny * w + nx, f = foot[nn]
      if (f === OFF) continue
      if (road) {
        if (dir !== NONE && d === (dir + 2) % 4) continue   // a road never doubles back
        let cost = f === DRY ? landStep(nn, nx, ny) : COST.ROAD_WATER + (here === DRY ? COST.ROAD_TOLL : 0)
        if (dir !== NONE && d !== dir && here === WET) {
          // (a leg shorter than the road is wide is a stair's step: only where the gates leave no other way)
          cost += COST.WATER_TURN + (e < width ? COST.SHORT_LEG : 0)
        }
        const run = f === DRY ? 0 : here === WET && d === dir ? Math.min(e + 1, width) : 1
        relax(s, (nn * D + (f === DRY ? NONE : d)) * K + run, g[s] + cost, nx, ny)
        // (a road comes to its gate going the gate's way, by a leg as long as it is wide when that leg is on water)
        if (nn === goal && d === d1 && (f === DRY || run >= width)) relax(s, END, g[s] + cost, nx, ny)
      } else if (f === DRY) {
        const c = g[s] + landStep(nn, nx, ny), t = nn * K + e
        if (relax(s, t, c, nx, ny)) { via[t] = null; last[t] = last[s] }
        if (e < COST.SPANS) across(s, c, e, nx, ny, d)
      }
    }
  }
  if (end < 0) return null

  // back along the parents, then forward laying footprints
  const chain = []
  for (let s = end; s >= 0; s = parent[s]) chain.push(s)
  chain.reverse()
  const nodeOf = s => { if (s === END) return goal; const rest = (s - s % K) / K; return (rest - rest % D) / D }
  const nodes = [], cells = [], spans = [], covered = new Uint8Array(n)
  const lay = (node, d) => {
    const x = node % w, y = (node - x) / w
    nodes.push({ x, y })
    for (let b = 0; b < width; b++) for (let a = 0; a < width; a++) {
      const j = node + b * w + a
      if (covered[j]) continue
      covered[j] = 1
      cells.push({ x: x + a, y: y + b, dir: d === 0 || d === 2 ? 'h' : 'v' })
    }
  }
  const stepDir = (a, b) => { const diff = b - a; return diff === 1 ? 0 : diff === -1 ? 2 : diff > 0 ? 1 : 3 }
  let at = start
  const first = chain.length > 1 ? (via?.[chain[1]] ? via[chain[1]].sp.d : stepDir(start, via?.[chain[1]]?.p ?? nodeOf(chain[1]))) : (d0 === NONE ? 0 : d0)
  lay(start, first)
  for (let i = 1; i < chain.length; i++) {
    const s = chain[i], node = nodeOf(s), v = via?.[s]
    if (v) {
      const { sp, p } = v, d = sp.d, step = DY[d] * w + DX[d]
      if (p !== at) lay(p, d)
      for (let t = 1; t <= sp.k; t++) lay(p + step * t, d)
      lay(node, d)
      const c0 = sp.cells[0], fx = c0 % w
      spans.push({ x: fx, y: (c0 - fx) / w, dir: DX[d] ? 'h' : 'v', len: sp.len, cells: sp.cells.map(j => ({ x: j % w, y: (j - j % w) / w })) })
    } else lay(node, stepDir(at, node))
    at = node
  }
  return { cells, nodes, spans }
}
