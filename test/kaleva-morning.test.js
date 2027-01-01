// What comes back on the Kalevanlinna map each morning, and what never does (renderer/pocket/life.js). A day is 360 s of
// play, dawn at 72 s of it.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived } from './helpers/life.js'
import { entriesOf } from '../renderer/pocket/life-list.js'

before(ready)

const day = w => w.life.record.day
const dawn = w => { w.save.clock = 71.9; return w.run(0.2) }
const on = w => lived({ text: w.text() })   // gone on with
const BACK = ['way/bat-1', 'way/bat-2', 'way/wolf-1', ...['boar-1', 'boar-2', 'deer-1', 'deer-2', 'deer-3', 'mouse-1', 'mouse-2'].map(b => `beasts/${b}`)].map(n => `mountain/${n}`).sort()

describe('a day', () => {
  it('is counted when the clock passes dawn, once', () => {
    const w = lived({ clock: 71 })
    w.run(0.9); assert.equal(day(w), 0)
    w.run(0.2); assert.equal(day(w), 1)
    w.run(5); assert.equal(day(w), 1)
    w.save.clock = 71.9; w.run(0.2); assert.equal(day(w), 2)
  })
  it('is not counted at midnight, nor for one who begins or goes on after dawn', () => {
    const w = lived({ clock: 359.5 })
    w.run(1); assert.ok(w.save.clock < 1); assert.equal(day(w), 0)
    const v = lived({ clock: 80 })
    v.run(1); assert.equal(day(v), 0)
    const u = on(dawn(v))
    u.run(1); assert.equal(day(u), 1)
  })
})

describe('in the morning', () => {
  // the party in the far corner by the den, a hundred tiles and more from every one of them but two
  it('the few on the path and the animals are back at their posts, whole', () => {
    const w = lived({ where: 'mountain', at: [404, 151], clock: 100 })
    const post = Object.fromEntries(BACK.map(n => [n, [w.at(n).x, w.at(n).y]]))
    w.kill(...BACK).run(10)
    assert.deepEqual(BACK.filter(n => w.at(n)), [], 'dead for the day')
    dawn(w).run(5)
    assert.deepEqual(w.names().filter(n => BACK.includes(n)), BACK, 'each, and each once')
    for (const n of BACK) { const e = w.at(n); assert.deepEqual([e.hp, Math.max(Math.abs(e.x - post[n][0]), Math.abs(e.y - post[n][1])) <= 5], [e.maxHp, true], n) }
    assert.deepEqual(Object.keys(w.life.record.gone), [])
  })

  it('whoever died after dawn waits for the next', () => {
    const w = dawn(lived({ where: 'mountain', at: [404, 151] }))
    w.kill('mountain/way/wolf-1').run(5)
    assert.equal(w.list('mountain/way/wolf-1'), null)
    dawn(w).run(5)
    assert.ok(w.at('mountain/way/wolf-1'))
  })

  // (as many are alive after that frame as before it)
  it('who dies in the very frame another comes back in is dead', () => {
    const w = lived({ where: 'mountain', at: [404, 151] })
    w.kill('mountain/way/wolf-1').run(1)
    w.save.clock = 71.9; w.frame()
    w.save.clock = 71.99; w.at('mountain/beasts/deer-1').hp = 0; w.frame()
    assert.deepEqual([w.list('mountain/way/wolf-1'), w.life.record.gone], ['mountain', { 'mountain/beasts/deer-1': 1 }])
  })

  // the wolf's post is 266,338
  it('nobody comes back before the party\'s eyes: not 23 tiles off, but 25 tiles off', () => {
    const w = lived({ where: 'mountain', at: [266, 361] })
    w.kill('mountain/way/wolf-1')
    dawn(w).run(5)
    assert.equal(w.list('mountain/way/wolf-1'), null, '23 tiles off')
    // (left like that and gone on with, he is still to come)
    const v = on(w)
    v.run(2); assert.equal(v.list('mountain/way/wolf-1'), null)
    v.put(266, 363).run(3)
    assert.ok(v.at('mountain/way/wolf-1'), '25 tiles off')
  })
  it('they come back while the party is on another map, too', () => {
    const w = lived({ where: 'mountain', at: [404, 151] })
    w.kill('mountain/way/wolf-1').put(266, 350).walkOut()
    dawn(w).run(3)
    assert.equal(w.list('mountain/way/wolf-1'), 'mountain')
  })

  // A mouth is one land on two maps, and the party looks into it from outside. (The mountain's mouse lives too far up its
  // mouth to be seen from there: 243,440. Here its post is 243,474, which is 195,74 outside, two tiles from the line.)
  it('in a mouth whoever is seen from outside waits as well, and comes back on the side the party is on', () => {
    const w = lived({ where: 'mountain' }), name = 'mountain/beasts/mouse-1', mouseFrom = w.life.by.get(name)
    w.life.by.set(name, { ...mouseFrom, y: 474, spawn: { ...mouseFrom.spawn, y: 474 } })
    w.kill(name).run(0.2).walkOut()
    w.put(195, 94)
    dawn(w).run(3)
    assert.deepEqual([w.pocket.where, w.list(name)], ['outside', null], '20 tiles off')
    w.put(191, 170).run(3)
    const mouse = w.at(name)
    assert.equal(w.list(name), 'outside')
    assert.ok(Math.max(Math.abs(mouse.x - 195), Math.abs(mouse.y - 74)) <= 5, `${mouse.x},${mouse.y}`)
  })

  it('no camp, no great one, no guardian and no chest is ever back', () => {
    const w = lived({ where: 'mountain', at: [234, 440] }), mine = entriesOf('mountain').filter(e => (e.what === 'who' && !e.spawn.safe) || e.what === 'chest').map(e => e.name)
    for (const n of mine) { const e = w.at(n); if (e.hp === undefined) e.opening = true; else e.hp = 0 }
    w.run(2)
    dawn(w).run(4); dawn(w).run(4)
    assert.deepEqual(mine.filter(n => w.at(n) && !w.at(n).opening), [])
    assert.equal(Object.keys(w.life.record.gone).length, mine.length)
  })

  it('each is back once, however often the game is left and gone on with', () => {
    let w = lived({ where: 'mountain', at: [404, 151] })
    w.kill('mountain/way/wolf-1', 'mountain/beasts/deer-2')
    w = on(w); w.run(2)
    assert.deepEqual([w.list('mountain/way/wolf-1'), w.list('mountain/beasts/deer-2')], [null, null])
    dawn(w); w = on(w); w.run(3)
    const names = w.names()
    assert.ok(names.includes('mountain/way/wolf-1') && names.includes('mountain/beasts/deer-2'))
    w = on(w); w.run(3)
    assert.deepEqual(w.names(), names)
    assert.equal(new Set(names).size, names.length)
  })
})
