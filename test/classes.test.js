// The class decides what a character may hold (party stage 2a, fixed
// classes): the Warrior blades, the Archer bows, the Mage wands; heavy
// things are the Warrior's once Heavy steel is known. Garb gates nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canEquip, canEquipOffhand, canEquipWorn, canEquipBelt, equipFailMessage,
  equipGarb, unequipGarb, autoEquipOnPickup, itemFromContents,
} from '../renderer/systems/inventory.js'
import {
  makePlayer, weaponContents, makeRangedContents, makeShieldContents, makeWornContents, makeGarbContents, GARB_TYPES,
} from '../renderer/systems/entities.js'
import { TALENTS } from '../renderer/systems/talents.js'
import { placesFor, refusal } from '../renderer/ui/inventory-panel-model.js'
import { garbPayload } from './helpers/garb.js'

const as = (cls, talents = []) => Object.assign(makePlayer(0, 0), { attackMode: cls, talents })
const bow = itemFromContents(makeRangedContents('shortbow'))
const longsword = itemFromContents({ type: 'weapon', ...weaponContents('longsword') })
const axe = itemFromContents({ type: 'weapon', ...weaponContents('axe') })
const kite = itemFromContents(makeShieldContents('kite'))
const buckler = itemFromContents(makeShieldContents('buckler'))
const cuirass = itemFromContents(makeWornContents('plate'))
const coat = itemFromContents(makeGarbContents('ranger'))

test('the Warrior may not take up a bow', () => {
  const r = canEquip(as('melee'), bow)
  assert.deepEqual(r, { ok: false, reason: 'wrong_class', whose: 'ranged' })
  assert.equal(equipFailMessage(r), "That's for the Archer.")
})

test('the Archer takes up a bow with no coat on', () => assert.deepEqual(canEquip(as('ranged'), bow), { ok: true }))

test('heavy steel, not the tabard, lets the Warrior lift a longsword', () => {
  const p = as('melee'); p.gear.melee.garb = garbPayload('plate')   // worn, no talent
  assert.equal(canEquip(p, longsword).reason, 'heavy')
  assert.deepEqual(canEquip(as('melee', ['heavy_steel']), longsword), { ok: true })
})

test("heavy things are the Warrior's alone", () => {
  assert.deepEqual(canEquipOffhand(as('magic', ['heavy_steel']), kite), { ok: false, reason: 'wrong_class', whose: 'melee' })
  assert.equal(canEquipWorn(as('ranged', ['heavy_steel']), cuirass).whose, 'melee')
  assert.deepEqual(canEquipOffhand(as('magic'), buckler), { ok: true })
})

test('garb fits only its own class', () => {
  assert.equal(canEquip(as('melee'), coat, 'garb').whose, 'ranged')
  const p = as('ranged'); p.inventory.push(coat)
  assert.equal(equipGarb(p, 0).ok, true); assert.equal(p.gear.ranged.garb.garbType, 'ranger')
})

test('taking off the tabard keeps the heavy blade in hand', () => {
  const p = as('melee', ['heavy_steel']); p.gear.melee.garb = garbPayload('plate'); p.weapon = weaponContents('longsword')
  assert.equal(unequipGarb(p).ok, true); assert.equal(p.weapon.weaponType, 'longsword')
})

test('a bow the Warrior walks onto goes to the bag and fills the quiver', () => {
  const p = as('melee'), before = p.ammo.arrow
  const r = autoEquipOnPickup(p, bow)
  assert.equal(r.equipped, false); assert.equal(p.ranged, null)
  assert.equal(p.inventory.at(-1).kind, 'ranged'); assert.ok(p.ammo.arrow > before)
})

test('the bag says whose a thing is', () => {
  assert.equal(refusal(as('melee'), bow), "That's for the Archer.")
  assert.equal(refusal(as('melee'), cuirass), 'Needs Heavy steel.')
  assert.deepEqual(placesFor(as('melee'), coat), [])
})

test('the belt takes a heavy axe for anyone who knows heavy steel', () => {
  assert.deepEqual(canEquipBelt(as('magic', ['heavy_steel']), axe), { ok: true })
  assert.equal(canEquipBelt(as('magic'), axe).reason, 'heavy')
})

test('the tabard carries the tag', () => {
  assert.deepEqual(GARB_TYPES.plate, { name: "Knight's Tabard", cls: 'melee', teaches: 'heavy_steel' })
  assert.deepEqual(TALENTS.heavy_steel, { name: 'Heavy steel', desc: 'The Warrior can take up heavy blades, heavy shields and plate.' })
})
