// The way into the endless wood by its door: a thicket in the first piece west of the
// home village, with a notch in its south side between two lamps, where stones lead up
// to it. Whoever cuts into it, there or anywhere else, never comes through it: he is in
// the endless wood from the first tree on, and sees nothing of it (crossing.js). To the
// rest of the game it is a cove that is all trees (cove.js `solid`). (Set into the
// finished piece: plot.js.)
import { plotFor, frayOf, plant, put, mendBeside } from './plot.js'
import { sideOf, footOf, inSight, isBehind, comesTo, joined, putBush, EDGES } from './cove.js'
import { hatchetAt } from './things.js'
import { LAMP_POST } from './lamps.js'
import { PIECE, FRAME } from '../wilds/layout.js'

const AT = [-1, 0]       // the piece it stands in
export const hasMouth = (wx, wy) => wx === AT[0] && wy === AT[1]
// The world cell one comes to it by, { X, Y }: `pieceAt(wx, wy)` gives the world's pieces.
// Null in a world that has no room for it.
export function mouthFoot(pieceAt) {
  const { cove } = pieceAt(...AT)
  if (!cove) return null
  const { x, y } = footOf(cove)
  return { X: AT[0] * PIECE + x, Y: AT[1] * PIECE + y }
}

const STONE = 'ow_cobble_green'
const SIGN = { title: 'Metsänpeitto', lines: ['Bring an axe. Nobody walks in here but where he cuts.', 'Go as far as you like: it has no other side.', 'The way out is never far behind you.'] }

// Half its width and height. As he cuts into it all that he sees of the country outside must
// be on his side of it, for in there the far side is gone (cove.js isBehind). That is so on the
// widest phone, wherever he cuts, from the first of these on. The others are for a piece with
// no good room for it: it is so from between the lamps, and where it is not bushes stand.
const SIZES = [[13, 8], [11, 7], [9, 6]]
// What the piece holds takes some of it away. A cell of its very middle weighs 1 + MIDDLE times one
// of its rim: a way through there parts it, and one sees far through it. DEAR is what that costs a
// spot, in cells farther off; and with less than FEW of it gone a size is as good as whole.
const MIDDLE = 12, DEAR = 3, FEW = 0.1
const CORE = { side: 4, up: 6 }   // the wood before the lamps, which it cannot do without

// Its cells about its middle, by what they are: the trees, `core` and `loose`; the notch, with
// the stones up to it; the lamps and the sign beside those; and where a hatchet lies.
function shapeOf([outer, high]) {
  const at = high, stones = [[0, at], [0, at + 1], [0, at + 2]], lamps = [[-1, at], [1, at]], sign = [1, at + 2], axe = [-1, at + 2]
  const notch = new Set([...stones, ...lamps].map(String)), trees = []
  for (let dy = -high; dy <= high; dy++) for (let dx = -outer; dx <= outer; dx++) if (sideOf({ outer, high, solid: true, held: notch }, dx, dy) === 'ring') trees.push([dx, dy])
  const isCore = ([dx, dy]) => Math.abs(dx) <= CORE.side && dy > at - CORE.up
  const core = trees.filter(isCore), loose = trees.filter(c => !isCore(c))
  const weighs = ([dx, dy]) => 1 + MIDDLE * Math.max(0, 1 - Math.hypot(dx / outer, dy / high))
  const weights = loose.map(weighs), whole = trees.reduce((sum, c) => sum + weighs(c), 0)
  // (the cell he comes up from was open before, and is let be)
  return { weights, whole, outer, high, stones, lamps, sign, axe, notch, trees, core, loose, solid: [...core, ...lamps, sign], opened: [...stones, axe], foot: [0, at + 3] }
}
const SHAPES = SIZES.map(shapeOf)

// The largest that has good room in the piece, or the one that loses least of itself.
function plotOf(piece) {
  let best = null
  for (const shape of SHAPES) {
    const lost = (x, y, isFree) => shape.loose.reduce((sum, [dx, dy], i) => isFree(x + dx, y + dy) ? sum : sum + shape.weights[i], 0)
    const plot = plotFor(piece, shape, { rocks: true, price: (...at) => DEAR * lost(...at) }), share = plot && lost(plot.x, plot.y, plot.isFree) / shape.whole
    if (plot && !(best?.share <= share)) best = { shape, plot, share }
    if (best?.share <= FEW) break
  }
  return best
}

// Sets the thicket into the piece, and a hatchet beside its stones for whoever has nothing
// to cut with. Returns it, now the piece's `cove`, { x, y, outer, high, held, solid, lamps,
// foot, label }, or null if there was no room for it.
export function openMouth(piece, seed) {
  const best = plotOf(piece)
  if (!best) return null
  const { cells } = piece, { shape: { outer, high, stones, lamps, sign, axe, notch, trees, core, foot }, plot: { x, y, isFree, pockets } } = best, on = ([dx, dy]) => [x + dx, y + dy]
  const shut = new Set(pockets.map(String)), whole = joined(new Set(trees.filter(c => isFree(...on(c)) || shut.has(String(c))).map(String)), core[Math.floor(core.length / 2)])
  const own = trees.filter(c => whole.has(String(c))), held = new Set([...notch, ...trees.map(String).filter(key => !whole.has(key))])
  const thicket = { x, y, outer, high, held, solid: true, lamps, foot, label: `wood:${piece.key}` }
  const bushy = new Set(bushesOf(piece, thicket, own).map(String))
  plant(cells, own.filter(c => !bushy.has(String(c))), x, y, seed)
  for (const c of own) if (bushy.has(String(c))) putBush(cells, ...on(c), seed)
  for (const c of stones) put(cells, ...on(c), null, true, STONE)
  put(cells, ...on(axe), null, true)
  for (const c of lamps) put(cells, ...on(c), LAMP_POST)
  put(cells, ...on(sign), 'ow_sign')
  // (no tree of it on the piece's own frame, which its neighbours know)
  const inside = (cx, cy) => Math.min(cx, cy, PIECE - 1 - cx, PIECE - 1 - cy) > FRAME && isFree(cx, cy)
  const fray = frayOf(piece, own.map(on), [...stones, ...lamps, sign, axe, foot].map(on), inside, seed)
  plant(cells, fray, 0, 0, seed)
  mendBeside(cells, [...own, ...stones, ...lamps, sign, axe], x, y)
  mendBeside(cells, fray, 0, 0)
  piece.signs.push({ x: x + sign[0], y: y + sign[1], title: SIGN.title, lines: [...SIGN.lines] })
  piece.spawns.push(hatchetAt(...on(axe)))
  return piece.cove = thicket
}

// Those of its cells `own` that are to be bushes, which no axe fells: one could cut in there
// from a way that runs through it, say, and saw the country on its far side.
function bushesOf(piece, thicket, own) {
  const { x, y, outer, high } = thicket, comes = comesTo(piece), isOut = (dx, dy) => sideOf(thicket, dx, dy) === 'out', open = []
  for (let dy = -high - 9; dy <= high + 9; dy++) for (let dx = -outer - 17; dx <= outer + 17; dx++) if (isOut(dx, dy)) open.push([dx, dy])
  return own.filter(([dx, dy]) => EDGES.some(([ex, ey]) => isOut(dx + ex, dy + ey) && comes(x + dx + ex, y + dy + ey))
    && open.some(([cx, cy]) => inSight(cx - dx, cy - dy) && isBehind(dx, dy, cx, cy)))
}
