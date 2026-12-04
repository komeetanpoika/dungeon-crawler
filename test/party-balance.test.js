// Combat balance of the party of three. Stage 1: a helper's attack timers run
// at half speed, so the driven member lands more of every fight.
//
// Heroes and states are compared by identity or by number, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeParty, joinMember, handTo, withHero } from '../renderer/systems/party.js'
import { heroFight } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE } from '../renderer/systems/entities.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

const floor = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))
const still = { vx: 0, vy: 0, walkedFrom: { px: 80, py: 80 }, bound: false, frog: false, blocking: false, wasGrabbed: false }
const TIMERS = ['meleeCooldown', 'rangedCooldown', 'magicCooldown', 'offCooldown']

function party(lead = 'melee') {
  const warrior = mkHero(), state = mkState(warrior)
  state.map = floor(8)
  state.party = makeParty(warrior)
  const archer = joinMember(state, 'ranged')
  joinMember(state, 'magic')
  if (lead !== 'melee') handTo(state, lead)
  return { state, warrior, archer }
}
// one tick of the fight for `hero`, every attack timer set to 1 first
function tick(state, hero, dt = 0.2) {
  for (const k of TIMERS) hero[k] = 1
  const { hooks } = heroHookSpies()
  withHero(state, hero, () => heroFight(state, hero, neutralInput(), dt, hooks, still))
}
const reads = (hero, v) => TIMERS.every(k => Math.abs(hero[k] - v) < 1e-9)

test('PARTY.helperPace is 0.5', () => {
  assert.equal(PARTY.helperPace, 0.5)
})

test("a helper's four attack timers count down at half speed, the driven member's at full", () => {
  const { state, warrior, archer } = party()
  tick(state, archer)
  tick(state, warrior)
  assert.ok(reads(archer, 0.9))
  assert.ok(reads(warrior, 0.8))
})

test('after a switch the newly driven member counts at full speed and the old lead at half', () => {
  const { state, warrior, archer } = party()
  handTo(state, 'ranged')
  tick(state, archer)
  tick(state, warrior)
  assert.ok(reads(archer, 0.8))
  assert.ok(reads(warrior, 0.9))
})

test('a hero in no party counts at full speed', () => {
  const hero = mkHero(), state = mkState(hero)
  state.map = floor(8)
  tick(state, hero)
  assert.ok(reads(hero, 0.8))
})

// Stage 2: helpers take on only an opened foe, one the party is already
// fighting (the driven member struck it, or it struck the party).
import { openOnShots } from '../renderer/systems/party-aim.js'
import { damagePlayer, attackerOf } from '../renderer/systems/player-damage.js'
import { makeShieldContents } from '../renderer/systems/entities.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { readFileSync } from 'node:fs'
import { helperSpares, opened, openFoe, awake } from '../renderer/systems/party-aim.js'
import { engaged, helperInput } from '../renderer/systems/party-brain.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { weaponContents } from '../renderer/systems/entities.js'
import { leadOf, followerKeys, partyField } from '../renderer/systems/party.js'
import { slotTile, slotFieldFor } from '../renderer/systems/party-follow.js'

const SZ = 32
const at = (e, x, y) => Object.assign(e, { x, y, px: x * SZ + SZ / 2, py: y * SZ + SZ / 2 })
const wolf = (x, y, over = {}) => at({ type: 'npc', species: 'wolf', hostile: true, hp: 3, maxHp: 3, ...over }, x, y)

test('helperSpares: a helper spares a foe nobody opened; the driven member does not; once opened the helper does not', () => {
  const { state, warrior, archer } = party('melee')
  const w = wolf(2, 3)
  assert.equal(helperSpares(state, archer, w), true)
  assert.equal(helperSpares(state, warrior, w), false)
  openFoe(w)
  assert.equal(w.opened, true)
  assert.equal(helperSpares(state, archer, w), false)
  assert.equal(helperSpares(state, warrior, w), false)
  openFoe(null)
  openFoe({ type: 'x' })
  assert.equal(opened(null), false)
})

test("a helper's swing passes through an unopened wolf and lands on an opened one beside it", () => {
  const { state, warrior } = party('ranged')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  const unopened = wolf(2, 3), beside = wolf(3, 3, { opened: true })
  state.entities = [unopened, beside]
  const { hooks } = heroHookSpies()
  withHero(state, warrior, () => heroSwing(state, warrior, resolveCharge(warrior.weapon.weaponType, 0), null, hooks))
  assert.ok(state.entities.includes(unopened) && unopened.hp === 3)
  const now = state.entities.find(e => e !== unopened)
  assert.ok(now.hp < 3)
})

test('a helper takes on only an opened foe: an awake wolf in reach is let be until it is opened', () => {
  const { state, warrior } = party('magic')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  for (const m of [warrior, state.party.members.ranged, state.party.members.magic]) at(m, 2, 2)
  const w = wolf(2, 3, { inCombat: true })
  const think = () => {
    const { nav, field } = partyField(state)
    const keys = followerKeys(state), i = keys.indexOf(warrior.attackMode)
    const slot = slotTile(nav, field, leadOf(state), i, keys.length)
    return helperInput(warrior, leadOf(state), { nav, field, slot, slotField: slotFieldFor(nav, slot), foes: [w].filter(engaged), map: state.map }, 1 / 60)
  }
  assert.ok(!think().input.attack)
  w.opened = true
  assert.ok(think().input.attack)
})

test('engaged needs the foe opened and awake', () => {
  const quietOpened = wolf(2, 2, { opened: true })
  const awakeUnopened = wolf(2, 2, { inCombat: true })
  const both = wolf(2, 2, { inCombat: true, opened: true })
  assert.ok(!awake(quietOpened))
  assert.equal(engaged(quietOpened), false)
  assert.equal(engaged(awakeUnopened), false)
  assert.equal(engaged(both), true)
})

test("the driven member's swing opens the foe it lands on, and the copy that replaces a struck monster carries it", () => {
  const { state, warrior } = party('melee')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  const w = wolf(2, 3)
  state.entities = [w]
  const { hooks } = heroHookSpies()
  withHero(state, warrior, () => heroSwing(state, warrior, resolveCharge(warrior.weapon.weaponType, 0), null, hooks))
  const now = state.entities.find(e => e.species === 'wolf')
  assert.ok(now.hp < 3)
  assert.equal(now.opened, true)
})

test("a helper's swing at an unopened foe opens nothing", () => {
  const { state, warrior } = party('ranged')
  warrior.weapon = weaponContents('sword')
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
  const w = wolf(2, 3)
  state.entities = [w]
  const { hooks } = heroHookSpies()
  withHero(state, warrior, () => heroSwing(state, warrior, resolveCharge(warrior.weapon.weaponType, 0), null, hooks))
  assert.ok(state.entities[0] === w)
  assert.ok(!w.opened)
})

const hurtState = (over = {}) => {
  const { state } = party('melee')
  Object.assign(state.player, { px: 40, py: 60, hp: 10, facing: 'east', stamina: 100, ...over })
  state.feedback = makeFeedback(); state.sfx = makeSfx()
  return state
}

test('damagePlayer opens the foe named as its source, whether the blow lands or a raised shield stops it', () => {
  const s = hurtState()
  const a = wolf(5, 5, { px: 80, py: 60 })
  assert.equal(damagePlayer(s, 1, 'hit', a), true)
  assert.equal(a.opened, true)
  const s2 = hurtState({ blocking: true })
  const { type, ...b } = makeShieldContents('buckler'); s2.player.gear.melee.off = { kind: 'shield', ...b }
  const c = wolf(5, 5, { px: 80, py: 60 })
  assert.equal(damagePlayer(s2, 3, 'hit', c), false)
  assert.equal(c.opened, true)
})

test('damagePlayer opens state.striker when the blow names only a position', () => {
  const s = hurtState()
  const w = wolf(5, 5)
  s.striker = w
  damagePlayer(s, 1, 'hit', { px: 80, py: 60 })
  assert.equal(w.opened, true)
})

test('damagePlayer opens nothing when no foe is named', () => {
  const s = hurtState()
  const w = wolf(5, 5)
  damagePlayer(s, 1, 'dot', null)
  damagePlayer(s, 1, 'dot', s.player)
  assert.ok(!w.opened && !s.player.opened)
  assert.ok(attackerOf(s, null, s.player) === null)
  assert.ok(attackerOf(s, s.player, s.player) === null)
})

test('attackerOf: a foe names itself, a party member or a bare position falls to the striker', () => {
  const s = hurtState()
  const w = wolf(5, 5), other = wolf(6, 6)
  assert.ok(attackerOf(s, w, s.player) === w)
  s.striker = other
  assert.ok(attackerOf(s, w, s.player) === w)
  assert.ok(attackerOf(s, { px: 1, py: 1 }, s.player) === other)
  assert.ok(attackerOf(s, s.party.members.ranged, s.player) === other)
})

test('openOnShots opens a foe whose step launched a hostile shot; not for friendly shots or none; not outside a party', () => {
  const { state } = party('melee')
  state.projectiles = [{ friendly: true }, { friendly: false }]
  const a = wolf(2, 2), b = wolf(2, 2), c = wolf(2, 2), d = wolf(2, 2)
  openOnShots(state, a, 1)
  openOnShots(state, b, 2)
  openOnShots(state, c, 0)
  assert.equal(a.opened, true)
  assert.ok(!b.opened)
  assert.equal(c.opened, true)
  state.projectiles = [{ friendly: true }]
  openOnShots(state, d, 0)
  assert.ok(!d.opened)
  state.party = null
  state.projectiles = [{}]
  const e = wolf(2, 2)
  openOnShots(state, e, 0)
  assert.ok(!e.opened)
})

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const fn = name => {
  const at = SRC.indexOf(`function ${name}(`)
  assert.ok(at >= 0, `function ${name} is in game.js`)
  return SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
}

test("hurtEntity opens the foe for the driven member's blow, before the creature branch", () => {
  const h = fn('hurtEntity')
  const open = h.indexOf('openFoe(e)'), creature = h.indexOf('CREATURE_HIT[')
  assert.ok(open > 0 && open < creature)
  assert.match(h.slice(open - 120, open), /source === 'player'[^\n]*isDriven\(state, state\.player\)/)
})

test('the enemy loop names the striking foe round its step, clears it, and opens it on the shots it launched', () => {
  const src = SRC
  const set = src.indexOf('state.striker = e'), step = src.indexOf('stepFoe(e, delta)', set)
  const last = src.indexOf('stepFoe(e, delta)', step + 1)
  const clear = src.indexOf('state.striker = null', last), shots = src.indexOf('openOnShots(state, e, shots)', clear)
  assert.ok(set > 0 && step > set && last > step && clear > last && shots > clear)
})
