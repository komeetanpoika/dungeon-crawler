// The helpers against the dragon boss (systems/dragonboss.js): it can only
// watch one of you. Where on it a helper aims, where it may stand, whether a
// blow from it would bite just now, and when it steps out of what the dragon
// is doing. Pure: no `state`. party-brain.js helperInput asks these when its
// foe is the dragon, and presses through the hero's own code as ever.
//
// - Aim: the neck's fourth joint (`neckAim`), not the body's centre: the
//   body turns every blow, and the joint sits past the wings' reach.
// - Stand (`safeFrom`): an Archer or a Mage off the body by the wings' throw
//   and, unless it is the one the dragon goes for (who is attacked wherever
//   it stands), out of the head's bite, each with PARTY.dragonKeep tiles to
//   spare; the Warrior beside the neck, just outside where the wings are roused.
// - Press only when a blow from it would bite (`wouldBite`: the neck is
//   soft to it), so it does not spend its shots on the scales.
// - Step out (`dodgeFrom`) of a bite, a swipe, the fire, the charge's lane,
//   the tail, the wings and the landing ring, once a wind-up has run
//   PARTY.dodgeReact seconds: a helper is late to read a tell, as a person is.
import { rigPose, headWorld, toWorld, toLocal, BREATH, BH, TILE } from './dragon-rig.js'
import { softNeckFor, swipeEnd } from './dragonboss.js'
import { DRAGON } from '../data/dragon-boss.js'
import { PARTY } from '../data/party.js'

const unit = (x, y) => { const d = Math.hypot(x, y); return d > 0.001 ? { x: x / d, y: y / d } : { x: 1, y: 0 } }
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by)

// The point the helpers aim at, as a foe-shaped record ({ px, py, x, y }).
export function neckAim(e) {
  const p = rigPose(e), n = toWorld(p.neck[3].x, p.neck[3].y, e)
  return { px: n.x, py: n.y, x: Math.floor(n.x / TILE), y: Math.floor(n.y / TILE) }
}

// Whether `member` may stand on tile (x, y) to fight the dragon.
export function safeFrom(e, member) {
  const melee = member.attackMode === 'melee' || e.aimKey === member.attackMode
  const { head, mouth } = headWorld(e)
  const body = melee ? DRAGON.buffet.crowdRadius + 0.25 * TILE : DRAGON.buffet.radius + PARTY.dragonKeep * TILE
  const bite = DRAGON.bite.reach + PARTY.dragonKeep * TILE
  return (x, y) => {
    const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2
    if (dist(cx, cy, e.px, e.py) < body) return false
    return melee || Math.min(dist(cx, cy, head.x, head.y), dist(cx, cy, mouth.x, mouth.y)) >= bite
  }
}

// Whether a blow from the member keyed `key` would bite the neck just now.
export const wouldBite = (e, key) => softNeckFor(e, key)

// Where `member` (keyed `key`) should step, as a unit vector, to get out of
// what the dragon is doing; null when nothing it does threatens them.
export function dodgeFrom(member, e, key) {
  const st = e.state ?? 'idle'
  const ran = (e.stateDur ?? 0) - (e.stateTimer ?? 0)
  if (st.endsWith('_wind') && ran < PARTY.dodgeReact) return null
  const m = PARTY.dodgeMargin * TILE
  const mx = member.px, my = member.py
  const { head, mouth, ang } = headWorld(e)
  const fx = Math.cos(ang), fy = Math.sin(ang)
  // across the line from (ox, oy) along (dx, dy), to the side the member is on
  const across = (ox, oy, dx, dy) => (mx - ox) * -dy + (my - oy) * dx >= 0 ? { x: -dy, y: dx } : { x: dy, y: -dx }
  switch (st) {
    case 'bite_wind': case 'bite': {
      if (Math.min(dist(mx, my, head.x, head.y), dist(mx, my, mouth.x, mouth.y)) >= DRAGON.bite.reach + m) return null
      // the snap goes along the head's line: off that line only its target steps
      const along = (mx - head.x) * fx + (my - head.y) * fy
      const off = Math.abs((mx - head.x) * -fy + (my - head.y) * fx)
      if (e.aimKey !== undefined && e.aimKey !== key && (along < 0 || off > TILE + m)) return null
      return across(head.x, head.y, fx, fy)
    }
    case 'swipe_wind': case 'swipe': {
      // the head sweeps a short arc round the shoulders, through its target:
      // inside that arc and within the head's reach, back off out of it
      const sh = toWorld(0, -BH * 0.46, e)
      const rel = Math.atan2(my - sh.y, mx - sh.x) - e.facing
      const a = Math.atan2(Math.sin(rel), Math.cos(rel))
      const a0 = swipeEnd(e, -DRAGON.swipe.cock), a1 = swipeEnd(e, DRAGON.swipe.through)
      if (a < Math.min(a0, a1) - 0.35 || a > Math.max(a0, a1) + 0.35) return null
      if (dist(mx, my, sh.x, sh.y) < dist(mouth.x, mouth.y, sh.x, sh.y) + TILE + m) return unit(mx - sh.x, my - sh.y)
      return null
    }
    case 'breath_wind': case 'breath': {
      const d = dist(mx, my, mouth.x, mouth.y)
      if (d > BREATH.len + m) return null
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(my - mouth.y, mx - mouth.x) - ang), Math.cos(Math.atan2(my - mouth.y, mx - mouth.x) - ang)))
      // a sweep crosses the whole front: back off past the flame's length
      if (e.sweepDir) return off < Math.PI / 2 + 0.3 ? unit(mx - mouth.x, my - mouth.y) : null
      if (off > BREATH.half + 0.35) return null
      return across(mouth.x, mouth.y, fx, fy)
    }
    case 'charge_wind': case 'charge': {
      const l = toLocal(mx, my, e)
      const ahead = -l.y, lane = (e.lane ?? DRAGON.charge.max) + 2 * TILE
      if (ahead < -2 * TILE || ahead > lane || Math.abs(l.x) > DRAGON.charge.width / 2 + m) return null
      const ux = Math.cos(e.facing), uy = Math.sin(e.facing)
      return across(e.px, e.py, ux, uy)
    }
    case 'lash_wind': case 'lash': {
      const l = toLocal(mx, my, e)
      if (l.y > 0 && dist(mx, my, e.px, e.py) < DRAGON.lash.reach + m) return unit(mx - e.px, my - e.py)
      return null
    }
    case 'buffet_wind':
      return dist(mx, my, e.px, e.py) < DRAGON.buffet.radius + m ? unit(mx - e.px, my - e.py) : null
    case 'hover': case 'dive': {
      const at = st === 'hover' ? e.landAt : { x: e.px, y: e.py }
      if (!at) return null
      return dist(mx, my, at.x, at.y) < DRAGON.flight.slamRadius + m ? unit(mx - at.x, my - at.y) : null
    }
    default: return null
  }
}
