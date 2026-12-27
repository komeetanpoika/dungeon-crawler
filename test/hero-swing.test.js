// The hero's melee swing (systems/hero-swing.js), run on whichever hero it is
// handed, with game.js's own bindings passed in as hooks (spies here). The
// enemies are plain monsters, whose blow the swing deals itself (a registry
// monster's goes through the imported hurtCreature); hurtEntity is a spy,
// reached only by the overcharged hammer's chain.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { makeMonster, weaponContents, WEAPON_TYPES, TILE } from '../renderer/systems/entities.js'
import { getAttack, resolveCharge, OFFHAND_COOLDOWN_MUL, CHARGE } from '../renderer/systems/melee.js'
import { HAMMER } from '../renderer/systems/hammer.js'
import { meleeCost } from '../renderer/systems/stamina.js'
import { TUNE_SECONDS } from '../renderer/systems/tune.js'
import { STONES_PER_ROCK } from '../renderer/systems/lumber.js'
// game.js's heroHooks, as spies: each call is noted by name
import { mkHero, mkState, heroHookSpies as spies, mkDecoyState, heroFields, changedFields } from './helpers/hero-state.js'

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

test('a sword swing tires the hero it is handed and strikes from where he stands; state.player is untouched', () => {
  const hero = armed('sword')
  const { state, decoy } = mkDecoyState(hero)
  state.entities.push(monsterAt(2, 3))   // ahead of the hero; behind the decoy, who faces north from (1, 1)
  const before = heroFields(decoy)
  heroSwing(state, hero, resolveCharge('sword', 0), null, spies().hooks)
  assert.equal(hero.stamina, 100 - meleeCost('sword', 'full'))
  assert.equal(hero.meleeCooldown, getAttack('sword').cooldown)
  assert.equal(hero.attackTimer, getAttack('sword').duration)
  assert.equal(hero.attackFacing, 'south')
  assert.equal(state.entities[0].hp, 3 - WEAPON_TYPES.sword.damage)
  assert.ok(state.player === decoy)
  assert.deepEqual(changedFields(decoy, before), [])
})

test('a blow that finishes a monster sounds its death and the frame culls it', () => {
  const hero = armed('sword')
  const state = mkState(hero)
  state.entities.push(monsterAt(2, 3, 'medium'))   // 2 hp: the sword's 2 finishes it
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('sword', 0), null, hooks)
  assert.equal(state.entities[0].hp, 2 - WEAPON_TYPES.sword.damage)
  assert.ok(state.entities[0].hp <= 0)
  // the cue game.js's deathCue names is queued in place of the hit's
  assert.deepEqual(cues(state), ['melee-swing', 'enemy-death'])
  assert.equal(state.sfx.cues[1].px, 2 * 32 + 16)
  assert.equal(state.sfx.cues[1].py, 3 * 32 + 16)
  assert.deepEqual(calls, ['npcStruck', 'deathCue', 'cullEntities'])
})

test('an overcharged hammer claps and chains through two enemies, the last link on the hero', () => {
  const hero = armed('ukonvasara')
  const state = mkState(hero)
  const near = monsterAt(2, 3), beside = monsterAt(1, 3)   // both in the wedge, a tile apart
  state.entities.push(near, beside)
  const { calls, hooks } = spies()
  // the chain's enemy links go through hurtEntity (game.js's hit path, a spy here): which, and how hard
  const hurts = []
  const noteHurt = hooks.hurtEntity
  hooks.hurtEntity = (e, damage, meta) => { noteHurt(); hurts.push({ e, damage, source: meta?.source }) }
  const hp = hero.hp
  const mods = resolveCharge('ukonvasara', CHARGE.ukonvasara.over)
  assert.equal(mods.tier, 'over')
  heroSwing(state, hero, mods, null, hooks)
  // no blow of its own: the swing's cull, then the chain between a snapshot of the npcs and its reckoning, then its cull
  assert.deepEqual(calls, ['cullEntities', 'npcSnapshot', 'hurtEntity', 'hurtEntity', 'npcsStruckSince', 'cullEntities'])
  assert.ok(state.entities[0] === near && state.entities[1] === beside, 'nothing struck as a copy')
  assert.equal(near.hp, 3)
  assert.equal(beside.hp, 3)
  assert.equal(hurts.length, 2)
  assert.ok(hurts[0].e === near, 'the chain starts on the struck enemy nearest the hero')
  assert.ok(hurts[1].e === beside)
  assert.deepEqual(hurts.map(h => h.damage), HAMMER.chain.damage.slice(0, 2))
  assert.deepEqual(hurts.map(h => h.source), ['lightning', 'lightning'])
  // the enemies run out, so the chain's third link lands on the hero, through the real damagePlayer
  assert.equal(hero.hp, hp - HAMMER.chain.damage[2])
  assert.equal(state.arcs.length, 3)
  // the clap shoved and slowed both
  for (const e of [near, beside]) {
    assert.ok(e.knockback, 'shoved')
    assert.equal(e.slowMul, HAMMER.clap.slow.mul, 'slowed')
  }
  assert.deepEqual(cues(state), ['melee-swing', 'thunder', 'player-hurt', 'crackle'])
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
  assert.equal(STONES_PER_ROCK, 3)
  assert.equal(hero.ammo.stone, STONES_PER_ROCK, 'the cracked rock fills the pouch')
  assert.equal(cues(state).filter(c => c === 'wall-slam').length, 3)
  // each blow sounds at the middle of the rock's cell (2, 3), at 32 px a tile
  for (const c of state.sfx.cues.filter(c => c.name === 'wall-slam')) {
    assert.equal(c.px, 2 * 32 + 16)
    assert.equal(c.py, 3 * 32 + 16)
  }
})

test('a tree that keeps standing (the wood round the way out of an endless plain) is struck to no end, and he thinks so', () => {
  const hero = armed('hatchet')
  const state = mkState(hero)
  const cell = state.map[3][2]
  Object.assign(cell, { tile: TILE.WALL, overlay: 'ow_tree_small', keeps: true })
  const { calls, thoughts, hooks } = spies()
  for (let i = 0; i < 40; i++) { hero.stamina = 100; heroSwing(state, hero, resolveCharge('hatchet', 0), null, hooks) }
  assert.deepEqual([cell.tile, cell.overlay, cell.chopHp], [TILE.WALL, 'ow_tree_small', undefined])
  assert.deepEqual([state.entities.length, calls.filter(c => c === 'persistIfSurface').length], [0, 0])
  assert.ok(cues(state).includes('chop') && !cues(state).includes('tree-fall'))
  const [key, text, secs] = thoughts[0]
  assert.deepEqual([key, text], ['keeps', 'It does not even mark them. These trees stand.'])
  assert.ok(secs >= 10, 'but not at every blow')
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

test('a Maunonmiekka swing culls again after its shockwave, so a splash-killed champion is credited and dropped', () => {
  const hero = armed('maunonmiekka')
  const state = mkState(hero)
  const struck = monsterAt(2, 3)
  const neighbour = { ...monsterAt(3, 3), champion: true, hp: 2, maxHp: 16 }   // beside the struck one, outside the wedge
  state.entities.push(struck, neighbour)
  const { calls, hooks } = spies()
  heroSwing(state, hero, resolveCharge('maunonmiekka', 0), null, hooks)
  assert.equal(calls.filter(c => c === 'cullEntities').length, 2)
  assert.equal(calls[calls.length - 1], 'cullEntities')
  const kept = state.entities.find(e => e.champion)
  assert.ok(kept && kept.hp <= 0, 'the splash-killed champion is still there for that cull')
})
