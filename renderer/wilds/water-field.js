// Where the Wilds' water lies, before anything is laid on the land. One table
// of thresholds serves terrain.js (which blends the deal's own noise into a
// piece's inside) and worldWet, the water of the world tile itself: what every
// piece's frame is, whatever it was dealt. An edge decides its gate from
// worldWet alone (gates.js), so the two pieces sharing it always agree.
// Pure and DOM-free.
import { biomeAt } from './layout.js'
import { inBay } from './city/geometry.js'
import { noise2 } from './rand.js'

// Each wet country: which field it reads ('w' the water field, 'm' the mud
// field) and the level above which a tile is water. A country not listed
// (desert, mountain) is never water by its field.
export const WATER_RULE = Object.freeze({ sea: ['w', 0.47], forest: ['w', 0.75], autumn: ['w', 0.76], marsh: ['m', 0.63] })
// the fields: terrain.js's salts and scales
export const WATER_FIELD = Object.freeze({ salt: 11, freq: 1 / 22, octaves: 3 })
export const MUD_FIELD = Object.freeze({ salt: 13, freq: 1 / 14, octaves: 2 })

// Whether a tile of this country is water, given its water and mud fields.
export function wetBy(biome, fw, fm) {
  const rule = WATER_RULE[biome]
  return !!rule && (rule[0] === 'w' ? fw : fm) > rule[1]
}

// Whether world tile (X, Y) is water as the world lays it (the bay off
// Kalevanlinna included). `country`, a biomeSampler covering the tile, saves
// looking the country up afresh.
export function worldWet(seed, X, Y, country = null) {
  if (inBay(X, Y)) return true
  const rule = WATER_RULE[country ? country(X, Y) : biomeAt(seed, X, Y)]
  if (!rule) return false
  const f = rule[0] === 'w' ? WATER_FIELD : MUD_FIELD
  return noise2(seed + f.salt, X, Y, f) > rule[1]
}
