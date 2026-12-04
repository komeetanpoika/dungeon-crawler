// The dragon and the party (docs: the dragon-party design): it can only watch
// one of you. While it attacks its target the others can hurt its neck; it
// turns on whoever hurt it most once an attack is over; what it does reaches
// every member in its way; up close it does more than bite.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  makeDragonBoss, updateDragonBoss, strikeDragon, shotAtDragon, landOnDragon, busyFor, softNeckFor, BOSS_HP,
} from '../renderer/systems/dragonboss.js'
import { rigPose, toWorld } from '../renderer/systems/dragon-rig.js'
import { DRAGON } from '../renderer/data/dragon-boss.js'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'
import { aimFor } from '../renderer/systems/party-aim.js'
import { makeParty, joinMember } from '../renderer/systems/party.js'
import { mkHero, mkState as mkHeroState } from './helpers/hero-state.js'

const T = 32
const DT = 1 / 60
function openMap(w = 40, h = 40) {
  const map = createMap(w, h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map[y][x].tile = TILE.FLOOR
  return map
}
function mkPlayer(px, py) { return { type: 'player', x: Math.floor(px / T), y: Math.floor(py / T), px, py, hp: 30, maxHp: 30 } }
function mkState(boss, player, map = openMap()) { return { player, map, projectiles: [], entities: [boss], fireZones: [], hitEffects: [], feedback: { floats: [] } } }
function mkBoss(over = {}) {
  const e = makeDragonBoss(20, 20)
  return Object.assign(e, { px: 20 * T + 16, py: 20 * T + 16, facing: 0, inCombat: true, attackCooldown: 0 }, over)
}
const put = (b, px, py) => { b.px = px; b.py = py; b.x = Math.floor(px / T); b.y = Math.floor(py / T); return b }
// the neck's middle joint in the world: a blade or a shot there meets the neck
const neckAt = e => { const p = rigPose(e); return toWorld(p.neck[2].x, p.neck[2].y, e) }
// a swing that covers what lies within a tile of the hero
const reachOf = hero => (x, y) => Math.hypot(x - hero.px, y - hero.py) < T

describe('busy: while it attacks one member the others can hurt its neck', () => {
  const ATTACKS = ['bite_wind', 'bite', 'swipe_wind', 'swipe', 'breath_wind', 'breath', 'lash_wind', 'lash', 'charge_wind', 'charge']
  it('only for a member of the party who is not its target, and only mid-attack', () => {
    for (const state of ATTACKS) {
      const e = mkBoss({ state, aimKey: 'melee' })
      assert.equal(busyFor(e, 'ranged'), true, state)
      assert.equal(busyFor(e, 'melee'), false, `${state}: its target is not`)
      assert.equal(busyFor(e, undefined), false, `${state}: alone nobody is`)
    }
    for (const state of ['idle', 'spent', 'recover', 'roar', 'stunned', 'winded', 'buffet_wind', 'hover']) {
      assert.equal(busyFor(mkBoss({ state, aimKey: 'melee' }), 'ranged'), false, state)
    }
    assert.equal(busyFor(mkBoss({ state: 'bite_wind' }), 'ranged'), false, 'with no target named nobody is')
  })
  it('a blade on the neck: a hit for the one it is not attacking, a glance for its target', () => {
    const e = mkBoss({ state: 'bite_wind', aimKey: 'melee' })
    const n = neckAt(e)
    const hero = mkPlayer(n.x, n.y + 20)
    assert.equal(strikeDragon(hero, e, reachOf(hero), 'ranged').mult, DRAGON.strike.busy.neck)
    assert.equal(strikeDragon(hero, e, reachOf(hero), 'melee').mult, 0)
    assert.equal(strikeDragon(hero, e, reachOf(hero)).mult, 0, 'no key: alone')
    assert.equal(DRAGON.strike.busy.head, 0, 'the head is still behind its scales')
  })
  it('a shot is judged the same way', () => {
    const e = mkBoss({ state: 'breath_wind', aimKey: 'magic' })
    const n = neckAt(e)
    assert.equal(shotAtDragon(e, n.x, n.y, 2, 'ranged').mult, DRAGON.strike.busy.neck)
    assert.equal(shotAtDragon(e, n.x, n.y, 2, 'magic').mult, 0)
    assert.equal(shotAtDragon(e, e.px, e.py, 2, 'ranged').mult, 0, 'the body still turns it')
  })
  it('never makes a part harder than its guard already has it', () => {
    const e = mkBoss({ state: 'spent', aimKey: 'melee' })
    const n = neckAt(e)
    assert.equal(shotAtDragon(e, n.x, n.y, 2, 'ranged').mult, DRAGON.strike.open.neck)
  })
  it('softNeckFor: what the driven member sees shimmer', () => {
    assert.equal(softNeckFor(mkBoss({ state: 'bite', aimKey: 'melee' }), 'ranged'), true)
    assert.equal(softNeckFor(mkBoss({ state: 'bite', aimKey: 'melee' }), 'melee'), false)
    assert.equal(softNeckFor(mkBoss({ state: 'spent', aimKey: 'melee' }), 'melee'), true, 'open is open to all')
    assert.equal(softNeckFor(mkBoss({ state: 'idle', aimKey: 'melee' }), 'ranged'), false)
    assert.equal(softNeckFor(mkBoss({ state: 'bite', aimKey: 'melee', lift: 1 }), 'ranged'), false, 'not in the air')
  })
})

describe('it turns on whoever hurt it most', () => {
  it('a hit counts the hp against the member who dealt it; a glance counts nothing', () => {
    const e = mkBoss()
    const state = mkState(e, mkPlayer(0, 0))
    const hit = landOnDragon(state, e, { part: 'neck', mult: 1, at: { x: e.px, y: e.py } }, { dmg: 2, mark: { struckBy: 'ranged' } })
    assert.deepEqual(hit.wrath, { ranged: 2 })
    const again = landOnDragon(state, hit, { part: 'neck', mult: 1, at: { x: e.px, y: e.py } }, { dmg: 1, mark: { struckBy: 'ranged' } })
    assert.deepEqual(again.wrath, { ranged: 3 })
    assert.deepEqual(hit.wrath, { ranged: 2 }, 'the copy before is untouched')
    landOnDragon(state, again, { part: 'core', mult: 0, at: { x: e.px, y: e.py } }, { mark: { struckBy: 'magic' } })
    assert.deepEqual(again.wrath, { ranged: 3 })
    const alone = landOnDragon(state, e, { part: 'head', mult: 2, at: { x: e.px, y: e.py } }, { dmg: 2 })
    assert.equal(alone.wrath, undefined, 'no key, no count')
  })
  it('when the attack is over, the one who hurt it most becomes its target and the count starts over', () => {
    const e = mkBoss({ state: 'spent', stateTimer: DT / 2, aimKey: 'melee', wrath: { ranged: 3, melee: 2 } })
    const state = mkState(e, put(mkPlayer(0, 0), e.px + 4 * T, e.py))
    updateDragonBoss(e, state, DT, () => 0.5)
    assert.equal(e.state, 'idle')
    assert.equal(e.turnOn, 'ranged')
    assert.equal(e.wrath, null)
  })
  it('its own target hurting it most keeps it where it is', () => {
    const e = mkBoss({ state: 'recover', stateTimer: DT / 2, aimKey: 'melee', wrath: { ranged: 1, melee: 4 } })
    const state = mkState(e, put(mkPlayer(0, 0), e.px + 4 * T, e.py))
    updateDragonBoss(e, state, DT, () => 0.5)
    assert.equal(e.turnOn, undefined)
    assert.equal(e.wrath, null)
  })
  it('aimFor turns it at once to the member named, if it can see them', () => {
    const lead = mkHero()
    const state = mkHeroState(lead); state.map = openMap(20, 20)
    state.party = makeParty(lead)
    const archer = joinMember(state, 'ranged')
    put(lead, 10 * T + 16, 10 * T + 16); put(archer, 10 * T + 16, 14 * T + 16)
    const e = put({ type: 'monster', hp: 3, maxHp: 3 }, 8 * T + 16, 10 * T + 16)
    assert.ok(aimFor(state, e, 0.016) === lead, 'the nearest first')
    e.turnOn = 'ranged'
    assert.ok(aimFor(state, e, 0.016) === archer, 'between looks too')
    assert.equal(e.aimKey, 'ranged')
    assert.equal(e.turnOn, undefined)
    for (let i = 0; i < 8; i++) assert.ok(aimFor(state, e, 0.25) === archer, 'and kept')
    // a member it cannot turn to (fainted) is forgotten; it keeps its target
    archer.fainted = true
    e.aimKey = 'melee'; e.turnOn = 'ranged'
    assert.ok(aimFor(state, e, 0.016) === lead)
    assert.equal(e.turnOn, undefined)
  })
})
