import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  RETIRED_TALENT_GARB, MAP_CLEAR_GARB, BOSS_DROP_GARB, RUSH_START_GARB,
  wearGarb, ownsGarb, migrateTalentsToGarb, garbToast, GARB_TOAST_LINES,
} from '../renderer/systems/garb.js'
import { makeGarbContents, makePlayer, GARB_TYPES, emptyAmmo } from '../renderer/systems/entities.js'
import { plainGarbPayload } from './helpers/garb.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { normalizeAdventureSave, freshProgress } from '../renderer/systems/adventure.js'
import { applyLoadout } from '../renderer/systems/loadout.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { makeSfx } from '../renderer/systems/sfx.js'

const payload = ot => { if (ot === 'plain') return plainGarbPayload(); const { type, ...p } = makeGarbContents(ot); return p }

describe('sources', () => {
  it('every source names a real garb', () => {
    const all = [...Object.values(RETIRED_TALENT_GARB), ...Object.values(MAP_CLEAR_GARB),
      ...Object.values(BOSS_DROP_GARB), ...RUSH_START_GARB]
    for (const ot of all) assert.ok(GARB_TYPES[ot], ot)
  })
  it('the three retired talents map to the three story garb, and rush wears all three', () => {
    assert.deepEqual(RETIRED_TALENT_GARB, { ranged_stance: 'ranger', magic_stance: 'robe', heavy_weapons: 'plate' })
    assert.deepEqual([...RUSH_START_GARB].sort(), ['plate', 'ranger', 'robe'])
    assert.equal(MAP_CLEAR_GARB['forest-1-clearings'], 'ranger')
    assert.equal(BOSS_DROP_GARB.cyclops, 'plate')
  })
})

describe('wearGarb / ownsGarb', () => {
  it('wears into the slot of the garb’s own class when empty', () => {
    const p = makePlayer(1, 1)
    assert.equal(wearGarb(p, payload('ranger')), true)
    assert.equal(p.gear.ranged.garb.garbType, 'ranger')
    assert.equal(wearGarb(p, payload('ranger')), false)   // slot taken
  })
  it('a plain coat goes to the named stance, defaulting to the active one', () => {
    const p = { ...makePlayer(1, 1), attackMode: 'magic' }
    assert.equal(wearGarb(p, payload('plain')), true)
    assert.equal(p.gear.magic.garb.garbType, 'plain')
    const q = makePlayer(1, 1)
    assert.equal(wearGarb(q, payload('plain'), 'ranged'), true)
    assert.equal(q.gear.ranged.garb.garbType, 'plain')
  })
  it('refuses to wear a loadout-bound garb into another loadout', () => {
    const p = makePlayer(1, 1)
    assert.equal(wearGarb(p, payload('robe'), 'melee'), false)
    assert.equal(p.gear.melee.garb, null)
  })
  it('ownsGarb sees worn and sacked garb', () => {
    const p = makePlayer(1, 1)
    assert.equal(ownsGarb(p, 'plate'), false)
    wearGarb(p, payload('plate'))
    assert.equal(ownsGarb(p, 'plate'), true)
    const q = makePlayer(1, 1)
    q.inventory.push(itemFromContents(makeGarbContents('robe')))
    assert.equal(ownsGarb(q, 'robe'), true)
    assert.equal(ownsGarb({}, 'robe'), false)
  })
})

describe('migrateTalentsToGarb', () => {
  it('turns retired talents into worn garb and keeps the rest', () => {
    const { body, talents } = migrateTalentsToGarb(null, ['magic_stance', 'lake_breath', 'heavy_weapons'])
    assert.deepEqual(talents, ['lake_breath'])
    assert.equal(body.gear.magic.garb.garbType, 'robe')
    assert.equal(body.gear.melee.garb.garbType, 'plate')
    assert.equal(body.gear.ranged.garb, null)
    assert.deepEqual(body.ammo, emptyAmmo())
    assert.deepEqual(body.inventory, [])
  })
  it('is a no-op on a current save', () => {
    const cur = { weapon: null, ranged: null, wand: null, ammo: emptyAmmo(), inventory: [], gear: makePlayer(1, 1).gear, belt: null }
    const r = migrateTalentsToGarb(cur, ['lake_breath'])
    assert.deepEqual(r, { body: cur, talents: ['lake_breath'] })
    assert.equal(migrateTalentsToGarb(null, []).body, null)
  })
  it('never overwrites a garb already worn', () => {
    const body = { weapon: null, ranged: null, wand: null, ammo: emptyAmmo(), inventory: [], gear: makePlayer(1, 1).gear, belt: null }
    body.gear.melee.garb = payload('plain')
    const r = migrateTalentsToGarb(body, ['heavy_weapons'])
    assert.equal(r.body.gear.melee.garb.garbType, 'plain')
    assert.deepEqual(r.talents, [])
  })
})

describe('garbToast', () => {
  it('queues the toast and the learned cue', () => {
    const state = { feedback: makeFeedback(), sfx: makeSfx() }
    garbToast(state, payload('ranger'))
    assert.deepEqual(state.feedback.toasts, [{ title: 'Garb found', lines: [GARB_TOAST_LINES.ranger] }])
    assert.deepEqual(state.sfx.cues.map(c => c.name), ['talent-learned'])
  })
  it('has a line for every garb that teaches nothing; a garb that teaches leaves it to the talent', () => {
    for (const [ot, def] of Object.entries(GARB_TYPES)) assert.equal(!!GARB_TOAST_LINES[ot], !def.teaches, ot)
    assert.deepEqual(GARB_TOAST_LINES, { ranger: "Ranger's Coat — the Archer's garb.", robe: "Mage's Robe — the Mage's garb." })
  })
})

describe('old names still read (saves, caves and kits on disk)', () => {
  it('an old save body wearing an outfit loads into the garb slot', () => {
    const s = normalizeAdventureSave({ progress: freshProgress(), v6: true, v7: true, v8: true, v9: true,
      body: { gear: { ranged: { outfit: { outfitType: 'ranger', name: "Ranger's Coat", loadout: 'ranged' } } } } })
    assert.equal(s.body.gear.ranged.garb.garbType, 'ranger')
    assert.equal(s.body.gear.ranged.garb.cls, 'ranged')
    assert.equal('outfit' in s.body.gear.ranged, false)
  })
  it('an old bag outfit becomes a garb item', () => {
    const s = normalizeAdventureSave({ progress: freshProgress(), v6: true, v7: true, v8: true, v9: true,
      body: { inventory: [{ kind: 'outfit', name: "Mage's Robe", payload: { outfitType: 'robe', loadout: 'magic' } }] } })
    // v10 puts a bagged robe on (the old outfit read as a garb item first)
    assert.equal(s.body.gear.magic.garb.garbType, 'robe')
    assert.equal(s.body.inventory.length, 0)
  })
  it('an old bag outfit of an unknown key is dropped', () => {
    const s = normalizeAdventureSave({ progress: freshProgress(), v6: true, v7: true, v8: true, v9: true,
      body: { inventory: [{ kind: 'outfit', name: 'Nope', payload: { outfitType: 'nope' } }] } })
    assert.equal(s.body.inventory.length, 0)
  })
  it('an old v8 save wearing the plate outfit still gets its worn pieces (v9 sees the new names)', () => {
    const s = normalizeAdventureSave({ progress: freshProgress(), v6: true, v7: true, v8: true,
      body: { gear: { melee: { outfit: { outfitType: 'plate', name: "Knight's Tabard", loadout: 'melee' } } } } })
    assert.equal(s.body.gear.melee.garb.garbType, 'plate')
    assert.equal(s.body.gear.melee.armor.gearType, 'plate')
  })
  it('a coat left in a saved cave picks up as garb', () => {
    const item = itemFromContents({ type: 'outfit', outfitType: 'ranger', name: "Ranger's Coat", loadout: 'ranged' })
    assert.equal(item.kind, 'garb'); assert.equal(item.payload.garbType, 'ranger')
  })
  it('a kit naming outfits still dresses', () => {
    const p = makePlayer(0, 0); applyLoadout(p, { outfits: ['robe'] }, () => {})
    assert.equal(p.gear.magic.garb.garbType, 'robe')
  })
})
