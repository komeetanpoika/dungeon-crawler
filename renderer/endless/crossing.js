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
//                   in; elsewhere the edge of the ring stands. Once the way home has
//                   been laid anew it ends between two lamps, as in the endless wood.
import { landSteps, runThrough, REACH } from './land.js'
import { plains } from './plains.js'
import { woods } from './woods.js'
import { sideOf, gateOf, GAP } from './cove.js'
import { BOX, REACH as READS } from '../scenery/place.js'
import { hash } from '../wilds/rand.js'

// A wood stands round the copied outside, this deep, so that it is trees one sees
// from the plain and not the world one left. Its rim is ragged, with gaps past
// RAGGED (1 is the rim itself), but it is shut everywhere, SHUT trees deep at least.
// No axe fells them or the ring's (`keeps`), or he would step out of the plain where
// nothing round him is what lies out there.
const HIDE = { w: 8, h: 4 }, RAGGED = 0.75, SHUT = 2
// How far past half his screen the outside is copied: a cell, for he crosses
// anywhere on one, and as far as the pictures of what stands there reach in from,
// with all that they are drawn by (scenery/place.js).
const PAST = { side: 1 + BOX.side + READS, up: 1 + BOX.down + READS, down: 1 + BOX.up + READS }
// The cosine, at the middle of the C, of the angle past which the outside is on its far side from him.
const FAR_SIDE = -0.3
// Out of the wood he gets where he hacked in, or this near it; elsewhere the edge of the
// ring stands. So all that one sees as one comes out is copied: ASIDE cells more to every
// side (where he hacked in beside the gap he may come out across its floor).
const BREACH = 1, ASIDE = 5
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]]

// The cell of the outside as a door's (land.js), or null where there is none; nor is
// there one of half a tall tree whose other half `has(dy)` says is not copied.
function copyOf(map, x, y, has) {
  const cell = map[y]?.[x]
  if (!cell || (/_top$/.test(cell.overlay) && map[y + 1]?.[x]?.overlay?.endsWith('_trunk') && !has(1)) || (/_trunk$/.test(cell.overlay) && !has(-1))) return null
  return { cell }
}
const boxOf = cells => ({ x0: Math.min(...cells.map(c => c.dx)), y0: Math.min(...cells.map(c => c.dy)), x1: Math.max(...cells.map(c => c.dx)), y1: Math.max(...cells.map(c => c.dy)) })

// The door by the gap, about its gate (cove.js gateOf); `view`: half his screen, in
// whole cells; (X0, Y0): the world cell of map cell (0, 0).
function gapForm(cove, map, view, { X0, Y0, seed }) {
  const { x, y, inner } = cove, gate = gateOf(cove).x - x, west = 1 - inner, cells = []
  // the outside that is on screen while he crosses, by the gate or off either side of the ground before the gap
  const east = gate + 1 + view.w + PAST.side, north = -view.h - GAP - 1 - PAST.up, south = view.h + GAP + 1 + PAST.down
  const cx = east / 2, cy = (north + south) / 2, a = cx + HIDE.w, b = south - cy + HIDE.h
  // (and no farther west than that; where it goes past the ends of the C the wood has a shoulder to
  // either side, SHUT deep, and between them the bend is open)
  const edge = Math.max(west, gate + 1 - view.w), from = Math.min(west, edge - SHUT)
  let brow = 0
  while (sideOf(cove, edge, brow) !== 'out') brow++
  const isOut = (dx, dy) => sideOf(cove, dx, dy) === 'out' && dx >= edge && dx <= east && dy >= north && dy <= south
  const isCopied = (dx, dy) => dx >= west && (sideOf(cove, dx, dy) !== 'out' || isOut(dx, dy))
  const isWood = (dx, dy) => (dx >= west || Math.abs(dy) > brow - SHUT) && dx <= east + SHUT && dy >= north - SHUT && dy <= south + SHUT
    || dx >= west && Math.abs((dx - cx) / a) ** 3 + Math.abs((dy - cy) / b) ** 3 <= 1 - (1 - RAGGED) * hash(seed, dx, dy, 8701)
  for (let dy = Math.floor(cy - b); dy <= Math.ceil(cy + b); dy++) for (let dx = from; dx <= Math.ceil(cx + a); dx++) {
    const copy = isCopied(dx, dy) && copyOf(map, x + dx, y + dy, up => isCopied(dx, dy + up))
    if (copy) cells.push({ dx: dx - gate, dy, ...copy, ...(isOut(dx, dy) ? { out: true } : { keeps: true }) })
    else if (isWood(dx, dy))
      cells.push({ dx: dx - gate, dy, skin: null, overlay: woods.grow(seed, X0 + x + dx, Y0 + y + dy, true).overlay, walk: false, keeps: true })
  }
  // (one comes to it from the west, by the bend of the C, and goes straight on out by the gap)
  return { cells, box: boxOf(cells), approach: { dx: from - 1 - gate, dy: 0, steps: gate - from + 2 }, home: { X: X0 + x + gate, Y: Y0 + y } }
}

// The door where he hacked in, about that cell, `at`.
function ringForm(cove, map, view, at, { X0, Y0 }) {
  const cells = [], fx = at.x - cove.x, fy = at.y - cove.y, w = view.w + PAST.side + ASIDE, north = -view.h - PAST.up - ASIDE, south = view.h + PAST.down + ASIDE
  const side = (dx, dy) => sideOf(cove, fx + dx, fy + dy)
  // (what lies past the far side of the C is none of it, or he could hack his way through)
  const near = (cx, cy) => cx * fx + cy * fy > FAR_SIDE * Math.hypot(cx, cy) * Math.hypot(fx, fy)
  const isCopied = (dx, dy) => dx >= -w && dx <= w && dy >= north && dy <= south && side(dx, dy) !== 'in' && (side(dx, dy) !== 'out' || near(fx + dx, fy + dy))
  const opens = { out: true, gap: [-1, 1].some(s => isCopied(cove.outer + 1 - fx, s * (GAP + 1) - fy)) }
  const isEdge = (dx, dy) => side(dx, dy) === 'ring' && Math.max(Math.abs(dx), Math.abs(dy)) > BREACH && BESIDE.some(([ex, ey]) => opens[side(dx + ex, dy + ey)] && isCopied(dx + ex, dy + ey))
  for (let dy = north; dy <= south; dy++) for (let dx = -w; dx <= w; dx++) {
    const copy = isCopied(dx, dy) && copyOf(map, at.x + dx, at.y + dy, up => isCopied(dx, dy + up))
    if (copy) cells.push({ dx, dy, ...copy, ...(side(dx, dy) === 'out' ? { out: true } : { keeps: isEdge(dx, dy) || (/_trunk$/.test(copy.cell.overlay) && isEdge(dx, dy - 1)) }) })
  }
  return { cells, box: boxOf(cells), home: { X: X0 + at.x, Y: Y0 + at.y } }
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
  if (endless === 'woods') return yield* landSteps(woods, seed, { door: { ...start, form: ringForm(cove, map, seen, at, from) }, start, scenery })
  const form = gapForm(cove, map, seen, from)
  yield
  return yield* landSteps({ ...plains, door: form }, seed, { door: { ...form.home, form }, start, scenery })
}
