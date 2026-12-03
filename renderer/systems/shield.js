// The shield in the offhand: raised while Q is held (systems/inventory.js
// offhand), it absorbs hits arriving from the front for a stamina price.
// Pure — game.js reads the key and calls tickShield once a frame;
// player-damage.js calls tryBlock for every positioned 'hit'.
//
// A shield's row (entities.js SHIELD_TYPES) may change the rule:
//   arc     the half-arc it covers, in place of BLOCK_HALF_ARC (the Tower Shield)
//   slow    the walk left while raised, in place of BLOCK_SPEED_MUL
//   parry   a blow caught within this long of raising costs nothing and
//           stuns the striker (the Duelist's Targe): one blow a raise, and
//           only a raise after PARRY_REST with the shield down
//   spikes  what a blocked melee striker takes, shoved twice as far
//   mirror  a blocked shot flies back (systems/projectiles.js reads
//           `player.lastBlock.mirror` through game.js's hook)
import { offhand } from './inventory.js'
import { spendStamina } from './stamina.js'
import { sfx } from './sfx.js'
import { FACING_ANGLE } from './entities.js'
import { strikerOf, reprise } from './reprisal.js'

export const SHIELD_DROP = 0.8            // s the shield stays down after the tank empties
export const BLOCK_HALF_ARC = Math.PI / 3 // 60° either side of the facing
export const BLOCK_SPEED_MUL = 0.5        // walk speed while raised
export const BLOCK_SHOVE = 12             // px a blocked melee enemy is pushed back
export const PARRY_STUN = 1.2             // s a parried striker stands stunned
export const PARRY_REST = 1.0             // s the shield must have been down for a raise to open the parry's moment
export const SPIKE_REACH = 72             // px: spikes wound only a striker this near

export const heldShield = player => {
  const off = offhand(player)
  return off?.kind === 'shield' ? off : null
}

// What is left of the walk while the held shield is raised.
export const blockSpeedMul = player => heldShield(player)?.slow ?? BLOCK_SPEED_MUL

// Once a frame. `wantBlock` is the raw key; the shield only rises with a
// shield in hand, stamina in the tank and no drop timer running. `blockT` is
// how long it has been up (a parry reads it).
// `parryOpen` says whether this raise may parry at all: only one that follows
// PARRY_REST with the shield down, so tapping the key cannot keep the moment
// open for ever (`blockRestT` counts the rest; a hero who never lowered a
// shield has rested).
export function tickShield(player, wantBlock, dt) {
  player.shieldDropT = Math.max(0, (player.shieldDropT ?? 0) - dt)
  const was = !!player.blocking
  player.blocking = !!(wantBlock && heldShield(player) && player.shieldDropT <= 0 && (player.stamina ?? 0) > 0)
  if (player.blocking) {
    if (!was) { player.parryOpen = (player.blockRestT ?? PARRY_REST) >= PARRY_REST; player.blockT = 0 }
    else player.blockT = (player.blockT ?? 0) + dt
    player.blockRestT = 0
  } else {
    player.blockT = 0
    player.blockRestT = (player.blockRestT ?? PARRY_REST) + dt
  }
  return player.blocking
}

// Whether a hit from `from` ({px, py}) arrives inside the raised arc.
export function inBlockArc(player, from, halfArc = BLOCK_HALF_ARC) {
  if (!from || !Number.isFinite(from.px) || !Number.isFinite(from.py)) return false
  const fa = FACING_ANGLE[player.facing] ?? 0
  const a = Math.atan2(from.py - player.py, from.px - player.px)
  const d = Math.abs(Math.atan2(Math.sin(a - fa), Math.cos(a - fa)))
  return d <= halfArc
}

// Absorb a hit if the shield is up and the hit is frontal. Costs the
// shield's blockCost; a block that empties the tank drops the shield for
// SHIELD_DROP with the stamina bar's refused flash, the same tell the sprint
// gives. `blockedHit` tells the melee striker (enemy-attack.js) its swing was
// spent on the shield rather than i-framed; `lastBlock` says how it was
// stopped ({ mirror, parried, shove }) for whoever sent it.
export function tryBlock(state, from, player = state.player) {
  if (!player.blocking) return false
  const shield = heldShield(player)
  if (!shield || !inBlockArc(player, from, shield.arc ?? BLOCK_HALF_ARC)) return false
  const striker = strikerOf(state, from)
  const near = striker && Math.hypot(striker.px - player.px, striker.py - player.py) <= SPIKE_REACH
  const parried = !!shield.parry && player.parryOpen !== false && (player.blockT ?? 0) <= shield.parry
  if (parried) {
    player.parryOpen = false   // one blow a raise
    if (striker && !striker.isBoss && striker.type !== 'dragon_boss') striker.stunTimer = Math.max(striker.stunTimer ?? 0, PARRY_STUN)
  } else {
    spendStamina(player, shield.blockCost)
    if ((player.stamina ?? 0) <= 0) {
      player.shieldDropT = SHIELD_DROP
      player.blocking = false
      player.staminaRefusedT = 0.4
    }
  }
  if (shield.spikes && near) reprise(state, striker, shield.spikes)
  player.blockedHit = true
  player.lastBlock = { mirror: !!shield.mirror, parried, shove: shield.spikes ? 2 : 1 }
  sfx(state, parried ? 'armor-clank' : 'shield-block', { px: player.px, py: player.py })
  return true
}
