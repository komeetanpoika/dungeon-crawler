// A tagged item teaches its talent: any item definition may carry
// `teaches: '<talent id>'` (the Knight's Tabard teaches Heavy steel, entities.js
// GARB_TYPES). The party learns it the first time it holds the item, in a
// hand, a slot or the bag, however it got there, and keeps it when the item
// goes (talents are learned for good). DOM-free: taughtBy only reads;
// learnHeld changes the player and queues a toast and a sound; learnQuietly
// changes the player and nothing else. game.js calls learnHeld once a frame
// and learnQuietly where it builds a run; adventure.js reads taughtBy on
// every load.
import { WORN_SLOTS } from './entities.js'
import { STANCES } from './inventory.js'
import { TALENTS, grantTalent, applyTalents } from './talents.js'

// The talent ids the body's things teach that it does not know yet, each
// once, in the order found: the hands, the belt, each class's offhand, garb
// and worn slots, then the bag. `player` may be a live player or a saved body
// record with the talents laid beside it ({ ...body, talents }).
export function taughtBy(player) {
  const known = player?.talents ?? []
  const out = []
  const note = thing => {
    const id = thing?.teaches
    if (id && TALENTS[id] && !known.includes(id) && !out.includes(id)) out.push(id)
  }
  for (const hand of ['weapon', 'ranged', 'wand', 'belt']) note(player?.[hand])
  for (const cls of STANCES) {
    const g = player?.gear?.[cls]
    if (!g) continue
    note(g.off)
    note(g.garb)
    for (const slot of WORN_SLOTS) note(g[slot])
  }
  for (const item of player?.inventory ?? []) note(item?.payload)
  return out
}

// What the body holds, learned with no toast and no sound: a run's start
// (a Rush run in its garb, a save loaded, a kit worn) must not open on a
// pausing toast. Returns the ids learned.
export function learnQuietly(player) {
  const ids = taughtBy(player)
  if (ids.length) (player.talents ??= []).push(...ids)
  applyTalents(player)
  return ids
}

// Once a frame: whatever came into the party's hands since (walked onto,
// bought, handed over by a rite, a cheat) teaches through grantTalent, so it
// is learned once and announced by the talent's own toast. Returns the ids
// learned, for the caller to persist.
export function learnHeld(state) {
  if (!state?.player) return []
  return taughtBy(state.player).filter(id => grantTalent(state, id))
}
