// The ebb (renderer/pocket/kaleva-ebb.js): what sets it off at each of the strand's five
// landmarks, where the view goes and for how long, that the world stands still under it,
// what of a night it thins, and what is left when it is over. (The land it bares:
// kaleva-tide.test.js. How it is drawn: ebb-view.test.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { makeTide, workTide, wayOf } from '../renderer/pocket/kaleva-tide.js'
import { ORDER, due, startEbb, tickEbb, tickStrand, callEbb, eyeOf, whenOf, fallen, moonlit, hurries } from '../renderer/pocket/kaleva-ebb.js'
import { joystickDirs, diffDirs } from '../renderer/ui/touch-input.js'
import { enterPocket, tickPocket } from '../renderer/pocket/session.js'
import { makeParty, joinMember, leadOf, partyBodies, partyField, switchLead, tickGlide, cameraPoint } from '../renderer/systems/party.js'
import { buildNavGrid, findPath, tickNav } from '../renderer/systems/nav.js'
import { weatherLook } from '../renderer/systems/weather.js'
import { tileVersion } from '../renderer/systems/tile-dirty.js'
import { mkHero, mkState, heroFields } from './helpers/hero-state.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const S = 32, LAST = 5, SAID = 'The sea draws back'
// a spot by each landmark from which its ebb is set off, dry when one gets there
const BY = { boats: [254, 176], whale: [350, 214], wreck: [302, 326], tower: [122, 237], pier: [207, 352] }
let stored, pocket, strand, w, h
const copy = map => map.map(row => row.map(c => ({ ...c })))
const fresh = () => makeTide({ ...strand, map: copy(strand.map) })
const put = (b, x, y) => { b.x = Math.floor(x + 0.5); b.y = Math.floor(y + 0.5); b.px = (x + 0.5) * S; b.py = (y + 0.5) * S }
// the three on the strand of `tide`, the one he leads at (x, y), the helpers a tile and two behind
function three(tide, x, y) {
  const s = mkState(mkHero())
  s.map = tide.map; s.party = makeParty(s.player); joinMember(s, 'ranged'); joinMember(s, 'magic')
  partyBodies(s).filter(b => b !== leadOf(s)).forEach((b, i) => put(b, x - 1 - i, y))
  put(leadOf(s), x, y)
  return s
}
const whole = e => e.go + e.rest + e.back
// an ebb run to its end at `dt` a frame: how many frames
function run(s, tide, how = {}, dt = 1 / 60) { let n = 0; while (s.ebb) { assert.ok(tickEbb(s, tide, dt, how), 'the world stands still'); assert.ok(++n < 3000) } return n }
const at = (e, t) => eyeOf({ ...e, t })
const tiles = ({ px, py }) => [px / S - 0.5, py / S - 0.5]
const from = ([x, y], [u, v]) => Math.hypot(x - u, y - v)
const middle = z => [(z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2]
before(() => { stored = storedLand(); pocket = makeKaleva(stored); strand = pocket.regions.strand; ({ w, h } = strand) })

test('it comes once at each landmark, in order, for the one he leads and no helper', () => {
  const tide = fresh()
  assert.deepEqual(ORDER, ['boats', 'whale', 'wreck', 'tower', 'pier'])
  const [boats, , , , pier] = tide.zones
  // three tiles beside the box of the boats and three and a half above and below it; 1.8 round the pier's end
  for (const [x, y, yes] of [[boats.x1, 170, true], [boats.x1 + 0.1, 170, false], [254, boats.y1, true], [254, boats.y1 + 0.1, false], [254, boats.y0 - 0.1, false]]) assert.equal(due(tide, x, y), yes, `${x},${y}`)
  assert.deepEqual([boats.x1, boats.y1], [265.5, 178.5])
  for (const [k, name] of ORDER.entries()) {
    tide.level = k
    ORDER.forEach((n, i) => assert.equal(due(tide, ...BY[n]), i === k, `${n} at level ${k}`))
    assert.ok(due(tide, ...BY[name]))
  }
  assert.ok(due(tide, 207 - 1.7, 352) && !due(tide, 207 - 1.9, 352) && pier.x1 > 208.7)
  tide.level = LAST
  for (const n of ORDER) assert.equal(due(tide, ...BY[n]), false)
  tide.level = 0
  // a helper by the boats sets nothing off, the one he leads does; and once
  const s = three(tide, 254, 190)
  for (const b of partyBodies(s)) if (b !== leadOf(s)) put(b, ...BY.boats)
  assert.equal(tickStrand(s, tide, 1 / 60, {}), false); assert.equal(s.ebb ?? null, null)
  put(leadOf(s), ...BY.boats)
  assert.equal(tickStrand(s, tide, 1 / 60, {}), true); assert.equal(s.ebb.to, 1)
  run(s, tide)
  assert.equal(tide.level, 1)
  for (let i = 0; i < 5; i++) assert.equal(tickStrand(s, tide, 1 / 60, {}), false)
  assert.equal(tide.level, 1)
})

test('the view: out, 1.3 s on the next landmark, and home', () => {
  const tide = fresh()
  let all = 0
  for (const [k, name] of ORDER.entries()) {
    tide.level = k
    const s = three(tide, ...BY[name]), e = startEbb(s, tide), me = BY[name]
    assert.ok(e === s.ebb && e.to === k + 1 && e.t === 0)
    assert.ok(e.go >= 3 && e.go <= 6.4, `${name}: out in ${e.go}`)
    assert.equal(e.rest, 1.3)
    assert.ok(e.back >= 0.7 && e.back <= 2, `${name}: home in ${e.back}`)
    all += whole(e)
    assert.ok(from(tiles(at(e, 0)), me) < 0.01 && from(tiles(at(e, whole(e))), me) < 0.01, 'it starts from him and comes back to him')
    const there = tiles(at(e, e.go))
    if (k < 4) assert.ok(from(there, middle(tide.zones[k + 1])) < 1, `${name}: rests at ${there}`)
    assert.ok(from(tiles(at(e, e.go + 1.29)), there) < 0.01, 'it rests')
    // no jump: never faster than a tile and a half in a sixtieth of a second, and along the way he will walk
    const way = wayOf(tide, k + 1)
    for (let t = 0, was = me; t <= whole(e); t += 1 / 60) {
      const now = tiles(at(e, t))
      assert.ok(from(now, was) < 4, `${name}: ${from(now, was)} tiles in a frame at ${t.toFixed(2)} s`)
      if (t <= e.go) assert.ok(Math.min(from(now, me), ...way.map(p => from(p, now))) < 12, `${name}: off the way at ${now}`)
      was = now
    }
    s.ebb = null
  }
  assert.ok(all > 30 && all < 45, `all five: ${all} s`)
  // home over the middle of the bay, to the beach
  tide.level = 4
  const e = startEbb(three(tide, ...BY.pier), tide)
  let near = Infinity
  for (let t = 0; t <= e.go; t += 0.02) near = Math.min(near, from(tiles(at(e, t)), [232, 258]))
  assert.ok(near < 8, `${near} tiles from the middle of the bay`)
})

test('another lead taken in the bag while it runs: the view comes home to that one, and nothing jumps when it is over', () => {
  // (on its way out, at rest, and just before it is home: the camera glides on as it does without an ebb)
  for (const moment of [() => 1, e => e.go + 0.5, e => whole(e) - 0.2]) {
    const tide = fresh(), s = three(tide, ...BY.boats), first = leadOf(s), dt = 1 / 60
    for (const b of partyBodies(s)) if (b !== first) put(b, BY.boats[0] - 7, BY.boats[1])
    startEbb(s, tide)
    const t = moment(s.ebb)
    let last = null
    while (s.ebb) {
      if (leadOf(s) === first && s.ebb.t >= t) assert.ok(switchLead(s))
      last = eyeOf(s.ebb)
      tickGlide(s.party, dt); tickEbb(s, tide, dt)
    }
    assert.ok(leadOf(s) !== first)
    const off = from(tiles(last), tiles(cameraPoint(s)))
    assert.ok(off < 0.5, `${off.toFixed(2)} tiles, the lead changed at ${t.toFixed(1)} s`)
  }
})

test('nobody and nothing moves while it lasts, the day\'s clock included', () => {
  const tide = fresh(), s = three(tide, ...BY.boats), save = { clock: 100 }
  Object.assign(leadOf(s), { charging: { kind: 'bow', t: 0.4 }, stamina: 37, meleeCooldown: 0.3 })
  s.weather = { t: 5, dayCycle: true }
  s.entities.push({ type: 'campfire', x: 250, y: 176, px: 8016, py: 5648, age: 3 })
  const said = () => JSON.stringify([partyBodies(s).map(heroFields), s.entities, s.projectiles, s.weather, save, s.party.lead])
  const was = said()
  assert.ok(tickStrand(s, tide, 1 / 60, {}))
  while (s.ebb) { tickEbb(s, tide, 1 / 60, {}); if (s.ebb && Math.random() < 0.05) assert.equal(said(), was) }
  assert.equal(said(), was)
})

test('a fresh press makes it six times as fast; a key held from before does not', () => {
  const tide = fresh(), s = three(tide, ...BY.boats), e = startEbb(s, tide), step = 1 / 60
  // a press in the first half second does nothing: he was walking, or striking
  while (e.t < 0.45) { tickEbb(s, tide, step, { pressed: true }) }
  assert.equal(e.fast, false)
  while (e.t < 1.5) { const was = e.t; tickEbb(s, tide, step, {}); assert.ok(Math.abs(e.t - was - step) < 1e-9) }
  const was = e.t
  tickEbb(s, tide, step, { pressed: true })
  assert.ok(Math.abs(e.t - was - 6 * step) < 1e-9)
  const then = e.t
  tickEbb(s, tide, step, {})
  assert.ok(Math.abs(e.t - then - 6 * step) < 1e-9, 'to its end')
  assert.ok(run(s, tide) < 60 * whole(e) / 6 + 2)
  assert.equal(tide.level, 1)
})

test('with less motion the land is there at once, and the line is said', () => {
  const tide = fresh(), s = three(tide, ...BY.boats)
  assert.equal(tickStrand(s, tide, 1 / 60, { still: true }), false, 'nothing stands still')
  assert.equal(s.ebb ?? null, null)
  assert.equal(tide.level, 1)
  assert.equal(s.feedback.banner.text, SAID)
  // and with the view's journey no word is said
  const other = fresh(), o = three(other, ...BY.boats)
  startEbb(o, other); run(o, other)
  assert.equal(o.feedback.banner ?? null, null)
})

test('after it the search for a way knows the new land', () => {
  for (const still of [false, true]) {
    const tide = fresh(), s = three(tide, ...BY.boats), { map } = tide
    const way = () => findPath(buildNavGrid(map), ...BY.boats, 340, 210, 1)
    buildNavGrid(map); buildNavGrid(map, { ward: true }); partyField(s)
    assert.ok(!way(), 'no way to the whale before the first ebb')
    const grid = map._nav, version = tileVersion(map)
    startEbb(s, tide, { still })
    if (!still) { tickEbb(s, tide, 1 / 60, {}); assert.ok(map._nav === grid, 'the old one serves while the new one is made'); run(s, tide) }
    for (let i = 0; map._navJob && i < 600; i++) tickNav(map)
    assert.ok(map._nav !== grid && way(), 'and one after it')
    assert.ok(findPath(buildNavGrid(map, { ward: true }), ...BY.boats, 340, 210, 1))
    assert.ok(partyField(s).nav === map._nav, 'so for the helpers')
    assert.ok(tileVersion(map) > version, 'and for what the light keeps')
  }
})

test('along its way he has seen 13 tiles to either side, and no more', () => {
  const tide = fresh(), s = three(tide, ...BY.boats)
  for (const row of tide.map) for (const c of row) c.explored = false
  const e = startEbb(s, tide), line = []
  for (let t = 0; t <= e.go; t += 0.01) line.push(tiles(at(e, t)))
  run(s, tide)
  let seen = 0
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
    const off = Math.min(...line.map(p => from(p, [x, y]))), c = tide.map[y][x]
    if (off < 12.5) assert.ok(c.explored, `${x},${y} is ${off} tiles off, and not seen`)
    if (off > 13.5) assert.ok(!c.explored, `${x},${y} is ${off} tiles off, and seen`)
    if (c.explored) { seen++; assert.ok(!c.visible) }
  }
  assert.ok(seen > 200)
})

test('a new start has the sea in; a walk to the city and back has not', () => {
  const p = makeKaleva(stored), s = mkState(mkHero()), R = p.regions.strand, view = { w: 1024, h: 693 }, T = R.topology
  s.party = makeParty(s.player)
  enterPocket(s, p)
  assert.equal(R.tide.level, 0)
  const go = (x, y) => { const c = p.where === 'strand' ? { x, y } : { x: x - T.offset.dx, y: y - T.offset.dy }; put(s.player, c.x, c.y); tickPocket(s, p, view) }
  go(240, 100)
  assert.equal(p.where, 'strand')
  put(s.player, ...BY.boats)
  assert.ok(tickStrand(s, R.tide, 1 / 60, {}))
  run(s, R.tide)
  const dry = R.map[200][330]
  go(240, 66); assert.equal(p.where, 'outside')
  go(240, 100); assert.equal(p.where, 'strand')
  assert.equal(R.tide.level, 1)
  assert.ok(R.map[200][330] === dry)
  assert.equal(makeKaleva(stored).regions.strand.tide.level, 0)
})

test('the moon thins the night while the view is away, and never darkens it', () => {
  const ebb = { t: 0, go: 4, rest: 1.3, back: 1.2 }, end = 6.5
  const look = clock => weatherLook({ weather: { t: 0, dayCycle: true }, entities: [], player: { px: 0, py: 0 } }, { clock })
  // what a dot of brightness v comes out as under the wash
  const under = ({ dark, ambient }, v) => ambient.map(a => v * (1 - dark) + a * dark)
  const night = { dark: 0.85, ambient: [40, 60, 120], fog: 1, lights: [], t: 3 }
  const full = moonlit(night, { ...ebb, t: 3 })
  assert.ok(Math.abs(full.dark - 0.55) < 1e-9); assert.deepEqual(full.ambient, [110, 140, 205])
  assert.ok(full.fog === 1 && full.t === 3 && full.lights === night.lights)
  assert.deepEqual([night.dark, night.ambient], [0.85, [40, 60, 120]])
  // in and out over 0.6 s
  for (const t of [0, end]) assert.ok(Math.abs(moonlit(night, { ...ebb, t }).dark - 0.85) < 1e-9)
  for (const t of [0.3, end - 0.3]) { const d = moonlit(night, { ...ebb, t }).dark; assert.ok(d < 0.8 && d > 0.6, `${d}`) }
  for (const t of [0.6, end - 0.6]) assert.ok(Math.abs(moonlit(night, { ...ebb, t }).dark - 0.55) < 1e-9)
  // all round the day: no dot darker than it was, and by day nothing changes
  let lit = 0
  for (let clock = 0; clock < 360; clock += 3) for (const t of [0.2, 0.5, 3, end - 0.1]) {
    const was = look(clock), now = moonlit(was, { ...ebb, t })
    for (const v of [0, 90, 255]) under(now, v).forEach((c, i) => assert.ok(c >= under(was, v)[i] - 1, `clock ${clock}, ${t} s, ${v}: ${c} for ${under(was, v)[i]}`))
    if (was.dark < 0.3) assert.ok(now.dark === was.dark)
    if (now.dark < was.dark) lit++
  }
  assert.ok(lit > 50)
  assert.equal(moonlit(null, ebb), null)
  assert.ok(moonlit(night, null) === night)
})

test('the edge of the sea passes every tile once: along the way, and what lies highest first', () => {
  const tide = fresh()
  for (const k of [1, 2, 3, 4, 5]) {
    const s = three(tide, ...BY[ORDER[k - 1]]), e = startEbb(s, tide), when = whenOf(e, tide), way = wayOf(tide, k)
    assert.equal(when.length, w * h)
    let least = 9, most = 0
    for (const v of when) { least = Math.min(least, v); most = Math.max(most, v) }
    assert.ok(least > 0.0499 && most < 0.9701, `ebb ${k}: ${least} to ${most}`)
    // it goes before the view: where the view is, it has passed
    const there = p => when[Math.round(p[1]) * w + Math.round(p[0])]
    assert.ok(there(way.at(-1)) - there(way[0]) > 0.5, `ebb ${k}`)
    for (let t = 1; t <= e.go; t += 0.1) { const p = tiles(at(e, t)); assert.ok(there(p) < fallen({ ...e, t }) + 0.12, `ebb ${k}: the sea stands under the view at ${t.toFixed(1)} s`) }
    run(s, tide)
  }
  // it falls from 0 to 1, all of it before the view turns home
  const e = { t: 0, go: 4, rest: 1.3, back: 1 }
  assert.equal(fallen(e), 0)
  assert.equal(fallen({ ...e, t: 5.2 }), 1)
  assert.equal(fallen({ ...e, t: 6.2 }), 1)
  for (let t = 0; t < 6; t += 0.05) assert.ok(fallen({ ...e, t: t + 0.05 }) > fallen({ ...e, t }) - 0.02)
})

test('when the edge passes is worked out beforehand, a few ms a frame, after the depths; or at once for whoever asks', () => {
  const tide = fresh(), other = fresh()
  let clock = 0, n = 0
  while (!workTide(tide, 2, () => clock++)) assert.ok(++n < 5000)
  assert.ok(tide.next && tide.edge.to === 1)
  const e = startEbb(three(tide, ...BY.boats), tide), o = startEbb(three(other, ...BY.boats), other), a = whenOf(e, tide), b = whenOf(o, other)
  assert.ok(a.every((v, i) => v === b[i]))
})

test('the tiles turn in the first second, some hundred a frame', () => {
  const tide = fresh(), s = three(tide, ...BY.boats), n = tide.tides[0].at.length
  workTide(tide, Infinity)
  startEbb(s, tide)
  let was = 0, most = 0, t = 0
  while (tide.level === 0) { tickEbb(s, tide, 1 / 60, {}); t += 1 / 60; const now = tide.level ? n : tide.turned; most = Math.max(most, now - was); was = now }
  assert.ok(t < 1.1, `${t} s`)
  assert.ok(most <= Math.max(300, n / 40), `${most} of ${n} tiles in one frame`)
})

test('on the frame that sets it off it does not go yet: its pictures are asked for from where he stands', () => {
  const tide = fresh(), s = three(tide, ...BY.boats)
  assert.ok(tickStrand(s, tide, 1 / 60, { ready: true }))
  assert.ok(s.ebb.t === 0 && tide.turned === 0)
  assert.ok(tickStrand(s, tide, 1 / 60, { ready: true }) && s.ebb.t > 0)
  // (with less motion it is over at once, and the world goes on)
  const other = fresh(), z = three(other, ...BY.boats)
  assert.equal(tickStrand(z, other, 1 / 60, { still: true }), false); assert.equal(other.level, 1)
})

test('it waits for its pictures, half a second at most', () => {
  const tide = fresh(), s = three(tide, ...BY.boats), e = startEbb(s, tide)
  for (let i = 0; i < 10; i++) { assert.ok(tickEbb(s, tide, 0.02, { ready: false })); assert.equal(e.t, 0) }
  tickEbb(s, tide, 0.02, { ready: true })
  assert.ok(e.t > 0)
  const o = startEbb(three(fresh(), ...BY.boats), tide.level ? fresh() : tide), os = { ...s, ebb: o }
  let t = 0
  while (!o.t) { tickEbb(os, tide, 0.02, { ready: false }); t += 0.02; assert.ok(t < 0.6) }
  assert.ok(t > 0.4)
})

test('two called at once come one after the other', () => {
  const tide = fresh(), s = three(tide, 240, 110)
  assert.equal(tickStrand(s, tide, 1 / 60, {}), false)
  callEbb(s, tide); callEbb(s, tide)
  let n = 0
  while (tickStrand(s, tide, 1 / 20, {})) assert.ok(++n < 2000)
  assert.equal(tide.level, 2)
  // the land is what is stored
  const want = fresh(); for (const list of [want.tides[0], want.tides[1]]) for (const [tile, cell] of list) want.map[Math.floor(tile / w)][tile % w] = cell
  const plain = c => { const { explored, visible, ...rest } = c; return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))) }
  for (let y = 140; y < h; y += 2) for (let x = 0; x < w; x += 2) if (plain(tide.map[y][x]) !== plain(want.map[y][x])) assert.fail(`${x},${y}`)
  // called more often than there are ebbs: the last is the last
  for (let i = 0; i < 9; i++) callEbb(s, tide)
  while (tickStrand(s, tide, 1 / 20, {})) assert.ok(++n < 9000)
  assert.equal(tide.level, LAST)
  callEbb(s, tide)
  assert.equal(tickStrand(s, tide, 1 / 20, {}), false)
})

test('a tree felled while the search\'s new grid is made is missing from it', async () => {
  const { patchNavCell, dropNav } = await import('../renderer/systems/nav.js')
  const map = Array.from({ length: 200 }, () => Array.from({ length: 200 }, () => ({ tile: 1 })))
  const { TILE } = await import('../renderer/systems/entities.js')
  for (const row of map) for (const c of row) c.tile = TILE.FLOOR
  map[3][3].tile = TILE.WALL
  buildNavGrid(map); map._navJob = null
  dropNav(map); map._navJob.next(); map._navJob.next()
  map[3][3].tile = TILE.FLOOR
  patchNavCell(map, 3, 3)
  while (map._navJob) tickNav(map, 1000)
  assert.equal(buildNavGrid(map).walk[3 * 200 + 3], 1)
})

test('what hurries it: a key pressed or a tap; not a held key\'s repeats, nor the keys the touch stick presses as the thumb on it shifts', () => {
  // the stick (ui/touch-controls.js) turns the thumb's direction into keys of its own making: two dots' drift is another direction
  const drift = diffDirs(joystickDirs(30, 11), joystickDirs(30, 13))
  assert.deepEqual(drift.press, ['s'])
  assert.equal(hurries(Object.assign(new Event('keydown'), { key: drift.press[0], repeat: false })), false, 'the stick')
  const key = over => ({ type: 'keydown', isTrusted: true, repeat: false, ...over })
  assert.equal(hurries(key()), true)
  assert.equal(hurries(key({ repeat: true })), false)
  assert.equal(hurries({ type: 'pointerdown', isTrusted: true }), true)
})

// ---- game.js needs a DOM: its half is read as text, as hero-input-wiring.test.js does
const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const body = SRC.slice(SRC.indexOf('function update(delta)'), SRC.indexOf('\nfunction heroLand'))
const fn = name => { const i = SRC.indexOf(`function ${name}(`); assert.ok(i > 0, name); return SRC.slice(i, SRC.indexOf('\n}', i)) }

test('a held key, the bag, a menu, another lead: nobody walks or strikes under it', () => {
  // the frame's presses are read, and so forgotten, before the ebb is asked; it is asked before any of them acts, before
  // the maps are switched and before the clock goes on
  const order = ['tickGlide(', 'keyboardInput(keys', 'tickStrand(', 'heroPresses(', 'if (state.rite)', 'tickPocket(', 'heroMove(', 'advanceClock('].map(s => body.indexOf(s))
  assert.ok(order.every((v, i) => v > (order[i - 1] ?? 0)), `${order}`)
  assert.match(body, /if \(tickStrand\([^\n]*\)\) \{[^}]*tickFeedback\(state\.feedback, delta\)[^}]*return\n/)
  // the one press that hurries it is fresh. It is heard before the game's own keys (capture): what opens a menu is
  // forgotten when that opens, and what shuts one comes while the game still rests
  for (const type of ['keydown', 'pointerdown']) assert.ok(SRC.includes(`addEventListener('${type}', hurryEbb, true)`), type)
  assert.match(fn('hurryEbb'), /phase === PHASE\.PLAYING && state\?\.ebb && hurries\(e\)/)
  assert.match(fn('setPhase'), /ebbPressed = false/)
  // (and a question to the browser is asked once, not every frame)
  assert.doesNotMatch(body, /matchMedia/)
})

test('Restart or Quit while it runs: the next run has the sea in, and no ebb', () => {
  // the ebb is the run's (`state`), the sea is the map's, and each run takes a map built anew
  assert.match(SRC, /depth === KALEVA_DEPTH \? kalevaBuilt/)
  assert.match(SRC, /pocketRun = [^\n]*\n\s*kalevaBuilt = null/)
  assert.doesNotMatch(SRC, /activeSave\.(tide|ebb)/)
})

test('what the view will show counts as seen from when its tiles have turned: the fog closes on it, and what was laid ahead holds', () => {
  const tide = fresh(), s = three(tide, ...BY.boats)
  for (const row of tide.map) for (const c of row) c.explored = false
  workTide(tide, Infinity); startEbb(s, tide)
  while (s.ebb.t < 0.5) tickEbb(s, tide, 1 / 60)
  assert.equal(tide.map.flat().filter(c => c.explored).length, 0)
  while (s.ebb.t < 1.1) tickEbb(s, tide, 1 / 60)
  const n = tide.map.flat().filter(c => c.explored).length
  assert.ok(n > 2000)
  run(s, tide)
  assert.equal(tide.map.flat().filter(c => c.explored).length, n)
})
