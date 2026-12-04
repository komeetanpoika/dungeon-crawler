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
