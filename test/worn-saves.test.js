// Worn pieces in saves: slots rebuilt from the table on every load, the one
// step that turns an old save's plate, Leather Coat and Ski-legs into the
// pieces that took their place, and the kits and tables that hand pieces out.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeBody, normalizeAdventureSave } from '../renderer/systems/adventure.js'
import { migrateToWorn, RUSH_START_WORN, BOSS_DROP_WORN } from '../renderer/systems/garb.js'
import { applyLoadout } from '../renderer/systems/loadout.js'
import { TALENTS, RUSH_START_TALENTS } from '../renderer/systems/talents.js'
import { defaultGear, makePlayer, makeWornContents, makeGarbContents, makeShieldContents, weaponContents, WORN_TYPES, WORN_SLOTS, SACK_BASE } from '../renderer/systems/entities.js'
import { itemFromContents, misfitsToBag } from '../renderer/systems/inventory.js'
import { armorMax } from '../renderer/systems/worn.js'

const body = (over = {}) => ({ weapon: null, ranged: null, wand: null, ammo: { arrow: 0, bolt: 0, stone: 0 }, inventory: [], gear: defaultGear(), belt: null, ...over })
const worn = key => { const { type, ...p } = makeWornContents(key); return p }
const garb = key => { const { type, ...p } = makeGarbContents(key); return p }
const save = (b, talents = [], flags = { v6: true, v7: true, v8: true }) =>
  ({ caves: {}, progress: { mapDepth: 12, cleared: {}, visited: [] }, talents, body: b, gates: {}, npcs: {}, felled: {}, leaps: {}, quests: {}, clock: 0, ...flags })

describe('worn slots on load', () => {
  it('are rebuilt from the table by key', () => {
    const b = body()
    b.gear.melee.armor = { gearType: 'chain', name: 'Old Mail', armor: 99 }
    b.gear.magic.ring = { gearType: 'breath' }
    const n = normalizeBody(b)
    assert.deepEqual(n.gear.melee.armor, worn('chain'))
    assert.deepEqual(n.gear.magic.ring, worn('breath'))
    assert.deepEqual(normalizeBody(n), n)
  })
  it('a key the table does not know, or one of another slot, leaves the slot bare', () => {
    const b = body()
    b.gear.melee.head = { gearType: 'crown' }
    b.gear.melee.boots = { gearType: 'helm' }
    const n = normalizeBody(b)
    assert.equal(n.gear.melee.head, null)
    assert.equal(n.gear.melee.boots, null)
  })
  it('a body from before the slots has them, empty', () => {
    const old = body({ gear: { melee: { off: null, garb: null }, ranged: { off: null, garb: null }, magic: { off: null, garb: null } } })
    const n = normalizeBody(old)
    for (const stance of ['melee', 'ranged', 'magic']) for (const slot of WORN_SLOTS) assert.equal(n.gear[stance][slot], null)
  })
  it('bag pieces are rebuilt too, and unknown ones dropped', () => {
    const n = normalizeBody(body({ inventory: [
      { kind: 'boots', name: 'Old Boots', stackable: false, payload: { gearType: 'elk', sprintMul: 0.1 } },
      { kind: 'ring', name: 'Ring of Nothing', stackable: false, payload: { gearType: 'nothing' } },
    ] }))
    assert.equal(n.inventory.length, 1)
    assert.deepEqual(n.inventory[0].payload, worn('elk'))
    assert.equal(n.inventory[0].name, 'Elk-hide Boots')
  })
  it('a save wearing every slot comes back as it went', () => {
    const b = body()
    b.gear.melee = { ...b.gear.melee, garb: garb('plate'), head: worn('helm'), armor: worn('plate'), boots: worn('ironshod'), ring: worn('smith') }
    b.gear.ranged = { ...b.gear.ranged, garb: garb('ranger'), head: worn('cloth'), armor: worn('leather'), boots: worn('elk'), ring: worn('miser') }
    const once = normalizeAdventureSave(save(b, [], { v6: true, v7: true, v8: true, v9: true }))
    assert.deepEqual(once.body.gear, b.gear)
    assert.deepEqual(normalizeAdventureSave(structuredClone(once)), once)
  })
})

describe('the Leather Coat in an old save', () => {
  const coat = { garbType: 'leather', name: 'Leather Coat', cls: null, protect: 1 }
  it('worn by the Warrior, is the Leather Jerkin on him', () => {
    const b = body(); b.gear.melee.garb = { ...coat }
    const n = normalizeBody(b)
    assert.equal(n.gear.melee.garb, null)
    assert.deepEqual(n.gear.melee.armor, worn('leather'))
    assert.equal(armorMax({ gear: n.gear }), 2)
    assert.deepEqual(normalizeBody(n), n)
  })
  it('in the bag, is a Leather Jerkin there', () => {
    const n = normalizeBody(body({ inventory: [{ kind: 'garb', name: 'Leather Coat', stackable: false, payload: { ...coat } }] }))
    assert.deepEqual(n.inventory.map(i => [i.kind, i.payload.gearType]), [['armor', 'leather']])
  })
  it('a story garb in the bag is left as it is', () => {
    const robe = itemFromContents(makeGarbContents('robe'))
    assert.deepEqual(normalizeBody(body({ inventory: [robe] })).inventory, [robe])
  })
})

describe('the step that turns old power into pieces (v9)', () => {
  it('Ski-legs is a pair of Elk-hide Boots on the Warrior, and no talent', () => {
    const s = normalizeAdventureSave(save(body(), ['ski_legs', 'lake_breath']))
    assert.deepEqual(s.talents, ['lake_breath'])
    assert.deepEqual(s.body.gear.melee.boots, worn('elk'))
    assert.equal(s.body.gear.ranged.boots, null)
    assert.equal(s.body.gear.magic.boots, null)
    assert.equal(s.v9, true)
  })
  it('plate on the Warrior stays, as the tabard, with a Plate Cuirass and an Iron Helm: he still looks the knight', () => {
    const b = body(); b.gear.melee.garb = { garbType: 'plate', name: 'Plated Armor', cls: 'melee', protect: 2, heavy: true, sprintDrain: 2 }
    const s = normalizeAdventureSave(save(b))
    assert.equal(s.body.gear.melee.garb.name, "Knight's Tabard")
    assert.equal(s.body.gear.melee.garb.teaches, 'heavy_steel')
    assert.deepEqual(s.body.gear.melee.armor, worn('plate'))
    assert.deepEqual(s.body.gear.melee.head, worn('helm'))
  })
  it('happens once: a second load mints nothing', () => {
    const b = body(); b.gear.melee.garb = garb('plate')
    const once = normalizeAdventureSave(save(b, ['ski_legs']))
    const twice = normalizeAdventureSave(structuredClone(once))
    assert.deepEqual(twice, once)
    // and a cuirass taken off since stays off
    once.body.gear.melee.armor = null
    assert.equal(normalizeAdventureSave(structuredClone(once)).body.gear.melee.armor, null)
  })
  it('a v7 save goes all the way: talents to garb, then to pieces', () => {
    const v7 = save({ weapon: null, ranged: null, wand: null, ammo: { arrow: 0, bolt: 0, stone: 0 }, inventory: [] },
      ['heavy_weapons', 'ski_legs'], { v6: true, v7: true })
    const s = normalizeAdventureSave(v7)
    assert.deepEqual(s.talents, ['heavy_steel'], 'the tabard the plate became teaches Heavy steel')
    assert.equal(s.body.gear.melee.garb.garbType, 'plate')
    assert.equal(s.body.gear.melee.armor.gearType, 'plate')
    assert.equal(s.body.gear.melee.head.gearType, 'helm')
    assert.equal(s.body.gear.melee.boots.gearType, 'elk')
  })
  it('Ski-legs with no body yet conjures one to wear the boots', () => {
    const s = normalizeAdventureSave({ caves: {}, progress: { mapDepth: 7, cleared: {} }, talents: ['ski_legs'], body: null })
    assert.equal(s.body.gear.melee.boots.gearType, 'elk')
    assert.deepEqual(s.talents, [])
  })
  it('a fresh save and a save with nothing to turn are left alone', () => {
    assert.equal(normalizeAdventureSave(null).body, null)
    assert.equal(normalizeAdventureSave(null).v9, true)
    const b = body(), t = ['lake_breath']
    const m = migrateToWorn(b, t)
    assert.ok(m.body === b)
    assert.ok(m.talents === t)
  })
  it('a slot already taken sends the piece to the bag', () => {
    const b = body(); b.gear.melee.boots = worn('ironshod')
    const m = migrateToWorn(b, ['ski_legs'])
    assert.equal(m.body.gear.melee.boots.gearType, 'ironshod')
    assert.deepEqual(m.body.inventory.map(i => [i.kind, i.payload.gearType]), [['boots', 'elk']])
    assert.equal(b.inventory.length, 0, 'the body handed in is not changed')
  })
})

describe('fixed classes in a save (every load, no flag)', () => {
  // A live v9 save (rev 00096): the three outfits under their old name, a
  // Kite Shield in the Mage's hand and the Plate Cuirass on the Archer, which
  // the tabard allowed then, and a bag already full.
  const liveV9 = () => {
    const gear = defaultGear()
    for (const g of Object.values(gear)) delete g.garb
    gear.ranged.outfit = { outfitType: 'ranger', name: "Ranger's Coat", loadout: 'ranged' }
    gear.magic.outfit = { outfitType: 'robe', name: "Mage's Robe", loadout: 'magic' }
    gear.melee.outfit = { outfitType: 'plate', name: "Knight's Tabard", loadout: 'melee', heavy: true }
    gear.magic.off = { kind: 'shield', weaponType: 'kite', name: 'Kite Shield', blockCost: 4, heavy: true }
    gear.ranged.armor = worn('plate')
    const inventory = Array.from({ length: SACK_BASE }, () => itemFromContents({ type: 'weapon', ...weaponContents('dagger') }))
    return save(body({ gear, inventory, maxInventory: SACK_BASE }), ['lake_breath'], { v6: true, v7: true, v8: true, v9: true })
  }
  it('an old save keeps everything and learns heavy steel', () => {
    const s = normalizeAdventureSave(liveV9())
    assert.equal(s.talents.filter(t => t === 'heavy_steel').length, 1)
    assert.deepEqual(s.talents, ['lake_breath', 'heavy_steel'])
    assert.equal(s.body.gear.magic.off, null)
    assert.equal(s.body.gear.ranged.armor, null)
    assert.equal(s.body.inventory.length, SACK_BASE + 2)
    assert.deepEqual(s.body.inventory.slice(SACK_BASE).map(i => [i.kind, i.name]), [['armor', 'Plate Cuirass'], ['shield', 'Kite Shield']])
    assert.deepEqual(['melee', 'ranged', 'magic'].map(c => s.body.gear[c].garb?.garbType), ['plate', 'ranger', 'robe'])
    assert.equal(JSON.stringify(normalizeAdventureSave(structuredClone(s))), JSON.stringify(s))
  })
  it('a save that knows heavy steel already learns it no second time', () => {
    const raw = liveV9(); raw.talents = ['heavy_steel']
    assert.deepEqual(normalizeAdventureSave(raw).talents, ['heavy_steel'])
  })
  it('a tabard in the bag teaches as well as one worn', () => {
    const s = normalizeAdventureSave(save(body({ inventory: [itemFromContents(makeGarbContents('plate'))] }), [], { v6: true, v7: true, v8: true, v9: true }))
    assert.deepEqual(s.talents, ['heavy_steel'])
  })
  it('a save with no tabard learns nothing', () => {
    const b = body(); b.gear.ranged.garb = garb('ranger')
    assert.deepEqual(normalizeAdventureSave(save(b, [], { v6: true, v7: true, v8: true, v9: true })).talents, [])
  })
  it('the save handed in is not changed', () => {
    const raw = liveV9(), before = JSON.stringify(raw)
    normalizeAdventureSave(raw)
    assert.equal(JSON.stringify(raw), before)
  })
})

describe('misfitsToBag: what a class may not hold goes to the bag', () => {
  const kite = () => { const { type, ...p } = makeShieldContents('kite'); return { kind: 'shield', ...p } }
  it('a heavy shield outside the Warrior, heavy armor outside the Warrior, garb of another class', () => {
    const b = body()
    b.gear.magic.off = kite()
    b.gear.magic.armor = worn('plate')
    b.gear.ranged.garb = garb('robe')
    b.gear.melee.garb = garb('ranger')
    const moved = misfitsToBag(b)
    assert.deepEqual(moved.map(m => [m.stance, m.slot, m.item.name]),
      [['melee', 'garb', "Ranger's Coat"], ['ranged', 'garb', "Mage's Robe"], ['magic', 'off', 'Kite Shield'], ['magic', 'armor', 'Plate Cuirass']])
    assert.ok(moved.every((m, i) => b.inventory[i] === m.item), 'what it returns is what it put in the bag')
    for (const c of ['melee', 'ranged', 'magic']) assert.equal(b.gear[c].garb, null, c)
    assert.equal(b.gear.magic.off, null)
    assert.equal(b.gear.magic.armor, null)
  })
  it('never for want of the talent: the Warrior keeps his heavy things without Heavy steel', () => {
    const b = body({ weapon: weaponContents('longsword'), talents: [] })
    b.gear.melee.off = kite()
    b.gear.melee.armor = worn('plate')
    b.gear.melee.garb = garb('plate')
    assert.deepEqual(misfitsToBag(b), [])
    assert.equal(b.gear.melee.off.weaponType, 'kite')
    assert.equal(b.gear.melee.armor.gearType, 'plate')
  })
  it('past the bag\'s size, and a second pass moves nothing', () => {
    const b = body({ maxInventory: 1, inventory: [itemFromContents({ type: 'weapon', ...weaponContents('dagger') })] })
    b.gear.ranged.armor = worn('plate')
    assert.equal(misfitsToBag(b).length, 1)
    assert.equal(b.inventory.length, 2)
    assert.deepEqual(misfitsToBag(b), [])
    assert.equal(b.inventory.length, 2)
  })
  it('what fits stays: a light shield with the Mage, the coat on the Archer, a potion pointer anywhere', () => {
    const b = body()
    b.gear.magic.off = { kind: 'shield', ...(({ type, ...p }) => p)(makeShieldContents('buckler')) }
    b.gear.ranged.garb = garb('ranger')
    b.gear.ranged.armor = worn('leather')
    assert.deepEqual(misfitsToBag(b), [])
    assert.equal(b.inventory.length, 0)
  })
})

describe('tables that hand pieces out', () => {
  it('Ski-legs is no talent any more, and a Rush run starts with none', () => {
    assert.equal('ski_legs' in TALENTS, false)
    assert.deepEqual([...RUSH_START_TALENTS], [])
  })
  it('a Rush run wears helm and cuirass on the Warrior and elk boots on all three', () => {
    assert.deepEqual(RUSH_START_WORN, { melee: { head: 'helm', armor: 'plate', boots: 'elk' }, ranged: { boots: 'elk' }, magic: { boots: 'elk' } })
  })
  it('the cyclops drops a Plate Cuirass and an Iron Helm beside the tabard', () => {
    assert.deepEqual(BOSS_DROP_WORN, { cyclops: ['plate', 'helm'] })
    for (const key of Object.values(BOSS_DROP_WORN).flat()) assert.ok(WORN_TYPES[key], key)
  })
})

describe('a kit may dress its characters (applyLoadout `worn`)', () => {
  it('by table key, each piece on the character named', () => {
    const p = makePlayer(1, 1)
    applyLoadout(p, { worn: RUSH_START_WORN })
    assert.deepEqual(p.gear.melee.armor, worn('plate'))
    assert.deepEqual(p.gear.melee.head, worn('helm'))
    assert.deepEqual(p.gear.melee.boots, worn('elk'))
    assert.deepEqual(p.gear.ranged.boots, worn('elk'))
    assert.equal(p.gear.ranged.armor, null)
    applyLoadout(p, { worn: { magic: { head: 'cap', ring: 'breath' } } })
    assert.deepEqual([p.gear.magic.head.gearType, p.gear.magic.ring.gearType, p.gear.magic.boots.gearType], ['cap', 'breath', 'elk'])
  })
  it('a garb the table does not know is skipped with a warning, not thrown on', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { garb: ['tuxedo', 'ranger'] }, w => warnings.push(w))
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /tuxedo/)
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
  })
  it('an old kit\'s Leather Coat is the Leather Jerkin on the Warrior', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { garb: ['leather'] }, w => warnings.push(w))
    assert.deepEqual(warnings, [])
    assert.deepEqual(p.gear.melee.armor, worn('leather'))
    assert.equal(p.gear.melee.garb, null)
  })
  it('skips, with a warning, a key it does not know or one named for the wrong slot', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { worn: { melee: { head: 'crown', boots: 'helm' }, sideways: { head: 'cap' } } }, w => warnings.push(w))
    assert.equal(p.gear.melee.head, null)
    assert.equal(p.gear.melee.boots, null)
    assert.equal(warnings.length, 3)
  })
})

describe('a kit names its class, and keeps nothing a class may not hold (applyLoadout)', () => {
  it('`stance` sets the class the body is built as', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { stance: 'magic' }, w => warnings.push(w))
    assert.equal(p.attackMode, 'magic')
    assert.deepEqual(warnings, [])
  })
  it('a class it does not know warns once and leaves the class alone', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { stance: 'rogue' }, w => warnings.push(w))
    assert.equal(p.attackMode, 'melee')
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /rogue/)
  })
  it('the cuirass handed to the Mage goes in the bag, with one warning', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { worn: { magic: { armor: 'plate' } } }, w => warnings.push(w))
    assert.equal(p.gear.magic.armor, null)
    assert.deepEqual(p.inventory.map(i => [i.kind, i.payload.gearType]), [['armor', 'plate']])
    assert.deepEqual(warnings, ["loadout: Plate Cuirass is not the Mage's — put in the bag"])
  })
  it('the cuirass handed to the Warrior stays on him, Heavy steel or not', () => {
    const p = makePlayer(1, 1), warnings = []
    applyLoadout(p, { worn: { melee: { armor: 'plate' } } }, w => warnings.push(w))
    assert.equal(p.gear.melee.armor.gearType, 'plate')
    assert.deepEqual(warnings, [])
  })
})
