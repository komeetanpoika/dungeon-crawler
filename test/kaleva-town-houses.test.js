// The houses, the church and the keep of the city on the Kalevanlinna map, its law, and a game saved, gone on with or
// lost under a roof (renderer/pocket/kaleva-indoors.js, and what game.js does). By the game's own code (helpers/life.js).
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { lived, ready } from './helpers/life.js'
import { readLife } from '../renderer/pocket/life-save.js'
import { CITY_AT } from '../renderer/pocket/kaleva.js'
import { doorAt } from '../renderer/systems/houses.js'
import { TILE } from '../renderer/systems/entities.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'
import { CRIME, CRIME_LINES, ARREST_FADE } from '../renderer/wilds/city/crime.js'
import { stocksWorld } from '../renderer/wilds/city/law.js'
import { crierNews } from '../renderer/wilds/city/crier.js'
import { buildNavGrid, findPath } from '../renderer/systems/nav.js'
import { COACH_LINE } from '../renderer/data/kaleva-town.js'

const NOON = 0.5 * DAY_LENGTH, EVENING = 0.76 * DAY_LENGTH
before(ready)
const town = (more = {}) => lived({ town: true, clock: NOON, ...more })
const doorOf = (w, kind) => w.pocket.outside.doors.find(d => d.kind === kind)
const at = w => [w.lead.x, w.lead.y]
const bodies = w => w.state.entities.filter(e => e.cityKey !== undefined)
const near = (w, e) => w.put(e.x, e.y + 1)
const speech = w => [w.state.feedback.bubble?.text, ...w.state.feedback.floats.map(f => f.text)].filter(Boolean)

test('every open door of the city leads somewhere, and out again', () => {
  const w = town(), { doors } = w.pocket.outside
  let open = 0
  for (const d of doors) {
    w.enter(d)
    assert.ok(w.state.cave, `${d.kind} ${d.label} is shut at noon`)
    assert.equal(w.state.cave.label, d.label)
    open++
    w.leave()
    assert.ok(!w.state.cave, `${d.label}: no way out`)
    assert.deepEqual(at(w), [d.x, d.y])
    w.frame()
    assert.ok(!w.state.cave, `${d.label}: in again without a step`)
  }
  assert.equal(open, doors.length)
  assert.deepEqual(Object.keys(w.state.caveInstances), [], 'nothing of a house is kept')
  assert.ok(w.state.signs === w.pocket.outside.signs && w.state.houseDoors === doors)
})

test('a door that keeps hours is shut at night, and says so once', () => {
  const w = town({ clock: 0.95 * DAY_LENGTH }), church = doorOf(w, 'church')
  w.enter(church)
  assert.ok(!w.state.cave)
  assert.equal(w.state.feedback.thought?.text ?? speech(w)[0], church.hours.shut)
})

test('whom one meets behind a door is who the clock put there', () => {
  const w = town({ clock: EVENING })
  w.enter(doorOf(w, 'inn'))
  const run = w.state.cityRun, { label } = w.state.cave
  const there = [...run.people.values()].filter(p => p.mode === 'indoors' && p.door === label).map(p => p.id).sort()
  assert.ok(there.length > 3, `${there.length} at the inn in the evening`)
  assert.deepEqual(w.state.entities.filter(e => e.type === 'npc').map(e => e.id).sort(), there)
  const keeper = w.state.entities.find(e => e.id === 'named:innkeeper')
  assert.equal(keeper?.vendor, 'innkeeper')
})

test('the world outside waits while the party is in a house', () => {
  const w = town(), { clock } = w.save, n = w.state.entities.length
  w.enter(doorOf(w, 'smithy')).run(20)
  assert.ok(Math.abs(w.save.clock - clock) < 0.2)
  assert.equal(w.leave().state.entities.length >= n - 2, true)
})

// ---- saved under a roof

const again = w => town({ text: w.text() })
test('saved in a house, or upstairs in the church, the party goes on on that doorstep and does not fall in', () => {
  for (const kind of ['home', 'church']) {
    const w = town(), d = doorOf(w, kind)
    const alive = w.names()
    w.enter(d)
    if (kind === 'church') {
      const stair = w.state.cave.building.floors.get(w.state.cave.building.at).stairs.find(s => !s.guard)
      w.frame().put(stair.x, stair.y).frame()
      assert.notEqual(w.state.cave.building.at, 'ground', 'still on the ground floor')
    }
    w.state.player.coins = 77
    const { save } = readLife(w.text())
    assert.deepEqual([save.life.where, save.life.at], ['outside', { x: d.x, y: d.y }], kind)
    assert.deepEqual(save.life.gone, {}, 'nobody outside is taken for dead')
    const g = again(w)
    assert.deepEqual([at(g), g.lead.coins, !!g.state.cave], [[d.x, d.y], 77, false], kind)
    g.run(1)
    assert.ok(!g.state.cave, `${kind}: it fell in`)
    assert.deepEqual(g.names(), alive)
    // (and in it goes when it steps off and on again)
    g.enter(d); assert.equal(g.state.cave?.label, d.label)
  }
})

test('saved in the very frame in which it comes out, by the door or by a blow, the party goes on on the doorstep with all it had', () => {
  for (const kind of ['home', 'church', 'castle']) {
    const w = town({ clock: 0.45 * DAY_LENGTH }), d = doorOf(w, kind)
    w.enter(d).run(0.2)
    w.state.player.coins = 77
    if (kind === 'castle') w.strike(w.state.entities.find(o => o.type === 'npc'), 1); else w.leave()
    assert.ok(!w.state.cave, `${kind}: still inside`)
    const { save } = readLife(w.text())
    assert.deepEqual([save.life.where, save.life.at], ['outside', { x: d.x, y: d.y }], kind)
    const g = again(w)
    assert.deepEqual([at(g), g.lead.coins], [[d.x, d.y], 77], kind)
  }
})

test('what is laid down in a house lies before its door when the party leaves, and in the save', () => {
  const w = town(), d = doorOf(w, 'home'), thing = { type: 'lumber', count: 3 }
  const drop = () => { const { x, y } = w.state.cave.spawn; w.state.entities.push({ type: 'floating_item', contents: { ...thing }, x: x + 1, y, px: 0, py: 0, progress: 1, duration: 0.3 }) }
  const before = list => list.filter(e => (e.type ?? 'floating_item') === 'floating_item' && Math.abs(e.x - d.x) + Math.abs(e.y - d.y) <= 2 && e.contents.type === 'lumber').map(e => [e.contents.count, e.x === d.x && e.y === d.y])
  w.enter(d); drop()
  assert.deepEqual(before(readLife(w.text()).save.life.lies.outside), [[3, false]], 'in the save')
  assert.deepEqual(before(again(w).state.entities), [[3, false]], 'in the game gone on with')
  const v = town(); v.enter(d)
  const { x, y } = v.state.cave.spawn
  v.state.entities.push({ type: 'floating_item', contents: { ...thing }, x: x + 1, y, px: 0, py: 0, progress: 1, duration: 0.3 })
  v.leave()
  const lies = v.state.entities.filter(e => e.type === 'floating_item' && e.contents.type === 'lumber')
  assert.deepEqual(before(v.state.entities), [[3, false]], 'on the ground')
  assert.equal(v.state.map[lies[0].y][lies[0].x].tile, TILE.FLOOR)
  assert.ok(Number.isFinite(lies[0].px) && lies[0].progress === 1)
  // what is for sale stays where it is
  const u = town(); u.enter(d)
  u.state.entities.push({ type: 'floating_item', contents: { ...thing }, price: { item: 'coin', count: 2 }, x: x + 1, y, px: 0, py: 0, progress: 1, duration: 0.3 })
  u.leave()
  assert.deepEqual(before(u.state.entities), [])
})

test('the cheat `next` works from under a roof too', () => {
  const w = town(); w.enter(doorOf(w, 'home')).next().run(1)
  assert.ok(!w.state.cave)
  assert.equal(w.pocket.where, 'mountain')
  assert.ok(w.state.map === w.pocket.regions.mountain.map)
})

// ---- the law

// a townsman in the street, and the watch round him
function streetFight(w) {
  const e = bodies(w).find(p => p.species === 'townsfolk' && p.hp > 0 && w.state.map[p.y][p.x].ward)
  near(w, e).frame()
  return e
}
function jailed() {
  const w = town(), e = streetFight(w)
  w.strike(e)
  assert.equal(w.state.cityRun.crime.level, 'warned')
  w.run(2).strike(bodies(w).find(p => p.species === 'townsfolk' && p.hp > 0))
  assert.equal(w.state.cityRun.crime.level, 'wanted')
  // the watch comes, and takes the driven one alive
  w.mortal = true
  for (let n = 0; n < 60 * 30 && !w.state.player.stocks; n++) { for (const b of w.party) if (b !== w.lead) b.hp = b.maxHp; w.frame() }
  w.mortal = false
  assert.ok(w.state.player.stocks, 'nobody took it within a minute')
  return w
}
test('a blow in the street warns, a second one is wanted, and the watch puts the party in the stocks; a minute later it is free, and whole', () => {
  const w = jailed()
  w.run(ARREST_FADE + 0.2)
  const { X, Y } = stocksWorld(w.pocket.town), seat = [X + CITY_AT.x, Y - 160 + CITY_AT.y]
  assert.deepEqual([at(w), w.state.player.stocks.seated], [seat, true])
  for (const b of w.party) assert.ok(Math.hypot(b.x - seat[0], b.y - seat[1]) < 5, 'one of the party is elsewhere')
  w.run(CRIME.stocksSeconds + 1)
  assert.deepEqual([w.state.player.stocks, w.state.cityRun.crime.level, w.lead.hp], [null, 'calm', w.lead.maxHp])
  assert.ok(findPath(buildNavGrid(w.state.map), w.lead.x, w.lead.y, w.pocket.outside.spawn.x, w.pocket.outside.spawn.y, 1), 'no way out of the stocks')
})

test('the day after the stocks the crier has it, also in a game gone on with', () => {
  const w = jailed().run(ARREST_FADE + 0.2), { town: t } = w.pocket, day = t.day
  const calls = (v, d) => crierNews(v.pocket.town, 7, d).length
  assert.equal(w.save.life.stocks, day)
  const g = again(w)
  assert.deepEqual([g.state.player.stocks ?? null, g.state.cityRun.crime.level], [null, 'calm'])
  assert.equal(calls(g, day + 1), calls(g, day) + 1)
  assert.equal(calls(g, day + 2), calls(g, day))
  assert.ok(findPath(buildNavGrid(g.state.map), g.lead.x, g.lead.y, 191, 154, 1), 'it cannot walk from where it woke')
})

test('a blow in the church puts the party out of the door, and nobody there is hurt', () => {
  const w = town({ clock: 0.45 * DAY_LENGTH })
  let d = doorOf(w, 'castle'); w.enter(d)
  const e = w.state.entities.find(o => o.type === 'npc')
  assert.ok(e, 'nobody in the keep')
  w.strike(e, 1)
  assert.ok(!w.state.cave, 'still inside')
  assert.deepEqual([at(w), w.state.cityRun.crime.level], [[d.x, d.y], 'warned'])
  w.enter(d)
  assert.ok(w.state.entities.some(o => o.id === e.id), 'gone')
})

// ---- a fall

test('a fall in a house, and one while wanted, wake the party by its fire, and the watch has forgotten', () => {
  for (const where of ['house', 'street']) {
    const w = town(), d = doorOf(w, 'home')
    w.strike(streetFight(w)).run(2).strike(bodies(w).find(p => p.species === 'townsfolk' && p.hp > 0))
    assert.equal(w.state.cityRun.crime.level, 'wanted', where)
    if (where === 'house') {
      w.enter(d)
      const { x, y } = w.state.cave.spawn
      w.state.entities.push({ type: 'floating_item', contents: { type: 'lumber', count: 4 }, x: x + 1, y, px: 0, py: 0, progress: 1, duration: 0.3 })
    } else w.state.mercy = null   // (something else than the watch strikes it down)
    assert.equal(w.fall(), 'You wake by the city, where you began.', where)
    assert.deepEqual([!!w.state.cave, w.pocket.where, w.state.cityRun.crime.level, w.state.player.stocks ?? null], [false, 'outside', 'calm', null], where)
    assert.ok(w.party.every(b => b.hp === b.maxHp))
    assert.ok([...w.state.cityRun.people.values()].every(p => !p.hunt && !p.out), where)
    assert.ok(w.state.houseDoors === w.pocket.outside.doors)
    if (where === 'house') assert.equal(w.state.entities.filter(e => e.type === 'floating_item' && e.contents.type === 'lumber' && e.contents.count === 4).length, 1, 'what lay in the house is lost')
    w.run(1)
  }
})

// ---- the coach

test('the coachman says that the road is closed, once a step on his stop', () => {
  const w = town(), { coach } = w.pocket.outside, said = () => w.state.feedback.bubble?.text === COACH_LINE
  w.put(coach.x, coach.y - 1).frame(); w.state.feedback.bubble = null
  w.put(coach.x, coach.y).frame(); assert.ok(said())
  w.state.feedback.bubble = null; w.run(0.5); assert.ok(!said(), 'said again without a step')
  w.put(coach.x, coach.y - 1).frame(); w.put(coach.x, coach.y).frame(); assert.ok(said())
  assert.ok(!doorAt(w.state.houseDoors, coach.x, coach.y))
  // gone on with on his stop: he does not begin at once
  const g = again(w); g.frame()
  assert.notEqual(g.state.feedback.bubble?.text, COACH_LINE)
})
