// The places kept as pictures (renderer/data/monuments.js) on the mountain, as
// the rules lay it round them: each stands where the plan says, whole and with
// nothing else on it; three side by side come into it; its trail comes to it.
// Then the lock in the copper bowl, which no trail leads to: its door, its fires,
// its one way in, and the hollow of rock round it.
// What their files have to be: kaleva-monument-files.test.js. The rest of the
// land: kaleva-planned.test.js. Depth: tiles in from the city.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { MOUNTAIN_PLAN as P } from '../renderer/pocket/plan-mountain.js'
import { isGrowth } from '../renderer/pocket/plan-land.js'
import { isRock } from '../renderer/pocket/stones.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { stampCells } from '../renderer/pocket/kaleva-chain.js'
import { STAMPS } from '../renderer/pocket/kaleva-kit.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { TILE } from '../renderer/systems/entities.js'
import { canMoveTo, TILE_SIZE as S } from '../renderer/systems/movement.js'
import { stepProjectiles } from '../renderer/systems/projectiles.js'
import { blastFrom, computeBlastTiles } from '../renderer/systems/fire.js'
import { clearOfTops } from '../renderer/wilds/over.js'
import { smallWalk } from './helpers/small-steps.js'
import { passWidths } from '../tools/pocket/passes.mjs'
import { given } from '../tools/pocket/lay-land.mjs'

const T = kalevaMouth('mountain'), W = T.w, H = T.h, MOUTH = T.mouth.length
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// where he looks round in each, on its own tiles
const MIDDLE = { keep: [11, 13], hall: [10, 11], mine: [11, 15], smelter: [11, 11], stones: [11, 12], church: [11, 13] }

let deep, places, pieces, alone
const cell = (x, y) => deep.map[y]?.[x], open = (x, y) => cell(x, y)?.tile === TILE.FLOOR
const isDirt = (x, y) => !!cell(x, y)?.skin.startsWith('ow_dirt')
before(() => {
  const { strips, monuments } = given()
  const land = layRegion('mountain', strips.mountain, monuments), o = layKalevaOutside({ mountain: land })
  places = P.monuments.map(([id, x, d]) => ({ id, m: monuments[id], ...T.cell(x, d) }))
  pieces = land.pieces
  joinLand(land, o)
  deep = finishKalevaDeep(land, finishKalevaOutside(o))
  const out = T.cell(240, MOUTH), row = Array.from({ length: 13 }, (_, i) => [out.x + i - 6, out.y])
  alone = walk(open, row)
})
// two abreast: (x, y) and the three tiles right of it and below
const pair = (x, y, is = open) => is(x, y) && is(x + 1, y) && is(x, y + 1) && is(x + 1, y + 1)
// every place a body for which `fits` gets to from those of `starts` where it fits: (x, y) → does it
function walk(fits, starts) {
  const seen = new Uint8Array(W * H), queue = starts.filter(([x, y]) => fits(x, y)).map(([x, y]) => y * W + x)
  assert.ok(queue.length, 'somewhere to begin')
  for (const i of queue) seen[i] = 1
  for (const i of queue) for (const [dx, dy] of ORTHO) {
    const x = i % W + dx, y = Math.floor(i / W) + dy, j = y * W + x
    if (!seen[j] && T.adOf(x, y).d >= 0 && fits(x, y)) { seen[j] = 1; queue.push(j) }
  }
  return (x, y) => seen[y * W + x] === 1
}
// how far (x, y) lies from a place's box
const off = ({ m, x, y }, X, Y) => Math.max(x - X, X - (x + m.w - 1), y - Y, Y - (y + m.h - 1), 0)

test('each stands where the plan says, every square of it, and nothing else on it', () => {
  assert.deepEqual(P.monuments.map(([id]) => id), ['keep', 'hall', 'mine', 'smelter', 'stones', 'church', 'lock'])
  assert.deepEqual(deep.monuments, places.map(({ id, x, y }) => ({ id, x, y })))
  for (const { id, m, x, y } of places) for (const c of m.cells) {
    const t = cell(x + c.dx, y + c.dy), at = `${id} ${c.dx},${c.dy}`
    assert.deepEqual([t.lies ?? null, t.overlay ?? null, !!t.over, t.deco ?? null], [c.lies, c.stands, !!c.stands, null], at)
    // (behind what towers up he is stopped by the land's own water and rock; a nook nobody gets to is shut)
    if (c.kind === 'land') {
      const nook = ORTHO.every(([dx, dy]) => !open(x + c.dx + dx, y + c.dy + dy))
      assert.ok(t.tile === TILE.FLOOR || c.stands || isWaterSkin(t.skin) || nook, `${at}: nothing to see stops him`)
      continue
    }
    assert.equal(t.tile === TILE.FLOOR, c.kind === 'open', `${at}: ${c.kind}`)
    assert.equal(isWaterSkin(t.skin), c.kind === 'water', `${at}: ${c.kind} on ${t.skin}`)
  }
})

test('behind what towers up lies the land itself: the lake by the keep, the rock shelf by the smelter', () => {
  const behind = id => { const { m, x, y } = places.find(p => p.id === id); return m.cells.filter(c => c.kind === 'land' && c.stands).map(c => cell(x + c.dx, y + c.dy).skin) }
  const lake = behind('keep').filter(isWaterSkin), rock = behind('smelter').filter(skin => skin.startsWith('ow_mtn_ground'))
  assert.ok(lake.length >= 6, `${lake.length} tiles of lake behind the keep`)
  assert.ok(rock.length >= 4, `${rock.length} tiles of rock behind the smelter`)
  // the mine is dug into a massif that goes on behind it, and pines stand up to the keep's wall
  const { m, x, y } = places.find(p => p.id === 'keep'), mine = places.find(p => p.id === 'mine')
  const top = dx => Math.min(...mine.m.cells.filter(c => c.dx === dx && c.stands).map(c => c.dy))
  const against = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter(dx => [1, 2].some(v => isRock(cell(mine.x + dx, mine.y + top(dx) - v)?.overlay)))
  assert.ok(against.length >= 5, `massif against the top of the mine's rock in ${against.length} columns`)
  assert.ok(m.cells.some(c => c.stands && [-2, 2].some(u => isGrowth(cell(x + c.dx + u, y + c.dy)?.overlay))), 'a tree two tiles from the keep\'s wall')
})

test('each ruin is walked into: from the entrance, and by two abreast from its trail', () => {
  for (const place of places) {
    if (place.id === 'lock') continue
    const { id, m, x, y } = place, [dx, dy] = MIDDLE[id]
    assert.ok(alone(x + dx, y + dy), `${id}: its middle`)
    // (where its trail comes to its box; to the standing stones from the pass south of them)
    const by = []
    for (let Y = y - 4; Y < y + m.h + 4; Y++) for (let X = x - 4; X < x + m.w + 4; X++) if (off(place, X, Y) > 1 && pair(X, Y, isDirt)) by.push([X, Y])
    const pass = T.cell(300, 305), abreast = walk(pair, id === 'stones' ? [[pass.x, pass.y]] : by)
    let near = Infinity
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (abreast(x + dx + u, y + dy + v)) near = Math.min(near, Math.hypot(u, v))
    assert.ok(near <= 3, `${id}: two abreast`)
  }
})

test('a trail comes to each but the standing stones and the lock', () => {
  for (const place of places) {
    const { id, m, x, y } = place, none = id === 'stones' || id === 'lock', by = none ? 12 : 2
    const start = []
    for (let Y = y - by; Y < y + m.h + by; Y++) for (let X = x - by; X < x + m.w + by; X++) if (isDirt(X, Y)) start.push([X, Y])
    if (none) { assert.deepEqual(start.slice(0, 3), [], `${id}: nothing leads there`); continue }
    // (walked on, and on for 20 tiles from its box; or for 10 and out on bare stone, where none is seen)
    const seen = new Set(start.map(([X, Y]) => Y * W + X))
    let far = 0
    for (const [X, Y] of start) {
      const d = off(place, X, Y), out = d >= 10 && ORTHO.some(([dx, dy]) => open(X + dx, Y + dy) && cell(X + dx, Y + dy).skin.startsWith('ow_mtn_'))
      far = Math.max(far, out ? 20 : d)
      for (const [dx, dy] of ORTHO) { const j = (Y + dy) * W + X + dx; if (!seen.has(j) && isDirt(X + dx, Y + dy) && open(X + dx, Y + dy)) { seen.add(j); start.push([X + dx, Y + dy]) } }
    }
    assert.ok(far >= 20, `${id}: its trail ends ${far} off`)
  }
})

test('no trail runs through a wall, no small thing, tree, rock or cairn stands on one', () => {
  for (const place of places) {
    const { id, m, x, y } = place, at = c => (y + c.dy) * W + x + c.dx, own = new Set(m.cells.map(at)), stood = new Set(m.cells.filter(c => c.stands).map(at))
    for (const c of m.cells) {
      const X = x + c.dx, Y = y + c.dy, at = `${id} ${c.dx},${c.dy}`
      if (c.kind === 'stop' || c.kind === 'part') assert.ok(!isDirt(X, Y), `${at}: trail under a wall`)
      // (a crown rooted before the foot of what stands would be drawn behind it)
      if (c.stands) for (let v = 1, foot = true; v <= 4; v++) {
        foot &&= stood.has((Y + v) * W + X)
        if (!foot) for (let u = -2; u <= 2; u++) {
          const n = cell(X + u, Y + v)?.overlay
          assert.ok(!isGrowth(n) && !isRock(n), `${at}: ${n} ${u},${v} from it`)
        }
      }
    }
    for (const k of deep.laid.cairns) assert.ok(!own.has(k.y * W + k.x), `${id}: a cairn on it`)
    for (const p of pieces) for (const s of p.small) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++)
      assert.ok(!own.has((p.y0 + s.y + v) * W + p.x0 + s.x + u), `${id}: ${s.kind} at ${p.x0 + s.x},${p.y0 + s.y}`)
  }
})

test('the smelter\'s wheel stands in the lake', () => {
  const { m, x, y } = places.find(p => p.id === 'smelter'), wet = (X, Y) => isWaterSkin(cell(X, Y)?.skin)
  const pool = [], seen = new Set(), water = m.cells.filter(c => c.kind === 'water')
  assert.ok(water.length > 20, `${water.length} tiles of it`)
  const add = (X, Y) => { if (!seen.has(Y * W + X) && wet(X, Y)) { seen.add(Y * W + X); pool.push([X, Y]) } }
  add(x + water[0].dx, y + water[0].dy)
  for (const [X, Y] of pool) for (const [dx, dy] of ORTHO) add(X + dx, Y + dy)
  assert.ok(pool.length >= 60, `a pool of ${pool.length}`)
  // (all but what the spit of land parts from it)
  assert.ok(water.filter(c => seen.has((y + c.dy) * W + x + c.dx)).length > water.length / 2)
})

test('the ten passes, the finds, the landmarks and the cairns are reached as before', () => {
  const passes = passWidths(deep.map)
  assert.equal(passes.length, 10)
  for (const p of passes) assert.ok(p.wide >= 5, `${p.name}: ${p.wide}`)
  const beside = cells => cells.some(s => ORTHO.some(([dx, dy]) => alone(s.x + dx, s.y + dy)))
  for (const f of deep.finds) assert.ok(beside(stampCells(STAMPS[f.id], f.x, f.y)), `the ${f.id}`)
  for (const l of deep.laid.marks) { const c = T.cell(l.a, l.d); assert.ok(beside(stampCells(l.stamp, c.x, c.y)), `the ${l.id}`) }
  assert.ok(deep.laid.cairns.length > 20)
  for (const k of deep.laid.cairns) assert.ok(alone(k.x, k.y), `the cairn at ${k.x},${k.y}`)
})

// ---- the lock in the copper bowl ----
// Tiles from its door (dx east, dy south).
const DOOR = T.cell(P.place.x, P.place.d), FIRES = [[0, -5], [-5, 3], [5, 3]]
const HOLLOW = { x0: DOOR.x - 30, x1: DOOR.x + 31, y0: DOOR.y - 30, y1: DOOR.y + 32 }
// where a body gets to from the door by small steps: (dx, dy) → the middle of that tile reached
const bowlWalk = ({ map = deep.map, box = HOLLOW, from = [0, 0] } = {}) => {
  const middle = (dx, dy) => [(DOOR.x + dx + 0.5) * S, (DOOR.y + dy + 0.5) * S], to = smallWalk(map, ...middle(...from), { box })
  return Object.assign((dx, dy) => to(...middle(dx, dy)), { px: to })
}
// the land with a row of tiles shut, `dy` from the door, across the steps
const shutAt = dy => deep.map.map((row, y) => y !== DOOR.y + dy ? row : row.map((c, x) => Math.abs(x - DOOR.x) > 2 ? c : { ...c, tile: TILE.WALL, edge: undefined }))
const lockAt = () => places.find(p => p.id === 'lock')

test('the door, the den and the fires are where they were', () => {
  const { id, x, y, points } = deep.place, to = bowlWalk()
  assert.deepEqual([id, x, y], ['sampo_mountain', 224, 234])
  assert.deepEqual(points.map(p => [p.label, p.x - x, p.y - y]), [['vault', 0, 0], ['den', 0, -2], ...FIRES.map(([dx, dy], i) => [`brazier ${i + 1}`, dx, dy])])
  for (const p of points) {
    const c = cell(p.x, p.y), fire = p.label.startsWith('brazier')
    assert.equal(c.tile, fire ? TILE.WALL : TILE.FLOOR, p.label)
    if (fire) assert.ok(ORTHO.some(([dx, dy]) => to(p.x - x + dx, p.y - y + dy)), `${p.label}: nobody gets beside it`)
    else assert.ok(to(p.x - x, p.y - y) && alone(p.x, p.y), `${p.label}: not walked to`)
  }
})

test('the bowl is reached only up its steps, and two abreast', () => {
  const pass = [201 - DOOR.x, 262 - DOOR.y]
  assert.ok(bowlWalk()(...pass), 'from the pass')
  const held = bowlWalk({ map: shutAt(8) })
  assert.ok(!held(...pass) && !held(0, 11), 'with the steps shut one gets out over the ring')
  assert.ok(held(-9, 0) && held(9, 0), 'and round inside')
  assert.ok(walk(pair, [[201, 262]])(DOOR.x, DOOR.y), 'two abreast')
})

test('every place a body fits, in the bowl and round it, is walked to', () => {
  const { m, x, y } = lockAt(), to = bowlWalk().px, near = new Set(), lost = new Map()
  for (const c of m.cells) for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) near.add((y + c.dy + v) * W + x + c.dx + u)
  let fits = 0
  for (const i of near) for (let py = 0; py < S; py += 4) for (let px = 0; px < S; px += 4) {
    const X = i % W * S + px, Y = Math.floor(i / W) * S + py
    if (!canMoveTo(deep.map, X, Y)) continue
    fits++
    if (!to(X, Y)) { const k = `${i % W - DOOR.x},${Math.floor(i / W) - DOOR.y}`; lost.set(k, (lost.get(k) ?? 0) + 1) }
  }
  assert.ok(fits > 20_000, `${fits} places`)
  assert.deepEqual([...lost], [])
})

test('round the ring one gets, inside and out', () => {
  const inside = bowlWalk({ map: shutAt(8) })
  for (const p of [[-9, 0], [10, -5], [-10, -5], [-9, -7], [9, -7], [-4, -9], [5, -9], [0, 5]]) assert.ok(inside(...p), `inside to ${p}`)
  for (const [side, box] of [['west', { ...HOLLOW, x1: DOOR.x + 2 }], ['east', { ...HOLLOW, x0: DOOR.x - 1 }]])
    assert.ok(bowlWalk({ map: shutAt(7), box, from: [0, 11] })(0, -17), `outside by the ${side}, to behind the eagle`)
})

// The ring's two sides, the steps where they meet shut: (px, py) → a test for
// whether another place is on the same side as that one.
function ringSides() {
  const map = shutAt(8), sides = [[0, 0], [0, 11]].map(from => bowlWalk({ map, from }).px)
  return (px, py) => sides.find(side => side(px, py))
}
const middle = t => [(t.x + 0.5) * S, (t.y + 0.5) * S]
const fromDoor = (px, py) => `${(px / S - DOOR.x - 0.5).toFixed(2)},${(py / S - DOOR.y - 0.5).toFixed(2)}`

test('what falls beside the ring, a stone or a stand lies on the side it fell on, in sight and as near as can be', () => {
  const { m, x, y } = lockAt(), sideAt = ringSides(), wrong = []
  const inSight = []
  for (let v = HOLLOW.y0; v < HOLLOW.y1; v++) for (let u = HOLLOW.x0; u < HOLLOW.x1; u++) if (open(u, v) && !cell(u, v).over) inSight.push(middle({ x: u, y: v }))
  let places = 0
  // wherever he can stand on a tile they take a part of
  for (const c of m.cells) if (c.edge !== undefined) for (let v = 0; v < S; v += 8) for (let u = 0; u < S; u += 8) {
    const at = { x: x + c.dx, y: y + c.dy, px: (x + c.dx) * S + u, py: (y + c.dy) * S + v }, mine = sideAt(at.px, at.py)
    if (!mine) continue
    places++
    const t = clearOfTops(deep.map, at.x, at.y, at), lies = cell(t.x, t.y), [px, py] = middle(t)
    const off = Math.hypot(px - at.px, py - at.py), nearer = ([X, Y]) => Math.hypot(X - at.px, Y - at.py) < off - 1.5 * S && mine(X, Y)
    const how = lies.tile !== TILE.FLOOR ? 'on the wall' : lies.over ? 'out of sight' : !mine(px, py) ? 'beyond the ring' : off > 2 * S && inSight.some(nearer) ? 'far off' : null
    if (how) wrong.push(`${fromDoor(at.px, at.py)} ${how}`)
  }
  assert.ok(places > 1500, `${places} places`)
  assert.deepEqual([wrong.length, ...wrong.slice(0, 8)], [0])
})

test('a fireball that strikes the ring, a stone or a stand bursts there, on the side it came from', () => {
  const map = shutAt(8), sideAt = ringSides(), wrong = [], hooks = { isHittable: () => false, hurt: e => e, damagePlayer() {} }   // (the steps shut, or a shot flies out by them)
  let struck = 0
  // thrown by the door, in the bowl's east, and from outside, west of the ring and south of its steps
  for (const from of [[0, 2], [7, 5], [-15, 0], [0, 12]]) for (let k = 0; k < 64; k++) {
    const [px, py] = middle({ x: DOOR.x + from[0], y: DOOR.y + from[1] }), a = k * Math.PI / 32
    const state = { map, player: { px, py }, entities: [], projectiles: [{ px, py, dx: Math.cos(a) * 260, dy: Math.sin(a) * 260, friendly: true, explodes: true, blastTiles: 9, maxDist: 30 * S }] }
    let at = null
    for (let i = 0; i < 1200 && !at; i++) stepProjectiles(state, 1 / 60, { ...hooks, detonate: (X, Y) => { at = [X, Y] } })
    if (cell(Math.floor(at[0] / S), Math.floor(at[1] / S)).edge === undefined) continue
    struck++
    const first = blastFrom(map, ...at), tiles = computeBlastTiles(map, first.x, first.y, 9), [X, Y] = middle(first)
    if (tiles.length < 9 || !sideAt(px, py)(X, Y) || Math.hypot(X - at[0], Y - at[1]) > 2.5 * S) wrong.push(`${fromDoor(...at)}: ${tiles.length} tiles from ${first.x - DOOR.x},${first.y - DOOR.y}`)
  }
  assert.ok(struck > 100, `${struck} struck stone`)
  assert.deepEqual([wrong.length, ...wrong.slice(0, 8)], [0])
})

test('the hollow has rock round it, open to the south-west', () => {
  const first = deg => { const a = deg * Math.PI / 180; let r = 1; while (r < 60 && !isRock(cell(Math.round(DOOR.x + r * Math.cos(a)), Math.round(DOOR.y - r * Math.sin(a)))?.overlay)) r++; return r }
  for (const [name, deg] of [['east', 0], ['north-east', 45], ['north', 90], ['north-west', 135], ['west', 180]]) {
    const r = first(deg)
    assert.ok(r >= 15 && r <= 22, `${name}: rock ${r} off`)
  }
  assert.ok(first(225) >= 24, `south-west: rock ${first(225)} off`)
})

test('burnt wood at the hollow\'s rim, three trees and a stump, and nothing else in the hollow', () => {
  const { m, x, y } = lockAt(), up = new Set(m.cells.filter(c => c.stands).map(c => (y + c.dy) * W + x + c.dx)), own = new Set(m.cells.map(c => (y + c.dy) * W + x + c.dx))
  const dead = [], other = []
  for (let dy = -20; dy <= 14; dy++) for (let dx = -20; dx <= 20; dx++) {
    const c = cell(DOOR.x + dx, DOOR.y + dy)
    if (/^ow_(deadtree|deco_deadwood)_/.test(c.overlay ?? '')) dead.push([dx, dy])
    else if (Math.hypot(dx, dy + 3) < 15 && !own.has((DOOR.y + dy) * W + DOOR.x + dx) && c.overlay && !isRock(c.overlay)) other.push(`${dx},${dy}: ${c.overlay}`)
  }
  const rim = [[-15, 7], [15, 9], [-16, -8], [16, -7, 'lies']].map(([u, v, lies]) => {
    const [at] = dead.filter(([dx, dy]) => Math.hypot(dx - u, dy - v) <= 3)
    assert.ok(at, `none by ${u},${v}`)
    const c = cell(DOOR.x + at[0], DOOR.y + at[1])
    assert.deepEqual([c.overlay, c.tile], lies ? ['ow_deco_deadwood_char', TILE.FLOOR] : ['ow_deadtree_char', TILE.WALL])
    return at
  })
  assert.deepEqual(dead.filter(([dx, dy]) => Math.hypot(dx, (dy + 3) / 0.9) < 17 && !rim.some(r => r[0] === dx && r[1] === dy)), [], 'no other dead tree')
  assert.deepEqual(other, [])
  for (const [dx, dy] of rim) {
    // (its picture, a column to either side and three tiles up, touches nothing that stands)
    for (let v = -4; v <= 1; v++) for (let u = -2; u <= 2; u++) assert.ok(!up.has((DOOR.y + dy + v) * W + DOOR.x + dx + u), `${dx},${dy}: the lock ${u},${v} from it`)
    for (const p of deep.place.points) assert.ok(Math.hypot(DOOR.x + dx - p.x, DOOR.y + dy - p.y) > 2, `${dx},${dy}: by the ${p.label}`)
  }
})

// (counted from the eagle's foot, four tiles north of the door)
test('copper in the rock round the bowl, the more of it the nearer, in patches, and none far off', () => {
  const rock = [], X = DOOR.x, Y = DOOR.y - 4
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isRock(cell(x, y).overlay)) rock.push({ x, y, r: Math.hypot(x - X, y - Y), cu: cell(x, y).overlay.endsWith('_cu') })
  const share = of => of.filter(c => c.cu).length / of.length, within = (from, to) => share(rock.filter(c => c.r >= from && c.r < to))
  const near = within(0, 30), mid = within(30, 44), far = within(44, 58)
  assert.ok(near > 0.15 && near < 0.5, `near: ${near.toFixed(2)}`)
  assert.ok(near > mid && mid > far && far > 0, `${near.toFixed(2)}, ${mid.toFixed(2)}, ${far.toFixed(2)}`)
  assert.equal(within(58, Infinity), 0)
  // (seven tiles by seven of nothing but rock: here thick with it, there none)
  const thick = []
  for (let y = Y - 40; y <= Y + 40; y += 4) for (let x = X - 40; x <= X + 40; x += 4) { const of = rock.filter(c => Math.abs(c.x - x) <= 3 && Math.abs(c.y - y) <= 3); if (of.length === 49) thick.push(share(of)) }
  assert.ok(Math.min(...thick) === 0 && Math.max(...thick) > 0.45, `of ${thick.length} patches the barest ${Math.min(...thick).toFixed(2)}, the thickest ${Math.max(...thick).toFixed(2)}`)
})
