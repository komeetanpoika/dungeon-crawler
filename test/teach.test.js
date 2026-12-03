// A tagged item teaches its talent (systems/teach.js): the Knight's Tabard
// teaches Heavy steel to the party the first time it holds the tabard, in a
// hand, a slot or the bag, and the talent stays when the tabard goes.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { makePlayer, makeGarbContents, defaultGear } from '../renderer/systems/entities.js'
import { itemFromContents } from '../renderer/systems/inventory.js'
import { taughtBy, learnQuietly, learnHeld } from '../renderer/systems/teach.js'
import { garbToast, GARB_TOAST_LINES } from '../renderer/systems/garb.js'
import { mkState } from './helpers/hero-state.js'
import { garbPayload } from './helpers/garb.js'

test('holding the tabard anywhere teaches heavy steel, once', () => {
  const p = makePlayer(0, 0); p.inventory.push(itemFromContents(makeGarbContents('plate')))
  assert.deepEqual(taughtBy(p), ['heavy_steel'])
  const state = mkState(p)
  assert.deepEqual(learnHeld(state), ['heavy_steel']); assert.deepEqual(learnHeld(state), [])
  assert.equal(state.feedback.toasts.length, 1)
})

test('selling the tabard keeps the talent', () => {
  const p = makePlayer(0, 0); p.gear.melee.garb = garbPayload('plate'); learnQuietly(p)
  p.gear.melee.garb = null; assert.deepEqual(p.talents, ['heavy_steel']); assert.deepEqual(taughtBy(p), [])
})

test('learning quietly queues no toast', () => {
  const p = makePlayer(0, 0); p.gear.melee.garb = garbPayload('plate'); const state = mkState(p)
  assert.deepEqual(learnQuietly(p), ['heavy_steel']); assert.equal(state.feedback.toasts.length, 0)
})

test('the coat and robe announce themselves, the tabard leaves it to the talent', () => {
  const state = mkState(makePlayer(0, 0))
  garbToast(state, garbPayload('ranger')); garbToast(state, garbPayload('plate'))
  assert.equal(state.feedback.toasts.length, 1)
  assert.deepEqual(state.feedback.toasts[0].lines, ["Ranger's Coat — the Archer's garb."])
})

describe('taughtBy', () => {
  test('the tabard teaches from any class\'s garb slot, and from the Archer\'s', () => {
    for (const cls of ['melee', 'ranged', 'magic']) {
      const p = makePlayer(0, 0); p.gear[cls].garb = garbPayload('plate')
      assert.deepEqual(taughtBy(p), ['heavy_steel'], cls)
    }
  })
  test('a tag in a hand, on the belt, offhand or worn teaches too, each id once and in the order found', () => {
    const p = makePlayer(0, 0)
    p.weapon = { weaponType: 'sword', teaches: 'lake_breath' }
    p.belt = { weaponType: 'pick', teaches: 'heavy_steel' }
    p.gear.magic.off = { kind: 'wand', weaponType: 'sparkwand', teaches: 'sinituli' }
    p.gear.ranged.ring = { gearType: 'smith', teaches: 'heavy_steel' }
    p.inventory.push(itemFromContents(makeGarbContents('plate')))
    assert.deepEqual(taughtBy(p), ['lake_breath', 'heavy_steel', 'sinituli'])
  })
  test('an id that is no talent teaches nothing, and a talent known is not taught again', () => {
    const p = makePlayer(0, 0)
    p.weapon = { weaponType: 'sword', teaches: 'juggling' }
    p.gear.melee.garb = garbPayload('plate')
    p.talents = ['heavy_steel']
    assert.deepEqual(taughtBy(p), [])
  })
  test('the coat and the robe teach nothing', () => {
    const p = makePlayer(0, 0); p.gear.ranged.garb = garbPayload('ranger'); p.gear.magic.garb = garbPayload('robe')
    assert.deepEqual(taughtBy(p), [])
  })
  test('reads a saved body record as well as a live player', () => {
    const gear = defaultGear(); gear.melee.garb = garbPayload('plate')
    const body = { weapon: null, ranged: null, wand: null, belt: null, gear, inventory: [] }
    assert.deepEqual(taughtBy({ ...body, talents: [] }), ['heavy_steel'])
    assert.deepEqual(taughtBy({ ...body, talents: ['heavy_steel'] }), [])
    assert.deepEqual(taughtBy({ talents: [] }), [], 'a save with no body yet')
  })
})

describe('learnQuietly and learnHeld', () => {
  test('learnQuietly settles what the talents change on the body, with no sound', () => {
    const p = makePlayer(0, 0); p.gear.melee.garb = garbPayload('plate'); const state = mkState(p)
    learnQuietly(p)
    assert.deepEqual(state.sfx.cues, [])
    assert.deepEqual(learnQuietly(p), [], 'a second call learns nothing')
    assert.deepEqual(p.talents, ['heavy_steel'])
  })
  test('learnHeld says the talent learned, with its own toast and cue', () => {
    const p = makePlayer(0, 0); p.gear.ranged.garb = garbPayload('ranger'); p.inventory.push(itemFromContents(makeGarbContents('plate')))
    const state = mkState(p)
    learnHeld(state)
    assert.deepEqual(state.feedback.toasts, [{ title: 'Talent learned', lines: ['Heavy steel', 'The Warrior can take up heavy blades, heavy shields and plate.'] }])
    assert.deepEqual(state.sfx.cues.map(c => c.name), ['talent-learned'])
  })
  test('nothing held teaches nothing', () => {
    const state = mkState(makePlayer(0, 0))
    assert.deepEqual(learnHeld(state), [])
    assert.equal(state.feedback.toasts.length, 0)
  })
})

describe('garbToast', () => {
  test('the robe says whose it is', () => {
    const state = mkState(makePlayer(0, 0))
    garbToast(state, garbPayload('robe'))
    assert.deepEqual(state.feedback.toasts, [{ title: 'Garb found', lines: ["Mage's Robe — the Mage's garb."] }])
    assert.deepEqual(state.sfx.cues.map(c => c.name), ['talent-learned'])
  })
  test('the tabard has no line of its own and plays no cue', () => {
    const state = mkState(makePlayer(0, 0))
    garbToast(state, garbPayload('plate'))
    assert.equal(GARB_TOAST_LINES.plate, undefined)
    assert.equal(state.feedback.toasts.length, 0)
    assert.deepEqual(state.sfx.cues, [])
  })
  test('a garb with no line says nothing', () => {
    const state = mkState(makePlayer(0, 0))
    garbToast(state, { garbType: 'plain', name: 'Plain Coat', cls: null })
    assert.equal(state.feedback.toasts.length, 0)
  })
})
