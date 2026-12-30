// A foe with a ground (renderer/systems/ground.js, brain.js settle) keeps to it: its chase ends at the edge, it goes
// home and is whole when it gets there. And one without a ground does what it always did.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { updateBrain, settle, homing, EDGE_WAIT } from '../renderer/systems/brain.js'
import { act } from '../renderer/systems/act.js'
import { groundOf, onGround } from '../renderer/systems/ground.js'
import { makeNpc, updateNpc } from '../renderer/systems/npc.js'
import { createMap } from '../renderer/systems/map.js'
import { TILE, makeGuard, makeMonster, makePlayer } from '../renderer/systems/entities.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { registerMonsterAI } from '../renderer/data/enemy-ai.js'

const S = 32, DT = 1 / 60
const at = (x, y) => ({ x, y, px: x * S + S / 2, py: y * S + S / 2 })
function plain(w, h, walls = []) {
  const map = createMap(w, h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map[y][x].tile = TILE.FLOOR
  for (const [x0, y0, x1, y1] of walls) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map[y][x].tile = TILE.WALL
  return map
}
const step = (e, state) => (e.type === 'npc' ? updateNpc(e, state, DT) : act(e, state, DT, updateBrain(e, state, DT)))

// One foe on open floor, 70 by 41, its post at 20,20 and its ground 14 steps round it (tiles 6 to 34 across), with a
// hero somewhere. `run(seconds, each)` plays; `walk` moves the hero east (or west) meanwhile, in px a second.
function scene(make = makeGuard, { ground, hero = [60, 20], walls = [], over = {} } = {}) {
  const map = plain(70, 41, walls), e = { ...make(20, 20), ...at(20, 20), damageCooldown: 0, facing: 'east', ...over }
  const player = { ...makePlayer(...hero), ...at(...hero), hp: 10, maxHp: 10 }
  const state = { map, player, entities: [e], projectiles: [], feedback: makeFeedback(), sfx: makeSfx() }
  settle(e, map, ground ?? groundOf(map, 20, 20, 14), 4)
  const run = (seconds, each = () => {}, speed = 0) => {
    for (let n = Math.round(seconds / DT); n > 0; n--) { player.px += speed * DT; player.x = Math.floor(player.px / S); step(e, state); each(e) }
  }
  return { e, state, player, run, walk: (speed, seconds, each) => run(seconds, each, speed), put: (x, y) => Object.assign(player, at(x, y)) }
}
const nearPost = e => Math.max(Math.abs(e.x - 20), Math.abs(e.y - 20))
// a ground that is everything but a strip one tile wide at x 26
const split = () => ({ at: { x: 0, y: 0 }, w: 70, h: 41, bits: Uint8Array.from({ length: 70 * 41 }, (_, i) => (i % 70 === 26 ? 0 : 1)) })

describe('a foe with a ground', () => {
  it('walks its rounds, near its post', () => {
    const { e, run } = scene(), seen = new Set()
    run(40, () => { assert.ok(nearPost(e) <= 4, `${e.x},${e.y}`); seen.add(`${e.x},${e.y}`) })
    assert.ok(seen.size > 8 && e.ai.mode === 'patrol')
  })

  it('chases to the edge, goes home, and is whole when it gets there', () => {
    const { e, put, run, walk } = scene(), modes = new Set()
    e.hp = 2
    put(25, 20); run(1)
    assert.equal(e.ai.mode, 'chase')
    walk(60, 20, () => { modes.add(e.ai.mode); assert.ok(onGround(e.ground, e.x, e.y), `${e.x},${e.y}`); assert.ok(e.hp === 2 || nearPost(e) <= 4) })
    assert.ok(modes.has('return'))
    assert.deepEqual([e.ai.mode, e.hp, e.home], ['patrol', 4, { x: 20, y: 20 }])
    assert.ok(nearPost(e) <= 4)
  })

  it('turns home at once when he has left its ground, and stands still nowhere', () => {
    const { e, put, run, walk } = scene()
    put(25, 20); run(1)
    let still = 0, x = 0
    for (let n = 0; n < 20 / DT && !homing(e); n++) walk(90, DT, () => { if (e.px === x) still++; x = e.px })   // (he is the faster)
    assert.ok(homing(e) && e.x === 34 && still < 5, `${still} frames at a stand, at ${e.x}`)
  })

  it('goes round a gap in its ground, not up against it', () => {
    // all but a block from the north down to y 22, between its post and where its rounds lead
    const gap = { at: { x: 0, y: 0 }, w: 70, h: 41, bits: Uint8Array.from({ length: 70 * 41 }, (_, i) => (i % 70 >= 23 && i % 70 <= 26 && i < 23 * 70 ? 0 : 1)) }
    const { e, run } = scene(makeGuard, { ground: gap })
    e.ai.patrolPoints = [{ x: 30, y: 20 }]
    run(20, () => assert.ok(onGround(e.ground, e.x, e.y)))   // (some 13 tiles, at 30 px a second)
    assert.ok(Math.hypot(e.x - 30, e.y - 20) <= 1, `at ${e.x},${e.y}`)
  })

  // (the ogre: such a body would have to stand in the middle of the gap to the last digit)
  it('gets through a gap one tile wide with a body one tile wide', () => {
    registerMonsterAI('wide', { half: 16, speed: 60, wanderSpeed: 60 })
    const { e, run } = scene((x, y) => ({ type: 'wide', x, y, hp: 20, maxHp: 20 }), { walls: [[24, 1, 24, 19], [24, 21, 24, 39]] })
    e.ai.patrolPoints = [{ x: 28, y: 20 }]
    e.py += 5
    run(8)
    assert.ok(e.x >= 27, `at ${e.px / S - 0.5},${e.py / S - 0.5}`)
  })

  it('pays nobody any mind on its way home', () => {
    const { e, put, run, walk } = scene()
    put(25, 20); run(1)
    for (let n = 0; n < 20 / DT && !homing(e); n++) walk(60, DT)
    assert.ok(homing(e) && e.x > 30, `at ${e.x}`)
    put(e.x - 2, 20)   // he steps in its way
    run(1)
    assert.ok(homing(e))
  })

  it('held at the edge while he still stands on its ground, turns home after two seconds', () => {
    const { e, put, run } = scene(makeGuard, { ground: split() })
    put(25, 20); run(0.5); put(28, 20)
    let now = 0, held = null, turned = null, x = 0
    run(8, () => { now += DT; if (e.ai.mode === 'chase' && e.px === x) held ??= now; if (homing(e)) turned ??= now; x = e.px; assert.ok(e.x <= 25) })
    assert.ok(Math.abs(turned - held - EDGE_WAIT) < 0.1, `held at ${held} s, turned at ${turned} s`)
  })

  it('thrown over the edge, walks home', () => {
    const { e, run } = scene()
    e.hp = 1
    Object.assign(e, at(36, 20)); run(0.1)
    assert.ok(homing(e))
    run(10)
    assert.ok(nearPost(e) <= 4 && e.hp === 4 && !homing(e))
  })

  it('fled hurt and calm again, goes home and keeps its rounds', () => {
    const { e, put, run } = scene(), rounds = e.ai.patrolPoints
    e.hp = 1
    put(22, 20); run(2.8, () => assert.ok(onGround(e.ground, e.x, e.y)))
    assert.ok(e.ai.fleeing && nearPost(e) > 4, `${e.x},${e.y}`)
    put(60, 20); run(0.1)
    assert.ok(homing(e))
    run(8)
    assert.ok(e.hp === 4 && e.ai.patrolPoints === rounds && nearPost(e) <= 4)
    assert.deepEqual(e.home, { x: 20, y: 20 })
  })

  it('driven to the edge in its flight, stays on its ground, hurt as it is', () => {
    const { e, put, run } = scene(), after = () => put(e.x + 4, e.y)   // he keeps after it
    e.hp = 1
    after(); run(8, after)
    assert.equal(nearPost(e), 14, 'out at the edge')
    run(6, () => { after(); assert.ok(onGround(e.ground, e.x, e.y)); assert.ok(!homing(e) && e.hp === 1 && e.ai.fleeing) })
  })

  it('one that throws stays inside and goes on throwing', () => {
    const { e, put, run, walk } = scene((x, y) => makeMonster(x, y, 'medium'))
    put(24, 20); run(0.5); walk(75, 6.4)
    let still = 0, x = 0   // he stands at 39 now, farther off than it likes, and in its sight
    run(5, () => { if (e.px === x) still++; x = e.px; assert.equal(e.ai.mode, 'chase'); assert.ok(onGround(e.ground, e.x, e.y)) })
    assert.ok(e.x === 34 && still > 100, `at ${e.x}, ${still} frames at a stand`)
  })

  it('an animal keeps to its ground as well, and runs home when it has run away', () => {
    const { e, put, run, walk } = scene((x, y) => makeNpc({ species: 'wolf', id: 'w', x, y }), { over: { hp: 5, maxHp: 12 } }), modes = new Set()
    put(25, 20); run(0.5); walk(90, 12, () => { modes.add(e.ai.mode); assert.ok(onGround(e.ground, e.x, e.y)) })
    assert.ok(modes.has('return') && e.hp === 12)
    run(6); e.hp = 3; put(e.x + 3, e.y); run(2, () => assert.ok(onGround(e.ground, e.x, e.y)))
    assert.equal(e.ai.current, 'flee_hurt')
    put(60, 20); run(12)
    assert.ok(e.hp === 12 && nearPost(e) <= 4, `${e.hp}, ${e.x},${e.y}`)
  })

  it('one that cannot get back stays where it is, and is not healed again and again', () => {
    const { e, run } = scene(makeGuard, { walls: [[38, 17, 42, 17], [38, 23, 42, 23], [38, 17, 38, 23], [42, 17, 42, 23]] })
    Object.assign(e, at(40, 20)); run(12)
    e.hp = 2; run(20)
    assert.ok(e.hp === 2 && e.x > 38 && e.x < 42, `${e.hp}, ${e.x},${e.y}`)
    assert.deepEqual(e.home, { x: 20, y: 20 })
  })
})

// Three without a ground, for 20 s round a hero who walks off and comes back: a guard, a wolf, and a champion on a
// leash. Where they are after 5, 10 and 20 s was written down with the code as it was before there were grounds.
it('nobody without a ground does anything else than before', () => {
  const map = plain(60, 40, [[36, 10, 36, 24]]), hero = { ...makePlayer(25, 20), ...at(25, 20), hp: 10, maxHp: 10 }
  const guard = { ...makeGuard(20, 20), ...at(20, 20), damageCooldown: 0 }, wolf = makeNpc({ species: 'wolf', id: 'w', x: 22, y: 14 })
  const lord = { ...makeGuard(21, 23), ...at(21, 23), damageCooldown: 0, champion: true, hp: 9, maxHp: 16, home: { x: 21, y: 23 }, leash: 10 }
  const state = { map, player: hero, entities: [guard, wolf, lord], projectiles: [], feedback: makeFeedback(), sfx: makeSfx() }, seen = []
  for (let n = 1; n <= 20 / DT; n++) {
    const speed = n * DT < 3 ? 0 : n * DT < 15 ? 70 : -110
    hero.px += speed * DT; hero.x = Math.floor(hero.px / S)
    if (hero.x === 36) { hero.px += Math.sign(speed) * 40; hero.x = Math.floor(hero.px / S) }
    for (const e of [guard, wolf, lord]) step(e, state)
    if (n === 300 || n === 600 || n === 1200) seen.push([guard, wolf, lord].map(e => [Math.round(e.px), Math.round(e.py), e.ai.mode, e.hp]))
  }
  assert.deepEqual(seen, [
    [[938, 650, 'chase', 4], [720, 264, 'patrol', 3], [939, 661, 'chase', 9]],
    [[1112, 646, 'patrol', 4], [631, 313, 'patrol', 3], [764, 687, 'patrol', 16]],
    [[848, 504, 'patrol', 4], [631, 453, 'patrol', 3], [635, 573, 'patrol', 16]],
  ])
})
