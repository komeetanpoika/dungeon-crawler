// The pike's marsh: the Kalevanlinna map's western deep. Its land is laid by the
// Wilds' generator following its plan (plan-marsh.js, planned-deep.js): a maze of
// water in rings west of the city, and five places kept as pictures on the one way
// through it. What the generator does not know is here:
//   barrier  open water, as the outside map lays it behind the marsh's field
//   place    the pike's pond (wilds/sites.js pikePond, laid anew with its offsets):
//            a pond of radius 8 and the log pier out into it from its near bank;
//            and the jetty by the drowned church. What stands round them is
//            pictures (the plan's `monuments`), laid before this. With them the
//            points the quest asks for
// Pure in the plan; DOM-free.
import { DIRT } from '../terrain/kit.js'
import { hash } from '../terrain/edges.js'
import { ORTHO, setWater, layPlank, wetAt, pondDisc, pierInto } from './kaleva-land.js'
import { MARSH_PLAN } from './plan-marsh.js'
import { dressMarsh } from './marsh-dress.js'

// ---- the place: the pike's pond ----
// At `at`, the pier's bank. The way comes in from the city's side, so the pond lies
// further in (its centre R + 2 on, as sites.js's pierWater has bank = centre less
// R + 2) and the pier runs in from the bank. In the deep's own axes: u in from the
// bank, v along the rim (sites.js's x and y).
const R = 8
// The church's own, in tiles from its picture's north-west one: the jetty beside it,
// from its end out in the lake to the shore, and the bell in its tower. (The church,
// its lake, its shore and its jetty move together or not at all.)
const JETTY = { dx: 14, dy: 4, w: 2, h: 9 }, BELL = { dx: 10, dy: 6 }

function place(b, at, T, pictured, plan) {
  const cell = (u, v) => T.cell(at.a + v, at.d + u), drawn = (x, y) => (pictured(x, y)?.kind ?? 'land') !== 'land'
  const C = R + 2
  // (what the landing's drawing says of a tile on its shore stands)
  pondDisc(b, cell, C, R, 570, (x, y) => !drawn(x, y))
  // the wobble leaves a cell of shore cut into the pond here and there, or
  // a cell of water poking out: those go, so the rim tiles draw it whole
  for (let round = 0; round < 2; round++) for (let dv = -R - 2; dv <= R + 2; dv++) for (let du = -R - 2; du <= R + 2; du++) {
    const { x, y } = cell(C + du, dv), n = ORTHO.filter(([dx, dy]) => wetAt(b, x + dx, y + dy)).length
    if (drawn(x, y)) continue
    if (!wetAt(b, x, y) && n >= 3) setWater(b, x, y)
    else if (wetAt(b, x, y) && n <= 1) { b.g(x, y, DIRT[hash(x, y, 31) % DIRT.length]); b.unblock(x, y) }
  }
  const points = pierInto(b, cell, C)
  // boards as far as the lake goes: where the shore begins one stands on that
  const church = plan.monuments.find(({ m }) => m.id === 'sunken'), of = ({ dx, dy }) => ({ x: church.x + dx, y: church.y + dy })
  const jetty = of(JETTY)
  for (let y = jetty.y; y < jetty.y + JETTY.h; y++) for (let x = jetty.x; x < jetty.x + JETTY.w; x++) if (!plan.maze.land[y * T.w + x]) layPlank(b, x, y, 'ow_pier_log_v')
  return [...points, { label: 'jetty', ...jetty }, { label: 'bell', ...of(BELL) }]
}

// The way the pike's shadow swims round the pond (kaleva-pike.js), as a ring of cells:
// WAYS of them, each as near RING tiles from the pond's middle as leaves two tiles of
// water to every bank. (Water with planks over it is water.)
const RING = 5, WAYS = 14
function swim(b, at, T) {
  const ring = []
  for (let k = 0; k < WAYS; k++) {
    const turn = 2 * Math.PI * k / WAYS
    for (let r = RING; ; r -= 0.5) {
      if (r < 3) throw new Error('kaleva-marsh: no way round the pond')
      const { x, y } = T.cell(at.a + Math.round(r * Math.sin(turn)), at.d + R + 2 + Math.round(r * Math.cos(turn)))
      let open = true
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!wetAt(b, x + dx, y + dy)) open = false
      if (open) { ring.push([x, y]); break }
    }
  }
  return ring
}

export const marsh = {
  name: 'marsh',
  barrier: (b, x, y) => setWater(b, x, y),
  place,
  swim,
  plan: MARSH_PLAN,
  dress: dressMarsh,
}
