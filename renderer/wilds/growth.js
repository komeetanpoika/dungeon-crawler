// The Wilds' growth rule: what grows or lies on a land cell by its biome, and
// how two-cell trees resolve. Pure in what it is handed (the cell's draws and
// picks come from the caller), so terrain.js and any other country lay the same
// things with the same draws. The desert's rule stays in terrain.js.
import { MTN } from '../terrain/mountain.js'

const PINES = { tall: ['ow_tree_pine_top', 'ow_tree_pine_trunk'], small: ['ow_tree_small', 'ow_tree_small', 'ow_bush_round'] }
const AUTUMN = { tall: ['ow_tree_autumn_top', 'ow_tree_autumn_trunk'], small: ['ow_tree_small_autumn', 'ow_tree_autumn_top'] }
const DEAD = ['ow_deadtree_0', 'ow_deadtree_1']
const BUSHES = ['ow_bush_0', 'ow_bush_1']
const ROCKS_MOSS = ['ow_rock_gray_moss_0', 'ow_rock_gray_moss_1', 'ow_rock_gray_moss_2']
const ROCKS_GRAY = ['ow_rock_gray_0', 'ow_rock_gray_1', 'ow_rock_gray_2']
export const KITS = { PINES, AUTUMN, DEAD, BUSHES, ROCKS_MOSS, ROCKS_GRAY }

// null, or { skin } for a one-cell thing, or { kit } for a tree that may stand
// two cells tall. `draw(salt)` is this cell's draw in [0, 1), `pick(array, salt)`
// its pick; the salts are terrain.js's own, so its draws do not move.
export const occupantOf = (biome, ground, tree, draw, pick) => {
  const r = draw(20), r2 = draw(21), t = tree
  if (ground.startsWith('ow_mtn_ground')) return r < 0.035 ? { skin: pick(MTN.rock, 22) } : null
  if (biome === 'forest' || biome === 'autumn') {
    if (r < Math.max(0.012, Math.min(0.8, (t - 0.45) * 4.5))) {
      if (r2 > 0.92) return { skin: pick(BUSHES, 22) }
      return { kit: biome === 'forest' ? PINES : AUTUMN }
    }
    return draw(23) < 0.005 ? { skin: pick(ROCKS_MOSS, 22) } : null
  }
  if (biome === 'mountain') {
    if (r < Math.max(0.02, Math.min(0.6, (t - 0.5) * 3))) return { kit: PINES }
    return draw(23) < 0.01 ? { skin: pick(ROCKS_GRAY, 22) } : null
  }
  if (biome === 'marsh') {
    if (r < Math.max(0.03, Math.min(0.45, (t - 0.48) * 2.5))) {
      if (r2 < 0.5) return { skin: pick(DEAD, 22) }
      if (r2 < 0.7) return { skin: pick(BUSHES, 22) }
      return { kit: AUTUMN }
    }
    return null
  }
  // sea: woods inland, the odd rock on the beach
  if (ground.startsWith('ow_grass')) return r < Math.max(0.03, Math.min(0.5, (t - 0.47) * 3)) ? { kit: PINES } : null
  return r < 0.012 ? { skin: pick(ROCKS_GRAY, 22) } : null
}

// The skin that stands on a cell once two-cell trees are resolved: a trunk with
// its top on the free cell above (60 % of kit cells, salt 24), else a small kind (salt 25).
export const treeProps = ({ occupant, draw, pick, canopyFree }) => {
  const wantsTall = (x, y) => { const o = occupant(x, y); return !!o?.kit && draw(x, y, 24) < 0.6 }
  return (x, y) => {
    const o = occupant(x, y)
    if (o) {
      if (!o.kit) return o.skin
      if (wantsTall(x, y)) return canopyFree(x, y - 1) ? o.kit.tall[1] : o.kit.small[0]
      return pick(o.kit.small, x, y, 25)
    }
    // (the cheaper test first: few cells have a tall tree below them)
    if (wantsTall(x, y + 1) && canopyFree(x, y)) return occupant(x, y + 1).kit.tall[0]
    return null
  }
}
