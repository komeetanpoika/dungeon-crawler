import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  makeDragonBoss, updateDragonBoss, pointInCone, easeAngle, guardOf, strikeDragon, shotAtDragon, landOnDragon, phaseFor, lashReaches, BOSS_HP,
} from '../renderer/systems/dragonboss.js'
import { coreBlocks, partsAt } from '../renderer/systems/capsules.js'
import { headWorld, rigPose, toWorld, BREATH, TAIL_SEGS } from '../renderer/systems/dragon-rig.js'
import { DRAGON } from '../renderer/data/dragon-boss.js'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'
import { canMoveTo } from '../renderer/systems/nav.js'
import { moveEntity } from '../renderer/systems/movement.js'
import { readFileSync } from 'node:fs'

const T = 32
const DT = 1 / 60
function openMap(w = 40, h = 40) {
  const map = createMap(w, h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map[y][x].tile = TILE.FLOOR
  return map
}
function mkPlayer(px, py) { return { type: 'player', x: Math.floor(px/T), y: Math.floor(py/T), px, py, hp: 30, maxHp: 30 } }
function mkState(boss, player, map = openMap()) { return { player, map, projectiles: [], entities: [boss], fireZones: [] } }
// A boss at tile (20,20) facing +x, awake, about to attack.
function mkBoss(over = {}) {
  const e = makeDragonBoss(20, 20)
  return Object.assign(e, { px: 20 * T + 16, py: 20 * T + 16, facing: 0, inCombat: true, attackCooldown: 0 }, over)
}
const mid = () => 0.5
// Run the fight until `until(e)` holds or `secs` pass. The hero stands still
// unless `each` moves him. Returns the seconds it took, or -1.
function run(e, state, secs, until = null, { rng = mid, each = null } = {}) {
  const n = Math.round(secs / DT)
  for (let i = 0; i < n; i++) {
    each?.(i * DT)
    state.player.invulnTimer = Math.max(0, (state.player.invulnTimer ?? 0) - DT)
    updateDragonBoss(e, state, DT, rng)
    if (until?.(e)) return (i + 1) * DT
  }
  return until ? -1 : secs
}
const put = (player, px, py) => { player.px = px; player.py = py; player.x = Math.floor(px / T); player.y = Math.floor(py / T) }

describe('pointInCone', () => {
  it('true for a point inside the half-angle and within length', () => {
    assert.equal(pointInCone(50, 0, 0, 0, 0, 0.5, 100), true)
  })
  it('false beyond the length', () => {
    assert.equal(pointInCone(150, 0, 0, 0, 0, 0.5, 100), false)
  })
  it('false outside the half-angle', () => {
    assert.equal(pointInCone(0, 50, 0, 0, 0, 0.5, 100), false)
  })
  it('respects a rotated aim', () => {
    assert.equal(pointInCone(0, 50, 0, 0, Math.PI / 2, 0.5, 100), true)
  })
  it('false at the apex point itself (d === 0)', () => {
    assert.equal(pointInCone(0, 0, 0, 0, 0, 0.5, 100), false)
  })
})

describe('easeAngle', () => {
  it('snaps to target when within maxStep', () => {
    assert.equal(easeAngle(0, 0.05, 0.1), 0.05)
  })
  it('steps by at most maxStep toward the target', () => {
    assert.equal(easeAngle(0, 1, 0.1), 0.1)
  })
  it('takes the shortest arc across the +/-PI wrap', () => {
    assert.ok(easeAngle(3.0, -3.0, 0.1) > 3.0)
  })
})

describe('makeDragonBoss', () => {
  it('starts idle, on guard, in the first phase, at full health', () => {
    const e = makeDragonBoss(5, 6)
    assert.equal(e.type, 'dragon_boss')
    assert.equal(e.hp, BOSS_HP); assert.equal(e.maxHp, BOSS_HP)
    assert.equal(e.state, 'idle'); assert.equal(e.phase, 1)
    assert.equal(guardOf(e), 'up')
  })
})

describe('waking and walking', () => {
  it('sleeps until the hero comes near', () => {
    const e = mkBoss({ inCombat: false })
    const state = mkState(e, mkPlayer(36 * T, 20 * T))
    run(e, state, 3)
    assert.equal(e.inCombat, false); assert.equal(e.state, 'idle')
    assert.equal(e.px, 20 * T + 16)
    put(state.player, 30 * T, 20 * T)
    run(e, state, 0.1)
    assert.equal(e.inCombat, true)
  })

  it('turns to face the hero at the phase turn rate', () => {
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(20 * T + 16, 30 * T))   // due south: a quarter turn
    run(e, state, 1)
    assert.ok(Math.abs(e.facing - DRAGON.phases[1].turn) < 0.05, `turned ${e.facing} in 1 s`)
    run(e, state, 1.5)
    assert.ok(Math.abs(e.facing - Math.PI / 2) < 0.05, 'and has come round to him')
  })

  it('walks up to a far hero smoothly and stops with him at the head, not on top of him', () => {
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(34 * T, 20 * T + 16))
    let last = e.px, biggest = 0
    run(e, state, 12, null, { each: () => { biggest = Math.max(biggest, Math.abs(e.px - last)); last = e.px; e.attackCooldown = 99 } })
    assert.ok(biggest <= DRAGON.phases[1].speed * DT + 1e-6, `it never jumps: biggest frame step ${biggest}px`)
    const dist = state.player.px - e.px
    assert.ok(dist <= DRAGON.keepDist + 2 && dist > DRAGON.keepDist - T, `stopped ${dist / T} tiles off`)
    assert.ok(e.feet.every(f => Number.isFinite(f.x)), 'and its feet came with it')
  })

  it('goes round a wall that stands between', () => {
    const map = openMap()
    for (let y = 8; y <= 26; y++) map[y][26].tile = TILE.WALL
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(33 * T, 20 * T + 16), map)
    run(e, state, 40, null, { each: () => { e.attackCooldown = 99 } })
    assert.ok(Math.hypot(state.player.px - e.px, state.player.py - e.py) < DRAGON.keepDist + 2 * T, 'it reached him')
    assert.ok(canMoveTo(map, e.px, e.py, 20), 'and is not inside the wall')
  })

  it('pushes a hero it walks onto out of its body, never trapping him inside', () => {
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(e.px + 20, e.py + 10))
    run(e, state, 0.1, null, { each: () => { e.attackCooldown = 99; e.crowd = 0 } })
    assert.equal(coreBlocks(state.player.px, state.player.py, 6, e), false)
  })
})

describe('bite', () => {
  // just ahead of the resting head
  const atHead = e => { const { mouth } = headWorld(e); return mkPlayer(mouth.x + 20, mouth.y) }

  it('snaps at a hero by its head: a wind-up, three damage, a shove', () => {
    const e = mkBoss(), player = atHead(e), state = mkState(e, player)
    assert.ok(run(e, state, 0.1, b => b.state === 'bite_wind') > 0, 'it should start the bite')
    const wind = run(e, state, 2, b => b.state === 'bite')
    assert.ok(wind >= DRAGON.bite.wind - 0.05, `the wind-up gives ${wind}s of warning`)
    run(e, state, 2, b => b.state !== 'bite')
    assert.equal(player.hp, 30 - DRAGON.bite.damage)
    assert.ok(player.knockback, 'and he is thrown')
    assert.equal(e.state, 'recover', 'a bite that bit leaves no opening')
    assert.equal(guardOf(e), 'up')
  })

  it('misses a hero who steps aside once the head has committed', () => {
    const e = mkBoss(), player = atHead(e), state = mkState(e, player)
    run(e, state, 0.1, b => b.state === 'bite_wind')
    run(e, state, 1, b => b.stateTimer <= b.stateDur * DRAGON.bite.commit)
    // what is left of the wind-up and the strike is a walk of well over a tile
    const left = e.stateTimer + DRAGON.bite.strike
    assert.ok(left * 120 > 1.3 * T, `${left}s is time to walk ${left * 120}px`)
    put(player, player.px, player.py + left * 120)
    run(e, state, 2, b => b.state === 'spent')
    assert.equal(player.hp, 30)
  })

  it('follows a hero who moves before it has committed', () => {
    const e = mkBoss(), player = atHead(e), state = mkState(e, player)
    run(e, state, 0.1, b => b.state === 'bite_wind')
    put(player, player.px - 0.5 * T, player.py + 1.2 * T)
    run(e, state, 2, b => b.state !== 'bite_wind' && b.state !== 'bite')
    assert.equal(player.hp, 30 - DRAGON.bite.damage)
  })

  it('a bite dodged leaves head and neck open, then it goes back on guard', () => {
    const e = mkBoss(), player = atHead(e), state = mkState(e, player)
    run(e, state, 1, b => b.state === 'bite_wind' && b.stateTimer <= b.stateDur * DRAGON.bite.commit)
    put(player, player.px, player.py + 2 * T)
    run(e, state, 3, b => b.state === 'spent')
    assert.equal(e.state, 'spent'); assert.equal(guardOf(e), 'open')
    assert.equal(e.lunge, 1, 'the head lies out where the bite left it')
    const open = run(e, state, 3, b => b.state !== 'spent')
    assert.ok(Math.abs(open - DRAGON.bite.spent) < 0.05, `open for ${open}s`)
    assert.equal(guardOf(e), 'up')
  })

  it('a hero who stands at its mouth and swings for half a minute does no harm either', () => {
    // the first cut of this overhaul let the head take a blow on guard, and a
    // scripted hero won like this in 21 s on two potions
    const e = mkBoss({ attackCooldown: 1 }), player = atHead(e)
    player.hp = player.maxHp = 1000
    const state = mkState(e, player)
    const swing = p => (x, y) => Math.hypot(x - p.px, y - p.py) <= 40
    let dealt = 0, cd = 0, seed = 7
    const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    run(e, state, 30, null, { rng, each: () => {
      player.knockback = null
      const { mouth, ang } = headWorld(e)
      put(player, mouth.x + Math.cos(ang) * 10, mouth.y + Math.sin(ang) * 10)   // he walks straight back to the mouth
      cd -= DT
      if (cd <= 0) { cd = 0.4; dealt += strikeDragon(player, e, swing(player))?.mult ?? 0 }
    } })
    assert.equal(dealt, 0, 'on guard the head turns a blade, and what hits him leaves no opening')
    assert.ok(player.hp < 1000 - 20, `and it cost him ${1000 - player.hp}`)
  })
})

describe('fire breath', () => {
  // in front, out of the bite's reach, inside the fire's
  const inFront = e => { const { mouth } = headWorld(e); return mkPlayer(mouth.x + 3.5 * T, mouth.y) }

  it('rears with a warning, then burns a hero who stays in the cone', () => {
    const e = mkBoss(), player = inFront(e), state = mkState(e, player)
    run(e, state, 0.1, b => b.state === 'breath_wind')
    assert.equal(e.state, 'breath_wind')
    const wind = run(e, state, 3, b => b.state === 'breath')
    assert.ok(wind >= DRAGON.breath.wind - 0.05)
    assert.equal(player.hp, 30, 'the wind-up itself does not burn')
    assert.equal(guardOf(e), 'fire')
    run(e, state, 3, b => b.state !== 'breath')
    assert.ok(player.hp <= 30 - 3, `a hero who stood in it took ${30 - player.hp}`)
    assert.equal(e.state, 'recover', 'fire that caught him leaves no opening')
  })

  it('does not touch a hero who sidesteps out of the cone, and is spent and open afterwards', () => {
    const e = mkBoss(), player = inFront(e), state = mkState(e, player)
    run(e, state, 3, b => b.state === 'breath')
    // out to the side of the mouth, well clear of the cone and of the body
    const { mouth } = headWorld(e)
    put(player, mouth.x - T, mouth.y + 4 * T)
    run(e, state, 3, b => b.state !== 'breath', { each: () => { e.headAim = 0 } })
    assert.equal(player.hp, 30)
    assert.equal(e.state, 'spent'); assert.equal(guardOf(e), 'open')
    const open = run(e, state, 3, b => b.state !== 'spent')
    assert.ok(Math.abs(open - DRAGON.breath.spent) < 0.05, `open for ${open}s`)
  })

  it('burns from the mouth that is drawn, along the way the head looks', () => {
    const e = mkBoss({ state: 'breath', stateTimer: 1, stateDur: 1, headAim: 0.9, lunge: 0, neckRear: 0.35, glow: 1, dmgAcc: 0 })
    const { mouth, ang } = headWorld(e)
    // one tile down the head's line: in the fire
    const player = mkPlayer(mouth.x + Math.cos(ang) * 2 * T, mouth.y + Math.sin(ang) * 2 * T)
    const state = mkState(e, player)
    run(e, state, 0.5, null, { each: () => { e.headAim = 0.9 } })
    assert.ok(player.hp < 30, 'a hero on the turned head’s line burns')
    // the same distance straight ahead of the body, where the head is not looking: untouched
    const e2 = mkBoss({ state: 'breath', stateTimer: 1, stateDur: 1, headAim: 0.9, neckRear: 0.35, glow: 1, dmgAcc: 0 })
    const straight = headWorld(mkBoss()).mouth
    const p2 = mkPlayer(straight.x + 2 * T, straight.y), s2 = mkState(e2, p2)
    run(e2, s2, 0.5, null, { each: () => { e2.headAim = 0.9 } })
    assert.equal(p2.hp, 30)
  })

  it('reaches exactly as far as BREATH.len', () => {
    const { mouth } = headWorld(mkBoss({ lunge: 1 }))
    assert.equal(pointInCone(mouth.x + BREATH.len - 1, mouth.y, mouth.x, mouth.y, 0, BREATH.half, BREATH.len), true)
    assert.equal(pointInCone(mouth.x + BREATH.len + 1, mouth.y, mouth.x, mouth.y, 0, BREATH.half, BREATH.len), false)
  })

  it('from the second phase a sweep leaves the floor burning', () => {
    const e = mkBoss({ phase: 2, hp: BOSS_HP * 0.6 }), player = inFront(e), state = mkState(e, player)
    // rng 0.9: no charge (0.9 >= chance), a sweep is refused too (0.9 >= sweepChance) — so force it
    run(e, state, 0.1, b => b.state === 'breath_wind', { rng: () => 0.9 })
    e.sweepDir = 1
    run(e, state, 4, b => b.state === 'recover' || b.state === 'spent')
    assert.ok(state.fireZones.length > 0, 'fire zones were lit')
    const tiles = state.fireZones.flatMap(z => z.tiles)
    assert.equal(new Set(tiles.map(t => `${t.x},${t.y}`)).size, tiles.length, 'no tile is lit twice by one breath')
    assert.ok(tiles.every(t => state.map[t.y][t.x].tile === TILE.FLOOR))
  })

  it('in the first phase the floor does not burn', () => {
    const e = mkBoss(), player = inFront(e), state = mkState(e, player)
    run(e, state, 5, b => b.state === 'recover' || b.state === 'spent')
    assert.equal(state.fireZones.length, 0)
  })
})

describe('tail lash', () => {
  it('goes for a hero behind it, and hits him where the tail really is', () => {
    const e = mkBoss(), state = mkState(e, mkPlayer(e.px - 5.5 * T, e.py + 0.5 * T))   // 5.5 tiles behind: past the old 3.2 tile reach
    assert.ok(run(e, state, 0.1, b => b.state === 'lash_wind') > 0, 'it should start the lash')
    const wind = run(e, state, 2, b => b.state === 'lash')
    assert.ok(wind >= DRAGON.lash.wind - 0.05)
    assert.equal(state.player.hp, 30)
    run(e, state, 2, b => b.state === 'recover')
    assert.equal(state.player.hp, 30 - DRAGON.lash.damage)
    assert.ok(state.player.knockback)
  })

  it('does not hit a hero behind it but beyond the tail', () => {
    const e = mkBoss({ state: 'lash_wind', stateTimer: 0.01, stateDur: 0.45, lashDir: 1, tailSwing: -1.2 })
    const state = mkState(e, mkPlayer(e.px - 9.5 * T, e.py))
    run(e, state, 2, b => b.state === 'recover')
    assert.equal(state.player.hp, 30)
  })

  it('sweeps through the side the hero is on', () => {
    for (const side of [1, -1]) {
      const e = mkBoss(), state = mkState(e, mkPlayer(e.px - 6 * T, e.py + side * 1.5 * T))
      run(e, state, 3, b => b.state === 'recover')
      assert.equal(state.player.hp, 30 - DRAGON.lash.damage, `hero on side ${side}`)
    }
  })

  it('is not thrown at a hero the tail cannot come to: it turns on him instead', () => {
    // behind the haunch, inside the curve the tail sweeps
    const e = mkBoss(), player = mkPlayer(e.px - 3.4 * T, e.py + 2.6 * T), state = mkState(e, player)
    assert.equal(lashReaches(e, player), false)
    run(e, state, 0.5)
    assert.equal(e.state, 'idle')
    assert.ok(e.facing !== 0, 'it is turning')
  })

  it('lashReaches agrees with the lash: where it says yes the hero is hit', () => {
    for (const [bx, by] of [[-5.5, 0.5], [-6.5, -2], [-4.5, 3], [-7, 0]]) {
      const e = mkBoss(), player = mkPlayer(e.px + bx * T, e.py + by * T), state = mkState(e, player)
      const says = lashReaches(e, player)
      e.lashDir = undefined
      run(e, state, 3, b => b.state === 'recover' || (b.state === 'idle' && b.attackCooldown > 0))
      assert.equal(player.hp < 30, says, `hero at ${bx},${by}`)
    }
  })
})

describe('wing buffet', () => {
  it('throws off a hero who stands against the body', () => {
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(e.px, e.py + 2 * T))   // hugging the flank
    const t = run(e, state, 5, b => b.state === 'buffet', { each: () => { e.attackCooldown = 99; e.facing = 0 } })
    assert.ok(t > DRAGON.phases[1].crowd && t < DRAGON.phases[1].crowd + DRAGON.buffet.wind + 0.2, `buffet after ${t}s`)
    assert.equal(state.player.hp, 30 - DRAGON.buffet.damage)
    assert.ok(state.player.knockback, 'and he is thrown clear')
  })

  it('leaves a hero alone who keeps his distance', () => {
    const e = mkBoss({ attackCooldown: 99 })
    const state = mkState(e, mkPlayer(e.px, e.py + 4.5 * T))
    run(e, state, 5, null, { each: () => { e.attackCooldown = 99; e.facing = 0 } })
    assert.equal(e.state, 'idle'); assert.equal(state.player.hp, 30)
  })
})

describe('what a blade does', () => {
  const reach = 40
  const swing = p => (x, y) => Math.hypot(x - p.px, y - p.py) <= reach
  const flank = e => ({ px: e.px, py: e.py + 1.5 * T + 20 })
  const pm = r => r && { part: r.part, mult: r.mult }   // without where the blade landed
  const atHead = e => { const { mouth } = headWorld(e); return { px: mouth.x + 28, py: mouth.y } }
  const atNeck = e => { const p = rigPose(e), n = toWorld(p.neck[2].x, p.neck[2].y, e); return { px: n.x, py: n.y + 30 } }

  it('on guard: the scales turn every blow, the head\'s too', () => {
    const e = mkBoss()
    assert.deepEqual(pm(strikeDragon(flank(e), e, swing(flank(e)))), { part: 'core', mult: 0 })
    assert.equal(strikeDragon(atNeck(e), e, swing(atNeck(e))).mult, 0)
    assert.deepEqual(pm(strikeDragon(atHead(e), e, swing(atHead(e)))), { part: 'head', mult: 0 })
  })
  it('breathing fire: the neck is bare, the head is not', () => {
    const e = mkBoss({ state: 'breath' })
    assert.deepEqual(pm(strikeDragon(atNeck(e), e, swing(atNeck(e)))), { part: 'neck', mult: 1 })
    assert.equal(strikeDragon(atHead(e), e, swing(atHead(e))).mult, 0)
    assert.equal(strikeDragon(flank(e), e, swing(flank(e))).mult, 0)
  })
  it('spent: head and neck take double, the body still turns it', () => {
    const e = mkBoss({ state: 'spent' })
    assert.equal(strikeDragon(atHead(e), e, swing(atHead(e))).mult, 2)
    assert.deepEqual(pm(strikeDragon(atNeck(e), e, swing(atNeck(e)))), { part: 'neck', mult: 2 })
    assert.equal(strikeDragon(flank(e), e, swing(flank(e))).mult, 0)
  })
  it('stunned: all of it is soft', () => {
    const e = mkBoss({ state: 'stunned' })
    assert.equal(strikeDragon(flank(e), e, swing(flank(e))).mult, 1)
    assert.equal(strikeDragon(atHead(e), e, swing(atHead(e))).mult, 2)
  })
  it('roaring: nothing bites', () => {
    const e = mkBoss({ state: 'roar' })
    assert.equal(strikeDragon(atHead(e), e, swing(atHead(e))).mult, 0)
  })
  it('in the air: out of reach', () => {
    const e = mkBoss({ lift: 1 })
    assert.equal(strikeDragon(flank(e), e, swing(flank(e))), null)
  })
  it('a swing at nothing is null', () => {
    const e = mkBoss(), p = { px: e.px, py: e.py + 9 * T }
    assert.equal(strikeDragon(p, e, swing(p)), null)
  })

  it('a shot or bolt is judged by the part it touches, as a blade is', () => {
    const e = mkBoss()
    const spent = mkBoss({ state: 'spent' })
    const { mouth } = headWorld(spent)
    const p = rigPose(spent), n = toWorld(p.neck[2].x, p.neck[2].y, spent)
    assert.deepEqual(pm(shotAtDragon(e, e.px, e.py, 2)), { part: 'core', mult: 0 }, 'on guard the scales turn it')
    assert.equal(shotAtDragon(spent, mouth.x, mouth.y, 2).mult, 2, 'spent: the head takes it')
    assert.equal(shotAtDragon(spent, n.x, n.y, 2).mult, 2, 'and the neck')
    assert.equal(shotAtDragon(spent, spent.px, spent.py, 2).mult, 0, 'the body still turns it')
    assert.equal(shotAtDragon(mkBoss({ lift: 1 }), e.px, e.py, 2), null, 'in the air it passes under')
    assert.equal(shotAtDragon(e, e.px, e.py + 9 * T, 2), null, 'a shot that touches no part flies on')
  })
  it('a glance leaves the dragon as it is; a hit takes the damage on a copy that carries the mark', () => {
    const e = mkBoss(), state = { ...mkState(e, mkPlayer(0, 0)), hitEffects: [], feedback: { floats: [] } }
    const glance = landOnDragon(state, e, { part: 'core', mult: 0, at: { x: e.px, y: e.py } }, { dmg: 5, mark: { opened: true, struckBy: 'ranged' } })
    assert.equal(glance, e)
    assert.equal(e.hp, BOSS_HP)
    assert.equal(e.opened, true, 'a blow the scales turned opens the fight')
    assert.equal(e.struckBy, undefined, 'but names no striker')
    assert.equal(state.hitEffects.at(-1).glance, true)
    assert.equal(e.glances, 1, 'a blade counts its glances')
    landOnDragon(state, e, { part: 'core', mult: 0, at: { x: e.px, y: e.py } }, { blade: false })
    assert.equal(e.glances, 1, 'a shot does not')
    const hit = landOnDragon(state, e, { part: 'head', mult: 2, at: { x: e.px, y: e.py } }, { dmg: 2, mark: { struckBy: 'ranged' } })
    assert.notEqual(hit, e)
    assert.equal(hit.hp, BOSS_HP - 2)
    assert.equal(hit.struckBy, 'ranged')
    assert.equal(e.hp, BOSS_HP, 'the old object is untouched')
    assert.equal(state.feedback.floats.at(-1).text, '-2')
  })

  it('a hero who stands at the flank and swings for half a minute does no harm at all', () => {
    // the old fight was won exactly like this
    const e = mkBoss({ attackCooldown: 1 }), player = mkPlayer(e.px, e.py + 1.5 * T + 20)
    player.hp = player.maxHp = 1000
    const state = mkState(e, player)
    let dealt = 0, swings = 0, thrown = 0, cd = 0
    const home = { x: player.px, y: player.py }
    run(e, state, 30, null, { each: () => {
      if (player.knockback) { thrown++; player.knockback = null; put(player, home.x + (e.px - (20 * T + 16)), home.y + (e.py - (20 * T + 16))) }
      // he walks back to the same spot on the flank every time, and swings whenever he can
      const f = toWorld(1.5 * T + 20, 0, e)
      put(player, f.x, f.y)
      cd -= DT
      if (cd <= 0) { cd = 0.4; swings++; dealt += strikeDragon(player, e, swing(player))?.mult ?? 0 }
    } })
    assert.ok(swings > 60)
    assert.equal(dealt, 0, 'every blow glanced')
    assert.ok(thrown >= 5, `and the wings threw him off ${thrown} times`)
    assert.ok(player.hp < 1000, 'which cost him')
  })
})

describe('phases', () => {
  it('phaseFor follows the health', () => {
    const e = makeDragonBoss(0, 0)
    assert.equal(phaseFor(e), 1)
    e.hp = Math.floor(BOSS_HP * DRAGON.phaseAt[0]); assert.equal(phaseFor(e), 2)
    e.hp = Math.floor(BOSS_HP * DRAGON.phaseAt[1]); assert.equal(phaseFor(e), 3)
  })

  it('a phase opens with a roar that shoves the hero, hurts nobody and cannot be hurt', () => {
    const e = mkBoss({ attackCooldown: 99, hp: BOSS_HP * 0.6 })
    const state = mkState(e, mkPlayer(e.px + 4 * T, e.py + 3 * T))
    run(e, state, 0.05)
    assert.equal(e.state, 'roar'); assert.equal(e.phase, 2); assert.equal(guardOf(e), 'roar')
    run(e, state, DRAGON.roar.time * DRAGON.roar.shoveAt + 0.1)
    assert.ok(state.player.knockback, 'shoved')
    assert.equal(state.player.hp, 30)
    run(e, state, 3, b => b.state !== 'roar')
    assert.equal(e.state, 'idle')
  })

  it('the second phase opens with a charge', () => {
    const e = mkBoss({ hp: BOSS_HP * 0.6 })
    const state = mkState(e, mkPlayer(e.px + 8 * T, e.py))
    assert.ok(run(e, state, 6, b => b.state === 'charge_wind') > 0)
  })

  it('a roar cuts a stun short', () => {
    const e = mkBoss({ state: 'stunned', stateTimer: 2, stateDur: 2.2, hp: BOSS_HP * 0.6 })
    const state = mkState(e, mkPlayer(e.px + 8 * T, e.py))
    run(e, state, 0.05)
    assert.equal(e.state, 'roar')
  })
})

describe('charge', () => {
  const charging = (over = {}) => mkBoss({ phase: 2, hp: BOSS_HP * 0.6, forceCharge: true, ...over })

  it('warns, locks its line, then runs it into the wall and is stunned', () => {
    const e = charging(), state = mkState(e, mkPlayer(e.px + 9 * T, e.py))
    run(e, state, 0.1, b => b.state === 'charge_wind')
    assert.ok(e.lane > 10 * T, `the lane runs to the wall: ${e.lane / T} tiles`)
    const wind = run(e, state, 3, b => b.state === 'charge')
    assert.ok(wind >= DRAGON.charge.wind * DRAGON.phases[2].wind - 0.05)
    put(state.player, e.px + 2 * T, e.py + 6 * T)   // the hero gets out of the lane
    run(e, state, 3, b => b.state === 'stunned')
    assert.equal(e.state, 'stunned')
    assert.equal(state.player.hp, 30)
    assert.ok(e.px > 30 * T, 'it ran the length of the room')
    const { mouth } = headWorld(e)
    assert.equal(state.map[Math.floor(mouth.y / T)][Math.floor(mouth.x / T)].tile, TILE.FLOOR, 'its head stopped short of the wall')
    assert.equal(guardOf(e), 'down')
    const stun = run(e, state, 5, b => b.state !== 'stunned')
    assert.ok(Math.abs(stun - DRAGON.charge.stun) < 0.05)
  })

  it('runs down a hero who stays in the lane and throws him aside', () => {
    const e = charging(), state = mkState(e, mkPlayer(e.px + 9 * T, e.py + 6))
    run(e, state, 4, b => b.state === 'stunned')
    assert.equal(state.player.hp, 30 - DRAGON.charge.damage)
  })

  it('does not turn once the line is locked', () => {
    const e = charging(), state = mkState(e, mkPlayer(e.px + 9 * T, e.py))
    run(e, state, 3, b => b.state === 'charge_wind' && b.stateTimer <= DRAGON.charge.lock)
    const locked = e.facing
    put(state.player, e.px, e.py + 8 * T)
    run(e, state, 3, b => b.state === 'stunned')
    assert.equal(e.facing, locked)
  })
})

describe('flight', () => {
  const third = (over = {}) => mkBoss({ phase: 3, hp: BOSS_HP * 0.2, flightTimer: 0, ...over })

  it('takes off, flies a burning line over the hero, comes down and is winded', () => {
    const e = third(), player = mkPlayer(e.px + 7 * T, e.py), state = mkState(e, player)
    player.hp = player.maxHp = 1000
    run(e, state, 0.1, b => b.state === 'takeoff')
    assert.equal(e.state, 'takeoff')
    run(e, state, 2, b => b.state === 'strafe')
    assert.equal(guardOf(e), 'air')
    assert.equal(coreBlocks(e.px, e.py, 6, e), false, 'a flying dragon blocks nobody')
    const start = e.px
    run(e, state, 5, b => b.state === 'hover')
    assert.ok(e.px > player.px, `it flew on past the hero (${start} -> ${e.px})`)
    assert.ok(state.fireZones.length > 0, 'and left fire under its path')
    const lit = new Set(state.fireZones.flatMap(z => z.tiles).map(t => `${t.x},${t.y}`))
    assert.ok(lit.has(`${player.x},${player.y}`), 'on the tile the hero stood on')
    run(e, state, 5, b => b.state === 'winded')
    assert.equal(e.lift, 0)
    assert.equal(guardOf(e), 'down')
    assert.ok(canMoveTo(state.map, e.px, e.py, 1.1 * T), 'it came down where its body fits')
    assert.ok(e.flightTimer > DRAGON.flight.every - 1, 'and will not fly again at once')
  })

  it('the slam hurts a hero under it and spares one who ran', () => {
    for (const stays of [true, false]) {
      const e = third({ state: 'hover', stateTimer: 0.2, stateDur: 1.7, lift: 1 })
      const state = mkState(e, mkPlayer(e.px + T, e.py + T))
      if (!stays) put(state.player, e.px + 6 * T, e.py)
      run(e, state, 2, b => b.state === 'winded')
      assert.equal(state.player.hp, stays ? 30 - DRAGON.flight.slamDamage : 30, stays ? 'under it' : 'clear of it')
    }
  })

  it('takes off again only after the pause', () => {
    const e = third({ flightTimer: 5 }), state = mkState(e, mkPlayer(e.px + 12 * T, e.py))
    let flew = false
    run(e, state, 4, null, { each: () => { if (e.state === 'takeoff') flew = true } })
    assert.equal(flew, false)
  })

  it('comes down on floor even when the hero stands in a corner', () => {
    const e = third(), player = mkPlayer(37 * T + 16, 37 * T + 16), state = mkState(e, player)
    put(e, 30 * T, 30 * T); e.x = 30; e.y = 30
    player.hp = player.maxHp = 1000
    run(e, state, 12, b => b.state === 'winded')
    assert.equal(e.state, 'winded')
    assert.ok(canMoveTo(state.map, e.px, e.py, 1.1 * T), `landed at ${e.px / T},${e.py / T}`)
  })

  it('comes down on floor even when it is over a thick wall when the landing is fixed', () => {
    // found by review on a real level: the nearest floor was further off than
    // it could fly in the time left, and it landed (and could die) in the wall
    const map = openMap()
    for (let y = 1; y < 39; y++) for (let x = 14; x <= 26; x++) map[y][x].tile = TILE.WALL
    const e = third({ state: 'hover', stateTimer: DRAGON.flight.lock + 0.02, stateDur: DRAGON.flight.hover, lift: 1 })
    const state = mkState(e, mkPlayer(8 * T, 20 * T), map)   // the dragon is over the middle of the wall
    run(e, state, 3, b => b.state === 'winded')
    assert.equal(e.state, 'winded')
    assert.equal(map[e.y][e.x].tile, TILE.FLOOR, `landed at ${e.px / T},${e.py / T}`)
    assert.ok(canMoveTo(map, e.px, e.py, 1.1 * T), 'with room for its body')
  })
})

describe('found by review', () => {
  it('a body does not walk over a stub of wall narrower than itself', () => {
    for (const width of [1, 2]) {
      const map = openMap()
      for (let x = 20; x < 20 + width; x++) map[26][x].tile = TILE.WALL
      const e = mkBoss({ attackCooldown: 99, facing: Math.PI / 2 })
      const state = mkState(e, mkPlayer(20 * T + width * 16, 33 * T), map)   // straight past the stub
      run(e, state, 30, null, { each: () => {
        e.attackCooldown = 99; e.crowd = 0
        assert.equal(state.map[e.y][e.x].tile, TILE.FLOOR, `centre on the ${width}-tile stub`)
      } })
      assert.ok(e.py > 26.5 * T, `and it found its way round (at ${e.py / T})`)
    }
  })

  it('does not charge at, or fly over, a hero who has gone far off: it follows', () => {
    const e = mkBoss({ phase: 3, hp: BOSS_HP * 0.2, flightTimer: 0, px: 4 * T, py: 20 * T, x: 4, y: 20 })
    const state = mkState(e, mkPlayer(36 * T, 20 * T))
    const seen = new Set()
    run(e, state, 4, null, { each: () => seen.add(e.state) })
    assert.deepEqual([...seen], ['idle'])
    assert.ok(e.px > 4 * T + 2 * T, 'it walks after him')
    assert.equal(state.shake ?? 0, 0, 'and nothing shakes his screen from there')
  })

  it('a bite the shield turned leaves no opening', () => {
    const e = mkBoss(), { mouth } = headWorld(e), player = mkPlayer(mouth.x + 20, mouth.y)
    player.invulnTimer = 99   // (the same refusal a block gives: the blow connects and does not hurt)
    const state = mkState(e, player)
    for (let i = 0; i < 400 && !(e.state !== 'bite' && e.state !== 'bite_wind' && i > 10); i++) updateDragonBoss(e, state, DT, mid)
    assert.equal(player.hp, 30)
    assert.equal(e.state, 'recover')
  })

  it('a dragon saved by the old build is made anew where it stands, with the share of life it had', () => {
    // what an uncleared cave kept: the old fields, the old states, 18 hp
    const old = { type: 'dragon_boss', x: 20, y: 20, px: 20 * T + 16, py: 20 * T + 16, hp: 9, maxHp: 18, inCombat: true, isBoss: true,
      anchorX: 20, anchorY: 20, facing: 1, neckRear: 0, headAim: 0, tailSwing: 0, breathTime: 3,
      state: 'stomp', stateTimer: 0, attackCooldown: 0, damageCooldown: 0, dmgAcc: 0, stepTimer: 0, stepFrom: null, stepTo: null, stepK: 0, footfall: false }
    for (const stateName of ['stomp', 'cone', 'idle']) {
      const e = { ...old, state: stateName }, player = mkPlayer(e.px + Math.cos(1) * 9 * T, e.py + Math.sin(1) * 9 * T)
      const state = mkState(e, player)
      updateDragonBoss(e, state, DT, mid)
      assert.equal(e.maxHp, BOSS_HP); assert.equal(e.hp, BOSS_HP / 2)
      assert.equal(e.isBoss, true); assert.equal(e.px, 20 * T + 16); assert.equal(e.facing, 1)
      const seen = new Set()
      run(e, state, 8, null, { each: () => seen.add(e.state) })
      assert.ok(seen.size > 1, `from '${stateName}' it fights again: ${[...seen]}`)
      for (const k of ['neckRear', 'headAim', 'lunge', 'tailSwing', 'wing', 'lift', 'px', 'py', 'facing']) assert.ok(Number.isFinite(e[k]), `${k} is ${e[k]}`)
    }
  })
})

describe('the tail hit shape follows the lash', () => {
  it('the tail tip is where the capsules say all the way through the swing', () => {
    const e = mkBoss({ state: 'lash_wind', stateTimer: 0.01, stateDur: 0.45, lashDir: 1, tailSwing: -1.2 })
    const state = mkState(e, mkPlayer(e.px + 12 * T, e.py))
    for (let i = 0; i < 30; i++) {
      updateDragonBoss(e, state, DT, mid)
      const p = rigPose(e), tip = toWorld(p.tail[TAIL_SEGS].x, p.tail[TAIL_SEGS].y, e)
      assert.ok(partsAt(tip.x, tip.y, e).has('tail'))
    }
  })
})

// game.js is not importable under node (it wants a window), so its wiring is
// read from the source, the way test/tribes.test.js and test/wilds-game.test.js do.
describe('game.js hurts the dragon only by its own rule', () => {
  const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')

  it('a swing asks strikeDragon and lands it through landOnDragon (systems/hero-swing.js)', () => {
    const SWING = readFileSync(new URL('../renderer/systems/hero-swing.js', import.meta.url), 'utf8')
    const at = SWING.indexOf("if (e.type === 'dragon_boss') {", SWING.indexOf('const struck = []'))
    const block = SWING.slice(at, at + 1600)
    assert.match(block, /const judged = strikeDragon\(hero, e, swingHit, by\)/, 'judged with the striker’s key (busy)')
    assert.match(block, /Math\.max\(1, Math\.round\(judged\.mult \* mods\.dmgMul\)\)/, 'the weapon’s own damage is not counted')
    assert.match(block, /landOnDragon\(state, e, judged, \{ dmg: bossDmg, mark \}\)/)
    assert.match(block, /if \(bossHit === e\) return e/, 'a glance is not counted as a blow that landed')
    assert.doesNotMatch(SRC + SWING, /meleeDamageToDragon/)
  })

  it('a friendly shot on the dragon goes to its own rule (game.js dragonShot), not the general hurt', () => {
    const at = SRC.indexOf('dragonShot: (e, p, pad) => {')
    assert.ok(at > 0)
    const hook = SRC.slice(at, at + 600)
    assert.match(hook, /shotAtDragon\(e, p\.px, p\.py, pad, by\)/, 'judged with the shooter’s key (busy)')
    assert.match(hook, /dmg: Math\.max\(1, Math\.round\(judged\.mult\)\)/, 'the bow’s own damage is not counted')
    assert.match(hook, /blade: false/)
  })

  it('the bare test arena starts with the party and the Rush kit', () => {
    const run = SRC.slice(SRC.indexOf('function startNewRun('), SRC.indexOf('function startNewRun(') + 12000)
    assert.match(run, /const rushStart = runMode === 'rush' \|\| \(depth === 0 && !arenaCfg\)/)
    assert.match(run, /if \(rushStart\) startingParty\(state, \['ranged', 'magic'\]\)/)
  })

  it('the general hurt (lightning, the watch, zones) passes the dragon by', () => {
    const hurt = SRC.slice(SRC.indexOf('function hurtEntity('), SRC.indexOf('function hurtEntity(') + 400)
    assert.match(hurt, /if \(e\.type === 'dragon_boss'\) return e/)
    assert.ok(hurt.indexOf("'dragon_boss'") < hurt.indexOf('e.hp -= damage') || hurt.indexOf('e.hp -= damage') < 0)
  })

  it('a hero inside the body may walk out of it (systems/movement.js)', () => {
    const map = openMap(), e = mkBoss()
    const hero = { px: e.px + 8, py: e.py + 8, x: 20, y: 20 }
    assert.equal(coreBlocks(hero.px, hero.py, 6, e), true)
    moveEntity(hero, 3, 0, map, 6, e)
    assert.equal(hero.px, e.px + 11, 'he is not held fast')
    // and from outside the body is solid
    const out = { px: e.px, py: e.py + 1.5 * T + 9, x: 20, y: 22 }
    moveEntity(out, 0, -6, map, 6, e)
    assert.equal(out.py, e.py + 1.5 * T + 9)
  })
})
