// Builds a player.gear with the named garb worn in their own loadouts.
// Consumable pointers stay at their default (potion) so the offhand HUD and
// Q behave exactly as a fresh player's do.
import { defaultGear, makeGarbContents, GARB_TYPES } from '../../renderer/systems/entities.js'

export function gearWearing(...garbTypes) {
  const gear = defaultGear()
  for (const ot of garbTypes) {
    const { type, ...payload } = makeGarbContents(ot)
    gear[GARB_TYPES[ot].cls ?? 'melee'].garb = payload
  }
  return gear
}

// A garb as it sits in a slot: the table row's payload, without `type`.
export function garbPayload(garbType) {
  const { type, ...payload } = makeGarbContents(garbType)
  return payload
}

// A garb bound to no loadout, for the generic swap rules. No such garb
// is in the table any more (the Leather Coat became armor), so it is built
// by hand: equipGarb and wearGarb judge a garb by its payload alone.
export const plainGarbPayload = () => ({ garbType: 'plain', name: 'Plain Coat', cls: null })
export const plainGarbItem = () => ({ kind: 'garb', name: 'Plain Coat', emoji: '🧥', stackable: false, payload: plainGarbPayload() })
