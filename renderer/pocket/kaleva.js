// The Kalevanlinna map: the pocket's third map. The walled city (160 x 160
// cells) stands in the middle of a fixed 320 x 368 map; three regions stand
// round it (north, west, south), each small there, a thing one walks round,
// and each opens onto a deep, a far bigger map. This file is the layout's
// numbers, pure and DOM-free: later files take their sizes and places from here.
// Coordinates are tiles; north is negative Y.

export const KALEVA_SEED = 7
export const MAP = { w: 320, h: 368 }
// rows the map has grown by in the north since its country was first laid: whatever goes by a noise asks for the row
// without them, so that no coast and no wood moved when it grew. Sixteen at a time: a deep lies by the map's chunks
// (mouth.js), and a mountain laid by the Wilds' pieces has to stay where it is in them
export const GROWN = 16
// the map tile of the city's cell (0, 0), and the city's side in cells
export const CITY_AT = { x: 112, y: 96 }
export const CITY_SIZE = 160

export const REGIONS = ['mountain', 'marsh', 'strand']
// Where each region's entrance lies, inclusive boxes on the outside map: in the
// deep all of it is set tiles (strip.js), on the outside no more of it stands
// than the region's body (BODIES, below). `side` is which side of the city it
// lies on; its edge toward the city is where the way in begins.
// The marsh is level with where the city's west road leaves its cells (map
// rows 117-119), so the trail from it runs straight to the marsh's middle.
export const FIELDS = {
  mountain: { side: 'N', x0: 122, y0: 22, x1: 261, y1: 85 },
  marsh: { side: 'W', x0: 6, y0: 48, x1: 101, y1: 187 },
  strand: { side: 'S', x0: 122, y0: 274, x1: 261, y1: 337 },
}

// What three deeps cost (tools/pocket/budget.mjs, node --expose-gc, three
// deeps built the mirage's way each with its two path grids and the party's
// fields; the non-square ones are measured as the square of the same side and
// scaled by cell count):
//   720 x 720, 720 x 720, 720 x 336: 3748 ms total (1627 + 1629 + 607), heap
//     +147 MB; scaled to the real deeps 4234 ms, +163 MB. Over 3000 ms.
//   depth 480 for the mountain and the marsh: measured 2615 ms, +86 MB; scaled
//     to 720 x 480 / 720 x 480 / 720 x 336: 3900 ms, +127 MB. Still over.
//   every along 480 too (--depth 480 --along 480): measured 2427-2494 ms,
//     +86 MB; scaled 2607-2699 ms, +92 MB. Within 3000 ms / 400 MB: taken.
// along: the deep's length along its field's near edge; depth: away from it.
// virtual: how far off the deep's scenery is drawn as if it lay (so it is not
// the outside's own again). The strand is a shore: the sea begins just past
// its place, which stands at the water's edge.
export const DEEPS = {
  mountain: { along: 480, depth: 480, virtual: 100000 },
  marsh: { along: 480, depth: 480, virtual: 200000 },
  strand: { along: 480, depth: 336, virtual: 300000 },
}

// the hero starts one cell south of the fountain (city cell (79, 73))
export const SPAWN = { x: CITY_AT.x + 79, y: CITY_AT.y + 74 }

// ---- what of a region stands on the outside map ----
// Its body: a lone massif, a round mere, an islet in its lagoon (the lagoon round
// the islet is the outside's own: lagoon.js). It has to be as deep as a window
// shows from the switch line, for that much of it is one land on both maps:
//   share  so many rows in from the city are the same cells on both (mouth.js)
//   MARGIN more that look alike, so that no edge is drawn across the way
// and past those, where the deep goes on, the outside closes it with its country,
// thick enough that from behind nobody looks over it into the way in.
//   half   how far it reaches to either side of its middle
//   deep   how far in from the city
export const MARGIN = 4
export const BODIES = {
  mountain: { half: 29, deep: 54, share: 35, turn: 1.9 },
  marsh: { half: 21, deep: 72, share: 53, turn: 4.4 },
  strand: { half: 20.5, deep: 53, share: 38 },
}
// A tile of the outside by its region's own axes: `v` to either side of the
// middle of the way in, `d` in from the city (0 the first row).
export function axesOf(name, x, y) {
  const f = FIELDS[name]
  if (f.side === 'W') return { v: y - (f.y0 + f.y1) / 2, d: f.x1 - x }
  return { v: x - (f.x0 + f.x1) / 2, d: f.side === 'N' ? f.y1 - y : y - f.y0 }
}
// a slow wave round a body's outline, -1 to 1
const sway = (t, turn) => 0.5 * Math.sin(3 * t + turn) + 0.3 * Math.sin(5 * t + 2.1 * turn) + 0.2 * Math.sin(9 * t + 0.7 * turn)
// a round shape, a little square, its outline swaying
function inRound({ half, deep, turn }, v, d) {
  const a = v / half, b = (d + 0.5 - deep / 2) / (deep / 2)
  return (Math.abs(a) ** 2.6 + Math.abs(b) ** 2.6) ** (1 / 2.6) < 1 + 0.06 * sway(Math.atan2(b, a), turn)
}
// The islet with its shallows and some deep water round them: [d, how far to either side], a round end.
const ISLET = [[-4, 8.4], [5, 8.6], [9, 12], [17, 19], [32.5, 20.5]]
function byIslet(v, d) {
  for (let i = 1; i < ISLET.length; i++) {
    const [d0, r0] = ISLET[i - 1], [d1, r1] = ISLET[i], t = Math.max(0, Math.min(1, (d - d0) / (d1 - d0)))
    if (Math.hypot(v, d - d0 - t * (d1 - d0)) < r0 + (r1 - r0) * t) return true
  }
  return false
}
export function bodyAt(name, x, y) {
  const body = BODIES[name]
  if (!body) return false
  const { v, d } = axesOf(name, x, y)
  return d >= 0 && d < body.deep && (name === 'strand' ? byIslet(v, d) : inRound(body, v, d))
}
// What of the body is laid as the deep has it: its cells on both maps, and those
// that look alike; its far edge is round, so that no straight line shows from behind
// (the marsh's tongue of land ends in a point, the islet in a beach: lagoon.js).
export function fieldAt(name, x, y) {
  if (!bodyAt(name, x, y)) return false
  const { v, d } = axesOf(name, x, y), alike = BODIES[name].share + MARGIN
  if (d < alike) return true
  if (name === 'marsh') return (Math.abs(v + 0.5) / 8.2) ** 1.7 + ((d - alike + 1) / 9.5) ** 1.7 < 1
  if (name === 'strand') return (v / 12) ** 2 + ((d - alike + 2) / 6) ** 2 < 1
  return d < alike + 2.6 * (1 - Math.min(1, Math.abs(v) / 16) ** 2) + 0.7 * sway(v / 7, BODIES[name].turn)
}

// the Wilds world tile of a map tile (the city's cell (0, 0) is world (0, 160))
export const worldOf = (x, y) => ({ X: x - CITY_AT.x, Y: y - CITY_AT.y + 160 })
