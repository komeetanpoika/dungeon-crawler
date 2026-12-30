// The copper mountain: the Kalevanlinna map's northern deep. Its land is laid
// by the Wilds' generator following its plan (plan-mountain.js, planned-deep.js):
// ranges and passes north of the city, a wood, bog or bare stone behind each.
// What the generator does not know is here:
//   barrier  the mountain's mass, as the outside map lays it behind the
//            mountain's field, drawn by the deep's rim
//   place    the copper bowl. What is seen of it is the lock kept as pictures
//            (the plan's `monuments`), laid before this; here are the points the
//            quest asks for, and the charred wood at the rim of its hollow
// Pure; DOM-free.
import { stampMass } from '../terrain/mountain.js'
import { MOUNTAIN_PLAN } from './plan-mountain.js'

// ---- the place: the copper bowl ----
// Tiles from the door in its middle, the fires' as the Wilds' bowl has them
// (wilds/sites.js copperBowl).
export const FIRES = [[0, -5], [-5, 3], [5, 3]]
const WOOD = [[-15, 7], [15, 9], [-16, -8], [16, -7, 'lies']]
function place(b, { x: cx, y: cy }, T, pictured) {
  // a burnt tree, or what is left of one, on the open tile nearest to each spot
  // that is none of the lock's and where its picture, a column to either side
  // and three tiles up, stays clear of all that stands there
  const clear = (x, y) => {
    for (let v = -4; v <= 1; v++) for (let u = -2; u <= 2; u++) if (pictured(x + u, y + v)?.stands) return false
    return !pictured(x, y) && b.walkable(x, y)
  }
  for (const [dx, dy, lies] of WOOD) {
    let at = null, off = 6
    for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) {
      const x = cx + dx + u, y = cy + dy + v, r = Math.hypot(u, v)
      if (r < off && clear(x, y)) { at = [x, y]; off = r }
    }
    if (at) b.p(...at, lies ? 'ow_deco_deadwood_char' : 'ow_deadtree_char', { walkable: !!lies })
  }
  return [
    { label: 'vault', x: cx, y: cy }, { label: 'den', x: cx, y: cy - 2 },
    ...FIRES.map(([dx, dy], i) => ({ label: `brazier ${i + 1}`, x: cx + dx, y: cy + dy })),
  ]
}

export const mountain = {
  name: 'mountain',
  // the cell has the mountain floor already (its plain ground)
  barrier: (b, x, y) => stampMass(b, null, x, y),
  place,
  plan: MOUNTAIN_PLAN,
}
