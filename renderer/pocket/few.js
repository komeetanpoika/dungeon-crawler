// Few small things on a planned region's land. The generator and plan-land.js
// lay dead trees and loose stones as thick as the Wilds has them, and over a
// whole mountain that is too much of both, and the trees too alike. So, once
// they are laid:
//   - of the loose stones a fifth stay, most of them at the foot of rock, so
//     open ground is open
//   - of the dead trees a quarter stay, as the wood of the land they stand on
//     (data/scenery-kaleva.js): silver pines on stone and charred ones on
//     scorched land and round a place in a crater, both gathered in stands;
//     birches elsewhere, twice as many by water, and there some that go become
//     living ones. Of each wood some lie, as stumps and trunks
//   - no floor has stones in its picture
//   few(seed)   the rule: what becomes of one, by its world tile
//   makeFew     it done to the builder of a region being laid (plan-land.js)
//   deadOn      the tree a nook nobody gets into is filled with, on stone
//               (planned-deep.js)
// The numbers 121 to 123 are this file's own: the trees were laid by others, and
// asked by the same ones again nearly none would stay on bare stone.
// Pure; DOM-free.
import { noise2, hash } from '../wilds/rand.js'
import { isWaterSkin } from '../terrain/lib.js'
import { MTN } from '../terrain/mountain.js'
import { floorSkin } from './plan-ground.js'
import { isRock } from './stones.js'

// how many of each wood's trees lie, by how often its pictures of either sort come
const LIE = { kelo: 4 / 18, bog: 4 / 19, char: 3 / 13 }
// round a place in a crater the wood is charred
const CHARRED = 26
const PEBBLED = new Set(MTN.ground.slice(7))

export function few(seed) {
  const gathered = (x, y) => noise2(seed + 64, x, y, { freq: 1 / 11 }) > 0.5
  const wood = (kind, x, y) => hash(seed, x, y, 123) < LIE[kind] ? `ow_deco_deadwood_${kind}` : `ow_deadtree_${kind}`
  return {
    // does a loose stone stay?
    stone: (x, y, byRock) => hash(seed, x, y, 121) < (byRock ? 0.44 : 0.055),
    // what stands where a dead tree stood, or null
    dead(x, y, { stone, water, scorched }) {
      const u = hash(seed, x, y, 122)
      if (scorched || stone) return u < (gathered(x, y) ? 0.6 : 0.12) ? wood(scorched ? 'char' : 'kelo', x, y) : null
      return u < (water ? 0.4 : 0.2) ? wood('bog', x, y) : u < 0.32 ? 'ow_tree_small_autumn' : u < 0.42 ? 'ow_bush_1' : null
    },
  }
}

// Is the wood burnt on this tile of the region's map?
function burnt(plan) {
  const { place, crater } = plan.data, door = plan.T.cell(place.x, place.d), r = crater ? CHARRED : 0
  return (x, y) => plan.at(...plan.tileOf(x, y)).kind === 'scorched' || Math.hypot(x - door.x, y - door.y) < r
}

export function deadOn(plan) {
  const scorched = burnt(plan)
  return (x, y) => scorched(x, y) ? 'ow_deadtree_char' : 'ow_deadtree_kelo'
}

// `ours`, `may`: whose floor it is, and where it may take up what stands.
export function makeFew({ b, plan, ours, may, seed }) {
  const { stone, dead } = few(seed), scorched = burnt(plan)
  const ground = (x, y) => b.palette[b.ground[y][x]], prop = (x, y) => b.prop[y][x] < 0 ? null : b.palette[b.prop[y][x]]
  // does `is` hold for a cell from (x - side, y - up) to (x + side, y + down)?
  const by = (x, y, is, side, up, down) => {
    for (let v = -up; v <= down; v++) for (let u = -side; u <= side; u++) if (b.in(x + u, y + v) && is(x + u, y + v)) return true
    return false
  }
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (ours(x, y) && PEBBLED.has(ground(x, y))) b.g(x, y, floorSkin(seed, x, y))
    if (!may(x, y)) continue
    const [X, Y] = plan.tileOf(x, y), p = prop(x, y)
    if (MTN.rock.includes(p)) {
      if (!stone(X, Y, by(x, y, (u, v) => isRock(prop(u, v)), 1, 2, 1))) b.clearProp(x, y)
    } else if (/^ow_deadtree_\d$/.test(p ?? '')) {
      const to = dead(X, Y, {
        stone: by(x, y, (u, v) => ground(u, v).startsWith('ow_mtn_ground'), 1, 1, 1), water: by(x, y, (u, v) => isWaterSkin(ground(u, v)), 2, 2, 2),
        scorched: scorched(x, y),
      })
      b.clearProp(x, y)
      if (to) b.p(x, y, to, { walkable: to.startsWith('ow_deco_') })
    }
  }
}
