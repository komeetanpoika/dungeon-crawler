// Campfires: built from lumber next to the player, burn for a minute, and
// cook raw meat for whoever stands on them. Pure — game.js wires the sack
// panel, the per-frame tick, cues and messages; canvas.js draws the flame.
import { isWalkable, occupiesCell } from './entities.js'
import { makeItem, addItem } from './inventory.js'

const TILE_SIZE = 32
export const CAMPFIRE_COST = 3        // lumber per fire
export const CAMPFIRE_DURATION = 60   // seconds a fire burns
export const CAMPFIRE_FADE = 10       // last seconds, during which the flame dims


const fuelCount = (player, fuel) => player.inventory.filter(i => i.kind === fuel).reduce((n, i) => n + (i.count ?? 1), 0)

export function canBuildCampfire(player, fuel = 'lumber') {
  return fuelCount(player, fuel) >= CAMPFIRE_COST ? { ok: true } : { ok: false, reason: 'lumber' }
}

// Remove `count` of the given fuel (the campfire's cost by default); emptied
// stacks vanish. The tar pit passes its own count — it never touches
// CAMPFIRE_COST.
export function spendLumber(player, fuel = 'lumber', count = CAMPFIRE_COST) {
  let left = count
  player.inventory = player.inventory.flatMap(i => {
    if (i.kind !== fuel || left <= 0) return [i]
    const take = Math.min(left, i.count ?? 1)
    left -= take
    const remaining = (i.count ?? 1) - take
    return remaining > 0 ? [{ ...i, count: remaining }] : []
  })
}

// First free orthogonal walkable tile — the same search item drops use. Never
// one that is walked under (wilds/over.js): a fire under a roof's edge would
// burn out of sight.
export function buildSpot(map, entities, player) {
  return [[-1, 0], [1, 0], [0, -1], [0, 1]]
    .map(([dx, dy]) => ({ x: player.x + dx, y: player.y + dy }))
    .find(t => isWalkable(map[t.y]?.[t.x]?.tile, map[t.y]?.[t.x]) && !map[t.y][t.x].over && !entities.some(e => occupiesCell(e) && e.x === t.x && e.y === t.y)) ?? null
}

// `eternal` fires (the blue village hearths) never burn out, are always
// alpha 1 and cannot be snuffed. `hearth` fires (the villagers' ordinary
// evening fires) never burn out either, but the wraith can still put them
// out. Both are only stamped onto the object when true, so the default
// fire's shape is unchanged. Likewise `fuel` is only stamped when it's the
// grey deadwood fuel, so a plain lumber fire's shape is unchanged.
export function makeCampfire(x, y, { eternal = false, hearth = false, fuel = 'lumber' } = {}) {
  const fire = { type: 'campfire', x, y, px: x * TILE_SIZE + TILE_SIZE / 2, py: y * TILE_SIZE + TILE_SIZE / 2, t: 0 }
  if (eternal) fire.eternal = true
  if (hearth) fire.hearth = true
  if (fuel === 'deadwood' || fuel === 'greywood') fire.fuel = fuel   // grey fire: the wraith cannot snuff it and burns in its light
  return fire
}

// A grey fire — built from deadwood. The hermit episode's wraith burns only
// in this light (a later task); a plain lumber fire has no `fuel` field.
export const isDeadwoodFire = e => e?.type === 'campfire' && (e.fuel === 'deadwood' || e.fuel === 'greywood')
// Drawn blue: a grey fire, or one built by a player with the sinituli talent
// (`blue`), which is an ordinary fire to the wraith.
export const isBlueFire = e => isDeadwoodFire(e) || (e?.type === 'campfire' && e.blue === true)

// Sinituli: standing in the light of a talent-blue fire mends you slowly.
export const BLUE_REST_TILES = 2
export const BLUE_REST_SECONDS = 3
export function tickBlueRest(state, delta) {
  const p = state.player
  const near = state.entities.some(e => e.type === 'campfire' && e.blue === true
    && Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= BLUE_REST_TILES)
  if (!near || p.hp <= 0 || p.hp >= p.maxHp) { p.blueRestT = 0; return }
  p.blueRestT = (p.blueRestT ?? 0) + delta
  while (p.blueRestT >= BLUE_REST_SECONDS && p.hp < p.maxHp) { p.blueRestT -= BLUE_REST_SECONDS; p.hp++ }
}

// A fire that says something flares up once: `flare` is the seconds left of it
// (set to FLARE_SECONDS), and the flame is drawn flareScale times as big, at
// most by half, soonest near the start.
export const FLARE_SECONDS = 0.7
export const flareScale = fire => (fire.flare > 0 ? 1 + 0.5 * Math.sin(Math.PI * Math.sqrt(1 - fire.flare / FLARE_SECONDS)) : 1)

// Age every fire; those past their duration are dropped and returned. Eternal
// and hearth fires still age (so campfireAlpha's t-based math stays sane)
// but never expire.
export function tickCampfires(entities, delta) {
  const expired = []
  const kept = entities.filter(e => {
    if (e.type !== 'campfire') return true
    e.t += delta
    if (e.flare > 0) e.flare = Math.max(0, e.flare - delta)
    if (e.eternal || e.hearth || e.t < CAMPFIRE_DURATION) return true
    expired.push(e)
    return false
  })
  return { entities: kept, expired }
}

// 1 while burning well; eases down to 0.3 over the final CAMPFIRE_FADE seconds.
// Eternal and hearth fires never dim.
export function campfireAlpha(fire) {
  if (fire.eternal || fire.hearth) return 1
  const left = CAMPFIRE_DURATION - fire.t
  if (left >= CAMPFIRE_FADE) return 1
  return 0.3 + 0.7 * Math.max(0, left) / CAMPFIRE_FADE
}

// The blue fires of the Kalevanlinna map, where the party wakes when it falls (pocket/life.js; they have a `lifeKey`),
// leave raw meat raw: whoever stands by one to be safe would lose the pike's bait. Any other fire cooks, blue or not.
export const cooksMeat = fire => !(fire.blue && fire.lifeKey)

// Every raw meat stack becomes cooked meat. Returns how many were cooked.
export function cookMeat(player) {
  const total = player.inventory.reduce((n, it) => it.kind === 'meat' ? n + (it.count ?? 1) : n, 0)
  if (total === 0) return 0
  player.inventory = player.inventory.filter(it => it.kind !== 'meat')
  addItem(player, makeItem('cooked_meat', total))   // the freed slots guarantee room
  return total
}
