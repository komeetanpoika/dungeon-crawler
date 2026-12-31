// The waves that come ashore on the strand. Where they do was worked out when the land was laid (pocket/strand-waves.js): on the
// shores that look south or west, for the wind blows from there. What one looks like is on a sheet (assets/kaleva/strand-waves.png):
// a row for each of its PICTURES, in, breaking, up the sand, back; a column for each way land and water may lie round a corner. A wave
// that breaks at the foot of what stands in the water is on another (strand-spray.png), a column for each different foot and two tiles
// high, 128 to a row. Drawn over the ground and under the people, only where he sees.
import { groundCam } from './frame-budget.js'

const T = 16                          // dots a tile
export const PICTURES = 7
export const CRASH = 16               // a wave's column from here on is one of the second sheet
const EACH = 0.17                     // seconds a picture
export const EVERY = 4.2              // seconds from one wave to the next at the same place
const STILL = 2                       // the picture that stands where less motion is asked for
const PIECE = 16                      // tiles: they are kept by squares of so many

// The flat list of the land (three numbers to a wave: the column, x and y in half tiles) as `at(cx, cy)`, the waves of a square: [column, x, y, late].
// (dx, dy): what a tile of the strand is moved by to be the map's; `keep(x, y)`: whether the map has that tile.
export function sortWaves(list, dx = 0, dy = 0, keep = () => true) {
  const by = new Map()
  for (let i = 0; i < list.length; i += 3) {
    const u = list[i + 1], v = list[i + 2], x = (u >> 1) + dx, y = (v >> 1) + dy
    if (!keep(x, y)) continue
    const key = (y >> 4) * 4096 + (x >> 4)
    let all = by.get(key)
    if (!all) by.set(key, all = [])
    all.push([list[i], u / 2 + dx, v / 2 + dy, lateAt(u / 2, v / 2)])
  }
  return { at: (cx, cy) => by.get(cy * 4096 + cx) ?? null }
}
// How much later a wave comes at a tile than at the strand's corner: along the shore one after another, and with the wind, from the
// south-west, so that no two bays beat as one.
export const lateAt = (x, y) => (((x * 0.115 - y * 0.075 + 0.5 * Math.sin(x * 0.21) + 0.5 * Math.sin(y * 0.17)) % EVERY) + EVERY) % EVERY
// the picture that shows at a place, or -1 between two waves
export function pictureAt(t, late, still = false) {
  if (still) return STILL
  const n = Math.floor((((t - late) % EVERY) + EVERY) % EVERY / EACH)
  return n < PICTURES ? n : -1
}

// `cam`: { camX, camY, w, h, map }: the view's corner and size, px, and the land's cells
export function drawWaves(ctx, { sheet, spray, waves, t, still }, { camX, camY, w, h, map }, S) {
  if (!sheet || !waves) return
  const p = S / T, gx = groundCam(ctx, camX), gy = groundCam(ctx, camY), x0 = camX / S - 1, y0 = camY / S - 1.5, x1 = (camX + w) / S, y1 = (camY + h) / S + 0.5
  for (let cy = Math.floor(y0 / PIECE); cy <= Math.floor(y1 / PIECE); cy++) for (let cx = Math.floor(x0 / PIECE); cx <= Math.floor(x1 / PIECE); cx++) {
    for (const [column, x, y, late] of waves.at(cx, cy) ?? []) {
      if (x < x0 || y < y0 || x > x1 || y > y1) continue
      const row = pictureAt(t, late, still)
      if (row < 0 || !map[Math.floor(y + 0.5)]?.[Math.floor(x + 0.5)]?.visible) continue
      const n = column - CRASH
      if (n < 0) ctx.drawImage(sheet, column * T, row * T, T, T, x * T * p - gx, y * T * p - gy, S, S)
      else if (spray) ctx.drawImage(spray, (n & 127) * T, ((n >> 7) * PICTURES + row) * 2 * T, T, 2 * T, x * T * p - gx, (y - 0.5) * T * p - gy, S, 2 * S)
    }
  }
}
