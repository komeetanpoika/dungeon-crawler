// A monument (pocket/monuments.js) laid, finished and dressed on open grass, for
// the tests that ask about it alone: `margin` tiles of grass on every side.
// Hands back the map and the monument's north-west tile on it.
import { MapBuilder } from '../../renderer/terrain/lib.js'
import { makeHeld } from '../../renderer/pocket/deep-parts.js'
import { cellsOf } from '../../renderer/pocket/outside.js'
import { layMonument, floorMonument, dressMonument } from '../../renderer/pocket/monuments.js'

export function onOpenGround(m, margin = 8) {
  const b = new MapBuilder('ground', 'pocket', 'pocket', m.w + 2 * margin, m.h + 2 * margin)
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) b.g(x, y, 'ow_grass_0')
  layMonument(b, m, margin, margin, makeHeld(b))
  floorMonument(b, m, margin, margin, 1, () => false)
  const map = cellsOf(b)
  dressMonument(map, m, margin, margin)
  return { map, x: margin, y: margin }
}
