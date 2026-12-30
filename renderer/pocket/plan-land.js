// A region's land laid from its plan (plan.js): the pieces of 80 x 80 it lies
// in, each laid by the Wilds' generator (wilds/planned-piece.js), side by side
// on the region's builder; then, over all of them at once, what no piece can
// see to by itself. In this order (layPlannedLand):
//   layPieces    the pieces; one that is rock (in a wet plan water) through and
//                through is filled, not laid. A cell that is kept (a landmark's,
//                the place's, a find's, and 4 round them; a monument's, and what
//                it keeps bare round it) takes the piece's ground and nothing that
//                stands on it; of water, only what lies where a monument leaves the
//                tile to the land, or in a wet plan where nothing was laid. Then
//                the monuments' own floors (monuments.js)
//   layTrail     the entrance's trail, from the city's road to the fire
//   layCourse    the plan's `course`, if it has one: the trail on past the gate
//   wholeTrees   no half of a tree left where one met a kept cell or the trail
//   tidyPools    no puddle, no inlet or spit one cell wide
//   bodyOnly     (stones.js) no rock without body
//   joinAreas    land that rock cuts off joined to the rest by a pass; hollows
//                in the rock filled. Then bodyOnly again
//   drown        in a wet plan instead of those three: what no way leads to over
//                land or planks is water, but the far bank
//   noCrumbs     no speck of one ground in another
//   scatter      dead wood, bones, dry grass and loose stone on bare ground, but
//                in the hollow round the region's place
//   makeFew      (few.js) most of the dead trees and the loose stones taken up
//                again, wherever they came from, the rest of the land's own kind
//   dress        the country's own ground and growth, if it has any, and wholeTrees
//                again
//   clearLanes   in a wet plan what grew by a lane of the maze, on its trail or by
//                the trail that comes out of the gate taken up, whoever planted it
//   loosen       (stones.js) small stones walked over
//   layPeat      a bog's earth, off the trails, is black peat with a ragged edge
// The far bank of a maze is shut at the very end: nobody gets there.
// What stands of a monument is built: no land to joinAreas, no crumb to noCrumbs.
// An entrance of set tiles (strip.js) lies there before any of this and is never
// changed: layTrail finds nothing to lay in it, the passes that look round a cell
// see it as the land it is, and what would fill, cut or repaint a patch that
// runs into it leaves the patch.
// Edges are drawn over all of it later (deep-parts.js finishKalevaDeep).
// Every pick is by the tile, so the land is the plan's alone. DOM-free.
import { PIECE, FRAME } from '../wilds/layout.js'
import { noise2, hash, hashInt } from '../wilds/rand.js'
import { layPlannedPiece } from '../wilds/planned-piece.js'
import { KITS } from '../wilds/growth.js'
import { MTN } from '../terrain/mountain.js'
import { WATER_SKINS, isWaterSkin, TREE_PAIRS } from '../terrain/lib.js'
import { copyCell, isPlainGround, setKind, setWater, PEAT } from './kaleva-land.js'
import { LANE, acrossAt } from './plan.js'
import { distances, patches } from './maze.js'
import { SMALL_OF } from './kaleva-growth.js'
import { floorMonument } from './monuments.js'
import { floorSkin, dirtSkin, grassSkin } from './plan-ground.js'
import { isLoose, isRock, bodyOnly, loosen } from './stones.js'
import { makeFew } from './few.js'

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// land under this many cells that rock shuts in is no country of its own: filled
const HOLLOW = 60
// the least a pool may be, and a patch of one ground in another
const POOL = 16, CRUMB = 20
const BONES = ['ow_deco_skull', 'ow_deco_bones_0', 'ow_deco_bones_1']
const DRY = ['ow_deco_drygrass_0', 'ow_deco_drygrass_1', 'ow_deco_drygrass_2']
const BOARDS = 'ow_boards'

// What grows: trees and bushes, dead ones too. And what somebody put there:
// all that stands on a cell but growth, rock, a stone of any kind, and the
// flowers, reeds and bones of the ground.
export const isGrowth = skin => !!skin && /^ow_(tree|deadtree|bush)_/.test(skin)
const isBuilt = skin => !!skin && !isGrowth(skin) && !isRock(skin) && !isLoose(skin) && !/^ow_(deco|rock)_/.test(skin)

// The land of `plan` on builder `b`. `ours(x, y)`: the cells it may lay;
// `kept(x, y)`: those of them where something stands already or within 4 of it,
// `bare(x, y)`: those of the kept where water may lie (deep-parts.js makeHeld).
// `set(x, y)`: the cells of a set entrance, none of them `ours`; `start`: the
// cell everything is walked to from. `dress(ctx)`: the country's own pass over the
// land laid, handed what the passes here are; beside the above
//   may(x, y)    whether anything may be laid or taken up there
//   depth(x, y)  how far in from the city
//   way, trail   whether a trail of a piece's, or any trail, runs over a cell
//   far(x, y)    whether it is the maze's far bank
//   built, shut  what a monument has there (plan.built); a massif behind one
// Hands back the pieces, [{ wx, wy, x0, y0, main, small }]: x0, y0 the region's
// cell their cell (0, 0) is, `main` and `small` what was built, in the piece's own
// cells.
export function layPlannedLand(b, { plan, ours, kept, bare, set, start, dress = null }) {
  const may = (x, y) => ours(x, y) && !kept(x, y) && !b.isBorder(x, y)
  const built = (x, y) => plan.built(...plan.tileOf(x, y))
  // `shut`: a massif, or water, that goes on behind what towers up before it
  const shut = (x, y) => built(x, y) === 3 && !b.walkG[y][x]
  const ctx = { b, plan, ours, kept, bare, set, start, may, built, shut, seed: plan.data.seed, depth: (x, y) => plan.T.adOf(x, y).d }
  const { pieces, way } = layPieces(ctx)
  ctx.way = way
  for (const { m, x, y } of plan.monuments) floorMonument(b, m, x, y, ctx.seed, way)
  ctx.trail = trailsOf(ctx, layTrail(ctx), plan.data.course ? layCourse(ctx) : null)
  wholeTrees(ctx)
  tidyPools(ctx)
  ctx.far = () => false
  if (plan.data.wet) ctx.far = drown(ctx)
  else {
    bodyOnly(b, { ours: may, also: shut })
    joinAreas(ctx)
    bodyOnly(b, { ours: may, also: shut })
  }
  noCrumbs(ctx)
  scatter(ctx)
  makeFew(ctx)
  if (dress) { dress(ctx); wholeTrees(ctx) }
  if (plan.data.wet) clearLanes(ctx)
  loosen(b)
  layPeat(ctx)
  if (plan.maze) for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (ctx.far(x, y)) b.block(x, y)
  return pieces
}

const groundAt = (b, x, y) => b.palette[b.ground[y][x]]
const propAt = (b, x, y) => { const p = b.prop[y][x]; return p < 0 ? null : b.palette[p] }
const isWet = (b, x, y) => b.in(x, y) && isWaterSkin(groundAt(b, x, y))
// a cell of rock, and of the floor under one that was opened
const setRock = ({ b, seed }, x, y) => { b.clearProp(x, y); b.g(x, y, floorSkin(seed, x, y)); b.p(x, y, MTN.lat[0][0]) }
const setFloor = ({ b, seed }, x, y) => { b.clearProp(x, y); b.g(x, y, floorSkin(seed, x, y)) }
// a tree goes whole, by either half
export const clearTree = (b, x, y) => {
  const p = propAt(b, x, y)
  b.clearProp(x, y)
  for (const [top, trunk] of TREE_PAIRS) {
    if (p === trunk && propAt(b, x, y - 1) === top) b.clearProp(x, y - 1)
    if (p === top && propAt(b, x, y + 1) === trunk) b.clearProp(x, y + 1)
  }
}

function layPieces(ctx) {
  const { b, plan, ours, kept, bare, built, seed } = ctx, { world, wet } = plan.data, name = plan.T.name, pieces = [], ways = new Uint8Array(b.w * b.h)
  // (a kept cell with nothing of the place's own on it, not even ground)
  const untouched = (x, y) => b.prop[y][x] < 0 && b.walkG[y][x] && isPlainGround(name, groundAt(b, x, y))
  const mayFlood = (x, y) => bare(x, y) || (wet && untouched(x, y))
  // (its rim is asked every third tile and 6 beyond its edge: `rim` runs from 0 to 1 over 22)
  const solid = (x0, y0) => {
    for (let y = -6; y < PIECE + 6; y += 3) for (let x = -6; x < PIECE + 6; x += 3) if (plan.at(x0 + x + world.X, y0 + y + world.Y).rim < 0.999) return false
    return true
  }
  const first = plan.pieceOf(0, 0), last = plan.pieceOf(b.w - 1, b.h - 1)
  for (let wy = first.wy; wy <= last.wy; wy++) for (let wx = first.wx; wx <= last.wx; wx++) {
    const x0 = wx * PIECE - world.X, y0 = wy * PIECE - world.Y, cells = []
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (ours(x0 + x, y0 + y)) cells.push([x, y])
    if (!cells.length) continue
    if (solid(x0, y0)) {
      for (const [x, y] of cells) {
        const X = x0 + x, Y = y0 + y
        if (wet && (!kept(X, Y) || mayFlood(X, Y))) setWater(b, X, Y)
        else if (!wet && !kept(X, Y)) setRock(ctx, X, Y)
      }
      pieces.push({ wx, wy, x0, y0, main: null, small: [] })
      continue
    }
    // (the piece comes with its neighbours' edges round it)
    const { b: from, main, small, way } = layPlannedPiece(seed, wx, wy, plan), m = (from.w - PIECE) / 2
    for (const [x, y] of cells) {
      const X = x0 + x, Y = y0 + y
      if (way(x, y)) ways[Y * b.w + X] = 1
      if (!kept(X, Y)) { copyCell(from, x + m, y + m, b, X, Y); continue }
      const g = groundAt(from, x + m, y + m)
      if (isWaterSkin(g)) { if (mayFlood(X, Y)) copyCell(from, x + m, y + m, b, X, Y) }
      // (where a landmark laid ground of its own, that stays)
      else if (isPlainGround(name, groundAt(b, X, Y))) b.g(X, Y, g)
      // (a massif goes on behind what towers up before it: nobody steps in there)
      if (built(X, Y) === 3 && isRock(propAt(from, x + m, y + m))) b.block(X, Y)
    }
    pieces.push({ wx, wy, x0, y0, main, small })
  }
  return { pieces, way: (x, y) => ways[y * b.w + x] === 1 }
}

// Two wide along the plan's line, over whatever grows or lies there. Hands back
// whether a cell is on it.
function layTrail({ b, plan, may, seed }) {
  const on = new Uint8Array(b.w * b.h)
  for (let d = 0; ; d++) {
    const a = plan.trailAt(d)
    if (a === null) return (x, y) => on[y * b.w + x] === 1
    for (let k = 0; k < 2; k++) {
      const { x, y } = plan.T.cell(Math.round(a) + k, d)
      if (!may(x, y) || isBuilt(propAt(b, x, y))) continue
      on[y * b.w + x] = 1
      b.clearProp(x, y); b.g(x, y, dirtSkin(seed, x, y))
    }
  }
}

// The plan's course from the gate to its last point: each row of tiles the two
// nearest its line, and those between them and the row before, so that it never
// breaks; from `boards` on boards over peat, in one straight row, the trail's end
// under the first of them. The two lanes the
// generator laid out of the gate (wilds/terrain.js) end where it leaves them. Hands
// back whether a cell is on it.
function layCourse({ b, plan, ours, kept, bare, may, seed }) {
  const { course: { pts, boards }, strip } = plan.data, { T } = plan, on = new Uint8Array(b.w * b.h), from = T.mouth.length
  let was = null
  for (let d = from; d <= pts.at(-1)[1]; d++) {
    const a = Math.round(acrossAt(pts, Math.min(d, boards)))
    for (let k = Math.min(a, (was ?? a) + 1); k <= Math.max(a + 1, was ?? a); k++) {
      const { x, y } = T.cell(k, d)
      if (!ours(x, y) || (kept(x, y) && !bare(x, y))) continue
      if (isWet(b, x, y)) throw new Error(`plan-land: the course runs into the water at ${k}, ${d}`)
      on[y * b.w + x] = 1
      b.clearProp(x, y); b.g(x, y, dirtSkin(seed, x, y))
      if (d > boards) setKind(b, x, y, PEAT)
      if (d >= boards) b.p(x, y, BOARDS, { walkable: true })
    }
    was = a
  }
  for (let d = from; d < from + FRAME; d++) for (const a of [strip.gate, strip.gate + 1]) { const { x, y } = T.cell(a, d); if (!on[y * b.w + x] && may(x, y) && !isWet(b, x, y)) b.g(x, y, grassSkin(seed, x, y)) }
  return (x, y) => on[y * b.w + x] === 1
}

// Whether any trail runs over a cell: the entrance's; those of the pieces; over
// the border of two of them, where the pieces say nothing of it, the gate's two
// lanes; past the entrance of a plan with a course, that alone.
function trailsOf({ plan, way, depth }, onTrail, onCourse) {
  const lane = (x, y) => {
    const [X, Y] = plan.tileOf(x, y), { wx, wy } = plan.pieceOf(x, y), lx = X - wx * PIECE, ly = Y - wy * PIECE
    const on = (side, o) => { const g = plan.gate(wx, wy, side); return g.open && (o === g.at || o === g.at + 1) }
    return (lx < FRAME && on('W', ly)) || (lx >= PIECE - FRAME && on('E', ly)) || (ly < FRAME && on('N', lx)) || (ly >= PIECE - FRAME && on('S', lx))
  }
  return (x, y) => onCourse && depth(x, y) >= plan.T.mouth.length ? onCourse(x, y) : onTrail(x, y) || way(x, y) || lane(x, y)
}

// A trunk that lost its top stands as its small kind; a top without its trunk
// goes, but an autumn tree's, which is a small tree by itself.
function wholeTrees({ b, may, seed }) {
  for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    const p = propAt(b, x, y)
    if (!p || !may(x, y)) continue
    for (const [top, trunk] of TREE_PAIRS) {
      if (p === trunk && propAt(b, x, y - 1) !== top) b.p(x, y, SMALL_OF[trunk][hashInt(seed, x, y, 43) % SMALL_OF[trunk].length])
      else if (p === top && top !== 'ow_tree_autumn_top' && propAt(b, x, y + 1) !== trunk) b.clearProp(x, y)
    }
  }
}

// The bank is drawn round water by its cells' sides, and cannot draw a pool or
// a neck of water one cell wide, nor a spit of land: such a cell becomes what
// lies beside it. Then a pool in which no 3 x 3 of water lies (one that goes
// under a bridge counts), or that is under POOL cells, is a puddle: it becomes
// land, its bridge trail.
function tidyPools(ctx) {
  const { b, seed } = ctx, wet = (x, y) => isWet(b, x, y), may = (x, y) => ctx.may(x, y) || ctx.bare(x, y)
  // (dry ground beside a cell; the same side first each time)
  const beside = (x, y) => { const n = N4.find(([dx, dy]) => b.in(x + dx, y + dy) && !wet(x + dx, y + dy)); return n && groundAt(b, x + n[0], y + n[1]) }
  const toLand = (x, y, ground) => { b.clearProp(x, y); b.g(x, y, ground) }
  for (let round = 0; round < 4; round++) for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    if (b.prop[y][x] >= 0 || !may(x, y)) continue
    const [e, w, s, n] = N4.map(([dx, dy]) => wet(x + dx, y + dy)), k = e + w + s + n
    if (wet(x, y)) { if (k <= 1 || (k === 2 && ((e && w) || (n && s)))) toLand(x, y, beside(x, y)) }
    else if (k >= 3 && /^ow_(grass|mtn_ground)/.test(groundAt(b, x, y))) { b.g(x, y, WATER_SKINS[(x + y) & 1]); b.block(x, y) }
  }
  const seen = new Uint8Array(b.w * b.h)
  for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    if (seen[y * b.w + x] || !wet(x, y)) continue
    const pool = [[x, y]]
    seen[y * b.w + x] = 1
    for (const [cx, cy] of pool) for (const [dx, dy] of N4) {
      const X = cx + dx, Y = cy + dy
      if (wet(X, Y) && !seen[Y * b.w + X]) { seen[Y * b.w + X] = 1; pool.push([X, Y]) }
    }
    if (!pool.every(([X, Y]) => may(X, Y))) continue
    if (pool.length >= POOL && pool.some(([X, Y]) => [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => wet(X + dx, Y + dy))))) continue
    // from its rim inwards, each cell the ground of the land it lies on
    let left = pool
    while (left.length) {
      const rim = left.map(([X, Y]) => [X, Y, beside(X, Y)]).filter(c => c[2])
      if (!rim.length) break
      for (const [X, Y, ground] of rim) toLand(X, Y, propAt(b, X, Y)?.startsWith('ow_pier') ? dirtSkin(seed, X, Y) : ground)
      left = left.filter(([X, Y]) => wet(X, Y))
    }
  }
}

// Every stretch of land beyond the entrance that rock cuts off joined to what
// is walked to from it: a pass two wide through the rock, the shortest way to
// land that is reached; if it is no more than a hollow, filled instead. Only
// rock is cut, never water; an islet has no rock round it and is left as it
// is. Trees part nothing here (kaleva-growth.js joinPockets sees to them).
function joinAreas(ctx) {
  const { b, plan, ours, kept, set, start, depth, built, shut } = ctx, { w, h } = b, N = w * h, T = plan.T
  const LAND = 1, ROCK = 2, kind = new Uint8Array(N)   // 0: water, what is not ours, set rock, what stands of a monument, and what is shut behind it
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const isSet = set(x, y)
    if ((!ours(x, y) && !isSet) || built(x, y) === 2 || shut(x, y)) continue
    kind[y * w + x] = isRock(propAt(b, x, y)) ? (isSet ? 0 : ROCK) : isWet(b, x, y) && !b.walkG[y][x] ? 0 : LAND
  }
  const near = i => [i - 1, i + 1, i - w, i + w]
  const reached = new Uint8Array(N), seen = new Uint8Array(N)
  const flood = (from, into) => {
    const all = [from]
    into[from] = 1
    for (const i of all) for (const j of near(i)) if (kind[j] === LAND && !into[j]) { into[j] = 1; all.push(j) }
    return all
  }
  flood(start.y * w + start.x, reached)
  const via = new Int32Array(N), mark = new Int32Array(N)
  let id = 0
  for (let s = 0; s < N; s++) {
    if (kind[s] !== LAND || reached[s] || seen[s] || depth(s % w, (s / w) | 0) < T.mouth.length) continue
    const area = flood(s, seen)
    if (!area.some(i => near(i).some(j => kind[j] === ROCK))) continue
    if (area.length < HOLLOW) {
      for (const i of area) if (!kept(i % w, (i / w) | 0)) { setRock(ctx, i % w, (i / w) | 0); kind[i] = ROCK }
      continue
    }
    // out from all of it at once, through rock and land, to the nearest that is reached
    id++
    let ring = area, hit = -1
    for (const i of area) { mark[i] = id; via[i] = -1 }
    while (ring.length && hit < 0) {
      const next = []
      for (const i of ring) for (const j of near(i)) if (hit < 0 && kind[j] && mark[j] !== id) { mark[j] = id; via[j] = i; next.push(j); if (reached[j]) hit = j }
      ring = next
    }
    if (hit < 0) continue
    for (let i = hit; i >= 0; i = via[i]) for (const j of [i, i + 1, i + w, i + w + 1]) if (kind[j] === ROCK) { setFloor(ctx, j % w, (j / w) | 0); kind[j] = LAND }
    for (const i of flood(area[0], new Uint8Array(N))) reached[i] = 1
  }
}

// In a wet plan nothing is cut or bridged: every stretch of land that no way leads
// to from `start`, over land or planks, is water; but the far bank, which is land
// nobody gets to. Hands back whether a cell is that.
function drown({ b, plan, ours, kept, start }) {
  const { w, h } = b, dry = new Uint8Array(w * h), far = new Uint8Array(w * h), from = start.y * w + start.x
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!isWet(b, x, y) || b.walkG[y][x]) dry[y * w + x] = 1
  for (const patch of patches(dry, w)) {
    if (patch.includes(from)) continue
    const bank = patch.some(i => plan.at(...plan.tileOf(i % w, (i / w) | 0)).wild)
    for (const i of patch) { const x = i % w, y = (i / w) | 0; if (bank) far[i] = 1; else if (ours(x, y) && !kept(x, y)) setWater(b, x, y) }
  }
  return (x, y) => far[y * w + x] === 1
}

// Nothing that grew stops him nearer than LANE to a lane, or within two tiles of
// the trail.
function clearLanes({ b, plan, may, trail }) {
  const { w, h } = b, on = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (trail(x, y)) on[y * w + x] = 1
  const toTrail = distances(on, w)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (b.walkG[y][x] || !may(x, y) || !isGrowth(propAt(b, x, y))) continue
    if (toTrail[y * w + x] < 2.5 || plan.at(...plan.tileOf(x, y)).lane < LANE) clearTree(b, x, y)
  }
}

// The scenery draws a lone tile of one ground in another as a disc, a few in a
// row as a pill, a small block as a box. So a patch of grass, stone or trail
// under CRUMB cells (a block, under twice that) becomes the ground there is
// most of round it; an islet as small, water. Not where something was built in
// it or stands right by it, nor under a crag, nor one that runs into a set
// entrance. A patch that goes makes its
// neighbour bigger, or leaves it alone: looked at again until none goes.
function noCrumbs({ b, ours, set, seed, way, built: onMonument }) {
  const { w, h } = b, N = w * h
  const GRASS = 1, STONE = 2, TRAIL = 3, WATER = 4, OTHER = 5   // 0: not ours
  const kindOf = b.palette.map(n => isWaterSkin(n) ? WATER : n.startsWith('ow_grass') ? GRASS : n.startsWith('ow_mtn_ground') ? STONE : n.startsWith('ow_dirt') ? TRAIL : OTHER)
  const kind = new Uint8Array(N), built = new Uint8Array(N), rock = new Uint8Array(N)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = propAt(b, x, y), isSet = set(x, y)
    if (ours(x, y) || isSet) kind[y * w + x] = kindOf[b.ground[y][x]]
    if (isSet || onMonument(x, y) === 2) built[y * w + x] = 1
    if (isRock(p)) rock[y * w + x] = 1
    if (isBuilt(p)) for (const i of [0, 1, -1, w, -w]) built[y * w + x + i] = 1
  }
  const near = i => [i - 1, i + 1, i - w, i + w]
  const lay = (i, to) => {
    const x = i % w, y = (i - x) / w, p = propAt(b, x, y)
    // (a trail over bare stone is not seen; over the grass that takes its place it is)
    if (to === GRASS && kind[i] === STONE && way(x, y)) to = TRAIL
    kind[i] = to
    if (to === WATER) { b.clearProp(x, y); b.g(x, y, WATER_SKINS[(x + y) & 1]); b.block(x, y); rock[i] = 0; return }
    if (to === STONE && isGrowth(p) && !p.startsWith('ow_deadtree')) clearTree(b, x, y)
    b.g(x, y, (to === STONE ? floorSkin : to === TRAIL ? dirtSkin : grassSkin)(seed, x, y))
  }
  for (let round = 0, went = 1; went && round < 12; round++) {
    const patchOf = new Int32Array(N)
    let id = went = 0
    for (let s = 0; s < N; s++) {
      const k = kind[s]
      if (patchOf[s] || !k || k >= WATER) continue
      const patch = [s]
      let x0 = w, x1 = 0, y0 = h, y1 = 0, stays = false, crag = false, grown = false
      patchOf[s] = ++id
      for (const i of patch) {
        const x = i % w, y = (i - x) / w
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
        if (built[i]) stays = true
        if (rock[i]) crag = true
        for (const j of near(i)) if (kind[j] === k) { if (!patchOf[j]) { patchOf[j] = id; patch.push(j) } else if (patchOf[j] !== id) grown = true }
      }
      const box = patch.length >= 0.8 * (x1 - x0 + 1) * (y1 - y0 + 1)
      // (one that took in another this round is measured the next)
      if (stays || grown || patch.length >= (box ? 2 * CRUMB : CRUMB)) continue
      // what lies round it, by its cells' sides
      const rim = [0, 0, 0, 0, 0, 0]
      for (const i of patch) for (const j of near(i)) if (kind[j] !== k) rim[kind[j]]++
      const land = [GRASS, STONE, TRAIL].reduce((p, q) => rim[q] > rim[p] ? q : p), islet = !rim[land] && !rim[OTHER] && !rim[0]
      if (!islet && (crag || !rim[land])) continue
      for (const i of patch) lay(i, islet ? WATER : land)
      went++
    }
  }
}

// Small things on bare ground, which the generator leaves bare: on scorched
// land dead wood in stands, bones, a fire scar here and there; on stone loose
// rocks in patches, tufts of dry grass between them, a dead tree now and then.
// The entrance is not dressed so, and the hollow the place lies in is left as it
// was built.
const HOLLOW_OF_PLACE = 18
function scatter({ b, plan, may, seed, depth }) {
  const { world } = plan.data
  const clumpAt = (x, y) => noise2(seed + 61, x + 5000, y + 5000, { freq: 1 / 9, octaves: 2 })
  for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    if (b.prop[y][x] >= 0 || !b.walkG[y][x] || depth(x, y) < plan.T.mouth.length) continue
    const X = x + world.X, Y = y + world.Y, { kind, toPlace } = plan.at(X, Y)
    if (!may(x, y) || toPlace < HOLLOW_OF_PLACE || (kind !== 'scorched' && kind !== 'stone')) continue
    const u = hash(seed, X, Y, 91), clump = clumpAt(x, y), floor = groundAt(b, x, y).startsWith('ow_mtn_ground')
    const pick = (a, salt) => a[hashInt(seed, X, Y, salt) % a.length], lay = (skin, walkable = true) => b.p(x, y, skin, { walkable })
    if (kind === 'scorched') {
      if (clump > 0.56 && u < 0.24) lay(pick(KITS.DEAD, 92), false)
      else if (u > 0.988) lay('ow_deco_firepit')
      else if (u > 0.976) lay(pick(BONES, 93))
      else if (u > 0.93) lay(pick(MTN.rock, 92))
    } else if (floor) {
      if (clump > 0.6 && u < 0.3) lay(pick(MTN.rock, 92))
      else if (clump < 0.4 && u < 0.1) lay(pick(DRY, 96))
      else if (u > 0.985) lay(pick(KITS.DEAD, 97), false)
    }
  }
}

// Noise asked on axes turned by 34 degrees: its own grid, which shows as edges
// that run on straight, then lies askew to the tiles.
export const turned = (seed, x, y, freq, octaves = 2) => noise2(seed, 0.83 * x - 0.56 * y + 5000, 0.56 * x + 0.83 * y + 5000, { freq, octaves })

// The generator lays a bog in earth and grass, and the same earth is a trail's.
// What of it is no trail is peat (kaleva-tones.js). Its edge against the grass is
// drawn anew, up to EDGE tiles in or out of where it was: the generator's runs
// straight for a dozen tiles here and there. No crumb of either is left (noCrumbs).
const EDGE = 5
function layPeat(ctx) {
  const { b, plan, may, seed, trail, depth } = ctx, { w, h } = b
  const GRASS = 1, EARTH = 2, was = new Uint8Array(w * h), bog = []
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (depth(x, y) < plan.T.mouth.length || !may(x, y)) continue
    const g = groundAt(b, x, y), i = y * w + x
    if (g.startsWith('ow_grass')) was[i] = GRASS
    else if (g.startsWith('ow_dirt') && !trail(x, y)) { was[i] = EARTH; if (plan.at(...plan.tileOf(x, y)).kind === 'bog') bog.push(i) }
  }
  if (!bog.length) return
  // every patch of earth that lies in a bog, whole
  const peat = new Uint8Array(w * h), near = i => [i - 1, i + 1, i - w, i + w], all = [...bog]
  for (const i of bog) peat[i] = 1
  for (const i of all) for (const j of near(i)) if (was[j] === EARTH && !peat[j]) { peat[j] = 1; all.push(j) }
  // how far each tile near the edge lies from it, in steps: 1 the first inside, 0 the first outside, then -1, -2
  const from = new Int8Array(w * h).fill(-99)
  const inner = all.filter(i => near(i).some(j => was[j] === GRASS)), outer = [...new Set(inner.flatMap(near).filter(j => was[j] === GRASS))]
  const walk = (ring, start, step, on) => {
    for (const i of ring) from[i] = start
    for (let k = 1; k <= EDGE; k++) { ring = [...new Set(ring.flatMap(near).filter(j => on(j) && from[j] === -99))]; for (const j of ring) from[j] = start + k * step }
  }
  walk(inner, 1, 1, j => peat[j])
  walk(outer, 0, -1, j => was[j] === GRASS)
  const now = peat.slice()
  for (let i = 0; i < w * h; i++) {
    if (from[i] === -99) continue
    const x = i % w, y = (i - x) / w
    now[i] = from[i] - 0.5 + 9 * (turned(seed + 71, x, y, 1 / 7) - 0.5) + 3 * (turned(seed + 72, x, y, 1 / 3) - 0.5) > 0 ? 1 : 0
  }
  for (const side of [1, 0]) {
    const seen = new Uint8Array(w * h)
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || from[s] === -99 || now[s] !== side) continue
      const patch = [s]
      seen[s] = 1
      for (const i of patch) for (const j of near(i)) if ((peat[j] || was[j] === GRASS) && !seen[j] && now[j] === side) { seen[j] = 1; patch.push(j) }
      if (patch.length < CRUMB && patch.every(i => from[i] !== -99)) for (const i of patch) now[i] = 1 - side
    }
  }
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w
    if (now[i] && !peat[i]) b.g(x, y, dirtSkin(seed, x, y))
    else if (peat[i] && !now[i]) b.g(x, y, grassSkin(seed, x, y))
    if (now[i]) setKind(b, x, y, PEAT)
  }
}
