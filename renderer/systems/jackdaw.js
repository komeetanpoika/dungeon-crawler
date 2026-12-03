// The Jackdaw's Ring (entities.js WORN_TYPES `power: 'jackdaw'`): coins and
// ammunition lying within reach fly to the wearer. Only those two: anything
// that would take a place in the bag stays where it lies (a thing the player
// dropped on purpose must not come back), and a ware on a trader's mat is
// the trader's until it is paid for.
//
// A thing that flies is given a new arc to the hero's own tile, so the
// ordinary walk-onto pickup takes it when it lands (game.js). Pure.
import { wornPower } from './worn.js'

const S = 32
export const JACKDAW = { reach: 3.5 * S, dur: 0.22 }
const wanted = c => c?.type === 'coins' || c?.type === 'ammo'

// Returns how many things took wing this frame.
export function tickJackdaw(state, player) {
  if (!wornPower(player, 'jackdaw')) return 0
  let n = 0
  for (const e of state.entities ?? []) {
    if (e.type !== 'floating_item' || e.price || !(e.progress >= 1) || !wanted(e.contents)) continue
    if (e.x === player.x && e.y === player.y) continue
    if (Math.hypot(e.px - player.px, e.py - player.py) > JACKDAW.reach) continue
    e.startPx = e.px; e.startPy = e.py
    e.x = player.x; e.y = player.y
    e.targetPx = player.x * S + S / 2; e.targetPy = player.y * S + S / 2
    e.progress = 0
    e.duration = JACKDAW.dur
    n++
  }
  return n
}
