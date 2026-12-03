// The one way the Archer or the Mage joins the party: a captive freed, a
// wizard at the rite's end, a garb picked up, a start of a run, the `party`
// cheat. No top-level calls into imported modules (import cycle elsewhere).
import { ensureParty, joinMember, leadOf, followerKeys, seatFollower } from './party.js'
import { makeGarbContents, makeRangedContents, isWalkable, TILE } from './entities.js'
import { TILE_SIZE } from './movement.js'
import { handPayload } from './loadout.js'
import { addAmmo, gearOf, removeItem } from './inventory.js'
import { wizardSpots } from './rites.js'
import { queueToast } from './feedback.js'
import { PARTY } from '../data/party.js'

// The garb each joiner comes in (the Warrior never joins: he is the start).
export const JOIN_GARB = { ranged: 'ranger', magic: 'robe' }

// Puts class `key` into the party and returns its member; null (nothing
// changes) for the Warrior, an unknown key and a timewarp run. A key that has
// joined returns its member. The class's garb ends up on its slot (kept if
// worn, else `garb` handed in, else one from the bag, else a new one); with
// `kit` an Archer with an empty hand gets a short bow and an empty quiver
// arrows. `at` ({x, y}, a tile) stands the member in its middle, else it is
// set down beside the lead (with a puff); `seat: false` leaves it unseated,
// for a caller that seats the whole party itself.
export function joinParty(state, key, { at = null, kit = true, garb = null, seat = true } = {}) {
  const garbType = JOIN_GARB[key]
  if (!garbType || state.mode === 'timewarp') return null
  ensureParty(state)
  if (state.party.members[key]) return state.party.members[key]
  const lead = leadOf(state)
  const slot = gearOf(lead, key)
  if (slot.garb?.garbType !== garbType) {
    const bagAt = lead.inventory.findIndex(i => i.kind === 'garb' && i.payload?.garbType === garbType)
    if (garb?.garbType === garbType) slot.garb = garb
    else if (bagAt >= 0) slot.garb = removeItem(lead, bagAt).payload
    else { const { type, ...payload } = makeGarbContents(garbType); slot.garb = payload }
  }
  if (kit && key === 'ranged') {
    if (!lead.ranged) lead.ranged = handPayload(makeRangedContents('shortbow'))
    if (!(lead.ammo.arrow > 0)) addAmmo(lead, 'arrow', PARTY.joinArrows)
  }
  const m = joinMember(state, key)
  if (at) {
    m.x = at.x; m.y = at.y
    m.px = at.x * TILE_SIZE + TILE_SIZE / 2; m.py = at.y * TILE_SIZE + TILE_SIZE / 2
    m._wpx = m.px; m._wpy = m.py
    m.facing = 'south'
  } else if (seat) {
    const keys = followerKeys(state)
    seatFollower(state, key, keys.indexOf(key), keys.length)
  }
  return m
}

// The toast that says who joined (no sound).
export function announceJoin(state, key) {
  queueToast(state, PARTY.join[key])
}

// The toast, once, on the load where an old save's coat or robe brought
// members in (v10's `joinedNews`, class keys): who walks with you now, and
// the switch key.
export function joinNewsToast(keys) {
  const { title, one, many, after } = PARTY.joinNews
  const who = keys.map(k => `the ${PARTY.names[k]}`).join(' and ')
  const line = (keys.length > 1 ? many : one).replace('{who}', who.charAt(0).toUpperCase() + who.slice(1))
  return { title, lines: [line, after] }
}

// A garb gained (a payload with no `type` tag): when it is the coat or robe of
// a class that has not joined, that member joins wearing this very payload and
// the join toast is queued; true then, so the pickup is not also bagged. False
// for the tabard, a member who has joined and a timewarp run; when the class's
// slot was already dressed the member still joins but the payload goes on into
// the bag as an ordinary pickup (false).
export function joinByGarb(state, payload) {
  const key = Object.keys(JOIN_GARB).find(k => JOIN_GARB[k] === payload?.garbType)
  if (!key || state.mode === 'timewarp' || state.party?.members?.[key]) return false
  const m = joinParty(state, key, { garb: payload })
  if (!m) return false
  announceJoin(state, key)
  return gearOf(leadOf(state), key).garb === payload
}

// A boss that is still alive.
export const liveBoss = entities => entities.some(e => e.isBoss && e.hp > 0)

// A captive still bound among a cave's entities (its boss alive or not).
export const holdsCaptive = entities => entities.some(e => e.type === 'captive')

// A bound captive for a cave's boss room: on a floor tile PARTY.captiveNear to
// PARTY.captiveFar tiles (Chebyshev) from the first live boss, in the boss's
// room, off the stairs `spawn` and off any entity's tile, the one farthest
// from `spawn` (ties: smaller y, then x). Null when there is no live boss or
// no such tile.
export function placeCaptive(map, entities, spawn) {
  const boss = entities.find(e => e.isBoss && e.hp > 0)
  if (!boss) return null
  const room = map[boss.y]?.[boss.x]?.roomId
  const taken = new Set(entities.map(e => `${e.x},${e.y}`))
  const near = PARTY.captiveNear, far = PARTY.captiveFar
  let best = null, bestD = -1
  for (let y = boss.y - far; y <= boss.y + far; y++) {
    for (let x = boss.x - far; x <= boss.x + far; x++) {
      const cell = map[y]?.[x]
      if (!cell || cell.tile !== TILE.FLOOR) continue
      if (Math.max(Math.abs(x - boss.x), Math.abs(y - boss.y)) < near) continue
      if (room !== undefined && cell.roomId !== room) continue
      if ((spawn && x === spawn.x && y === spawn.y) || taken.has(`${x},${y}`)) continue
      const d = spawn ? Math.hypot(x - spawn.x, y - spawn.y) : 0
      if (d > bestD || (d === bestD && (y < best.y || (y === best.y && x < best.x)))) { best = { x, y }; bestD = d }
    }
  }
  if (!best) return null
  return {
    type: 'captive', x: best.x, y: best.y,
    px: best.x * TILE_SIZE + TILE_SIZE / 2, py: best.y * TILE_SIZE + TILE_SIZE / 2,
  }
}

// A cave's entities with its captive as wanted: none when not `wanted`; one
// when wanted, a live boss is there and none is yet. The same array when
// nothing changes.
export function settleCaptive(entities, map, spawn, { wanted }) {
  if (!wanted) return entities.some(e => e.type === 'captive') ? entities.filter(e => e.type !== 'captive') : entities
  if (entities.some(e => e.type === 'captive') || !liveBoss(entities)) return entities
  const c = placeCaptive(map, entities, spawn)
  return c ? [...entities, c] : entities
}

// The driven member walking onto the bound captive: 'bound' while its boss
// still lives (nothing changes), 'freed' when the Archer joins where it sat
// (the captive leaves), null when no captive is under the driven member or
// the join was refused.
export function tickCaptive(state) {
  const lead = leadOf(state)
  const captive = state.entities.find(e => e.type === 'captive' && e.x === lead.x && e.y === lead.y)
  if (!captive) return null
  if (liveBoss(state.entities)) return 'bound'
  if (!joinParty(state, 'ranged', { at: { x: captive.x, y: captive.y } })) return null
  state.entities = state.entities.filter(e => e !== captive)
  announceJoin(state, 'ranged')
  return 'freed'
}

// The rite's end: one of the seven steps out of the ring and the Mage joins in
// the robe where that wizard stood (the first spot on a walkable tile; none:
// she is set down beside the lead). Null in a timewarp run.
export function riteJoin(state, cx, cy) {
  let at = null
  for (const s of wizardSpots(cx, cy)) {
    const x = Math.floor(s.px / TILE_SIZE), y = Math.floor(s.py / TILE_SIZE)
    const cell = state.map[y]?.[x]
    if (cell && isWalkable(cell.tile, cell)) { at = { x, y }; break }
  }
  const m = joinParty(state, 'magic', at ? { at } : {})
  if (m) announceJoin(state, 'magic')
  return m
}

// A run that starts with members (Dungeon Rush: all three; an arena config's
// `party`): joins each of `keys` that is a joinable class, in the party's
// order, and returns the keys that joined. The Warrior and unknown keys are
// skipped. Garb already worn stays; `kit` gives the Archer a bow and arrows.
// Nobody is seated here: the caller sets the party down once the hero stands
// where he wakes.
export function startingParty(state, keys, { kit = true } = {}) {
  ensureParty(state)
  const joined = []
  for (const k of PARTY.order) {
    if (!(k in JOIN_GARB) || !keys.includes(k)) continue
    if (joinParty(state, k, { kit, seat: false })) joined.push(k)
  }
  return joined
}
