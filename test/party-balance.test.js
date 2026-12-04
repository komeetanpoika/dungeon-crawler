// Combat balance of the party of three. Stage 1: a helper's attack timers run
// at half speed, so the driven member lands more of every fight.
//
// Heroes and states are compared by identity or by number, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeParty, joinMember, handTo, withHero } from '../renderer/systems/party.js'
import { heroFight } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE } from '../renderer/systems/entities.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const floor = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
const still = { vx: 0, vy: 0, walkedFrom: { px: 80, py: 80 }, bound: false, frog: false, blocking: false, wasGrabbed: false }
const TIMERS = ['meleeCooldown', 'rangedCooldown', 'magicCooldown', 'offCooldown']

function party(lead = 'melee') {
  const warrior = mkHero(), state = mkState(warrior)
  state.map = floor(8)
  state.party = makeParty(warrior)
  const archer = joinMember(state, 'ranged')
  joinMember(state, 'magic')
  if (lead !== 'melee') handTo(state, lead)
  return { state, warrior, archer }
}
// one tick of the fight for `hero`, every attack timer set to 1 first
function tick(state, hero, dt = 0.2) {
  for (const k of TIMERS) hero[k] = 1
  const { hooks } = heroHookSpies()
  withHero(state, hero, () => heroFight(state, hero, neutralInput(), dt, hooks, still))
}
const reads = (hero, v) => TIMERS.every(k => Math.abs(hero[k] - v) < 1e-9)

test('PARTY.helperPace is 0.5', () => {
  assert.equal(PARTY.helperPace, 0.5)
})

test("a helper's four attack timers count down at half speed, the driven member's at full", () => {
  const { state, warrior, archer } = party()
  tick(state, archer)
  tick(state, warrior)
  assert.ok(reads(archer, 0.9))
  assert.ok(reads(warrior, 0.8))
})

test('after a switch the newly driven member counts at full speed and the old lead at half', () => {
  const { state, warrior, archer } = party()
  handTo(state, 'ranged')
  tick(state, archer)
  tick(state, warrior)
  assert.ok(reads(archer, 0.8))
  assert.ok(reads(warrior, 0.9))
})

test('a hero in no party counts at full speed', () => {
  const hero = mkHero(), state = mkState(hero)
  state.map = floor(8)
  tick(state, hero)
  assert.ok(reads(hero, 0.8))
})

// Stage 2: helpers take on only an opened foe, one the party is already
// fighting (the driven member struck it, or it struck the party).
import { helperSpares, opened, openFoe, awake } from '../renderer/systems/party-aim.js'
import { engaged, helperInput } from '../renderer/systems/party-brain.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { weaponContents } from '../renderer/systems/entities.js'
import { leadOf, followerKeys, partyField } from '../renderer/systems/party.js'
import { slotTile, slotFieldFor } from '../renderer/systems/party-follow.js'

const SZ = 32
const at = (e, x, y) => Object.assign(e, { x, y, px: x * SZ + SZ / 2, py: y * SZ + SZ / 2 })
const wolf = (x, y, over = {}) => at({ type: 'npc', species: 'wolf', hostile: true, hp: 3, maxHp: 3, ...over }, x, y)

test('helperSpares: a helper spares a foe nobody opened; the driven member does not; once opened the helper does not', () => {
  const { state, warrior, archer } = party('melee')
  const w = wolf(2, 3)
  assert.equal(helperSpares(state, archer, w), true)
  assert.equal(helperSpares(state, warrior, w), false)
  openFoe(w)
  assert.equal(w.opened, true)
  assert.equal(helperSpares(state, archer, w), false)
  assert.equal(helperSpares(state, warrior, w), false)
  openFoe(null)
  openFoe({ type: 'x' })
  assert.equal(opened(null), false)
})

test("a helper's swing passes through an unopened wolf and lands on an opened one beside it", () => {
  const { state, warrior } = party('ranged')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  const unopened = wolf(2, 3), beside = wolf(3, 3, { opened: true })
  state.entities = [unopened, beside]
  const { hooks } = heroHookSpies()
  withHero(state, warrior, () => heroSwing(state, warrior, resolveCharge(warrior.weapon.weaponType, 0), null, hooks))
  assert.ok(state.entities.includes(unopened) && unopened.hp === 3)
  const now = state.entities.find(e => e !== unopened)
  assert.ok(now.hp < 3)
})

test('a helper takes on only an opened foe: an awake wolf in reach is let be until it is opened', () => {
  const { state, warrior } = party('magic')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  for (const m of [warrior, state.party.members.ranged, state.party.members.magic]) at(m, 2, 2)
  const w = wolf(2, 3, { inCombat: true })
  const think = () => {
    const { nav, field } = partyField(state)
    const keys = followerKeys(state), i = keys.indexOf(warrior.attackMode)
    const slot = slotTile(nav, field, leadOf(state), i, keys.length)
    return helperInput(warrior, leadOf(state), { nav, field, slot, slotField: slotFieldFor(nav, slot), foes: [w].filter(engaged), map: state.map }, 1 / 60)
  }
  assert.ok(!think().input.attack)
  w.opened = true
  assert.ok(think().input.attack)
})

test('engaged needs the foe opened and awake', () => {
  const quietOpened = wolf(2, 2, { opened: true })
  const awakeUnopened = wolf(2, 2, { inCombat: true })
  const both = wolf(2, 2, { inCombat: true, opened: true })
  assert.ok(!awake(quietOpened))
  assert.equal(engaged(quietOpened), false)
  assert.equal(engaged(awakeUnopened), false)
  assert.equal(engaged(both), true)
})
