// The strand in the running game, but for what lives and moves on it: which of the pocket's maps have ground of its own to
// paint (render/beds.js), which waves come ashore on them (render/waves.js), and how far he sees there. DOM-free.
import { rankOf } from '../data/strand-beds.js'
import { SIGHT } from '../wilds/desert.js'
import { sortWaves } from '../render/waves.js'
import { BODIES } from './kaleva.js'

const ENTRANCE = 146                    // rows: the wood he comes in by
const BOTH = 82 + BODIES.strand.share   // rows: as much of it as the outside map holds too
// A map's ground for the painter (beds.js `field`); (dx, dy) what a tile is moved by to be the strand's own.
export const fieldOf = (map, dx = 0, dy = 0) => ({ rank: (x, y) => rankOf(map[y]?.[x]), bed: (x, y) => map[y]?.[x]?.bed ?? null, dx, dy })

// What of a map's ground is painted, of the pocket's maps: the strand's, and as much of it as lies on the outside map too,
// both by the strand's own tiles, so that no dot changes at the switch. Null for the others.
export function bedsOn({ outside, regions: { strand } }) {
  const { dx, dy } = strand.topology.offset, here = fieldOf(strand.map), there = fieldOf(outside.map, dx, dy)
  return map => (map === strand.map ? here : map === outside.map ? there : null)
}

// The waves of a map of the pocket (render/waves.js), likewise: the outside has those of the land both maps hold, and past it
// those that come ashore on the rest of its lagoon (`outer`, by the strand's own tiles too, so that all beat as one sea).
export function wavesOn({ outside, regions: { strand } }) {
  const { map, place: { waves, outer = [] }, topology: T } = strand, here = sortWaves(waves), at = T.toOutside(0, 0)
  const shared = [], far = T.toDeep(0, T.zoneBox.Y1).y * 2
  for (let i = 0; i < waves.length; i += 3) if (waves[i + 2] < far) shared.push(waves[i], waves[i + 1], waves[i + 2])
  const there = sortWaves([...shared, ...outer], at.X, at.Y, (X, Y) => !!outside.map[Y]?.[X])
  return m => (m === map ? here : m === outside.map ? there : null)
}

// How far he sees in the strand, in tiles: as anywhere where the outside map lies too, as in any wood on plain ground and on
// heath in the rest of the entrance, and as far as in the desert on everything else. From `was` it comes one tile nearer to that every 0.4 s.
const SECONDS_A_TILE = 0.4
export function strandSight(was, cell, y, delta) {
  const to = y < BOTH || (y < ENTRANCE && (!cell?.bed || cell.bed === 'heath')) ? SIGHT.base : SIGHT.desert, by = delta / SECONDS_A_TILE
  return was < to ? Math.min(to, was + by) : Math.max(to, was - by)
}
