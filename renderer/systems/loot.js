// What a chest holds. Two things shape the roll: the level's difficulty rung
// (`lootTier`, data/levels.js) picks the pool, and who is in the party
// decides whether a category is worth offering at all.
//
// The party rule exists because the three weapon categories are each one
// class's — bows the Archer's, wands the Mage's, blades the Warrior's, and
// heavy things the Warrior's once Heavy steel is known (see canEquip) — and an
// Adventure run starts as the Warrior alone. A chest that
// rolls a Storm Wand on the first map is not a reward, it is a slot in the
// sack the player cannot empty. So a category nobody in the party can use
// keeps only a fifth of its weight and offers the humblest example of its
// kind: enough to hint that bows exist, not enough to bury the run in gear.
// A bow teaser is not wasted even so — a pickup's arrow bundle reaches the
// pool whether or not the weapon can be equipped (autoEquipOnPickup).
//
// Shields ride alongside melee (one pick in five), and the four kinds of
// worn piece (armor, headwear, boots, rings: entities.js WORN_TYPES) have a
// small band each, on the same tiered-pool ladder as the weapons. A tier
// with no pool for a band gives it no weight: the first maps roll no armor,
// boots or rings. The three story garb (ranger, robe, the tabard) and
// the elder's Elk-hide Boots are never rolled — they come from the world
// (systems/garb.js, systems/quests/clearings.js).
import { weaponContents, makeRangedContents, makeWandContents, makeShieldContents, makeWornContents, AMMO_KINDS } from './entities.js'
import { canEquip, itemFromContents, partyClasses, knowsHeavy } from './inventory.js'
import { WORN_SLOTS } from './entities.js'
import { LEVEL_CONFIG } from '../data/levels.js'

// Four rungs, one per pool. Every tier's melee and ranged row holds
// something a Warrior without Heavy steel can lift; a row nobody in the party
// can use falls to the teaser rule below (wands and bows without the Mage or
// the Archer still do). A rung is a spread of ways to fight, not a ladder of damage:
// the plain blade of a tier sits beside the odd ones.
export const MELEE_POOLS = {
  1: ['dagger', 'sword', 'spear'],
  2: ['sword', 'longsword', 'spear', 'rapier', 'fang', 'whip'],
  3: ['longsword', 'axe', 'rapier', 'whip', 'scythe', 'rimeblade', 'maul'],
  4: ['axe', 'longsword', 'maul', 'scythe', 'rimeblade', 'leechblade'],
}
export const RANGED_POOLS = {
  1: ['sling', 'shortbow'],
  2: ['shortbow', 'hunterbow', 'bolas', 'blowpipe'],
  3: ['hunterbow', 'longbow', 'splitbow', 'ricochet', 'bolas', 'blowpipe'],
  4: ['longbow', 'splitbow', 'crossbow', 'hawkbow', 'repeater', 'ricochet'],
}
export const WAND_POOLS = {
  1: ['sparkwand'],
  2: ['sparkwand', 'frostwand', 'siphonwand'],
  3: ['frostwand', 'firewand', 'bramblewand', 'undertowwand', 'sleepwand', 'siphonwand'],
  4: ['firewand', 'bramblewand', 'blinkwand', 'stormwand', 'swapwand', 'wardwand', 'sleepwand'],
}
// Shields have a band of their own; the kite and the tower shield need the
// Warrior with Heavy steel, and a party without it is offered the rest of the rung.
export const SHIELD_POOLS = {
  1: ['buckler'],
  2: ['buckler', 'targe'],
  3: ['buckler', 'kite', 'spiked', 'targe'],
  4: ['kite', 'tower', 'mirror', 'spiked'],
}
// Worn pieces (entities.js WORN_TYPES keys). A missing rung is a band that
// does not roll at that tier: the first maps are for learning the sack, not
// filling it. The Plate Cuirass is heavy, so it is offered only to a party
// whose Warrior knows Heavy steel (canUse); the mail beside it keeps the band
// at full weight.
export const ARMOR_POOLS = {
  2: ['leather', 'gambeson'],
  3: ['leather', 'chain', 'gambeson', 'bearskin', 'silks', 'shadow'],
  4: ['chain', 'plate', 'trophy', 'runecloak', 'bearskin', 'shadow', 'silks'],
}
export const HEAD_POOLS = {
  1: ['cap'],
  2: ['cap', 'cloth', 'owl'],
  3: ['helm', 'cloth', 'horned', 'owl', 'wolf', 'mask', 'fool'],
  4: ['helm', 'horned', 'thorncrown', 'circlet', 'wolf', 'mask', 'fool'],
}
export const BOOTS_POOLS = {
  2: ['wayfarer', 'bog'],
  3: ['wayfarer', 'ironshod', 'bog', 'softsole', 'hare'],
  4: ['ironshod', 'hare', 'softsole', 'ember', 'clogs'],
}
export const RING_POOLS = {
  3: ['breath', 'miser', 'rime', 'jackdaw', 'moon'],
  4: ['breath', 'miser', 'mending', 'smith', 'blood', 'embers', 'echo', 'glass', 'dawn', 'moon'],
}
// Ammo is not tiered: a bundle is only ever worth finding when the player
// carries a bow that fires it, and that ownership is the better gate.
const AMMO_COUNTS = { arrow: 10, bolt: 6, stone: 15 }

// Relative band weights. A locked category keeps TEASER of its own weight and
// whatever is left is renormalised over the survivors — so on the first map,
// where bows, wands and ammo are all out of reach, potions and melee split
// nearly the whole roll between them. Worn pieces are 19 of a veteran's
// hundred in all (armor 6, headwear 5, boots 4, rings 4), taken a little
// from every other band: there is a wardrobe to find now.
export const BASE_WEIGHTS = { potion: 24, melee: 15, shield: 4, ranged: 13, wand: 13, ammo: 12, armor: 6, head: 5, boots: 4, ring: 4 }
const TEASER = 0.2

function pick(pool, rng) {
  return pool[Math.min(Math.floor(rng() * pool.length), pool.length - 1)]
}

export function lootTierFor(depth) {
  return LEVEL_CONFIG.find(c => c.depth === depth)?.lootTier ?? 1
}

// Whether someone in the party may hold this: each joined class is asked in
// turn (partyClasses). A null player means "no run to ask" — treat everything
// as usable, so a call site with no player to hand behaves as it did before
// the gear gate entered the roll.
function canUse(player, contents) {
  if (!player) return true
  const classes = partyClasses(player)
  // Shields keep their own rule rather than routing through canEquip's
  // 'off' slot: canEquipOffhand also refuses a shield beside a heavy main
  // hand, which should not keep a shield out of the loot pool — only the
  // weight matters here, and heavy is the Warrior's with Heavy steel.
  if (contents.type === 'shield') return !contents.heavy || (classes.includes('melee') && knowsHeavy(player))
  const item = itemFromContents(contents)
  if (!item) return true
  // A worn piece is judged for its own slot (a heavy one is the Warrior's).
  const slot = WORN_SLOTS.includes(item.kind) ? item.kind : 'main'
  return classes.some(cls => canEquip({ ...player, attackMode: cls }, item, slot).ok)
}

// The ammo kinds the player actually owns a bow for, hand or sack, in
// AMMO_KINDS order so the roll is stable. A null player owns every kind.
function ammoKindsFor(player) {
  if (!player) return [...AMMO_KINDS]
  const held = [player.ranged, ...(player.inventory ?? [])
    .filter(i => i.kind === 'ranged').map(i => i.payload)]
  const kinds = new Set(held.filter(Boolean).map(w => w.ammoKind))
  return AMMO_KINDS.filter(k => kinds.has(k))
}

// One weapon category's band: the tier's pool minus what the player cannot
// wield. Emptied entirely, the category is locked — a fifth of the weight,
// drawn from tier 1 instead.
function weaponBand(name, pools, tier, player, toContents) {
  const usable = pools[tier].filter(wt => canUse(player, toContents(wt)))
  return usable.length
    ? { name, weight: BASE_WEIGHTS[name], pool: usable, toContents }
    : { name, weight: BASE_WEIGHTS[name] * TEASER, pool: pools[1], toContents }
}

// A worn slot's band: the tier's pool minus what the player cannot wear. No
// pool at this tier, no band; a pool he can wear none of teases the lowest
// rung's pieces at a fifth of the weight, as a weapon band does.
function wornBand(name, pools, tier, player) {
  const pool = pools[tier] ?? []
  if (!pool.length) return { name, weight: 0, pool, toContents: makeWornContents }
  const usable = pool.filter(key => canUse(player, makeWornContents(key)))
  const lowest = pools[Math.min(...Object.keys(pools).map(Number))]
  return usable.length
    ? { name, weight: BASE_WEIGHTS[name], pool: usable, toContents: makeWornContents }
    : { name, weight: BASE_WEIGHTS[name] * TEASER, pool: lowest, toContents: makeWornContents }
}

const meleeContents = wt => ({ type: 'weapon', ...weaponContents(wt) })

// The bands of a chest at this depth for this player, in roll order:
// [{ name, weight, pool, toContents }]. rollChestLoot rolls over them; the
// tests and tools/verify-loot.mjs read them.
export function lootBands(depth, player = null) {
  const tier = lootTierFor(depth)
  const ammoKinds = ammoKindsFor(player)
  return [
    { name: 'potion', weight: BASE_WEIGHTS.potion, pool: [null], toContents: () => ({ type: 'potion', amount: 4 }) },
    weaponBand('melee',  MELEE_POOLS,  tier, player, meleeContents),
    weaponBand('shield', SHIELD_POOLS, tier, player, makeShieldContents),
    weaponBand('ranged', RANGED_POOLS, tier, player, makeRangedContents),
    weaponBand('wand',   WAND_POOLS,   tier, player, makeWandContents),
    { name: 'ammo', weight: ammoKinds.length ? BASE_WEIGHTS.ammo : 0, pool: ammoKinds,
      toContents: k => ({ type: 'ammo', ammoKind: k, count: AMMO_COUNTS[k] }) },
    wornBand('armor', ARMOR_POOLS, tier, player),
    wornBand('head',  HEAD_POOLS,  tier, player),
    wornBand('boots', BOOTS_POOLS, tier, player),
    wornBand('ring',  RING_POOLS,  tier, player),
  ]
}

export function rollChestLoot(depth, rng = Math.random, player = null) {
  const bands = lootBands(depth, player)
  const total = bands.reduce((sum, b) => sum + b.weight, 0)
  let r = rng() * total
  for (const band of bands) {
    if (band.weight > 0 && r < band.weight) return band.toContents(pick(band.pool, rng))
    r -= band.weight
  }
  return { type: 'potion', amount: 4 }   // unreachable: the potion band is never zero
}
