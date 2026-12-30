// The followers' walk (the party of three): the place each follower takes
// behind the member the player drives, and the input record that walks it
// there. Pure: no `state`. Each frame the caller takes the party's flow field
// (systems/party.js partyField, a short field round the driven member), picks
// each follower's slot with `slotTile` and takes the field round it
// (`slotFieldFor`, kept by party.js slotField), asks `followInput` for the record, and
// either steps the follower through heroMove with it or, on `seat`, sets it
// down beside the driven member (party.js seatFollower).
//
// The record presses only move, facing and sprint: the walk never attacks,
// raises a shield, talks, swaps or struggles.
import { PARTY } from '../data/party.js'
import { DIRS } from './entities.js'
import { TILE_SIZE as S } from './movement.js'
import { passable, fieldStep, buildFlowField } from './nav.js'
import { neutralInput } from './hero-input.js'

// The point `PARTY.slotBack` tiles behind the lead's facing. Of two
// followers, the first (i = 0) stands `PARTY.slotSide` tiles to the lead's
// left and the second to its right; a lone follower stands straight behind.
export function idealSlot(lead, i, n) {
  const [fx, fy] = DIRS[lead.facing] ?? DIRS.south
  const side = n === 2 ? (i === 0 ? 1 : -1) * PARTY.slotSide : 0
  // screen space (y down): the left of a facing (fx, fy) is (fy, -fx)
  return {
    px: lead.px - fx * PARTY.slotBack * S + fy * side * S,
    py: lead.py - fy * PARTY.slotBack * S - fx * side * S,
  }
}

// The tile a follower makes for: the one under its ideal slot, if it is open
// and at most PARTY.slotReach steps from the lead by path (never one across a
// wall); else the first such tile beside the lead, nearest the ideal slot
// first; else the tile the field runs to: the lead's own, or, when that is a
// wall to the grid, the one he is come to by (party.js partyField).
export function slotTile(nav, field, lead, i, n) {
  const ideal = idealSlot(lead, i, n)
  const ok = (x, y) => passable(nav, x, y, 1) && field.dist[y * nav.w + x] <= PARTY.slotReach
  const tx = Math.floor(ideal.px / S), ty = Math.floor(ideal.py / S)
  if (ok(tx, ty)) return { x: tx, y: ty }
  const around = []
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue
    const x = lead.x + dx, y = lead.y + dy
    around.push({ x, y, d: Math.hypot(x * S + S / 2 - ideal.px, y * S + S / 2 - ideal.py) })
  }
  around.sort((a, b) => a.d - b.d)
  const t = around.find(c => ok(c.x, c.y))
  return t ? { x: t.x, y: t.y } : { x: field.x, y: field.y }
}

// The field round a follower's slot: path steps from `slot` (a tile, from
// slotTile), out to PARTY.slotField. The follower walks down it the last
// stretch, so every step it takes there brings it nearer its slot. `reuse`
// is the field it replaces, on the same grid (nav.js buildFlowField).
export function slotFieldFor(nav, slot, reuse = null) {
  return buildFlowField(nav, slot.x, slot.y, 1, PARTY.slotField, reuse)
}

// The field's distance at tile (x, y), Infinity off the grid or out of reach.
const fieldAt = (nav, field, x, y) =>
  x >= 0 && y >= 0 && x < nav.w && y < nav.h ? field.dist[y * nav.w + x] : Infinity

// A standing record: no push, facing where the lead faces.
function standing(lead) {
  const input = neutralInput()
  input.facing = lead.facing ?? null
  return input
}

// The record that walks `member` to `slot` (a tile, from slotTile) behind
// `lead`, and whether it should be set down beside the lead instead.
// `slotField` is the slot's own (slotFieldFor). Its walk state is
// `member.follow` (no leading underscore: the Wilds shift moves it with the
// member); seatFollower clears it.
export function followInput(member, lead, { nav, field, slot, slotField }, dt) {
  const f = member.follow ??= { moving: false, stuckT: 0, lostT: 0, lastPx: member.px, lastPy: member.py }
  const fromLead = Math.hypot(member.px - lead.px, member.py - lead.py) / S
  // 1. too far behind
  if (fromLead > PARTY.seatPast) return { input: standing(lead), seat: true }
  // 2. stuck while walking (slower than stuckSpeed: a rate, so a fast screen's
  // short frames do not read a slow walk as stuck), or on a tile the field does not reach
  const moved = Math.hypot(member.px - f.lastPx, member.py - f.lastPy)
  f.stuckT = f.moving && moved < PARTY.stuckSpeed * dt ? f.stuckT + dt : 0
  const here = fieldAt(nav, field, member.x, member.y)
  f.lostT = Number.isFinite(here) ? 0 : f.lostT + dt
  f.lastPx = member.px; f.lastPy = member.py
  if (f.stuckT >= PARTY.seatLost || f.lostT >= PARTY.seatLost) return { input: standing(lead), seat: true }
  // 3. set off past startFollow, stop inside stopFollow
  const sx = slot.x * S + S / 2, sy = slot.y * S + S / 2
  const toSlot = Math.hypot(sx - member.px, sy - member.py) / S
  if (!f.moving && toSlot > PARTY.startFollow) f.moving = true
  else if (f.moving && toSlot < PARTY.stopFollow) f.moving = false
  if (!f.moving) return { input: standing(lead), seat: false }
  // 4. within PARTY.slotField steps of its slot: down the slot's own field,
  // and on the slot's tile straight for its middle; farther: down the lead's
  // field, which brings it within them. Each step near the slot brings it
  // nearer, so no two rules can hand it back and forth across a tile's edge.
  // (Steered straight at a slot round a blocked tile, or one past where the
  // lead's field is taken, it was sent back each frame and never stopped.)
  let tx = sx, ty = sy
  const nearSlot = Number.isFinite(fieldAt(nav, slotField, member.x, member.y))
  const next = fieldStep(nearSlot ? slotField : field, nav, member.x, member.y, 1, 'down')
  if (next) { tx = next.x * S + S / 2; ty = next.y * S + S / 2 }
  // 5. the push toward that point
  const input = neutralInput()
  const { move, facing } = pushToward(member, tx, ty)
  input.move = move
  input.facing = facing
  input.sprint = fromLead > PARTY.sprintPast
  return { input, seat: false }
}

// The push that walks `member` toward the point (tx, ty) in px: -1, 0 or 1 on
// each axis, none on an axis inside the dead zone, and the facing of the
// larger axis. The follow walk steers with it, and so does a helper in a
// fight (systems/party-brain.js).
export function pushToward(member, tx, ty) {
  const dx = tx - member.px, dy = ty - member.py
  return {
    move: {
      x: Math.abs(dx) > PARTY.deadZone ? Math.sign(dx) : 0,
      y: Math.abs(dy) > PARTY.deadZone ? Math.sign(dy) : 0,
    },
    facing: Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north'),
  }
}
