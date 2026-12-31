// The Kalevanlinna map: the pocket's third map. The walled city (160 x 160
// cells) stands in the middle of a fixed 320 x 336 map; three fields of plain
// ground lie round it (north, west, south), and each opens onto a deep, a far
// bigger map. This file is the layout's numbers, pure and DOM-free: later
// files take their sizes and places from here.
// Coordinates are tiles; north is negative Y.

export const KALEVA_SEED = 7
export const MAP = { w: 320, h: 336 }
// the map tile of the city's cell (0, 0), and the city's side in cells
export const CITY_AT = { x: 112, y: 80 }
export const CITY_SIZE = 160

export const REGIONS = ['mountain', 'marsh', 'strand']
// Inclusive boxes. `side` is which side of the city the field lies on; its
// edge toward the city (the near edge) is the one fieldAt lets wander.
// The marsh is level with where the city's west road leaves its cells (map
// rows 101-103), so the trail from it runs straight to the marsh's middle.
export const FIELDS = {
  mountain: { side: 'N', x0: 122, y0: 6, x1: 261, y1: 69 },
  marsh: { side: 'W', x0: 6, y0: 32, x1: 101, y1: 171 },
  strand: { side: 'S', x0: 122, y0: 258, x1: 261, y1: 321 },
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

// A field's shape: its box, with the edge toward the city wandering inward by
// 0 to WANDER tiles (a sum of sines of the coordinate along that edge, as
// mirage.js edgeR does). It never grows past its box.
export const WANDER = 3
const wobble = t => Math.round(WANDER / 2 + WANDER / 2 * (0.45 * Math.sin(0.21 * t + 1.3) + 0.3 * Math.sin(0.47 * t + 4.1) + 0.25 * Math.sin(1.1 * t + 0.7)))
export function fieldAt(name, x, y) {
  const f = FIELDS[name]
  if (!f || x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) return false
  if (f.side === 'N') return y <= f.y1 - wobble(x)
  if (f.side === 'S') return y >= f.y0 + wobble(x)
  return x <= f.x1 - wobble(y)
}

// the Wilds world tile of a map tile (the city's cell (0, 0) is world (0, 160))
export const worldOf = (x, y) => ({ X: x - CITY_AT.x, Y: y - CITY_AT.y + 160 })
