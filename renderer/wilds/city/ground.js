// Where the map under the hero lies in the world, as the town (runtime.js, law.js) asks it: its people are kept in
// world tiles, and only near the hero are they on a map. In the Wilds that map is the window; a fixed map with the
// city on it (pocket/kaleva-town.js) hands out a ground of its own, and says itself whether the town is near.
//   groundOf(world) -> { ox, oy, holds(x, y) } | null
//     ox, oy   what is added to a map tile to make a world tile
//     holds    whether that map cell is the town's country: nobody of the town is made on any other, and none is changed
//     mends    (a fixed map's) a cell that is marked as changed has its place in the map's path grids put right by whoever
//              keeps the map, so they need not be made anew when a gate is let down (fx.js syncGate)
import { isCityPiece } from './geometry.js'
import { WIN, WIN_TILES } from '../window.js'
import { PIECE } from '../layout.js'

const inWindow = (x, y) => x >= 0 && y >= 0 && x < WIN_TILES && y < WIN_TILES

export function groundOf(world) {
  if (world?.ground) return world.ground
  const o = world?.origin
  return o ? { ox: o.wx * PIECE, oy: o.wy * PIECE, holds: inWindow } : null
}

// Is the town here to be lived in? In the Wilds: is any piece of the city in the window.
export function cityNear(world) {
  if (world.ground) return world.near
  const o = world.origin
  if (!o) return false
  for (let r = 0; r < WIN; r++) for (let c = 0; c < WIN; c++) if (isCityPiece(o.wx + c, o.wy + r)) return true
  return false
}
