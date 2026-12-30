// The drowned captain on his round of the strand's dry bay, his bell and his three chests; and the sword in the salt of
// the white gate, which raises three (renderer/pocket/life-strand.js, life-hours.js). A day is 360 s of play.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { land, lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { entriesOf } from '../renderer/pocket/life-list.js'
import { captainsWay, captainAt } from '../renderer/pocket/life-strand.js'
import { homing, noticed } from '../renderer/systems/brain.js'
import { hurtCreature } from '../renderer/systems/creatures.js'
import { onGround, stepsFrom } from '../renderer/systems/ground.js'
import { isWalkable } from '../renderer/systems/entities.js'
import { canMoveTo, dropNav } from '../renderer/systems/nav.js'
import { makeItem, addItem } from '../renderer/systems/inventory.js'
import { RECIPES } from '../renderer/render/audio.js'
import { pathOf, seesPath } from '../tools/pocket/life-checks.mjs'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const S = 32, PLACE = Object.fromEntries(LIFE.strand.places.map(p => [p.id, p])), ROUND = PLACE.captain.round
const CREW = [1, 2, 3, 4].map(n => `strand/captain/ghost-${n}`), [HE] = CREW, BEHIND = [0, 1.6, 3, 4.4]
const mid = ([x, y]) => ({ px: x * S + 16, py: y * S + 16 }), apart = (a, b) => Math.hypot(a.px - b.px, a.py - b.py)
const spot = ({ px, py }) => ({ px, py }), tile = p => [Math.floor(p.px / S), Math.floor(p.py / S)]
const strand = (at, more) => lived({ where: 'strand', at, clock: 200, sea: 5, ...more })
const on = w => lived({ text: w.text() })   // gone on with
const AWAY = PLACE.boats.stand, NEAR = [297, 277]
let way = null, path = null
before(async () => {
  await ready()
  path = pathOf(makeKaleva(storedLand()), 'strand')
  const { map } = land(5).regions.strand
  dropNav(map)
  way = captainsWay(map)
})
// where the hour has the one of that rank
const hour = (w, rank = 0) => captainAt(way, w.life.record.day, w.save.clock, rank)
const off = (w, rank = 0) => apart(w.at(CREW[rank]), hour(w, rank))

describe('the drowned captain\'s round', () => {
  it('is one way round by all its points, wide enough for him, and all of it his ground', () => {
    const { map } = land(5).regions.strand, { ground } = strand(AWAY).at(HE)
    for (const [x, y] of ROUND) assert.ok(way.points.some(p => p.x === x && p.y === y), `${x},${y}`)
    assert.deepEqual([way.points[0].x, way.points[0].y], [way.points.at(-1).x, way.points.at(-1).y])
    for (const [i, p] of way.points.entries()) {
      assert.ok(canMoveTo(map, p.px, p.py, 10) && onGround(ground, p.x, p.y), `${p.x},${p.y}`)
      if (i) assert.ok(apart(p, way.points[i - 1]) < 1.5 * S)
    }
    assert.ok(way.length > 250 * S && way.length < 350 * S, `${way.length / S} tiles`)
  })
  it('his ground comes nowhere within 14 steps of the path', () => {
    const { at, w: gw, bits } = strand(AWAY).at(HE).ground
    let near = Infinity, n = 0
    bits.forEach((is, i) => { if (is) { n++; near = Math.min(near, path.off[(at.y + Math.floor(i / gw)) * path.w + at.x + i % gw]) } })
    assert.ok(near >= 14 && n > 2000, `${near} steps, ${n} tiles`)
    const { map } = land(5).regions.strand, sees = []
    bits.forEach((is, i) => { const x = at.x + i % gw, y = at.y + Math.floor(i / gw); if (is && seesPath(map, path, x, y, { band: 6, far: 10 })) sees.push([x, y]) })
    assert.deepEqual(sees, [], 'nor does anybody on it see somebody there')
  })
  it('he goes at 50 px a second, his ghosts 1.6, 3 and 4.4 tiles behind him, and time does not jump at midnight or at dawn', () => {
    const w = strand(AWAY)
    for (const [day, clock, day2, clock2] of [[0, 359.99, 0, 0.01], [0, 71.99, 1, 72.01], [3, 200, 3, 200.02]]) assert.ok(apart(captainAt(way, day, clock, 0), captainAt(way, day2, clock2, 0)) < 1.5, `${day} ${clock}`)
    assert.ok(Math.abs(apart(captainAt(way, 0, 200, 0), captainAt(way, 0, 200.1, 0)) - 5) < 0.6)
    w.run(0.2)
    for (const [rank, n] of CREW.entries()) {
      assert.ok(off(w, rank) < 3, `${n}: ${off(w, rank)} px off`)
      assert.ok(apart(w.at(n), w.at(HE)) <= BEHIND[rank] * S + 3)
    }
  })
})

describe('where he is', () => {
  it('follows from the hour, seen or not, left and gone on with', () => {
    let w = strand(AWAY).run(20)
    assert.ok(off(w) < 3)
    w.save.clock = 340; w.run(30)
    assert.ok(w.save.clock < 20 && off(w) < 3, 'over midnight')
    w.save.clock = 71; w.run(3)
    assert.ok(w.life.record.day === 1 && off(w) < 3, 'over dawn')
    w = on(w); w.run(0.1)
    assert.ok(off(w) < 3 && off(w, 3) < 3, 'gone on with')
    w.walkOut(); w.save.clock = 180; w.run(1).walkIn('strand'); w.run(0.1)
    assert.ok(off(w) < 3, 'come back to')
  })
  it('goes once round, seen all the way by a party that keeps its distance, and never off his ground', () => {
    const w = strand(NEAR, { clock: 80 }), left = new Set(ROUND.map(([x, y]) => `${x},${y}`))
    const { map } = w.state, W = map[0].length
    // (the party stands 9 to 12 tiles from him where it can, which is beyond his sight and on the screen)
    const keep = () => {
      const e = w.at(HE), d = Math.hypot(w.lead.x - e.x, w.lead.y - e.y)
      if (d >= 9 && d <= 14) return
      const i = [...stepsFrom(map, e.x, e.y, 24).keys()].find(i => { const x = i % W, y = Math.floor(i / W); return CREW.every(n => { const o = w.at(n), k = Math.hypot(x - o.x, y - o.y); return k >= 9 && k <= 17 }) })
      if (i) w.put(i % W, Math.floor(i / W))
    }
    keep()
    let last = CREW.map(n => spot(w.at(n))), most = 0
    w.run(way.length / 50 + 5, () => {
      for (const [rank, n] of CREW.entries()) {
        const e = w.at(n), now = spot(e)
        most = Math.max(most, apart(now, last[rank])); last[rank] = now
        assert.ok(onGround(e.ground, e.x, e.y) && !noticed(e), `${n} at ${e.x},${e.y}, ${e.ai.mode}`)
      }
      left.delete(tile(last[0]).join()); keep()
    })
    assert.deepEqual([...left], [])
    assert.ok(most <= 50 / 30 + 0.1, `${most * 30} px a second`)
    assert.ok(off(w) < 3)
  })
})

describe('met', () => {
  // the party two tiles before him on his way
  const meet = (w, tiles = 3) => { const e = w.at(HE), k = way.points.reduce((b, p, i) => (apart(p, e) < apart(way.points[b], e) ? i : b), 0), p = way.points[(k + tiles) % (way.points.length - 1)]; return w.put(p.x, p.y) }
  it('he fights, and his ghosts with him', () => {
    const w = strand(NEAR).run(0.1)
    meet(w).run(3)
    assert.ok(noticed(w.at(HE)), w.at(HE).ai.mode)
    assert.ok(CREW.filter(n => noticed(w.at(n))).length >= 2)
    for (const n of CREW) assert.ok(apart(w.at(n), w.at(HE)) < 9 * S, `${n} has gone on without him`)
  })
  it('he turns back at the edge of his ground when the party runs to the path', () => {
    const w = strand(NEAR).run(0.1)
    meet(w).run(1)
    // to the nearest tile of the path, on foot
    const { map } = w.state, W = map[0].length, i = [...stepsFrom(map, w.lead.x, w.lead.y, Infinity).keys()].find(i => path.off[i] === 0)
    let near = Infinity, chased = false
    const watch = () => { for (const n of CREW) { const e = w.at(n); chased ||= noticed(e); near = Math.min(near, path.off[e.y * path.w + e.x]); assert.ok(onGround(e.ground, e.x, e.y), n) } }
    w.walkTo(i % W, Math.floor(i / W), watch).run(8, watch)
    assert.ok(chased && near >= 7, `${near} steps`)
  })
  it('ten seconds after it he goes back to his way, and is whole there', () => {
    const w = strand(NEAR).run(0.1)
    meet(w).run(2)
    hurtCreature(w.state, w.at(HE), 5); w.at(HE).hp = Math.min(w.at(HE).hp, 19)
    // the party steps out of his sight, and stays in the neighbourhood
    const { map } = w.state, W = map[0].length, e0 = w.at(HE), i = [...stepsFrom(map, e0.x, e0.y, 60).keys()].find(i => { const d = Math.max(Math.abs(i % W - e0.x), Math.abs(Math.floor(i / W) - e0.y)); return d >= 20 && d <= 23 })
    w.put(i % W, Math.floor(i / W))
    let last = null, most = 0
    for (let n = 0; n < 60 * 30 && w.at(HE).hp < 24; n++) { w.frame(); const now = spot(w.at(HE)); if (last && Math.max(Math.abs(w.lead.x - w.at(HE).x), Math.abs(w.lead.y - w.at(HE).y)) <= 24) most = Math.max(most, apart(now, last)); last = now }
    assert.equal(w.at(HE).hp, 24)
    assert.ok(!noticed(w.at(HE)) && !homing(w.at(HE)))
    assert.ok(Math.min(...way.points.map(p => apart(p, w.at(HE)))) < S, 'on his way')
    assert.ok(most <= 6, `${most} px in one frame`)
  })
  it('is never moved before the party\'s eyes', () => {
    const steps = (w, frames) => { let last = CREW.map(n => w.at(n) && spot(w.at(n))), most = 0; for (let n = 0; n < frames; n++) { w.frame(); for (const [k, name] of CREW.entries()) { const now = spot(w.at(name)); if (Math.max(Math.abs(w.lead.x - w.at(name).x), Math.abs(w.lead.y - w.at(name).y)) <= 24) most = Math.max(most, apart(now, last[k])); last[k] = now } } return most }
    const seat = w => { const e = w.at(HE), { map } = w.state, W = map[0].length, i = [...stepsFrom(map, e.x, e.y, 40).keys()].find(i => CREW.every(n => { const o = w.at(n), d = Math.hypot(i % W - o.x, Math.floor(i / W) - o.y); return d >= 11 && d <= 20 })); return w.put(i % W, Math.floor(i / W)) }
    const a = seat(strand(NEAR).run(0.1)); a.save.clock = 70
    a.run(0.1)                                                          // (the clock was turned: he is where it says from here on)
    assert.ok(steps(seat(a), 200) <= 6, 'over a morning')
    const b = on(seat(strand(NEAR).run(0.1)))
    b.frame()
    assert.ok(steps(b, 200) <= 6, 'gone on with')
    const c = meet(strand(NEAR).run(0.1)).run(2)
    assert.ok(steps(c, 200) <= 6, 'in a fight')
  })
  it('fallen, the party finds him whole, and his ghosts that live', () => {
    const w = strand(NEAR).run(0.1)
    w.life.record.fire = 'strand/boats/fire'
    meet(w).run(2)
    w.kill(CREW[3])
    w.at(HE).hp = 7; w.at(CREW[1]).hp = 1
    w.fall(); w.run(0.2)
    assert.deepEqual(CREW.map(n => w.at(n)?.hp ?? 0), [24, 2, 2, 0])
    assert.ok(off(w) < 3 && off(w, 1) < 3)
  })
  it('his ghosts keep his round when he is dead', () => {
    const w = strand(AWAY).kill(HE).run(20)
    assert.equal(w.list(HE), null)
    for (const rank of [1, 2, 3]) assert.ok(off(w, rank) < 3)
    const v = on(w); v.run(1)
    assert.deepEqual([v.list(HE), off(v, 2) < 3], [null, true])
  })
})

describe('his bell', () => {
  const strokes = (w, seconds, each) => { const was = w.cue('ship-bell'), at = []; w.run(seconds, () => { if (w.cue('ship-bell') > was + at.length) at.push(w.t); each?.() }); return at }
  it('two strokes four times a minute, from where he is, heard 50 tiles off', () => {
    const at = strokes(strand(AWAY, { clock: 181 }), 60)
    assert.equal(at.length, 8)
    for (let i = 0; i < 8; i += 2) assert.ok(Math.abs(at[i + 1] - at[i] - 0.9) < 0.05, `${at}`)
    assert.ok(Math.abs(at[2] - at[0] - 15) < 0.05)
    assert.equal(RECIPES['ship-bell'].far, 50 * S)
  })
  it('none before the fifth ebb, none while they fight, and none when he is dead', () => {
    assert.equal(strokes(strand(AWAY, { sea: 4 }), 16).length, 0)
    assert.equal(strokes(strand(AWAY).kill(HE), 16).length, 0)
    const w = strand(NEAR, { clock: 181 }).run(0.1), e = w.at(HE)
    w.put(e.x + 2, e.y).run(1)
    assert.ok(noticed(w.at(HE)))
    assert.equal(strokes(w, 14.9, () => { const o = w.at(HE); w.put(o.x, o.y) }).length, 0)
  })
})

describe('his three chests', () => {
  it('hold what this game dealt, and the one that bites gets up and keeps to his ground', () => {
    for (const seed of [1, 2, 3]) {
      const list = entriesOf('strand', seed).filter(e => e.place === 'captain' && e.what === 'chest'), w = strand(AWAY, { seed })
      for (const e of list) if (!e.bites) assert.equal(w.at(e.name).contents.weaponType === 'mirror', e.holds.shield === 'mirror', e.name)
      const { name } = list.find(e => e.bites), held = w.at(name).contents
      w.save.clock = 200
      w.open(name)
      const e = w.at(name)
      assert.deepEqual([e.type, e.variant], ['monster', 'mimic'])
      assert.ok(e.ground.bits === w.at(HE).ground.bits)
      assert.deepEqual(e.loot, held)
    }
  })
})

const SWORD = 'strand/gate/rimeblade-1', RISEN = [1, 2, 3].map(n => `strand/gate/ghost-${n}`)
describe('the white gate', () => {
  const swords = w => w.lead.inventory.filter(i => i.payload?.weaponType === 'rimeblade' || i.weaponType === 'rimeblade').length + (JSON.stringify([w.lead.weapon ?? null, w.lead.loadouts ?? w.lead.stances ?? null]).includes('rimeblade') ? 1 : 0)
  const take = w => w.put(112, 313).run(0.2)
  it('the sword taken, three rise round the party, once', () => {
    const w = strand([113, 319])
    assert.deepEqual([w.list(SWORD), RISEN.filter(n => w.at(n))], ['strand', []])
    w.put(112, 313); let n = 0
    while (!w.at(RISEN[0])) { w.frame(); assert.ok(++n < 8) }
    assert.equal(w.list(SWORD), null)
    const three = RISEN.map(n => w.at(n)), { map } = w.state, turn = three.map(e => Math.atan2(e.py - w.lead.py, e.px - w.lead.px)).sort((a, b) => a - b)
    assert.equal(three.filter(Boolean).length, 3, 'all in one frame')
    for (const e of three) {
      const d = apart(e, w.lead) / S
      assert.ok(d >= 4 && d <= 6.5, `${d} tiles`)
      assert.ok(isWalkable(map[e.y][e.x].tile, map[e.y][e.x]) && !e.ground)
    }
    for (let i = 0; i < 3; i++) assert.ok((turn[(i + 1) % 3] - turn[i] + Math.PI * 2) % (Math.PI * 2) > Math.PI / 3, `${turn}`)
    assert.deepEqual([w.cue('bones-rise'), w.state.shockwaves.filter(s => s.py > 0).map(s => tile(s))], [1, three.map(e => tile(e))])
    w.run(2)
    assert.ok(RISEN.some(n => noticed(w.at(n))))
    w.kill(...RISEN).put(...AWAY).run(1)
    w.save.clock = 71.9; w.run(3)
    assert.deepEqual([RISEN.filter(n => w.at(n)), w.cue('bones-rise')], [[], 1])
    assert.deepEqual(RISEN.filter(n => on(w).at(n)), [])
  })
  it('laid down and taken up again, nobody rises', () => {
    const w = take(strand([113, 319])); w.kill(...RISEN).run(0.5)
    w.state.entities.push({ type: 'floating_item', contents: { type: 'weapon', weaponType: 'rimeblade' }, x: 120, y: 312, ...mid([120, 312]), progress: 1, duration: 1 })
    w.put(120, 312).run(1)
    assert.deepEqual([RISEN.filter(n => w.at(n)), w.cue('bones-rise')], [[], 1])
  })
  it('with a full bag the sword stays, and nobody rises', () => {
    const w = strand([113, 319])
    for (let n = 0; n < 200; n++) if (!addItem(w.lead, { ...makeItem('potion', 1), stackable: false })) break
    for (const b of w.party) b.weapon ??= { weaponType: 'hatchet' }
    const had = swords(w)
    take(w).run(1)
    if (w.list(SWORD) === null) assert.ok(swords(w) > had, 'it went into a hand')
    else assert.deepEqual(RISEN.filter(n => w.at(n)), [])
  })
  it('taken in the frame the game is left, or all three fall, they rise all the same, once, at the gate', () => {
    const taken = () => { const w = strand([113, 319]); w.life.record.fire = 'strand/boats/fire'; w.put(112, 313); while (w.list(SWORD)) w.frame(); assert.ok(!w.at(RISEN[0])); return w }
    const left = on(taken()); left.run(0.2)
    const fell = taken(); fell.fall(); fell.run(0.5)
    for (const w of [left, fell]) {
      assert.deepEqual(RISEN.filter(n => w.at(n)), RISEN)
      for (const n of RISEN) assert.ok(Math.hypot(w.at(n).x - 112, w.at(n).y - 312) < 12, `${n} at ${w.at(n).x},${w.at(n).y}`)
      assert.deepEqual(w.names().filter(n => RISEN.includes(n)), RISEN)
    }
  })
  it('left behind they stand at the gate', () => {
    const w = take(strand([113, 319])).run(3)
    w.put(...AWAY).run(0.2)
    for (const [i, n] of RISEN.entries()) { const [, x, y] = PLACE.gate.rise[i], e = w.at(n); assert.deepEqual([e.x, e.y, e.hp], [x, y, e.maxHp], n) }
    assert.deepEqual(RISEN.filter(n => on(w).at(n)), RISEN)
  })
})
