// What lies behind the cove's gap, and behind its trees (cove.js), and how he
// gets there without seeing it. The first door of either land is a copy of the
// world outside as it looks from the cell he crosses at, laid where that cell
// lies: only what is off his screen is another land already. And ground of the
// outside, copied, leads to that very ground (land.js leadsTo), so he comes out as
// he went in.
//
//   by the gap      the near side of the C and what one sees of the world beyond
//                   its gap, with a wood round it; the C's back is gone, and
//                   there the plain begins. Every later door is such a copy too.
//   by the trees    the ring, and the world outside on his side of it. The meadow
//                   is a wood like all the rest. He gets out again where he hacked
//                   in; elsewhere the edge of the ring stands, and round the copied
//                   outside a hedge. Every later door is such a copy too, with a
//                   trail through the trees to the hole he cut.
import { landSteps, runThrough, REACH } from './land.js'
import { plains } from './plains.js'
import { woods } from './woods.js'
import { sideOf, gateOf, GAP, APRON } from './cove.js'
import { BOX, REACH as READS } from '../scenery/place.js'
import { hash } from '../wilds/rand.js'
import { isWalkable } from '../systems/entities.js'

// A wood stands round the copied outside, this deep, so that it is trees one sees
// from the plain and not the world one left. Its rim is ragged, with gaps past
// RAGGED (1 is the rim itself), but it is shut everywhere, SHUT trees deep at least.
// No axe fells them or the ring's (`keeps`), or he would step out of the plain where
// nothing round him is what lies out there.
const HIDE = { w: 8, h: 4 }, RAGGED = 0.75, SHUT = 2
// Whoever comes back over the plain has to know the gap when he sees it, and the lane to it
// is narrow: so on that side the wood is open like a bay, this many cells deep and to either
// side of its middle row. (None of that is on the screen of one who crosses.)
const BEND = { deep: 7, half: 6 }
// How far past half his screen the outside is copied: a cell, for he crosses
// anywhere on one, and as far as the pictures of what stands there reach in from,
// with all that they are drawn by (scenery/place.js).
const PAST = { side: 1 + BOX.side + READS, up: 1 + BOX.down + READS, down: 1 + BOX.up + READS }
// The cosine, at the middle of the C, of the angle past which the outside is on its far side from him.
const FAR_SIDE = -0.3
// Out of the wood he gets where he hacked in, or this near it; elsewhere the edge of the
// ring stands. So all that one sees as one comes out is copied: ASIDE cells more to every side.
const BREACH = 1, ASIDE = 5
const TOP = /_top$/, TRUNK = /_trunk$/
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]]

// The cell of the outside as a door's (land.js), or null where there is none; nor is
// there one of half a tall tree whose other half `has(dy)` says is not copied.
function copyOf(map, x, y, has) {
  const cell = map[y]?.[x]
  if (!cell || (TOP.test(cell.overlay) && TRUNK.test(map[y + 1]?.[x]?.overlay) && !has(1)) || (TRUNK.test(cell.overlay) && !has(-1))) return null
  return { cell }
}
const boxOf = cells => ({ x0: Math.min(...cells.map(c => c.dx)), y0: Math.min(...cells.map(c => c.dy)), x1: Math.max(...cells.map(c => c.dx)), y1: Math.max(...cells.map(c => c.dy)) })

// The door by the gap, about its gate (cove.js gateOf); `view`: half his screen, in
// whole cells; (X0, Y0): the world cell of map cell (0, 0).
function gapForm(cove, map, view, { X0, Y0, seed }) {
  const { x, y, inner, high } = cove, gate = gateOf(cove).x - x, cells = []
  // the outside that is on screen while he crosses, by the gate or off either side of the ground before the gap
  const east = gate + 1 + view.w + PAST.side, north = -view.h - GAP - 1 - PAST.up, south = view.h + GAP + 1 + PAST.down
  const cx = east / 2, cy = (north + south) / 2, a = cx + HIDE.w, b = south - cy + HIDE.h
  // to the west all that anything reaches into the picture from, but no more than to the middle of the C
  const west = Math.max(1 - inner, gate + 1 - view.w - BOX.side - READS), from = west - BEND.deep
  const isOut = (dx, dy) => sideOf(cove, dx, dy) === 'out' && dx <= east && dy >= north && dy <= south
  const isCopied = (dx, dy) => dx >= west && (sideOf(cove, dx, dy) !== 'out' || isOut(dx, dy))
  // (before that the wood opens to the plain, wider and wider, between two arms as long as the C is high; its
  // floor is the door's own, so whoever leapt into the meadow is on his way home there)
  const isBend = (dx, dy) => dx >= from && dx < west && Math.abs(dy) <= Math.min(GAP + west - dx, BEND.half)
  const isWood = (dx, dy) => dx >= from && (dx < west && Math.abs(dy) <= high
    || dx >= west - SHUT && dx <= east + SHUT && dy >= north - SHUT && dy <= south + SHUT
    || Math.abs((dx - cx) / a) ** 3 + Math.abs((dy - cy) / b) ** 3 <= 1 - (1 - RAGGED) * hash(seed, dx, dy, 8701))
  for (let dy = Math.floor(cy - b); dy <= Math.ceil(cy + b); dy++) for (let dx = from; dx <= Math.ceil(cx + a); dx++) {
    const copy = isCopied(dx, dy) && copyOf(map, x + dx, y + dy, up => isCopied(dx, dy + up))
    if (copy) cells.push({ dx: dx - gate, dy, ...copy, ...(isOut(dx, dy) ? { out: true } : { keeps: true }) })
    else if (isBend(dx, dy)) cells.push({ dx: dx - gate, dy, skin: null, overlay: null, walk: true })
    else if (isWood(dx, dy))
      cells.push({ dx: dx - gate, dy, skin: null, overlay: woods.grow(seed, X0 + x + dx, Y0 + y + dy, true).overlay, walk: false, keeps: true })
  }
  // (one comes to it from the west, by the bend of the C, and goes straight on out by the gap)
  return { cells, box: boxOf(cells), approach: { dx: from - 1 - gate, dy: 0, steps: gate - from + 2 }, home: { X: X0 + x + gate, Y: Y0 + y } }
}

// The door where he hacked in, about that cell, `at`; and, as `later`, the same with
// a trail to it from the wood, for when the way home is laid anew.
function ringForm(cove, map, view, at, { X0, Y0, seed }) {
  const cells = new Map(), fx = at.x - cove.x, fy = at.y - cove.y, w = view.w + PAST.side + ASIDE, north = -view.h - PAST.up - ASIDE, south = view.h + PAST.down + ASIDE
  const side = (dx, dy) => sideOf(cove, fx + dx, fy + dy), put = c => cells.set(`${c.dx},${c.dy}`, c)
  // (what lies past the far side of the C is none of it, or he could hack his way through)
  const near = (cx, cy) => cx * fx + cy * fy > FAR_SIDE * Math.hypot(cx, cy) * Math.hypot(fx, fy)
  const isCopied = (dx, dy) => dx >= -w && dx <= w && dy >= north && dy <= south && side(dx, dy) !== 'in' && (side(dx, dy) !== 'out' || near(fx + dx, fy + dy))
  // (where he hacked in right beside the gap he may come out across its floor; from farther off it is no way for him)
  const besideGap = cove.outer + APRON + 1 - fx <= ASIDE && GAP + 1 + Math.abs(fy) <= ASIDE
  const opens = { out: true, gap: !besideGap && [-1, 1].some(s => isCopied(cove.outer + 1 - fx, s * (GAP + 1) - fy)) }
  const isEdge = (dx, dy) => side(dx, dy) === 'ring' && Math.max(Math.abs(dx), Math.abs(dy)) > BREACH && BESIDE.some(([ex, ey]) => opens[side(dx + ex, dy + ey)] && isCopied(dx + ex, dy + ey))
  for (let dy = north; dy <= south; dy++) for (let dx = -w; dx <= w; dx++) {
    const copy = isCopied(dx, dy) && copyOf(map, at.x + dx, at.y + dy, up => isCopied(dx, dy + up))
    if (copy) put({ dx, dy, ...copy, ...(side(dx, dy) === 'out' ? { out: true } : { keeps: isEdge(dx, dy) || (TRUNK.test(copy.cell.overlay) && isEdge(dx, dy - 1)) }) })
  }
  // A hedge which no axe fells, SHUT trees deep round the outside that is copied, and a tree deep
  // before the gap if that leads there: he would come out where nothing round him is what lies out there.
  const hedge = (dx, dy) => { if (!cells.has(`${dx},${dy}`)) put({ dx, dy, skin: null, overlay: woods.grow(seed, X0 + at.x + dx, Y0 + at.y + dy, true).overlay, walk: false, keeps: true }) }
  for (const { dx, dy, out } of [...cells.values()]) {
    const deep = out ? SHUT : opens.gap && side(dx, dy) === 'gap' ? 1 : 0
    for (let ey = -deep; ey <= deep; ey++) for (let ex = -deep; ex <= deep; ex++) hedge(dx + ex, dy + ey)
  }
  const form = { cells: [...cells.values()], box: boxOf([...cells.values()]), home: { X: X0 + at.x, Y: Y0 + at.y } }
  return { ...form, later: withTrail(form, cells, { passable: (dx, dy) => side(dx, dy) !== 'gap' || !opens.gap, cut: (dx, dy) => woods.cut(seed, X0 + at.x + dx, Y0 + at.y + dy) }) }
}

// The cells from (0, 0) to the first that is the `end`, neither counted among the ones
// between, over what `may` be gone by; or null.
function shortest(may, end) {
  const came = new Map([['0,0', null]]), queue = [{ dx: 0, dy: 0 }]
  for (const c of queue) for (const [ex, ey] of BESIDE) {
    const n = { dx: c.dx + ex, dy: c.dy + ey }, key = `${n.dx},${n.dy}`
    if (came.has(key)) continue
    came.set(key, c)
    if (end(n)) { const path = [n]; for (let at = c; came.get(`${at.dx},${at.dy}`); at = came.get(`${at.dx},${at.dy}`)) path.push(at); return path.reverse() }
    if (may(n)) queue.push(n)
  }
  return null
}

// The door `form` (its `cells` by "dx,dy") with a trail cut through the trees of the ring
// to where he hacked in, from the first cell past the form (land.js: `approach`), and on to open
// ground outside. Null if there is none, for one who came in by a leap where nobody could walk.
function withTrail({ box, home }, cells, { passable, cut }) {
  const at = ({ dx, dy }) => cells.get(`${dx},${dy}`), isOpen = c => !!c?.cell && isWalkable(c.cell.tile, c.cell)
  const past = ({ dx, dy }) => dx < box.x0 || dx > box.x1 || dy < box.y0 || dy > box.y1
  const inward = shortest(c => !at(c)?.out && !at(c)?.keeps && passable(c.dx, c.dy), past)
  const outward = shortest(c => !!at(c) && !at(c).out && !past(c), c => at(c)?.out && isOpen(at(c)))
  if (!inward || !outward) return null
  const start = inward.at(-1), way = [...inward.slice(0, -1).reverse(), { dx: 0, dy: 0 }, ...outward], all = new Map(cells)
  for (const c of way) {
    const was = at(c)
    if (isOpen(was)) continue
    all.set(`${c.dx},${c.dy}`, { ...c, ...cut(c.dx, c.dy) })
    // (half a tall tree is none: the other half is a small one)
    const other = TOP.test(was?.cell?.overlay) ? { dx: c.dx, dy: c.dy + 1 } : TRUNK.test(was?.cell?.overlay) ? { dx: c.dx, dy: c.dy - 1 } : null, half = other && all.get(`${other.dx},${other.dy}`)
    if (half?.cell && !isOpen(half)) all.set(`${other.dx},${other.dy}`, { ...other, skin: half.cell.skin, overlay: 'ow_tree_small', walk: false, keeps: half.keeps })
  }
  return { cells: [...all.values()], box, home, approach: { ...start, steps: way.length, way } }
}

// The land he is in once he has stepped onto cell `at` of the cove, `endless`
// as coveAt has it. `map`: the world outside, (X0, Y0) the world cell of its cell
// (0, 0); the land has the same world cells there. `view`: half his screen, in
// cells. `seed`: the land's own; `scenery`: the one the outside is drawn by.
export const landBehind = where => runThrough(stepsBehind(where))
// The same a step at a time (land.js landSteps).
export function* stepsBehind({ cove, endless, at, map, X0, Y0, view, seed, scenery }) {
  const start = { X: X0 + at.x, Y: Y0 + at.y }, from = { X0, Y0, seed }
  // (no more is copied than anybody sees)
  const seen = { w: Math.min(REACH, Math.ceil(view.w)), h: Math.min(REACH, Math.ceil(view.h)) }
  if (endless === 'woods') {
    const { later, ...form } = ringForm(cove, map, seen, at, from)
    return yield* landSteps(later ? { ...woods, door: later } : woods, seed, { door: { ...start, form }, start, scenery })
  }
  const form = gapForm(cove, map, seen, from)
  yield
  return yield* landSteps({ ...plains, door: form }, seed, { door: { ...form.home, form }, start, scenery })
}
