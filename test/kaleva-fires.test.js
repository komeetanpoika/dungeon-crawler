// The blue fires of the Kalevanlinna map (renderer/pocket/life.js): the four that burn from the start, the one to wake
// at, and a camp's own fire, which turns blue when nobody of the camp is left.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { isBlueFire } from '../renderer/systems/campfire.js'
import { afflict } from '../renderer/systems/afflict.js'

const PLACE = Object.fromEntries(LIFE.mountain.places.map(p => [p.id, p]))
const all = id => PLACE[id].who.map(([n]) => `mountain/${id}/${n}`)
const blue = w => w.state.entities.filter(isBlueFire).map(e => e.lifeKey).sort()
const AT_FIRST = ['mountain/fire/fire', 'mountain/hermit/fire', 'mountain/shrine/fire', 'mountain/stone/fire']
before(ready)

describe('a blue fire', () => {
  it('burns from the start at the first fire, the leaning stone, the hermit\'s and the shrine, and nowhere else', () => {
    assert.deepEqual(blue(lived({ where: 'mountain' })), AT_FIRST)
  })

  // the leaning stone's fire burns at 246,299
  it('is the place to wake once the driven hero stands within 2 tiles of it, and flares up once', () => {
    const w = lived({ where: 'mountain', at: [246, 302] }), fire = w.at('mountain/stone/fire')
    w.life.record.seen = { mountain: ['leaning'] }   // (the stone itself is on the bark already, which asks for a save too)
    w.run(1)
    assert.deepEqual([w.life.record.fire, w.life.asked, w.cue('fire-flare'), fire.flare > 0], [null, false, 0, false])
    w.put(246, 301).frame()
    assert.deepEqual([w.life.record.fire, w.life.asked, w.cue('fire-flare'), fire.flare > 0], ['mountain/stone/fire', true, 1, true])
    // (a ring runs out from it over the ground)
    assert.deepEqual(w.state.shockwaves.map(s => [s.px, s.py, s.maxRadius]), [[246 * 32 + 16, 299 * 32 + 16, 64]])
    w.run(5); w.put(246, 306).run(1); w.put(245, 300).run(1)
    assert.equal(w.cue('fire-flare'), 1)
    assert.equal(fire.flare, 0)
  })

  it('and another one after it; nothing is asked of one who comes back to the last', () => {
    const w = lived({ where: 'mountain', at: [246, 300] })
    w.frame(); w.life.asked = false
    w.put(161, 324).frame()
    assert.deepEqual([w.life.record.fire, w.life.asked, w.cue('fire-flare')], ['mountain/hermit/fire', true, 2])
    w.life.asked = false; w.put(150, 318).run(1); w.put(161, 324).run(1)
    assert.deepEqual([w.life.record.fire, w.life.asked, w.cue('fire-flare')], ['mountain/hermit/fire', false, 2])
  })

  it('is for the driven hero to stand by: a helper there, or one who lies fainted, wakes nobody', () => {
    const w = lived({ where: 'mountain', at: [246, 310] }), { ranged } = w.state.party.members
    w.run(0.5, () => Object.assign(ranged, { x: 246, y: 300, px: 246 * 32 + 16, py: 300 * 32 + 16 }))
    assert.equal(w.life.record.fire, null)
    w.mortal = true; w.lead.hp = 0
    w.put(246, 300).frame()
    assert.equal(w.life.record.fire, null)
  })

  it('mends each of the party who stands by it, 1 in 3 seconds', () => {
    const w = lived({ where: 'mountain', at: [246, 300] }), { melee, ranged, magic } = w.state.party.members
    w.mortal = true
    for (const b of [melee, ranged, magic]) b.hp = 2
    Object.assign(magic, { y: 303, py: 303 * 32 + 16 })
    w.run(6.2)
    assert.deepEqual([melee.hp, ranged.hp, magic.hp], [4, 4, 2])
  })

  it('that no camp has yet is no place to wake', () => {
    const w = lived({ where: 'mountain' })
    w.kill(...all('quarry').slice(1))
    w.put(161, 159).frame()
    assert.equal(w.life.record.fire, null)
  })
})

describe('a camp\'s fire', () => {
  // the outpost's burns at 312,365; the last of its people dies of venom, the party 30 tiles off
  it('turns blue when the last of its people is dead, whoever or whatever killed it', () => {
    const w = lived({ where: 'mountain', at: [301, 372] }), names = all('outpost')
    w.kill(names[0], names[1]).run(1)
    assert.deepEqual(blue(w), AT_FIRST)
    const last = w.at(names[2])
    last.hp = 1; afflict(last, 'venom')
    w.put(282, 372).run(1)
    assert.deepEqual(w.life.record.blue, [])
    w.life.asked = false
    w.run(1)
    assert.deepEqual([w.life.record.blue, w.life.asked, w.cue('fire-flare')], [['mountain/outpost/fire'], true, 1])
    assert.deepEqual(blue(w), [...AT_FIRST, 'mountain/outpost/fire'].sort())
    w.run(2); assert.equal(w.cue('fire-flare'), 1)
  })

  it('counts from then on as the others do', () => {
    const w = lived({ where: 'mountain' })
    w.kill(...all('quarry')).frame()
    w.put(161, 159).frame()
    assert.equal(w.life.record.fire, 'mountain/quarry/fire')
  })

  it('at the ogre\'s camp turns blue when he is dead, wherever he fell', () => {
    const w = lived({ where: 'mountain', at: PLACE.smelter.stand })
    w.kill('mountain/smelter/ogre-1').frame()
    assert.deepEqual(w.life.record.blue, ['mountain/ogre/fire'])
    assert.ok(isBlueFire(w.at('mountain/ogre/fire')))
  })

  it('is lit by the frame its last one falls in, though he is seen falling for a while yet', () => {
    const w = lived({ where: 'mountain', at: PLACE.smelter.stand }), ogre = w.at('mountain/smelter/ogre-1')
    w.kill('mountain/smelter/ogre-1').frame()
    assert.ok(w.state.entities.includes(ogre) && ogre.dying > 0, 'he lies there')
    assert.deepEqual([w.life.record.gone['mountain/smelter/ogre-1'], w.life.record.blue.length], [0, 1])
  })

  it('knows who is dead and what is taken by its name, and nobody else', () => {
    const w = lived({ where: 'mountain', at: PLACE.graves.stand })
    w.run(1)
    assert.deepEqual(w.life.record.gone, {})
    w.kill('mountain/graves/ghost-2'); w.open('mountain/mine/chest').frame()
    assert.deepEqual(Object.keys(w.life.record.gone).sort(), ['mountain/graves/ghost-2', 'mountain/mine/chest'])
    // whoever stands on another map is not gone: the first fire and the mouse beside it, seen from both
    const v = lived({ where: 'mountain' })
    v.run(0.2); v.walkOut().run(0.2); v.walkIn().run(0.2)
    assert.deepEqual(v.life.record.gone, {})
  })
})
