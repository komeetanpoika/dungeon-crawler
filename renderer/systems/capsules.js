// The dragon boss's hit shapes: a row of capsules laid along the skeleton
// systems/dragon-rig.js works out, so every shape sits on the part that is
// drawn there. No DOM/map/Electron imports.
//
// Parts: `head` (the skull, the soft spot), `neck` (one capsule per neck
// segment), `core` (the chest and the hips: the mass that blocks the hero),
// `tail` (one per tail segment). What a blow does to each part is the fight's
// rule, not geometry: see strikeDragon in systems/dragonboss.js and the strike
// table of data/dragon-boss.js.
import { rigPose, toWorld, neckWidth, tailWidth, NECK_SEGS, TAIL_SEGS, SNOUT, BW, TILE } from './dragon-rig.js'

// Distance from point (px,py) to segment a->b, then compare to radius.
export function pointInCapsule(px, py, ax, ay, bx, by, radius) {
  const dx = bx - ax, dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  const cx = ax + dx * t, cy = ay + dy * t
  return Math.hypot(px - cx, py - cy) <= radius
}

// The chest is the body's full width; the hips taper toward the tail.
const CHEST = { ay: -0.55 * TILE, by: 0.45 * TILE, radius: BW * 0.5 }
const HIPS  = { ay:  0.45 * TILE, by: 1.35 * TILE, radius: BW * 0.3 }
const HEAD_R = 0.55 * TILE

function localCapsules(e, pose) {
  const out = []
  const { neck, tail, head, headAng } = pose
  out.push({ part: 'head', ax: head.x, ay: head.y,
    bx: head.x + Math.cos(headAng) * (SNOUT - HEAD_R * 0.5), by: head.y + Math.sin(headAng) * (SNOUT - HEAD_R * 0.5),
    radius: HEAD_R })
  for (let i = 0; i < NECK_SEGS; i++) {
    out.push({ part: 'neck', ax: neck[i].x, ay: neck[i].y, bx: neck[i + 1].x, by: neck[i + 1].y, radius: neckWidth(i) / 2 })
  }
  out.push({ part: 'core', ax: 0, ay: CHEST.ay, bx: 0, by: CHEST.by, radius: CHEST.radius })
  out.push({ part: 'core', ax: 0, ay: HIPS.ay, bx: 0, by: HIPS.by, radius: HIPS.radius })
  for (let i = 0; i < TAIL_SEGS; i++) {
    out.push({ part: 'tail', ax: tail[i].x, ay: tail[i].y, bx: tail[i + 1].x, by: tail[i + 1].y, radius: tailWidth(i) / 2 })
  }
  return out
}

// Every capsule in world px: [{ part, ax, ay, bx, by, radius }]. `pose` may be
// passed by a caller that already has it.
export function dragonCapsules(e, pose = rigPose(e)) {
  return localCapsules(e, pose).map(cap => {
    const a = toWorld(cap.ax, cap.ay, e), b = toWorld(cap.bx, cap.by, e)
    return { part: cap.part, ax: a.x, ay: a.y, bx: b.x, by: b.y, radius: cap.radius }
  })
}

// Which parts does the world point land in? (A point can sit in two at a
// seam: the neck's base under the chest, say.)
export function partsAt(px, py, e, pad = 0) {
  const parts = new Set()
  for (const cap of dragonCapsules(e)) {
    if (pointInCapsule(px, py, cap.ax, cap.ay, cap.bx, cap.by, cap.radius + pad)) parts.add(cap.part)
  }
  return parts
}

// Closest point on segment a->b to (px,py).
function closestOnSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return [ax + dx * t, ay + dy * t]
}

// The parts a melee swing reaches, as a Map of part -> the world point the
// blade meets it at. swingHit(cx, cy) -> boolean: does the player's swing
// cover world point (cx,cy)? A capsule is reached when the point of its
// surface facing the player is in the swing (or the player stands inside it).
export function partsStruck(player, e, swingHit) {
  const parts = new Map()
  for (const cap of dragonCapsules(e)) {
    if (parts.has(cap.part)) continue
    const [cx, cy] = closestOnSeg(player.px, player.py, cap.ax, cap.ay, cap.bx, cap.by)
    const d = Math.hypot(player.px - cx, player.py - cy)
    const sx = d > cap.radius ? cx + (player.px - cx) / d * cap.radius : player.px
    const sy = d > cap.radius ? cy + (player.py - cy) / d * cap.radius : player.py
    if (swingHit(sx, sy)) parts.set(cap.part, { x: sx, y: sy })
  }
  return parts
}

// True when a player half-box centred at (px,py) would intrude the solid
// core. A dragon in the air blocks nobody.
export function coreBlocks(px, py, half, e) {
  if ((e.lift ?? 0) > 0.35) return false
  const cores = dragonCapsules(e).filter(c => c.part === 'core')
  for (const [cx, cy] of [[px-half,py-half],[px+half,py-half],[px-half,py+half],[px+half,py+half]]) {
    for (const core of cores) {
      if (pointInCapsule(cx, cy, core.ax, core.ay, core.bx, core.by, core.radius)) return true
    }
  }
  return false
}

// If the point is inside the core, the nearest point just outside it (the
// body walked onto the hero: he is pushed out, not trapped). Null when clear.
export function pushOutOfCore(px, py, half, e) {
  if ((e.lift ?? 0) > 0.35) return null
  let best = null
  for (const core of dragonCapsules(e)) {
    if (core.part !== 'core') continue
    const [cx, cy] = closestOnSeg(px, py, core.ax, core.ay, core.bx, core.by)
    const d = Math.hypot(px - cx, py - cy)
    const need = core.radius + half * Math.SQRT2 + 1
    if (d >= need) continue
    const ux = d > 0.001 ? (px - cx) / d : 1, uy = d > 0.001 ? (py - cy) / d : 0
    const cand = { x: cx + ux * need, y: cy + uy * need, depth: need - d }
    if (!best || cand.depth > best.depth) best = cand
  }
  return best
}
