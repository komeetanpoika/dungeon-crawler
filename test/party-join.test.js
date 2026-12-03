// joinParty (systems/party-join.js): the one way the Archer or the Mage joins.
// Members and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinParty, announceJoin, joinByGarb, riteJoin, startingParty } from '../renderer/systems/party-join.js'
import { leadOf, followerKeys } from '../renderer/systems/party.js'
import { gearOf } from '../renderer/systems/inventory.js'
import { makeGarbContents, makeRangedContents, TILE } from '../renderer/systems/entities.js'
import { handPayload } from '../renderer/systems/loadout.js'
import { PARTY } from '../renderer/data/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'
import { MAP_CLEAR_GARB, RUSH_START_GARB, wearGarb } from '../renderer/systems/garb.js'
import { plainGarbPayload } from './helpers/garb.js'
import { readFileSync } from 'node:fs'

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

const garbPayload = ot => { const { type, ...p } = makeGarbContents(ot); return p }

test('joinByGarb: a coat gained without the Archer brings the Archer in, wearing that coat', () => {
  const state = mk()
  const payload = garbPayload('ranger')
  assert.equal(joinByGarb(state, payload), true)
  const lead = leadOf(state)
  assert.ok(gearOf(lead, 'ranged').garb === payload)
  assert.equal(lead.ranged.weaponType, 'shortbow')
  assert.equal(state.feedback.toasts.at(-1).title, PARTY.join.ranged.title)
})

test('joinByGarb: a robe brings the Mage', () => {
  const state = mk()
  const payload = garbPayload('robe')
  assert.equal(joinByGarb(state, payload), true)
  assert.ok(state.party.members.magic)
  assert.ok(gearOf(leadOf(state), 'magic').garb === payload)
})

test('joinByGarb: the tabard brings nobody', () => {
  const state = mk()
  assert.equal(joinByGarb(state, plainGarbPayload()), false)
  assert.equal(state.party, undefined)
})

test('joinByGarb: a coat when the Archer has joined is an ordinary pickup', () => {
  const state = mk()
  joinParty(state, 'ranged')
  const arrows = leadOf(state).ammo.arrow
  assert.equal(joinByGarb(state, garbPayload('ranger')), false)
  assert.equal(followerKeys(state).length, 1)
  assert.equal(leadOf(state).ammo.arrow, arrows)
})

test('joinByGarb: in a timewarp run a coat is an ordinary pickup', () => {
  const state = mk()
  state.mode = 'timewarp'
  assert.equal(joinByGarb(state, garbPayload('ranger')), false)
  assert.equal(state.party, undefined)
})

test('MAP_CLEAR_GARB: the Wilds drops no coat; the forest clearings still do', () => {
  assert.equal(MAP_CLEAR_GARB.wilds, undefined)
  assert.equal(MAP_CLEAR_GARB['forest-1-clearings'], 'ranger')
})

test('grantContents tries joinByGarb before autoEquipOnPickup', () => {
  const src = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const at = src.indexOf('function grantContents')
  const body = src.slice(at, src.indexOf('\n}\n', at))
  assert.ok(body.includes('joinByGarb(') && body.indexOf('joinByGarb(') < body.indexOf('autoEquipOnPickup('))
})

test('riteJoin: the Mage stands where the first wizard stood, in the robe, her wand hand empty', () => {
  const state = mk()
  const m = riteJoin(state, 80, 80)
  assert.ok(m === state.party.members.magic)
  assert.equal(m.x, 2)
  assert.equal(m.y, 0)
  const lead = leadOf(state)
  assert.equal(gearOf(lead, 'magic').garb.garbType, 'robe')
  assert.equal(lead.wand ?? null, null)
})

test('riteJoin: a wizard spot in a wall is passed over', () => {
  const state = mk()
  state.map[0][2].tile = TILE.WALL
  const m = riteJoin(state, 80, 80)
  // spot 1 is at angle -pi/2 + 2pi/7: px 80+80*cos, py 80+80*sin
  const a = -Math.PI / 2 + (2 * Math.PI) / 7
  assert.equal(m.x, Math.floor((80 + Math.cos(a) * 80) / 32))
  assert.equal(m.y, Math.floor((80 + Math.sin(a) * 80) / 32))
})

test('riteJoin: a robe in the bag is the one put on', () => {
  const state = mk()
  const { type, ...bagPayload } = makeGarbContents('robe')
  state.player.inventory.push({ kind: 'garb', payload: bagPayload })
  riteJoin(state, 80, 80)
  const lead = leadOf(state)
  assert.ok(gearOf(lead, 'magic').garb === bagPayload)
  assert.ok(!lead.inventory.some(i => i.kind === 'garb' && i.payload.garbType === 'robe'))
})

test('riteJoin with a full bag: the Mage joins in one robe, none dropped', () => {
  const state = mk()
  const hero = state.player
  while (hero.inventory.length < hero.maxInventory) hero.inventory.push({ kind: 'junk', payload: {} })
  const m = riteJoin(state, 80, 80)
  assert.ok(m === state.party.members.magic)
  const lead = leadOf(state)
  assert.equal(gearOf(lead, 'magic').garb.garbType, 'robe')
  assert.ok(!state.entities.some(e => e.type === 'floating_item'))
  assert.ok(!lead.inventory.some(i => i.kind === 'garb'))
})

test('riteJoin in a timewarp run: nobody joins', () => {
  const state = mk()
  state.mode = 'timewarp'
  assert.equal(riteJoin(state, 80, 80), null)
})

test('the rite ends in riteJoin for the robe when the Mage is missing, in grantContents otherwise', () => {
  const src = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  assert.ok(src.includes('riteJoin(state, cx, cy)'))
  assert.ok(src.includes('garb === JOIN_GARB.magic && !state.party?.members.magic'))
  assert.ok(src.includes('grantContents(makeGarbContents(garb))'))
})

test("startingParty: Rush's three, each in garb already worn, the Archer with a short bow", () => {
  const state = mk()
  const lead = leadOf(state)
  for (const ot of RUSH_START_GARB) { const { type, ...payload } = makeGarbContents(ot); wearGarb(lead, payload) }
  const before = { ranged: gearOf(lead, 'ranged').garb, magic: gearOf(lead, 'magic').garb }
  assert.deepEqual(startingParty(state, ['ranged', 'magic']), ['ranged', 'magic'])
  assert.equal(followerKeys(state).length, 2)
  assert.ok(gearOf(lead, 'ranged').garb === before.ranged)
  assert.ok(gearOf(lead, 'magic').garb === before.magic)
  assert.equal(lead.ranged.weaponType, 'shortbow')
})

test("startingParty: an arena's list joins without a kit", () => {
  const state = mk()
  assert.deepEqual(startingParty(state, ['magic'], { kit: false }), ['magic'])
  assert.ok(state.party.members.magic)
  assert.equal(leadOf(state).ranged, null)
})

test('startingParty: the Warrior and unknown keys are skipped', () => {
  assert.deepEqual(startingParty(mk(), ['melee', 'bogus', 'ranged']), ['ranged'])
})

test('joinParty with seat: false sets the joiner down nowhere, with no puff; by default it is seated with one', () => {
  const state = mk()
  const m = joinParty(state, 'ranged', { seat: false })
  assert.ok(m === state.party.members.ranged)
  assert.equal(state.shockwaves.length, 0)
  const lead = leadOf(state)
  assert.equal(m.x, lead.x); assert.equal(m.y, lead.y)
  const other = mk()
  joinParty(other, 'ranged')
  assert.equal(other.shockwaves.length, 1)
})

test('startingParty seats nobody (startNewRun sets the party down once the hero stands where he wakes)', () => {
  const state = mk()
  assert.deepEqual(startingParty(state, ['ranged', 'magic']), ['ranged', 'magic'])
  assert.equal(state.shockwaves.length, 0)
})

test("the party cheat's line in a timewarp run (no party there) is the switch key's: I walk alone.", async () => {
  const { switchRefusal } = await import('../renderer/systems/party.js')
  const tw = mk(); tw.mode = 'timewarp'
  assert.equal(joinParty(tw, 'ranged'), null)
  assert.equal(switchRefusal(tw), 'I walk alone.')
})

test('joinNewsToast: the toast an old save gets once for whom its coat or robe brought in', async () => {
  const { joinNewsToast } = await import('../renderer/systems/party-join.js')
  const one = joinNewsToast(['ranged'])
  assert.equal(one.title, PARTY.joinNews.title)
  assert.deepEqual(one.lines, ['The Archer walks with you now.', 'Shift hands control on.'])
  assert.deepEqual(joinNewsToast(['magic']).lines, ['The Mage walks with you now.', 'Shift hands control on.'])
  assert.deepEqual(joinNewsToast(['ranged', 'magic']).lines, ['The Archer and the Mage walk with you now.', 'Shift hands control on.'])
})
