// Champions: any eligible monster whose spawn record says `champion: true`
// is crowned as it is built (game.js buildEntities). Pure: the Wilds generator
// imports `eligible` to decide where one may stand.
import { CHAMPION } from '../data/champion.js'

// An allowlist, so a story creature, a tribe member or a boss is never marked.
export function eligible(spawn) {
  const el = CHAMPION.eligible
  if (!spawn) return false
  if (el.kinds.includes(spawn.kind)) return true
  if (spawn.kind === 'monster') return el.spiders.includes(spawn.variant)
  if (spawn.kind === 'npc') return el.species.includes(spawn.species) && spawn.hostile !== false
  return false
}

// The champion's multipliers: the defaults, then its kind's own.
export function numbers(e) {
  const { hp, damage, scale } = CHAMPION
  return { hp, damage, scale, ...CHAMPION.kinds[e.species ?? e.type] }
}

// Marks `e` (built from `spawn`) and returns it. A foe built at peace (Tapio's
// wolves, a friendly tribe) is left alone: its spawn does not say so.
export function crown(e, spawn, depth) {
  if (!spawn?.champion || !eligible(spawn)) return e
  if (!Number.isFinite(e.maxHp) || e.hostile === false || e.peaceful) return e
  e.maxHp = Math.round(e.maxHp * numbers(e).hp)
  e.hp = e.maxHp
  e.champion = true
  e.lootDepth ??= depth
  if (Number.isFinite(spawn.home?.x) && Number.isFinite(spawn.home?.y)) {
    e.home = { x: spawn.home.x, y: spawn.home.y }
    e.leash = CHAMPION.leash
  }
  if (spawn.wander) e.wanderPatrol = CHAMPION.wanderPatrol
  return e
}

export const scaleOf = e => (e?.champion ? numbers(e).scale : 1)

// A champion's shots hit as hard as its blows: stamps the hostile projectiles
// its step launched (index `from` on) with its damage multiplier. A friendly
// shot is the party's, and the ones before `from` are somebody else's.
export function stampShots(state, e, from) {
  if (!e.champion) return
  const mul = numbers(e).damage
  for (let i = from; i < state.projectiles.length; i++) {
    const p = state.projectiles[i]
    if (!p.friendly && Number.isFinite(p.damage)) p.damage *= mul
  }
}
