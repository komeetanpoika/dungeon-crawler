// Garb: where the three story garb come from, who owns what, and the
// one-time save migration from the stance talents they replaced. Pure —
// game.js spawns the floating items and calls grantContents.
import { makeGarbContents, makeWornContents, GARB_TYPES, defaultGear, emptyAmmo } from './entities.js'
import { gearOf, wornItem, STANCES } from './inventory.js'
import { queueToast } from './feedback.js'
import { sfx } from './sfx.js'

// The stance talents of the 2026-08-22 design, now items. Ski-legs stays a talent.
export const RETIRED_TALENT_GARB = { ranged_stance: 'ranger', magic_stance: 'robe', heavy_weapons: 'plate' }
// A dungeon cleared on this map drops the garb at the boss's feet (once — see ownsGarb).
// In the Wilds the first cave cleared anywhere is the one that drops it.
export const MAP_CLEAR_GARB = { 'forest-1-clearings': 'ranger', wilds: 'ranger' }
// A boss of this type drops the garb wherever it dies (Rush depth 3, the Mountain Pass cave).
export const BOSS_DROP_GARB = { cyclops: 'plate' }
// Dungeon Rush wears everything from the first step.
export const RUSH_START_GARB = ['ranger', 'robe', 'plate']
// ...and these pieces (applyLoadout's `worn` shape, entities.js WORN_TYPES
// keys): the helm and cuirass that make the knight (the plate was his whole
// figure once, helm and all), and the boots Ski-legs became, on each of the
// three since a Rush run has no time to shop.
export const RUSH_START_WORN = { melee: { head: 'helm', armor: 'plate', boots: 'elk' }, ranged: { boots: 'elk' }, magic: { boots: 'elk' } }
// A boss of this type drops these worn pieces beside its garb, under the
// same once-only rule (the cyclops: helm and cuirass with the tabard, so the
// kill still turns the adventurer into the knight).
export const BOSS_DROP_WORN = { cyclops: ['plate', 'helm'] }

export const GARB_TOAST_LINES = {
  ranger:  "Ranger's Coat — the Archer's way is open.",
  robe:    "Mage's Robe — the Mage's way is open.",
  plate:   "Knight's Tabard — heavy steel sits easy now.",
}

export const garbStance = (payload, fallback = 'melee') => payload.cls ?? fallback

// Put a garb straight on (no sack involved). False when the slot is taken
// or the garb belongs to another loadout.
export function wearGarb(player, payload, stance = garbStance(payload, player.attackMode ?? 'melee')) {
  if (payload.cls && payload.cls !== stance) return false
  const g = gearOf(player, stance)
  if (g.garb) return false
  g.garb = { ...payload }
  return true
}

export function ownsGarb(player, garbType) {
  if (!player) return false
  if (STANCES.some(s => player.gear?.[s]?.garb?.garbType === garbType)) return true
  return (player.inventory ?? []).some(i => i.kind === 'garb' && i.payload?.garbType === garbType)
}

const emptyBody = () => ({ weapon: null, ranged: null, wand: null, ammo: emptyAmmo(), inventory: [], gear: defaultGear(), belt: null })

// Save migration (adventure.js v8, timewarp mini-saves, arena kits): every
// retired talent becomes its garb, worn. Pure: returns new objects only
// when something changed, so an already-current save round-trips by identity.
export function migrateTalentsToGarb(body, talents = []) {
  const retired = talents.filter(t => RETIRED_TALENT_GARB[t])
  if (retired.length === 0) return { body, talents }
  const out = body ? { ...body, gear: structuredClone(body.gear ?? defaultGear()) } : emptyBody()
  for (const t of retired) {
    const { type, ...payload } = makeGarbContents(RETIRED_TALENT_GARB[t])
    const stance = GARB_TYPES[payload.garbType].cls
    out.gear[stance].garb ??= payload
  }
  return { body: out, talents: talents.filter(t => !RETIRED_TALENT_GARB[t]) }
}

// Save migration (adventure.js v9): what an old save had as a talent or on
// a garb and is a worn piece now. Ski-legs is one pair of Elk-hide Boots,
// and the plate the Warrior wore (the tabard since) has its Plate Cuirass
// under it and an Iron Helm over it, so he looks the knight he was. All go
// on the Warrior, or into the bag when that slot of his is taken. Pure: the same objects come back when there was nothing to turn.
export function migrateToWorn(body, talents = []) {
  const skis = talents.includes('ski_legs')
  const plated = body?.gear?.melee?.garb?.garbType === 'plate'
  if (!skis && !plated) return { body, talents }
  const out = body
    ? { ...body, gear: structuredClone(body.gear ?? defaultGear()), inventory: [...(body.inventory ?? [])] }
    : emptyBody()
  const put = key => {
    const { type: slot, ...payload } = makeWornContents(key)
    if (!out.gear.melee[slot]) out.gear.melee[slot] = payload
    else out.inventory.push(wornItem(slot, payload))
  }
  if (skis) put('elk')
  if (plated) { put('plate'); put('helm') }
  return { body: out, talents: skis ? talents.filter(t => t !== 'ski_legs') : talents }
}

export function garbToast(state, payload) {
  queueToast(state, { title: 'Garb found', lines: [GARB_TOAST_LINES[payload.garbType]].filter(Boolean) })
  sfx(state, 'talent-learned')
}
