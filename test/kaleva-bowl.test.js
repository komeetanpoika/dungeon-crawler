// The copper bowl of the Kalevanlinna map as it is played
// (renderer/pocket/kaleva-bowl.js): dark at noon, three fires that light beside
// him, and the lights the night is told of. Drawn: test/lock.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tickBowl } from '../renderer/pocket/kaleva-bowl.js'
import { tickCampfires, makeCampfire, CAMPFIRE_DURATION } from '../renderer/systems/campfire.js'
import { lightSources, weatherLook } from '../renderer/systems/weather.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'

// a wide plain with the bowl's points in its middle, all of it seen
const X = 100, Y = 100
const PLACE = { x: X, y: Y, points: [{ label: 'vault', x: X, y: Y }, { label: 'den', x: X, y: Y - 2 }, ...[[0, -5], [-5, 3], [5, 3]].map(([dx, dy], i) => ({ label: `brazier ${i + 1}`, x: X + dx, y: Y + dy }))] }
const start = (x = X, y = Y) => ({
  map: Array.from({ length: 200 }, () => Array.from({ length: 200 }, () => ({ tile: 1, explored: true, visible: false }))),
  player: { x, y, px: x * 32 + 16, py: y * 32 + 16, hp: 5 }, entities: [], sfx: makeSfx(false), weather: { dayCycle: true, t: 0, lightningT: 0 },
})
const FRAME = 1 / 64
// so many seconds of the game's frames: the bowl, then the fires age
function run(state, seconds, place = PLACE) {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { tickBowl(state, place, FRAME); state.entities = tickCampfires(state.entities, FRAME).entities }
}
const put = (state, x, y) => { state.player.x = x; state.player.y = y }
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)
const fires = state => state.entities.filter(e => e.type === 'campfire')
// all three lit, and he in their midst
function allLit() {
  const state = start()
  for (const p of PLACE.points.slice(2)) { put(state, p.x, p.y + 1); run(state, 0.1) }
  put(state, X, Y)
  return state
}

test('dark at the Wilds\' distances, two seconds from none to full', () => {
  const far = start(X - 60); run(far, 3)
  assert.equal(far.gloom, 0)
  assert.equal(far.lock, null)
  const between = start(X - 43); run(between, 3)
  near(between.gloom, 0.5, 1e-9)
  const by = start(X - 30); run(by, 0.5)
  near(by.gloom, 0.25)
  run(by, 1.5)
  assert.equal(by.gloom, 1)
  assert.deepEqual([by.lock.x, by.lock.y], [X, Y])
  // and so it is night there at noon, by the night's own colour
  const look = weatherLook(by, { clock: DAY_LENGTH / 2 })
  assert.deepEqual([look.dark, look.ambient], [0.85, [40, 60, 120]])
})

test('a fire lights beside its stand, burns a minute, once', () => {
  for (const p of PLACE.points.slice(2)) for (const [dx, dy] of [[0, 1], [1, 0], [-1, -1], [1, 1]]) {
    const state = start(p.x + 2 * dx, p.y + 2 * dy)
    run(state, 1)
    assert.equal(fires(state).length, 0, `${p.label}: two tiles off`)
    put(state, p.x + dx, p.y + dy); run(state, 1)
    assert.deepEqual(fires(state).map(({ x, y, brazier, stand }) => ({ x, y, brazier, stand })), [{ x: p.x, y: p.y, brazier: true, stand: 'lock' }], `${p.label}: ${dx},${dy}`)
  }
  const state = start(X, Y - 4), n = PLACE.points[2]
  run(state, 1)
  const [fire] = fires(state)
  assert.deepEqual(state.sfx.cues, [{ name: 'campfire-light', px: n.x * 32 + 16, py: n.y * 32 + 16 }], 'heard once, from there')
  put(state, X + 10, Y); run(state, CAMPFIRE_DURATION - 1.5)
  assert.ok(fires(state)[0] === fire, 'the same fire, still burning')
  run(state, 1)
  assert.equal(fires(state).length, 0, 'burnt a minute')
  run(state, 0.1)
  assert.equal(state.lock.fires[0].a, 0)
  put(state, n.x + 1, n.y); run(state, 1)
  assert.equal(fires(state).length, 1, 'lit again')
})

test('a fire takes hold within half a second and dies down with the campfire\'s', () => {
  const state = start(X, Y - 4), a = () => state.lock.fires[0].a
  tickBowl(state, PLACE, FRAME); assert.ok(a() < 0.1)
  run(state, 0.25); near(a(), 0.5, 0.06)
  run(state, 0.5); assert.equal(a(), 1)
  put(state, X, Y); run(state, 54.2); near(a(), 0.65, 0.02)
})

test('with all three burning the eagle is lit, by the weakest', () => {
  const state = allLit(), eagleLit = () => state.lock.lights.filter(l => l.py === (Y - 11) * 32)
  run(state, 1)
  assert.deepEqual(state.lock.fires.map(f => f.a), [1, 1, 1])
  assert.equal(state.lock.eagle, 1)
  assert.deepEqual(eagleLit(), [{ px: X * 32 + 16, py: (Y - 11) * 32, r: 8.5, strength: 0.62, glow: 0 }])
  fires(state)[1].t = CAMPFIRE_DURATION - 1e-6
  tickBowl(state, PLACE, 0)
  near(state.lock.eagle, 0.3, 1e-3)
  near(eagleLit()[0].strength, 0.62 * 0.3, 1e-3)
  state.entities.splice(1, 1)
  tickBowl(state, PLACE, 0)
  assert.equal(state.lock.eagle, 0)
  assert.deepEqual(eagleLit(), [])
})

test('its lights: the door\'s own, one over every fire, each from the middle of its tile', () => {
  const state = allLit()
  run(state, 1)
  const [door, ...rest] = lightSources(state)
  assert.deepEqual(door, { px: X * 32 + 16, py: Y * 32 + 16, r: 7.4, strength: 0.92, glow: 0, shine: 'lock', own: true })
  assert.deepEqual(rest.slice(0, 3), PLACE.points.slice(2).map(p => ({ px: p.x * 32 + 16, py: p.y * 32 + 16 - 30, r: 7.6, strength: 1, glow: 0 })))
  assert.equal(rest.length, 4, 'and the eagle\'s: none twice, as a campfire\'s too')
  // a fire he builds himself is a campfire like any
  state.entities.push(makeCampfire(X + 3, Y))
  assert.deepEqual(lightSources(state)[0], { px: (X + 3) * 32 + 16, py: Y * 32 + 16, r: 4.5, strength: 1, grey: false })
})

test('he leaves, and the dark goes', () => {
  const state = allLit(); run(state, 2)
  assert.equal(state.gloom, 1)
  tickBowl(state, null, FRAME)   // (on another map its places mean others')
  assert.equal(state.lock, null)
  run(state, 1, null); near(state.gloom, 0.5)
  run(state, 1, null); near(state.gloom, 0, 1e-9)
  // walked off, by the distance; and a run begun anew has neither
  const by = start(); run(by, 2); put(by, X - 60, Y); run(by, 2.1)
  assert.equal(by.gloom, 0)
  assert.equal(by.lock, null)
})

test('the dark lifted (its lion is dead): it goes in two seconds, and all else is as it was', () => {
  const lifted = { ...PLACE, beaten: true }, state = allLit(), noon = { clock: DAY_LENGTH / 2 }
  run(state, 2)
  assert.equal(state.gloom, 1)
  run(state, 1, lifted); near(state.gloom, 0.5)
  run(state, 1.1, lifted)
  assert.deepEqual([state.gloom, weatherLook(state, noon).dark], [0, 0])
  // the three fires burn on, and tell the night of their light and the door's
  assert.deepEqual([state.lock.fires.map(f => f.a), lightSources(state).length], [[1, 1, 1], 5])
  // whoever comes later finds no dark, and lights them as ever
  const later = start(X, Y - 4); run(later, 1, lifted)
  assert.deepEqual([later.gloom, later.lock.fires.map(f => f.a)], [0, [1, 0, 0]])
  put(later, X - 60, Y); run(later, FRAME, lifted)
  assert.equal(later.lock, null)
})

test('what he has not seen does not shine', () => {
  const state = allLit(); run(state, 1)
  const lights = () => { tickBowl(state, PLACE, 0); return lightSources(state).length }
  assert.equal(lights(), 5)
  state.map[Y][X].explored = false; assert.equal(lights(), 4, 'the door')
  assert.ok(!state.lock.lights.some(l => l.shine))
  state.map[Y - 5][X].explored = false; assert.equal(lights(), 3, 'a stand')
  state.map[Y - 11][X].explored = false; assert.equal(lights(), 2, 'the eagle')
  assert.deepEqual(state.lock.fires.map(f => f.seen), [false, true, true])
})
