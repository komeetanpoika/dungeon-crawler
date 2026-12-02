// Whom each enemy goes for (systems/party-aim.js): the nearest member of the
// party it can see, kept until that member faints, hides or runs off; the
// story's creatures, the city's people and villagers only ever go for the
// member the player drives. And the bodies a fight is about (systems/party.js
// partyBodies, eachBody).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aimFor, leadOnly, foeOfParty, struckBodies, forgetAim, pinHold, markLeadOnlyShots } from '../renderer/systems/party-aim.js'
import { readFileSync } from 'node:fs'
import { makeParty, joinMember, leadOf, partyBodies, eachBody, isConscious, switchLead, withHero } from '../renderer/systems/party.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE } from '../renderer/systems/entities.js'
import { makeCrab, updateCrab } from '../renderer/systems/crab.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const centre = t => t * 32 + 16
const roomOf = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
const place = (b, x, y) => { b.x = x; b.y = y; b.px = centre(x); b.py = centre(y); return b }
const wall = (state, ...cells) => { for (const [x, y] of cells) state.map[y][x] = { tile: TILE.WALL } }

// A 20×20 room: the enemy at (4,10), the Archer 3 tiles east of it, the
// driven Warrior 6, the Mage 8 tiles south.
function scene(over = {}) {
  const lead = mkHero()
  const state = mkState(lead); state.map = roomOf(20)
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  place(lead, 10, 10); place(archer, 7, 10); place(mage, 4, 18)
  const e = place({ type: 'monster', hp: 3, maxHp: 3, ...over }, 4, 10)
  return { state, lead, archer, mage, e }
}
// `n` looks: each call is a whole look's time, so each one looks
const looks = (state, e, n) => { let got; for (let i = 0; i < n; i++) got = aimFor(state, e, PARTY.aimEvery); return got }
const lostLooks = Math.round(PARTY.aimLost / PARTY.aimEvery)

test('without a party the enemy goes for state.player', () => {
  const state = mkState(mkHero()); state.map = roomOf(20)
  const e = place({ type: 'monster', hp: 3, maxHp: 3 }, 4, 10)
  assert.ok(aimFor(state, e, 0.016) === state.player)
})

test('an enemy picks the nearest member it can see and keeps it while it stays in sight', () => {
  const { state, lead, archer, e } = scene()
  assert.ok(aimFor(state, e, 0.016) === archer)
  assert.equal(e.aimKey, 'ranged')
  place(lead, 5, 10)                                        // the driver steps up beside it
  for (let t = 0; t < 1; t += 0.05) assert.ok(aimFor(state, e, 0.05) === archer)
})

test('a wall hides a member: the enemy picks the one it can see', () => {
  const { state, archer, mage, e } = scene()
  place(mage, 4, 12); wall(state, [4, 11])                  // nearer than the Archer, but behind a wall
  assert.ok(aimFor(state, e, 0.016) === archer)
})

test('a target out of sight for aimLost seconds, or past aimDrop tiles, is dropped for the nearest seen', () => {
  {
    const { state, archer, mage, e } = scene()
    assert.ok(aimFor(state, e, 0.016) === archer)
    wall(state, [6, 9], [6, 10], [6, 11])                   // hides the Archer, and the Warrior behind him
    assert.ok(looks(state, e, lostLooks - 1) === archer, 'kept a while out of sight')
    assert.ok(looks(state, e, 1) === mage, 'dropped for the one it sees')
    assert.equal(e.aimKey, 'magic')
  }
  {
    const { state, lead, archer, e } = scene()
    assert.ok(aimFor(state, e, 0.016) === archer)
    place(archer, 4 + PARTY.aimDrop + 1, 10)                // runs off past aimDrop, still in the open
    assert.ok(looks(state, e, 1) === lead, 'dropped at the next look')
  }
})

test('a fainted member is dropped at once and never picked', () => {
  const { state, lead, archer, e } = scene()
  assert.ok(aimFor(state, e, 0.016) === archer)
  archer.fainted = true
  assert.ok(aimFor(state, e, 0.016) === lead, 'between looks')
  for (let i = 0; i < 8; i++) assert.ok(looks(state, e, 1) === lead)
  const fresh = place({ type: 'monster', hp: 3, maxHp: 3 }, 4, 10)
  assert.ok(aimFor(state, fresh, 0.016) === lead, 'a fresh look passes him over')
  archer.fainted = false; archer.hp = 0
  assert.ok(!isConscious(archer))
  assert.ok(aimFor(state, place({ type: 'monster', hp: 3, maxHp: 3 }, 4, 10), 0.016) === lead, 'nor at 0 hp')
})

test('a story creature, a city person, a villager turned hostile and a peaceful one go only for the driven member', () => {
  for (const over of [{ type: 'hirvi' }, { type: 'npc', species: 'watchman', hostile: true, cityKey: 3 },
    { type: 'npc', species: 'villager', hostile: true }, { type: 'npc', species: 'villager' }]) {
    const { state, e } = scene(over)
    const label = JSON.stringify(over)
    assert.ok(aimFor(state, e, 0.016) === leadOf(state), label)
    assert.ok(looks(state, e, 4) === leadOf(state), label)
    assert.equal(foeOfParty(e), false, label)
    assert.equal(struckBodies(state, e).length, 1, label)
    assert.ok(struckBodies(state, e)[0] === leadOf(state), label)
  }
  for (const over of [{ type: 'hirvi' }, { type: 'npc', species: 'watchman', hostile: true, cityKey: 3 },
    { type: 'npc', species: 'villager', hostile: true }, { type: 'monster', taleKey: 'tale:1,2' }])
    assert.equal(leadOnly(over), true, JSON.stringify(over))
  for (const t of ['hiekkamato', 'skorpioni', 'keisariskorpioni', 'kuoppaleuka', 'monster'])
    assert.equal(leadOnly({ type: t }), false, t)
})

test('a wolf (born hostile) picks like any foe', () => {
  const { state, archer, e } = scene({ type: 'npc', species: 'wolf', hostile: true })
  assert.equal(leadOnly(e), false)
  assert.equal(foeOfParty(e), true)
  assert.ok(aimFor(state, e, 0.016) === archer)
  assert.equal(struckBodies(state, e).length, 3)
})

test('an enemy holding a member keeps it whoever is nearer', () => {
  for (const hold of [{ mech: { grip: {} } }, { grabState: 'grabbing' }]) {
    const { state, lead, archer, e } = scene()
    Object.assign(e, { aimKey: 'ranged' }, hold)
    place(lead, 5, 10)
    wall(state, [6, 9], [6, 10], [6, 11])                   // and the Archer out of its sight
    let got
    for (let t = 0; t < 4; t += 0.05) got = aimFor(state, e, 0.05)
    assert.ok(got === archer, JSON.stringify(hold))
  }
  // caught while it had no target (so as the driven member): it keeps the driver, though the Archer is nearer
  const { state, lead, archer, e } = scene({ mech: { grip: {} } })
  place(archer, 5, 10)
  for (let i = 0; i < 4; i++) assert.ok(looks(state, e, 1) === lead)
  assert.equal(e.aimKey, 'melee', 'and names the one it holds')
})

test('a holder with no target keeps the one it caught when the player switches to another', () => {
  for (const hold of [{ mech: { grip: {} } }, { grabState: 'grabbing' }]) {
    const { state, lead, archer, e } = scene(hold)
    const label = JSON.stringify(hold)
    assert.ok(aimFor(state, e, 0.016) === lead, label)
    assert.equal(e.aimKey, 'melee', label)
    assert.equal(switchLead(state), true, label)
    assert.ok(state.player === archer, label)
    for (let i = 0; i < 8; i++) assert.ok(looks(state, e, 1) === lead, `${label}: still the Warrior it holds`)
  }
})

test('a crab whose target faints mid-grab lets go, pins nobody, and does not pinch the driven member', () => {
  const { state, lead, archer } = scene()
  const crab = place(makeCrab(4, 10), 4, 10)
  state.entities.push(crab)
  Object.assign(crab, { aimKey: 'ranged', grabState: 'grabbing', grabTimer: 1.5, grabDamageTimer: 0.3 })
  assert.ok(aimFor(state, crab, 0.016) === archer, 'it holds the Archer')
  archer.hp = 0; archer.fainted = true
  assert.ok(aimFor(state, crab, 0.016) === lead)
  assert.notEqual(crab.grabState, 'grabbing')
  assert.equal(crab.grabTimer, 0)
  assert.equal(crab.aimKey, undefined, 'no key pinned on the driven member')
  const hp = lead.hp
  lead.grabbed = false
  updateCrab(crab, state, 0.016)                            // its next step, as the driven member it runs as
  assert.equal(lead.grabbed, false, 'the pinch did not pass to the Warrior')
  assert.equal(lead.hp, hp)
  // a grip whose member dropped out before the faint let it go (a blow after the faint pass) runs as the driver, unnamed:
  // Monsteri's own hold then finds the driver not held and rests
  const m = scene({ mech: { grip: {} }, aimKey: 'ranged' })
  m.archer.fainted = true
  assert.ok(aimFor(m.state, m.e, 0.016) === m.lead)
  assert.equal(m.e.aimKey, undefined)
})

test('a crab whose target faints mid-grab does not grab the driven member beside it in the same frame', () => {
  const { state, lead, archer } = scene()
  const crab = place(makeCrab(4, 10), 4, 10)
  state.entities.push(crab)
  place(lead, 4, 10); lead.px = crab.px + 20                 // 20 px off: inside the crab's grab range
  lead.grabbed = false
  Object.assign(crab, { aimKey: 'ranged', grabState: 'grabbing', grabTimer: 1.5, grabDamageTimer: 0.3, grabCooldown: 0 })
  archer.hp = 0; archer.fainted = true
  const aim = aimFor(state, crab, 0.016)
  assert.ok(aim === lead)
  updateCrab(crab, state, 0.016)                            // the step stepFoe makes right after the aim
  assert.notEqual(crab.grabState, 'grabbing', 'no fresh grab on the Warrior')
  assert.equal(lead.grabbed, false)
  assert.ok(crab.grabCooldown > 0, 'it waits out its cooldown, as after a grab of its own')
})

test('a crab names the member it pinches in the frame the pinch begins: a switch straight after does not move it', () => {
  const { state, lead, archer } = scene()
  const crab = place(makeCrab(4, 10), 4, 10)
  state.entities.push(crab)
  place(lead, 4, 10); lead.px = crab.px + 20                 // 20 px off: inside the crab's grab range
  // with nobody named it steps as the driven member (game.js stepFoe, no lens), and catches him
  updateCrab(crab, state, 0.016)
  assert.equal(crab.grabState, 'grabbing')
  assert.equal(crab.aimKey, undefined, 'the crab\'s own step names nobody')
  pinHold(state, crab)                                      // stepFoe, right after its update
  assert.equal(crab.aimKey, 'melee', 'the pinch is the Warrior\'s from this frame on')
  // were the driver to change before its next look (the pinch refuses Shift; a faint's hand-over does not ask),
  // the crab still holds the Warrior, and nobody else is pinched
  lead.grabbed = false
  assert.equal(switchLead(state), true)
  assert.ok(state.player === archer)
  assert.ok(aimFor(state, crab, 0.016) === lead)
  assert.equal(crab.aimKey, 'melee')
  // Monsteri's grip is named the same way, and a named holder, one holding nothing or a body in no party are left as they are
  const m = scene()
  m.e.mech = { grip: {} }
  withHero(m.state, m.archer, () => pinHold(m.state, m.e))   // the body its step ran as
  assert.equal(m.e.aimKey, 'ranged')
  pinHold(m.state, m.e)
  assert.equal(m.e.aimKey, 'ranged', 'a named holder keeps its name')
  const idle = scene()
  pinHold(idle.state, idle.e)
  assert.equal(idle.e.aimKey, undefined, 'nothing held, nothing named')
  const plain = mkState(mkHero()); plain.map = roomOf(20)
  const lone = place({ ...makeCrab(4, 10), grabState: 'grabbing' }, 4, 10)
  pinHold(plain, lone)
  assert.equal(lone.aimKey, undefined, 'no party, no key')
})

test('what a story creature or the city shot this frame is marked for the driven member alone; a foe\'s shot is not', () => {
  const { state } = scene()
  const old = { px: 0, py: 0, friendly: false }
  const watch = place({ type: 'norppavahti', hp: 5, maxHp: 5 }, 4, 10)
  const wolf = place({ type: 'npc', species: 'wolf', hp: 5, maxHp: 5 }, 4, 10)
  state.projectiles = [old]
  const from = state.projectiles.length
  const harpoon = { px: 1, py: 1, friendly: false }
  state.projectiles.push(harpoon)                           // its step threw a harpoon
  markLeadOnlyShots(state, watch, from)
  assert.equal(harpoon.leadOnly, true)
  assert.equal(old.leadOnly, undefined, 'a shot already in the air before its step is not its')
  const bite = { px: 2, py: 2, friendly: false }
  const at = state.projectiles.length
  state.projectiles.push(bite)
  markLeadOnlyShots(state, wolf, at)
  assert.equal(bite.leadOnly, undefined, 'a wolf\'s is the party\'s affair')
  // a body in no party marks nothing
  const plain = mkState(mkHero())
  const lone = { px: 0, py: 0, friendly: false }
  plain.projectiles.push(lone)
  markLeadOnlyShots(plain, watch, 0)
  assert.equal(lone.leadOnly, undefined)
})

test('a target that drops out between looks is forgotten at once', () => {
  const { state, lead, archer, e } = scene()
  assert.ok(aimFor(state, e, 0.016) === archer)
  assert.ok(e.aimT > 0, 'between looks from here')
  e.worm = { last: { px: 1, py: 1 }, vx: 9, vy: 9 }
  archer.fainted = true
  assert.ok(aimFor(state, e, 0.016) === lead)
  assert.equal(e.aimKey, undefined, 'its key gone before the next look')
  assert.equal(e.worm.last, null)
  assert.equal(e.worm.vx, 0)
})

test('the aim\'s distances are in tiles', () => {
  const src = readFileSync(new URL('../renderer/data/party.js', import.meta.url), 'utf8')
  assert.match(src, /aimSight: 9, +\/\/ tiles: /)
  assert.match(src, /aimDrop: 14, +\/\/ tiles: /)
})

test('a change of target forgets the sand worm\'s and the troll\'s speed memory', () => {
  const { state, lead, archer, e } = scene()
  e.worm = { last: { px: 1, py: 1 }, vx: 9, vy: 9 }
  e.quarry = { last: { px: 1, py: 1 }, vx: 9, vy: 9 }
  e.aimKey = 'ranged'
  archer.fainted = true
  assert.ok(aimFor(state, e, PARTY.aimEvery) === lead)
  assert.equal(e.aimKey, 'melee')
  for (const m of [e.worm, e.quarry]) {
    assert.equal(m.last, null)
    assert.equal(m.vx, 0); assert.equal(m.vy, 0)
  }
  // kept on the same target, the memory is kept
  e.worm.last = { px: 2, py: 2 }; e.worm.vx = 5
  assert.ok(looks(state, e, 2) === lead)
  assert.deepEqual(e.worm.last, { px: 2, py: 2 }); assert.equal(e.worm.vx, 5)
  forgetAim({ type: 'monster' })                            // nothing to forget is no harm
})

test('on the coach only the driven member is a body', () => {
  const { state, lead } = scene()
  state.coachRide = {}
  const bodies = partyBodies(state)
  assert.equal(bodies.length, 1)
  assert.ok(bodies[0] === lead)
})

test('the bodies are the conscious members in order, each under the lens; without a party the hero alone', () => {
  const { state, lead, archer, mage } = scene()
  archer.fainted = true
  const bodies = partyBodies(state)
  assert.equal(bodies.length, 2)
  assert.ok(bodies[0] === lead && bodies[1] === mage)
  const seen = []
  eachBody(state, b => { seen.push([b, state.player]) })
  assert.equal(seen.length, 2)
  assert.ok(seen.every(([b, p]) => b === p), 'state.player is the body')
  assert.ok(state.player === lead, 'and is put back')
  const plain = mkState(mkHero())
  assert.equal(partyBodies(plain).length, 1)
  assert.ok(partyBodies(plain)[0] === plain.player)
  let n = 0
  eachBody(plain, b => { n++; assert.ok(b === plain.player) })
  assert.equal(n, 1)
})
