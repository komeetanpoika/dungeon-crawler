// What wears off on every member (settleBodies, systems/party-step.js), a
// shove that slides a follower, the rams' clocks that run once a frame, and
// the thought only the driven member says aloud.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settleBodies } from '../renderer/systems/party-step.js'
import { makeParty, joinMember, seatFollowers, followerKeys, eachBody, withHero } from '../renderer/systems/party.js'
import { poisonPlayer } from '../renderer/systems/poison.js'
import { slowBySand } from '../renderer/systems/sand-slow.js'
import { startKnockback, stepKnockback } from '../renderer/systems/knockback.js'
import { tickRamCooldowns } from '../renderer/systems/ram.js'
import { think } from '../renderer/systems/feedback.js'
import { PARTY } from '../renderer/data/party.js'
import { makeMonster } from '../renderer/systems/entities.js'
import { mkHero, mkState } from './helpers/hero-state.js'

function three() {
  const lead = mkHero({ attackMode: 'melee' })
  const state = mkState(lead)
  state.party = makeParty(lead)
  for (const k of PARTY.order) joinMember(state, k)
  seatFollowers(state)
  const f = state.party.members[followerKeys(state)[0]]
  return { lead, f, state }
}

test('a poisoned follower\'s poison bites', () => {
  const { f, state } = three()
  poisonPlayer(f, 2)
  const hp = f.hp
  for (let i = 0; i < 5 * 60; i++) settleBodies(state, 1 / 60)
  assert.ok(f.hp < hp, `hp ${f.hp} of ${hp}`)
})

test('and is washed out beside water', () => {
  const { f, state } = three()
  state.map[f.y][f.x].skin = 'ow_water_1'
  poisonPlayer(f, 3)
  for (let i = 0; i < 2 * 60; i++) settleBodies(state, 1 / 60)
  assert.equal(f.poison, undefined)
})

test('a follower\'s rain and sand slow wear off', () => {
  const { f, state } = three()
  f.rain = { t: 0, dur: 1 }
  slowBySand(f, 1)
  for (let i = 0; i < 90; i++) settleBodies(state, 1 / 60)
  assert.equal(f.rain, undefined)
  assert.ok(!(f.sandSlow > 0))
})

test('a follower\'s knockback slides it', () => {
  const { f, state } = three()
  const x0 = f.px
  startKnockback(f, 1, 0, 40)
  for (let i = 0; i < 10; i++) eachBody(state, h => stepKnockback(h, 1 / 60, () => true))
  assert.ok(f.px > x0 && !f.knockback)
})

test('a follower\'s thought says nothing; the driven member\'s does', () => {
  const { lead, f, state } = three()
  withHero(state, f, () => think(state, 'hm'))
  assert.ok(!state.feedback.bubble)
  think(state, 'hm')
  assert.equal(state.feedback.bubble.text, 'hm')
  assert.ok(state.player === lead)
})

test('the rams\' cooldowns run down once per call', () => {
  const foe = { ...makeMonster(0, 0, 'medium'), ramT: 0.5 }
  tickRamCooldowns([foe], 0.1)
  assert.ok(Math.abs(foe.ramT - 0.4) < 1e-9)
})
