// Everything the loot page (renderer/loot.html) shows, worked out from the
// game's own tables and its own roll, so the page cannot say anything the
// game does not do. Pure and DOM-free: the page builds one snapshot at load
// (`buildSnapshot`), and test/loot-page.test.js checks the arithmetic
// against rollChestLoot itself.
//
// A chest's odds depend on three things only: the loot tier of where it
// stands (1-4), who is in the party and whether Heavy steel is known (a
// category the hero cannot use shrinks to a teaser: systems/loot.js), and which kinds of
// ammunition he carries a bow for. That is 4 x 8 x 8 cases, all of them in
// the snapshot, so the page looks an answer up and never rolls.
import {
  WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, WORN_TYPES, GARB_TYPES, AMMO_KINDS,
  defaultGear, emptyAmmo, makeGarbContents, makeRangedContents, makeWornContents, makeShieldContents, makeWandContents, weaponContents,
} from '../systems/entities.js'
import { lootBands, lootTierFor, BASE_WEIGHTS } from '../systems/loot.js'
import { itemFromContents } from '../systems/inventory.js'
import { stock } from '../systems/coin.js'
import { VALUES, VENDORS, MARKUP, PAYS, PURSES, HOME_VENDORS, CITY_VENDORS, CITY_STALLS } from '../data/coin.js'
import { POWER_LINES, ARMS_LINES, SPELL_LINES } from '../data/gear-lines.js'
import { SPELLS } from '../systems/spells.js'
import { lootDepthFor } from '../wilds/layout.js'
import { WARES } from '../data/tribes.js'
import { iconSpriteFor } from '../render/icons.js'
import { SPRITES } from '../render/sprites.js'
import { NPC_SPECIES } from '../data/npcs.js'
import { TALENTS } from '../systems/talents.js'
import { WORLD_SOURCES, NOT_IN_WORLD, CREATURE_NAMES, LEAVINGS, TIER_PLACES, TALENT_FROM, COIN_NOTES, ANIMAL_NOTES } from '../data/loot-sources.js'

export const TIERS = [1, 2, 3, 4]
import { STANCES } from '../systems/inventory.js'
// who may be in the party besides the Warrior, then the talent (the bit order of every case key)
export const PARTY_KEYS = ['ranged', 'magic', 'heavy_steel']
// a bow that fires each kind of ammunition, to stand for "carries one"
const BOW_FOR = { arrow: 'shortbow', bolt: 'crossbow', stone: 'sling' }

// A depth whose loot tier is `tier` (the Wilds' own ladder: wilds/layout.js).
export const depthOfTier = tier => lootDepthFor(tier)

// A hero as the chest roll sees one: who is in the party, what it knows, the
// bows it carries. The Warrior is always in; `party` names who else has joined
// and whether Heavy steel is known.
export function heroWith({ party = [], ammo = [] } = {}) {
  const joinedClasses = ['melee', ...party.filter(k => STANCES.includes(k))]
  return { gear: defaultGear(), weapon: null, ranged: null, wand: null, ammo: emptyAmmo(),
    attackMode: 'melee', joinedClasses, talents: party.includes('heavy_steel') ? ['heavy_steel'] : [],
    inventory: ammo.map(kind => itemFromContents(makeRangedContents(BOW_FOR[kind]))) }
}

// ---- what a thing is ---------------------------------------------------------------
const AMMO_LABEL = { arrow: 'Arrows', bolt: 'Bolts', stone: 'Sling stones' }
const idOf = c => c.type === 'potion' ? 'potion' : c.type === 'ammo' ? `ammo:${c.ammoKind}` : `${c.type}:${c.gearType ?? c.weaponType}`
const iconOf = item => { const key = iconSpriteFor(item); return key ? (SPRITES[key] ?? key) : null }

const SLOT_LABEL = { weapon: 'Blade', shield: 'Shield', ranged: 'Bow', wand: 'Wand', head: 'Headwear', armor: 'Armor', boots: 'Boots', ring: 'Ring', garb: 'Garb' }
const numbersOf = (kind, d) => [
  kind === 'weapon' || kind === 'ranged' ? `${d.damage} damage` : null,
  kind === 'shield' ? `block for ${d.blockCost} breath` : null,
  kind === 'wand' ? `${SPELLS[d.spell].cost.tap} to ${SPELLS[d.spell].cost.over} breath` : null,
  kind === 'ranged' ? (d.ammoKind ? AMMO_LABEL[d.ammoKind].toLowerCase() : 'no ammunition') : null,
  d.armor > 0 ? `${d.armor} armor` : null,
  d.sprintMul > 1 ? (d.sprintMul >= 2 ? 'sprint costs double' : 'sprint costs half again') : d.sprintMul < 1 && !d.power ? 'sprint costs far less' : d.sprintMul < 1 ? 'sprint costs less' : null,
  d.heavy ? 'needs Heavy steel' : null,
  d.long ? 'two hands' : null,
].filter(Boolean)
const lineOf = (kind, key, d) =>
  kind === 'wand' ? `Casts ${SPELLS[d.spell].name}. ${SPELL_LINES[d.spell] ?? ''}`.trim()
  : WORN_TYPES[key] && kind === d.slot ? POWER_LINES[d.power] ?? null
  : ARMS_LINES[key] ?? null

const TABLES = [
  ['weapon', WEAPON_TYPES, k => ({ type: 'weapon', ...weaponContents(k) })],
  ['shield', SHIELD_TYPES, makeShieldContents],
  ['ranged', RANGED_WEAPON_TYPES, makeRangedContents],
  ['wand', WAND_TYPES, makeWandContents],
  ...['head', 'armor', 'boots', 'ring'].map(slot => [slot, Object.fromEntries(Object.entries(WORN_TYPES).filter(([, d]) => d.slot === slot)), makeWornContents]),
  ['garb', GARB_TYPES, makeGarbContents],
]

// Every piece of gear a player can come by (a cheat's sword is left out:
// data/loot-sources.js NOT_IN_WORLD): [{ id, kind, key, name, slot, line, numbers, icon, worth }].
export function gearList() {
  const out = []
  for (const [kind, table, make] of TABLES) for (const [key, d] of Object.entries(table)) {
    if (NOT_IN_WORLD.includes(`${kind}:${key}`)) continue
    const item = itemFromContents(make(key))
    out.push({ id: `${kind}:${key}`, kind, key, name: d.name, slot: SLOT_LABEL[kind], line: lineOf(kind, key, d), numbers: numbersOf(kind, d),
      icon: iconOf(item), worth: VALUES[kind]?.[key] ?? 0 })
  }
  return out
}

// ---- a chest ------------------------------------------------------------------------
// What one chest at `depth` gives this hero: the bands in roll order, each
// with its share of the roll and the chance of every thing in it. `tease`: a
// category he cannot use at all, shrunk to a fifth and offering its humblest.
// The chances of all the things, over all the bands, add up to one.
export function chestOdds(depth, hero = null) {
  const bands = lootBands(depth, hero)
  const total = bands.reduce((sum, b) => sum + b.weight, 0)
  return bands.filter(b => b.weight > 0).map(b => {
    const share = b.weight / total
    const things = new Map()
    for (const pick of b.pool) {
      const c = b.toContents(pick)
      const id = idOf(c)
      const t = things.get(id) ?? { id, n: c.count ?? c.amount ?? null, chance: 0 }
      t.chance += share / b.pool.length
      things.set(id, t)
    }
    return { name: b.name, share, tease: b.weight < BASE_WEIGHTS[b.name], things: [...things.values()] }
  })
}

// Every case a chest can be rolled in, keyed `tier|party bits|ammo bits`
// (bits in PARTY_KEYS and AMMO_KINDS order): the bands with their shares,
// teasers marked, and [thing id, chance] pairs.
export const caseKey = (tier, party, ammo) =>
  `${tier}|${PARTY_KEYS.map(k => (party.includes(k) ? 1 : 0)).join('')}|${AMMO_KINDS.map(k => (ammo.includes(k) ? 1 : 0)).join('')}`
const subsets = keys => keys.reduce((all, k) => all.flatMap(s => [s, [...s, k]]), [[]])
export function allCases() {
  const out = {}
  for (const tier of TIERS) for (const party of subsets(PARTY_KEYS)) for (const ammo of subsets(AMMO_KINDS)) {
    out[caseKey(tier, party, ammo)] = chestOdds(depthOfTier(tier), heroWith({ party, ammo }))
      .map(b => ({ n: b.name, s: b.share, t: b.tease ? 1 : 0, i: b.things.map(t => [t.id, t.chance]) }))
  }
  return out
}

// ---- shops ----------------------------------------------------------------------------
const TRADE_PLACE = kind => [
  Object.values(HOME_VENDORS).includes(kind) ? 'a village household' : null,
  Object.values(CITY_VENDORS).includes(kind) || (kind !== 'provisions' && CITY_STALLS.includes(kind)) || kind === 'provisions' ? 'Kalevanlinna' : null,
  kind === 'innkeeper' ? 'the crossroads inns' : null,
].filter(Boolean)
export function shops() {
  return Object.entries(VENDORS).map(([kind, v]) => ({
    kind, title: v.title, pays: v.pays ?? PAYS, where: TRADE_PLACE(kind),
    goods: stock(kind).map(r => ({ id: idOf(r.contents), label: r.label, price: r.price, icon: iconOf(itemFromContents(r.contents)) })),
    fare: (v.fare ?? []).map(f => ({ label: f.name, price: f.price ?? null, each: f.each ?? null, heal: f.heal ?? 0 })),
  }))
}

const wareLabel = c => {
  const n = c.count ?? 1
  const name = c.type === 'ammo' ? AMMO_LABEL[c.ammoKind] : c.type === 'potion' ? `Potion (heals ${c.amount})` : itemFromContents(c)?.name ?? c.type
  return n > 1 ? `${name} ×${n}` : name
}

// ---- the whole page's data ------------------------------------------------------------
export function buildSnapshot() {
  const veteran = heroWith({ party: PARTY_KEYS, ammo: AMMO_KINDS })
  const perTier = Object.fromEntries(TIERS.map(tier => [tier,
    Object.fromEntries(chestOdds(depthOfTier(tier), veteran).flatMap(b => b.things.map(t => [t.id, t.chance])))]))
  const sold = {}
  const stores = shops()
  for (const s of stores) for (const g of s.goods) (sold[g.id] ??= []).push({ by: s.title, price: g.price })
  const gear = gearList().map(g => ({
    ...g,
    // the chance in one chest at each tier, for a hero who can use everything and carries every bow
    tiers: TIERS.map(tier => perTier[tier][g.id] ?? 0),
    sold: sold[g.id] ?? [],
    world: WORLD_SOURCES[g.id] ?? null,
  }))
  const things = {
    potion: { name: 'Potion', note: 'heals 4', icon: iconOf({ kind: 'potion' }) },
    ...Object.fromEntries(AMMO_KINDS.map(k => [`ammo:${k}`, { name: AMMO_LABEL[k], note: 'a bundle', icon: iconOf({ kind: 'ammo', ammoKind: k }) }])),
    ...Object.fromEntries(gear.map(g => [g.id, { name: g.name, note: g.slot, icon: g.icon }])),
  }
  return {
    tiers: TIERS.map(tier => ({ tier, depth: depthOfTier(tier), ...TIER_PLACES[tier] })),
    rushTiers: [1, 2, 3, 4, 5].map(depth => ({ floor: depth, tier: lootTierFor(depth) })),
    party: PARTY_KEYS.map(k => ({ key: k, name: k === 'heavy_steel' ? TALENTS.heavy_steel.name : { ranged: 'Archer', magic: 'Mage' }[k] })),
    ammo: AMMO_KINDS.map(k => ({ key: k, name: AMMO_LABEL[k], carry: { arrow: 'bow', bolt: 'crossbow', stone: 'sling' }[k] })),
    weights: BASE_WEIGHTS,
    cases: allCases(),
    things, gear, shops: stores,
    markup: MARKUP, pays: PAYS,
    purses: Object.entries(PURSES).map(([key, [least, most, odds]]) => ({ key, name: CREATURE_NAMES[key] ?? key, least, most, odds })),
    // (a ware with `loot` holds one chest's roll, at the tier of the land the camp stands on)
    wares: WARES.map(w => ({ id: w.id, loot: !!w.loot, label: w.loot ? 'A sea chest: one chest\'s roll, unseen' : wareLabel(w.contents), price: w.price })),
    // the animals that leave meat when they die, the likeliest first (data/npcs.js `drop`)
    meat: Object.entries(NPC_SPECIES).filter(([, s]) => s.drop > 0)
      .map(([key, s]) => ({ key, name: key[0].toUpperCase() + key.slice(1), odds: s.drop, note: ANIMAL_NOTES[key] ?? null }))
      .sort((a, b) => b.odds - a.odds),
    leavings: LEAVINGS, coinNotes: COIN_NOTES,
    talents: Object.entries(TALENTS).map(([key, t]) => ({ key, name: t.name, does: t.desc, from: TALENT_FROM[key] ?? null })),
  }
}
