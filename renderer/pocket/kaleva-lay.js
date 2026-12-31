// The Kalevanlinna map laid from its rules: which country each region is, one
// region by name, or the whole map or part of it. For the tool that stores the regions
// (tools/pocket/lay-land.mjs), the other tools and the tests: the game reads
// what is stored (land-file.js) and never imports this.
// Pure; DOM-free.
import { REGIONS } from './kaleva.js'
import { kalevaMouth } from './mouth.js'
import { layPlannedDeep } from './planned-deep.js'
import { joinLand, finishKalevaDeep } from './deep-parts.js'
import { layKalevaOutside, finishKalevaOutside } from './kaleva-outside.js'
import { strand } from './kaleva-strand.js'
import { mountain } from './kaleva-mountain.js'
import { marsh } from './kaleva-marsh.js'

export const COUNTRIES = { mountain, marsh, strand }

// One region's land (deep-parts.js), its edges not yet drawn: from its
// country's plan by the Wilds' generator, or by its country's own `lay`. `strip`:
// its entrance as set tiles (strip.js), or null for the plan's own; `monuments`:
// the places kept as pictures (monuments.js), by id; `rocks`, `things`
// `cliffs` and `waves`: the strand's tall rocks (strand-rocks.js), the sheet of what stands
// and lies about there (data/strand-things.js), that of its cliffs' sides and that of its waves. All are files, so whoever lays a region
// hands them in (tools/pocket/lay-land.mjs `given`).
export function layRegion(name, strip = null, monuments = {}, { rocks, things, cliffs, waves } = {}) {
  const T = kalevaMouth(name), country = COUNTRIES[name]
  return country.plan ? layPlannedDeep(T, country, { strip, monuments }) : country.lay(T, { strip, monuments, rocks, things, cliffs, waves })
}

// The whole map: the regions' land first, the outside on it, the outside's land
// taken into each deep, then all of it finished. Hands back the outside and the
// deeps as the game has them, the `lands` they were made of (deep-parts.js), each
// with its builder as it was before its edges were drawn (finishing draws them in
// place): what land-file.js packLand writes down; and `sheets`, the pictures the
// rules paint themselves, by the name of their file.
// `strips`: the set entrances, by region; the others: as above. `names`: only
// these regions, for whoever needs no more: each other's field is plain ground.
export function layKaleva({ strips = {}, monuments = {}, rocks, things, cliffs, waves } = {}, names = REGIONS) {
  const each = f => Object.fromEntries(names.map(name => [name, f(name)]))
  const land = each(name => layRegion(name, strips[name], monuments, { rocks, things, cliffs, waves })), lands = each(name => rawOf(land[name]))
  const o = layKalevaOutside(land)
  for (const name of names) joinLand(land[name], o)
  const outside = finishKalevaOutside(o), deeps = each(name => finishKalevaDeep(land[name], outside))
  const sheets = Object.fromEntries(names.flatMap(name => ['squares', 'spray'].filter(sheet => land[name][sheet]).map(sheet => [`${name}-${sheet}.png`, land[name][sheet].picture()])))
  return { lands, outside, deeps, sheets }
}
const rows = grid => grid.map(row => row.slice())
const rawOf = ({ b, squares, spray, dress, ...land }) => ({ ...land, b: { palette: b.palette.slice(), ground: rows(b.ground), prop: rows(b.prop), walkG: rows(b.walkG), ...(b.kinds && { kinds: rows(b.kinds) }) } })
