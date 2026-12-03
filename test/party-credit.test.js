// What the party makes carries its maker (systems/party.js keyOf, memberOf,
// withMaker, stampFrom): a shot, a cast's bolt, thorns and marks, a fire zone
// and a reflected shot are stamped with the key of the member who made them,
// land as that member (the lens, where systems/projectiles.js resolves the
// hit), and fire burns that member and nobody else. A body in no party is
// stamped with nothing. game.js's half (hurtEntity, noteHeroKill, the cull)
// is read as text in test/party-wiring.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeParty, joinMember, withHero, keyOf, memberOf, withMaker, stampFrom } from '../renderer/systems/party.js'
import { stepProjectiles } from '../renderer/systems/projectiles.js'
import { makeFireZone, updateFireZones, FIRE_TICK_INTERVAL } from '../renderer/systems/fire.js'
import { heroFight } from '../renderer/systems/hero-step.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { tickFootwork } from '../renderer/systems/footwork.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { makeMonster, makeWandContents, makeWornContents, weaponContents, makeRangedContents, TILE } from '../renderer/systems/entities.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

// the Warrior leads; the Archer and the Mage have joined, standing where he stands
const party = () => {
  const lead = mkHero(), state = mkState(lead)
  state.party = makeParty(lead)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  return { state, lead, archer, mage }
}
// a plain monster standing on cell (x, y), at its centre
const monsterAt = (x, y) => ({ ...makeMonster(x, y, 'strong'), px: x * 32 + 16, py: y * 32 + 16 })
// an open floor of n × n cells
const floor = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
// the stepper's hooks, noting who state.player is at each call
const lensHooks = (state, seen) => ({
  isHittable: () => true,
  hurt: (e, damage) => { seen.push(['hurt', state.player]); e.hp -= damage; return e },
  landed: () => { seen.push(['landed', state.player]) },
  detonate: () => { seen.push(['detonate', state.player]) },
  cull: entities => { seen.push(['cull', state.player]); return entities },
  as: (p, fn) => withMaker(state, p.by, fn),
})
const DT = 1 / 8
// an input record: nothing held but what `over` says
const input = (over = {}) => ({ ...neutralInput(), ...over })
const still = { vx: 0, vy: 0, walkedFrom: { px: 80, py: 80 }, bound: false, frog: false, blocking: false, wasGrabbed: false }

test('keyOf names members only, and memberOf falls back to state.player', () => {
  const hero = mkHero(), solo = mkState(hero)
  assert.equal(keyOf(solo, hero), undefined, 'a body in no party has no key')
  assert.ok(memberOf(solo, 'ranged') === hero)
  assert.ok(memberOf(solo, undefined) === hero)
  const { state, lead, archer, mage } = party()
  assert.equal(keyOf(state, archer), 'ranged')
  assert.equal(keyOf(state, mage), 'magic')
  assert.equal(keyOf(state, lead), 'melee')
  assert.ok(memberOf(state, 'ranged') === archer)
  assert.ok(memberOf(state, 'magic') === mage)
  assert.ok(memberOf(state, undefined) === lead, 'no key: whoever state.player is')
  // a body standing in a member's stance is not that member
  assert.equal(keyOf(state, mkHero({ attackMode: 'ranged' })), undefined)
  assert.equal(keyOf(state, undefined), undefined)
  // a key nobody holds yet
  const two = mkState(mkHero()); two.party = makeParty(two.player); joinMember(two, 'ranged')
  assert.ok(memberOf(two, 'magic') === two.player)
})

test('withMaker runs fn as the member and puts the driver back', () => {
  const { state, lead, archer } = party()
  let seen = null
  const got = withMaker(state, 'ranged', () => { seen = state.player; return 7 })
  assert.ok(seen === archer)
  assert.equal(got, 7, 'what fn returns')
  assert.ok(state.player === lead)
  // the driver's own key, a key nobody holds, no key: plain fn, as the driver
  const two = mkState(mkHero()); two.party = makeParty(two.player); joinMember(two, 'ranged')
  for (const [s, k] of [[state, 'melee'], [two, 'magic'], [state, undefined]]) {
    withMaker(s, k, () => { seen = s.player })
    assert.ok(seen === s.player, String(k))
  }
  // put back however fn ends
  assert.throws(() => withMaker(state, 'ranged', () => { throw new Error('mid-hit') }), /mid-hit/)
  assert.ok(state.player === lead)
  // no party: plain fn
  const solo = mkState(mkHero())
  withMaker(solo, 'ranged', () => { seen = solo.player })
  assert.ok(seen === solo.player)
})

test('stampFrom stamps only what was added', () => {
  const a = {}, b = {}, list = [a, b]
  const c = {}, d = { by: 'ranged' }
  list.push(c, d)
  stampFrom(list, 2, 'magic')
  assert.ok(!('by' in a) && !('by' in b), 'what was there before is left alone')
  assert.equal(c.by, 'magic')
  assert.equal(d.by, 'ranged', 'a maker already stamped stays')
  // no key (a body in no party): nothing stamped
  const e = {}
  stampFrom([e], 0, undefined)
  assert.ok(!('by' in e))
  // no list yet (state.zones before the first thorns): nothing, no throw
  stampFrom(undefined, 0, 'magic')
})

test('a shot\'s hit is resolved as its maker', () => {
  const { state, lead, archer, mage } = party()
  const seen = []
  state.entities = [monsterAt(2, 3)]
  // the Archer's arrow, about to land on the monster below
  state.projectiles = [{ px: 80, py: 108, dx: 0, dy: 1, damage: 1, friendly: true, via: 'shot', by: 'ranged' }]
  stepProjectiles(state, DT, lensHooks(state, seen))
  assert.deepEqual(seen.map(s => s[0]), ['hurt', 'landed', 'cull'])
  for (const [what, who] of seen) assert.ok(who === archer, `${what} ran as the archer`)
  assert.ok(state.player === lead, 'the driver is put back')
  // a shot with no maker lands as whoever state.player is
  seen.length = 0
  state.entities = [monsterAt(2, 3)]
  state.projectiles = [{ px: 80, py: 108, dx: 0, dy: 1, damage: 1, friendly: true, via: 'shot' }]
  stepProjectiles(state, DT, lensHooks(state, seen))
  assert.equal(seen.length, 3)
  for (const [what, who] of seen) assert.ok(who === lead, `${what} ran as the lead`)
  // a fireball bursts as its maker: on a body, at a wall and at the end of its range
  for (const [why, p, ents] of [
    ['on a body', { px: 80, py: 108, dx: 0, dy: 1 }, [monsterAt(2, 3)]],
    ['at a wall', { px: 80, py: 156, dx: 0, dy: 80 }, []],
    ['at its range', { px: 80, py: 80, dx: 0, dy: 1, maxDist: 0.05 }, []],
  ]) {
    seen.length = 0
    state.entities = ents
    state.projectiles = [{ ...p, damage: 1, friendly: true, via: 'spell', explodes: true, blastTiles: 4, by: 'magic' }]
    stepProjectiles(state, DT, lensHooks(state, seen))
    assert.ok(seen.some(s => s[0] === 'detonate'), `${why}: it burst`)
    for (const [what, who] of seen) assert.ok(who === mage, `${why}: ${what} ran as the mage`)
    assert.ok(state.player === lead)
  }
  // without the hook (PvP, the bench): as today, as state.player
  seen.length = 0
  const { as, ...plain } = lensHooks(state, seen)
  state.entities = [monsterAt(2, 3)]
  state.projectiles = [{ px: 80, py: 108, dx: 0, dy: 1, damage: 1, friendly: true, via: 'shot', by: 'ranged' }]
  stepProjectiles(state, DT, plain)
  assert.equal(seen.length, 3, 'each hook once: the hit block is not run twice')
  for (const [what, who] of seen) assert.ok(who === lead, `${what} ran as state.player`)
})

test('fire burns the member who made it and nobody else', () => {
  const { state, lead, mage } = party()
  const here = [{ x: 2, y: 2 }]   // where the whole party stands
  const burnsWho = z => memberOf(state, z.by)
  const mine = updateFireZones([makeFireZone(here, 'magic')], [], burnsWho, FIRE_TICK_INTERVAL)
  assert.equal(mine.burns.length, 1)
  assert.ok(mine.burns[0].hero === mage)
  assert.equal(mine.burns[0].damage, 1)
  // an unstamped zone burns the body it is handed: as game.js hands it, the driver
  const old = updateFireZones([makeFireZone(here)], [], burnsWho, FIRE_TICK_INTERVAL)
  assert.equal(old.burns.length, 1)
  assert.ok(old.burns[0].hero === lead)
  // the key rides on the zone from tick to tick
  const later = updateFireZones(mine.zones, [], burnsWho, FIRE_TICK_INTERVAL)
  assert.equal(later.zones[0].by, 'magic')
  assert.ok(later.burns[0].hero === mage)
})

test('a reflected shot is the reflecting member\'s', () => {
  const { state, lead, archer } = party()
  archer.px = 48; archer.py = 48   // the Archer stands apart, in the shot's way
  state.projectiles = [{ px: 48, py: 40, dx: 0, dy: 1, damage: 2, friendly: false }]
  const met = []
  stepProjectiles(state, DT, {
    isHittable: () => true, hurt: e => e, detonate: () => {},
    heroes: () => [lead, archer],
    // the Archer's Mirror Shield turns it
    damagePlayer: (d, from, hero) => { met.push(hero); return 'reflect' },
    // game.js projectileHooks.reflected
    reflected: (p, hero) => { const by = keyOf(state, hero); if (by !== undefined) p.by = by },
  })
  assert.ok(met.length === 1 && met[0] === archer)
  const p = state.projectiles[0]
  assert.equal(p.friendly, true)
  assert.equal(p.by, 'ranged')
})

test('the hero\'s shot carries the shooter\'s key, and a lone hero\'s none', () => {
  const { state, archer } = party()
  archer.ranged = makeRangedContents('shortbow')
  archer.ammo.arrow = 5
  Object.assign(archer, { rangedCooldown: 0, attackTimer: 0, facing: 'south' })
  withHero(state, archer, () => heroFight(state, archer, input({ attack: true }), DT, heroHookSpies().hooks, still))
  assert.equal(state.projectiles.length, 1)
  assert.equal(state.projectiles[0].by, 'ranged')
  const solo = mkHero({ attackMode: 'ranged', ranged: makeRangedContents('shortbow'), ammo: { arrow: 5, bolt: 0, stone: 0 }, rangedCooldown: 0, attackTimer: 0 })
  const alone = mkState(solo)
  heroFight(alone, solo, input({ attack: true }), DT, heroHookSpies().hooks, still)
  assert.equal(alone.projectiles.length, 1)
  assert.ok(!('by' in alone.projectiles[0]))
})

test('what a cast makes carries the caster\'s key: the bolt, the thorns, the marks', () => {
  for (const [wand, list] of [['firewand', 'projectiles'], ['bramblewand', 'zones'], ['stormwand', 'lightning']]) {
    const { state, mage } = party()
    state.map = floor(12)
    Object.assign(mage, { x: 5, y: 5, px: 176, py: 176, facing: 'south', magicCooldown: 0, charging: { t: 0.01, kind: 'spell' } })
    mage.wand = makeWandContents(wand)
    // one already there, the driver's or nobody's, stays as it was
    const before = { tiles: [], t: 0 }
    state[list] = [before]
    const { hooks } = heroHookSpies()
    // game.js's showCast: the bolt goes onto the projectiles
    hooks.showCast = cast => { if (cast.projectiles) state.projectiles.push(...cast.projectiles.map(p => ({ ...p, via: 'spell' }))) }
    withHero(state, mage, () => heroFight(state, mage, input(), DT, hooks, still))
    assert.ok(state[list].length > 1, `${wand}: the cast made something`)
    assert.ok(!('by' in state[list][0]), `${wand}: what was there before is left alone`)
    for (const made of state[list].slice(1)) assert.equal(made.by, 'magic', wand)
  }
})

test('the Ember Boots\' fire is the wearer\'s', () => {
  const { state, archer } = party()
  state.map = floor(12)
  state.entities = [monsterAt(6, 3)]
  archer.gear.ranged.boots = (({ type, ...p }) => p)(makeWornContents('ember'))
  Object.assign(archer, { x: 3, y: 3, px: 112, py: 112 })
  tickFootwork(state, archer, { sprinting: true, dt: 0.016 })
  archer.x = 4; archer.px += 32
  tickFootwork(state, archer, { sprinting: true, dt: 0.016 })
  assert.equal(state.fireZones.length, 1)
  assert.equal(state.fireZones[0].by, 'ranged')
})

test('a blade\'s blow names the member who struck it last', () => {
  const { state, lead } = party()
  lead.weapon = weaponContents('sword')
  Object.assign(lead, { meleeCooldown: 0, attackTimer: 0 })
  // the Archer's arrow struck it first
  state.entities = [{ ...monsterAt(2, 3), struckBy: 'ranged' }]
  heroSwing(state, lead, resolveCharge('sword', 0), null, heroHookSpies().hooks)
  assert.equal(state.entities[0].struckBy, 'melee')
  // a lone hero's blow names nobody
  const solo = mkHero({ weapon: weaponContents('sword'), meleeCooldown: 0, attackTimer: 0 })
  const alone = mkState(solo)
  alone.entities = [monsterAt(2, 3)]
  heroSwing(alone, solo, resolveCharge('sword', 0), null, heroHookSpies().hooks)
  assert.ok(alone.entities[0].hp < 3, 'it was struck')
  assert.ok(!('struckBy' in alone.entities[0]))
})
