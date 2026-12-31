// Where waves come ashore on the strand, worked out once from its finished tiles (tools/pocket/lay-land.mjs). The wind blows
// from the south-west: a shore that looks south or west takes them, one that looks north or east lies still, so round any
// lagoon it is one half of it. A wave is drawn by the corner as the ground is (render/beds.js), and at the foot of what stands
// in the water as a crash. Pure; DOM-free.
import { rankOf, isWater } from '../data/strand-beds.js'
import { CRASH } from '../render/waves.js'

// Which faces of a corner a wave comes in over: `bits` which of its four cells are land (1 nw, 2 ne, 4 sw, 8 se)
const has = (bits, b) => (bits & b) > 0
export function facesOf(bits) {
  const nw = has(bits, 1), ne = has(bits, 2), sw = has(bits, 4), se = has(bits, 8), out = []
  // (each of the four half edges that meet there, by the side its land looks to)
  if (nw !== sw) out.push(nw ? 's' : 'n')
  if (ne !== se) out.push(ne ? 's' : 'n')
  if (nw !== ne) out.push(ne ? 'w' : 'e')
  if (sw !== se) out.push(se ? 'w' : 'e')
  return out
}
export const windy = bits => facesOf(bits).some(f => f === 's' || f === 'w')

// `map` the strand's cells, `standsIn(x, y)`: something stands in the water on that tile, or a cliff's side does; `breaks(x, y, ends)`: the
// column of the wave that breaks on the foot north of the tile (x, y), `ends` 1 at its west end, 2 at its east end, 3 both; `beside(west)`:
// that of the last bit of a beach's wave, up to the rock where one ends, on the west of it or on the east. Hands back a flat
// list, three numbers to each wave: its column (render/waves.js), and where it lies, x and y in half tiles; rows from the north.
export function wavesOf(map, standsIn, { breaks = (x, y, ends) => CRASH + ends, beside = null } = {}) {
  const h = map.length, w = map[0].length, out = []
  const rank = (x, y) => (standsIn(x, y) ? -1 : rankOf(map[y][x])), wet = (x, y) => !standsIn(x, y) && map[y][x].bed !== undefined && isWater(rankOf(map[y][x]))
  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w; x++) {
      const four = [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]], ranks = four.map(([u, v]) => rank(u, v))
      if (ranks.some(r => r < 0)) {
        const west = ranks[1] < 0, sand = ranks[west ? 0 : 1]
        if (beside && (ranks[0] < 0) !== west && sand >= 0 && !isWater(sand) && wet(x - 1, y) && wet(x, y)) out.push(beside(west), 2 * x - 1, 2 * y - 1)
        continue
      }
      let bits = 0
      ranks.forEach((r, k) => { if (!isWater(r)) bits |= 1 << k })
      if (bits === 0 || bits === 15 || !windy(bits) || four.some(([u, v], k) => isWater(ranks[k]) && !wet(u, v))) continue
      out.push(bits, 2 * x - 1, 2 * y - 1)
    }
    for (let x = 1; x < w - 1; x++) {
      // (it goes on where rock does, and where a beach's wave comes up to it)
      const foot = u => standsIn(u, y - 1) && wet(u, y), on = u => wet(u, y) && (standsIn(u, y - 1) || (beside !== null && !isWater(rank(u, y - 1))))
      if (foot(x)) out.push(breaks(x, y, (on(x - 1) ? 0 : 1) + (on(x + 1) ? 0 : 2)), 2 * x, 2 * y - 1)
    }
  }
  return out
}
