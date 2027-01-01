// The switch across a fixed mouth (renderer/pocket/mouth-session.js): one
// outside, a deep for each region, the same cells over each region's zone.
// A small pocket made by hand for speed: an outside 200 x 120 with two fields
// north of the city (west and east, each 96 x 64, a body as wide as its entrance), each opening onto a blank
// deep 240 along and 160 deep, built as deep-parts.js builds one: its mouth
// the field's width, barrier beside it and in the pad, and its zone the
// outside's own cells.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { makeMouths, exploreMaps, putParty } from '../renderer/pocket/mouth-session.js'
import { enterPocket, tickPocket, pocketWhere, sceneryAt } from '../renderer/pocket/session.js'
import { mouthTopology } from '../renderer/pocket/mouth.js'
import { TILE, maybeComputeOpenSight } from '../renderer/systems/entities.js'
import { harvest } from '../renderer/systems/lumber.js'
import { takeDirtyTiles, markTileDirty, tileVersion } from '../renderer/systems/tile-dirty.js'
import { passable, findPath, buildNavGrid } from '../renderer/systems/nav.js'
import { makeParty, joinMember, followerKeys } from '../renderer/systems/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const W = 200, H = 120
const BOXES = { west: { x0: 2, y0: 2, x1: 97, y1: 65 }, east: { x0: 102, y0: 2, x1: 197, y1: 65 } }
const COLUMN = { west: 50, east: 150 }             // a column through each field
const SPAWN = { x: 100, y: 110 }                    // by the city, in no zone
const SMALL = { w: 1024, h: 693 }, WIDE = { w: 1920, h: 1080 }, HUGE = { w: 2560, h: 1440 }
const inBox = (b, x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1
const topologyOf = name => { const at = (x, y) => inBox(BOXES[name], x, y); return mouthTopology({ name, side: 'N', field: BOXES[name], body: { half: 47.5, deep: 64, share: 40 }, at, bodyAt: at, W, H, along: 240, depth: 160 }) }
const fieldOf = (x, y) => Object.keys(BOXES).find(n => inBox(BOXES[n], x, y))

const outsideMap = () => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) =>
  ({ tile: TILE.FLOOR, skin: fieldOf(x, y) ? `field_${(x * 7 + y * 3) % 5}` : `grass_${(x + y) % 3}` })))
// the deep: its own ground past the field's depth and in the mouth, barrier
// beside the mouth and in the pad, and the zone the outside's cells
function deepMap(T, outside, tag) {
  const map = Array.from({ length: T.h }, (_, y) => Array.from({ length: T.w }, (_, x) => {
    const { a, d } = T.adOf(x, y)
    const open = d >= T.mouth.length || (d >= 0 && a >= T.mouth.a0 && a <= T.mouth.a1)
    return open ? { tile: TILE.FLOOR, skin: `${tag}_${(x * 5 + y * 11) % 7}` } : { tile: TILE.WALL, skin: 'barrier' }
  }))
  const z = T.zoneBox
  for (let Y = z.Y0; Y <= z.Y1; Y++) for (let X = z.X0; X <= z.X1; X++) {
    const p = T.toDeep(X, Y)
    if (map[p.y]?.[p.x]) map[p.y][p.x] = outside[Y][X]
  }
  return map
}
function mk(prep) {
  const outside = { map: outsideMap(), w: W, h: H, spawn: { ...SPAWN }, signs: [{ x: 100, y: 70, title: 'West', lines: [] }] }
  prep?.(outside.map)
  const regions = Object.keys(BOXES).map(name => {
    const topology = topologyOf(name)
    return { name, topology, inside: { map: deepMap(topology, outside.map, name) } }
  })
  return makeMouths({ seed: 1, outside, regions })
}
const put = (b, x, y) => { b.x = x; b.y = y; b.px = x * 32 + 16; b.py = y * 32 + 16 }
function start(p) {
  const s = mkState(mkHero())
  s.party = makeParty(s.player)
  enterPocket(s, p)
  s.signs = p.outside.signs     // as game.js sets them
  tickPocket(s, p, SMALL)
  return s
}
const T = (p, name) => p.regions[name].topology
// the outside row of a field at depth d (side N: d counts up from the field's near row)
const rowAt = (name, d) => BOXES[name].y1 - d
const dOf = (s, p, name) => p.where === 'outside' ? BOXES[name].y1 - s.player.y : T(p, name).adOf(s.player.x, s.player.y).d
// one step north (away from the city) or south, ticked
function step(s, p, dy, view = SMALL) { put(s.player, s.player.x, s.player.y + dy); return tickPocket(s, p, view) }
// from the spawn's row up a field's column until the maps switch
function walkIn(s, p, name, view = SMALL) {
  put(s.player, COLUMN[name], rowAt(name, -20)); tickPocket(s, p, view)
  for (let k = 0; k < 80; k++) { const r = step(s, p, -1, view); if (r.switched) return r }
  return null
}
function walkOut(s, p, view = SMALL) {
  for (let k = 0; k < 400; k++) { const r = step(s, p, 1, view); if (r.switched) return r }
  return null
}
function digest(map) {
  const h = createHash('sha256')
  for (const row of map) for (const c of row) h.update(`${c.skin ?? ''}|${c.overlay ?? ''}|${c.deco ?? ''}|${c.tile}|${!!c.explored};`)
  return h.digest('hex')
}

test('walking in: one switch at the in line, by the offset; walking on: none', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  assert.equal(p.kind, 'mouth')
  assert.ok(s.map === p.outside.map && p.where === 'outside')
  const r = walkIn(s, p, 'west')
  assert.equal(r.switched, 'in')
  assert.ok(r.dx === t.offset.dx && r.dy === t.offset.dy, `${r.dx},${r.dy}`)
  assert.equal(p.where, 'west')
  assert.ok(s.map === p.regions.west.map && p.topology === t)
  const at = t.toDeep(COLUMN.west, rowAt('west', t.lines.in))
  assert.ok(s.player.x === at.x && s.player.y === at.y, 'at the in line, moved by the offset')
  assert.equal(dOf(s, p, 'west'), t.lines.in)
  for (let k = 0; k < 120; k++) assert.equal(step(s, p, -1).switched, null, `walking on, ${k}`)
  assert.equal(p.where, 'west')
})

test('walking back: out at the out line; standing between the lines keeps the map he is on', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  walkIn(s, p, 'west')
  for (let k = 0; k < 20; k++) step(s, p, -1)
  const r = walkOut(s, p)
  assert.equal(r.switched, 'out')
  assert.ok(r.dx === -t.offset.dx && r.dy === -t.offset.dy)
  assert.ok(p.where === 'outside' && s.map === p.outside.map)
  assert.equal(dOf(s, p, 'west'), t.lines.out)
  // between the lines: the outside's coming back in, the deep's going out
  assert.equal(step(s, p, -1).switched, null); assert.equal(dOf(s, p, 'west'), t.lines.out + 1)
  assert.equal(p.where, 'outside')
  assert.equal(step(s, p, -1).switched, 'in'); assert.equal(dOf(s, p, 'west'), t.lines.in)
  assert.equal(step(s, p, 1).switched, null); assert.equal(dOf(s, p, 'west'), t.lines.in - 1)
  assert.equal(p.where, 'west')
  assert.equal(step(s, p, 1).switched, 'out')
})

test('the window\'s size changes nothing: the same lines at every size, the size changing on the way', () => {
  const p = mk(), s = start(p), views = [WIDE, SMALL, HUGE]
  for (let round = 0; round < 3; round++) {
    put(s.player, COLUMN.west, rowAt('west', -5)); tickPocket(s, p, views[round])
    let r = null, k = 0
    while (!r?.switched) r = step(s, p, -1, views[k++ % 3])
    assert.equal(dOf(s, p, 'west'), T(p, 'west').lines.in)
    for (let j = 0; j < 30; j++) step(s, p, -1, views[j % 3])
    r = null
    while (!r?.switched) r = step(s, p, 1, views[k++ % 3])
    assert.equal(dOf(s, p, 'west'), T(p, 'west').lines.out)
  }
})

test('no cell of either map is written by a run of switches', () => {
  const p = mk(), s = start(p)
  const maps = () => [p.outside.map, p.regions.west.map, p.regions.east.map]
  const before = maps().map(digest)
  for (const name of ['west', 'east', 'west']) {
    assert.equal(walkIn(s, p, name).switched, 'in')
    for (let k = 0; k < 15; k++) step(s, p, -1)
    assert.equal(walkOut(s, p).switched, 'out')
  }
  const after = maps().map(digest)
  for (let i = 0; i < 3; i++) assert.equal(after[i], before[i], `map ${i}`)
})

test('keep is the zone, in the arrived map\'s cells', () => {
  const p = mk(), s = start(p), t = T(p, 'west'), z = t.zoneBox, deep = p.regions.west
  const r = walkIn(s, p, 'west')
  const k = r.keep
  assert.ok(k.x0 === z.X0 + r.dx && k.y0 === z.Y0 + r.dy && k.x1 === z.X1 + r.dx && k.y1 === z.Y1 + r.dy, JSON.stringify(k))
  assert.ok(k.x0 % 16 === 0 && (k.x1 + 1) % 16 === 0 && (k.y1 + 1) % 16 === 0, 'whole chunks')
  assert.equal(t.adOf(k.x0, k.y0).d, t.body.share - 1, 'its far edge the last row both maps hold')
  for (let y = k.y0; y <= k.y1; y++) for (let x = k.x0; x <= k.x1; x++)
    assert.ok(deep.map[y][x] === p.outside.map[y - r.dy][x - r.dx], `${x},${y}: one cell on both maps`)
  for (let j = 0; j < 10; j++) step(s, p, -1)
  const o = walkOut(s, p).keep
  assert.ok(o.x0 === z.X0 && o.y0 === z.Y0 && o.x1 === z.X1 && o.y1 === z.Y1, JSON.stringify(o))
})

test('crossing both lines in one frame still switches', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  put(s.player, COLUMN.west, rowAt('west', 2)); assert.equal(tickPocket(s, p, SMALL).switched, null)
  put(s.player, COLUMN.west, rowAt('west', 30))
  const r = tickPocket(s, p, SMALL)
  assert.equal(r.switched, 'in')
  assert.equal(dOf(s, p, 'west'), 30)
  const back = t.toDeep(COLUMN.west, rowAt('west', 2))
  put(s.player, back.x, back.y)
  assert.equal(tickPocket(s, p, SMALL).switched, 'out')
  assert.ok(s.player.x === COLUMN.west && s.player.y === rowAt('west', 2))
})

// (a region is a thing on the outside map that one walks round: mouth.js)
test('beside a field nobody is switched, however far past the lines; and who gets there from within is put out', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  const beside = (k, d) => { const c = t.cell(t.mouth.a1 + k, d); return { ...t.toOutside(c.x, c.y), c } }
  for (const k of [1, 2]) for (const d of [t.lines.in - 1, t.lines.in, 20, t.body.share - 1, t.mouth.length - 2]) {
    const q = beside(k, d)
    assert.ok(!t.inField(q.c.x, q.c.y))
    put(s.player, q.X, q.Y)
    assert.equal(tickPocket(s, p, SMALL).switched, null, `${k} beside, ${d} deep`)
    assert.equal(p.where, 'outside')
  }
  walkIn(s, p, 'west')
  const q = beside(1, 20)
  put(s.player, q.c.x, q.c.y)
  assert.equal(tickPocket(s, p, SMALL).switched, 'out')
  assert.ok(p.where === 'outside' && s.player.x === q.X && s.player.y === q.Y, 'onto the same cell')
})

test('a teleport into a deep by the rim, off the zone, keeps him there and throws nothing', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  walkIn(s, p, 'west')
  // along the deep's far end, d 3: barrier the outside's zone does not reach
  const c = t.cell(t.deep.along - 2, 3), o = t.toOutside(c.x, c.y)
  assert.ok(!t.zone(o.X, o.Y))
  put(s.player, c.x, c.y)
  assert.equal(tickPocket(s, p, SMALL).switched, null)
  assert.equal(p.where, 'west')
})

test('a follower left by the city ends beside the lead on walkable ground; one in the zone keeps its place', () => {
  const p = mk(), s = start(p)
  joinMember(s, 'ranged'); joinMember(s, 'magic')
  const [near, far] = followerKeys(s).map(k => s.party.members[k])
  put(s.player, COLUMN.west, rowAt('west', T(p, 'west').lines.in - 1)); tickPocket(s, p, SMALL)
  put(near, COLUMN.west + 1, rowAt('west', 5))
  put(far, SPAWN.x, SPAWN.y)
  const r = step(s, p, -1)
  assert.equal(r.switched, 'in')
  const was = { x: COLUMN.west + 1 + r.dx, y: rowAt('west', 5) + r.dy }
  assert.ok(near.x === was.x && near.y === was.y && near.px === was.x * 32 + 16, 'the near one where it stood')
  const lead = s.player, cheb = Math.max(Math.abs(far.x - lead.x), Math.abs(far.y - lead.y))
  assert.ok(cheb >= 1 && cheb <= 6, `beside the lead: ${cheb}`)
  assert.ok(s.map[far.y][far.x].tile === TILE.FLOOR && far.px === far.x * 32 + 16)
  // and on the way out, one left far up the mouth comes out beside him too,
  // though the outside's field is walkable where it stood (off the zone)
  for (let k = 0; k < 4; k++) step(s, p, -1)
  const t = T(p, 'west')
  put(far, lead.x, lead.y - 45)
  const o = t.toOutside(far.x, far.y)
  assert.ok(t.adOf(far.x, far.y).d === 55 && !t.zone(o.X, o.Y) && p.outside.map[o.Y][o.X].tile === TILE.FLOOR)
  assert.equal(walkOut(s, p).switched, 'out')
  const back = Math.max(Math.abs(far.x - lead.x), Math.abs(far.y - lead.y))
  assert.ok(back >= 1 && back <= 6 && s.map[far.y][far.x].tile === TILE.FLOOR, `beside the lead outside: ${back}`)
})

test('a thing in the zone crosses and is seen from both maps; a thing elsewhere stays with its map and is there on the way back', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  const inZone = { type: 'item', x: 0, y: 0 }, byCity = { type: 'item', x: 0, y: 0 }
  put(inZone, COLUMN.west - 3, rowAt('west', 20))
  put(byCity, SPAWN.x + 2, SPAWN.y)
  assert.ok(t.zone(inZone.x, inZone.y) && !t.zone(byCity.x, byCity.y))
  s.entities.push(inZone, byCity)
  const r = walkIn(s, p, 'west')
  assert.ok(s.entities.includes(inZone) && !s.entities.includes(byCity))
  assert.ok(p.kept.outside.includes(byCity))
  assert.ok(inZone.x === COLUMN.west - 3 + r.dx && inZone.y === rowAt('west', 20) + r.dy, 'at the same place on the deep')
  assert.ok(s.map[inZone.y][inZone.x] === p.outside.map[rowAt('west', 20)][COLUMN.west - 3])
  // one left deep in the region waits there
  const deep = { type: 'item', x: 0, y: 0 }
  put(deep, s.player.x, s.player.y - 100)
  s.entities.push(deep)
  assert.equal(walkOut(s, p).switched, 'out')
  assert.ok(s.entities.includes(inZone) && s.entities.includes(byCity) && !s.entities.includes(deep))
  assert.ok(inZone.x === COLUMN.west - 3 && inZone.y === rowAt('west', 20) && byCity.x === SPAWN.x + 2 && byCity.y === SPAWN.y)
  assert.ok(p.kept.west.includes(deep))
  // into the other region and back: it still waits in the west's deep
  assert.equal(walkIn(s, p, 'east').switched, 'in')
  assert.ok(p.kept.west.includes(deep) && !s.entities.includes(deep))
  for (let k = 0; k < 5; k++) step(s, p, -1)
  assert.equal(walkOut(s, p).switched, 'out')
  assert.ok(p.kept.west.includes(deep))
  assert.equal(walkIn(s, p, 'west').switched, 'in')
  assert.ok(s.entities.includes(deep) && !p.kept.west.includes(deep))
})

test('out of one region and into the other', () => {
  const p = mk(), s = start(p)
  walkIn(s, p, 'west')
  assert.equal(walkOut(s, p).switched, 'out')
  const r = walkIn(s, p, 'east'), t = T(p, 'east')
  assert.equal(r.switched, 'in')
  assert.ok(r.dx === t.offset.dx && r.dy === t.offset.dy)
  assert.ok(p.where === 'east' && s.map === p.regions.east.map && p.topology === t)
  assert.equal(pocketWhere(s, p).inside, true)
})

test('a shot in flight in the zone keeps its place on the screen; one out of every window is dropped', () => {
  const p = mk(), s = start(p)
  put(s.player, COLUMN.west, rowAt('west', T(p, 'west').lines.in - 1)); tickPocket(s, p, SMALL)
  const near = { px: s.player.px + 200, py: s.player.py - 90, dx: 3, dy: -1, damage: 1, friendly: true }
  const away = { px: (SPAWN.x + 40) * 32, py: (SPAWN.y + 5) * 32, dx: 1, dy: 0, damage: 1, friendly: true }
  s.projectiles.push(near, away)
  const rel = { x: near.px - s.player.px, y: near.py - s.player.py }
  assert.equal(step(s, p, -1).switched, 'in')
  assert.ok(s.projectiles.includes(near) && !s.projectiles.includes(away))
  assert.ok(near.px - s.player.px === rel.x && near.py - (s.player.py + 32) === rel.y, 'where it was from him')
  assert.ok(near.dx === 3 && near.dy === -1)
})

// (one can wade right by the strand's line: systems/wade.js)
test('the rings and drops about who wades keep their place on the screen', () => {
  const p = mk(), s = start(p)
  put(s.player, COLUMN.west, rowAt('west', T(p, 'west').lines.in - 1)); tickPocket(s, p, SMALL)
  const { px, py } = s.player
  s.water = { t: 3, drops: [{ px: px + 10, py, h: 2, v: 5, vx: 1 }], rings: [{ px: px - 6, py: py + 12, t: 0.1, wide: 4 }] }
  const { switched, dx, dy } = step(s, p, -1)
  assert.equal(switched, 'in')
  assert.deepEqual(s.water, { t: 3, drops: [{ px: px + 10 + dx * 32, py: py + dy * 32, h: 2, v: 5, vx: 1 }], rings: [{ px: px - 6 + dx * 32, py: py + 12 + dy * 32, t: 0.1, wide: 4 }] })
})

test('the scenery stands at one offset per map and the function is one for the run', () => {
  const p = mk(), s = start(p), t = T(p, 'west')
  const f = sceneryAt(p)
  const X = COLUMN.west, Y = rowAt('west', 12)
  const outside = f(X, Y)
  assert.ok(outside.offX === 0 && outside.offY === 0)
  walkIn(s, p, 'west')
  assert.ok(sceneryAt(p) === f)
  const q = t.toDeep(X, Y), o = f(q.x, q.y)
  assert.ok(q.x + o.offX === X && q.y + o.offY === Y, 'a zone cell stands at the same world tile on both maps')
  assert.ok(o.offX === -t.offset.dx && o.offY === -t.offset.dy)
  const far = f(5, 5)
  assert.ok(far.offX === o.offX && far.offY === o.offY, 'one offset for the whole deep')
  walkOut(s, p)
  assert.ok(sceneryAt(p) === f && f(X, Y).offX === 0)
})

test('sight: what is lit in the zone stays lit across the switch; the map left keeps no lit cell of its own; the arrived map needs no sweep', () => {
  const p = mk(), s = start(p), t = T(p, 'west'), out = p.outside.map
  put(s.player, COLUMN.west, rowAt('west', T(p, 'west').lines.in - 1)); tickPocket(s, p, SMALL)
  // lit: two cells of the zone, and one of the outside's own off it
  const Z = [out[rowAt('west', 5)][COLUMN.west], out[rowAt('west', 12)][COLUMN.west + 2]], own = out[SPAWN.y][SPAWN.x]
  assert.ok(!t.zone(SPAWN.x, SPAWN.y))
  const lit = [...Z, own]
  for (const c of lit) c.visible = true
  s.player._fovLit = lit; s.player._fovLitMap = out; s.player._fovMap = out
  assert.equal(step(s, p, -1).switched, 'in')
  assert.ok(Z.every(c => c.visible), 'the zone is lit on the frame after, as on the frame before')
  assert.ok(!own.visible, 'the outside\'s own is put out')
  assert.ok(s.player._fovLitMap === s.map && s.player._fovLit.length === 2 && s.player._fovLit.every(c => Z.includes(c)), 'and sight is told what is lit on the deep')
  assert.ok(s.player._fovMap !== s.map, 'sight is worked out again')
  let n = 0
  for (const row of s.map) for (const c of row) if (c.visible) n++
  assert.equal(n, 2, 'nothing else on the deep is lit')
  // and back: the zone's still lit, the deep's own put out
  const deepOwn = s.map[s.player.y - 60][s.player.x]
  deepOwn.visible = true
  s.player._fovLit = [...Z, deepOwn]; s.player._fovMap = s.map
  for (let k = 0; k < 2; k++) step(s, p, 1)
  assert.equal(p.where, 'outside')
  assert.ok(Z.every(c => c.visible) && !deepOwn.visible)
})

// (a phone has no fog of war out of doors: game.js wildsFog)
test('sight with no fog: every map is explored before he walks, and a switch goes over none of them', () => {
  const p = mk(), s = start(p)
  exploreMaps(p)
  for (const { map } of [p.outside, ...Object.values(p.regions)]) assert.ok(map.every(row => row.every(c => c.explored)))
  // a cell put back by hand would be explored again by any look at the whole map
  const far = p.regions.west.map[0][0]
  far.explored = false
  walkIn(s, p, 'west')
  maybeComputeOpenSight(s.map, s.player, 20, 14)
  assert.equal(far.explored, false)
  assert.ok(s.map === p.regions.west.map && s.map[s.player.y - 14][s.player.x + 20].visible, 'the window round him is in sight')
  walkOut(s, p)
  maybeComputeOpenSight(s.map, s.player, 20, 14)
  assert.ok(s.map === p.outside.map && s.map[s.player.y + 14][s.player.x - 20].visible, 'and on the outside again')
})

test('the outside\'s signs stay where they stand, and none is read in a deep', () => {
  const p = mk(), s = start(p), sign = p.outside.signs[0]
  for (const name of ['west', 'east']) {
    walkIn(s, p, name)
    assert.equal(s.signs.length, 0)
    walkOut(s, p)
    assert.ok(s.signs === p.outside.signs)
  }
  assert.ok(sign.x === 100 && sign.y === 70)
})

// The switch frame is to be a frame like any other: what a map costs the
// game the first time is paid when the maps are built.
test('every map has its path grids and followers\' fields from the start, and a switch hands the game each map\'s own', () => {
  const p = mk()
  for (const m of [p.outside, p.regions.west, p.regions.east]) assert.ok(m.map._nav && m.map._navWard)
  for (const k of ['outside', 'west', 'east']) assert.ok(p.fields[k]?.party?.field, k)
  const s = start(p)
  assert.ok(s._partyField === p.fields.outside.party, 'the outside\'s on entering')
  const outsideField = s._partyField
  walkIn(s, p, 'west')
  const nav = p.regions.west.map._nav
  assert.ok(s._partyField.nav === nav && s._slotFields.every(c => !c || c.nav === nav))
  assert.equal(s._partyField.field.dist.length, nav.w * nav.h)
  const deep = s._partyField
  s._flowFields = { chase: 1 }
  const chase = s._flowFields
  walkOut(s, p)
  assert.ok(s._partyField === outsideField, 'the outside\'s own on the way back')
  walkIn(s, p, 'west')
  assert.ok(s._partyField === deep && s._flowFields === chase, 'and the deep\'s, the chase fields too')
})

test('entering starts on the outside, at its spawn, with nothing kept', () => {
  const p = mk(), s = start(p)
  walkIn(s, p, 'west')
  p.kept.west.push({}); p.kept.outside.push({})
  enterPocket(s, p)
  assert.ok(p.where === 'outside' && s.map === p.outside.map && p.lastRegion === null)
  assert.ok(s.player.x === SPAWN.x && s.player.y === SPAWN.y)
  for (const k of Object.keys(p.kept)) assert.equal(p.kept[k].length, 0, k)
  assert.deepEqual(Object.keys(p.kept).sort(), ['east', 'outside', 'west'])
})

// What a map derives from cells that two maps share (the path grids, the
// followers' fields, the tile layer's marks) must follow a change made on
// either. A tree a player fells is the cell changed in place and
// markTileDirty on the map he stands on (systems/lumber.js).
const TREE = { tile: TILE.WALL, overlay: 'ow_tree_small', skin: 'grass_0' }
const treeAt = (p, name) => {          // a zone cell in the west field's column, as the outside's (X, Y)
  const t = T(p, name)
  for (let Y = rowAt(name, 12); Y > rowAt(name, 30); Y--) if (t.zone(COLUMN[name], Y)) return { X: COLUMN[name], Y }
  throw new Error('no zone cell')
}
const AWAY = { X: 100, Y: 100 }                    // by the city, in no zone
function mkTree() {
  let at, east
  const p = mk(m => {
    at = treeAt({ regions: { west: { topology: topologyOf('west') } } }, 'west')
    east = treeAt({ regions: { east: { topology: topologyOf('east') } } }, 'east')
    for (const c of [at, east, AWAY]) Object.assign(m[c.Y][c.X], TREE)
  })
  return { p, at, east }
}
const opened = (p, map, x, y) => { const g = map._nav; return g.walk[y * g.w + x] === 1 }

test('a tree felled in the mouth from the deep opens the way on the outside too', () => {
  const { p, at } = mkTree(), s = start(p), t = T(p, 'west'), d = t.toDeep(at.X, at.Y)
  assert.ok(p.outside.map[at.Y][at.X] === p.regions.west.map[d.y][d.x], 'one cell')
  assert.ok(!opened(p, p.outside.map, at.X, at.Y), 'a tree blocks it to begin with')
  walkIn(s, p, 'west')
  assert.ok(!opened(p, s.map, d.x, d.y))
  assert.ok(harvest(s.map, d.x, d.y, { chop: 3 }).felled)
  step(s, p, -1)                                   // the next frame's tick
  buildNavGrid(s.map)                              // (the map he stands on is rebuilt by the first to ask)
  assert.ok(opened(p, p.regions.west.map, d.x, d.y), 'the deep\'s own grid')
  assert.ok(opened(p, p.outside.map, at.X, at.Y), 'the outside\'s grid, made ready while he was away')
  assert.ok(p.fields.outside.party.nav === p.outside.map._nav, 'and its followers\' fields on it')
  walkOut(s, p)
  assert.ok(s.map === p.outside.map && s._partyField.nav === p.outside.map._nav)
  const nav = p.outside.map._nav
  assert.ok(passable(nav, at.X, at.Y, 1))
  assert.ok(findPath(nav, at.X, at.Y + 3, at.X, at.Y - 3, 1), 'a path through the stump')
})

test('and the other way round: felled on the outside, open in the deep', () => {
  const { p, at } = mkTree(), s = start(p), t = T(p, 'west'), d = t.toDeep(at.X, at.Y)
  put(s.player, COLUMN.west, rowAt('west', t.lines.in - 1)); tickPocket(s, p, SMALL)
  assert.ok(p.where === 'outside')
  assert.ok(harvest(s.map, at.X, at.Y, { chop: 3 }).felled)
  tickPocket(s, p, SMALL)
  buildNavGrid(s.map)
  assert.ok(opened(p, p.outside.map, at.X, at.Y))
  assert.ok(opened(p, p.regions.west.map, d.x, d.y), 'the deep\'s grid')
  assert.ok(p.fields.west.party.nav === p.regions.west.map._nav)
  walkIn(s, p, 'west')
  assert.ok(s._partyField.nav === p.regions.west.map._nav)
})

test('a cell elsewhere changed leaves the other maps\' grids as they are, and a switch builds nothing', () => {
  const p = mk(), s = start(p)
  const grids = [p.outside.map, p.regions.west.map, p.regions.east.map].map(m => m._nav)
  markTileDirty(p.outside.map, 100, 110)           // by the city: in no zone
  walkIn(s, p, 'west'); walkOut(s, p)
  assert.ok(p.regions.west.map._nav === grids[1] && p.regions.east.map._nav === grids[2])
  takeDirtyTiles(p.outside.map)
})

test('a change drawn on no frame before the switch is marked on the arrived map, in its cells', () => {
  const { p, at } = mkTree(), s = start(p), t = T(p, 'west'), d = t.toDeep(at.X, at.Y)
  put(s.player, COLUMN.west, rowAt('west', -5)); tickPocket(s, p, SMALL)
  takeDirtyTiles(p.outside.map)
  assert.ok(harvest(s.map, at.X, at.Y, { chop: 3 }).felled)   // marked; no frame draws it
  put(s.player, COLUMN.west, rowAt('west', t.lines.in)); tickPocket(s, p, SMALL)
  assert.ok(p.where === 'west')
  const marks = takeDirtyTiles(p.regions.west.map)
  assert.ok(marks && marks.some((v, i) => i % 2 === 0 && v === d.x && marks[i + 1] === d.y), 'the deep\'s mark at the cell')
  assert.equal(takeDirtyTiles(p.outside.map), null, 'the left map\'s were taken')
  // drawn before the switch: nothing is carried
  walkOut(s, p)
  takeDirtyTiles(p.outside.map); takeDirtyTiles(p.regions.west.map)
  walkIn(s, p, 'west')
  assert.equal(takeDirtyTiles(p.regions.west.map), null)
})

// A grid patched cell by cell is the grid a fresh build gives, element for element.
function sameAsFresh(map, what) {
  const kept = [map._nav, map._navWard]
  assert.ok(kept[0] && kept[1], `${what}: grids kept`)
  delete map._nav; delete map._navWard
  const fresh = [buildNavGrid(map), buildNavGrid(map, { ward: true })]
  for (let g = 0; g < 2; g++) {
    assert.equal(kept[g].w, fresh[g].w)
    let bad = 0
    for (let i = 0; i < fresh[g].walk.length; i++) if (kept[g].walk[i] !== fresh[g].walk[i] || kept[g].clear[i] !== fresh[g].clear[i]) bad++
    assert.equal(bad, 0, `${what}: ${bad} cells differ`)
  }
}

test('patched in place, every grid is the grid a fresh build gives: a fell in the zone (both maps) and outside it (one)', () => {
  const { p, at, east } = mkTree(), s = start(p), W_ = p.regions.west, E_ = p.regions.east
  const grids = [p.outside.map._nav, W_.map._nav, E_.map._nav]
  walkIn(s, p, 'west')
  const d = W_.topology.toDeep(at.X, at.Y)
  assert.ok(harvest(s.map, d.x, d.y, { chop: 3 }).felled)
  assert.ok(p.outside.map._nav === grids[0] && W_.map._nav === grids[1], 'the same grids, not new ones')
  sameAsFresh(p.outside.map, 'outside'); sameAsFresh(W_.map, 'west'); sameAsFresh(E_.map, 'east')
  // the other region's zone, felled from the outside
  walkOut(s, p)
  assert.ok(harvest(s.map, east.X, east.Y, { chop: 3 }).felled)
  sameAsFresh(p.outside.map, 'outside'); sameAsFresh(W_.map, 'west'); sameAsFresh(E_.map, 'east')
  assert.ok(opened(p, E_.map, ...Object.values(E_.topology.toDeep(east.X, east.Y))))
  // outside every zone: that map only
  const west = W_.map._nav, eastNav = E_.map._nav
  assert.ok(harvest(s.map, AWAY.X, AWAY.Y, { chop: 3 }).felled)
  assert.ok(opened(p, p.outside.map, AWAY.X, AWAY.Y))
  assert.ok(W_.map._nav === west && E_.map._nav === eastNav)
  sameAsFresh(p.outside.map, 'outside'); sameAsFresh(W_.map, 'west'); sameAsFresh(E_.map, 'east')
})

test('a cell that closes, and a ward cell, are patched as a fresh build has them', () => {
  const p = mk(m => { m[61][51].ward = true; m[62][51].ward = true })   // (the city's: its own grid for the monsters)
  const m = p.outside.map, c = m[60][50]
  assert.ok(m._navWard !== m._nav)
  c.tile = TILE.WALL; c.overlay = 'ow_tree_small'; markTileDirty(m, 50, 60)
  m[62][51].ward = false; markTileDirty(m, 51, 62)
  m[0][5].tile = TILE.WALL; markTileDirty(m, 5, 0)
  m[60][50].tile = TILE.FLOOR; markTileDirty(m, 50, 60)
  sameAsFresh(m, 'outside')
})

test('the light\'s grids of the other map are out of date too: its version is told', () => {
  const { p, at } = mkTree(), t = T(p, 'west'), d = t.toDeep(at.X, at.Y)
  const v = tileVersion(p.regions.west.map), v0 = tileVersion(p.regions.east.map)
  markTileDirty(p.outside.map, at.X, at.Y)
  assert.ok(tileVersion(p.regions.west.map) > v && tileVersion(p.regions.east.map) > v0)   // (a cell of both zones: the chunks widen them)
  assert.equal(takeDirtyTiles(p.regions.west.map), null, 'with no chunk to bake there')
  const v1 = tileVersion(p.regions.west.map)
  markTileDirty(p.outside.map, AWAY.X, AWAY.Y)
  assert.equal(tileVersion(p.regions.west.map), v1, 'a cell in no zone tells no other map')
  assert.ok(d)
})

test('a mark pending at the switch out is carried to the outside in its cells (minus the offset); one outside the zone is not', () => {
  for (const name of ['west', 'east']) {
    const { p, at, east } = mkTree(), s = start(p), t = T(p, name), o = name === 'west' ? at : east, d = t.toDeep(o.X, o.Y)
    walkIn(s, p, name)
    takeDirtyTiles(s.map); takeDirtyTiles(p.outside.map)
    assert.ok(harvest(s.map, d.x, d.y, { chop: 3 }).felled)     // no frame draws it
    markTileDirty(s.map, t.w - 3, t.h - 3)                       // a deep cell far from any zone
    assert.ok(walkOut(s, p).switched === 'out')
    const marks = takeDirtyTiles(p.outside.map)
    const at_ = []; for (let i = 0; i < marks.length; i += 2) at_.push(`${marks[i]},${marks[i + 1]}`)
    assert.deepEqual(at_, [`${o.X},${o.Y}`], name)
    assert.equal(takeDirtyTiles(s.map), null, 'nothing left on the outside but that')
  }
})

// The real map's three mouths lie on different sides, so the offset's sign
// and axis differ: the same checks on each.
test('the real map: on every region a cell felled in the zone patches both grids and a pending mark crosses back by the offset', async () => {
  const { makeKaleva } = await import('../renderer/pocket/kaleva-session.js')
  const { storedLand } = await import('../tools/pocket/lay-land.mjs')
  const p = makeKaleva(storedLand()), s = start(p)
  for (const [name, R] of Object.entries(p.regions)) {
    const t = R.topology, z = t.zoneBox
    let at = null
    for (let Y = z.Y0; Y <= z.Y1 && !at; Y++) for (let X = z.X0; X <= z.X1; X++) {
      const c = p.outside.map[Y][X], d = t.toDeep(X, Y)
      if (R.shared.has(c) && c.tile === TILE.FLOOR && !c.overlay && p.regions[name].map[d.y]?.[d.x] === c && t.zone(X, Y) && t.inField(d.x, d.y) === false) { at = { X, Y, d, c }; break }
    }
    assert.ok(at, name)
    // a tree there (grids made again with it), then felled from the deep
    Object.assign(at.c, TREE)
    for (const m of [p.outside.map, R.map]) { delete m._nav; delete m._navWard; buildNavGrid(m); buildNavGrid(m, { ward: true }) }
    assert.ok(!opened(p, p.outside.map, at.X, at.Y))
    const a = (t.mouth.a0 + t.mouth.a1) >> 1
    const dc = t.cell(a, t.lines.in), o = t.toOutside(dc.x, dc.y)
    put(s.player, o.X, o.Y); enterPocket(s, p); put(s.player, o.X, o.Y)
    assert.equal(tickPocket(s, p, SMALL).switched, 'in', name)
    takeDirtyTiles(s.map); takeDirtyTiles(p.outside.map)
    assert.ok(harvest(s.map, at.d.x, at.d.y, { chop: 3 }).felled)
    sameAsFresh(p.outside.map, `${name} outside`); sameAsFresh(R.map, `${name} deep`)
    assert.ok(opened(p, p.outside.map, at.X, at.Y), name)
    const oc = t.cell(a, t.lines.out)
    put(s.player, oc.x, oc.y)
    assert.equal(tickPocket(s, p, SMALL).switched, 'out', name)
    const marks = takeDirtyTiles(p.outside.map), got = []
    for (let i = 0; i < marks.length; i += 2) got.push(`${marks[i]},${marks[i + 1]}`)
    assert.ok(got.includes(`${at.X},${at.Y}`), `${name}: ${got}`)
    assert.equal(got.length <= 2, true, `${name}: only the cell (and its canopy cell) ${got}`)
  }
})

// Waking by a fire, going on with a save, the cheat `next`: the party set down
// on any map (putParty), with no line crossed.
test('set down elsewhere, what it saw where it stood is put out, and it sees where it stands', () => {
  const p = mk(), s = start(p), R = p.regions.west.map
  const lit = map => map.flat().filter(c => c.visible).length
  const look = () => maybeComputeOpenSight(s.map, s.player, 20, 14)
  look()
  assert.ok(lit(p.outside.map) > 100)
  const res = putParty(s, p, 'west', { x: 120, y: 60 })
  assert.deepEqual([res, p.where, p.lastRegion, s.player.x, s.player.y, s.player.px], [{ switched: 'in', dx: 0, dy: 0, keep: null }, 'west', 'west', 120, 60, 120 * 32 + 16])
  assert.ok(s.map === R)
  assert.equal(lit(p.outside.map), 0)
  look()
  assert.ok(R[60][120].visible && lit(R) > 100 && lit(p.outside.map) === 0)
  // and elsewhere on the same map
  assert.deepEqual(putParty(s, p, 'west', { x: 60, y: 120 }), { switched: null, dx: 0, dy: 0, keep: null })
  assert.equal(lit(R), 0)
  look()
  assert.ok(R[120][60].visible && !R[60][120].visible)
  putParty(s, p, 'west', { x: 60, y: 120 })   // (and on the very tile he stands on)
  look()
  assert.ok(R[120][60].visible)
  assert.equal(putParty(s, p, 'outside', SPAWN).switched, 'out')
  assert.deepEqual([p.where, p.lastRegion], ['outside', 'west'])
})
