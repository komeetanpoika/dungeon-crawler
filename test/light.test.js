import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { placeOf, lightsOf, zoneLights, pickLights, lightLook, rgbOf, solidOf, bodiesOf, cellClass, makeShadowMap, shadowMap, stepOf, makeWatchdog, lightModeOf, nextLightMode } from '../renderer/systems/light.js'
import { STRIKE_LIFE } from '../renderer/systems/spells/lightning.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { makeCampfire } from '../renderer/systems/campfire.js'
import { INTERIOR_DEPTH } from '../renderer/systems/houses.js'
import { generateInterior, specFor } from '../renderer/interior/index.js'
import { buildBuilding } from '../renderer/interior/buildings/index.js'
import { registerMonsters, clearMonsters, isDrawn } from '../renderer/systems/monsters.js'
import { CREATURE_ALPHA } from '../renderer/systems/creatures.js'
import { makeWizard, updateWizard } from '../renderer/systems/wizard.js'
import { lightGiversOf } from '../renderer/systems/torches.js'
import { dressedLevel } from './helpers/dressed-level.js'

const stateWith = (o = {}) => ({ level: 0, map: [], entities: [], projectiles: [], fireZones: [], shockwaves: [], strikes: [],
  player: { px: 100, py: 100 }, ...o })

describe('light', () => {
  it('a dungeon level is dark at 0.7 with the hero’s light; depth 0, 6 (the old overworld), 19, 20 and the bench are not', () => {
    assert.equal(placeOf(stateWith({ level: 2 })).dark, 0.7)
    assert.deepEqual(placeOf(stateWith({ level: 2 })).ambient, [52, 56, 104])
    assert.equal(placeOf(stateWith({ level: 2 })).heroLight, true)
    for (const level of [1, 2, 3, 4, 5]) assert.equal(placeOf(stateWith({ level })).dark, 0.7, `level ${level}`)
    for (const level of [0, 6, 19, 20]) {
      assert.equal(placeOf(stateWith({ level })).dark, 0, `level ${level}`)
      assert.equal(placeOf(stateWith({ level })).heroLight, false, `level ${level}`)
    }
    assert.equal(placeOf(stateWith({ level: 2 }), { bench: true }).dark, 0)
  })
  it('the dark comes from the level, not the theme', () => {
    assert.equal(placeOf(stateWith({ level: 4, theme: {} })).dark, 0.7)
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
  it('the wizard’s magic shots light in their own colour; a spider’s shot does not', () => {
    const map = room(20, 20, [])
    const wizard = makeWizard(5, 5)
    wizard.px = 5.5 * 32; wizard.py = 5.5 * 32
    const s = stateWith({ level: 2, map, entities: [wizard], player: { x: 9, y: 5, px: 9.5 * 32, py: 5.5 * 32, hp: 10, grabbed: false } })
    for (const index of [0, 2]) { wizard.spellCooldown = 0; wizard.spellIndex = index; updateWizard(wizard, s, 0.016) }
    assert.equal(s.projectiles.length, 4, 'a bolt and a spread of three')
    const place = { ...placeOf(s), heroLight: false }
    const ls = lightsOf(s, place, 0)
    assert.equal(ls.length, 4)
    for (const l of ls) { assert.deepEqual(l.rgb, [168, 85, 247]); assert.equal(l.r, 2.0 * 32); assert.equal(l.core, true) }
    // the spider's shot (game.js), as it is made
    const spider = stateWith({ level: 2, projectiles: [{ px: 50, py: 50, dx: 150, dy: 0, damage: 1, friendly: false, maxDist: 200, distTraveled: 0, color: '#a855f7' }] })
    assert.equal(lightsOf(spider, place, 0).length, 0)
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
    assert.equal(fresh[0].id, 'z3,4')
    assert.equal(fresh[0].x, 3.5 * 32)
    assert.ok(at(2.65)[0].a < fresh[0].a)
    assert.equal(at(3).length, 0)
  })
  it('a fire zone’s light is known by its tile alone, so it keeps its id when an earlier fire ends', () => {
    const first = { tiles: [{ x: 3, y: 4 }], age: 2 }, second = { tiles: [{ x: 9, y: 4 }], age: 0.5 }
    const place = { ...placeOf(stateWith({ level: 2 })), heroLight: false }
    const ids = zones => lightsOf(stateWith({ level: 2, fireZones: zones }), place, 0).map(l => l.id)
    assert.deepEqual(ids([first, second]), ['z3,4', 'z9,4'])
    assert.deepEqual(ids([second]), ['z9,4'])
  })
  it('by day a light keeps 35 %, in a dungeon all of it', () => {
    const fb = { px: 10, py: 10, shape: 'bolt', explodes: true }
    const day = stateWith({ level: 20, projectiles: [fb] })
    assert.ok(Math.abs(lightsOf(day, placeOf(day), 0)[0].a / 1.2 - 0.35) < 0.11)      // flicker is ±10 %
    const dun = stateWith({ level: 2, projectiles: [fb] })
    assert.ok(Math.abs(lightsOf(dun, { ...placeOf(dun), heroLight: false }, 0)[0].a / 1.2 - 1) < 0.11)
  })
  it('the hero’s light in a dungeon: 0.5 strong (a flicker of 3 % on it), 3.2 tiles round, warm', () => {
    const s = stateWith({ level: 2 })
    for (const t of [0, 0.1, 0.33]) {
      const [l] = lightsOf(s, placeOf(s), t).filter(l => l.carrier === s.player)
      assert.ok(Math.abs(l.a / 0.5 - 1) <= 0.03 + 1e-9, `strength ${l.a}`)
      assert.equal(l.r, 3.2 * 32); assert.deepEqual(l.rgb, [255, 205, 150])
    }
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
  it('lights that stand still are not ranked against the cap: they come back for the pass to choose, the strongest first', () => {
    const s = stateWith({ level: 2,
      projectiles: [{ px: 90, py: 100, shape: 'bolt', explodes: true }, { px: 120, py: 100, shape: 'spark', color: '#22d3ee' }],
      fireZones: Array.from({ length: 5 }, (_, i) => ({ tiles: [{ x: 1 + i * 2, y: 2 }], age: 0.5 + i * 0.5 })) })
    const { full, plain, still } = pickLights(lightsOf(s, placeOf(s), 0), { camX: 0, camY: 0, W: 400, H: 300 })
    assert.equal(full.length, 3, 'the hero’s and the two shots')
    assert.ok(full[0].carrier === s.player, 'the hero’s first')
    assert.equal(plain.length, 0)
    assert.equal(still.length, 5)
    assert.ok(still.every(l => l.still && l.id))
    for (let i = 1; i < still.length; i++) assert.ok(still[i - 1].a * still[i - 1].r >= still[i].a * still[i].r)
    // a still light with no id cannot be kept, so it is ranked as one that moves
    const odd = { x: 50, y: 50, r: 64, a: 1, rgb: [255, 255, 255], still: true, id: null, carrier: null }
    assert.equal(pickLights([odd], { camX: 0, camY: 0, W: 400, H: 300 }, 0).plain.length, 1)
  })
  it('a light wholly off the screen is dropped', () => {
    const s = stateWith({ level: 2, projectiles: [{ px: 5000, py: 5000, shape: 'bolt', explodes: true }] })
    const { full, plain } = pickLights(lightsOf(s, { ...placeOf(s), heroLight: false }, 0), { camX: 0, camY: 0, W: 400, H: 300 })
    assert.equal(full.length + plain.length, 0)
  })
  it('the look is null with no dark and no light, and when switched off', () => {
    assert.equal(lightLook(stateWith({ level: 20 })), null)
    assert.equal(lightLook(stateWith({ level: 2 }), { mode: 'off' }), null)
    assert.equal(lightLook(stateWith({ level: 2 })).dark, 0.7)
  })
  it('the look carries its mode: asked plain, it is plain', () => {
    assert.equal(lightLook(stateWith({ level: 2 }), { mode: 'plain' }).mode, 'plain')
    assert.equal(lightLook(stateWith({ level: 2 })).mode, 'full')
  })
  it('the developer switch: ?light=plain or off at load, else full; the cheat goes full, plain, off, full', () => {
    assert.equal(lightModeOf(null), 'full')
    assert.equal(lightModeOf('plain'), 'plain')
    assert.equal(lightModeOf('off'), 'off')
    assert.equal(lightModeOf('full'), 'full')
    assert.equal(lightModeOf('bright'), 'full')
    assert.equal(nextLightMode('full'), 'plain')
    assert.equal(nextLightMode('plain'), 'off')
    assert.equal(nextLightMode('off'), 'full')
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
  it('an endless land is entered like a cave but lit like the open country it is', () => {
    const night = { weather: { look: { dark: 0.6 } }, entities: [makeCampfire(4, 6)], projectiles: [{ px: 10, py: 10, shape: 'spark' }] }
    const open = stateWith({ level: 20, ...night }), land = stateWith({ level: 20, ...night, cave: { land: {} } })
    assert.deepEqual(placeOf(land), placeOf(open))
    assert.deepEqual(lightsOf(land, placeOf(land), 0), lightsOf(open, placeOf(open), 0))
    assert.equal(placeOf(stateWith({ level: 20, ...night, cave: {} })).scale, 0)
  })
})

const room = (w, h, walls) => {
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ tile: TILE.FLOOR, explored: true, visible: true })))
  for (const [x, y] of walls) map[y][x].tile = TILE.WALL
  return map
}

describe('light: what blocks it', () => {
  it('walls and columns are tall underground; outside the map counts as tall', () => {
    const map = room(8, 8, [[3, 3]]); map[5][5].tile = TILE.COLUMN
    const s = solidOf(map, 'dungeon')
    assert.equal(s.g[3 * 8 + 3], 1); assert.equal(s.g[5 * 8 + 5], 1); assert.equal(s.g[2 * 8 + 2], 0)
    const out = makeShadowMap()
    shadowMap({ x: 16, y: 16, r: 4 * 32, carrier: null }, solidOf(room(1, 1, []), 'dungeon'), [], out)
    assert.ok(out.wall.every(d => d <= 32))          // a one-cell map: every direction ends within the cell
    assert.ok(Math.abs(out.wall[360] - 16) < 0.01, `east from the middle, the cell's edge is 16 px off (${out.wall[360]})`)
  })
  it('the grid is kept, and rebuilt after markTileDirty', () => {
    const map = room(8, 8, [[3, 3]])
    const a = solidOf(map, 'dungeon'); assert.ok(solidOf(map, 'dungeon') === a)
    map[3][3].tile = TILE.FLOOR; markTileDirty(map, 3, 3)
    const b = solidOf(map, 'dungeon'); assert.equal(b.g[3 * 8 + 3], 0); assert.ok(b.version !== a.version)
  })
  it('a column throws a shadow: the bins towards it stop at it, the others run on', () => {
    const map = room(12, 12, [[8, 5]])
    const out = makeShadowMap()
    shadowMap({ x: 5.5 * 32, y: 5.5 * 32, r: 6 * 32, carrier: null }, solidOf(map, 'dungeon'), [], out)
    const east = out.wall[360], north = out.wall[180]        // bin 360 is +x, bin 180 is -y (as in the lab)
    assert.ok(Math.abs(east - 2.5 * 32) < 2)
    assert.ok(north > 5 * 32)
  })
  it('a body shades the bins behind it; the carrier does not; one out of sight does not', () => {
    const map = room(12, 12, [])
    const seen = { type: 'monster', x: 8, y: 5, px: 8.5 * 32, py: 5.5 * 32 }
    const st = { map, entities: [seen, { type: 'monster', x: 2, y: 9, px: 80, py: 300 }], player: { x: 5, y: 5, px: 176, py: 176 } }
    map[9][2].visible = false
    const bodies = bodiesOf(st, solidOf(map, 'dungeon'), { camX: 0, camY: 0, W: 384, H: 384 })
    assert.ok(bodies.some(b => b.e === seen)); assert.ok(!bodies.some(b => b.e === st.entities[1]))
    const out = makeShadowMap()
    shadowMap({ x: 176, y: 176, r: 6 * 32, carrier: st.player }, solidOf(map, 'dungeon'), bodies, out)
    assert.ok(bodies[out.who[362]].e === seen)
    assert.ok(!Array.from(out.who).some(i => i >= 0 && bodies[i].e === st.player))
  })
  it('a creature that is not drawn throws no shadow (the Näkki under water, a wraith faded out)', async () => {
    // a registry creature whose alpha a hook gives, as the lurkers' (systems/monsters/lurker.js)
    clearMonsters()
    await registerMonsters([{ name: 'fadebeast', rig: 'r' }],
      { loadRig: async () => ({ PARAM_SCHEMA: [], drawMonster: () => {} }), warn: () => {} })
    CREATURE_ALPHA.fadebeast = e => e.fadeA
    try {
      const map = room(12, 12, [])
      const beast = { type: 'fadebeast', x: 8, y: 5, px: 8.5 * 32, py: 5.5 * 32, hp: 3, fadeA: 0 }
      const st = { map, entities: [beast], player: { x: 5, y: 5, px: 176, py: 176 } }
      const view = { camX: 0, camY: 0, W: 384, H: 384 }
      const light = { x: 176, y: 176, r: 6 * 32, carrier: st.player }
      const out = makeShadowMap()
      const shades = () => {
        const bodies = bodiesOf(st, solidOf(map, 'dungeon'), view)
        shadowMap(light, solidOf(map, 'dungeon'), bodies, out)
        return bodies.some(b => b.e === beast) && out.who[362] >= 0 && bodies[out.who[362]].e === beast
      }
      assert.equal(isDrawn(beast, st), false)
      assert.equal(shades(), false, 'at alpha 0 it throws none')
      beast.fadeA = 1
      assert.equal(isDrawn(beast, st), true)
      assert.equal(shades(), true, 'at alpha 1 it does')
      assert.equal(isDrawn({ type: 'monster', x: 1, y: 1 }, st), true, 'a thing not in the registry is drawn as ever')
    } finally {
      delete CREATURE_ALPHA.fadebeast
      clearMonsters()
    }
  })
  it('the same world pixel takes the same step wherever the camera is, and steps are multiples of 0.2', () => {
    for (const m of [0.05, 0.31, 0.77, 1.4]) for (let ax = 0; ax < 8; ax++) for (let ay = 0; ay < 8; ay++) {
      const v = stepOf(m, ax, ay)
      assert.equal(v, stepOf(m, ax + 4, ay + 8))
      assert.ok(Math.abs(v / 0.2 - Math.round(v / 0.2)) < 1e-9)
      assert.ok(Math.abs(v - m) <= 0.2 + 1e-9)
    }
  })
  it('in the open, a tree is tall, a bush is low, water is open; low cells become bodies', () => {
    const map = room(6, 6, [])
    map[1][1].tile = TILE.WALL; map[1][1].overlay = 'ow_tree_pine'
    map[2][2].tile = TILE.WALL; map[2][2].overlay = 'ow_bush_1'
    map[3][3].tile = TILE.WALL; map[3][3].overlay = 'ow_water_1'
    const s = solidOf(map, 'open')
    assert.equal(s.g[1 * 6 + 1], 1); assert.equal(s.g[2 * 6 + 2], 2); assert.equal(s.g[3 * 6 + 3], 0)
    const bodies = bodiesOf({ map, entities: [], player: { x: 0, y: 0 } }, s, { camX: 0, camY: 0, W: 192, H: 192 })
    assert.ok(bodies.some(b => b.e === null && b.x === 2.5 * 32))
  })
  it('indoors is a place of its own, with no dark and no hero’s light', () => {
    const place = placeOf(stateWith({ level: INTERIOR_DEPTH, cave: {} }))
    assert.equal(place.kind, 'interior')
    assert.equal(place.dark, 0)
    assert.equal(place.heroLight, false)
    assert.equal(place.scale, 0, 'a light keeps its daylight share, as underground')
  })
  it('indoors a wall is tall, a thing that blocks but is seen over is low, a floor is open', () => {
    const floors = [['a house', generateInterior(specFor({ seed: 1 })).map],
      ...buildBuilding('church', { seed: 1, strict: false }).floors.map(f => [`the church's ${f.id}`, f.map])]
    for (const [name, map] of floors) {
      const s = solidOf(map, 'interior')
      const n = { walls: 0, things: 0, floor: 0, wrong: 0 }
      for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
        const c = map[y][x], g = s.g[y * s.w + x]
        if (c.tile !== TILE.WALL) { n.floor++; if (g !== 0) n.wrong++ } else if (c.losClear) { n.things++; if (g !== 2) n.wrong++ } else { n.walls++; if (g !== 1) n.wrong++ }
      }
      assert.ok(n.walls > 0 && n.things > 0 && n.floor > 0, `${name}: ${JSON.stringify(n)}`)
      assert.equal(n.wrong, 0, `${name}: ${JSON.stringify(n)}`)
    }
  })
})

describe('light: the watchdog', () => {
  it('the watchdog trips after two slow seconds and clears after ten quick ones', () => {
    const w = makeWatchdog()
    let m; for (let i = 0; i < 119; i++) m = w.note(5, 1 / 60); assert.equal(m, 'full')
    for (let i = 0; i < 10; i++) m = w.note(5, 1 / 60); assert.equal(m, 'plain')
    for (let i = 0; i < 590; i++) m = w.note(1, 1 / 60); assert.equal(m, 'plain')
    for (let i = 0; i < 20; i++) m = w.note(1, 1 / 60); assert.equal(m, 'full')
  })
  it('one slow frame does not trip it', () => {
    const w = makeWatchdog()
    const says = []
    for (let i = 0; i < 300; i++) says.push(w.note(1, 1 / 60))
    says.push(w.note(40, 1 / 60))
    for (let i = 0; i < 300; i++) says.push(w.note(1, 1 / 60))
    assert.ok(says.every(m => m === 'full'), `${says.filter(m => m !== 'full').length} frames said plain`)
  })
  it('while plain, one slow frame among quick ones does not start the ten seconds again', () => {
    const w = makeWatchdog()
    for (let i = 0; i < 130; i++) w.note(5, 1 / 60)
    assert.equal(w.note(5, 1 / 60), 'plain')
    let m
    for (let i = 0; i < 300; i++) m = w.note(1, 1 / 60)
    m = w.note(20, 1 / 60)                       // the mean of the quiet stretch stays under 2 ms
    for (let i = 0; i < 280; i++) m = w.note(1, 1 / 60); assert.equal(m, 'plain', '9.7 s in')
    for (let i = 0; i < 30; i++) m = w.note(1, 1 / 60); assert.equal(m, 'full', '10.2 s in')
  })

  // A watchdog run at 60 frames a second for `secs` seconds; msOf(mode, t) is
  // how long the pass took in the mode it was told. Counts the frames run in
  // full and notes when it went plain (trips) and full again (clears).
  function drive(w, secs, msOf, s = { mode: 'full', t: 0, full: 0, frames: 0, trips: [], clears: [] }) {
    for (let i = Math.round(secs * 60); i > 0; i--) {
      if (s.mode === 'full') s.full++
      s.frames++
      const said = w.note(msOf(s.mode, s.t), 1 / 60)
      s.t += 1 / 60
      if (said !== s.mode) (said === 'plain' ? s.trips : s.clears).push(s.t)
      s.mode = said
    }
    return s
  }
  const tooSlow = mode => (mode === 'full' ? 6 : 1)   // the full pass 6 ms, the plain 1 ms

  it('on a machine too slow for the full pass it holds plain twice as long each time, up to 320 s', () => {
    const s = drive(makeWatchdog(), 20 * 60, tooSlow)
    assert.ok(s.full / s.frames < 0.02, `${(100 * s.full / s.frames).toFixed(1)} % of frames in the slow pass`)
    const gaps = s.trips.slice(1).map((t, i) => t - s.trips[i])
    for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] >= gaps[i - 1] - 1e-6, `gaps ${gaps.map(g => g.toFixed(1)).join(', ')}`)
    assert.ok(gaps.at(-1) >= 320 && gaps.at(-1) < 325, `the last gap is ${gaps.at(-1).toFixed(1)} s`)
  })

  it('a machine that recovers is full again for good, and after a calm minute a new slow spell is held ten seconds', () => {
    const w = makeWatchdog()
    const s = drive(w, 30, tooSlow)
    drive(w, 270, () => 1, s)
    assert.equal(s.mode, 'full', '300 s in')
    assert.ok(s.clears.at(-1) < 60, `full again at ${s.clears.at(-1).toFixed(1)} s`)
    assert.ok(s.trips.every(t => t < 30), 'no trip once it recovered')
    drive(w, 30, tooSlow, s)
    const trip = s.trips.find(t => t > 300), clear = s.clears.find(t => t > trip)
    assert.ok(trip < 305 && clear !== undefined, `tripped at ${trip}, cleared at ${clear}`)
    assert.ok(clear - trip > 9.9 && clear - trip < 10.5, `held plain ${(clear - trip).toFixed(1)} s`)
  })

  it('a single 400 ms pass among quick ones does not trip it', () => {
    const w = makeWatchdog()
    const says = []
    for (let i = 0; i < 300; i++) says.push(w.note(1, 1 / 60))
    says.push(w.note(400, 1 / 60))
    for (let i = 0; i < 300; i++) says.push(w.note(1, 1 / 60))
    assert.ok(says.every(m => m === 'full'), `${says.filter(m => m !== 'full').length} frames said plain`)
  })
})

// ---- what belongs to a dark dungeon: torches on its walls, a glow at its stairs ----

describe('light: a dark dungeon’s own lights', () => {
  // a corridor down row 4 of a 120 × 9 map, every cell seen, dressed by hand as dungeon/dress.js would:
  // torches hung on row 3 (the corridor's north faces), a candle and a crystal lying on it, a crystal
  // hung, and a web that gives no light
  const TORCHES = [[6, 3], [20, 3], [40, 3], [60, 3], [90, 3]]
  const corridor = () => {
    const map = Array.from({ length: 9 }, (_, y) => Array.from({ length: 120 }, (_, x) =>
      ({ tile: y === 4 && x > 0 && x < 119 ? TILE.FLOOR : TILE.WALL, explored: true, visible: true })))
    for (const [x, y] of TORCHES) map[y][x].overlay = 'in_torch'
    map[4][30].overlay = 'in_candle'; map[4][70].overlay = 'dg_cave_crystal_1'; map[3][80].overlay = 'dg_cave_crystal_0'
    map[3][100].overlay = 'in_web_wall'
    return map
  }
  const at = (level, map, o = {}) => stateWith({ level, map, ...o })
  const placeLit = (s, opts) => lightsOf(s, { ...placeOf(s), heroLight: false }, 0.7, opts)
  const torchLights = ls => ls.filter(l => l.id?.startsWith('t'))
  const fixtureLights = ls => ls.filter(l => l.id?.startsWith('t') || l.id?.startsWith('f') || l.id?.startsWith('k'))

  it('a torch the dressing hung is a fixed light known by its cell, warm, just south of its face', () => {
    const map = corridor(), s = at(2, map)
    const ls = torchLights(placeLit(s))
    assert.deepEqual(ls.map(l => l.id), TORCHES.map(([x, y]) => `t${x},${y}`))
    for (const [i, [x, y]] of TORCHES.entries()) {
      const l = ls[i]
      assert.equal(l.still, true); assert.equal(l.fixed, true); assert.equal(l.core, false); assert.equal(l.carrier, null)
      assert.deepEqual(l.rgb, [255, 170, 90])
      assert.equal(l.r, 3.4 * 32)
      assert.equal(l.x, (x + 0.5) * 32)
      assert.equal(l.y, (y + 1) * 32 + 3, 'three px into the floor below its face')
      assert.equal(l.a, 0.7, 'its full strength, steady')
    }
  })

  it('a candle and a crystal lying give light at their cell’s middle, a crystal hung below its face; a web none', () => {
    const ls = fixtureLights(placeLit(at(2, corridor())))
    const by = id => ls.find(l => l.id === id)
    const candle = by('f30,4'), lying = by('f70,4'), hung = by('f80,3')
    assert.deepEqual([candle.x, candle.y, candle.r, candle.a, candle.fixed], [30.5 * 32, 4.5 * 32, 1.8 * 32, 0.45, true])
    assert.deepEqual(candle.rgb, [255, 190, 110])
    assert.deepEqual([lying.x, lying.y, lying.r, lying.a, lying.fixed], [70.5 * 32, 4.5 * 32, 2.0 * 32, 0.4, true])
    assert.deepEqual(lying.rgb, [110, 215, 255])
    assert.deepEqual([hung.x, hung.y], [80.5 * 32, 4 * 32 + 3])
    assert.equal(ls.length, TORCHES.length + 3, 'nothing for the web')
  })

  it('its light is fixed: the same strength, place and id at every instant (only the flame’s picture flickers)', () => {
    // (a fixed light is baked once by the render pass: render/light.js)
    const s = at(2, corridor())
    const frames = [0, 0.05, 0.1, 0.15, 1.3].map(t => fixtureLights(lightsOf(s, { ...placeOf(s), heroLight: false }, t)))
    for (const f of frames) for (const [i, l] of f.entries()) {
      for (const k of ['id', 'x', 'y', 'r', 'a']) assert.equal(l[k], frames[0][i][k], `${k} at frame ${i}`)
      assert.equal(l.fixed, true)
    }
  })

  it('only in a dark dungeon: none on level 0, 6, out of doors, indoors, on the bench', () => {
    for (const level of [0, 6, 20, INTERIOR_DEPTH]) assert.equal(fixtureLights(placeLit(at(level, corridor()))).length, 0, `level ${level}`)
    const bench = at(2, corridor())
    assert.equal(fixtureLights(lightsOf(bench, placeOf(bench, { bench: true }), 0)).length, 0, 'the bench')
    assert.ok(torchLights(placeLit(at(3, corridor(), { cave: { label: 'cave' } }))).length > 0, 'a Wilds cave, a dungeon at its depth, has them')
  })

  it('a hung thing gives light once its face and the floor it faces are explored, a lying one once its cell is; the look draws exactly those', () => {
    const map = corridor(), s = at(2, map)
    map[3][6].explored = false                 // the first torch's face unseen
    map[4][20].explored = false                // the floor the second faces unseen (its face seen from behind)
    map[4][30].explored = false                // the candle's cell unseen
    const ids = fixtureLights(placeLit(s)).map(l => l.id)
    assert.ok(!ids.includes('t6,3') && !ids.includes('t20,3') && !ids.includes('f30,4'))
    assert.ok(ids.includes('t40,3') && ids.includes('f70,4') && ids.includes('f80,3'))
    const look = lightLook(s, { t: 0.7 })
    assert.deepEqual(look.fixtures.map(f => `${f.name} ${f.x},${f.y}`), ['in_torch 40,3', 'in_torch 60,3', 'dg_cave_crystal_0 80,3', 'in_torch 90,3', 'dg_cave_crystal_1 70,4'])
    assert.ok(look.fixtures[0] === lightGiversOf(map).find(f => f.x === 40), 'the fixture itself, with its name, cell and phase')
    assert.equal(look.t, 0.7, 'and the clock it was lit at')
  })

  it('a level with no torch hung on it has no torch light', () => {
    const map = corridor()
    for (const [x, y] of TORCHES) delete map[y][x].overlay
    assert.equal(torchLights(placeLit(at(2, map))).length, 0)
  })

  it('a torch taken down, marked dirty, gives no more light', () => {
    const map = corridor(), s = at(2, map)
    assert.ok(torchLights(placeLit(s)).some(l => l.id === 't6,3'))
    delete map[3][6].overlay
    markTileDirty(map, 6, 3)
    assert.ok(!torchLights(placeLit(s)).some(l => l.id === 't6,3'))
  })

  it('a glow crystal of the cavern (a thing, not dressing) gives a lying crystal’s light until it is broken', () => {
    const map = corridor(), crystal = { type: 'crystal', x: 50, y: 4 }
    const s = at(5, map, { entities: [crystal] })
    const l = fixtureLights(placeLit(s)).find(l => l.id === 'k50,4')
    assert.ok(l, 'lit')
    assert.deepEqual([l.x, l.y, l.r, l.a, l.fixed], [50.5 * 32, 4.5 * 32, 2.0 * 32, 0.4, true])
    assert.deepEqual(l.rgb, [110, 215, 255])
    assert.ok(lightLook(s).fixtures.some(f => f.x === 50 && f.y === 4 && f.name === 'dg_cave_crystal_0'), 'and drawn')
    map[4][50].explored = false
    assert.ok(!fixtureLights(placeLit(s)).some(l => l.id === 'k50,4'), 'not before it is seen')
    map[4][50].explored = true
    crystal.broken = true
    assert.ok(!fixtureLights(placeLit(s)).some(l => l.id === 'k50,4'), 'none once broken')
  })

  it('the lab can switch the place’s lights off for a measure (in the game they are always on)', () => {
    const s = at(2, corridor())
    assert.equal(fixtureLights(placeLit(s, { placeLights: false })).length, 0)
    const look = lightLook(s, { placeLights: false })
    assert.equal(look.fixtures.length, 0)
    assert.equal(look.dark, 0.7)
  })

  it('a run of stair cells glows once, cool, at the middle of its explored cells, once one is explored', () => {
    const map = corridor(), s = at(2, map)
    for (const x of [10, 11, 12, 20]) { map[4][x].tile = TILE.STAIR; map[4][x].explored = false }
    const stairs = ls => ls.filter(l => l.id?.startsWith('s'))
    assert.equal(stairs(placeLit(s)).length, 0, 'none explored, none lit')
    map[4][12].explored = true
    const [l, ...more] = stairs(placeLit(s))
    assert.equal(more.length, 0, 'one for the run')
    assert.equal(l.id, 's10,4', 'known by the run’s first cell'); assert.equal(l.still, true); assert.equal(l.fixed, true)
    assert.deepEqual(l.rgb, [150, 190, 255]); assert.equal(l.r, 2.4 * 32); assert.equal(l.a, 0.35)
    assert.equal(l.x, 12.5 * 32, 'on its one explored cell'); assert.equal(l.y, 4.5 * 32)
    map[4][10].explored = true; map[4][11].explored = true
    const [all] = stairs(placeLit(s))
    assert.equal(all.id, 's10,4'); assert.equal(all.x, 11.5 * 32, 'in the middle of the three')
    map[4][20].explored = true
    assert.deepEqual(stairs(placeLit(s)).map(l => l.id), ['s10,4', 's20,4'], 'a stair cell not touching the run is a run of its own')
    assert.equal(stairs(placeLit(at(20, map))).length, 0, 'none out of doors')
    assert.equal(stairs(placeLit(s, { placeLights: false })).length, 0, 'none with the lab\'s switch off')
  })

  it('a run’s glow sits on a cell of the run, the one nearest the middle of its explored cells', () => {
    // an L: down column 5 from row 1, then along row 3 to column 8; its middle (6, 2.5) is no stair
    const map = Array.from({ length: 6 }, () => Array.from({ length: 12 }, () => ({ tile: TILE.FLOOR, explored: true, visible: true })))
    for (const [x, y] of [[5, 1], [5, 2], [5, 3], [6, 3], [7, 3], [8, 3]]) map[y][x].tile = TILE.STAIR
    const [l, ...more] = lightsOf(at(2, map), { ...placeOf(at(2, map)), heroLight: false }, 0).filter(l => l.id?.startsWith('s'))
    assert.equal(more.length, 0)
    assert.equal(l.id, 's5,1')
    assert.deepEqual([l.x, l.y], [6.5 * 32, 3.5 * 32])
  })
})

// ---- what blocks light in a dressed dungeon (dungeon/dress.js) ----

describe('light: what blocks it in a dressed dungeon', () => {
  it('on a dressed level of each kind: faces, tops, pillars and the backs walked behind are tall; floors and what lies on them open', () => {
    for (const [depth, seed] of [[1, 11], [2, 23], [3, 5], [4, 8], [5, 3]]) {
      const { map } = dressedLevel(depth, seed)
      const n = { wall: 0, column: 0, over: 0, litter: 0 }
      for (const row of map) for (const c of row) {
        const k = cellClass(c, 'dungeon')
        if (c.tile === TILE.WALL) { assert.equal(k, 1, `a ${c.skin} wall`); n.wall++ }
        else if (c.tile === TILE.COLUMN) { assert.equal(k, 1, `a pillar ${c.overlay}`); n.column++ }
        else if (c.over) { assert.equal(k, 1, 'the back of a wall: floor to walk on, a wall top to look at'); n.over++ }
        else { assert.equal(k, 0, `${c.tile} under ${c.overlay}`); if (c.overlay) n.litter++ }
      }
      assert.ok(n.wall > 0 && n.over > 0 && n.litter > 0, `depth ${depth}: ${JSON.stringify(n)}`)
    }
  })

  it('things that lie flat or hang overhead throw no shadow (plates, loose roof, bones, a crystal); a tomb throws one as a chest does', () => {
    const map = room(12, 12, [])
    const things = ['spikes', 'rockfall', 'bones', 'crystal', 'tomb', 'chest'].map((type, i) => ({ type, x: 2 + i, y: 3, px: (2.5 + i) * 32, py: 3.5 * 32 }))
    const st = { map, entities: things, player: { x: 5, y: 8, px: 5.5 * 32, py: 8.5 * 32 } }
    const bodies = bodiesOf(st, solidOf(map, 'dungeon'), { camX: 0, camY: 0, W: 384, H: 384 })
    const of = type => bodies.find(b => b.e?.type === type)
    for (const type of ['spikes', 'rockfall', 'bones', 'crystal']) assert.ok(!of(type), type)
    assert.ok(of('tomb') && of('tomb').rad === of('chest').rad)
  })
})
