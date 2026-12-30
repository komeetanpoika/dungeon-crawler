// The great pike once it has been struck (on the Kalevanlinna map: pocket/life-marsh.js gives it `hunter`; in the Wilds
// it only takes its meat, lurker.js). It hunts whoever is driven along its pier. Its shadow comes up beside the planks
// (kaleva-pike.js draws it from `lurk`), goes with him, chooses its place, and there it breaks the water and bites.
// Whoever has stepped aside (or turned the bite: a shield) finds it lying there to be struck; a bite that lands takes it
// straight down again. With its last wounds it comes twice, from one side and at once from the other, and only the second
// time it stays. It forgets whoever is off its planks for a while: then it
// wants meat again. Pure. (The pier runs along x.)
//
//   e.hunter   { y, x0, x1, on, off }   the planks' row; from which to which column it can come up beside them, on both
//                                       sides; whether it is roused; seconds since somebody was there
//   e.lurk     also { side, col, long, again }   side: -1 north, 1 south; col: the column it goes for; long: how long the
//                                       state it is in lasts in all; again: it will come at once from the other side
import { damagePlayer } from '../player-damage.js'
import { startKnockback } from '../knockback.js'
import { sfx } from '../sfx.js'

const S = 32
export const STALK = 1.3, LOCK = 0.5   // seconds its shadow is there; for how many of them it has chosen its place
const STALK_AGAIN = 0.8                // the second of two
const RISE = 0.16, SINK = 0.5
const OPEN = 1.6, FEINT = 0.3          // up after a bite that missed; after the first of two that missed
const REST = [0.7, 1.3]                // under water between two hunts, from and to
const BITE = 2, REACH = 1              // what it bites for; so many tiles to either side of where it comes up
const SHOVE = 30, FORGET = 5, TWICE = 2   // px; seconds; with so many wounds left it comes twice

const within = ({ y, x0, x1 }, p) => p.y === y && p.x >= x0 && p.x <= x1

// Struck: down it goes, and comes for them.
export function rouse(e) {
  e.hunter.on = true; e.hunter.off = 0
  e.lurk.again = false
  go(e.lurk, 'sinking', SINK)
}
function calm(e) {
  e.hunter.on = false
  Object.assign(e.lurk, { again: false, long: undefined })
}

const go = (L, state, t) => { L.state = state; L.t = L.long = t }

// One frame of the hunt, while it is roused (lurker.js).
export function hunt(e, state, delta) {
  const L = e.lurk, H = e.hunter, { player } = state, rng = state.rng ?? Math.random
  H.off = within(H, player) ? 0 : H.off + delta
  L.t = Math.max(0, L.t - delta)
  if (L.state === 'under') {
    e.sink = 1
    if (H.off >= FORGET) { calm(e); return }
    if (L.t > 0 || (H.off > 0 && !L.again)) return
    const second = L.again
    L.side = second ? -L.side : rng() < 0.5 ? -1 : 1
    L.again = !second && e.hp <= TWICE
    L.col = Math.max(H.x0, Math.min(H.x1, player.x))
    go(L, 'stalk', second ? STALK_AGAIN : STALK)
  } else if (L.state === 'stalk') {
    e.sink = 1
    if (L.t > LOCK) L.col = Math.max(H.x0, Math.min(H.x1, player.x))
    if (L.t > 0) return
    const x = L.col, y = H.y + L.side
    Object.assign(e, { x, y, px: x * S + S / 2, py: y * S + S / 2 })
    go(L, 'rising', RISE)
    sfx(state, 'sink', { px: e.px, py: e.py })
  } else if (L.state === 'rising') {
    e.sink = L.t / RISE
    if (L.t > 0) return
    // (one whom nothing can harm just now has not stepped aside either)
    const near = player.y === H.y && Math.abs(player.px - e.px) <= REACH * S, spared = (player.invulnTimer ?? 0) > 0
    const bit = near && damagePlayer(state, BITE, 'hit', { px: e.px, py: e.py })
    if (bit || (near && spared)) go(L, 'sinking', SINK)
    else go(L, 'up', L.again ? FEINT : OPEN)
    if (bit) {
      sfx(state, 'drag', { px: player.px, py: player.py })
      startKnockback(player, player.px < e.px ? -1 : 1, 0, SHOVE)   // (along the planks)
    }
  } else if (L.state === 'up') {
    e.sink = 0
    if (L.t <= 0) go(L, 'sinking', SINK)
  } else {
    e.sink = 1 - L.t / SINK
    if (L.t <= 0) go(L, 'under', L.again ? 0 : REST[0] + rng() * (REST[1] - REST[0]))
  }
}
