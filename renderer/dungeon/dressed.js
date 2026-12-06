// The game's side of dressing a dungeon: which kit the look in use names
// (data/scenery.js: a look's `dungeon`), and the theme a dressed level is
// drawn under. A level is dressed once, when it is made: a stored cave keeps
// the dress it was made in.
import { LOOKS } from '../data/scenery.js'
import { activeLook } from '../scenery/look.js'
import { KITS } from '../data/dungeon-kits.js'
import { dressDungeon } from './dress.js'

export const kitInUse = () => KITS[LOOKS[activeLook()]?.dungeon] ?? null

// Dress a level of the room-and-corridor generator (depths 0 to 5: the
// arena, the five depths) and return its theme: the depth's own, with what
// was never seen in the colour of the kit's rock.
export function dressLevel(map, depth, theme, entitySpawns = [], rng = Math.random) {
  const kit = kitInUse()
  if (!kit || !(depth >= 0 && depth <= 5)) return theme
  dressDungeon(map, kit, { depth, rng, taken: new Set(entitySpawns.map(e => `${e.x},${e.y}`)) })
  return kit.bg ? { ...theme, bgColor: kit.bg } : theme
}
