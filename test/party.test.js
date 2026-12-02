// The party (systems/party.js): three bodies, keyed by class, who read and
// write one bag, purse, set of hands, gear and quiver through themselves,
// each keeping their own health, stamina, place and class; and the lens that
// points state.player at one of them for a step.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeParty, joinMember, leadOf, isDriven, joinedKeys, followerKeys, withHero, parsePartyCheat, SHARED } from '../renderer/systems/party.js'
import { PARTY } from '../renderer/data/party.js'
import { HERO_START } from '../renderer/systems/entities.js'
import { partyClasses } from '../renderer/systems/inventory.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const partyOf = (lead = mkHero()) => {
  const state = mkState(lead); state.party = makeParty(lead)
  return { lead, state }
}

test('members share the bag, purse, hands, gear and quiver through themselves', () => {
  const lead = mkHero(); lead.coins = 3
  const state = mkState(lead); state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged')
  assert.equal(archer.coins, 3)
  archer.coins = 9;            assert.equal(lead.coins, 9)
  lead.inventory = [{ kind: 'potion' }]          // reassigned, as campfire.js does
  assert.ok(archer.inventory === lead.inventory)
  lead.ammo.arrow = 4;         assert.equal(archer.ammo.arrow, 4)
  assert.ok(archer.gear === lead.gear)
  assert.ok(archer.gear[archer.attackMode] === lead.gear.ranged)
})

test('every shared thing is an own, enumerable, configurable read-through on each member', () => {
  const { lead, state } = partyOf()
  const mage = joinMember(state, 'magic')
  for (const body of [lead, mage]) {
    for (const k of SHARED) {
      const d = Object.getOwnPropertyDescriptor(body, k)
      assert.ok(d, k)
      assert.equal(typeof d.get, 'function', k)
      assert.equal(typeof d.set, 'function', k)
      assert.equal(d.enumerable, true, k)
      assert.equal(d.configurable, true, k)
    }
  }
  mage.weapon = { weaponType: 'sword' }
  assert.ok(lead.weapon === mage.weapon && state.party.shared.weapon === mage.weapon)
  lead.talents = ['heavy_steel']
  assert.ok(mage.talents === lead.talents)
})

test('health, stamina, place and stance stay each member\'s own', () => {
  const { lead, state } = partyOf()
  const archer = joinMember(state, 'ranged')
  archer.hp = 2;               assert.equal(lead.hp, 10)
  archer.stamina = 7;          assert.equal(lead.stamina, 100)
  archer.px += 32;             assert.notEqual(archer.px, lead.px); assert.equal(lead.px, 80)
  archer.facing = 'north';     assert.equal(lead.facing, 'south')
  assert.equal(archer.attackMode, 'ranged')
  assert.equal(lead.attackMode, 'melee')
})

test('a new member stands on the lead, set up as a run sets a hero up, with the lead\'s tanks', () => {
  const lead = mkHero({ x: 3, y: 1, px: 112, py: 48, facing: 'east', maxHp: 14, hp: 5, maxStamina: 120, stamina: 30 })
  const { state } = partyOf(lead)
  const mage = joinMember(state, 'magic')
  assert.ok(state.party.members.magic === mage)
  assert.equal(mage.type, 'player')
  assert.equal(mage.id, undefined)
  assert.ok(!state.entities.includes(mage))
  assert.deepEqual([mage.x, mage.y, mage.px, mage.py], [3, 1, 112, 48])
  for (const [k, v] of Object.entries(HERO_START)) assert.equal(mage[k], v, k)
  assert.equal(mage.attackMode, 'magic')
  assert.deepEqual([mage.maxHp, mage.hp, mage.maxStamina, mage.stamina], [14, 14, 120, 120])
  assert.ok(state.player === lead)      // not seated: the caller seats
})

test('a spread member is a plain snapshot of the shared things, and JSON sees them', () => {
  const { lead, state } = partyOf()
  joinMember(state, 'ranged')
  lead.coins = 9
  const copy = { ...lead }
  assert.ok(copy.inventory === lead.inventory)
  assert.equal(Object.getOwnPropertyDescriptor(copy, 'coins').get, undefined)
  assert.equal(copy.coins, 9)
  assert.equal(JSON.parse(JSON.stringify(lead)).coins, 9)
  assert.deepEqual(JSON.parse(JSON.stringify(lead)).gear, JSON.parse(JSON.stringify(state.party.shared.gear)))
})

test('a new member does not empty the party\'s bag', () => {
  const lead = mkHero(); lead.inventory.push({ kind: 'potion' }, { kind: 'turnip' }); lead.coins = 5
  const sword = lead.weapon = { weaponType: 'sword' }
  const { state } = partyOf(lead)
  const magic = joinMember(state, 'magic')
  assert.equal(magic.inventory.length, 2)
  assert.equal(lead.inventory.length, 2)
  assert.equal(magic.coins, 5)
  assert.ok(magic.weapon === sword && lead.weapon === sword)
})

test('a body in no party is driven, and the lens puts the hero back even on a throw', () => {
  const hero = mkHero(), state = mkState(hero)
  assert.ok(isDriven(state, hero))
  assert.ok(leadOf(state) === hero)
  state.party = makeParty(hero); const mage = joinMember(state, 'magic')
  assert.ok(leadOf(state) === hero)
  assert.ok(!isDriven(state, mage) && isDriven(state, hero))
  assert.throws(() => withHero(state, mage, () => { assert.ok(state.player === mage); throw new Error('x') }))
  assert.ok(state.player === hero)
  assert.equal(withHero(state, mage, () => state.player.attackMode), 'magic')
  assert.ok(state.player === hero)
})

test('the keys come in the party\'s order', () => {
  const { state } = partyOf()
  assert.deepEqual(joinedKeys(state.party), ['melee'])
  assert.deepEqual(followerKeys(state), [])
  joinMember(state, 'magic')
  joinMember(state, 'ranged')
  assert.deepEqual(joinedKeys(state.party), ['melee', 'ranged', 'magic'])
  assert.deepEqual(followerKeys(state), ['ranged', 'magic'])
  assert.deepEqual(followerKeys(mkState(mkHero())), [])
})

test('the loot roll asks every class that has joined, through any member', () => {
  const { lead, state } = partyOf()
  assert.deepEqual(partyClasses(lead), ['melee'])
  const archer = joinMember(state, 'ranged')
  assert.deepEqual(partyClasses(lead), ['melee', 'ranged'])
  assert.deepEqual(partyClasses(archer), ['melee', 'ranged'])
  const lone = mkHero({ attackMode: 'magic' })
  assert.deepEqual(partyClasses(lone), ['magic'])     // a plain body keeps its own class
})

test('the cheat word', () => {
  assert.equal(parsePartyCheat('xxparty'), true)
  assert.equal(parsePartyCheat('PARTY'), true)
  assert.equal(parsePartyCheat('partyx'), false)
})

test('the party\'s numbers', () => {
  assert.deepEqual(PARTY.order, ['melee', 'ranged', 'magic'])
  assert.deepEqual(PARTY.names, { melee: 'Warrior', ranged: 'Archer', magic: 'Mage' })
})
