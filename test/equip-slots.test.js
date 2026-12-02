import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  itemFromContents, makeItem, addItem, canEquip, equipItem, equipGarb, unequipGarb, unequipMain,
  equipOffhand, unequipOffhand, autoEquipOnPickup, EQUIP_FAIL_MESSAGES, loadoutAvailable, resolveOffhand,
} from '../renderer/systems/inventory.js'
import { makePlayer, makeGarbContents, makeRangedContents, makeWandContents, weaponContents } from '../renderer/systems/entities.js'
import { gearWearing, plainGarbItem } from './helpers/garb.js'

const mk = (over = {}) => ({ ...makePlayer(1, 1), ...over })
const garb = ot => ot === 'plain' ? plainGarbItem() : itemFromContents(makeGarbContents(ot))
const weapon = wt => itemFromContents({ type: 'weapon', ...weaponContents(wt) })

describe('main-hand gates read the garb', () => {
  it('a bow needs the coat, a wand the robe, an axe the plate', () => {
    const bare = mk()
    assert.deepEqual(canEquip(bare, itemFromContents(makeRangedContents('shortbow'))), { ok: false, reason: 'not_learned' })
    assert.deepEqual(canEquip(bare, itemFromContents(makeWandContents('sparkwand'))), { ok: false, reason: 'not_learned' })
    assert.deepEqual(canEquip(bare, weapon('axe')), { ok: false, reason: 'heavy' })
    const dressed = mk({ gear: gearWearing('ranger', 'robe', 'plate') })
    assert.equal(canEquip(dressed, itemFromContents(makeRangedContents('shortbow'))).ok, true)
    assert.equal(canEquip(dressed, itemFromContents(makeWandContents('sparkwand'))).ok, true)
    assert.equal(canEquip(dressed, weapon('axe')).ok, true)
  })
  it('the crossbow is no longer heavy: the coat alone suffices', () => {
    assert.equal(canEquip(mk({ gear: gearWearing('ranger') }), itemFromContents(makeRangedContents('crossbow'))).ok, true)
  })
  it('a garb is not a main-hand item, and a weapon is not a garb', () => {
    assert.deepEqual(canEquip(mk(), garb('robe')), { ok: false, reason: 'not_equippable' })
    assert.deepEqual(canEquip(mk(), weapon('sword'), 'garb'), { ok: false, reason: 'not_equippable' })
    assert.equal(canEquip(mk(), garb('robe'), 'garb').ok, true)
  })
})

describe('equipGarb / unequipGarb', () => {
  it('wears a garb from the sack into its own loadout and opens it', () => {
    const p = mk()
    addItem(p, garb('ranger'))
    assert.equal(equipGarb(p, 0).ok, true)
    assert.equal(p.inventory.length, 0)
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
    assert.equal(loadoutAvailable(p, 'ranged'), true)
  })
  it('refuses a loadout-bound garb into another loadout', () => {
    const p = mk()
    addItem(p, garb('robe'))
    assert.deepEqual(equipGarb(p, 0, 'melee'), { ok: false, reason: 'wrong_loadout' })
    assert.ok(EQUIP_FAIL_MESSAGES.wrong_loadout)
  })
  it('a plain coat lands on the active loadout by default', () => {
    const p = mk({ attackMode: 'melee' })
    addItem(p, garb('plain'))
    equipGarb(p, 0)
    assert.equal(p.gear.melee.garb.garbType, 'plain')
  })
  it('swaps a worn garb back into the sack', () => {
    const p = mk({ gear: gearWearing('plate') })
    addItem(p, garb('plain'))
    assert.equal(equipGarb(p, 0).ok, true)
    assert.equal(p.gear.melee.garb.garbType, 'plain')
    assert.deepEqual(p.inventory.map(i => i.payload.garbType), ['plate'])
  })
  it('taking the plate off a Warrior holding an axe sends the axe to the sack too', () => {
    const p = mk({ gear: gearWearing('plate'), weapon: weaponContents('axe') })
    assert.equal(unequipGarb(p, 'melee').ok, true)
    assert.equal(p.weapon, null)
    assert.deepEqual(p.inventory.map(i => i.kind).sort(), ['garb', 'weapon'])
  })
  it('refuses to take the plate off when the sack cannot hold garb and axe', () => {
    const p = mk({ gear: gearWearing('plate'), weapon: weaponContents('axe'), maxInventory: 1 })
    assert.deepEqual(unequipGarb(p, 'melee'), { ok: false, reason: 'full' })
    assert.equal(p.weapon.weaponType, 'axe')
    assert.equal(p.gear.melee.garb.garbType, 'plate')
    assert.ok(EQUIP_FAIL_MESSAGES.full)
  })
  it('swapping plate for a plain coat with a heavy weapon held needs one extra slot', () => {
    const p = mk({ gear: gearWearing('plate'), weapon: weaponContents('axe'), maxInventory: 1 })
    addItem(p, garb('plain'))                       // sack: 1/1
    assert.deepEqual(equipGarb(p, 0), { ok: false, reason: 'full' })
    p.maxInventory = 2
    assert.equal(equipGarb(p, 0).ok, true)            // plain coat out, plate + axe in
    assert.equal(p.inventory.length, 2)
  })
  it('abandons an in-flight switch into a loadout that just closed', () => {
    const p = mk({ gear: gearWearing('ranger'), attackMode: 'melee',
      stanceSwitch: { from: 'melee', to: 'ranged', t: 0.2, dur: 0.7 } })
    assert.equal(unequipGarb(p, 'ranged').ok, true)
    assert.equal(p.stanceSwitch, null, 'the switch is abandoned, not left to land in a locked loadout')
    assert.equal(p.attackMode, 'melee', 'the player stays where they are')
  })
  it('taking the coat off sends the held bow to the sack with it', () => {
    const p = mk({ gear: gearWearing('ranger'), ranged: makeRangedContents('shortbow') })
    assert.equal(unequipGarb(p, 'ranged').ok, true)
    assert.equal(p.ranged, null)
    assert.deepEqual(p.inventory.map(i => i.kind).sort(), ['garb', 'ranged'])
  })
  it('refuses to take the coat off when the sack cannot hold coat and bow', () => {
    const p = mk({ gear: gearWearing('ranger'), ranged: makeRangedContents('shortbow'), maxInventory: 1 })
    assert.deepEqual(unequipGarb(p, 'ranged'), { ok: false, reason: 'full' })
    assert.equal(p.ranged.weaponType, 'shortbow')
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
  })
  it('swapping the robe for a plain coat evicts the held wand too', () => {
    const p = mk({ gear: gearWearing('robe'), wand: makeWandContents('sparkwand') })
    addItem(p, garb('plain'))
    assert.equal(equipGarb(p, 0, 'magic').ok, true)
    assert.equal(p.wand, null)
    assert.equal(p.gear.magic.garb.garbType, 'plain')
    assert.deepEqual(p.inventory.map(i => i.kind).sort(), ['garb', 'wand'])
  })
  it('closing the active loadout drops the stance back to melee', () => {
    const p = mk({ gear: gearWearing('ranger'), attackMode: 'ranged', charging: { kind: 'draw' } })
    assert.equal(unequipGarb(p, 'ranged').ok, true)
    assert.equal(p.attackMode, 'melee')
    assert.equal(p.charging, null)
  })
  it('unequipping an empty slot is not_equippable', () => {
    assert.deepEqual(unequipGarb(mk(), 'magic'), { ok: false, reason: 'not_equippable' })
  })
})

describe('unequipMain', () => {
  it('moves the held weapon to the sack and refuses when full', () => {
    const p = mk({ weapon: weaponContents('sword') })
    assert.equal(unequipMain(p, 'melee').ok, true)
    assert.equal(p.weapon, null)
    assert.equal(p.inventory[0].payload.weaponType, 'sword')
    const q = mk({ wand: { weaponType: 'sparkwand', name: 'Spark Wand', spell: 'spark' }, maxInventory: 0 })
    assert.deepEqual(unequipMain(q, 'magic'), { ok: false, reason: 'full' })
    assert.deepEqual(unequipMain(mk(), 'ranged'), { ok: false, reason: 'not_equippable' })
  })
})

describe('offhand consumable pointer', () => {
  it('points the active offhand at a consumable kind without moving the stack', () => {
    const p = mk()
    addItem(p, makeItem('mushroom', 2))
    assert.equal(equipOffhand(p, 0).ok, true)
    assert.equal(p.inventory.length, 1)
    assert.deepEqual(p.gear.melee.off, { kind: 'consumable', item: 'mushroom' })
    assert.equal(resolveOffhand(p).count, 2)
  })
  it('a big blade is two-handed for the offhand; a small one fits', () => {
    const p = mk()
    addItem(p, weapon('longsword'))
    assert.deepEqual(equipOffhand(p, 0), { ok: false, reason: 'two_handed' })
    assert.deepEqual(canEquip(p, p.inventory[0], 'off'), { ok: false, reason: 'two_handed' })
    p.inventory.splice(0, 1)
    addItem(p, weapon('dagger'))
    assert.equal(canEquip(p, p.inventory[0], 'off').ok, true)
  })
  it('two loadouts may point at the same stack', () => {
    const p = mk({ gear: gearWearing('robe') })
    addItem(p, makeItem('cooked_meat'))
    equipOffhand(p, 0, 'melee'); equipOffhand(p, 0, 'magic')
    assert.equal(p.gear.melee.off.item, 'cooked_meat')
    assert.equal(p.gear.magic.off.item, 'cooked_meat')
  })
  it('unequipOffhand clears a pointer', () => {
    const p = mk()
    assert.equal(unequipOffhand(p, 'melee').ok, true)
    assert.equal(p.gear.melee.off, null)
    assert.equal(resolveOffhand(p), null)
  })
})

describe('garb pickups', () => {
  it('a found garb wears itself into its empty slot', () => {
    const p = mk()
    assert.deepEqual(autoEquipOnPickup(p, garb('ranger')), { ok: true, equipped: true, garb: true })
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
    assert.equal(p.inventory.length, 0)
  })
  it('a second copy of an owned garb is discarded, not sacked', () => {
    const p = mk({ gear: gearWearing('plate') })
    assert.deepEqual(autoEquipOnPickup(p, garb('plate')), { ok: true, equipped: false, merged: 'garb' })
    assert.equal(p.inventory.length, 0)
  })
  it('a different garb for an occupied slot goes to the sack', () => {
    const p = mk({ gear: gearWearing('plate') })
    assert.deepEqual(autoEquipOnPickup(p, garb('plain')), { ok: true, equipped: false })
    assert.equal(p.inventory[0].kind, 'garb')
  })
  it('reports full when the slot is taken and the sack is full', () => {
    const p = mk({ gear: gearWearing('plate'), maxInventory: 0 })
    assert.deepEqual(autoEquipOnPickup(p, garb('plain')), { ok: false, reason: 'full' })
  })
})
