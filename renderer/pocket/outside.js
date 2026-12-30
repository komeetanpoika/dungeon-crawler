// The pocket test map's outside: forest, two dirt paths from the spawn, and
// the desert region ringed by sandstone ridge with a gap at each gate.
// Pure in the layout (layout.js); laid with the tile library and turned into
// the Wilds' game cells.
import { MapBuilder, mulberry32, makeNoise, plantTree } from '../terrain/lib.js'
import { GRASS, PINES, DIRT, forestEdge } from '../terrain/kit.js'
import { stampSandEdge } from '../terrain/beach.js'
import { hash } from '../terrain/edges.js'
import { sandSkinAt } from '../wilds/desert-art.js'
import { outcropSkin } from '../wilds/terrain.js'
import { cellOf } from '../wilds/piece.js'
import { POCKET_SEED, OUTSIDE, REGION, RIDGE, GATES, SPAWN, inRegion, inGap, gateCell } from './layout.js'

// A builder's cells as game cells (the Wilds' cell, wilds/piece.js).
export function cellsOf(b) {
  return Array.from({ length: b.h }, (_, y) => Array.from({ length: b.w }, (_, x) => {
    const p = b.prop[y][x]
    return cellOf(b.palette[b.ground[y][x]], p >= 0 ? b.palette[p] : null, b.walkG[y][x])
  }))
}

// Sandstone ridge: its skin joins the ridge cells beside it (mask 1 N, 2 E, 4 S, 8 W).
export const ridgeSkin = (rock, x, y) =>
  outcropSkin((rock(x, y - 1) ? 1 : 0) | (rock(x + 1, y) ? 2 : 0) | (rock(x, y + 1) ? 4 : 0) | (rock(x - 1, y) ? 8 : 0))

// Whether outside tile (X, Y) is ridge: the region box's outer rings, but the gaps.
export function isRidge(X, Y) {
  if (!inRegion(X, Y)) return false
  const { x0, y0, size } = REGION
  const edge = Math.min(X - x0, Y - y0, x0 + size - 1 - X, y0 + size - 1 - Y)
  return edge < RIDGE && !inGap(X, Y)
}

// The two paths, as runs of cells 3 wide: east from the spawn to the west
// gap, and south, east and north round to the south gap.
function pathCells() {
  const cells = new Set()
  const run = (x0, y0, x1, y1) => {
    for (let y = Math.min(y0, y1) - 1; y <= Math.max(y0, y1) + 1; y++)
      for (let x = Math.min(x0, x1) - 1; x <= Math.max(x0, x1) + 1; x++)
        if (!inRegion(x, y)) cells.add(y * OUTSIDE + x)
  }
  const west = gateCell(GATES.find(g => g.side === 'W')), south = gateCell(GATES.find(g => g.side === 'S'))
  run(SPAWN.x, SPAWN.y, west.X - 1, west.Y)
  const bend = 200
  run(SPAWN.x, SPAWN.y, SPAWN.x, bend)
  run(SPAWN.x, bend, south.X, bend)
  run(south.X, bend, south.X, south.Y + 1)
  return cells
}

export function buildOutside() {
  const b = new MapBuilder('pocket', 'pocket', 'pocket', OUTSIDE, OUTSIDE)
  const rng = mulberry32(POCKET_SEED)
  const noise = makeNoise(mulberry32(POCKET_SEED + 1))
  const paths = pathCells()
  const onPath = (x, y) => paths.has(y * OUTSIDE + x)
  const nearPath = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (onPath(x + dx, y + dy)) return true; return false }
  // how far a tile lies outside the region box (0 inside it)
  const boxGap = (x, y) => Math.max(REGION.x0 - x, x - (REGION.x0 + REGION.size - 1), REGION.y0 - y, y - (REGION.y0 + REGION.size - 1), 0)

  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (inRegion(x, y)) b.g(x, y, sandSkinAt(POCKET_SEED, x, y))
    else if (onPath(x, y)) b.g(x, y, DIRT[hash(x, y, 31) % DIRT.length])
    else b.g(x, y, GRASS[hash(x, y, 32) % GRASS.length])
  }
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (isRidge(x, y)) b.p(x, y, ridgeSkin(isRidge, x, y))
  forestEdge(b, rng, PINES)
  // the wood: pines where the noise is high, none on or near a path, none
  // whose top would stand in the ridge
  for (let y = 1; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (b.prop[y][x] !== -1 || !b.walkable(x, y) || boxGap(x, y) < 2 || nearPath(x, y, 3)) continue
    if (Math.abs(x - SPAWN.x) + Math.abs(y - SPAWN.y) < 6) continue
    if (noise(x, y, { freq: 0.07, octaves: 3 }) > 0.52 && rng() < 0.55) plantTree(b, rng, x, y, PINES)
  }
  stampSandEdge(b)
  return { map: cellsOf(b), spawn: { ...SPAWN } }
}
