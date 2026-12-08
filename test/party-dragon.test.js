// The helpers against the dragon boss (systems/party-dragon.js and
// party-brain.js fightDragon): they aim at its neck from where they may
// stand, press only when a blow would bite, and step out of its way.
// Heroes and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { neckAim, safeFrom, wouldBite, dodgeFrom } from '../renderer/systems/party-dragon.js'
import { helperInput } from '../renderer/systems/party-brain.js'
import { makeDragonBoss } from '../renderer/systems/dragonboss.js'
import { rigPose, toWorld, headWorld } from '../renderer/systems/dragon-rig.js'
import { DRAGON } from '../renderer/data/dragon-boss.js'
import { PARTY } from '../renderer/data/party.js'
import { makeParty, joinMember, handTo, leadOf, followerKeys, partyField } from '../renderer/systems/party.js'
import { slotTile, slotFieldFor } from '../renderer/systems/party-follow.js'
import { makeRangedContents, makeWandContents, weaponContents, TILE } from '../renderer/systems/entities.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const S = 32
const centre = t => t * S + S / 2
const openRoom = n => Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => ({ tile: x === 0 || y === 0 || x === n - 1 || y === n - 1 ? TILE.WALL : TILE.FLOOR })))
const put = (b, px, py) => Object.assign(b, { px, py, x: Math.floor(px / S), y: Math.floor(py / S) })
// a dragon at tile (20,20) of a 40×40 room, facing east (its head toward +x),
// awake, opened, its target the driven Warrior
const dragon = (over = {}) => Object.assign(makeDragonBoss(20, 20), { px: centre(20), py: centre(20), facing: 0, inCombat: true, opened: true, noticed: true, aimKey: 'melee' }, over)

function scene(over = {}) {
  const warrior = mkHero({ attackMode: 'melee', meleeCooldown: 0, rangedCooldown: 0, attackTimer: 0 })
  const state = mkState(warrior); state.map = openRoom(40)
  state.party = makeParty(warrior)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  archer.ranged = makeRangedContents('shortbow'); archer.ammo = { arrow: 10, bolt: 10, stone: 10 }
  const e = dragon(over)
  state.entities = [e]
  put(warrior, e.px + 5 * S, e.py + 2 * S)
  return { state, warrior, archer, mage, e }
}
function viewOf(state, member, foes) {
  const { nav, field } = partyField(state)
  const keys = followerKeys(state), i = keys.indexOf(member.attackMode)
  const slot = slotTile(nav, field, leadOf(state), i, keys.length)
  return { nav, field, slot, slotField: slotFieldFor(nav, slot), foes, map: state.map }
}
const think = (state, member, foes) => helperInput(member, leadOf(state), viewOf(state, member, foes), 1 / 60)

test('they aim at the neck, not the body', () => {
  const e = dragon()
  const p = rigPose(e), n = toWorld(p.neck[3].x, p.neck[3].y, e)
  const aim = neckAim(e)
  assert.equal(aim.px, n.x); assert.equal(aim.py, n.y)
  assert.ok(Math.hypot(aim.px - e.px, aim.py - e.py) > DRAGON.buffet.crowdRadius, 'past where the wings are roused')
})

test('where they may stand: off the body; an Archer out of the bite too, the Warrior beside the neck', () => {
  const e = dragon()
  const archer = { attackMode: 'ranged' }, warrior = { attackMode: 'melee' }
  const tile = (px, py) => [Math.floor(px / S), Math.floor(py / S)]
  assert.equal(safeFrom(e, archer)(...tile(e.px, e.py + 2 * S)), false, 'against the body')
  assert.equal(safeFrom(e, archer)(...tile(e.px + 4 * S, e.py + 5 * S)), true, 'well off its side')
  const { mouth } = headWorld(e)
  assert.equal(safeFrom(e, archer)(...tile(mouth.x + S, mouth.y)), false, 'before the mouth')
  const n = neckAim(e)
  assert.equal(safeFrom(e, warrior)(...tile(n.px, n.py + S)), true, 'the Warrior beside the neck')
  assert.equal(safeFrom(e, warrior)(...tile(e.px, e.py + 2 * S)), false, 'but not where the wings would throw him')
})

test('wouldBite: only while it is busy with someone else, or open', () => {
  assert.equal(wouldBite(dragon({ state: 'idle' }), 'ranged'), false)
  assert.equal(wouldBite(dragon({ state: 'bite_wind' }), 'ranged'), true)
  assert.equal(wouldBite(dragon({ state: 'bite_wind' }), 'melee'), false)
  assert.equal(wouldBite(dragon({ state: 'spent' }), 'melee'), true)
})

test('a wind-up is answered only once it has run dodgeReact seconds', () => {
  const { mouth } = headWorld(dragon())
  const near = { px: mouth.x, py: mouth.y + S }
  const e = dragon({ state: 'bite_wind', stateDur: 0.5, stateTimer: 0.5 - PARTY.dodgeReact / 2, aimKey: 'ranged' })
  assert.equal(dodgeFrom(near, e, 'ranged'), null)
  e.stateTimer = 0.5 - PARTY.dodgeReact - 0.01
  const v = dodgeFrom(near, e, 'ranged')
  assert.ok(v, 'then it steps')
  const { ang } = headWorld(e)
  assert.ok(Math.abs(v.x * Math.cos(ang) + v.y * Math.sin(ang)) < 0.01, 'across the head\'s line')
  assert.ok(v.y > 0, 'to the side it already stands on')
})

test('they step out of the fire, the lane, the wings and the landing ring, and back from a swipe', () => {
  const late = { stateDur: 1, stateTimer: 0 }
  const e0 = dragon()
  const { mouth } = headWorld(e0)
  const inFire = { px: mouth.x + 2 * S, py: mouth.y + 4 }
  const v = dodgeFrom(inFire, dragon({ state: 'breath', ...late }), 'ranged')
  assert.ok(v && Math.abs(v.x) < 0.2, 'out of the cone, across it')
  assert.equal(dodgeFrom({ px: mouth.x - 2 * S, py: mouth.y + 6 * S }, dragon({ state: 'breath', ...late }), 'ranged'), null, 'well clear of it')
  const lane = dodgeFrom({ px: e0.px + 9 * S, py: e0.py + S / 2 }, dragon({ state: 'charge_wind', ...late, lane: 12 * S }), 'ranged')
  assert.ok(lane && Math.abs(lane.y) > 0.9, 'out of the lane, sideways')
  const wings = dodgeFrom({ px: e0.px, py: e0.py + 3 * S }, dragon({ state: 'buffet_wind', ...late }), 'ranged')
  assert.ok(wings && wings.y > 0.9, 'away from the body')
  const ring = dodgeFrom({ px: e0.px + S, py: e0.py }, dragon({ state: 'hover', ...late, landAt: { x: e0.px, y: e0.py } }), 'ranged')
  assert.ok(ring && ring.x > 0.9, 'out of the landing ring')
  const swipe = dodgeFrom({ px: e0.px + 5 * S, py: e0.py + 2 * S }, dragon({ state: 'swipe_wind', ...late }), 'ranged')
  assert.ok(swipe && swipe.x > 0.5, 'back, away from its shoulders')
  assert.equal(dodgeFrom({ px: e0.px + 4 * S, py: e0.py + 7 * S }, dragon({ state: 'idle' }), 'ranged'), null, 'idle threatens nobody')
})

test('the Archer in place holds her shot on its guard and looses while it is busy with the Warrior', () => {
  const { state, archer, e } = scene({ state: 'idle' })
  // lined up on the neck's row, 5 tiles off its side
  const n = neckAim(e)
  put(archer, n.px, n.py + 5 * S)
  const idle = think(state, archer, [e]).input
  assert.equal(idle.attack, false, 'on guard: nothing would bite')
  assert.equal(idle.facing, 'north')
  e.state = 'bite_wind'; e.stateDur = 0.5; e.stateTimer = 0.45
  const busy = think(state, archer, [e]).input
  assert.equal(busy.attack, true, 'busy with the Warrior: the neck is bare to her')
  assert.equal(busy.move.x, 0); assert.equal(busy.move.y, 0)
})

test('the Archer it is coming for steps out of its way instead of shooting', () => {
  const { state, archer, e } = scene({ state: 'breath', stateDur: 1, stateTimer: 0.5, aimKey: 'ranged' })
  const { mouth } = headWorld(e)
  put(archer, mouth.x + 3 * S, mouth.y + 4)
  const out = think(state, archer, [e]).input
  assert.equal(out.attack, false)
  assert.ok(out.move.y !== 0, 'across the fire')
})

test('a Mage with only the Gust keeps by the driven member: it does the dragon no harm', () => {
  const { state, mage, e } = scene({ state: 'bite_wind', stateDur: 0.5, stateTimer: 0.45 })
  const n = neckAim(e)
  put(mage, n.px, n.py + 2 * S)
  const r = think(state, mage, [e])
  assert.equal(r.input.attack, false)
  assert.equal(r.engaged, true)
})

test('the Warrior helper makes for the side of the neck, not the body', () => {
  const { state, warrior, archer, e } = scene({ state: 'idle' })
  handTo(state, 'ranged')                          // the Archer driven, the Warrior helping
  warrior.weapon = weaponContents('sword')
  put(archer, e.px + 4 * S, e.py + 6 * S)
  put(warrior, e.px + 3 * S, e.py + 6 * S)
  const n = neckAim(e)
  const v = think(state, warrior, [e]).input
  assert.equal(v.attack, false)
  // he walks up toward the neck (north, toward the dragon's line)
  assert.equal(v.move.y, -1)
  // beside it, he swings while the dragon is busy with the Archer
  put(warrior, n.px, n.py + S)
  e.state = 'bite_wind'; e.stateDur = 0.5; e.stateTimer = 0.45; e.aimKey = 'ranged'
  assert.equal(think(state, warrior, [e]).input.attack, true)
})

test('a Mage with only the Gust walks clear of the body rather than stand against it', () => {
  const { state, mage, e } = scene({ state: 'idle' })
  put(mage, e.px, e.py + 3 * S)                    // beside the body, under the wings
  const r = think(state, mage, [e]).input
  assert.equal(r.attack, false)
  assert.equal(r.move.y, 1, 'away from the body')
  put(mage, e.px - 1 * S, e.py + 6 * S)            // well off its side, out of the bite
  const still = think(state, mage, [e]).input
  assert.equal(still.move.x, 0); assert.equal(still.move.y, 0)
})

test('the one it goes for may stand within its bite to shoot (it is attacked wherever it stands)', () => {
  const e = dragon({ aimKey: 'ranged' })
  const { mouth } = headWorld(e)
  const tile = [Math.floor((mouth.x + S) / S), Math.floor(mouth.y / S)]
  assert.equal(safeFrom(e, { attackMode: 'ranged' })(...tile), true)
  assert.equal(safeFrom(dragon({ aimKey: 'melee' }), { attackMode: 'ranged' })(...tile), false)
})
