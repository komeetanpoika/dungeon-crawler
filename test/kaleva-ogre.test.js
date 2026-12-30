// The ogre's day, his hammer, and the Mountain King's drum (renderer/pocket/life-mountain.js). A day is 360 s of play:
// dawn at 72, dusk at 252. He hammers at the smelter, sleeps by his fire 62 rows north of it, and is 57 s on the way.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived, land } from './helpers/life.js'
import { heroHookSpies } from './helpers/hero-state.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { ogreWay, ogreAt } from '../renderer/pocket/life-mountain.js'
import { pathOf } from '../tools/pocket/life-checks.mjs'
import { canStep, onGround, stepsFrom } from '../renderer/systems/ground.js'
import { hasLineOfSight, weaponContents } from '../renderer/systems/entities.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { isAsleep } from '../renderer/systems/afflict.js'
import { noticed, homing } from '../renderer/systems/brain.js'
import { canMoveTo, buildNavGrid, findPath } from '../renderer/systems/nav.js'
import { RECIPES, falloffGain } from '../renderer/render/audio.js'
import { posedHead, drawnTop, updateMonsterPose, entityPose } from '../renderer/systems/monsters.js'

let way = null
before(async () => { await ready(); way = ogreWay(land(0).regions.mountain.map) })

const S = 32, NAME = 'mountain/smelter/ogre-1', SMELTER = [92, 220], BED = [85, 158]
const mid = ([x, y]) => ({ px: x * S + 16, py: y * S + 16 }), apart = (a, b) => Math.hypot(a.px - b.px, a.py - b.py)
const tile = p => [Math.floor(p.px / S), Math.floor(p.py / S)]
const ogre = w => w.at(NAME), spot = ({ px, py }) => ({ px, py })
const shoot = (w, n = 1) => { ogre(w).hp -= n; return w }
const nearest = w => way.points.reduce((b, p, k) => (apart(p, ogre(w)) < apart(way.points[b], ogre(w)) ? k : b), 0)
// the party goes after him on his way home, so many of its tiles behind him, as soon as he has gone so many; or before him
const follow = (w, tiles) => { const i = nearest(w); if (i >= tiles) w.put(...tile(way.points[i - tiles])) }
const lead = (w, tiles) => w.put(...tile(way.points[nearest(w) + tiles]))
const hammer = w => w.cue('ogre-hammer'), drum = w => w.cue('king-drum')

describe('where the ogre is, by the clock alone', () => {
  it('works by day, sleeps by night, and walks between the two at dusk and at dawn', () => {
    const at = c => ogreAt(way, c)
    assert.deepEqual([200, 252, 320, 10, 72, 140].map(c => at(c).doing), ['work', 'walk', 'sleep', 'sleep', 'walk', 'work'])
    for (const [c, post] of [[200, SMELTER], [252, SMELTER], [320, BED], [10, BED], [72, BED], [140, SMELTER]]) assert.ok(apart(at(c), mid(post)) < 1, `${c}: ${tile(at(c))}`)
    // 25 s on the way at 50 px a second, from the one place and from the other
    assert.ok(Math.abs(at(277).walked - 1250) < 1 && Math.abs(way.length - at(97).walked - 1250) < 1, `${at(277).walked} ${at(97).walked} of ${way.length}`)
    assert.ok(way.length > 62 * S && way.length < 100 * S, `${way.length / S} tiles`)
  })
  it('goes by a way his body fits through, step by step', () => {
    const { map } = land(0).regions.mountain
    for (const [i, p] of way.points.entries()) {
      const [x, y] = tile(p)
      assert.ok(canMoveTo(map, p.px, p.py, 16), `${x},${y}`)
      if (i) { const [u, v] = tile(way.points[i - 1]); assert.ok(Math.max(Math.abs(x - u), Math.abs(y - v)) === 1 && canStep(map, u, v, x - u, y - v), `${u},${v} to ${x},${y}`) }
    }
  })
  it('stands there whenever the game is gone on with, and the party beside him', () => {
    const text = JSON.parse(lived({ where: 'mountain', at: [88, 176] }).text())
    for (let clock = 0; clock < 360; clock += 30) {
      const at = ogreAt(way, clock), [x, y] = tile(at)
      Object.assign(text, { clock }); text.life.at = { x: x + 6, y: y + 7 }
      const w = lived({ text: JSON.stringify(text) })
      w.frame()
      assert.ok(apart(ogre(w), at) < 3, `${clock}: ${tile(ogre(w))}, not ${tile(at)}`)
      assert.equal(isAsleep(ogre(w)), at.doing === 'sleep', `${clock}`)
    }
  })
  it('is there when the party comes back to the mountain', () => {
    const w = lived({ where: 'mountain', clock: 200 })
    w.run(1).walkOut()
    w.save.clock = 330; w.run(1).walkIn(); w.run(0.1)
    assert.ok(apart(ogre(w), mid(BED)) < 1 && isAsleep(ogre(w)), `${tile(ogre(w))}`)
  })
})

describe('his hammer', () => {
  it('falls every 2.4 s while he works, and is heard from 38 tiles, but nowhere on the path', () => {
    const w = lived({ where: 'mountain', at: [130, 220], clock: 181 })
    w.run(24)
    assert.equal(hammer(w), 10)
    const { far } = RECIPES['ogre-hammer'], loud = (x, y) => falloffGain(apart(mid([x, y]), mid(SMELTER)), far)
    assert.ok(loud(130, 220) > 0 && loud(100, 224) > 0.7 && loud(137, 220) === 0)
    assert.ok(pathOf(land(0), 'mountain').way.every(([x, y]) => loud(x, y) === 0))
  })
  it('shows him striking, and hurts nobody', () => {
    const w = lived({ where: 'mountain', at: [99, 222], clock: 181 })
    const health = () => Object.values(w.state.party.members).reduce((all, b) => all + b.hp, 0), whole = health()
    let blows = 0, was = null
    w.mortal = true
    w.run(6, () => { const a = ogre(w).attack; if (a && a !== was) blows++; was = a })
    assert.deepEqual([blows, noticed(ogre(w))], [2, false])             // (at 182.4 and at 184.8)
    // (whoever steps beside him just as it falls is not hit by that one, but by the next)
    for (let n = 0; n < 90 && !ogre(w).attack; n++) w.frame()
    w.put(93, 220).run(0.2); assert.equal(health(), whole)
    w.run(1); assert.ok(health() < whole)
  })
  it('is still on the way, asleep, and while he fights', () => {
    const w = lived({ where: 'mountain', at: [130, 220], clock: 252 })
    w.run(20); assert.equal(hammer(w), 0)
    w.save.clock = 330; w.run(10); assert.equal(hammer(w), 0)
    const v = lived({ where: 'mountain', at: [96, 220], clock: 181 })
    v.run(10)
    assert.ok(noticed(ogre(v)))
    assert.ok(hammer(v) <= 1, `${hammer(v)}`)
  })
})

describe('asleep', () => {
  it('he notices nobody three and a half tiles off, and whoever comes nearer than three', () => {
    const w = lived({ where: 'mountain', at: [88, 160], clock: 330 })   // 3.6 tiles
    w.run(20, () => assert.ok(isAsleep(ogre(w)) && !noticed(ogre(w))))
    assert.ok(apart(ogre(w), mid(BED)) < 1)
    w.put(87, 160).run(1)                                               // 2.8 tiles
    assert.ok(!isAsleep(ogre(w)) && noticed(ogre(w)))
  })
  it('a shot from afar wakes him for ten seconds; then he sleeps again, whole', () => {
    const w = shoot(lived({ where: 'mountain', at: [95, 159], clock: 320 }).run(1), 3)
    w.run(0.2)
    w.run(9.5, () => assert.ok(!isAsleep(ogre(w))))
    assert.equal(ogre(w).hp, 77)
    w.run(1)
    assert.ok(isAsleep(ogre(w)) && ogre(w).hp === 80 && apart(ogre(w), mid(BED)) < 1)
  })
  it('he gets up at dawn and goes to work', () => {
    const w = lived({ where: 'mountain', at: [84, 150], clock: 70 })
    w.run(1); assert.ok(isAsleep(ogre(w)))
    w.run(6)                                                            // 77 s: five on the way
    assert.ok(!isAsleep(ogre(w)) && !(ogre(w).stunTimer > 0) && apart(ogre(w), ogreAt(way, 77)) < 3 && apart(ogre(w), mid(BED)) > 6 * S, `${tile(ogre(w))}`)
  })
})

describe('to look at, asleep', () => {
  const pose = w => { updateMonsterPose(ogre(w), 1 / 30); return entityPose(ogre(w)) }
  it('he sits, and is up again as soon as he is awake', () => {
    const w = lived({ where: 'mountain', at: [95, 159], clock: 320 })
    w.run(1); assert.ok(pose(w).drop > 0 && pose(w).still && posedHead(ogre(w), S).y < 0)
    const top = drawnTop(ogre(w), S)                                    // (where his health bar is)
    assert.ok(top < posedHead(ogre(w), S).y)
    shoot(w).frame(); assert.ok(!pose(w).drop && !pose(w).still && posedHead(ogre(w), S) === null)
    assert.ok(drawnTop(ogre(w), S) < top - 10, `${top} asleep, ${drawnTop(ogre(w), S)} awake`)
    w.run(12); assert.ok(pose(w).still)
    w.save.clock = 71; w.run(3); assert.ok(!pose(w).still)
  })
  it('his hammer lies away from the fire, whichever way he came', () => {
    const w = lived({ where: 'mountain', at: [110, 216], clock: 251 })
    let west = 0
    w.run(62, () => { if (Math.cos(pose(w).facing) < 0) west++; follow(w, 12) })
    assert.ok(west > 100 && isAsleep(ogre(w)))
    assert.equal(pose(w).facing, 0)
  })
})

describe('disturbed', () => {
  it('at dusk he fights on, and goes where the hour says when it is over', () => {
    const w = lived({ where: 'mountain', at: [96, 220], clock: 245 })
    w.run(15)                                                           // 260: he would be 400 px on his way
    assert.ok(noticed(ogre(w)) && apart(ogre(w), w.lead) < 3 * S)
    w.put(110, 216).run(13)                                             // 18 tiles off, behind the wall: he looks, and gives up
    assert.ok(!noticed(ogre(w)))
    let last = spot(ogre(w)), most = 0
    w.run(45, () => { const now = spot(ogre(w)); most = Math.max(most, apart(now, last)); last = now; follow(w, 12) })
    assert.ok(most <= 62 / 30 + 0.01 && most > 61 / 30, `${most * 30} px a second`)
    w.run(35, () => follow(w, 12))
    assert.ok(isAsleep(ogre(w)) && apart(ogre(w), mid(BED)) < 1, `${tile(ogre(w))} at ${w.save.clock}`)
  })
  it('followed home he is never anywhere but a step further on', () => {
    const w = lived({ where: 'mountain', at: [110, 216], clock: 251 })
    let last = spot(ogre(w)), most = 0
    w.run(62, () => { const now = spot(ogre(w)); most = Math.max(most, apart(now, last)); last = now; follow(w, 12) })
    assert.ok(most <= 50 / 30 + 0.01, `${most * 30} px a second`)
    assert.ok(isAsleep(ogre(w)) && w.pocket.where === 'mountain')
  })
  it('rooted or stunned he stays where he is, and goes on when he can', () => {
    for (const held of ['rootTimer', 'stunTimer']) {
      const w = lived({ where: 'mountain', at: [110, 216], clock: 251 })
      w.run(10, () => follow(w, 12))
      const at = spot(ogre(w))
      w.run(3, () => { ogre(w)[held] = 0.5 })
      assert.ok(apart(ogre(w), at) < 3, `${held}: ${apart(ogre(w), at)} px on`)
      ogre(w)[held] = 0
      w.run(12, () => follow(w, 12))
      assert.ok(apart(ogre(w), at) > S, held)
    }
  })
  it('whoever runs ahead to his fire sees him come home', () => {
    const w = lived({ where: 'mountain', at: [96, 220], clock: 245 }), from = []
    w.run(60)                                                           // fought at the smelter until it is night
    w.put(84, 150)                                                      // 70 rows from there, 8 from his bed
    w.run(35, () => from.push(apart(ogre(w), w.lead) / S))
    assert.ok(from[1] > 24 && from[1] < 45, `${from[1]} tiles off, two frames on`)
    assert.ok(from.every((d, i) => i < 2 || Math.abs(d - from[i - 1]) * S <= 62 / 30 + 0.01))
    assert.ok(isAsleep(ogre(w)) && apart(ogre(w), mid(BED)) < 1, `${tile(ogre(w))}`)
  })
  it('out of everybody\'s sight he is back at once, from off his way too', () => {
    // (drawn away along his way, and to the other side, where the smelter is still what lies nearest)
    for (const at of [[96, 220], [89, 223]]) {
      const w = lived({ where: 'mountain', at, clock: 180 })
      w.run(5).put(121, 216)                                            // 25 tiles from him
      w.run(5); assert.ok(!noticed(ogre(w)) && apart(ogre(w), mid(SMELTER)) > S, `${tile(ogre(w))}`)
      let last = spot(ogre(w)), leap = 0
      w.run(9, () => { const now = spot(ogre(w)); leap = Math.max(leap, apart(now, last)); last = now })
      assert.ok(leap > S && apart(ogre(w), mid(SMELTER)) < 1, `${tile(ogre(w))}, ${leap} px at once`)
    }
  })
  it('led off along his way he turns where his ground ends, and is whole and at his day again once he is back on the way', () => {
    const w = lived({ where: 'mountain', at: [96, 220], clock: 130 }), e = ogre(w)
    w.run(25, () => lead(w, 5))
    assert.ok(noticed(e) && nearest(w) > 25, `${nearest(w)} tiles on`)
    const { map } = w.state, W = map[0].length
    const off = [...stepsFrom(map, e.x, e.y, 30).keys()].map(i => [i % W, Math.floor(i / W)]).find(([x, y]) => !onGround(e.ground, x, y) && Math.hypot(x - e.x, y - e.y) < 24 &&
      [...stepsFrom(map, x, y, 3).keys()].some(i => onGround(e.ground, i % W, Math.floor(i / W)) && hasLineOfSight(map, y, x, Math.floor(i / W), i % W)))
    assert.ok(off, 'a place beside his ground')
    e.hp = 60
    // (the party goes there a few tiles before him, and stops beside his ground)
    const there = findPath(buildNavGrid(map), w.lead.x, w.lead.y, ...off, 1)
    let back = 0, whole = null
    for (let n = 0; n < 60 * 30 && !whole; n++) {
      if (there.length && apart(w.lead, e) < 5 * S) { const t = there.shift(); w.put(t.x, t.y) }
      w.frame()
      if (homing(e)) back += 1 / 30
      if (e.hp === 80) whole = tile(e)
    }
    assert.equal(there.length, 0)
    assert.ok(back > 0 && back < 14, `${back} s on the way back`)
    assert.ok(whole && Math.min(...way.points.map(p => Math.hypot(p.x - whole[0], p.y - whole[1]))) <= 3, `${whole}`)
  })
  it('his two chests can be opened while he is at the other place', () => {
    const w = lived({ where: 'mountain', at: [97, 159], clock: 200 })
    w.open('mountain/ogre/chest').run(3)
    assert.ok(w.at('mountain/ogre/chest').opening && !noticed(ogre(w)) && apart(ogre(w), mid(SMELTER)) < 1)
    w.put(130, 220); w.save.clock = 330; w.run(1).put(103, 217)
    w.open('mountain/smelter/chest').run(3)
    assert.ok(w.at('mountain/smelter/chest').opening && isAsleep(ogre(w)) && apart(ogre(w), mid(BED)) < 1)
  })
  // (a blade puts a copy of whoever it strikes in its place, with less health: hero-swing.js)
  for (const [met, clock, at] of [['at work', 200, [92, 224]], ['asleep', 330, [88, 161]]]) it(`a blade that meets him ${met} hurts him where he stands, stroke by stroke, until his fire burns blue`, () => {
    const w = lived({ where: 'mountain', at, clock }), { hooks } = heroHookSpies()
    w.run(1).lead.weapon = itemFromContents({ type: 'weapon', ...weaponContents('hatchet') })
    for (let left = 79; left >= 0; left--) {
      const was = spot(ogre(w))
      Object.assign(w.put(ogre(w).x, ogre(w).y).lead, { px: was.px, py: was.py - 12, facing: 'north' })   // (at his feet)
      heroSwing(w.state, w.lead, resolveCharge('hatchet', 0), null, hooks)
      w.run(0.2)
      assert.equal(ogre(w)?.hp ?? 0, left)
      assert.ok(!left || apart(ogre(w), was) < 2 * S, `${tile(was)} to ${ogre(w) && tile(ogre(w))}, ${left} left`)
    }
    assert.ok(NAME in w.life.record.gone && w.at('mountain/ogre/fire').blue)
  })
  it('dead, he is neither heard nor seen again', () => {
    const w = lived({ where: 'mountain', at: [130, 220], clock: 181 }).kill(NAME)
    w.run(30)
    assert.deepEqual([hammer(w), w.list(NAME)], [0, null])
  })
})

describe('the King\'s drum', () => {
  const HALL = [['rumpali', 'mountain/hall/rumpali-1'], ['King', 'mountain/hall/vuorenkuningas-1']]
  it('is heard from the split boulder on, louder the nearer, and not at the first fire nor in the bowl', () => {
    const { far } = RECIPES['king-drum'], { px, py } = lived({ where: 'mountain' }).at('mountain/hall/rumpali-1')
    const loud = (x, y) => falloffGain(apart(mid([x, y]), { px, py }), far)
    assert.deepEqual([loud(229, 448), loud(224, 234)], [0, 0])
    assert.ok(loud(262, 342) > 0.2 && loud(312, 363) > 0.4 && loud(406, 326) > 0.95, `${loud(262, 342)} ${loud(312, 363)} ${loud(406, 326)}`)
  })
  it('beats three times in every five seconds, wherever on the mountain the party is', () => {
    const w = lived({ where: 'mountain', at: [262, 342], clock: 181 })
    w.run(20); assert.equal(drum(w), 12)
    const v = lived({ clock: 181 })
    v.run(10); assert.equal(drum(v), 0)
  })
  it('beats on over midnight', () => {
    const w = lived({ where: 'mountain', at: [262, 342], clock: 357 })
    w.run(5); assert.equal(drum(w), 3)
  })
  for (const [who, name] of HALL) it(`is silent once the ${who} is dead, and after a save too`, () => {
    const w = lived({ where: 'mountain', at: [262, 342], clock: 181 }).kill(name)
    const before = drum(w)
    w.run(10); assert.equal(drum(w), before)
    const v = lived({ text: w.text() })
    v.run(10); assert.equal(drum(v), 0)
  })
  it('gives way to the drum he fights to', () => {
    const w = lived({ where: 'mountain', at: [405, 326], clock: 181 })
    w.run(2)
    const heard = drum(w)
    w.run(5)
    assert.deepEqual([drum(w), w.cue('drum') > 5], [heard, true])
  })
})
