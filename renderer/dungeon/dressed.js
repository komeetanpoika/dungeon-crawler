// The game's side of dressing a dungeon: which kit a depth is dressed in
// (data/dungeon-kits.js DEPTH_KITS, unless the look in use names its own),
// and the theme a dressed level is drawn under. A level is dressed once, when it is made: a stored cave keeps
// the dress it was made in.
import { LOOKS } from '../data/scenery.js'
import { activeLook } from '../scenery/look.js'
import { kitFor, kindOf, bgOf } from '../data/dungeon-kits.js'
import { dressDungeon } from './dress.js'

export const kitInUse = depth => kitFor(depth, LOOKS[activeLook()]?.dungeon)

// Dress a level of the dungeon generator (the five depths; the arena has no
// kit) and return its theme: the depth's own, with what
// was never seen in the colour of the kit's rock.
export function dressLevel(map, depth, theme, entitySpawns = [], rng = Math.random) {
  // (`kind` on the theme is what the place does, whatever it is drawn in: systems/dungeon-mechanics.js)
  const kind = kindOf(depth), kit = kitInUse(depth)
  if (kind) theme = { ...theme, kind }
  if (!kit) return theme
  dressDungeon(map, kit, { depth, rng, taken: new Set(entitySpawns.map(e => `${e.x},${e.y}`)) })
  return { ...theme, bgColor: bgOf(kit, theme.fogAlpha) ?? theme.bgColor }
}
