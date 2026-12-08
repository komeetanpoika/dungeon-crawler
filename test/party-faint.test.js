// Fainting, waking and defeat (systems/party-faint.js): a member at 0 health
// faints where it stands, whatever held or ailed it let go; if it was the
// driven one, the next one standing takes over. The fainted wake with 1
// health once the party has been out of a fight for a while, and all three
// down wake the party whole at the last town (game.js's death block).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faint, faintFallen, allDown, inFight, tickWake, reviveParty, clearStatuses } from '../renderer/systems/party-faint.js'
import { makeParty, joinMember, switchLead, passLead, leadOf, followerKeys, adoptLead, seatFollowers, partyField, trySwitch, switchRefusal } from '../renderer/systems/party.js'
import { stepFollowers } from '../renderer/systems/party-step.js'
import { slotTile } from '../renderer/systems/party-follow.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE } from '../renderer/systems/entities.js'
import { grabPlayer, releaseHolds } from '../renderer/systems/player-bind.js'
import { buildCaveState, restoreSurface, adventureRespawn, restHero } from '../renderer/systems/cave.js'
import { damagePlayer } from '../renderer/systems/player-damage.js'
import { heroPresses } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const S = 32
const centre = t => t * S + S / 2
const roomOf = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
const place = (b, x, y) => { b.x = x; b.y = y; b.px = centre(x); b.py = centre(y); return b }
const press = (state, hero) => heroPresses(state, hero, { ...neutralInput(), swap: true }, heroHookSpies().hooks)

// A 30×30 room: the driven Warrior at (10,10), the Archer a tile west of
// him, the Mage a tile east.
function threeOf() {
  const lead = mkHero({ attackMode: 'melee' })
  const state = mkState(lead); state.map = roomOf(30)
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  place(lead, 10, 10); place(archer, 9, 10); place(mage, 11, 10)
  return { state, lead, archer, mage }
}
// a monster after the party (its brain chasing them)
const chaser = (x, y) => place({ type: 'monster', variant: 'weak', hp: 3, maxHp: 3, ai: { mode: 'chase' } }, x, y)

test('a member at 0 faints: statuses gone, holds let go from both ends', () => {
  const { state, archer } = threeOf()
  // held in Monsteri's grip, as monsteri.js grab does it
  const m = place({ type: 'monster', hp: 5, maxHp: 5 }, 8, 10)
  state.entities.push(m)
  grabPlayer(archer, m)
  m.mech = { grip: archer.held }
  assert.throws(() => JSON.stringify(m), /circular/i, 'the grip and its holder make a loop')
  archer.hp = 0
  Object.assign(archer, {
    poison: { t: 3 }, hex: { t: 5 }, hexWard: 2, ice: { t: 1, dur: 1 }, knockback: { vx: 1, vy: 0, t: 0.2 },
    rain: { t: 2 }, sandSlow: { t: 2 }, charging: { kind: 'draw', t: 0.5 }, burstShots: { n: 2 }, follow: { stuck: 1 }, fight: { foe: 1 },
    grabbed: true, blocking: true, sprinting: true, wasSprinting: true, needRelease: true,
    drunk: 2, full: 1, sprintT: 0.4, trance: 4, attackTimer: 0.15, attackDuration: 0.22, shell: { hits: 2, t: 3 },
  })
  assert.deepEqual(faintFallen(state), ['ranged'])
  // the swing it was in and the Ward on it end with the faint: nothing would run them down while it lies (it is not stepped)
  assert.equal(archer.attackTimer, 0, 'no swing arc frozen over the fainted')
  assert.equal(archer.shell, null, 'no Ward on the fainted')
  assert.equal(archer.fainted, true)
  assert.equal(archer.hp, 0)
  assert.equal(archer.held, null)
  assert.equal(m.mech.grip, null)
  assert.doesNotThrow(() => JSON.stringify(m))
  for (const k of ['poison', 'ice', 'knockback', 'rain', 'sandSlow', 'charging', 'burstShots', 'follow', 'fight', 'hex'])
    assert.equal(archer[k], null, k)
  for (const k of ['grabbed', 'blocking', 'sprinting', 'wasSprinting', 'needRelease']) assert.equal(archer[k], false, k)
  for (const k of ['drunk', 'full', 'sprintT', 'hexWard']) assert.equal(archer[k], 0, k)
  assert.equal(archer.trance, 4, 'the trip is the driven member\'s: fainting leaves it alone')
  const cue = state.sfx.cues.at(-1)
  assert.deepEqual([cue.name, cue.px, cue.py], ['player-death', archer.px, archer.py], 'the sound where the member fell')
  // a follower fainting hands nothing on, and nobody faints twice
  assert.ok(state.player === leadOf(state) && state.party.lead === 'melee')
  assert.deepEqual(faintFallen(state), [])
  // clearStatuses on a body nothing ails or holds is no harm
  clearStatuses(mkHero())
})

test('the driven member fainting hands control to the next conscious one, who must let go of the key', () => {
  const { state, lead, archer, mage } = threeOf()
  Object.assign(state, { entranceHold: false, coachHold: false, exitMenuHold: false, wareHold: false })
  lead.hp = 0; lead.charging = { kind: null, t: 0.4 }; lead.blocking = true
  archer.needRelease = false
  assert.deepEqual(faintFallen(state), ['melee'])
  assert.ok(lead.fainted)
  assert.ok(state.player === archer)
  assert.equal(state.party.lead, 'ranged')
  assert.equal(archer.needRelease, true, 'a key held for the Warrior does nothing for the Archer until let go')
  for (const k of ['entranceHold', 'coachHold', 'exitMenuHold', 'wareHold']) assert.equal(state[k], true, k)
  assert.ok(state.party.glide, 'the camera glides onto the one who took over')
  assert.equal(lead.charging, null)
  assert.equal(lead.blocking, false)
  // the next one standing in the party's order, round: the Mage down, the Archer falling, the Warrior wakes
  lead.fainted = false; lead.hp = 1
  mage.hp = 0; archer.hp = 0
  assert.deepEqual(faintFallen(state), ['ranged', 'magic'])
  assert.ok(state.player === lead && state.party.lead === 'melee')
  // with nobody standing there is no one to hand to
  lead.hp = 0
  assert.deepEqual(faintFallen(state), ['melee'])
  assert.ok(state.player === lead && state.party.lead === 'melee')
  assert.equal(passLead(state), null)
})

test('passLead hands on with no refusals: not the rite, not a key held', () => {
  const { state, lead, mage } = threeOf()
  state.rite = { t: 0 }
  lead.stocks = { t: 9 }
  state.party.members.ranged.fainted = true
  assert.equal(passLead(state), 'magic')
  assert.ok(state.player === mage)
  assert.equal(mage.needRelease, true)
})

test('Shift skips the fainted, and with nobody standing says so', () => {
  const { state, lead, archer, mage } = threeOf()
  archer.fainted = true; archer.hp = 0
  assert.equal(switchLead(state), true)
  assert.ok(state.player === mage)
  assert.equal(switchLead(state), true)
  assert.ok(state.player === lead)
  mage.fainted = true; mage.hp = 0
  assert.equal(switchLead(state), false)
  assert.ok(state.player === lead)
  press(state, lead)
  assert.equal(state.feedback.bubble.text, 'No one else is standing.')
  assert.ok(state.player === lead)
  // a party of one walks alone, as ever
  const one = mkHero({ attackMode: 'melee' }), s1 = mkState(one)
  s1.party = makeParty(one)
  press(s1, one)
  assert.equal(s1.feedback.bubble.text, 'I walk alone.')
})

test('a refused switch says the true reason, and only that: alone, nobody standing, or nothing at all', () => {
  // nobody else joined (and no party at all): I walk alone
  const one = mkHero({ attackMode: 'melee' }), s1 = mkState(one)
  s1.party = makeParty(one)
  assert.equal(trySwitch(s1), false)
  assert.equal(s1.feedback.bubble.text, 'I walk alone.')
  assert.equal(switchRefusal(s1), 'I walk alone.')
  const plain = mkState(mkHero())
  assert.equal(trySwitch(plain), false)
  assert.equal(plain.feedback.bubble.text, 'I walk alone.')
  // followers joined, none on their feet
  const down = threeOf()
  down.archer.fainted = true; down.mage.hp = 0
  assert.equal(trySwitch(down.state), false)
  assert.equal(down.state.feedback.bubble.text, 'No one else is standing.')
  assert.ok(down.state.player === down.lead)
  // refused for anything else: no thought (the stocks, the coach, the rite, the pull to it, a crab's pinch)
  for (const why of [s => { s.state.rite = { t: 0 } }, s => { s.state.tripPull = { t: 0 } }, s => { s.lead.stocks = { t: 9 } }, s => { s.state.coachRide = {} }, s => { s.lead.grabbed = true }]) {
    const t = threeOf()
    why(t)
    assert.equal(trySwitch(t.state), false)
    assert.equal(t.state.feedback.bubble, null, why.toString())
    assert.equal(switchRefusal(t.state), null)
    assert.ok(t.state.player === t.lead)
  }
  // handed on: no thought either
  const ok = threeOf()
  assert.equal(trySwitch(ok.state), true)
  assert.ok(ok.state.player === ok.archer)
  assert.equal(ok.state.feedback.bubble, null)
  // Shift goes through it: during the rite, with everyone standing, Shift thinks nothing
  const rite = threeOf()
  rite.state.rite = { t: 0 }
  press(rite.state, rite.lead)
  assert.equal(rite.state.feedback.bubble, null)
  // and in a crab's pincers Shift hands nothing on and thinks nothing (passLead, a faint's hand-over, still hands on)
  const pinched = threeOf()
  pinched.lead.grabbed = true
  press(pinched.state, pinched.lead)
  assert.ok(pinched.state.player === pinched.lead)
  assert.equal(pinched.state.feedback.bubble, null)
  assert.equal(passLead(pinched.state), 'ranged')
})

test('the fainted wake with 1 health after 2 s out of a fight, and not while it lasts', () => {
  const { state, archer } = threeOf()
  archer.hp = 0; faintFallen(state)
  state.entities.push(chaser(15, 10))                      // 5 tiles from the driven Warrior
  for (let i = 0; i < 30; i++) assert.deepEqual(tickWake(state, 0.1), [])
  assert.ok(archer.fainted, 'still down while the fight lasts')
  state.entities = []
  assert.deepEqual(tickWake(state, 1.9), [])
  assert.ok(archer.fainted)
  assert.deepEqual(tickWake(state, 0.2), ['ranged'])
  assert.equal(archer.fainted, false)
  assert.equal(archer.hp, 1)
  assert.equal(archer.follow, null)
  const f = state.feedback.floats.at(-1)
  assert.deepEqual([f.text, f.kind], ['+1', 'heal'])
  // a fight starting again sets the count back to nothing
  archer.hp = 0; faintFallen(state)
  tickWake(state, 1.5)
  state.entities.push(chaser(15, 10))
  tickWake(state, 0.1)
  state.entities = []
  assert.deepEqual(tickWake(state, 1.9), [])
  assert.deepEqual(tickWake(state, 0.2), ['ranged'])
  assert.equal(PARTY.wakeAfter, 2)
})

test('a blow taken or dealt in the last 3 s is a fight', () => {
  const { state, lead, archer } = threeOf()
  archer.hp = 0; faintFallen(state)
  assert.equal(inFight(state), false)
  lead.invulnTimer = 1
  assert.equal(damagePlayer(state, 1, 'hit', null, lead), false, 'refused by the i-frames')
  assert.equal(state.party.blowT, PARTY.blowMemory)
  assert.equal(PARTY.blowMemory, 3)
  assert.equal(inFight(state), true)
  tickWake(state, 2.9)
  assert.equal(inFight(state), true)
  tickWake(state, 0.2)
  assert.equal(inFight(state), false)
  assert.equal(state.party.blowT, 0)
  // a fainted body takes nothing and keeps no fight going
  damagePlayer(state, 1, 'hit', null, archer)
  assert.equal(state.party.blowT, 0)
  // a body in no party has no clock
  const plain = mkState(mkHero())
  damagePlayer(plain, 1, 'hit')
  assert.equal(plain.party, undefined)
  // while all are down, or none, nothing counts
  const all = threeOf()
  for (const m of [all.lead, all.archer, all.mage]) m.hp = 0
  faintFallen(all.state)
  assert.deepEqual(tickWake(all.state, 5), [])
  assert.equal(all.state.party.calmT, 0)
})

test('a chasing foe more than 12 tiles from every conscious member is no fight, however near a fainted body', () => {
  const { state, lead, archer, mage } = threeOf()
  place(lead, 2, 10); place(mage, 2, 11); place(archer, 16, 10)
  archer.hp = 0; faintFallen(state)
  const foe = chaser(15, 10)                                // 1 tile from the fainted Archer, 13 from the Warrior
  state.entities.push(foe)
  assert.equal(PARTY.fightReach, 12)
  assert.equal(inFight(state), false)
  place(foe, 14, 10)                                        // 12 from the Warrior: in reach
  assert.equal(inFight(state), true)
  foe.ai = { mode: 'patrol' }
  assert.equal(inFight(state), false, 'one that has not noticed the party')
  foe.ai = { mode: 'hunt', lastSeen: { x: 2, y: 10 } }
  assert.equal(inFight(state), true, 'one hunting where it saw them last')
  foe.hp = 0
  assert.equal(inFight(state), false, 'a dead one')
  state.entities = [place({ type: 'monster', variant: 'weak', hp: 3, maxHp: 3, inCombat: true, opened: true }, 14, 10)] // opened: helpers fight only what the party is already fighting
  assert.equal(inFight(state), true, 'one with no brain, in a fight')
  state.entities = [place({ type: 'npc', species: 'villager', hp: 3, ai: { mode: 'chase' } }, 3, 10)]
  assert.equal(inFight(state), false, 'a villager is no foe')
})

test('all down is all down, and reviveParty wakes everyone whole', () => {
  const { state, lead, archer, mage } = threeOf()
  archer.hp = 0; faintFallen(state)
  assert.equal(allDown(state), false)
  mage.hp = 0; lead.hp = 0
  assert.deepEqual(faintFallen(state), ['melee', 'magic'])
  assert.equal(allDown(state), true)
  assert.ok(state.player === lead, 'nobody left to take over')
  archer.dents = 2; mage.dents = 1; mage.shell = { hp: 1 }; archer.burstShots = { n: 1 }
  reviveParty(state)
  for (const m of [lead, archer, mage]) assert.equal(m.fainted, false)
  for (const m of [archer, mage]) {
    assert.equal(m.hp, m.maxHp)
    assert.equal(m.dents, 0)
  }
  assert.equal(mage.shell, null)
  assert.equal(archer.burstShots, null)
})

test('the death block\'s wake: the respawn, then reviveParty, then the followers set down beside the lead', () => {
  const { state, lead, archer, mage } = threeOf()
  for (const m of [lead, archer, mage]) m.hp = 0
  faintFallen(state)
  const back = adventureRespawn(state, { x: 20, y: 20 })
  reviveParty(back)
  assert.ok(back.party === state.party)
  assert.equal(back.player.fainted, false)
  assert.equal(back.player.hp, back.player.maxHp)
  for (const k of followerKeys(back)) {
    const m = back.party.members[k]
    assert.equal(m.fainted, false, k)
    assert.equal(m.hp, m.maxHp, k)
  }
  assert.equal(adoptLead(back), true)
  assert.equal(allDown(back), false)
  for (const k of followerKeys(back)) {
    const m = back.party.members[k]
    assert.ok(Math.hypot(m.x - 20, m.y - 20) <= 3, `${k} set down beside the lead at (${m.x},${m.y})`)
  }
})

test('leaving a cave mid-grab leaves a stored cave that serialises', () => {
  const lead = mkHero({ attackMode: 'melee', x: 3, y: 3, px: centre(3), py: centre(3) })
  const surface = mkState(lead); surface.map = roomOf(12)
  surface.party = makeParty(lead)
  const archer = joinMember(surface, 'ranged')
  const state = buildCaveState(surface, { x: 3, y: 3, caveDepth: 2, label: 'cave 1' },
    { map: roomOf(12), entities: [], playerSpawn: { x: 6, y: 6 }, theme: 'cave' })
  adoptLead(state)
  const m = place({ type: 'monster', hp: 5, maxHp: 5, isBoss: true }, 8, 6)
  state.entities.push(m)
  grabPlayer(archer, m)
  m.mech = { grip: archer.held }
  assert.throws(() => JSON.stringify(restoreSurface(state).caveInstances['cave 1']), /circular/i, 'stored as it is, the grip loops')
  for (const k of followerKeys(state)) releaseHolds(state.party.members[k])
  const out = restoreSurface(state)
  assert.doesNotThrow(() => JSON.stringify(out.caveInstances['cave 1']))
  assert.equal(archer.held, null)
  assert.equal(m.mech.grip, null)
  // nothing held, nothing to let go
  assert.equal(releaseHolds(mkHero()), null)
})

test('restHero resets what the respawn always reset', () => {
  const tired = () => mkHero({
    hp: 2, dents: 3, armorRestT: 1, mendT: 1, trophyDebt: 2, dawnT: 5, dawnGrace: 1,
    flurry: 3, flurryT: 1, rushT: 2, shell: { hp: 1 }, burstShots: { n: 2 }, sprinting: true,
  })
  const check = (h, label) => {
    assert.equal(h.hp, h.maxHp, label)
    for (const k of ['dents', 'armorRestT', 'mendT', 'trophyDebt', 'dawnT', 'dawnGrace', 'flurry', 'flurryT', 'rushT']) assert.equal(h[k], 0, `${label}: ${k}`)
    assert.equal(h.shell, null, label)
    assert.equal(h.burstShots, null, label)
    assert.equal(h.sprinting, false, label)
  }
  const h = tired()
  assert.ok(restHero(h) === h, 'in place')
  check(h, 'restHero')
  const was = tired(), state = mkState(was)
  const back = adventureRespawn(state, { x: 1, y: 1 })
  check(back.player, 'adventureRespawn')
  assert.ok(back.player !== was, 'the respawn wakes a new body')
  assert.deepEqual([back.player.x, back.player.y, back.player.px, back.player.py], [1, 1, centre(1), centre(1)])
  assert.equal(was.hp, 2, 'and leaves the old one as it was')
})

test('a fainted follower is not stepped, and the one standing keeps its slot', () => {
  const lead = mkHero({ x: 6, y: 10, px: centre(6), py: centre(10), attackMode: 'melee' })
  const state = mkState(lead); state.map = roomOf(20)
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  seatFollowers(state)
  archer.hp = 0; faintFallen(state)
  const at = { px: archer.px, py: archer.py, walkPhase: archer.walkPhase }
  lead.x += 5; lead.px += 5 * S
  for (let i = 0; i < 120; i++) stepFollowers(state, 1 / 60, heroHookSpies().hooks)
  assert.deepEqual({ px: archer.px, py: archer.py, walkPhase: archer.walkPhase }, at, 'the fainted Archer lies where he fell')
  // the Mage walks to the second of two slots, not to the one slot of a lone follower
  const { nav, field } = partyField(state)
  const t = slotTile(nav, field, lead, 1, 2)
  assert.notDeepEqual(t, slotTile(nav, field, lead, 0, 1), 'the two slots differ here')
  const off = Math.hypot(mage.px - centre(t.x), mage.py - centre(t.y)) / S
  assert.ok(off <= PARTY.stopFollow + 0.5, `the Mage is ${off.toFixed(2)} tiles from her slot`)
})

test('faint on its own: 0 health, fainted, everything let go', () => {
  const { state, mage } = threeOf()
  mage.hp = 3; mage.poison = { t: 1 }
  faint(state, 'magic')
  assert.equal(mage.hp, 0)
  assert.equal(mage.fainted, true)
  assert.equal(mage.poison, null)
})

test('the party\'s faint and wake numbers', () => {
  assert.equal(PARTY.wakeAfter, 2)
  assert.equal(PARTY.fightReach, 12)
  assert.equal(PARTY.blowMemory, 3)
})
