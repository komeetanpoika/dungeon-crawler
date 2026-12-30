// The hero's step (systems/hero-step.js): the frame's presses, the walk and
// the fight, run from an input record (systems/hero-input.js) on whichever
// hero it is handed, with game.js's own bindings passed in as hooks (spies here).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heroMove, heroPresses, heroFight, PROJECTILE_SPEED } from '../renderer/systems/hero-step.js'
import { makeParty, joinMember, switchLead, handTo, withHero } from '../renderer/systems/party.js'
import { neutralInput, keyboardRelease, brainRelease } from '../renderer/systems/hero-input.js'
import { PARTY } from '../renderer/data/party.js'
import { TILE, makeShieldContents, weaponContents, makeRangedContents, makeWornContents, makeMonster } from '../renderer/systems/entities.js'
import { PLAYER_SPEED, PLAYER_HALF, TILE_SIZE } from '../renderer/systems/movement.js'
import { sprintProfile, GUST_COSTS } from '../renderer/systems/stamina.js'
import { grabPlayer } from '../renderer/systems/player-bind.js'
import { getAttack, resolveCharge, shouldAutoRelease, CHARGE } from '../renderer/systems/melee.js'
import { noAmmoMessage, DRAW_CHARGE, BURST_GAP } from '../renderer/systems/ranged.js'
import { GUST_CHARGE } from '../renderer/systems/magic.js'
import { gearWearing } from './helpers/garb.js'
// a 5×5 room of floor; the hero stands in the middle of its middle cell;
// game.js's heroHooks as spies, each call noted by name
import { mkHero, mkState, heroHookSpies as spies, mkDecoyState, heroFields, changedFields } from './helpers/hero-state.js'

const DT = 1 / 8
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

test('a step east walks the hero it is handed, and state.player stays where it was', () => {
  const hero = mkHero()
  const { state, decoy } = mkDecoyState(hero)
  const before = heroFields(decoy)
  heroMove(state, hero, record({ move: { x: 1, y: 0 }, facing: 'east' }), DT, spies().hooks)
  assert.equal(hero.px, 80 + PLAYER_SPEED * DT)
  assert.equal(hero.py, 80)
  assert.equal(hero.facing, 'east')
  assert.ok(state.player === decoy)
  assert.deepEqual(changedFields(decoy, before), [])
})

// the `speed` cheat (systems/cheats.js): game.js says how many strides a frame takes
test('with the speed cheat on, a frame walks as many strides as it says', () => {
  const hero = mkHero()
  heroMove(mkState(hero), hero, record({ move: { x: 1, y: 0 }, facing: 'east' }), DT, { ...spies().hooks, strides: () => 3 })
  assert.equal(hero.px, 80 + 3 * PLAYER_SPEED * DT)
  assert.equal(hero.py, 80)
})

test('the speed cheat never carries a sprinting hero through a wall one tile thick', () => {
  const hero = mkHero()
  const state = mkState(hero)
  for (const row of state.map) row[3] = { tile: TILE.WALL }
  const stride = PLAYER_SPEED * sprintProfile(hero.attackMode).speedMul * DT
  assert.ok(80 + 3 * stride - PLAYER_HALF > 4 * TILE_SIZE, 'three strides taken in one leap would land beyond it')
  heroMove(state, hero, record({ move: { x: 1, y: 0 }, facing: 'east', sprint: true }), DT, { ...spies().hooks, strides: () => 3 })
  assert.ok(hero.px + PLAYER_HALF <= 3 * TILE_SIZE, `he stands at ${hero.px}`)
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

test('heroPresses: Shift on a lone hero only says so, and keeps the charge and the class', () => {
  const c = { kind: null, t: 0.3 }
  const hero = mkHero({ attackMode: 'ranged', charging: c })
  const state = mkState(hero)
  const { calls, hooks } = spies()
  heroPresses(state, hero, record({ swap: true }), hooks)
  assert.equal(state.feedback.bubble.text, 'I walk alone.')
  assert.equal(state.feedback.bubble.kind, 'thought')
  assert.equal(hero.attackMode, 'ranged')
  assert.ok(hero.charging === c)
  assert.deepEqual(calls, [])
})

test('heroPresses: a bound hero gets no Shift bubble', () => {
  const hero = mkHero()
  const state = mkState(hero)
  holdHero(state, hero)
  heroPresses(state, hero, record({ swap: true }), spies().hooks)
  assert.equal(state.feedback.bubble?.text, undefined)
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
  heroPresses(state, hero, record({ offPress: 1 }), bound.hooks)
  assert.deepEqual(bound.calls, [])
  // and with free hands the same press reaches the hook, once
  const free = mkHero()
  const open = spies()
  heroPresses(mkState(free), free, record({ offPress: 1 }), open.hooks)
  assert.deepEqual(open.calls, ['useOffhand'])
})

test('heroPresses: two Q presses in one frame are two uses, and none without hands', () => {
  // (a frame in the Wilds can last 0.3 s while pieces generate; each keydown used the off hand once)
  const free = mkHero()
  const open = spies()
  heroPresses(mkState(free), free, record({ offPress: 2 }), open.hooks)
  assert.deepEqual(open.calls, ['useOffhand', 'useOffhand'])
  const held = mkHero()
  const state = mkState(held)
  holdHero(state, held)
  const bound = spies()
  heroPresses(state, held, record({ offPress: 2 }), bound.hooks)
  assert.deepEqual(bound.calls, [])
})

// The fight (heroFight): the clocks, then the melee, magic and ranged dispatch.
// What heroMove handed back, for a hero standing free: not bound, not a frog.
const still = (over = {}) => ({ vx: 0, vy: 0, walkedFrom: { px: 80, py: 80 }, bound: false, frog: false, blocking: false, wasGrabbed: false, ...over })
// a hero as a run sets him up (game.js startNewRun): the three clocks at 0
const fighter = (over = {}) => mkHero({ meleeCooldown: 0, rangedCooldown: 0, attackTimer: 0, ...over })
const armed = (wt, over = {}) => fighter({ weapon: weaponContents(wt), ...over })
const archer = (wt, over = {}) => fighter({ gear: gearWearing('ranger'), attackMode: 'ranged', ranged: makeRangedContents(wt), ammo: { arrow: 10, bolt: 10, stone: 10 }, ...over })
const mage = (over = {}) => fighter({ gear: gearWearing('robe'), attackMode: 'magic', ...over })
const HOLD = record({ attack: true })
const LET_GO = record()
const cues = state => state.sfx.cues.map(c => c.name)

test('a tap with a light blade swings once per cooldown', () => {
  const hero = armed('sword')
  const state = mkState(hero)
  const { hooks } = spies()
  const dt = 1 / 64, cooldown = getAttack('sword').cooldown
  const swings = []
  for (let f = 0; f < 64; f++) {
    const before = hero.meleeCooldown
    heroFight(state, hero, HOLD, dt, hooks, still())
    if (hero.meleeCooldown > before) swings.push(f)
  }
  // the press swings at once; each next swing waits for the first frame by
  // which a whole cooldown has run down
  assert.equal(swings[0], 0)
  for (let i = 1; i < swings.length; i++) {
    const gap = swings[i] - swings[i - 1]
    assert.ok(gap * dt >= cooldown && (gap - 1) * dt < cooldown, `a swing ${gap} frames after the last`)
  }
  assert.equal(swings.length, 3, 'a second held is three swings of a 0.4 s cooldown')
})

test('an unarmed Warrior is told so', () => {
  const hero = fighter({ charging: { t: 0.2 }, nextHand: 'off' })
  const state = mkState(hero)
  const { calls, thoughts, hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.deepEqual(thoughts, [['melee', 'Unarmed — you need a weapon.']])
  assert.deepEqual(calls, ['throttledThink'])
  assert.equal(hero.charging, null)
  assert.equal(hero.nextHand, 'main')
  assert.equal(hero.attackTimer, 0, 'no swing')
})

test('a charge weapon winds while held and swings on release', () => {
  const hero = armed('longsword')
  const state = mkState(hero)
  const { hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())   // the press begins the wind-up
  assert.equal(hero.charging?.t, 0)
  for (let f = 0; f < 3; f++) heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(hero.charging.t, 3 * DT)
  assert.equal(hero.meleeCooldown, 0, 'no swing while it winds')
  heroFight(state, hero, LET_GO, DT, hooks, still())
  assert.equal(hero.charging, null)
  assert.ok(hero.meleeCooldown > 0)
  // 3 * DT is short of the full swing: the release swings a tap
  assert.equal(hero.meleeCooldown, getAttack('longsword').cooldown * resolveCharge('longsword', 3 * DT).cooldownMul)
  assert.equal(hero.attackStyle, getAttack('longsword').style)
  // every release asks for Space to be let go, and game.js lets it go
  // straight after the fight (keyboardRelease), so the frame ends with none asked
  assert.equal(hero.needRelease, true)
  keyboardRelease({ ' ': false }, hero)
  assert.ok(!hero.needRelease)
})

test('an overlong hold lets go by itself and asks for a release', () => {
  const hero = armed('longsword')
  const state = mkState(hero)
  const { hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  let winds = 0
  while (hero.charging && winds < 100) {
    const held = hero.charging.t
    heroFight(state, hero, HOLD, DT, hooks, still())
    if (hero.charging) winds++
    else assert.ok(shouldAutoRelease('longsword', held), `let go at ${held} s, before the hold was overlong`)
  }
  assert.equal(hero.charging, null, 'the swing let go with Space still down')
  assert.ok(winds * DT > CHARGE.longsword.over, 'held past the overcharge')
  assert.ok(hero.meleeCooldown > 0, 'and swung')
  assert.equal(hero.attackReachMul, resolveCharge('longsword', CHARGE.longsword.over).reachMul, 'an overcharged swing')
  assert.equal(hero.needRelease, true)
})

test('needRelease silences the attack', () => {
  for (const wt of ['longsword', 'sword']) {
    const hero = armed(wt, { needRelease: true })
    heroFight(mkState(hero), hero, HOLD, DT, spies().hooks, still())
    assert.ok(!hero.charging, `${wt}: no wind-up begun`)
    assert.equal(hero.meleeCooldown, 0, `${wt}: no swing`)
    assert.equal(hero.attackTimer, 0, `${wt}: no swing`)
  }
  const bowman = archer('shortbow', { needRelease: true })
  const state = mkState(bowman)
  heroFight(state, bowman, HOLD, DT, spies().hooks, still())
  assert.equal(state.projectiles.length, 0, 'no shot')
})

test('a bow looses a friendly shot and spends an arrow', () => {
  const hero = archer('shortbow')
  const state = mkState(hero)
  const { calls, hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(state.projectiles.length, 1)
  const p = state.projectiles[0]
  assert.equal(p.friendly, true)
  assert.equal(p.via, 'shot')
  assert.equal(p.px, 80)
  assert.equal(p.py, 80)
  // facing south
  assert.equal(p.dx, 0)
  assert.equal(p.dy, PROJECTILE_SPEED)
  assert.equal(p.damage, makeRangedContents('shortbow').damage)
  assert.equal(hero.ammo.arrow, 9)
  assert.equal(hero.rangedCooldown, makeRangedContents('shortbow').cooldown)
  assert.deepEqual(cues(state), ['ranged-shot'])
  assert.deepEqual(calls, [])
})

test('a bow shot leaves the hero it is handed, from his arrows, and state.player is untouched', () => {
  const hero = archer('shortbow')
  const { state, decoy } = mkDecoyState(hero)
  const before = heroFields(decoy)
  heroFight(state, hero, HOLD, DT, spies().hooks, still())
  assert.equal(state.projectiles.length, 1)
  // from where the hero stands, the way he faces (the decoy faces north from 48, 48)
  assert.equal(state.projectiles[0].px, 80)
  assert.equal(state.projectiles[0].py, 80)
  assert.equal(state.projectiles[0].dy, PROJECTILE_SPEED)
  assert.equal(hero.ammo.arrow, 9)
  assert.equal(hero.rangedCooldown, makeRangedContents('shortbow').cooldown)
  assert.ok(state.player === decoy)
  assert.deepEqual(changedFields(decoy, before), [])
})

test('an empty quiver says what is missing', () => {
  const hero = archer('shortbow', { ammo: { arrow: 0, bolt: 0, stone: 0 } })
  const state = mkState(hero)
  const { thoughts, hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.deepEqual(thoughts, [['fire', noAmmoMessage('arrow'), 1.5]])
  assert.equal(state.projectiles.length, 0)
})

test('the longbow draws while held and looses on release', () => {
  const hero = archer('longbow')
  const state = mkState(hero)
  const { hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(hero.charging?.kind, 'draw')
  for (let f = 0; f < 4; f++) heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(hero.charging.kind, 'draw')
  assert.ok(hero.charging.t >= DRAW_CHARGE.full && hero.charging.t < DRAW_CHARGE.over, 'drawn to the full tier')
  assert.equal(state.projectiles.length, 0, 'nothing loosed while it draws')
  heroFight(state, hero, LET_GO, DT, hooks, still())
  assert.equal(hero.charging, null)
  assert.equal(state.projectiles.length, 1)
  assert.equal(state.projectiles[0].pierce, 1, 'a full draw pierces')
  assert.equal(hero.ammo.arrow, 9)
  assert.equal(hero.needRelease, true)
})

test('a repeating crossbow\'s trigger looses its burst on the beat', () => {
  const hero = archer('repeater')
  const state = mkState(hero)
  const { hooks } = spies()
  const burst = makeRangedContents('repeater').burst
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(state.projectiles.length, 1)
  assert.equal(hero.burstShots.left, burst - 1)
  // DT is longer than the beat, so each frame after looses the next bolt
  assert.ok(DT > BURST_GAP)
  for (let f = 1; f < burst; f++) heroFight(state, hero, LET_GO, DT, hooks, still())
  assert.equal(state.projectiles.length, burst)
  assert.equal(hero.burstShots, null)
  assert.equal(hero.ammo.bolt, 10 - burst)
})

for (const [why, movedOver] of [['a bind', { bound: true }], ['a frog', { frog: true }]]) {
  test(`${why} drops the rest of a burst`, () => {
    // a bolt owed now (its beat already up): only the cancel keeps it from leaving
    const hero = archer('repeater', { burstShots: { left: 2, t: 0 } })
    const state = mkState(hero)
    heroFight(state, hero, LET_GO, DT, spies().hooks, still(movedOver))
    assert.equal(hero.burstShots, null)
    assert.equal(state.projectiles.length, 0, 'no bolt loosed')
    // and a free hero owed the same looses it
    const free = archer('repeater', { burstShots: { left: 2, t: 0 } })
    const open = mkState(free)
    heroFight(open, free, LET_GO, DT, spies().hooks, still())
    assert.equal(open.projectiles.length, 1)
  })
}

test('a spell is held, then cast on release, and asks for a release', () => {
  const hero = mage()
  const state = mkState(hero)
  const { calls, casts, hooks } = spies()
  heroFight(state, hero, HOLD, DT, hooks, still())
  assert.equal(hero.charging?.kind, 'spell')
  for (let f = 0; f < 4; f++) heroFight(state, hero, HOLD, DT, hooks, still())
  assert.ok(hero.charging.t >= GUST_CHARGE.full && hero.charging.t < GUST_CHARGE.over, 'held to the full tier')
  assert.deepEqual(calls, [], 'nothing cast while it is held')
  heroFight(state, hero, LET_GO, DT, hooks, still())
  assert.deepEqual(calls, ['showCast'])
  assert.equal(casts[0].ok, true)
  assert.equal(casts[0].spell.id, 'gust', 'an empty wand hand casts the gust')
  assert.equal(casts[0].tier, 'full')
  assert.equal(hero.stamina, 100 - GUST_COSTS.full)
  assert.ok(hero.magicCooldown > 0)
  assert.equal(hero.charging, null)
  assert.equal(hero.needRelease, true)
})

test('a raised shield, a bind and a frog all silence the attack', () => {
  const silenced = [
    ['a raised shield', { blocking: true }, {}],
    ['a bind', {}, { bound: true }],
    ['a frog', {}, { frog: true }],
  ]
  for (const [why, heroOver, movedOver] of silenced) {
    for (const wt of ['sword', 'longsword']) {
      const hero = armed(wt, heroOver)
      heroFight(mkState(hero), hero, HOLD, DT, spies().hooks, still(movedOver))
      assert.equal(hero.meleeCooldown, 0, `${why}, ${wt}: no swing`)
      assert.ok(!hero.charging, `${why}, ${wt}: no wind-up`)
    }
    const bowman = archer('shortbow', heroOver)
    const state = mkState(bowman)
    heroFight(state, bowman, HOLD, DT, spies().hooks, still(movedOver))
    assert.equal(state.projectiles.length, 0, `${why}: no shot`)
  }
})

test('cooldowns run down by dt', () => {
  const clocks = ['meleeCooldown', 'rangedCooldown', 'magicCooldown', 'offCooldown', 'invulnTimer', 'attackTimer', 'staminaRefusedT']
  const hero = fighter(Object.fromEntries(clocks.map(k => [k, 1])))
  heroFight(mkState(hero), hero, LET_GO, DT, spies().hooks, still())
  for (const k of clocks) assert.equal(hero[k], 1 - DT, k)
  // and stop at 0; the ones a fresh hero lacks count from 0
  const fresh = fighter({ meleeCooldown: DT / 2, rangedCooldown: DT / 2, attackTimer: DT / 2 })
  delete fresh.magicCooldown
  heroFight(mkState(fresh), fresh, LET_GO, DT, spies().hooks, still())
  for (const k of clocks) assert.equal(fresh[k], 0, k)
})

test('Shift in a party hands control on; alone in a party, the Warrior walks alone', () => {
  const hero = mkHero({ attackMode: 'melee' })
  const state = mkState(hero)
  state.party = makeParty(hero)
  heroPresses(state, hero, record({ swap: true }), spies().hooks)
  assert.equal(state.feedback.bubble.text, 'I walk alone.')
  const archer = joinMember(state, 'ranged')
  state.feedback.bubble = null
  heroPresses(state, hero, record({ swap: true }), spies().hooks)
  assert.ok(state.player === archer)
  assert.equal(state.feedback.bubble, null)
  const bound = mkHero({ attackMode: 'melee' })
  const s2 = mkState(bound); s2.party = makeParty(bound); joinMember(s2, 'ranged')
  holdHero(s2, bound)
  heroPresses(s2, bound, record({ swap: true }), spies().hooks)
  assert.ok(s2.player === bound)
})

// ---- the party: what a sprint does is the driven member's alone ----
const wornPiece = key => { const { type, ...p } = makeWornContents(key); return p }
// a party of the Warrior (driven) and the Archer, both on the middle cell;
// a piece is dressed on a member's own class (as worn-powers.test.js does)
const pair = () => {
  const lead = mkHero({ attackMode: 'melee' })
  const state = mkState(lead); state.party = makeParty(lead)
  return { lead, archer: joinMember(state, 'ranged'), state }
}
const SPRINT_EAST = record({ move: { x: 1, y: 0 }, facing: 'east', sprint: true })

test('the sprint\'s gear verbs are the driven member\'s alone', () => {
  // the Horned Helm: a follower sprinting into a foe rams nothing; the one driven stuns it
  const rammed = driven => {
    const { lead, archer, state } = pair()
    const hero = driven ? lead : archer
    hero.gear[hero.attackMode].head = wornPiece('horned')
    const foe = { ...makeMonster(2, 2, 'medium'), px: hero.px + 4, py: hero.py }
    state.entities.push(foe)
    heroMove(state, hero, SPRINT_EAST, 1 / 60, spies().hooks)
    return { foe, hero }
  }
  const off = rammed(false)
  assert.ok(!off.foe.stunTimer, 'a follower\'s helm rams nothing')
  assert.equal(off.hero.sprinting, true, 'the follower still sprints')
  assert.ok(rammed(true).foe.stunTimer > 0, 'the driven member\'s helm rams')
  // the Hare-foot Boots: a follower starting a sprint does not bound; the one driven does
  const bound = driven => {
    const { lead, archer, state } = pair()
    const hero = driven ? lead : archer
    hero.gear[hero.attackMode].boots = wornPiece('hare')
    heroMove(state, hero, SPRINT_EAST, 1 / 60, spies().hooks)
    return state
  }
  assert.ok(!bound(false).blinkTrail, 'a follower\'s boots do not bound')
  assert.ok(bound(true).blinkTrail, 'the driven member\'s boots bound')
})

test('a step no longer runs the rams\' cooldowns down (update() does, once a frame)', () => {
  const { lead, archer, state } = pair()
  const foe = { ...makeMonster(0, 0, 'medium'), px: 16, py: 16, ramT: 0.5 }
  state.entities.push(foe)
  heroMove(state, archer, record(), 0.1, spies().hooks)
  heroMove(state, lead, record(), 0.1, spies().hooks)
  assert.equal(foe.ramT, 0.5)
})

test('a sprint cut short by the switch does not stomp from the one left behind', () => {
  // the Giant's Clogs stomp when a sprint of half a second or more ends
  const stomps = switching => {
    const { lead, state } = pair()
    lead.gear.melee.boots = wornPiece('clogs')
    for (let i = 0; i < 40; i++) heroMove(state, lead, SPRINT_EAST, 1 / 60, spies().hooks)
    if (switching) switchLead(state)
    heroMove(state, lead, record(), 1 / 60, spies().hooks)
    return state.shockwaves.length
  }
  assert.equal(stomps(false), 1, 'the driven member\'s sprint ends in a stomp')
  assert.equal(stomps(true), 0, 'switched away mid-sprint, he stomps nothing as a follower')
})

// ---- the party: the helpers' free shot, and their release ----
test('a helper with an empty quiver looses the free shot; the driven member is told he is out', () => {
  const { archer, state } = pair()                      // the Warrior driven, the Archer a helper
  archer.ranged = makeRangedContents('shortbow')
  archer.ammo = { arrow: 0, bolt: 0, stone: 0 }
  Object.assign(archer, { rangedCooldown: 0, meleeCooldown: 0, attackTimer: 0, facing: 'east' })
  const helper = spies()
  withHero(state, archer, () => heroFight(state, archer, HOLD, DT, helper.hooks, still()))
  assert.equal(state.projectiles.length, 1)
  const p = state.projectiles[0]
  assert.equal(p.damage, PARTY.freeShot.damage); assert.equal(p.damage, 1)
  assert.equal(p.dx, 200); assert.equal(p.dy, 0)
  assert.equal(PARTY.freeShot.speed, 200)
  assert.equal(p.shape, 'stone'); assert.equal(p.color, PARTY.freeShot.color)
  assert.equal(p.friendly, true); assert.equal(p.by, 'ranged')
  assert.equal(archer.rangedCooldown, PARTY.freeShot.cooldown, 'the free shot\'s own cooldown')
  assert.deepEqual(helper.thoughts, [], 'a helper is not told he is out')
  // held on, the next free shot waits for its cooldown
  withHero(state, archer, () => heroFight(state, archer, HOLD, DT, helper.hooks, still()))
  assert.equal(state.projectiles.length, 1)
  // no bow at all: the same free shot
  state.projectiles.length = 0
  archer.ranged = null; archer.rangedCooldown = 0
  withHero(state, archer, () => heroFight(state, archer, HOLD, DT, helper.hooks, still()))
  assert.equal(state.projectiles.length, 1)
  assert.equal(state.projectiles[0].damage, 1)
  // the Archer driven: no shot, and the thought that the quiver is empty
  state.projectiles.length = 0
  archer.ranged = makeRangedContents('shortbow'); archer.rangedCooldown = 0
  handTo(state, 'ranged')
  const driven = spies()
  heroFight(state, archer, HOLD, DT, driven.hooks, still())
  assert.equal(state.projectiles.length, 0)
  assert.deepEqual(driven.thoughts, [['fire', noAmmoMessage('arrow'), 1.5]])
  // and an arrow still flies at PROJECTILE_SPEED
  archer.ammo.arrow = 1
  heroFight(state, archer, HOLD, DT, driven.hooks, still())
  assert.equal(state.projectiles[0].dx, PROJECTILE_SPEED)
})

test('brainRelease lets a helper attack again', () => {
  const hero = armed('longsword', { needRelease: true })
  const state = mkState(hero)
  brainRelease(hero, HOLD)
  assert.equal(hero.needRelease, true, 'the attack still held: still asked to let go')
  heroFight(state, hero, HOLD, DT, spies().hooks, still())
  assert.ok(!hero.charging, 'no wind-up while it is asked to let go')
  brainRelease(hero, LET_GO)
  assert.equal(hero.needRelease, false)
  heroFight(state, hero, HOLD, DT, spies().hooks, still())
  assert.equal(hero.charging?.t, 0, 'pressed again, it winds up')
})
