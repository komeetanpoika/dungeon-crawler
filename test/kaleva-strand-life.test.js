// The life of the Kalevanlinna map's strand (renderer/pocket/life.js, the list in renderer/data/kaleva-life.js) on its
// real land: who is there, that nobody leaves its ground, and what comes back. The seal folk: kaleva-court.test.js;
// the drowned captain and the white gate: kaleva-captain.test.js; Iku-Turso: kaleva-pier.test.js.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { entriesOf } from '../renderer/pocket/life-list.js'
import { onGround } from '../renderer/systems/ground.js'
import { noticed } from '../renderer/systems/brain.js'
import { pathOf } from '../tools/pocket/life-checks.mjs'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const { places } = LIFE.strand, PLACE = Object.fromEntries(places.map(p => [p.id, p])), LIST = entriesOf('strand', 1)
const strand = (id, more) => lived({ where: 'strand', at: PLACE[id].stand, clock: 200, ...more }).run(3)
const on = w => lived({ text: w.text() })   // gone on with
const here = w => w.names().filter(n => n.startsWith('strand/'))
const ALL = LIST.filter(e => !e.after).map(e => e.name).sort(), CREW = ALL.filter(n => /captain\/ghost/.test(n))
const dawn = w => { w.save.clock = 71.9; return w.run(0.2) }
const herring = w => w.lead.inventory.reduce((n, i) => n + (i.kind === 'herring' ? i.count ?? 1 : 0), 0)
const KIND = e => e.name.split('/')[2].replace(/-\d+$/, ''), SEALS = ['norppakauppias', 'norppalaulaja', 'norppavahti', 'mursu', 'kumistin']
before(ready)

describe('who is there', () => {
  it('everybody from the first frame, the captain and his among them, but for the three who rise', () => {
    for (const how of [{ where: 'strand' }, {}]) {
      const w = lived(how), there = w.everything().map(e => e.lifeKey).filter(n => n?.startsWith('strand/')).sort()
      assert.deepEqual([there, w.life.record.gone, w.life.later.map(e => e.name)], [ALL, {}, [1, 2, 3].map(n => `strand/gate/ghost-${n}`)])
    }
  })

  it('a game gone on with has them all, once', () => {
    assert.deepEqual(here(on(strand('boats')).run(3)), ALL)
  })
  it('and dead or taken they are not there again', () => {
    const dead = ['strand/captain/ghost-1', 'strand/whale/rantarapu-1'], w = strand('whale').kill(...dead)
    assert.deepEqual(here(on(w).run(3)), ALL.filter(n => !dead.includes(n)), 'the captain')
  })
})

describe('the strand is lived in', () => {
  it('each at its post, on a ground of its own, with its rounds on it', () => {
    const w = strand('boats')
    for (const entry of LIST.filter(e => !e.after)) {
      const { name, what, x, y, roam, ring } = entry, e = w.at(name)
      if (entry.round) { assert.ok(onGround(e.ground, x, y) && onGround(e.ground, e.x, e.y), name); continue }   // (he goes by the clock: kaleva-captain.test.js)
      assert.deepEqual([e.x, e.y], [x, y], name)
      if (e.maxHp === undefined || KIND(entry) === 'ikuturso') { assert.equal(e.ground, undefined, name); continue }   // (he has his lairs)
      assert.ok(onGround(e.ground, x, y), name)
      // (the walrus's home, and his gong's, is the middle of their ring: that is how each knows the other)
      const judge = ['mursu', 'kumistin'].includes(KIND(entry))
      assert.deepEqual(e.home, judge ? { x: ring[0], y: ring[1] } : { x, y }, name)
      if (KIND(entry) === 'mursu') assert.equal(e.ring, 5)
      for (const p of e.ai.patrolPoints ?? []) assert.ok(onGround(e.ground, p.x, p.y) && Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= roam, `${name}: ${p.x},${p.y}`)
      assert.equal(e.noRoll, true, name)
      if (SEALS.includes(KIND(entry))) assert.equal(what, 'who')
    }
  })

  it('on grounds that come nowhere within 7 steps of the path', () => {
    const w = strand('boats'), path = pathOf(makeKaleva(storedLand()), 'strand')
    for (const id of ['whale', 'court', 'wreckers', 'oldcrab', 'captain', 'islet']) {
      const { at, w: gw, bits } = w.at(`strand/${id}/${PLACE[id].who[0][0]}`).ground
      let near = Infinity
      bits.forEach((is, i) => { if (is) near = Math.min(near, path.off[(at.y + Math.floor(i / gw)) * path.w + at.x + i % gw]) })
      assert.ok(near >= 7, `${id}: ${near}`)
    }
  })

  it('with the strength the design gives', () => {
    const w = strand('boats'), hp = n => w.at(`strand/${n}`).maxHp
    assert.deepEqual(['whale/rantarapu-1', 'oldcrab/rantarapu-1', 'oldcrab/rantarapu-2', 'wreckers/guard-1', 'captain/ghost-1', 'captain/ghost-2', 'pier/ikuturso-1', 'court/mursu-1', 'way/rantarapu-3'].map(hp),
      [4, 16, 4, 4, 24, 2, 12, 30, 4])
    for (const n of ['oldcrab/rantarapu-1', 'captain/ghost-1']) assert.ok(w.at(`strand/${n}`).champion, `${n}: a great one`)
  })

  it('with what the list says in its chests', () => {
    const w = strand('boats'), inside = id => w.at(`strand/${id}`).contents
    assert.deepEqual([inside('whale/chest').gearType, inside('wreckers/chest').weaponType, inside('oldcrab/chest').gearType], ['breath', 'repeater', 'glass'])
    assert.equal([1, 2, 3].filter(n => inside(`captain/chest-${n}`).weaponType === 'mirror').length, 1)
    // (dealt anew for another game, and the same for the same: held against the list in kaleva-life-list.test.js)
    assert.deepEqual([1, 2, 3].map(n => !!w.at(`strand/captain/chest-${n}`).mimic), LIST.filter(e => e.name.startsWith('strand/captain/chest')).map(e => !!e.bites))
  })
})

describe('its people keep to their grounds', () => {
  const up = e => noticed(e) || (e.claws && e.claws.state !== 'buried')
  // (straight to where the first of them has its post, and then about there)
  for (const id of ['whale', 'wreckers', 'oldcrab', 'islet']) it(`whoever goes about there for 40 s: ${id}`, () => {
    const w = strand(id), after = new Set(), [, x, y] = PLACE[id].who[0], look = () => { for (const e of w.state.entities) if (e.ground) { if (up(e)) after.add(e.lifeKey); assert.ok(onGround(e.ground, e.x, e.y), `${e.lifeKey ?? e.type} at ${e.x},${e.y}`) } }
    w.walkTo(x, y, look); w.wander([x, y], 40, x, look)
    assert.ok([...after].some(n => n.startsWith(`strand/${id}/`)), 'somebody was after the party')
  })

  it('the wreckers beaten, their fire burns blue and the party wakes there', () => {
    const w = strand('wreckers'), fire = 'strand/wreckers/fire', who = PLACE.wreckers.who.map(([id]) => `strand/wreckers/${id}`)
    w.kill(...who.slice(1)); assert.ok(!w.at(fire).blue)
    w.kill(who[0]).run(1); assert.ok(w.at(fire).blue)
    w.standBy(fire).run(0.1)
    w.put(...PLACE.boats.stand)
    assert.equal(w.fall(), PLACE.wreckers.wakes)
    assert.ok(Math.max(Math.abs(w.lead.x - 300), Math.abs(w.lead.y - 331)) <= 2, `${w.lead.x},${w.lead.y}`)
    assert.deepEqual([on(w).at(fire).blue, who.filter(n => w.at(n))], [true, []])
  })

  it('the landing\'s fire and the tower\'s are blue from the first', () => {
    const w = strand('boats')
    for (const id of ['boats', 'tower']) {
      assert.ok(w.at(`strand/${id}/fire`).blue)
      w.standBy(`strand/${id}/fire`).run(0.1)
      assert.equal(w.fall(), PLACE[id].wakes)
    }
  })
})

describe('what the sea leaves', () => {
  it('is picked up, and lies there again in the morning, but not before the party\'s eyes', () => {
    const w = strand('court'), FISH = 'strand/shore/herring-3', { x, y } = w.at(FISH), had = herring(w)
    w.put(x, y).run(0.2)
    assert.deepEqual([w.list(FISH), herring(w)], [null, had + 1])
    w.put(x, y + 8); dawn(w).run(3)
    assert.equal(w.list(FISH), null, '8 tiles off')
    const v = on(w)
    assert.equal(v.list(FISH), null)
    v.put(...PLACE.boats.stand).run(3)
    assert.equal(v.list(FISH), 'strand')
    assert.deepEqual(here(on(v).run(3)), ALL)
  })
})

describe('in the morning', () => {
  it('the crabs of the path and of the islet are back, the camps\' never', () => {
    const w = strand('court'), crabs = LIST.filter(e => KIND(e) === 'rantarapu')
    w.kill(...crabs.map(e => e.name)).run(1)
    assert.deepEqual(crabs.filter(e => w.at(e.name)), [])
    dawn(w).run(3)
    assert.deepEqual(crabs.filter(e => w.at(e.name)).map(e => e.name), [...['islet/rantarapu-1', 'islet/rantarapu-2'], ...[1, 2, 3, 4, 5].map(n => `way/rantarapu-${n}`)].map(n => `strand/${n}`))
    assert.ok(crabs.filter(e => e.back).every(e => w.at(e.name).ground))
  })
})

describe('the cheat next', () => {
  it('goes through the strand\'s eleven', () => {
    const w = lived({ where: 'strand' }).run(3)
    for (const p of places) {
      w.next()
      assert.deepEqual([w.pocket.where, w.lead.x, w.lead.y], ['strand', ...p.stand], p.id)
      w.run(0.5)
      assert.deepEqual(LIST.filter(e => e.place === p.id && !e.after && !w.at(e.name)).map(e => e.name), [], p.id)
    }
    w.next().frame()
    assert.equal(w.pocket.where, 'mountain')
  })
})
