// The loot sack: slot-capped inventory with stacking, plus the equip rules
// between the sack and the three hand slots (player.weapon / player.ranged /
// player.wand) and the shared ammo pool (player.ammo). Pure player-state
// logic — game.js owns pickups, drops, and messages.

import {
  AMMO_CAPS, emptyAmmo, RANGED_WEAPON_TYPES, WAND_TYPES, GARB_TYPES, SHIELD_TYPES, WORN_TYPES, WORN_SLOTS,
  makeRangedContents, makeWandContents, makeGarbContents, makeShieldContents, makeWornContents, defaultGear, isSmallBlade,
} from './entities.js'
import { hasTalent } from './talents.js'

const STACKABLE_KINDS = {
  potion:      { name: 'Potion',      emoji: '🧪', extra: { amount: 4 } },
  mushroom:    { name: 'Mushroom',    emoji: '🍄', extra: {} },
  meat:        { name: 'Meat',        emoji: '🍖', extra: { heal: 1 } },   // animal drop, raw
  cooked_meat: { name: 'Cooked Meat', emoji: '🍗', extra: { heal: 4 } },   // raw meat cooked on a campfire
  lumber:      { name: 'Lumber',      emoji: '🪵', extra: {} },            // felled tree (systems/lumber.js)
  deadwood:    { name: 'Dead Wood',   emoji: '🪵', extra: {} },  // any dead tree's wood (systems/lumber.js); the hermit's fuel on the Timewarp map
  greywood:    { name: 'Grey Wood',   emoji: '🪵', extra: {} },  // the hermit's own, from his knoll's grey trees (the Wilds)
  // Leap-episode quest items: never consumable, no default panel action
  // (Drop stays available — see ui/inventory-panel-model.js sackActions).
  clapper:     { name: 'Bell Clapper', emoji: '🔔', extra: { quest: true } },
  fleece:      { name: "Lamb's Fleece", emoji: '🐑', extra: { quest: true } },
  // Adventure quest items: same carry-only rule as the leap ones.
  elk_hide:    { name: 'Elk Hide',    emoji: '🦌', extra: { quest: true } },
  tar:         { name: 'Pine Tar',    emoji: '🛢', extra: { quest: true } },
  // The Lalli tale (wilds/tale-lalli.js): what the piper asks for his flute.
  beer:        { name: 'Pint of Beer', emoji: '🍺', extra: { quest: true } },
  sausage:     { name: 'Boar Sausage', emoji: '🌭', extra: { quest: true } },
  // The Sampo of Kalevanlinna (wilds/city/sampo.js): the mill's three lost
  // pieces, the great pike's jawbone, and the Sampo made whole.
  sampo_sea:      { name: 'Sampo Wheel',      emoji: '⚙', extra: { quest: true } },
  sampo_mountain: { name: 'Sampo Grindstone', emoji: '🪨', extra: { quest: true } },
  sampo_marsh:    { name: 'Sampo Hopper',     emoji: '🏺', extra: { quest: true } },
  pike_jaw:       { name: "Pike's Jawbone",   emoji: '🦴', extra: { quest: true } },
  sampo:          { name: 'The Sampo',        emoji: '✨', extra: { quest: true } },
  herring:        { name: 'Salt Herring',     emoji: '🐟', extra: { heal: 2 } },   // what the Sampo ground for the Count
  // What coin buys at a stall or a baker's (data/coin.js): eaten like any food.
  bread:          { name: 'Rye Bread',        emoji: '🍞', extra: { heal: 2 } },
  turnip:         { name: 'Turnip',           emoji: '🥔', extra: { heal: 1 } },
}

export function makeItem(kind, count = 1) {
  const def = STACKABLE_KINDS[kind]
  return { kind, name: def.name, emoji: def.emoji, stackable: true, count, ...def.extra }
}

const HAND_EMOJI = { weapon: '⚔', ranged: '🏹', wand: '🪄', garb: '🧥', shield: '🛡', head: '⛑', armor: '🥋', boots: '🥾', ring: '💍' }

// Chest/floating `contents` -> sack item. Ammo is never a sack item — it
// goes straight into the pool (see autoEquipOnPickup) — so this returns the
// bare { kind: 'ammo', ammoKind, count } shape rather than a stackable slot.
// Unknown types return null.
//
// Ranged and wand payloads are re-derived from their tables rather than
// copied, exactly as game.js re-derives melee payloads on load. Every pickup
// passes through here, so a pre-redesign floating item persisted in an old
// caveInstances entry (a bow carrying its own `ammo`/`maxAmmo` and no
// `ammoKind`) is normalised at this one place instead of reaching tryFire as
// player.ammo[undefined]. Two consequences, both deliberate:
//   - an unknown weaponType yields null (the pickup is dropped) rather than
//     silently becoming a Shortbow the player never found. Callers must
//     tolerate null — they already had to, for unknown `type`s.
//   - a legacy `contents.ammo` count is discarded here; the pool is topped up
//     once, by the table's `bundle`, in autoEquipOnPickup. Crediting both
//     would pay a stale magazine out twice.
//
// The one field that is *not* re-derived is a ranged contents' `bundle`: the
// quiver top-up rides on the contents so it can be spent. Chest loot and
// legacy contents carry no `bundle` field and so get the table's, once; a bow
// the player dropped carries an explicit `bundle: 0` (see contentsFromItem)
// and re-credits nothing, or drop-and-repickup would be a free arrow mine.
const REBUILD = {
  ranged: [RANGED_WEAPON_TYPES, makeRangedContents],
  wand:   [WAND_TYPES, makeWandContents],
  garb: [GARB_TYPES, makeGarbContents],
  shield: [SHIELD_TYPES, makeShieldContents],
}

export function itemFromContents(contents) {
  // A coat lying in a cave saved before the rename says `outfit` / `outfitType`.
  if (contents.type === 'outfit') contents = { ...contents, type: 'garb', garbType: contents.garbType ?? contents.outfitType }
  // The Leather Coat was a garb before armor had a slot of its own: one
  // still lying in a saved cave is a Leather Jerkin when it is picked up.
  if (contents.type === 'garb' && contents.garbType === 'leather') return wornItem('armor', pieceOf('leather'))
  // A worn piece is table data: rebuilt by key, and nothing when the key is
  // unknown or belongs to another slot.
  if (WORN_SLOTS.includes(contents.type)) {
    return WORN_TYPES[contents.gearType]?.slot === contents.type ? wornItem(contents.type, pieceOf(contents.gearType)) : null
  }
  const rebuild = REBUILD[contents.type]
  if (rebuild) {
    const [table, make] = rebuild
    const key = contents.type === 'garb' ? contents.garbType : contents.weaponType
    if (!table[key]) return null
    const { type, ...payload } = make(key)
    if (type === 'ranged' && Number.isFinite(contents.bundle)) payload.bundle = contents.bundle
    return { kind: type, name: payload.name, emoji: HAND_EMOJI[type], stackable: false, payload }
  }
  if (contents.type === 'weapon') {
    const { type, ...payload } = contents
    return { kind: type, name: contents.name, emoji: HAND_EMOJI[type], stackable: false, payload }
  }
  if (contents.type === 'ammo') return { kind: 'ammo', ammoKind: contents.ammoKind, count: contents.count ?? 1 }
  if (STACKABLE_KINDS[contents.type]) return makeItem(contents.type, contents.count ?? 1)
  return null
}

export function contentsFromItem(item) {
  // A dropped bow's arrows are already in the quiver, so what hits the floor
  // is an empty weapon: bundle 0 travels with the contents and survives the
  // rebuild in itemFromContents.
  if (item.kind === 'ranged') return { ...item.payload, type: 'ranged', bundle: 0 }
  if (item.kind === 'weapon' || item.kind === 'wand' || item.kind === 'garb' || item.kind === 'shield' || WORN_SLOTS.includes(item.kind))
    return { ...item.payload, type: item.kind }
  if (item.kind === 'potion') return { type: 'potion', amount: item.amount }
  return { type: item.kind, count: item.count ?? 1 }
}

// ── Classes ─────────────────────────────────────────────────────────────────
// A character's class is its attackMode, for good: melee the Warrior, ranged
// the Archer, magic the Mage. The class name is the gear key. Main hands stay
// on the player object; gear[class] holds the offhand, the garb and the worn
// pieces (entities.js defaultGear).
export const STANCES = ['melee', 'ranged', 'magic']
export const MAIN_OF = { melee: 'weapon', ranged: 'ranged', magic: 'wand' }
export const LOADOUT_NAMES = { melee: 'Warrior', ranged: 'Archer', magic: 'Mage' }
// What an offhand may point at (Q uses one). Quest items and wood are not.
export const CONSUMABLE_KINDS = ['potion', 'mushroom', 'meat', 'cooked_meat']

export function gearOf(player, stance) {
  player.gear ??= defaultGear()
  return player.gear[stance]
}
export function loadout(player, stance = player.attackMode ?? 'melee') {
  const g = gearOf(player, stance)
  return { main: player[MAIN_OF[stance]] ?? null, off: g.off, garb: g.garb }
}
export const offhand = player => gearOf(player, player.attackMode ?? 'melee').off
export const garbOf = (player, stance) => gearOf(player, stance).garb

// What a character may hold follows its class: the Warrior blades, the
// Archer bows, the Mage wands. Garb opens nothing; it is clothing.
export const CLASS_OF_HAND = { weapon: 'melee', ranged: 'ranged', wand: 'magic' }
export const classOf = player => player.attackMode ?? 'melee'
// Heavy things are the Warrior's, once the party knows Heavy steel
// (systems/talents.js; talents are the party's, so any body may know it).
export const knowsHeavy = player => hasTalent(player, 'heavy_steel')
// The classes that have joined the party: the chest roll offers what any of
// them may hold (systems/loot.js canUse). Until the party is built (stage 2)
// that is the one body's own class.
export function partyClasses(player) {
  return player.joinedClasses ?? [classOf(player)]
}

// A heavy item needs the Warrior (`cls` is the class it would be held by),
// then Heavy steel. Null when nothing heavy stands in the way.
function heavyGate(player, payload, cls = classOf(player)) {
  if (!payload?.heavy) return null
  if (cls !== 'melee') return { ok: false, reason: 'wrong_class', whose: 'melee' }
  if (!knowsHeavy(player)) return { ok: false, reason: 'heavy' }
  return null
}

// The active offhand with a consumable pointer resolved against the sack:
// { kind:'consumable', item, count, index, slot }. Non-pointer contents
// (plan 2) come back as they are; an empty offhand is null.
export function resolveOffhand(player) {
  const off = offhand(player)
  if (!off) return null
  if (off.kind !== 'consumable') return off
  const index = (player.inventory ?? []).findIndex(i => i.kind === off.item)
  const slot = index === -1 ? null : player.inventory[index]
  return { kind: 'consumable', item: off.item, count: slot?.count ?? 0, index, slot }
}

// ── Worn pieces ─────────────────────────────────────────────────────────────
// Headwear, armor, boots and a ring: one of each per character, in
// gear[stance] beside the offhand and the garb. A piece's item kind is its
// slot's name and its payload the table row (entities.js WORN_TYPES).
const pieceOf = gearType => { const { type, ...payload } = makeWornContents(gearType); return payload }

export const wornOf = (player, slot, stance = player.attackMode ?? 'melee') => gearOf(player, stance)[slot] ?? null

export function wornItem(slot, payload) {
  return { kind: slot, name: payload.name, emoji: HAND_EMOJI[slot], stackable: false, payload: { ...payload } }
}

export function garbItem(payload) {
  return { kind: 'garb', name: payload.name, emoji: HAND_EMOJI.garb, stackable: false, payload: { ...payload } }
}

// An item offhand ({ kind:'weapon'|'wand'|'shield', ...payload }) back into a
// sack item; a consumable pointer or an empty offhand is not an item.
export function offhandItem(off) {
  if (!off || off.kind === 'consumable') return null
  const { kind, ...payload } = off
  return { kind, name: payload.name, emoji: HAND_EMOJI[kind], stackable: false, payload }
}

export function addItem(player, item) {
  if (item.stackable) {
    const slot = player.inventory.find(i => i.kind === item.kind)
    if (slot) { slot.count += item.count ?? 1; return { ok: true, stacked: true } }
  }
  if (player.inventory.length >= player.maxInventory) return { ok: false, reason: 'full' }
  player.inventory.push(item)
  return { ok: true, stacked: false }
}

// Remove one unit from the slot at `index`; returns a count-1 copy or null.
export function removeItem(player, index) {
  const slot = player.inventory[index]
  if (!slot) return null
  if (slot.stackable && slot.count > 1) { slot.count -= 1; return { ...slot, count: 1 } }
  player.inventory.splice(index, 1)
  return { ...slot }
}

// ── Equip rules ─────────────────────────────────────────────────────────────
// `slot` is where the item is going: 'main' (the class's hand), 'off',
// 'garb', 'belt' or a worn slot. Each asks the class first, then the weight:
// { ok: true } or { ok: false, reason, whose? }, where `whose` names the class
// a `wrong_class` thing belongs to. The garb slot is the one place that reads
// a garb, and only to ask whose garb it is.
export function canEquip(player, item, slot = 'main') {
  if (!item) return { ok: false, reason: 'not_equippable' }
  if (slot === 'garb') {
    if (item.kind !== 'garb') return { ok: false, reason: 'not_equippable' }
    const cls = item.payload?.cls
    return !cls || cls === classOf(player) ? { ok: true } : { ok: false, reason: 'wrong_class', whose: cls }
  }
  if (slot === 'off') return canEquipOffhand(player, item)
  if (slot === 'belt') return canEquipBelt(player, item)
  if (WORN_SLOTS.includes(slot)) return item.kind === slot ? canEquipWorn(player, item) : { ok: false, reason: 'not_equippable' }
  const whose = CLASS_OF_HAND[item.kind]
  if (!whose) return { ok: false, reason: 'not_equippable' }
  if (whose !== classOf(player)) return { ok: false, reason: 'wrong_class', whose }
  return heavyGate(player, item.payload) ?? { ok: true }
}

// A worn piece fits its own slot on any character; a heavy one (the Plate
// Cuirass) is the Warrior's, with Heavy steel, like every heavy thing.
export function canEquipWorn(player, item) {
  if (!item || !WORN_SLOTS.includes(item.kind) || !item.payload) return { ok: false, reason: 'not_equippable' }
  return heavyGate(player, item.payload) ?? { ok: true }
}

// Which item kinds each class's offhand takes beside a consumable pointer.
// The Archer's bows are two-handed, so only a belt potion rides with them;
// the Mage never swings, so a blade in that offhand would be dead weight
// (plan 3 ruling — spec §4 As built).
export const OFFHAND_KINDS = { melee: ['weapon', 'shield'], ranged: [], magic: ['wand', 'shield'] }

export function canEquipOffhand(player, item, stance = classOf(player)) {
  if (!item) return { ok: false, reason: 'not_equippable' }
  if (CONSUMABLE_KINDS.includes(item.kind)) return { ok: true }
  if (!(OFFHAND_KINDS[stance] ?? []).includes(item.kind)) return { ok: false, reason: 'not_equippable' }
  // Every non-consumable kind is judged by its payload (small blade? heavy?),
  // so a malformed item with none is refused here rather than thrown on. A
  // bare `item.payload?.` would be worse than the crash for a shield: with no
  // payload to fail either test it would sail through as equippable.
  if (!item.payload) return { ok: false, reason: 'not_equippable' }
  if (item.kind === 'weapon' && !isSmallBlade(item.payload.weaponType)) return { ok: false, reason: 'two_handed' }
  const heavy = heavyGate(player, item.payload, stance)
  if (heavy) return heavy
  // A heavy main hand needs both hands: only a consumable rides with it.
  if (player[MAIN_OF[stance]]?.heavy) return { ok: false, reason: 'two_handed' }
  return { ok: true }
}

// What a class may not hold goes to the bag, past its size if need be, so
// nothing is ever lost: an offhand item of a kind or weight that class's
// offhand does not take (a heavy shield outside the Warrior), a heavy worn
// piece outside the Warrior, a garb of another class. Only the class decides:
// the Warrior keeps his heavy things without Heavy steel. `body` is a live
// player or a saved body record (adventure.js normalizeBody, loadout.js
// applyLoadout). Returns what it moved, as [{ stance, slot, item }].
const CLASS_REASONS = ['wrong_class', 'not_equippable']
export function misfitsToBag(body) {
  const moved = []
  const toBag = (stance, slot, item) => {
    (body.inventory ??= []).push(item)
    gearOf(body, stance)[slot] = null
    moved.push({ stance, slot, item })
  }
  for (const stance of STANCES) {
    const g = body.gear?.[stance]
    if (!g) continue
    const off = offhandItem(g.off)
    if (off) {
      const r = canEquipOffhand(body, off, stance)
      if (!r.ok && CLASS_REASONS.includes(r.reason)) toBag(stance, 'off', off)
    }
    for (const slot of WORN_SLOTS) if (g[slot]?.heavy && stance !== 'melee') toBag(stance, slot, wornItem(slot, g[slot]))
    if (g.garb?.cls && g.garb.cls !== stance) toBag(stance, 'garb', garbItem(g.garb))
  }
  return moved
}

const HAND_OF_KIND = { weapon: 'weapon', ranged: 'ranged', wand: 'wand' }

const handItem = (hand, payload) =>
  ({ kind: hand, name: payload.name, emoji: HAND_EMOJI[hand], stackable: false, payload: { ...payload } })

const roomFor = (player, n) => player.inventory.length + n <= player.maxInventory

// ── The belt ──────────────────────────────────────────────────────────────
// One shared tool the swing borrows chop/mine from (lumber.js resolveTool).
// Only a melee weapon that can chop or mine fits; the belt never fights and
// is never drawn in a hand. It is no class's: anyone may hang a tool on it,
// and the heavy axe needs only Heavy steel.
export const isTool = payload => !!(payload?.chop || payload?.mine)

export function canEquipBelt(player, item) {
  if (item?.kind !== 'weapon' || !isTool(item.payload)) return { ok: false, reason: 'not_equippable' }
  if (item.payload.heavy && !knowsHeavy(player)) return { ok: false, reason: 'heavy' }
  return { ok: true }
}

export const beltItem = payload => handItem('weapon', payload)

// Sack slot `index` → belt; a held tool swaps back into the sack (net 0).
export function equipBelt(player, index) {
  const item = player.inventory[index]
  const gate = canEquipBelt(player, item)
  if (!gate.ok) return gate
  const held = player.belt
  player.belt = { ...item.payload }
  player.inventory.splice(index, 1)
  if (held) player.inventory.push(beltItem(held))
  return { ok: true, equipped: item }
}

export function unequipBelt(player) {
  if (!player.belt) return { ok: false, reason: 'not_equippable' }
  if (!roomFor(player, 1)) return { ok: false, reason: 'full' }
  player.inventory.push(beltItem(player.belt))
  player.belt = null
  return { ok: true }
}

// A heavy blade needs both hands, so an item in the Warrior's offhand goes
// back to the sack before the blade lands (a consumable pointer stays — it is
// only a pointer). Both ways into the weapon hand run through here: the panel
// (equipItem) and walking onto one (autoEquipOnPickup).
//
// `net` is the caller's own sack accounting for the swap, before this
// eviction: from the panel the incoming item leaves the sack (−1) and a held
// weapon returns (+1); a walk-onto pickup was never in the sack and lands in
// an empty hand, so it is 0. The evicted offhand adds its own +1 on top.
//
// Returns null when there is nothing to evict, `{ full: true }` when the sack
// has no slot for it (nothing is moved — the caller refuses), or
// `{ item }` with the offhand already cleared and the item left for the
// caller to push, so it lands in the sack after whatever the swap returns.
function evictOffhandForHeavy(player, payload, net = 0) {
  if (!payload?.heavy) return null
  const g = gearOf(player, 'melee')
  const item = offhandItem(g.off)
  if (!item) return null
  if (!roomFor(player, net + 1)) return { full: true }
  g.off = null
  return { item }
}

// Equip the sack slot at `index` into its main hand; a held item swaps back in.
export function equipItem(player, index) {
  const item = player.inventory[index]
  if (!item) return { ok: false, reason: 'not_equippable' }
  const gate = canEquip(player, item)
  if (!gate.ok) return gate
  const hand = HAND_OF_KIND[item.kind]
  const held = player[hand]
  const evict = hand === 'weapon' ? evictOffhandForHeavy(player, item.payload, (held ? 1 : 0) - 1) : null
  if (evict?.full) return { ok: false, reason: 'two_handed' }
  player[hand] = { ...item.payload }
  player.inventory.splice(index, 1)
  if (held) player.inventory.push(handItem(hand, held))
  if (evict) player.inventory.push(evict.item)
  return { ok: true, equipped: item }
}

// Hand → sack.
export function unequipMain(player, stance) {
  const hand = MAIN_OF[stance]
  const held = player[hand]
  if (!held) return { ok: false, reason: 'not_equippable' }
  if (!roomFor(player, 1)) return { ok: false, reason: 'full' }
  player.inventory.push(handItem(hand, held))
  player[hand] = null
  return { ok: true }
}

// Wear the bag's garb at `index` on the character being played. Garb fits
// only its own class (canEquip's 'garb' slot); a garb already worn swaps back
// into the bag (net 0). Garb gates nothing, so nothing else moves.
export function equipGarb(player, index) {
  const item = player.inventory[index]
  const gate = canEquip(player, item, 'garb')
  if (!gate.ok) return gate
  const g = gearOf(player, classOf(player))
  player.inventory.splice(index, 1)
  if (g.garb) player.inventory.push(garbItem(g.garb))
  g.garb = { ...item.payload }
  return { ok: true, equipped: item }
}

export function unequipGarb(player, stance = classOf(player)) {
  const g = gearOf(player, stance)
  if (!g.garb) return { ok: false, reason: 'not_equippable' }
  if (!roomFor(player, 1)) return { ok: false, reason: 'full' }
  player.inventory.push(garbItem(g.garb))
  g.garb = null
  return { ok: true }
}

// Wear the bag's piece at `index` on `stance` (the character being played);
// what was in that slot swaps back into the bag (net 0).
export function equipWorn(player, index, stance = player.attackMode ?? 'melee') {
  const item = player.inventory[index]
  const gate = canEquipWorn(player, item)
  if (!gate.ok) return gate
  const g = gearOf(player, stance)
  const held = g[item.kind] ?? null
  g[item.kind] = { ...item.payload }
  player.inventory.splice(index, 1)
  if (held) player.inventory.push(wornItem(item.kind, held))
  return { ok: true, equipped: item }
}

export function unequipWorn(player, slot, stance = player.attackMode ?? 'melee') {
  const g = gearOf(player, stance)
  if (!WORN_SLOTS.includes(slot) || !g[slot]) return { ok: false, reason: 'not_equippable' }
  if (!roomFor(player, 1)) return { ok: false, reason: 'full' }
  player.inventory.push(wornItem(slot, g[slot]))
  g[slot] = null
  return { ok: true }
}

// Put the sack item at `index` in `stance`'s offhand. A consumable becomes a
// pointer (the stack stays in the sack; every loadout may point at the same
// one). Anything else moves out of the sack, and a held item swaps back in.
export function equipOffhand(player, index, stance = player.attackMode ?? 'melee') {
  const item = player.inventory[index]
  const gate = canEquipOffhand(player, item, stance)
  if (!gate.ok) return gate
  const g = gearOf(player, stance)
  const held = offhandItem(g.off)
  if (CONSUMABLE_KINDS.includes(item.kind)) {
    // Pointing at a consumable while holding an item: the sack already holds
    // the consumable stack, so the returning item is a net +1.
    if (held && !roomFor(player, 1)) return { ok: false, reason: 'full' }
    if (held) player.inventory.push(held)   // the item leaves; the sack gains one, never more
    g.off = { kind: 'consumable', item: item.kind }
    return { ok: true, equipped: item }
  }
  player.inventory.splice(index, 1)
  if (held) player.inventory.push(held)
  g.off = { kind: item.kind, ...item.payload }
  return { ok: true, equipped: item }
}

export function unequipOffhand(player, stance = player.attackMode ?? 'melee') {
  const g = gearOf(player, stance)
  const held = offhandItem(g.off)
  if (held) {
    if (!roomFor(player, 1)) return { ok: false, reason: 'full' }
    player.inventory.push(held)
  }
  g.off = null
  return { ok: true }
}

// The quiver/pouch pool (player.ammo, see entities.js AMMO_KINDS/AMMO_CAPS).
// Lazily created so a plain `{}` player object still works — callers never
// need to seed player.ammo themselves.
export function addAmmo(player, ammoKind, count) {
  if (!player.ammo) player.ammo = emptyAmmo()
  // An unknown (or missing) kind adds nothing rather than writing
  // `undefined: NaN` into the pool — Math.min(undefined, n) is NaN, and a NaN
  // slot would poison every later add and read for that kind.
  const cap = AMMO_CAPS[ammoKind]
  if (cap === undefined) return 0
  const before = player.ammo[ammoKind] ?? 0
  const after = Math.min(cap, before + count)
  player.ammo[ammoKind] = after
  return after - before
}

export function spendAmmo(player, ammoKind, n = 1) {
  if (!player.ammo) player.ammo = emptyAmmo()
  const have = player.ammo[ammoKind] ?? 0
  if (have < n) return false
  player.ammo[ammoKind] = have - n
  return true
}

// Walk-onto pickup policy:
// - ammo bundles (mined stone, dropped ammo) go straight into the pool —
//   never a sack slot.
// - a ranged pickup's bundle tops the pool up first (0 for a bow the player
//   dropped, so nothing is credited and game.js floats nothing); a carried twin
//   (hand or sack) then absorbs the weapon itself (discarded, ammo-only);
//   otherwise an empty allowed hand equips it, else it goes to the sack.
// - a wand: empty allowed hand -> equip; otherwise -> sack (no merging —
//   wands have no ammo to pool, so a duplicate is just a spare).
export function autoEquipOnPickup(player, item) {
  if (item.kind === 'ammo') {
    const added = addAmmo(player, item.ammoKind, item.count)
    return { ok: true, equipped: false, ammo: added, ammoKind: item.ammoKind }
  }
  if (item.kind === 'ranged') {
    const ammoKind = item.payload.ammoKind
    const added = addAmmo(player, ammoKind, item.payload.bundle ?? 0)
    const wt = item.payload.weaponType
    if (player.ranged?.weaponType === wt)
      return { ok: true, equipped: false, merged: 'hand', ammo: added, ammoKind }
    if (player.inventory.some(i => i.kind === 'ranged' && i.payload.weaponType === wt))
      return { ok: true, equipped: false, merged: 'sack', ammo: added, ammoKind }
    // The bundle rides on every successful ranged outcome, merged or not, so
    // game.js can float "+n" for a first bow just as it does for a duplicate.
    if (!player.ranged && canEquip(player, item).ok) {
      player.ranged = { ...item.payload }
      return { ok: true, equipped: true, ammo: added, ammoKind }
    }
    const r = addItem(player, item)
    return r.ok ? { ok: true, equipped: false, ammo: added, ammoKind } : r
  }
  if (item.kind === 'garb') {
    const ot = item.payload.garbType
    const owned = STANCES.some(s => gearOf(player, s).garb?.garbType === ot)
      || player.inventory.some(i => i.kind === 'garb' && i.payload.garbType === ot)
    if (owned) return { ok: true, equipped: false, merged: 'garb' }
    // Worn only by the character being played, and only their own class's
    // garb into a bare slot; anything else waits in the bag.
    const g = gearOf(player, classOf(player))
    if (!g.garb && canEquip(player, item, 'garb').ok) {
      g.garb = { ...item.payload }
      return { ok: true, equipped: true, garb: true }
    }
    const r = addItem(player, item)
    return r.ok ? { ok: true, equipped: false } : r
  }
  // A worn piece goes straight on the character being played when that slot
  // of theirs is bare (and they can lift it); otherwise into the bag.
  if (WORN_SLOTS.includes(item.kind)) {
    const g = gearOf(player, player.attackMode ?? 'melee')
    if (!g[item.kind] && canEquipWorn(player, item).ok) {
      g[item.kind] = { ...item.payload }
      return { ok: true, equipped: true, worn: true }
    }
    const r = addItem(player, item)
    return r.ok ? { ok: true, equipped: false } : r
  }
  if (item.kind === 'wand') {
    if (!player.wand && canEquip(player, item).ok) {
      player.wand = { ...item.payload }
      return { ok: true, equipped: true }
    }
    const r = addItem(player, item)
    return r.ok ? { ok: true, equipped: false } : r
  }
  const hand = item.kind === 'weapon' ? 'weapon' : null
  if (hand && !player[hand] && canEquip(player, item).ok) {
    // A walked-onto heavy blade frees the offhand exactly as the panel does.
    // With no sack slot for what the offhand held, nothing moves and the blade
    // goes to the sack like any other pickup — the alternative would be a
    // raised shield beside a two-handed weapon.
    const evict = evictOffhandForHeavy(player, item.payload)
    if (!evict?.full) {
      player[hand] = { ...item.payload }
      if (evict) player.inventory.push(evict.item)
      return { ok: true, equipped: true }
    }
  }
  const r = addItem(player, item)
  return r.ok ? { ok: true, equipped: false } : r
}

export const EQUIP_FAIL_MESSAGES = {
  heavy: 'Too heavy — I lack the strength.',
  not_equippable: "I can't wield that.",
  two_handed: 'I need both hands for that.',
  full: 'My pack is full.',
}

// What the hero says when an equip is refused: a thing of another class
// names whose it is, in the speaker's voice.
export function equipFailMessage(r) {
  if (r.reason === 'wrong_class') return `That's for the ${LOADOUT_NAMES[r.whose]}.`
  return EQUIP_FAIL_MESSAGES[r.reason] ?? "Can't equip that."
}
