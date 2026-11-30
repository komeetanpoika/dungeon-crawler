// Melee/ranged stance and projectile firing. Pure player-state logic —
// the hero's fight (systems/hero-step.js heroFight) owns projectile spawning
// and the thoughts, game.js the input.
import { spendAmmo, loadoutAvailable } from './inventory.js'
import { spendStamina } from './stamina.js'
import { echoTurn } from './worn.js'

const STANCE_ORDER = ['melee', 'ranged', 'magic']

// Changing stance is a commitment: the new form takes a moment to settle,
// and no attack works until it does.
export const STANCE_SWITCH_DURATION = 0.7

// The next open loadout in the cycle; null when only the Warrior is open.
// Pure query — flipping attackMode is tickStanceSwitch's job.
export function nextStance(player) {
  const from = STANCE_ORDER.indexOf(player.attackMode)
  for (let step = 1; step <= STANCE_ORDER.length; step++) {
    const mode = STANCE_ORDER[(from + step) % STANCE_ORDER.length]
    if (mode === player.attackMode) break
    if (loadoutAvailable(player, mode)) return mode
  }
  return null
}

// Begin the timed transition. Returns the target mode, null when there is
// nothing to switch to, or false when a switch is already running (ignored).
export function startStanceSwitch(player) {
  if (player.stanceSwitch) return false
  const to = nextStance(player)
  if (!to) return null
  player.stanceSwitch = { from: player.attackMode, to, t: 0, dur: STANCE_SWITCH_DURATION }
  // A charge belongs to the stance that began it: the draw's and the gust's
  // release branches only run in their own stance, so a charge left standing
  // here would keep the move-speed penalty and the charge ring for good.
  player.charging = null
  return to
}

// Advance a running switch; on completion flips attackMode and returns the
// landed mode (the caller announces it), otherwise null.
export function tickStanceSwitch(player, dt) {
  const sw = player.stanceSwitch
  if (!sw) return null
  sw.t += dt
  if (sw.t < sw.dur) return null
  player.attackMode = sw.to
  player.stanceSwitch = null
  return sw.to
}

// Longbow hold-to-draw tiers, mirroring magic.js's GUST_CHARGE/resolveGustTier.
// tap = plain shot; full/over add damage and pierce (see tryFire). Only the
// longbow sets the `draw` flag, so other bows ignore the tier entirely.
export const DRAW_CHARGE = { full: 0.4, over: 0.9, moveFactor: 0.6 }
const AUTO_RELEASE_GRACE = 0.5

export const resolveDrawTier = held =>
  held >= DRAW_CHARGE.over ? 'over' : held >= DRAW_CHARGE.full ? 'full' : 'tap'

export const shouldAutoReleaseDraw = held =>
  held > DRAW_CHARGE.over + AUTO_RELEASE_GRACE

// Per-tier damage/pierce bonus for a `draw` weapon. Tap gets neither.
const DRAW_BONUS = {
  tap:  { damage: 0, pierce: undefined },
  full: { damage: 1, pierce: 1 },
  over: { damage: 2, pierce: Infinity },
}

// Projectile shapes, which are a rendering concern and not the ammo kind: a
// crossbow spends a 'bolt' from the pool but flies a 'quarrel', because the
// renderer already spends 'bolt' on wand bolts and fireballs.
const SHAPE_BY_KIND = { bow: 'arrow', crossbow: 'quarrel', sling: 'stone', dart: 'dart' }
// How far a seeking arrow (the Hawk Bow) turns to its next foe: three tiles.
export const SEEK_RANGE = 96
// The beat between the bolts of a burst (the Repeating Crossbow).
export const BURST_GAP = 0.11

// What a shot of `r` carries, whatever paid for it.
function shotOf(r, tier = 'tap') {
  const result = {
    ok: true,
    damage: r.damage,
    color: r.color,
    shape: SHAPE_BY_KIND[r.kind] ?? 'arrow',
    ammoKind: r.ammoKind ?? null,
  }
  if (r.draw) {
    const bonus = DRAW_BONUS[tier] ?? DRAW_BONUS.tap
    result.damage += bonus.damage
    if (bonus.pierce !== undefined) result.pierce = bonus.pierce
  }
  if (r.fork) result.fork = r.fork
  // An incendiary arrow borrows the fireball's detonation fields, flagged
  // fireOnly so game.js lays the fire zone without the burst damage.
  if (r.fire) { result.explodes = true; result.blastTiles = r.fire.tiles; result.fireOnly = true }
  // One merged object, so a weapon that sets several never has one clobber another.
  const onHit = {}
  for (const key of ['stun', 'knockback', 'root', 'afflict']) if (r[key] !== undefined) onHit[key] = r[key]
  if (Object.keys(onHit).length) result.onHit = onHit
  if (r.piercesShield) result.piercesShield = true
  if (r.bounce) result.bounce = r.bounce
  if (r.seek) result.chain = { left: r.seek, range: SEEK_RANGE }
  return result
}

// Attempt to fire the equipped ranged weapon. On success spends 1 ammo from
// the shared pool (player.ammo[ammoKind]), starts the weapon's cooldown, and
// returns the projectile's combat stats. `tier` (from resolveDrawTier) only
// affects weapons with the `draw` flag (the longbow).
//
// The Blowpipe (`breath`) draws on no quiver: a dart costs stamina, and a
// hero too winded for one is refused as 'winded'. A weapon with `burst`
// (the Repeating Crossbow) answers with `burst`: how many more shots the
// trigger owes; heroFight (systems/hero-step.js) looses them BURST_GAP
// apart through fireBurst. The Ring of Echoes makes every fourth shot cost
// nothing (systems/worn.js).
export function tryFire(player, tier = 'tap') {
  if (!loadoutAvailable(player, 'ranged')) return { ok: false, reason: 'not_learned' }
  const r = player.ranged
  if (!r) return { ok: false, reason: 'no_weapon' }
  const ammoKind = r.ammoKind
  if (r.breath) {
    if (player.rangedCooldown > 0) return { ok: false, reason: 'cooldown' }
    if ((player.stamina ?? 0) < r.breath) return { ok: false, reason: 'winded' }
    if (!echoTurn(player)) spendStamina(player, r.breath)
  } else {
    if ((player.ammo?.[ammoKind] ?? 0) <= 0) return { ok: false, reason: 'no_ammo' }
    if (player.rangedCooldown > 0) return { ok: false, reason: 'cooldown' }
    if (!echoTurn(player) && !spendAmmo(player, ammoKind, 1)) return { ok: false, reason: 'no_ammo' }
  }
  player.rangedCooldown = r.cooldown
  const result = shotOf(r, tier)
  if (r.burst > 1) result.burst = r.burst - 1
  return result
}

// One more bolt of a burst already begun: no cooldown asked, a bolt spent.
// Refused (the burst ends) when the bow has changed hands or the quiver is dry.
export function fireBurst(player) {
  const r = player.ranged
  if (!r?.burst || !loadoutAvailable(player, 'ranged')) return { ok: false, reason: 'no_weapon' }
  if (!spendAmmo(player, r.ammoKind, 1)) return { ok: false, reason: 'no_ammo' }
  return shotOf(r)
}

// HUD log lines per fail reason. Cooldown fails stay silent. no_ammo is
// per-ammo-kind (see noAmmoMessage) rather than a single generic line.
export const FIRE_FAIL_MESSAGES = {
  no_weapon: 'Nothing to shoot with!',
  not_learned: "I don't know how to use this.",
  winded: 'Too winded to blow a dart.',
}

const AMMO_NOUNS = { arrow: 'arrows', bolt: 'bolts', stone: 'stones' }

export function noAmmoMessage(ammoKind) {
  return `Out of ${AMMO_NOUNS[ammoKind] ?? 'ammo'}!`
}
