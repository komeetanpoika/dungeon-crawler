// The lion at the lock of the copper bowl on the Kalevanlinna map (renderer/pocket/life-ends.js tickEnd): made of
// the dark, so that a blow finds it in the light of a fire only, and when it is gone the dark is too. The bowl itself:
// kaleva-bowl.test.js. The same lion in the Wilds: wilds-city-sampo-places.test.js.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived } from './helpers/life.js'
import { hurtCreature } from '../renderer/systems/creatures.js'
import { lightSources } from '../renderer/systems/weather.js'
import { makeCampfire } from '../renderer/systems/campfire.js'
import { makeFireZone } from '../renderer/systems/fire.js'
import { think } from '../renderer/systems/feedback.js'

before(ready)
const LION = 'mountain/bowl/pohjanvahti-1', STANDS = [[224, 229], [219, 237], [229, 237]], NOON = 200, NIGHT = 300
// the party in the bowl, the door and the three stands seen
function inBowl(at = [224, 241]) {
  const w = lived({ where: 'mountain', at, clock: NOON })
  for (const [x, y] of [[224, 234], ...STANDS]) w.state.map[y][x].explored = true
  return w.run(0.1)
}
// what a blow of 2 takes off it where it is
const blow = w => { const e = w.at(LION), { hp } = e; hurtCreature(w.state, e, 2); return hp - e.hp }
const burning = w => w.state.entities.filter(e => e.type === 'campfire' && e.brazier).length
const stones = w => w.state.entities.filter(e => e.type === 'floating_item' && e.contents.type === 'sampo_mountain').map(e => [e.x, e.y])
const carried = w => w.lead.inventory.reduce((n, i) => n + (i.kind === 'sampo_mountain' ? i.count ?? 1 : 0), 0)
const said = w => w.state.feedback.bubble?.text ?? null
const LIFTED = 'The dark lifts off the hills like a lid. There is a stone where the beast stood.'

describe('the lion, and what hurts it', () => {
  it('no blow does by the door\'s own light, though it stands in it', () => {
    const w = inBowl(), e = w.at(LION), door = lightSources(w.state).find(l => l.shine === 'lock')
    assert.ok(Math.hypot(e.px - door.px, e.py - door.py) < door.r * 32)
    assert.equal(blow(w), 0)
  })
  for (const [x, y] of STANDS) it(`one does by the fire at ${x},${y} alone`, () => {
    const w = inBowl([x, y + 1]).run(1)
    assert.equal(burning(w), 1)
    assert.equal(blow(w), 2)
  })
  it('and by whatever fire the party brings, as far as its light reaches', () => {
    for (const [far, off] of [[5, 0], [4, 2]]) {
      const w = inBowl(), e = w.at(LION)
      w.state.entities.push(makeCampfire(e.x + far, e.y))
      assert.equal(blow(w), off, `a campfire ${far} tiles from it`)
    }
    const w = inBowl(), e = w.at(LION)
    w.state.fireZones.push(makeFireZone([{ x: e.x + 1, y: e.y }]))
    assert.equal(blow(w), 2, 'burning ground')
  })
  it('it is whole at its post again when the party falls, and the fires burn down as ever', () => {
    const w = inBowl([246, 300])   // (a blue fire, to wake at)
    w.put(224, 230).run(1)
    assert.equal(blow(w), 2)
    w.fall()
    const e = w.at(LION)
    assert.deepEqual([e.hp, e.x, e.y, burning(w)], [16, 224, 233, 1])
    w.run(60)
    assert.equal(burning(w), 0)
    w.put(224, 241).run(0.5)
    assert.equal(blow(w), 0)
  })
})

describe('the dark over the bowl', () => {
  it('is remarked on within 30 tiles of the door, once', () => {
    const w = lived({ where: 'mountain', at: [193, 234], clock: NOON }).run(0.2)
    assert.equal(said(w), null)
    w.put(194, 234)
    think(w.state, 'something else')   // (it lets a thought be thought to its end)
    w.run(0.2)
    assert.equal(said(w), 'something else')
    w.state.feedback.bubble = null
    w.run(0.2)
    assert.equal(said(w), 'Noon, and dark as a cellar. The sun has not been up here in a long time.')
    w.state.feedback.bubble = null
    w.run(1)
    assert.equal(said(w), null)
  })
  it('... by day, when there is something to remark on', () => {
    const w = lived({ where: 'mountain', at: [194, 234], clock: NIGHT }).run(0.2)
    assert.equal(said(w), null)
    w.save.clock = NOON
    w.run(0.2)
    assert.match(said(w), /^Noon/)
  })
  it('goes with the lion, for good, and the stone lies by the door', () => {
    const w = inBowl().run(3)
    assert.equal(w.state.gloom, 1)
    w.kill(LION)
    assert.deepEqual([stones(w), said(w), w.cue('key-pickup')], [[[224, 234]], LIFTED, 1])
    w.run(3)
    assert.equal(w.state.gloom, 0)
    // out over the mouth and back, and in a game gone on with; and nothing more is said of it
    w.state.feedback.bubble = null
    w.walkOut().walkIn().put(224, 241).run(1)
    const lasts = [0, [[224, 234]], null, null], now = g => [g.state.gloom, stones(g), g.list(LION), said(g)]
    assert.deepEqual(now(w), lasts)
    assert.deepEqual(now(lived({ text: w.text() }).run(1)), lasts)
  })
})

describe('the stone', () => {
  it('is picked up once, and never laid again', () => {
    const w = inBowl()
    w.kill(LION)
    w.put(224, 234).run(0.2)
    w.put(224, 241).run(0.2)
    assert.deepEqual([stones(w), carried(w)], [[], 1])
    const again = lived({ text: w.text() }).run(0.5)
    assert.deepEqual([stones(again), carried(again)], [[], 1])
  })
  it('put down on another map and left there, it is found here again by whoever looks, and is there no more', () => {
    const w = inBowl()
    w.kill(LION)
    const i = w.state.entities.findIndex(e => e.contents?.type === 'sampo_mountain')
    w.pocket.kept.outside.push(...w.state.entities.splice(i, 1).map(e => Object.assign(e, { x: 191, y: 154 })))
    const again = lived({ text: w.text() }).run(0.5)
    assert.deepEqual([stones(again), again.listOf('outside').filter(e => e.contents?.type === 'sampo_mountain').length], [[[224, 234]], 0])
  })
  it('is there too when the lion died in the moment the party fell, and the game was left before it was back', () => {
    const w = inBowl()
    w.fall()   // (it stood at no blue fire yet: it wakes by the city)
    w.at(LION).hp = 0
    w.run(0.1)
    assert.deepEqual([w.pocket.where, w.list(LION) && w.at(LION).hp], ['outside', 0])
    const again = lived({ text: w.text() }).walkIn().run(0.1)
    assert.deepEqual([stones(again), said(again)], [[[224, 234]], LIFTED])
  })
})
