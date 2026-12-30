// The seal folk on the Kalevanlinna map's strand (renderer/pocket/life.js, life-strand.js): their landing with its
// trader, and the court of their walrus with its gong. What each of them does is the Wilds' own (tribe-norpat.test.js);
// here it is that they do it on their land, keep to it, and that the game remembers what was given and sold.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE, NAMED } from '../renderer/data/kaleva-life.js'
import { entriesOf, rollChest } from '../renderer/pocket/life-list.js'
import { hurtCreature } from '../renderer/systems/creatures.js'
import { noteBlow, wrathOf } from '../renderer/systems/tribes.js'
import { inBout } from '../renderer/systems/monsters/mursu.js'
import { hasTalent } from '../renderer/systems/talents.js'
import { makeItem, addItem } from '../renderer/systems/inventory.js'
import { onGround } from '../renderer/systems/ground.js'
import { CUE_NAMES } from '../renderer/systems/sfx.js'
import { RECIPES } from '../renderer/render/audio.js'

const PLACE = Object.fromEntries(LIFE.strand.places.map(p => [p.id, p])), WHO = entriesOf('strand').filter(e => ['boats', 'court'].includes(e.place) && e.what === 'who')
const strand = (id, sea = 5, more) => lived({ where: 'strand', at: PLACE[id].stand, clock: 200, sea, ...more })
const on = w => lived({ text: w.text() })   // gone on with
const dawn = w => { w.save.clock = 71.9; return w.run(0.2) }
const count = (w, kind) => w.lead.inventory.reduce((n, i) => n + (i.kind === kind ? i.count ?? 1 : 0), 0)
const TRADER = 'strand/boats/norppakauppias-1', WALRUS = 'strand/court/mursu-1', GONG = 'strand/court/kumistin-1', PRIZE = 'strand/court/prize'
const [SEAT, RING] = [[409, 275], [409, 282]]
const settled = e => Math.hypot(e.px - (e.post?.px ?? e.px), e.py - (e.post?.py ?? e.py)) < 12
// what lies about that nobody put there but he
const given = w => w.listOf('strand').filter(e => e.type === 'floating_item' && !e.lifeKey && !e.price).map(e => e.contents)
// the party in the ring, the gong struck (one stroke in half a second counts); and he beaten to his last health
const call = w => { w.put(RING[0], RING[1] + 2).run(0.6); hurtCreature(w.state, w.at(GONG), 1); w.frame(); assert.ok(inBout(w.at(WALRUS))); return w }
const yields = w => { const e = w.at(WALRUS); e.hp = 1; hurtCreature(w.state, e, 1); assert.ok(!inBout(e)); return w }
const win = w => { const e = w.at(WALRUS); if (e.walrus) e.walrus.rest = 0; return yields(call(w)).run(4) }
before(ready)

describe('at peace', () => {
  it('nobody of them fights, and the party walks through both places unharmed', () => {
    for (const [id, tiles] of [['boats', [[261, 172], [258, 177], [265, 172]]], ['court', [[403, 281], [409, 283], [414, 279], [409, 277]]]]) {
      const w = strand(id)
      w.mortal = true
      const all = WHO.filter(e => e.place === id).map(e => e.name)
      for (const [x, y] of tiles) w.walkTo(x, y, () => {
        assert.ok(w.party.every(b => b.hp === b.maxHp))
        for (const n of all) { const e = w.at(n); assert.ok(e.peaceful && !e.inCombat && settled(e), n) }
      })
      assert.deepEqual(w.life.record.gone, {})
    }
  })
})

describe('the trader', () => {
  const WARES = [['potion', 'cooked_meat', 2, w => count(w, 'potion'), 1], ['herring', 'mushroom', 1, w => count(w, 'herring'), 3], ['arrows', 'lumber', 2, w => w.lead.ammo.arrow ?? 0, 12]]
  for (const [ware, price, n, has, more] of WARES) it(`sells by walking onto it: the price goes, the ware comes, once: ${ware}`, () => {
    const w = strand('boats'), name = `strand/boats/${ware}-1`, { x, y } = w.at(name)
    w.lead.ammo.arrow = 0
    const had = has(w)
    w.put(x, y).run(1)
    assert.deepEqual([w.list(name), has(w)], ['strand', had], 'nothing for nothing')
    addItem(w.lead, makeItem(price, n + 1))
    w.run(1)
    assert.deepEqual([w.list(name), has(w), count(w, price)], [null, had + more, 1])
    w.run(1)
    assert.deepEqual([has(w), count(w, price)], [had + more, 1])
    assert.equal(on(w).list(name), null)
  })

  it('lays out what was bought again in the morning, while he lives', () => {
    const w = strand('boats'), HERRING = 'strand/boats/herring-1', { x, y } = w.at(HERRING)
    const buy = () => { addItem(w.lead, makeItem('mushroom', 1)); w.put(x, y).run(0.5); assert.equal(w.list(HERRING), null) }
    buy()
    dawn(w).run(3)
    assert.equal(w.list(HERRING), null, 'not before the party\'s eyes')
    w.put(...PLACE.court.stand).run(1)
    assert.deepEqual([w.list(HERRING), w.at(HERRING).price], ['strand', { item: 'mushroom', count: 1 }])
    buy()
    w.kill(TRADER).put(...PLACE.court.stand)
    dawn(w).run(3)
    assert.equal(w.list(HERRING), null)
  })
})

describe('wronged', () => {
  for (const id of ['boats', 'court']) it(`they turn on the party, and nobody of them leaves its ground: ${id}`, () => {
    const w = strand(id), all = WHO.filter(e => e.place === id && e.spawn.kind !== 'kumistin').map(e => e.name), left = new Set()
    let fought = false
    w.put(...(id === 'boats' ? [262, 176] : [409, 278])).frame()
    noteBlow(w.state, w.at(all[0]))
    w.wander(id === 'boats' ? [262, 176] : RING, 60, 7, () => {
      for (const n of all) { const e = w.at(n); fought ||= !e.peaceful && (e.inCombat || e.ai?.mode === 'chase' || !!e.attack); if (!(e.channels?.air > 0) && !onGround(e.ground, Math.floor(e.px / 32), Math.floor(e.py / 32))) left.add(n) }   // (not while he is in the air)
    })
    assert.ok(wrathOf(w.state, 'norpat') > 0 && fought)
    assert.deepEqual([...left], [])
  })

  it('they sell nothing', () => {
    const w = strand('boats'), { x, y } = w.at('strand/boats/potion-1'), had = count(w, 'potion')
    addItem(w.lead, makeItem('cooked_meat', 2))
    noteBlow(w.state, w.at(TRADER))
    w.put(x, y).run(1)
    assert.deepEqual([w.list('strand/boats/potion-1'), count(w, 'potion'), count(w, 'cooked_meat')], ['strand', had, 2])
  })

  it('the grudge is over after a fall, and they are back at their posts', () => {
    const w = strand('boats')
    w.standBy('strand/boats/fire').run(0.1)
    noteBlow(w.state, w.at(TRADER))
    w.wander([262, 176], 10, 3)
    assert.equal(w.fall(), PLACE.boats.wakes)
    w.run(12)
    assert.equal(wrathOf(w.state, 'norpat'), 0)
    for (const e of WHO.filter(e => e.place === 'boats')) { const o = w.at(e.name); assert.deepEqual([o.x, o.y, o.peaceful], [e.x, e.y, true], e.name) }
  })
})

describe('the walrus', () => {
  it('is called by the gong: first he gives his heart, then a prize, then he laughs', () => {
    const w = strand('court'), prize = rollChest(1, PRIZE, 4)
    assert.ok(!NAMED.has(`${prize.type}:${prize.gearType ?? prize.weaponType}`), JSON.stringify(prize))
    win(w)
    assert.deepEqual([hasTalent(w.lead, 'mursun_sydan'), given(w), PRIZE in w.life.record.gone], [true, [], false])
    w.put(...PLACE.court.stand); win(w)
    assert.deepEqual([given(w), PRIZE in w.life.record.gone], [[prize], true])
    w.put(...PLACE.court.stand); win(w)
    assert.deepEqual(given(w), [prize])
    assert.ok(w.at(WALRUS), 'and lives')
  })
  it('another game, another prize', () => {
    const prizes = [1, 2, 3, 4].map(seed => JSON.stringify(rollChest(seed, PRIZE, 4)))
    assert.ok(new Set(prizes).size > 1)
    const w = strand('court', 5, { seed: 3 })
    win(w); win(w)
    assert.deepEqual(given(w).map(c => JSON.stringify(c)), [prizes[2]])
  })
  it('and it is so when the game was left and gone on with between the bouts', () => {
    let w = win(strand('court'))
    w = on(w); assert.ok(hasTalent(w.lead, 'mursun_sydan')); win(w)
    const prize = given(w)
    assert.equal(prize.length, 1)
    w = on(w); assert.deepEqual(given(w), prize)
    win(w); assert.deepEqual(given(w), prize)
  })

  for (const [how, go] of [['run 40 tiles off', w => w.put(...PLACE.boats.stand).run(0.1)], ['fallen', w => { w.fall(); return w }], ['left', on]]) it(`a bout left in the middle is over: ${how}`, () => {
    let w = call(strand('court')).run(3)
    w.at(WALRUS).hp = 12
    w = go(w)
    const e = w.at(WALRUS)
    assert.deepEqual([e.x, e.y, e.hp, !!e.duel, inBout(e), given(w), hasTalent(w.lead, 'mursun_sydan')], [...SEAT, 30, false, false, [], false])
    w.put(...PLACE.court.stand).run(2)
    assert.deepEqual([w.at(WALRUS).peaceful, inBout(w.at(WALRUS))], [true, false])
  })

  it('a prize he has just given is there once, whatever comes in that moment', () => {
    for (const [what, go] of [['a save', on], ['a fall', w => { w.fall(); return w }], ['a save two frames later', w => on(w.run(0.07))]]) {
      let w = win(strand('court'))
      w.life.record.fire = 'strand/boats/fire'   // (where the fallen wake)
      w.at(WALRUS).walrus.rest = 0
      yields(call(w))
      for (let n = 0; !given(w).length; n++) { assert.ok(n < 10, 'it is given at once'); w.frame() }
      const prize = given(w)
      w = go(w)
      assert.deepEqual([given(w), PRIZE in w.life.record.gone], [prize, true], what)
      win(w.put(...PLACE.court.stand).run(3))   // (he laughs his fill first, once somebody is near)
      assert.deepEqual(given(w), prize, `${what}: he laughs`)
    }
  })
  it('beaten, and the game left before he has given it, he has it still', () => {
    let w = win(strand('court'))
    w.at(WALRUS).walrus.rest = 0
    w = on(yields(call(w)))
    assert.deepEqual([given(w), PRIZE in w.life.record.gone], [[], false])
    win(w)
    assert.equal(given(w).length, 1)
  })
})

describe('the gong', () => {
  const hums = (w, seconds, each) => { const was = w.cue('gong-hum'); w.run(seconds, each); return w.cue('gong-hum') - was }
  it('hums every 24 seconds from the second ebb on, not before, and not while they wrestle', () => {
    assert.equal(hums(strand('boats', 1), 49), 0)
    const w = strand('boats', 2)
    assert.equal(hums(w, 48), 2)
    w.put(...PLACE.court.stand)
    call(w)
    assert.equal(hums(w, 25, () => { w.put(RING[0], RING[1] + 2); assert.ok(inBout(w.at(WALRUS))) }), 0)   // (whom he throws out of the ring loses by it)
  })
  it('is heard 60 tiles off', () => {
    assert.ok(CUE_NAMES.includes('gong-hum'))
    assert.equal(RECIPES['gong-hum'].far, 60 * 32)
  })
})
