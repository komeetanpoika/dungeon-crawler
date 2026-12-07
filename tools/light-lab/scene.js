// The lab's places, built with the game's own generators: a seeded catacombs
// level at depth 2, dressed as the game dresses it (dungeon/dressed.js: its
// walls, the torches and candles the dressing puts there, which give the
// place's own light), the room with four pillars, its corridors and
// neighbours and a run of stairs; and Koivula, the Wilds' first village, by
// night and by day.
// Each comes back as a state the real Renderer draws and the game's
// lightLook reads, a camera centre, and the shots the script fires.
import { generateLevel } from '/systems/map.js'
import { decorateMap, rulesetHasOverlays } from '/systems/decorate.js'
import { DEPTH_THEMES, LEVEL_CONFIG } from '/data/levels.js'
import { kitTiles } from '/data/dungeon-kits.js'
import { dressLevel } from '/dungeon/dressed.js'
import { DAY_LENGTH } from '/data/weather.js'
import { TILE, makeMonster, makeGuard, makeChest, makePlayer, maybeComputeFOV } from '/systems/entities.js'
import { makeNpc } from '/systems/npc.js'
import { makeCampfire } from '/systems/campfire.js'
import { generatePiece } from '/wilds/piece.js'
import { WILDS_SKINS } from '/wilds/terrain.js'

export const S = 32

function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
// Run `fn` with Math.random seeded, so the level is the same on every load.
function seeded(seed, fn) {
  const real = Math.random
  Math.random = mulberry(seed)
  try { return fn() } finally { Math.random = real }
}

const at = (e, x, y, more = {}) => ({ ...e, x, y, px: x * S + S / 2, py: y * S + S / 2, facing: 'south', ...more })

function hero(x, y, facing = 'east') {
  const p = makePlayer(x, y)
  return Object.assign(p, { px: x * S + S / 2, py: y * S + S / 2, facing, invulnTimer: 0 })
}

// The fields of a run's state the Renderer and the light pass read.
// `level` is the depth: systems/light.js takes a dungeon's dark from it.
function baseState(map, player, entities, theme, more = {}) {
  return { map, entities, player, theme, projectiles: [], shockwaves: [], hitEffects: [], zones: [], strikes: [], lightning: [],
    arcs: [], fireZones: [], feedback: { floats: [], bubble: null, banner: null, toasts: [] }, weather: null, light: null, ...more }
}

const T = (x, y) => ({ x: x * S + S / 2, y: y * S + S / 2 })

export async function loadData() {
  const [rulesets, structures] = await Promise.all(['/data/rulesets.json', '/data/structures.json'].map(u => fetch(u).then(r => r.json())))
  const names = new Set()
  for (const set of Object.values(rulesets)) for (const n of Object.keys(set.tiles ?? {})) names.add(n)
  for (const s of Object.values(structures)) for (const c of s.cells ?? []) { if (c.skin) names.add(c.skin); if (c.overlay) names.add(c.overlay) }
  // (and the dungeons' dressing, as game.js loads it)
  return { rulesets, structures, spriteNames: [...names, ...WILDS_SKINS, ...kitTiles()] }
}

export function dungeonScene({ rulesets, structures }) {
  const depth = 2
  const cfg = LEVEL_CONFIG.find(c => c.depth === depth)
  let theme = DEPTH_THEMES.find(t => t.depths.includes(depth))
  const { map, entitySpawns } = seeded(3, () => {
    const lvl = generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures })
    decorateMap(lvl.map, rulesets[theme.ruleset])
    // dressed as game.js dresses a level when it is made (the dressing's rng the seeded Math.random)
    theme = dressLevel(lvl.map, depth, theme, lvl.entitySpawns)
    return lvl
  })
  // explored: every floor and the walls round it, as a player who walked it
  // all has it; in sight, what the hero sees from where he stands (sight)
  const open = (x, y) => { const c = map[y]?.[x]; return !!c && c.tile !== TILE.WALL }
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    let near = false
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) if (open(x + ox, y + oy)) { near = true; break }
    map[y][x].explored = near; map[y][x].visible = false
  }
  // a run of stairs three wide under the west room's top wall, the lab's own
  // (the level's own are far off, in its north-west corner): so the place's
  // own lights on screen are torches and a stair run's glow, in a room the
  // hero has seen and cannot see from where he stands
  for (let col = 0; col < 3; col++) Object.assign(map[22][34 + col], { tile: TILE.STAIR, stairWidth: 3, stairCol: col, skin: null, overlay: null, over: false })
  const entities = entitySpawns.flatMap(s => {
    if (s.kind === 'guard') return [at(makeGuard(s.x, s.y), s.x, s.y)]
    if (s.kind === 'prop') return [{ type: 'prop', propType: s.propType, x: s.x, y: s.y }]
    if (s.kind === 'chest') return [makeChest(s.x, s.y, { type: 'potion', amount: 4 })]
    return []
  })
  // the lab's own cast, in and round the pillar room (x 45-51, y 22-27)
  entities.push(
    at(makeMonster(0, 0, 'medium'), 48, 23),
    at(makeMonster(0, 0, 'weak'), 50, 25),
    at(makeGuard(0, 0), 48, 18),
    at(makeMonster(0, 0, 'strong'), 59, 25),
    at(makeMonster(0, 0, 'weak'), 46, 27),
    makeChest(51, 22, { type: 'potion', amount: 4 }),
  )
  const player = hero(47, 26, 'north')
  maybeComputeFOV(map, player)
  return {
    key: 'dungeon', name: 'Catacombs', state: baseState(map, player, entities, theme, { level: depth }), cam: { x: 48.5, y: 22 },
    // from the hero: up the north corridor, east down the long corridor into
    // the far room, at the pillar, and across the room
    shots: [
      { kind: 'fireball', to: T(48, 14) },
      { kind: 'spark', to: T(61, 25) },
      { kind: 'fireball', to: T(50, 23.2) },
      { kind: 'fireball', to: T(61, 25.2) },
      { kind: 'spark', to: T(45.2, 22.4) },
    ],
  }
}

// What the hero sees, worked out again as game.js does once he is on
// another cell: in the catacombs only (every cell of the village is in sight).
export function sight(scene) {
  if (scene.key === 'dungeon') maybeComputeFOV(scene.state.map, scene.state.player)
}

// Every explored cell in sight, as the catacombs were before they had sight
// (the bench's modes run so unless they ask for sight, so their figures stand
// beside the runs before it). The next sight() works it out again in full.
export function fullSight(scene) {
  const p = scene.state.player
  for (const row of scene.state.map) for (const c of row) c.visible = !!c.explored
  p._fovMap = null; p._fovLitMap = null
}

// The village has a day clock as the Wilds do (systems/weather.js
// weatherLook reads `save.clock`): `night` and `day` set it to midnight and
// noon. Its campfire burns for ever.
export const CLOCK = { night: 0, day: DAY_LENGTH / 2 }

export function villageScene() {
  const piece = generatePiece(7, 0, 0)
  const map = piece.cells
  for (const row of map) for (const c of row) { c.explored = true; c.visible = true }
  const sp = piece.spawnPoint
  const entities = []
  let n = 0
  for (const s of piece.spawns) {
    if (s.kind !== 'npc') continue
    const e = makeNpc({ ...s, id: 'lab' + n++ })
    if (e) entities.push(Object.assign(e, { facing: 'south' }))
  }
  entities.push(makeCampfire(sp.x + 3, sp.y + 2, { eternal: true }))
  const player = hero(sp.x - 2, sp.y + 1, 'east')
  const weather = { dayCycle: true, t: 0, lightningT: 0, fog: null }
  return {
    key: 'village', name: 'Koivula', state: baseState(map, player, entities, { bgColor: '#0d0f0c', tint: null, fogAlpha: 0.65 }, { weather }),
    save: { clock: CLOCK.night }, cam: { x: sp.x + 0.5, y: sp.y - 0.5 },
    shots: [
      { kind: 'fireball', to: T(sp.x - 2, sp.y - 9) },
      { kind: 'spark', to: T(sp.x + 12, sp.y - 6) },
      { kind: 'fireball', to: T(sp.x - 14, sp.y + 1.3) },
      { kind: 'fireball', to: T(sp.x + 6, sp.y + 8) },
      { kind: 'spark', to: T(sp.x - 9, sp.y - 6) },
    ],
  }
}
