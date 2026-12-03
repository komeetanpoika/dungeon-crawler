// joinParty (systems/party-join.js): the one way the Archer or the Mage joins.
// Members and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinParty, announceJoin } from '../renderer/systems/party-join.js'
import { leadOf, followerKeys } from '../renderer/systems/party.js'
import { gearOf } from '../renderer/systems/inventory.js'
import { makeGarbContents, makeRangedContents } from '../renderer/systems/entities.js'
import { handPayload } from '../renderer/systems/loadout.js'
import { PARTY } from '../renderer/data/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const mk = () => { const s = mkState(mkHero()); s.mode = 'adventure'; return s }

test('joinParty: the Archer joins wearing the coat, holding a short bow, with arrows in an empty quiver', () => {
  const state = mk()
  const m = joinParty(state, 'ranged')
  assert.ok(m === state.party.members.ranged)
  const lead = leadOf(state)
  assert.equal(gearOf(lead, 'ranged').garb.garbType, 'ranger')
  assert.equal(lead.ranged.weaponType, 'shortbow')
  assert.equal(lead.ammo.arrow, PARTY.joinArrows)
  assert.ok(Math.abs(m.x - lead.x) <= 2 && Math.abs(m.y - lead.y) <= 2)
})

test('joinParty: a coat in the bag is the one put on', () => {
  const state = mk()
  const { type, ...bagPayload } = makeGarbContents('ranger')
  state.player.inventory.push({ kind: 'garb', payload: bagPayload })
  joinParty(state, 'ranged')
  const lead = leadOf(state)
  assert.ok(!lead.inventory.some(i => i.kind === 'garb' && i.payload.garbType === 'ranger'))
  assert.ok(gearOf(lead, 'ranged').garb === bagPayload)
})

test('joinParty: a bow already held and arrows already carried are kept', () => {
  const state = mk()
  const longbow = handPayload(makeRangedContents('longbow'))
  state.player.ranged = longbow
  state.player.ammo.arrow = 3
  joinParty(state, 'ranged')
  const lead = leadOf(state)
  assert.ok(lead.ranged === longbow)
  assert.equal(lead.ammo.arrow, 3)
})

test('joinParty: the Mage joins in the robe, her wand hand as it was', () => {
  const state = mk()
  assert.equal(state.player.wand ?? null, null)
  joinParty(state, 'magic')
  const lead = leadOf(state)
  assert.equal(lead.wand ?? null, null)
  assert.equal(gearOf(lead, 'magic').garb.garbType, 'robe')
})

test('joinParty at a tile stands the member in its middle', () => {
  const state = mk()
  const m = joinParty(state, 'ranged', { at: { x: 5, y: 6 } })
  assert.equal(m.x, 5); assert.equal(m.y, 6)
  assert.equal(m.px, 5 * 32 + 16); assert.equal(m.py, 6 * 32 + 16)
  assert.equal(m._wpx, m.px); assert.equal(m._wpy, m.py)
  assert.equal(m.facing, 'south')
})

test('joinParty for a member who has joined returns it and changes nothing', () => {
  const state = mk()
  const m = joinParty(state, 'ranged')
  const arrows = leadOf(state).ammo.arrow
  assert.ok(joinParty(state, 'ranged') === m)
  assert.equal(leadOf(state).ammo.arrow, arrows)
  assert.equal(followerKeys(state).length, 1)
})

test('joinParty refuses the Warrior, an unknown key and a timewarp run', () => {
  const state = mk()
  assert.equal(joinParty(state, 'melee'), null)
  assert.equal(joinParty(state, 'bard'), null)
  const tw = mk(); tw.mode = 'timewarp'
  assert.equal(joinParty(tw, 'ranged'), null)
  assert.equal(tw.party, undefined)
})

test('joinParty underground puts the party on the stashed surface too', () => {
  const state = mk()
  state.cave = { surface: {} }
  joinParty(state, 'magic')
  assert.ok(state.cave.surface.party === state.party)
})

test('announceJoin queues the join toast', () => {
  const state = mk()
  announceJoin(state, 'ranged')
  assert.equal(state.feedback.toasts.at(-1).title, PARTY.join.ranged.title)
})
