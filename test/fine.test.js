// The finer line (systems/fine.js): a wall that stops one by sixteenths of a
// tile, as the ring of the copper bowl does. Everything here stands on 41 × 41
// tiles of floor with a round wall in the middle of it, 6.5 to 8.5 tiles from
// the middle; places are tiles from the middle.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { edgeBit, nearEdge, edgeFree, stopsAt } from '../renderer/systems/fine.js'
import { canMoveTo, moveEntity, PLAYER_SPEED } from '../renderer/systems/movement.js'
import { canMoveTo as navCanMoveTo, buildNavGrid, footing, passable } from '../renderer/systems/nav.js'
import { hopTiles } from '../renderer/systems/spells.js'
import { stepProjectiles } from '../renderer/systems/projectiles.js'
import { makeParty, joinMember, partyField, seatFollowers, followerKeys } from '../renderer/systems/party.js'
import { slotTile, slotFieldFor, followInput } from '../renderer/systems/party-follow.js'
import { buildSpot } from '../renderer/systems/campfire.js'
import { clearOfTops } from '../renderer/wilds/over.js'
import { TILE, isWalkable } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'
import { mkHero, mkState } from './helpers/hero-state.js'
import { roundWall } from './helpers/small-steps.js'

const S = 32, N = 41, M = N / 2, INNER = 6.5, OUTER = 8.5, MID = (INNER + OUTER) / 2
function floor(w = N, h = N) {
  const map = createMap(w, h)
  for (const row of map) for (const t of row) t.tile = TILE.FLOOR
  return map
}
const ring = () => { const map = floor(); roundWall(map, M, M, INNER, OUTER); return map }
const put = (e, px, py) => Object.assign(e, { px, py, x: Math.floor(px / S), y: Math.floor(py / S) })
const body = (x, y, more = {}) => put({ ...more }, (M + x) * S, (M + y) * S)
const off = e => Math.hypot(e.px / S - M, e.py / S - M)
const tileOff = t => Math.hypot(t.x + 0.5 - M, t.y + 0.5 - M)
// `e` pressed (dx, dy) for `secs` at a walk, in steps of `step` px
function hold(map, e, dx, dy, secs, step) {
  for (let i = 0; i < secs * PLAYER_SPEED / step; i++) moveEntity(e, dx * step, dy * step, map)
  return e
}
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647
// the places he can stand on the wall's own tiles, 8 px apart
function onTheWall(map) {
  const out = []
  for (let py = 4; py < N * S; py += 8) for (let px = 4; px < N * S; px += 8) {
    if (map[py >> 5][px >> 5].edge !== undefined && canMoveTo(map, px, py)) out.push(put({}, px, py))
  }
  return out
}

test('sixteen small squares a tile, each stops by itself', () => {
  const map = floor(8, 8), t = map[3][2]
  t.tile = TILE.WALL
  t.edge = edgeBit(1, 2) | edgeBit(3, 3)
  assert.equal(edgeBit(0, 0), 1)
  assert.equal(edgeBit(3, 3), 1 << 15)
  const stops = []
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (stopsAt(map, 2 * S + c * 8 + 4, 3 * S + r * 8 + 4)) stops.push(`${c},${r}`)
  assert.deepEqual(stops, ['1,2', '3,3'])
  map[4][4].tile = TILE.WALL
  assert.equal(stopsAt(map, 4.5 * S, 4.5 * S), true, 'a wall without small squares stops, as ever')
  assert.equal(stopsAt(map, 1.5 * S, 1.5 * S), false)
  assert.equal(stopsAt(map, -5, 5), true, 'and so does the end of the map')
  assert.equal(nearEdge(map, 2 * S - 9, 3.5 * S, 10), true)
  assert.equal(nearEdge(map, 2 * S - 11, 3.5 * S, 10), false)
  // he comes with his middle up to the line of a straight one, not over it
  t.edge = 65535
  assert.equal(edgeFree(map, 2 * S - 0.5, 3.5 * S, 6), true)
  assert.equal(edgeFree(map, 2 * S, 3.5 * S, 6), false)
})

test('pressed against a round wall he slides along it, inside and out', () => {
  const map = ring()
  for (const step of [2, 4, 10]) {
    const a = hold(map, body(-4.5, 3), 0, 1, 3, step), ax = a.px / S - M, ay = a.py / S - M
    assert.ok(Math.abs(ax) <= 2.6 && ay >= 5.4, `inside, ${step} px a step: ends at ${ax.toFixed(2)}, ${ay.toFixed(2)}`)
    const b = hold(map, body(-4.5, 10), 0, -1, 6, step), by = b.py / S - M
    assert.ok(by <= -4, `outside, ${step} px a step: ends at ${(b.px / S - M).toFixed(2)}, ${by.toFixed(2)}`)
  }
})

test('going round it he keeps to its line and never stops', () => {
  const map = ring()
  for (const [line, from, turn, most] of [[INNER, 5.8, 50, 3.5], [OUTER, 9.2, 130, 4]]) for (const step of [2, 4]) for (let k = 0; k < 360; k += 5) {
    const a = k * Math.PI / 180, e = body(Math.cos(a) * from, Math.sin(a) * from)
    for (let gone = 0; gone < 400; gone += step) {
      const way = Math.atan2(e.py - M * S, e.px - M * S) + turn * Math.PI / 180, { px, py } = e   // 50 degrees off head-on
      moveEntity(e, Math.cos(way) * step, Math.sin(way) * step, map)
      if (gone < 60) continue   // (at the wall by now)
      assert.ok(e.px !== px || e.py !== py, `stops, line ${line}, from ${k} degrees, ${step} px a step`)
      const from0 = (off(e) - line) * S
      assert.ok(Math.abs(from0) <= most, `${from0.toFixed(1)} px off the line ${line}, from ${k} degrees, ${step} px a step`)
    }
  }
})

test('he is never in it and never through it', () => {
  const map = ring(), rnd = random(1), a = body(0, 0), b = body(0, 10)
  let ways = [0, 0]
  for (let i = 0; i < 40000; i++) {
    if (i % 40 === 0) ways = [rnd() * 2 * Math.PI, rnd() * 2 * Math.PI]
    moveEntity(a, Math.cos(ways[0]) * 2, Math.sin(ways[0]) * 2, map)
    moveEntity(b, Math.cos(ways[1]) * 2, Math.sin(ways[1]) * 2, map)
    if (off(a) > INNER + 0.2 || off(b) < OUTER - 0.2) assert.fail(`step ${i}: ${off(a).toFixed(2)} inside, ${off(b).toFixed(2)} outside`)
  }
  // whoever is moved by the path-finder's own rule is stopped by the same line
  for (let i = 0; i < 4000; i++) {
    const px = rnd() * N * S, py = rnd() * N * S
    assert.equal(navCanMoveTo(map, px, py, 6), canMoveTo(map, px, py, 6), `${px}, ${py}`)
  }
})

test('where no tile has an edge, every step is the old one', () => {
  const free = (map, px, py, half) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => {
    const t = map[Math.floor((py + b * half) / S)]?.[Math.floor((px + a * half) / S)]
    return t && isWalkable(t.tile, t)
  })
  const old = (e, dx, dy, map, half) => {
    if (dx !== 0 && free(map, e.px + dx, e.py, half)) e.px += dx
    if (dy !== 0 && free(map, e.px, e.py + dy, half)) e.py += dy
  }
  const rnd = random(5), map = floor(30, 30)
  for (const row of map) for (const t of row) if (rnd() < 0.25) t.tile = TILE.WALL
  for (const half of [6, 10]) {
    map[15][15].tile = TILE.FLOOR
    const a = put({}, 15.5 * S, 15.5 * S), b = { ...a }
    let way = 0, step = 2
    for (let i = 0; i < 10000; i++) {
      if (i % 25 === 0) { way = rnd() * 2 * Math.PI; step = 1 + rnd() * 11 }
      moveEntity(a, Math.cos(way) * step, Math.sin(way) * step, map, half)
      old(b, Math.cos(way) * step, Math.sin(way) * step, map, half)
      if (a.px !== b.px || a.py !== b.py) assert.fail(`step ${i}, half ${half}: ${a.px}, ${a.py} and not ${b.px}, ${b.py}`)
    }
  }
})

test('Blink takes such a tile for a wall', () => {
  const map = ring()
  for (const facing of ['north', 'south', 'east', 'west']) {
    const p = body(0, 0, { facing })
    hopTiles({ map }, p, 12)
    assert.ok(off(p) > 4 && off(p) < INNER && canMoveTo(map, p.px, p.py), `${facing}: ${off(p).toFixed(2)} tiles off`)
  }
  // with no room before him he stays where he stands, and is not set on the middle of the wall's tile
  const p = hold(map, body(-4.5, 3, { facing: 'south' }), 0, 1, 3, 2), { px, py } = p
  assert.ok(map[p.y][p.x].edge !== undefined, 'he stands on a tile of the wall')
  assert.equal(hopTiles({ map }, p, 4).tiles, 0)
  assert.deepEqual([p.px, p.py], [px, py])
  // on a tile of floor the old settling on its middle stays
  map[20][30].tile = TILE.WALL
  const q = put({ facing: 'east' }, 29 * S + 5, 20 * S + 9)
  hopTiles({ map }, q, 4)
  assert.deepEqual([q.px, q.py], [29.5 * S, 20.5 * S])
})

test('a shot flies on to the wall\'s own line', () => {
  const map = ring(), hooks = { isHittable: () => false, hurt: e => e, detonate() {}, damagePlayer() {} }
  const shoot = (k, more) => {
    const a = k * Math.PI / 8, p = { ...body(0, 0), dx: Math.cos(a) * 200, dy: Math.sin(a) * 200, damage: 1, friendly: true, ...more }
    const state = { map, player: body(0, 0), entities: [], projectiles: [p] }
    let far = 0
    for (let i = 0; i < 400 && state.projectiles.length; i++) { stepProjectiles(state, 1 / 60, hooks); far = Math.max(far, off(p)) }
    return { p, far, left: state.projectiles.length }
  }
  for (let k = 0; k < 16; k++) {
    const { far, left } = shoot(k)
    assert.equal(left, 0)
    assert.ok(far >= 6.3 && far <= 6.9, `gone ${far.toFixed(2)} tiles out, way ${k}`)
    // a banked arrow turns there, and is stopped where it comes to the wall again
    const banked = shoot(k, { bounce: 1 })
    assert.ok(banked.p.bounced && banked.far <= 6.9, `turned ${banked.far.toFixed(2)} tiles out, way ${k}`)
  }
})

// the party with him driving, on the map: the lead and the two who follow
function partyOn(map, lead) {
  const state = { ...mkState(lead), map }
  state.party = makeParty(lead)
  joinMember(state, 'ranged')
  joinMember(state, 'magic')
  return state
}

test('whoever stands on such a tile is followed on his own side', () => {
  const map = ring(), nav = buildNavGrid(map), places = onTheWall(map)
  const inside = places.filter(p => off(p) < MID)
  assert.ok(inside.length > 60 && places.length - inside.length > 60, `${inside.length} places inside, ${places.length} in all`)
  const lead = mkHero(), state = partyOn(map, lead)
  for (const at of places) {
    const side = off(at) < MID, where = `${(at.px / S - M).toFixed(2)}, ${(at.py / S - M).toFixed(2)}`
    const foot = footing(map, at.px, at.py, (x, y) => passable(nav, x, y))
    assert.ok(foot && passable(nav, foot.x, foot.y), `no footing at ${where}`)
    assert.equal(tileOff(foot) < MID, side, `footing on the other side, at ${where}`)
    put(lead, at.px, at.py)
    state._partyField = null
    const { field } = partyField(state)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (field.dist[y * N + x] <= 12 && tileOff({ x, y }) < MID !== side) assert.fail(`the field reaches ${x},${y} from ${where}`)
    }
    // the places taken behind him, and where someone lost is set down, are on his side too
    for (const facing of ['north', 'south', 'east', 'west']) {
      lead.facing = facing
      for (const i of [0, 1]) {
        const slot = slotTile(nav, field, lead, i, 2)
        assert.ok(passable(nav, slot.x, slot.y) && tileOff(slot) < MID === side, `slot ${slot.x},${slot.y} at ${where}, facing ${facing}`)
      }
      seatFollowers(state)
      for (const key of followerKeys(state)) {
        const m = state.party.members[key]
        assert.ok(canMoveTo(map, m.px, m.py) && off(m) < MID === side, `set down at ${m.px},${m.py}, he at ${where}`)
      }
    }
  }
})

test('a helper knocked onto the curve walks on to him, by his own side', () => {
  const map = ring(), nav = buildNavGrid(map), dt = 1 / 60
  let onEdge = 0
  for (const side of [true, false]) for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, b = a + Math.PI / 3
    const m = side ? body(Math.cos(a) * 5, Math.sin(a) * 5) : body(Math.cos(a) * 10, Math.sin(a) * 10)
    hold(map, m, (side ? 1 : -1) * Math.cos(a), (side ? 1 : -1) * Math.sin(a), 1, 2)
    if (map[m.y][m.x].edge !== undefined) onEdge++
    const lead = mkHero({ facing: 'north' }), r = side ? 3 : 10.5
    put(lead, (M + Math.cos(b) * r) * S, (M + Math.sin(b) * r) * S)
    const state = partyOn(map, lead), { field } = partyField(state)
    const slot = slotTile(nav, field, lead, 0, 1), view = { nav, field, slot, slotField: slotFieldFor(nav, slot) }
    for (let i = 0; i < 6 / dt; i++) {
      const { input, seat } = followInput(m, lead, view, dt)
      assert.equal(seat, false, `set down and not walked, place ${k}, ${side ? 'inside' : 'outside'}`)
      let { x, y } = input.move
      if (x && y) { x /= Math.SQRT2; y /= Math.SQRT2 }
      moveEntity(m, x * PLAYER_SPEED * dt, y * PLAYER_SPEED * dt, map)
      assert.equal(off(m) < MID, side, 'through the wall')
    }
    const left = Math.hypot(m.px - lead.px, m.py - lead.py) / S
    assert.ok(left <= 2.5, `${left.toFixed(1)} tiles from him after 6 s, place ${k}, ${side ? 'inside' : 'outside'}`)
  }
  assert.ok(onEdge >= 16, `only ${onEdge} of 32 stood on a tile of the wall`)
})

test('a fire is built, and a fallen thing lies, where he can see it and walk to it', () => {
  const map = ring()
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (map[y][x].tile === TILE.FLOOR && tileOff({ x, y }) > 5.3 && tileOff({ x, y }) < INNER) map[y][x].over = true
  let built = 0
  for (const at of onTheWall(map)) {
    const { x, y } = at, side = off(at) < MID
    const d = clearOfTops(map, x, y, at), c = map[d.y][d.x]
    assert.ok(c.tile === TILE.FLOOR && !c.over, `a thing fallen at ${x},${y} lies at ${d.x},${d.y}`)
    assert.equal(tileOff(d) < MID, side, `a thing fallen at ${x},${y} lies beyond the wall, at ${d.x},${d.y}`)
    const f = buildSpot(map, [], { x, y })
    if (!f) continue
    built++
    assert.ok(isWalkable(map[f.y][f.x].tile, map[f.y][f.x]) && !map[f.y][f.x].over)
    assert.equal(tileOff(f) < MID, side, `the fire of someone at ${x},${y} burns beyond the wall`)
  }
  assert.ok(built > 10, `${built} fires`)
  // a thing fallen on open ground stays where it fell
  assert.deepEqual(clearOfTops(map, 20, 20), { x: 20, y: 20 })
})

// The game's own calls (game.js cannot be run here): by the tile alone, what
// falls or bursts beside such a wall could lie beyond it, or in it.
test('the game tells what falls and what bursts by the very place, not the tile', () => {
  const src = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const falls = [...src.matchAll(/clearOfTops\((.*?)\)/g)].map(m => m[1])
  assert.deepEqual(falls, ['state.map, bones.x, bones.y, e', 'state.map, d.x, d.y, e', 'state.map, e.x, e.y, e'])
  const [burst] = /^function detonateFireball[\s\S]*?^}/m.exec(src)
  assert.match(burst, /blastFrom\(state\.map, px, py\)/)
})
