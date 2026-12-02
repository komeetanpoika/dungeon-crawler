// Apply a loadout override — an arena config's `player`, a timewarp
// episode's kit, or a PvP class kit (renderer/data/pvp.js), all the same
// shape. Lifted out of game.js so the PvP simulation can import it.
import { WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, GARB_TYPES, WORN_TYPES,
  weaponContents, makeRangedContents, makeWandContents, makeShieldContents, makeGarbContents, makeWornContents,
  emptyAmmo } from './entities.js'
import { gearOf, misfitsToBag, STANCES, LOADOUT_NAMES } from './inventory.js'
import { wearGarb, RETIRED_TALENT_GARB } from './garb.js'
import { TALENTS } from './talents.js'

// Apply a loadout override (arena config's `player`, or a timewarp episode's
// kit — same shape): stance/weaponType/rangedType/wandType/ammo/hp/talents/
// garb/offhand/worn, each optional. A kit that hands a class something it may
// not hold puts it in the bag and warns, as an unknown item warns.
export function applyLoadout(player, po, warn = console.warn) {
  if (!po) return
  // `stance` names the class the lone body is built as (melee the Warrior,
  // ranged the Archer, magic the Mage), as PvP's kits do. Set once, here.
  if (STANCES.includes(po.stance)) player.attackMode = po.stance
  else if (po.stance !== undefined) warn(`loadout: unknown stance "${po.stance}" — keeping the ${LOADOUT_NAMES[player.attackMode ?? 'melee']}`)
  const def = WEAPON_TYPES[po.weaponType]
  if (def) player.weapon = weaponContents(po.weaponType)
  else if (po.weaponType !== undefined) warn(`loadout: unknown player weaponType "${po.weaponType}" — keeping current weapon`)
  const rdef = RANGED_WEAPON_TYPES[po.rangedType]
  if (rdef) player.ranged = makeRangedContents(po.rangedType)
  else if (po.rangedType !== undefined) warn(`loadout: unknown player rangedType "${po.rangedType}" — no ranged weapon`)
  const wdef = WAND_TYPES[po.wandType]
  if (wdef) player.wand = makeWandContents(po.wandType)
  else if (po.wandType !== undefined) warn(`loadout: unknown player wandType "${po.wandType}" — no wand`)
  // A kit's `ammo` tops up the pool it names; kinds it leaves out stay empty.
  if (po.ammo) player.ammo = { ...emptyAmmo(), ...player.ammo, ...po.ammo }
  if (Number.isFinite(po.hp) && po.hp >= 1) {
    player.maxHp = Math.max(player.maxHp, Math.round(po.hp))
    player.hp = Math.round(po.hp)
  }
  // A kit's `talents` may still name a retired stance talent — it means the
  // garb now (`heavy_weapons` the tabard, which teaches Heavy steel where the
  // run is built: game.js startNewRun, systems/teach.js learnQuietly). `garb`
  // names garb directly.
  // (the Leather Coat was a garb once: an old kit that names it means the armor piece)
  const wear = ot => {
    if (ot === 'leather') { const { type, ...jerkin } = makeWornContents('leather'); gearOf(player, 'melee').armor ??= jerkin; return }
    if (!GARB_TYPES[ot]) { warn(`loadout: unknown garb "${ot}" — skipped`); return }
    const { type, ...payload } = makeGarbContents(ot)
    wearGarb(player, payload)
  }
  if (Array.isArray(po.talents)) {
    for (const t of po.talents) {
      if (RETIRED_TALENT_GARB[t]) wear(RETIRED_TALENT_GARB[t])
      else if (TALENTS[t]) player.talents.push(t)
      else warn(`loadout: unknown talent "${t}" — skipped`)
    }
  }
  // (`outfits`: a kit or arena config written before the rename)
  const garbKit = po.garb ?? po.outfits
  if (Array.isArray(garbKit)) garbKit.forEach(wear)
  // A kit's `offhand` ({ type, weaponType }) goes straight into the loadout
  // that takes it: blades and shields to the Warrior, wands to the Mage.
  if (po.offhand) {
    const { type, weaponType } = po.offhand
    const make = { weapon: wt => WEAPON_TYPES[wt] && weaponContents(wt), wand: wt => WAND_TYPES[wt] && handPayload(makeWandContents(wt)), shield: wt => SHIELD_TYPES[wt] && handPayload(makeShieldContents(wt)) }[type]
    const payload = make?.(weaponType)
    if (payload) gearOf(player, type === 'wand' ? 'magic' : 'melee').off = { kind: type, ...payload }
    else warn(`loadout: unknown offhand ${type}/${weaponType} — skipped`)
  }
  // A kit's `worn` dresses its characters: { melee: { head, armor, boots,
  // ring }, ranged: {...}, magic: {...} }, each a WORN_TYPES key.
  for (const [stance, pieces] of Object.entries(po.worn ?? {})) {
    if (!player.gear?.[stance]) { warn(`loadout: unknown character "${stance}" in worn — skipped`); continue }
    for (const [slot, key] of Object.entries(pieces ?? {})) {
      if (WORN_TYPES[key]?.slot !== slot) { warn(`loadout: unknown ${slot} "${key}" — skipped`); continue }
      const { type, ...payload } = makeWornContents(key)
      gearOf(player, stance)[slot] = payload
    }
  }
  for (const { stance, item } of misfitsToBag(player)) warn(`loadout: ${item.name} is not the ${LOADOUT_NAMES[stance]}'s — put in the bag`)
}

// A hand slot holds a *Contents() object minus its `type` tag — that field
// only exists to tell a floating pickup's contents apart, and equipItem /
// autoEquipOnPickup strip it the same way.
export const handPayload = contents => { const { type, ...payload } = contents; return payload }
