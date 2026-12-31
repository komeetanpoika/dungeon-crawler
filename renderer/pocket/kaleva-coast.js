// The strand in the running game, but for what lives and moves on it: which of the pocket's maps have ground of its own to
// paint (render/beds.js), which waves come ashore on them (render/waves.js), and how far he sees there. DOM-free.
import { rankOf } from '../data/strand-beds.js'
import { SIGHT } from '../wilds/desert.js'
import { sortWaves } from '../render/waves.js'

const ENTRANCE = 146                    // rows: the wood he comes in by
// A map's ground for the painter (beds.js `field`); (dx, dy) what a tile is moved by to be the strand's own.
export const fieldOf = (map, dx = 0, dy = 0) => ({ rank: (x, y) => rankOf(map[y]?.[x]), bed: (x, y) => map[y]?.[x]?.bed ?? null, dx, dy })

// What of a map's ground is painted, of the pocket's maps: the strand's, and as much of it as lies on the outside map too,
// both by the strand's own tiles, so that no dot changes at the switch. Null for the others.
export function bedsOn({ outside, regions: { strand } }) {
  const { dx, dy } = strand.topology.offset, here = fieldOf(strand.map), there = fieldOf(outside.map, dx, dy)
  return map => (map === strand.map ? here : map === outside.map ? there : null)
}

// The waves of a map of the pocket (render/waves.js), likewise: the outside has those of the field both maps hold.
export function wavesOn({ outside, regions: { strand } }) {
  const { map, place: { waves }, topology: T } = strand, here = sortWaves(waves), at = T.toOutside(0, 0)
  const there = sortWaves(waves, at.X, at.Y, (X, Y) => { const p = T.toDeep(X, Y); return T.inField(p.x, p.y) && !!outside.map[Y]?.[X] })
  return m => (m === map ? here : m === outside.map ? there : null)
}

// How far he sees in the strand, in tiles: as in any wood on plain ground and on heath in the entrance, and as far as
// in the desert on everything else. From `was` it comes one tile nearer to that every 0.4 s.
const SECONDS_A_TILE = 0.4
export function strandSight(was, cell, y, delta) {
  const to = y < ENTRANCE && (!cell?.bed || cell.bed === 'heath') ? SIGHT.base : SIGHT.desert, by = delta / SECONDS_A_TILE
  return was < to ? Math.min(to, was + by) : Math.max(to, was - by)
}
