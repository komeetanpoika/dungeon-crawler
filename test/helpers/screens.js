// How bare the land is that he sees on the way to a region's place. The user,
// of the map's first dressing: "in the pocket world the regions are like a
// wasteland".
import { TILE } from '../../renderer/systems/entities.js'

const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
// what a window shows of the map, in tiles (1280 x 704)
const W = 40, H = 22

// On every step of the shortest way from the mouth's middle, `startD` tiles in
// (as it stands, where he is switched), by the landmarks to the place: the share
// of the W x H tiles round him that are open ground with nothing on it and no
// trail. Hands back the barest of them, where he stands then ({ x across, d in,
// share }), and the median.
export function bareScreens(map, T, laid, { startD = T.lines.in } = {}) {
  const h = map.length, w = map[0].length, open = (x, y) => map[y]?.[x]?.tile === TILE.FLOOR
  // sum[(y, x)]: the bare cells north and west of (x, y)
  const sum = new Int32Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = map[y][x], bare = open(x, y) && !c.overlay && !c.deco && !c.lies && !/^ow_(dirt|road)_/.test(c.skin)
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x] + (bare ? 1 : 0)
  }
  const shareAt = (x, y) => {
    const x0 = Math.max(0, x - W / 2), y0 = Math.max(0, y - H / 2), x1 = Math.min(w, x + W / 2), y1 = Math.min(h, y + H / 2)
    return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / (W * H)
  }
  // the steps from `at` to the nearest open cell within `near` of `to`
  const leg = (at, to, near) => {
    const from = new Int32Array(w * h).fill(-1), start = at.y * w + at.x, reached = [start]
    from[start] = start
    for (const i of reached) {
      const cx = i % w, cy = (i - cx) / w
      if (Math.hypot(cx - to.x, cy - to.y) <= near) {
        const way = []
        for (let k = i; k !== start; k = from[k]) way.push({ x: k % w, y: Math.floor(k / w) })
        return way.reverse()
      }
      for (const [dx, dy] of WAYS) {
        const X = cx + dx, Y = cy + dy, j = Y * w + X
        if (!open(X, Y) || from[j] >= 0 || (dx && dy && !(open(X, cy) && open(cx, Y)))) continue
        from[j] = i; reached.push(j)
      }
    }
    throw new Error(`no way from ${at.x},${at.y} to ${to.x},${to.y}`)
  }
  const way = [T.cell(Math.round((T.mouth.a0 + T.mouth.a1) / 2), startD)]
  for (const m of laid.marks) way.push(...leg(way.at(-1), T.cell(m.a, m.d), 4))
  way.push(...leg(way.at(-1), T.cell(laid.place.a, laid.place.d), 0))
  const shares = way.map(c => { const { a, d } = T.adOf(c.x, c.y); return { x: a, d, share: shareAt(c.x, c.y) } }).sort((p, q) => p.share - q.share)
  return { worst: shares.at(-1), median: shares[shares.length >> 1].share }
}
