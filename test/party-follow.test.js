// The followers' walk (systems/party-follow.js): the place each follower
// takes behind the member the player drives, and the input record that walks
// it there, round corners by the flow field, and asks for it to be set down
// when it is too far, stuck or without a path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idealSlot, slotTile, followInput, slotFieldFor } from '../renderer/systems/party-follow.js'
import { buildNavGrid, buildFlowField, passable, fieldStep } from '../renderer/systems/nav.js'
import { neutralInput } from '../renderer/systems/hero-input.js'
import { TILE } from '../renderer/systems/entities.js'
import { moveEntity, PLAYER_SPEED } from '../renderer/systems/movement.js'
import { PARTY } from '../renderer/data/party.js'

const S = 32
const mapOf = rows => rows.map(r => [...r].map(c => ({ tile: c === '#' ? TILE.WALL : TILE.FLOOR })))
// a w×h room of floor walled round its edge
const openRoom = (w, h) => mapOf(Array.from({ length: h }, (_, y) =>
  Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')).join('')))
// a body standing in the middle of tile (x, y)
const at = (x, y, over = {}) => ({ x, y, px: x * S + S / 2, py: y * S + S / 2, ...over })
const place = (m, px, py) => { m.px = px; m.py = py; m.x = Math.floor(px / S); m.y = Math.floor(py / S) }
const fieldFor = (map, lead) => { const nav = buildNavGrid(map); return { nav, field: buildFlowField(nav, lead.x, lead.y, 1) } }
const distAt = (nav, field, t) => field.dist[t.y * nav.w + t.x]
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
// what followInput is handed, as stepFollowers hands it: the lead's field, the slot and the slot's own field
const viewFor = (nav, field, slot) => ({ nav, field, slot, slotField: slotFieldFor(nav, slot) })

test('the slots stand behind the lead, one to each side', () => {
  const lead = { px: 10 * 32 + 16, py: 10 * 32 + 16, facing: 'south' }
  assert.deepEqual(idealSlot(lead, 0, 1), { px: lead.px, py: lead.py - 48 })
  const [a, b] = [idealSlot(lead, 0, 2), idealSlot(lead, 1, 2)]
  assert.equal(a.py, lead.py - 48); assert.equal(b.py, lead.py - 48)
  assert.equal(Math.abs(a.px - b.px), 64)
  // the first to the lead's left: east of one facing south, west of one facing north
  assert.equal(a.px, lead.px + 32)
  assert.equal(idealSlot({ ...lead, facing: 'north' }, 0, 2).px, lead.px - 32)
  // facing east, behind is west and the left is north
  assert.deepEqual(idealSlot({ ...lead, facing: 'east' }, 0, 2), { px: lead.px - 48, py: lead.py - 32 })
  assert.deepEqual(idealSlot({ ...lead, facing: 'west' }, 0, 1), { px: lead.px + 48, py: lead.py })
})

test('a slot behind a wall is not taken: the nearest open tile beside the lead is', () => {
  const map = mapOf([
    '##########',
    '##########',   // the wall row directly north of the lead
    '#........#',
    '#........#',
    '#........#',
    '##########',
  ])
  const lead = at(4, 2, { facing: 'south' })
  const { nav, field } = fieldFor(map, lead)
  const ideal = idealSlot(lead, 0, 1)
  assert.equal(passable(nav, Math.floor(ideal.px / S), Math.floor(ideal.py / S), 1), false)
  const t = slotTile(nav, field, lead, 0, 1)
  assert.equal(cheb(t, lead), 1)
  assert.ok(passable(nav, t.x, t.y, 1))
  assert.ok(distAt(nav, field, t) <= 3)
  assert.equal(t.y, 2)                       // beside the lead, the nearest row to the slot
  // two followers: each takes the open tile on its own side
  assert.deepEqual(slotTile(nav, field, lead, 0, 2), { x: 5, y: 2 })
  assert.deepEqual(slotTile(nav, field, lead, 1, 2), { x: 3, y: 2 })
})

test('a slot across a thin wall is not taken, and a boxed-in lead keeps the follower on its own tile', () => {
  const map = mapOf([
    '##########',
    '#........#',
    '#........#',   // the lead, facing north: behind it is south
    '##########',   // a thin wall
    '#........#',   // open floor the field cannot reach from the lead
    '##########',
  ])
  const lead = at(4, 2, { facing: 'north' })
  const { nav, field } = fieldFor(map, lead)
  const ideal = idealSlot(lead, 0, 1)
  const across = { x: Math.floor(ideal.px / S), y: Math.floor(ideal.py / S) }
  assert.deepEqual(across, { x: 4, y: 4 })
  assert.ok(passable(nav, across.x, across.y, 1))
  const t = slotTile(nav, field, lead, 0, 1)
  assert.equal(t.y, 2); assert.equal(cheb(t, lead), 1)

  const pocket = mapOf(['#####', '#####', '##.##', '#####', '#####'])
  const boxed = at(2, 2, { facing: 'east' })
  const f2 = fieldFor(pocket, boxed)
  assert.deepEqual(slotTile(f2.nav, f2.field, boxed, 0, 2), { x: 2, y: 2 })
  assert.deepEqual(slotTile(f2.nav, f2.field, boxed, 1, 2), { x: 2, y: 2 })
})

test('a member far from its slot walks to it, and sprints when the lead is far', () => {
  const map = openRoom(30, 30), lead = at(15, 15, { facing: 'east' })
  const { nav, field } = fieldFor(map, lead)
  const slot = slotTile(nav, field, lead, 0, 1)
  assert.deepEqual(slot, { x: 14, y: 15 })
  const member = at(10, 15)                  // 4 tiles west of its slot, 5 from the lead
  const r = followInput(member, lead, viewFor(nav, field, slot), 1 / 60)
  assert.equal(r.seat, false)
  assert.deepEqual(r.input.move, { x: 1, y: 0 })
  assert.equal(r.input.facing, 'east')
  assert.equal(r.input.sprint, false)
  const far = at(8, 15)                      // 7 tiles from the lead
  const f = followInput(far, lead, viewFor(nav, field, slot), 1 / 60)
  assert.deepEqual(f.input.move, { x: 1, y: 0 })
  assert.equal(f.input.sprint, true)
})

test('at its slot a member stands, facing where the lead faces, and does not twitch', () => {
  const map = openRoom(30, 30), lead = at(15, 15, { facing: 'east' })
  const { nav, field } = fieldFor(map, lead)
  const slot = slotTile(nav, field, lead, 0, 1)
  const cx = slot.x * S + S / 2, cy = slot.y * S + S / 2
  const member = at(slot.x, slot.y, { facing: 'north' })
  const step = () => followInput(member, lead, viewFor(nav, field, slot), 1 / 60).input
  let i = step()
  assert.deepEqual(i.move, { x: 0, y: 0 }); assert.equal(i.facing, 'east')
  place(member, cx - 0.6 * S, cy)            // nudged 0.6 tiles off: inside the start distance
  i = step()
  assert.deepEqual(i.move, { x: 0, y: 0 }); assert.equal(i.facing, 'east')
  place(member, cx - 1.2 * S, cy)            // past it: sets off
  i = step()
  assert.deepEqual(i.move, { x: 1, y: 0 })
  place(member, cx - 0.5 * S, cy)            // walking, still above the stop distance
  assert.deepEqual(step().move, { x: 1, y: 0 })
  place(member, cx - 0.3 * S, cy)            // below it: stops
  i = step()
  assert.deepEqual(i.move, { x: 0, y: 0 }); assert.equal(i.facing, 'east')
})

// The playtest of 2026-12-03: the lead stopped facing east in the west
// quarter of its tile, so each of two followers' slots lay 2 tiles back and 1
// aside, 1 + √2 path steps off: inside slotReach, but past the 2 steps within
// which the walk then went straight for the slot. Walking in, a follower
// reached its slot's tile, was sent down the lead's field from there, and was
// sent straight back from the tile before it, a step each way every frame,
// facing flipping, never stopping and never stuck.
test('a slot 2 tiles back and 1 aside: the follower walks onto it and stands', () => {
  const map = openRoom(30, 30)
  const lead = at(15, 15, { facing: 'east' })
  place(lead, 15 * S + 8, lead.py)           // a quarter into its tile
  const { nav, field } = fieldFor(map, lead)
  const slot = slotTile(nav, field, lead, 0, 2)
  assert.deepEqual(slot, { x: 13, y: 14 })
  assert.ok(distAt(nav, field, slot) > 2 && distAt(nav, field, slot) <= PARTY.slotReach)
  const member = at(14, 16, { facing: 'east' })   // coming in from behind and below
  const dt = 1 / 60, rows = []
  for (let i = 0; i < 180; i++) {            // 3 s
    const { input, seat } = followInput(member, lead, viewFor(nav, field, slot), dt)
    assert.equal(seat, false)
    let { x: vx, y: vy } = input.move
    if (vx && vy) { vx /= Math.SQRT2; vy /= Math.SQRT2 }
    moveEntity(member, vx * PLAYER_SPEED * dt, vy * PLAYER_SPEED * dt, map)
    if (input.facing) member.facing = input.facing
    rows.push({ px: member.px, py: member.py, facing: member.facing, move: input.move })
  }
  const last = rows.slice(-60)               // the last second: standing still on the slot
  assert.ok(last.every(r => !r.move.x && !r.move.y), 'still pressing a move after 2 s')
  assert.ok(last.every(r => r.px === last[0].px && r.py === last[0].py && r.facing === 'east'))
  const cx = slot.x * S + S / 2, cy = slot.y * S + S / 2
  assert.ok(Math.hypot(member.px - cx, member.py - cy) < PARTY.stopFollow * S)
})

// The same playtest, a stop later: the lead facing north, one blocked tile
// between the second follower and its slot. Steered straight at the slot, the
// follower drifted into a tile farther from the lead than its slot, from
// which the lead's field led back up, a step each way every frame.
test('a blocked tile between a follower and its slot: it walks round and stands', () => {
  const map = openRoom(30, 30)
  map[17][14].tile = TILE.WALL               // one left of the lead and two down
  const lead = at(15, 15, { facing: 'north' })
  place(lead, 15 * S + 12, 15 * S + 18)
  const { nav, field } = fieldFor(map, lead)
  const slot = slotTile(nav, field, lead, 1, 2)
  assert.deepEqual(slot, { x: 16, y: 17 })
  const member = at(13, 16, { facing: 'east' })
  place(member, 13 * S + 22, 16 * S + 31.8)  // at the foot of its tile, as it came in
  const view = viewFor(nav, field, slot)
  const dt = 1 / 60, rows = []
  for (let i = 0; i < 240; i++) {            // 4 s
    const { input, seat } = followInput(member, lead, view, dt)
    assert.equal(seat, false)
    let { x: vx, y: vy } = input.move
    if (vx && vy) { vx /= Math.SQRT2; vy /= Math.SQRT2 }
    moveEntity(member, vx * PLAYER_SPEED * dt, vy * PLAYER_SPEED * dt, map)
    if (input.facing) member.facing = input.facing
    rows.push({ px: member.px, py: member.py, move: input.move })
  }
  const last = rows.slice(-60)
  assert.ok(last.every(r => !r.move.x && !r.move.y), 'still pressing a move after 3 s')
  const cx = slot.x * S + S / 2, cy = slot.y * S + S / 2
  assert.ok(Math.hypot(member.px - cx, member.py - cy) < PARTY.stopFollow * S)
})

// Every stop at once: the lead anywhere in its tile, facing each way, blocks
// scattered round it; each follower walks in from tiles all round with the
// game's own mover. Each must come to stand on its slot, never set down.
test('wherever the lead stops, among blocks, every follower walks to its slot and stands', () => {
  const map = openRoom(21, 21)
  let seed = 7
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  for (let y = 3; y < 18; y++) for (let x = 3; x < 18; x++)
    if (Math.max(Math.abs(x - 10), Math.abs(y - 10)) > 0 && rnd() < 0.18) map[y][x].tile = TILE.WALL
  const dt = 1 / 60
  const starts = [[-5, 0], [5, 0], [0, -5], [0, 5], [-4, -4], [4, 4], [-4, 3], [3, -4], [-2, 1], [2, -1], [1, 2], [-1, -2]]
  let walks = 0
  for (const facing of ['north', 'south', 'east', 'west'])
    for (const fx of [0.1, 0.4, 0.6, 0.9]) for (const fy of [0.1, 0.4, 0.6, 0.9]) {
      const lead = at(10, 10, { facing })
      place(lead, (10 + fx) * S, (10 + fy) * S)
      const { nav, field } = fieldFor(map, lead)
      for (const [i, n] of [[0, 1], [0, 2], [1, 2]]) {
        const slot = slotTile(nav, field, lead, i, n)
        const view = viewFor(nav, field, slot)
        for (const [dx, dy] of starts) {
          const sx = 10 + dx, sy = 10 + dy
          if (!passable(nav, sx, sy, 1) || !Number.isFinite(distAt(nav, field, { x: sx, y: sy }))) continue
          const m = at(sx, sy, { facing: 'south' })
          let still = 0, walked = false
          for (let f = 0; f < 300 && still < 30; f++) {   // up to 5 s, done once it has stood half a second
            const { input, seat } = followInput(m, lead, view, dt)
            assert.equal(seat, false, `set down: ${facing} ${fx},${fy} follower ${i}/${n} from ${sx},${sy}`)
            let { x: vx, y: vy } = input.move
            still = vx || vy ? 0 : still + 1
            walked ||= !!(vx || vy)
            if (vx && vy) { vx /= Math.SQRT2; vy /= Math.SQRT2 }
            moveEntity(m, vx * PLAYER_SPEED * dt, vy * PLAYER_SPEED * dt, map)
          }
          // walked in, it stops on the slot; one that started within startFollow of it never set off
          const off = Math.hypot(m.px - (slot.x * S + S / 2), m.py - (slot.y * S + S / 2)) / S
          assert.ok(still >= 30 && off < (walked ? PARTY.stopFollow : PARTY.startFollow + 1e-9),
            `not standing on its slot: ${facing} ${fx},${fy} follower ${i}/${n} from ${sx},${sy}`)
          walks++
        }
      }
    }
  assert.ok(walks > 1500)
})

test('round a corner the member follows the corridor, not the wall', () => {
  const map = mapOf([
    '##########',
    '#.....####',
    '#.########',
    '#.########',
    '#.########',
    '#.########',
    '##########',
  ])
  const lead = at(3, 1, { facing: 'east' })
  const { nav, field } = fieldFor(map, lead)
  const member = at(1, 5)
  assert.equal(distAt(nav, field, member), 6)
  const slot = slotTile(nav, field, lead, 0, 1)
  const { input, seat } = followInput(member, lead, viewFor(nav, field, slot), 1 / 60)
  const next = fieldStep(field, nav, member.x, member.y, 1, 'down')
  assert.equal(seat, false)
  assert.deepEqual(input.move, { x: Math.sign(next.x - member.x), y: Math.sign(next.y - member.y) })
  assert.deepEqual(input.move, { x: 0, y: -1 })                   // up the corridor
  assert.equal(input.facing, 'north')
  assert.equal(Math.sign(lead.px - member.px), 1)                 // the lead lies east, through the wall
})

test('set down past 16 tiles, or after 3 s stuck or without a path', () => {
  assert.equal(PARTY.seatPast, 16); assert.equal(PARTY.seatLost, 3)
  const map = openRoom(40, 40), lead = at(5, 20, { facing: 'east' })
  const { nav, field } = fieldFor(map, lead)
  const slot = slotTile(nav, field, lead, 0, 1)
  const ctx = viewFor(nav, field, slot)
  assert.equal(followInput(at(22, 20), lead, ctx, 1 / 60).seat, true)    // 17 tiles off
  assert.equal(followInput(at(20, 20), lead, ctx, 1 / 60).seat, false)   // 15 tiles off

  // walking, but its body does not move (as when it is pressed into a wall)
  const stuck = at(15, 20)
  const seats = Array.from({ length: 7 }, () => followInput(stuck, lead, ctx, 0.5).seat)
  assert.deepEqual(seats.slice(0, 5), [false, false, false, false, false])
  assert.ok(seats.slice(5).includes(true))
  assert.equal(stuck.follow.lostT, 0)

  // on a tile the field cannot reach (a sealed pocket, floor x 9 to 11), walking slowly
  // (12 px/s, above PARTY.stuckSpeed) so only the lost timer runs
  const pocket = openRoom(30, 30)
  for (let i = 8; i <= 12; i++) for (const [x, y] of [[i, 8], [i, 12], [8, i], [12, i]]) pocket[y][x].tile = TILE.WALL
  const lead2 = at(20, 10, { facing: 'east' })
  const p = fieldFor(pocket, lead2)
  const ctx2 = viewFor(p.nav, p.field, slotTile(p.nav, p.field, lead2, 0, 1))
  const lost = at(9, 10)
  const lostSeats = Array.from({ length: 7 }, () => {
    place(lost, lost.px + 6, lost.py)
    assert.equal(distAt(p.nav, p.field, lost), Infinity)
    return followInput(lost, lead2, ctx2, 0.5).seat
  })
  assert.deepEqual(lostSeats.slice(0, 5), [false, false, false, false, false])
  assert.ok(lostSeats.slice(5).includes(true))
  assert.equal(lost.follow.stuckT, 0)
})

test('a slow follower on a fast screen is walking, not stuck', () => {
  // 240 frames a second, walking at half speed (60 px/s, 0.25 px a frame), for 4 s
  const map = openRoom(40, 40), lead = at(5, 20, { facing: 'east' })
  const { nav, field } = fieldFor(map, lead)
  const ctx = viewFor(nav, field, slotTile(nav, field, lead, 0, 1))
  const m = at(15, 20)
  for (let call = 0; call < 4 * 240; call++) {
    const { input, seat } = followInput(m, lead, ctx, 1 / 240)
    assert.equal(seat, false, `set down on call ${call}`)
    assert.equal(input.move.x, -1)
    place(m, m.px - 0.25, m.py)
  }
  assert.equal(m.follow.stuckT, 0)
})

test('the brain presses nothing but move, facing and sprint', () => {
  // every floor tile of a room with a pillar and a sealed pocket, for every facing of the lead and
  // every slot, called twice (a standing and a walking state), and once more from 17 tiles off
  const map = openRoom(24, 24)
  for (let y = 6; y <= 9; y++) map[y][14].tile = TILE.WALL
  for (let i = 2; i <= 5; i++) for (const [x, y] of [[i, 2], [i, 5], [2, i], [5, i]]) map[y][x].tile = TILE.WALL
  const keys = Object.keys(neutralInput()).sort()
  let calls = 0
  for (const facing of ['north', 'south', 'east', 'west']) {
    const lead = at(12, 12, { facing })
    const { nav, field } = fieldFor(map, lead)
    for (const [i, n] of [[0, 1], [0, 2], [1, 2]]) {
      const slot = slotTile(nav, field, lead, i, n)
      for (let y = 1; y < 23; y++) for (let x = 1; x < 23; x++) {
        if (!passable(nav, x, y, 1)) continue
        const m = at(x, y)
        for (let k = 0; k < 2; k++) {
          const { input } = followInput(m, lead, viewFor(nav, field, slot), 0.5)
          calls++
          assert.deepEqual(Object.keys(input).sort(), keys)
          assert.equal(input.attack, false); assert.equal(input.off, false)
          assert.equal(input.interact, false); assert.equal(input.swap, false)
          assert.equal(input.offPress, 0); assert.equal(input.struggle, 0)
          assert.ok([-1, 0, 1].includes(input.move.x) && [-1, 0, 1].includes(input.move.y))
          assert.ok(['north', 'south', 'east', 'west'].includes(input.facing))
          assert.equal(typeof input.sprint, 'boolean')
        }
      }
    }
  }
  const far = openRoom(40, 40), lead = at(5, 20)
  const f = fieldFor(far, lead)
  const { input } = followInput(at(22, 20), lead, viewFor(f.nav, f.field, slotTile(f.nav, f.field, lead, 0, 1)), 0.5)
  assert.equal(input.attack || input.off || input.interact || input.swap, false)
  assert.equal(input.offPress + input.struggle, 0)
  assert.ok(calls > 3000)
})
