// What both pocket test maps' sessions share (session.js, the gates;
// mirage-session.js, the open edge): the party's bodies, a cell taken over
// from the other map, and seating the party on the map arrived at.
import { TILE } from '../systems/entities.js'
import { joinedKeys } from '../systems/party.js'

export const S = 32
// effects in flight belong to the map they were made on, where nothing carries them
const TRANSIENT = ['projectiles', 'zones', 'fireZones', 'lightning', 'strikes', 'shockwaves', 'arcs', 'hitEffects']
export const FOLLOWER_REACH = 6
export const UNSEEN = 24   // tiles: nobody appears, or is set down elsewhere, nearer to the party than this
export const unseen = (lead, { x, y }) => Math.max(Math.abs(lead.x - x), Math.abs(lead.y - y)) > UNSEEN

// A cell made the other map's: its look, what it holds, whether it has been
// seen. The cell stays its map's own object; sight starts afresh on it.
export function takeOver(dst, src) {
  for (const k of Object.keys(dst)) if (!(k in src)) delete dst[k]
  Object.assign(dst, src)
  dst.visible = false
}

export const bodiesOf = state => state.party ? joinedKeys(state.party).map(k => state.party.members[k]) : [state.player]
export const leadOf = state => state.player
export const walkableAt = (map, x, y) => map[y]?.[x]?.tile === TILE.FLOOR
// (`from` 1 looks beside the cell, not on it)
export function nearestWalkable(map, x, y, r, from = 0) {
  for (let d = from; d <= r; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue
    if (walkableAt(map, x + dx, y + dy)) return { x: x + dx, y: y + dy }
  }
  return null
}
export const forgetSight = b => { b._fovMap = null; b._fovLitMap = null }
export function clearEffects(state) {
  for (const k of TRANSIENT) if (Array.isArray(state[k])) state[k] = []
  delete state._flowFields
  if (state.party) state.party.glide = null
}

// A follower whose cell on the map arrived at is not walkable goes to the
// nearest walkable cell beside the lead; sight starts afresh for all.
export function reseat(state, map) {
  const lead = leadOf(state)
  forgetSight(lead)
  for (const b of bodiesOf(state)) {
    if (b === lead) continue
    if (!walkableAt(map, b.x, b.y)) {
      const at = nearestWalkable(map, lead.x, lead.y, FOLLOWER_REACH) ?? { x: lead.x, y: lead.y }
      b.x = at.x; b.y = at.y; b.px = at.x * S + S / 2; b.py = at.y * S + S / 2
    }
    forgetSight(b)
  }
}
