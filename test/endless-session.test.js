// An endless land in the running game (renderer/endless/session.js): going in,
// everything moving with the hero when the land is laid anew, and coming out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tickLand, leaveLine, noteUnsaved, saveDue, holdsStill, wantsHatchet } from '../renderer/endless/session.js'
import { makeLand, startOf, doorOf, stockDue, tierOf } from '../renderer/endless/land.js'
import { woods } from '../renderer/endless/woods.js'
import { lootDepthFor } from '../renderer/wilds/layout.js'
import { buildCaveState, restoreSurface } from '../renderer/systems/cave.js'
import { makePlayer, weaponContents, TILE } from '../renderer/systems/entities.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'
import { buildNavGrid, findPath } from '../renderer/systems/nav.js'
import { lightSources } from '../renderer/systems/weather.js'
import { pathOver, isOpen } from './helpers/woodcutter.js'

const S = 32, mid = t => t * S + S / 2
// what game.js buildEntities makes of a spawn, as far as this file looks
const buildEntities = (spawns, map, depth) => spawns.map(({ kind, ...s }) => ({ ...s, type: kind, lootDepth: depth, px: mid(s.x), py: mid(s.y) }))
const hooks = { buildEntities, seed: 11, fog: true }
// He stands in the wood by the wood's own door, a lamp to either side of it. (As one comes to it who
// leapt in where nobody could walk: whoever hacked in has a copy of the hole he cut. The land is the same.)
const entrance = { x: 7, y: 5, label: 'wood:-1,0' }
function enterLand(surface, entrance, { seed, buildEntities }) {
  const land = makeLand(woods, seed), entities = buildEntities(stockDue(land), land.map, lootDepthFor(tierOf(land)))
  const inside = buildCaveState(surface, { ...entrance, caveDepth: surface.level }, { map: land.map, entities, playerSpawn: startOf(land), exit: doorOf(land), theme: surface.theme })
  inside.cave.land = land
  return inside
}
function outside({ belt = weaponContents('hatchet') } = {}) {
  const map = Array.from({ length: 20 }, () => Array.from({ length: 20 }, () => ({ tile: TILE.FLOOR, skin: 'ow_grass_0' })))
  const player = { ...makePlayer(7, 5), px: mid(7), py: mid(5), facing: 'north', belt }
  return { level: 20, wilds: true, map, player, theme: { fogAlpha: 0.5 }, entities: [{ type: 'chest', x: 3, y: 3 }], caveInstances: {}, feedback: makeFeedback(),
    projectiles: [], fireZones: [], zones: [], lightning: [], strikes: [], shockwaves: [], hitEffects: [] }
}
const at = (state, x, y) => Object.assign(state.player, { x, y, px: mid(x), py: mid(y) })
// The hero walks `n` cells one way, felling as he goes, the land ticking as in game.js.
function walk(state, dx, dy, n) {
  const moves = []
  for (let i = 0, stuck = 0; i < n; i++) {
    const x = state.player.x + dx, y = state.player.y + dy
    if (!isOpen(state.map, x, y)) {
      const t = resolveHarvest(state.map, x, y)
      // (a lamp or the woodpile: round it)
      if (!t) { assert.ok(++stuck < 9, 'he is stuck'); at(state, state.player.x + dy, state.player.y - dx); tickLand(state, hooks); i--; continue }
      while (!isOpen(state.map, x, y)) harvest(state.map, t.x, t.y, { chop: 2 })
      tickLand(state, hooks)
    }
    at(state, x, y)
    const moved = tickLand(state, hooks)
    if (moved) moves.push(moved)
  }
  return moves
}
const world = (state, e) => ({ X: state.cave.land.ox + e.x, Y: state.cave.land.oy + e.y })

test('he steps in beside the door, and the world outside is kept as he left it', () => {
  const surface = outside(), state = enterLand(surface, entrance, hooks)
  assert.equal(state.cave.surface, surface)
  assert.equal(surface.entities.length, 1)
  assert.equal(state.map, state.cave.land.map)
  assert.ok(isOpen(state.map, state.player.x, state.player.y))
  assert.deepEqual([state.player.px, state.player.py], [mid(state.player.x), mid(state.player.y)])
  assert.equal(Math.abs(state.player.x - state.cave.stairs.x) + Math.abs(state.player.y - state.cave.stairs.y), 1, 'the way out is a step away')
  assert.equal(state.player.belt.chop, 1, 'what he carries came in with him')
  assert.ok(state.entities.length > 5, 'the clearings about are peopled')
  assert.ok(state.entities.every(e => isOpen(state.map, e.x, e.y)))
  assert.equal(restoreSurface(state).map, surface.map)
})

test('the world outside is where it was after a long trip: its doors, its signs and all else', () => {
  const surface = outside()
  Object.assign(surface, { signs: [{ x: 9, y: 9, title: 'Koivula', lines: ['Home.'] }], houseDoors: [{ x: 4, y: 12, label: 'house:wilds:4,12' }], caveEntrances: [{ x: 7, y: 5, label: 'wood:-1,0' }],
    coachStops: [{ x: 15, y: 3 }], arcs: [{ x0: 10, y0: 10, x1: 20, y1: 20, t: 0 }], gates: {}, lastBossTile: { x: 2, y: 2 } })
  const was = JSON.stringify({ ...surface, player: null, feedback: null })
  const state = enterLand(surface, entrance, hooks)
  walk(state, 1, 0, 60); walk(state, 0, 1, 70)
  const back = restoreSurface(state)
  assert.equal(JSON.stringify({ ...surface, player: null, feedback: null }), was)
  assert.deepEqual([back.signs, back.houseDoors], [surface.signs, surface.houseDoors])
  // and nothing of it is met with inside
  assert.deepEqual([state.signs ?? [], state.houseDoors ?? [], state.caveEntrances], [[], [], []])
})

test('a hatchet is wanted by whoever has nothing to fell a tree with that he can take up', () => {
  const { player } = outside({ belt: null })
  assert.equal(wantsHatchet(player), true)
  assert.equal(wantsHatchet(outside().player), false)
  player.inventory = [{ kind: 'weapon', payload: weaponContents('axe') }]
  assert.equal(wantsHatchet(player), true, 'an axe too heavy for him fells nothing')
  player.talents = ['heavy_steel']
  assert.equal(wantsHatchet(player), false, 'one he can lift, in the bag or not, is an axe')
})

test('standing still, nothing is done', () => {
  const state = enterLand(outside(), entrance, hooks), map = state.map
  tickLand(state, hooks)
  assert.equal(tickLand(state, hooks), null)
  assert.equal(state.map, map)
})

test('what is near him moves with him when the land is laid anew, and what he left behind is gone', () => {
  const state = enterLand(outside(), entrance, hooks)
  const left = { type: 'floating_item', x: state.player.x, y: state.player.y - 1, px: mid(state.player.x), py: mid(state.player.y - 1) }
  state.entities.push(left)
  walk(state, 1, 0, 20)
  // a wolf at his heels, on his own trail, and an arrow in the air
  const wolf = { type: 'npc', species: 'wolf', hp: 3, maxHp: 3, x: state.player.x - 3, y: state.player.y, px: mid(state.player.x - 3), py: mid(state.player.y), ai: { path: [{ x: state.player.x - 2, y: state.player.y }] } }
  state.entities.push(wolf)
  const arrow = { px: state.player.px + 40, py: state.player.py, dx: 280, dy: 0 }
  state.projectiles.push(arrow)
  const was = world(state, wolf), gap = arrow.px - wolf.px
  const moves = walk(state, 1, 0, 30)
  assert.ok(moves.some(m => m.dx !== 0), 'the map never moved')
  for (const m of moves) assert.ok(Array.isArray(m.was) && m.was !== state.map, 'the caller is given the map as it was, for the tile cache')
  assert.deepEqual(world(state, wolf), was, 'the wolf stands on the cell it stood on')
  assert.deepEqual([wolf.px, wolf.py], [mid(wolf.x), mid(wolf.y)])
  assert.equal(wolf.ai.path[0].x, wolf.x + 1)
  assert.equal(arrow.px - wolf.px, gap)
  assert.ok(state.entities.includes(wolf))
  walk(state, 1, 0, 150)
  assert.ok(!state.entities.includes(left) && !state.entities.includes(wolf), 'things on forgotten land are still about')
  assert.ok(state.entities.every(e => isOpen(state.map, e.x, e.y)), 'something stands in a tree')
  assert.ok(state.entities.length < 80, `${state.entities.length} things about`)
})

test('the way out goes with the door: from far out he walks back to it on open ground', () => {
  const state = enterLand(outside(), entrance, hooks)
  walk(state, 0, -1, 400)
  let steps = 0
  for (; steps < 200; steps++) {
    const path = pathOver(state.map, state.player, state.cave.stairs)
    assert.ok(path, 'no way to the way out')
    if (path.length === 1) break
    at(state, path[1].x, path[1].y)
    tickLand(state, hooks)
  }
  assert.ok(steps >= 96 && steps <= 121, `${steps} steps home`)
  assert.deepEqual({ x: state.player.x, y: state.player.y }, state.cave.stairs)
  // and it is told how far he was, and how far it was home
  const [far, back] = leaveLine(state).match(/\d+/g).map(Number)
  assert.ok(far > 380 && far < 420, `told ${far} paces out`)
  assert.equal(back, steps)
})

test('stepping in and out again says nothing of paces', () => {
  const state = enterLand(outside(), entrance, hooks)
  tickLand(state, hooks)
  assert.doesNotMatch(leaveLine(state), /\d/)
})

test('whoever follows him finds the trail he has just cut', () => {
  const state = enterLand(outside(), entrance, hooks), from = { x: state.player.x, y: state.player.y }
  walk(state, 0, -1, 4)
  buildNavGrid(state.map)   // (somebody has looked for a way before the next trees fall)
  walk(state, 0, -1, 8)
  const path = findPath(buildNavGrid(state.map), from.x, from.y, state.player.x, state.player.y)
  assert.ok(path, 'the pathfinder still sees trees where he cut')
})

test('what he gathers is saved within five seconds, however fast the logs come, and not when there is nothing new', () => {
  const state = enterLand(outside(), entrance, hooks), saves = []
  for (let t = 0; t < 30; t += 0.1) {
    if (t < 12) noteUnsaved(state)   // a log with every step
    if (saveDue(state, 0.1)) saves.push(t)
  }
  assert.ok(saves.length >= 2 && saves.length <= 4, `${saves.length} saves`)
  assert.ok(saves.at(-1) >= 12 && saves.at(-1) <= 17.1, `the last log was saved at ${saves.at(-1).toFixed(1)} s`)
  // the first log after a quiet spell need not wait
  noteUnsaved(state)
  assert.equal(saveDue(state, 0.1), true)
  assert.equal(saveDue(state, 0.1), false)
})

test('a screen needs no fog of war where all it shows of the wood holds still', () => {
  for (const [name, w, h] of [['a phone', 844, 390], ['a large phone', 932, 430], ['the largest tablet', 1366, 1024]]) assert.equal(holdsStill(w, h), true, name)
  // (24 cells of 32 px each way from him is all that never changes)
  assert.equal(holdsStill(1536, 800), true)
  assert.equal(holdsStill(1920, 1080), false, 'a large touch screen')
  assert.equal(holdsStill(800, 1600), false, 'or a tall one')
})

test('by night the lamps give light: by the thicket, by the wood\'s own door, and in a copy of the thicket', () => {
  const lampsAt = state => lightSources(state).map(l => [(l.px - 20) / S, (l.py - 10) / S])
  const surface = outside()
  assert.deepEqual(lampsAt(surface), [])
  surface.coves = [{ x: 3, y: 3 }, { x: 7, y: 5, solid: true, lamps: [[-1, 2], [1, 2]] }]
  assert.deepEqual(lampsAt(surface), [[6, 7], [8, 7]])
  const state = enterLand(surface, entrance, hooks), { x, y } = state.cave.stairs
  assert.deepEqual(lampsAt(state).filter(([lx]) => Math.abs(lx - x) < 3), [[x - 1, y], [x + 1, y]])
  assert.match(state.map[y][x - 1].overlay, /lamp_lit/)
  assert.match(state.map[y][x + 1].overlay, /lamp_lit/)
  // (and they go with the door)
  walk(state, 1, 0, 200)
  const doors = state.cave.land.doors.map(d => [d.X - state.cave.land.ox, d.Y - state.cave.land.oy])
  assert.deepEqual(lampsAt(state).slice(0, 2 * doors.length), doors.flatMap(([dx, dy]) => [[dx - 1, dy], [dx + 1, dy]]))
})
