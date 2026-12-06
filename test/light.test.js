import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { placeOf, lightsOf, zoneLights, pickLights, lightLook, rgbOf } from '../renderer/systems/light.js'
import { STRIKE_LIFE } from '../renderer/systems/spells/lightning.js'
import { makeCampfire } from '../renderer/systems/campfire.js'

const stateWith = (o = {}) => ({ level: 0, map: [], entities: [], projectiles: [], fireZones: [], shockwaves: [], strikes: [],
  player: { px: 100, py: 100 }, ...o })

describe('light', () => {
  it('a dungeon level is dark at 0.4 with the hero’s light; depth 0, 19, 20 and the bench are not', () => {
    assert.equal(placeOf(stateWith({ level: 2 })).dark, 0.4)
    assert.deepEqual(placeOf(stateWith({ level: 2 })).ambient, [52, 56, 104])
    assert.equal(placeOf(stateWith({ level: 2 })).heroLight, true)
    for (const level of [0, 19, 20]) assert.equal(placeOf(stateWith({ level })).dark, 0)
    assert.equal(placeOf(stateWith({ level: 2 }), { bench: true }).dark, 0)
  })
  it('the dark comes from the level, not the theme', () => {
    assert.equal(placeOf(stateWith({ level: 4, theme: {} })).dark, 0.4)
  })
  it('a fireball lights, an arrow does not, a spark lights in its own colour', () => {
    const s = stateWith({ level: 2, projectiles: [
      { px: 10, py: 10, shape: 'bolt', color: '#f97316', explodes: true },
      { px: 20, py: 20, shape: 'arrow', color: '#fff' },
      { px: 30, py: 30, shape: 'spark', color: '#22d3ee' },
      { px: 40, py: 40, shape: 'stone' } ] })
    const ls = lightsOf(s, { ...placeOf(s), heroLight: false }, 0)
    assert.equal(ls.length, 2)
    assert.deepEqual(ls[1].rgb, [34, 211, 238])
    assert.equal(ls[1].r, 2.0 * 32)
  })
  it('a projectile can opt out with light: false or bring its own light', () => {
    const s = stateWith({ level: 2, projectiles: [
      { px: 10, py: 10, shape: 'bolt', explodes: true, light: false },
      { px: 20, py: 20, shape: 'arrow', color: '#ff0000', light: { r: 1, a: 0.5 } } ] })
    const ls = lightsOf(s, { ...placeOf(s), heroLight: false }, 0)
    assert.equal(ls.length, 1)
    assert.equal(ls[0].r, 32)
    assert.deepEqual(ls[0].rgb, [255, 0, 0])
  })
  it('rgbOf never gives NaN', () => {
    for (const c of [undefined, '', 'rgb(1,2,3)', '#12']) assert.deepEqual(rgbOf(c), [255, 255, 255])
  })
  it('a fire down a corridor gets three lights, the first on the burst cell, none further apart than they need be', () => {
    const tiles = Array.from({ length: 32 }, (_, i) => ({ x: 16 + (i % 2 ? -1 : 1) * Math.ceil(i / 2), y: 5 }))
    const ls = zoneLights(tiles)
    assert.equal(ls.length, 3)
    assert.deepEqual(ls[0], tiles[0])
    for (const l of ls) assert.ok(tiles.some(t => t.x === l.x && t.y === l.y))
  })
  it('a small round fire gets one light', () => {
    const tiles = []; for (let y = 4; y < 8; y++) for (let x = 4; x < 8; x++) tiles.push({ x, y })
    assert.equal(zoneLights([{ x: 5, y: 5 }, ...tiles]).length, 1)
  })
  it('a fire zone lights still, with stable ids, and fades in its last 0.7 s', () => {
    const tiles = [{ x: 3, y: 4 }]
    const at = age => lightsOf(stateWith({ level: 2, fireZones: [{ tiles, age }] }), { ...placeOf(stateWith({ level: 2 })), heroLight: false }, 0)
    const fresh = at(0)
    assert.equal(fresh.length, 1)
    assert.equal(fresh[0].still, true)
    assert.equal(fresh[0].id, 'z0:3,4')
    assert.equal(fresh[0].x, 3.5 * 32)
    assert.ok(at(2.65)[0].a < fresh[0].a)
    assert.equal(at(3).length, 0)
  })
  it('by day a light keeps 35 %, in a dungeon all of it', () => {
    const fb = { px: 10, py: 10, shape: 'bolt', explodes: true }
    const day = stateWith({ level: 20, projectiles: [fb] })
    assert.ok(Math.abs(lightsOf(day, placeOf(day), 0)[0].a / 1.2 - 0.35) < 0.11)      // flicker is ±10 %
    const dun = stateWith({ level: 2, projectiles: [fb] })
    assert.ok(Math.abs(lightsOf(dun, { ...placeOf(dun), heroLight: false }, 0)[0].a / 1.2 - 1) < 0.11)
  })
  it('no hero’s light out of doors, by night either', () => {
    const s = stateWith({ level: 20, weather: { look: { dark: 0.85 } } })
    assert.equal(lightsOf(s, placeOf(s), 0).length, 0)
  })
  it('the cap holds and the hero’s light is always worked in full', () => {
    const s = stateWith({ level: 2, projectiles: Array.from({ length: 9 }, (_, i) => ({ px: 90 + i * 4, py: 100, shape: 'bolt', explodes: true })) })
    const { full, plain } = pickLights(lightsOf(s, placeOf(s), 0), { camX: 0, camY: 0, W: 400, H: 300 })
    assert.equal(full.length, 4)
    assert.equal(plain.length, 6)
    assert.ok(full.some(l => l.carrier === s.player))
  })
  it('a light wholly off the screen is dropped', () => {
    const s = stateWith({ level: 2, projectiles: [{ px: 5000, py: 5000, shape: 'bolt', explodes: true }] })
    const { full, plain } = pickLights(lightsOf(s, { ...placeOf(s), heroLight: false }, 0), { camX: 0, camY: 0, W: 400, H: 300 })
    assert.equal(full.length + plain.length, 0)
  })
  it('the look is null with no dark and no light, and when switched off', () => {
    assert.equal(lightLook(stateWith({ level: 20 })), null)
    assert.equal(lightLook(stateWith({ level: 2 }), { mode: 'off' }), null)
    assert.equal(lightLook(stateWith({ level: 2 })).dark, 0.4)
  })
  it('a burst shockwave is 6.2 tiles wide at once and gone when it ends', () => {
    const s = stateWith({ level: 2, shockwaves: [{ px: 50, py: 50, t: 0, dur: 0.35, light: 'burst' }, { px: 60, py: 60, t: 0, dur: 0.35 }] })
    const place = { ...placeOf(s), heroLight: false }
    const ls = lightsOf(s, place, 0)
    assert.equal(ls.length, 1)
    assert.ok(Math.abs(ls[0].r - 6.2 * 32) < 1e-9)
    s.shockwaves[0].t = 0.35
    assert.equal(lightsOf(s, place, 0).length, 0)
  })
  it('a strike is a white light, gone at STRIKE_LIFE', () => {
    const s = stateWith({ level: 2, strikes: [{ x: 2, y: 3, t: 0 }] })
    const place = { ...placeOf(s), heroLight: false }
    const ls = lightsOf(s, place, 0)
    assert.equal(ls.length, 1)
    assert.deepEqual(ls[0].rgb, [255, 255, 255])
    assert.equal(ls[0].x, 2.5 * 32)
    s.strikes[0].t = STRIKE_LIFE
    assert.equal(lightsOf(s, place, 0).length, 0)
  })
  it('a campfire in a dungeon is still with a stable id; out of doors it gives none', () => {
    const fire = makeCampfire(4, 6)
    const dun = stateWith({ level: 2, entities: [fire] })
    const ls = lightsOf(dun, { ...placeOf(dun), heroLight: false }, 0)
    assert.equal(ls.length, 1)
    assert.equal(ls[0].still, true)
    assert.equal(ls[0].id, 'c4,6')
    const open = stateWith({ level: 0, entities: [fire] })
    assert.equal(lightsOf(open, placeOf(open), 0).length, 0)
    const cave = stateWith({ level: 0, cave: true, entities: [fire] })
    assert.equal(lightsOf(cave, placeOf(cave), 0).length, 1)
  })
})
