// Ground zones: patches of ground a spell leaves behind (today only the
// Bramble Wand's thorns). Pure logic — game.js ticks them next to the
// fireball's fire zones and owns the drawing; damage goes out through an
// injected hurt hook so this module never reaches into game.js's entity
// bookkeeping. state.fireZones stays its own thing (see systems/fire.js).
import { isWalkable } from './entities.js'
import { isSpellTarget } from './factions.js'
import { applyRoot } from './status.js'
import { overlapsTiles } from './hitbox.js'

const TILE_SIZE = 32
const TICK_INTERVAL = 1.0     // seconds between dps ticks, like fire zones

// Thorns only take hold on ground something could walk on: walls, columns
// and void cells stay clear, so a patch thrown at a wall is simply smaller.
export function makeBrambleZone(map, cx, cy, radius, dur, root, dps) {
  const tiles = []
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      const cell = map?.[y]?.[x]
      if (cell && isWalkable(cell.tile, cell)) tiles.push({ x, y })
    }
  }
  return { kind: 'bramble', tiles, age: 0, dur, root, dps, tickT: 0, inside: new Set() }
}

// Zones track who is standing in them by entity id so the root fires once on
// entry rather than every frame (which would pin an enemy forever). Entities
// spawned without an id get one here — cheap, and only zone code reads it.
let nextId = 1
const idOf = e => (e.id ??= `zt${nextId++}`)

// Who the thorns catch: the shared spell-target predicate — a patch thrown in
// a village must not root the baker or push damage through hooks.hurt, which
// is what turns the village hostile. Story creatures are let through;
// game.js's hurt hook is the one that routes their damage via hurtCreature.
const affected = isSpellTarget

// Advance every zone by `delta`: root what just walked in, bleed dps once a
// second into whatever is still standing there, and drop patches past their
// duration. Returns the surviving zones (also written back to state.zones).
// hooks: { hurt(e, dps), spares(zone, e) (optional) true for whoever the
// patch's maker spares, neither rooted nor bled (game.js: a helper of the
// party spares all but the party's foe), as(zone, fn) (optional) runs each
// hit as the patch's maker (game.js: the member whose key it carries) }.
export function tickZones(state, delta, hooks = {}) {
  const zones = state.zones ?? []
  if (!zones.length) return zones
  const enemies = (state.entities ?? []).filter(affected)
  const as = hooks.as ?? ((zone, fn) => fn())
  const live = []
  for (const zone of zones) {
    zone.age += delta
    zone.tickT += delta
    const keys = new Set(zone.tiles.map(t => `${t.x},${t.y}`))
    // Standing in the thorns means the body overlaps a patch tile
    // (systems/hitbox.js), so a big beast is caught by the flank it drags in.
    const standing = enemies.filter(e => overlapsTiles(e, keys) && !hooks.spares?.(zone, e))
    const here = new Set()
    for (const e of standing) {
      const id = idOf(e)
      here.add(id)
      // Entry only; and never shorten a longer root already running.
      if (!zone.inside.has(id) && !((e.rootTimer ?? 0) > zone.root)) applyRoot(e, zone.root)
    }
    zone.inside = here
    while (zone.tickT >= TICK_INTERVAL) {
      zone.tickT -= TICK_INTERVAL
      if (zone.dps > 0) for (const e of standing) as(zone, () => hooks.hurt?.(e, zone.dps))
    }
    if (zone.age < zone.dur) live.push(zone)
  }
  state.zones = live
  return live
}
