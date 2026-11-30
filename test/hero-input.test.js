import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  neutralInput, inputFromKeys, makePulses, clearPulses, keyboardInput, keyboardRelease,
} from '../renderer/systems/hero-input.js'

describe('hero input record', () => {
  it('neutral input presses nothing', () => {
    const i = neutralInput()
    assert.deepEqual(i.move, { x: 0, y: 0 })
    assert.equal(i.facing, null)
    assert.equal(i.attack, false)
    assert.equal(i.off, false)
    assert.equal(i.offPress, 0)
    assert.equal(i.sprint, false)
    assert.equal(i.interact, false)
    assert.equal(i.swap, false)
    assert.equal(i.struggle, 0)
    assert.notEqual(neutralInput().move, i.move)
  })

  it('opposed keys: no move, facing as the old loop left it', () => {
    assert.deepEqual(inputFromKeys({ a: true, d: true }).move, { x: 0, y: 0 })
    assert.equal(inputFromKeys({ a: true, d: true }).facing, 'east')
    assert.equal(inputFromKeys({ w: true, s: true }).facing, 'south')
    assert.equal(inputFromKeys({ ArrowLeft: true, w: true }).facing, 'north')
    assert.equal(inputFromKeys({}).facing, null)
    assert.deepEqual(inputFromKeys({ ArrowRight: true, ArrowUp: true }).move, { x: 1, y: -1 })
  })

  it('an auto-release lets go of Space until the key speaks again', () => {
    const keys = { ' ': true }, hero = { needRelease: true }, p = makePulses()
    keyboardRelease(keys, hero)
    assert.equal(keys[' '], false)
    assert.equal(hero.needRelease, false)
    assert.equal(keyboardInput(keys, p, false).attack, false)
    keys[' '] = true
    assert.equal(keyboardInput(keys, p, false).attack, true)
    keyboardRelease(keys, hero)
    assert.equal(keys[' '], true)
  })

  it('pulses are read once', () => {
    const p = makePulses()
    // two Q presses inside one frame are two (a frame in the Wilds can last 0.3 s)
    p.off = 2; p.swap = true; p.struggle = 2
    const i = keyboardInput({}, p, false)
    assert.equal(i.offPress, 2)
    assert.equal(i.swap, true)
    assert.equal(i.struggle, 2)
    const j = keyboardInput({}, p, false)
    assert.equal(j.offPress, 0)
    assert.equal(j.swap, false)
    assert.equal(j.struggle, 0)
  })

  it('clearPulses resets every pulse', () => {
    const p = { off: 2, swap: true, struggle: 3 }
    clearPulses(p)
    assert.deepEqual(p, makePulses())
    assert.deepEqual(makePulses(), { off: 0, swap: false, struggle: 0 })
  })

  it('sprint is the touch key or the detector', () => {
    assert.equal(inputFromKeys({ sprint: true }, false).sprint, true)
    assert.equal(inputFromKeys({}, true).sprint, true)
    assert.equal(inputFromKeys({}, false).sprint, false)
    assert.equal(inputFromKeys({}).sprint, false)
  })

  it('off, attack and interact read both cases of their key', () => {
    assert.equal(inputFromKeys({ q: true }).off, true)
    assert.equal(inputFromKeys({ Q: true }).off, true)
    assert.equal(inputFromKeys({}).off, false)
    assert.equal(inputFromKeys({ ' ': true }).attack, true)
    assert.equal(inputFromKeys({}).attack, false)
    assert.equal(inputFromKeys({ f: true }).interact, true)
    assert.equal(inputFromKeys({ F: true }).interact, true)
    assert.equal(inputFromKeys({}).interact, false)
  })

  it('facing from a single key', () => {
    assert.equal(inputFromKeys({ a: true }).facing, 'west')
    assert.equal(inputFromKeys({ ArrowLeft: true }).facing, 'west')
    assert.equal(inputFromKeys({ d: true }).facing, 'east')
    assert.equal(inputFromKeys({ w: true }).facing, 'north')
    assert.equal(inputFromKeys({ s: true }).facing, 'south')
  })

  it('pure input leaves the pulses false and zero', () => {
    const i = inputFromKeys({ q: true, f: true })
    assert.equal(i.offPress, 0)
    assert.equal(i.swap, false)
    assert.equal(i.struggle, 0)
  })
})
