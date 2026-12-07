// The dungeon kits: which tile a dressed dungeon (dungeon/dress.js) draws
// for each piece of a wall, each floor, and what hangs and lies about.
//
//   top(mask)          a wall top; mask as in dress.js (the 47 that can be)
//   face(ends, r, depth)  a face with wall behind it; ends: m | l | r | lr
//   faceCap(ends)      a face under its own rim (a wall one cell thick)
//   floors(depth)      [[tile, weight], ...] for the depth, or null to leave
//                      the floor as the generator and the ruleset made it
//   keepSkins          a floor the ruleset has skinned stays (the catacombs' moss)
//   shade              the shadow under a face (a floor cell's deco)
//   pillar             what stands on a column's cell (over a floor)
//   hung(depth, r)     what hangs on a face, or null
//   litter(depth, where, r)  what lies on a floor cell, or null
//   fill, bg           the colour of the mass (a wall top's own), and of what was never
//                      seen under the usual fog (0.65): as dark as a wall top out of
//                      sight, so unknown ground reads as solid rock. A depth with a
//                      deeper fog darkens it to match: bgOf(kit, fogAlpha)
//
// Three were made for the user to pick from (round 3 of the scenery
// overhaul); they liked all three, one to a kind of level: DEPTH_KITS. A look
// (data/scenery.js) may name one kit for every depth as `dungeon`, or 'none'
// for the dungeons as they were drawn before.
import { canon } from '../dungeon/dress.js'
import { LEVEL_CONFIG } from './levels.js'
import { THING_TILES } from '../render/dungeon-things.js'

const seq = (stem, n) => Array.from({ length: n }, (_, i) => `${stem}${i}`)
const MASKS = [...new Set(Array.from({ length: 256 }, (_, m) => canon(m)))]

// where the depths are: 1-2 the catacombs, 3 the sand, 4 the deep, 0 and 5 the lairs
const land = depth => (depth === 3 ? 'sand' : depth === 4 ? 'deep' : depth === 1 || depth === 2 ? 'catacombs' : 'lair')

// ---- the keep: the Tiny Dungeon pack's walls as they were drawn --------------
const KEEP_FLOORS = {
  catacombs: [['dg_floor_earth_0', 12], ['dg_floor_earth_1', 3], ['dg_floor_earth_3', 2], ['dg_floor_earth_2', 0.3]],
  sand: [['tile_0048', 12], ['tile_0049', 3], ['tile_0042', 0.6]],
  deep: [['dg_floor_slate_0', 12], ['dg_floor_slate_1', 3], ['dg_floor_slate_3', 2], ['dg_floor_slate_2', 0.3]],
  lair: [['dg_floor_ash_0', 12], ['dg_floor_ash_1', 3], ['dg_floor_ash_3', 2], ['dg_floor_ash_2', 0.3]],
}
const keep = {
  name: 'keep',
  fill: '#5e3038',
  bg: '#211114',
  top: m => `dg_keep_t_${m}`,
  // (in a run: now and then darker brick, a banner in the lairs, a grate where it is wet)
  face: (ends, r, depth) => (ends === 'l' ? 'tile_0057' : ends === 'r' ? 'tile_0059' : ends === 'lr' ? 'tile_0058'
    : r < 0.06 ? 'tile_0014' : r < 0.1 && land(depth) === 'lair' ? 'tile_0029' : r < 0.1 && land(depth) === 'deep' ? 'tile_0028' : 'tile_0040'),
  faceCap: ends => `dg_keep_fc_${ends}`,
  floors: depth => KEEP_FLOORS[land(depth)],
  shade: 'dg_shade_n',
  pillar: 'dg_keep_pillar',
  hung: (depth, r) => (r < 0.06 ? 'in_torch' : null),
  litter: (depth, at, r) => (!at.byWall ? (r < 0.004 ? 'in_rubble' : null)
    : at.cornerNW && r < 0.25 ? 'in_web_tl' : at.cornerNE && r < 0.25 ? 'in_web_tr'
    : r < 0.02 ? 'in_bones' : r < 0.03 ? 'in_skull' : r < 0.045 ? 'in_rubble' : null),
  tiles: [...MASKS.map(m => `dg_keep_t_${m}`), ...['m', 'l', 'r', 'lr'].map(e => `dg_keep_fc_${e}`), 'tile_0040', 'tile_0014', 'tile_0028', 'tile_0029', 'tile_0057', 'tile_0058', 'tile_0059',
    ...Object.values(KEEP_FLOORS).flat().map(f => f[0]), 'dg_shade_n', 'dg_keep_pillar', 'in_torch', 'in_web_tl', 'in_web_tr', 'in_bones', 'in_skull', 'in_rubble'],
}

// ---- the crypt: the house kit's dressed stone (the church crypt's hand) -------
// (its tops are named by which sides ARE wall: 1 N, 2 E, 4 S, 8 W)
const CRYPT_FLOORS = {
  catacombs: [['in_floor_greyflags', 10], ['in_floor_greyflags_worn', 3]],
  sand: [['in_floor_cream', 10], ['in_floor_cream_worn', 3]],
  deep: [['in_floor_flags', 10], ['in_floor_flags_worn', 3]],
  lair: [['in_floor_earth', 10], ['in_floor_earth_worn', 3]],
}
const crypt = {
  name: 'crypt',
  fill: '#424250',
  bg: '#17171c',
  top: m => `in_wall_grey_${~m & 15}`,
  face: ends => `in_facel_grey_${ends}`,
  faceCap: ends => `in_facel_grey_${ends}`,
  floors: depth => CRYPT_FLOORS[land(depth)],
  shade: 'dg_shade_n',
  pillar: 'in_column',
  hung: (depth, r) => (r < 0.07 ? 'in_torch' : r < 0.1 ? 'in_web_wall' : r < 0.115 ? 'in_crack' : null),
  litter: (depth, at, r) => (!at.byWall ? (r < 0.004 ? 'in_bones' : null)
    : at.cornerNW && r < 0.3 ? 'in_web_tl' : at.cornerNE && r < 0.3 ? 'in_web_tr'
    : r < 0.03 ? 'in_bones' : r < 0.05 ? 'in_skull' : r < 0.06 ? 'in_rubble' : r < 0.075 ? 'in_candle' : null),
  tiles: [...seq('in_wall_grey_', 16), ...['m', 'l', 'r', 'lr'].map(e => `in_facel_grey_${e}`), ...Object.values(CRYPT_FLOORS).flat().map(f => f[0]),
    'dg_shade_n', 'in_column', 'in_torch', 'in_web_wall', 'in_crack', 'in_web_tl', 'in_web_tr', 'in_bones', 'in_skull', 'in_rubble', 'in_candle'],
}

// ---- the cavern: rock nobody built -------------------------------------------
const CAVE_FLOORS = [['dg_cave_floor_0', 10], ['dg_cave_floor_1', 5], ['dg_cave_floor_2', 6], ['dg_cave_floor_3', 1.5]]
const cavern = {
  name: 'cavern',
  fill: '#2f2a3a',
  bg: '#100f14',
  top: m => `dg_cave_t_${m}`,
  face: (ends, r) => (ends === 'm' ? `dg_cave_f_m_${Math.floor(r * 3)}` : `dg_cave_f_${ends}`),
  faceCap: ends => `dg_cave_fc_${ends}`,
  floors: depth => (land(depth) === 'sand' ? KEEP_FLOORS.sand : CAVE_FLOORS),
  shade: 'dg_shade_n',
  pillar: 'dg_cave_pillar',
  hung: (depth, r) => (r < 0.08 ? `dg_cave_crystal_${r < 0.04 ? 0 : 1}` : null),
  litter: (depth, at, r) => (!at.byWall ? (r < 0.008 ? 'in_rubble' : null)
    : r < 0.05 ? 'in_rubble' : r < 0.07 ? 'in_bones' : r < 0.1 ? `dg_cave_crystal_${r < 0.085 ? 0 : 1}` : null),
  tiles: [...MASKS.map(m => `dg_cave_t_${m}`), ...seq('dg_cave_f_m_', 3), 'dg_cave_f_l', 'dg_cave_f_r', 'dg_cave_f_lr', ...['m', 'l', 'r', 'lr'].map(e => `dg_cave_fc_${e}`),
    ...seq('dg_cave_floor_', 4), ...KEEP_FLOORS.sand.map(f => f[0]), 'dg_shade_n', 'dg_cave_pillar', 'dg_cave_crystal_0', 'dg_cave_crystal_1', 'in_rubble', 'in_bones'],
}

export const KITS = { keep, crypt, cavern }
// The way down: the keep's cellars, the crypt under them, halls the sand got
// into, the drowned crypt, and under everything the cave the dragon lies in.
// A depth's kit is its kind's (data/levels.js LEVEL_CONFIG `kind`).
const hex2 = v => Math.round(v).toString(16).padStart(2, '0')
export const bgOf = (kit, fogAlpha = 0.65) => (kit?.fill ? `#${[1, 3, 5].map(i => hex2(parseInt(kit.fill.slice(i, i + 2), 16) * (1 - fogAlpha))).join('')}` : kit?.bg ?? null)
export const kindOf = depth => LEVEL_CONFIG.find(c => c.depth === depth)?.kind ?? null
export const kitFor = (depth, forced = undefined) => (forced === 'none' ? null : KITS[forced ?? kindOf(depth)] ?? null)
// (with the tiles of what the kinds of dungeon hold: render/dungeon-things.js)
export const kitTiles = () => [...new Set([...Object.values(KITS).flatMap(k => k.tiles), ...THING_TILES])]
