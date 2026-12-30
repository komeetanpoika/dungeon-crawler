// The great pike at the end of its pier in the Kalevanlinna map's marsh (renderer/pocket/life-marsh.js tickPike): it
// rises for raw meat and nothing else, takes one blow a rising and keeps its wounds; once struck it hunts whoever is on
// the planks (renderer/systems/monsters/hauki-hunt.js); and what it leaves when it is dead
// lies at the pier's end, for good (renderer/pocket/life-ends.js tickEnd). The same pike in the Wilds:
// wilds-city-sampo-places.test.js; its shadow and the bell: kaleva-pike.test.js.
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { heroHookSpies } from './helpers/hero-state.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { hurtCreature } from '../renderer/systems/creatures.js'
import { makeFireZone, updateFireZones } from '../renderer/systems/fire.js'
import { addItem, itemFromContents, makeItem } from '../renderer/systems/inventory.js'
import { isWalkable, makeShieldContents, weaponContents } from '../renderer/systems/entities.js'
import { sayDuration, think } from '../renderer/systems/feedback.js'
import { readLife } from '../renderer/pocket/life-save.js'
import { cooksMeat } from '../renderer/systems/campfire.js'
import { updateLurker, hitLurker } from '../renderer/systems/monsters/lurker.js'
import { LOCK } from '../renderer/systems/monsters/hauki-hunt.js'
import { mulberry32 } from '../renderer/interior/rng.js'

before(ready)
const PIKE = 'marsh/pond/hauki-1', END = [223, 238], BANK = [231, 238], AWAY = [127, 187]   // (by the sunken shrine)
const HUNGRY = 'Something long and slow turns under the lilies. It looks hungry.', NOTHING = 'It will not rise for nothing. Meat, perhaps.'
const ROLLS = 'The pike rolls over. There is more in its belly than fish.', PRIZES = ['sampo_marsh', 'pike_jaw']
const on = w => lived({ text: w.text() })   // gone on with
const said = w => w.state.feedback.bubble?.text ?? null
const hush = w => { w.state.feedback.bubble = null; return w }
const count = (w, kind) => w.lead.inventory.reduce((n, i) => n + (i.kind === kind ? i.count ?? 1 : 0), 0)
const blade = () => itemFromContents({ type: 'weapon', ...weaponContents('hatchet') })

// The party on `at`, with a hatchet in the lead's hand and this in its bag.
function pond(goods = [], at = END) {
  const w = lived({ where: 'marsh', at, clock: 200 })
  w.lead.weapon = blade()
  w.lead.inventory = []
  for (const [kind, n] of goods) addItem(w.lead, makeItem(kind, n))
  return w
}
const pike = w => w.at(PIKE), state = w => pike(w)?.lurk?.state
// until it is up beside the pier, for at most so long; whether it came
function rises(w, seconds = 4) {
  for (const end = w.t + seconds; w.t < end && state(w) !== 'up';) w.frame()
  return state(w) === 'up'
}
// one stroke to the west, where it comes up
function strike(w, hero = w.lead, facing = 'west') {
  hero.facing = facing
  heroSwing(w.state, hero, resolveCharge('hatchet', 0), null, heroHookSpies().hooks)
  return pike(w)?.hp ?? 0
}
const side = w => (pike(w).y < END[1] ? 'north' : 'south')
const PLANKS = [223, 229]   // (where it can come up on both sides)
// Roused, it comes: whoever is driven waits for its shadow, steps two planks aside once it has chosen where, and is back
// beside it when it is up and has bitten the air. Whether it can be struck now.
function duel(w, seconds = 9) {
  for (const end = w.t + seconds; w.t < end;) {
    w.frame()
    const L = pike(w).lurk
    if (L.state === 'stalk' && L.t <= LOCK) w.put(pike(w).lurk.col + (pike(w).lurk.col > 226 ? -2 : 2), END[1])
    if (L.state === 'up' && L.t < L.long - 0.1 && !L.again) { w.put(pike(w).x, END[1]); return true }
  }
  return false
}
const slay = w => { w.kill(PIKE); return w }
// where what it left lies, on whatever map, and how much of it is in the bag
const lies = w => w.everything().filter(e => e.type === 'floating_item' && PRIZES.includes(e.contents.type)).map(e => [e.contents.type, e.x, e.y])
const bagged = w => PRIZES.map(kind => count(w, kind))

describe('the great pike', () => {
  it('rises for raw meat at the pier\'s end, and one piece is enough for whoever stays: roused, it comes by itself', () => {
    const w = pond([['meat', 2]])
    assert.ok(rises(w))
    assert.deepEqual([pike(w).x, pike(w).y, count(w, 'meat'), pike(w).hp], [222, 238, 1, 5])
    assert.equal(strike(w), 4)
    assert.equal(strike(w), 4, 'a second stroke meets water')
    for (const left of [3, 2, 1, 0]) { assert.ok(duel(w), `with ${left + 1} left it comes`); assert.equal(strike(w, w.lead, side(w)), left) }
    w.run(1)
    assert.deepEqual([w.list(PIKE), count(w, 'meat')], [null, 1])
    assert.ok(PIKE in w.life.record.gone)
  })
  it('goes down again if nobody strikes it, and is not roused: the next time costs another piece', () => {
    const w = pond([['meat', 2]])
    for (const left of [1, 0]) { assert.ok(rises(w)); assert.equal(count(w, 'meat'), left); w.run(3.4) }
    assert.ok(!rises(w, 6))
  })
  it('for nothing else, and nowhere else', () => {
    for (const [goods, at] of [[[], END], [[['cooked_meat', 3], ['herring', 2]], END], [[['meat', 3]], [END[0] + 1, END[1]]], [[['meat', 3]], BANK]]) {
      const w = pond(goods, at)
      assert.ok(!rises(w, 6), JSON.stringify([goods, at]))
      assert.deepEqual(w.lead.inventory.map(i => [i.kind, i.count]), goods)
    }
  })
  it('takes one blow a rising, whatever falls on it at once, and a helper\'s blade leaves it alone', () => {
    const w = pond([['meat', 1]])
    assert.ok(rises(w))
    for (const helper of w.party.filter(b => b !== w.lead)) { helper.weapon = blade(); assert.equal(strike(w, helper), 5) }
    const { state } = w, hurt = (e, n, o) => hurtCreature(state, e, n, o)
    state.entities = updateFireZones([makeFireZone([{ x: 222, y: 238 }])], state.entities, null, 1.1, { hurt }).entities
    assert.equal(pike(w).hp, 4, 'burning ground')
    hurt(pike(w), 9, { source: 'player', via: 'shot' })
    assert.equal(strike(w), 4, 'an arrow and a blade as well')
  })
  it('keeps its wounds: 40 tiles away, off the map, over a fall, a morning and a save', () => {
    const w = pond([['meat', 3]]), hp = g => [pike(g).hp, pike(g).maxHp, g.names().filter(n => n === PIKE).length], hurt = [4, 5, 1]
    assert.ok(rises(w))
    strike(w)
    assert.deepEqual(hp(w.put(...AWAY).run(1)), hurt, 'away')
    assert.deepEqual(hp(w.walkOut().run(0.2)), hurt, 'off the map')
    w.walkIn('marsh').put(...END).run(0.2).fall()
    assert.deepEqual(hp(w.run(0.2)), hurt, 'fallen')
    w.save.clock = 71.9
    assert.deepEqual(hp(w.run(1)), hurt, 'in the morning')
    const v = on(on(w))
    assert.deepEqual(hp(v), hurt, 'gone on with')
    v.lead.weapon = blade()
    v.walkIn('marsh').put(...END)
    assert.ok(rises(v), 'for another piece')
    assert.equal(strike(v), 3)
  })
  it('an old save has none of its wounds, and one that says something else of them is broken', () => {
    const w = pond([['meat', 1]])
    assert.ok(rises(w))
    strike(w)
    const raw = JSON.parse(w.text())
    assert.deepEqual(raw.life.hurt, { [PIKE]: 4 })
    for (const hurt of [[], { [PIKE]: 0 }, { [PIKE]: 1.5 }, { [PIKE]: 'two' }]) assert.ok(readLife(JSON.stringify({ ...raw, life: { ...raw.life, hurt } })).broken, JSON.stringify(hurt))
    delete raw.life.hurt; delete raw.life.held
    assert.equal(pike(lived({ text: JSON.stringify(raw) })).hp, 5)
  })
})

describe('the great pike roused', () => {
  const roused = (goods = [['meat', 1]]) => { const w = pond(goods); assert.ok(rises(w)); strike(w); return w }
  // the next time it comes for them, with whoever is driven standing on `x`; `each` a frame
  const comes = (w, x, each = () => {}) => {
    w.put(x, END[1])
    for (let rose = false, end = w.t + 9; w.t < end && !(rose && state(w) !== 'rising');) { w.frame(); rose ||= state(w) === 'rising'; each(pike(w).lurk) }
    return pike(w)
  }
  it('comes up beside whoever stands on the planks, north or south of them, bites and shoves; the armour takes its part', () => {
    const sides = new Set()
    for (let seed = 1; seed <= 6; seed++) {
      const w = roused(); Math.random = mulberry32(seed); w.mortal = true; w.lead.gear = {}; w.lead.hp = w.lead.maxHp
      const e = comes(w, 226)
      assert.equal(e.x, 226); assert.equal(Math.abs(e.y - END[1]), 1)
      sides.add(e.y)
      assert.ok(w.lead.hp < w.lead.maxHp, 'bitten')
    }
    assert.equal(sides.size, 2, 'now on one side, now on the other')
  })
  it('shows its shadow first, on the side it will come up, for a second at least, and stops choosing in time to step away', () => {
    const w = roused(); let shown = 0, chosen = null, nose = null
    const e = comes(w, 225, L => { if (L.state !== 'stalk') return; if (w.state.pike?.a > 0.5) shown += 1 / 30; nose = w.state.pike.spine[0]; if (L.t <= LOCK) chosen ??= L.t })
    assert.ok(shown >= 0.8, `${shown} s of it`)
    assert.ok(chosen >= LOCK - 0.05 && LOCK >= 0.4)
    assert.ok(Math.abs(nose[0] / 32 - e.x - 0.5) < 0.6 && Math.sign(nose[1] / 32 - END[1] - 0.5) === Math.sign(e.y - END[1]), `${nose.map(v => v / 32)} for ${e.x},${e.y}`)
  })
  it('goes straight down again when its bite lands: only one that misses can be struck at leisure', () => {
    const w = roused(); w.mortal = true; w.lead.gear = {}; w.lead.hp = w.lead.maxHp
    comes(w, 226)
    assert.ok(w.lead.hp < w.lead.maxHp, 'bitten')
    assert.equal(state(w), 'sinking')
    assert.equal(strike(w, w.lead, side(w)), 4, 'no blow reaches it')
    // nor does one whom nothing harms for a moment after a blow get it at his feet
    const v = roused(), hp = v.lead.hp = v.lead.maxHp; v.mortal = true
    v.lead.invulnTimer = 9; comes(v, 226)
    assert.deepEqual([v.lead.hp, state(v)], [hp, 'sinking'])
  })
  it('lies there too when a shield turned its bite', () => {
    const w = roused(); w.mortal = true; w.lead.hp = w.lead.maxHp
    const { type, ...buckler } = makeShieldContents('buckler')
    w.lead.gear.melee.off = { kind: 'shield', ...buckler }
    const e = comes(w, 226, L => { if (L.state === 'rising') Object.assign(w.lead, { facing: side(w), blocking: true }) })
    assert.equal(w.lead.hp, w.lead.maxHp, 'turned')
    assert.ok(e.lurk.t >= 1, `${e.lurk.t} s left`)
  })
  it('misses whoever has gone a plank and a half on, and lies there to be struck for a second and more', () => {
    const w = roused(); w.mortal = true; w.lead.hp = w.lead.maxHp
    assert.ok(duel(w))
    assert.equal(w.lead.hp, w.lead.maxHp)
    assert.ok(pike(w).lurk.t >= 1, `${pike(w).lurk.t} s left`)
    assert.equal(strike(w, w.lead, side(w)), 3)
  })
  it('with two wounds left comes twice, the second time from the other side and sooner', () => {
    const w = roused(); pike(w).hp = 2
    const ups = []; let was = null, stalks = []
    w.put(225, END[1])
    for (const end = w.t + 9; w.t < end && ups.length < 2;) { w.frame(); const L = pike(w).lurk; if (L.state !== was && L.state === 'rising') ups.push([pike(w).y, L.again]); if (L.state !== was && L.state === 'stalk') stalks.push(L.t); was = L.state }
    assert.equal(ups.length, 2)
    assert.ok(ups[0][0] !== ups[1][0], 'from the other side')
    assert.deepEqual(ups.map(u => !!u[1]), [true, false])
    assert.ok(stalks[1] < stalks[0] && stalks[1] >= LOCK + 0.2, String(stalks))
  })
  it('lets whoever goes ashore be, and forgets: then it wants meat again', () => {
    const w = roused([['meat', 1]])
    w.put(...BANK); let up = false
    w.run(7, () => { up ||= state(w) === 'up' })
    assert.ok(!up, 'nobody on the planks')
    w.put(225, END[1]).run(6, () => { up ||= state(w) === 'up' })
    assert.ok(!up, 'it has forgotten them')
    addItem(w.lead, makeItem('meat', 1))
    assert.ok(rises(w.put(...END)))
  })
  it('is said to be angry, once a visit', () => {
    const w = roused()
    hush(w).run(0.3)
    assert.equal(said(w), 'Now it is angry. Watch for its shadow.')
    assert.equal(said(hush(w).run(0.2)), null)
  })
  it('is the pike of the Wilds no more than it was: there it only takes the meat', () => {
    const e = { type: 'hauki', hp: 3, maxHp: 3, px: 0, py: 0, lurkSpots: [{ x: 4, y: 5 }], lurkPier: { x: 5, y: 5 } }, s = { player: { x: 5, y: 5, px: 176, py: 176, inventory: [makeItem('meat', 1)] }, feedback: { floats: [] }, entities: [e] }
    const seen = new Set()
    for (let i = 0; i < 40 * 8; i++) { updateLurker(e, s, 1 / 40); seen.add(e.lurk.state); if (e.lurk.state === 'up' && e.hp === 3) hitLurker(e, s, 5) }
    assert.deepEqual([[...seen].sort(), e.hp], [['rising', 'sinking', 'under', 'up'], 2])
  })
})

describe('raw meat', () => {
  it('stays raw on the fires one wakes at, and is cooked on any other', () => {
    const w = lived({ where: 'marsh', at: [350, 246] }), at = name => w.at(name)
    const blue = at('marsh/birch/fire'), red = at('marsh/still/fire')
    assert.ok(blue.blue && !red.blue)
    assert.deepEqual([cooksMeat(blue), cooksMeat(red), cooksMeat({ type: 'campfire', blue: true })], [false, true, true], 'one\'s own fire cooks, whatever its colour')
    for (const name of ['pullopete-1', 'guard-1', 'guard-2']) w.kill(`marsh/still/${name}`)
    w.run(0.2)
    assert.deepEqual([at('marsh/still/fire').blue, cooksMeat(at('marsh/still/fire'))], [true, false], 'and none that has turned blue')
  })
})

describe('what the party says of it', () => {
  it('that something is in the water, within ten tiles of the pier, once a visit', () => {
    const w = pond([['meat', 1]], [242, 238]).run(0.2)
    assert.equal(said(w), null)
    think(w.put(241, 238).state, 'something else')
    assert.equal(said(w.run(0.2)), 'something else')
    assert.equal(said(hush(w).run(0.2)), HUNGRY)
    assert.equal(said(hush(w).run(2)), null)
    w.walkOut().walkIn('marsh').put(...BANK)
    assert.equal(said(hush(w).run(0.2)), HUNGRY)
  })
  it('and at the end of the pier with no raw meat, what it wants, once a visit', () => {
    const w = pond([['cooked_meat', 1]], BANK).run(1)
    assert.equal(said(w), HUNGRY)
    hush(w).put(END[0] + 1, END[1]).run(0.5)
    assert.equal(said(w), null, 'not a step short of it')
    assert.equal(said(w.put(...END).run(0.2)), NOTHING)
    assert.equal(said(hush(w).run(2)), null)
    w.walkOut().walkIn('marsh').put(...END)
    assert.equal(said(hush(w).run(0.2)), HUNGRY)
    assert.equal(said(hush(w).run(0.2)), NOTHING)
  })
  it('... which nobody with a piece of it hears, nor while it is up; but once it has gone down again with the last', () => {
    const w = pond([['meat', 1]], BANK).run(0.2)
    assert.ok(rises(hush(w).put(...END)))
    while (state(w) !== 'under') { assert.equal(said(w), null, state(w)); w.frame() }
    assert.deepEqual([count(w, 'meat'), said(w.run(0.1))], [0, NOTHING])
  })
})

describe('what is said at the guardians', () => {
  it('stays long enough to be read', () => {
    const stays = w => assert.equal(w.state.feedback.bubble.dur, sayDuration(said(w)), said(w))
    const lion = lived({ where: 'mountain', at: [224, 241], clock: 200 }).run(0.1)
    stays(lion)
    stays(hush(lion).kill('mountain/bowl/pohjanvahti-1'))
    const v = pond([], BANK).run(0.2)
    stays(v)
    stays(hush(v).put(...END).run(0.2))
    stays(slay(hush(v)))
    assert.ok(sayDuration(HUNGRY) > 6)
  })
})

describe('what it leaves', () => {
  it('the hopper and the jawbone, at the end of the pier, side by side', () => {
    const w = slay(pond([], BANK))
    assert.deepEqual([lies(w), said(w), w.cue('key-pickup')], [[['sampo_marsh', ...END], ['pike_jaw', END[0] + 1, END[1]]], ROLLS, 1])
    for (const e of w.state.entities) if (e.type === 'floating_item' && !e.lifeKey) { const c = w.state.map[e.y][e.x]; assert.ok(isWalkable(c.tile, c), `${e.contents.type} in the water at ${e.x},${e.y}`) }
  })
  it('each picked up once, and never laid again', () => {
    let w = slay(pond())
    w.run(0.2).put(END[0] + 1, END[1]).run(0.2).put(...BANK).run(1)
    for (let n = 0; n < 2; n++, w = on(w).run(0.5)) assert.deepEqual([lies(w), bagged(w), w.cue('key-pickup') <= 1], [[], [1, 1], true])
    assert.notEqual(said(w), ROLLS)
  })
  it('they lie there while the bag is full, in a game gone on with too', () => {
    const w = pond()
    w.lead.inventory = Array.from({ length: w.lead.maxInventory }, blade)
    slay(w).run(0.5).put(END[0] + 1, END[1]).run(0.5)
    const both = [['sampo_marsh', ...END], ['pike_jaw', END[0] + 1, END[1]]]
    assert.deepEqual([lies(w), bagged(w)], [both, [0, 0]])
    const v = on(w).run(0.5)
    assert.deepEqual([lies(v), bagged(v)], [both, [0, 0]])
    v.lead.inventory.length -= 2
    v.put(...END).run(0.2).put(END[0] + 1, END[1]).run(0.2)
    assert.deepEqual([lies(v), bagged(v)], [[], [1, 1]])
  })
  it('one of them carried off, only the other is laid where it is lost', () => {
    const w = slay(pond([], BANK))
    w.state.entities = w.state.entities.filter(e => e.contents?.type !== 'pike_jaw')
    w.frame()
    assert.deepEqual(lies(w).map(([kind]) => kind).sort(), ['pike_jaw', 'sampo_marsh'])
  })
  it('they are there too when it died in the moment the party fell and the game was left', () => {
    const w = pond()
    w.fall()   // (it stood at no blue fire yet: it wakes by the city)
    pike(w).hp = 0
    w.run(0.1)
    assert.deepEqual([w.pocket.where, lies(w)], ['outside', []])
    const v = on(w).walkIn('marsh').run(0.1)
    assert.deepEqual([lies(v).map(([kind]) => kind), said(v)], [PRIZES, ROLLS])
  })
})

describe('the shadow in the pond', () => {
  it('is gone with it, for good, and the bell tolls on', () => {
    const w = slay(pond([], BANK)).run(0.2)
    assert.equal(w.state.pike, null)
    const jetty = w.pocket.regions.marsh.place.points.find(p => p.label === 'jetty')
    w.put(jetty.x + 60, jetty.y).run(0.1).put(jetty.x, jetty.y).run(0.1)
    assert.deepEqual([w.state.pike, w.cue('marsh-bell')], [null, 1])
    assert.equal(on(w).run(0.2).state.pike, null)
    assert.ok(pond([], BANK).run(0.2).state.pike, 'and in a new game it is there')
  })
  it('does not swim about while the pike itself is up', () => {
    const w = pond([['meat', 1]])
    assert.ok(rises(w))
    w.put(...BANK)
    while (state(w) !== 'under') { w.frame(); assert.ok(w.state.pike.a === 0, `${w.state.pike.a} while it is ${state(w)}`) }
    w.run(2.1)
    assert.equal(w.state.pike.a, 1)
  })
})
