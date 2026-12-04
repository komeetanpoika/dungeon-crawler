// Enemy melee-attack framework: weapons with stats, windup→strike→swing lifecycle.
// Pure logic — no canvas/DOM imports. The renderer reads e.attack.
import { damagePlayer } from './player-damage.js'
import { getSwingArc, inSwing } from './melee.js'
import { startKnockback } from './knockback.js'
import { BLOCK_SHOVE } from './shield.js'
import { struckBodies } from './party-aim.js'
import { homing } from './brain.js'

export const ATTACK_COOLDOWN = 0.8

// Windups are all 0 for now (behavior-preserving seeds); the lifecycle below
// fully supports nonzero windups — see the telegraph tests.
//
// `reach` is how far the swing bites from the wielder's center, in pixels (a
// tile is 32). It is the same number the renderer sizes the swing arc from, so
// a blow can only land where the player can see the blade coming. Each reach
// sits at least at the wielder's `stopRange` in enemy-ai.js — the distance its
// AI walks to — and scales with the creature: a guard's arm, a dragon's claw
// swiping inside its 3-tile body, a cyclops' two-handed club.
export const WEAPONS = {
  sword:       { sprite: 'weapon_sword', style: 'arc',   marks: null,     damage: 1, windup: 0, duration: 0.25, reach: 34 },
  club:        { sprite: 'weapon_club',  style: 'slash', marks: null,     damage: 3, windup: 0, duration: 0.30, reach: 52 },
  claw:        { sprite: null,           style: 'snap',  marks: 'claw',   damage: 1, windup: 0, duration: 0.20, reach: 28 },
  dragon_claw: { sprite: null,           style: 'arc',   marks: 'claw',   damage: 2, windup: 0, duration: 0.25, reach: 44 },
  pincer:      { sprite: null,           style: 'snap',  marks: 'pincer', damage: 1, windup: 0, duration: 0.20, reach: 28 },
  fists:       { sprite: null,           style: 'snap',  marks: null,     damage: 1, windup: 0, duration: 0.20, reach: 26 },
  maul:        { sprite: null,           style: 'slash', marks: 'claw',   damage: 2, windup: 0, duration: 0.30, reach: 34 },
}

// The wedge a weapon carves: its own reach, at the width of its swing style.
export function weaponWedge(w) {
  return { reach: w.reach, halfAngle: getSwingArc(w.style).halfAngle }
}

export const ENEMY_MELEE = {
  guard:   'sword',
  monster: 'claw',
  dragon:  'dragon_claw',
  crab:    'pincer',
  cyclops: 'club',
  npc:     'fists',
}

// Per-entity weaponId beats the type default; weaponOverrides tweaks individual
// stats — the hook for spawns carrying varied weapons later.
export function getEnemyWeapon(e) {
  const id = e.weaponId ?? ENEMY_MELEE[e.type]
  if (!id || !WEAPONS[id]) return null
  return { id, ...WEAPONS[id], ...(e.weaponOverrides ?? {}) }
}

export function tryStartEnemyAttack(e, state) {
  if (e.attack) return false
  if ((e.damageCooldown ?? 0) > 0) return false
  // a champion walking home to its camp swings at nobody on the way
  if (homing(e)) return false
  const w = getEnemyWeapon(e)
  if (!w) return false
  const { player } = state
  // Starting the swing only asks whether the player is close enough — the
  // enemy turns to face them as it commits, so direction is settled here.
  if (Math.hypot(e.px - player.px, e.py - player.py) >= w.reach) return false
  e.attack = {
    weaponId: w.id,
    phase: 'windup',
    timer: w.windup,
    duration: w.windup,
    angle: Math.atan2(player.py - e.py, player.px - e.px),
  }
  if (w.windup <= 0) strike(e, state)
  return true
}

function strike(e, state) {
  const w = getEnemyWeapon(e)
  const a = e.attack
  // The blow lands only where the blade actually goes: the wedge is centred on
  // the angle the swing committed to at windup, so a body that steps aside
  // during a telegraph is missed even at point-blank range. It lands on every
  // conscious member in the wedge (a story creature's or a city person's only
  // on the driven one); this reads no state.player, since it runs outside the
  // enemy's own lens.
  const { reach, halfAngle } = weaponWedge(w)
  let landed = false, connected = false, blockedBy = null
  for (const hero of struckBodies(state, e)) {
    if (hero.fainted) continue
    if (!inSwing(reach, halfAngle, a.angle, hero.px - e.px, hero.py - e.py)) continue
    connected = true
    // Reset before the call so a stale flag from an earlier hit this same frame
    // (blocked, then i-framed elsewhere) can never be misread as this swing's
    // own outcome — only tryBlock (via damagePlayer, just below) can set it true.
    hero.blockedHit = false
    // the striker itself is the blow's source: its position for a shield, and
    // who it is for anyone sparing the player (Kalevanlinna's watch)
    if (damagePlayer(state, w.damage, 'hit', e, hero)) landed = true
    else if (hero.blockedHit) {
      hero.blockedHit = false
      blockedBy ??= hero
    }
  }
  let blocked = false
  if (connected && !landed) {
    if (blockedBy) {
      // The shield took it: the swing is spent like a landed one, and the
      // blade skids off — a short shove away from the one who blocked.
      blocked = true
      // (a spiked shield shoves twice as far: shield.js lastBlock)
      startKnockback(e, e.px - blockedBy.px, e.py - blockedBy.py, BLOCK_SHOVE * (blockedBy.lastBlock?.shove ?? 1))
    } else {
      e.attack = null   // i-framed: no cooldown, no animation — retries next frame
      return
    }
  }
  // A blow the shield ate is still a blow: the attacker is in combat, so a
  // guard the player is purely blocking shows its HP bar like any other.
  if (landed || blocked) e.inCombat = true
  e.damageCooldown = ATTACK_COOLDOWN   // landed, or whiffed after a windup: the attack is spent
  a.phase = 'swing'
  a.timer = w.duration
  a.duration = w.duration
}

// A stunned (or frozen) attacker's windup pauses: its clock holds, so it
// lands no blow while it cannot move and its posed windup stays where it
// froze; it picks up and strikes once the stun ends. Only an attack with a
// windup (a posed sequence's) is ever in that phase — a windup-0 weapon
// strikes as it starts — and a swing plays out under a stun as before.
export function stepEnemyAttack(e, state, delta) {
  const a = e.attack
  if (!a) return
  if (a.phase === 'windup' && homing(e)) { e.attack = null; return }
  if (a.phase === 'windup' && e.stunTimer > 0) return
  a.timer = Math.max(0, a.timer - delta)
  if (a.timer > 0) return
  if (a.phase === 'windup') strike(e, state)
  else e.attack = null
}
