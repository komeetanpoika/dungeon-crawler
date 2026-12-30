// The thieves of the Kalevanlinna map's marsh (renderer/systems/monsters/para.js with a ground and a den, and what
// renderer/pocket/life.js and life-save.js do with what they carry): one of the path runs home with one thing of the
// party's, and whatever happens on the way every thing is somewhere, once.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { onGround } from '../renderer/systems/ground.js'
import { WANTS } from '../renderer/systems/monsters/para.js'
import { addItem, makeItem } from '../renderer/systems/inventory.js'
import { makeFireZone } from '../renderer/systems/fire.js'

before(ready)
const PLACE = Object.fromEntries(LIFE.marsh.places.map(p => [p.id, p]))
const THIEVES = LIFE.marsh.way.filter(([, , , more]) => more).map(([id, x, y, { of, den }]) => ({ name: `marsh/way/${id}`, post: [x, y], witch: of, den }))
const [NEAR, FAR] = THIEVES   // (the way home: 97 tiles and 206)
const off = (e, [x, y]) => Math.hypot(e.x - x, e.y - y)
const dawn = w => { w.save.clock = 71.9; return w.run(0.2) }
const on = w => lived({ text: w.text() })   // gone on with

// How much of what a thief wants there is: in the bag, lying about, and in somebody's arms; what the list itself lays out
// is left out of it. In the game as it stands, and in what is written of it.
const n = c => (WANTS.includes(c?.type ?? c?.kind) ? c.count ?? 1 : 0), sum = list => list.reduce((a, b) => a + b, 0)
const food = w => sum(w.lead.inventory.map(n)) + sum(w.everything().map(e => (e.type === 'floating_item' ? (e.lifeKey ? 0 : n(e.contents)) : e.lootDropped ? 0 : n(e.loot))))
const foodIn = text => { const r = JSON.parse(text); return sum(r.body.inventory.map(n)) + sum(Object.values(r.life.lies).flat().map(e => n(e.contents))) + sum(Object.values(r.life.held ?? {}).map(n)) }
const pack = (w, ...kinds) => { w.lead.inventory = []; for (const [kind, count] of kinds) addItem(w.lead, makeItem(kind, count)); return w }

// The party by a thief's post with two potions, until it has one of them. (Nobody else is near.)
function robbed({ name, post: [x, y] }) {
  const w = pack(lived({ where: 'marsh', at: [x + 3, y], clock: 200 }), ['potion', 2])
  for (let i = 0; i < 300 && !w.at(name).loot; i++) w.frame()
  assert.deepEqual([w.at(name).loot, food(w)], [{ type: 'potion', amount: 4 }, 2])
  return w
}
// and after it, eight tiles behind, for `seconds` or until it is home
function after(w, name, seconds, each) {
  const trail = []
  w.run(seconds, () => {
    const e = w.at(name), last = trail.at(-1)
    if (!last || last[0] !== e.x || last[1] !== e.y) trail.push([e.x, e.y])
    if (trail.length > 8) w.put(...trail.at(-9))
    each?.(e)
  })
  return w
}

describe('a thief of the path', () => {
  for (const t of THIEVES) it(`takes one thing and runs all the way to its den: ${t.name}`, () => {
    const w = robbed(t)
    let home = null
    after(w, t.name, 60, e => { if (home === null && e.para.state === 'cower') home = w.t; assert.ok(onGround(e.ground, e.x, e.y), `${e.x},${e.y}`) })
    const e = w.at(t.name)
    assert.ok(home !== null && off(e, t.den) <= 2, `${e.x},${e.y}, ${e.para.state}`)
    assert.deepEqual([e.loot, food(w)], [{ type: 'potion', amount: 4 }, 2])
  })

  it('is there with it as soon as the party is 34 tiles away, or off the map', () => {
    for (const go of [w => w.put(...PLACE.shrine.stand).frame(), w => { w.walkOut() }]) for (const t of THIEVES) {
      const w = robbed(t)
      w.run(1); go(w)
      const e = w.at(t.name)
      assert.deepEqual([w.list(t.name), e.x, e.y, e.hp, e.loot], ['marsh', ...t.den, 2, { type: 'potion', amount: 4 }])
      assert.equal(food(w), 2)
    }
  })

  it('but not before the party\'s eyes: then it lies low where it is until they are gone', () => {
    const w = robbed(FAR)
    w.run(1)
    const { x, y } = w.at(FAR.name)
    w.put(212, 226).run(3)
    assert.deepEqual([w.at(FAR.name).x, w.at(FAR.name).y, food(w)], [x, y, 2])
    w.put(...PLACE.birch.stand).run(0.2)
    assert.deepEqual([w.at(FAR.name).x, w.at(FAR.name).y, food(w)], [...FAR.den, 2])
  })

  it('killed anywhere on its way it lets it fall, and the party has it back', () => {
    const w = after(robbed(FAR), FAR.name, 12), { x, y } = w.at(FAR.name)
    assert.ok(off({ x, y }, FAR.post) > 20 && off({ x, y }, FAR.den) > 20)
    w.kill(FAR.name)
    assert.deepEqual(w.state.entities.filter(e => e.type === 'floating_item' && !e.lifeKey && e.contents.type === 'potion').map(e => [e.x, e.y]), [[x, y]])
    w.run(1).put(x, y).run(0.5)
    assert.equal(w.list(FAR.name), null)
    assert.equal(sum(w.lead.inventory.map(n)), 2)
    assert.equal(foodIn(w.text()), 2)
  })

  it('keeps it in its den over a fall, a save and a morning, and nobody is at its post meanwhile', () => {
    const w = robbed(NEAR)
    w.life.record.fire = 'marsh/shrine/fire'
    w.run(1)
    w.fall()
    w.run(0.2)
    const holds = g => { const e = g.at(NEAR.name); return [e.x, e.y, e.loot, food(g), g.names().filter(x => x === NEAR.name).length] }, kept = [...NEAR.den, { type: 'potion', amount: 4 }, 2, 1]
    assert.deepEqual(holds(w), kept, 'fallen')
    let v = on(w)
    assert.deepEqual(holds(v), kept, 'gone on with')
    v.run(1); dawn(v).run(2)
    assert.deepEqual(holds(v), kept, 'in the morning')
    v = on(on(v))
    assert.deepEqual(holds(v), kept, 'and gone on with twice more')
    v.put(NEAR.den[0] - 6, NEAR.den[1]).run(3)
    assert.deepEqual([v.at(NEAR.name).para.state, off(v.at(NEAR.name), NEAR.den) <= 1], ['cower', true])
    v.kill(NEAR.name)
    assert.equal(food(v), 2)
  })

  it('left on the run when the game is closed it is in its den with it too', () => {
    const w = after(robbed(FAR), FAR.name, 6)
    assert.ok(off(w.at(FAR.name), FAR.den) > 30)
    assert.equal(foodIn(w.text()), 2)
    const v = on(w)
    assert.deepEqual([v.at(FAR.name).x, v.at(FAR.name).y, food(v)], [...FAR.den, 2])
  })

  it('with nothing to take it puts out its tongue, goes back to its post and tries again', () => {
    const w = pack(lived({ where: 'marsh', at: [NEAR.post[0] + 3, NEAR.post[1]], clock: 200 }), ['deadwood', 2])
    let back = false
    w.run(12, () => { const e = w.at(NEAR.name); back ||= e.para?.state === 'cower' && off(e, NEAR.post) <= 2 })
    assert.ok(back, 'at its post again')
    assert.ok(w.cue('raspberry') >= 2, `${w.cue('raspberry')} times`)
    assert.deepEqual(w.lead.inventory.map(i => [i.kind, i.count]), [['deadwood', 2]])
    w.put(...PLACE.shrine.stand).frame()
    assert.ok(off(w.at(NEAR.name), NEAR.post) <= 2 && !w.at(NEAR.name).loot)
  })

  it('gives up whoever walks away by the path, and never follows farther than its ground', () => {
    const w = pack(lived({ where: 'marsh', at: [NEAR.post[0] + 6, NEAR.post[1]], clock: 200 }), ['meat', 1])
    w.run(0.4)
    w.put(NEAR.post[0] + 24, NEAR.post[1] + 1)
    w.run(8, () => assert.ok(onGround(w.at(NEAR.name).ground, w.at(NEAR.name).x, w.at(NEAR.name).y)))
    assert.ok(off(w.at(NEAR.name), NEAR.post) <= 2)
  })
})

describe('in the morning', () => {
  it('there is a thief again at the post of one who died, while its witch lives', () => {
    const w = robbed(NEAR)
    w.kill(NEAR.name).put(...PLACE.shrine.stand).run(1)
    dawn(w).run(2)
    const e = w.at(NEAR.name)
    assert.deepEqual([e?.x, e?.y, e?.loot], [...NEAR.post, undefined])
  })
  it('and never one when she is dead, whichever of them died first', () => {
    for (const [first, second] of [[NEAR.name, NEAR.witch], [NEAR.witch, NEAR.name]]) {
      const w = lived({ where: 'marsh', at: PLACE.shrine.stand, clock: 200 })
      w.kill(first).kill(second)
      dawn(w).run(2); dawn(w).run(2)
      assert.equal(w.list(NEAR.name), null)
      assert.equal(on(w).run(2).list(NEAR.name), null)
    }
  })
  it('... not even when she dies while it was only waited for the party to look away', () => {
    const w = lived({ where: 'marsh', at: [NEAR.post[0] + 5, NEAR.post[1]], clock: 200 })
    w.kill(NEAR.name)
    dawn(w).run(1)
    assert.equal(w.list(NEAR.name), null, 'the party stands by')
    w.kill(NEAR.witch).put(...PLACE.shrine.stand).run(2)
    assert.equal(w.list(NEAR.name), null)
  })
})

describe('the thieves of a camp and those a witch knits', () => {
  const SIX = WANTS.map(kind => [kind, 5])
  // the party goes about in the coven with a bag of everything they want; what is written is looked at once a second
  const visit = (seconds, each) => {
    const w = pack(lived({ where: 'marsh', at: [209, 224], clock: 200 }), ...SIX)
    let next = 1
    w.wander([204, 229], seconds, 5, () => { each?.(w); if (w.t >= next) { next++; assert.deepEqual([food(w), foodIn(w.text())], [30, 30], `after ${w.t.toFixed(1)} s`) } })
    return w
  }
  it('lose nothing of it, whoever holds it when', () => {
    let held = new Set()
    const w = visit(40, g => { for (const e of g.state.entities) if (e.loot && e.hp > 0) held.add(e.summoned ? 'knitted' : e.lifeKey) })
    assert.ok(held.size >= 3 && held.has('knitted'), [...held].join())
    // one of them dies with it in the frame it is written in
    const thief = w.state.entities.find(e => e.loot && e.hp > 0)
    thief.hp = 0
    assert.equal(foodIn(w.text()), 30, 'dead and not yet buried')
    w.frame()
    assert.deepEqual([food(w), foodIn(w.text())], [30, 30], 'buried')
  })
  for (const [how, go] of [['34 tiles away', w => w.put(...PLACE.shrine.stand).frame()], ['off the map', w => w.walkOut()], ['fallen', w => { w.life.record.fire = 'marsh/shrine/fire'; w.fall(); w.run(0.2) }]]) it(`nor when the party is suddenly gone: ${how}`, () => {
    const w = visit(25), knitted = w.state.entities.filter(e => e.summoned && e.loot).length
    go(w)
    assert.ok(!w.everything().some(e => e.summoned), 'whoever was knitted is gone')
    assert.equal(food(w), 30, `${knitted} of them held something`)
    assert.equal(food(on(w)), 30)
  })
  it('one who was knitted lets it lie where it stood', () => {
    const w = visit(8), holder = () => w.state.entities.find(o => o.summoned && o.loot)
    for (let i = 0; i < 60 && !holder(); i++) w.wander([204, 229], 1, i)
    const e = holder()
    const { x, y } = e, before = w.lying().length
    w.put(...PLACE.shrine.stand).frame()
    const lies = w.lying()
    assert.ok(lies.length > before)
    assert.ok(w.state.entities.some(o => o.type === 'floating_item' && o.x === x && o.y === y))
  })
})

describe('a chest that bites', () => {
  it('up and about when the party goes, or when the game is left, is a chest again, and holds its thing once', () => {
    for (const [where, place, away] of [['marsh', 'marsh/chest/chest', PLACE.birch.stand], ['mountain', 'mountain/statue/chest', [224, 241]]]) {
      const w = lived({ where }), thing = JSON.stringify(w.at(place).contents)
      const is = (g, what) => assert.deepEqual([g.at(place).type, g.everything().filter(e => !e.lifeKey || e.lifeKey === place).flatMap(e => [e.contents, e.loot]).filter(c => JSON.stringify(c) === thing).length], [what, 1], `${place} ${what}`)
      w.open(place).run(0.5)
      is(w, 'monster')
      const text = w.text()
      w.put(...away).run(0.1)
      is(w, 'chest')
      for (const left of [w.text(), text]) is(on(lived({ text: left })), 'chest')
    }
  })
  it('dead and not yet buried when the game is left, what it held lies there', () => {
    for (const [where, place] of [['marsh', 'marsh/chest/chest'], ['mountain', 'mountain/statue/chest']]) {
      const w = lived({ where }), { x, y, contents } = w.at(place)
      w.open(place)
      const lies = g => g.listOf(where).filter(e => e.type === 'floating_item' && !e.lifeKey && JSON.stringify(e.contents) === JSON.stringify(contents)).map(e => Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) <= 2)
      w.at(place).hp = 0
      const text = w.text()
      w.frame()
      assert.deepEqual(lies(w), [true], 'buried')
      const v = lived({ text })
      assert.deepEqual([lies(v), v.list(place)], [[true], null], place)
    }
  })
  for (const how of ['a fireball', 'burning ground']) it(`killed by ${how} it lets its thing fall as by a blow, and is one kill`, () => {
    for (const [where, place, away] of [['marsh', 'marsh/chest/chest', [112, 251]], ['mountain', 'mountain/statue/chest', [412, 247]]]) {
      const w = lived({ where }), thing = JSON.stringify(w.at(place).contents)
      const lie = () => w.lying().filter(c => JSON.stringify(c) === thing).length
      w.open(place).frame()
      const e = w.at(place), before = lie()
      w.put(...away)
      if (how === 'a fireball') w.burst(e.x, e.y)
      else { e.hp = 1; w.state.fireZones.push({ ...makeFireZone([{ x: e.x, y: e.y }], 'melee'), tickTimer: 0 }) }
      w.frame()
      assert.deepEqual([w.list(place), lie() - before, w.kills], [null, 1, 1], place)
    }
  })
})
