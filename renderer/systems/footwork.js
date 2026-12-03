// Boots that change what a sprint is (entities.js WORN_TYPES, slot boots):
//
//   Hare-foot Boots  `leap`   a sprint opens with a bound: a few tiles along
//                             the facing, through anything living, stopped
//                             only by walls, untouchable for a moment
//   Ember Boots      `ember`  a sprint with enemies about leaves the tile
//                             just left burning (the wearer does not burn:
//                             game.js skips fire's damage for him)
//   Giant's Clogs    `stomp`  coming out of a sprint of some length shakes
//                             the ground: enemies round the hero are shoved
//                             and stunned
//
// Like the Horned Helm's ram (systems/ram.js) this is pure and DOM-free;
// game.js calls tickFootwork once a frame, after the hero has moved, and
// shows what it returns.
import { wornPower } from './worn.js'
import { isEnemy } from './factions.js'
import { startKnockback } from './knockback.js'
import { makeFireZone } from './fire.js'
import { hopTiles } from './spells.js'
import { keyOf } from './party.js'

const S = 32
export const LEAP = { tiles: 3, cost: 14, invuln: 0.35, every: 1.2 }
export const EMBER = { near: 8 * S }
export const STOMP = { after: 0.5, cost: 10, radius: 60, shove: 34, stun: 0.5 }

const grounded = e => e.isBoss || e.type === 'dragon_boss' || e.type === 'dragon' || e.type === 'cyclops'
const foes = state => (state.entities ?? []).filter(e => e.hp > 0 && isEnemy(e))

// Returns what happened this frame: { leapt: { from, to } | null,
// lit: [{ x, y }], stomped: [entities] | null }.
export function tickFootwork(state, player, { sprinting = false, dt = 0 } = {}) {
  const out = { leapt: null, lit: [], stomped: null }
  const was = !!player.wasSprinting
  player.leapT = Math.max(0, (player.leapT ?? 0) - dt)

  // the bound that opens a sprint
  if (sprinting && !was && wornPower(player, 'leap') && player.leapT <= 0 && (player.stamina ?? 0) >= LEAP.cost) {
    const hop = hopTiles(state, player, LEAP.tiles, { settle: false })
    if (hop.tiles > 0) {
      player.stamina -= LEAP.cost
      player.staminaRegenT = 0
      player.leapT = LEAP.every
      player.invulnTimer = Math.max(player.invulnTimer ?? 0, LEAP.invuln)
      out.leapt = { from: hop.from, to: hop.to }
    }
  }

  // fire on the tile just left
  if (sprinting && wornPower(player, 'ember')) {
    const at = player.emberAt
    if (at && (at.x !== player.x || at.y !== player.y)
      && foes(state).some(e => Math.hypot(e.px - player.px, e.py - player.py) <= EMBER.near)) {
      state.fireZones ??= []
      // the wearer's own fire (systems/party.js keyOf): it burns nobody else of the party
      state.fireZones.push(makeFireZone([{ x: at.x, y: at.y }], keyOf(state, player)))
      out.lit.push({ x: at.x, y: at.y })
    }
    player.emberAt = { x: player.x, y: player.y }
  } else player.emberAt = null

  // the stomp that ends one
  player.sprintT = sprinting ? (player.sprintT ?? 0) + dt : player.sprintT ?? 0
  if (!sprinting && was) {
    if (player.sprintT >= STOMP.after && wornPower(player, 'stomp') && (player.stamina ?? 0) >= STOMP.cost) {
      player.stamina -= STOMP.cost
      player.staminaRegenT = 0
      out.stomped = []
      for (const e of foes(state)) {
        if (Math.hypot(e.px - player.px, e.py - player.py) > STOMP.radius) continue
        if (!grounded(e)) {
          e.stunTimer = Math.max(e.stunTimer ?? 0, STOMP.stun)
          startKnockback(e, e.px - player.px, e.py - player.py, STOMP.shove)
        }
        out.stomped.push(e)
      }
    }
    player.sprintT = 0
  }
  player.wasSprinting = sprinting
  return out
}
