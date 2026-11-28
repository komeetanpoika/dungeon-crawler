// The wider wardrobe and armoury: every piece of gear that does something of
// its own. One suite per system; the tables' own bookkeeping (a line, a price
// and a chest for every piece) is at the end.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  TILE, makePlayer, makeWornContents, weaponContents, makeRangedContents, makeShieldContents, makeWandContents,
  WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, WORN_TYPES, WORN_SLOTS, isSmallBlade,
} from '../renderer/systems/entities.js'
import * as worn from '../renderer/systems/worn.js'
import { damagePlayer, INVULN_DURATION, TURNED_INVULN } from '../renderer/systems/player-damage.js'
import { AFFLICT, afflict, afflicted, tickAfflictions, putToSleep, isAsleep, WAKE_DAZE } from '../renderer/systems/afflict.js'
import { swingBonus, afterSwing, thirstWhiff, chill, tickFlurry, flurryOf, CHILL, QUAKE, FLURRY, PULL_KEEP } from '../renderer/systems/arms.js'
import { tickShield, tryBlock, blockSpeedMul, BLOCK_SPEED_MUL, PARRY_STUN, PARRY_REST } from '../renderer/systems/shield.js'
import { strikerOf, reprise, landReprisals } from '../renderer/systems/reprisal.js'
import { raiseShell, tickShell, shellTakes, shellUp, SHELL } from '../renderer/systems/shell.js'
import { tickFootwork, LEAP, STOMP } from '../renderer/systems/footwork.js'
import { tickJackdaw } from '../renderer/systems/jackdaw.js'
import { tryFire, fireBurst, SEEK_RANGE } from '../renderer/systems/ranged.js'
import { stepProjectiles, bounceOff } from '../renderer/systems/projectiles.js'
import { SPELLS, tryCast, hopTiles } from '../renderer/systems/spells.js'
import { getAttack, getSwingArc, isChargeWeapon, resolveCharge } from '../renderer/systems/melee.js'
import { meleeCost, tickStamina } from '../renderer/systems/stamina.js'
import { poisonPlayer } from '../renderer/systems/poison.js'
import { hexPlayer } from '../renderer/systems/hex.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { POWER_LINES, ARMS_LINES, SPELL_LINES } from '../renderer/data/gear-lines.js'
import { VALUES } from '../renderer/data/coin.js'
import { MELEE_POOLS, RANGED_POOLS, WAND_POOLS, SHIELD_POOLS, ARMOR_POOLS, HEAD_POOLS, BOOTS_POOLS, RING_POOLS } from '../renderer/systems/loot.js'
import { armsCheatContents, parseArmsCheat } from '../renderer/systems/cheats.js'

const S = 32
const payload = key => { const { type, ...p } = makeWornContents(key); return p }
// a hero wearing `keys` on the character he plays (the Warrior unless `mode` says otherwise)
function hero(keys = [], over = {}) {
  const p = { ...makePlayer(3, 3), px: 3 * S + 16, py: 3 * S + 16, hp: 10, facing: 'east', ...over }
  for (const key of keys) p.gear[p.attackMode][makeWornContents(key).type] = payload(key)
  return p
}
const st = (player, entities = [], over = {}) => ({ player, entities, feedback: makeFeedback(), sfx: makeSfx(), shockwaves: [], projectiles: [], ...over })
const foe = (tx, ty, over = {}) => ({ type: 'monster', hp: 5, maxHp: 5, x: tx, y: ty, px: tx * S + 16, py: ty * S + 16, inCombat: true, ...over })
const room = (w = 12, h = 8) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) =>
  ({ tile: x === 0 || y === 0 || x === w - 1 || y === h - 1 ? TILE.WALL : TILE.FLOOR })))
const open = p => { p.gear.ranged.outfit = { outfitType: 'ranger', loadout: 'ranged' }; p.gear.magic.outfit = { outfitType: 'robe', loadout: 'magic' }; return p }

// ---------------------------------------------------------------------------------
describe('worn pieces: breath', () => {
  it("the Seer's Circlet doubles the regain once the hero has stood still a moment", () => {
    const p = hero(['circlet'])
    p.stillT = 0
    assert.equal(worn.breathMul(p), 1)
    p.stillT = worn.STILL.after
    assert.equal(worn.breathMul(p), worn.STILL.mul)
  })
  it('the Moon Ring gives by night and underground and takes by day', () => {
    const p = hero(['moon'])
    p.moonlit = true
    assert.equal(worn.breathMul(p), worn.MOON.night)
    p.moonlit = false
    assert.equal(worn.breathMul(p), worn.MOON.day)
    assert.ok(worn.MOON.day < 1 && worn.MOON.night > 1)
  })
  it('stamina really comes back faster for it', () => {
    const still = hero(['circlet'], { stamina: 0, staminaRegenT: 5, stillT: 5 })
    const plain = hero([], { stamina: 0, staminaRegenT: 5 })
    tickStamina(still, 1); tickStamina(plain, 1)
    assert.equal(still.stamina, plain.stamina * 2)
  })
})

describe('worn pieces: blows dealt', () => {
  it('the Glass Ring adds one to every blow', () => {
    assert.equal(worn.dealtBonus(hero(['glass']), foe(4, 3), 2), 1)
    assert.equal(worn.dealtBonus(hero([]), foe(4, 3), 2), 0)
  })
  it('the Bearskin adds one only while its armor is broken through', () => {
    const p = hero(['bearskin'])
    assert.equal(worn.dealtBonus(p, foe(4, 3), 2), 0)
    p.dents = 2
    assert.ok(worn.armorBroken(p))
    assert.equal(worn.dealtBonus(p, foe(4, 3), 2), 1)
  })
  it('Soft-soled Shoes double a blow on a foe who has not noticed, never on one who has, never on a boss', () => {
    const p = hero(['softsole'])
    assert.equal(worn.dealtBonus(p, foe(4, 3, { inCombat: false }), 3), 3)
    assert.equal(worn.dealtBonus(p, foe(4, 3, { inCombat: true }), 3), 0)
    assert.equal(worn.dealtBonus(p, foe(4, 3, { inCombat: false, ai: { mode: 'chase' } }), 3), 0)
    assert.equal(worn.dealtBonus(p, foe(4, 3, { inCombat: false, isBoss: true }), 3), 0)
    assert.equal(worn.dealtBonus(p, foe(4, 3, { inCombat: true, asleep: true }), 3), 3, 'a sleeper has noticed nothing')
  })
  it('the Ring of Embers lights a blade and a shot, not a spell and not its own fire', () => {
    const p = hero(['embers'])
    for (const [via, lit] of [['melee', true], ['shot', true], ['spell', false], ['dot', false]]) {
      const e = foe(4, 3)
      worn.onDealt(p, e, via)
      assert.equal(afflicted(e, 'burn'), lit, via)
    }
  })
  it('the Ring of Rime slows what a blade strikes', () => {
    const e = foe(4, 3)
    worn.onDealt(hero(['rime']), e, 'melee')
    assert.equal(e.slowMul, worn.RIME_SLOW.mul)
    assert.ok(e.slowTimer > 0)
  })
  it('the Ring of Echoes frees every fourth attack and only for its wearer', () => {
    const p = hero(['echo'])
    const turns = Array.from({ length: 8 }, () => worn.echoTurn(p))
    assert.deepEqual(turns, [false, false, false, true, false, false, false, true])
    assert.equal(worn.echoTurn(hero([])), false)
  })
})

describe('worn pieces: a kill', () => {
  it('the Blood Ring closes a wound on every third', () => {
    const p = hero(['blood'], { hp: 5 })
    assert.equal(worn.onKill(p).healed, 0)
    assert.equal(worn.onKill(p).healed, 0)
    assert.equal(worn.onKill(p).healed, 1)
    assert.equal(p.hp, 6)
  })
  it('and halves what food and potions mend, never to nothing', () => {
    const p = hero(['blood'])
    assert.equal(worn.mendAmount(p, 4), 2)
    assert.equal(worn.mendAmount(p, 1), 1)
    assert.equal(worn.mendAmount(hero([]), 4), 4)
  })
  it('the Trophy Harness mends a point on a kill and none with time', () => {
    const p = hero(['trophy'], { dents: 2 })
    worn.tickArmor(p, 60)
    assert.equal(p.dents, 2)
    assert.equal(worn.onKill(p).mended, 1)
    assert.equal(p.dents, 1)
  })
  it('what the harness took is not rested away by playing another character', () => {
    const p = hero(['trophy'])
    assert.deepEqual(worn.absorbHit(p, 3), { soaked: 3, left: 0 })
    assert.equal(p.trophyDebt, 3)
    p.attackMode = 'magic'
    worn.tickArmor(p, 120)
    assert.equal(p.dents, 3, 'two minutes as the Mage mend nothing of it')
    // a dent another character's own armor took still mends with time, down to what the harness is owed
    p.gear.magic.armor = payload('chain')
    p.dents = 5
    worn.tickArmor(p, 120)
    assert.equal(p.dents, 3)
    p.attackMode = 'melee'
    worn.onKill(p)
    assert.deepEqual([p.dents, p.trophyDebt], [2, 2])
    // with the harness off every character, the debt is forgotten and time mends again
    p.gear.melee.armor = payload('chain')
    worn.tickArmor(p, 120)
    assert.deepEqual([p.dents, p.trophyDebt], [0, 0])
  })
  it("the Wolf's-head Hood quickens the walk for a while", () => {
    const p = hero(['wolf'])
    assert.equal(worn.rushMul(p), 1)
    assert.equal(worn.onKill(p).rush, true)
    assert.equal(worn.rushMul(p), worn.RUSH.mul)
    worn.tickRush(p, worn.RUSH.dur)
    assert.equal(worn.rushMul(p), 1)
  })
})

describe('worn pieces: sight, stealth and ground', () => {
  it('the Owl-feather Hood sees further only where it is dark', () => {
    assert.equal(worn.sightBonus(hero(['owl']), true), worn.OWL_SIGHT)
    assert.equal(worn.sightBonus(hero(['owl']), false), 0)
    assert.equal(worn.sightBonus(hero([]), true), 0)
  })
  it('the Shadow Cloak shortens the sight of whoever has not seen its wearer', () => {
    assert.equal(worn.shadowMul(hero(['shadow'])), worn.SHADOW_SIGHT)
    assert.equal(worn.shadowMul(hero([])), 1)
  })
  it('Bog Shoes are sure-footed', () => {
    assert.equal(worn.surefoot(hero(['bog'])), true)
    assert.equal(worn.surefoot(hero([])), false)
  })
  it('the Beaked Mask keeps poison and the hex out', () => {
    const masked = hero(['mask']), bare = hero([])
    poisonPlayer(masked, 3); poisonPlayer(bare, 3)
    assert.equal(masked.poison, undefined)
    assert.ok(bare.poison)
    assert.equal(hexPlayer(masked, 5), false)
    assert.equal(hexPlayer(bare, 5), true)
  })
})

describe('the damage funnel and what is worn', () => {
  it("the Fool's Cap turns one blow in four: nothing lost, the swing spent", () => {
    const p = hero(['fool'])
    const state = st(p, [], { rng: () => 0.1 })
    assert.equal(damagePlayer(state, 3, 'hit', foe(4, 3)), false)
    assert.equal(p.hp, 10)
    assert.equal(p.blockedHit, true)
    assert.equal(p.invulnTimer, TURNED_INVULN)
    const unlucky = hero(['fool'])
    assert.equal(damagePlayer(st(unlucky, [], { rng: () => 0.9 }), 3, 'hit', foe(4, 3)), true)
    assert.equal(unlucky.hp, 7)
  })
  it('the Glass Ring makes every blow taken one heavier', () => {
    const p = hero(['glass'])
    damagePlayer(st(p), 2, 'hit')
    assert.equal(p.hp, 7)
  })
  it('the Rune-sewn Cloak pays a blow in breath while there is breath', () => {
    const p = hero(['runecloak'], { stamina: 30 })
    damagePlayer(st(p), 3, 'hit')
    assert.equal(p.stamina, 30 - 2 * worn.RUNES.cost)
    assert.equal(p.hp, 9, 'two points paid in breath, one reached hp')
    const winded = hero(['runecloak'], { stamina: 5 })
    damagePlayer(st(winded), 2, 'hit')
    assert.equal(winded.hp, 8)
  })
  it('the Quilted Gambeson lets armor take fire and venom, which pass any other armor', () => {
    const quilt = hero(['gambeson']), mail = hero(['chain'])
    damagePlayer(st(quilt), 1, 'dot'); damagePlayer(st(mail), 1, 'dot')
    assert.equal(quilt.hp, 10)
    assert.equal(quilt.dents, 1)
    assert.equal(mail.hp, 9)
  })
  it("Dancer's Silks double the untouchable moment", () => {
    const p = hero(['silks'])
    damagePlayer(st(p), 1, 'hit')
    assert.equal(p.invulnTimer, INVULN_DURATION * worn.GRACE_INVULN)
  })
  it('the Ring of Second Dawn turns a killing blow into one hitpoint, once', () => {
    const p = hero(['dawn'], { hp: 2 })
    const state = st(p)
    damagePlayer(state, 9, 'hit')
    assert.equal(p.hp, 1)
    assert.equal(p.dawnT, worn.DAWN.sleep)
    assert.ok(p.invulnTimer >= worn.DAWN.invuln)
    // for that moment nothing reaches him: no blow, and no fire or venom either
    p.invulnTimer = 0
    assert.equal(damagePlayer(state, 9, 'hit'), false)
    assert.equal(damagePlayer(state, 3, 'dot'), false)
    assert.equal(p.hp, 1)
    worn.tickDawn(p, worn.DAWN.invuln)
    p.invulnTimer = 0
    damagePlayer(state, 9, 'hit')
    assert.ok(p.hp <= 0, 'the ring sleeps')
    worn.tickDawn(p, worn.DAWN.sleep)
    assert.ok(worn.dawnReady(p))
  })
  it('the Crown of Thorns wounds a striker within reach and nobody far off', () => {
    const p = hero(['thorncrown'])
    const near = foe(4, 3), far = foe(9, 3)
    const state = st(p, [near, far])
    damagePlayer(state, 1, 'hit', near)
    assert.equal(state.reprisals.length, 1)
    assert.ok(state.reprisals[0].e === near)
    p.invulnTimer = 0
    damagePlayer(state, 1, 'hit', far)
    assert.equal(state.reprisals.length, 1)
    const hurt = []
    assert.equal(landReprisals(state, (e, d) => hurt.push([e, d])), 1)
    assert.ok(hurt[0][0] === near)
    assert.equal(hurt[0][1], worn.THORNS.damage)
    assert.equal(state.reprisals.length, 0)
  })
  it('a striker named only by where it stands is found', () => {
    const e = foe(4, 3)
    assert.ok(strikerOf({ entities: [e] }, { px: e.px, py: e.py }) === e)
    assert.equal(strikerOf({ entities: [e] }, { px: e.px + 20, py: e.py }), null)
    assert.equal(strikerOf({ entities: [e] }, null), null)
  })
})

// ---------------------------------------------------------------------------------
describe('afflictions', () => {
  it('venom strikes its strokes at its pace and then is gone', () => {
    const e = foe(4, 3, { hp: 99 })
    afflict(e, 'venom')
    let n = 0
    for (let t = 0; t < 100; t++) n += tickAfflictions(e, 0.1, { hurt: (x, d) => { x.hp -= d } }).length
    assert.equal(n, AFFLICT.venom.strokes)
    assert.equal(e.hp, 99 - AFFLICT.venom.strokes * AFFLICT.venom.damage)
    assert.equal(e.dots, undefined)
  })
  it('a second dose refreshes and never stacks; venom and fire run side by side', () => {
    const e = foe(4, 3, { hp: 99 })
    afflict(e, 'venom')
    tickAfflictions(e, AFFLICT.venom.every, { hurt: (x, d) => { x.hp -= d } })
    afflict(e, 'venom')
    assert.equal(e.dots.venom.left, AFFLICT.venom.strokes)
    afflict(e, 'burn')
    assert.ok(afflicted(e, 'venom') && afflicted(e, 'burn'))
  })
  it('stops on a corpse', () => {
    const e = foe(4, 3, { hp: 1 })
    afflict(e, 'burn')
    let n = 0
    for (let t = 0; t < 60; t++) n += tickAfflictions(e, 0.1, { hurt: (x, d) => { x.hp -= d } }).length
    assert.equal(n, 1)
  })
  it('an unknown kind is nothing', () => {
    const e = foe(4, 3)
    assert.equal(afflict(e, 'boredom'), false)
    assert.equal(e.dots, undefined)
  })
  it('sleep ends with its time, or at once with any hurt', () => {
    const e = foe(4, 3)
    putToSleep(e, 4)
    assert.ok(isAsleep(e))
    tickAfflictions(e, 0.1)
    assert.ok(isAsleep(e))
    e.hp -= 1
    tickAfflictions(e, 0.1)
    assert.equal(isAsleep(e), false)
    assert.equal(e.stunTimer, WAKE_DAZE, 'woken, it is dazed a moment: the stun of the blow that woke it is not thrown away')
    const b = foe(4, 3)
    putToSleep(b, 1)
    b.stunTimer = 0
    tickAfflictions(b, 0.1)
    assert.equal(b.asleep, false)
  })
})

// ---------------------------------------------------------------------------------
describe('blades', () => {
  const blade = key => weaponContents(key)
  it('the new blades carry their flags on the payload and nothing else does', () => {
    assert.equal(blade('rapier').flurry, 3)
    assert.equal(blade('whip').pull, WEAPON_TYPES.whip.pull)
    assert.equal(blade('fang').afflict, 'venom')
    assert.equal(blade('maul').heavy, true)
    assert.deepEqual(Object.keys(blade('sword')).sort(), ['damage', 'name', 'weaponType'])
  })
  it('a long weapon is no offhand blade, a rapier and a fang are', () => {
    for (const key of ['spear', 'whip', 'scythe']) assert.equal(isSmallBlade(key), false, key)
    for (const key of ['rapier', 'fang', 'rimeblade', 'dagger']) assert.equal(isSmallBlade(key), true, key)
    assert.equal(isSmallBlade('maul'), false)
  })
  it('every blade has a swing, a price in stamina and a wedge of its own style', () => {
    for (const key of ['spear', 'rapier', 'maul', 'whip', 'fang', 'rimeblade', 'scythe', 'leechblade']) {
      const atk = getAttack(key)
      assert.ok(atk.cooldown > 0 && atk.duration > 0, key)
      assert.ok(getSwingArc(atk.style).reach > 0, key)
      assert.ok(meleeCost(key, 'full') > 0, key)
    }
    assert.ok(getSwingArc('thrust').reach > getSwingArc('slash').reach, 'the spear outreaches the longsword')
    assert.ok(getSwingArc('thrust').halfAngle < getSwingArc('snap').halfAngle, 'and is far narrower than a dagger')
    assert.ok(getSwingArc('lash').reach > getSwingArc('thrust').reach)
    assert.ok(getSwingArc('reap').halfAngle > getSwingArc('slash').halfAngle, 'the scythe sweeps wider than anything but the whirl')
  })
  it('the maul charges; its tiers are tap, full and over', () => {
    assert.ok(isChargeWeapon('maul'))
    assert.equal(resolveCharge('maul', 0).tier, 'tap')
    assert.equal(resolveCharge('maul', 0.6).tier, 'full')
    assert.equal(resolveCharge('maul', 2).tier, 'over')
  })
  it("the Rapier's run: each hit in a row lands one harder, to its cap; a miss ends it, and so does time", () => {
    const p = hero(), w = blade('rapier')
    assert.equal(swingBonus(p, w), 0)
    for (const want of [1, 2, 3, 3]) {
      afterSwing(st(p), p, w, [foe(4, 3)])
      assert.equal(swingBonus(p, w), want)
    }
    afterSwing(st(p), p, w, [])
    assert.equal(swingBonus(p, w), 0)
    afterSwing(st(p), p, w, [foe(4, 3)])
    tickFlurry(p, FLURRY.window + 0.01)
    assert.equal(flurryOf(p), 0)
  })
  it("the Scythe's reaping: one more for each foe caught beyond the first, to its cap", () => {
    const p = hero(), w = blade('scythe')
    assert.deepEqual([0, 1, 2, 3, 4, 9].map(n => swingBonus(p, w, n)), [0, 0, 1, 2, 3, 3])
  })
  it('the Maul stuns on a full swing, not on a tap, and never a boss', () => {
    const p = hero(), w = blade('maul')
    const a = foe(4, 3), b = foe(4, 3), boss = foe(4, 3, { isBoss: true })
    afterSwing(st(p), p, w, [a], 'tap')
    assert.ok(!(a.stunTimer > 0))
    afterSwing(st(p), p, w, [b, boss], 'full')
    assert.equal(b.stunTimer, w.stun)
    assert.ok(!(boss.stunTimer > 0))
  })
  it('overcharged it shakes the ground: everything near is stunned and shoved, struck or not', () => {
    const p = hero(), w = blade('maul')
    const near = foe(4, 4), far = foe(9, 3)
    const out = afterSwing(st(p, [near, far]), p, w, [], 'over')
    assert.equal(out.quaked.length, 1)
    assert.equal(near.stunTimer, QUAKE.stun)
    assert.ok(near.knockback)
    assert.ok(!(far.stunTimer > 0))
  })
  it('the Whip drags what it strikes toward the hero and lets go a step short', () => {
    const p = hero(), w = blade('whip')
    const e = foe(6, 3)
    afterSwing(st(p), p, w, [e])
    assert.ok(e.knockback.vx < 0, 'toward the hero, who stands to the west')
    const close = foe(3, 3, { px: p.px + PULL_KEEP - 2 })
    afterSwing(st(p), p, w, [close])
    assert.equal(close.knockback, undefined)
    const boss = foe(6, 3, { isBoss: true })
    afterSwing(st(p), p, w, [boss])
    assert.equal(boss.knockback, undefined)
  })
  it('the Viper Fang poisons the living it cuts', () => {
    const p = hero(), e = foe(4, 3), dead = foe(4, 3, { hp: 0 })
    afterSwing(st(p), p, blade('fang'), [e, dead])
    assert.ok(afflicted(e, 'venom'))
    assert.equal(afflicted(dead, 'venom'), false)
  })
  it('Hallanterä slows, and its third cut on a chilled foe freezes', () => {
    const e = foe(4, 3)
    chill(e)
    assert.equal(e.slowMul, CHILL.mul)
    assert.ok(!e.frozen)
    chill(e); chill(e)
    assert.equal(e.frozen, true)
    assert.ok(e.stunTimer >= CHILL.freeze)
    const thawed = foe(4, 3)
    chill(thawed); chill(thawed)
    thawed.slowTimer = 0
    chill(thawed)
    assert.ok(!thawed.frozen, 'the count starts again once the chill has worn off')
  })
  it('Verenjuoja mends on a kill, bleeds its wielder on a whiff, and never takes the last hitpoint', () => {
    const w = blade('leechblade')
    const p = hero([], { hp: 5 })
    assert.equal(afterSwing(st(p), p, w, [foe(4, 3, { hp: 0 })]).healed, 1)
    assert.equal(p.hp, 6)
    // the whiff is game.js's to call, at the end of a swing that met no body, tree or rock
    afterSwing(st(p), p, w, [])
    assert.equal(p.hp, 6, 'a swing that landed on nothing is not yet a whiff: a shield or a tree may have met it')
    assert.equal(thirstWhiff(p, w), 1)
    assert.equal(p.hp, 5)
    const last = hero([], { hp: 1 })
    assert.equal(thirstWhiff(last, w), 0)
    assert.equal(last.hp, 1)
    assert.equal(thirstWhiff(hero(), blade('sword')), 0, 'no other blade thirsts')
  })
})

// ---------------------------------------------------------------------------------
describe('shields', () => {
  const armed = key => {
    const p = hero([], { stamina: 100 })
    const { type, ...payloadOf } = makeShieldContents(key)
    p.gear.melee.off = { kind: 'shield', ...payloadOf }
    return p
  }
  const raise = (p, held = 1) => { tickShield(p, true, 0); if (held) tickShield(p, true, held) }
  it('the Tower Shield covers the flanks, and walking behind it is slower than behind another', () => {
    const tower = armed('tower'), buckler = armed('buckler')
    raise(tower); raise(buckler)
    const flank = { px: tower.px, py: tower.py - 40 }   // 90 degrees off an eastward facing
    assert.equal(tryBlock(st(tower), flank, tower), true)
    assert.equal(tryBlock(st(buckler), flank, buckler), false)
    const back = { px: tower.px - 40, py: tower.py }
    assert.equal(tryBlock(st(tower), back, tower), false)
    assert.ok(blockSpeedMul(tower) < BLOCK_SPEED_MUL)
    assert.equal(blockSpeedMul(buckler), BLOCK_SPEED_MUL)
  })
  it("the Duelist's Targe: raised at the last moment the blow costs nothing and the striker reels", () => {
    const p = armed('targe')
    raise(p, 0)
    const e = foe(4, 3)
    assert.equal(tryBlock(st(p, [e]), e, p), true)
    assert.equal(p.stamina, 100)
    assert.equal(e.stunTimer, PARRY_STUN)
    assert.equal(p.lastBlock.parried, true)
    const late = armed('targe')
    raise(late, 1)
    const e2 = foe(4, 3)
    tryBlock(st(late, [e2]), e2, late)
    assert.equal(late.stamina, 100 - SHIELD_TYPES.targe.blockCost)
    assert.ok(!(e2.stunTimer > 0))
  })
  it('the parry is one blow a raise, and tapping the key does not keep its moment open', () => {
    const p = armed('targe')
    raise(p, 0)
    const e = foe(4, 3)
    const state = st(p, [e])
    assert.equal(tryBlock(state, e, p), true)
    assert.equal(p.stamina, 100)
    assert.equal(tryBlock(state, e, p), true)
    assert.equal(p.stamina, 100 - SHIELD_TYPES.targe.blockCost, 'the second blow of the same raise is a plain block')
    // down for a frame and up again: no rest, no parry
    p.stamina = 100
    tickShield(p, false, 0.016); tickShield(p, true, 0)
    tryBlock(state, e, p)
    assert.equal(p.stamina, 100 - SHIELD_TYPES.targe.blockCost)
    // lowered for PARRY_REST, the moment is there again
    p.stamina = 100
    tickShield(p, false, PARRY_REST); tickShield(p, true, 0)
    tryBlock(state, e, p)
    assert.equal(p.stamina, 100)
    const boss = foe(4, 3, { isBoss: true })
    tickShield(p, false, PARRY_REST); tickShield(p, true, 0)
    tryBlock(st(p, [boss]), boss, p)
    assert.ok(!(boss.stunTimer > 0), 'a boss is parried but not stunned')
  })
  it('the Spiked Shield wounds a striker it stops and shoves it twice as far', () => {
    const p = armed('spiked')
    raise(p)
    const e = foe(4, 3)
    const state = st(p, [e])
    assert.equal(tryBlock(state, e, p), true)
    assert.equal(state.reprisals.length, 1)
    assert.equal(state.reprisals[0].damage, SHIELD_TYPES.spiked.spikes)
    assert.equal(p.lastBlock.shove, 2)
  })
  it('the Mirror Shield says so when it stops something', () => {
    const p = armed('mirror')
    raise(p)
    assert.equal(tryBlock(st(p), { px: p.px + 30, py: p.py }, p), true)
    assert.equal(p.lastBlock.mirror, true)
    const plain = armed('buckler')
    raise(plain)
    tryBlock(st(plain), { px: plain.px + 30, py: plain.py }, plain)
    assert.equal(plain.lastBlock.mirror, false)
  })
  it('a shot the Mirror Shield stops turns round and is the hero\'s own', () => {
    const p = armed('mirror')
    raise(p)
    const shooter = foe(8, 3)
    const state = st(p, [shooter], { map: room() })
    state.projectiles = [{ px: p.px + 6, py: p.py, dx: -200, dy: 0, damage: 2, friendly: false }]
    const hooks = {
      isHittable: e => e.hp > 0, hurt: (e, d) => { e.hp -= d; return e },
      damagePlayer: (d, from) => { p.lastBlock = null; const hit = damagePlayer(state, d, 'hit', from); return !hit && p.lastBlock?.mirror ? 'reflect' : hit },
    }
    stepProjectiles(state, 0.01, hooks)
    assert.equal(state.projectiles.length, 1)
    assert.equal(state.projectiles[0].friendly, true)
    assert.ok(state.projectiles[0].dx > 0)
    assert.equal(state.projectiles[0].distTraveled, 0, 'its range starts again')
    assert.equal(p.hp, 10)
    for (let i = 0; i < 200 && state.projectiles.length; i++) stepProjectiles(state, 0.01, hooks)
    assert.equal(shooter.hp, 3, 'and lands on whoever sent it')
  })
})

describe("the Ward Wand's shell", () => {
  it('takes its blows whole, then is gone', () => {
    const p = hero()
    raiseShell(p, 2)
    const state = st(p)
    assert.equal(damagePlayer(state, 5, 'hit'), false)
    assert.equal(p.hp, 10)
    p.invulnTimer = 0
    assert.equal(damagePlayer(state, 5, 'hit'), false)
    assert.equal(shellUp(p), false)
    p.invulnTimer = 0
    assert.equal(damagePlayer(state, 5, 'hit'), true)
    assert.equal(p.hp, 5)
  })
  it('lets fire and venom through: it turns blows', () => {
    const p = hero()
    raiseShell(p, 1)
    damagePlayer(st(p), 1, 'dot')
    assert.equal(p.hp, 9)
    assert.ok(shellUp(p))
  })
  it('fades with time', () => {
    const p = hero()
    raiseShell(p, 1)
    tickShell(p, SHELL.dur + 0.1)
    assert.equal(shellUp(p), false)
  })
  it('a bursting shell throws back what stands near when it breaks, and spares a boss', () => {
    const p = hero()
    raiseShell(p, 1, true)
    const near = foe(4, 3), boss = foe(3, 4, { isBoss: true }), far = foe(9, 6)
    const state = st(p, [near, boss, far])
    assert.deepEqual(shellTakes(state, p), { broke: true })
    assert.ok(near.knockback && near.stunTimer > 0)
    assert.equal(boss.knockback, undefined)
    assert.equal(far.knockback, undefined)
    assert.equal(state.shockwaves.length, 1)
  })
})

// ---------------------------------------------------------------------------------
describe('boots that change a sprint', () => {
  it('Hare-foot Boots open a sprint with a bound through whatever stands in the way', () => {
    const p = hero(['hare'], { stamina: 100 })
    const state = st(p, [foe(4, 3)], { map: room() })
    const out = tickFootwork(state, p, { sprinting: true, dt: 0.016 })
    assert.equal(p.x, 3 + LEAP.tiles)
    assert.equal(p.stamina, 100 - LEAP.cost)
    assert.ok(p.invulnTimer > 0)
    assert.deepEqual(out.leapt.to, { px: p.px, py: p.py })
    const again = tickFootwork(state, p, { sprinting: true, dt: 0.016 })
    assert.equal(again.leapt, null, 'only as the sprint begins')
  })
  it('a wall ends the bound, and with no room there is none and nothing is paid', () => {
    const p = hero(['hare'], { stamina: 100, x: 10, px: 10 * S + 16 })
    const out = tickFootwork(st(p, [], { map: room() }), p, { sprinting: true, dt: 0.016 })
    assert.equal(out.leapt, null)
    assert.equal(p.stamina, 100)
  })
  it('Ember Boots leave fire on the tile just left, when there are enemies about', () => {
    const p = hero(['ember'])
    const state = st(p, [foe(6, 3)], { map: room(), fireZones: [] })
    tickFootwork(state, p, { sprinting: true, dt: 0.016 })
    p.x = 4; p.px += S
    const out = tickFootwork(state, p, { sprinting: true, dt: 0.016 })
    assert.deepEqual(out.lit, [{ x: 3, y: 3 }])
    assert.equal(state.fireZones.length, 1)
    const quiet = st(hero(['ember']), [], { map: room(), fireZones: [] })
    tickFootwork(quiet, quiet.player, { sprinting: true, dt: 0.016 })
    quiet.player.x = 4
    assert.deepEqual(tickFootwork(quiet, quiet.player, { sprinting: true, dt: 0.016 }).lit, [])
  })
  it("Giant's Clogs stomp as a sprint of some length ends", () => {
    const p = hero(['clogs'], { stamina: 100 })
    const near = foe(4, 3), far = foe(9, 3)
    const state = st(p, [near, far], { map: room() })
    tickFootwork(state, p, { sprinting: true, dt: STOMP.after + 0.1 })
    const out = tickFootwork(state, p, { sprinting: false, dt: 0.016 })
    assert.equal(out.stomped.length, 1)
    assert.equal(near.stunTimer, STOMP.stun)
    assert.ok(!(far.stunTimer > 0))
    assert.equal(p.stamina, 100 - STOMP.cost)
    const short = hero(['clogs'], { stamina: 100 })
    const s2 = st(short, [foe(4, 3)], { map: room() })
    tickFootwork(s2, short, { sprinting: true, dt: 0.05 })
    assert.equal(tickFootwork(s2, short, { sprinting: false, dt: 0.016 }).stomped, null)
  })
})

describe("the Jackdaw's Ring", () => {
  const lying = (tx, ty, contents, over = {}) => ({ type: 'floating_item', contents, x: tx, y: ty, px: tx * S + 16, py: ty * S + 16, progress: 1, duration: 0.35, ...over })
  it('calls coins and ammunition to the hand, and leaves the rest where it lies', () => {
    const p = hero(['jackdaw'])
    const coin = lying(5, 3, { type: 'coins', count: 3 }), arrows = lying(3, 5, { type: 'ammo', ammoKind: 'arrow', count: 4 })
    const sword = lying(4, 3, { type: 'weapon', weaponType: 'sword' }), ware = lying(4, 4, { type: 'coins', count: 9 }, { price: { item: 'lumber', count: 1 } })
    const farCoin = lying(10, 3, { type: 'coins', count: 1 })
    assert.equal(tickJackdaw(st(p, [coin, arrows, sword, ware, farCoin]), p), 2)
    assert.deepEqual([coin.x, coin.y, coin.progress], [3, 3, 0])
    assert.equal(arrows.x, 3)
    assert.equal(sword.x, 4)
    assert.equal(ware.x, 4)
    assert.equal(farCoin.x, 10)
  })
  it('does nothing for anyone else', () => {
    const coin = lying(5, 3, { type: 'coins', count: 3 })
    assert.equal(tickJackdaw(st(hero(), [coin]), hero()), 0)
  })
})

// ---------------------------------------------------------------------------------
describe('bows', () => {
  const archer = (key, over = {}) => {
    const p = open(hero([], { attackMode: 'ranged', rangedCooldown: 0, stamina: 100, ...over }))
    const { type, ...payloadOf } = makeRangedContents(key)
    p.ranged = payloadOf
    p.ammo = { arrow: 10, bolt: 10, stone: 10 }
    return p
  }
  it('the Blowpipe spends breath and no quiver, poisons, and is refused to the winded', () => {
    const p = archer('blowpipe')
    const shot = tryFire(p)
    assert.equal(shot.ok, true)
    assert.equal(p.stamina, 100 - RANGED_WEAPON_TYPES.blowpipe.breath)
    assert.deepEqual(p.ammo, { arrow: 10, bolt: 10, stone: 10 })
    assert.equal(shot.onHit.afflict, 'venom')
    assert.equal(shot.shape, 'dart')
    const winded = archer('blowpipe', { stamina: 3 })
    assert.deepEqual(tryFire(winded), { ok: false, reason: 'winded' })
  })
  it('it fits no quiver on a pickup or a load either', () => {
    const item = itemFromContents(makeRangedContents('blowpipe'))
    assert.equal(item.payload.ammoKind, null)
    assert.equal(item.payload.bundle, 0)
  })
  it('the Repeating Crossbow owes two more bolts after the first, each one spent', () => {
    const p = archer('repeater')
    const first = tryFire(p)
    assert.equal(first.burst, 2)
    assert.equal(p.ammo.bolt, 9)
    assert.equal(fireBurst(p).ok, true)
    assert.equal(fireBurst(p).ok, true)
    assert.equal(p.ammo.bolt, 7)
    p.ammo.bolt = 0
    assert.equal(fireBurst(p).ok, false)
    assert.equal(fireBurst(archer('shortbow')).ok, false, 'no burst from a bow that has none')
  })
  it('the Hawk Bow seeks, the Kimmoke bounces, the Bolas root', () => {
    assert.deepEqual(tryFire(archer('hawkbow')).chain, { left: 2, range: SEEK_RANGE })
    assert.equal(tryFire(archer('ricochet')).bounce, 2)
    assert.equal(tryFire(archer('bolas')).onHit.root, RANGED_WEAPON_TYPES.bolas.root)
  })
  it('the Ring of Echoes saves every fourth arrow', () => {
    const p = archer('shortbow')
    p.gear.ranged.ring = payload('echo')
    for (let i = 0; i < 4; i++) { p.rangedCooldown = 0; assert.equal(tryFire(p).ok, true) }
    assert.equal(p.ammo.arrow, 7)
  })
})

describe('shots in flight', () => {
  const hooks = (over = {}) => ({ isHittable: e => e.hp > 0, hurt: (e, d) => { e.hp -= d; return e }, damagePlayer: () => true, detonate: () => {}, ...over })
  it('a rooting shot holds what it hits; a boss walks out of it', () => {
    const p = hero(), e = foe(5, 3), boss = foe(5, 4, { isBoss: true })
    const state = st(p, [e, boss], { map: room() })
    state.projectiles = [
      { px: e.px - 2, py: e.py, dx: 200, dy: 0, damage: 1, friendly: true, onHit: { root: 2.5 } },
      { px: boss.px - 2, py: boss.py, dx: 200, dy: 0, damage: 1, friendly: true, onHit: { root: 2.5 } },
    ]
    stepProjectiles(state, 0.01, hooks())
    assert.equal(e.rootTimer, 2.5)
    assert.ok(!(boss.rootTimer > 0))
  })
  it('a venomed dart leaves venom, and the caller hears of every landing', () => {
    const p = hero(), e = foe(5, 3)
    const state = st(p, [e], { map: room() })
    state.projectiles = [{ px: e.px - 2, py: e.py, dx: 200, dy: 0, damage: 1, friendly: true, onHit: { afflict: 'venom' } }]
    const heard = []
    stepProjectiles(state, 0.01, hooks({ landed: (proj, struck) => heard.push(struck) }))
    assert.ok(afflicted(e, 'venom'))
    assert.equal(heard.length, 1)
    assert.ok(heard[0] === e)
  })
  it('a bouncing arrow that meets a wall turns on the nearest foe, round a corner if need be', () => {
    const map = room()
    const e = foe(8, 6)
    const proj = { px: 10 * S + 30, py: 3 * S + 16, dx: 300, dy: 0, damage: 2, friendly: true, bounce: 2 }
    proj.px += proj.dx * 0.01   // one frame into the east wall
    assert.equal(bounceOff(proj, map, 0.01, [e]), true)
    assert.equal(proj.bounce, 1)
    assert.ok(proj.dx < 0 && proj.dy > 0, 'south-west, toward the foe')
    assert.ok(Math.abs(Math.hypot(proj.dx, proj.dy) - 300) < 1e-6, 'at the speed it had')
  })
  it('with nobody about it glances off as a ball would, and breaks when its bounces are spent', () => {
    const map = room()
    const p = hero()
    const state = st(p, [], { map })
    state.projectiles = [{ px: 10 * S + 28, py: 3 * S + 16, dx: 300, dy: 0, damage: 2, friendly: true, bounce: 1 }]
    for (let i = 0; i < 6; i++) stepProjectiles(state, 0.016, hooks())
    assert.equal(state.projectiles.length, 1)
    assert.ok(state.projectiles[0].dx < 0)
    assert.equal(state.projectiles[0].bounce, 0)
    for (let i = 0; i < 400 && state.projectiles.length; i++) stepProjectiles(state, 0.016, hooks())
    assert.equal(state.projectiles.length, 0, 'the west wall breaks it')
  })
})

// ---------------------------------------------------------------------------------
describe('wands', () => {
  const mage = (over = {}) => open(hero([], { attackMode: 'magic', stamina: 100, magicCooldown: 0, ...over }))
  it('every wand names a spell the table knows', () => {
    for (const [key, def] of Object.entries(WAND_TYPES)) assert.ok(SPELLS[def.spell], key)
  })
  it('the Siphon bolt carries its breath, and a tap gives back more than it cost', () => {
    const p = mage()
    const cast = tryCast(st(p, [], { map: room() }), 'siphon', 'tap')
    assert.equal(cast.ok, true)
    assert.ok(cast.projectiles[0].siphon.stamina > SPELLS.siphon.cost.tap)
    const long = tryCast(st(mage(), [], { map: room() }), 'siphon', 'over')
    assert.equal(long.projectiles[0].pierce, 2)
    assert.equal(long.projectiles[0].siphon.heal, 1)
  })
  it('the bolt of Trading Places carries the trade', () => {
    const cast = tryCast(st(mage(), [], { map: room() }), 'swap', 'over')
    assert.deepEqual(cast.projectiles[0].swap, { stun: 1.2, invuln: 0.5 })
  })
  it('Undertow drags the cone to the caster and lets go short of him', () => {
    const p = mage()
    const e = foe(6, 3), behind = foe(1, 3)
    const cast = tryCast(st(p, [e, behind], { map: room() }), 'undertow', 'tap')
    assert.equal(cast.caught, 1)
    assert.ok(e.knockback.vx < 0)
    assert.equal(behind.knockback, undefined)
  })
  it('Ward raises the shell: one blow on a tap, two when held, bursting when held long', () => {
    const tap = mage(), over = mage()
    tryCast(st(tap), 'ward', 'tap')
    assert.equal(tap.shell.hits, 1)
    tryCast(st(over), 'ward', 'over')
    assert.deepEqual([over.shell.hits, over.shell.burst], [2, true])
  })
  it('Slumber puts the cone to sleep, never a boss, and hurts nobody', () => {
    const p = mage()
    const e = foe(5, 3), boss = foe(5, 3, { isBoss: true })
    tryCast(st(p, [e, boss], { map: room() }), 'slumber', 'tap')
    assert.ok(isAsleep(e))
    assert.equal(e.hp, 5)
    assert.equal(isAsleep(boss), false)
  })
  it('the Ring of Echoes makes every fourth cast free', () => {
    const p = mage()
    p.gear.magic.ring = payload('echo')
    const state = st(p, [], { map: room() })
    let spent = 0
    for (let i = 0; i < 4; i++) { p.magicCooldown = 0; const before = p.stamina; const c = tryCast(state, 'spark', 'tap'); spent += before - p.stamina; if (i === 3) assert.equal(c.free, true) }
    assert.equal(spent, 3 * SPELLS.spark.cost.tap)
  })
  it('a hop stops at a wall and says how far it got', () => {
    const p = hero([], { x: 8, px: 8 * S + 16 })
    const out = hopTiles({ map: room() }, p, 4)
    assert.equal(out.tiles, 2)
    assert.equal(p.x, 10)
  })
  it('with no room at all the blink still sets the caster on the middle of his tile; the boots move nothing', () => {
    const off = () => hero([], { x: 10, px: 10 * S + 27, py: 3 * S + 9 })
    const blinked = off()
    assert.equal(hopTiles({ map: room() }, blinked, 4).tiles, 0)
    assert.deepEqual([blinked.px, blinked.py], [10 * S + 16, 3 * S + 16])
    const booted = off()
    hopTiles({ map: room() }, booted, 3, { settle: false })
    assert.deepEqual([booted.px, booted.py], [10 * S + 27, 3 * S + 9])
  })
})

// ---------------------------------------------------------------------------------
describe('every piece is findable and says what it does', () => {
  const pooled = pools => new Set(Object.values(pools).flat())
  it('each power, each new blade, bow and shield, and each spell has its line', () => {
    for (const [key, def] of Object.entries(WORN_TYPES)) if (def.power) assert.ok(POWER_LINES[def.power], `worn ${key}`)
    for (const key of ['spear', 'rapier', 'maul', 'whip', 'fang', 'rimeblade', 'scythe', 'leechblade',
      'blowpipe', 'ricochet', 'hawkbow', 'repeater', 'bolas', 'spiked', 'mirror', 'tower', 'targe']) assert.ok(ARMS_LINES[key], key)
    for (const def of Object.values(WAND_TYPES)) assert.ok(SPELL_LINES[def.spell], def.spell)
  })
  it('each power belongs to exactly one piece', () => {
    const powers = Object.values(WORN_TYPES).map(d => d.power).filter(Boolean)
    assert.equal(new Set(powers).size, powers.length)
  })
  it('every slot has a wardrobe: at least eight pieces to choose from', () => {
    for (const slot of WORN_SLOTS) {
      const n = Object.values(WORN_TYPES).filter(d => d.slot === slot).length
      assert.ok(n >= 8, `${slot}: ${n}`)
    }
    assert.ok(Object.keys(RANGED_WEAPON_TYPES).length >= 10)
    assert.ok(Object.keys(WAND_TYPES).length >= 10)
    assert.ok(Object.keys(SHIELD_TYPES).length >= 6)
    assert.ok(Object.values(WEAPON_TYPES).filter(d => !d.tale).length >= 12)
  })
  it('everything that rolls in a chest exists, and has a price', () => {
    const tables = [
      ['weapon', MELEE_POOLS, WEAPON_TYPES], ['ranged', RANGED_POOLS, RANGED_WEAPON_TYPES], ['wand', WAND_POOLS, WAND_TYPES],
      ['shield', SHIELD_POOLS, SHIELD_TYPES], ['armor', ARMOR_POOLS, WORN_TYPES], ['head', HEAD_POOLS, WORN_TYPES],
      ['boots', BOOTS_POOLS, WORN_TYPES], ['ring', RING_POOLS, WORN_TYPES],
    ]
    for (const [kind, pools, table] of tables) for (const key of pooled(pools)) {
      assert.ok(table[key], `${kind} ${key} is in a pool and in no table`)
      assert.ok(VALUES[kind][key] > 0, `${kind} ${key} has no price`)
    }
  })
  it('every new piece rolls in some chest', () => {
    const everywhere = new Set([MELEE_POOLS, RANGED_POOLS, WAND_POOLS, SHIELD_POOLS, ARMOR_POOLS, HEAD_POOLS, BOOTS_POOLS, RING_POOLS].flatMap(p => [...pooled(p)]))
    const unrolled = ['elk', 'hatchet', 'pick', 'maunonmiekka', 'ukonvasara', 'flute', 'lalli_axe', 'tervajousi']   // the world's own, never a chest's
    for (const table of [WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, WORN_TYPES])
      for (const key of Object.keys(table)) if (!unrolled.includes(key)) assert.ok(everywhere.has(key), key)
  })
  it('a piece picked up is the table row, whatever the contents claimed', () => {
    const item = itemFromContents({ type: 'ring', gearType: 'glass', power: 'breath', armor: 9 })
    assert.equal(item.payload.power, 'glass')
    assert.equal(item.payload.armor, 0)
    assert.equal(itemFromContents(makeShieldContents('tower')).payload.arc, SHIELD_TYPES.tower.arc)
    assert.equal(itemFromContents(makeWandContents('sleepwand')).payload.spell, 'slumber')
  })
  it('the armoury cheats hand out a rack each', () => {
    assert.equal(parseArmsCheat('xxblades'), 'blades')
    assert.equal(parseArmsCheat('bows'), 'bows')
    assert.equal(parseArmsCheat('wand'), null)
    assert.equal(armsCheatContents('wands').length, Object.keys(WAND_TYPES).length)
    assert.ok(armsCheatContents('blades').every(c => c.type === 'weapon' || c.type === 'shield'))
    assert.ok(!armsCheatContents('blades').some(c => WEAPON_TYPES[c.weaponType]?.tale))
  })
})
