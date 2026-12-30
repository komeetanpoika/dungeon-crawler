// The strand's own grounds (the Kalevanlinna map's third region). A finished cell
// may carry a `bed` beside its `skin`: the skin stays the name of one of the game's
// own grounds, so whatever asks what the ground is (footsteps, path finding, the map
// screen) needs to know nothing of it, and the bed says which picture it is painted
// from (render/beds.js). Grass, the trail's earth and pale sand are the game's own
// everywhere and have no bed. Pure; DOM-free.

// Where two grounds meet the later lies over the earlier. Water stops one but for a
// sheet a hand deep.
export const RANKS = ['sea', 'sheet', 'wet', 'dry', 'earth', 'salt', 'grass', 'heath', 'rock']
// those with a picture, in the order they lie on their sheet (assets/kaleva/strand-grounds.png)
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
  sheet: ['ow_sand_flat'], wet: ['ow_sand_flat'], dry: ['ow_sand_0'], salt: ['ow_hardpan_0'],
  heath: ['ow_grass_0', 'ow_grass_1', 'ow_grass_2'], rock: Array.from({ length: 7 }, (_, i) => `ow_mtn_ground_${i}`),
}
// The game's own ground beside a bed at tile (x, y): what its cell has for a skin.
export function plainFor(bed, x, y) {
  if (bed === 'sea') return `ow_water_${(x + y) & 1}`
  const of = PLAIN[bed]
  return of[((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 4) % of.length]
}

// Every colour the ground is painted in, lightest first but for wet sand (its lit
// ripple, itself, a ripple's shade, a line). `sea`: seven depths, from the shore out; the fifth is
// the game's own deep water, as it lies round the city. `ink`: the same where the sea is at its saltiest.
export const COLOURS = {
  sea: ['#b4e8dc', '#8ddcd6', '#6dcbd2', '#57b9ca', '#42a2c0', '#3789ad', '#2c6f95'],
  ink: ['#a9cfd0', '#7fb3c0', '#5a97ad', '#437d98', '#356784', '#2a5270', '#213f5a'],
  foam: ['#f7fcfb', '#d2f1ee'],
  sheet: ['#c2dac6', '#b1d2c2', '#f4fbf4', '#a3c6b0'],
  wet: ['#dcc89d', '#d0b98b', '#bea474', '#a3875c'],
  dry: ['#faeec9', '#f1dfae', '#e2ca92', '#c6a870'],
  earth: ['#fec99c', '#eaa56c', '#cf8254'],
  salt: ['#ffffff', '#eff3f1', '#cfdde2', '#a9bfca', '#e4ecec'],
  grass: ['#8bd87d', '#84c669', '#65a556', '#479f4a'],
  heath: ['#a9b867', '#97a658', '#7f9049', '#66773f'],
  rock: ['#d9cdc8', '#bfb0ae', '#9d8d92', '#74676f', '#4e4350'],
  lichen: ['#e2ad48', '#c98a35'], ling: ['#d79ac0', '#a9608f'], weed: ['#7d7a42', '#55532d'],
  line: ['#3f3444'],   // where rock ends
  sand: ['#e6dabf', '#d9caa9', '#c7b081'], stone: ['#6e7677', '#5f6768'],   // the game's own pale sand and mountain ground
}
