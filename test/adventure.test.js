import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  dungeonLabels, markCleared, isMapComplete, nextMapDepth,
  normalizeAdventureSave, normalizeBody, bodyRecord, freshProgress, npcRecordFor, recordNpcState, resetNpcs,
  recordVisit, waystoneDestinations,
} from '../renderer/systems/adventure.js'
import { OPEN_MAPS } from '../renderer/data/open-maps.js'
import { ADVENTURE_DEPTH } from '../renderer/data/levels.js'
import { DAY_START } from '../renderer/data/weather.js'
import { makeRangedContents, emptyAmmo, defaultGear, makeGarbContents, weaponContents } from '../renderer/systems/entities.js'
import { migrateTalentsToGarb } from '../renderer/systems/garb.js'
import { normalizeTimewarpSave } from '../renderer/systems/timewarp.js'

describe('the adventure map chain', () => {
  it('exports the adventure chain at depths 7..18 (leap maps at 8-10)', () => {
    const depths = Object.keys(OPEN_MAPS).map(Number).sort((a, b) => a - b)
    assert.deepEqual(depths, [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])
    assert.equal(OPEN_MAPS[7].name, 'forest-1-clearings')
    assert.equal(OPEN_MAPS[10].name, 'marsh-3-hermit')
    assert.equal(OPEN_MAPS[11].name, 'forest-2-river')
    assert.equal(OPEN_MAPS[18].name, 'sea-3-archipelago')
    assert.equal(OPEN_MAPS[8].leap, true)
    assert.equal(OPEN_MAPS[9].leap, true)
    assert.equal(OPEN_MAPS[10].leap, true)
    assert.equal(OPEN_MAPS[11].leap, undefined)
  })

  it('every map but the last has a walkable exit cell', () => {
    for (const [depth, m] of Object.entries(OPEN_MAPS)) {
      if (Number(depth) === 18) { assert.equal(m.exit, null); continue }
      assert.ok(m.exit, `${m.name} needs an exit`)
      assert.equal(m.walk[m.exit.y][m.exit.x], '1', `${m.name} exit walkable`)
      // the exit cell carries nothing the arch overlay would hide — or is the walkable arch itself (the leap runestones)
      const prop = m.prop[m.exit.y][m.exit.x] < 0 ? null : m.palette[m.prop[m.exit.y][m.exit.x]]
      assert.ok(prop === null || prop === 'ow_house_arch_stone', `${m.name} exit unpropped (${prop})`)
    }
  })

  it('caveDepths pairs one difficulty per dungeon entrance', () => {
    for (const m of Object.values(OPEN_MAPS))
      assert.equal(m.caveDepths.length, dungeonLabels(m).length, m.name)
  })

  it('nextMapDepth walks the chain, skipping leap maps, and ends after the last map', () => {
    assert.equal(nextMapDepth(7), 11)
    assert.equal(nextMapDepth(11), 12)
    assert.equal(nextMapDepth(17), 18)
    assert.equal(nextMapDepth(18), null)
    assert.equal(nextMapDepth(8), null, 'leap maps are not on the chain')
  })
})

describe('progression', () => {
  it('markCleared records once and reports completion of the set', () => {
    const progress = freshProgress()
    const map = OPEN_MAPS[7]   // two dungeons: cave 1, cave 2
    assert.equal(isMapComplete(progress, map), false)
    markCleared(progress, map.name, 'cave 1')
    assert.equal(isMapComplete(progress, map), false)
    markCleared(progress, map.name, 'cave 1')
    assert.deepEqual(progress.cleared[map.name], ['cave 1'], 'no duplicates')
    markCleared(progress, map.name, 'cave 2')
    assert.equal(isMapComplete(progress, map), true)
  })

  it('single-dungeon maps complete with one clear', () => {
    const progress = freshProgress()
    const map = OPEN_MAPS[11]   // bear cave only
    markCleared(progress, map.name, 'bear cave')
    assert.equal(isMapComplete(progress, map), true)
  })
})

describe('normalizeAdventureSave', () => {
  it('an old save has no party, and a saved party survives a load', () => {
    assert.equal(normalizeAdventureSave({ caves: {}, progress: freshProgress() }).party, null)
    const kept = normalizeAdventureSave({ caves: {}, progress: freshProgress(), party: { joined: ['ranged', 'melee'] } })
    assert.deepEqual(kept.party, { joined: ['melee', 'ranged'] })
    assert.equal(normalizeAdventureSave({ caves: {}, progress: freshProgress(), party: { joined: ['ranged'] } }).party, null)
  })

  it('starts fresh from nothing', () => {
    const s = normalizeAdventureSave(null)
    assert.deepEqual(s.caves, {})
    assert.equal(s.progress.mapDepth, ADVENTURE_DEPTH)
    assert.deepEqual(s.progress.cleared, {})
  })

  it('migrates a v1 caves-only file', () => {
    const v1 = { 'forest-1-clearings': { 'cave 1': { cleared: true, age: 0 } } }
    const s = normalizeAdventureSave(v1)
    assert.deepEqual(s.caves, v1)
    assert.equal(s.progress.mapDepth, ADVENTURE_DEPTH)
  })

  it('migrates a v2 file additively', () => {
    const v2 = { caves: { m: {} }, progress: { mapDepth: 10, cleared: { m: ['a'] } } }
    const s = normalizeAdventureSave(v2)
    assert.deepEqual(s.caves, v2.caves)
    assert.deepEqual(s.progress, v2.progress)
    assert.deepEqual(s.talents, [])
    assert.equal(s.body, null)
  })
})

describe('v3 save shape', () => {
  it('fresh saves carry empty talents and no body', () => {
    const s = normalizeAdventureSave(null)
    assert.deepEqual(s.talents, [])
    assert.equal(s.body, null)
  })

  it('v2 saves migrate additively, keeping caves and progress', () => {
    const v2 = { caves: { m: {} }, progress: { mapDepth: 7, cleared: { m: ['a'] } } }
    const s = normalizeAdventureSave(v2)
    assert.deepEqual(s.talents, [])
    assert.equal(s.body, null)
    assert.deepEqual(s.progress.cleared, { m: ['a'] })
  })

  it('v1 bare-caves saves still migrate', () => {
    const s = normalizeAdventureSave({ somemap: { cave1: {} } })
    assert.ok(s.progress)
    assert.deepEqual(s.talents, [])
  })

  it('v3 saves pass through untouched, gaining only the empty gates, npcs and felled maps', () => {
    const v3 = { caves: {}, progress: { mapDepth: 7, cleared: {} },
      talents: ['magic_stance'], body: { weapon: null, ranged: null, inventory: [] } }
    // magic_stance is a retired talent (systems/garb.js): the v8 migration
    // wakes the body up wearing the robe and drops the talent.
    const g = defaultGear()
    const { type: _t, ...robe } = makeGarbContents('robe')
    g.magic.garb = robe
    assert.deepEqual(normalizeAdventureSave(v3), {
      ...v3, talents: [], body: { ...v3.body, wand: null, ammo: { arrow: 0, bolt: 0, stone: 0 }, gear: g, belt: null },
      gates: {}, npcs: {}, felled: {}, leaps: {}, quests: {}, clock: DAY_START, v6: true, v7: true, v8: true, v9: true, v10: true, party: { joined: ['melee', 'magic'] },
      joinedNews: ['magic'],   // the robe brought the Mage in on this load
    })
  })

  it('v4 saves keep their npcs and gain an empty felled map', () => {
    const v4 = { caves: {}, progress: { mapDepth: 7, cleared: {} }, talents: [], body: null,
      gates: {}, npcs: { 'forest-1-clearings': { dead: ['npc:forest-1-clearings:0'], hostile: false } } }
    assert.deepEqual(normalizeAdventureSave(v4), { ...v4, felled: {}, leaps: {}, quests: {}, clock: DAY_START, v6: true, v7: true, v8: true, v9: true, v10: true, party: null })
  })

  it('a fresh save has no felled trees', () => {
    assert.deepEqual(normalizeAdventureSave(null).felled, {})
  })

  it('a legacy sack bow is rebuilt from the weapon table and its ammo joins the pool', () => {
    // Pre-redesign sack bows carried their own ammo/maxAmmo and no ammoKind.
    // Keeping that payload would leave tryFire reading player.ammo[undefined]
    // forever, so the payload is re-derived and the old count banked once.
    const payload = { weaponType: 'shortbow', ammo: 5, maxAmmo: 12, type: 'ranged' }
    const v3 = { caves: {}, progress: { mapDepth: 7, cleared: {} },
      talents: [], body: {
        weapon: null, ranged: null,
        inventory: [
          { kind: 'ranged', name: 'bow', emoji: '🏹', stackable: false, payload },
        ],
      } }
    const s = normalizeAdventureSave(v3)
    const item = s.body.inventory[0]
    assert.equal(item.kind, 'ranged')
    const { type: _t, ...fresh } = makeRangedContents('shortbow')
    assert.deepEqual(item.payload, fresh, 'payload rebuilt from the table')
    assert.equal(item.payload.ammoKind, 'arrow')
    assert.equal(item.payload.ammo, undefined, 'no stale per-weapon ammo')
    assert.equal(item.payload.maxAmmo, undefined)
    assert.equal(s.body.ammo.arrow, 5, 'the old on-weapon count credited to the pool once')
  })

  it('a legacy sack bow of an unknown type is dropped, not left unusable', () => {
    const v3 = { caves: {}, progress: { mapDepth: 7, cleared: {} },
      talents: [], body: {
        weapon: null, ranged: null,
        inventory: [{ kind: 'ranged', name: 'Raygun', emoji: '🏹', stackable: false,
          payload: { weaponType: 'raygun', ammo: 3 } }],
      } }
    const s = normalizeAdventureSave(v3)
    assert.deepEqual(s.body.inventory, [])
    assert.deepEqual(s.body.ammo, emptyAmmo())
  })
})

describe('npc persistence (save v4)', () => {
  it('migrates older saves with an empty npcs map', () => {
    assert.deepEqual(normalizeAdventureSave({ caves: {}, progress: freshProgress() }).npcs, {})
    assert.deepEqual(normalizeAdventureSave(null).npcs, {})
    const kept = normalizeAdventureSave({ caves: {}, progress: freshProgress(), npcs: { a: { dead: ['x'], hostile: true } } })
    assert.deepEqual(kept.npcs, { a: { dead: ['x'], hostile: true } })
  })
  it('npcRecordFor defaults to alive and peaceful', () => {
    const save = normalizeAdventureSave(null)
    assert.deepEqual(npcRecordFor(save, 'forest-1-clearings'), { dead: [], hostile: false })
  })
  it('recordNpcState lists the ids that no longer live and the wrath flag', () => {
    const save = normalizeAdventureSave(null)
    const ids = ['npc:m:0', 'npc:m:1', 'npc:m:2']
    const entities = [{ type: 'npc', id: 'npc:m:1', hp: 2 }, { type: 'chest' }]
    recordNpcState(save, 'm', ids, entities, true)
    assert.deepEqual(save.npcs.m, { dead: ['npc:m:0', 'npc:m:2'], hostile: true })
  })
  it('resetNpcs forgets every map', () => {
    const save = normalizeAdventureSave(null)
    recordNpcState(save, 'm', ['npc:m:0'], [], false)
    resetNpcs(save)
    assert.deepEqual(save.npcs, {})
  })
})

describe('save v6', () => {
  it('a fresh save carries empty leaps and the v6 marker', () => {
    const s = normalizeAdventureSave(null)
    assert.deepEqual(s.leaps, {})
    assert.equal(s.v6, true)
  })
  it('a pre-v6 save at depth 8+ is shifted by three to stay on the same map', () => {
    const v5 = { caves: {}, progress: { mapDepth: 9, cleared: {} }, talents: [], body: null, gates: {}, npcs: {}, felled: {} }
    const s = normalizeAdventureSave(v5)
    assert.equal(s.progress.mapDepth, 12)
    assert.equal(s.v6, true)
    assert.deepEqual(s.leaps, {})
  })
  it('a pre-v6 save at depth 7 is untouched; a v6 save is never shifted twice', () => {
    assert.equal(normalizeAdventureSave({ caves: {}, progress: { mapDepth: 7, cleared: {} } }).progress.mapDepth, 7)
    const twice = normalizeAdventureSave(normalizeAdventureSave({ caves: {}, progress: { mapDepth: 9, cleared: {} } }))
    assert.equal(twice.progress.mapDepth, 12)
  })
})

describe('save v7 (mode split)', () => {
  it('a fresh save carries visited=[Clearings] and the v7 marker', () => {
    const s = normalizeAdventureSave(null)
    assert.deepEqual(s.progress.visited, ['forest-1-clearings'])
    assert.equal(s.v7, true)
  })
  it('a v6 save stranded on a leap map is moved to the river (depth 11)', () => {
    const v6 = { caves: {}, progress: { mapDepth: 9, cleared: {} }, talents: [], body: null,
      gates: {}, npcs: {}, felled: {}, leaps: {}, v6: true }
    const s = normalizeAdventureSave(v6)
    assert.equal(s.progress.mapDepth, 11)
    assert.equal(s.v7, true)
  })
  it('visited is seeded with every non-leap map at or below the current depth', () => {
    const v6 = { caves: {}, progress: { mapDepth: 12, cleared: {} }, talents: [], body: null,
      gates: {}, npcs: {}, felled: {}, leaps: {}, v6: true }
    const s = normalizeAdventureSave(v6)
    assert.deepEqual(s.progress.visited,
      ['forest-1-clearings', 'forest-2-river', 'forest-3-autumn'])
  })
  it('an existing visited list is kept, and the bump never runs twice', () => {
    const v7 = { caves: {}, progress: { mapDepth: 11, cleared: {}, visited: ['forest-1-clearings'] },
      talents: [], body: null, gates: {}, npcs: {}, felled: {}, leaps: {}, v6: true, v7: true }
    const s = normalizeAdventureSave(v7)
    assert.deepEqual(s.progress.visited, ['forest-1-clearings'])
    assert.equal(s.progress.mapDepth, 11)
  })
})

describe('recordVisit', () => {
  it('appends once, ignoring duplicates', () => {
    const progress = freshProgress()
    progress.visited = []
    recordVisit(progress, 'forest-2-river')
    recordVisit(progress, 'forest-2-river')
    assert.deepEqual(progress.visited, ['forest-2-river'])
  })
})

describe('waystoneDestinations', () => {
  it('lists only the visited map while its dungeons are uncleared', () => {
    const s = normalizeAdventureSave(null)   // visited: Clearings, nothing cleared
    assert.deepEqual(s.progress.visited, ['forest-1-clearings'])
    const dests = waystoneDestinations(s)
    assert.deepEqual(dests.map(d => d.depth), [7])
  })
  it('adds the next chain map once the frontier map is complete', () => {
    const s = normalizeAdventureSave(null)
    for (const label of dungeonLabels(OPEN_MAPS[7])) markCleared(s.progress, OPEN_MAPS[7].name, label)
    const dests = waystoneDestinations(s)
    assert.deepEqual(dests.map(d => d.depth), [7, 11], 'skips the leap maps')
    assert.equal(dests[1].title, OPEN_MAPS[11].title)
  })
  it('an uncleared frontier still allows hopping back through every visited map', () => {
    const s = normalizeAdventureSave(null)
    recordVisit(s.progress, OPEN_MAPS[11].name)
    recordVisit(s.progress, OPEN_MAPS[12].name)   // frontier: autumn, uncleared
    assert.deepEqual(waystoneDestinations(s).map(d => d.depth), [7, 11, 12])
  })
  it('the last map has no next entry even when complete', () => {
    const s = normalizeAdventureSave(null)
    for (const d of [11, 12, 13, 14, 15, 16, 17, 18]) recordVisit(s.progress, OPEN_MAPS[d].name)
    for (const label of dungeonLabels(OPEN_MAPS[18])) markCleared(s.progress, OPEN_MAPS[18].name, label)
    assert.deepEqual(waystoneDestinations(s).map(d => d.depth), [7, 11, 12, 13, 14, 15, 16, 17, 18])
  })
})

describe('bodyRecord', () => {
  const body = () => ({ hp: 7, weapon: weaponContents('maul'), ranged: null, inventory: [{ kind: 'potion', count: 2 }, { kind: 'weapon', payload: weaponContents('dagger') }], gear: defaultGear(), belt: { kind: 'potion' }, ammo: { arrow: 5 } })

  it('keeps what the body carries, and that alone', () => {
    const r = bodyRecord({ ...body(), coins: 12 })
    assert.deepEqual(Object.keys(r).sort(), ['ammo', 'belt', 'coins', 'gear', 'inventory', 'ranged', 'wand', 'weapon'])
    assert.deepEqual([r.weapon.weaponType, r.ranged, r.wand, r.ammo.arrow, r.belt, r.coins], ['maul', null, null, 5, { kind: 'potion' }, 12])
    assert.deepEqual(r.inventory.map(i => i.payload?.weaponType ?? i.count), [2, 'dagger'])
  })

  it('has a purse only once there was a coin', () => assert.ok(!('coins' in bodyRecord(body()))))

  it('is a copy: nothing the body does afterwards changes it', () => {
    const p = body(), r = bodyRecord(p), was = JSON.stringify(r)
    p.weapon.damage = 99; p.inventory[1].payload.damage = 99; p.inventory[0].count = 9; p.inventory.pop(); p.gear.melee.garb = {}; p.belt.kind = 'x'; p.ammo.arrow = 0
    assert.equal(JSON.stringify(r), was)
  })
})

describe('normalizeBody', () => {
  it('passes null through untouched', () => {
    assert.equal(normalizeBody(null), null)
  })

  it('defaults wand and ammo on an otherwise-current body', () => {
    const b = normalizeBody({ weapon: null, ranged: null, inventory: [] })
    assert.equal(b.wand, null)
    assert.deepEqual(b.ammo, { arrow: 0, bolt: 0, stone: 0 })
  })

  it('moves a legacy ranged wand to the wand slot', () => {
    const b = normalizeBody({ weapon: null, ranged: { weaponType: 'sparkwand', ammo: 5 }, inventory: [] })
    assert.equal(b.wand.weaponType, 'sparkwand')
    assert.equal(b.ranged, null)
  })

  it('folds a legacy bow\'s own ammo into the pool and drops ammo/maxAmmo from the weapon', () => {
    const b = normalizeBody({ weapon: null, ranged: { weaponType: 'longbow', ammo: 7, maxAmmo: 10 }, inventory: [] })
    assert.equal(b.ammo.arrow, 7)
    assert.equal(b.ranged.weaponType, 'longbow')
    assert.ok(!('ammo' in b.ranged), 'ammo dropped from the weapon')
    assert.ok(!('maxAmmo' in b.ranged), 'maxAmmo dropped from the weapon')
  })

  it('converts a sack ranged item with a wand payload to kind wand', () => {
    const b = normalizeBody({
      weapon: null, ranged: null,
      inventory: [{ kind: 'ranged', name: 'x', emoji: '🏹', stackable: false, payload: { weaponType: 'firewand', ammo: 3 } }],
    })
    assert.equal(b.inventory[0].kind, 'wand')
    assert.equal(b.inventory[0].payload.weaponType, 'firewand')
    assert.ok(!('ammo' in b.inventory[0].payload), 'wand payload has no ammo field')
  })

  it('drops unknown weapon types rather than crashing', () => {
    const b = normalizeBody({
      weapon: null, ranged: { weaponType: 'made-up-gun', ammo: 1 },
      inventory: [{ kind: 'ranged', name: 'x', emoji: '🏹', stackable: false, payload: { weaponType: 'made-up-gun' } }],
    })
    assert.equal(b.ranged, null)
    assert.deepEqual(b.inventory, [])
  })

  it('drops a sack wand with an unknown weapon type rather than swapping in a sparkwand', () => {
    const b = normalizeBody({
      weapon: null, ranged: null,
      inventory: [{ kind: 'wand', name: 'Noodle Wand', emoji: '\u{1FA84}', stackable: false, payload: { weaponType: 'noodlewand' } }],
    })
    assert.deepEqual(b.inventory, [])
  })

  it('rebuilds a known sack wand from the wand table', () => {
    const b = normalizeBody({
      weapon: null, ranged: null,
      inventory: [{ kind: 'wand', name: 'Old Name', emoji: '\u{1FA84}', stackable: false, payload: { weaponType: 'stormwand', ammo: 4 } }],
    })
    assert.equal(b.inventory.length, 1)
    assert.equal(b.inventory[0].kind, 'wand')
    assert.equal(b.inventory[0].payload.weaponType, 'stormwand')
    assert.equal(b.inventory[0].payload.spell, 'lightning')
    assert.ok(!('ammo' in b.inventory[0].payload), 'wand payload has no ammo field')
  })

  it('is idempotent', () => {
    const once = normalizeBody({ weapon: null, ranged: { weaponType: 'longbow', ammo: 7, maxAmmo: 10 }, inventory: [
      { kind: 'ranged', name: 'x', emoji: '🏹', stackable: false, payload: { weaponType: 'stormwand' } },
    ] })
    const twice = normalizeBody(once)
    assert.deepEqual(twice, once)
  })
})

describe('v8 save shape — gear and garb', () => {
  const emptyBody = () => ({ weapon: null, ranged: null, wand: null, ammo: { arrow: 0, bolt: 0, stone: 0 }, inventory: [], gear: defaultGear(), belt: null })

  it('a body without gear gains the default gear and no belt', () => {
    const b = normalizeBody({ weapon: null, ranged: null, wand: null, inventory: [] })
    assert.deepEqual(b.gear, defaultGear())
    assert.equal(b.belt, null)
  })
  it('worn garb are rebuilt from the table; unknown ones are dropped', () => {
    const stale = { ...emptyBody(), gear: { ...defaultGear(), melee: { off: null, garb: { garbType: 'plate', name: 'Old Plate' } },
      magic: { off: { kind: 'consumable', item: 'mushroom' }, garb: { garbType: 'tuxedo' } } } }
    const b = normalizeBody(stale)
    assert.equal(b.gear.melee.garb.name, "Knight's Tabard")
    assert.equal(b.gear.melee.garb.teaches, 'heavy_steel')
    assert.equal(b.gear.magic.garb, null)
    assert.deepEqual(b.gear.magic.off, { kind: 'consumable', item: 'mushroom' })
    assert.equal(b.gear.melee.off, null)
  })
  it('sack shields are rebuilt from their table; unknown ones are dropped', () => {
    const b = normalizeBody({ ...emptyBody(), inventory: [
      { kind: 'shield', name: 'Old Buckler', emoji: '\u{1F6E1}', stackable: false, payload: { weaponType: 'buckler', blockCost: 99 } },
      { kind: 'shield', name: 'Pavise', emoji: '\u{1F6E1}', stackable: false, payload: { weaponType: 'pavise' } },
    ] })
    assert.equal(b.inventory.length, 1, 'the pavise is not in the table')
    assert.equal(b.inventory[0].payload.weaponType, 'buckler')
    assert.equal(b.inventory[0].payload.blockCost, 8, 'the stale 99 is replaced by the table value')
    assert.equal(b.inventory[0].name, 'Buckler')
    assert.deepEqual(normalizeBody(b), b)
  })
  it('item offhands are rebuilt from their tables; unknown ones are dropped', () => {
    const stale = { ...emptyBody(), gear: { ...defaultGear(),
      melee: { off: { kind: 'shield', weaponType: 'buckler', name: 'Old Buckler', blockCost: 99 }, garb: null },
      magic: { off: { kind: 'wand', weaponType: 'frostwand' }, garb: null },
      ranged: { off: { kind: 'weapon', weaponType: 'spork' }, garb: null } } }
    const b = normalizeBody(stale)
    assert.deepEqual(b.gear.melee.off, { kind: 'shield', weaponType: 'buckler', name: 'Buckler', blockCost: 8 })
    assert.equal(b.gear.magic.off.spell, 'rime')
    assert.equal(b.gear.ranged.off, null)
    assert.deepEqual(normalizeBody(b), b)
  })
  it('illegal offhands for a loadout are moved to inventory on load', () => {
    const stale = { ...emptyBody(), gear: { ...defaultGear(),
      melee: { off: { kind: 'shield', weaponType: 'buckler' }, garb: null },
      magic: { off: { kind: 'weapon', weaponType: 'dagger' }, garb: null } } }
    const b = normalizeBody(stale)
    assert.deepEqual(b.gear.melee.off, { kind: 'shield', weaponType: 'buckler', name: 'Buckler', blockCost: 8 })
    assert.equal(b.gear.magic.off, null, 'the Mage offhand dagger is removed')
    assert.equal(b.inventory.length, 1)
    assert.equal(b.inventory[0].kind, 'weapon')
    assert.equal(b.inventory[0].payload.weaponType, 'dagger')
    assert.deepEqual(normalizeBody(b), b)
  })
  it('a v7 save with stance talents wakes up wearing the garb', () => {
    const v7 = { caves: {}, progress: { mapDepth: 12, cleared: {}, visited: [] }, talents: ['ranged_stance', 'magic_stance', 'heavy_weapons', 'lake_breath'],
      body: { weapon: null, ranged: null, wand: null, ammo: { arrow: 0, bolt: 0, stone: 0 }, inventory: [] },
      gates: {}, npcs: {}, felled: {}, leaps: {}, quests: {}, clock: 0, v6: true, v7: true }
    const s = normalizeAdventureSave(v7)
    // (Might became the tabard, and the tabard teaches Heavy steel)
    assert.deepEqual(s.talents, ['lake_breath', 'heavy_steel'])
    assert.equal(s.body.gear.ranged.garb.garbType, 'ranger')
    assert.equal(s.body.gear.magic.garb.garbType, 'robe')
    assert.equal(s.body.gear.melee.garb.garbType, 'plate')
    assert.equal(s.v8, true)
  })
  it('talents with no body still produce a dressed body', () => {
    const s = normalizeAdventureSave({ caves: {}, progress: { mapDepth: 7, cleared: {} }, talents: ['magic_stance'], body: null })
    assert.equal(s.body.gear.magic.garb.garbType, 'robe')
    assert.deepEqual(s.talents, [])
  })
  it('normalizing a v8 body twice changes nothing', () => {
    const once = normalizeBody({ ...emptyBody(), belt: weaponContents('pick'),
      gear: { ...defaultGear(), melee: { off: null, garb: { garbType: 'plate' } },
        magic: { off: { kind: 'consumable', item: 'mushroom' }, garb: null } } })
    assert.deepEqual(normalizeBody(once), once)
  })
  it('a saved belt is rebuilt from the table; an unknown tool is dropped', () => {
    const b = normalizeBody({ ...emptyBody(), belt: { weaponType: 'hatchet', name: 'Old Hatchet', damage: 9, chop: 9 } })
    assert.deepEqual(b.belt, weaponContents('hatchet'))
    assert.equal(normalizeBody({ ...emptyBody(), belt: { weaponType: 'spork' } }).belt, null)
  })
  it('a current save is untouched', () => {
    const s = normalizeAdventureSave(null)
    assert.equal(s.body, null)
    assert.equal(s.v8, true)
    assert.deepEqual(normalizeAdventureSave(s), s)
  })
})

describe('v10: old saves bring the coat and robe wearers into the party', () => {
  const payload = id => { const { type, ...p } = makeGarbContents(id); return p }
  const v9 = (worn = [], bagged = [], extra = {}) => {
    const gear = defaultGear()
    for (const id of worn) gear[payload(id).cls].garb = payload(id)
    return { caves: {}, progress: { mapDepth: 12, cleared: {}, visited: [] }, talents: [],
      body: { weapon: null, ranged: null, wand: null, ammo: emptyAmmo(), gear, belt: null,
        inventory: bagged.map(id => ({ kind: 'garb', payload: payload(id) })) },
      gates: {}, npcs: {}, felled: {}, leaps: {}, quests: {}, clock: 0,
      v6: true, v7: true, v8: true, v9: true, ...extra }
  }
  it('a v9 save that wears the coat has the Archer', () => {
    const s = normalizeAdventureSave(v9(['ranger']))
    assert.deepEqual(s.party.joined, ['melee', 'ranged'])
    assert.equal(s.v10, true)
  })
  it('a coat in the bag is put on, and the Archer joins', () => {
    const s = normalizeAdventureSave(v9([], ['ranger']))
    assert.equal(s.body.gear.ranged.garb.garbType, 'ranger')
    assert.ok(!s.body.inventory.some(i => i.kind === 'garb' && i.payload.garbType === 'ranger'))
    assert.deepEqual(s.party.joined, ['melee', 'ranged'])
  })
  it('the robe brings the Mage, and both bring both', () => {
    assert.deepEqual(normalizeAdventureSave(v9(['robe'])).party.joined, ['melee', 'magic'])
    assert.deepEqual(normalizeAdventureSave(v9(['ranger'], ['robe'])).party.joined, ['melee', 'ranged', 'magic'])
  })
  it('a save with no coat or robe has no party', () => {
    assert.equal(normalizeAdventureSave(v9()).party, null)
  })
  it('a party already saved is kept and widened', () => {
    const s = normalizeAdventureSave(v9(['ranger'], [], { party: { joined: ['melee', 'magic'] } }))
    assert.deepEqual(s.party.joined, ['melee', 'ranged', 'magic'])
  })
  it("a bow in the Archer's hand without the coat brings nobody, and the bow stays", () => {
    const raw = v9()
    raw.body.ranged = makeRangedContents('shortbow')
    const type = raw.body.ranged.weaponType
    const s = normalizeAdventureSave(raw)
    assert.equal(s.party, null)
    assert.equal(s.body.ranged.weaponType, type)
  })
  it('v10 runs once: a robe taken off afterwards stays in the bag', () => {
    const once = normalizeAdventureSave(v9(['robe']))
    const robe = once.body.gear.magic.garb
    once.body.gear.magic.garb = null
    once.body.inventory.push({ kind: 'garb', payload: robe })
    const twice = normalizeAdventureSave(once)
    assert.equal(twice.body.gear.magic.garb, null)
    assert.ok(twice.body.inventory.some(i => i.kind === 'garb' && i.payload.garbType === 'robe'))
  })
  it('a timewarp mini-save goes through v10 harmlessly', () => {
    const name = Object.values(OPEN_MAPS).find(m => m.leap).name
    const tw = normalizeTimewarpSave({ episodes: { [name]: { resolved: false, save: v9(['ranger']) } } })
    assert.equal(tw.episodes[name].save.body.gear.ranged.garb.garbType, 'ranger')
  })
  it('a fresh save (null) is v10 at once, with no party', () => {
    const s = normalizeAdventureSave(null)
    assert.equal(s.v10, true)
    assert.equal(s.party, null)
  })
  // joinedNews: the keys v10 brought in, for the one toast on that load (game.js startNewRun)
  it('joinedNews: a coat brings the Archer, and says so', () => {
    assert.deepEqual(normalizeAdventureSave(v9(['ranger'])).joinedNews, ['ranged'])
    assert.deepEqual(normalizeAdventureSave(v9([], ['ranger'])).joinedNews, ['ranged'])
  })
  it('joinedNews: the coat and the robe bring both, in the party\'s order', () => {
    assert.deepEqual(normalizeAdventureSave(v9(['robe'], ['ranger'])).joinedNews, ['ranged', 'magic'])
  })
  it('joinedNews: a party already holding the Mage, plus a coat, names only the Archer', () => {
    assert.deepEqual(normalizeAdventureSave(v9(['ranger', 'robe'], [], { party: { joined: ['melee', 'magic'] } })).joinedNews, ['ranged'])
  })
  it('joinedNews: no coat or robe, no key', () => {
    assert.equal('joinedNews' in normalizeAdventureSave(v9()), false)
    assert.equal('joinedNews' in normalizeAdventureSave(v9([], [], { party: { joined: ['melee', 'magic'] } })), false)
    assert.equal('joinedNews' in normalizeAdventureSave(null), false)
  })
  it('joinedNews: a second normalise adds none (shown once, then gone)', () => {
    const once = normalizeAdventureSave(v9(['ranger'], ['robe']))
    delete once.joinedNews   // what startNewRun does once the toast is queued
    const twice = normalizeAdventureSave(once)
    assert.equal('joinedNews' in twice, false)
    assert.deepEqual(twice.party.joined, ['melee', 'ranged', 'magic'])
  })
})
