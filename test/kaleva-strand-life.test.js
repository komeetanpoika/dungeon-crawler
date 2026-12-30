// The life of the Kalevanlinna map's strand (renderer/pocket/life.js, the list in renderer/data/kaleva-life.js) on its
// real land: whom each ebb brings, that nobody leaves its ground, and what comes back. The seal folk: kaleva-court.test.js;
// the drowned captain and the white gate: kaleva-captain.test.js; Iku-Turso: kaleva-pier.test.js.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { entriesOf } from '../renderer/pocket/life-list.js'
import { callEbb, startEbb } from '../renderer/pocket/kaleva-ebb.js'
import { onGround } from '../renderer/systems/ground.js'
import { noticed } from '../renderer/systems/brain.js'
import { pathOf } from '../tools/pocket/life-checks.mjs'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const { places } = LIFE.strand, PLACE = Object.fromEntries(places.map(p => [p.id, p])), LIST = entriesOf('strand', 1)
const strand = (id, sea = 5, more) => lived({ where: 'strand', at: PLACE[id].stand, clock: 200, sea, ...more })
const on = w => lived({ text: w.text() })   // gone on with
const here = w => w.names().filter(n => n.startsWith('strand/'))
const upTo = level => LIST.filter(e => (e.ebb ?? 0) <= level && !e.after).map(e => e.name).sort()
const dawn = w => { w.save.clock = 71.9; return w.run(0.2) }
const herring = w => w.lead.inventory.reduce((n, i) => n + (i.kind === 'herring' ? i.count ?? 1 : 0), 0)
const KIND = e => e.name.split('/')[2].replace(/-\d+$/, ''), SEALS = ['norppakauppias', 'norppalaulaja', 'norppavahti', 'mursu', 'kumistin']
before(ready)

describe('whom the ebbs bring', () => {
  it('before the first only the landing is there, and nobody else is taken for dead', () => {
    const w = lived({ where: 'strand' })
    assert.deepEqual(here(w), ['arrows-1', 'fire', 'herring-1', 'norppakauppias-1', 'norppalaulaja-1', 'norppavahti-1', 'potion-1'].map(n => `strand/boats/${n}`))
    w.run(5)
    assert.deepEqual([here(w), w.life.record.gone], [upTo(0), {}])
  })

  it('each brings its own when the view is home, one a frame, and nobody else\'s', () => {
    const w = lived({ where: 'strand' })
    for (let n = 1; n <= 5; n++) {
      let had = here(w).length, ran = 0
      w.ebb(n, () => { if (w.state.ebb) { ran++; assert.equal(here(w).length, had) } })
      assert.ok(ran > 100, `${ran} frames`)
      had = here(w).length
      // (the captain and his last, when his round is worked out)
      w.run(n === 5 ? 2.5 : 1.5, () => { const now = here(w).length; assert.ok(now - had <= 1, `${now - had} in one frame`); had = now })
      assert.deepEqual(here(w), upTo(n), `ebb ${n}`)
    }
    assert.deepEqual([w.life.record.gone, w.life.later.map(e => e.name)], [{}, [1, 2, 3].map(n => `strand/gate/ghost-${n}`)])
  })

  it('who died, and what was taken, does not come with the next', () => {
    const w = strand('whale', 1)
    w.kill('strand/whale/rantarapu-1', 'strand/way/rantarapu-1').ebb(2).run(1.5)
    assert.deepEqual(here(w), upTo(2).filter(n => !['strand/whale/rantarapu-1', 'strand/way/rantarapu-1'].includes(n)))
  })

  it('a game gone on with has what its level has, once', () => {
    for (let n = 0; n <= 5; n++) {
      const w = strand('boats', n)
      assert.deepEqual(here(w), upTo(n), `begun at ${n}`)
      assert.deepEqual(here(on(w)), upTo(n), `gone on with at ${n}`)
    }
  })
  it('written while the tiles turn, while the view is out, and in the frame after it is home', () => {
    for (const [t, level] of [[0.4, 0], [3, 1], [Infinity, 1]]) {
      const w = lived({ where: 'strand' })
      callEbb(w.state, w.pocket.regions.strand.tide)
      do w.frame(); while (w.state.ebb && w.state.ebb.t < t)
      assert.deepEqual(here(w), upTo(0), `${t} s`)
      const v = on(w)
      assert.deepEqual([v.pocket.regions.strand.tide.level, here(v), v.life.record.gone], [level, upTo(level), {}], `${t} s`)
    }
  })

  // (the captain's round is looked for as soon as he is there: it lies over what the last ebb has bared)
  it('where the sea goes at once, they come when the ways over what it bared are known', () => {
    const w = strand('boats', 4), { tide } = w.pocket.regions.strand
    startEbb(w.state, tide, { still: true })
    assert.ok(tide.map._navJob)
    assert.deepEqual(here(w.frame()), upTo(4))
    assert.deepEqual(here(w.run(2.5)), upTo(5))
  })

  it('... and the ground they keep to is made in a frame before', () => {
    const w = lived({ where: 'strand' }).ebb(1), { grounds } = w.life
    let had = here(w).length, n = grounds.size, made = 0
    w.run(1.5, () => {
      const now = here(w).length
      assert.ok(now === had || grounds.size === n, 'somebody comes, and a ground is made, in one frame')
      made += grounds.size - n; had = now; n = grounds.size
    })
    assert.equal(made, 2, 'the whale\'s and the one of the crab on the path')
  })

  // (nav.js makes anew, a little a frame, what the grids before the ebb had; what they did not have is made in the frame
  // in which somebody first looks for a way)
  it('and all that a search for a way needs is made with them', () => {
    const w = lived({ where: 'strand' }), { map } = w.pocket.regions.strand, had = map._nav
    for (let n = 0; n <= 1; n++, w.ebb(n).run(0.2)) assert.ok(map._nav.stretches?.[1], `ebb ${n}`)
    assert.ok(map._nav !== had && !w.life.captain)
  })

  it('fallen in the frame it is home, they still come', () => {
    const w = lived({ where: 'strand' }).ebb(1)
    w.fall(); w.run(1.5)
    assert.deepEqual(here(w), upTo(1))
  })

  it('or gone out by the mouth in that frame', () => {
    const w = lived({ where: 'strand' }).ebb(1).walkOut()
    w.run(1.5)
    assert.deepEqual(here(w), upTo(1))
    assert.deepEqual(here(w.walkIn('strand')), upTo(1))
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
    for (const id of ['whale', 'court', 'wreckers', 'oldcrab', 'captain', 'runnel']) {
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
  for (const id of ['whale', 'wreckers', 'oldcrab', 'runnel']) it(`whoever goes about there for 40 s: ${id}`, () => {
    const w = strand(id), after = new Set(), [, x, y] = PLACE[id].who[0]
    w.wander([x, y], 40, x, () => { for (const e of w.state.entities) if (e.ground) { if (up(e)) after.add(e.lifeKey); assert.ok(onGround(e.ground, e.x, e.y), `${e.lifeKey ?? e.type} at ${e.x},${e.y}`) } })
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
    const w = strand('court'), FISH = 'strand/shore/herring-4', had = herring(w)
    w.put(360, 231).run(0.2)
    assert.deepEqual([w.list(FISH), herring(w)], [null, had + 1])
    w.put(360, 241); dawn(w).run(3)
    assert.equal(w.list(FISH), null, '10 tiles off')
    assert.equal(on(w).list(FISH), null)
    w.put(...PLACE.boats.stand).run(3)
    assert.equal(w.list(FISH), 'strand')
    assert.deepEqual(here(on(w)), upTo(5))
  })
})

describe('in the morning', () => {
  it('the crabs of the path and of the runnel are back, the camps\' never', () => {
    const w = strand('court'), crabs = LIST.filter(e => KIND(e) === 'rantarapu')
    w.kill(...crabs.map(e => e.name)).run(1)
    assert.deepEqual(crabs.filter(e => w.at(e.name)), [])
    dawn(w).run(3)
    assert.deepEqual(crabs.filter(e => w.at(e.name)).map(e => e.name), [...['runnel/rantarapu-1', 'runnel/rantarapu-2'], ...[1, 2, 3, 4, 5].map(n => `way/rantarapu-${n}`)].map(n => `strand/${n}`))
    assert.ok(crabs.filter(e => e.back).every(e => w.at(e.name).ground))
  })
})

describe('the cheat next', () => {
  it('goes through the strand\'s eleven, with the ebb each needs', () => {
    const w = lived({ where: 'strand' }), { tide } = w.pocket.regions.strand
    const got = places.map(p => {
      w.next()
      assert.deepEqual([w.pocket.where, w.lead.x, w.lead.y, !!w.state.ebb], ['strand', ...p.stand, false], p.id)
      w.run(2.5)
      assert.deepEqual(LIST.filter(e => e.place === p.id && !e.after && !w.at(e.name)).map(e => e.name), [], p.id)
      return tide.level
    })
    assert.deepEqual(got, [0, 1, 2, 2, 3, 4, 4, 4, 5, 5, 5])
    w.next().frame()
    assert.equal(w.pocket.where, 'mountain')
  })
  it('runs them too for one who comes there from another map', () => {
    const w = lived({ where: 'marsh' })
    for (let n = LIFE.marsh.places.length + 3; n > 0; n--) w.next()
    assert.deepEqual([w.pocket.where, w.pocket.regions.strand.tide.level, w.lead.x], ['strand', 2, PLACE.court.stand[0]])
  })
})
