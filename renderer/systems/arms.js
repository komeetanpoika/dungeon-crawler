// What a blade does beyond its damage (entities.js WEAPON_TYPES flags). The
// swing itself is game.js's: it prices the blow, finds what the wedge
// catches and takes the hp. It asks this module twice:
//
//   swingBonus(player, wpn, caught)  before the blow: what the blade adds to
//       its damage on this swing
//         flurry  the Rapier: one more for each hit already landed in a row
//         reap    the Scythe: one more for each foe caught beyond the first
//   afterSwing(state, player, wpn, landed, tier)  after it: what the blade
//       leaves on everything it landed on, and what it costs or gives its
//       wielder
//         stun     the Maul: a full or overcharged swing stuns
//         quake    the Maul overcharged: everything round the hero is
//                  shoved and stunned, struck or not (round a helper of the
//                  party, only the party's foes)
//         pull     the Whip: drags the struck toward the hero
//         afflict  the Viper Fang: venom (systems/afflict.js)
//         chill    Hallanterä: slows; the third cut on a chilled foe freezes
//                  it (and a blade on a frozen foe shatters for two more:
//                  systems/status.js shatterBonus)
//         thirst   Verenjuoja: a kill closes a wound (and thirstWhiff: a
//                  swing that met nothing opens one, never the last)
//
// `landed` are the entities as they stand after the blow (hp already taken).
// Pure and DOM-free.
import { applySlow, applyFreeze } from './status.js'
import { afflict } from './afflict.js'
import { startKnockback } from './knockback.js'
import { isEnemy } from './factions.js'
import { helperSpares } from './party-aim.js'

export const FLURRY = { window: 1.2 }
export const CHILL = { mul: 0.55, dur: 2.5, hits: 3, freeze: 1.5 }
export const QUAKE = { radius: 76, shove: 36, stun: 1.2 }
export const PULL_KEEP = 26   // px from the hero where a dragged foe is let go

// A boss shrugs crowd control; a great or rooted thing is not moved.
const stunnable = e => !e.isBoss && e.type !== 'dragon_boss'
const holdsGround = e => e.isBoss || e.type === 'dragon_boss' || e.type === 'dragon' || e.type === 'cyclops' || (e.rootTimer ?? 0) > 0

// The Rapier's run of hits so far (gone once FLURRY.window passes without one).
export const flurryOf = player => (player.flurryT ?? 0) > 0 ? (player.flurry ?? 0) : 0
export function tickFlurry(player, dt) {
  if (!(player.flurryT > 0)) return
  player.flurryT -= dt
  if (player.flurryT <= 0) { player.flurryT = 0; player.flurry = 0 }
}

export function swingBonus(player, wpn, caught = 0) {
  let bonus = 0
  if (wpn?.flurry) bonus += Math.min(wpn.flurry, flurryOf(player))
  if (wpn?.reap) bonus += Math.min(wpn.reap, Math.max(0, caught - 1))
  return bonus
}

// Hallanterä's cut.
export function chill(e) {
  const running = e.slowTimer > 0 && e.chillHits > 0
  e.chillHits = running ? e.chillHits + 1 : 1
  applySlow(e, CHILL.mul, CHILL.dur)
  if (e.chillHits >= CHILL.hits) {
    e.chillHits = 0
    if (stunnable(e)) applyFreeze(e, CHILL.freeze)
  }
}

// Verenjuoja's other edge: a swing that met nothing at all opens a wound in
// its wielder (never the last). game.js calls this at the very end of a
// swing that touched no body, no tree and no rock: a blow a shield or a
// thick hide took, and a chop with the belt's hatchet, are not a whiff.
// Returns the hitpoints it cost (0 or 1).
export function thirstWhiff(player, wpn) {
  if (!wpn?.thirst || !(player.hp > 1)) return 0
  player.hp -= 1
  return 1
}

// Returns { healed, quaked: [entities] | null } for game.js to show.
export function afterSwing(state, player, wpn, landed, tier = 'full') {
  const out = { healed: 0, quaked: null }
  if (!wpn) return out
  for (const e of landed) {
    if (!(e.hp > 0)) continue
    if (wpn.stun && tier !== 'tap' && stunnable(e)) e.stunTimer = Math.max(e.stunTimer ?? 0, wpn.stun)
    if (wpn.pull && !holdsGround(e)) {
      const d = Math.hypot(e.px - player.px, e.py - player.py)
      if (d > PULL_KEEP) startKnockback(e, player.px - e.px, player.py - e.py, Math.min(wpn.pull, d - PULL_KEEP))
    }
    if (wpn.afflict) afflict(e, wpn.afflict)
    if (wpn.chill) chill(e)
  }
  if (wpn.flurry) {
    if (landed.length) { player.flurry = Math.min(wpn.flurry, flurryOf(player) + 1); player.flurryT = FLURRY.window }
    else { player.flurry = 0; player.flurryT = 0 }
  }
  if (wpn.thirst) {
    const max = player.maxHp ?? 10
    const kills = landed.filter(e => e.hp <= 0).length
    if (kills > 0 && player.hp > 0 && player.hp < max) { out.healed = Math.min(kills, max - player.hp); player.hp += out.healed }
  }
  if (wpn.quake && tier === 'over') {
    out.quaked = []
    for (const e of state.entities ?? []) {
      // (a helper's quake leaves be all but the party's foe: systems/party-aim.js helperSpares)
      if (!(e.hp > 0) || !isEnemy(e) || helperSpares(state, player, e)) continue
      if (Math.hypot(e.px - player.px, e.py - player.py) > QUAKE.radius) continue
      if (stunnable(e)) e.stunTimer = Math.max(e.stunTimer ?? 0, QUAKE.stun)
      if (!holdsGround(e)) startKnockback(e, e.px - player.px, e.py - player.py, QUAKE.shove)
      out.quaked.push(e)
    }
  }
  return out
}
