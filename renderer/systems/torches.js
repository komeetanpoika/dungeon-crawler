// The torches on a dark dungeon's walls (systems/light.js lightsOf lights
// them, render/canvas.js draws them), and its runs of stair cells, which glow. Where
// they are is worked out from the map alone: no rng, no clock, nothing
// generated, nothing saved. So a Wilds cave's generator makes what it always
// made (GEN stays), a Rush save is as it was, and the same map has the same
// torches on every load and every machine.
//
// A torch hangs on a wall over open floor a hero can stand on: the wall shows
// its face to that floor and the light falls into it. Walls are taken in row
// order, one when its cell's hash is under TORCH.share and no torch taken
// before it lies within TORCH.gap cells (the larger of the two distances).
import { TORCH } from '../data/light.js'
import { TILE } from './entities.js'
import { tileVersion } from './tile-dirty.js'

const TAU = Math.PI * 2
const OPEN_FLOOR = new Set([TILE.FLOOR, TILE.SAND, TILE.FLOOR_WOOD])

// A number in [0, 1) for a cell, the same on every machine; another salt
// gives another number for the same cell.
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// How far a torch's strength is off its own this instant (t in seconds, ph
// its phase): the light (systems/light.js) is a × (1 + this), and the flame
// is drawn mirrored while it is below 0 (render/canvas.js), so the two beat
// together.
export const torchFlicker = (t, ph) => 0.07 * Math.sin(t * 9 + ph) + 0.04 * Math.sin(t * 23 + 2 * ph)

// A wall (not a column, nothing hanging on it already) over open floor.
function hangsOn(map, x, y) {
  const c = map[y][x], below = map[y + 1]?.[x]
  return c.tile === TILE.WALL && !c.overlay && !!below && OPEN_FLOOR.has(below.tile) && !below.voidZone
}

const isStair = tile => tile === TILE.STAIR || tile === TILE.STAIRS_UP || tile === TILE.STAIRS_DOWN

// The map's torches and stairs, kept a map until a cell of it is marked dirty
// (systems/tile-dirty.js).
const kept = new WeakMap()
function fixturesOf(map) {
  const version = tileVersion(map)
  const k = kept.get(map)
  if (k && k.version === version) return k
  const torches = [], stairs = []
  const { share, gap } = TORCH
  for (let y = 0; y < map.length; y++) {
    for (let x = 0; x < map[y].length; x++) {
      if (isStair(map[y][x].tile)) stairs.push({ x, y, id: `s${x},${y}` })
      if (cellHash(x, y) >= share || !hangsOn(map, x, y)) continue
      if (torches.some(t => Math.abs(t.x - x) <= gap && Math.abs(t.y - y) <= gap)) continue
      torches.push({ x, y, ph: cellHash(x, y, 1) * TAU, id: `t${x},${y}` })
    }
  }
  const fresh = { version, torches, stairs, runs: runsOf(map, stairs) }
  kept.set(map, fresh)
  return fresh
}

// The stair cells (in row order) in runs: cells side by side, not corner to
// corner, are one run. Each run's cells in row order, its id its first's.
function runsOf(map, stairs) {
  const w = map[0]?.length ?? 0, runOf = new Map(), cellAt = new Map(), runs = []
  for (const s of stairs) { runOf.set(s.y * w + s.x, null); cellAt.set(s.y * w + s.x, s) }
  for (const s of stairs) {
    if (runOf.get(s.y * w + s.x)) continue
    const run = { id: s.id, cells: [] }
    const todo = [s]
    runOf.set(s.y * w + s.x, run)
    while (todo.length) {
      const c = todo.pop()
      run.cells.push(c)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c.x + dx, y = c.y + dy, k = y * w + x
        if (x < 0 || x >= w || runOf.get(k) !== null) continue
        runOf.set(k, run)
        todo.push(cellAt.get(k))
      }
    }
    run.cells.sort((a, b) => a.y - b.y || a.x - b.x)
    runs.push(run)
  }
  return runs
}

// The map's torches, [{ x, y, ph, id }]: x, y the wall cell, ph its flicker's
// phase (radians, from another hash of the cell), id its light's (`t<x>,<y>`).
// The same array until the map changes.
export const torchesOf = map => fixturesOf(map).torches

// The map's stair cells, [{ x, y, id }] (id `s<x>,<y>`), kept as the
// torches are.
export const stairsOf = map => fixturesOf(map).stairs

// The map's runs of stair cells, [{ id, cells }], each glowing cool in a dark
// dungeon (systems/light.js), kept as the torches are.
export const stairRunsOf = map => fixturesOf(map).runs
