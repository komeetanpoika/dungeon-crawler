import { TILE, isWalkable, WEAPON_TYPES, weaponContents } from './entities.js'
import { TEMPLATES, LEVEL_CONFIG, FINAL_DEPTH, OVERWORLD_DEPTH, DEPTH_THEMES, TEMPLATE_LEGEND } from '../data/levels.js'
import { generateOverworld } from './overworld.js'
import { buildOpenMap } from './openmap.js'
import { OPEN_MAPS } from '../data/open-maps.js'
import { monstersForDepth, getMonsterDef } from './monsters.js'
import { carveCaves } from './cavegen.js'
import { furnish } from './dungeon-features.js'

const MAP_W = 80
const MAP_H = 50

export function createMap(width = MAP_W, height = MAP_H) {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({ tile: TILE.WALL, dirty: true, roomId: null, visible: false, explored: false }))
  )
}

function bspSplit(rect, minSize = 8) {
  const { x, y, w, h } = rect
  if (w < minSize * 2 && h < minSize * 2) return [rect]
  const splitH = w < minSize * 2 ? true : h < minSize * 2 ? false : Math.random() < 0.5
  if (splitH) {
    const sy = Math.floor(minSize + Math.random() * (h - minSize * 2))
    return [...bspSplit({ x, y, w, h: sy }, minSize), ...bspSplit({ x, y: y + sy, w, h: h - sy }, minSize)]
  }
  const sx = Math.floor(minSize + Math.random() * (w - minSize * 2))
  return [...bspSplit({ x, y, w: sx, h }, minSize), ...bspSplit({ x: x + sx, y, w: w - sx, h }, minSize)]
}

function carveRoom(map, room) {
  for (let row = room.y + 1; row < room.y + room.h - 1; row++)
    for (let col = room.x + 1; col < room.x + room.w - 1; col++) {
      map[row][col].tile = TILE.FLOOR
      map[row][col].roomId = room.id
    }
}

function carveRoomL(map, room) {
  const { x, y, w, h, id } = room
  const hw = Math.floor(w / 2)
  const hh = Math.floor(h / 2)
  const orient = Math.floor(Math.random() * 4)
  let cx, cy

  if (orient === 0) {
    // top-full + bottom-left
    for (let row = y+1; row < y+hh; row++)
      for (let col = x+1; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    for (let row = y+hh; row < y+h-1; row++)
      for (let col = x+1; col < x+hw; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    cx = x + Math.floor(w / 2); cy = y + Math.floor(hh / 2)
  } else if (orient === 1) {
    // top-full + bottom-right
    for (let row = y+1; row < y+hh; row++)
      for (let col = x+1; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    for (let row = y+hh; row < y+h-1; row++)
      for (let col = x+hw; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    cx = x + Math.floor(w / 2); cy = y + Math.floor(hh / 2)
  } else if (orient === 2) {
    // bottom-full + top-left
    for (let row = y+hh; row < y+h-1; row++)
      for (let col = x+1; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    for (let row = y+1; row < y+hh; row++)
      for (let col = x+1; col < x+hw; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    cx = x + Math.floor(w / 2); cy = y + hh + Math.floor((h - hh) / 2)
  } else {
    // bottom-full + top-right
    for (let row = y+hh; row < y+h-1; row++)
      for (let col = x+1; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    for (let row = y+1; row < y+hh; row++)
      for (let col = x+hw; col < x+w-1; col++)
        if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
    cx = x + Math.floor(w / 2); cy = y + hh + Math.floor((h - hh) / 2)
  }
  return { x: cx, y: cy }
}

function carveRoomCross(map, room) {
  const { x, y, w, h, id } = room
  const cx = x + Math.floor(w / 2)
  const cy = y + Math.floor(h / 2)
  const hw = Math.max(1, Math.floor(w / 4))
  const hh = Math.max(1, Math.floor(h / 4))
  // Horizontal bar
  for (let row = cy - hh; row <= cy + hh; row++)
    for (let col = x+1; col < x+w-1; col++)
      if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
  // Vertical bar
  for (let row = y+1; row < y+h-1; row++)
    for (let col = cx - hw; col <= cx + hw; col++)
      if (map[row]?.[col]) { map[row][col].tile = TILE.FLOOR; map[row][col].roomId = id }
  return { x: cx, y: cy }
}

function carveRoomSunken(map, room) {
  const { x, y, w, h, id } = room
  for (let row = y+1; row < y+h-1; row++) {
    for (let col = x+1; col < x+w-1; col++) {
      if (!map[row]?.[col]) continue
      const isRing = row === y+1 || row === y+h-2 || col === x+1 || col === x+w-2
      map[row][col].tile = isRing ? TILE.FLOOR : TILE.WALL
      map[row][col].roomId = id
    }
  }
  return { x: x + Math.floor(w / 2), y: y + 1 }
}

function carveEntrancePassage(map, rooms, join = null) {
  const col = 2
  for (let row = 1; row <= 8; row++) {
    if (!map[row]?.[col]) continue
    map[row][col].tile      = TILE.STAIR
    map[row][col].stairCol  = 0
    map[row][col].stairWidth = 1
  }
  if (map[1]?.[col]) map[1][col].tile = TILE.STAIRS_UP

  const nearest = rooms.reduce((best, r) => {
    const c = center(r), d = Math.abs(c.x - col) + Math.abs(c.y - 9)
    return d < best.d ? { d, r } : best
  }, { d: Infinity, r: rooms[0] })
  // (a level of caves winds its own way to a point under the stair's foot)
  if (join) { join(center(nearest.r).x, center(nearest.r).y, col + 1, 11); carveCorridor(map, col + 1, 11, col, 9) }
  else carveCorridor(map, center(nearest.r).x, center(nearest.r).y, col, 9)
  // Guarantee the connection tile at the passage foot is floor (carveCorridor stops before y2)
  if (map[9]?.[col]) map[9][col].tile = TILE.FLOOR

  return { x: col, y: 1 }
}

export function carveRoomShaped(map, room) {
  switch (room.shape) {
    case 'lshape': room.center = carveRoomL(map, room);      break
    case 'cross':  room.center = carveRoomCross(map, room);  break
    case 'sunken': room.center = carveRoomSunken(map, room); break
    default:       carveRoom(map, room);                      break
  }
}

function placeColumns(map, room) {
  if (room.w < 9 || room.h < 8) return
  const positions = [
    { x: room.x + 2, y: room.y + 2 },
    { x: room.x + room.w - 3, y: room.y + 2 },
    { x: room.x + 2, y: room.y + room.h - 3 },
    { x: room.x + room.w - 3, y: room.y + room.h - 3 },
  ]
  for (const p of positions) {
    const t = map[p.y]?.[p.x]
    if (t && isWalkable(t.tile)) map[p.y][p.x].tile = TILE.COLUMN
  }
}

export function carveCorridor(map, x1, y1, x2, y2, width = 1) {
  const offsets = width === 1 ? [0] : width === 2 ? [0, 1] : [-1, 0, 1]
  let x = x1, y = y1
  while (x !== x2) {
    for (const o of offsets) if (map[y + o]?.[x]) map[y + o][x].tile = TILE.FLOOR
    x += x < x2 ? 1 : -1
  }
  while (y !== y2) {
    for (const o of offsets) if (map[y]?.[x + o]) map[y][x + o].tile = TILE.FLOOR
    y += y < y2 ? 1 : -1
  }
}

function randCorridorWidth() {
  const r = Math.random()
  return r < 0.60 ? 1 : r < 0.85 ? 2 : 3
}

function center(room) {
  if (room.center) return room.center
  return { x: Math.floor(room.x + room.w / 2), y: Math.floor(room.y + room.h / 2) }
}

function connectRoomsMST(map, rooms) {
  if (rooms.length === 0) return
  const centers = rooms.map(center)
  const connected = new Set([0])
  while (connected.size < rooms.length) {
    let bestDist = Infinity, bestFrom = -1, bestTo = -1
    for (const i of connected) {
      for (let j = 0; j < rooms.length; j++) {
        if (connected.has(j)) continue
        const d = Math.abs(centers[i].x - centers[j].x) + Math.abs(centers[i].y - centers[j].y)
        if (d < bestDist) { bestDist = d; bestFrom = i; bestTo = j }
      }
    }
    if (bestTo === -1) break
    carveCorridor(map, centers[bestFrom].x, centers[bestFrom].y, centers[bestTo].x, centers[bestTo].y, randCorridorWidth())
    connected.add(bestTo)
  }
}

// True if a template contains at least one boss spawn (a legend char flagged
// isBoss). Used to keep depth-targeted structures from shadowing a boss lair.
export function templateHasBoss(template) {
  return template.tiles.some(row => [...row].some(ch => TEMPLATE_LEGEND[ch]?.isBoss))
}

export function placeTemplate(map, template, ox, oy, roomId, { open = false } = {}) {
  const spawns = []
  // Shared across ALL `single: true` legend entries, not tracked per spawn
  // kind. This is deliberate for the common case — a multi-cell block of the
  // same symbol (e.g. a 2x2 'B' block) collapses to one spawn — but it also
  // means a template mixing two different `single` symbols (e.g. 'B' and
  // 'Q') keeps only whichever is scanned first (row-major), silently
  // dropping the other. Fine today since only one boss variant is painted
  // per lair; revisit if that changes.
  let bossPlaced = false
  template.tiles.forEach((row, dy) => {
    ;[...row].forEach((ch, dx) => {
      const tx = ox + dx, ty = oy + dy
      if (!map[ty]?.[tx]) return
      const entry = TEMPLATE_LEGEND[ch]
      if (!entry) return
      if (entry.kind === 'tile') {
        // (`open`: the lair stands in a cave already cut for it, which keeps its own rim)
        if (open && entry.tile === TILE.WALL) return
        map[ty][tx].tile = entry.tile
        if (entry.tile !== TILE.WALL) map[ty][tx].roomId = roomId
        return
      }
      // spawn: stands on floor
      map[ty][tx].tile = TILE.FLOOR
      map[ty][tx].roomId = roomId
      if (entry.single) {
        if (bossPlaced) return
        bossPlaced = true
      }
      const spawn = { kind: entry.spawn, x: tx, y: ty }
      if (entry.roomScoped) spawn.roomId = roomId
      if (entry.isBoss) spawn.isBoss = true
      spawns.push(spawn)
    })
  })
  return spawns
}

// Stamp a painted structure prefab onto the map with its EXACT skins. Cells are
// marked `locked` so the decoration pass leaves them untouched. Collision maps to a
// logical tile (wall blocks, walkable = floor); interactions force the cell walkable
// and emit a spawn. Returns the spawn list (door/chest), like placeTemplate.
export function placeStructure(map, structure, ox, oy, roomId) {
  const spawns = []
  for (const cell of structure.cells) {
    const tx = ox + cell.x, ty = oy + cell.y
    const m = map[ty]?.[tx]
    if (!m) continue
    m.skin = cell.skin
    m.overlay = cell.overlay ?? null
    m.locked = true
    if (cell.collision === 'wall') {
      m.tile = TILE.WALL
    } else {
      m.tile = TILE.FLOOR
      m.roomId = roomId
    }
    if (cell.interaction) {
      m.tile = TILE.FLOOR        // anything you interact with stands on floor
      m.roomId = roomId
      spawns.push({ kind: cell.interaction.type, x: tx, y: ty, ...cell.interaction })
    }
  }
  return spawns
}

// How many separate walkable regions the map is in — healConnectivity derives
// its pass budget from this. Deliberately not folded together with
// isFullyConnected: that one only asks whether there is a single region and
// stops once it has flooded it, which is the cheaper question and the one
// asked far more often (every heal pass, then again per generation attempt).
function regionCount(map) {
  const seen = new Set()
  let regions = 0
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
    if (!isWalkable(map[y][x].tile) || seen.has(`${x},${y}`)) continue
    regions++
    const queue = [{ x, y }]
    seen.add(`${x},${y}`)
    while (queue.length) {
      const c = queue.shift()
      for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const nx = c.x + dx, ny = c.y + dy, key = `${nx},${ny}`
        if (!seen.has(key) && map[ny]?.[nx] && isWalkable(map[ny][nx].tile)) {
          seen.add(key); queue.push({ x: nx, y: ny })
        }
      }
    }
  }
  return regions
}

export function isFullyConnected(map) {
  const floors = []
  for (let y = 0; y < map.length; y++)
    for (let x = 0; x < map[y].length; x++)
      if (isWalkable(map[y][x].tile)) floors.push({ x, y })
  if (floors.length === 0) return true

  const visited = new Set()
  const queue = [floors[0]]
  visited.add(`${floors[0].x},${floors[0].y}`)
  while (queue.length) {
    const { x, y } = queue.shift()
    for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      const nx = x + dx, ny = y + dy, key = `${nx},${ny}`
      if (!visited.has(key) && map[ny]?.[nx] && isWalkable(map[ny][nx].tile)) {
        visited.add(key); queue.push({ x: nx, y: ny })
      }
    }
  }
  return visited.size === floors.length
}

function buildRooms(leaves, idStart, depth = 1) {
  let id = idStart
  return leaves.map(leaf => {
    const m = 2
    return {
      x: leaf.x + m, y: leaf.y + m,
      w: Math.max(6, leaf.w - m * 2),
      h: Math.max(6, leaf.h - m * 2),
      id: id++,
      shape: chooseShape(leaf, depth),
    }
  })
}

function shuffle(arr) { return [...arr].sort(() => Math.random() - 0.5) }

function chooseShape(leaf, depth) {
  const { w, h } = leaf
  const wts = depth <= 3 ? { rect: 65, lshape: 25, cross:  8, sunken:  2 }
            : depth <= 6 ? { rect: 50, lshape: 25, cross: 15, sunken: 10 }
            :              { rect: 35, lshape: 25, cross: 22, sunken: 18 }
  const can = {
    lshape: (w >= 10 && h >= 8) || (w >= 8 && h >= 10),
    cross:  w >= 9 && h >= 9,
    sunken: w >= 9 && h >= 9,
  }
  const pool = [
    { shape: 'rect',   w: wts.rect },
    ...(can.lshape ? [{ shape: 'lshape',  w: wts.lshape  }] : []),
    ...(can.cross  ? [{ shape: 'cross',   w: wts.cross   }] : []),
    ...(can.sunken ? [{ shape: 'sunken',  w: wts.sunken  }] : []),
  ]
  const total = pool.reduce((s, e) => s + e.w, 0)
  let r = Math.random() * total
  for (const e of pool) { r -= e.w; if (r <= 0) return e.shape }
  return 'rect'
}

export function healConnectivity(map) {
  // Each pass carves a corridor from the reachable region to one isolated
  // tile, merging at least two regions — so n regions always heal in n-1
  // passes, and the budget has to follow the damage rather than sit at a fixed
  // number. It used to be 10, which covered depth 5's thin-walled GREAT_LAIR
  // (2-8 regions) but not depth 4: DRAGON_LAIR's mostly-wall 24x20 box,
  // stamped over already-carved corridors, leaves as many as 15. Over budget,
  // this returned a map still in pieces; generateLevel discards such a map,
  // and five discards in a row drop through to generateFallback — a single
  // empty room with a door, no monsters and no chests, which is what roughly
  // one depth-4 level in fifteen used to be.
  const budget = regionCount(map) - 1
  for (let pass = 0; pass < budget; pass++) {
    if (isFullyConnected(map)) return
    const floors = []
    for (let y = 0; y < map.length; y++)
      for (let x = 0; x < map[y].length; x++)
        if (isWalkable(map[y][x].tile)) floors.push({ x, y })
    if (floors.length === 0) return

    const visited = new Set()
    const queue = [floors[0]]
    visited.add(`${floors[0].x},${floors[0].y}`)
    while (queue.length) {
      const { x, y } = queue.shift()
      for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`
        if (!visited.has(key) && map[ny]?.[nx] && isWalkable(map[ny][nx].tile)) {
          visited.add(key); queue.push({ x: nx, y: ny })
        }
      }
    }
    const isolated = floors.find(f => !visited.has(`${f.x},${f.y}`))
    if (!isolated) return
    let bestDist = Infinity, bestReachable = floors[0]
    for (const key of visited) {
      const [rx, ry] = key.split(',').map(Number)
      const d = Math.abs(rx - isolated.x) + Math.abs(ry - isolated.y)
      if (d < bestDist) { bestDist = d; bestReachable = { x: rx, y: ry } }
    }
    carveCorridor(map, bestReachable.x, bestReachable.y, isolated.x, isolated.y)
  }
}

// One monster-spawn roll. Built-in behavior is unchanged when genPool is
// empty. With generated monsters, first split the roll between built-ins
// (share = number of built-in variant types, 2 for the depth defaults) and
// the generated pool (share = summed weights), then pick within the branch.
export function pickMonsterSpawn(cfg, depth, i, guaranteed, genPool, rand = Math.random) {
  if (i < guaranteed.length) return { kind: 'monster', variant: guaranteed[i] }
  const genWeight = genPool.reduce((a, m) => a + (m.weight ?? 1), 0)
  const builtins = cfg.variantPool?.length || 2
  if (genWeight > 0 && rand() < genWeight / (builtins + genWeight)) {
    let r = rand() * genWeight
    for (const m of genPool) { r -= m.weight ?? 1; if (r <= 0) return { kind: m.name } }
    return { kind: genPool[genPool.length - 1].name }
  }
  const r = rand()
  const variant = cfg.variantPool?.length
    ? cfg.variantPool[Math.floor(rand() * cfg.variantPool.length)]
    : depth <= 5
      ? (r < 0.7 ? 'weak' : 'medium')
      : depth <= 7
        ? (r < 0.4 ? 'medium' : 'strong')
        : (r < 0.5 ? 'strong' : 'boss')
  return { kind: 'monster', variant }
}

// Build the level-0 test arena: a single walled room with spawns taken from a
// config ({ size, enemies, chests, player } — every field optional). With
// neither enemies nor chests configured it produces the original debug arena:
// dragon boss centered, 20 weapon/potion chests ringed around the interior
// perimeter. All configured spawns (explicit and auto) are collision-checked
// against the occupied set, player spawn first. Pure and deterministic;
// `warn` is injected so tests stay quiet.
export function buildArena(config = {}, warn = console.warn) {
  const clampInt = (v, lo, hi, dflt) =>
    Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt
  // 60 × 44 at most (raised from 40 × 30 for PvP 2b's large arenas; only
  // the maximum moved, so every smaller config builds as before).
  const width  = clampInt(config.size?.w, 8, 60, 26)
  const height = clampInt(config.size?.h, 8, 44, 18)

  const map = createMap(width, height) // all TILE.WALL
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++)
      map[y][x].tile = TILE.FLOOR

  const cx = Math.floor(width / 2)
  const cy = Math.floor(height / 2)

  // Player spawn: configured (clamped to the interior) or bottom-center.
  const playerSpawn = {
    x: clampInt(config.player?.x, 1, width - 2, cx),
    y: clampInt(config.player?.y, 1, height - 2, height - 2),
  }

  // Interior obstacles: config.columns = [{x, y}, ...] become COLUMN tiles
  // (LOS + movement blockers for pathfinding tests). Clamped to the interior,
  // never on the player spawn; bad entries warn and are skipped.
  const columnCells = new Set()
  for (const c of (Array.isArray(config.columns) ? config.columns : [])) {
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) { warn(`arena: column at (${c?.x},${c?.y}) invalid — skipped`); continue }
    const x = Math.round(c.x), y = Math.round(c.y)
    if (x < 1 || x > width - 2 || y < 1 || y > height - 2) { warn(`arena: column at (${x},${y}) out of bounds — skipped`); continue }
    if (x === playerSpawn.x && y === playerSpawn.y) { warn(`arena: column at (${x},${y}) overlaps player spawn — skipped`); continue }
    map[y][x].tile = TILE.COLUMN
    columnCells.add(`${x},${y}`)
  }

  // Interior walls: config.walls = [{x, y}, ...] become WALL tiles (a PvP
  // arena's interior `#` cells). Validated like columns; tracked with them,
  // so nothing is ever placed on one.
  for (const c of (Array.isArray(config.walls) ? config.walls : [])) {
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) { warn(`arena: wall at (${c?.x},${c?.y}) invalid — skipped`); continue }
    const x = Math.round(c.x), y = Math.round(c.y)
    if (x < 1 || x > width - 2 || y < 1 || y > height - 2) { warn(`arena: wall at (${x},${y}) out of bounds — skipped`); continue }
    if (x === playerSpawn.x && y === playerSpawn.y) { warn(`arena: wall at (${x},${y}) overlaps player spawn — skipped`); continue }
    map[y][x].tile = TILE.WALL
    columnCells.add(`${x},${y}`)
  }

  // Ordered ring of interior-perimeter floor cells (clockwise from top-left),
  // minus the player-spawn cell and any column so a chest never lands on either.
  const ring = []
  for (let x = 1; x <= width - 2; x++)   ring.push({ x, y: 1 })           // top
  for (let y = 2; y <= height - 2; y++)  ring.push({ x: width - 2, y })   // right
  for (let x = width - 3; x >= 1; x--)   ring.push({ x, y: height - 2 })  // bottom
  for (let y = height - 3; y >= 2; y--)  ring.push({ x: 1, y })           // left
  const ringCells = ring.filter(c =>
    !(c.x === playerSpawn.x && c.y === playerSpawn.y) && !columnCells.has(`${c.x},${c.y}`))

  const entitySpawns = []

  // Default content — the boss arena — when the config specifies neither
  // enemies nor chests. The boss here is the pixel-art skin: level 0 is the
  // showcase arena, and it is the only boss the web build can reach (the web
  // shim returns no arena config, so this default is what ships). The depth-5
  // boss is unaffected — it spawns `dragon_boss` and renders the vector art.
  if (config.enemies === undefined && config.chests === undefined) {
    if (columnCells.has(`${cx},${cy}`)) {
      map[cy][cx].tile = TILE.FLOOR
      columnCells.delete(`${cx},${cy}`)
      warn(`arena: column at (${cx},${cy}) removed — default boss spawn takes precedence`)
    }
    entitySpawns.push({ kind: 'dragon_boss_pixel', x: cx, y: cy, isBoss: true })
    const weaponKeys = Object.keys(WEAPON_TYPES).filter(k => !WEAPON_TYPES[k].tale)
    const CHEST_COUNT = 20
    for (let i = 0; i < CHEST_COUNT; i++) {
      const cell = ringCells[Math.round(i * ringCells.length / CHEST_COUNT) % ringCells.length]
      if (i % 2 === 0) {
        entitySpawns.push({ kind: 'weapon', x: cell.x, y: cell.y, weaponType: weaponKeys[(i / 2) % weaponKeys.length] })
      } else {
        entitySpawns.push({ kind: 'potion', x: cell.x, y: cell.y })
      }
    }
    return { map, entitySpawns, playerSpawn, rooms: [] }
  }

  const occupied = new Set([`${playerSpawn.x},${playerSpawn.y}`, ...columnCells])
  const inBounds = (x, y) => x >= 1 && x <= width - 2 && y >= 1 && y <= height - 2

  // Deterministic auto-placement: the free interior cell closest to the
  // center (Chebyshev), row-major tie-break.
  function nextFreeCell() {
    let best = null, bestD = Infinity
    for (let y = 1; y <= height - 2; y++)
      for (let x = 1; x <= width - 2; x++) {
        if (occupied.has(`${x},${y}`)) continue
        const d = Math.max(Math.abs(x - cx), Math.abs(y - cy))
        if (d < bestD) { bestD = d; best = { x, y } }
      }
    return best
  }

  const ENEMY_KINDS = new Set(['guard', 'monster', 'dragon', 'crab', 'cyclops', 'wizard', 'dragon_boss', 'dragon_boss_pixel'])
  for (const e of (Array.isArray(config.enemies) ? config.enemies : [])) {
    if (!e || (!ENEMY_KINDS.has(e.kind) && !getMonsterDef(e.kind))) { warn(`arena: unknown enemy kind "${e?.kind}" — skipped`); continue }
    let pos
    if (e.x !== undefined || e.y !== undefined) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !inBounds(Math.round(e.x), Math.round(e.y))) {
        warn(`arena: enemy ${e.kind} at (${e.x},${e.y}) out of bounds — skipped`); continue
      }
      pos = { x: Math.round(e.x), y: Math.round(e.y) }
      if (occupied.has(`${pos.x},${pos.y}`)) {
        warn(`arena: enemy ${e.kind} at (${pos.x},${pos.y}) overlaps another spawn — skipped`); continue
      }
    } else {
      pos = nextFreeCell()
      if (!pos) { warn(`arena: no free cell left for ${e.kind} — skipped`); continue }
    }
    occupied.add(`${pos.x},${pos.y}`)
    entitySpawns.push({
      kind: e.kind, x: pos.x, y: pos.y,
      ...(e.variant !== undefined && { variant: e.variant }),
      ...(Number.isFinite(e.hp) && { hp: Math.round(e.hp) }),
      ...(e.isBoss && { isBoss: true }),
    })
  }

  // Chests: explicit positions honored; the rest spaced evenly on the ring.
  const chests = Array.isArray(config.chests) ? config.chests : []
  const autoChests = []
  for (const c of chests) {
    if (!c || (c.kind !== 'weapon' && c.kind !== 'potion' && c.kind !== 'ranged')) { warn(`arena: unknown chest kind "${c?.kind}" — skipped`); continue }
    if (c.x !== undefined || c.y !== undefined) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !inBounds(Math.round(c.x), Math.round(c.y))) {
        warn(`arena: chest at (${c.x},${c.y}) out of bounds — skipped`); continue
      }
      const pos = { x: Math.round(c.x), y: Math.round(c.y) }
      if (occupied.has(`${pos.x},${pos.y}`)) {
        warn(`arena: chest at (${pos.x},${pos.y}) overlaps another spawn — skipped`); continue
      }
      occupied.add(`${pos.x},${pos.y}`)
      entitySpawns.push({ kind: c.kind, x: pos.x, y: pos.y,
        ...((c.kind === 'weapon' || c.kind === 'ranged') && { weaponType: c.weaponType ?? 'dagger' }) })
    } else {
      autoChests.push(c)
    }
  }
  autoChests.forEach((c, i) => {
    const start = Math.round(i * ringCells.length / Math.max(autoChests.length, 1)) % ringCells.length
    let cell = null
    for (let k = 0; k < ringCells.length; k++) {
      const cand = ringCells[(start + k) % ringCells.length]
      if (!occupied.has(`${cand.x},${cand.y}`)) { cell = cand; break }
    }
    if (!cell) { warn('arena: no free ring cell for chest — skipped'); return }
    occupied.add(`${cell.x},${cell.y}`)
    entitySpawns.push({ kind: c.kind, x: cell.x, y: cell.y,
      ...((c.kind === 'weapon' || c.kind === 'ranged') && { weaponType: c.weaponType ?? 'dagger' }) })
  })

  return { map, entitySpawns, playerSpawn, rooms: [] }
}

// Back-compat wrapper — the original debug-arena entry point.
export function buildBossTestArena(width, height) {
  return buildArena({ size: { w: width, h: height } })
}

export function generateLevel(depth, width = MAP_W, height = MAP_H, { skipProps = false, structures = {}, arena = null, npcs = null, felled = null, config = null, pickups = null } = {}) {
  if (depth === 0) return buildArena({ size: { w: width, h: height }, ...(arena ?? {}) })
  if (depth === OVERWORLD_DEPTH) return generateOverworld(width, height, { structures })
  if (OPEN_MAPS[depth]) return buildOpenMap(OPEN_MAPS[depth], { npcs, felled, depth })
  // `config` overrides the LEVEL_CONFIG lookup entirely (the BSP houses once
  // used it). `pickups` is accepted but unused here.
  const cfg = config ?? (LEVEL_CONFIG.find(c => c.depth === depth) ?? LEVEL_CONFIG[LEVEL_CONFIG.length - 1])

  for (let attempt = 0; attempt < 5; attempt++) {
    const map = createMap(width, height)
    const entitySpawns = []
    let roomId = 0

    // A level of caves (cfg.caves: systems/cavegen.js) cuts its chambers and
    // tunnels in one go, with a great hall for the depth's lair; any other
    // level is rooms in a split box joined by straight corridors.
    const lairTemplate = cfg.caves && cfg.landmark && !structures[cfg.landmark] ? TEMPLATES[cfg.landmark] : null
    const cave = cfg.caves ? carveCaves(map, { hall: lairTemplate ? { w: lairTemplate.width, h: lairTemplate.height } : null }) : null
    let rooms
    if (cave) {
      rooms = cave.rooms
    } else {
      const leaves = bspSplit({ x: 0, y: 0, w: width, h: height })
      rooms = buildRooms(leaves, roomId, depth)
      rooms.forEach(r => carveRoomShaped(map, r))
      rooms.forEach(r => { if (r.shape === 'rect' && Math.random() < 0.5) placeColumns(map, r) })
      connectRoomsMST(map, rooms)
    }
    roomId += rooms.length

    const staircaseWidth = cfg.staircaseWidth ?? 1

    // Spawn room: closest to top-left, used as distance origin for entity/farTile placement
    const spawnRoom = rooms.reduce((best, r) => {
      const c = center(r), bc = center(best)
      return (c.x + c.y) < (bc.x + bc.y) ? r : best
    }, rooms[0])
    const spawnC = center(spawnRoom)

    // Landmark room: random, not spawn (a level of caves: the hall cut for it)
    const landmarkCandidates = rooms.filter(r => r !== spawnRoom)
    const landmarkRoom = cave?.hall ? cave.hall.room
      : landmarkCandidates.length > 0
      ? landmarkCandidates[Math.floor(Math.random() * landmarkCandidates.length)]
      : null

    // Resolve the landmark. A boss-bearing lair (a configured landmark template
    // that contains a boss spawn) MUST always be placed — the boss gates the
    // level, so a depth-targeted decorative structure may not shadow it or the
    // level softlocks. Otherwise a structure whose targetDepth matches this depth
    // wins over the configured landmark (structures also take precedence over a
    // same-named TEMPLATE). When several structures target the same depth, pick
    // one at random per level so none silently shadows the others.
    const cfgLandmarkIsBoss = cfg.landmark && TEMPLATES[cfg.landmark] && templateHasBoss(TEMPLATES[cfg.landmark])
    const depthMatches = Object.keys(structures).filter(n => structures[n].targetDepth === depth)
    const landmarkName = (!cfgLandmarkIsBoss && depthMatches.length)
      ? depthMatches[Math.floor(Math.random() * depthMatches.length)]
      : cfg.landmark
    let landmark = null
    if (landmarkName && structures[landmarkName]) {
      const s = structures[landmarkName]
      landmark = { w: s.w, h: s.h, place: (ox, oy, rid) => placeStructure(map, s, ox, oy, rid) }
    } else if (landmarkName && TEMPLATES[landmarkName]) {
      const t = TEMPLATES[landmarkName]
      landmark = { w: t.width, h: t.height, place: (ox, oy, rid) => placeTemplate(map, t, ox, oy, rid) }
    }

    if (landmark && cave?.hall) {
      // the lair in its hall: its floor and what stands on it, the hall's own rim round it
      entitySpawns.push(...placeTemplate(map, lairTemplate, cave.hall.ox, cave.hall.oy, cave.hall.room.id, { open: true }))
    } else if (landmark && landmarkRoom) {
      const lc = center(landmarkRoom)
      const ox = Math.max(0, Math.min(width  - landmark.w, lc.x - Math.floor(landmark.w / 2)))
      const oy = Math.max(0, Math.min(height - landmark.h, lc.y - Math.floor(landmark.h / 2)))
      entitySpawns.push(...landmark.place(ox, oy, roomId++))
      const tlc = { x: ox + Math.floor(landmark.w / 2), y: oy + Math.floor(landmark.h / 2) }
      carveCorridor(map, lc.x, lc.y, tlc.x, tlc.y)
    } else if (landmark) {
      // Fallback: bottom-right corner
      const ox = width - landmark.w - 2
      const oy = height - landmark.h - 2
      entitySpawns.push(...landmark.place(ox, oy, roomId++))
      const lc = { x: ox + Math.floor(landmark.w / 2), y: oy + Math.floor(landmark.h / 2) }
      const nearest = rooms.reduce((best, r) => {
        const c = center(r), d = Math.abs(c.x - lc.x) + Math.abs(c.y - lc.y)
        return d < best.d ? { d, r } : best
      }, { d: Infinity, r: rooms[0] })
      carveCorridor(map, center(nearest.r).x, center(nearest.r).y, lc.x, lc.y)
    }

    // Ensure every room center remains walkable after template / arena placement
    rooms.forEach(r => {
      const c = r.center ?? { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) }
      if (map[c.y]?.[c.x] && !isWalkable(map[c.y][c.x].tile)) {
        map[c.y][c.x].tile = TILE.FLOOR
        map[c.y][c.x].roomId = r.id
      }
    })

    // Level 3: carve a 7×7 cyclops arena near map centre
    if (cfg.cyclopsArena) {
      const ax = Math.floor(width / 2) - 3
      const ay = Math.floor(height / 2) - 3
      for (let y = ay; y < ay + 7; y++)
        for (let x = ax; x < ax + 7; x++) {
          map[y][x].tile = TILE.FLOOR
          map[y][x].roomId = roomId
        }
      const acx = ax + 3, acy = ay + 3
      entitySpawns.push({ kind: 'cyclops', x: acx, y: acy, isBoss: true })
      const nearestArena = rooms.reduce((best, r) => {
        const c = center(r), d = Math.abs(c.x - acx) + Math.abs(c.y - acy)
        return d < best.d ? { d, r } : best
      }, { d: Infinity, r: rooms[0] })
      carveCorridor(map, center(nearestArena.r).x, center(nearestArena.r).y, acx, acy)
      roomId++
    }

    // Exit door: levels before the final one place a single locked exit door in
    // the room farthest from the player spawn (and away from the boss lair). The
    // level's boss drops the key that opens it. The final level has no door — its
    // boss drops a treasure instead.
    if (depth < FINAL_DEPTH) {
      let exitRoom = null, exitDist = -1
      for (const r of rooms) {
        if (r === spawnRoom || r === landmarkRoom) continue
        const c = center(r)
        const d = Math.abs(c.x - spawnC.x) + Math.abs(c.y - spawnC.y)
        if (d > exitDist) { exitDist = d; exitRoom = r }
      }
      const er = exitRoom ?? rooms.find(r => r !== spawnRoom) ?? rooms[0]
      const ec = center(er)
      if (map[ec.y]?.[ec.x] && !isWalkable(map[ec.y][ec.x].tile)) {
        map[ec.y][ec.x].tile = TILE.FLOOR
        map[ec.y][ec.x].roomId = er.id
      }
      entitySpawns.push({ kind: 'exit_door', x: ec.x, y: ec.y })
    }

    // Heal once every repair that can strand a cell has run — the room-centre
    // repair, the cyclops arena and the exit door all stamp floor into whatever
    // the landmark walled over, and a repaired room centre buried in a
    // template's wall mass is a brand-new one-cell island. Healing before them
    // (where this used to sit) left those islands behind, the check below threw
    // the whole attempt away, and five thrown-away attempts fall through to the
    // empty generateFallback room.
    //
    // Still before carveEntrancePassage, though: that stamps TILE.STAIRS_UP at
    // the player spawn, and healing afterwards can run a corridor straight
    // through it — carveCorridor writes TILE.FLOOR — leaving the level with no
    // way back up. Carving only ever adds connected floor, so nothing after
    // this point can break connectivity again.
    healConnectivity(map)

    // Entrance passage going up from spawn room — returns player spawn position.
    // House interiors (generateLevel called with a `config` override) have no
    // "level above" to connect to: the door back out is just the spawn room's
    // centre (buildCaveState stamps it TILE.STAIRS_UP on the way out — see
    // systems/cave.js), so the dungeon-descent passage is skipped entirely and
    // every walkable cell stays a plain carved floor.
    const entranceSpawn = config ? null : carveEntrancePassage(map, rooms, cave ? (x1, y1, x2, y2) => cave.tunnel(x1, y1, x2, y2, 'passage') : null)

    if (!isFullyConnected(map)) continue

    // Apply sand floor on the sand-themed depth
    const theme = DEPTH_THEMES.find(t => t.depths.includes(depth))
    if (theme?.floorTile === 'sand') {
      for (let row = 0; row < height; row++)
        for (let col = 0; col < width; col++)
          if (map[row][col].tile === TILE.FLOOR) map[row][col].tile = TILE.SAND
    }

    const floorTiles = []
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (map[y][x].tile === TILE.FLOOR || map[y][x].tile === TILE.SAND)
          floorTiles.push({ x, y })

    const playerSpawn = entranceSpawn ?? spawnC
    const occupiedKeys = new Set(entitySpawns.map(s => `${s.x},${s.y}`))
    occupiedKeys.add(`${playerSpawn.x},${playerSpawn.y}`)
    // (a cave's nooks are kept for the chests that stand in them)
    for (const n of cave?.nooks ?? []) occupiedKeys.add(`${n.x},${n.y}`)

    // (a cave's hall is its lair's alone: nothing is scattered in it, and it
    // does not count toward how much the level holds)
    const hallId = cave?.hall?.room.id ?? null
    const farTiles = shuffle(floorTiles.filter(t =>
      Math.abs(t.x - spawnC.x) + Math.abs(t.y - spawnC.y) > 6 &&
      !occupiedKeys.has(`${t.x},${t.y}`) &&
      !(hallId != null && map[t.y][t.x].roomId === hallId)
    ))

    const guardCount = Math.min(cfg.guardCount ?? 2, farTiles.length)
    // `guaranteed` variants (e.g. a ruin's mandatory strong spider) count
    // toward monsterCount rather than adding to it, and claim the first
    // slots below with their fixed variant instead of the density roll.
    const guaranteed = cfg.guaranteed ?? []
    const monsterCount = Math.max(Math.floor(farTiles.length * (cfg.monsterDensity ?? 0)), guaranteed.length)
    const trapCount = Math.floor(farTiles.length * cfg.trapDensity)
    const puzzleCount = Math.floor(farTiles.length * (cfg.puzzleDensity ?? 0))
    const weaponCount = Math.floor(farTiles.length * (cfg.weaponDensity ?? 0))
    const potionCount = Math.floor(farTiles.length * (cfg.potionDensity ?? 0))

    let idx = 0
    for (let i = 0; i < guardCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ kind: 'guard', ...farTiles[idx] })
    }
    const genPool = monstersForDepth(depth)
    for (let i = 0; i < monsterCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ ...pickMonsterSpawn(cfg, depth, i, guaranteed, genPool), ...farTiles[idx] })
    }
    for (let i = 0; i < trapCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ kind: 'trap', ...farTiles[idx] })
    }
    for (let i = 0; i < puzzleCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ kind: 'puzzle', ...farTiles[idx] })
    }
    // Procedural chests roll the loot table when opened (systems/loot.js:
    // potion / melee / ranged / wand / ammo, tiered by the level's lootTier)
    // instead of carrying fixed contents. The two density knobs still control
    // total chest supply; cfg.weapons remains the boss-drop pool.
    //
    // House interiors (a `config` override) get NO chests — a treasure chest
    // in a villager's kitchen reads wrong however tame its contents. Their
    // loot lies on the floor instead: potions of 4 and, in a ruin only, a
    // plain weapon from cfg.weaponPool.
    if (config) {
      for (let i = 0; i < potionCount && idx < farTiles.length; i++, idx++) {
        entitySpawns.push({ kind: 'floating_pickup', ...farTiles[idx], contents: { type: 'potion', amount: 4 } })
      }
      const weaponPool = cfg.weaponPool ?? []
      for (let i = 0; i < weaponCount && idx < farTiles.length && weaponPool.length; i++, idx++) {
        const wt = weaponPool[Math.floor(Math.random() * weaponPool.length)]
        entitySpawns.push({ kind: 'floating_pickup', ...farTiles[idx], contents: { type: 'weapon', ...weaponContents(wt) } })
      }
    } else {
      // (a cave's dead ends are worth the walk: the first chests stand in them)
      const nooks = (cave?.nooks ?? []).filter(n => isWalkable(map[n.y][n.x].tile) && !entitySpawns.some(e => e.x === n.x && e.y === n.y))
      for (let i = 0; i < weaponCount + potionCount && idx < farTiles.length; i++) {
        if (i < nooks.length) { entitySpawns.push({ kind: 'chest', x: nooks[i].x, y: nooks[i].y }); continue }
        entitySpawns.push({ kind: 'chest', ...farTiles[idx++] })
      }
    }

    const wizardCount = cfg.wizardCount ?? 0
    const crabCount   = cfg.crabCount   ?? 0
    for (let i = 0; i < wizardCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ kind: 'wizard', ...farTiles[idx] })
    }
    for (let i = 0; i < crabCount && idx < farTiles.length; i++, idx++) {
      entitySpawns.push({ kind: 'crab', ...farTiles[idx] })
    }

    // Scatter props: a config's own prop pool wins (house interiors pick
    // tier-specific dressing), else the depth theme's room props (skipped
    // when a ruleset places overlays)
    const roomProps = skipProps ? [] : (cfg.props ?? theme?.props?.room ?? [])
    if (roomProps.length > 0) {
      for (const room of rooms) {
        const count = Math.floor(Math.random() * 3)  // 0–2 props per room
        const candidates = shuffle(floorTiles.filter(t =>
          t.x > room.x && t.x < room.x + room.w - 1 &&
          t.y > room.y && t.y < room.y + room.h - 1 &&
          !occupiedKeys.has(`${t.x},${t.y}`)
        ))
        for (let i = 0; i < count && i < candidates.length; i++) {
          const propType = roomProps[Math.floor(Math.random() * roomProps.length)]
          entitySpawns.push({ kind: 'prop', propType, x: candidates[i].x, y: candidates[i].y })
          occupiedKeys.add(`${candidates[i].x},${candidates[i].y}`)
        }
      }
    }

    // Place paired gargoyle+basin fountains on stone-floor levels only —
    // never in a house interior (a `config` override): a wall gargoyle in
    // somebody's kitchen reads as dungeon dressing.
    // (a keep has them in one room out of three; a crypt and a cave have none)
    const fountainChance = cfg.kind === 'keep' ? 0.3 : cfg.kind ? 0 : 0.6
    if (theme?.floorTile !== 'sand' && !config && !cave && fountainChance > 0) {
      for (const room of rooms) {
        if (Math.random() > fountainChance) continue

        // Inner top wall: room.y is the top wall row; floor is at room.y + 1
        const candidates = []
        for (let x = room.x + 2; x < room.x + room.w - 2; x++) {
          const wy = room.y, fy = room.y + 1
          if (
            map[wy]?.[x]?.tile === TILE.WALL &&
            isWalkable(map[fy]?.[x]?.tile) &&
            !occupiedKeys.has(`${x},${wy}`) &&
            !occupiedKeys.has(`${x},${fy}`)
          ) candidates.push({ wx: x, wy, fx: x, fy })
        }

        if (candidates.length === 0) continue
        const pick = candidates[Math.floor(Math.random() * candidates.length)]

        entitySpawns.push({
          kind: 'fountain_wall', propType: 'prop_gargoyle_dry',
          x: pick.wx, y: pick.wy, pairX: pick.fx, pairY: pick.fy,
        })
        entitySpawns.push({
          kind: 'fountain_basin', propType: 'prop_fountain_empty',
          x: pick.fx, y: pick.fy, pairX: pick.wx, pairY: pick.wy,
        })
        occupiedKeys.add(`${pick.wx},${pick.wy}`)
        occupiedKeys.add(`${pick.fx},${pick.fy}`)
      }
    }

    // Wooden floors (house interiors): a final pass, not an earlier carve-time
    // swap like sand — floorTiles above and every spawn-placement predicate in
    // this function test `tile === TILE.FLOOR` strictly, so converting sooner
    // would starve them. Movement/LOS/nav (isWalkable) already accept
    // FLOOR_WOOD.
    if (theme?.floorTile === 'floor_wood') {
      for (let row = 0; row < height; row++)
        for (let col = 0; col < width; col++)
          if (map[row][col].tile === TILE.FLOOR) map[row][col].tile = TILE.FLOOR_WOOD
    }

    // What the kind of place holds: a keep's spike plates and mimics, a crypt's
    // tombs, a cavern's loose roof, crystals and bats (systems/dungeon-features.js).
    if (cfg.kind && !config) furnish({ map, rooms, entitySpawns, cfg, spawnC, cave })

    return { map, entitySpawns, playerSpawn, rooms }
  }

  return generateFallback(depth, width, height)
}

export function generateFallback(depth, width, height) {
  const map = createMap(width, height)
  // One large interior-filling room — guaranteed connected and within bounds at
  // any map size, so the fallback never crashes on the smaller L1/L2 grids.
  const rooms = [{ x: 1, y: 1, w: width - 2, h: height - 2, id: 0 }]
  rooms.forEach(r => carveRoom(map, r))
  const entitySpawns = []
  if (depth < FINAL_DEPTH) {
    // Locked exit door in the far corner of the single interior room.
    entitySpawns.push({ kind: 'exit_door', x: width - 3, y: height - 3 })
  } else {
    // Final level wins by collecting the boss's treasure drop — spawn the boss.
    entitySpawns.push({ kind: 'dragon_boss', x: Math.floor(width / 2), y: Math.floor(height / 2), isBoss: true })
  }
  const playerSpawn = carveEntrancePassage(map, rooms)
  return { map, entitySpawns, playerSpawn, rooms }
}
