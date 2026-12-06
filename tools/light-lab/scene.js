// The lab's two places, built with the game's own generators: a seeded
// catacombs level (the room with four pillars, its corridors and neighbours)
// and Koivula, the Wilds' first village, at night. Each comes back as a
// state the real Renderer draws, a camera centre, a grid of what stops light,
// the shots the script fires and the lights that stand still.
import { generateLevel } from '/systems/map.js'
import { decorateMap, rulesetHasOverlays } from '/systems/decorate.js'
import { DEPTH_THEMES, LEVEL_CONFIG } from '/data/levels.js'
import { TILE, makeMonster, makeGuard, makeChest, makePlayer } from '/systems/entities.js'
import { makeNpc } from '/systems/npc.js'
import { makeCampfire } from '/systems/campfire.js'
import { generatePiece } from '/wilds/piece.js'
import { WILDS_SKINS } from '/wilds/terrain.js'
import { isStructure } from '/wilds/over.js'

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

function baseState(map, player, entities, theme) {
  return { map, entities, player, theme, projectiles: [], shockwaves: [], hitEffects: [], zones: [], strikes: [], lightning: [],
    arcs: [], fireZones: [], feedback: { floats: [], bubble: null, banner: null, toasts: [] }, weather: null }
}

// What stands in a light's way, one byte a cell: 0 open ground (and water),
// 1 something tall that stops it (a wall, a pillar, a tree, a house), 2
// something low that only shades the ground behind it (a bush, a fence, a
// barrel, a well, a rock).
function solidGrid(map, classOf) {
  const h = map.length, w = map[0].length, g = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = classOf(map[y][x])
  return { w, h, g }
}
const wildsClass = c => {
  if (c.over === true) return 1
  if (c.tile !== TILE.WALL) return 0
  const n = c.overlay ?? c.deco ?? ''
  if (isStructure(c.overlay) || isStructure(c.deco) || n.startsWith('ow_tree_')) return 1
  if (n.startsWith('ow_water') || n.startsWith('ow_pond') || n === '') return 0
  return 2
}

export async function loadData() {
  const [rulesets, structures] = await Promise.all(['/data/rulesets.json', '/data/structures.json'].map(u => fetch(u).then(r => r.json())))
  const names = new Set()
  for (const set of Object.values(rulesets)) for (const n of Object.keys(set.tiles ?? {})) names.add(n)
  for (const s of Object.values(structures)) for (const c of s.cells ?? []) { if (c.skin) names.add(c.skin); if (c.overlay) names.add(c.overlay) }
  return { rulesets, structures, spriteNames: [...names, ...WILDS_SKINS] }
}

export function dungeonScene({ rulesets, structures }) {
  const depth = 2
  const theme = DEPTH_THEMES.find(t => t.depths.includes(depth)), cfg = LEVEL_CONFIG.find(c => c.depth === depth)
  const { map, entitySpawns } = seeded(3, () => {
    const lvl = generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures })
    decorateMap(lvl.map, rulesets[theme.ruleset])
    return lvl
  })
  // seen: every floor and the walls round it, as a player who walked it all has it
  const open = (x, y) => { const c = map[y]?.[x]; return !!c && c.tile !== TILE.WALL }
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    let near = false
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) if (open(x + ox, y + oy)) { near = true; break }
    map[y][x].explored = near; map[y][x].visible = near
  }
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
  const state = baseState(map, player, entities, theme)
  const T = (x, y) => ({ x: x * S + S / 2, y: y * S + S / 2 })
  return {
    key: 'dungeon', name: 'Catacombs', state, cam: { x: 48.5, y: 22 },
    solid: solidGrid(map, c => (c.tile === TILE.WALL || c.tile === TILE.COLUMN ? 1 : 0)),
    night: null, ambient: [52, 56, 104], dark: 0.8,
    statics: [],
    // from the hero: up the north corridor, east down the long corridor into
    // the far room, at the pillar, and across the room
    shots: [
      { kind: 'fire', to: T(48, 14) },
      { kind: 'frost', to: T(61, 25) },
      { kind: 'fire', to: T(50, 23.2) },
      { kind: 'fire', to: T(61, 25.2) },
      { kind: 'frost', to: T(45.2, 22.4) },
    ],
  }
}

export function wildsScene() {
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
  const fire = makeCampfire(sp.x + 3, sp.y + 2, { eternal: true })
  entities.push(fire)
  const player = hero(sp.x - 2, sp.y + 1, 'east')
  const state = baseState(map, player, entities, { bgColor: '#0d0f0c', tint: null, fogAlpha: 0.65 })
  const T = (x, y) => ({ x: x * S + S / 2, y: y * S + S / 2 })
  return {
    key: 'wilds', name: 'Koivula at night', state, cam: { x: sp.x + 0.5, y: sp.y - 0.5 },
    solid: solidGrid(map, wildsClass),
    night: { dark: 0.85, ambient: [40, 60, 120] }, ambient: [40, 60, 120], dark: 0.85,
    statics: [{ kind: 'campfire', x: fire.px, y: fire.py }],
    shots: [
      { kind: 'fire', to: T(sp.x - 2, sp.y - 9) },
      { kind: 'frost', to: T(sp.x + 12, sp.y - 6) },
      { kind: 'fire', to: T(sp.x - 14, sp.y + 1.3) },
      { kind: 'fire', to: T(sp.x + 6, sp.y + 8) },
      { kind: 'frost', to: T(sp.x - 9, sp.y - 6) },
    ],
  }
}
