// Champions: any eligible monster whose spawn record says `champion: true`
// is crowned as it is built (game.js buildEntities). Pure: the Wilds generator
// imports `eligible` to decide where one may stand.
import { CHAMPION } from '../data/champion.js'
import { LEVEL_CONFIG } from '../data/levels.js'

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

// Dungeon Rush: from floor `rushFrom` one eligible spawn on each floor is
// marked, homed on its own tile (a boss never is: its room is its fight).
// Mutates and returns `spawns`, so the caller builds from the same list.
export function crownOne(spawns, depth, rng = Math.random) {
  if (depth < CHAMPION.rushFrom) return spawns
  const pool = spawns.filter(s => eligible(s) && !s.isBoss)
  if (!pool.length) return spawns
  const pick = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]
  pick.champion = true
  pick.home = { x: pick.x, y: pick.y }
  return spawns
}

export const parseChampionCheat = buffer => /crown$/i.test(String(buffer))

export const scaleOf = e => (e?.champion ? numbers(e).scale : 1)

// A champion is drawn grown about its feet, half a tile below its centre
// (e.py): the drawing's pivot (render/canvas.js) and the hit shape's
// (systems/hitbox.js) both come from here, so they cannot drift apart.
export const feetBelow = S => S / 2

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

// A champion's chest rolls on the rung above where it stands, as a depth the
// loot roll understands: tier 1 rolls like depth 3, 2 like 4, 3 and 4 like 5.
export function lootDepthUp(depth) {
  const rung = LEVEL_CONFIG.find(c => c.depth === depth)?.lootTier ?? 1
  return [1, 3, 4, 5][Math.min(rung, 3)]
}

// What a fallen champion leaves, once: a chest roll a rung up (not one marked
// `noRoll`: pocket/life.js) and, in the Wilds, a purse. `rollLoot` is game.js's
// roll, passed in to keep this pure.
export function championDrops(e, { rollLoot, wilds, rng = Math.random }) {
  if (!e.champion || !(e.hp <= 0) || e.crownDropped) return []
  e.crownDropped = true
  const drops = e.noRoll ? [] : [{ kind: 'floating_pickup', contents: rollLoot(lootDepthUp(e.lootDepth ?? 1)), x: e.x, y: e.y }]
  if (wilds) {
    const [lo, hi] = CHAMPION.purse
    const count = lo + Math.floor(rng() * (hi - lo + 1))
    drops.push({ kind: 'floating_pickup', contents: { type: 'coins', count }, x: e.x, y: e.y })
  }
  return drops
}
