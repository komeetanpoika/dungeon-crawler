// The strand's own grounds (the Kalevanlinna map's third region). A finished cell
// may carry a `bed` beside its `skin`: the skin stays the name of one of the game's
// own grounds, so whatever asks what the ground is (footsteps, path finding, the map
// screen) needs to know nothing of it, and the bed says which picture it is painted
// from (render/beds.js). Grass, the trail's earth and pale sand are the game's own
// everywhere and have no bed. Pure; DOM-free.
//
// `sea` is deep and stops him; `shoal` is shallow water, waded through (systems/wade.js).

// Where two grounds meet the later lies over the earlier.
export const RANKS = ['sea', 'shoal', 'wet', 'dry', 'earth', 'salt', 'grass', 'heath', 'rock']
export const isWater = rank => rank === 0 || rank === 1
// those a cell may carry as its bed: the others are the game's own
export const BEDS = RANKS.filter(n => n !== 'earth' && n !== 'grass')
const RANK = Object.fromEntries(RANKS.map((n, i) => [n, i]))

const FAMILIES = [[/^ow_water/, RANK.sea], [/^ow_dirt/, RANK.earth], [/^ow_grass/, RANK.grass], [/^ow_sand/, RANK.dry], [/^ow_(mtn_ground|stone)/, RANK.rock]]
const known = new Map()   // skin -> rank
// 0..8, or -1 for ground that has no place among them (a floor, a wall): nothing is
// painted on it, and what lies beside it ends at its edge
export function rankOf(cell) {
  if (!cell) return -1
  if (cell.bed) return RANK[cell.bed]
  let r = known.get(cell.skin)
  if (r === undefined) known.set(cell.skin, r = FAMILIES.find(([is]) => is.test(cell.skin ?? ''))?.[1] ?? -1)
  return r
}

const PLAIN = {
  shoal: ['ow_sand_flat'], wet: ['ow_sand_flat'], dry: ['ow_sand_0'], salt: ['ow_hardpan_0'],
  heath: ['ow_grass_0', 'ow_grass_1', 'ow_grass_2'], rock: Array.from({ length: 7 }, (_, i) => `ow_mtn_ground_${i}`),
}
// The game's own ground beside a bed at tile (x, y): what its cell has for a skin.
export function plainFor(bed, x, y) {
  if (bed === 'sea') return `ow_water_${(x + y) & 1}`
  const of = PLAIN[bed]
  return of[((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 4) % of.length]
}

// The colours of what moves there and is drawn dot by dot (render/shore.js): foam, and the dark water of the whirl.
export const COLOURS = {
  foam: ['#f7fcfb', '#d2f1ee'],
  ink: ['#a9cfd0', '#7fb3c0', '#5a97ad', '#437d98', '#356784', '#2a5270', '#213f5a'],
}
