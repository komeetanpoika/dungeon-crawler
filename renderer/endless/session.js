// An endless land in the running game: the glue between land.js, which knows
// the land, and the game's state. Entered like a cave (systems/cave.js): the
// world outside is set aside whole, so the save, a defeat and the clock treat
// it as they treat any place under a roof. Unlike a cave it is never kept: it
// is another land at every visit. No DOM and no game.js import; game.js hands
// in its own buildEntities.
//
//   state.cave.land    the land, whose map is the state's
//   state.cave.stairs  the cell of the door his way home leads to, now
import { makeLand, step, startOf, doorOf, stockDue, tierOf, FORGET_THINGS, REACH } from './land.js'
import { woods } from './woods.js'
import { buildCaveState } from '../systems/cave.js'
import { isWalkable, weaponContents } from '../systems/entities.js'
import { canEquipBelt } from '../systems/inventory.js'
import { tileVersion } from '../systems/tile-dirty.js'
import { shiftState } from '../wilds/shift.js'
import { lootDepthFor } from '../wilds/layout.js'

// What grows in each kind of endless land, by the name its entrance carries
// (`endless`). Another land is another ground of the same shape: see woods.js.
export const GROUNDS = { woods }

// Out of doors one sees this far, as in the Wilds, and a hood that sees in the
// dark further, but never past where the land changes (land.js REACH).
const SIGHT = 14
export const landSight = bonus => Math.min(REACH, SIGHT + bonus)
// Whether all that a view of w by h CSS px shows holds still. A phone or a
// tablet has no fog of war out of doors (game.js wildsFog); a touch screen
// larger than this has one here, or the wood would be seen to move.
const CELL = 32
export const holdsStill = (w, h) => Math.max(w, h) <= 2 * REACH * CELL

// (one in the bag counts if he could take it up: an Axe needs Heavy steel)
const canFell = player => !!(player.weapon?.chop || player.belt?.chop || player.inventory?.some(i => i.payload?.chop && canEquipBelt(player, i).ok))

const people = (land, state, buildEntities) => buildEntities(stockDue(land), land.map, lootDepthFor(tierOf(land)))

// The state inside: `entrance` { x, y, label, endless } on the map of `state`.
// `seed`: the land's. A hero with nothing to fell a tree with finds a hatchet
// by the door, or he could go nowhere.
export function enterLand(state, entrance, { seed, buildEntities }) {
  const land = makeLand(GROUNDS[entrance.endless], seed), start = startOf(land)
  const entities = people(land, state, buildEntities)
  if (!canFell(state.player)) entities.push(...buildEntities([{ kind: 'floating_pickup', x: start.x + 1, y: start.y - 1, contents: { type: 'weapon', ...weaponContents('hatchet') } }], land.map, 1))
  const inside = buildCaveState(state, { ...entrance, caveDepth: state.level }, { map: land.map, entities, playerSpawn: start, exit: doorOf(land), theme: state.theme })
  inside.cave.land = land
  return inside
}

// Once a frame, when all else is done. Null, or, when the land was
// laid anew round the hero, how everything on it moved, { dx, dy } in cells,
// and the map it moved from (`was`), for the caller's tile cache. `fog`:
// whether there is any fog of war (land.js step).
export function tickLand(state, { buildEntities, fog = true }) {
  const { land } = state.cave, { player } = state
  const now = `${player.x},${player.y},${tileVersion(state.map)}`
  if (land.tickedAt === now) return null
  const was = state.map
  const moved = step(land, player.x, player.y, { fog })
  if (moved) {
    state.map = land.map
    shiftState(state, moved.dx, moved.dy)
    // what stood on forgotten land went with it, and so did whatever is far off
    const { x, y } = player, here = e => isWalkable(land.map[e.y]?.[e.x]?.tile, land.map[e.y]?.[e.x])
    state.entities = state.entities.filter(e => Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) <= FORGET_THINGS && here(e))
    state.entities.push(...people(land, state, buildEntities))
  }
  state.cave.stairs = doorOf(land)
  land.tickedAt = `${player.x},${player.y},${tileVersion(state.map)}`
  return moved && { ...moved, was }
}

// Here a tree falls every second and a log is picked up with it, and a save
// at each cost a phone a frame or more: what he carries is saved once every
// SAVE_EVERY seconds there is something new, and on the way out (game.js).
const SAVE_EVERY = 5
export function noteUnsaved(state) { state.cave.unsaved = true }
export function saveDue(state, delta) {
  const { cave } = state
  cave.sinceSave = (cave.sinceSave ?? SAVE_EVERY) + delta
  if (!cave.unsaved || cave.sinceSave < SAVE_EVERY) return false
  cave.unsaved = false
  cave.sinceSave = 0
  return true
}

// What is said when he comes out: how far he had gone, and how far it was home.
const PACES = 30
export function leaveLine(state) {
  const { farthest, back } = state.cave.land
  if (farthest < PACES) return 'You step back out of the trees.'
  return `You walked ${Math.round(farthest)} paces into the wood. It let you out in ${back}.`
}
