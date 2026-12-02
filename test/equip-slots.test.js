import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  itemFromContents, makeItem, addItem, canEquip, equipItem, equipGarb, unequipGarb, unequipMain,
  equipOffhand, unequipOffhand, autoEquipOnPickup, EQUIP_FAIL_MESSAGES, equipFailMessage, resolveOffhand,
} from '../renderer/systems/inventory.js'
import { makePlayer, makeGarbContents, makeRangedContents, makeWandContents, weaponContents } from '../renderer/systems/entities.js'
import { gearWearing, plainGarbItem } from './helpers/garb.js'

const mk = (over = {}) => ({ ...makePlayer(1, 1), ...over })
const garb = ot => ot === 'plain' ? plainGarbItem() : itemFromContents(makeGarbContents(ot))
const weapon = wt => itemFromContents({ type: 'weapon', ...weaponContents(wt) })

describe('main-hand gates follow the class', () => {
  it("a bow is the Archer's, a wand the Mage's, and an axe needs Heavy steel", () => {
    const warrior = mk()
    const bow = itemFromContents(makeRangedContents('shortbow')), wand = itemFromContents(makeWandContents('sparkwand'))
    assert.deepEqual(canEquip(warrior, bow), { ok: false, reason: 'wrong_class', whose: 'ranged' })
    assert.deepEqual(canEquip(warrior, wand), { ok: false, reason: 'wrong_class', whose: 'magic' })
    assert.deepEqual(canEquip(warrior, weapon('axe')), { ok: false, reason: 'heavy' })
    assert.equal(canEquip(mk({ attackMode: 'ranged' }), bow).ok, true)
    assert.equal(canEquip(mk({ attackMode: 'magic' }), wand).ok, true)
    assert.equal(canEquip(mk({ talents: ['heavy_steel'] }), weapon('axe')).ok, true)
    assert.deepEqual(canEquip(mk({ attackMode: 'magic', talents: ['heavy_steel'] }), weapon('axe')), { ok: false, reason: 'wrong_class', whose: 'melee' })
  })
  it('the crossbow is not heavy: any Archer may draw it', () => {
    assert.equal(canEquip(mk({ attackMode: 'ranged' }), itemFromContents(makeRangedContents('crossbow'))).ok, true)
  })
  it('a garb is not a main-hand item, and a weapon is not a garb', () => {
    assert.deepEqual(canEquip(mk(), garb('robe')), { ok: false, reason: 'not_equippable' })
    assert.deepEqual(canEquip(mk(), weapon('sword'), 'garb'), { ok: false, reason: 'not_equippable' })
    assert.equal(canEquip(mk({ attackMode: 'magic' }), garb('robe'), 'garb').ok, true)
  })
})

describe('equipGarb / unequipGarb', () => {
  it('wears a garb from the sack on the character of its class', () => {
    const p = mk({ attackMode: 'ranged' })
    addItem(p, garb('ranger'))
    assert.equal(equipGarb(p, 0).ok, true)
    assert.equal(p.inventory.length, 0)
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
  })
  it("refuses another class's garb and leaves it in the sack", () => {
    const p = mk()
    addItem(p, garb('robe'))
    const r = equipGarb(p, 0)
    assert.deepEqual(r, { ok: false, reason: 'wrong_class', whose: 'magic' })
    assert.equal(equipFailMessage(r), "That's for the Mage.")
    assert.equal(p.inventory.length, 1)
    assert.equal(p.gear.magic.garb, null)
  })
  it('a plain coat lands on the character being played', () => {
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
  it('refuses to take the garb off into a full sack, and nothing moves', () => {
    const p = mk({ gear: gearWearing('plate'), weapon: weaponContents('axe'), talents: ['heavy_steel'], maxInventory: 0 })
    assert.deepEqual(unequipGarb(p, 'melee'), { ok: false, reason: 'full' })
    assert.equal(p.weapon.weaponType, 'axe')
    assert.equal(p.gear.melee.garb.garbType, 'plate')
    assert.ok(EQUIP_FAIL_MESSAGES.full)
  })
  it('taking the coat off keeps the bow in the Archer\'s hand', () => {
    const p = mk({ attackMode: 'ranged', gear: gearWearing('ranger'), ranged: makeRangedContents('shortbow') })
    assert.equal(unequipGarb(p).ok, true)
    assert.equal(p.ranged.weaponType, 'shortbow')
    assert.equal(p.attackMode, 'ranged')
    assert.deepEqual(p.inventory.map(i => i.kind), ['garb'])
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
    equipOffhand(p, 0); p.attackMode = 'magic'; equipOffhand(p, 0)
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
  it("a found garb wears itself into its class's empty slot", () => {
    const p = mk({ attackMode: 'ranged' })
    assert.deepEqual(autoEquipOnPickup(p, garb('ranger')), { ok: true, equipped: true, garb: true })
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
    assert.equal(p.inventory.length, 0)
  })
  it("another class's garb goes to the sack, not onto that character", () => {
    const p = mk()
    assert.deepEqual(autoEquipOnPickup(p, garb('ranger')), { ok: true, equipped: false, garb: true })
    assert.equal(p.gear.ranged.garb, null)
    assert.equal(p.inventory[0].payload.garbType, 'ranger')
  })
  it('a second copy of an owned garb is discarded, not sacked', () => {
    const p = mk({ gear: gearWearing('plate') })
    assert.deepEqual(autoEquipOnPickup(p, garb('plate')), { ok: true, equipped: false, merged: 'garb' })
    assert.equal(p.inventory.length, 0)
  })
  it('a different garb for an occupied slot goes to the sack', () => {
    const p = mk({ gear: gearWearing('plate') })
    assert.deepEqual(autoEquipOnPickup(p, garb('plain')), { ok: true, equipped: false, garb: true })
    assert.equal(p.inventory[0].kind, 'garb')
  })
  it('reports full when the slot is taken and the sack is full', () => {
    const p = mk({ gear: gearWearing('plate'), maxInventory: 0 })
    assert.deepEqual(autoEquipOnPickup(p, garb('plain')), { ok: false, reason: 'full' })
  })
})

describe('a garb pickup announces itself', () => {
  it('the Warrior bags the coat and still gets garb: true; a duplicate does not', () => {
    const p = mk()
    assert.deepEqual(autoEquipOnPickup(p, garb('ranger')), { ok: true, equipped: false, garb: true })
    assert.deepEqual(autoEquipOnPickup(p, garb('ranger')), { ok: true, equipped: false, merged: 'garb' })
  })
})
