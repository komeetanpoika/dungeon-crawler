// The loot page's data (renderer/loot/data.js): the odds it shows are the
// roll's own, every piece of gear is on it with somewhere to come from, and
// the whole snapshot is plain data a page can be handed.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { chestOdds, heroWith, allCases, caseKey, buildSnapshot, gearList, shops, depthOfTier, TIERS, PARTY_KEYS } from '../renderer/loot/data.js'
import { rollChestLoot, lootTierFor, BASE_WEIGHTS } from '../renderer/systems/loot.js'
import { WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, WORN_TYPES, GARB_TYPES, AMMO_KINDS } from '../renderer/systems/entities.js'
import { VENDORS, VALUES, MARKUP, PURSES } from '../renderer/data/coin.js'
import { TALENTS } from '../renderer/systems/talents.js'
import { tierAt, lootDepthFor } from '../renderer/wilds/layout.js'
import { pct, oneIn } from '../renderer/loot/page.js'

const sum = list => list.reduce((a, b) => a + b, 0)
const flat = bands => bands.flatMap(b => b.things)
// a small seeded generator, so the sampling below is the same on every run
function seeded(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const idOf = c => c.type === 'potion' ? 'potion' : c.type === 'ammo' ? `ammo:${c.ammoKind}` : `${c.type}:${c.gearType ?? c.weaponType}`

describe('the odds of a chest', () => {
  it('add up to one, band by band and thing by thing, in every case', () => {
    const cases = allCases()
    assert.equal(Object.keys(cases).length, 4 * 8 * 8)
    for (const [key, bands] of Object.entries(cases)) {
      assert.ok(Math.abs(sum(bands.map(b => b.s)) - 1) < 1e-9, `${key}: shares`)
      assert.ok(Math.abs(sum(bands.flatMap(b => b.i.map(([, c]) => c))) - 1) < 1e-9, `${key}: chances`)
      for (const b of bands) assert.ok(Math.abs(sum(b.i.map(([, c]) => c)) - b.s) < 1e-9, `${key}: the ${b.n} band`)
    }
  })
  it('are what the roll itself does: 200 000 chests land within sampling error of every figure', () => {
    for (const [tier, party, ammo] of [[1, [], []], [3, ['ranged'], ['arrow']], [4, PARTY_KEYS, AMMO_KINDS], [4, ['magic'], ['stone', 'bolt']]]) {
      const hero = heroWith({ party, ammo }), depth = depthOfTier(tier)
      const want = Object.fromEntries(flat(chestOdds(depth, hero)).map(t => [t.id, t.chance]))
      const rng = seeded(tier * 1000 + party.length * 10 + ammo.length), N = 200_000, got = {}
      for (let i = 0; i < N; i++) { const id = idOf(rollChestLoot(depth, rng, hero)); got[id] = (got[id] ?? 0) + 1 }
      assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), `tier ${tier}: the same things, no more and no fewer`)
      for (const [id, p] of Object.entries(want)) {
        const sd = Math.sqrt(p * (1 - p) / N)
        assert.ok(Math.abs(got[id] / N - p) < 5 * sd + 1e-9, `tier ${tier} ${id}: rolled ${(got[id] / N).toFixed(4)}, shown ${p.toFixed(4)}`)
      }
    }
  })
  it('a category the hero cannot use is marked a teaser, and offers the plainest of its kind', () => {
    const bands = chestOdds(depthOfTier(4), heroWith({ party: ['heavy_steel'], ammo: [] }))
    const wand = bands.find(b => b.name === 'wand'), melee = bands.find(b => b.name === 'melee')
    assert.equal(wand.tease, true)
    assert.deepEqual(wand.things.map(t => t.id), ['wand:sparkwand'])
    assert.equal(melee.tease, false)
    assert.equal(bands.find(b => b.name === 'ammo'), undefined, 'no bow carried, no ammunition offered')
  })
  it('a veteran sees the base weights as they are', () => {
    const bands = chestOdds(depthOfTier(4), heroWith({ party: PARTY_KEYS, ammo: AMMO_KINDS }))
    for (const b of bands) assert.ok(Math.abs(b.share - BASE_WEIGHTS[b.name] / 100) < 1e-9, b.name)
  })
  it('the four tiers are the four rungs of the roll, the Wilds\' own rings and the Rush\'s floors', () => {
    assert.deepEqual(TIERS.map(t => lootTierFor(depthOfTier(t))), [1, 2, 3, 4])
    assert.deepEqual([[0, 0], [2, 2], [3, 0], [5, 3], [6, 0], [8, 3], [9, 0], [30, 30]].map(([x, y]) => lootTierFor(lootDepthFor(tierAt(x, y)))), [1, 1, 2, 2, 3, 3, 4, 4])
    assert.deepEqual(buildSnapshot().rushTiers.map(r => r.tier), [1, 1, 2, 3, 4])
  })
  it('the case key reads the same from sets as from lists', () => {
    assert.equal(caseKey(3, ['heavy_steel', 'ranged'], ['stone']), '3|101|001')
    assert.equal(caseKey(1, [], []), '1|000|000')
  })
})

describe('the snapshot', () => {
  const snap = buildSnapshot()
  it('asks who is in the party: the Archer, the Mage and Heavy steel', () => {
    assert.deepEqual(snap.party, [{ key: 'ranged', name: 'Archer' }, { key: 'magic', name: 'Mage' }, { key: 'heavy_steel', name: 'Heavy steel' }])
    assert.equal(snap.garb, undefined)
    assert.ok(Object.keys(snap.cases).every(k => k.split('|')[1].length === 3 && k.split('|')[2].length === AMMO_KINDS.length))
  })
  it('a party of one Warrior cannot use bows or wands; the Archer can use bows', () => {
    const w = chestOdds(depthOfTier(4), heroWith({ party: [], ammo: [] })), a = chestOdds(depthOfTier(4), heroWith({ party: ['ranged'], ammo: [] }))
    assert.equal(w.find(b => b.name === 'ranged').tease, true)
    assert.equal(a.find(b => b.name === 'ranged').tease, false)
    assert.equal(heroWith({ party: ['heavy_steel'] }).talents[0], 'heavy_steel')
    assert.deepEqual(heroWith({ party: ['heavy_steel'] }).joinedClasses, ['melee'])
  })
  it('is plain data: it survives a trip through JSON unchanged', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap)
  })
  it('lists every piece of gear the game has, each with a name and a picture', () => {
    const keys = [WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES, WORN_TYPES, GARB_TYPES].flatMap(t => Object.keys(t))
    // (all but the cheat's sword, which is in no world)
    assert.equal(snap.gear.length, keys.length - 1)
    assert.equal(gearList().length, keys.length - 1)
    assert.ok(!snap.gear.some(g => g.key === 'maunonmiekka'))
    for (const g of snap.gear) {
      assert.ok(g.name && g.slot, g.id)
      assert.ok(g.icon, `${g.id} has no picture`)
      assert.ok(snap.things[g.id], g.id)
    }
  })
  it('every piece comes from somewhere: a chest, a shelf or a place in the world', () => {
    for (const g of snap.gear) {
      const found = g.tiers.some(c => c > 0) || g.sold.length > 0 || !!g.world
      assert.ok(found, `${g.id} (${g.name}) has no source on the page: give it a line in data/loot-sources.js WORLD_SOURCES`)
    }
  })
  it('a piece no chest rolls and nobody sells says where the world keeps it', () => {
    for (const g of snap.gear) if (!g.tiers.some(c => c > 0) && !g.sold.length) assert.ok(g.world, g.id)
  })
  it('everything a case names is a thing the page can draw', () => {
    for (const bands of Object.values(snap.cases)) for (const b of bands) for (const [id] of b.i) assert.ok(snap.things[id], id)
  })
  it('the shelves are the vendors\' own, at three times a thing\'s worth', () => {
    assert.deepEqual(snap.shops.map(s => s.kind), Object.keys(VENDORS))
    assert.deepEqual(shops().map(s => s.kind), Object.keys(VENDORS))
    const smith = snap.shops.find(s => s.kind === 'smith')
    assert.equal(smith.pays, 1)
    assert.equal(smith.goods.find(g => g.id === 'weapon:spear').price, VALUES.weapon.spear * MARKUP)
    const spear = snap.gear.find(g => g.id === 'weapon:spear')
    assert.deepEqual(spear.sold, [{ by: 'The smith', price: VALUES.weapon.spear * MARKUP }])
    assert.ok(snap.shops.find(s => s.kind === 'innkeeper').fare.length > 0)
    for (const s of snap.shops) assert.ok(s.where.length > 0, `${s.kind} trades nowhere`)
  })
  it('everyone who carries a purse has a name a player would know them by', () => {
    assert.deepEqual(snap.purses.map(p => p.key), Object.keys(PURSES))
    for (const p of snap.purses) assert.notEqual(p.name, p.key, `${p.key} needs a name in data/loot-sources.js CREATURE_NAMES`)
  })
  it('every talent is told, with who teaches it', () => {
    assert.deepEqual(snap.talents.map(t => t.key).sort(), Object.keys(TALENTS).sort())
    for (const t of snap.talents) assert.ok(t.name && t.does && t.from, t.key)
  })
  it('the animals that leave meat are the species table\'s own, the likeliest first', () => {
    assert.ok(snap.meat.length >= 8)
    assert.equal(snap.meat[0].odds, 1)
    assert.ok(snap.meat.every((m, i) => i === 0 || m.odds <= snap.meat[i - 1].odds))
  })
  it('each tier says where it is found', () => {
    for (const t of snap.tiers) assert.ok(t.name && t.where && t.rush, `tier ${t.tier}`)
  })
  it('the seal folk\'s wares have a label and a price', () => {
    for (const w of snap.wares) { assert.ok(w.label, w.id); assert.ok(w.price.count > 0 && w.price.item, w.id) }
  })
})

describe('how a chance is written', () => {
  it('to three figures at most, and never as nothing when it can happen', () => {
    assert.equal(pct(0.24), '24.0 %')
    assert.equal(pct(0.0214), '2.1 %')
    assert.equal(pct(0.004), '0.40 %')
    assert.equal(pct(0), '–')
    assert.equal(oneIn(0.02), '1 chest in 50')
    assert.equal(oneIn(0), '')
  })
})
