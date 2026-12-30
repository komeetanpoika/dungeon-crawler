// Who trades and keeps the peace on the Kalevanlinna map: the hermit on the mountain and the hunter in the marsh
// (renderer/data/coin.js VENDORS_APART, and `safe`: nothing harms them, renderer/systems/factions.js).
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { ready, lived } from './helpers/life.js'
import { mkHero, mkState, heroHookSpies } from './helpers/hero-state.js'
import { gameParts } from './helpers/game-parts.js'
import { NAMED } from '../renderer/data/kaleva-life.js'
import { VENDORS, VENDORS_APART } from '../renderer/data/coin.js'
import { stock, vendorOf, vendorName, vendorNear, greeting, offer, worth } from '../renderer/systems/coin.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { shops } from '../renderer/loot/data.js'
import { weaponContents } from '../renderer/systems/entities.js'
import { isEnemy, isHittable, isSpellTarget, isDead } from '../renderer/systems/factions.js'
import { heroSwing } from '../renderer/systems/hero-swing.js'
import { resolveCharge } from '../renderer/systems/melee.js'
import { stepProjectiles } from '../renderer/systems/projectiles.js'
import { applyBurst, makeFireZone, updateFireZones } from '../renderer/systems/fire.js'
import { makeBrambleZone, tickZones } from '../renderer/systems/zones.js'
import { markStrike, tickLightning } from '../renderer/systems/spells/lightning.js'
import { applyShockwave } from '../renderer/systems/shockwave.js'
import { thunderclap } from '../renderer/systems/hammer.js'
import { castCone } from '../renderer/systems/magic.js'

before(ready)
const NAME = 'mountain/hermit/hermit-1', HUNTER = 'marsh/hut/villager-1'
const hermit = (at = [163, 323]) => lived({ where: 'mountain', at }).at(NAME)
const hunter = (at = [169, 306]) => lived({ where: 'marsh', at }).at(HUNTER)
const treasures = rows => rows.map(r => `${r.contents.type}:${r.contents.gearType ?? r.contents.weaponType}`).filter(key => NAMED.has(key))
// the counter as it is set out for a party with 30 coins and an empty bag (what a choice opens needs a page)
async function counter(e) {
  const none = () => {}
  const G = await gameParts(['tradeRows'], { state: { player: { inventory: [], coins: 30 }, entities: [e] }, handsFree: none, serveFare: none, buyGood: none, openTrade: none, leaveTrade: none, openInventory: none })
  return G.tradeRows(e).map(r => [r.label, r.price, r.className].filter(Boolean))
}

describe('the hermit', () => {
  it('sells four things, none of them a treasure of the tables', () => {
    const rows = stock('hermit')
    assert.deepEqual(rows.map(r => [r.id, r.price]), [['potion', 10], ['mushroom', 8], ['sparkwand', 24], ['frostwand', 42]])
    for (const { contents: c } of rows) assert.ok(itemFromContents(c), c.type)
    assert.deepEqual(treasures(rows), [])
  })
  it('buys what one has to spare, like anybody who trades', () => {
    const sword = itemFromContents({ type: 'weapon', ...weaponContents('sword') })
    assert.equal(offer('hermit', sword), Math.floor(worth(sword) / 2))
  })
  it('is on no page of the shops', () => {
    assert.ok(!('hermit' in VENDORS))
    assert.ok(!shops().some(s => s.kind === 'hermit'))
  })
  it('sits by his fire, and trades with whoever comes to it', () => {
    const w = lived({ where: 'mountain', at: [162, 323] }), e = w.at(NAME)
    assert.deepEqual([vendorOf(e), vendorName(e)], ['hermit', 'The hermit'])
    assert.ok(vendorNear(w.state) === e)
    assert.deepEqual([greeting('hermit', () => 0), greeting('hermit', () => 0.99)], ['Sit. The fire is free. The rest is not.', 'I came up here for the quiet. You are not quiet.'])
    w.run(30, () => assert.ok(Math.hypot(e.x - 160, e.y - 322) <= 2, `${e.x},${e.y}`))
  })
  it('has a counter to stand at: his four things, what he buys, and the way out', async () => {
    assert.deepEqual(await counter(hermit()), [['Potion', 10], ['Mushroom', 8], ['Spark Wand', 24], ['Frost Wand', 42, 'short'], ['Sell from the bag', 'short'], ['Leave']])
  })
})

describe('the hunter in the marsh', () => {
  it('sells what a hunter does, but no treasure of this map', () => {
    const rows = stock('marsh_hunter')
    assert.deepEqual(rows.map(r => [r.id, r.price, r.contents.count ?? 1]), [['meat', 2, 1], ['cooked_meat', 6, 1], ['arrows', 5, 10], ['bolts', 6, 6], ['shortbow', 24, 1], ['bolas', 24, 1]])
    for (const { contents: c } of rows) if (c.type !== 'ammo') assert.ok(itemFromContents(c), c.type)
    assert.deepEqual(treasures(rows), [])
    assert.ok(treasures(stock('hunter')).length > 0, 'as the hunters of the villages would')
  })
  it('is on no page of the shops, and buys what one has to spare', () => {
    assert.ok(!('marsh_hunter' in VENDORS) && !shops().some(s => s.kind === 'marsh_hunter'))
    const sword = itemFromContents({ type: 'weapon', ...weaponContents('sword') })
    assert.equal(offer('marsh_hunter', sword), Math.floor(worth(sword) / 2))
  })
  it('says what the pike eats, whichever of his greetings it is', () => {
    const lines = [0, 0.99].map(v => greeting('marsh_hunter', () => v))
    assert.deepEqual(lines, ['Raw for the pike, cooked for you. Do not mix them up.', 'The big one comes up for raw meat, at the end of the pier. For nothing else.'])
    assert.deepEqual(VENDORS_APART.marsh_hunter.greet, lines)
  })
  it('stands by his hut, and trades with whoever comes to it', () => {
    const w = lived({ where: 'marsh', at: [169, 306] }), e = w.at(HUNTER)
    assert.deepEqual([vendorOf(e), vendorName(e)], ['marsh_hunter', 'The hunter'])
    assert.ok(vendorNear(w.state) === e)
    w.run(30, () => assert.ok(Math.max(Math.abs(e.x - 169), Math.abs(e.y - 304)) <= 1, `${e.x},${e.y}`))
  })
  it('has a counter to stand at: his six things, what he buys, and the way out', async () => {
    assert.deepEqual(await counter(hunter()), [['Meat', 2], ['Cooked Meat', 6], ['Arrows ×10', 5], ['Bolts ×6', 6], ['Shortbow', 24], ['Bolas', 24], ['Sell from the bag', 'short'], ['Leave']])
  })
})

// Every way there is of hurting or shoving somebody. The hero stands on 2,2 and looks south, whoever it is about on 2,3.
const T = [{ x: 2, y: 3 }], hurt = (e, n) => { e.hp -= n; return e }
const BLOWS = {
  'a blade': (s, hero) => heroSwing(s, hero, resolveCharge('sword', 0), null, heroHookSpies().hooks),
  'an arrow': s => { s.projectiles = [{ px: 80, py: 90, dx: 0, dy: 300, damage: 1, friendly: true }]; for (let n = 0; n < 4; n++) stepProjectiles(s, 1 / 30, { isHittable, hurt }) },
  'a gust': (s, hero) => castCone(s, { mul: 1, stun: 1, knockback: 30 }, hero),
  'a sleep spell': (s, hero) => castCone(s, { mul: 1, sleep: 5 }, hero),
  'lightning': s => { markStrike(s, 2, 3); tickLightning(s, 5, { hurt }) },
  'brambles': s => { s.zones = [makeBrambleZone(s.map, 2, 3, 1, 6, 2, 1)]; for (let n = 0; n < 40; n++) tickZones(s, 1 / 30, { hurt }) },
  'a ball of fire': (s, hero) => { s.entities = applyBurst(s.entities, hero, T).entities },
  'flames': s => { s.entities = updateFireZones([makeFireZone(T)], s.entities, null, 1.1).entities },
  'a shock wave': (s, hero) => { s.entities = applyShockwave(s.entities, hero.px, hero.py).entities },
  'a thunderclap': (s, hero) => thunderclap(hero, s.entities),
}
const bearing = e => JSON.stringify([e.hp, e.inCombat, e.px, e.py, e.knockback, e.kb, e.stunTimer, e.rootTimer, e.slowTimer, e.slow, e.slowMul, e.asleep, e.hostile])

for (const [who, friend, name, kind] of [['the hermit', hermit, NAME, 'hermit'], ['the hunter', hunter, HUNTER, 'marsh_hunter']]) describe(`nothing harms ${who}`, () => {
  for (const [name, blow] of Object.entries(BLOWS)) {
    it(name, () => {
      const struck = change => {
        const hero = mkHero({ weapon: weaponContents('sword') }), state = mkState(hero), e = { ...friend(), x: 2, y: 3, px: 80, py: 112, ai: {}, ...change }
        const was = bearing(e)
        state.entities.push(e)
        blow(state, hero)
        return { state, was, is: state.entities.length ? bearing(state.entities[0]) : 'gone' }
      }
      const his = struck({})
      assert.equal(his.is, his.was)
      if (name === 'an arrow') assert.ok(his.state.projectiles[0]?.py > 120, 'it flies on')
      // the same man without his peace, and at odds with the party (no spell seeks out the peaceful)
      const other = struck({ safe: undefined, hostile: true })
      assert.notEqual(other.is, other.was)
    })
  }
  it('nor is he anybody\'s enemy, nor ever dead', () => {
    const e = friend()
    assert.deepEqual([isEnemy(e), isHittable(e), isSpellTarget(e), isDead({ ...e, hp: 0 })], [false, false, false, false])
  })
  it('and he is the same after a save', () => {
    const e = lived({ text: lived().text() }).at(name)
    assert.deepEqual([e.safe, vendorOf(e)], [true, kind])
  })
})
