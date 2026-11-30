// The hero's step (systems/hero-step.js): the frame's presses and the walk,
// run from an input record (systems/hero-input.js) on whichever hero it is
// handed, with game.js's own bindings passed in as hooks (spies here).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heroMove, heroPresses } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { makePlayer, makeShieldContents, TILE } from '../renderer/systems/entities.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { PLAYER_SPEED } from '../renderer/systems/movement.js'
import { sprintProfile } from '../renderer/systems/stamina.js'
import { grabPlayer } from '../renderer/systems/player-bind.js'

const DT = 1 / 8
// a 5×5 room of floor; the hero stands in the middle of its middle cell
const room = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ({ tile: TILE.FLOOR })))
const mkHero = (over = {}) => ({ ...makePlayer(2, 2), px: 80, py: 80, facing: 'south', stamina: 100, ...over })
const mkState = hero => ({ player: hero, map: room(), entities: [], feedback: makeFeedback(), sfx: makeSfx(), shockwaves: [] })
const spies = () => {
  const calls = []
  return { calls, hooks: { useOffhand: () => calls.push('useOffhand'), darkNow: () => { calls.push('darkNow'); return true } } }
}
const record = over => ({ ...neutralInput(), ...over })
const buckler = () => { const { type, ...s } = makeShieldContents('buckler'); return { kind: 'shield', ...s } }
// held in a grip, as player-bind does it; the holder is alive and on the level, so the grip lasts the frame
const holdHero = (state, hero) => {
  const holder = { type: 'monster', hp: 5, px: 112, py: 80 }
  state.entities.push(holder)
  grabPlayer(hero, holder)
  return holder
}

test('a step east walks at PLAYER_SPEED and faces east', () => {
  const hero = mkHero()
  const state = mkState(hero)
  const { hooks } = spies()
  const moved = heroMove(state, hero, record({ move: { x: 1, y: 0 }, facing: 'east' }), DT, hooks)
  assert.equal(hero.px, 80 + PLAYER_SPEED * DT)
  assert.equal(hero.py, 80)
  assert.equal(hero.facing, 'east')
  assert.equal(moved.vx, 1)
  assert.equal(moved.vy, 0)
  assert.equal(moved.walkedFrom.px, 80)
  assert.equal(moved.walkedFrom.py, 80)
  assert.equal(moved.bound, false)
  assert.equal(moved.frog, false)
  assert.equal(moved.blocking, false)
  assert.equal(moved.wasGrabbed, false)
})

test('facing follows the record even with no net move', () => {
  const hero = mkHero({ stillT: 0.5 })
  const state = mkState(hero)
  const { calls, hooks } = spies()
  heroMove(state, hero, record({ move: { x: 0, y: 0 }, facing: 'east' }), DT, hooks)
  assert.equal(hero.facing, 'east')
  assert.equal(hero.px, 80)
  assert.equal(hero.py, 80)
  assert.equal(hero.stillT, 0.5 + DT)
  // whether it is dark where he stands is game.js's to say
  assert.equal(hero.moonlit, true)
  assert.deepEqual(calls, ['darkNow'])
})

test('a bound hero neither moves nor turns', () => {
  const hero = mkHero()
  const state = mkState(hero)
  holdHero(state, hero)
  const { hooks } = spies()
  const moved = heroMove(state, hero, record({ move: { x: 1, y: 0 }, facing: 'east' }), DT, hooks)
  assert.equal(hero.facing, 'south')
  assert.equal(hero.px, 80)
  assert.equal(hero.py, 80)
  assert.equal(moved.bound, true)
  assert.equal(moved.vx, 0)
  assert.equal(moved.vy, 0)
  assert.ok(hero.held, 'the grip held through the frame')
})

test('sprinting drains the tank and is marked', () => {
  const hero = mkHero()
  const state = mkState(hero)
  const { hooks } = spies()
  heroMove(state, hero, record({ move: { x: 1, y: 0 }, facing: 'east', sprint: true }), DT, hooks)
  assert.equal(hero.sprinting, true)
  assert.equal(hero.stamina, 100 - sprintProfile(hero.attackMode).drain * DT)
  assert.equal(hero.px, 80 + PLAYER_SPEED * sprintProfile(hero.attackMode).speedMul * DT)
})

test('no sprint while charging or blocking', () => {
  const sprintEast = record({ move: { x: 1, y: 0 }, facing: 'east', sprint: true })
  {
    const hero = mkHero({ charging: { t: 0 } })
    const state = mkState(hero)
    heroMove(state, hero, sprintEast, DT, spies().hooks)
    assert.equal(hero.sprinting, false)
    assert.equal(hero.stamina, 100)
  }
  {
    const hero = mkHero()
    hero.gear.melee.off = buckler()
    const state = mkState(hero)
    const moved = heroMove(state, hero, { ...sprintEast, off: true }, DT, spies().hooks)
    assert.equal(moved.blocking, true)
    assert.equal(hero.sprinting, false)
    assert.equal(hero.stamina, 100)
  }
})

test('Q held with a shield raises it and kills a charge', () => {
  const hero = mkHero({ charging: { t: 0.3 } })
  hero.gear.melee.off = buckler()
  const state = mkState(hero)
  const moved = heroMove(state, hero, record({ off: true }), DT, spies().hooks)
  assert.equal(moved.blocking, true)
  assert.equal(hero.blocking, true)
  assert.equal(hero.charging, null)
})

test('a diagonal is no faster than a straight step', () => {
  const hero = mkHero()
  const state = mkState(hero)
  const moved = heroMove(state, hero, record({ move: { x: 1, y: 1 }, facing: 'south' }), DT, spies().hooks)
  const dist = Math.hypot(hero.px - 80, hero.py - 80)
  assert.ok(Math.abs(dist - PLAYER_SPEED * DT) < 1e-6, `moved ${dist}, a straight step is ${PLAYER_SPEED * DT}`)
  assert.ok(Math.abs(moved.vx - Math.SQRT1_2) < 1e-12)
  assert.ok(Math.abs(moved.vy - Math.SQRT1_2) < 1e-12)
})

test('heroPresses: Shift with no other loadout thinks so', () => {
  const hero = mkHero()
  const state = mkState(hero)
  const { calls, hooks } = spies()
  heroPresses(state, hero, record({ swap: true }), hooks)
  assert.equal(state.feedback.bubble?.text, 'I know no other ways to fight.')
  assert.equal(state.feedback.bubble?.kind, 'thought')
  assert.equal(hero.stanceSwitch, undefined)
  assert.deepEqual(calls, [])
})

test('heroPresses: three struggles are three', () => {
  const hero = mkHero()
  const state = mkState(hero)
  holdHero(state, hero)
  heroPresses(state, hero, record({ struggle: 3 }), spies().hooks)
  assert.equal(hero.held.presses, 3)
  assert.equal(state.sfx.cues.length, 0, 'no jeer outside the stocks')
})

test('heroPresses: Q without free hands does nothing', () => {
  const hero = mkHero()
  const state = mkState(hero)
  holdHero(state, hero)
  const bound = spies()
  heroPresses(state, hero, record({ offPress: true }), bound.hooks)
  assert.deepEqual(bound.calls, [])
  // and with free hands the same press reaches the hook, once
  const free = mkHero()
  const open = spies()
  heroPresses(mkState(free), free, record({ offPress: true }), open.hooks)
  assert.deepEqual(open.calls, ['useOffhand'])
})
