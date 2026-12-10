// Builds the art of the roads' look (round 9 of the scenery programme) into
// renderer/assets/tiles/ as 16x16 pieces named sc_rd_*, which
// renderer/data/scenery-roads.js places on the road's cells:
//
//   a paved road    setts in rows, sound and broken, and a kerb with its
//                   shoulder for every quarter of a cell at the road's edge
//   its end         the setts thinning out over the road's own ground, in
//                   five steps, where the paving gives out
//   a join          the road's ground thinning out over a trail that meets it
//
// each for the four grounds a road crosses (grass, marsh, mtn, sand: the
// sets of wilds/road-art.js), in that ground's colours.
//
//   node tools/make-road-pictures.mjs [--sheet out.png]
//
// Everything is worked out from numbers, none of it random: a second run
// writes the same files.
import { writePng } from './png-write.mjs'
import { QUARTERS, EDGE_STATES, quarterState } from '../renderer/data/scenery-ground.js'
import { fileURLToPath } from 'node:url'
import * as path from 'node:path'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hash = (x, y, v) => { let n = (x * 374761393 + y * 668265263 + v * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
const T = 16

const written = []
// a tile from a function of the pixel: a colour '#rrggbb' or null (see-through)
function write(name, f) {
  const rgba = new Uint8Array(T * T * 4)
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = f(x, y); if (c) rgba.set([...hex(c), 255], (y * T + x) * 4) }
  writePng(path.join(TILES, `${name}.png`), T, T, rgba)
  written.push({ name, rgba })
}

// The road's own ground in each set (tools/make-wilds-road-tiles.mjs: the
// verge beside the road is of these, so what is laid here meets it), and what
// the paving adds: what grows where a stone is gone, the stone, its joint and the kerb
// (one stone in the green lands, whose villages are all cobbled alike; the desert's own).
const SETS = {
  grass: { ground: '#e1c598', fleck: '#efdcb5', grain: '#c9a877', weed: ['#84c669', '#65a556'],
    stone: ['#d5dce8', '#c0cbdc', '#aebacd'], joint: '#93a1b9', kerb: ['#eef1f6', '#d3dbe8'] },
  marsh: { ground: '#d3cbb2', fleck: '#e2dcc8', grain: '#b6ad91', weed: ['#7fae5a', '#5f8f4a'],
    stone: ['#d5dce8', '#c0cbdc', '#aebacd'], joint: '#93a1b9', kerb: ['#eef1f6', '#d3dbe8'], moss: '#7fae5a' },
  mtn: { ground: '#ab9f8c', fleck: '#c2b7a3', grain: '#8c806e', weed: ['#968a77', '#7f7363'],
    stone: ['#d5dce8', '#c0cbdc', '#aebacd'], joint: '#93a1b9', kerb: ['#eef1f6', '#d3dbe8'] },
  sand: { ground: '#cdb184', fleck: '#dcc59c', grain: '#b49568', weed: ['#e6dabf', '#d9caa9'],
    stone: ['#ecdcb8', '#e0caa0', '#d3b98c'], joint: '#b89b70', kerb: ['#f4e6c8', '#e1cba2'] },
}
const NAMES = Object.keys(SETS)

// ---- a paved road -------------------------------------------------------------
// Setts in four rows of four pixels, each row's joints set off from the last;
// the bottom pixel of a row and the last of a stone are the joint. A broken
// tile has lost some stones to the ground under them.
const ROWS = [[0, 6, 11], [3, 8, 13], [1, 7, 12], [4, 9, 14]]
// the sett a pixel is of: { id: a number of its own in 0..1, joint: is the pixel its joint, row }
function settAt(x, y, v) {
  const row = y >> 2, starts = ROWS[(row + v) & 3]
  // the stone this pixel is of: the last start at or before x (wrapping)
  let k = starts.length - 1
  for (let i = 0; i < starts.length; i++) if (starts[i] <= x) k = i
  if (x < starts[0]) k = starts.length - 1
  const end = starts[(k + 1) % starts.length], last = (end + 15) % 16
  return { id: hash(k + row * 5, v, 53), joint: (y & 3) === 3 || x === last }
}
function settColour(p, x, y, v, id) {
  if (p.moss && hash(x, y, 61 + v) < 0.035) return p.moss
  const tone = id < 0.5 ? 1 : id < 0.8 ? 0 : 2
  return (y & 3) === 0 && tone !== 0 && hash(x, y, 67) < 0.5 ? p.stone[tone - 1] : p.stone[tone]
}
function pave(set, v, broken) {
  const p = SETS[set]
  return (x, y) => {
    const { id, joint } = settAt(x, y, v)
    if (broken && id < 0.26) { const h = hash(x, y, 59 + v); return h < 0.06 ? p.weed[0] : h > 0.93 ? p.grain : p.ground }
    return joint ? p.joint : settColour(p, x, y, v, id)
  }
}
for (const set of NAMES) {
  for (let v = 0; v < 4; v++) write(`sc_rd_pave_${set}_${v}`, pave(set, v, false))
  for (let v = 0; v < 5; v++) write(`sc_rd_pave_${set}_b${v}`, pave(set, v * 3 + 1, true))
}

// Where the paving gives out: only the setts still lying, the road's own
// ground showing between them (see-through), fewer at each of five steps. A
// stone keeps its joint below and to the east, as the shade it lies in.
const THIN = [0.72, 0.5, 0.32, 0.18, 0.09]
function thin(set, v, keep) {
  const p = SETS[set]
  return (x, y) => {
    const { id, joint } = settAt(x, y, v)
    // (which stones stay goes by another number than their tone, or only the mid-toned would be left)
    if (hash(Math.floor(id * 4096), v, 73) >= keep) return null
    return joint ? p.joint : settColour(p, x, y, v, id)
  }
}
for (const set of NAMES) THIN.forEach((keep, t) => { for (let v = 0; v < 3; v++) write(`sc_rd_thin_${set}_${t}_${v}`, thin(set, v * 5 + 2, keep)) })

// The road's edge goes by quarter of a cell, by the rule that mends grass and
// earth (data/scenery-ground.js quarterState: the paving plays the earth,
// all else the grass), so a road laid in steps has a straight slanted edge:
// a corner is cut off (out) or rounded (outr), a side has its shoulder (sa,
// sb, running out to a point at ta, tb), and the cell in the crook of a step
// takes a wedge of paving. `shoulderAt`: is this pixel outside the paving.
const SHOULDER = 2
function shoulderAt(kind, cx, cy, x, y) {
  const me = kind(cx, cy)
  if (me !== 'grass' && me !== 'earth') return null
  const dx = x >= 8 ? 1 : -1, dy = y >= 8 ? 1 : -1
  const a = dy > 0 ? 15 - y : y, b = dx > 0 ? 15 - x : x
  const u = 7 - b, w = 7 - a
  switch (quarterState((ox, oy) => kind(cx + ox, cy + oy), dx, dy)) {
    case 'out': return a + b < 8 + SHOULDER
    case 'outr': return Math.hypot(x - 7.5, y - 7.5) > 8 - SHOULDER
    case 'sa': return a < SHOULDER
    case 'sb': return b < SHOULDER
    case 'ta': return a + u < SHOULDER
    case 'tb': return b + w < SHOULDER
    case 'wedge': return !(a + b < 7 - SHOULDER)
    case 'tar': return Math.hypot(x - 7.5, y - 7.5 - 16 * dy) <= 8 + SHOULDER
    case 'tbr': return Math.hypot(x - 7.5 - 16 * dx, y - 7.5) <= 8 + SHOULDER
    case 'wedger': return Math.hypot(x - 7.5, y - 7.5) <= 8 + SHOULDER
    default: return me === 'grass'
  }
}
// the nine cells round a quarter in a given state (the middle one is its cell)
function neighbourhood(q, state) {
  const [dx, dy] = QUARTERS[q]
  const grid = [[null, null, null], [null, null, null], [null, null, null]]
  const set = (ox, oy, k) => { grid[1 + oy][1 + ox] = k }
  const me = state.startsWith('wedge') ? 'grass' : 'earth', other = me === 'grass' ? 'earth' : 'grass'
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) set(ox, oy, me)
  if (state === 'out') { set(0, dy, 'grass'); set(dx, 0, 'grass'); set(dx, dy, 'grass') }
  if (state === 'wedge') { set(0, dy, 'earth'); set(dx, 0, 'earth'); set(dx, dy, 'earth'); set(-dx, dy, 'earth'); set(dx, -dy, 'grass') }
  if (state === 'outr' || state === 'wedger') { set(0, dy, other); set(dx, 0, other); set(dx, dy, other); set(-dx, dy, other); set(dx, -dy, other) }
  if (state === 'sa') { set(-dx, dy, 'grass'); set(0, dy, 'grass'); set(dx, dy, 'grass') }
  if (state === 'sb') { set(dx, -dy, 'grass'); set(dx, 0, 'grass'); set(dx, dy, 'grass') }
  if (state === 'ta') { set(-dx, dy, 'grass'); set(0, dy, 'grass'); set(-dx, 0, 'grass') }
  if (state === 'tar') { set(-dx, dy, 'grass'); set(0, dy, 'grass') }
  if (state === 'tb') { set(dx, -dy, 'grass'); set(dx, 0, 'grass'); set(0, -dy, 'grass') }
  if (state === 'tbr') { set(dx, -dy, 'grass'); set(dx, 0, 'grass') }
  const kind = (cx, cy) => grid[cy]?.[cx] ?? null
  const got = quarterState((ox, oy) => kind(1 + ox, 1 + oy), dx, dy)
  if (got !== state) throw new Error(`the neighbourhood drawn for ${q} ${state} is a ${got}`)
  return { me, out: (X, Y) => shoulderAt(kind, Math.floor(X / 16), Math.floor(Y / 16), ((X % 16) + 16) % 16, ((Y % 16) + 16) % 16) }
}
// how near a pixel of the paving lies to its edge: 1 or 2 pixels (the kerb), or 0
const RING = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 2], [-1, 1, 2], [1, -1, 2], [-1, -1, 2], [2, 0, 2], [-2, 0, 2], [0, 2, 2], [0, -2, 2]]
const nearEdge = (out, X, Y, want) => { let d = 0; for (const [ox, oy, n] of RING) if (out(X + ox, Y + oy) === want && (!d || n < d)) d = n; return d }
// One quarter's piece of an edge. `inside(x, y, d)`: the colour of a pixel of
// the road d pixels from its edge (0: further in), or null to leave it;
// `outside(x, y, d)` the same for one beyond the edge.
function edgeTile(q, state, inside, outside) {
  const [dx, dy] = QUARTERS[q], { out } = neighbourhood(q, state)
  const x0 = dx > 0 ? 8 : 0, y0 = dy > 0 ? 8 : 0
  return (x, y) => {
    if (x < x0 || x >= x0 + 8 || y < y0 || y >= y0 + 8) return null
    const X = 16 + x, Y = 16 + y
    return out(X, Y) ? outside(x, y, nearEdge(out, X, Y, false)) : inside(x, y, nearEdge(out, X, Y, true))
  }
}
const STATES = EDGE_STATES
const isWedge = state => state.startsWith('wedge')
function kerb(set, q, state) {
  const p = SETS[set], stones = pave(set, 0, false)
  const ground = (x, y) => { const h = hash(x, y, 71); return h < 0.1 ? p.grain : h > 0.95 ? p.fleck : p.ground }
  // on the road's own cell the paving lies under this piece: only the kerb and the shoulder are drawn;
  // a wedge lies on another cell, and brings its paving and a line of shoulder with it
  return edgeTile(q, state,
    (x, y, d) => (d ? ((x + y * 3) % 5 === 2 ? p.joint : p.kerb[d - 1]) : isWedge(state) ? stones(x, y) : null),
    (x, y, d) => (isWedge(state) ? (d ? ground(x, y) : null) : ground(x, y)))
}
for (const set of NAMES) for (const q of Object.keys(QUARTERS)) for (const state of STATES) write(`sc_rd_kerb_${set}_${q}_${state}`, kerb(set, q, state))

// ---- where a trail meets the road ----------------------------------------------
// the road's ground thinning out over the trail's cell from the side the road lies at
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
for (const set of NAMES) for (const side of ['n', 'e', 's', 'w']) {
  const p = SETS[set]
  write(`sc_rd_join_${set}_${side}`, (x, y) => {
    const d = side === 'n' ? y : side === 's' ? 15 - y : side === 'w' ? x : 15 - x
    if (1 - d / 12 <= (BAYER[y & 3][x & 3] + 0.5) / 16) return null
    const h = hash(x, y, 101)
    return h < 0.05 ? p.grain : h > 0.96 ? p.fleck : p.ground
  })
}

console.log(`wrote ${written.length} tiles into ${TILES}`)

// --sheet: every tile on one picture, on grass
const sheetAt = process.argv.indexOf('--sheet')
if (sheetAt > 0) {
  const cols = 32, rows = Math.ceil(written.length / cols), w = cols * 18 + 2, h = rows * 18 + 2
  const out = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) out.set([132, 198, 105, 255], i * 4)
  written.forEach(({ rgba }, i) => {
    const ox = 2 + (i % cols) * 18, oy = 2 + Math.floor(i / cols) * 18
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = (y * T + x) * 4; if (rgba[s + 3]) out.set(rgba.subarray(s, s + 4), ((oy + y) * w + ox + x) * 4) }
  })
  writePng(process.argv[sheetAt + 1], w, h, out)
}
