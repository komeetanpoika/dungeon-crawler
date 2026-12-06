// The game's side of dressing a dungeon: which kit a depth is dressed in
// (data/dungeon-kits.js DEPTH_KITS, unless the look in use names its own),
// and the theme a dressed level is drawn under. A level is dressed once, when it is made: a stored cave keeps
// the dress it was made in.
import { LOOKS } from '../data/scenery.js'
import { activeLook } from '../scenery/look.js'
import { kitFor, kindOf, bgOf } from '../data/dungeon-kits.js'

// what stays shut when the backs of the walls are opened (dungeon/dress.js):
// the wall cell south of a spike plate, so a band still spans its corridor
export const shutBy = spawns => new Set((spawns ?? []).filter(s => s.kind === 'spikes').map(s => `${s.x},${s.y + 1}`))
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
  dressDungeon(map, kit, { depth, rng, taken: new Set(entitySpawns.map(e => `${e.x},${e.y}`)), shut: shutBy(entitySpawns) })
  return { ...theme, bgColor: bgOf(kit, theme.fogAlpha) ?? theme.bgColor }
}
