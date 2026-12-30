// Adventure progression: twelve open maps chained by depth (see open-maps.js).
// A map's waystone leads onward only when every one of its dungeons has been
// finished — recorded here permanently, so the cave reset timer never
// re-locks a map and dying after a boss kill keeps the credit.
import { OPEN_MAPS } from '../data/open-maps.js'
import { ADVENTURE_DEPTH } from '../data/levels.js'
import { DAY_START } from '../data/weather.js'
import { WAND_TYPES, RANGED_WEAPON_TYPES, makeWandContents, makeRangedContents, emptyAmmo,
  GARB_TYPES, makeGarbContents, defaultGear, WEAPON_TYPES, weaponContents, SHIELD_TYPES, makeShieldContents, SACK_BASE,
  WORN_SLOTS, WORN_TYPES, makeWornContents } from './entities.js'
import { itemFromContents, OFFHAND_KINDS, offhandItem, wornItem, misfitsToBag } from './inventory.js'
import { migrateTalentsToGarb, migrateToWorn, wearBaggedGarb, joinedFromGarb } from './garb.js'
import { taughtBy } from './teach.js'
import { normalizeParty } from './party.js'
import { coinsOf } from './coin.js'

// Item offhands are table data like the hands: rebuilt by kind, dropped when
// the table has never heard of them. A consumable pointer is copied as-is.
const OFFHAND_REBUILD = {
  weapon: wt => WEAPON_TYPES[wt] ? weaponContents(wt) : null,
  wand:   wt => WAND_TYPES[wt] ? (({ type, ...p }) => p)(makeWandContents(wt)) : null,
  shield: wt => SHIELD_TYPES[wt] ? (({ type, ...p }) => p)(makeShieldContents(wt)) : null,
}
function normalizeOffhand(off) {
  if (!off) return null
  if (off.kind === 'consumable') return typeof off.item === 'string' ? { kind: 'consumable', item: off.item } : null
  const payload = OFFHAND_REBUILD[off.kind]?.(off.weaponType) ?? null
  return payload ? { kind: off.kind, ...payload } : null
}

// What a save keeps of the body that is played, as copies (game.js persistRun; pocket/life-save.js).
export const bodyRecord = player => ({
  weapon: player.weapon ? { ...player.weapon } : null,
  ranged: player.ranged ? { ...player.ranged } : null,
  wand: player.wand ? { ...player.wand } : null,
  // The quiver travels with the body, not with any one bow.
  ammo: { ...emptyAmmo(), ...(player.ammo ?? {}) },
  inventory: player.inventory.map(i => i.payload ? { ...i, payload: { ...i.payload } } : { ...i }),
  // Per-loadout gear and the shared belt travel with the body too.
  gear: structuredClone(player.gear ?? defaultGear()),
  belt: player.belt ? { ...player.belt } : null,
  // The purse (systems/coin.js): absent until the first coin is had.
  ...(Number.isFinite(player.coins) ? { coins: coinsOf(player) } : {}),
})

// The traveling body's wands-and-bows redesign (Task 1): the ranged hand
// gains a `wand` sibling and ammo moves off the weapon into a shared
// `ammo` pool by kind. A pre-redesign body might still have `ranged` set to
// a wand (wands used to be ranged weapons) or a bow carrying its own
// `ammo`/`maxAmmo` — fold those into the new shape here rather than at every
// read site. Sack items follow the same rule for the wand case. Additive
// and idempotent: normalizing an already-current body is a no-op, and an
// unrecognised weaponType is dropped instead of crashing later.
export function normalizeBody(body) {
  if (body == null) return null
  const out = { ...body }
  out.wand ??= null
  // The bag grew from 10 to SACK_BASE: a save from before keeps its bonus slots on top.
  if (Number.isFinite(out.maxInventory) && out.maxInventory < SACK_BASE) out.maxInventory += SACK_BASE - 10
  out.ammo = { ...emptyAmmo(), ...(out.ammo ?? {}) }
  if (out.ranged) {
    const wt = out.ranged.weaponType
    if (WAND_TYPES[wt]) {
      out.wand = makeWandContents(wt)
      out.ranged = null
    } else if (RANGED_WEAPON_TYPES[wt]) {
      // (a bow that draws on no quiver, the Blowpipe, has no kind to credit)
      if (RANGED_WEAPON_TYPES[wt].ammoKind) out.ammo[RANGED_WEAPON_TYPES[wt].ammoKind] += out.ranged.ammo ?? 0
      out.ranged = makeRangedContents(wt)
    } else {
      out.ranged = null   // unknown weapon type — drop rather than crash
    }
  }
  // Sack bows get the same treatment as the held one: a legacy payload kept
  // as-is would carry `ammo`/`maxAmmo` and no `ammoKind`, so equipping it
  // would leave tryFire reading player.ammo[undefined] forever. Rebuild the
  // payload from the table (via itemFromContents, the one place every pickup
  // is normalised) and bank the old on-weapon count into the pool once.
  out.inventory = (out.inventory ?? []).map(item => {
    // Worn pieces are table data: rebuilt by key, an unknown one dropped. A
    // Leather Coat from before armor had a slot is a Leather Jerkin
    // (itemFromContents knows both).
    if (WORN_SLOTS.includes(item.kind)) return itemFromContents({ type: item.kind, gearType: item.payload?.gearType })
    // A garb is table data as well: rebuilt by key, an unknown key dropped.
    // `outfit` / `outfitType` are what saves from before the rename call it.
    if (item.kind === 'garb' || item.kind === 'outfit') return itemFromContents({ type: 'garb', garbType: item.payload?.garbType ?? item.payload?.outfitType })
    // Sack wands are rebuilt from the table too, and an unrecognised one is
    // dropped rather than handed to makeWandContents — its `weaponType ?
    // weaponType : 'sparkwand'` fallback would silently mint a Spark Wand the
    // player never found, which is exactly what the ranged branch refuses to do.
    if (item.kind === 'wand') {
      const wt = item.payload?.weaponType
      return WAND_TYPES[wt] ? itemFromContents(makeWandContents(wt)) : null
    }
    // Sack shields are table data too (blockCost is tuning, not run state), so
    // a saved one is rebuilt rather than copied and an unknown type dropped —
    // the same rule the offhand shield already follows in normalizeOffhand.
    if (item.kind === 'shield') {
      const wt = item.payload?.weaponType
      return SHIELD_TYPES[wt] ? itemFromContents(makeShieldContents(wt)) : null
    }
    if (item.kind !== 'ranged') return item
    const wt = item.payload?.weaponType
    if (WAND_TYPES[wt]) return itemFromContents(makeWandContents(wt))
    if (!RANGED_WEAPON_TYPES[wt]) return null   // unknown weapon type — drop
    if (RANGED_WEAPON_TYPES[wt].ammoKind) out.ammo[RANGED_WEAPON_TYPES[wt].ammoKind] += item.payload.ammo ?? 0
    return itemFromContents(makeRangedContents(wt))
  }).filter(Boolean)
  // Per-loadout gear (2026-09-17): garb pieces are table data and are rebuilt
  // like the hands; an unknown garbType is dropped. Item offhands are also
  // rebuilt from their tables; consumable pointers are copied as-is.
  const gear = defaultGear()
  for (const stance of Object.keys(gear)) {
    const g = out.gear?.[stance]
    if (!g) continue
    // (`outfit` / `outfitType`: a save from before the rename)
    const worn = g.garb ?? g.outfit
    const ot = worn?.garbType ?? worn?.outfitType
    if (GARB_TYPES[ot]) { const { type, ...payload } = makeGarbContents(ot); gear[stance].garb = payload }
    else gear[stance].garb = null
    // The four worn slots: rebuilt by key; a key the table does not know, or
    // one that belongs to another slot, leaves the slot bare.
    for (const slot of WORN_SLOTS) {
      const key = g[slot]?.gearType
      if (WORN_TYPES[key]?.slot === slot) { const { type, ...payload } = makeWornContents(key); gear[stance][slot] = payload }
    }
    // A Leather Coat worn as a garb (before armor had a slot) is this
    // character's Leather Jerkin, or goes to the bag if he has armor on.
    if (ot === 'leather') {
      const { type, ...jerkin } = makeWornContents('leather')
      if (!gear[stance].armor) gear[stance].armor = jerkin
      else out.inventory.push(wornItem('armor', jerkin))
    }
    const off = normalizeOffhand(g.off)
    // Enforce OFFHAND_KINDS on load: if an item offhand's kind is not in
    // the stance's allowlist, move it to inventory rather than lose it.
    if (off && off.kind !== 'consumable' && !(OFFHAND_KINDS[stance] ?? []).includes(off.kind)) {
      out.inventory.push(offhandItem(off))
      gear[stance].off = null
    } else {
      gear[stance].off = off
    }
  }
  out.gear = gear
  out.belt = WEAPON_TYPES[out.belt?.weaponType] ? weaponContents(out.belt.weaponType) : null
  return out
}

export function dungeonLabels(mapData) {
  return [...new Set(mapData.pois.filter(p => p.kind === 'dungeon_entrance').map(p => p.label))]
}

export function freshProgress() {
  return { mapDepth: ADVENTURE_DEPTH, cleared: {} }
}

// Record a finished dungeon; duplicates are ignored.
export function markCleared(progress, mapName, label) {
  const list = progress.cleared[mapName] ??= []
  if (!list.includes(label)) list.push(label)
}

export function isMapComplete(progress, mapData) {
  const done = progress.cleared[mapData.name] ?? []
  return dungeonLabels(mapData).every(l => done.includes(l))
}

// The chain follows depth order but skips the leap maps — those belong to
// timewarp mode now; null past the last map or off the chain entirely.
export function nextMapDepth(depth) {
  const depths = Object.keys(OPEN_MAPS).map(Number).sort((a, b) => a - b).filter(d => !OPEN_MAPS[d].leap)
  const i = depths.indexOf(Number(depth))
  return i >= 0 && i + 1 < depths.length ? depths[i + 1] : null
}

// Save-file shapes: v1 was the bare caves map ({mapName: {label: instance}});
// v2 added { caves, progress }; v3 adds learned talents and the traveling
// body (hands + sack); v4 adds npcs ({mapName: {dead, hostile}}) — wiped on
// player death; v5 adds felled ({mapName: ['x,y']}) — permanent, not wiped
// on death. v6 adds leaps ({mapName: {flags}}) and shifts pre-v6 mapDepth >= 8
// by +3 (three leap maps inserted at 8-10); save.v6 marks the shift done.
// v7 splits the modes: leap maps leave the adventure chain (a mapDepth of
// 8-10 moves to 11), progress.visited lists every map reached (seeded with
// the non-leap maps at or below mapDepth), and the leaps record is only kept
// for seeding the separate timewarp save.
// The weather clock (`clock`, seconds into the day) is additive with a default.
// `quests` ({ [mapName]: { flags } }) is additive with a default, like the
// weather clock — permanent, and untouched by the death wipe (resetNpcs).
// v8 moves per-loadout gear (`gear`, `belt`) onto the body and migrates the
// retired stance talents to their worn garb (systems/garb.js).
// v9 turns what became worn pieces into them, once: Ski-legs into Elk-hide
// Boots and the Warrior's plate into the tabard with a Plate Cuirass
// (garb.js migrateToWorn). The four worn slots themselves need no step:
// normalizeBody gives every body them, and rebuilds them, on each load.
// Fixed classes (2026-12-02) need no flag either: on every load the old
// `outfit` names read as garb and what a class may not hold goes to the bag
// (normalizeBody), and what the body holds teaches its talent (after v9).
// v10 brings the Archer and the Mage into the party of a save that owns the
// Ranger's Coat or the Mage's Robe, and puts a bagged coat or robe on (once).
// Migration is additive — missing fields default.
export function normalizeAdventureSave(raw) {
  const base = (raw && typeof raw === 'object' && raw.progress) ? { ...raw }
    : (raw && typeof raw === 'object' && !raw.caves) ? { caves: raw, progress: freshProgress() }
    : { caves: {}, progress: freshProgress() }
  base.talents ??= []
  base.body = normalizeBody(base.body ?? null)
  base.gates ??= {}
  base.npcs ??= {}
  base.felled ??= {}
  base.leaps ??= {}
  base.quests ??= {}   // { [mapName]: { flags } } — Adventure quest story flags
  base.clock ??= DAY_START   // seconds into the in-game day (systems/weather.js)
  if (!base.v6) {
    if (base.progress.mapDepth >= 8) base.progress.mapDepth += 3
    base.v6 = true
  }
  if (!base.v7) {
    if (base.progress.mapDepth >= 8 && base.progress.mapDepth <= 10) base.progress.mapDepth = 11
    base.v7 = true
  }
  base.progress.visited ??= Object.keys(OPEN_MAPS).map(Number)
    .filter(d => !OPEN_MAPS[d].leap && d <= base.progress.mapDepth)
    .sort((a, b) => a - b)
    .map(d => OPEN_MAPS[d].name)
  // v8: the stance talents became garb (systems/garb.js). A body is
  // conjured if the save had talents but no body yet.
  if (!base.v8) {
    const m = migrateTalentsToGarb(base.body, base.talents)
    base.body = m.body
    base.talents = m.talents
    base.v8 = true
  }
  if (!base.v9) {
    const m = migrateToWorn(base.body, base.talents)
    base.body = m.body
    base.talents = m.talents
    base.v9 = true
  }
  // Fixed classes (2026-12-02): what a character may no longer hold goes to
  // the bag, even past its size: a Mage's Kite Shield, the Plate Cuirass on
  // the Archer or the Mage, as the tabard once allowed. After v9, before the
  // teaching. Idempotent.
  if (base.body) misfitsToBag(base.body)
  // What the body holds teaches (systems/teach.js): a save that owns the
  // Knight's Tabard knows Heavy steel. Every load, no flag: a talent known is
  // not taught again.
  const taught = taughtBy({ ...base.body, talents: base.talents })
  if (taught.length) base.talents = [...base.talents, ...taught]
  // Who has joined the party (systems/party.js). Every load, no flag.
  base.party = normalizeParty(base.party)
  // v10 (once): a save that owns the Ranger's Coat or the Mage's Robe brings
  // the Archer or the Mage in, and a coat or robe in the bag is put on. The
  // keys it brought in are kept as `joinedNews` (only when there are any),
  // for the toast on that load (game.js startNewRun, which deletes it).
  if (!base.v10) {
    if (base.body) base.body = wearBaggedGarb(base.body)
    const had = ['melee', ...(base.party?.joined ?? [])]
    base.party = normalizeParty(joinedFromGarb(base.body, base.party))
    const news = (base.party?.joined ?? []).filter(k => !had.includes(k))
    if (news.length) base.joinedNews = news
    base.v10 = true
  }
  return base
}

export function npcRecordFor(save, mapName) {
  const r = save.npcs?.[mapName]
  return { dead: [...(r?.dead ?? [])], hostile: !!r?.hostile }
}

// dead = every declared spawn id with no living npc entity behind it.
export function recordNpcState(save, mapName, spawnIds, entities, wrath) {
  const alive = new Set(entities.filter(e => e.type === 'npc').map(e => e.id))
  save.npcs[mapName] = { dead: spawnIds.filter(id => !alive.has(id)), hostile: !!wrath }
}

// Groundhog Day: the player's death forgets every map's dead and wrath.
export function resetNpcs(save) {
  save.npcs = {}
}

export function recordVisit(progress, mapName) {
  progress.visited ??= []
  if (!progress.visited.includes(mapName)) progress.visited.push(mapName)
}

// The waystone's destination list: every visited (non-leap) map in depth
// order, plus the next chain map once the frontier — the deepest visited
// map — has all its dungeons finished. The gate rides on the frontier only;
// visited maps are always hoppable.
export function waystoneDestinations(save) {
  const visited = save.progress.visited ?? []
  const depths = Object.keys(OPEN_MAPS).map(Number).sort((a, b) => a - b)
    .filter(d => !OPEN_MAPS[d].leap && visited.includes(OPEN_MAPS[d].name))
  const frontier = depths[depths.length - 1]
  const next = frontier != null ? nextMapDepth(frontier) : null
  if (next !== null && isMapComplete(save.progress, OPEN_MAPS[frontier])) depths.push(next)
  return depths.map(d => ({ depth: d, title: OPEN_MAPS[d].title }))
}
