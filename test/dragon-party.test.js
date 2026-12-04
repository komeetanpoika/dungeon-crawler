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
  it('and for busyGrace seconds after the attack, so a shot in the air still counts; never mid-roar', () => {
    assert.equal(busyFor(mkBoss({ state: 'recover', aimKey: 'melee', busyT: 0.3 }), 'ranged'), true)
    assert.equal(busyFor(mkBoss({ state: 'recover', aimKey: 'melee', busyT: 0.3 }), 'melee'), false)
    assert.equal(busyFor(mkBoss({ state: 'recover', aimKey: 'melee', busyT: 0 }), 'ranged'), false)
    const e = mkBoss({ state: 'bite', stateTimer: DT / 2, stateDur: DRAGON.bite.strike, aimKey: 'melee', landed: true })
    const state = mkState(e, put(mkPlayer(0, 0), e.px - 8 * T, e.py))
    updateDragonBoss(e, state, DT, () => 0.9)
    assert.equal(e.state, 'recover')
    assert.equal(e.busyT, DRAGON.busyGrace, 'the grace is full as the attack ends')
    for (let i = 0; i < Math.ceil(DRAGON.busyGrace / DT) + 1; i++) updateDragonBoss(e, state, DT, () => 0.9)
    assert.equal(busyFor(e, 'ranged'), false, 'and runs out')
    const roar = mkBoss({ state: 'roar', aimKey: 'melee', busyT: 0.4 })
    const n = neckAt(roar)
    assert.equal(shotAtDragon(roar, n.x, n.y, 2, 'ranged').mult, 0)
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

// A party of two in the open: the driven Warrior (its target) and the Archer.
function partyScene(bossOver = {}) {
  const lead = mkHero({ hp: 30, maxHp: 30 })
  const state = { ...mkHeroState(lead), map: openMap(), fireZones: [] }
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged')
  Object.assign(archer, { hp: 30, maxHp: 30 })
  const e = mkBoss({ aimKey: 'melee', ...bossOver })
  state.entities = [e]
  return { state, lead, archer, e }
}

describe('what it does reaches every member in its way', () => {
  it('the fire burns whoever stands in the cone, not only its target', () => {
    const { state, lead, archer, e } = partyScene({ state: 'breath', stateTimer: 1, stateDur: 1, headAim: 0, neckRear: 0.35, glow: 1 })
    const p = rigPose(e), m = toWorld(p.mouth.x, p.mouth.y, e)
    put(lead, m.x + 2 * T, m.y)                  // in the fire
    put(archer, m.x + 3 * T, m.y + 8)            // in the fire too
    for (let i = 0; i < 30; i++) { lead.invulnTimer = 0; archer.invulnTimer = 0; updateDragonBoss(e, state, DT, () => 0.5) }
    assert.ok(lead.hp < 30, 'its target burns')
    assert.ok(archer.hp < 30, 'and so does the Archer beside him')
  })
  it('the wings throw everyone pressed against the body', () => {
    const { state, lead, archer, e } = partyScene({ state: 'buffet_wind', stateTimer: DT / 2, stateDur: 0.55 })
    put(lead, e.px, e.py + 2.5 * T); put(archer, e.px, e.py - 2.5 * T)
    updateDragonBoss(e, state, DT, () => 0.5)
    assert.equal(lead.hp, 30 - DRAGON.buffet.damage)
    assert.equal(archer.hp, 30 - DRAGON.buffet.damage)
    assert.ok(archer.knockback, 'thrown')
  })
  it('a bite meant for one bites another whose head is in its way, once', () => {
    const { state, lead, archer, e } = partyScene({ state: 'bite', stateTimer: DRAGON.bite.strike, stateDur: DRAGON.bite.strike })
    put(lead, e.px - 6 * T, e.py)                // its target, out of reach behind it
    const p = rigPose({ ...e, lunge: 1, neckRear: 0 }), h = toWorld(p.head.x, p.head.y, e)
    put(archer, h.x, h.y)                        // where the head will strike
    for (let i = 0; i < 12; i++) { archer.invulnTimer = 0; updateDragonBoss(e, state, DT, () => 0.5) }
    assert.equal(archer.hp, 30 - DRAGON.bite.damage, 'bitten once')
    assert.equal(lead.hp, 30)
    assert.equal(e.state, 'recover', 'a bite that bit anyone leaves no opening')
  })
  it('the fire it leaves on the floor burns every member standing in it', async () => {
    const { updateFireZones, makeFireZone } = await import('../renderer/systems/fire.js')
    const a = { px: 3 * T + 16, py: 3 * T + 16, x: 3, y: 3 }, b = { px: 4 * T + 16, py: 3 * T + 16, x: 4, y: 3 }
    const zone = { ...makeFireZone([{ x: 3, y: 3 }, { x: 4, y: 3 }]), hostile: true }
    const out = updateFireZones([zone], [], () => [a, b], 1)
    assert.equal(out.burns.length, 2)
  })
})

// rng values handed out in order, then 0.5
const seq = (...v) => () => (v.length ? v.shift() : 0.5)
// a hero beside the head of a dragon at (20,20) facing east: within the
// bite's reach of the head, off its line to the south
const besideHead = e => [e.px + 5 * T, e.py + 2 * T]

describe('up close it does more than bite', () => {
  it('the bite comes at different speeds', () => {
    const fast = mkBoss(), slow = mkBoss()
    const s1 = mkState(fast, put(mkPlayer(0, 0), ...besideHead(fast)))
    const s2 = mkState(slow, put(mkPlayer(0, 0), ...besideHead(slow)))
    updateDragonBoss(fast, s1, DT, seq(0.99, 0))
    updateDragonBoss(slow, s2, DT, seq(0.99, 0.999))
    assert.equal(fast.state, 'bite_wind'); assert.equal(slow.state, 'bite_wind')
    const [lo, hi] = DRAGON.bite.vary
    assert.ok(Math.abs(fast.stateDur - DRAGON.bite.wind * lo) < 0.01, `${fast.stateDur}`)
    assert.ok(Math.abs(slow.stateDur - DRAGON.bite.wind * hi) < 0.01, `${slow.stateDur}`)
  })
  it('a bite that missed may snap again, quicker; the opening comes after the last', () => {
    const e = mkBoss({ state: 'bite', stateTimer: DT / 2, stateDur: DRAGON.bite.strike, snaps: 0 })
    const state = mkState(e, put(mkPlayer(0, 0), e.px - 8 * T, e.py))   // nowhere near the head
    updateDragonBoss(e, state, DT, seq(0))
    assert.equal(e.state, 'bite_wind', 'it coils again')
    assert.ok(Math.abs(e.stateDur - DRAGON.bite.againWind) < 0.01)
    e.state = 'bite'; e.stateTimer = DT / 2; e.stateDur = DRAGON.bite.strike
    updateDragonBoss(e, state, DT, seq(0))
    assert.equal(e.state, 'spent', 'never a third')
    const once = mkBoss({ state: 'bite', stateTimer: DT / 2, stateDur: DRAGON.bite.strike, snaps: 0 })
    updateDragonBoss(once, mkState(once, put(mkPlayer(0, 0), e.px - 8 * T, e.py)), DT, seq(0.99))
    assert.equal(once.state, 'spent', 'or no second at all')
    assert.ok(DRAGON.bite.again[1] < DRAGON.bite.again[3], 'more often as it tires')
  })
  it('the swipe: the head cocks to the far side and sweeps through the near one', () => {
    const e = mkBoss()
    const hero = put(mkPlayer(0, 0), ...besideHead(e))
    const state = mkState(e, hero)
    updateDragonBoss(e, state, DT, seq(0))
    assert.equal(e.state, 'swipe_wind')
    for (let i = 0; i < 20; i++) updateDragonBoss(e, state, DT, seq(0.5))
    assert.ok(e.headAim < -0.2, `cocked past him to the far side (${e.headAim.toFixed(2)})`)
    run(e, state, 1.2, x => x.state !== 'swipe_wind' && x.state !== 'swipe')
    assert.equal(hero.hp, 30 - DRAGON.swipe.damage, 'a step aside does not get clear of it')
    assert.equal(e.state, 'recover', 'it landed: no opening')
  })
  it('a member off to the far side of the head is not swept (a short arc round its target)', () => {
    const lead = mkHero({ hp: 30, maxHp: 30 })
    const state = { ...mkHeroState(lead), map: openMap(), fireZones: [] }
    state.party = makeParty(lead)
    const archer = joinMember(state, 'ranged'); Object.assign(archer, { hp: 30, maxHp: 30 })
    const e = mkBoss({ aimKey: 'melee' }); state.entities = [e]
    put(lead, ...besideHead(e))
    put(archer, e.px + 5 * T, e.py - 4.5 * T)      // in front, well round to the other side
    updateDragonBoss(e, state, DT, seq(0))
    assert.equal(e.state, 'swipe_wind')
    run(e, state, 1.2, x => x.state !== 'swipe_wind' && x.state !== 'swipe')
    assert.equal(lead.hp, 30 - DRAGON.swipe.damage)
    assert.equal(archer.hp, 30)
  })
  it('backing off out of the head\'s reach gets clear of a swipe, and it lies open', () => {
    const e = mkBoss()
    const hero = put(mkPlayer(0, 0), ...besideHead(e))
    const state = mkState(e, hero)
    updateDragonBoss(e, state, DT, seq(0))
    assert.equal(e.state, 'swipe_wind')
    put(hero, e.px + 9 * T, e.py + 4 * T)
    run(e, state, 1.2, x => x.state !== 'swipe_wind' && x.state !== 'swipe')
    assert.equal(hero.hp, 30)
    assert.equal(e.state, 'spent')
  })
})

function run(e, state, secs, until) {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    state.player.invulnTimer = 0
    updateDragonBoss(e, state, DT, () => 0.5)
    if (until(e)) return
  }
}
