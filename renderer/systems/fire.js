// Fireball wand: blast flood-fill, burst damage, and lingering fire zones.
// Pure logic — game.js owns detonation wiring, player damage application
// (damagePlayer), and visuals (canvas.js draws state.fireZones).
import { isWalkable } from './entities.js'
import { footing } from './nav.js'
import { overlapsTiles, PLAYER_SHAPE } from './hitbox.js'
import { getMonsterDef } from './monsters.js'
import { isSpellTarget } from './factions.js'

const TILE_SIZE = 32

export const FIREBALL_RANGE_TILES = 10 // projectile detonates after this many tiles
export const BLAST_TILES = 16          // flood-fill size
export const BURST_DAMAGE = 4
export const FIRE_DURATION = 3.0       // seconds a zone burns
export const FIRE_TICK_INTERVAL = 1.0
export const FIRE_TICK_DAMAGE = 1

// The tile a blast at (px, py) starts from: the one it lies on, or, on one
// with a finer line of its own (fine.js), a wall to fire, the nearest open tile
// on that side of the line: a shot flies on to the line itself.
export function blastFrom(map, px, py) {
  const x = Math.floor(px / TILE_SIZE), y = Math.floor(py / TILE_SIZE)
  const open = (a, b) => { const c = map[b]?.[a]; return !!c && isWalkable(c.tile, c) }
  return (map[y]?.[x]?.edge !== undefined && footing(map, px, py, open, { half: 0 })) || { x, y }
}

// 4-neighbor BFS from the detonation tile through walkable tiles, gas-like:
// blocked by walls, spills around corners. Returns up to `count` {x, y}
// tiles in BFS order ([] if the origin itself is unwalkable).
export function computeBlastTiles(map, tileX, tileY, count = BLAST_TILES) {
  const origin = map[tileY]?.[tileX]
  if (!origin || !isWalkable(origin.tile, origin)) return []
  const tiles = []
  const seen = new Set([`${tileX},${tileY}`])
  const queue = [{ x: tileX, y: tileY }]
  while (queue.length && tiles.length < count) {
    const t = queue.shift()
    tiles.push(t)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = t.x + dx, ny = t.y + dy
      const k = `${nx},${ny}`
      if (seen.has(k)) continue
      seen.add(k)
      const cell = map[ny]?.[nx]
      if (cell && isWalkable(cell.tile, cell)) queue.push({ x: nx, y: ny })
    }
  }
  return tiles
}

// dragon_boss is deliberately absent — it keeps full ranged immunity.
// These built-in types take the damage in place here (copied, then culled).
// A registry monster burns through the caller's `hurt` hook instead, the
// way the bramble does: hurtCreature decides what fire does to it (absorbs,
// death poses), so this module never touches its hp. The hook is told
// `source: 'fire'` — the Sammunut answers fire differently from a blade. Story creatures are
// let through like the bramble lets them through. No hook, no burn.
const BURNABLE = new Set(['guard', 'monster', 'dragon', 'cyclops', 'wizard', 'crab', 'npc'])
const hookBurnable = e => !!getMonsterDef(e.type) && isSpellTarget(e)

const keySet = tiles => new Set(tiles.map(t => `${t.x},${t.y}`))
// Standing in the fire means the body overlaps a burning tile, not that
// the centre is on one — a two-tile beast burns from the tile its flank is
// on (systems/hitbox.js). The player's shape is passed explicitly since
// state.player carries no type.
const burns = (e, keys) => overlapsTiles(e, keys)
const playerBurns = (player, keys) => overlapsTiles(player, keys, PLAYER_SHAPE)
// A dead champion stays, still marked, for the frame's cull, and so does a chest that bites, which carries what it
// held (`loot`): that is where their kill is credited and what they leave dropped (game.js cullEntities).
export const leaves = e => !!(e.champion || e.loot)
const cullDead = entities => entities.filter(e => !BURNABLE.has(e.type) || e.hp > 0 || leaves(e))

// Initial detonation damage to everything standing on a blast tile. The
// wizard's shield does NOT protect — the fireball is the counter-tool.
// `spares(e)` (optional) is true for whoever the burst's maker spares (game.js:
// a helper of the party spares all but the party's foe), left as it was.
// `opens` is true when the burst's maker is the driven member: the copy that
// replaces a burned plain monster then carries the opening (party-aim.js openFoe).
export function applyBurst(entities, player, tiles, { hurt, spares, opens = false } = {}) {
  const keys = keySet(tiles)
  let hitCount = 0
  const updated = entities.map(e => {
    if (e.px === undefined || e.safe || !burns(e, keys) || spares?.(e)) return e
    if (hurt && hookBurnable(e)) { hitCount++; hurt(e, BURST_DAMAGE, { source: 'fire' }); return e }
    if (!BURNABLE.has(e.type)) return e
    hitCount++
    return { ...e, hp: e.hp - BURST_DAMAGE, inCombat: true, ...(opens && { opened: true }) }
  })
  return { entities: cullDead(updated), playerBurned: playerBurns(player, keys), hitCount }
}

// `by`: the key of the party's member who lit it (systems/party.js keyOf),
// only when there is one.
export function makeFireZone(tiles, by) {
  return { tiles, age: 0, tickTimer: FIRE_TICK_INTERVAL, ...(by !== undefined && { by }) }
}

// Advance all zones by `delta`. Each zone ticks independently every
// FIRE_TICK_INTERVAL, damaging everything standing on its tiles. `burnsWho`
// is whom the flames can burn: one body for every zone, or
// `zone => body | null`, a body for each zone (game.js: the member of the
// party who lit it, and nobody else). `spares(zone, e)` (optional) is true
// for whoever that zone's maker spares (game.js: a helper of the party spares
// all but the party's foe), left as it was. Returns surviving zones, the
// updated entity list (tick kills removed), what each body took (`burns`:
// [{ hero, damage }], once a body) and the total of it (`playerDamage`);
// game.js applies each burn via damagePlayer 'dot'.
// `as(zone, fn)` (optional) runs a zone's tick as the member who lit it, and
// `opens(zone)` says whether that member is the driven one, whose fire opens a
// foe as a blow does (the copy of a plain monster carries it).
export function updateFireZones(zones, entities, burnsWho, delta, { hurt, spares, as, opens } = {}) {
  const whom = typeof burnsWho === 'function' ? burnsWho : () => burnsWho
  const burned = new Map()
  let updated = entities
  const live = []
  for (const z of zones) {
    const zone = { ...z, age: z.age + delta, tickTimer: z.tickTimer - delta }
    while (zone.tickTimer <= 0) {
      zone.tickTimer += FIRE_TICK_INTERVAL
      const keys = keySet(zone.tiles)
      const opening = !!opens?.(zone)
      const tick = () => updated.map(e => {
        if (e.px === undefined || e.safe || !burns(e, keys) || spares?.(zone, e)) return e
        if (hurt && hookBurnable(e)) { hurt(e, FIRE_TICK_DAMAGE, { source: 'fire' }); return e }
        if (!BURNABLE.has(e.type)) return e
        return { ...e, hp: e.hp - FIRE_TICK_DAMAGE, inCombat: true, ...(opening && { opened: true }) }
      })
      updated = as ? as(zone, tick) : tick()
      // (a hostile zone names every member: it burns each one standing in it)
      for (const body of [].concat(whom(zone) ?? [])) {
        if (body && playerBurns(body, keys)) burned.set(body, (burned.get(body) ?? 0) + FIRE_TICK_DAMAGE)
      }
    }
    if (zone.age < FIRE_DURATION) live.push(zone)
  }
  // (not named `burns`: that is the standing-in-it test above)
  const each = [...burned].map(([hero, damage]) => ({ hero, damage }))
  const playerDamage = each.reduce((n, b) => n + b.damage, 0)
  return { zones: live, entities: cullDead(updated), playerDamage, burns: each }
}
