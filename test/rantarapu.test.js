// The shore crab (renderer/systems/monsters/rantarapu.js) on open sand, stepped by the game's own loop over its foes
// (helpers/game-parts.js), with a party of three whose steps are the game's too: how it lies in wait, how its claws
// warn before they close, whom they hold and what opens them.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import * as hooks from '../renderer/systems/monsters/rantarapu.js'
import { gameParts } from './helpers/game-parts.js'
import { defOf } from './helpers/desert-bench.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'
import { registerMonsters, makeMonsterFromDef, getMonsterDef, tuningOf } from '../renderer/systems/monsters.js'
import { heroMove } from '../renderer/systems/hero-step.js'
import { makeParty, joinMember, switchLead } from '../renderer/systems/party.js'
import { crown, eligible } from '../renderer/systems/champion.js'
import { applyRoot, applyFreeze } from '../renderer/systems/status.js'
import { putToSleep } from '../renderer/systems/afflict.js'
import { noticed } from '../renderer/systems/brain.js'
import { inFight } from '../renderer/systems/party-faint.js'
import { awake } from '../renderer/systems/party-aim.js'
import { PARTY } from '../renderer/data/party.js'
import { foodDrop } from '../renderer/systems/drops.js'
import { TILE, makeShieldContents } from '../renderer/systems/entities.js'

const S = 32, DT = 1 / 60, STILL = { move: { x: 0, y: 0 } }, { hooks: heroHooks } = heroHookSpies()
const world = { state: null, runMode: 'pocket', bench: null, wildsWorld: null, pocketRun: null, npcDirty: false, noteHeroKill() {} }
let G, T
before(async () => {
  await registerMonsters([defOf('rantarapu')], { warn: m => { throw new Error(m) } })
  G = await gameParts(['hurtEntity'], world, { foesFrame: ['delta, player', '  // Enemy AI — iterate a snapshot', '  // Advance fountain animation timers'] })
  T = tuningOf('rantarapu')
})

const put = (b, x, y) => Object.assign(b, { px: x * S + S / 2, py: y * S + S / 2, x: Math.floor(x + 0.5), y: Math.floor(y + 0.5) })
const FAR = [36, 36]
// A crab at (10, 10) on sand and the Warrior alone, or all three; everybody but him is far away till a test sets them down.
function scene({ hero = FAR, all = false, bed = 'wet', skin } = {}) {
  const lead = put(mkHero(), ...hero), state = world.state = Object.assign(mkState(lead), { arcs: [], rng: () => 0.5 })
  state.map = Array.from({ length: 40 }, () => Array.from({ length: 40 }, () => ({ tile: TILE.FLOOR, ...(bed && { bed }), ...(skin && { skin }), visible: true })))
  state.party = makeParty(lead)
  if (all) for (const k of ['ranged', 'magic']) put(joinMember(state, k), ...FAR)
  return { state, lead, crab: place(state, 10, 10) }
}
const place = (state, x, y) => { const e = put(makeMonsterFromDef('rantarapu', x, y), x, y); state.entities.push(e); return e }
const bodies = state => Object.values(state.party.members)
// Seconds of the game: everybody's walk (`moves`: which way each goes, by class), then every foe's step.
function run(state, seconds, { moves = {}, each } = {}) {
  for (let n = Math.round(seconds / DT); n > 0; n--) {
    for (const [k, b] of Object.entries(state.party.members)) {
      b.invulnTimer = Math.max(0, (b.invulnTimer ?? 0) - DT)
      heroMove(state, b, { ...STILL, ...(moves[k] && { move: moves[k] }) }, DT, heroHooks)
    }
    G.foesFrame(DT, state.player)
    each?.()
  }
}
const until = (state, is, most = 10, how = {}) => { for (let t = 0; t < most; t += DT) { if (is()) return t; run(state, DT, how) } throw new Error(`not in ${most} s`) }
const held = e => e.grabState === 'grabbing', cues = state => state.sfx.cues.map(c => c.name)
// One that is out, its claws about to close on the Warrior a tile beside it, or closed on him.
function out(opts) { const s = scene({ hero: [14, 10], ...opts }); until(s.state, () => s.crab.claws?.state === 'out'); return s }
function up(opts) { const s = out(opts); put(s.lead, 11, 10); until(s.state, () => s.crab.claws.state === 'up'); return s }
function holding(opts) { const s = up(opts); until(s.state, () => held(s.crab)); return s }

describe('in wait', () => {
  it('lies buried and still until somebody is within 5 tiles, and is out 0.6 s later', () => {
    const { state, lead, crab } = scene({ hero: [15.2, 10] })
    run(state, 10)
    assert.deepEqual([crab.claws.state, crab.sink, crab.px, crab.py], ['buried', 1, 336, 336])
    put(lead, 14.9, 10)
    run(state, DT)
    assert.equal(crab.claws.state, 'digging')
    run(state, 0.3)
    assert.ok(crab.sink > 0.3 && crab.sink < 0.7, `${crab.sink}`)
    run(state, 0.4)
    assert.deepEqual([crab.claws.state, crab.sink], ['out', 0])
  })

  it('is woken by whoever of the party comes, not by the driven one alone', () => {
    const { state, crab } = scene({ all: true })
    put(state.party.members.magic, 14, 10)
    run(state, 1)
    assert.equal(crab.claws.state, 'out')
  })

  it('comes slowly: from 5 tiles there is time for two arrows', () => {
    const { state, lead, crab } = scene({ hero: [14.9, 10] })
    const t = until(state, () => crab.claws?.state === 'up')
    assert.ok(t > 2.6 && t < 5, `${t.toFixed(1)} s`)
    assert.equal(lead.hp, lead.maxHp)
  })

  it('digs in again where it stands when nobody has been near for 4 s', () => {
    const { state, lead, crab } = out()
    put(lead, ...FAR)
    run(state, 3.5)
    assert.equal(crab.claws.state, 'out')
    run(state, 1.5)
    assert.deepEqual([crab.claws.state, crab.sink], ['buried', 1])
    const { px } = crab
    run(state, 3)
    assert.equal(crab.px, px)
  })

  // (walked, not set down elsewhere: it keeps the last tile it saw somebody on)
  it('and is in no fight any more then: one of them who has fainted gets up again', () => {
    for (const [x, y] of [[1, 0], [0, 1], [0.7, 0.7]]) {
      const { state, lead, crab } = out({ all: true }), away = () => Math.hypot(lead.px - crab.px, lead.py - crab.py) / S
      put(lead, 10 + x * 2, 10 + y * 2)
      until(state, () => Math.hypot(lead.x - 10, lead.y - 10) >= 19, 10, { moves: { melee: { x, y } } })
      until(state, () => crab.claws.state === 'buried', 20)
      assert.ok(away() < PARTY.fightReach, `${away()} tiles off`)
      assert.ok(!noticed(crab) && !awake(crab) && !inFight(state), `${crab.ai.mode} after ${x},${y}`)
      put(lead, crab.x + 3, crab.y)
      until(state, () => crab.claws.state === 'out')
      until(state, () => held(crab))   // and is as it was when somebody comes
    }
  })

  it('digs in sand alone: on rock it stays out, and on ground of no kind it may', () => {
    for (const [bed, state] of [['rock', 'out'], ['grass', 'out'], ['dry', 'buried'], ['wet', 'buried'], ['shoal', 'buried'], [null, 'buried']]) {
      const s = scene({ bed })
      run(s.state, 6)
      assert.equal(s.crab.claws.state, state, `${bed}`)
    }
    // (the game's own grass has no ground of the strand's; bare ground of any other map will do)
    for (const [skin, state] of [['ow_grass_1', 'out'], ['ow_sand_0', 'buried']]) {
      const s = scene({ bed: null, skin })
      run(s.state, 6)
      assert.equal(s.crab.claws.state, state, skin)
    }
  })

  it('a blow finds it in the sand, and has it out', () => {
    const { state, crab } = scene()
    run(state, 1)
    G.hurtEntity(crab, 1, { via: 'spell' })
    assert.equal(crab.hp, 3)
    run(state, 0.7)
    assert.equal(crab.claws.state, 'out')
  })
})

describe('its claws', () => {
  it('stand up for half a second, clicking, while it does not move, before they close', () => {
    const { state, lead, crab } = up(), { px, py } = crab
    assert.ok(cues(state).includes('crab-click') && !cues(state).includes('crab-snap'))
    run(state, 0.45)
    assert.deepEqual([crab.claws.state, crab.px, crab.py, lead.hp], ['up', px, py, lead.maxHp])
    assert.ok(crab.channels.claws > 0.8 && crab.channels.claws < 1, `${crab.channels.claws}`)
    run(state, 0.1)
    assert.ok(held(crab) && cues(state).includes('crab-snap'))
  })

  it('close on the tile they were raised at: whoever has left it goes free, and it is stuck for a second', () => {
    const { state, lead, crab } = up()
    until(state, () => crab.claws.state !== 'up', 1, { moves: { melee: { x: 0, y: 1 } } })
    assert.deepEqual([crab.claws.state, held(crab), lead.hp], ['stuck', false, lead.maxHp])
    const { px, py } = crab
    put(lead, 11, 10)
    run(state, 0.9)
    assert.deepEqual([crab.claws.state, crab.px, crab.py, lead.hp], ['stuck', px, py, lead.maxHp])
    run(state, 0.2)
    assert.equal(crab.claws.state, 'out')
  })

  it('hold: 1 at once, he cannot walk, 1 more after 1.2 s, and then they open', () => {
    const { state, lead, crab } = holding(), { px } = lead, east = { moves: { melee: { x: 1, y: 0 } } }
    assert.equal(lead.hp, lead.maxHp - 1)
    run(state, 1.1, east)
    assert.deepEqual([held(crab), lead.hp, lead.px], [true, lead.maxHp - 1, px])
    run(state, 0.2, east)
    assert.deepEqual([held(crab), lead.hp], [false, lead.maxHp - 2])
    run(state, 0.2, east)
    assert.ok(lead.px > px + 10, 'he walks')
  })

  it('wait 3 s before they rise again', () => {
    const { state, lead, crab } = holding()
    until(state, () => !held(crab))
    const t = until(state, () => { put(lead, crab.px / S + 0.5, crab.py / S - 0.5); return crab.claws.state === 'up' })
    assert.ok(t > 2.9 && t < 3.3, `${t.toFixed(2)} s`)
  })

  it('do nothing else: whoever stands beside it between two snaps is not hurt', () => {
    const { state, lead, crab } = holding()
    until(state, () => !held(crab))
    const { hp } = lead
    run(state, 2.5, { each: () => put(lead, crab.px / S, crab.py / S - 0.5) })
    assert.equal(lead.hp, hp)
  })

  it('are stopped by a raised shield', () => {
    const { state, lead, crab } = up()
    const { type, ...buckler } = makeShieldContents('buckler')
    lead.gear.melee.off = { kind: 'shield', ...buckler }
    lead.facing = 'west'
    for (let t = 0; t < 0.6; t += DT) { lead.blocking = true; G.foesFrame(DT, state.player) }
    assert.deepEqual([crab.claws.state, held(crab), lead.hp], ['stuck', false, lead.maxHp])
  })

  it('miss one who cannot be hurt just then', () => {
    const { state, lead, crab } = up()
    lead.invulnTimer = 0.8
    until(state, () => crab.claws.state !== 'up')
    assert.deepEqual([crab.claws.state, lead.hp], ['stuck', lead.maxHp])
  })
})

describe('what opens them', () => {
  const free = ({ state, lead, crab }, why) => {
    const { hp, px } = lead
    run(state, 0.3, { moves: { melee: { x: 1, y: 0 } } })
    assert.ok(!held(crab) && lead.px > px + 10, `${why}: he walks`)
    put(lead, ...FAR)
    run(state, 5)
    assert.equal(lead.hp, hp, `${why}: and is hurt no more`)
    assert.ok(!held(crab), why)
  }

  it('any blow at it, whoever strikes', () => {
    for (const meta of [{ via: 'melee' }, { via: 'shot', friendly: true, by: 'ranged' }, { via: 'dot' }]) {
      const s = holding()
      G.hurtEntity(s.crab, 1, meta)
      free(s, meta.via)
    }
  })

  it('a stun, a root, frost and sleep, and they do not close again when it is over', () => {
    for (const [why, does] of Object.entries({ stun: e => { e.stunTimer = 1 }, root: e => applyRoot(e, 1), frost: e => applyFreeze(e, 1), sleep: e => putToSleep(e, 2) })) {
      const s = holding()
      does(s.crab)
      free(s, why)
    }
  })

  it('and one of these while they are up: they do not close at all', () => {
    for (const does of [e => { e.stunTimer = 0.2 }, e => applyRoot(e, 0.2)]) {
      const { state, lead, crab } = up()
      does(crab)
      run(state, 0.7)
      assert.deepEqual([held(crab), lead.hp], [false, lead.maxHp])
    }
  })

  it('its death', () => {
    const s = holding()
    G.hurtEntity(s.crab, 9, { via: 'melee' })
    assert.ok(cues(s.state).includes('crab-crack'))
    free(s, 'death')
  })

  it('whoever it holds being set elsewhere', () => {
    const s = holding()
    put(s.lead, 20, 10)
    free(s, 'carried off')
  })

  it('whoever it holds fainting: it takes nobody else instead', () => {
    const s = scene({ all: true }), { archer, state, crab } = { ...s, archer: s.state.party.members.ranged }
    put(archer, 14, 10); until(state, () => crab.claws?.state === 'out')
    put(archer, 11, 10); until(state, () => held(crab))
    put(s.lead, 10, 11)
    archer.hp = 0; archer.fainted = true
    run(state, 1)
    assert.deepEqual([held(crab), s.lead.hp, s.lead.grabbed], [false, s.lead.maxHp, false])
  })
})

describe('in a party', () => {
  it('whoever is held is not switched from, and a switch to him holds him still', () => {
    const { state, lead } = holding({ all: true })
    assert.equal(switchLead(state), false)
    assert.ok(state.player === lead)
    const s = scene({ all: true }), { ranged } = s.state.party.members
    put(ranged, 14, 10); until(s.state, () => s.crab.claws?.state === 'out')
    put(ranged, 11, 10); until(s.state, () => held(s.crab))
    assert.equal(switchLead(s.state), true)
    assert.ok(s.state.player === ranged)
    const { px, hp } = ranged
    run(s.state, 0.5, { moves: { ranged: { x: 1, y: 0 } } })
    assert.deepEqual([held(s.crab), ranged.px, ranged.hp], [true, px, hp])
  })

  it('no two of them hold the same person at a time', () => {
    const { state, lead, crab } = scene({ hero: [12, 11], all: true }), three = [crab, place(state, 14, 10), place(state, 12, 13)]
    let most = 0
    run(state, 20, { each: () => {
      lead.hp = lead.maxHp
      const now = three.filter(held).length
      most = Math.max(most, now)
    } })
    assert.equal(most, 1)
  })

  it('two people beside two of them may both be held', () => {
    const { state, crab } = scene({ hero: [9, 10], all: true }), two = [crab, place(state, 14, 10)]
    put(state.party.members.ranged, 15, 10)
    let both = 0
    run(state, 6, { each: () => { for (const b of bodies(state)) b.hp = b.maxHp; both = Math.max(both, two.filter(held).length) } })
    assert.equal(both, 2)
  })
})

describe('the great one, and what is left of one', () => {
  it('may be great: 16 health, and 2 and 2', () => {
    assert.ok(eligible({ kind: 'rantarapu' }))
    const s = scene({ hero: [14, 10] })
    crown(s.crab, { kind: 'rantarapu', champion: true }, 3)
    assert.deepEqual([s.crab.hp, s.crab.maxHp], [16, 16])
    until(s.state, () => s.crab.claws?.state === 'out')
    put(s.lead, 11, 10); until(s.state, () => held(s.crab))
    assert.equal(s.lead.hp, s.lead.maxHp - 2)
    until(s.state, () => !held(s.crab))
    assert.equal(s.lead.hp, s.lead.maxHp - 4)
  })

  it('leaves a herring one time in four, once', () => {
    const def = getMonsterDef('rantarapu'), dead = () => ({ type: 'rantarapu', hp: 0, x: 4, y: 5 })
    assert.deepEqual(foodDrop(dead(), def, () => 0.24), { kind: 'floating_pickup', contents: { type: 'herring', count: 1 }, x: 4, y: 5 })
    assert.equal(foodDrop(dead(), def, () => 0.26), null)
    const e = dead()
    foodDrop(e, def, () => 0.26)
    assert.equal(foodDrop(e, def, () => 0), null, 'asked once')
    assert.equal(foodDrop({ ...dead(), hp: 1 }, def, () => 0), null)
    assert.equal(foodDrop(dead(), { behavior: {} }, () => 0), null)
  })

  it('has its card\'s numbers, and every one that can be tuned', () => {
    assert.deepEqual(getMonsterDef('rantarapu').stats.hp, 4)
    assert.equal(getMonsterDef('rantarapu').spawn, null)
    for (const p of hooks.TUNING_SCHEMA) assert.ok(p.key in T, p.key)
    assert.equal(typeof hooks.debugState(scene().crab), 'string')
  })
})
