import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { rollChestLoot, lootTierFor, lootBands, BASE_WEIGHTS, ARMOR_POOLS, HEAD_POOLS, BOOTS_POOLS, RING_POOLS,
  MELEE_POOLS, RANGED_POOLS, WAND_POOLS, SHIELD_POOLS } from '../renderer/systems/loot.js'
import { WEAPON_TYPES, SHIELD_TYPES } from '../renderer/systems/entities.js'
import { emptyAmmo, defaultGear, makeRangedContents, makeWornContents, WORN_TYPES } from '../renderer/systems/entities.js'
import { itemFromContents } from '../renderer/systems/inventory.js'

// rng stub that returns the given values in order.
function seq(...vals) { let i = 0; return () => vals[i++] ?? 0 }

// The whole party (the Archer and the Mage joined beside the Warrior) with
// Heavy steel known.
const ALL = { party: ['ranged', 'magic'], heavy: true }

// A party as the chest roll sees it: the Warrior played, whoever else has
// joined (`party`, class keys), Heavy steel or not, and the bows it carries.
function mkPlayer({ party = [], heavy = false, ranged = null, sack = [] } = {}) {
  return {
    attackMode: 'melee', joinedClasses: ['melee', ...party], talents: heavy ? ['heavy_steel'] : [],
    gear: defaultGear(),
    weapon: null,
    ranged: ranged ? makeRangedContents(ranged) : null,
    wand: null,
    ammo: emptyAmmo(),
    inventory: sack.map(wt => itemFromContents(makeRangedContents(wt))),
  }
}

// A veteran: the whole party, Heavy steel and a bow of each ammo kind carried,
// so no category is ever suppressed and the base weights show through unchanged.
const veteran = () => mkPlayer({ ...ALL, ranged: 'shortbow', sack: ['crossbow', 'sling'] })

// The first rng value that lands `f` of the way into the band `name` of this
// chest, read off the bands the roll itself uses, so the tests name a band
// and not a fraction that moves whenever a weight is retuned.
function into(depth, player, name, f = 0.5) {
  const bands = lootBands(depth, player)
  const total = bands.reduce((sum, b) => sum + b.weight, 0)
  let before = 0
  for (const b of bands) {
    if (b.name === name) { assert.ok(b.weight > 0, `the ${name} band is empty here`); return (before + f * b.weight) / total }
    before += b.weight
  }
  throw new Error(`no band ${name}`)
}
const roll = (depth, player, name, pick = 0, f = 0.5) => rollChestLoot(depth, seq(into(depth, player, name, f), pick), player)
const weights = (depth, player) => Object.fromEntries(lootBands(depth, player).map(b => [b.name, b.weight]))

describe('lootTierFor', () => {
  it('climbs 1,1,2,3,4 across the dungeon depths', () => {
    assert.deepEqual([1, 2, 3, 4, 5].map(lootTierFor), [1, 1, 2, 3, 4])
  })

  it("puts the Clearings' surface on the same rung as the caves inside it", () => {
    // The old bug: depth 7 rolled the endgame pools while its own caves
    // (depths 1-2) rolled the starter ones.
    assert.equal(lootTierFor(7), 1)
    assert.equal(lootTierFor(1), 1)
    assert.equal(lootTierFor(2), 1)
  })

  it('climbs from 1 to 4 across the nine Adventure maps', () => {
    const chain = [7, 11, 12, 13, 14, 15, 16, 17, 18]
    assert.deepEqual(chain.map(lootTierFor), [1, 1, 2, 2, 3, 3, 3, 4, 4])
  })

  it('falls back to tier 1 for a depth with no level config', () => {
    assert.equal(lootTierFor(99), 1)
  })
})

describe('the weights of a chest', () => {
  it('are these, and a hundred in all', () => {
    assert.deepEqual(BASE_WEIGHTS, { potion: 24, melee: 15, shield: 4, ranged: 13, wand: 13, ammo: 12, armor: 6, head: 5, boots: 4, ring: 4 })
    assert.equal(Object.values(BASE_WEIGHTS).reduce((a, b) => a + b, 0), 100)
  })
  it('show through unchanged for a player who can use everything, from tier 3', () => {
    assert.deepEqual(weights(4, veteran()), BASE_WEIGHTS)     // depth 4 = tier 3
    assert.deepEqual(weights(5, veteran()), BASE_WEIGHTS)     // depth 5 = tier 4
  })
  it('a band with no pool at a tier weighs nothing: the first maps are for learning the bag', () => {
    const t1 = weights(1, veteran())
    assert.deepEqual([t1.armor, t1.boots, t1.ring], [0, 0, 0])
    assert.equal(t1.head, BASE_WEIGHTS.head)
    const t2 = weights(3, veteran())                          // depth 3 = tier 2
    assert.deepEqual([t2.armor, t2.head, t2.boots, t2.ring], [BASE_WEIGHTS.armor, BASE_WEIGHTS.head, BASE_WEIGHTS.boots, 0])
  })
  it('the bands come in this order, and each gives its own kind from end to end', () => {
    const kinds = { potion: 'potion', melee: 'weapon', shield: 'shield', ranged: 'ranged', wand: 'wand', ammo: 'ammo', armor: 'armor', head: 'head', boots: 'boots', ring: 'ring' }
    assert.deepEqual(lootBands(5, veteran()).map(b => b.name), Object.keys(kinds))
    for (const [name, type] of Object.entries(kinds)) for (const f of [0, 0.999])
      assert.equal(roll(5, veteran(), name, 0, f).type, type, `${name} at ${f}`)
  })
})

describe('what a band holds', () => {
  it('a potion of four', () => {
    assert.deepEqual(roll(1, veteran(), 'potion'), { type: 'potion', amount: 4 })
  })
  it('a melee weapon with full stats', () => {
    assert.deepEqual(roll(1, veteran(), 'melee'), { type: 'weapon', weaponType: 'dagger', name: 'Dagger', damage: 1 })
  })
  it('a shield', () => {
    assert.deepEqual(roll(1, veteran(), 'shield'), { type: 'shield', weaponType: 'buckler', name: 'Buckler', blockCost: 8 })
  })
  it('a ranged weapon carrying its bundle but no ammo count', () => {
    const c = roll(1, veteran(), 'ranged')
    assert.equal(c.type, 'ranged')
    assert.equal(c.ammo, undefined)
    assert.equal(c.maxAmmo, undefined)
    assert.ok(c.bundle > 0)
  })
  it('a worn piece, whole, as the table has it', () => {
    assert.deepEqual(roll(3, veteran(), 'armor'), makeWornContents('leather'))
    assert.deepEqual(roll(3, veteran(), 'armor'), { type: 'armor', gearType: 'leather', name: 'Leather Jerkin', armor: 2 })
    assert.deepEqual(roll(1, veteran(), 'head'), makeWornContents('cap'))
  })
})

describe('tier pools', () => {
  const melee  = (d, p) => roll(d, veteran(), 'melee', p).weaponType
  const ranged = (d, p) => roll(d, veteran(), 'ranged', p).weaponType
  const wand   = (d, p) => roll(d, veteran(), 'wand', p).weaponType

  it('tier 1 melee runs from the dagger to the spear', () => {
    assert.deepEqual(MELEE_POOLS[1], ['dagger', 'sword', 'spear'])
    assert.equal(melee(1, 0.0), 'dagger')
    assert.equal(melee(1, 0.99), 'spear')
  })

  it('tier 4 melee runs from the axe to Verenjuoja', () => {
    assert.equal(melee(5, 0.0), 'axe')
    assert.equal(melee(5, 0.99), 'leechblade')
    assert.ok(MELEE_POOLS[4].includes('longsword'))
  })

  it('every rung of blades and shields holds something a Warrior without Heavy steel can lift', () => {
    for (const tier of [1, 2, 3, 4]) {
      assert.ok(MELEE_POOLS[tier].some(k => !WEAPON_TYPES[k].heavy), `melee ${tier}`)
      assert.ok(SHIELD_POOLS[tier].some(k => !SHIELD_TYPES[k].heavy), `shield ${tier}`)
    }
  })

  it('tier 1 ranged is the sling and the shortbow', () => {
    assert.equal(ranged(1, 0.0), 'sling')
    assert.equal(ranged(1, 0.99), 'shortbow')
  })

  it('tier 4 ranged reaches the crossbow and its odd cousins', () => {
    assert.equal(ranged(5, 0.0), 'longbow')
    assert.equal(ranged(5, 0.99), RANGED_POOLS[4].at(-1))
    for (const key of ['crossbow', 'hawkbow', 'repeater']) assert.ok(RANGED_POOLS[4].includes(key), key)
  })

  it('tier 1 wands are Spark Wands only', () => {
    assert.equal(wand(1, 0.0), 'sparkwand')
    assert.equal(wand(1, 0.99), 'sparkwand')
  })

  it('tier 4 wands reach the Storm Wand', () => {
    assert.equal(wand(5, 0.0), 'firewand')
    assert.equal(wand(5, 0.99), WAND_POOLS[4].at(-1))
    assert.ok(WAND_POOLS[4].includes('stormwand'))
  })

  it('never yields the cheat sword', () => {
    for (let i = 0; i < 300; i++) {
      assert.notEqual(rollChestLoot(5, Math.random, veteran()).weaponType, 'maunonmiekka')
    }
  })
})

describe('worn pieces in chests', () => {
  it('the pools are these', () => {
    assert.deepEqual(ARMOR_POOLS, {
      2: ['leather', 'gambeson'],
      3: ['leather', 'chain', 'gambeson', 'bearskin', 'silks', 'shadow'],
      4: ['chain', 'plate', 'trophy', 'runecloak', 'bearskin', 'shadow', 'silks'],
    })
    assert.deepEqual(HEAD_POOLS, {
      1: ['cap'],
      2: ['cap', 'cloth', 'owl'],
      3: ['helm', 'cloth', 'horned', 'owl', 'wolf', 'mask', 'fool'],
      4: ['helm', 'horned', 'thorncrown', 'circlet', 'wolf', 'mask', 'fool'],
    })
    assert.deepEqual(BOOTS_POOLS, {
      2: ['wayfarer', 'bog'],
      3: ['wayfarer', 'ironshod', 'bog', 'softsole', 'hare'],
      4: ['ironshod', 'hare', 'softsole', 'ember', 'clogs'],
    })
    assert.deepEqual(RING_POOLS, {
      3: ['breath', 'miser', 'rime', 'jackdaw', 'moon'],
      4: ['breath', 'miser', 'mending', 'smith', 'blood', 'embers', 'echo', 'glass', 'dawn', 'moon'],
    })
  })
  it('every key in a pool is a piece of that band\'s slot', () => {
    for (const [slot, pools] of Object.entries({ armor: ARMOR_POOLS, head: HEAD_POOLS, boots: BOOTS_POOLS, ring: RING_POOLS }))
      for (const key of Object.values(pools).flat()) assert.equal(WORN_TYPES[key]?.slot, slot, `${key} in the ${slot} pools`)
  })
  it('a band rolls from its tier\'s pool, first to last', () => {
    const got = (depth, name, pick) => roll(depth, veteran(), name, pick).gearType
    // (depth 4 is tier 3, depth 5 tier 4)
    for (const [depth, name, pool] of [[4, 'armor', ARMOR_POOLS[3]], [5, 'armor', ARMOR_POOLS[4]], [4, 'head', HEAD_POOLS[3]],
      [4, 'boots', BOOTS_POOLS[3]], [5, 'ring', RING_POOLS[4]]]) {
      assert.deepEqual([got(depth, name, 0), got(depth, name, 0.99)], [pool[0], pool.at(-1)], `${name} at depth ${depth}`)
      pool.forEach((key, i) => assert.equal(got(depth, name, (i + 0.5) / pool.length), key, `${name} at depth ${depth}, pick ${i}`))
    }
  })
  it('the cuirass is for a Warrior who can lift it: without Heavy steel the band gives the rest of the rung, at full weight', () => {
    const p = mkPlayer({ party: ['ranged', 'magic'], ranged: 'shortbow' })
    assert.equal(weights(18, p).armor, BASE_WEIGHTS.armor)
    const light = ARMOR_POOLS[4].filter(key => key !== 'plate')
    light.forEach((key, i) => assert.equal(roll(18, p, 'armor', (i + 0.5) / light.length).gearType, key))
    const at = ARMOR_POOLS[4].indexOf('plate')
    assert.equal(roll(18, null, 'armor', (at + 0.5) / ARMOR_POOLS[4].length).gearType, 'plate')
    assert.equal(roll(18, veteran(), 'armor', (at + 0.5) / ARMOR_POOLS[4].length).gearType, 'plate')
  })
  it('no armor, boots or ring at tier 1, and the elder\'s boots and the story garb never', () => {
    for (let i = 0; i < 300; i++) assert.ok(!['armor', 'boots', 'ring'].includes(rollChestLoot(1, Math.random, veteran()).type))
    for (let i = 0; i < 600; i++) {
      const c = rollChestLoot(18, Math.random, veteran())
      assert.notEqual(c.type, 'garb')
      assert.notEqual(c.gearType, 'elk')
    }
  })
})

// A category the player cannot equip at all shrinks to a fifth of its weight
// and yields the humblest example of its kind, so a first-map chest hints at
// what is coming instead of handing over endgame gear.
describe('a locked category shrinks to a teaser', () => {
  const fresh = () => mkPlayer()

  it('leaves the potion and melee bands as the bulk of the roll', () => {
    const w = weights(7, fresh())
    assert.deepEqual([w.potion, w.melee, w.shield, w.ammo], [BASE_WEIGHTS.potion, BASE_WEIGHTS.melee, BASE_WEIGHTS.shield, 0])
    assert.ok(Math.abs(w.ranged - BASE_WEIGHTS.ranged * 0.2) < 1e-9 && Math.abs(w.wand - BASE_WEIGHTS.wand * 0.2) < 1e-9)
    const total = Object.values(w).reduce((a, b) => a + b, 0)
    assert.ok((w.potion + w.melee) / total > 0.7, 'potions and blades are most of a first chest')
    assert.equal(rollChestLoot(7, seq(0.3), fresh()).type, 'potion')
  })

  it('a locked bow and wand are the tier\'s humblest', () => {
    assert.equal(roll(7, fresh(), 'ranged').type, 'ranged')
    assert.equal(roll(7, fresh(), 'wand').weaponType, 'sparkwand')
  })

  it('draws a locked bow teaser from tier 1 even on a tier-4 map', () => {
    const p = mkPlayer({ party: ['magic'], heavy: true })
    assert.ok(Math.abs(weights(18, p).ranged - BASE_WEIGHTS.ranged * 0.2) < 1e-9)
    const c = roll(18, p, 'ranged', 0.99)
    assert.equal(c.type, 'ranged')
    assert.equal(c.weaponType, 'shortbow', 'tier-1 pool, not the tier-4 crossbow')
  })

  it('draws a locked wand teaser from tier 1 even on a tier-4 map', () => {
    const p = mkPlayer({ party: ['ranged'], heavy: true, ranged: 'shortbow' })
    const c = roll(18, p, 'wand', 0.99)
    assert.equal(c.type, 'wand')
    assert.equal(c.weaponType, 'sparkwand', 'tier-1 pool, not the tier-4 Storm Wand')
  })

  it('tier-4 blades without Heavy steel are no teaser: the rung\'s light ones, at full weight', () => {
    // Tier 4 once held only the axe and the longsword, and fell back to a tier-1 dagger.
    const p = mkPlayer({ party: ['ranged', 'magic'], ranged: 'shortbow' })
    assert.equal(weights(18, p).melee, BASE_WEIGHTS.melee)
    const light = MELEE_POOLS[4].filter(k => !WEAPON_TYPES[k].heavy)
    assert.ok(light.length >= 2)
    light.forEach((key, i) => assert.equal(roll(18, p, 'melee', (i + 0.5) / light.length).weaponType, key))
  })

  it('nor are tier-4 shields: the mirror and the spikes, never the kite or the tower', () => {
    const p = mkPlayer({ party: ['ranged', 'magic'], ranged: 'shortbow' })
    assert.equal(weights(18, p).shield, BASE_WEIGHTS.shield)
    const light = SHIELD_POOLS[4].filter(k => !SHIELD_TYPES[k].heavy)
    assert.deepEqual(light, ['mirror', 'spiked'])
    light.forEach((key, i) => assert.equal(roll(18, p, 'shield', (i + 0.5) / light.length).weaponType, key))
  })
})

// A category is only locked when nothing in its tier is usable; where the tier
// still holds one usable item, the band keeps its full weight and simply skips
// what the player cannot lift.
describe('a partly usable tier keeps its full weight', () => {
  it('never yields the longsword from a tier-2 melee roll without Heavy steel', () => {
    // Tier 2 holds one heavy blade, the longsword: everything else is liftable.
    const p = mkPlayer({ party: ['ranged', 'magic'], ranged: 'shortbow' })
    assert.equal(weights(12, p).melee, BASE_WEIGHTS.melee)
    const light = MELEE_POOLS[2].filter(k => k !== 'longsword')
    assert.equal(light.length, MELEE_POOLS[2].length - 1)
    light.forEach((key, i) => assert.equal(roll(12, p, 'melee', (i + 0.5) / light.length).weaponType, key))
  })
})

describe('ammo follows the bows the player carries', () => {
  it('never drops a bundle for a player with no bow at all', () => {
    const p = mkPlayer({ ...ALL })
    assert.equal(weights(18, p).ammo, 0)
    for (let i = 0; i < 400; i++) {
      assert.notEqual(rollChestLoot(18, Math.random, p).type, 'ammo')
    }
  })

  it('yields stones for a held sling', () => {
    const p = mkPlayer({ ...ALL, ranged: 'sling' })
    for (const pick of [0.0, 0.99]) {
      assert.deepEqual(roll(18, p, 'ammo', pick), { type: 'ammo', ammoKind: 'stone', count: 15 })
    }
  })

  it('yields bolts for a crossbow left in the sack', () => {
    const p = mkPlayer({ ...ALL, sack: ['crossbow'] })
    assert.deepEqual(roll(18, p, 'ammo', 0.0), { type: 'ammo', ammoKind: 'bolt', count: 6 })
  })

  it('splits the band between the kinds a player has bows for', () => {
    const p = mkPlayer({ ...ALL, ranged: 'shortbow', sack: ['sling'] })
    assert.equal(roll(18, p, 'ammo', 0.0).ammoKind, 'arrow')
    assert.equal(roll(18, p, 'ammo', 0.99).ammoKind, 'stone')
  })
})

describe('who is in the party', () => {
  it('with no party joined, the one body\'s class is the party', () => {
    const mage = { ...mkPlayer(), attackMode: 'magic', joinedClasses: undefined }
    const w = weights(18, mage)
    assert.equal(w.wand, BASE_WEIGHTS.wand)
    assert.ok(Math.abs(w.melee - BASE_WEIGHTS.melee * 0.2) < 1e-9, 'blades are a teaser for a lone Mage')
    assert.ok(Math.abs(w.ranged - BASE_WEIGHTS.ranged * 0.2) < 1e-9)
  })
  it('heavy steel without the Warrior offers no heavy thing', () => {
    const p = { ...mkPlayer({ heavy: true }), attackMode: 'magic', joinedClasses: ['magic'] }
    const light = SHIELD_POOLS[4].filter(k => !SHIELD_TYPES[k].heavy)
    light.forEach((key, i) => assert.equal(roll(18, p, 'shield', (i + 0.5) / light.length).weaponType, key))
  })
})

describe('a missing player', () => {
  it('is treated as able to use everything', () => {
    assert.equal(roll(5, null, 'ranged', 0.99).weaponType, RANGED_POOLS[4].at(-1))
    assert.equal(roll(5, null, 'wand', 0.99).weaponType, WAND_POOLS[4].at(-1))
    assert.equal(roll(5, null, 'melee', 0.0).weaponType, 'axe')
    assert.equal(roll(5, null, 'ammo', 0.0).type, 'ammo')
    assert.deepEqual(weights(5, null), BASE_WEIGHTS)
  })
})

describe('shield rungs', () => {
  it('the first maps hold the buckler alone; the rungs above widen', () => {
    const shield = (d, p) => roll(d, veteran(), 'shield', p).weaponType
    assert.equal(shield(1, 0.99), 'buckler')
    assert.deepEqual([shield(4, 0.0), shield(4, 0.99)], [SHIELD_POOLS[3][0], SHIELD_POOLS[3].at(-1)])   // depth 4 = tier 3
    assert.ok(SHIELD_POOLS[3].includes('kite') && SHIELD_POOLS[3].includes('buckler'))
    assert.equal(shield(5, 0.0), 'kite')      // depth 5 = tier 4
  })
  it('a party with Heavy steel draws the kite and the tower; a null player draws everything', () => {
    for (const p of [veteran(), null]) {
      const got = SHIELD_POOLS[4].map((_, i) => roll(5, p, 'shield', (i + 0.5) / SHIELD_POOLS[4].length).weaponType)
      assert.deepEqual(got, SHIELD_POOLS[4])
    }
  })
})
