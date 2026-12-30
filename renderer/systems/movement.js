// Hero movement against the map: the four-corner box test and the per-axis
// slide every walker uses. Lifted out of game.js so the PvP simulation
// (renderer/pvp/) steps heroes with the same rules. Pure: no DOM.
import { isWalkable } from './entities.js'
import { coreBlocks } from './capsules.js'
import { nearEdge, edgeFree } from './fine.js'

export const TILE_SIZE = 32
export const PLAYER_HALF = 6
export const PLAYER_SPEED = 120

// A corner on a cell with a finer line of its own is let through: the small
// squares about him say then whether he may stand there (fine.js).
export function canMoveTo(map, px, py, half = PLAYER_HALF) {
  const corners = [
    [px - half, py - half],
    [px + half, py - half],
    [px - half, py + half],
    [px + half, py + half],
  ]
  let fine = false
  return corners.every(([cx, cy]) => {
    const tile = map[Math.floor(cy / TILE_SIZE)]?.[Math.floor(cx / TILE_SIZE)]
    if (tile?.edge !== undefined) { fine = true; return true }
    return tile && isWalkable(tile.tile, tile)
  }) && (!fine || edgeFree(map, px, py, half))
}

// Beside a finer line a step is walked in pieces this long at most, and one
// that is stopped turns this far aside, in turn, before he slides along the
// axes as he does at any wall: that is what takes him round a curve.
const PIECE = 4
const TURNS = [0.4, -0.4, 0.8, -0.8, 1.2, -1.2]

export function moveEntity(e, dx, dy, map, half = PLAYER_HALF, boss = null) {
  // The dragon's body is solid, except to someone already inside it (it moved
  // onto him against a wall): he may always walk out.
  const solid = boss && !coreBlocks(e.px, e.py, half, boss)
  const free = (px, py) => canMoveTo(map, px, py, half) && !(solid && coreBlocks(px, py, half, boss))
  if ((dx !== 0 || dy !== 0) && (nearEdge(map, e.px, e.py, half + PIECE) || nearEdge(map, e.px + dx, e.py + dy, half + PIECE))) {
    const n = Math.ceil(Math.hypot(dx, dy) / PIECE)
    for (let i = 0; i < n; i++) stepBesideEdge(e, dx / n, dy / n, free)
  } else stepAxes(e, dx, dy, free)
  e.x = Math.floor(e.px / TILE_SIZE)
  e.y = Math.floor(e.py / TILE_SIZE)
}

function stepAxes(e, dx, dy, free) {
  if (dx !== 0 && free(e.px + dx, e.py)) e.px += dx
  if (dy !== 0 && free(e.px, e.py + dy)) e.py += dy
}

function stepBesideEdge(e, dx, dy, free) {
  if (free(e.px + dx, e.py + dy)) { e.px += dx; e.py += dy; return }
  const len = Math.hypot(dx, dy), way = Math.atan2(dy, dx)
  for (const turn of TURNS) {
    const px = e.px + Math.cos(way + turn) * len * Math.cos(turn), py = e.py + Math.sin(way + turn) * len * Math.cos(turn)
    if (free(px, py)) { e.px = px; e.py = py; return }
  }
  stepAxes(e, dx, dy, free)
}
