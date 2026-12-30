// The followers in the running game (systems/party-step.js): once a frame the
// party's field is taken, and each follower is walked to its slot through the
// hero's own step (heroMove, heroFight) under the lens, or set down beside
// the driven member, and its walk animation ticks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stepFollowers } from '../renderer/systems/party-step.js'
import { makeParty, joinMember, seatFollowers, followerKeys, partyField } from '../renderer/systems/party.js'
import { slotTile } from '../renderer/systems/party-follow.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE, makeMonster, weaponContents } from '../renderer/systems/entities.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const S = 32
const centre = t => t * S + S / 2
const roomOf = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
// a party of three on a 20×20 floor: the lead (the class `cls`) at (x, y)
// facing south, the other two set down beside it
function threeOn(x = 6, y = 10, cls = 'melee') {
  const lead = mkHero({ x, y, px: centre(x), py: centre(y), attackMode: cls })
  const state = mkState(lead)
  state.map = roomOf(20)
  state.party = makeParty(lead)
  for (const k of PARTY.order) joinMember(state, k)
  seatFollowers(state)
  return { lead, state }
}
const run = (state, calls, dt = 1 / 60) => { for (let i = 0; i < calls; i++) stepFollowers(state, dt, heroHookSpies().hooks) }

test('a follower walks toward its slot through the real walk and settles there', () => {
  const { lead, state } = threeOn(6, 10)
  const puffs = state.shockwaves.length
  lead.x += 5; lead.px += 5 * S
  const { hooks } = heroHookSpies()
  for (let call = 0; call < 120; call++) {
    stepFollowers(state, 1 / 60, hooks)
    assert.ok(state.player === lead, `state.player is the lead after call ${call}`)
  }
  const keys = followerKeys(state), { nav, field } = partyField(state)
  keys.forEach((k, i) => {
    const m = state.party.members[k], t = slotTile(nav, field, lead, i, keys.length)
    const off = Math.hypot(m.px - centre(t.x), m.py - centre(t.y)) / S
    assert.ok(off <= PARTY.stopFollow + 0.5, `${k} is ${off.toFixed(2)} tiles from its slot`)
    assert.ok(m.walkPhase > 0, `${k}'s walk animation ticked`)
  })
  assert.equal(state.shockwaves.length, puffs, 'they walked there: nobody was set down')
})

test('with the speed cheat on, a follower keeps pace with the driven member', () => {
  const ground = strides => {
    const { lead, state } = threeOn(4, 10)
    const archer = state.party.members.ranged, from = { px: archer.px, py: archer.py }
    lead.x += 10; lead.px += 10 * S
    const hooks = { ...heroHookSpies().hooks, strides: () => strides }
    for (let i = 0; i < 20; i++) stepFollowers(state, 1 / 60, hooks)
    return Math.hypot(archer.px - from.px, archer.py - from.py)
  }
  const walked = ground(1), fast = ground(3)
  assert.ok(fast > 2.5 * walked, `${fast.toFixed(0)} px against ${walked.toFixed(0)}`)
})

test('a follower\'s stamina comes back after a sprint', () => {
  const { state } = threeOn()
  const archer = state.party.members.ranged
  archer.stamina = 10
  run(state, 120)
  assert.ok(archer.stamina > 10, `stamina ${archer.stamina}`)
})

test('a follower does not start a fight: a foe beside it that has not noticed the party is left alone', () => {
  const { lead, state } = threeOn(6, 10, 'ranged')
  const warrior = state.party.members.melee
  assert.ok(warrior !== lead)
  warrior.weapon = weaponContents('sword')
  const foe = { ...makeMonster(warrior.x + 1, warrior.y, 'medium'), px: warrior.px + 20, py: warrior.py }
  state.entities.push(foe)
  const hp = foe.hp
  run(state, 60)
  assert.equal(foe.hp, hp)
  assert.equal(warrior.attackTimer, 0)
  assert.equal(state.projectiles.length, 0)
})

test('a follower with a sword beside an engaged wolf strikes it within a second', () => {
  const { lead, state } = threeOn(6, 10, 'ranged')
  const warrior = state.party.members.melee
  assert.ok(warrior !== lead)
  warrior.weapon = weaponContents('sword')
  const wolf = { type: 'npc', species: 'wolf', hostile: true, hp: 30, maxHp: 30, inCombat: true, opened: true, // opened: helpers fight only what the party is already fighting
    x: warrior.x + 1, y: warrior.y, px: warrior.px + S, py: warrior.py }
  state.entities.push(wolf)
  const { calls, hooks } = heroHookSpies()
  for (let f = 0; f < 60; f++) {
    stepFollowers(state, 1 / 60, hooks)
    assert.ok(state.player === lead, `state.player is the lead after frame ${f}`)
  }
  const now = state.entities.find(e => e.species === 'wolf')
  assert.ok(calls.includes('hurtEntity') || now.hp < 30, `the wolf has ${now.hp} hp`)
  assert.equal(now.struckBy, 'melee', 'struck by the Warrior')
})

test('a follower too far behind is set down beside the driven member; the glide is the frame\'s, not theirs', () => {
  const { lead, state } = threeOn(1, 10)
  lead.x = 19; lead.px = centre(lead.x)          // 17 tiles and more from both
  assert.ok(19 - 2 > PARTY.seatPast)
  state.party.glide = { px: 0, py: 0, t: 0 }
  run(state, 1)
  for (const k of followerKeys(state)) {
    const m = state.party.members[k]
    assert.ok(Math.max(Math.abs(m.x - lead.x), Math.abs(m.y - lead.y)) <= 2, `${k} at ${m.x},${m.y}`)
  }
  // update() advances it once a frame, on the coach and in a cutscene too (party-wiring.test.js)
  assert.equal(state.party.glide.t, 0)
  assert.ok(state.player === lead)
})

test('with no one following, nothing steps', () => {
  const lead = mkHero(), state = mkState(lead)
  state.party = makeParty(lead)
  run(state, 3)
  assert.ok(state.player === lead && state.party.members.melee === lead)
})
