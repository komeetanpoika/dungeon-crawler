// The dragon boss: the fight. The shape is systems/dragon-rig.js, the hit
// shapes systems/capsules.js, the numbers data/dragon-boss.js.
//
// The loop the fight is built around: it attacks, the hero gets out of the
// way, and the attack he dodged leaves the head and neck open for a moment.
// Scales turn a blade everywhere else, so standing at its flank and swinging
// does nothing, and the wings throw off a hero who leans on the body.
//
//   idle         turns to face the hero, walks to bring the head in reach, picks an attack
//   bite         a fast snap at a hero near the head, at different
//                speeds; a miss may be followed by a second    -> spent (head and neck open)
//   swipe        up close, the head swept sideways through him  -> spent
//   breath       a cone of fire from the mouth; from phase 2
//                it may sweep and leave the floor burning       -> spent
//   lash         the tail, through wherever the tail really is  -> recover
//   buffet       the wings, when the hero crowds the body       -> recover
//   charge       (phase 2 on) a rush along a line; a wall at
//                the end of it stuns the dragon                 -> stunned (all of it open)
//   roar         at each phase change; nothing hurts it mid-roar
//   takeoff, strafe, hover, dive   (phase 3) it flies a burning
//                line over the hero and comes down on him       -> winded (all of it open)
import { isWalkable } from './entities.js'
import { damagePlayer } from './player-damage.js'
import { startKnockback } from './knockback.js'
import { dragonCapsules, pointInCapsule, partsStruck, partsAt, pushOutOfCore } from './capsules.js'
import { buildNavGrid, findPath, nearestPassable, canMoveTo } from './nav.js'
import { rigPose, headWorld, stepFeet, toLocal, toWorld, guardOf, AIR, BREATH, BH, TILE } from './dragon-rig.js'
import { makeFireZone } from './fire.js'
import { sfx } from './sfx.js'
import { addFloat, think } from './feedback.js'
import { DRAGON } from '../data/dragon-boss.js'
import { keyOf, leadOf, partyBodies, withHero } from './party.js'

export const BOSS_HP = DRAGON.hp
export const PIXEL_SKIN = 'pixel'

const PLAYER_HALF = 6            // (systems/movement.js; importing it here would be a cycle)
const BODY_HALF = 1.1 * TILE     // the box the walking body must fit in
export { guardOf }

// Is (px,py) inside the cone with apex (ox,oy), centre direction `aim`,
// half-angle `half` (rad) and length `len`? Pure — unit tested.
export function pointInCone(px, py, ox, oy, aim, half, len) {
  const dx = px - ox, dy = py - oy
  const d = Math.hypot(dx, dy)
  if (d === 0 || d > len) return false
  return Math.abs(wrap(Math.atan2(dy, dx) - aim)) <= half
}

export function wrap(a) {
  while (a >  Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}
export function approach(c, t, s) { return c < t ? Math.min(t, c + s) : Math.max(t, c - s) }
export function easeAngle(cur, target, maxStep) {
  const d = wrap(target - cur)
  return Math.abs(d) <= maxStep ? target : cur + Math.sign(d) * maxStep
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// `opts.skin` selects a renderer variant only — the type, AI, hitboxes and
// damage are shared with the default boss, so a skinned copy can never drift
// out of sync with the real one. Not the same idea as `cell.skin` on map
// tiles: a tile's `skin` is looked up directly as a sprite-map key
// (`sprites[tileObj.skin]`), while `e.skin` here is a semantic tag a
// renderer branches on with a ternary/switch, not a lookup key.
export function makeDragonBoss(x, y, opts = {}) {
  return {
    type: 'dragon_boss', x, y, hp: BOSS_HP, maxHp: BOSS_HP, inCombat: false,
    ...(opts.skin && { skin: opts.skin }),
    facing: 0, phase: 1,
    // the pose the skeleton reads (systems/dragon-rig.js):
    breathTime: 0, neckRear: 0, headAim: 0, lunge: 0, tailSwing: 0, tailLag: 0,
    wing: 0, wingBeat: 0, lift: 0, glow: 0, gust: 0,
    // the fight:
    state: 'idle', stateTimer: 0, stateDur: 0, attackCooldown: 1.2,
    crowd: 0, dmgAcc: 0, flightTimer: 0, footfall: false,
  }
}

// --- what a blade does to it ------------------------------------------------

// It can only watch one of you: mid-attack, the attack aimed at its target
// (`aimKey`, systems/party-aim.js aimFor), and DRAGON.busyGrace seconds after
// (`busyT`), a member of the party who is not that target strikes by
// DRAGON.strike.busy wherever that beats the guard's own row. Alone (no key)
// nobody is busy-struck, and nobody with no target named.
const BUSY = new Set(['bite_wind', 'bite', 'swipe_wind', 'swipe', 'breath_wind', 'breath', 'lash_wind', 'lash', 'charge_wind', 'charge'])
export const busyFor = (e, by) => by !== undefined && e.aimKey !== undefined && by !== e.aimKey && (BUSY.has(e.state) || (e.busyT ?? 0) > 0)

// What a blow by the member keyed `by` is worth on each part just now, or
// null when the dragon is in the air (out of reach).
function rowFor(e, by) {
  const guard = guardOf(e)
  if (guard === 'air') return null
  const row = DRAGON.strike[guard]
  if (guard === 'roar' || !busyFor(e, by)) return row   // (nothing bites mid-roar)
  const out = {}
  for (const part in row) out[part] = Math.max(row[part], DRAGON.strike.busy[part] ?? 0)
  return out
}

// Whether a blow on the neck by the member keyed `by` would bite just now:
// the shimmer the driven member sees (`e.softFor`, render/dragon-fx.js).
export function softNeckFor(e, by) {
  return (rowFor(e, by)?.neck ?? 0) > 0
}

// A melee swing against the dragon. swingHit(x, y) says whether the swing
// covers a world point. Null when the swing meets nothing; otherwise
// { part, mult, at }: the part struck that takes the blow best, what the blow
// is worth there, and where on it the blade lands. mult 0 is a glance off the
// scales.
export function strikeDragon(player, e, swingHit, by) {
  const row = rowFor(e, by)
  if (!row) return null
  let best = null
  for (const [part, at] of partsStruck(player, e, swingHit)) {
    const mult = row[part]
    if (!best || mult > best.mult) best = { part, mult, at }
  }
  return best
}

// A friendly shot or bolt at world (px,py), judged as a blade is: by the part
// it touches and how the dragon holds itself. null: it touches no part, or
// the dragon is in the air, and it flies on.
export function shotAtDragon(e, px, py, pad = 0, by) {
  const row = rowFor(e, by)
  if (!row) return null
  let best = null
  for (const part of partsAt(px, py, e, pad)) {
    const mult = row[part]
    if (!best || mult > best.mult) best = { part, mult, at: { x: px, y: py } }
  }
  return best
}

// What a blow `strikeDragon` or `shotAtDragon` judged does. A glance (mult 0)
// leaves the dragon as it is but in the fight: sparks, the glance cue, and
// the hero's two thoughts on the first and fifth blade that skids (`blade`:
// a shot says nothing). A hit takes `dmg` and returns the struck copy, with
// `mark` (who struck it, whether it is opened) on it. A glance still takes
// `opened` from the mark: a blow the scales turned opens the fight.
export function landOnDragon(state, e, blow, { dmg = 1, mark = null, blade = true, cue = 'melee-hit' } = {}) {
  const at = blow.at
  const tile = { x: Math.floor(at.x / TILE), y: Math.floor(at.y / TILE) }
  e.inCombat = true
  if (blow.mult <= 0) {
    if (mark?.opened) e.opened = true
    sfx(state, 'glance', { px: at.x, py: at.y })
    state.hitEffects?.push({ glance: true, px: at.x, py: at.y, ...tile })
    if (blade) {
      e.glances = (e.glances ?? 0) + 1
      if (e.glances === 1) think(state, 'My blade skids off its scales.')
      else if (e.glances === 5) think(state, 'It bares its neck when it has struck…')
    }
    return e
  }
  const hit = { ...e, hp: e.hp - dmg, hurtT: 0.15, notHero: false, ...mark }
  // the hp is counted against the member who took it off (endAttack turns it on the most)
  const by = mark?.struckBy
  if (by !== undefined) hit.wrath = { ...e.wrath, [by]: (e.wrath?.[by] ?? 0) + dmg }
  addFloat(state.feedback, { px: at.x, py: at.y - 10, text: `-${dmg}`, kind: 'dealt' })
  sfx(state, cue, { px: at.x, py: at.y })
  state.hitEffects?.push(tile)
  return hit
}

// --- the fight --------------------------------------------------------------

export function phaseFor(e) {
  const share = e.hp / (e.maxHp || 1)
  return share <= DRAGON.phaseAt[1] ? 3 : share <= DRAGON.phaseAt[0] ? 2 : 1
}

const AIR_STATES = new Set(['takeoff', 'strafe', 'hover', 'dive'])

// `landed` (an attack's blow reached the hero) is carried from an attack's
// strike into the state that follows it, and cleared when a wind-up begins.
function enter(e, name, dur) {
  e.state = name; e.stateTimer = dur; e.stateDur = dur; e.hitDone = false; e.met = null
  if (name.endsWith('_wind')) e.landed = false
}
// 0 at the start of the state, 1 at its end.
const progress = e => e.stateDur > 0 ? 1 - e.stateTimer / e.stateDur : 1

function endAttack(e, rng, pause = null) {
  const [lo, hi] = DRAGON.phases[e.phase].cooldown
  e.state = 'idle'; e.stateTimer = 0; e.stateDur = 0; e.dmgAcc = 0
  e.attackCooldown = pause ?? lo + (hi - lo) * rng()
  // it turns on the member who hurt it most since the last time it chose
  // (systems/party-aim.js aimFor reads `turnOn`), and the count starts over
  let top, most = 0
  for (const k in e.wrath ?? {}) if (e.wrath[k] > most) { most = e.wrath[k]; top = k }
  if (top !== undefined && top !== e.aimKey) e.turnOn = top
  e.wrath = null
}

// The floor shakes for a hero near enough to feel it, not for one who has
// gone back to the stairs.
const FELT = 14 * TILE
const shake = (state, n, e = null) => {
  if (e && Math.hypot(state.player.px - e.px, state.player.py - e.py) > FELT) return
  state.shake = Math.max(state.shake ?? 0, n)
}
const cue = (state, name, e) => sfx(state, name, { px: e.px, py: e.py })

// Throw the hero `dist` px away from (fx, fy). A hero standing exactly on the
// point goes the way the dragon faces.
function shove(e, player, fx, fy, dist) {
  let dx = player.px - fx, dy = player.py - fy
  if (Math.hypot(dx, dy) < 0.001) { dx = Math.cos(e.facing); dy = Math.sin(e.facing) }
  startKnockback(player, dx, dy, dist)
}

// (buildNavGrid keeps its grid on the map itself, so asking is cheap.)
const navFor = map => buildNavGrid(map)
// Does the walking body fit with its centre at (px, py)? The box is over two
// tiles wide, so its corners alone would let a one- or two-tile stub of wall
// pass between them: the edge midpoints and the centre are tested too.
const FIT = [-BODY_HALF, 0, BODY_HALF]
function fits(map, px, py) {
  for (const oy of FIT) for (const ox of FIT) if (!walkableAt(map, px + ox, py + oy)) return false
  return true
}
// May the body move to (nx, ny)? Where it fits; and a body that does not fit
// where it stands (a lair that spawns it against its hoard) may walk on any
// floor until it does.
const canStand = (map, e, nx, ny) => fits(map, nx, ny) || (!fits(map, e.px, e.py) && walkableAt(map, nx, ny))
function walkableAt(map, px, py) {
  const cell = map[Math.floor(py / TILE)]?.[Math.floor(px / TILE)]
  return !!cell && isWalkable(cell.tile, cell)
}
function setPos(e, px, py) {
  e.px = px; e.py = py
  e.x = Math.floor(px / TILE); e.y = Math.floor(py / TILE)
}

// Does the hero touch any capsule of the named parts? `pad` is the hero's own
// size plus whatever reach the attack has.
function touches(e, player, parts, pad) {
  return dragonCapsules(e).some(c => parts.includes(c.part) &&
    pointInCapsule(player.px, player.py, c.ax, c.ay, c.bx, c.by, c.radius + pad))
}

// What it does reaches every member in its way, not only the one it goes for
// (state.player in its step): `fn(body)` for each body of the party
// (systems/party.js partyBodies; the hero alone without one) that `test`
// holds for, run as that body (the lens), so damagePlayer, a shove and a
// throw land on them.
function eachCaught(state, test, fn) {
  for (const b of partyBodies(state)) {
    if (!test(b)) continue
    if (b === state.player) fn(b)
    else withHero(state, b, () => fn(b))
  }
}
// The key a body goes by here: its party key, or 'hero' alone.
const bodyKey = (state, b) => keyOf(state, b) ?? 'hero'
// True the first time this attack's blow meets `b` (`e.met`, cleared as each
// state begins): a blow lands once on each body.
function firstMeet(e, state, b) {
  const k = bodyKey(state, b)
  if (e.met?.includes(k)) return false
  e.met = [...(e.met ?? []), k]
  return true
}

// Turn the head toward the hero, within what the neck allows.
// Aimed from the head itself, so the fire goes where the hero is and not
// parallel to it from a coiled neck; from the shoulders when he is so near the
// head that its own angle to him means nothing.
function trackHead(e, player, step, offset = 0) {
  const { head } = headWorld(e)
  const from = Math.hypot(player.px - head.x, player.py - head.y) > 2 * TILE ? head : toWorld(0, -BH * 0.46, e)
  const rel = wrap(Math.atan2(player.py - from.y, player.px - from.x) - e.facing)
  e.headAim = approach(e.headAim, clamp(rel + offset, -DRAGON.headYaw, DRAGON.headYaw), step)
}

function relax(e, delta) {
  e.neckRear  = approach(e.neckRear, 0, 3 * delta)
  e.lunge     = approach(e.lunge, 0, 4 * delta)
  e.tailSwing = approach(e.tailSwing, 0, 4 * delta)
  e.wing      = approach(e.wing, 0, 3 * delta)
  e.wingBeat  = approach(e.wingBeat, 0, 4 * delta)
  e.glow      = approach(e.glow, 0, 2 * delta)
  e.lift      = approach(e.lift, 0, 4 * delta)
}

export function updateDragonBoss(e, state, delta, rng = Math.random) {
  const { player, map } = state
  // A dragon saved by the build before this fight (an uncleared cave keeps its
  // entities) has none of the pose fields and may be in a state that no longer
  // exists: it is made anew where it stands, with the share of life it had.
  if (!STATES[e.state] || e.lunge === undefined) {
    const fresh = makeDragonBoss(e.x, e.y, { skin: e.skin })
    const share = e.maxHp > 0 && Number.isFinite(e.hp) ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 1
    Object.assign(e, fresh, { hp: Math.max(1, Math.round(fresh.maxHp * share)), facing: Number.isFinite(e.facing) ? e.facing : 0, inCombat: !!e.inCombat })
  }
  e.breathTime += delta
  e.footfall = false
  e.phase ??= 1
  e.gust = Math.max(0, (e.gust ?? 0) - delta * 2.2)
  if (e.hurtT > 0) e.hurtT = Math.max(0, e.hurtT - delta)
  const prevFacing = e.facing
  const dist = Math.hypot(player.px - e.px, player.py - e.py)
  if (dist < DRAGON.wakeRange) e.inCombat = true

  e.stateTimer     = Math.max(0, e.stateTimer - delta)
  e.attackCooldown = Math.max(0, e.attackCooldown - delta)
  e.flightTimer    = Math.max(0, (e.flightTimer ?? 0) - delta)

  // (the grace of busyFor: full while it attacks, running out after)
  e.busyT = BUSY.has(e.state) ? DRAGON.busyGrace : Math.max(0, (e.busyT ?? 0) - delta)
  if (!e.inCombat) {
    relax(e, delta)
  } else {
    // a phase begins with a roar, as soon as it is not mid-flight or mid-charge
    const want = phaseFor(e)
    if (want > e.phase && !AIR_STATES.has(e.state) && e.state !== 'charge') { e.phase = want; startRoar(e, state) }
    STATES[e.state]?.(e, state, delta, rng)
  }
  // the neck shimmers for the driven member whenever a blow from them would bite it
  e.softFor = softNeckFor(e, keyOf(state, leadOf(state)))

  // the tail trails a turning body
  const turnVel = delta > 0 ? wrap(e.facing - prevFacing) / delta : 0
  e.tailLag = approach(e.tailLag ?? 0, clamp(-turnVel * 0.45, -0.9, 0.9), 2.5 * delta)
  const airborne = (e.lift ?? 0) > AIR
  if (stepFeet(e, delta, (e.lift ?? 0) > 0.2) > 0) {
    e.footfall = true
    if (dist < 9 * TILE) shake(state, 1.5)
  }
  // the body walks over nobody: a hero it has moved onto is pushed out, not trapped
  if (!airborne) {
    for (let i = 0; i < 2; i++) {
      const out = pushOutOfCore(player.px, player.py, PLAYER_HALF, e)
      if (!out || !canMoveTo(map, out.x, out.y, PLAYER_HALF)) break
      setPos(player, out.x, out.y)
    }
  }
}

const STATES = {
  idle(e, state, delta, rng) {
    const { player } = state
    const cfg = DRAGON.phases[e.phase]
    relax(e, delta)
    const dx = player.px - e.px, dy = player.py - e.py
    const dist = Math.hypot(dx, dy)
    e.facing = easeAngle(e.facing, Math.atan2(dy, dx), cfg.turn * delta)
    trackHead(e, player, 2.5 * delta)
    if (dist > DRAGON.keepDist) walkToward(e, state, cfg.speed * delta)

    // a hero leaning on the body is thrown off by the wings
    if (dist < DRAGON.buffet.crowdRadius) e.crowd += delta
    else e.crowd = Math.max(0, e.crowd - 2 * delta)
    if (e.crowd >= cfg.crowd) { startBuffet(e, state); return }

    if (e.attackCooldown > 0) return
    // a hero who has gone off down the level is followed, not charged at or flown over
    if (dist > DRAGON.engageRange) return
    const rel = Math.abs(wrap(Math.atan2(dy, dx) - e.facing))
    const hw = headWorld(e)
    const dHead = Math.hypot(player.px - hw.head.x, player.py - hw.head.y)
    const dMouth = Math.hypot(player.px - hw.mouth.x, player.py - hw.mouth.y)
    if (e.phase >= 3 && e.flightTimer <= 0) { startTakeoff(e, state); return }
    if (rel > DRAGON.rearArc && dist < DRAGON.lash.reach && lashReaches(e, player)) { startLash(e, state); return }
    if (rel >= DRAGON.frontArc) return   // beside it, or where the tail cannot come: it keeps turning
    if (e.forceCharge) { startCharge(e, state); return }
    if (Math.min(dHead, dMouth) < DRAGON.bite.reach) {
      if (rng() < DRAGON.swipe.chance) startSwipe(e, state)
      else startBite(e, state, rng)
      return
    }
    if (e.phase >= 2 && dist > DRAGON.charge.minDist && rng() < DRAGON.charge.chance) { startCharge(e, state); return }
    if (dMouth < BREATH.len + 1.5 * TILE) { startBreath(e, state, rng); return }
    if (e.phase >= 2) startCharge(e, state)   // too far for the fire: it closes the gap
  },

  // --- bite ---
  bite_wind(e, state, delta) {
    e.neckRear = approach(e.neckRear, 1, 5 * delta)
    e.lunge = approach(e.lunge, 0, 6 * delta)   // (a second snap draws back from the first)
    // the head follows him for the first part of the wind-up and is then
    // committed: a step aside after that is a bite dodged
    if (e.stateTimer > e.stateDur * DRAGON.bite.commit) trackHead(e, state.player, 4 * delta)
    if (e.stateTimer <= 0) { enter(e, 'bite', DRAGON.bite.strike); cue(state, 'dragon-bite', e) }
  },
  bite(e, state, delta, rng) {
    const k = progress(e)
    e.neckRear = 1 - k
    e.lunge = k
    eachCaught(state, b => touches(e, b, ['head'], PLAYER_HALF + DRAGON.bite.pad) && firstMeet(e, state, b), b => {
      const { head } = headWorld(e)
      // the blow connected: no opening follows, even if a shield or a moment of grace kept it from hurting
      e.landed = true
      if (damagePlayer(state, DRAGON.bite.damage, 'hit', { px: head.x, py: head.y })) shove(e, b, e.px, e.py, DRAGON.bite.knock)
    })
    if (e.stateTimer > 0) return
    e.neckRear = 0; e.lunge = 1
    // a bite that bit leaves no opening; one that snapped on air may snap
    // again, quicker, once; after that the head lies out
    if (e.landed) enter(e, 'recover', DRAGON.bite.recover)
    else if (!e.snaps && rng() < DRAGON.bite.again[e.phase]) {
      e.snaps = 1
      enter(e, 'bite_wind', DRAGON.bite.againWind * DRAGON.phases[e.phase].wind)
    } else enter(e, 'spent', DRAGON.bite.spent)
  },

  // The moment after an attack: the head lies where the attack left it, and
  // head and neck are open (guardOf: 'open').
  spent(e, state, delta, rng) {
    e.neckRear = approach(e.neckRear, 0, 3 * delta)
    e.glow = approach(e.glow, 0, 2 * delta)
    e.wing = approach(e.wing, 0, 2 * delta)
    if (e.stateTimer < 0.3) e.lunge = approach(e.lunge, 0, 4 * delta)
    if (e.stateTimer <= 0) endAttack(e, rng)
  },
  recover(e, state, delta, rng) {
    relax(e, delta)
    if (e.stateTimer <= 0) endAttack(e, rng)
  },

  // --- head swipe ---
  swipe_wind(e, state, delta) {
    e.headAim = approach(e.headAim, swipeEnd(e, -DRAGON.swipe.cock), 4 * delta)
    e.neckRear = approach(e.neckRear, 0.25, 3 * delta)
    e.lunge = approach(e.lunge, 0, 4 * delta)
    if (e.stateTimer > 0) return
    e.swipeFrom = e.headAim
    enter(e, 'swipe', DRAGON.swipe.swing)
    cue(state, 'whirl', e)
  },
  swipe(e, state, delta) {
    const k = progress(e), s = 1 - (1 - k) * (1 - k)
    const from = e.headAim
    const to = e.swipeFrom + (swipeEnd(e, DRAGON.swipe.through) - e.swipeFrom) * s
    e.neckRear = approach(e.neckRear, 0, 6 * delta)
    // the head moves far in a frame: test along the way
    for (let i = 1; i <= 4; i++) {
      e.headAim = from + (to - from) * i / 4
      eachCaught(state, b => swipeTouches(e, b) && firstMeet(e, state, b), b => {
        e.landed = true
        const { head } = headWorld(e)
        if (damagePlayer(state, DRAGON.swipe.damage, 'hit', { px: head.x, py: head.y })) shove(e, b, e.px, e.py, DRAGON.swipe.knock)
      })
    }
    e.headAim = to
    if (e.stateTimer > 0) return
    if (e.landed) enter(e, 'recover', DRAGON.swipe.recover)
    else enter(e, 'spent', DRAGON.swipe.spent)
  },

  // --- breath ---
  breath_wind(e, state, delta) {
    e.neckRear = approach(e.neckRear, 1, 2.5 * delta)
    e.glow = approach(e.glow, 1, 2 * delta)
    // a sweep is read from the head cocked to the side it will start from
    trackHead(e, state.player, 2.5 * delta, e.sweepDir ? -e.sweepDir * DRAGON.breath.sweepArc : 0)
    if (e.stateTimer > 0) return
    if (e.sweepDir) {
      e.sweepFrom = e.headAim
      e.sweepTo = clamp(e.headAim + e.sweepDir * 2 * DRAGON.breath.sweepArc, -DRAGON.headYaw - 0.3, DRAGON.headYaw + 0.3)
    }
    e.dmgAcc = {}; e.burnAcc = 0; e.burned = 0; e.scorched = []
    enter(e, 'breath', e.sweepDir ? DRAGON.breath.sweep : DRAGON.breath.cone)
    cue(state, 'fire-burst', e)
  },
  breath(e, state, delta) {
    const { player } = state
    e.neckRear = approach(e.neckRear, 0.35, 3 * delta)
    e.glow = 1
    if (e.sweepDir) {
      const k = progress(e), s = k * k * (3 - 2 * k)
      e.headAim = e.sweepFrom + (e.sweepTo - e.sweepFrom) * s
    } else {
      trackHead(e, player, DRAGON.breath.track * delta)
    }
    const { mouth, ang } = headWorld(e)
    // the fire burns each body in the cone at its own pace (`dmgAcc` by body)
    if (!e.dmgAcc || typeof e.dmgAcc !== 'object') e.dmgAcc = {}
    eachCaught(state, b => pointInCone(b.px, b.py, mouth.x, mouth.y, ang, BREATH.half, BREATH.len), b => {
      const k = bodyKey(state, b)
      e.dmgAcc[k] = (e.dmgAcc[k] ?? 0) + DRAGON.breath.dps * delta
      while (e.dmgAcc[k] >= 1) { damagePlayer(state, 1, 'dot'); e.dmgAcc[k] -= 1; e.burned = (e.burned ?? 0) + 1 }
    })
    // from the second phase a sweep leaves the floor it crossed burning
    if (e.sweepDir && e.phase >= 2) {
      e.burnAcc += delta
      if (e.burnAcc >= DRAGON.breath.scorchEvery) {
        e.burnAcc = 0
        const tiles = []
        for (let d = 1.2 * TILE; d <= BREATH.len; d += 0.8 * TILE) {
          ignite(e, state, mouth.x + Math.cos(ang) * d, mouth.y + Math.sin(ang) * d, tiles)
        }
        // (hostile: it burns every member standing in it, game.js)
        if (tiles.length) state.fireZones?.push({ ...makeFireZone(tiles), hostile: true })
      }
    }
    if (e.stateTimer > 0) return
    e.sweepDir = 0; e.scorched = null
    // fire that caught the hero leaves no opening
    if ((e.burned ?? 0) >= DRAGON.breath.denyAt) enter(e, 'recover', DRAGON.breath.recover)
    else enter(e, 'spent', DRAGON.breath.spent)
  },

  // --- tail lash ---
  lash_wind(e, state, delta) {
    e.tailSwing = approach(e.tailSwing, -e.lashDir * DRAGON.lash.cock, 5 * delta)
    if (e.stateTimer <= 0) { e.lashFrom = e.tailSwing; enter(e, 'lash', DRAGON.lash.swing); cue(state, 'whirl', e) }
  },
  lash(e, state, delta) {
    const k = progress(e), s = 1 - (1 - k) * (1 - k)
    const from = e.tailSwing
    const to = e.lashFrom + (e.lashDir * DRAGON.lash.through - e.lashFrom) * s
    // the tip moves many px a frame: test along the way, not only where the frame ends
    for (let i = 1; i <= 4; i++) {
      e.tailSwing = from + (to - from) * i / 4
      eachCaught(state, b => touches(e, b, ['tail'], PLAYER_HALF + 4) && firstMeet(e, state, b), b => {
        if (damagePlayer(state, DRAGON.lash.damage, 'hit', { px: e.px, py: e.py })) shove(e, b, e.px, e.py, DRAGON.lash.knock)
      })
    }
    e.tailSwing = to
    if (e.stateTimer <= 0) enter(e, 'recover', DRAGON.lash.recover)
  },

  // --- wing buffet ---
  buffet_wind(e, state, delta) {
    e.wing = approach(e.wing, 1, 4 * delta)
    e.neckRear = approach(e.neckRear, 0.5, 3 * delta)
    if (e.stateTimer > 0) return
    enter(e, 'buffet', DRAGON.buffet.beat)
    e.gust = 1
    cue(state, 'wings', e); cue(state, 'shockwave', e); shake(state, 5, e)
    eachCaught(state, b => Math.hypot(b.px - e.px, b.py - e.py) < DRAGON.buffet.radius, b => {
      damagePlayer(state, DRAGON.buffet.damage, 'hit', { px: e.px, py: e.py })
      shove(e, b, e.px, e.py, DRAGON.buffet.knock)   // the wind throws even a hero who blocked the blow
    })
  },
  buffet(e, state, delta) {
    e.wing = approach(e.wing, -0.7, 12 * delta)
    if (e.stateTimer <= 0) enter(e, 'recover', DRAGON.buffet.recover)
  },

  // --- charge ---
  charge_wind(e, state, delta) {
    const { player } = state
    e.wing = approach(e.wing, -1, 4 * delta)
    e.neckRear = approach(e.neckRear, 0.6, 3 * delta)
    e.headAim = approach(e.headAim, 0, 3 * delta)
    if (e.stateTimer > DRAGON.charge.lock) {
      e.facing = easeAngle(e.facing, Math.atan2(player.py - e.py, player.px - e.px), 1.6 * delta)
    }
    e.lane = laneLength(e, state.map)
    if (e.stateTimer <= 0) { enter(e, 'charge', DRAGON.charge.max / DRAGON.charge.speed); cue(state, 'leap', e) }
  },
  charge(e, state, delta, rng) {
    const { player, map } = state
    e.neckRear = approach(e.neckRear, 0, 6 * delta)
    e.lunge = approach(e.lunge, CHARGE_LUNGE, 5 * delta)
    const ux = Math.cos(e.facing), uy = Math.sin(e.facing)
    let left = DRAGON.charge.speed * delta
    while (left > 0) {
      const step = Math.min(8, left); left -= step
      const nx = e.px + ux * step, ny = e.py + uy * step
      const { mouth } = headWorld(e)
      if (!canStand(map, e, nx, ny) || !walkableAt(map, mouth.x + ux * (step + 4), mouth.y + uy * (step + 4))) {
        // head first into the wall
        e.lunge = 0
        enter(e, 'stunned', DRAGON.charge.stun)
        cue(state, 'wall-slam', e); shake(state, 10, e)
        return
      }
      setPos(e, nx, ny)
      eachCaught(state, b => touches(e, b, ['head', 'neck', 'core'], PLAYER_HALF + 4) && firstMeet(e, state, b), b => {
        e.landed = true   // (connected: no opening, whether or not it hurt)
        if (damagePlayer(state, DRAGON.charge.damage, 'hit', { px: e.px, py: e.py })) {
          // thrown clear to the side he was on
          const side = toLocal(b.px, b.py, e).x >= 0 ? 1 : -1
          startKnockback(b, -uy * side, ux * side, DRAGON.charge.knock)
        }
      })
    }
    // no wall in its way: it skids to a stop, open if the hero got clear of it
    if (e.stateTimer <= 0) enter(e, e.landed ? 'recover' : 'spent', DRAGON.charge.skid)
  },
  stunned(e, state, delta, rng) {
    e.neckRear = approach(e.neckRear, 0, 3 * delta)
    e.lunge = approach(e.lunge, 0, 4 * delta)
    e.wing = approach(e.wing, -0.4, 3 * delta)
    e.headAim = Math.sin(e.breathTime * 5) * 0.25
    if (e.stateTimer <= 0) endAttack(e, rng, 0.5)
  },

  // --- roar ---
  roar(e, state, delta, rng) {
    e.wing = approach(e.wing, 1, 4 * delta)
    e.neckRear = approach(e.neckRear, 0.7, 4 * delta)
    e.lunge = approach(e.lunge, 0, 4 * delta)
    e.tailSwing = approach(e.tailSwing, 0, 4 * delta)
    e.glow = approach(e.glow, 0.7, 2 * delta)
    e.wingBeat = Math.sin(e.breathTime * 22) * 0.07
    if (!e.hitDone && progress(e) >= DRAGON.roar.shoveAt) {
      e.hitDone = true
      e.gust = 1
      shake(state, 9, e)
      eachCaught(state, b => Math.hypot(b.px - e.px, b.py - e.py) < DRAGON.roar.radius, b => shove(e, b, e.px, e.py, DRAGON.roar.knock))
    }
    if (e.stateTimer > 0) return
    e.wingBeat = 0
    if (e.phase >= 3) { startTakeoff(e, state); return }
    e.forceCharge = true   // the second phase opens with its new attack
    endAttack(e, rng, 0.4)
  },

  // --- flight ---
  takeoff(e, state, delta) {
    const { player, map } = state
    const k = progress(e)
    e.wing = approach(e.wing, 1, 5 * delta)
    e.wingBeat = Math.sin(e.breathTime * 16) * 0.35
    e.neckRear = approach(e.neckRear, 0.3, 3 * delta)
    e.headAim = approach(e.headAim, 0, 3 * delta)
    e.lift = k * k * (3 - 2 * k)
    if (!e.strafeTo && k >= 0.5) {
      // the line is fixed half-way up: over the hero and on past him, as far as the floor goes
      let dx = player.px - e.px, dy = player.py - e.py
      const d = Math.hypot(dx, dy)
      if (d < 1) { dx = Math.cos(e.facing); dy = Math.sin(e.facing) } else { dx /= d; dy /= d }
      let reach = 0
      while (reach < DRAGON.flight.past && walkableAt(map, player.px + dx * (reach + 16), player.py + dy * (reach + 16))) reach += 16
      e.strafeTo = { x: player.px + dx * reach, y: player.py + dy * reach }
    }
    if (e.strafeTo) e.facing = easeAngle(e.facing, Math.atan2(e.strafeTo.y - e.py, e.strafeTo.x - e.px), 5 * delta)
    if (e.stateTimer > 0) return
    e.lift = 1; e.burnAcc = 0; e.scorched = []
    const d = Math.hypot(e.strafeTo.x - e.px, e.strafeTo.y - e.py)
    enter(e, 'strafe', d / DRAGON.flight.speed + 0.05)
    cue(state, 'fire-burst', e)
  },
  strafe(e, state, delta) {
    e.lift = 1; e.glow = 1
    e.wingBeat = Math.sin(e.breathTime * 9) * 0.3
    const dx = e.strafeTo.x - e.px, dy = e.strafeTo.y - e.py
    const d = Math.hypot(dx, dy)
    const step = Math.min(d, DRAGON.flight.speed * delta)
    if (d > 0.001) {
      e.facing = easeAngle(e.facing, Math.atan2(dy, dx), 6 * delta)
      setPos(e, e.px + dx / d * step, e.py + dy / d * step)
    }
    // fire falls on the floor it passes over
    e.burnAcc += step
    if (e.burnAcc >= DRAGON.flight.burnEvery) {
      e.burnAcc = 0
      const tiles = [], r = DRAGON.flight.burnRadius
      for (let ty = Math.floor((e.py - r) / TILE); ty <= Math.floor((e.py + r) / TILE); ty++) {
        for (let tx = Math.floor((e.px - r) / TILE); tx <= Math.floor((e.px + r) / TILE); tx++) {
          const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2
          if (Math.hypot(cx - e.px, cy - e.py) <= r) ignite(e, state, cx, cy, tiles)
        }
      }
      if (tiles.length) state.fireZones?.push({ ...makeFireZone(tiles), hostile: true })
    }
    if (d - step < 4 || e.stateTimer <= 0) { e.strafeTo = null; e.scorched = null; e.landAt = null; enter(e, 'hover', DRAGON.flight.hover) }
  },
  hover(e, state, delta) {
    const { player, map } = state
    e.lift = 1
    e.glow = approach(e.glow, 0, 2 * delta)
    e.wingBeat = Math.sin(e.breathTime * 9) * 0.3
    e.facing = easeAngle(e.facing, Math.atan2(player.py - e.py, player.px - e.px), 2 * delta)
    let tx = player.px, ty = player.py
    if (e.stateTimer <= DRAGON.flight.lock) {
      // the place it comes down is fixed now, and is somewhere the body fits
      if (!e.landAt) {
        // the nearest floor with room for the body; failing any, where it took off from
        const cell = nearestPassable(navFor(map), e.x, e.y, 2, 24)
        e.landAt = cell ? { x: cell.x * TILE + TILE / 2, y: cell.y * TILE + TILE / 2 } : (e.tookOff ?? { x: e.px, y: e.py })
      }
      tx = e.landAt.x; ty = e.landAt.y
    }
    const dx = tx - e.px, dy = ty - e.py, d = Math.hypot(dx, dy)
    // once the place is fixed it flies as fast as it must to be over it when the time is up
    const speed = e.landAt ? Math.max(DRAGON.flight.hoverSpeed, d / Math.max(e.stateTimer, delta)) : DRAGON.flight.hoverSpeed
    const step = Math.min(d, speed * delta)
    if (d > 0.001) {
      const nx = e.px + dx / d * step, ny = e.py + dy / d * step
      // over floor it stays over floor; over a wall it may cross to get back
      if (e.landAt || fits(map, nx, ny) || !fits(map, e.px, e.py)) setPos(e, nx, ny)
    }
    if (e.stateTimer > 0) return
    // it comes down exactly on the place it fixed: never in a wall, where it
    // could neither walk nor, dying, leave its key in reach
    if (e.landAt) setPos(e, e.landAt.x, e.landAt.y)
    enter(e, 'dive', DRAGON.flight.dive)
  },
  dive(e, state, delta) {
    const k = progress(e)
    e.lift = 1 - k * k
    e.wing = approach(e.wing, -0.3, 6 * delta)
    e.wingBeat = approach(e.wingBeat, 0, 6 * delta)
    if (e.stateTimer > 0) return
    e.lift = 0; e.landAt = null
    e.gust = 1
    cue(state, 'shockwave', e); shake(state, 12, e)
    eachCaught(state, b => Math.hypot(b.px - e.px, b.py - e.py) < DRAGON.flight.slamRadius, b => {
      if (damagePlayer(state, DRAGON.flight.slamDamage, 'hit', { px: e.px, py: e.py })) shove(e, b, e.px, e.py, DRAGON.flight.slamKnock)
    })
    e.flightTimer = DRAGON.flight.every
    enter(e, 'winded', DRAGON.flight.winded)
  },
  winded(e, state, delta, rng) {
    relax(e, delta)
    e.wing = approach(e.wing, -0.4, 3 * delta)
    if (e.stateTimer <= 0) endAttack(e, rng, 0.5)
  },
}

function startBite(e, state, rng = Math.random) {
  const [lo, hi] = DRAGON.bite.vary
  e.snaps = 0
  enter(e, 'bite_wind', DRAGON.bite.wind * DRAGON.phases[e.phase].wind * (lo + (hi - lo) * rng()))
}
// The swipe comes through on the hero's side: it cocks past him to the
// other. `swipeAt` is where he stood (the head's angle off the body's line)
// and `swipeDir` the side he is on.
function startSwipe(e, state) {
  const { player } = state
  const from = toWorld(0, -BH * 0.46, e)
  const rel = wrap(Math.atan2(player.py - from.y, player.px - from.x) - e.facing)
  e.swipeDir = rel >= 0 ? 1 : -1
  e.swipeAt = clamp(rel, -DRAGON.headYaw, DRAGON.headYaw)
  enter(e, 'swipe_wind', DRAGON.swipe.wind * DRAGON.phases[e.phase].wind)
}
// The head's angle `by` radians past where the hero stood, toward his side
// (negative: toward the far side), within what the neck allows.
export const swipeEnd = (e, by) => clamp((e.swipeAt ?? 0) + (e.swipeDir ?? 1) * by, -DRAGON.headYaw - 0.3, DRAGON.headYaw + 0.3)
// Whether the swinging head, or the end of the neck it swings on, meets `b`.
function swipeTouches(e, b) {
  const caps = dragonCapsules(e), necks = caps.filter(c => c.part === 'neck')
  const pad = PLAYER_HALF + DRAGON.swipe.pad
  return [...caps.filter(c => c.part === 'head'), necks[necks.length - 1]]
    .some(c => c && pointInCapsule(b.px, b.py, c.ax, c.ay, c.bx, c.by, c.radius + pad))
}
function startBreath(e, state, rng) {
  e.sweepDir = e.phase >= 2 && rng() < DRAGON.breath.sweepChance ? (rng() < 0.5 ? 1 : -1) : 0
  enter(e, 'breath_wind', DRAGON.breath.wind * DRAGON.phases[e.phase].wind)
}
// The tail cocks away from the hero and comes through on his side (a positive
// swing carries the tail toward local -x).
const lashSide = (e, player) => toLocal(player.px, player.py, e).x >= 0 ? -1 : 1
function startLash(e, state) {
  e.lashDir = lashSide(e, state.player)
  enter(e, 'lash_wind', DRAGON.lash.wind * DRAGON.phases[e.phase].wind)
}
// Would a lash begun now pass through where the hero stands? The swing is
// tried at a dozen points on a copy: the dragon does not lash at a hero the
// tail cannot come to.
export function lashReaches(e, player) {
  const dir = lashSide(e, player)
  const probe = { ...e, tailLag: 0 }
  for (let i = 0; i <= 12; i++) {
    probe.tailSwing = -dir * DRAGON.lash.cock + dir * (DRAGON.lash.cock + DRAGON.lash.through) * i / 12
    if (touches(probe, player, ['tail'], PLAYER_HALF + 4)) return true
  }
  return false
}
function startBuffet(e, state) {
  e.crowd = 0
  enter(e, 'buffet_wind', DRAGON.buffet.wind * DRAGON.phases[e.phase].wind)
}
function startCharge(e, state) {
  e.forceCharge = false
  e.lane = laneLength(e, state.map)
  enter(e, 'charge_wind', DRAGON.charge.wind * DRAGON.phases[e.phase].wind)
}
function startRoar(e, state) {
  e.sweepDir = 0; e.scorched = null; e.crowd = 0
  enter(e, 'roar', DRAGON.roar.time)
  cue(state, 'dragon-roar', e)
}
function startTakeoff(e, state) {
  const { player } = state
  e.strafeTo = null; e.landAt = null
  e.tookOff = { x: e.px, y: e.py }
  enter(e, 'takeoff', DRAGON.flight.takeoff)
  e.gust = 1
  cue(state, 'wings', e)
  // the downdraught clears the hero from under it; it does not hurt
  eachCaught(state, b => Math.hypot(b.px - e.px, b.py - e.py) < DRAGON.flight.gust, b => shove(e, b, e.px, e.py, DRAGON.flight.gustKnock))
}

// Set fire to the floor tile under a world point, once per breath.
function ignite(e, state, wx, wy, tiles) {
  const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE)
  const key = `${tx},${ty}`
  if (e.scorched.includes(key) || !walkableAt(state.map, wx, wy)) return
  e.scorched.push(key)
  tiles.push({ x: tx, y: ty })
}

// How far ahead of its centre the charging head is: the neck out straight.
const CHARGE_LUNGE = 0.6
const CHARGE_HEAD = -rigPose({ lunge: CHARGE_LUNGE }).mouth.y
// The lane the charge will run, measured from the body's centre to where the
// head will stop: the same two tests the charge itself stops on (the body
// fits, the floor ahead of the mouth is floor). The renderers warn with it.
export function laneLength(e, map) {
  const ux = Math.cos(e.facing), uy = Math.sin(e.facing)
  let d = 0
  while (d < DRAGON.charge.max && canStand(map, e, e.px + ux * (d + 8), e.py + uy * (d + 8)) &&
         walkableAt(map, e.px + ux * (d + 12 + CHARGE_HEAD), e.py + uy * (d + 12 + CHARGE_HEAD))) d += 8
  return d + CHARGE_HEAD
}

// Walk a step toward the hero: straight at him where the body fits, round
// what is in the way otherwise. A heavy body walks where it faces, so it
// turns first and comes on once it is turned.
function walkToward(e, state, step) {
  const { map, player } = state
  let tx = player.px, ty = player.py
  const dx0 = tx - e.px, dy0 = ty - e.py, d0 = Math.hypot(dx0, dy0)
  if (d0 < 1) return
  // a wall straight ahead: round it by the path
  if (fits(map, e.px, e.py) && !fits(map, e.px + dx0 / d0 * TILE, e.py + dy0 / d0 * TILE)) {
    e.pathT = (e.pathT ?? 0) - step
    if (!e.path || e.pathT <= 0) {
      e.path = findPath(navFor(map), e.x, e.y, player.x, player.y, 2)
      e.pathT = TILE
    }
    const next = e.path?.find(c => c.x !== e.x || c.y !== e.y)
    if (next) { tx = next.x * TILE + TILE / 2; ty = next.y * TILE + TILE / 2 }
  } else {
    e.path = null
  }
  const dx = tx - e.px, dy = ty - e.py, d = Math.hypot(dx, dy)
  if (d < 1) return
  const along = Math.max(0.15, Math.cos(wrap(Math.atan2(dy, dx) - e.facing)))
  const mx = dx / d * step * along, my = dy / d * step * along
  if (canStand(map, e, e.px + mx, e.py + my)) setPos(e, e.px + mx, e.py + my)
  else if (canStand(map, e, e.px + mx, e.py)) setPos(e, e.px + mx, e.py)
  else if (canStand(map, e, e.px, e.py + my)) setPos(e, e.px, e.py + my)
}
