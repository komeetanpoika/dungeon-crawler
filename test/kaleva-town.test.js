// The people of the city on the Kalevanlinna map (renderer/pocket/kaleva-town.js): the Wilds' own town, on a fixed map
// and by the mouths of its three regions. On the real land, by the game's own code (helpers/life.js).
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { NEAR, GONE, townDay } from '../renderer/pocket/kaleva-town.js'
import { REGIONS, CITY_AT, worldOf } from '../renderer/pocket/kaleva.js'
import { PLAN } from '../renderer/wilds/city/plan.js'
import { cityViolence } from '../renderer/wilds/city/law.js'
import { TILE } from '../renderer/systems/entities.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'

const S = 32, NOON = 0.5 * DAY_LENGTH, NIGHT = 0.9 * DAY_LENGTH
before(ready)

const city = (x, y) => [CITY_AT.x + x, CITY_AT.y + y]
const bodies = list => list.filter(e => e.cityKey !== undefined)
const everyone = w => bodies(w.everything())
// Each of the town is in the records once, and has at most one body, which stands where the records say and on the map
// the party is on; and nobody has been taken for struck down.
function sound(w, when) {
  const run = w.state.cityRun, all = [...run.people.values(), ...run.animals.values()]
  assert.equal(run.people.size, 140, when)
  assert.deepEqual(all.filter(p => p.out || p.gone).map(p => p.id), [], `${when}: struck down`)
  const here = bodies(w.state.entities), { ox, oy } = w.pocket.town.ground
  assert.equal(everyone(w).length, here.length, `${when}: somebody stands on a map the party is not on`)
  assert.equal(new Set(here.map(e => e.cityKey)).size, here.length, `${when}: somebody is there twice`)
  assert.equal(all.filter(p => p.mode === 'near').length, here.length, `${when}: as many bodies as are near`)
  for (const e of here) {
    const p = run.people.get(e.cityKey) ?? run.animals.get(e.cityKey)
    assert.ok(p.entity === e, `${when}: ${e.cityKey} has another body`)
    // (of a region's map only what is the outside's too: the rest lies elsewhere)
    assert.ok(w.pocket.where === 'outside' || w.pocket.regions[w.pocket.where].shared.has(w.state.map[e.y][e.x]), `${when}: ${e.cityKey} stands on the region's own ground`)
    assert.ok(Math.hypot(e.px / S - 0.5 + ox - p.X, e.py / S - 0.5 + oy - p.Y) < 1, `${when}: ${e.cityKey} is not where the records have him`)
  }
}
const mouth = (w, region, d) => { const T = w.pocket.regions[region].topology; return T.cell((T.mouth.a0 + T.mouth.a1) >> 1, d) }

test('at noon the square is full, and everybody of the 140 is somewhere once', () => {
  const w = lived({ town: true, clock: NOON })
  sound(w, 'at the start')
  assert.ok(everyone(w).length >= 25, `${everyone(w).length} in sight of the fountain`)
  w.run(3)
  sound(w, 'three seconds later')
  assert.ok(w.state.houseDoors.length > 200)
})

test('with the town off there is nobody, and no door to go in by', () => {
  const w = lived({ clock: NOON }).run(1)
  assert.deepEqual([w.pocket.town, w.state.cityRun, everyone(w).length, w.state.houseDoors.length], [null, undefined, 0, 0])
})

test('over each mouth and back: nobody is there twice, struck down, or left on a map', () => {
  for (const clock of [NOON, NIGHT]) for (const region of REGIONS) {
    // (on a big screen, so that the town reaches past what the two maps share)
    const w = lived({ town: true, clock, half: { w: 40, h: 23 } }), run = w.state.cityRun, when = `${region}, ${clock === NOON ? 'noon' : 'night'}`
    w.walkIn(region)
    sound(w, `${when}, in`)
    assert.ok(w.state.cityRun === run, `${when}: made anew at the line`)
    w.run(1); sound(w, `${when}, in it`)
    w.walkOut(); sound(w, `${when}, out`)
    for (let n = 0; n < 4; n++) { w.walkIn(region); w.walkOut() }
    sound(w, `${when}, to and fro`)
    assert.ok(w.state.cityRun === run)
  }
})

// all of a region's own ground, as text
const ground = (w, region) => { const { map, shared } = w.pocket.regions[region]; return map.map(row => row.filter(c => !shared.has(c)).map(c => `${c.tile} ${c.skin} ${c.overlay}`).join()).join('\n') }
test('the town changes nothing of a region\'s own ground: no lamp, no washing, no castle gate is laid on it', () => {
  for (const region of REGIONS) {
    const w = lived({ town: true, clock: NOON }), was = ground(w, region)
    w.walkIn(region).run(1); assert.ok(ground(w, region) === was, `${region}, by day`)
    w.save.clock = NIGHT; w.run(1)
    w.walkOut().run(1).walkIn(region).run(1)
    assert.ok(ground(w, region) === was, `${region}, by night`)
  }
})

test('the castle\'s gate comes down at night and goes up at dawn, and the ways of the map are known all the while', () => {
  const w = lived({ town: true, clock: 0.7 * DAY_LENGTH }), { map } = w.pocket.outside, [x, y] = city(PLAN.places.castleGate.x, PLAN.places.castleGate.y)
  w.run(0.5)
  const nav = map._nav, open = () => [map[y][x].tile === TILE.FLOOR, map._nav.walk[y * nav.w + x] === 1]
  assert.deepEqual(open(), [true, true])
  w.save.clock = NIGHT; w.frame()
  assert.deepEqual(open(), [false, false], 'at night')
  assert.ok(map._nav === nav, 'the path grid of the whole map was made anew in that frame')
  w.run(3)
  assert.deepEqual(open(), [false, false])
  w.save.clock = 0.3 * DAY_LENGTH; w.frame()
  assert.deepEqual(open(), [true, true], 'by day')
})

test('far into a region there is no town, and on the way home it is there before its edge can be seen', () => {
  for (const region of REGIONS) {
    const w = lived({ town: true, clock: NOON }).walkIn(region), T = w.pocket.regions[region].topology
    const off = d => { const c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, d), o = T.toOutside(c.x, c.y), p = worldOf(o.X, o.Y); return Math.max(-p.X, 160 - p.Y, p.Y - 319) }
    const at = tiles => { for (let d = 0; ; d++) if (off(d) >= tiles) return mouth(w, region, d) }
    let c = at(GONE); w.put(c.x, c.y).frame()
    assert.ok(w.state.cityRun, `${region}: gone too early`)
    c = at(GONE + 1); w.put(c.x, c.y).frame()
    assert.deepEqual([w.state.cityRun, everyone(w).length, w.state.mercy], [undefined, 0, undefined], region)
    c = at(NEAR + 1); w.put(c.x, c.y).frame()
    assert.equal(w.state.cityRun, undefined, `${region}: back too early`)
    // (home at a run, 12 tiles a second at the most)
    for (let d = NEAR; d >= 50; d -= 0.4) { c = at(Math.round(d)); w.put(c.x, c.y).frame() }
    assert.equal([...w.state.cityRun.people.values()].filter(p => p.pending).length, 0, `${region}: somebody has no place yet`)
    sound(w, `${region}, home again`)
  }
})

test('a wanted party that runs into a region is wanted still at the gate, and forgotten when it stays away', () => {
  const wanted = () => {
    const w = lived({ town: true, clock: NOON }).put(...city(80, 24)).frame()
    const e = bodies(w.state.entities).find(p => w.state.map[p.y][p.x].ward && w.state.cityRun.people.has(p.cityKey))
    cityViolence(w.state, w.pocket.town, e, { killed: true })
    assert.equal(w.state.cityRun.crime.level, 'wanted')
    return w.run(1)
  }
  let w = wanted()
  assert.ok([...w.state.cityRun.people.values()].some(p => p.hunt), 'nobody is after it')
  w.walkIn('mountain').run(5); sound2(w)
  w.walkOut().frame()
  assert.equal(w.state.cityRun.crime.level, 'wanted')
  w = wanted().walkIn('mountain')
  const c = mouth(w, 'mountain', 100)
  w.put(c.x, c.y).run(10)
  assert.equal(w.state.cityRun, undefined)
  w.walkOut().run(1)
  assert.equal(w.state.cityRun.crime.level, 'wanted', 'ten seconds away')
  w.put(...[c.x, c.y]).frame()
  w = wanted().walkIn('mountain'); w.put(c.x, c.y).run(130)
  w.walkOut().run(1)
  assert.equal(w.state.cityRun.crime.level, 'calm', 'two minutes away')
})
// (one is struck down here: that one alone)
function sound2(w) {
  const run = w.state.cityRun, here = bodies(w.state.entities)
  assert.equal(new Set(here.map(e => e.cityKey)).size, here.length)
  assert.equal(everyone(w).length, here.length)
}

test('the town\'s day turns at midnight, and not at dawn', () => {
  assert.deepEqual([townDay(0, 108), townDay(0, 359), townDay(0, 0), townDay(0, 71), townDay(1, 72), townDay(1, 359), townDay(1, 5)], [0, 0, 1, 1, 1, 1, 2])
  const w = lived({ town: true, clock: DAY_LENGTH - 1 }), { town } = w.pocket, days = []
  w.run(75, () => { if (days.at(-1) !== town.day) days.push(town.day); assert.equal(w.state.cityRun.day, town.day) })
  assert.deepEqual(days, [0, 1])
  assert.equal(w.save.life.day, 1)
  sound(w, 'past midnight and dawn')
})

test('doors and signs are the outside\'s, each at its own tile again after a region', () => {
  const w = lived({ town: true, clock: NOON }), tiles = () => w.pocket.outside.doors.map(d => `${d.label} ${d.x},${d.y}`).join(), was = tiles()
  for (const { x, y } of w.pocket.outside.doors) assert.equal(w.pocket.outside.map[y][x].tile, TILE.FLOOR, `the door at ${x},${y}`)
  for (const region of REGIONS) {
    w.walkIn(region)
    assert.deepEqual([w.state.houseDoors.length, w.state.signs.length], [0, 0], region)
    w.walkOut()
    assert.ok(w.state.houseDoors === w.pocket.outside.doors && tiles() === was, region)
  }
})

test('the watch at the gate takes on what follows the party there, and it does not come in', () => {
  const w = lived({ town: true, clock: NOON }), [x, y] = city(80, 24)
  w.put(x, y).frame()
  const wolf = w.at('mountain/wolves/wolf-1') ?? w.everything().find(e => e.lifeKey?.startsWith('mountain/wolves/'))
  const name = wolf.lifeKey, full = wolf.hp, list = w.pocket.kept.mountain
  list.splice(list.indexOf(wolf), 1)
  Object.assign(wolf, { x, y: y - 8, px: x * S + 16, py: (y - 8) * S + 16, ground: undefined })
  w.state.entities.push(wolf)
  let least = full, inside = false
  w.run(25, () => { const e = w.state.entities.find(o => o.lifeKey === name); if (!e) { least = 0; return } least = Math.min(least, e.hp); inside ||= !!w.state.map[e.y][e.x].ward })
  assert.ok(least < full, 'nobody struck it')
  assert.equal(inside, false, 'it came in')
})
