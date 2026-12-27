// Over into the cove's lands and back in the running game (renderer/endless/
// session.js crossOver, crossBack): he and all that is about him go on on the
// other side as they were, and whoever stands outside in sight goes along, and
// is outside again when he is.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossOver, crossBack, makeAhead, tickLand, sendHome, leaveLine, outsideChanged } from '../renderer/endless/session.js'
import { sideOf, gateOf, footOf, coveFoot, PLACES } from '../renderer/endless/cove.js'
import { underRoof } from '../renderer/systems/cave.js'
import { adoptLead, ensureParty, joinMember } from '../renderer/systems/party.js'
import { makeWorld, getPiece, exportWorld } from '../renderer/wilds/world.js'
import { enterWilds, tickWilds, snapshotWilds, settled } from '../renderer/wilds/session.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { makePlayer, weaponContents } from '../renderer/systems/entities.js'
import { makeFeedback, addFloat } from '../renderer/systems/feedback.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'
import { keyOf } from '../renderer/endless/land.js'
import { doorLamps } from '../renderer/endless/lamps.js'
import { buildNavGrid, findPath, tickNav } from '../renderer/systems/nav.js'
import { isOpen } from './helpers/woodcutter.js'

const S = 32, mid = t => t * S + S / 2
const buildEntities = (spawns, map, depth) => spawns.map(({ kind, ...s }) => ({ ...s, type: kind, lootDepth: depth, hp: 3, maxHp: 3, px: mid(s.x), py: mid(s.y) }))
const quiet = fn => { const warn = console.warn; console.warn = () => {}; try { return fn() } finally { console.warn = warn } }
const view = { w: 844 / 64, h: 390 / 64 }

// (the window may show the thicket too: that is all trees)
const coveIn = state => state.coves.find(c => !c.solid)
// A game in the Wilds of `seed`, the hero at the foot of the cove's gap, nobody else about.
// (The pieces of a world are made once: each game has copies of its own.)
const made = new Map()
const pieces = { take(args) { const key = JSON.stringify(args); if (!made.has(key)) made.set(key, generatePiece(...args)); return structuredClone(made.get(key)) } }
function outside(seed = 11, { empty = true } = {}) {
  const world = Object.assign(makeWorld(null, { seed }), { source: pieces })
  const state = { level: 20, player: { ...makePlayer(1, 1), facing: 'west', belt: weaponContents('hatchet') }, theme: { fogAlpha: 0.5 }, entities: [], caveInstances: {}, feedback: makeFeedback(), weather: { t: 4, dayCycle: true }, run: {},
    projectiles: [], fireZones: [], zones: [], lightning: [], strikes: [], shockwaves: [], hitEffects: [], arcs: [] }
  quiet(() => {
    const [wx, wy] = PLACES.find(([x, y]) => getPiece(world, x, y).cove)
    const { x, y, outer } = getPiece(world, wx, wy).cove
    enterWilds(state, world, { X: wx * PIECE + x + outer + 3, Y: wy * PIECE + y }, { buildEntities })
  })
  if (empty) state.entities = []
  const cove = coveIn(state)
  return { state, world, cove }
}
const put = (state, x, y, off = 0) => Object.assign(state.player, { x, y, px: mid(x) + off, py: mid(y) + off / 2 })
const over = (state, world, cove, endless, x, y, off = 0) => { put(state, x, y, off); return crossOver(state, { cove, endless }, { world, seed: 5, buildEntities, view }) }
const where = (state, world, e) => ({ X: e.x + (state.cave?.land.ox ?? world.origin.wx * PIECE), Y: e.y + (state.cave?.land.oy ?? world.origin.wy * PIECE) })
const wolf = (x, y, more = {}) => ({ type: 'wolf', x, y, px: mid(x), py: mid(y), hp: 5, maxHp: 5, home: { x: x + 2, y }, path: [{ x: x - 1, y }, { x: x - 2, y }], wildsKey: '-1,-1', wildsIx: 1000, ...more })
// (he walks without anything in his way; `state` ticks as in game.js)
function walk(state, dx, dy, n) {
  for (let i = 0; i < n; i++) {
    const { player } = state, c = state.map[player.y + dy][player.x + dx]
    if (!isOpen(state.map, player.x + dx, player.y + dy)) Object.assign(c, { tile: 1, overlay: null })
    put(state, player.x + dx, player.y + dy)
    tickLand(state, { buildEntities, fog: false })
  }
}

test('a game in the Wilds knows where the cove on its map lies', () => {
  const { state, cove } = outside()
  assert.equal(state.coves.filter(c => !c.solid).length, 1)
  assert.equal(state.map[cove.y][cove.x].tile, 1)
  assert.equal(sideOf(cove, state.player.x - cove.x, state.player.y - cove.y), 'out')
  assert.ok(!state.caveEntrances.some(e => e.label === cove.label), 'it is walked into like land, not like a cave')
})

test('he goes over as he stands, to the pixel, with all that is under way', () => {
  const { state, world, cove } = outside(), { player } = state
  state.projectiles.push({ px: 100, py: 60, dx: 1, dy: 0 })
  state.fireZones.push({ age: 1, tiles: [{ x: 9, y: 9 }] })
  addFloat(state.feedback, { px: 500, py: 300, text: '+1', kind: 'gain' })
  state.shake = 3
  const { state: inside, was, dx, dy } = over(state, world, cove, 'plains', gateOf(cove).x, cove.y, 7)
  assert.equal(was, state.map)
  assert.equal(inside.player, player, 'he is the same body')
  assert.deepEqual([player.px - mid(player.x), player.py - mid(player.y), player.facing], [7, 3.5, 'west'])
  assert.deepEqual(where(inside, world, player), { X: world.origin.wx * PIECE + gateOf(cove).x, Y: world.origin.wy * PIECE + cove.y })
  assert.deepEqual([dx % 16, dy % 16].map(Math.abs), [0, 0], 'the pictures of the ground cannot move along')
  assert.equal(inside.projectiles[0].px, 100 + dx * S)
  assert.deepEqual(inside.fireZones[0].tiles, [{ x: 9 + dx, y: 9 + dy }])
  assert.equal(inside.feedback.floats[0].px, 500 + dx * S)
  assert.deepEqual([inside.shake, inside.weather.t, inside.level], [3, 4, 20])
  assert.equal(inside.map, inside.cave.land.map)
  assert.ok(!underRoof(inside), 'there is sky over it')
  assert.deepEqual([inside.caveEntrances, inside.signs, inside.houseDoors], [[], [], []])
  assert.deepEqual(doorLamps(inside), [], 'there are no lamps by the gap')
  // and back
  put(inside, player.x + 1, player.y, -5)
  const back = crossBack(inside, { view })
  assert.equal(back.state.map, was)
  assert.equal(back.was, inside.map)
  assert.equal(back.state.cave, undefined)
  assert.equal(back.state.player, player)
  assert.deepEqual([player.x, player.y, player.px], [gateOf(cove).x + 1, cove.y, mid(gateOf(cove).x + 1) - 5])
  assert.equal(back.state.projectiles[0].px, 100)
  assert.equal(back.state.feedback.floats[0].px, 500)
  assert.deepEqual([back.state.signs, back.state.caveInstances], [state.signs, {}])
})

test('only by ground that leads out does he come out', () => {
  const { state, world, cove } = outside()
  const { state: inside } = over(state, world, cove, 'plains', gateOf(cove).x, cove.y)
  assert.equal(crossBack(inside, { view }), null)
  put(inside, inside.player.x - 3, inside.player.y)
  assert.equal(crossBack(inside, { view }), null)
})

test('his party goes with him, each where they stood', () => {
  const { state, world, cove } = outside()
  ensureParty(state); joinMember(state, 'ranged'); joinMember(state, 'magic')
  const x = gateOf(cove).x, y = cove.y, { ranged, magic } = state.party.members
  Object.assign(ranged, { x: x + 1, y, px: mid(x + 1), py: mid(y) }); Object.assign(magic, { x: x + 2, y, px: mid(x + 2) + 4, py: mid(y) })
  const { state: inside, dx, dy } = over(state, world, cove, 'plains', x, y)
  assert.equal(adoptLead(inside), false, 'nobody is set down anew')
  assert.deepEqual([ranged.x, ranged.y, magic.px], [x + 1 + dx, y + dy, mid(x + 2) + 4 + dx * S])
  // out again with one of them left deep in the plain: he is set down by the other two
  put(inside, inside.player.x + 1, inside.player.y)
  Object.assign(magic, { x: magic.x - 30, px: magic.px - 30 * S })
  const { state: back } = crossBack(inside, { view })
  assert.equal(adoptLead(back), false)
  assert.deepEqual([ranged.x, ranged.y], [x + 1, y])
  assert.ok(Math.max(Math.abs(magic.x - back.player.x), Math.abs(magic.y - back.player.y)) <= 4, `left at ${magic.x},${magic.y}`)
  assert.ok(isOpen(back.map, magic.x, magic.y))
})

test('whoever stands outside in sight goes along, and is outside again when he is', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const near = wolf(x + 6, y), far = wolf(x + 60, y, { wildsIx: 1001 }), tale = wolf(x + 5, y, { taleKey: 'elk', wildsIx: 1002 }), chest = { type: 'chest', x: x + 4, y, px: mid(x + 4), py: mid(y) }
  state.entities = [near, far, tale, chest]
  const { state: inside, dx } = over(state, world, cove, 'plains', x, y)
  assert.ok(inside.entities.includes(near) && inside.entities.includes(chest))
  assert.deepEqual([near.x, near.px, near.home.x, near.path[1].x], [x + 6 + dx, mid(x + 6 + dx), x + 8 + dx, x + 4 + dx])
  // (one far off stays where he is, and so does whoever has a part in a tale: it goes by the world's own places)
  assert.deepEqual(inside.cave.surface.entities, [far, tale])
  assert.equal(far.x, x + 60)
  // the wolf comes two steps nearer, and he steps out again
  Object.assign(near, { x: near.x - 2, px: near.px - 2 * S })
  put(inside, inside.player.x + 1, inside.player.y)
  const { state: back } = crossBack(inside, { view })
  assert.deepEqual(new Set(back.entities), new Set([near, far, tale, chest]))
  assert.deepEqual([near.x, near.px, near.home.x, chest.x], [x + 4, mid(x + 4), x + 8, x + 4])
  assert.equal(near._outside, undefined)
})

test('one that ran after him into the plain and is there still when he steps out does not come up before his eyes', () => {
  // (it stood by the gap, and it stood where he does not see it from there; it is out on the plain)
  for (const [from, behind, far] of [[4, 32, view], [4, 50, view], [4, 32, { w: 25, h: 14 }], [18, 32, view]]) {
    const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y, hunter = wolf(x + from, y), chest = { type: 'chest', x: x + 3, y: y + 1, px: mid(x + 3), py: mid(y + 1) }
    state.entities = [hunter, chest]
    const { state: inside } = over(state, world, cove, 'plains', x, y), { player } = inside
    Object.assign(hunter, { x: player.x + 1 - behind, px: mid(player.x + 1 - behind) + 9 })
    put(inside, player.x + 1, player.y)
    const { state: back } = crossBack(inside, { view: far })
    assert.deepEqual(new Set(back.entities), new Set([hunter, chest]))
    assert.deepEqual([hunter.home.x, hunter._outside, chest.x, chest.y], [x + from + 2, undefined, x + 3, y + 1])
    assert.deepEqual([hunter.px, hunter.py], [mid(hunter.x), mid(hunter.y)])
    assert.ok(isOpen(back.map, hunter.x, hunter.y))
    if (from === 18) { assert.deepEqual([hunter.x, hunter.y], [x + 18, y], 'it is where it stood'); continue }
    assert.ok(Math.abs(hunter.x - player.x) > far.w + 1 || Math.abs(hunter.y - player.y) > far.h + 1, `it stands ${hunter.x - player.x},${hunter.y - player.y} from him`)
    // and it is where it was after him, as near as there is ground
    assert.ok(Math.hypot(hunter.x - (player.x - behind), hunter.y - player.y) <= 14, `it was ${behind} cells behind him, and is at ${hunter.x - player.x},${hunter.y - player.y}`)
  }
})

test('what he remembers of the ground about him he remembers in there too, though it is other ground', () => {
  const wide = { w: 1920 / 64, h: 1080 / 64 }
  for (const endless of ['plains', 'woods']) {
    const { state, world, cove } = outside(), x = endless === 'plains' ? gateOf(cove).x : cove.x, y = endless === 'plains' ? cove.y : cove.y + cove.high
    state.map.forEach((row, cy) => row.forEach((c, cx) => { c.explored = (cx + cy) % 3 > 0; c.visible = false }))
    put(state, x, y)
    const { state: inside, dx, dy } = crossOver(state, { cove, endless }, { world, seed: 5, buildEntities, view: wide })
    for (let ey = -17; ey <= 17; ey++) for (let ex = -30; ex <= 30; ex++) assert.equal(inside.map[y + ey + dy][x + ex + dx].explored, (x + ex + y + ey) % 3 > 0, `${endless}: ${ex},${ey} from him`)
  }
})

test('one at his heels stays there, however far they go and whatever becomes of the gap it came in by', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y, hunter = wolf(x + 2, y)
  state.entities = [hunter]
  const { state: inside } = over(state, world, cove, 'plains', x, y), { land } = inside.cave
  for (let n = 0; n < 200; n++) {
    walk(inside, -1, 0, 1)
    const { player } = inside
    assert.ok(inside.entities.includes(hunter), `gone after ${n + 1} paces, two cells from him`)
    Object.assign(hunter, { x: player.x + 2, y: player.y, px: mid(player.x + 2), py: mid(player.y) })
  }
  assert.ok(land.folds > 2 && !land.doors.includes(hunter._outside.door))
  // and when it has lost him, and he cannot see it any more, it is outside again
  Object.assign(hunter, { x: hunter.x + 30, px: hunter.px + 30 * S })
  Object.assign(inside.map[hunter.y][hunter.x], { tile: 1, overlay: null })
  const old = hunter._outside.door
  walk(inside, -1, 0, 26)
  // (and so by the gap he would come home to now, if that is near)
  if (inside.entities.includes(hunter)) {
    const { door } = hunter._outside
    assert.ok(door !== old && land.doors.includes(door), 'it stands on the plain where it lost him')
    assert.deepEqual([land.ox + hunter.x - door.X, land.oy + hunter.y - door.Y], [2, 0])
  }
  sendHome(inside)
  assert.deepEqual([hunter.x, hunter.y], [x + 2, y])
  assert.equal(inside.cave.surface.entities.filter(e => e === hunter).length, 1)
})

test('a tree of the world outside he felled from inside is a way for whoever walks there', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  Object.assign(state.map[y + 3][x + 3], { tile: 0, overlay: 'ow_tree_small' })
  const grid = s => { const nav = buildNavGrid(s.map); return nav.walk?.[(y + 3) * s.map[0].length + x + 3] ?? !!findPath(nav, x + 1, y, x + 3, y + 3) }
  assert.ok(!grid(state))
  const { state: inside } = over(state, world, cove, 'plains', x, y), t = { x: inside.player.x + 3, y: inside.player.y + 3 }
  while (!isOpen(inside.map, t.x, t.y)) harvest(inside.map, t.x, t.y, { chop: 2 })
  tickLand(inside, { buildEntities, fog: false })
  put(inside, inside.player.x + 1, inside.player.y)
  assert.ok(grid(crossBack(inside, { view }).state))
})

test('one that is slain in there is gone from the world, one that was only left behind is not', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const slain = wolf(x + 6, y, { wildsIx: 1 }), left = wolf(x + 5, y + 2, { wildsIx: 2 })
  state.entities = [slain, left]
  const { state: inside } = over(state, world, cove, 'plains', x, y)
  inside.entities = inside.entities.filter(e => e !== slain)
  // it runs after him into the plain, and loses him
  Object.assign(left, { x: left.x - 22, px: left.px - 22 * S })
  walk(inside, -1, 0, 260)
  // (it stands outside again, and so by the gap he comes home to, once he is near it)
  const { land } = inside.cave
  walk(inside, 1, 0, 45)
  assert.ok(land.folds > 2 && inside.entities.includes(left))
  const { door: gap } = left._outside
  assert.ok(land.doors.includes(gap))
  assert.deepEqual([land.ox + left.x - gap.X, land.oy + left.y - gap.Y], [5, 2])
  sendHome(inside)
  assert.deepEqual(inside.cave.surface.entities, [left])
  assert.deepEqual([left.x, left.y, left.px, left.home.x], [x + 5, y + 2, mid(x + 5), x + 7], 'it is back where it was')
  assert.equal(left._outside, undefined)
})

test('at the gap he comes home to stands who stood there', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const chest = { type: 'chest', x: x + 5, y, px: mid(x + 5), py: mid(y) }, elk = wolf(x + 7, y + 1)
  state.entities = [chest, elk]
  const { state: inside } = over(state, world, cove, 'plains', x, y), { land } = inside.cave
  walk(inside, -1, 0, 300)
  assert.ok(land.folds > 3)
  walk(inside, 1, 0, 45)
  const { door } = elk._outside, at = e => ({ X: land.ox + e.x - door.X, Y: land.oy + e.y - door.Y })
  assert.ok(land.doors.includes(door))
  assert.deepEqual([at(chest), at(elk)], [{ X: 5, Y: 0 }, { X: 7, Y: 1 }], 'five and seven cells out of the new gap')
  // he goes out there, and finds them outside
  put(inside, door.X - land.ox + 1, door.Y - land.oy)
  tickLand(inside, { buildEntities, fog: false })
  const { state: back } = crossBack(inside, { view })
  assert.deepEqual(back.entities.filter(e => e === chest || e === elk).map(e => [e.x, e.y]), [[x + 5, y], [x + 7, y + 1]])
  assert.deepEqual([back.player.x, back.player.y], [x + 1, y])
})

test('coming back to a gap he never lost he finds who stood by it, however far he was', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const axe = { type: 'floating_item', x: x + 3, y: y + 1, px: mid(x + 3), py: mid(y + 1), progress: 1 }
  state.entities = [axe]
  const { state: inside } = over(state, world, cove, 'plains', x, y), { land } = inside.cave, [gap] = land.doors
  // so far that nothing by the gap is kept in mind, and the way home is still the one he came
  walk(inside, -1, 0, 90)
  assert.ok(land.folds === 0 && !inside.entities.includes(axe))
  assert.deepEqual(inside.cave.surface.entities, [axe])
  walk(inside, 1, 0, 80)
  assert.ok(inside.entities.includes(axe), 'it is not there when he is back')
  assert.deepEqual([land.ox + axe.x - gap.X, land.oy + axe.y - gap.Y], [3, 1])
  assert.deepEqual(inside.cave.surface.entities, [])
})

test('one of the plain that is at his heels as he steps out comes out with him; the plain\'s others stay', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const { state: inside } = over(state, world, cove, 'plains', x, y)
  const { player } = inside, bear = { type: 'bear', x: player.x - 1, y: player.y, px: mid(player.x - 1), py: mid(player.y), hp: 9 }, deer = { type: 'deer', x: player.x - 30, y: player.y, px: 0, py: 0, hp: 2 }
  inside.entities.push(bear, deer)
  put(inside, player.x + 1, player.y)
  const { state: back } = crossBack(inside, { view })
  assert.ok(back.entities.includes(bear) && !back.entities.includes(deer))
  assert.deepEqual([bear.x, bear.y], [x - 1, y])
})

test('hacking in: a step back he is out again; and from far in he comes out as he stands, where he went in', () => {
  for (const seed of [11, 91, 5]) {
    const { state, world, cove } = outside(seed)
    // straight in from the south
    const x = cove.x
    let y = cove.y + cove.high + 1
    for (let up = 0; up < cove.high && !isOpen(state.map, x, y); up++) y++
    while (sideOf(cove, x - cove.x, y - cove.y) !== 'ring') { y--; if (!isOpen(state.map, x, y)) { const t = resolveHarvest(state.map, x, y); while (!isOpen(state.map, x, y)) harvest(state.map, t.x, t.y, { chop: 2 }) } }
    const { state: inside } = over(state, world, cove, 'woods', x, y), { land } = inside.cave
    put(inside, inside.player.x, inside.player.y + 1)
    const out = crossBack(inside, { view })
    assert.deepEqual([out.state.player.x, out.state.player.y], [x, y + 1])
    out.state.fireZones.push({ age: 1, tiles: [{ x, y }] })
    const again = over(out.state, world, cove, 'woods', x, y).state
    assert.equal(again.fireZones.length, 1)
    walk(again, 0, -1, 140)
    assert.ok(again.cave.land.folds > 0 && again.cave.land !== land)
    // home, a step at a time, by the way that was laid for him
    const { player } = again, w = again.map.length
    let home = null
    for (let n = 0; n < 200 && !home; n++) {
      const { x: ex, y: ey } = again.cave.stairs, from = ey * w + ex, came = new Map([[from, from]]), queue = [from]
      for (const k of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cx = k % w + dx, cy = Math.floor(k / w) + dy, j = cy * w + cx; if (isOpen(again.map, cx, cy) && !came.has(j)) { came.set(j, k); queue.push(j) } }
      const next = came.get(player.y * w + player.x)
      assert.ok(next !== undefined, 'there is no way home')
      put(again, next % w, Math.floor(next / w), 5)
      tickLand(again, { buildEntities, fog: false })
      home = crossBack(again, { view })
    }
    assert.ok(home, 'he is not home yet')
    assert.ok(home.state.map === state.map)
    assert.ok(home.state.player === player, 'he is the same body')
    assert.deepEqual([player.px - mid(player.x), player.py - mid(player.y)], [5, 2.5], 'and has gone over to the pixel')
    assert.deepEqual([home.dx % 16, home.dy % 16].map(Math.abs), [0, 0], 'the pictures of the ground cannot move along')
    assert.ok(isOpen(state.map, player.x, player.y))
    assert.equal(sideOf(cove, player.x - cove.x, player.y - cove.y), 'out')
    assert.ok(Math.hypot(player.x - x, player.y - y) <= 2, `he comes out ${player.x - x},${player.y - y} from there`)
    assert.deepEqual(doorLamps(again), [], 'and there were no lamps')
  }
})

test('nothing of it gets into the record of the world but what he did there', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const key = `${Math.floor((world.origin.wx * PIECE + x) / PIECE)},${Math.floor((world.origin.wy * PIECE + y) / PIECE)}`
  const spawns = getPiece(world, ...key.split(',').map(Number)).spawns
  state.entities = spawns.map((s, ix) => ({ type: s.kind, x: s.x + PIECE, y: s.y + PIECE, px: mid(s.x + PIECE), py: mid(s.y + PIECE), hp: 1, wildsKey: key, wildsIx: ix }))
  const record = s => { const { records } = snapshotWilds(s, world); return JSON.stringify(records[key]) }
  const before = record(state)
  const { state: inside } = over(state, world, cove, 'plains', x, y)
  walk(inside, -1, 0, 120)
  put(inside, inside.cave.stairs.x, inside.cave.stairs.y)
  tickLand(inside, { buildEntities, fog: false })
  const { state: back } = crossBack(inside, { view })
  assert.equal(record(back), before)
})

test('a game saved in there has it that he slew one of the world outside, or felled a tree of it; else there is nothing to save of that world', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y
  const wx = Math.floor((world.origin.wx * PIECE + x) / PIECE), wy = Math.floor((world.origin.wy * PIECE + y) / PIECE), key = `${wx},${wy}`
  const [left, top] = [(wx - world.origin.wx) * PIECE, (wy - world.origin.wy) * PIECE]
  // (every spawn of the piece, two of them by the gap)
  state.entities = getPiece(world, wx, wy).spawns.map((s, ix) => ({ type: s.kind, x: left + s.x, y: top + s.y, px: mid(left + s.x), py: mid(top + s.y), hp: 1, maxHp: 1, wildsKey: key, wildsIx: ix }))
  const [slain, spared] = state.entities, gone = s => snapshotWilds(s, world).records[key].gone
  Object.assign(slain, { x: x + 4, y, px: mid(x + 4), py: mid(y) }); Object.assign(spared, { x: x + 5, y, px: mid(x + 5), py: mid(y) })
  Object.assign(state.map[y + 3][x + 3], { tile: 0, overlay: 'ow_tree_small' })
  assert.deepEqual(gone(state), [])
  const { state: inside } = over(state, world, cove, 'plains', x, y)
  walk(inside, -1, 0, 3)
  assert.ok(inside.entities.includes(spared))
  assert.equal(outsideChanged(inside), false)
  assert.deepEqual(gone(inside), [], 'those who came along are not gone')
  inside.entities = inside.entities.filter(e => e !== slain)
  assert.equal(outsideChanged(inside), true)
  assert.deepEqual(gone(inside), [0])
  assert.equal(outsideChanged(inside), false, 'it is saved now')
  walk(inside, 1, 0, 3)
  const t = { x: inside.player.x + 3, y: inside.player.y + 3 }
  while (!isOpen(inside.map, t.x, t.y)) harvest(inside.map, t.x, t.y, { chop: 2 })
  tickLand(inside, { buildEntities, fog: false })
  assert.equal(outsideChanged(inside), true)
  assert.ok(snapshotWilds(inside, world).records[key].felled.includes(`${x + 3 - left},${y + 3 - top}`))
  // (far off all who are left stand outside again: that is no news)
  walk(inside, -1, 0, 200)
  assert.equal(outsideChanged(inside), false)
})

test('his track stays on the ground out there, by whichever gap he came home, and is there when he comes in again', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y, X = world.origin.wx * PIECE + x, Y = world.origin.wy * PIECE + y
  const { state: inside } = over(state, world, cove, 'plains', x, y), { land } = inside.cave
  // (as far in as the ground is a copy of the world's outside)
  let deep = 0
  while (land.laid.get(keyOf(X - deep - 1, Y))?.cell) deep++
  assert.ok(deep >= Math.ceil(view.w), `only ${deep} cells of the lane are the world's`)
  tickLand(inside, { buildEntities, fog: false })
  walk(inside, -1, 0, 260)
  assert.ok(land.folds > 3)
  // to the gap that is his way home now, and in at it from the plain
  const gate = land.doors.at(-1)
  put(inside, gate.X - land.ox - deep - 1, gate.Y - land.oy)
  land.trod = null
  tickLand(inside, { buildEntities, fog: false })
  walk(inside, 1, 0, deep + 2)
  const { state: back } = crossBack(inside, { view }), { trodden } = back, on = (dx, dy = 0) => trodden.get(keyOf(X + dx, Y + dy))
  for (let dx = -deep; dx <= 0; dx++) assert.ok(on(dx)?.to & 2, `no track ${-dx} cells in`)
  assert.deepEqual([on(-3).X, on(-3).Y, on(-3).fx], [X - 3, Y, -1])
  // (of the plain past that there is nothing out here)
  for (const t of trodden.values()) assert.ok(isOpen(back.map, t.X - X + x, t.Y - Y + y) && t.X - X >= -deep, `a track at ${t.X - X},${t.Y - Y} from the gap`)
  const { state: again } = over(back, world, cove, 'plains', x, y)
  tickLand(again, { buildEntities, fog: false })
  for (const [key, t] of trodden) assert.equal(again.cave.land.track.get(key)?.to & t.to, t.to)
  // hacking in he leaves it be
  const { state: wood } = over({ ...back }, world, cove, 'woods', cove.x, cove.y + cove.high)
  assert.equal(wood.cave.land.track, null)
  assert.equal(wood.cave.surface.trodden, trodden)
})

test('nothing of the plain comes up before his eyes as he steps over, however wide his screen', () => {
  const wide = { w: 1500 / 64, h: 800 / 64 }
  let things = 0
  for (const seed of [11, 91]) for (let n = 0; n < 12; n++) {
    const { state, world, cove } = outside(seed)
    put(state, gateOf(cove).x, cove.y)
    const { state: inside } = crossOver(state, { cove, endless: 'plains' }, { world, seed: n, buildEntities, view: wide }), { player } = inside
    things += inside.entities.length
    for (const e of inside.entities) assert.ok(Math.abs(e.x - player.x) > wide.w || Math.abs(e.y - player.y) > wide.h, `a ${e.type} ${e.x - player.x},${e.y - player.y} from him`)
  }
  assert.ok(things > 50, `${things} things in all`)
})

test('coming out he is told how far he went only if there was more to it than met the eye', () => {
  const { state, world, cove } = outside(), { state: inside } = over(state, world, cove, 'plains', gateOf(cove).x, cove.y)
  walk(inside, -1, 0, 20)
  assert.equal(leaveLine(inside), null)
  walk(inside, -1, 0, 380)
  assert.match(leaveLine(inside), /^You walked 4\d\d paces out onto the plain, and 0 home\.$/)
  walk(inside, 1, 0, 20)
  assert.match(leaveLine(inside), /^You walked 4\d\d paces out onto the plain, and 20 home\.$/)
})

test('the plain is made while he comes to the gap, a little a frame, and is as the world stands when he steps in', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y, looks = s => JSON.stringify(s.map.map(row => row.map(c => [c.tile, c.skin, c.overlay ?? null, c.wayOut, c.explored])))
  const ahead = s => makeAhead(s, { world, seed: () => 5, view })
  put(state, x + 30, y)
  ahead(state)
  assert.equal(state.ahead, undefined, 'far off nothing is made')
  put(state, x + 8, y)
  let frames = 0, longest = 0
  for (; !state.ahead?.land; frames++) { const t = performance.now(); ahead(state); longest = Math.max(longest, performance.now() - t); assert.ok(frames < 200) }
  assert.ok(frames > 20, `made in ${frames} frames`)
  const { land } = state.ahead
  ahead(state)
  assert.equal(state.ahead.land, land, 'once')
  // a tree outside is felled meanwhile, and more of the ground seen
  Object.assign(state.map[y + 3][x + 4], { tile: 1, overlay: 'ow_stump', explored: true })
  Object.assign(state.map[y + 3][x + 5], { tile: 0, overlay: 'ow_tree_small', explored: false })
  Object.assign(state.map[y - 2][x - 3], { tile: 1, overlay: 'ow_stump' })   // (and one of the ring, beside the gap)
  const { state: inside } = over(state, world, cove, 'plains', x, y + 1)
  assert.equal(inside.cave.land, land)
  assert.equal(inside.cave.surface.ahead, undefined)
  assert.equal(looks(inside), looks({ map: over({ ...outside().state, map: state.map, coves: state.coves, entities: [] }, world, cove, 'plains', x, y + 1).state.map }), 'it is not the land that is made at once')
  assert.deepEqual([land.here, land.start], [where(inside, world, inside.player), where(inside, world, inside.player)])
  const stump = { ...inside.map[inside.player.y - 3][inside.player.x - 3] }
  assert.equal(stump.overlay, 'ow_stump')
  tickLand(inside, { buildEntities, fog: false })
  assert.deepEqual([land.home, land.track.size], [1, 1])
  assert.deepEqual(inside.map[inside.player.y - 3][inside.player.x - 3], stump, 'what he felled out there is no news in here')
  // he turns his phone meanwhile: it is made again, for what he sees now
  const { state: turned } = outside()
  put(turned, x + 8, y)
  for (let i = 0; i < 100; i++) ahead(turned)
  put(turned, x, y)
  const tall = crossOver(turned, { cove, endless: 'plains' }, { world, seed: 5, buildEntities, view: { w: view.h, h: view.w } }).state.cave.land
  assert.notDeepEqual(tall.door.form.box, land.door.form.box)
  // he turns away: nothing of it is kept
  const { state: other } = outside()
  put(other, x + 8, y); ahead(other)
  assert.ok(other.ahead)
  put(other, x + 40, y); ahead(other)
  assert.equal(other.ahead, undefined)
})

test('hacking in, or over the gap before it is done, he is where he should be all the same', () => {
  const { state, world, cove } = outside(), x = gateOf(cove).x, y = cove.y, ahead = s => makeAhead(s, { world, seed: () => 5, view })
  put(state, x + 4, y)
  for (let i = 0; i < 5; i++) ahead(state)
  assert.ok(state.ahead && !state.ahead.land)
  const { state: inside } = over(state, world, cove, 'plains', x, y)
  assert.ok(inside.cave.land.track && inside.map[0][0] && inside.map.at(-1).at(-1))
  put(inside, inside.player.x + 1, inside.player.y)
  const { state: back } = crossBack(inside, { view })
  for (let i = 0; i < 100; i++) ahead(back)
  assert.ok(back.ahead.land && back.ahead.land !== inside.cave.land, 'another plain at every visit')
  assert.equal(over(back, world, cove, 'woods', cove.x, cove.y + cove.high).state.cave.land.track, null)
})

test('a game left on the cove\'s ground is taken up beside it, and not in its land', () => {
  const { state, world, cove } = outside(), X = world.origin.wx * PIECE + cove.x, Y = world.origin.wy * PIECE + cove.y
  for (const [dx, dy] of [[cove.outer, 0], [0, 0], [-cove.outer, 0], [0, cove.outer], [0, 2 - cove.outer]]) {
    enterWilds(state, world, { X: X + dx, Y: Y + dy }, { buildEntities })
    const { x, y } = state.player, at = coveIn(state)
    assert.ok(isOpen(state.map, x, y))
    assert.equal(sideOf(at, x - at.x, y - at.y), 'out', `left at ${dx},${dy}`)
    assert.ok(Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= at.outer + 4)
  }
  const { X: fx, Y: fy } = coveFoot((wx, wy) => getPiece(world, wx, wy))
  assert.deepEqual([fx, fy], [X + cove.outer + 3, Y])
})

// ---- the window that has just moved (wilds/session.js tickWilds `frames`) -----------
// What is left for the frames after that may still be waiting when he goes over.
const frame = (state, world) => { tickNav(state.map); return tickWilds(state, world, 0.016, { buildEntities, frames: true }) }
// The window moved a piece away and back, he is at the cove, and nothing of it is done yet.
function justMoved() {
  const { state, world } = outside(11, { empty: false }), { x, y } = state.player, X = world.origin.wx * PIECE + x, Y = world.origin.wy * PIECE + y
  world.source = { ...pieces, open: pieces.take, ask() {}, scout() {}, walk() {}, noteWalk() {} }
  quiet(() => {
    for (const at of [[170, 120], [70, 120]]) { buildNavGrid(state.map); put(state, ...at); assert.ok(frame(state, world).recentred) }
  })
  put(state, X - world.origin.wx * PIECE, Y - world.origin.wy * PIECE)
  assert.ok(!settled(world) && state.map._navJob, 'something is still to be done')
  return { state, world, cove: coveIn(state) }
}

for (const frames of [0, 3]) test(`the window moved ${frames} frames before he went over, and he fells a tree of the world from inside: its ways, its creatures and its stump are kept`, () => {
  const { state, world, cove } = justMoved()
  for (let i = 0; i < frames; i++) frame(state, world)
  const { map } = state, x = gateOf(cove).x, y = cove.y, tree = { x: x + 3, y: y + 3 }, waiting = [...world._waiting.keys()]
  Object.assign(map[tree.y][tree.x], { tile: 0, overlay: 'ow_tree_small' })
  assert.ok(waiting.length)
  const { state: inside } = over(state, world, cove, 'plains', x, y), t = { x: inside.player.x + 3, y: inside.player.y + 3 }
  while (!isOpen(inside.map, t.x, t.y)) harvest(inside.map, t.x, t.y, { chop: 2 })
  // (a save between the stroke and the look round that follows it)
  snapshotWilds(inside, world)
  tickLand(inside, { buildEntities, fog: false })
  put(inside, inside.player.x + 1, inside.player.y)
  const { state: back } = crossBack(inside, { view }), X = world.origin.wx * PIECE + tree.x, Y = world.origin.wy * PIECE + tree.y
  const wx = Math.floor(X / PIECE), wy = Math.floor(Y / PIECE), { records } = snapshotWilds(back, world)
  assert.ok(records[`${wx},${wy}`].felled.includes(`${X - wx * PIECE},${Y - wy * PIECE}`), 'the stump is in the save')
  // (nobody of a piece that was still waiting is written down as slain)
  for (const key of waiting) assert.deepEqual(records[key]?.gone ?? [], [], key)
  for (let n = 0; !settled(world); n++) { assert.ok(n < 900); frame(back, world) }
  const now = buildNavGrid(map), anew = buildNavGrid(map.map(row => row.slice()))
  assert.ok(now.walk.every((v, i) => v === anew.walk[i]) && now.clear.every((v, i) => v === anew.clear[i]), 'the ways are those of the map as it is')
  for (const key of waiting) assert.ok(getPiece(world, ...key.split(',').map(Number)).spawns.every((s, ix) => back.entities.some(e => e.wildsKey === key && e.wildsIx === ix)), `the creatures of ${key}`)
})
