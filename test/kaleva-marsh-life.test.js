// The life of the Kalevanlinna map's marsh (renderer/pocket/life.js, the list in renderer/data/kaleva-life.js) on its
// real land: who stands where and how strong, that nobody leaves its ground, what lies there to be found, and what
// becomes of a fight left in the middle. Its thieves: kaleva-thieves.test.js; the pike: kaleva-pond.test.js.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { entriesOf, rollChest } from '../renderer/pocket/life-list.js'
import { nextPlace } from '../renderer/pocket/life.js'
import { onGround } from '../renderer/systems/ground.js'
import { noticed } from '../renderer/systems/brain.js'
import { hurtCreature } from '../renderer/systems/creatures.js'
import { hasTalent } from '../renderer/systems/talents.js'
import { computePlayerFOV } from '../renderer/systems/entities.js'
import { SIGHT } from '../renderer/wilds/desert.js'
import { sightNow } from '../renderer/wilds/storm.js'
import { pathOf } from '../tools/pocket/life-checks.mjs'

const { places } = LIFE.marsh, PLACE = Object.fromEntries(places.map(p => [p.id, p])), CAMPS = places.filter(p => ['camp', 'seat'].includes(p.kind))
const LIST = entriesOf('marsh'), of = what => LIST.filter(e => e.what === what), named = f => LIST.filter(f).map(e => e.name)
const marsh = (id, more) => lived({ where: 'marsh', at: PLACE[id].stand, clock: 200, ...more })
const on = w => lived({ text: w.text() })   // gone on with
const PIKE = 'marsh/pond/hauki-1', HER = 'marsh/sabbath/syojatar-1'
const count = (w, type) => w.lead.inventory.reduce((n, i) => n + (i.kind === type ? i.count ?? 1 : 0), 0)
before(ready)

describe('the marsh is lived in', () => {
  it('by 45 creatures, with 8 fires, 10 chests and 4 things that lie there, each once', () => {
    const w = lived(), all = w.listOf('marsh'), n = f => all.filter(f).length
    assert.deepEqual([n(e => e.maxHp !== undefined), n(e => e.type === 'campfire'), n(e => e.type === 'chest'), n(e => e.type === 'floating_item')], [45, 8, 10, 4])
    assert.deepEqual(all.map(e => e.lifeKey).sort(), LIST.map(e => e.name).sort())
    w.walkIn('marsh')
    assert.deepEqual(w.state.entities.map(e => e.lifeKey).sort(), LIST.map(e => e.name).sort())
  })

  it('each of its people at its post, on a ground of its own, with its rounds on it', () => {
    const w = lived({ where: 'marsh', clock: 200 })
    for (const { name, what, x, y, roam } of LIST) {
      const e = w.at(name)
      assert.deepEqual([e.x, e.y], [x, y], name)
      if ((what !== 'who' && what !== 'way') || name === PIKE) { assert.equal(e.ground, undefined, name); continue }   // (the pike has its lairs)
      assert.deepEqual([e.home, onGround(e.ground, x, y)], [{ x, y }, true], name)
      for (const p of e.ai.patrolPoints) assert.ok(onGround(e.ground, p.x, p.y) && Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= roam, `${name}: ${p.x},${p.y}`)
    }
  })

  it('with the strength the design gives', () => {
    const w = lived({ where: 'marsh', clock: 200 }), hp = n => w.at(`marsh/${n}`).maxHp
    assert.deepEqual(['still/pullopete-1', 'still/guard-1', 'vipers/kyy-1', 'thieves/noita-1', 'thieves/para-1', 'graves/ghost-1', 'graves/ghost-2', 'statue/kuppari-1', 'sabbath/syojatar-1', 'pond/hauki-1', 'wallow/boar-1'].map(hp),
      [10, 4, 1, 5, 2, 16, 2, 6, 36, 3, 4])
    assert.ok(w.at('marsh/graves/ghost-1').champion, 'a great one')
  })

  it('with what the list says in its chests', () => {
    const w = lived(), inside = id => w.at(`marsh/${id}/chest`).contents
    assert.deepEqual([inside('still').gearType, inside('vipers').weaponType, inside('pines').weaponType, inside('sabbath').gearType], ['bog', 'fang', 'bramblewand', 'circlet'])
    assert.deepEqual([inside('wallow'), inside('chest')], [rollChest(1, 'marsh/wallow/chest', 2), rollChest(1, 'marsh/chest/chest', 3)])
  })
})

describe('its people keep to their grounds', () => {
  it('which come nowhere within 7 steps of the path', () => {
    const w = lived({ where: 'marsh' }), path = pathOf(w.pocket, 'marsh')
    assert.equal(CAMPS.length, 8)
    for (const p of CAMPS) {
      const { at, w: gw, bits } = w.at(`marsh/${p.id}/${p.who[0][0]}`).ground
      let near = Infinity
      bits.forEach((is, i) => { if (is) near = Math.min(near, path.off[(at.y + Math.floor(i / gw)) * path.w + at.x + i % gw]) })
      assert.ok(near >= 7, `${p.id}: ${near}`)
    }
  })

  for (const p of CAMPS) it(`whoever goes about there for 40 s: ${p.id}`, () => {
    const w = marsh(p.id), after = new Set(), fresh = new Set()
    w.wander(p.who[0].slice(1), 40, p.at[0], () => {
      for (const e of w.state.entities) {
        if (e.summoned && !e.ground) { assert.ok(!fresh.has(e), 'called a frame ago, and still without a ground'); fresh.add(e) }
        if (!e.ground) continue
        if (noticed(e)) after.add(e.lifeKey)
        assert.ok(onGround(e.ground, e.x, e.y), `${e.lifeKey ?? e.type} at ${e.x},${e.y}, ${e.ai.mode}`)
      }
    })
    assert.ok(after.size > 0, 'somebody was after the party')
  })

  it('those a witch knits and those Syöjätär screams for have hers, whoever else is about', () => {
    // a thief of the path that has come home stands nearer to the new one than she does, and its ground leads to the path
    const w = marsh('thieves'), thief = w.at('marsh/way/para-1'), witch = w.at('marsh/thieves/noita-1')
    w.put(witch.x + 3, witch.y)
    w.run(12, () => { const m = w.state.entities.find(e => e.summoned && !e.ground); Object.assign(thief, m ? { x: m.x, y: m.y, px: m.px, py: m.py } : { x: 245, y: 148, px: 245 * 32 + 16, py: 148 * 32 + 16 }) })
    const knitted = w.state.entities.filter(e => e.summoned)
    assert.ok(knitted.length > 0 && knitted.every(e => e.type === 'para' && e.ground.bits === witch.ground.bits), `${knitted.length} knitted`)
    const s = marsh('sabbath'), her = s.at(HER)
    hurtCreature(s.state, her, 13)
    s.run(2)
    const brood = s.state.entities.filter(e => e.summoned)
    assert.ok(brood.length === 3 && brood.every(e => e.type === 'kyy' && e.ground.bits === her.ground.bits), `${brood.length} vipers`)
  })
})

describe('Syöjätär', () => {
  // half beaten, her second brood out, the party beside her
  const fight = () => {
    const w = marsh('sabbath')
    w.put(250, 205).run(0.1)                          // (her fire: not blue yet)
    w.life.record.fire = 'marsh/birch/fire'
    hurtCreature(w.state, w.at(HER), 24)
    w.run(5)
    assert.equal(w.state.entities.filter(e => e.summoned).length, 6)
    return w
  }
  for (const [how, go] of [['the party fell', w => { w.fall(); return w }], ['the party ran 40 tiles', w => { w.put(250, 245).frame(); return w }], ['the party left the map', w => w.walkOut()], ['the game was left', on]]) {
    it(`her fight left in the middle is as if it had never been: ${how}`, () => {
      const w = go(fight()), her = w.at(HER)
      assert.deepEqual([her.hp, her.x, her.y, her.syo?.broods ?? 0, !!her.pools?.length], [36, 250, 202, 0, false])
      assert.ok(!w.everything().some(e => e.summoned), 'no viper of hers is left')
      assert.deepEqual(w.names(), lived().names())
    })
  }
  it('beaten she teaches her talent, leaves coins and no roll; her crown is in the chest', () => {
    const w = marsh('sabbath'), had = w.state.entities.length
    assert.ok(!hasTalent(w.lead, 'kaarmeenkieli'))
    hurtCreature(w.state, w.at(HER), 36)
    w.run(1.5)
    assert.ok(hasTalent(w.lead, 'kaarmeenkieli'))
    assert.equal(w.list(HER), null)
    assert.ok(w.state.entities.length <= had + 1)
    assert.deepEqual([...new Set(w.state.entities.filter(e => e.type === 'floating_item' && !e.lifeKey).map(e => e.contents.type))], ['coins'])
    assert.equal(w.at('marsh/sabbath/chest').contents.gearType, 'circlet')
  })
})

describe('what lies there to be found', () => {
  const POTION = 'marsh/stacks/potion-1'
  it('is there until it is picked up, once, and never again', () => {
    const w = marsh('stacks')
    let v = on(w)
    assert.deepEqual(v.names(), w.names())
    assert.deepEqual(JSON.parse(v.text()).life.lies.marsh, undefined, 'what the list has is not written down beside it')
    v.walkTo(210, 112).run(0.3)
    assert.deepEqual([v.list(POTION), count(v, 'potion')], [null, 1])
    v = on(v)
    assert.deepEqual([v.list(POTION), count(v, 'potion')], [null, 1])
    v.save.clock = 71.9; v.run(3)
    assert.equal(v.list(POTION), null, 'nor in the morning')
  })
  it('put down again it lies there as whatever lies about', () => {
    const w = marsh('stacks').walkTo(210, 112).run(0.3), { x, y, px, py } = w.lead
    w.lead.inventory = []
    w.state.entities.push({ type: 'floating_item', contents: { type: 'potion', amount: 4 }, x, y, px, py, progress: 1, duration: 1, held: true })
    const v = on(w)
    assert.deepEqual([v.list(POTION), v.listOf('marsh').filter(e => e.contents?.type === 'potion' && e.type === 'floating_item').length], [null, 1])
  })
})

describe('the wallow', () => {
  const BOARS = named(e => e.place === 'wallow' && e.what === 'beast')
  it('its boars keep the peace until one is struck, and are there again in the morning', () => {
    const w = marsh('wallow')
    assert.equal(BOARS.length, 4)
    w.put(163, 227).run(10)
    assert.ok(BOARS.every(n => w.at(n).hp === 4 && !noticed(w.at(n))))
    w.kill(...BOARS).put(...PLACE.birch.stand).run(0.2)
    w.save.clock = 71.9; w.run(2)
    assert.deepEqual(BOARS.filter(n => w.at(n)?.hp === 4), BOARS)
  })
})

describe('its fires', () => {
  const beaten = places.filter(p => p.fire && !p.blue)
  it('of the camps are five, of the resting places three', () => {
    assert.deepEqual([beaten.length, places.filter(p => p.blue).length], [5, 3])
  })
  for (const p of beaten) it(`burns blue when nobody of the camp is left, and one wakes there: ${p.id}`, () => {
    const w = marsh(p.id), name = `marsh/${p.id}/fire`, who = p.who.map(([id]) => `marsh/${p.id}/${id}`)
    w.kill(...who.slice(1)); assert.ok(!w.at(name).blue)
    w.kill(who[0]).run(1); assert.ok(w.at(name).blue)
    w.standBy(name).run(0.1)
    w.put(...PLACE.birch.stand)
    assert.equal(w.fall(), p.wakes)
    const off = Math.max(Math.abs(w.lead.x - p.fire[0]), Math.abs(w.lead.y - p.fire[1]))
    assert.ok(off >= 1 && off <= 2, `beside it and not in it: ${w.lead.x},${w.lead.y}`)
    const v = on(w)
    assert.deepEqual([v.at(name).blue, who.filter(n => v.at(n))], [true, []])
  })
})

describe('the light across the water', () => {
  // (the view is 32 by 21.6 tiles; the hero sees 14 round him)
  it('the graves\' fire is seen from the path as soon as it is on the screen, though no way there is', () => {
    const w = lived({ where: 'marsh', clock: 200 }), { x, y } = w.at('marsh/graves/fire'), { way, off, w: W } = pathOf(w.pocket, 'marsh')
    const from = way.filter(([u, v]) => Math.abs(u - x) <= 15 && Math.abs(v - y) <= 10)
    assert.ok(from.length >= 5 && off[y * W + x] >= 50, `${from.length} tiles of the path, ${off[y * W + x]} steps`)
    for (const [u, v] of from) {
      w.put(u, v)
      computePlayerFOV(w.state.map, w.lead, SIGHT.base, { los: 'dunes', far: sightNow(w.state, false).far })
      assert.ok(w.state.map[y][x].visible, `from ${u},${v}`)
    }
    const ghost = w.at('marsh/graves/ghost-2').home
    assert.ok(Math.hypot(ghost.x - x, ghost.y - y) <= 3, 'and one of them beside it')
  })
  it('... and no other fire of the marsh is a landmark', () => {
    const w = lived({ where: 'marsh' })
    assert.deepEqual(of('fire').filter(e => w.state.map[e.y][e.x].losBeacon).map(e => e.name), ['marsh/graves/fire'])
  })
})

describe('a save of the time when only the mountain was lived in', () => {
  it('opens as it was, with the marsh full', () => {
    const w = lived({ where: 'mountain', at: [246, 300] }), dead = LIFE.mountain.places.find(p => p.id === 'graves').who.map(([id]) => `mountain/graves/${id}`)
    w.kill(...dead).open('mountain/graves/chest')
    const old = JSON.parse(w.text())
    for (const key of Object.keys(old.life)) if (!['version', 'seed', 'where', 'at', 'day', 'sea', 'fire', 'blue', 'gone', 'lies'].includes(key)) delete old.life[key]
    const v = lived({ text: JSON.stringify(old) })
    assert.deepEqual(v.names().filter(n => n.startsWith('marsh/')), LIST.map(e => e.name).sort())
    assert.deepEqual([v.pocket.where, v.lead.x, v.lead.y], ['mountain', w.lead.x, w.lead.y])
    assert.deepEqual(Object.keys(v.life.record.gone).sort(), ['mountain/graves/chest', ...dead].sort())
    assert.ok(v.run(1).at('marsh/coven/noita-1'))
  })
})

describe('the cheat next, in the marsh', () => {
  const titles = (w, n) => Array.from({ length: n }, () => nextPlace(w.life).title)
  it('begins with the marsh\'s first place, and goes on to the strand\'s after its last', () => {
    const w = lived({ where: 'marsh' })
    assert.deepEqual(titles(w, 17), [...places.map(p => p.title), LIFE.strand.places[0].title])
  })
  it('goes on where it was when one comes back, and begins anew where one has gone oneself', () => {
    const w = lived({ where: 'mountain' }), [first, second, third] = LIFE.mountain.places.map(p => p.title)
    assert.deepEqual(titles(w, 2), [first, second])
    w.walkOut()
    assert.deepEqual(titles(w, 1), [third], 'outside it goes on')
    w.walkIn('marsh')
    assert.deepEqual(titles(w, 2), places.slice(0, 2).map(p => p.title))
    w.walkOut(); w.walkIn('marsh')
    assert.deepEqual(titles(w, 1), [places[2].title])
  })
})
