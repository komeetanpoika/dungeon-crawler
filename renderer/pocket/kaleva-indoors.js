// The Kalevanlinna map while its party is in a house of the city (a cave state: systems/cave.js, made by game.js
// enterHouse and enterBuilding). A house is built anew at each visit and nothing of it is kept, so what the party laid
// down in it goes before its door; and what is written of the game is the map outside with the party on that doorstep.
// DOM-free.
import { CITY_AT } from './kaleva.js'

// (the list of the floor they are on is the state's own)
const otherFloors = ({ building }) => (building ? [...building.floors].filter(([id]) => id !== building.at).map(([, floor]) => floor.entities) : [])

// The lists of everything that is not on the map, or the floor, under the party's feet.
export const elsewhere = ({ cave }, { kept }) => [...Object.values(kept), ...(cave ? [cave.surface.entities, ...otherFloors(cave)] : [])]

// What the party has laid down in the house, all its floors, each at the cell before the door: [{ contents, x, y }].
// (What has a price is the house's own, and so is what `stays`: the herring all over the great hall.)
export function laidIndoors({ cave, entities, cityRun }) {
  if (!cave?.city) return []
  const { x, y } = cityRun.cc.front(cave.label)
  return [entities, ...otherFloors(cave)].flat().filter(e => e.type === 'floating_item' && !e.price && !e.stays).map(({ contents }) => ({ contents, x: x + CITY_AT.x, y: y + CITY_AT.y }))
}

// The state as it would be out of doors: itself, or from in a house the map outside, the party before the door.
export function surfaceOf(state) {
  if (!state.cave) return state
  const { surface, mouth } = state.cave
  return { ...surface, player: { ...state.player, ...mouth }, party: state.party,
    entities: [...surface.entities, ...laidIndoors(state).map(thing => ({ type: 'floating_item', ...thing }))] }
}
