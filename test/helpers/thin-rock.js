// Rock on a finished map that has no body (renderer/pocket/stones.js): cells
// that lie in no 2 x 2 of rock (`thin`), and patches of under 12 that do not
// run off the map (`scraps`). Off the map counts as rock, and so does what is
// shut under a square of a big picture (a massif goes on behind the mine).
import { isRock } from '../../renderer/pocket/stones.js'
import { TILE } from '../../renderer/systems/entities.js'

export function thinRock(m) {
  const h = m.length, w = m[0].length, thin = [], scraps = []
  const rock = (x, y) => x < 0 || y < 0 || x >= w || y >= h || isRock(m[y][x].overlay) || (m[y][x].tile === TILE.WALL && !!m[y][x].overlay?.startsWith('mn_'))
  const seen = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!isRock(m[y][x].overlay)) continue
    if (![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dx, dy]) => rock(x + dx, y + dy) && rock(x + dx + 1, y + dy) && rock(x + dx, y + dy + 1) && rock(x + dx + 1, y + dy + 1))) thin.push(`${x},${y}`)
    if (seen[y * w + x]) continue
    const q = [[x, y]]
    let off = false
    seen[y * w + x] = 1
    for (const [cx, cy] of q) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = cx + dx, Y = cy + dy
      if (X < 0 || Y < 0 || X >= w || Y >= h) off = true
      else if (!seen[Y * w + X] && rock(X, Y)) { seen[Y * w + X] = 1; q.push([X, Y]) }
    }
    if (q.length < 12 && !off) scraps.push(`${x},${y} (${q.length})`)
  }
  return { thin, scraps }
}
