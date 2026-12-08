// Projectile stepping: movement, wall/maxDist stop, and friendly-vs-enemy
// hit resolution (pierce, fork, chain, onHit status effects, shield
// absorption, boss immunity). A hit is the projectile's point landing on
// the target's body (systems/hitbox.js), never a fixed radius from its centre. Lifted out of game.js so it is unit-testable
// without a DOM/canvas — game.js supplies hurt/detonate/damagePlayer/
// isHittable/cull as hooks; the only thing this module reaches for on its own
// is the faction rule chaining obeys (isSpellTarget), and the one a tribe's
// own shot obeys: a friendly projectile with `tribe` (a seal guard's harpoon,
// systems/tribes.js) lands on enemies only, and never on that tribe's people.
import { isWalkable } from './entities.js'
import { isSpellTarget, isEnemy } from './factions.js'
import { tribeOf } from './tribes.js'
import { startKnockback } from './knockback.js'
import { pointHits, PLAYER_SHAPE } from './hitbox.js'
import { applyRoot } from './status.js'
import { afflict } from './afflict.js'

const TILE_SIZE = 32
// A projectile is a 4x4 square (canvas.js), so its own half-width pads
// every body it tests against (systems/hitbox.js).
const PROJECTILE_PAD = 2

// Entities aren't guaranteed an id (most are plain spawned objects); hitIds
// needs stable identity, so stamp one on first use — same pattern wizard.js
// uses for its own id field.
function idOf(e) {
  if (e.id === undefined) e.id = (e.type ?? 'e') + '_' + Math.random().toString(36).slice(2)
  return e.id
}

// Split a forking projectile into `count` copies fanned around its current
// heading by `spread` radians each (the unit the weapon tables use — the
// splitbow's Math.PI / 9 is 20° between neighbours). The middle copy (for an
// odd count) keeps the exact original dx/dy — no trig round-trip — so "straight ahead" is
// really straight ahead; the rest are rotated by their offset from centre.
export function makeForks(p) {
  const { count, spread } = p.fork
  const speed = Math.hypot(p.dx, p.dy)
  const baseAngle = Math.atan2(p.dy, p.dx)
  const mid = (count - 1) / 2
  const forks = []
  for (let i = 0; i < count; i++) {
    const offset = i - mid
    const base = { ...p, fork: undefined, forked: true, distTraveled: 0, hitIds: new Set(p.hitIds) }
    if (offset === 0) {
      forks.push(base)
    } else {
      const angle = baseAngle + offset * spread
      forks.push({ ...base, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed })
    }
  }
  return forks
}

// Point a chaining projectile at the nearest candidate within p.chain.range
// that isn't already in p.hitIds, rescaling dx/dy to the projectile's
// original speed. `entities` is the caller's pre-filtered candidate list
// (hittable, boss-immune already excluded) so this stays a plain geometry
// helper with no rules knowledge of its own. Returns the target entity, or
// null if nothing qualifies — the caller ends the chain in that case.
export function retargetChain(p, entities) {
  const hitIds = p.hitIds ?? new Set() // tolerate a bare call with no hitIds yet
  const speed = Math.hypot(p.dx, p.dy)
  let best = null
  let bestDist = Infinity
  for (const e of entities) {
    if (hitIds.has(idOf(e))) continue
    const dist = Math.hypot(e.px - p.px, e.py - p.py)
    if (dist <= p.chain.range && dist < bestDist) { best = e; bestDist = dist }
  }
  if (!best) return null
  const dx = best.px - p.px
  const dy = best.py - p.py
  const len = Math.hypot(dx, dy) || 1
  p.dx = (dx / len) * speed
  p.dy = (dy / len) * speed
  return best
}

// stun sets a floor on stunTimer (never shortens an existing longer stun);
// knockback rides the projectile's own travel direction, pushing the target
// further along the shot rather than back toward the shooter.
// root holds the struck to the spot (the Bolas; a boss walks out of it),
// afflict leaves venom or fire on it (the Blowpipe's dart).
function applyOnHit(p, target) {
  if (p.onHit.stun !== undefined) target.stunTimer = Math.max(target.stunTimer ?? 0, p.onHit.stun)
  if (p.onHit.knockback !== undefined) startKnockback(target, p.dx, p.dy, p.onHit.knockback)
  if (p.onHit.root !== undefined && !target.isBoss && target.type !== 'dragon_boss') applyRoot(target, p.onHit.root)
  if (p.onHit.afflict) afflict(target, p.onHit.afflict)
}

// How far a banked arrow looks for someone to turn on.
export const BOUNCE_RANGE = 7 * TILE_SIZE

// A `bounce` projectile that has just flown into a wall (the Kimmoke's
// arrow): step it back to the last open spot and send it on. It turns on the
// nearest thing a spell may seek within BOUNCE_RANGE (so a wall is a way
// round a corner); with nobody about it glances off the way a ball would.
// Returns false when there is nowhere to go (the arrow breaks).
export function bounceOff(p, map, delta, candidates = []) {
  const open = (px, py) => {
    const t = map?.[Math.floor(py / TILE_SIZE)]?.[Math.floor(px / TILE_SIZE)]
    return !!t && isWalkable(t.tile, t)
  }
  const bx = p.px - p.dx * delta, by = p.py - p.dy * delta
  if (!open(bx, by)) return false
  const speed = Math.hypot(p.dx, p.dy)
  let best = null, bestD = BOUNCE_RANGE
  for (const e of candidates) {
    if (p.hitIds?.has(e.id)) continue
    const d = Math.hypot(e.px - bx, e.py - by)
    if (d <= bestD) { best = e; bestD = d }
  }
  if (best && bestD > 1) {
    p.dx = ((best.px - bx) / bestD) * speed
    p.dy = ((best.py - by) / bestD) * speed
  } else {
    const openX = open(p.px, by), openY = open(bx, p.py)
    if (!openX || openY) p.dx = -p.dx
    if (!openY || openX) p.dy = -p.dy
  }
  p.px = bx; p.py = by
  p.bounce -= 1
  p.bounced = true
  return true
}

// Advance every projectile one frame. Mutates state.projectiles (replaced
// with the survivors) and state.entities (via hooks.hurt's replacement
// entity, and hooks.cull's culling); returns { hits } for callers that want
// a count (e.g. combo/sfx bookkeeping upstream). hooks: { hurt(e, damage, p)
// -> entity, detonate(px, py, blastTiles, { fireOnly }, { owner, struck }) —
// the fifth argument names the shooter and the entity struck directly (null
// at a wall or the end of range), for PvP's burst and kill credit —
// damagePlayer(damage, from, hero) — hero is the body the shot met, heroes(p) (optional)
// the bodies hostile shot p can meet (absent: just state.player), reflected(p, hero) (optional)
// told when a Mirror Shield turned a shot round,
// isHittable(e), cull(entities) -> entities (optional, defaults to identity
// — game.js passes its real cullDead with the keep predicate it uses
// elsewhere, since a corpse can sit at 0 hp without isHittable/dying saying
// so, and would otherwise soak a second projectile arriving the same frame),
// as(p, fn) (optional) runs fn as the shot's maker: a friendly shot's hit
// (hurt, landed, its burst, the cull) and every burst are resolved inside it
// (game.js: the member of the party whose key the shot carries),
// spares(p, e) (optional) true when a friendly shot passes through `e`: it is
// neither struck nor sought by a chain or a banked arrow (game.js: a helper
// of the party spares all but the party's foe),
// dragonShot(e, p, pad) (optional) a friendly shot touching the dragon boss:
// the struck dragon (the same object for a glance) when the shot meets one
// of its parts, null when it flies on; run as the shot's maker. Without it
// every friendly shot passes the dragon by, as it always did }.
export function stepProjectiles(state, delta, hooks) {
  const { player, map } = state
  const cull = hooks.cull ?? (entities => entities)
  const as = hooks.as ?? ((shot, fn) => fn())
  const spares = hooks.spares ?? (() => false)
  let hits = 0
  const live = []

  for (const p of state.projectiles) {
    const speed = Math.hypot(p.dx, p.dy)
    p.px += p.dx * delta
    p.py += p.dy * delta
    // Unlike the old game.js loop (which only tracked this under maxDist),
    // distTraveled is always accumulated — fork's `after` threshold needs it
    // even on projectiles with no maxDist of their own.
    p.distTraveled = (p.distTraveled ?? 0) + speed * delta

    if (p.maxDist !== undefined && p.distTraveled >= p.maxDist) {
      if (p.explodes) as(p, () => hooks.detonate(p.lastPx ?? p.px, p.lastPy ?? p.py, p.blastTiles, { fireOnly: !!p.fireOnly }, { owner: p.owner, struck: null }))
      continue // culled: ran out of range
    }

    const tile = map?.[Math.floor(p.py / TILE_SIZE)]?.[Math.floor(p.px / TILE_SIZE)]
    if (!tile || !isWalkable(tile.tile, tile)) {
      if (p.friendly && p.bounce > 0) {
        const seen = state.entities.filter(e => isSpellTarget(e) && e.type !== 'dragon_boss' && hooks.isHittable(e) && !spares(p, e))
        if (bounceOff(p, map, delta, seen)) { live.push(p); continue }
      }
      if (p.explodes) as(p, () => hooks.detonate(p.lastPx ?? p.px, p.lastPy ?? p.py, p.blastTiles, { fireOnly: !!p.fireOnly }, { owner: p.owner, struck: null }))
      continue // culled: hit a wall
    }
    if (p.explodes) { p.lastPx = p.px; p.lastPy = p.py }

    // Fork before the hit-test: past `after` px the original is replaced by
    // its fanned copies, which fly on (and can themselves hit) next frame.
    // (No `!p.forked` guard needed: makeForks clears `fork` on every copy,
    // so `p.fork` is already falsy on anything that has already forked.)
    if (p.fork && p.distTraveled >= p.fork.after) {
      live.push(...makeForks(p))
      continue
    }

    let consumed = false

    if (p.friendly) {
      p.hitIds ??= new Set()
      let target = null
      for (const e of state.entities) {
        if (!hooks.isHittable(e)) continue
        if (p.owner !== undefined && e.id === p.owner) continue // PvP: a shot never hits its shooter
        if (p.tribe && (!isEnemy(e) || tribeOf(e) === p.tribe)) continue // a tribe's shot: enemies only, never its own
        if (e.type === 'dragon_boss') {
          // its scales judge the shot as they judge a blade (hooks.dragonShot):
          // spent on a part it touches, glance or hit; nothing else of a shot's
          // (pierce, chain, its onHit) reaches the dragon
          if (!hooks.dragonShot || p.tribe || p.hitIds.has(idOf(e)) || spares(p, e)) continue
          const struck = as(p, () => hooks.dragonShot(e, p, PROJECTILE_PAD))
          if (!struck) continue
          state.entities = state.entities.map(x => x === e ? struck : x)
          hits++
          consumed = true
          as(p, () => {
            if (p.explodes) hooks.detonate(p.px, p.py, p.blastTiles, { fireOnly: !!p.fireOnly }, { owner: p.owner, struck })
            state.entities = cull(state.entities)
          })
          break
        }
        if (p.hitIds.has(idOf(e))) continue
        // (and it flies through whoever its maker spares)
        if (pointHits(e, p.px, p.py, PROJECTILE_PAD) && !spares(p, e)) { target = e; break }
      }
      // the hit is resolved as whoever made the shot (hooks.as), the burst and the cull with it
      if (target) as(p, () => {
        if (target.type === 'wizard' && target.shieldTimer > 0 && !p.piercesShield) {
          consumed = true // shield absorbs the hit outright: no damage, no onHit, no pierce/chain
        } else {
          const struck = hooks.hurt(target, p.damage, p)
          state.entities = state.entities.map(e => e === target ? struck : e)
          hits++
          p.hitIds.add(idOf(target))
          if (p.onHit) applyOnHit(p, struck)
          // what else the hit does is the caller's (a ring's fire, a wand's
          // siphon or its trade of places): told once per thing struck
          hooks.landed?.(p, struck)

          if (p.chain && p.chain.left > 0) {
            // Chain wins over pierce when a projectile somehow carries both
            // (deliberate: a chaining shot retargets instead of piercing).
            // A chain *seeks* its next victim, so it obeys isSpellTarget
            // rather than the caller's plain hittable test: a spark arcing
            // through a village must never pick out the baker. (isSpellTarget
            // is isHittable minus peaceful villagers, so it stands alone.)
            const candidates = state.entities.filter(e =>
              isSpellTarget(e) && e.type !== 'dragon_boss' && (p.owner === undefined || e.id !== p.owner) && !spares(p, e))
            const next = retargetChain(p, candidates)
            if (next) p.chain.left--
            else consumed = true // nothing left in range: chain ends
          } else if (p.pierce !== undefined && p.pierce > 0) {
            p.pierce--
          } else {
            consumed = true // single-target hit: projectile spent
          }
        }
        // Direct-impact blast: fires on ANY resolved hit, including one a
        // shield absorbed (mirrors the original game.js `hit = true` before
        // the shield fallthrough) — at the projectile's current position,
        // not lastPx/lastPy (that pair is only for the wall/maxDist stop).
        if (p.explodes) hooks.detonate(p.px, p.py, p.blastTiles, { fireOnly: !!p.fireOnly }, { owner: p.owner, struck: target })
        // A hit can drop an entity to 0 hp without removing it — isHittable
        // only checks `dying`, not hp — so cull now, after the replacement
        // above has landed in state.entities, or a second projectile later
        // in this same frame could still find the corpse as a target.
        state.entities = cull(state.entities)
      })
    } else {
      // the first body the shot meets (a party's, as the hook gives them for this shot: hooks.heroes; else the hero)
      const hero = (hooks.heroes?.(p) ?? [player]).find(h => pointHits(h, p.px, p.py, PROJECTILE_PAD, PLAYER_SHAPE))
      if (hero) {
        // 'reflect': a Mirror Shield stopped it (systems/shield.js). The shot
        // turns round and is the hero's own from here on.
        if (hooks.damagePlayer(p.damage, { px: p.px, py: p.py }, hero) === 'reflect') {
          p.dx = -p.dx; p.dy = -p.dy
          p.friendly = true
          p.via = 'shot'
          p.hitIds = new Set()
          p.distTraveled = 0   // its range starts again: it must reach whoever sent it
          delete p.tribe
          hooks.reflected?.(p, hero)
        } else {
          hits++
          consumed = true
        }
      }
    }

    if (!consumed) live.push(p)
  }

  state.projectiles = live
  return { hits }
}
