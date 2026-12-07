// The gallery's dungeon views: a level of the game's own generator, made
// from a spot's seed, dressed by the look's kit (renderer/dungeon/dress.js)
// and drawn by the game's tile layer under the depth's own theme. What a
// level holds (props, fountains, chests, the door down) is drawn as plain
// tiles where the generator put it; the cast stands near the middle.
//
// The generator rolls Math.random: for the time it runs here, Math.random is
// a seeded one, so a spot is the same level on every visit.
import { generateLevel } from '../../renderer/systems/map.js'
import { decorateMap, rulesetHasOverlays } from '../../renderer/systems/decorate.js'
import { LEVEL_CONFIG, DEPTH_THEMES } from '../../renderer/data/levels.js'
import { dressDungeon, seeable } from '../../renderer/dungeon/dress.js'
import { shutBy } from '../../renderer/dungeon/dressed.js'
import { kitFor, kitTiles, bgOf } from '../../renderer/data/dungeon-kits.js'
import { SPRITES, loadMoreSprites } from '../../renderer/render/sprites.js'
import { isWalkable } from '../../renderer/systems/entities.js'
import { LOOKS } from '../../renderer/data/scenery.js'

const S = 32
const mulberry = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function seeded(seed, fn) {
  const real = Math.random
  Math.random = mulberry(seed)
  try { return fn() } finally { Math.random = real }
}

// the aliases a cell without a skin is drawn by (render/tiles.js), and what a level holds
const ALIASES = ['floor', 'floor_wood', 'wall', 'sand', 'column', 'stairs_up', 'stairs_dn', 'treasure', 'shrine', 'stair', 'stair_left', 'stair_mid', 'stair_right',
  ...Object.keys(SPRITES).filter(k => k.startsWith('prop_'))]
// (what a kind of dungeon holds, as it lies there before anybody comes: render/dungeon-things.js draws it in the game)
const THING = { chest: 'tile_0089', exit_door: 'tile_0045', spikes: 'dg_spikes_2', tomb: 'in_tomb_b', rockfall: 'dg_roof_loose', crystal: 'dg_cave_crystal_0' }
const FOE = { guard: 'tile_0085', crab: 'tile_0110', wizard: 'tile_0084', cyclops: 'tile_0109' }
const MONSTER = { weak: 'tile_0120', medium: 'tile_0121', strong: 'tile_0122' }
const CAST = [
  { label: 'the hero', tile: 'tile_0097' },
  { label: 'a helper', tile: 'tile_0112' },
  { label: 'a monster', tile: 'tile_0121' },
]

let rulesets = null
const levels = new Map(), dressed = new Map()

function levelOf(spot) {
  if (levels.has(spot.id)) return levels.get(spot.id)
  const { depth, seed, at } = spot.dungeon
  const cfg = LEVEL_CONFIG.find(c => c.depth === depth), theme = DEPTH_THEMES.find(t => t.depths.includes(depth)) ?? DEPTH_THEMES[0]
  const ruleset = rulesets?.[theme.ruleset]
  const made = seeded(seed, () => {
    const g = generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(ruleset) })
    decorateMap(g.map, ruleset)
    return g
  })
  const { map, entitySpawns, playerSpawn } = made
  // the rooms, from the cells: where each is and how large
  const rooms = new Map()
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    const c = map[y][x]
    if (c.roomId == null || !isWalkable(c.tile, c)) continue
    const r = rooms.get(c.roomId) ?? { n: 0, sx: 0, sy: 0 }
    r.n++; r.sx += x; r.sy += y
    rooms.set(c.roomId, r)
  }
  const list = [...rooms.values()].map(r => ({ n: r.n, x: Math.round(r.sx / r.n), y: Math.round(r.sy / r.n) }))
  const from = (x, y) => Math.hypot(x - playerSpawn.x, y - playerSpawn.y)
  const boss = entitySpawns.find(e => /boss|dragon|monsteri|cyclops|crab|wizard/.test(`${e.kind} ${e.type ?? ''}`))
  const mid = at === 'start' ? { x: playerSpawn.x + 13, y: playerSpawn.y + 8 }
    : at === 'big' ? list.reduce((a, b) => (b.n > a.n ? b : a))
    : at === 'lair' && boss ? { x: boss.x, y: boss.y }
    : at === 'mid' ? { x: map[0].length >> 1, y: map.length >> 1 }
    : list.reduce((a, b) => (from(b.x, b.y) > from(a.x, a.y) ? b : a))
  // the cast: the free cells nearest the middle, two apart
  const free = (x, y) => { const c = map[y]?.[x]; return !!c && isWalkable(c.tile, c) && !entitySpawns.some(e => e.x === x && e.y === y) }
  const cast = []
  for (const who of CAST) {
    let best = null
    for (let r = 0; r < 14 && !best; r++) for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
      const x = mid.x + dx, y = mid.y + dy
      if (free(x, y) && !cast.some(c => Math.abs(c.x - x) < 2 && Math.abs(c.y - y) < 2)) { best = { x, y }; break }
    }
    if (best) cast.push({ ...who, ...best })
  }
  const things = entitySpawns.flatMap(e => [
    { x: e.x, y: e.y, tile: e.kind === 'prop' || e.kind.startsWith('fountain') ? SPRITES[e.propType] ?? SPRITES[`prop_${e.propType}`] : e.kind === 'monster' ? MONSTER[e.variant] : THING[e.kind] ?? FOE[e.kind] },
    ...(e.kind === 'tomb' ? [{ x: e.x, y: e.y - 1, tile: 'in_tomb_t' }] : []),
  ]).filter(t => t.tile)
  const level = { depth, seed, theme, map, mid, cast, things, taken: new Set(entitySpawns.map(e => `${e.x},${e.y}`)), shut: shutBy(entitySpawns) }
  levels.set(spot.id, level)
  return level
}

// the level as a look draws it: every cell a player can have seen is seen
export function dungeonOf(spot, lookName) {
  const key = `${spot.id} ${lookName}`
  if (dressed.has(key)) return dressed.get(key)
  const level = levelOf(spot), kit = kitFor(level.depth, LOOKS[lookName]?.dungeon)
  const map = level.map.map(row => row.map(c => ({ ...c })))
  dressDungeon(map, kit, { depth: level.depth, rng: mulberry(level.seed * 7919 + 1), taken: level.taken, shut: level.shut })
  for (const c of seeable(map)) { c.explored = true; c.visible = true }
  const made = { ...level, map, theme: kit ? { ...level.theme, bgColor: bgOf(kit, level.theme.fogAlpha) } : level.theme }
  dressed.set(key, made)
  return made
}

export async function loadDungeon(sprites, spot) {
  rulesets ??= await fetch('../../renderer/data/rulesets.json').then(r => r.json())
  const level = levelOf(spot), names = new Set([...kitTiles(), ...ALIASES.map(a => SPRITES[a]), ...level.things.map(t => t.tile), ...CAST.map(c => c.tile)])
  for (const row of level.map) for (const c of row) for (const n of [c.skin, c.overlay, c.deco]) if (n) names.add(n)
  await loadMoreSprites(sprites, [...names].filter(Boolean))
  for (const a of ALIASES) if (sprites[SPRITES[a]]) sprites[a] = sprites[SPRITES[a]]
}

export function drawDungeon(canvas, renderer, sprites, pictures, spot, lookName, { w, h }, withCast) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  const made = dungeonOf(spot, lookName), { map, theme, mid } = made
  // (the view stays on the level: a level is smaller than the open land's pieces)
  const clamp = (v, size, cells) => Math.max(-S, Math.min(cells * S - size + S, v))
  const camX = Math.round(clamp(mid.x * S + S / 2 - w / 2, w, map[0].length)), camY = Math.round(clamp(mid.y * S + S / 2 - h / 2, h, map.length))
  renderer.camX = camX
  renderer.camY = camY
  renderer.tileLayer.setScenery({ look: LOOKS[lookName], pictures, offX: 0, offY: 0, seed: 0 })
  ctx.fillStyle = theme.bgColor ?? '#000'
  ctx.fillRect(0, 0, w, h)
  renderer.tileLayer.draw(ctx, map, sprites, S, camX, camY, w, h, theme.fogAlpha ?? 0.65)
  // (the backs of the walls, which the game draws over the people: here nobody stands under one)
  renderer.tileLayer.drawOver?.(ctx, map, sprites, S, camX, camY, w, h, theme.fogAlpha ?? 0.65)
  // (as the game does: the depth's tint over the tiles, under what stands on them)
  if (theme.tint) { ctx.fillStyle = theme.tint; ctx.fillRect(0, 0, w, h) }
  for (const t of made.things) if (sprites[t.tile]) ctx.drawImage(sprites[t.tile], t.x * S - camX, t.y * S - camY, S, S)
  if (withCast) for (const who of made.cast) if (sprites[who.tile]) ctx.drawImage(sprites[who.tile], who.x * S - camX, who.y * S - camY, S, S)
}

export const dungeonLegend = spot => `In the view: ${levelOf(spot).cast.map(c => c.label).join(', ')}; what the level holds (props, chests, the door down) as plain tiles.`
