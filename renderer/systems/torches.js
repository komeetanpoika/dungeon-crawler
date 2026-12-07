// The fixtures of a dark dungeon: what its dressing (dungeon/dress.js) hung
// on a wall's face or laid on a floor that gives light (a torch, a candle, a
// glow crystal: data/light.js FIXTURES, by name), and its runs of stair
// cells, which glow. systems/light.js lightsOf lights them, render/canvas.js
// draws the light-givers again over the dark.
//
// The decoration decides where they are; this only reads them off the cells.
// What hangs and what lies are both a cell's `overlay` (hung on a wall cell,
// a face; lying on a floor cell), so a map is read once, nothing generated
// and nothing saved: a level the dressing never touched (a look with no kit,
// a cave stored before the dressing) has no torch and no candle.
import { FIXTURES } from '../data/light.js'
import { TILE } from './entities.js'
import { tileVersion } from './tile-dirty.js'

const TAU = Math.PI * 2

// A number in [0, 1) for a cell, the same on every machine; another salt
// gives another number for the same cell.
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// How far a torch's flame is off its full strength this instant (t in
// seconds, ph its phase): render/canvas.js draws the flame fainter while it is
// below 0. Its light is fixed (render/light.js bakes it), so only the flame's
// picture flickers.
export const torchFlicker = (t, ph) => 0.07 * Math.sin(t * 9 + ph) + 0.04 * Math.sin(t * 23 + 2 * ph)

const isStair = tile => tile === TILE.STAIR || tile === TILE.STAIRS_UP || tile === TILE.STAIRS_DOWN

// The map's light-givers and stairs, kept a map until a cell of it is marked
// dirty (systems/tile-dirty.js).
const kept = new WeakMap()
function fixturesOf(map) {
  const version = tileVersion(map)
  const k = kept.get(map)
  if (k && k.version === version) return k
  const things = [], stairs = []
  for (let y = 0; y < map.length; y++) {
    for (let x = 0; x < map[y].length; x++) {
      const c = map[y][x]
      if (isStair(c.tile)) stairs.push({ x, y, id: `s${x},${y}` })
      const def = c.overlay ? FIXTURES[c.overlay] : undefined
      if (!def) continue
      const hung = def.hung ?? c.tile === TILE.WALL
      // (a torch's id is its cell's, as it always was; the rest are f…)
      things.push({ x, y, name: c.overlay, hung, ph: cellHash(x, y, 1) * TAU, id: `${c.overlay === 'in_torch' ? 't' : 'f'}${x},${y}` })
    }
  }
  const fresh = { version, things, torches: things.filter(f => f.name === 'in_torch'), stairs, runs: runsOf(map, stairs) }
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

// The map's light-givers in row order, [{ x, y, name, hung, ph, id }]: x, y
// its cell (a hung one's is the face it hangs on), name what the dressing put
// there, ph its flame's phase (radians, a hash of the cell), id its light's
// (`t<x>,<y>` a torch, `f<x>,<y>` the others). The same array until the map
// changes.
export const lightGiversOf = map => fixturesOf(map).things

// The hung torches alone (the tools count them).
export const torchesOf = map => fixturesOf(map).torches

// The map's stair cells, [{ x, y, id }] (id `s<x>,<y>`), kept as the
// light-givers are.
export const stairsOf = map => fixturesOf(map).stairs

// The map's runs of stair cells, [{ id, cells }], each glowing cool in a dark
// dungeon (systems/light.js), kept as the light-givers are.
export const stairRunsOf = map => fixturesOf(map).runs
