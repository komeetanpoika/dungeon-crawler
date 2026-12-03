// The party (systems/party.js): three bodies, keyed by class, who read and
// write one bag, purse, set of hands, gear and quiver through themselves,
// each keeping their own health, stamina, place and class; and the lens that
// points state.player at one of them for a step.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeParty, ensureParty, joinMember, leadOf, isDriven, joinedKeys, followerKeys, withHero, parsePartyCheat, SHARED, partyField, slotField, adoptLead, seatFollowers, switchLead, passLead, handTo, holdUnderfoot, tickGlide, cameraPoint, visibleFollowers, partyRecord, normalizeParty } from '../renderer/systems/party.js'
import { heroFight } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { grabPlayer } from '../renderer/systems/player-bind.js'
import { makeCrab } from '../renderer/systems/crab.js'
import { tickWalk } from '../renderer/systems/walk.js'
import { followInput, slotTile } from '../renderer/systems/party-follow.js'
import { PARTY } from '../renderer/data/party.js'
import { HERO_START, TILE } from '../renderer/systems/entities.js'
import { partyClasses } from '../renderer/systems/inventory.js'
import { buildCaveState, restoreSurface, adventureRespawn } from '../renderer/systems/cave.js'
import { applyTalents, grantTalent, HEART_BONUS } from '../renderer/systems/talents.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const partyOf = (lead = mkHero()) => {
  const state = mkState(lead); state.party = makeParty(lead)
  return { lead, state }
}
const roomOf = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
const centre = t => t * 32 + 16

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

test('a key that has joined already is not joined again', () => {
  const { lead, state } = partyOf()
  assert.ok(joinMember(state, 'melee') === lead && state.party.members.melee === lead && state.player === lead)
  const archer = joinMember(state, 'ranged')
  assert.ok(joinMember(state, 'ranged') === archer && state.party.members.ranged === archer)
})

test('a rebuilt lead is taken in, wired, and the others are set down beside it', () => {
  const { lead, state } = partyOf()
  state.map = roomOf(20)
  joinMember(state, 'ranged'); joinMember(state, 'magic')
  lead.coins = 5
  state.player = { ...state.player, x: 12, y: 12, px: centre(12), py: centre(12) }   // as cave.js does
  assert.equal(adoptLead(state), true)
  const { melee, ranged, magic } = state.party.members
  assert.ok(melee === state.player && melee !== lead)
  assert.equal(ranged.coins, 5)
  state.player.coins = 7
  assert.equal(ranged.coins, 7); assert.equal(magic.coins, 7)
  assert.ok(ranged.inventory === state.player.inventory && magic.gear === state.player.gear)
  for (const m of [ranged, magic]) {
    assert.ok(Math.max(Math.abs(m.x - 12), Math.abs(m.y - 12)) <= 2, `${m.attackMode} at ${m.x},${m.y}`)
    assert.deepEqual([m.px, m.py], [centre(m.x), centre(m.y)])
    assert.equal(m.facing, state.player.facing)
  }
  assert.ok(ranged.x !== magic.x || ranged.y !== magic.y)
  assert.equal(state.shockwaves.length, 2)
  assert.equal(adoptLead(state), false)
  assert.equal(state.shockwaves.length, 2)
})

test('a follower set down stays down: no set-down again every 3 s', () => {
  // the lead with its back to a wall, so both slots fall back to the tiles beside it
  const { lead, state } = partyOf(mkHero({ x: 6, y: 1, px: centre(6), py: centre(1), facing: 'south' }))
  state.map = roomOf(12)
  for (let x = 0; x < 12; x++) state.map[0][x].tile = TILE.WALL
  joinMember(state, 'ranged'); joinMember(state, 'magic')
  seatFollowers(state)
  const keys = followerKeys(state)
  for (let call = 0; call < 12; call++) {
    keys.forEach((k, i) => {
      const m = state.party.members[k], { nav, field } = partyField(state)
      assert.equal(state.map[m.y][m.x].tile, TILE.FLOOR)
      const slot = slotTile(nav, field, lead, i, keys.length)
      const { input, seat } = followInput(m, lead, { nav, field, slot, slotField: slotField(state, i, slot) }, 0.5)
      assert.equal(seat, false, `${k} set down again on call ${call}`)
      assert.deepEqual(input.move, { x: 0, y: 0 })
    })
  }
})

test('the followers\' field is short and rebuilt only when the lead changes tile', () => {
  const lead = mkHero({ x: 5, y: 5, px: centre(5), py: centre(5) })
  const { state } = partyOf(lead)
  state.map = roomOf(40)
  const a = partyField(state), b = partyField(state)
  assert.ok(a.field === b.field && a.nav === b.nav)
  assert.equal(a.field.dist[5 * 40 + 30], Infinity)              // 25 steps east of the lead
  assert.ok(Number.isFinite(a.field.dist[5 * 40 + 5 + PARTY.fieldReach]))
  lead.px += 10                                                  // within the same tile
  assert.ok(partyField(state).field === a.field)
  lead.px += 32; lead.x += 1                                     // one tile on
  const c = partyField(state)
  assert.ok(c.field !== a.field)
  state.map = roomOf(40)                                         // a new map (a re-centre swaps it): a new nav
  const d = partyField(state)
  assert.ok(d.nav !== c.nav && d.field !== c.field)
})

test('a slot\'s field is short, kept per follower and rebuilt only when its slot moves', () => {
  const lead = mkHero({ x: 5, y: 5, px: centre(5), py: centre(5) })
  const { state } = partyOf(lead)
  state.map = roomOf(40)
  const a = slotField(state, 0, { x: 4, y: 5 })
  assert.equal(a.dist[5 * 40 + 4], 0)                            // the slot itself
  assert.ok(Number.isFinite(a.dist[5 * 40 + 4 + PARTY.slotField]))
  assert.equal(a.dist[5 * 40 + 4 + PARTY.slotField + 1], Infinity)
  assert.ok(slotField(state, 0, { x: 4, y: 5 }) === a)          // the same slot: the same field
  const other = slotField(state, 1, { x: 6, y: 5 })              // the other follower's: its own
  assert.ok(other !== a && a.dist[5 * 40 + 4] === 0)
  const b = slotField(state, 0, { x: 4, y: 6 })                  // the slot one tile on: built again, in the same array
  assert.ok(b.dist === a.dist)
  assert.equal(b.dist[6 * 40 + 4], 0); assert.equal(b.dist[5 * 40 + 4], 1)
  state.map = roomOf(40)                                         // a new map: a fresh array
  assert.ok(slotField(state, 0, { x: 4, y: 6 }).dist !== b.dist)
})

test('a member whose stance was moved under it gets it back', () => {
  const { lead, state } = partyOf()
  joinMember(state, 'ranged')
  state.party.members.ranged.attackMode = 'melee'                // anything that moved it
  assert.equal(adoptLead(state), false)
  assert.equal(state.party.members.ranged.attackMode, 'ranged')
  state.player = { ...lead, attackMode: 'magic', joinedClasses: ['melee'] }   // a rebuilt lead whose stance moved too, with a stale roll
  assert.equal(adoptLead(state), true)
  assert.equal(state.party.members.melee.attackMode, 'melee')
  assert.deepEqual(partyClasses(state.player), ['melee', 'ranged'])
  assert.equal(adoptLead(mkState(mkHero())), false)              // no party: nothing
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
  assert.equal(PARTY.slotReach, 3)
  assert.deepEqual(PARTY.puff, { dur: 0.25, radius: 10, color: '#e5e7eb' })
  // the puff a follower set down leaves is the party's
  const { state } = partyOf()
  joinMember(state, 'ranged'); seatFollowers(state)
  const [puff] = state.shockwaves
  assert.deepEqual([puff.t, puff.dur, puff.maxRadius, puff.color], [0, PARTY.puff.dur, PARTY.puff.radius, PARTY.puff.color])
})

// ---- Task 3: switching, the glide, the holds ----
const threeOf = () => {
  const { lead, state } = partyOf(mkHero({ attackMode: 'melee' }))
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  return { lead, archer, mage, state }
}

test('the switch goes Warrior, Archer, Mage and round, skipping who has not joined', () => {
  const { lead, state } = partyOf(mkHero({ attackMode: 'melee' }))
  const mage = joinMember(state, 'magic')
  assert.equal(switchLead(state), true)
  assert.ok(state.player === mage && state.party.lead === 'magic')
  assert.equal(switchLead(state), true)
  assert.ok(state.player === lead && state.party.lead === 'melee')
  const t = threeOf()
  switchLead(t.state); assert.ok(t.state.player === t.archer)
  switchLead(t.state); assert.ok(t.state.player === t.mage)
  switchLead(t.state); assert.ok(t.state.player === t.lead)
})

test('alone, in the stocks or on the coach there is no switch', () => {
  const alone = partyOf()
  assert.equal(switchLead(alone.state), false)
  assert.ok(alone.state.player === alone.lead)
  const stocked = threeOf(); stocked.lead.stocks = {}
  assert.equal(switchLead(stocked.state), false)
  assert.ok(stocked.state.player === stocked.lead)
  const riding = threeOf(); riding.state.coachRide = {}
  assert.equal(switchLead(riding.state), false)
  assert.ok(riding.state.player === riding.lead)
  const none = mkState(mkHero())
  assert.equal(switchLead(none), false)
})

test('the one left behind lets go of a charge, a raised shield and the heat\'s slower regain', () => {
  const { lead, archer, state } = threeOf()
  lead.charging = { t: 1 }; lead.blocking = true; lead.regenScale = 0.5
  lead.sprinting = true; lead.burstShots = { n: 2 }; lead.needRelease = true
  archer.needRelease = true; archer.follow = { stuck: 1 }; lead.follow = { stuck: 2 }
  switchLead(state)
  assert.equal(lead.charging, null)
  assert.equal(lead.blocking, false)
  assert.equal(lead.regenScale, 1)
  assert.equal(lead.sprinting, false)
  assert.equal(lead.burstShots, null)
  assert.equal(lead.needRelease, false)
  assert.equal(archer.needRelease, false)
  assert.equal(lead.follow, null)
  assert.equal(archer.follow, null)
})

test('the one taken over does not walk through the door, arch, stair, stop or waystone it stands on', () => {
  const { state } = threeOf()
  state.cave = { offStairs: true, stairHold: false }
  state.entranceHold = false; state.coachHold = false; state.exitMenuHold = false
  switchLead(state)
  assert.equal(state.entranceHold, true)
  assert.equal(state.coachHold, true)
  assert.equal(state.exitMenuHold, true)
  assert.equal(state.cave.offStairs, false)
  assert.equal(state.cave.stairHold, true)
  const open = threeOf(); holdUnderfoot(open.state)
  assert.equal(open.state.cave, undefined)
})

test('the camera glides to the new body in a fifth of a second', () => {
  const { lead, archer, state } = threeOf()
  archer.px = lead.px + 64; archer.py = lead.py
  assert.deepEqual(cameraPoint(state), { px: lead.px, py: lead.py })
  switchLead(state)
  assert.deepEqual(cameraPoint(state), { px: lead.px, py: lead.py })
  tickGlide(state.party, 0.1)
  const mid = cameraPoint(state)
  assert.ok(mid.px > lead.px && mid.px < archer.px)
  tickGlide(state.party, 0.1)
  assert.deepEqual(cameraPoint(state), { px: archer.px, py: archer.py })
  assert.equal(state.party.glide, null)
})

// ---- fix round: a party made indoors outlives the door ----
test('a party made in a cave, a house or a building is the surface\'s too: stepping out or waking keeps it', () => {
  // a surface, and a cave entered from it (the surface is copied into state.cave before any party exists)
  const lead = mkHero({ x: 3, y: 3, px: centre(3), py: centre(3) })
  const surface = mkState(lead)
  surface.map = roomOf(12)
  const cave = () => buildCaveState(surface, { x: 3, y: 3, caveDepth: 2, label: 'cave 1' },
    { map: roomOf(12), entities: [], playerSpawn: { x: 6, y: 6 }, theme: 'cave' })
  for (const leave of [s => restoreSurface(s), s => adventureRespawn(s, { x: 5, y: 5 })]) {
    const state = cave()
    assert.equal(surface.party, undefined)
    // as the cheat makes it, the Archer and the Mage joining in the cave
    const party = ensureParty(state)
    assert.ok(party === state.party && ensureParty(state) === party)
    joinMember(state, 'ranged'); joinMember(state, 'magic')
    state.player.coins = 4                                     // a coin picked up in the cave
    const out = leave(state)
    assert.ok(out.party === party, 'the party is the surface\'s after the door')
    assert.equal(adoptLead(out), true)
    assert.ok(out.party.members[out.party.lead] === out.player)
    assert.equal(out.party.members.ranged.coins, 4)            // the purse came out too
    assert.deepEqual(followerKeys(out), ['ranged', 'magic'])
    delete surface.party                                       // the next round's surface, as it was
  }
  // on the surface, nothing to carry: the party is made and kept as before
  const open = mkState(mkHero())
  const made = ensureParty(open)
  assert.ok(open.party === made && made.members.melee === open.player)
})

test('followers are drawn where the hero can see them, and not on the coach', () => {
  const state = mkState(mkHero()); state.map = roomOf(20)
  for (const row of state.map) for (const c of row) c.visible = true
  state.party = makeParty(state.player)
  joinMember(state, 'ranged'); joinMember(state, 'magic')
  const keys = () => visibleFollowers(state).map(m => m.attackMode)
  assert.deepEqual(keys(), ['ranged', 'magic'])
  state.party.members.ranged.x = 5; state.party.members.ranged.y = 6
  state.map[6][5].visible = false
  assert.deepEqual(keys(), ['magic'])
  state.coachRide = {}
  assert.equal(visibleFollowers(state).length, 0)
  assert.equal(visibleFollowers({ map: state.map, player: state.player }).length, 0)
})

test('the save keeps who has joined, and a bad record is no party', () => {
  const { state } = partyOf()
  joinMember(state, 'magic')
  assert.deepEqual(partyRecord(state.party), { joined: ['melee', 'magic'] })
  assert.deepEqual(normalizeParty({ joined: ['magic', 'melee', 'magic', 'troll'] }), { joined: ['melee', 'magic'] })
  assert.equal(normalizeParty({ joined: ['melee'] }), null)
  assert.equal(normalizeParty({ joined: ['ranged', 'magic'] }), null)
  assert.equal(normalizeParty({}), null)
  assert.equal(normalizeParty(null), null)
  assert.equal(normalizeParty('x'), null)
})

// ---- final fix wave: talents, the ware, the rite, the glide ----
test('a member joined after Mursun sydän has its heart once, and keeps it', () => {
  const lead = mkHero({ attackMode: 'melee', maxHp: 10, hp: 10 })
  lead.talents = ['mursun_sydan']
  applyTalents(lead)                                             // as startNewRun does before the party is made
  assert.deepEqual([lead.maxHp, lead.talentHp], [12, 2])
  const { state } = partyOf(lead)
  const archer = joinMember(state, 'ranged')
  adoptLead(state)
  assert.deepEqual([archer.maxHp, archer.talentHp], [12, 2])
  adoptLead(state)
  assert.deepEqual([archer.maxHp, archer.hp, archer.talentHp, lead.maxHp, lead.hp, lead.talentHp], [12, 12, 2, 12, 12, 2])
})

test('a talent learned with the Warrior driving reaches every member, once', () => {
  const { lead, archer, mage, state } = threeOf()
  const base = [lead, archer, mage].map(m => m.maxHp)
  assert.ok(state.player === lead)
  assert.equal(grantTalent(state, 'mursun_sydan'), true)
  adoptLead(state)
  assert.deepEqual([lead, archer, mage].map(m => m.maxHp), base.map(b => b + HEART_BONUS))
  adoptLead(state)
  assert.deepEqual([lead, archer, mage].map(m => m.maxHp), base.map(b => b + HEART_BONUS))
  assert.deepEqual([lead, archer, mage].map(m => m.talentHp), [HEART_BONUS, HEART_BONUS, HEART_BONUS])
})

test('the one taken over does not buy the ware it stands on', () => {
  const { state } = threeOf()
  state.wareHold = false
  switchLead(state)
  assert.equal(state.wareHold, true)
  const open = partyOf(); holdUnderfoot(open.state)
  assert.equal(open.state.wareHold, true)
})

test('no switch during the rite or the pull to it', () => {
  for (const k of ['rite', 'tripPull']) {
    const { lead, state } = threeOf()
    state[k] = {}
    assert.equal(switchLead(state), false, k)
    assert.ok(state.player === lead && state.party.lead === 'melee', k)
  }
})

test('a second switch mid-glide sets off from where the camera is', () => {
  const { lead, archer, mage, state } = threeOf()
  archer.px = lead.px + 64
  mage.py = lead.py + 64
  switchLead(state)
  tickGlide(state.party, 0.1)
  const was = cameraPoint(state)
  assert.ok(was.px > lead.px && was.px < archer.px)
  switchLead(state)
  assert.ok(state.player === mage)
  assert.deepEqual(cameraPoint(state), was)
  assert.deepEqual(state.party.glide, { px: was.px, py: was.py, t: 0 })
})

test('a rebuilt lead taken in drops the glide; a frame with none keeps it', () => {
  const { state } = threeOf()
  state.map = roomOf(20)
  const glide = state.party.glide = { px: 0, py: 0, t: 0.05 }
  assert.equal(adoptLead(state), false)
  assert.ok(state.party.glide === glide)
  state.player = { ...state.player }                             // as cave.js does
  assert.equal(adoptLead(state), true)
  assert.equal(state.party.glide, null)
})

// ---- stage 3, Task 4: fainting ----
test('a follower set down is let go by whatever held it, and its walk does not read the jump as a step', () => {
  const { lead, archer, state } = threeOf()
  state.map = roomOf(20)
  lead.x = 10; lead.y = 10; lead.px = centre(10); lead.py = centre(10)
  const m = { type: 'monster', hp: 5, px: archer.px + 20, py: archer.py }
  grabPlayer(archer, m)
  m.mech = { grip: archer.held }
  archer._wpx = archer.px; archer._wpy = archer.py           // the walk's memory of where he stood
  seatFollowers(state)
  assert.equal(archer.held, null)
  assert.equal(m.mech.grip, null)
  assert.deepEqual([archer._wpx, archer._wpy], [archer.px, archer.py])
  tickWalk(archer, 1 / 60)
  assert.equal(archer.swayAmp, 0, 'no sway from the jump')
})

test('a follower set down is let go by a crab that had it in its pincers, and nobody else is', () => {
  const { lead, archer, state } = threeOf()
  state.map = roomOf(20)
  lead.x = 10; lead.y = 10; lead.px = centre(10); lead.py = centre(10)
  const pinching = { ...makeCrab(3, 3), px: archer.px + 10, py: archer.py, aimKey: 'ranged', grabState: 'grabbing', grabTimer: 1.5 }
  const onLead = { ...makeCrab(10, 11), px: lead.px, py: lead.py + 20, aimKey: 'melee', grabState: 'grabbing', grabTimer: 1.5 }
  state.entities.push(pinching, onLead)
  seatFollowers(state)
  assert.equal(pinching.grabState, null, 'the crab lets the Archer go')
  assert.equal(pinching.grabTimer, 0)
  assert.ok(pinching.grabCooldown > 0, 'and does not catch the next one at once')
  assert.equal(onLead.grabState, 'grabbing', 'the crab on the driven member keeps its grip')
})

test('Shift and the hand-over share the hand-over itself: handTo drives the member named', () => {
  const { lead, mage, state } = threeOf()
  lead.charging = { t: 1 }; lead.sprinting = true; lead.wasSprinting = true; lead.sprintT = 0.3
  mage.needRelease = true; mage.follow = { stuck: 1 }
  handTo(state, 'magic')
  assert.ok(state.player === mage && state.party.lead === 'magic')
  assert.equal(lead.charging, null)
  assert.equal(lead.sprinting, false)
  assert.equal(lead.wasSprinting, false)
  assert.equal(lead.sprintT, 0)
  assert.equal(mage.needRelease, false)
  assert.equal(mage.follow, null)
  assert.equal(state.entranceHold, true)
  assert.ok(state.party.glide)
  assert.equal(state.sfx.cues.at(-1).name, 'stance-switch')
})

// ---- stage 3 final review: the one taken over ----
test('the one taken over drops its brain\'s wind-up, burst and fight: no blow goes off nobody asked for', () => {
  const sword = { type: 'weapon', weaponType: 'longsword', name: 'Longsword', damage: 3, heavy: true }
  for (const how of ['switchLead', 'passLead']) {
    const { lead, archer, mage, state } = threeOf()
    state.map = roomOf(20)
    for (const [b, x] of [[lead, 10], [archer, 8], [mage, 12]]) { b.x = x; b.y = 10; b.px = centre(x); b.py = centre(10) }
    lead.weapon = sword
    switchLead(state)                                            // the Archer drives; the Warrior is a helper
    assert.ok(state.player === archer)
    // what the helpers' brain left on the Warrior: a charge blade held this long, a burst, its fight record
    Object.assign(lead, { charging: { t: 0.3 }, burstShots: { n: 2 }, fight: { foe: 1 }, meleeCooldown: 0, attackTimer: 0 })
    if (how === 'switchLead') { switchLead(state); switchLead(state) }   // the Archer, the Mage, the Warrior
    else { mage.fainted = true; mage.hp = 0; passLead(state) }           // the Mage down: the Warrior is next
    assert.ok(state.player === lead, `${how}: the Warrior drives`)
    for (const k of ['charging', 'burstShots', 'fight']) assert.equal(lead[k], null, `${how}: ${k}`)
    heroFight(state, lead, neutralInput(), 1 / 60, heroHookSpies().hooks, { bound: false, frog: false })
    assert.equal(lead.attackTimer, 0, `${how}: no swing on the first frame with nothing pressed`)
  }
})
