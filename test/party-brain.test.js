// The helpers' brain (systems/party-brain.js): what a follower presses, one
// record a frame, from where it stands, the driven member and the frame's
// foes, in the style of the PvP bots' tests (test/pvp-bots.test.js): a room,
// a party, a foe. The Warrior and the Archer are the helpers here: the Mage is
// driven unless a test says otherwise.
//
// Heroes and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { engaged, pickFoe, band, lined, faceToward, firingSpot, helperInput } from '../renderer/systems/party-brain.js'
import { makeParty, joinMember, handTo, leadOf, followerKeys, partyField } from '../renderer/systems/party.js'
import { slotTile, followInput, pushToward, slotFieldFor } from '../renderer/systems/party-follow.js'
import { stepFollowers } from '../renderer/systems/party-step.js'
import { PARTY } from '../renderer/data/party.js'
import { CHARGE } from '../renderer/systems/melee.js'
import { DRAW_CHARGE } from '../renderer/systems/ranged.js'
import { grabPlayer, freezePlayer } from '../renderer/systems/player-bind.js'
import { hexPlayer } from '../renderer/systems/hex.js'
import { hasLineOfSight, weaponContents, makeRangedContents, makeShieldContents, TILE } from '../renderer/systems/entities.js'
import { buildNavGrid, buildFlowField, passable } from '../renderer/systems/nav.js'
import { makeWandContents } from '../renderer/systems/entities.js'
import { gearOf } from '../renderer/systems/inventory.js'
import { GUST_CHARGE } from '../renderer/systems/magic.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const S = 32
const centre = t => t * S + S / 2
const mapOf = rows => rows.map(r => [...r].map(c => ({ tile: c === '#' ? TILE.WALL : TILE.FLOOR })))
// a w×h room of floor walled round its edge
const openRoom = (w, h) => mapOf(Array.from({ length: h }, (_, y) =>
  Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')).join('')))
const put = (b, x, y) => Object.assign(b, { x, y, px: centre(x), py: centre(y) })
const tilesApart = (a, b) => Math.hypot(a.px - b.px, a.py - b.py) / S

// The Warrior, the Archer and the Mage in a walled 24×24 room, all three on
// (12, 12) with their clocks at rest; `lead` is the one driven.
function scene(lead = 'magic', map = openRoom(24, 24)) {
  const warrior = mkHero({ attackMode: 'melee', meleeCooldown: 0, rangedCooldown: 0, attackTimer: 0 })
  const state = mkState(warrior)
  state.map = map
  state.party = makeParty(warrior)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  if (lead !== 'melee') handTo(state, lead)
  for (const m of [warrior, archer, mage]) put(m, 12, 12)
  return { state, warrior, archer, mage }
}
// a sword in the Warrior's hand; a bow and ten arrows in the Archer's
const arm = (warrior, wt = 'sword') => { warrior.weapon = weaponContents(wt) }
const bow = (archer, wt = 'shortbow') => { archer.ranged = makeRangedContents(wt); archer.ammo = { arrow: 10, bolt: 10, stone: 10 } }
const buckler = () => { const { type, ...s } = makeShieldContents('buckler'); return { kind: 'shield', ...s } }
// a wolf that has noticed the party (struck, or in a fight with it)
const wolf = (x, y, over = {}) => put({ type: 'npc', species: 'wolf', hostile: true, hp: 3, maxHp: 3, inCombat: true, opened: true, ...over }, x, y) // opened: helpers fight only what the party is already fighting
// what the brain is handed for `member` this frame, as stepFollowers hands it
function viewOf(state, member, foes) {
  const { nav, field } = partyField(state)
  const keys = followerKeys(state), i = keys.indexOf(member.attackMode)
  const slot = slotTile(nav, field, leadOf(state), i, keys.length)
  return { nav, field, slot, slotField: slotFieldFor(nav, slot), foes, map: state.map }
}
const think = (state, member, foes, dt = 1 / 60) => helperInput(member, leadOf(state), viewOf(state, member, foes), dt)

test('engaged: a chasing or hunting foe, or one already struck; never the peaceful, a story creature, the city or a villager', () => {
  const chasing = { type: 'monster', hp: 5, ai: { mode: 'chase' }, inCombat: false, opened: true }
  const hunting = { type: 'monster', hp: 5, ai: { mode: 'hunt', lastSeen: { x: 3, y: 3 } }, inCombat: false, opened: true }
  const struck = { type: 'monster', hp: 5, ai: { mode: 'patrol' }, inCombat: true, opened: true }
  for (const e of [chasing, hunting, struck, wolf(2, 2)]) assert.equal(engaged(e), true, JSON.stringify(e))
  const quiet = { type: 'monster', hp: 5, ai: { mode: 'patrol' }, inCombat: false }
  const lostTrail = { type: 'monster', hp: 5, ai: { mode: 'hunt', lastSeen: null }, inCombat: false }
  const dead = { ...chasing, hp: 0 }
  const peaceful = { ...struck, peaceful: true }
  const story = { type: 'kivihiisi', hp: 9, ai: { mode: 'chase' }, inCombat: true }
  const tale = { type: 'monster', taleKey: 'tale:1,2', hp: 5, ai: { mode: 'chase' }, inCombat: true }
  const watch = { type: 'npc', species: 'watchman', cityKey: 7, hostile: true, hp: 5, inCombat: true }
  const villager = { type: 'npc', species: 'villager', hostile: true, hp: 3, inCombat: true }
  for (const e of [quiet, lostTrail, dead, peaceful, story, tale, watch, villager]) assert.equal(engaged(e), false, JSON.stringify(e))
})

test('a foe farther than the leash from the driven member is left alone, and a helper past the leash comes back', () => {
  assert.equal(PARTY.leash, 8)
  const { state, warrior, mage } = scene()
  arm(warrior)
  put(mage, 4, 12); put(warrior, 11, 12)
  const far = wolf(13, 12)                                   // 9 tiles from the Mage, 2 from the Warrior
  assert.ok(tilesApart(far, mage) > PARTY.leash)
  let r = think(state, warrior, [far])
  assert.equal(r.engaged, false)
  assert.equal(r.input.attack, false)
  assert.equal(warrior.fight, null)
  // of two, the one inside the leash is taken, though the other is nearer the helper
  const near = wolf(4, 16)
  assert.ok(pickFoe(warrior, mage, [far, near]) === near)
  assert.equal(pickFoe(warrior, mage, [far]), null)
  // a helper 9 tiles off, with a foe of the party 2 tiles from it and 7 from the Mage, walks back
  put(warrior, 13, 12)
  const beside = wolf(11, 12)
  assert.ok(tilesApart(warrior, mage) > PARTY.leash && tilesApart(beside, mage) <= PARTY.leash)
  r = think(state, warrior, [beside])
  assert.equal(r.engaged, false)
  assert.equal(r.input.attack, false)
  assert.equal(r.input.move.x, -1, 'back toward the Mage')
  assert.equal(warrior.fight, null)
  assert.ok(warrior.follow, 'on the follow walk again')
})

test('at the leash a helper keeps to its fight, and takes a foe on again only PARTY.leashBack inside it', () => {
  assert.equal(PARTY.leashBack, 1)
  const { state, warrior, mage } = scene()
  arm(warrior)
  put(mage, 4, 12)
  const at = (b, tiles) => Object.assign(b, { px: mage.px + tiles * S, py: mage.py, x: Math.floor((mage.px + tiles * S) / S), y: mage.y })
  const foe = at(wolf(0, 0), 7.5)                             // inside the leash, not inside leash - leashBack
  // out of a fight: neither a helper 7.5 tiles off nor a foe 7.5 tiles off is taken on
  at(warrior, 6)
  assert.equal(think(state, warrior, [foe]).engaged, false, 'a foe 7.5 tiles off')
  at(warrior, 7.5)
  assert.equal(think(state, warrior, [at(wolf(0, 0), 6.5)]).engaged, false, 'from 7.5 tiles off')
  // inside both: taken on; then kept, foe and helper out to the leash itself
  at(warrior, 6)
  assert.equal(think(state, warrior, [at(wolf(0, 0), 6.5)]).engaged, true)
  assert.equal(think(state, warrior, [foe]).engaged, true, 'a foe at 7.5 is kept')
  at(warrior, 7.8)
  assert.equal(think(state, warrior, [foe]).engaged, true, 'a helper at 7.8 keeps to it')
  // past the leash it turns back, and comes on again only a tile inside it
  at(warrior, 8.2)
  assert.equal(think(state, warrior, [foe]).engaged, false)
  at(warrior, 7.5)
  assert.equal(think(state, warrior, [at(wolf(0, 0), 6.5)]).engaged, false, 'not yet at 7.5')
  at(warrior, 6.9)
  assert.equal(think(state, warrior, [at(wolf(0, 0), 6.5)]).engaged, true, 'again at 6.9')
})

test('a foe the Warrior could reach only by leaving the leash: he keeps by the driven member, steady; with the wall moved he strikes it', () => {
  // the review's ground: the Mage at (4, 12), the Warrior at (7, 12), a wolf
  // that stays put at (11, 12), and a wall down x = 9 from `wallTop`
  const fight = (wallTop, wolfAt, frames) => {
    const map = openRoom(24, 24)
    for (let y = wallTop; y < 23; y++) map[y][9].tile = TILE.WALL
    const { state, warrior, mage, archer } = scene('magic', map)
    arm(warrior)
    put(mage, 4, 12); put(warrior, 7, 12); put(archer, 4, 13)
    state.entities.push(wolf(...wolfAt, { hp: 999, maxHp: 999 }))
    let flips = 0, searches = 0, sprints = 0, was = false, struck = -1, farthest = 0
    for (let f = 0; f < frames; f++) {
      stepFollowers(state, 1 / 60, heroHookSpies().hooks)
      const now = !!warrior.fight?.engaged
      if (now !== was) { flips++; was = now }
      if (warrior.fight?.repathT === PARTY.repath) searches++
      const w = state.entities.find(e => e.species === 'wolf')
      if (warrior.sprinting && tilesApart(w, mage) <= PARTY.leash) sprints++
      if (struck < 0 && w.hp < 999) struck = f
      farthest = Math.max(farthest, tilesApart(warrior, mage))
    }
    return { flips, searches, sprints, struck, farthest }
  }
  // the way round runs out past the leash: no fight to be had there
  const far = fight(6, [11, 12], 300)
  assert.ok(far.flips <= 2, `${far.flips} flips between the follow walk and the fight in 5 s`)
  assert.ok(far.searches <= 4 * 5, `${far.searches} path searches in 5 s`)
  assert.equal(far.sprints, 0, 'no sprint with a foe of the party inside the leash')
  assert.equal(far.struck, -1)
  assert.ok(far.farthest <= PARTY.leash, `${far.farthest.toFixed(2)} tiles from the Mage at most`)
  // the wall's end moved in, and the wolf round it: the way stays inside the leash
  const near = fight(13, [10, 13], 180)
  assert.ok(near.struck >= 0 && near.struck < 180, `struck on frame ${near.struck}`)
  assert.ok(near.flips <= 2, `${near.flips} flips`)
  assert.ok(near.searches <= 4 * 3, `${near.searches} path searches in 3 s`)
  assert.equal(near.sprints, 0)
})

test('the Warrior closes on the foe, then faces it and swings', () => {
  const { state, warrior, mage } = scene()
  arm(warrior)
  put(mage, 12, 12); put(warrior, 12, 13)
  const foe = wolf(16, 13)
  assert.deepEqual(band(warrior), { min: 0, max: PARTY.swingReach })
  let r = think(state, warrior, [foe])
  assert.equal(r.engaged, true); assert.equal(r.seat, false)
  assert.deepEqual(r.input.move, { x: 1, y: 0 })
  assert.equal(r.input.facing, 'east')
  assert.equal(r.input.attack, false)
  assert.equal(r.input.sprint, false)
  // within swingReach: he stands, faces it and swings
  put(warrior, 15, 13)
  assert.ok(lined(warrior, foe, state.map))
  r = think(state, warrior, [foe])
  assert.deepEqual(r.input.move, { x: 0, y: 0 })
  assert.equal(r.input.facing, 'east')
  assert.equal(r.input.attack, true)
  // the larger axis names the facing
  assert.equal(faceToward(warrior, { px: warrior.px + 10, py: warrior.py - 20 }), 'north')
  assert.equal(faceToward(warrior, { px: warrior.px - 20, py: warrior.py + 10 }), 'west')
  assert.equal(faceToward(warrior, { px: warrior.px + 10, py: warrior.py + 20 }), 'south')
  // what he presses is a record and nothing more: no consumable, no swap, no talk
  for (const k of ['offPress', 'struggle']) assert.equal(r.input[k], 0)
  for (const k of ['off', 'swap', 'interact', 'sprint']) assert.equal(r.input[k], false)
})

test('a charge blade is let go at its full tier, never held to the overcharge', () => {
  const { state, warrior, mage } = scene()
  arm(warrior, 'longsword')
  put(mage, 12, 12); put(warrior, 12, 14)
  const foe = wolf(13, 14)
  warrior.charging = { t: CHARGE.longsword.full }
  assert.equal(think(state, warrior, [foe]).input.attack, false)
  warrior.charging = { t: CHARGE.longsword.full - 0.01 }
  assert.equal(think(state, warrior, [foe]).input.attack, true)
  warrior.charging = null
  assert.equal(think(state, warrior, [foe]).input.attack, true)
  // and in the running game, frame after frame: every wind-up lets go at the
  // full tier, and he winds up again once the swing has recovered
  warrior.charging = null
  state.entities.push(foe)
  foe.hp = 999; foe.maxHp = 999
  let longest = 0, swings = 0, was = 0
  for (let f = 0; f < 180; f++) {
    stepFollowers(state, 1 / 60, heroHookSpies().hooks)
    longest = Math.max(longest, warrior.charging?.t ?? 0)
    if (warrior.meleeCooldown > was) swings++
    was = warrior.meleeCooldown
  }
  assert.ok(longest < CHARGE.longsword.full + 2 / 60, `held ${longest.toFixed(3)} s at the longest`)
  assert.ok(swings >= 2, `${swings} swings in three seconds`)
})

test('an unarmed Warrior follows and raises his shield against a blow wound up in front of him', () => {
  const { state, warrior, mage } = scene()
  warrior.weapon = null
  mage.facing = 'south'
  put(mage, 12, 12); put(warrior, 12, 16)
  const foe = wolf(15, 16)
  assert.equal(band(warrior), null)
  const r = think(state, warrior, [foe])
  // the follow walk's record: toward his slot behind the Mage, no swing
  assert.equal(r.engaged, true)
  assert.equal(r.input.attack, false)
  assert.equal(r.input.move.y, -1)
  assert.equal(r.input.sprint, false)
  // with a shield, against a foe in front of him winding up a blow
  warrior.gear.melee.off = buckler()
  put(warrior, 12, 16); warrior.facing = 'east'
  const swinging = wolf(13, 16, { attack: { phase: 'windup' } })
  let s = think(state, warrior, [swinging])
  assert.equal(s.input.off, true)
  assert.equal(s.input.facing, 'east')
  assert.deepEqual(s.input.move, { x: 0, y: 0 })
  assert.equal(s.input.attack, false)
  // not behind him, not one that is not winding up, not one farther than shieldRange
  warrior.facing = 'west'
  assert.equal(think(state, warrior, [swinging]).input.off, false, 'a blow behind him')
  warrior.facing = 'east'
  assert.equal(think(state, warrior, [wolf(13, 16, { attack: { phase: 'swing' } })]).input.off, false, 'a blow already swung')
  assert.equal(think(state, warrior, [wolf(15, 16, { attack: { phase: 'windup' } })]).input.off, false, 'three tiles off')
  // standing at his slot he watches the foe, not where the Mage looks: a blow
  // wound up beside him is in front of him by the next frame
  warrior.weapon = null
  const { slot } = viewOf(state, warrior, [])
  put(warrior, slot.x, slot.y); warrior.facing = mage.facing
  const side = wolf(slot.x + 1, slot.y, { attack: { phase: 'windup' } })
  const first = think(state, warrior, [side])
  assert.deepEqual(first.input.move, { x: 0, y: 0 })
  assert.equal(first.input.facing, 'east', 'turned to the foe')
  assert.equal(first.input.off, false, 'not yet: it was beside him')
  warrior.facing = first.input.facing                         // as heroMove turns him
  assert.equal(think(state, warrior, [side]).input.off, true, 'the shield is up')
  // and with a sword too: the shield first, the swing after
  arm(warrior)
  put(warrior, 12, 16); warrior.facing = 'east'
  s = think(state, warrior, [swinging])
  assert.equal(s.input.off, true); assert.equal(s.input.attack, false)
  assert.equal(think(state, warrior, [wolf(13, 16)]).input.attack, true)
  // a sword with no shield and the flute in hand: the flute is no weapon here
  arm(warrior, 'flute')
  assert.equal(band(warrior), null)
})

test('the Archer walks to a spot on the foe\'s row or column 4 to 6 tiles off, then faces it and looses', () => {
  const { state, archer, mage } = scene()
  bow(archer)
  put(mage, 10, 12); put(archer, 12, 12)
  const foe = wolf(14, 15)
  const b = band(archer)
  assert.deepEqual(b, { min: PARTY.keepMin, max: PARTY.keepMax })
  assert.equal(lined(archer, foe, state.map), false)
  const { nav } = partyField(state)
  const spot = firingSpot(nav, archer, foe, b)
  assert.ok(spot.x === foe.x || spot.y === foe.y, 'on the foe\'s row or column')
  const d = Math.hypot(spot.x - foe.x, spot.y - foe.y)
  assert.ok(d >= b.min && d <= b.max, `${d} tiles off`)
  assert.ok(hasLineOfSight(state.map, spot.y, spot.x, foe.y, foe.x))
  assert.deepEqual(spot, { x: 14, y: 10 }, 'the spot nearest the Archer')
  let r = think(state, archer, [foe])
  assert.equal(r.engaged, true)
  assert.deepEqual(r.input.move, { x: 1, y: -1 }, 'toward the spot')
  assert.equal(r.input.attack, false)
  assert.equal(r.input.sprint, false)
  // on the foe's row, five tiles west of it: it stands, faces it and looses
  put(archer, 9, 15)
  assert.ok(lined(archer, foe, state.map))
  r = think(state, archer, [foe])
  assert.deepEqual(r.input.move, { x: 0, y: 0 })
  assert.equal(r.input.facing, 'east')
  assert.equal(r.input.attack, true)
  // too near (2 tiles): it backs off to a spot in the band
  put(archer, 12, 15)
  r = think(state, archer, [foe])
  assert.equal(r.input.attack, false)
  assert.equal(r.input.move.x, -1)
  // a wall across the foe's row: no spot behind it is taken
  const west = put({}, 9, 14)
  assert.deepEqual(firingSpot(nav, west, foe, b), { x: 9, y: 15 })
  const walled = openRoom(24, 24)
  for (let y = 1; y < 23; y++) walled[y][11].tile = TILE.WALL
  const nav2 = buildNavGrid(walled)
  assert.ok(!passable(nav2, 11, foe.y, 1))
  const s2 = firingSpot(nav2, west, foe, b)
  assert.ok(s2.x > 11, `the spot ${s2.x},${s2.y} is on the foe's side of the wall`)
})

test('a longbow is drawn full only at a foe that is not closing', () => {
  const { state, archer, mage } = scene()
  bow(archer, 'longbow')
  put(mage, 10, 12); put(archer, 9, 15)
  const foe = wolf(14, 15)
  archer.charging = { t: 0.1, kind: 'draw' }
  assert.equal(think(state, archer, [foe]).input.attack, true, 'drawing at a foe standing still')
  assert.equal(think(state, archer, [foe]).input.attack, true, 'and still drawing')
  archer.charging.t = DRAW_CHARGE.full
  assert.equal(think(state, archer, [foe]).input.attack, false, 'let go at the full draw')
  // a foe coming on: the draw is let go at once
  archer.charging = { t: 0.1, kind: 'draw' }
  foe.px -= 6
  assert.equal(think(state, archer, [foe]).input.attack, false, 'loosed early at a foe closing')
  // and a new draw begins at it all the same (a tap)
  archer.charging = null
  foe.px -= 6
  assert.equal(think(state, archer, [foe]).input.attack, true)
  // a foe going away is not closing
  archer.charging = { t: 0.1, kind: 'draw' }
  foe.px += 12
  assert.equal(think(state, archer, [foe]).input.attack, true)
})

test('below the reserve the Warrior holds his swing', () => {
  assert.equal(PARTY.reserve, 0.25)
  const { state, warrior, archer, mage } = scene()
  arm(warrior)
  put(mage, 12, 12); put(warrior, 12, 14)
  const foe = wolf(13, 14)
  warrior.stamina = PARTY.reserve * warrior.maxStamina - 1
  let r = think(state, warrior, [foe])
  assert.equal(r.input.attack, false)
  assert.deepEqual(r.input.move, { x: 0, y: 0 }, 'he waits where he stands')
  assert.equal(r.input.facing, 'east')
  warrior.stamina = PARTY.reserve * warrior.maxStamina + 1
  assert.equal(think(state, warrior, [foe]).input.attack, true)
  // the Blowpipe too, which blows on breath; a bow is not held back
  put(archer, 9, 15)
  const far = wolf(14, 15)
  archer.stamina = PARTY.reserve * archer.maxStamina - 1
  bow(archer, 'blowpipe')
  assert.equal(think(state, archer, [far]).input.attack, false)
  bow(archer, 'shortbow')
  assert.equal(think(state, archer, [far]).input.attack, true)
})

test('a held helper struggles; a frog only follows', () => {
  const { state, warrior, mage } = scene()
  arm(warrior)
  put(mage, 12, 12); put(warrior, 12, 14)
  const holder = wolf(13, 14)
  state.entities.push(holder)
  grabPlayer(warrior, holder)
  const follow = { moving: true, stuckT: 1, lostT: 1, lastPx: 0, lastPy: 0 }
  warrior.follow = follow
  let struggles = 0
  for (let f = 0; f < 60; f++) {
    const r = think(state, warrior, [holder])
    assert.deepEqual(r.input.move, { x: 0, y: 0 }); assert.equal(r.input.attack, false); assert.equal(r.seat, false)
    struggles += r.input.struggle
  }
  assert.ok(struggles >= 6 && struggles <= 7, `${struggles} struggles in a second`)
  assert.ok(warrior.follow === follow && follow.stuckT === 1 && follow.lostT === 1, 'no follow timer ran')
  // frozen: he stands, and struggles not
  warrior.held = null
  freezePlayer(warrior, 2)
  const iced = think(state, warrior, [holder])
  assert.equal(iced.input.struggle, 0); assert.equal(iced.input.attack, false)
  assert.deepEqual(iced.input.move, { x: 0, y: 0 })
  // a frog: the follow walk, though a foe of the party stands beside it
  warrior.ice = null
  put(warrior, 12, 16)
  assert.ok(hexPlayer(warrior, 5))
  const r = think(state, warrior, [wolf(13, 16)])
  assert.equal(r.engaged, false)
  assert.equal(r.input.attack, false)
  assert.equal(r.input.move.y, -1, 'off toward the Mage')
  assert.equal(warrior.fight, null)
})

test('while fighting the set-down rules sleep: follow is cleared and seat is false', () => {
  const { state, warrior, mage } = scene()
  arm(warrior)
  put(mage, 12, 12); put(warrior, 12, 18)
  warrior.follow = { moving: true, stuckT: 2.9, lostT: 2.9, lastPx: warrior.px, lastPy: warrior.py }
  const foe = wolf(15, 18)
  const r = think(state, warrior, [foe], 0.5)
  assert.equal(r.seat, false)
  assert.equal(warrior.follow, null)
  // pressed against a wall for seconds on end, he is never set down while it lasts
  const pocket = openRoom(24, 24)
  for (let x = 1; x < 23; x++) pocket[17][x].tile = TILE.WALL
  const { state: s2, warrior: w2, mage: m2 } = scene('magic', pocket)
  arm(w2)
  put(m2, 12, 12); put(w2, 12, 16)
  const across = wolf(12, 18)                                  // across the wall: no way to it
  for (let f = 0; f < 8; f++) {
    const step = think(s2, w2, [across], 0.5)
    assert.equal(step.seat, false)
    assert.equal(w2.follow, null)
  }
  // an unarmed one too
  warrior.weapon = null
  warrior.follow = { moving: true, stuckT: 2.9, lostT: 2.9, lastPx: warrior.px, lastPy: warrior.py }
  assert.equal(think(state, warrior, [foe], 0.5).seat, false)
  assert.equal(warrior.follow, null)
})

test('pushToward gives what followInput always gave', () => {
  // followInput's step 5 as it was: a push of -1, 0 or 1 on each axis, none inside the dead zone
  const before = (m, tx, ty) => {
    const dx = tx - m.px, dy = ty - m.py
    return {
      move: { x: Math.abs(dx) > PARTY.deadZone ? Math.sign(dx) : 0, y: Math.abs(dy) > PARTY.deadZone ? Math.sign(dy) : 0 },
      facing: Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north'),
    }
  }
  const m = put({}, 10, 10)
  for (const [tx, ty] of [[m.px + 40, m.py + 3], [m.px - 3, m.py - 50], [m.px, m.py], [m.px - 20, m.py + 20]]) {
    assert.deepEqual(pushToward(m, tx, ty), before(m, tx, ty), `toward ${tx - m.px}, ${ty - m.py}`)
  }
  // and followInput's record is that push, in three cases: straight for the
  // slot, down the field round a corner, and one axis inside the dead zone
  const map = mapOf([
    '############',
    '#..........#',
    '#.##########',
    '#.##########',
    '#.##########',
    '############',
  ])
  const nav = buildNavGrid(map)
  const lead = put({ facing: 'east' }, 6, 1)
  const field = buildFlowField(nav, lead.x, lead.y, 1)
  const slot = slotTile(nav, field, lead, 0, 1)
  assert.deepEqual(slot, { x: 5, y: 1 })
  const cases = [
    [Object.assign(put({}, 4, 1), { px: centre(4) - 8 }), centre(5), centre(1)],                    // near the lead: straight for the slot
    [put({}, 1, 4), centre(1), centre(3)],                                                          // round the corner: up the corridor
    [Object.assign(put({}, 4, 1), { px: centre(4) - 8, py: centre(1) + 3 }), centre(5), centre(1)], // 3 px off the row: no push on it
  ]
  for (const [member, tx, ty] of cases) {
    const { input } = followInput(member, lead, { nav, field, slot, slotField: slotFieldFor(nav, slot) }, 1 / 60)
    const want = before(member, tx, ty)
    assert.deepEqual(input.move, want.move)
    assert.equal(input.facing, want.facing)
  }
})

// ── the Mage ────────────────────────────────────────────────────────────────
// the Warrior drives; the Mage (at the given tile, with the given wand, or
// none) helps; a wolf that has noticed the party
const mageScene = (wand = null, at = [12, 12]) => {
  const sc = scene('melee')
  sc.mage.wand = wand ? makeWandContents(wand) : null
  put(sc.mage, ...at); put(sc.warrior, 12, 12); put(sc.archer, 12, 12)
  return sc
}
const offWandOf = (mage, wt) => { gearOf(mage, 'magic').off = { kind: 'wand', ...makeWandContents(wt) } }

test('the Mage with no wand closes to Gust\'s reach and casts a tap', () => {
  const { state, mage } = mageScene(null, [12, 12])
  const foe = wolf(12, 17)                                    // 5 tiles: out of reach
  assert.deepEqual(band(mage), { min: 0, max: 0.8 * 80 / S })
  let r = think(state, mage, [foe])
  assert.equal(r.input.attack, false)
  assert.equal(r.input.move.y, 1, 'closing in')
  put(mage, 12, 15)                                           // 2 tiles: within 0.8 of the reach
  r = think(state, mage, [foe])
  assert.deepEqual(r.input.move, { x: 0, y: 0 })
  assert.equal(r.input.facing, 'south')
  assert.equal(r.input.attack, true, 'press')
  mage.charging = { t: 0, kind: 'spell' }
  r = think(state, mage, [foe])
  assert.equal(r.input.attack, false, 'let go on the next frame: a tap')
  assert.ok(mage.charging.t < GUST_CHARGE.full)
  // cooldown, a release owed, or a spent tank: no press
  mage.charging = null; mage.magicCooldown = 1
  assert.equal(think(state, mage, [foe]).input.attack, false)
  mage.magicCooldown = 0; mage.needRelease = true
  assert.equal(think(state, mage, [foe]).input.attack, false)
})

test('a spark Mage keeps 4 to 6 tiles and casts lined up', () => {
  const { state, mage } = mageScene('sparkwand', [12, 12])
  assert.deepEqual(band(mage), { min: PARTY.keepMin, max: PARTY.keepMax })
  const foe = wolf(17, 12)                                    // 5 tiles east on her row
  let r = think(state, mage, [foe])
  assert.equal(r.input.facing, 'east')
  assert.equal(r.input.attack, true)
  put(mage, 12, 14)                                           // off the row: walks to a spot first
  r = think(state, mage, [foe])
  assert.equal(r.input.attack, false)
  assert.ok(r.input.move.x || r.input.move.y)
  put(mage, 15, 12)                                           // 2 tiles: too near, backs off
  r = think(state, mage, [foe])
  assert.equal(r.input.attack, false)
})

test('no fireball at a foe within 3 tiles', () => {
  const { state, mage } = mageScene('firewand', [12, 12])
  assert.ok(band(mage).min >= PARTY.blastSafe)
  const foe = wolf(14, 12)                                    // 2 tiles on her row
  const r = think(state, mage, [foe])
  assert.equal(r.input.attack, false)
  assert.ok(r.input.move.x < 0 || r.input.move.y, 'she backs off')
  put(mage, 9, 12)                                            // 5 tiles: cast
  assert.equal(think(state, mage, [foe]).input.attack, true)
})

test('Blink and Trading Places are never cast', () => {
  for (const wt of ['blinkwand', 'swapwand']) {
    const { state, mage } = mageScene(wt, [12, 12])
    assert.equal(band(mage), null)
    const foe = wolf(15, 12)
    const r = think(state, mage, [foe])
    assert.equal(r.input.attack, false, wt)
    assert.equal(r.input.offPress, 0)
    assert.equal(r.engaged, true)
  }
  // far from the party she follows
  const { state, mage } = mageScene('blinkwand', [6, 12])
  const r = think(state, mage, [wolf(15, 12)])
  assert.equal(r.input.attack, false)
})

test('bramble and Call Lightning are cast from 3 tiles', () => {
  for (const wt of ['bramblewand', 'stormwand']) {
    const { state, mage } = mageScene(wt, [12, 12])
    assert.deepEqual(band(mage), { min: 2.5, max: 3.5 }, wt)
    const foe = wolf(15, 12)                                  // 3 tiles on her row
    assert.equal(think(state, mage, [foe]).input.attack, true, wt)
    put(mage, 9, 12)                                          // 6 tiles: closes in
    const r = think(state, mage, [foe])
    assert.equal(r.input.attack, false, wt)
    assert.equal(r.input.move.x, 1)
  }
})

test('the Ward goes up when a foe is beside her', () => {
  const { state, mage } = mageScene('wardwand', [12, 12])
  assert.equal(band(mage), null)
  assert.equal(think(state, mage, [wolf(12, 16)]).input.attack, false, '4 tiles off: she follows')
  const near = wolf(13, 13)
  assert.equal(think(state, mage, [near]).input.attack, true)
  mage.shell = { hits: 2, t: 5, burst: false }
  assert.equal(think(state, mage, [near]).input.attack, false, 'once')
})

test('an offhand spark wand is pressed, a potion never', () => {
  const { state, mage } = mageScene('sparkwand', [12, 12])
  const foe = wolf(17, 12)
  offWandOf(mage, 'sparkwand')
  let r = think(state, mage, [foe])
  assert.equal(r.input.offPress, 1)
  mage.offCooldown = 0.3
  assert.equal(think(state, mage, [foe]).input.offPress, 0, 'on its cooldown')
  mage.offCooldown = 0
  // a Blink main hand and a spark offhand: she shoots the offhand, in place
  mage.wand = makeWandContents('blinkwand')
  r = think(state, mage, [foe])
  assert.equal(r.input.offPress, 1)
  assert.equal(r.input.attack, false)
  // a Ward or Bramble wand offhand is not pressed; nor a potion
  offWandOf(mage, 'bramblewand')
  assert.equal(think(state, mage, [foe]).input.offPress, 0)
  gearOf(mage, 'magic').off = { kind: 'consumable', type: 'potion' }
  assert.equal(think(state, mage, [foe]).input.offPress, 0)
  mage.wand = makeWandContents('sparkwand')
  assert.equal(think(state, mage, [foe]).input.offPress, 0)
})

test('below the reserve she casts nothing', () => {
  const { state, mage } = mageScene('sparkwand', [12, 12])
  offWandOf(mage, 'sparkwand')
  const foe = wolf(17, 12)
  mage.stamina = PARTY.reserve * mage.maxStamina - 1
  const r = think(state, mage, [foe])
  assert.equal(r.input.attack, false)
  assert.equal(r.input.offPress, 0)
  mage.stamina = mage.maxStamina
  assert.equal(think(state, mage, [foe]).input.attack, true)
})

test('a Mage helper in the running step casts and does not flap between follow and fight', () => {
  for (const wt of [null, 'sparkwand']) {
    const { state, mage } = mageScene(wt, [10, 12])
    const foe = wolf(17, 12, { hp: 999, maxHp: 999 })
    state.entities.push(foe)
    let casts = 0, flips = 0, last = null, lowest = Infinity
    const hooks = heroHookSpies().hooks
    for (let f = 0; f < 300; f++) {
      stepFollowers(state, 1 / 60, hooks)
      const eng = !!mage.fight?.engaged
      if (last !== null && eng !== last) flips++
      last = eng
      if ((mage.magicCooldown ?? 0) > 0.9 * (wt ? 0.5 : 3)) casts++
      lowest = Math.min(lowest, mage.stamina)
    }
    assert.ok(casts > 0, `${wt ?? 'gust'}: she cast`)
    assert.ok(flips <= 2, `${wt ?? 'gust'}: ${flips} flips`)
    assert.ok(lowest >= PARTY.reserve * mage.maxStamina - 20, `${wt ?? 'gust'}: stamina ${lowest}`)
  }
})
