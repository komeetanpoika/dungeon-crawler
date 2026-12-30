// Helpers spare all but the party's foes (systems/party-aim.js helperSpares):
// a member the player does not drive passes its blade, its shots, its cone,
// its fire, its thorns and its lightning through anyone who is not the
// party's foe (a villager, the watch, a peaceful tribe member, a story
// creature), and it fells, mines, plays the flute, forges and draws the
// city's notice not at all. The driven member's attacks are as they were.
// game.js's half (the hooks it hands the shared modules) is read as text at
// the end, as test/party-wiring.test.js does.
//
// Heroes and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeParty, joinMember, handTo, withHero, memberOf, withMaker } from '../renderer/systems/party.js'
import { helperSpares } from '../renderer/systems/party-aim.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { heroFight } from '../renderer/systems/hero-step.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { stepProjectiles } from '../renderer/systems/projectiles.js'
import { castCone, GUST_TIERS } from '../renderer/systems/magic.js'
import { applyBurst, makeFireZone, updateFireZones, FIRE_TICK_INTERVAL, BURST_DAMAGE, FIRE_TICK_DAMAGE } from '../renderer/systems/fire.js'
import { makeBrambleZone, tickZones } from '../renderer/systems/zones.js'
import { tickLightning, LIGHTNING } from '../renderer/systems/spells/lightning.js'
import { isHittable } from '../renderer/systems/factions.js'
import { registerMonsters, makeMonsterFromDef } from '../renderer/systems/monsters.js'
import { resolveCharge, CHARGE } from '../renderer/systems/melee.js'
import { HAMMER } from '../renderer/systems/hammer.js'
import { SHOCK_DAMAGE } from '../renderer/systems/shockwave.js'
import { QUAKE } from '../renderer/systems/arms.js'
import { TUNE_SECONDS } from '../renderer/systems/tune.js'
import { makeMonster, weaponContents, makeRangedContents, TILE } from '../renderer/systems/entities.js'
import { ANVIL_TILE } from '../renderer/wilds/city/sampo-end.js'
import { VIPUNEN } from '../renderer/wilds/city/sampo.js'
import { makeWorld } from '../renderer/wilds/world.js'
import { buildBuilding } from '../renderer/interior/buildings/index.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'

// The elk and a witch of the marsh coven, from their own defs, on a rig that
// draws nothing and with no hooks of their own: a blow that reached them
// would take their hp as a plain monster's.
const defOf = name => JSON.parse(readFileSync(new URL(`../renderer/data/monsters/${name}.json`, import.meta.url), 'utf8'))
const NO_RIG = { RIG_ID: 'none', PARAM_SCHEMA: [], drawMonster: () => {} }
await registerMonsters(['hirvi', 'noita', 'vuorenkuningas'].map(defOf),{ loadRig: async () => NO_RIG, loadHooks: async () => ({}), warn: () => {} })

const S = 32
const centre = t => t * S + S / 2
const at = (e, x, y) => Object.assign(e, { x, y, px: centre(x), py: centre(y) })
const floor = n => Array.from({ length: n }, () => Array.from({ length: n }, () => ({ tile: TILE.FLOOR })))

// Who stands about: the party's foes (a wolf, a plain monster) and those it
// is not to touch (a villager, a watchman of the city, a witch of a tribe at
// peace, the elk of the tale, a creature of a village tale).
const villager = (x, y) => at({ type: 'npc', species: 'villager', hp: 3, maxHp: 3 }, x, y)
const watchman = (x, y, over = {}) => at({ type: 'npc', species: 'watchman', cityKey: 7, hp: 5, maxHp: 5, ...over }, x, y)
const witch = (x, y) => at({ ...makeMonsterFromDef('noita', x, y), peaceful: true }, x, y)
const elk = (x, y) => at(makeMonsterFromDef('hirvi', x, y), x, y)
const taleBeast = (x, y) => at({ type: 'monster', taleKey: 'tale:1,2', hp: 5, maxHp: 5, inCombat: false }, x, y)
const wolf = (x, y) => at({ type: 'npc', species: 'wolf', hostile: true, hp: 3, maxHp: 3, opened: true }, x, y) // opened: helpers fight only what the party is already fighting
const monster = (x, y, hp = 10) => at({ ...makeMonster(x, y, 'strong'), hp, maxHp: hp, opened: true }, x, y) // opened: helpers fight only what the party is already fighting
// the one of `list` that is `what` (a type, or an npc's species)
const one = (list, what) => list.find(e => e.species === what || (e.type === what && !e.species))
const nameOf = e => e.species ?? e.type

// The Warrior, the Archer and the Mage, all three on cell (2, 2) facing
// south; `lead` is the one driven. The other two are helpers.
function party(lead = 'melee', map = floor(8)) {
  const warrior = mkHero(), state = mkState(warrior)
  state.map = map
  state.party = makeParty(warrior)
  const archer = joinMember(state, 'ranged'), mage = joinMember(state, 'magic')
  if (lead !== 'melee') handTo(state, lead)
  state.sfx.cues.length = 0
  return { state, warrior, archer, mage }
}
// game.js's heroHooks as spies, with each npc struck named
const spies = () => {
  const s = heroHookSpies(), struck = []
  s.hooks.npcStruck = e => { s.calls.push('npcStruck'); struck.push(nameOf(e)) }
  return { ...s, struck }
}
const cues = state => state.sfx.cues.map(c => c.name)
// a sword in the Warrior's hand, ready to swing
const armWarrior = (warrior, weaponType = 'sword') => {
  warrior.weapon = weaponContents(weaponType)
  Object.assign(warrior, { meleeCooldown: 0, attackTimer: 0, stamina: 100 })
}
// one swing of whatever the Warrior holds, as the member it is (under the lens when a helper)
const swing = (state, warrior, hooks, mods = resolveCharge(warrior.weapon.weaponType, 0)) =>
  withHero(state, warrior, () => heroSwing(state, warrior, mods, null, hooks))

test('helperSpares: a helper spares all but the party\'s foe; the driven member and a body in no party spare nothing', () => {
  const { state, warrior, archer } = party('melee')
  const bystanders = [villager(2, 3), watchman(2, 3), witch(2, 3), elk(2, 3), taleBeast(2, 3)]
  for (const e of bystanders) {
    assert.equal(helperSpares(state, archer, e), true, `the Archer, a helper, spares the ${nameOf(e)}`)
    assert.equal(helperSpares(state, warrior, e), false, `the driven Warrior spares no ${nameOf(e)}`)
  }
  for (const e of [wolf(2, 3), monster(2, 3)]) assert.equal(helperSpares(state, archer, e), false, `a helper spares no ${nameOf(e)}`)
  const solo = mkHero(), alone = mkState(solo)
  for (const e of bystanders) assert.equal(helperSpares(alone, solo, e), false, `a lone hero spares no ${nameOf(e)}`)
})

// The user's answer after playtest 2 (2026-12-03): "spare unnoticed bosses".
// A boss (a lair's, the dragon, a tribe's chief) that has not noticed the
// party and is in no fight with it is spared by a helper, so no stray shot or
// blast of a helper's wakes it; once it is after the party, it is fair game.
// An ordinary foe that has not noticed the party is not spared.
const lairBoss = (x, y, over = {}) => at({ ...makeMonster(x, y, 'strong'), hp: 30, maxHp: 30, isBoss: true, opened: true, ...over }, x, y) // opened: helpers fight only what the party is already fighting
const dragon = (x, y, over = {}) => at({ type: 'dragon_boss', hp: 60, maxHp: 60, inCombat: false, opened: true, ...over }, x, y) // opened: helpers fight only what the party is already fighting
const trollKing = (x, y) => at({ ...makeMonsterFromDef('vuorenkuningas', x, y), opened: true }, x, y) // opened: helpers fight only what the party is already fighting

test('helperSpares: a helper spares a boss that has not noticed the party, and only a boss', () => {
  const { state, warrior, archer } = party('melee')
  const asleep = [lairBoss(2, 3), lairBoss(2, 3, { ai: { mode: 'patrol' } }), dragon(2, 3), trollKing(2, 3)]
  for (const e of asleep) {
    assert.equal(helperSpares(state, archer, e), true, `a helper spares the unnoticed ${nameOf(e)}`)
    assert.equal(helperSpares(state, warrior, e), false, `the driven Warrior spares no ${nameOf(e)}`)
  }
  const king = trollKing(2, 3)
  king.ai = { ...king.ai, mode: 'chase' }
  const awake = [lairBoss(2, 3, { inCombat: true }), lairBoss(2, 3, { ai: { mode: 'chase' } }),
    lairBoss(2, 3, { ai: { mode: 'hunt', lastSeen: { x: 2, y: 2 } } }), dragon(2, 3, { inCombat: true }), king]
  for (const e of awake) assert.equal(helperSpares(state, archer, e), false, `a helper spares no ${nameOf(e)} that is after the party`)
  assert.equal(helperSpares(state, archer, monster(2, 3)), false, 'an ordinary foe that has not noticed the party is not spared')
  const solo = mkHero(), alone = mkState(solo)
  assert.equal(helperSpares(alone, solo, lairBoss(2, 3)), false, 'a lone hero spares no boss')
})

test('a helper\'s swing passes through an unnoticed boss and hits the wolf beside it; a boss after the party it hits', () => {
  for (const inCombat of [false, true]) {
    const { state, warrior } = party('ranged')
    armWarrior(warrior)
    const boss = lairBoss(2, 3, { inCombat })
    state.entities = [boss, wolf(3, 3)]
    const { hooks } = spies()
    swing(state, warrior, hooks)
    const bossNow = state.entities.find(e => e.isBoss)
    assert.equal(one(state.entities, 'wolf').hp, 3 - weaponContents('sword').damage, 'the wolf is struck')
    if (inCombat) assert.equal(bossNow.hp, 30 - weaponContents('sword').damage, 'the boss after the party is struck')
    else {
      assert.ok(bossNow === boss && boss.hp === 30 && !boss.inCombat, 'the unnoticed boss is untouched and still unaware')
      assert.ok(!('struckBy' in boss), 'and not named')
    }
  }
})

test('a helper\'s swing passes through a villager, a watchman, a peaceful tribe member and the elk, and hits the wolf beside them', () => {
  // the Archer is driven, so the Warrior with his sword is a helper
  const { state, warrior } = party('ranged')
  armWarrior(warrior)
  const spared = [villager(2, 3), watchman(2, 3), witch(2, 3), elk(2, 3)]
  const hp = spared.map(e => e.hp)
  state.entities = [...spared, wolf(3, 3)]
  const { hooks, struck } = spies()
  swing(state, warrior, hooks)
  spared.forEach((e, i) => {
    const now = state.entities.find(x => nameOf(x) === nameOf(e))
    assert.ok(now === e, `the ${nameOf(e)} is not struck as a copy`)
    assert.equal(e.hp, hp[i], `the ${nameOf(e)} keeps its hp`)
    assert.ok(!('struckBy' in e) && !e.knockback, `the ${nameOf(e)} is neither named nor shoved`)
  })
  assert.deepEqual(struck, ['wolf'], 'only the wolf is struck')
  assert.equal(one(state.entities, 'wolf').hp, 3 - weaponContents('sword').damage)
  assert.equal(one(state.entities, 'wolf').struckBy, 'melee')
  assert.deepEqual(state.hitEffects, [{ x: 3, y: 3 }], 'one flash, on the wolf')
  assert.ok(!state.tribeWrath?.noidat, 'the coven is not angered')
  assert.equal(state.feedback.banner, null, 'no banner')
})

test('the driven member\'s swing still hits the villager', () => {
  const { state, warrior } = party('melee')
  armWarrior(warrior)
  state.entities = [villager(2, 3), watchman(2, 3), witch(2, 3), elk(2, 3)]
  const elkHp = one(state.entities, 'hirvi').hp
  const { hooks, struck } = spies()
  swing(state, warrior, hooks)
  assert.equal(one(state.entities, 'villager').hp, 3 - weaponContents('sword').damage)
  assert.equal(one(state.entities, 'watchman').hp, 5 - weaponContents('sword').damage)
  assert.ok(one(state.entities, 'hirvi').hp < elkHp, 'and the elk')
  assert.ok(struck.includes('villager') && struck.includes('watchman'))
  assert.ok(state.tribeWrath?.noidat > 0, 'a blow on the peaceful witch is her tribe\'s quarrel, as ever')
})

test('a helper\'s shot flies through a villager and hits the foe behind', () => {
  const DT = 1 / 16
  // hit: what each shot hurt, by name
  const hooksFor = (state, hit) => ({
    isHittable,
    hurt: (e, damage) => { hit.push(nameOf(e)); e.hp -= damage; return e },
    detonate: () => {},
    cull: entities => entities,
    as: (p, fn) => withMaker(state, p.by, fn),
    // game.js: the member whose key the shot carries
    spares: (p, e) => helperSpares(state, memberOf(state, p.by), e),
  })
  const fly = (state, hooks, frames) => { for (let i = 0; i < frames && state.projectiles.length; i++) stepProjectiles(state, DT, hooks) }
  for (const [by, want] of [['ranged', ['monster']], ['melee', ['villager']], [undefined, ['villager']]]) {
    // the Warrior is driven; the Archer is a helper
    const { state } = party('melee')
    state.entities = [villager(2, 3), monster(2, 5)]
    state.projectiles = [{ px: 80, py: 90, dx: 0, dy: 160, damage: 1, friendly: true, via: 'shot', ...(by && { by }) }]
    const hit = []
    fly(state, hooksFor(state, hit), 12)
    assert.deepEqual(hit, want, `a shot by ${by ?? 'nobody'}`)
    if (by === 'ranged') assert.equal(one(state.entities, 'villager').hp, 3, 'the villager is untouched')
  }
  // a chaining shot of a helper seeks the next foe past the elk beside the first
  for (const [by, toward] of [['ranged', 'the monster below'], ['melee', 'the elk beside']]) {
    const { state } = party('melee')
    state.entities = [monster(2, 4), elk(3, 4), monster(2, 7)]
    state.projectiles = [{ px: 80, py: 130, dx: 0, dy: 160, damage: 1, friendly: true, via: 'shot', chain: { left: 1, range: 200 }, by }]
    const hit = []
    stepProjectiles(state, DT, hooksFor(state, hit))
    assert.deepEqual(hit, ['monster'])
    const p = state.projectiles[0]
    if (by === 'ranged') assert.ok(p.dx === 0 && p.dy > 0, `the helper's spark goes for ${toward}`)
    else assert.ok(p.dx > 0, `the driven member's spark goes for ${toward}`)
  }
  // a banked arrow of a helper turns on the foe, not on the elk nearer the wall
  for (const [by, toward] of [['ranged', 'the monster'], ['melee', 'the elk']]) {
    const map = floor(8)
    for (let x = 0; x < 8; x++) map[0][x] = { tile: TILE.WALL }
    const { state } = party('melee', map)
    state.entities = [elk(4, 2), monster(2, 6)]
    state.projectiles = [{ px: 80, py: 40, dx: 0, dy: -160, damage: 1, friendly: true, via: 'shot', bounce: 1, by }]
    stepProjectiles(state, DT, hooksFor(state, []))
    const p = state.projectiles[0]
    assert.ok(p?.bounced, 'it banked')
    if (by === 'ranged') assert.ok(Math.abs(p.dx) < 1e-9 && p.dy > 0, `the helper's arrow turns on ${toward}`)
    else assert.ok(p.dx > 0, `the driven member's arrow turns on ${toward}`)
  }
})

test('a helper\'s cone spares the villager; its fire burns the foe and not the villager', () => {
  // the cone: the Mage, a helper, gusts south at a villager and a monster
  {
    const { state, mage } = party('melee')
    const v = villager(2, 3), m = monster(1, 3)
    state.entities = [v, m]
    const { caught } = withHero(state, mage, () => castCone(state, GUST_TIERS.tap, mage))
    assert.equal(caught, 1, 'only the monster is caught')
    assert.equal(m.stunTimer, GUST_TIERS.tap.stun)
    assert.ok(m.knockback, 'the monster is shoved')
    assert.equal(v.stunTimer ?? 0, 0, 'the villager is not stunned')
    assert.ok(!v.knockback, 'nor shoved')
  }
  // the driven Mage's gust still shoves the villager
  {
    const { state, mage } = party('magic')
    const v = villager(2, 3)
    state.entities = [v]
    assert.equal(castCone(state, GUST_TIERS.tap, mage).caught, 1)
    assert.ok(v.knockback)
  }
  // the burst, under the lens as its maker (game.js detonateFireball)
  const here = [{ x: 2, y: 3 }]
  for (const [lead, villagerBurns] of [['melee', false], ['magic', true]]) {
    const { state, mage } = party(lead)
    const v = Object.assign(villager(2, 3), { hp: 6, maxHp: 6 }), w = watchman(2, 3, { hp: 6, maxHp: 6 }), m = monster(2, 3)
    state.entities = [v, w, m]
    const burst = withHero(state, mage, () => applyBurst(state.entities, state.player, here, { spares: e => helperSpares(state, state.player, e) }))
    assert.equal(one(burst.entities, 'monster').hp, 10 - BURST_DAMAGE, `${lead} driven: the monster burns`)
    if (villagerBurns) {
      assert.equal(one(burst.entities, 'villager').hp, 6 - BURST_DAMAGE, 'the driven Mage\'s burst burns the villager, as ever')
      assert.equal(one(burst.entities, 'watchman').hp, 6 - BURST_DAMAGE, 'and the watchman')
    } else {
      assert.ok(burst.entities.includes(v) && v.hp === 6, 'the helper\'s burst leaves the villager as it was')
      assert.ok(burst.entities.includes(w) && w.hp === 6, 'and the watchman')
    }
  }
  // the lingering flames: a zone the helper lit spares the villager; one the driver lit does not
  const burnsWho = state => z => memberOf(state, z.by)
  const spares = state => (z, e) => helperSpares(state, memberOf(state, z.by), e)
  for (const [by, villagerBurns] of [['magic', false], [undefined, true]]) {
    const { state } = party('melee')
    const v = villager(2, 3), m = monster(2, 3)
    const fz = updateFireZones([makeFireZone(here, by)], [v, m], burnsWho(state), FIRE_TICK_INTERVAL, { spares: spares(state) })
    assert.equal(one(fz.entities, 'monster').hp, 10 - FIRE_TICK_DAMAGE, `a zone lit by ${by ?? 'the driver'} burns the monster`)
    if (villagerBurns) assert.equal(one(fz.entities, 'villager').hp, 3 - FIRE_TICK_DAMAGE)
    else assert.ok(fz.entities.includes(v) && v.hp === 3, 'the helper\'s flames leave the villager as it was')
  }
})

test('a helper\'s thorns and lightning catch the foe and pass over the watch and a tale\'s creature, and land as their maker', () => {
  // an angry watchman (a spell's target, but the city's affair) and a tale's creature beside a monster
  const scene = () => {
    const { state, warrior, mage } = party('melee', floor(10))
    const w = watchman(2, 5, { hostile: true }), t = taleBeast(3, 5), m = monster(2, 5)
    state.entities = [w, t, m]
    const seen = []
    const hooks = {
      hurt: (e, damage) => { seen.push({ name: nameOf(e), who: state.player }); e.hp -= damage },
      spares: (rec, e) => helperSpares(state, memberOf(state, rec.by), e),
      as: (rec, fn) => withMaker(state, rec.by, fn),
    }
    return { state, warrior, mage, w, t, m, seen, hooks }
  }
  // the Mage's bramble patch round (2, 5)
  {
    const { state, warrior, mage, w, t, m, seen, hooks } = scene()
    state.zones = [{ ...makeBrambleZone(state.map, 2, 5, 1, 5, 2, 1), by: 'magic' }]
    tickZones(state, 1, hooks)
    assert.deepEqual(seen.map(s => s.name), ['monster'], 'only the monster bleeds')
    assert.ok(seen[0].who === mage, 'the thorns\' hit runs as the Mage')
    assert.ok(state.player === warrior, 'the driver is put back')
    assert.ok(m.rootTimer > 0, 'the monster is rooted')
    assert.ok(!(w.rootTimer > 0) && !(t.rootTimer > 0), 'the watchman and the tale\'s creature walk free')
  }
  // the driver's own patch catches them all, as ever
  {
    const { state, warrior, seen, hooks } = scene()
    state.zones = [makeBrambleZone(state.map, 2, 5, 1, 5, 2, 1)]
    tickZones(state, 1, hooks)
    assert.equal(seen.length, 3)
    for (const s of seen) assert.ok(s.who === warrior)
  }
  // the Mage's mark on (2, 5)
  {
    const { state, warrior, mage, w, t, seen, hooks } = scene()
    state.lightning = [{ x: 2, y: 5, t: 0, delay: LIGHTNING.delay, struck: false, by: 'magic' }]
    tickLightning(state, 1, hooks)
    assert.deepEqual(seen.map(s => s.name), ['monster'], 'only the monster is struck')
    assert.ok(seen[0].who === mage, 'the sky\'s hit runs as the Mage')
    assert.ok(state.player === warrior)
    assert.ok(!(w.stunTimer > 0) && !(t.stunTimer > 0), 'the watchman and the tale\'s creature are not stunned')
  }
  // without the hooks (PvP): every target, as state.player
  {
    const { state, warrior, seen, hooks } = scene()
    state.lightning = [{ x: 2, y: 5, t: 0, delay: LIGHTNING.delay, struck: false, by: 'magic' }]
    tickLightning(state, 1, { hurt: hooks.hurt })
    assert.equal(seen.length, 3)
    for (const s of seen) assert.ok(s.who === warrior)
  }
})

test('a helper\'s Maunonmiekka splash, its Maul\'s quake and its hammer\'s clap and chain pass over the spared too', () => {
  // the quake: round the Warrior, the elk behind him and an angry watchman beside him, a monster on his other side
  for (const [lead, quaked] of [['ranged', false], ['melee', true]]) {
    const { state, warrior } = party(lead)
    armWarrior(warrior, 'maul')
    const e = elk(2, 1), w = watchman(1, 2, { hostile: true }), m = monster(3, 2)
    state.entities = [e, w, m]
    swing(state, warrior, spies().hooks, resolveCharge('maul', CHARGE.maul.over))
    assert.equal(m.stunTimer, QUAKE.stun, `${lead} driven: the monster is quaked`)
    for (const x of [e, w]) {
      if (quaked) assert.equal(x.stunTimer, QUAKE.stun, `the driven member's quake stuns the ${nameOf(x)}, as ever`)
      else assert.ok(!(x.stunTimer > 0) && !x.knockback, `the helper's quake leaves the ${nameOf(x)} be`)
    }
  }
  // the splash: from the struck monster onto the villager behind it, out of the blade's reach
  for (const [lead, splashed] of [['ranged', false], ['melee', true]]) {
    const { state, warrior } = party(lead)
    armWarrior(warrior, 'maunonmiekka')
    state.entities = [monster(2, 3, 20), Object.assign(villager(2, 5), { hp: 6, maxHp: 6 })]
    swing(state, warrior, spies().hooks)
    assert.ok(one(state.entities, 'monster').hp < 20, 'the monster is struck')
    assert.equal(one(state.entities, 'villager').hp, splashed ? 6 - SHOCK_DAMAGE : 6, `${lead} driven`)
  }
  // the overcharged hammer: the chain runs from the monster to the hero, past the elk beside it, and the clap leaves the elk be
  const { state, warrior } = party('ranged')
  armWarrior(warrior, 'ukonvasara')
  const m = monster(2, 3), e = elk(1, 3)
  state.entities = [m, e]
  const { hooks } = spies()
  const hurt = []
  hooks.hurtEntity = (x, damage) => { hurt.push(nameOf(x)) }
  swing(state, warrior, hooks, resolveCharge('ukonvasara', CHARGE.ukonvasara.over))
  assert.deepEqual(hurt, ['monster'], 'the chain passes the elk over')
  assert.equal(state.arcs.length, 2, 'monster, then the hero')
  assert.ok(m.knockback && m.slowMul === HAMMER.clap.slow.mul, 'the clap shoves and slows the monster')
  assert.ok(!e.knockback && e.slowMul === undefined, 'and leaves the elk be')
})

test('a helper\'s swing beside a tree with the belt\'s axe fells nothing, and plays no tune with the flute', () => {
  const { state, warrior } = party('ranged')
  const tree = state.map[3][2]
  Object.assign(tree, { tile: TILE.WALL, overlay: 'ow_deadtree_1' })
  armWarrior(warrior)
  warrior.belt = weaponContents('axe')
  const { calls, hooks } = spies()
  swing(state, warrior, hooks)
  // nor with an axe or a pick in his own hand
  for (const own of ['axe', 'pick']) { armWarrior(warrior, own); swing(state, warrior, hooks) }
  assert.equal(tree.overlay, 'ow_deadtree_1', 'the tree stands')
  assert.equal(tree.chopHp, undefined, 'not a notch in it')
  assert.ok(!calls.includes('persistIfSurface'))
  assert.ok(!cues(state).some(c => c === 'chop' || c === 'tree-fall'))
  // the driven Warrior fells it with the belt's axe, as ever
  handTo(state, 'melee')
  armWarrior(warrior)
  swing(state, warrior, hooks)
  assert.equal(tree.tile, TILE.FLOOR, 'felled')
  assert.ok(calls.includes('persistIfSurface'))
  // the flute in a helper's hand does nothing at all
  handTo(state, 'ranged')
  armWarrior(warrior, 'flute')
  swing(state, warrior, hooks)
  assert.equal(state.tune, undefined, 'no tune')
  assert.equal(warrior.meleeCooldown, 0)
  // and in the driven member's it plays
  handTo(state, 'melee')
  swing(state, warrior, hooks)
  assert.equal(state.tune.t, TUNE_SECONDS)
})

test('a helper\'s swing by the lit anvil counts no blow, and draws no notice in the city', () => {
  // the giant's belly, the forge lit, the Warrior beside the anvil
  {
    const world = makeWorld(null, { seed: 7 })
    for (const f of ['heard', 'mark', 'smith', 'gift', 'won_sea', 'won_mountain', 'won_marsh', 'sea', 'mountain', 'marsh', 'three', 'jaw', 'crack']) world.sampo.flags[f] = true
    const built = buildBuilding('church', { seed: 3, people: [] })
    const belly = built.floors.find(f => f.id === 'belly')
    const { state, warrior } = party('ranged', belly.map)
    state.cave = { building: { floors: new Map(built.floors.map(f => [f.id, f])), at: 'belly' } }
    state.wilds = {}
    let anvil = null
    belly.map.forEach((row, y) => row.forEach((c, x) => { if (c?.overlay === ANVIL_TILE) anvil = { x, y } }))
    assert.ok(anvil, 'the anvil')
    state.entities = [{ type: 'campfire', x: anvil.x - 2, y: anvil.y, eternal: true }]
    at(warrior, anvil.x, anvil.y + 1)
    armWarrior(warrior)
    const { hooks } = spies()
    hooks.wildsWorld = () => world
    swing(state, warrior, hooks)
    assert.equal(state.cave.blows, undefined, 'a helper\'s blow is no blow on the anvil')
    assert.equal(state.feedback.banner, null)
    // the driven Warrior's is, as ever
    handTo(state, 'melee')
    armWarrior(warrior)
    swing(state, warrior, hooks)
    assert.equal(state.cave.blows, 1)
    assert.equal(state.feedback.banner?.text, VIPUNEN[0])
  }
  // in the city: a helper's swing and a helper's shot make nobody flinch
  const city = (lead) => {
    const { state, warrior, archer } = party(lead)
    state.cityRun = {}
    const { hooks } = spies()
    hooks.wildsWorld = () => ({ origin: { wx: 0, wy: 0 } })
    return { state, warrior, archer, hooks }
  }
  const still = { vx: 0, vy: 0, walkedFrom: { px: 80, py: 80 }, bound: false, frog: false, blocking: false, wasGrabbed: false }
  const shoot = (state, archer, hooks) => {
    archer.ranged = makeRangedContents('shortbow')
    archer.ammo.arrow = 5
    Object.assign(archer, { rangedCooldown: 0, attackTimer: 0 })
    withHero(state, archer, () => heroFight(state, archer, { ...neutralInput(), attack: true }, 1 / 8, hooks, still))
  }
  {
    const { state, warrior, hooks } = city('ranged')
    armWarrior(warrior)
    swing(state, warrior, hooks)
    assert.equal(state.cityRun.swingAt, undefined, 'the helper\'s swing')
  }
  {
    const { state, archer, hooks } = city('melee')
    shoot(state, archer, hooks)
    assert.equal(state.projectiles.length, 1, 'the arrow flew')
    assert.equal(state.cityRun.swingAt, undefined, 'the helper\'s shot')
  }
  {
    const { state, warrior, hooks } = city('melee')
    armWarrior(warrior)
    swing(state, warrior, hooks)
    assert.deepEqual(state.cityRun.swingAt, { X: 2, Y: 2 }, 'the driven member\'s swing, as ever')
  }
  {
    const { state, archer, hooks } = city('ranged')
    shoot(state, archer, hooks)
    assert.deepEqual(state.cityRun.swingAt, { X: 2, Y: 2 }, 'the driven member\'s shot, as ever')
  }
})

// ---- game.js's half, read as text ----

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const fn = name => {
  const at = SRC.indexOf(`function ${name}(`)
  assert.ok(at >= 0, `function ${name} is in game.js`)
  return SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
}

test('game.js hands every shared hit path the maker\'s spare, and the thorns and the sky land as their maker', () => {
  assert.match(SRC, /\nconst sparedBy = \(made, e\) => helperSpares\(state, memberOf\(state, made\.by\), e\)\n/)
  assert.match(SRC, /\nconst asMaker = \(made, fn\) => withMaker\(state, made\.by, fn\)\n/)
  assert.ok(SRC.indexOf('const sparedBy = ') < SRC.indexOf('const projectileHooks = {'), 'defined before the hooks that use them')
  const at = SRC.indexOf('const projectileHooks = {')
  const hooks = SRC.slice(at, SRC.indexOf('\n}', at))
  assert.match(hooks, /\n\s*as: asMaker,/)
  assert.match(hooks, /\n\s*spares: sparedBy,/)
  // the burst runs under the lens, so its maker is state.player
  assert.ok(fn('detonateFireball').includes('applyBurst(state.entities, state.player, tiles, { hurt: hurtEntity, spares: e => helperSpares(state, state.player, e), opens: isDriven(state, state.player) })'))
  const update = fn('update')
  assert.ok(update.includes('updateFireZones(state.fireZones, state.entities, z => z.hostile ? partyBodies(state) : memberOf(state, z.by), delta, { hurt: hurtEntity, spares: sparedBy, as: asMaker, opens: z => !z.hostile && isDriven(state, memberOf(state, z.by)) })'))
  assert.ok(update.includes('tickZones(state, delta, { hurt: (e, dmg) => hurtEntity(e, dmg, { via: \'spell\' }), spares: sparedBy, as: asMaker })'))
  assert.ok(update.includes('tickLightning(state, delta, { hurt: hurtEntity, spares: sparedBy, as: asMaker })'))
})

test('a helper\'s cast draws no notice in the city: showCast notes it only for the driven member', () => {
  assert.ok(fn('showCast').includes('if (isDriven(state, player)) noteCitySwing(state, townWorld())'))
})
