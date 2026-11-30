// The hero's melee swing (systems/hero-swing.js), run on whichever hero it is
// handed, with game.js's own bindings passed in as hooks (spies here). The
// enemies are plain monsters, whose blow the swing deals itself; hurtEntity
// (registry monsters, the hammer's chain) is a spy that is never reached.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { makeMonster, weaponContents, WEAPON_TYPES, TILE } from '../renderer/systems/entities.js'
import { getAttack, resolveCharge, OFFHAND_COOLDOWN_MUL } from '../renderer/systems/melee.js'
import { meleeCost } from '../renderer/systems/stamina.js'
import { TUNE_SECONDS } from '../renderer/systems/tune.js'
import { mkHero, mkState } from './helpers/hero-state.js'

// game.js's heroHooks, as spies: each call is noted by name
const spies = () => {
  const calls = []
  const note = name => () => { calls.push(name) }
  return {
    calls,
    hooks: {
      wildsWorld: () => null,
      sampoHooks: {},
      deathCue: () => 'enemy-death',
      npcStruck: note('npcStruck'),
      cullEntities: note('cullEntities'),
      npcSnapshot: () => [],
      npcsStruckSince: note('npcsStruckSince'),
      hurtEntity: note('hurtEntity'),
      persistIfSurface: note('persistIfSurface'),
      TILE_SIZE: 32,
      STONES_PER_ROCK: 3,
    },
  }
}
const armed = (weaponType, over = {}) => mkHero({ weapon: weaponContents(weaponType), ...over })
// a plain monster on a cell, at its centre
const monsterAt = (x, y, variant = 'strong') => ({ ...makeMonster(x, y, variant), px: x * 32 + 16, py: y * 32 + 16 })
const cues = state => state.sfx.cues.map(c => c.name)

test('a sword swing spends stamina and starts the cooldown', () => {
  const hero = armed('sword')
  const state = mkState(hero)
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('sword', 0), null, hooks)
  assert.equal(hero.stamina, 100 - meleeCost('sword', 'full'))
  assert.ok(hero.meleeCooldown > 0)
  assert.equal(hero.meleeCooldown, getAttack('sword').cooldown)
  assert.ok(hero.attackTimer > 0)
  assert.equal(hero.attackTimer, getAttack('sword').duration)
  assert.equal(hero.attackDuration, getAttack('sword').duration)
  assert.equal(hero.attackStyle, getAttack('sword').style)
  assert.equal(hero.attackFacing, 'south')
  assert.equal(hero.attackReachMul, 1)
  assert.equal(hero.swingHand, 'main')
  assert.equal(hero.nextHand, 'main')
  assert.deepEqual(cues(state), ['melee-swing'])
  // the frame's cull, once, and nothing else of game.js's
  assert.deepEqual(calls, ['cullEntities'])
})

test('an enemy in the wedge loses the sword\'s damage, one behind does not', () => {
  const hero = armed('sword')
  const state = mkState(hero)
  const ahead = monsterAt(2, 3)
  const behind = monsterAt(2, 1)
  state.entities.push(ahead, behind)
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('sword', 0), null, hooks)
  assert.equal(state.entities.length, 2)
  const struck = state.entities[0]
  assert.ok(struck !== ahead, 'a plain monster is struck as a copy')
  assert.equal(struck.hp, 3 - WEAPON_TYPES.sword.damage)
  assert.equal(struck.inCombat, true)
  assert.equal(struck.notHero, false)
  assert.ok(state.entities[1] === behind, 'the one behind is the same object')
  assert.equal(behind.hp, 3)
  assert.equal(behind.inCombat, false)
  assert.equal(state.feedback.floats.length, 1)
  assert.equal(state.feedback.floats[0].text, `-${WEAPON_TYPES.sword.damage}`)
  assert.equal(state.hitEffects.length, 1)
  assert.equal(state.hitEffects[0].x, 2)
  assert.equal(state.hitEffects[0].y, 3)
  assert.deepEqual(cues(state), ['melee-swing', 'melee-hit'])
  assert.deepEqual(calls, ['npcStruck', 'cullEntities'])
})

test('the flute plays and strikes nothing', () => {
  const hero = armed('flute')
  const state = mkState(hero)
  const ahead = monsterAt(2, 3)
  state.entities.push(ahead)
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('flute', 0), null, hooks)
  assert.equal(state.tune.t, TUNE_SECONDS)
  assert.equal(hero.meleeCooldown, 0.6)
  assert.equal(hero.swingHand, 'main')
  assert.ok(state.entities[0] === ahead)
  assert.equal(ahead.hp, 3)
  assert.equal(hero.stamina, 100, 'the flute tires nobody')
  assert.equal(hero.attackTimer, undefined, 'no swing is drawn')
  assert.deepEqual(cues(state), [])
  assert.deepEqual(calls, [])
})

test('a pick on a rock in reach clears it and saves', () => {
  const hero = armed('pick')
  const state = mkState(hero)
  const cell = state.map[3][2]
  Object.assign(cell, { tile: TILE.WALL, overlay: 'ow_rock_gray_0' })
  const { calls, hooks } = spies()
  const saves = () => calls.filter(c => c === 'persistIfSurface').length
  // three blows clear a rock; only the one that clears it saves
  heroSwing(state, hero, resolveCharge('pick', 0), null, hooks)
  heroSwing(state, hero, resolveCharge('pick', 0), null, hooks)
  assert.equal(cell.overlay, 'ow_rock_gray_0')
  assert.equal(saves(), 0)
  assert.equal(hero.ammo.stone, 0)
  heroSwing(state, hero, resolveCharge('pick', 0), null, hooks)
  assert.equal(cell.overlay, null)
  assert.equal(cell.cleared, 'rock')
  assert.equal(cell.tile, TILE.FLOOR)
  assert.equal(saves(), 1)
  assert.equal(hero.ammo.stone, hooks.STONES_PER_ROCK, 'the cracked rock fills the pouch')
  assert.deepEqual(cues(state).filter(c => c === 'wall-slam').length, 3)
})

test('a pick on the belt lends its mine to the blade that swings', () => {
  const hero = armed('sword', { belt: weaponContents('pick') })
  const state = mkState(hero)
  const cell = state.map[3][2]
  Object.assign(cell, { tile: TILE.WALL, overlay: 'ow_rock_gray_0', chopHp: 1 })
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('sword', 0), null, hooks)
  assert.equal(cell.cleared, 'rock')
  assert.equal(calls.filter(c => c === 'persistIfSurface').length, 1)
})

test('Verenjuoja bleeds on a whiff and not on a hit', () => {
  {
    const hero = armed('leechblade')
    const state = mkState(hero)
    heroSwing(state, hero, resolveCharge('leechblade', 0), null, spies().hooks)
    assert.equal(hero.hp, 9)
    assert.equal(state.feedback.floats.at(-1).text, '-1')
    assert.equal(state.feedback.floats.at(-1).kind, 'taken')
    assert.ok(cues(state).includes('player-hurt'))
  }
  {
    const hero = armed('leechblade')
    const state = mkState(hero)
    state.entities.push(monsterAt(2, 3, 'boss'))   // 5 hp: Verenjuoja's 3 leaves it standing
    heroSwing(state, hero, resolveCharge('leechblade', 0), null, spies().hooks)
    assert.equal(state.entities[0].hp, 5 - WEAPON_TYPES.leechblade.damage)
    assert.equal(hero.hp, 10)
    assert.ok(!cues(state).includes('player-hurt'))
  }
})

test('two small blades alternate hands', () => {
  const hero = armed('dagger')
  const state = mkState(hero)
  const offBlade = { kind: 'weapon', ...weaponContents('dagger') }
  const { hooks } = spies()
  const hands = [], cooldowns = []
  for (let n = 0; n < 3; n++) {
    heroSwing(state, hero, resolveCharge('dagger', 0), offBlade, hooks)
    hands.push(hero.swingHand)
    cooldowns.push(hero.meleeCooldown)
  }
  assert.deepEqual(hands, ['main', 'off', 'main'])
  assert.equal(hero.nextHand, 'off')
  // the offhand's swing recovers faster
  const cd = getAttack('dagger').cooldown
  assert.deepEqual(cooldowns, [cd, cd * OFFHAND_COOLDOWN_MUL, cd])
})
