// Walls that stop one by sixteenths of a tile (systems/fine.js), for the tests:
// a round one built on any map, and where a body gets to by the game's own rule.
import { TILE } from '../../renderer/systems/entities.js'
import { canMoveTo, TILE_SIZE as S } from '../../renderer/systems/movement.js'
import { edgeBit } from '../../renderer/systems/fine.js'

// Every small square whose middle lies r0 to r1 tiles from (cx, cy), in tiles, stops.
export function roundWall(map, cx, cy, r0, r1) {
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    let edge = 0
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const r = Math.hypot(x + (col + 0.5) / 4 - cx, y + (row + 0.5) / 4 - cy)
      if (r >= r0 && r < r1) edge |= edgeBit(col, row)
    }
    if (edge) { map[y][x].tile = TILE.WALL; map[y][x].edge = edge }
  }
}

// Where a body gets to from (px, py) by movement.js's own rule, in steps of
// `step` px, inside `box` ({ x0, y0, x1, y1 } in tiles, the far edges out).
// Returns (px, py) → whether the place on that grid nearest to it is reached.
export function smallWalk(map, px, py, { box = { x0: 0, y0: 0, x1: map[0].length, y1: map.length }, step = 4 } = {}) {
  const w = Math.round((box.x1 - box.x0) * S / step), h = Math.round((box.y1 - box.y0) * S / step)
  const at = (x, y) => ({ c: Math.round((x - box.x0 * S) / step), r: Math.round((y - box.y0 * S) / step) })
  const seen = new Uint8Array(w * h), start = at(px, py), queue = [start.r * w + start.c]
  seen[queue[0]] = 1
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i] % w, r = (queue[i] / w) | 0
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr, k = nr * w + nc
      if (nc < 0 || nr < 0 || nc >= w || nr >= h || seen[k]) continue
      if (!canMoveTo(map, box.x0 * S + nc * step, box.y0 * S + nr * step)) continue
      seen[k] = 1
      queue.push(k)
    }
  }
  return (x, y) => { const { c, r } = at(x, y); return c >= 0 && r >= 0 && c < w && r < h && seen[r * w + c] === 1 }
}
