// The cove: a wide wood bent round a small meadow like the letter C, in a piece beside
// home (north-west of it if there is good room there), with one gap, to the east. By the
// gap one walks into a plain without end. Whoever hacks at the trees instead never comes
// through them: he is in the endless wood. (Set into the finished piece: plot.js. What
// one crosses into, and how without seeing it: crossing.js.)
//
// Cells are told about its middle, (dx, dy), by the side they lie on:
//   in     the meadow in the C's bend
//   ring   the trees round it
//   gap    the way through them, GAP cells to either side of its middle row, and
//          the clear ground before it, as far as the gate (gateOf)
//   out    everything else
// The thicket (mouth.js) is a wood of the same kind, `solid`: all of it is ring. It has no
// meadow and no gap, and is met with on a map as a cove is.
import { plotFor, frayOf, plant, put, mendBeside } from './plot.js'
import { woods } from './woods.js'
import { PIECE } from '../wilds/layout.js'
import { hashInt } from '../wilds/rand.js'
import { TILE } from '../systems/entities.js'
import { resolveHarvest } from '../systems/lumber.js'

// The pieces it may stand in, the first the likeliest: all beside home but the thicket's.
// None of them is ever dealt anew.
export const PLACES = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [1, 0]]

export const GAP = 1
// He crosses already this many cells before the ring: from there the back of the C
// is off the widest phone's screen, some 16 cells each way (crossing.js).
export const APRON = 2
const MEADOW = 2         // the meadow's radius (and it lacks its northernmost row)
// To whoever hacks at the trees the meadow is a wood from the first tree on (crossing.js),
// and he must not see it turn into one. On the widest phones, 1,000 by 448 CSS px, he sees
// nothing of it, wherever on his own cell he stands, from this many cells to either side,
// or below it; or above it, where the crowns of the trees that stand there now reach up
// towards him. So deep is the ring.
const SEEN = { side: 17, below: 8, above: 9 }
export const inSight = (ex, ey) => Math.abs(ex) < SEEN.side && -ey < SEEN.below && ey < SEEN.above   // a cell so far from him
// The cosine, at the middle of a wood, of the angle past which the outside is on its far side
// from him: he is shown none of that once he is in it, or he could hack his way through.
const FAR_SIDE = -0.3
export const isBehind = (dx, dy, cx, cy) => cx * dx + cy * dy < FAR_SIDE * Math.hypot(cx, cy) * Math.hypot(dx, dy)
// There are ways, water and things about a home. What the piece holds in the ring is let
// be (`held`) and is none of it, but there is none within CORE cells of the meadow or
// BESIDE_GAP of the gap. And wherever one could come so near by it that one saw the meadow,
// the wood's edge is bushes, and no axe fells those.
const CORE = 4, BESIDE_GAP = 2, BUSH_PRICE = 4
const BUSHES = ['ow_bush_round', 'ow_bush_0', 'ow_bush_round', 'ow_bush_1']
export const putBush = (cells, x, y, seed) => put(cells, x, y, BUSHES[hashInt(seed, x, y, 8302) % BUSHES.length])
// How deep the ring is; and how deep where there is no room for that in any piece: with
// bushes all along its sides then.
const DEPTHS = [{ side: SEEN.side, up: SEEN.below }, { side: 11, up: 6 }]
const FEW = 12           // with no more bushes than this a place is as good as any
const EDGE = 2           // how near its piece's edge it comes
const SIGN = { title: 'Lakeus', lines: ['By the gap: open ground, as far as you care to walk.', 'Your own track leads you home.', 'Leave your axe be. The trees do not let anyone through.'] }

export const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// Whether (dx, dy) is within `side` and `up` cells of the meadow.
const within = (dx, dy, side, up) => Math.max(0, Math.abs(dx) - side) ** 2 + Math.max(0, Math.abs(dy) - up) ** 2 <= (MEADOW + 0.5) ** 2
// Whether (dx, dy) is in an oval of these half-extents, a little squarer than a round one.
const POWER = 2.4
const inOval = ({ outer, high }, dx, dy) => (Math.abs(dx) / (outer + 0.4)) ** POWER + (Math.abs(dy) / (high + 0.4)) ** POWER <= 1
export function sideOf({ outer, high, held, solid }, dx, dy) {
  if (solid) return inOval({ outer, high }, dx, dy) && !held?.has(`${dx},${dy}`) ? 'ring' : 'out'
  if (dy > -MEADOW && within(dx, dy, 0, 0)) return 'in'
  if (dx > 0 && dx <= outer + APRON && Math.abs(dy) <= GAP) return 'gap'
  return within(dx, dy, outer - MEADOW, high - MEADOW) && !held?.has(`${dx},${dy}`) ? 'ring' : 'out'
}

// The cells of a cove with a ring this deep, by side, with nothing held: `core` those of
// the ring it cannot do without, `loose` the others; a path through its gap to the foot of
// it, and a sign beside that; and those of the ring one sees the meadow from.
function shapeOf({ side, up }) {
  const outer = MEADOW + side, high = MEADOW + up, by = { in: [], ring: [], gap: [], out: [] }, path = []
  for (let dy = -high; dy <= high; dy++) for (let dx = -outer; dx <= outer + APRON; dx++) by[sideOf({ outer, high }, dx, dy)].push([dx, dy])
  for (let dx = MEADOW + 1; dx <= outer + APRON; dx++) path.push([dx, 0])
  const isCore = ([dx, dy]) => within(dx, dy, CORE, CORE) || (dx > 0 && Math.abs(dy) <= GAP + BESIDE_GAP)
  const core = by.ring.filter(isCore), loose = by.ring.filter(c => !isCore(c)), sign = [outer + APRON, -GAP - 1]
  const sees = by.ring.filter(([dx, dy]) => by.in.some(([mx, my]) => Math.abs(mx - dx) < SEEN.side && dy - my < SEEN.below && my - dy < SEEN.above))
  // (and what lies beside those, whence one could come to them: { at, ring, by: which of them })
  const from = new Map()
  for (const c of sees) for (const [ex, ey] of EDGES) {
    const at = [c[0] + ex, c[1] + ey], side = sideOf({ outer, high }, ...at), key = String(at)
    if (side === 'ring' || side === 'out') from.set(key, { at, ring: side === 'ring', by: [...from.get(key)?.by ?? [], c] })
  }
  return { ...by, outer, high, core, loose, path, sign, solid: [...core, sign], opened: [...by.in, ...by.gap], foot: [outer + APRON + 1, 0], from: [...from.values()] }
}
const SHAPES = DEPTHS.map(shapeOf)

// Its gate: the gap's outermost cell; and its foot, the first cell outside it (the thicket's
// is where one comes to its lamps from).
export const gateOf = ({ x, y, outer }) => ({ x: x + outer + APRON, y })
export const footOf = cove => cove.solid ? { x: cove.x + cove.foot[0], y: cove.y + cove.foot[1] } : { x: gateOf(cove).x + 1, y: cove.y }
// The same in the world, { X, Y }: `pieceAt(wx, wy)` gives its pieces.
export function coveFoot(pieceAt) {
  const [wx, wy] = PLACES.find(([x, y]) => pieceAt(x, y).cove), { x, y } = footOf(pieceAt(wx, wy).cove)
  return { X: wx * PIECE + x, Y: wy * PIECE + y }
}

// Whether one can come to a cell of the piece, on foot or with an axe or a pick.
export const comesTo = ({ cells }) => {
  const known = new Int8Array(PIECE * PIECE).fill(-1)
  return (x, y) => { const i = y * PIECE + x; return !!(known[i] < 0 ? known[i] = cells[y][x].tile === TILE.FLOOR || resolveHarvest(cells, x, y) ? 1 : 0 : known[i]) }
}
// The cells of the ring that are to be bushes, for a cove at (x, y): those one sees the
// meadow from, beside ground that is not its own (`isOwn(dx, dy)`) and one can come to.
function bushesAt({ from }, x, y, isOwn, comes) {
  const out = new Set()
  for (const { at: [dx, dy], ring, by } of from) if (!(ring && isOwn(dx, dy)) && comes(x + dx, y + dy)) for (const c of by) if (isOwn(c[0], c[1])) out.add(c)
  return [...out]
}

// The best place in the piece for a cove of this shape (plot.js plotFor), or null.
function plotOf(piece, shape) {
  const comes = comesTo(piece), price = (x, y, isFree) => BUSH_PRICE * bushesAt(shape, x, y, (dx, dy) => isFree(x + dx, y + dy), comes).length
  return plotFor(piece, shape, { rocks: true, edge: EDGE, price })
}

// Of a ring of the cells `own` ("dx,dy") those that hang together: which have nothing but
// ring and meadow beside them, as far as these are joined, and all that lies next to those.
// Anywhere else (a strip that a way cuts off the wood, say) whoever hacked in would find
// the outside all round him in there, and be shut in. `from`: a cell of the wood they are to
// hang together with; `isMeadow(dx, dy)`: what else counts as wood, for it is one inside.
export function joined(own, from, isMeadow = () => false) {
  const isDeep = (dx, dy) => EDGES.every(([ex, ey]) => own.has(`${dx + ex},${dy + ey}`) || isMeadow(dx + ex, dy + ey))
  const deep = new Set([String(from)]), out = new Set()
  for (const key of deep) {
    const [dx, dy] = key.split(',').map(Number)
    for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) {
      const next = `${dx + ex},${dy + ey}`
      if (!own.has(next)) continue
      out.add(next)
      if (!ex !== !ey && isDeep(dx + ex, dy + ey)) deep.add(next)
    }
  }
  return out
}
const inMeadow = (dx, dy) => sideOf({ outer: 0, high: 0 }, dx, dy) === 'in'

// Sets the cove into the piece (`piece.cove`): { x, y, outer, inner, high, held, label },
// `outer` and `inner` the radius of the C and of its meadow along its middle row and `high`
// that of the C along its middle column; or null if there was no room for it.
export function openCove(piece, seed) {
  for (const shape of SHAPES) {
    const plot = plotOf(piece, shape)
    if (plot) return lay(piece, shape, plot, seed)
  }
  return null
}
function lay(piece, shape, { x, y, isFree, pockets }, seed) {
  const { cells } = piece, { outer, high, ring, core, loose, opened, path, sign, foot } = shape
  const X0 = piece.wx * PIECE, Y0 = piece.wy * PIECE, on = ([dx, dy]) => [x + dx, y + dy]
  // (a pocket among its trees that nobody could come to any more is trees as well)
  const shut = new Set(pockets.map(String)), could = ring.filter(c => isFree(...on(c)) || shut.has(String(c))), whole = joined(new Set(could.map(String)), [-MEADOW - 2, 0], inMeadow)
  const own = could.filter(c => whole.has(String(c)) || core.includes(c)), has = new Set(own.map(String)), held = new Set(loose.map(String).filter(key => !has.has(key)))
  const isOwn = (dx, dy) => has.has(`${dx},${dy}`), comes = comesTo(piece)
  // (and where the wood by the gap is too thin to go on into, nobody is let in)
  const isOut = (dx, dy) => sideOf({ outer, high, held }, dx, dy) === 'out'
  const thin = core.filter(([dx, dy]) => !whole.has(`${dx},${dy}`) && EDGES.some(([ex, ey]) => isOut(dx + ex, dy + ey) && comes(x + dx + ex, y + dy + ey)))
  const bushes = [...new Set([...bushesAt(shape, x, y, isOwn, comes), ...thin])], bushy = new Set(bushes)
  plant(cells, own.filter(c => !bushy.has(c)), x, y, seed)
  for (const [dx, dy] of bushes) putBush(cells, x + dx, y + dy, seed)
  for (const [dx, dy] of opened) put(cells, x + dx, y + dy, null, true, woods.grass(seed, X0 + x + dx, Y0 + y + dy))
  for (const [dx, dy] of path) put(cells, x + dx, y + dy, null, true, woods.trodden(seed, X0 + x + dx, Y0 + y + dy))
  put(cells, x + sign[0], y + sign[1], 'ow_sign')
  const fray = frayOf(piece, own.map(on), [...opened, sign, foot].map(on), isFree, seed)
  plant(cells, fray, 0, 0, seed)
  mendBeside(cells, [...own, sign, ...opened], x, y)
  mendBeside(cells, fray, 0, 0)
  piece.signs.push({ x: x + sign[0], y: y + sign[1], title: SIGN.title, lines: [...SIGN.lines] })
  return piece.cove = { x, y, outer, inner: MEADOW, high, held, label: `cove:${piece.key}` }
}

// The piece the world has its cove in, by key: the first of PLACES that has good room for
// it and is no tale's own (`taken(key)`: what is told there must not be walked away
// from by a step into the gap), or the best of them, or of all. `piece`: one of them,
// just made; `make(wx, wy)` makes the others.
export const isPlace = ({ wx, wy }) => PLACES.some(([x, y]) => x === wx && y === wy)
export function placeOfCove(piece, make, taken) {
  const free = PLACES.filter(at => !taken(at.join()))
  for (const places of [free, PLACES.filter(at => !free.includes(at))]) for (const shape of SHAPES) {
    let best = null
    for (const [wx, wy] of places) {
      const plot = plotOf(wx === piece.wx && wy === piece.wy ? piece : make(wx, wy), shape)
      if (plot && !(best?.price <= plot.price)) best = { key: `${wx},${wy}`, price: plot.price }
      if (best?.price <= FEW * BUSH_PRICE) break
    }
    if (best) return best.key
  }
  return null
}

// What stepping onto (x, y) leads into, for the coves on a map: { cove, side,
// endless: 'plains' | 'woods' }, or null.
export function coveAt(coves, x, y) {
  for (const cove of coves ?? []) {
    const dx = x - cove.x, dy = y - cove.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) > cove.outer + APRON) continue
    const side = sideOf(cove, dx, dy)
    if (side !== 'out') return { cove, side, endless: side === 'ring' ? 'woods' : 'plains' }
  }
  return null
}

// Whether any of its meadow is on the screen of one who stands at (x, y); `view`: half of it, in cells.
export const seesMeadow = (cove, x, y, { w, h }) => !cove.solid && Math.abs(x - cove.x) - cove.inner < w + 1 && Math.abs(y - cove.y) - cove.inner < h + 1

// Where someone wakes whose last place, (x, y), is ground the cove stands on
// (an old save; or one made inside, which keeps the cell he crossed at): for a place
// at the edge of the trees the open cell outside right beside it, whence he came, or
// else at the foot of the gap, or of the lamps. Null if it is none of the cove's.
export function landing(cove, x, y, open) {
  const side = sideOf(cove, x - cove.x, y - cove.y)
  if (side === 'out') return null
  const beside = side === 'ring' && EDGES.map(([ex, ey]) => ({ x: x + ex, y: y + ey })).find(at => sideOf(cove, at.x - cove.x, at.y - cove.y) === 'out' && open(at.x, at.y))
  return beside || footOf(cove)
}
