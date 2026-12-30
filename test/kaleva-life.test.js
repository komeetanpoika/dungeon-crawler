// The life of the Kalevanlinna map (renderer/pocket/life.js) on its real land: who stands where when the map opens
// and how strong, that nobody leaves its ground, and what becomes of them when the party goes away.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { nextPlace } from '../renderer/pocket/life.js'
import { entriesOf, rollChest } from '../renderer/pocket/life-list.js'
import { onGround, stepsFrom } from '../renderer/systems/ground.js'
import { homing, noticed } from '../renderer/systems/brain.js'
import { hasLineOfSight, isWalkable, makeMonster } from '../renderer/systems/entities.js'
import { pathOf } from '../tools/pocket/life-checks.mjs'

const PLACE = Object.fromEntries(LIFE.mountain.places.map(p => [p.id, p])), CAMPS = LIFE.mountain.places.filter(p => ['camp', 'seat', 'walk'].includes(p.kind))
const people = w => w.state.entities.filter(e => e.ground)
const asNew = (e, { x, y }) => e.x === x && e.y === y && e.hp === e.maxHp && !e.inCombat && e.ai.mode === 'patrol'
const ofPlace = id => entriesOf('mountain').filter(n => n.place === id && n.what === 'who')
const OGRE = 'mountain/smelter/ogre-1'
before(ready)

describe('the cheat next', () => {
  it('knows every place in the list\'s order, where one stands to see each, and begins again after the last', () => {
    const { life } = lived(), all = Object.values(LIFE).flatMap(r => r.places), got = Array.from({ length: all.length + 1 }, () => nextPlace(life))
    assert.deepEqual(got[2], { region: 'mountain', at: [173, 223], title: 'The old graves', ebb: 0 })
    assert.deepEqual(got.map(p => p.title), [...all.map(p => p.title), 'The first fire'])
    assert.equal(life.off, true)
  })
})

describe('the mountain is lived in', () => {
  it('by 54 creatures, with 10 fires and 15 chests, each once', () => {
    const w = lived(), all = w.everything().filter(e => e.lifeKey?.startsWith('mountain/')), count = f => all.filter(f).length
    assert.deepEqual([count(e => e.maxHp !== undefined), count(e => e.type === 'campfire'), count(e => e.type === 'chest')], [54, 10, 15])
    assert.equal(new Set(all.map(e => e.lifeKey)).size, 79)
    // on the outside's list while he is there: what stands in the mouth, which is both maps' (48 and 416 tiles apart)
    assert.deepEqual(w.state.entities.filter(e => all.includes(e)).map(e => [e.lifeKey, e.x, e.y]).sort(), [['mountain/beasts/mouse-1', 243 - 48, 440 - 416], ['mountain/fire/fire', 229 - 48, 448 - 416]])
    w.walkIn()
    assert.deepEqual(['mountain', 'outside'].map(m => w.listOf(m).filter(e => all.includes(e)).length), [79, 0])
  })

  it('each of its people at its post, on a ground of its own, with its rounds on it', () => {
    const w = lived({ where: 'mountain', clock: 200 })
    for (const { name, what, x, y, roam } of entriesOf('mountain')) {
      const e = w.at(name)
      assert.deepEqual([e.x, e.y], [x, y], name)
      if (name === OGRE) continue   // (he has a day of his own instead: kaleva-ogre.test.js)
      if (what !== 'who' && what !== 'way') { assert.equal(e.ground, undefined, name); continue }
      assert.deepEqual([e.home, onGround(e.ground, x, y)], [{ x, y }, true], name)
      assert.ok(e.ai.patrolPoints.length >= 1)
      for (const p of e.ai.patrolPoints) assert.ok(onGround(e.ground, p.x, p.y) && Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= roam, `${name}: ${p.x},${p.y}`)
    }
  })

  it('with the strength the design gives', () => {
    const w = lived({ where: 'mountain', at: [94, 220], clock: 200 }), hp = n => w.at(`mountain/${n}`).maxHp
    assert.deepEqual(['mine/spider-1', 'wolves/wolf-1', 'keep/guard-1', 'den/bear-1', 'smelter/ogre-1', 'barrow/ghost-1', 'keep/guard-2', 'hall/vuorenkuningas-1'].map(hp), [12, 12, 16, 24, 80, 18, 4, 40])
    // the ogre's first blow, on whom of the party it lands
    const bodies = Object.values(w.state.party.members)
    w.mortal = true
    for (const b of bodies) b.hp = b.maxHp = 100
    let least = 100
    for (let n = 0; n < 300 && least === 100; n++) { w.frame(); least = Math.min(...bodies.map(b => b.hp)) }
    assert.equal(100 - least, 4)
  })

  it('with what the list says in its chests, the same for one seed', () => {
    const inside = (w, id) => w.at(`mountain/${id}/chest`).contents, w = lived()
    assert.deepEqual([inside(w, 'mine').gearType, inside(w, 'keep').weaponType, inside(w, 'quarry').weaponType], ['miser', 'tower', 'maul'])
    const rolled = ['graves', 'outpost', 'statue'].map(id => inside(w, id))
    assert.deepEqual(rolled, [rollChest(1, 'mountain/graves/chest', 2), rollChest(1, 'mountain/outpost/chest', 2), rollChest(1, 'mountain/statue/chest', 3)])
    const others = [2, 3, 4, 5].map(seed => { const v = lived({ seed }); return ['graves', 'outpost', 'statue'].map(id => inside(v, id)) })
    assert.ok(others.some(o => JSON.stringify(o) !== JSON.stringify(rolled)), 'another game, other things')
  })
})

describe('its people keep to their grounds', () => {
  it('which come nowhere within 7 steps of the path', () => {
    const w = lived({ where: 'mountain' }), path = pathOf(w.pocket, 'mountain')
    assert.equal(CAMPS.length, 13)
    for (const p of CAMPS) {
      const { at, w: gw, bits } = w.at(`mountain/${p.id}/${p.who[0][0]}`).ground
      let near = Infinity
      bits.forEach((on, i) => { if (on) near = Math.min(near, path.off[(at.y + Math.floor(i / gw)) * path.w + at.x + i % gw]) })
      assert.ok(near >= 7, `${p.id}: ${near}`)
    }
  })

  for (const p of CAMPS) it(`whoever goes about there for 40 s: ${p.id}`, () => {
    const w = lived({ where: 'mountain', at: p.stand }), after = new Set()
    w.wander(p.at, 40, p.at[0], () => { for (const e of people(w)) { if (noticed(e)) after.add(e.lifeKey); assert.ok(onGround(e.ground, e.x, e.y), `${e.lifeKey ?? e.type} at ${e.x},${e.y}, ${e.ai.mode}`) } })
    assert.ok(after.size > 0, 'somebody was after the party')
  })

  it('those a great one calls to it too', () => {
    // the wizard's bats, once he has somebody in sight, and the King's trolls at half his health
    const w = lived({ where: 'mountain', at: [222, 156] }), wizard = w.at('mountain/stones/wizard-1')
    w.run(12)
    const bats = w.state.entities.filter(e => e.summonedBy === wizard.id)
    assert.ok(bats.length > 0 && bats.every(e => e.ground.bits === wizard.ground.bits), `${bats.length} bats`)
    const h = lived({ where: 'mountain', at: [407, 321] }), king = h.at('mountain/hall/vuorenkuningas-1')
    king.hp = 20; h.run(6)
    const trolls = h.state.entities.filter(e => e.summoned)
    assert.ok(trolls.length > 0 && trolls.every(e => e.ground.bits === king.ground.bits), `${trolls.length} trolls`)
  })

  // the wizard throws his bats out round him without a look at the ground, and the tile he gives one is not always
  // the one it is on (systems/wizard.js)
  it('and one called beyond the edge of it is set on it', () => {
    const w = lived({ where: 'mountain', at: [237, 146] }), wizard = w.at('mountain/stones/wizard-1'), { map } = w.state
    let edge = null, beyond = null
    for (const i of stepsFrom(map, 222, 153, 17).keys()) {
      const x = i % map[0].length, y = Math.floor(i / map[0].length)
      for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        if (!beyond && !onGround(wizard.ground, x, y) && onGround(wizard.ground, x + a, y + b)) { beyond = [x, y]; edge = [x + a, y + b] }
      }
    }
    Object.assign(wizard, { x: edge[0], y: edge[1], px: edge[0] * 32 + 16, py: edge[1] * 32 + 16 })
    const bat = { ...makeMonster(...edge, 'weak'), px: beyond[0] * 32 + 16, py: beyond[1] * 32 + 16, facing: 'east', damageCooldown: 0, summonedBy: wizard.id }
    w.state.entities.push(bat)
    w.run(0.2, () => assert.ok(onGround(wizard.ground, Math.floor(bat.px / 32), Math.floor(bat.py / 32)), `${bat.px},${bat.py}`))
    assert.ok(bat.ground.bits === wizard.ground.bits && onGround(bat.ground, bat.x, bat.y), `${beyond} → ${bat.x},${bat.y}`)
    assert.ok(Math.max(Math.abs(bat.x - beyond[0]), Math.abs(bat.y - beyond[1])) <= 3, 'near where it was called')
  })
  it('and one called half into a wall gets out of it on this side', () => {
    const w = lived({ where: 'mountain', at: [237, 146] }), wizard = w.at('mountain/stones/wizard-1'), { map } = w.state, bats = []
    for (const i of stepsFrom(map, 222, 153, 7).keys()) {
      const x = i % map[0].length, y = Math.floor(i / map[0].length)
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (isWalkable(map[y + b][x + a].tile, map[y + b][x + a])) continue
        // (2 px from the wall, and the tile it is given is the wall's)
        bats.push({ ...makeMonster(x + a, y + b, 'weak'), px: x * 32 + 16 + a * 14, py: y * 32 + 16 + b * 14, facing: 'east', damageCooldown: 0, summonedBy: wizard.id })
      }
    }
    assert.ok(bats.length > 20)
    w.state.entities.push(...bats)
    w.run(0.2, () => { for (const { px, py } of bats) assert.ok(onGround(wizard.ground, Math.floor(px / 32), Math.floor(py / 32)), `${px},${py}`) })
  })

  it('and sleep, as in the Wilds, while the party is more than 34 tiles off', () => {
    const w = lived({ where: 'mountain' }), was = w.state.entities.filter(e => e.maxHp && e.lifeKey !== OGRE && Math.abs(e.y - w.lead.y) > 40)
    const where = was.map(e => [e.px, e.py])
    w.run(5)
    assert.ok(was.length > 40)
    assert.deepEqual(was.map(e => [e.px, e.py]), where)
  })
})

describe('when the party has gone', () => {
  // the keep's people: some after the party, one of them hurt
  const roused = () => {
    const w = lived({ where: 'mountain', at: [160, 386] })
    w.run(3)
    w.at('mountain/keep/guard-2').hp = 1
    const some = ofPlace('keep').filter(n => noticed(w.at(n.name)) || n.name.endsWith('guard-2'))
    assert.ok(some.length >= 3 && some.some(n => !asNew(w.at(n.name), n)))
    return [w, some]
  }
  it('34 tiles off, they are at their posts again, whole and calm', () => {
    const [w, some] = roused()
    w.put(...PLACE.fire.stand).frame()
    for (const n of some) assert.ok(asNew(w.at(n.name), n), n.name)
  })
  it('and so they are when it has left the map', () => {
    const [w, some] = roused()
    w.walkOut()
    for (const n of some) assert.ok(asNew(w.at(n.name), n), n.name)
    assert.equal(w.list('mountain/keep/guard-1'), 'mountain')
  })
  // (animals have no ground: one that is hurt comes after the party as far as it goes)
  for (const [way, go] of [['when it is by the city', w => w.put(191, 154).frame()], ['when it has gone in again', w => w.walkIn()]]) it(`an animal that came out by the mouth after it is where it lives, ${way}`, () => {
    const NAME = 'mountain/beasts/boar-1', post = entriesOf('mountain').find(n => n.name === NAME), w = lived({ where: 'mountain' }), boar = w.at(NAME)
    Object.assign(boar, { x: w.lead.x, y: w.lead.y, px: w.lead.px, py: w.lead.py, hp: boar.hp - 1, inCombat: true })
    w.walkOut()
    assert.equal(w.list(NAME), 'outside')
    Object.assign(w.at(NAME), { x: 191, y: 110, px: 191 * 32 + 16, py: 110 * 32 + 16 })   // (well out of the mouth)
    go(w)
    const { x, y, hp, maxHp, inCombat } = w.at(NAME)
    assert.deepEqual([w.list(NAME), x, y, hp, !!inCombat, NAME in w.life.record.gone], ['mountain', post.x, post.y, maxHp, false, false])
  })
  it('nobody it never disturbed is touched', () => {
    const w = lived({ where: 'mountain' }), was = w.at('mountain/graves/ghost-1')
    w.run(1); w.walkOut(); w.walkIn()
    assert.ok(w.at('mountain/graves/ghost-1') === was)
  })
  it('whoever was called is gone', () => {
    const w = lived({ where: 'mountain', at: [222, 156] })
    w.run(12)
    assert.ok(w.state.entities.some(e => e.summonedBy))
    w.put(...PLACE.fire.stand).frame()
    assert.ok(!w.state.entities.some(e => e.summonedBy))
  })
  it('the dead are left dead', () => {
    const [w] = roused()
    w.at('mountain/keep/guard-3').hp = 0
    w.put(...PLACE.fire.stand).frame()
    assert.equal(w.list('mountain/keep/guard-3'), null)
    assert.ok(w.at('mountain/keep/guard-4'))
  })
})

describe('one by one', () => {
  it('the wizard sees 10 tiles, and neither casts nor calls before he has seen somebody', () => {
    const w = lived({ where: 'mountain' }), e = w.at('mountain/stones/wizard-1'), { map } = w.state
    e.ai.patrolPoints = [{ x: e.x, y: e.y }]   // (he stays at his post)
    const inSight = (from, to) => {
      for (let y = e.y - 16; y <= e.y + 16; y++) for (let x = e.x - 16; x <= e.x + 16; x++) {
        const d = Math.hypot(x - e.x, y - e.y)
        if (d >= from && d <= to && isWalkable(map[y][x].tile, map[y][x]) && hasLineOfSight(map, e.y, e.x, y, x)) return [x, y]
      }
    }
    w.put(...inSight(13, 15)).run(60)
    assert.deepEqual([w.shots, w.state.entities.some(o => o.summonedBy), noticed(e)], [0, false, false])
    w.put(...inSight(10.2, 11)).run(3)
    assert.ok(!noticed(e))
    w.put(...inSight(9, 9.8)).run(3)
    assert.ok(noticed(e) && w.shots > 0)
  })

  it('the great ones leave coins and nothing else; what lies in the chests is there to be found', () => {
    const w = lived({ where: 'mountain', at: PLACE.mine.stand })
    w.kill('mountain/mine/spider-1', 'mountain/hall/vuorenkuningas-1', 'mountain/smelter/ogre-1')
    const types = w.lying().map(c => c.type)
    assert.ok(types.length >= 3 && types.every(t => t === 'coins'), types.join())
  })

  it('the chest that bites keeps its name when it gets up, and its ground, and lies down again when they have run', () => {
    const w = lived({ where: 'mountain', at: PLACE.statue.stand }), name = 'mountain/statue/chest', held = w.at(name).contents
    w.open(name)
    const e = w.at(name)
    assert.deepEqual([e.type, e.variant, e.noRoll], ['monster', 'mimic', true])
    w.wander(PLACE.statue.at, 20, 1, () => assert.ok(onGround(e.ground, e.x, e.y), `${e.x},${e.y}`))
    // out of its sight it gives them up, and stands there
    const W = w.state.map[0].length, off = i => Math.max(Math.abs(i % W - 412), Math.abs(Math.floor(i / W) - 242))
    const there = [...stepsFrom(w.state.map, 412, 242, 60).keys()].find(i => off(i) === 25)
    w.put(there % W, Math.floor(there / W)).run(20)
    assert.deepEqual([w.at(name) === e, e.ai.mode, e.hp === e.maxHp], [true, 'patrol', true])
    w.put(...PLACE.fire.stand).frame()
    const again = w.at(name)
    assert.deepEqual([again.type, again.mimic, again.x, again.y], ['chest', true, 412, 242])
    assert.deepEqual(again.contents, held)
  })
})
