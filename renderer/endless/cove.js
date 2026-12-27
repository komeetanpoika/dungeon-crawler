// The cove: a wood bent round a meadow like the letter C, in a piece beside home,
// north-west of it if there is room for it there, with one gap, to the east. By the gap one walks into a plain without end. Whoever
// hacks at the trees instead never comes through them: he is in the endless
// wood. (Set into the finished piece: plot.js. What one crosses into, and how
// without seeing it: crossing.js.)
//
// Cells are told about its middle, (dx, dy), by the side they lie on:
//   in     the meadow in the C's bend
//   ring   the trees round it
//   gap    the way through them, GAP cells to either side of its middle row, and
//          the clear ground before it, as far as the gate (gateOf)
//   out    everything else
import { plotFor, plant, put, mendBeside } from './plot.js'
import { woods } from './woods.js'
import { PIECE } from '../wilds/layout.js'

// The pieces it may stand in. None of them is ever dealt anew, and the thicket's is
// not among them.
export const PLACES = [[-1, -1], [1, -1], [-1, 1], [1, 1]]

export const GAP = 1
// He crosses already this many cells before the ring: from there the back of the C
// is off the widest phone's screen, some 15 cells each way (crossing.js).
const APRON = 2
// Its outer and inner radius, the first that the piece has room for (one of the
// four always has: 2,000 worlds tried). No smaller, or the back of it comes into
// sight from the gap.
const SIZES = [[10, 6], [9, 5], [8, 5]]
const SIGN = { title: 'Lakeus', lines: ['By the gap: open ground, as far as you care to walk.', 'Your own track leads you home.', 'Leave your axe be. The trees do not let anyone through.'] }
const inside = (dx, dy, r) => dx * dx + dy * dy <= (r + 0.5) ** 2

export function sideOf({ outer, inner }, dx, dy) {
  if (inside(dx, dy, inner)) return 'in'
  if (dx > 0 && dx <= outer + APRON && Math.abs(dy) <= GAP) return 'gap'
  return inside(dx, dy, outer) ? 'ring' : 'out'
}

// The cells of a cove of this size, by side; a path through its gap to the foot of
// it, and a sign beside that.
function cellsOf([outer, inner]) {
  const by = { in: [], ring: [], gap: [], out: [] }, path = []
  for (let dy = -outer; dy <= outer; dy++) for (let dx = -outer; dx <= outer + APRON; dx++) by[sideOf({ outer, inner }, dx, dy)].push([dx, dy])
  for (let dx = inner + 1; dx <= outer + APRON; dx++) path.push([dx, 0])
  return { ...by, path, sign: [outer + APRON, -GAP - 1], foot: [outer + APRON + 1, 0] }
}
const shapeOf = c => ({ solid: [...c.ring, c.sign], opened: [...c.in, ...c.gap], foot: c.foot })

// Its gate: the gap's outermost cell; and its foot, the first cell outside it.
export const gateOf = ({ x, y, outer }) => ({ x: x + outer + APRON, y })
export const footOf = cove => ({ x: gateOf(cove).x + 1, y: cove.y })
// The same in the world, { X, Y }: `pieceAt(wx, wy)` gives its pieces.
export function coveFoot(pieceAt) {
  const [wx, wy] = PLACES.find(([x, y]) => pieceAt(x, y).cove), { x, y } = footOf(pieceAt(wx, wy).cove)
  return { X: wx * PIECE + x, Y: wy * PIECE + y }
}

const roomFor = (piece, c) => plotFor(piece, shapeOf(c), { rocks: true })

// Sets the cove into the piece (`piece.cove`): { x, y, outer, inner, label },
// or null if there was no room for it.
export function openCove(piece, seed) {
  for (const size of SIZES) {
    const c = cellsOf(size), shape = shapeOf(c), at = roomFor(piece, c)
    if (!at) continue
    const { cells } = piece, { x, y } = at, X0 = piece.wx * PIECE, Y0 = piece.wy * PIECE
    plant(cells, c.ring, x, y, seed)
    for (const [dx, dy] of shape.opened) put(cells, x + dx, y + dy, null, true, woods.grass(seed, X0 + x + dx, Y0 + y + dy))
    for (const [dx, dy] of c.path) put(cells, x + dx, y + dy, null, true, woods.trodden(seed, X0 + x + dx, Y0 + y + dy))
    put(cells, x + c.sign[0], y + c.sign[1], 'ow_sign')
    mendBeside(cells, [...shape.solid, ...shape.opened], x, y)
    piece.signs.push({ x: x + c.sign[0], y: y + c.sign[1], title: SIGN.title, lines: [...SIGN.lines] })
    return piece.cove = { x, y, outer: size[0], inner: size[1], label: `cove:${piece.key}` }
  }
  return null
}

// The piece the world has its cove in, by key: the first of PLACES that has room for
// it and is no tale's own (`taken(key)`: what is told there must not be walked away
// from by a step into the gap), or else the first with room. `piece`: one of them,
// just made; `make(wx, wy)` makes the others.
export const isPlace = ({ wx, wy }) => PLACES.some(([x, y]) => x === wx && y === wy)
export function placeOfCove(piece, make, taken) {
  const free = PLACES.filter(at => !taken(at.join())), shapes = SIZES.map(cellsOf)
  const hasRoom = ([wx, wy]) => { const p = wx === piece.wx && wy === piece.wy ? piece : make(wx, wy); return shapes.some(c => roomFor(p, c)) }
  return [...free, ...PLACES.filter(at => !free.includes(at))].find(hasRoom)?.join() ?? null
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

// Where someone wakes whose last place, (x, y), is ground the cove stands on
// (an old save; or one made inside, which keeps the cell he crossed at): at the
// foot of the gap, or for a place among the trees the nearest open cell outside
// them. Null if it is none of the cove's.
export function landing(cove, x, y, open) {
  const dx = x - cove.x, dy = y - cove.y, side = sideOf(cove, dx, dy)
  if (side === 'out') return null
  if (side === 'ring') for (let r = cove.outer; r <= cove.outer + 3; r++) {
    const d = Math.hypot(dx, dy), at = { x: cove.x + Math.round(dx / d * r), y: cove.y + Math.round(dy / d * r) }
    if (sideOf(cove, at.x - cove.x, at.y - cove.y) === 'out' && open(at.x, at.y)) return at
  }
  return footOf(cove)
}
