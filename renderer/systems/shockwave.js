// Maunonmiekka's on-hit magic: a crimson shockwave bursts from the struck
// enemy, splashing damage + knockback onto nearby enemies. Pure — game.js
// owns the visuals (state.shockwaves) and calls this for the gameplay part.
import { startKnockback } from './knockback.js'
import { nearestPoint } from './hitbox.js'

export const SHOCK_RADIUS = 80    // px
export const SHOCK_DAMAGE = 3
export const SHOCK_KNOCKBACK = 30 // px of shove away from the blast center

const SPLASHABLE = new Set(['guard', 'monster', 'dragon', 'cyclops', 'wizard', 'crab', 'npc'])

// Splash out from (cx, cy). `exclude` is the set of directly-struck enemies
// (they already took the full weapon hit). `spares(e)` (optional) passes
// over whoever the swinger spares: a helper of the party spares all but the
// party's foe (systems/party-aim.js helperSpares). Returns the updated entity
// list (splash kills removed) and how many enemies the wave actually hit.
// `opens` is true when the swinger is the driven member: the copy of a splashed
// monster carries the opening, as a struck one does.
export function applyShockwave(entities, cx, cy, exclude = new Set(), spares = null, opens = false) {
  let hitCount = 0
  const updated = entities.map(e => {
    if (!SPLASHABLE.has(e.type) || e.safe || exclude.has(e) || spares?.(e)) return e
    if (e.type === 'wizard' && e.shieldTimer > 0) return e
    if (e.px === undefined) return e
    const n = nearestPoint(e, cx, cy)   // the wave reaches a body by its rim (systems/hitbox.js)
    if (Math.hypot(n.x - cx, n.y - cy) > SHOCK_RADIUS) return e
    hitCount++
    const hit = { ...e, hp: e.hp - SHOCK_DAMAGE, inCombat: true, ...(opens && { opened: true }) }
    startKnockback(hit, hit.px - cx, hit.py - cy, SHOCK_KNOCKBACK)
    return hit
  })
  // a dead champion stays, marked, for the frame cull that credits its kill and drops its reward
  return { entities: updated.filter(e => !SPLASHABLE.has(e.type) || e.hp > 0 || e.champion), hitCount }
}
