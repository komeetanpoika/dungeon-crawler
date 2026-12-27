// The window moving in the running game (session.js tickWilds `frames`): what
// can wait is spread over the frames after it. Once those have passed, and in
// any save made meanwhile, everything is as when it is all done at once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, exportWorld, placeWalkable } from '../renderer/wilds/world.js'
import { enterWilds, tickWilds, snapshotWilds, settled } from '../renderer/wilds/session.js'
import { harvest, fellings } from '../renderer/systems/lumber.js'
import { computeOpenSight, seeAll, moveOpenSight } from '../renderer/systems/entities.js'
import { noteFacts, learnFacts, fact } from '../renderer/wilds/facts.js'
import { scout, scoutNote } from '../renderer/wilds/scout.js'
import { exportMap, encodePic, noteSeen } from '../renderer/wilds/map.js'
import { packPiece, unpackPiece, unpackSteps } from '../renderer/wilds/piece-pack.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { arriveTales, tickTales } from '../renderer/wilds/tale-run.js'
import { buildNavGrid, tickNav } from '../renderer/systems/nav.js'
import { readyCity, arriveCity, tickCity } from '../renderer/wilds/city/runtime.js'

const build = spawns => spawns.map(s => ({ ...s, type: s.kind }))
function start(seed, frames) {
  const world = makeWorld(null, { seed })
  const state = { player: { x: 0, y: 0, px: 0, py: 0 }, entities: [] }
  const hooks = { buildEntities: build, frames }
  enterWilds(state, world, { wx: 0, wy: 0 }, hooks)
  return { world, state, hooks }
}
const stand = (state, x, y) => { Object.assign(state.player, { x, y, px: x * 32 + 16, py: y * 32 + 16 }) }
const EDGE = { E: [170, 120], W: [70, 120], S: [120, 170], N: [120, 70] }
const tick = g => { tickNav(g.state.map); return tickWilds(g.state, g.world, 0.016, g.hooks) }
const settle = (g, each) => { let n = 0; while (!settled(g.world)) { tick(g); each?.(); assert.ok(++n <= 400) } return n }
const who = state => state.entities.map(e => `${e.wildsKey}#${e.wildsIx}:${e.type}@${e.x},${e.y}`).sort()
const land = state => state.map.map(row => row.map(c => `${c.tile}${c.overlay ?? ''}${c.cleared ?? ''}`).join()).join('|')
const eq = (a, b, what) => assert.ok(JSON.stringify(a) === JSON.stringify(b), what)

test('some frames after a crossing the window is as if made at once', () => {
  for (const way of [['E', 'E', 'S'], ['W', 'N', 'E']]) {
    const now = start(7, false), later = start(7, true)
    for (const d of way) for (const g of [now, later]) {
      buildNavGrid(g.state.map)
      // the woods taken down here and there, the same in both
      for (let y = 60; y < 200; y += 3) for (let x = 60; x < 200; x += 3) harvest(g.state.map, x, y, { chop: 99, mine: 99 })
      stand(g.state, ...EDGE[d])
      assert.ok(tick(g).recentred)
      if (g === later) assert.ok(!settled(g.world), 'something is left for later')
      // nobody stands in the new land before its paths are known: a creature
      // chooses its rounds once, on its first turn (brain.js ensureAI)
      const had = new Set(g.state.entities)
      const n = settle(g, () => { if (g.state.map._navJob) assert.ok(g.state.entities.every(e => had.has(e)), 'too early') })
      if (g === later) assert.ok(n > 3, `${n} frames`)
    }
    eq(who(now.state), who(later.state), 'the same creatures')
    assert.ok(land(now.state) === land(later.state), 'the same land')
    const a = buildNavGrid(now.state.map), b = buildNavGrid(later.state.map)
    assert.ok(a.clear.every((v, i) => v === b.clear[i]), 'the same ways')
  }
})

test('a save, a second crossing or a wake before that loses nobody', () => {
  const goneIn = world => [...world.records].map(([k, r]) => `${k}:${[...r.gone]}`).sort()
  for (const then of ['save', 'cross', 'back', 'wake']) {
    const now = start(42, false), later = start(42, true)
    for (const g of [now, later]) {
      stand(g.state, ...EDGE.E)
      tick(g)
      if (then === 'cross') { stand(g.state, ...EDGE.S); tick(g); snapshotWilds(g.state, g.world) }
      if (then === 'back') for (const d of ['W', 'E', 'N']) { stand(g.state, ...EDGE[d]); tick(g) }
      if (then === 'save') g.saved = snapshotWilds(g.state, g.world)
      if (then === 'wake') enterWilds(g.state, g.world, { wx: 0, wy: 0 }, g.hooks)
    }
    if (then !== 'wake') assert.ok(!settled(later.world), 'creatures still to come')
    if (then === 'save') eq(now.saved, later.saved, 'the same save')
    settle(later)
    eq(goneIn(now.world), goneIn(later.world), `${then}: nobody written down as gone`)
    eq(who(now.state), who(later.state), `${then}: the same creatures`)
    eq(exportWorld(now.world).records, exportWorld(later.world).records, `${then}: the same records`)
  }
})

test('what was seen of an open country is carried along, and the new land seen after', () => {
  const g = start(7, true)
  stand(g.state, ...EDGE.E)
  const p = g.state.player
  computeOpenSight(g.state.map, p, 10, 6)
  const cell = g.state.map[120][170]
  tick(g)
  assert.ok(p._fovLitMap === g.state.map, 'what is lit is remembered')
  assert.ok(g.state.map[120][90] === cell && cell.explored)
  settle(g)
  assert.ok(g.state.map.every(row => row.every(c => c.explored)), 'every cell seen')
  computeOpenSight(g.state.map, p, 10, 6)
  let lit = 0
  for (const row of g.state.map) for (const c of row) if (c.visible) lit++
  assert.ok(lit > 0 && lit < 400, `${lit} lit: only what is round him now`)
})

test('a map not seen whole has nothing to carry', () => {
  const from = [[{}]], to = [[{}]]
  assert.equal(moveOpenSight(from, to, {}, from), false)
  seeAll(to)
  assert.ok(to[0][0].explored && to[0][0].visible === false)
})

test('a felled tree is in the record however often it is saved', () => {
  const g = start(7, true)
  snapshotWilds(g.state, g.world)
  let cut = null
  const before = fellings()
  for (let y = 85; y < 155 && !cut; y++) for (let x = 85; x < 155 && !cut; x++) if (harvest(g.state.map, x, y, { chop: 99 }).felled) cut = `${x - 80},${y - 80}`
  assert.ok(cut && fellings() > before)
  for (let i = 0; i < 2; i++) assert.ok(snapshotWilds(g.state, g.world).records['0,0'].felled.includes(cut))
  // the record forgotten and begun again: gone over anew
  g.world.records.delete('0,0')
  assert.ok(snapshotWilds(g.state, g.world).records['0,0'].felled.includes(cut))
})

test('the map is written out as it is now, changed or not', () => {
  const g = start(7, true)
  for (const x of [120, 100, 140]) {
    for (let y = 100; y < 140; y++) for (let k = x - 10; k < x + 10; k++) g.state.map[y][k].explored = true
    noteSeen(g.world, g.world.origin.wx * 80 + x, g.world.origin.wy * 80 + 120, 10)
    for (let i = 0; i < 2; i++) for (const [key, text] of Object.entries(exportMap(g.world))) assert.ok(text === encodePic(g.world.map.get(key)))
  }
})

test('what the scout works out of the seed is what the game would', () => {
  const g = start(101, false)
  const { facts } = structuredClone(scout(scoutNote(g.world)))
  assert.ok(facts.length > 5, `${facts.length} answers`)
  const seen = new Map()
  noteFacts(seen)
  try { for (const d of ['E', 'S']) { stand(g.state, ...EDGE[d]); tick(g) } } finally { noteFacts(null) }
  const told = new Map(facts)
  let both = 0
  for (const [k, v] of seen) if (told.has(k)) { both++; eq(v, told.get(k), k) }
  assert.ok(both > 0)
  learnFacts([['a test of mine', 5]])
  assert.equal(fact('a test of mine', () => assert.fail('it was told')), 5)
  assert.equal(fact('nothing here', () => null), null)
  assert.equal(fact('nothing here', () => assert.fail('null is an answer too')), null)
})

test('a piece unpacked in parts is the piece', () => {
  const packed = packPiece(generatePiece(7, 3, -2)), steps = unpackSteps(packed)
  let n = 0, s
  while (!(s = steps.next()).done) n++
  assert.ok(n >= 3, `${n} rests`)
  eq(s.value, unpackPiece(packed))
})

test('a tale arrives once the new land stands, one a frame, and as it would at once', () => {
  const calls = []
  const run = (g, later) => {
    const hooks = { getState: () => g.state, spawn: build, persist() {}, refreshInventory() {}, rollLoot: () => [], isNight: () => false, save: () => ({ clock: 0 }) }
    arriveTales(g.state, g.world, hooks, { fresh: true })
    for (const d of ['E', 'E', 'S', 'W', 'S']) {
      stand(g.state, ...EDGE[d])
      tick(g)
      arriveTales(g.state, g.world, hooks, { later })
      if (later) {
        const due = () => [...g.world._taleRuns.values()].filter(r => r.due).length
        while (!settled(g.world)) { const n = due(); tickTales(g.state, g.world, 0, hooks); assert.equal(due(), n, 'they wait for the land'); tick(g) }
        while (due()) { const n = due(); tickTales(g.state, g.world, 0, hooks); assert.equal(due(), n - 1); calls.push(1) }
      } else tickTales(g.state, g.world, 0, hooks)
    }
    return [...g.world.tales].map(([k, r]) => [k, r.id, r.place, r.flags])
  }
  const now = start(7, false), later = start(7, true)
  eq(run(now, false), run(later, true), 'the same tales')
  assert.ok(calls.length > 0, 'some tale arrived late')
  const tagged = g => g.state.entities.filter(e => e.taleKey).map(e => `${e.taleKey}:${e.type}@${e.x},${e.y}`).sort()
  eq(tagged(now), tagged(later), 'and the same of theirs in the land')
})

test('the city that comes into the window gets its people in a frame of its own', () => {
  const g = start(7, true)
  readyCity(7)
  const cityHooks = { spawn: build, clock: () => 100, day: () => 0, viewHalf: () => ({ w: 20, h: 12 }), sfx() {}, hurt() {} }
  arriveCity(g.state, g.world, cityHooks, { fresh: true })
  assert.ok(!g.state.cityRun && !g.state.cityDue, 'no city at home')
  const go = d => { stand(g.state, ...EDGE[d]); assert.ok(tick(g).recentred); arriveCity(g.state, g.world, cityHooks, { later: true }) }
  go('S')
  assert.ok(g.state.cityDue && !g.state.cityRun)
  while (!settled(g.world)) { tickCity(g.state, g.world, 0.016, cityHooks); assert.ok(!g.state.cityRun, 'the land first'); tick(g) }
  tickCity(g.state, g.world, 0.016, cityHooks)
  assert.ok(g.state.cityDue && !g.state.cityRun, 'made in one frame')
  tickCity(g.state, g.world, 0.016, cityHooks)
  const run = g.state.cityRun
  assert.ok(run && run.pending.length === run.people.size && !g.state.cityDue, 'there in the next, and nobody placed yet')
  tickCity(g.state, g.world, 0.016, cityHooks)
  assert.ok(run.pending.length < run.people.size)
  go('E')
  assert.ok(g.state.cityRun === run && !g.state.cityDue, 'one there already goes on at once')
  // gone out of the window while it was still due: nothing is made of it
  const h = start(7, true)
  arriveCity(h.state, h.world, cityHooks, { fresh: true })
  stand(h.state, ...EDGE.S); tick(h); arriveCity(h.state, h.world, cityHooks, { later: true })
  stand(h.state, ...EDGE.N); tick(h); arriveCity(h.state, h.world, cityHooks, { later: true })
  settle(h)
  tickCity(h.state, h.world, 0.016, cityHooks)
  assert.ok(!h.state.cityRun && !h.state.cityDue)
})
