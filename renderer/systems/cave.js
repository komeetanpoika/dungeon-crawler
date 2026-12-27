// Cave transitions: an open-map arch leads down into a one-floor dungeon and
// back out. The surface state object is stashed wholesale, so opened chests,
// explored fog and everything else are exactly as you left them; the player
// body (hp, inventory, weapons) travels both ways.
import { TILE } from './entities.js'
import { makeFeedback } from './feedback.js'

const TILE_SIZE = 32
const centered = n => n * TILE_SIZE + TILE_SIZE / 2

// Whether there is a roof over the player: a cave, a house. An endless land
// (renderer/endless/) is entered as one enters those, but lies under the sky.
export const underRoof = state => !!state.cave && !state.cave.land

// Beaten caves regenerate this many seconds of SURFACE time after you leave;
// a cave with its boss still alive keeps its state indefinitely.
export const CAVE_RESET_TIME = 180

// entrance: {x, y, caveDepth, label}; dungeon: {map, entities, playerSpawn,
// theme, exit?} — either freshly generated or a stored instance, which
// additionally carries the boss-drop flags and any unclaimed key. A house
// gives its front door as `exit` (a gap in its south wall, beside the
// spawn); a cave's way out is the stairs under the spawn.
export function buildCaveState(surface, entrance, dungeon) {
  const { map, entities, playerSpawn, theme } = dungeon
  const exit = dungeon.exit ?? playerSpawn
  if (!dungeon.exit) map[playerSpawn.y][playerSpawn.x].tile = TILE.STAIRS_UP
  return {
    ...surface,
    level: entrance.caveDepth,
    map,
    theme,
    entities,
    projectiles: [],
    fireZones: [],
    zones: [],
    lightning: [],
    strikes: [],
    flash: 0,
    blinkTrail: null,
    shockwaves: [],
    hitEffects: [],
    feedback: makeFeedback(),
    player: {
      ...surface.player,
      x: playerSpawn.x, y: playerSpawn.y,
      px: centered(playerSpawn.x), py: centered(playerSpawn.y),
    },
    hasKey: dungeon.hasKey ?? false,
    dropSpawned: dungeon.dropSpawned ?? false,
    lastBossTile: dungeon.lastBossTile ?? null,
    entranceHold: false,
    // (the surface keeps its own lists: nothing of them is met with in here,
    // and what moves the things in here must not move them: endless/session.js)
    caveEntrances: [],
    houseDoors: [],
    signs: [],
    arcs: [],
    cave: {
      surface,
      mouth: { x: entrance.x, y: entrance.y },
      stairs: { x: exit.x, y: exit.y },
      spawn: { x: playerSpawn.x, y: playerSpawn.y },
      label: entrance.label,
      offStairs: false,
    },
  }
}

// Back to the stashed surface: same world, the player as the cave left them,
// standing in the arch. entranceHold keeps the arch from swallowing them
// again until they step off it. The cave itself is stored as an instance so
// re-entering finds it exactly as left — killed enemies dead, loot looted.
export function restoreSurface(caveState) {
  const { surface, mouth, label, stairs, spawn } = caveState.cave
  return {
    ...surface,
    caveInstances: {
      ...surface.caveInstances,
      [label]: {
        map: caveState.map,
        entities: caveState.entities,
        stairs: { ...stairs },
        // a house's spawn is not its way out; a cave's is (and old saves have none)
        ...(spawn && (spawn.x !== stairs.x || spawn.y !== stairs.y) ? { spawn: { ...spawn }, exit: { ...stairs } } : {}),
        theme: caveState.theme,
        level: caveState.level,
        dropSpawned: caveState.dropSpawned,
        lastBossTile: caveState.lastBossTile,
        hasKey: caveState.hasKey,
        cleared: !caveState.entities.some(e => e.isBoss),
        age: 0,
      },
    },
    player: {
      ...caveState.player,
      x: mouth.x, y: mouth.y,
      px: centered(mouth.x), py: centered(mouth.y),
    },
    entranceHold: true,
  }
}

// A hero woken whole after a defeat, in place: full hp, the armor whole, as
// hp is (systems/worn.js), and nothing of the last run lingering: what gear
// was counting (the harness's debt, the ring's sleep, the shell, the run of
// hits) and the sprint. Returns the hero.
export function restHero(hero) {
  hero.hp = hero.maxHp
  hero.dents = 0; hero.armorRestT = 0; hero.mendT = 0
  hero.trophyDebt = 0; hero.dawnT = 0; hero.dawnGrace = 0
  hero.flurry = 0; hero.flurryT = 0; hero.rushT = 0
  hero.shell = null; hero.burstShots = null
  hero.sprinting = false
  return hero
}

// Adventure death is a setback, not a game over: wake at the map's spawn with
// full hp, keeping whatever was carried (loot grabbed underground included).
// Dying inside a cave abandons it UNSTORED — the world rolls back to the
// cave's last-saved instance, or fresh if it never was.
export function adventureRespawn(state, spawn) {
  const surface = state.cave ? state.cave.surface : state
  return {
    ...surface,
    player: restHero({ ...state.player, x: spawn.x, y: spawn.y, px: centered(spawn.x), py: centered(spawn.y) }),
    projectiles: [],
    fireZones: [],
    zones: [],
    lightning: [],
    strikes: [],
    flash: 0,
    blinkTrail: null,
    shockwaves: [],
    hitEffects: [],
    gameOver: false,
    entranceHold: false,
  }
}

// Surface-time aging: cleared instances count toward their reset and vanish
// at CAVE_RESET_TIME (the next entry generates fresh); uncleared instances
// never age. Call from the surface update only. Returns whether any instance
// was removed, so the caller knows to persist the change.
export function tickCaveInstances(state, dt) {
  let removed = false
  for (const [label, inst] of Object.entries(state.caveInstances ?? {})) {
    if (!inst.cleared) continue
    inst.age += dt
    if (inst.age >= CAVE_RESET_TIME) { delete state.caveInstances[label]; removed = true }
  }
  return removed
}

// Leaving a map for good: drop every stored instance already marked cleared —
// beaten caves and houses alike (a house has no boss, so restoreSurface stores
// it cleared the moment you walk back out). They would regenerate on the next
// visit anyway once tickCaveInstances aged them out, but nothing ages them
// while you are on another map, so without this every door ever opened keeps a
// 44x28 map alive in the save. Uncleared instances (a cave whose boss still
// lives) are kept. Pure: returns a new map, the input is untouched.
export function pruneClearedInstances(caveInstances) {
  return Object.fromEntries(Object.entries(caveInstances ?? {}).filter(([, inst]) => inst?.cleared !== true))
}
