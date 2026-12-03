// The Wilds re-centring with a party (wilds/shift.js): every member moves
// with the window exactly once, the driven one included, and the followers'
// walk state and the camera's glide move with them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shiftState } from '../renderer/wilds/shift.js'
import { makeParty, joinMember } from '../renderer/systems/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const centre = t => t * 32 + 16

test('the window\'s shift moves every member once, walk state included', () => {
  const lead = mkHero({ x: 100, y: 100, px: centre(100), py: centre(100) })
  const state = mkState(lead)
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged')
  Object.assign(archer, { x: 102, y: 101, px: centre(102), py: centre(101) })
  archer.follow = { moving: true, stuckT: 0, lostT: 0, lastPx: 3280, lastPy: 3248 }
  archer._wpx = 3280; archer._wpy = 3248
  state.party.glide = { px: centre(100), py: centre(100), t: 0.05 }
  shiftState(state, -80, 0)
  assert.equal(lead.x, 20)
  assert.equal(lead.px, centre(20))
  assert.equal(lead.y, 100)
  assert.equal(archer.x, 22)
  assert.equal(archer.px, centre(22))
  assert.equal(archer.y, 101)
  assert.equal(archer.follow.lastPx, 3280 - 80 * 32)
  assert.equal(archer.follow.lastPy, 3248)
  assert.equal(archer._wpx, 3280 - 80 * 32)
  assert.deepEqual([state.party.glide.px, state.party.glide.py], [centre(20), centre(100)])
  assert.ok(state.player === lead && state.party.members.melee === lead)
})
