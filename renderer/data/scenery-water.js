// The water (round 6 of the scenery programme): what a look lays on ponds,
// lakes, the sea and their banks. Like the plain ground (data/scenery-ground.js)
// it goes through `look.ground`: pictures laid by what the cell and its
// neighbours are made of. No tile is replaced and no cell changed: what is
// water, and where one may walk, is as it was. (One piece of art is swapped,
// through `look.art`: the pack's rock in the water is drawn on a square of
// the pack's own blue, which shows on deeper water.) The sc_wt_* tiles are
// drawn by tools/make-water-tiles.mjs.

import { drift } from '../scenery/place.js'
import { biomeAt } from '../wilds/layout.js'
import { SHORE_SKINS, CUT_SKINS } from '../wilds/shore-art.js'
import { RIM_TILES } from '../terrain/lib.js'
import { DECK_SHADE } from './scenery-water-decks.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const grid = (name, cols, rows, foot) => ({ tiles: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${name}_${c}_${r}`)), foot })
const seq = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`)
const is = re => n => typeof n === 'string' && re.test(n)

// Open water: the two plain tiles (terrain/lib.js WATER_SKINS). Every other
// wet cell shows a bank or the foot of one.
export const isPlain = g => g === 'ow_water_0' || g === 'ow_water_1'
// water of any kind (terrain/lib.js isWaterSkin)
export const isWet = is(/^ow_(water|pond_|shore_|mud_)/)
// a water cell with a bank drawn in it, by the bank's ground
const isGreenRim = is(/^ow_pond_/), isSandRim = is(/^ow_shore_/), isMudRim = is(/^ow_mud_/)
const isSand = is(/^ow_(sand|bank_sand)/), isGrass = is(/^ow_grass/), isEarth = is(/^ow_dirt/)
const isDeck = is(/^ow_pier_deck_/)
// a deck cell planked from side to side: nothing of the water under it shows
const isWholeDeck = is(/^ow_pier_deck_[hv]_\d+p?$/)
// what stands on or over water and is to stay clear of what grows there
const isBuilt = is(/^ow_(pier_|prop_fillet_|boat)/)
// what a reed may lean over on the cell north of it: nothing, a tree, the low things of a wood (data/scenery.js isSoft)
const isLow = n => n == null || /^ow_(tree|deadtree|greytree|bush|shrub|deco|rock|mushroom|stump|mtn_rock|outcrop)/.test(n)

// How far out a cell of open water lies: the number of rings of cells round
// it, up to 3, that are open water too. 0 is the water next to a bank cell
// (the shallows); 3 is water with none but open water for three cells every
// way. Beyond the map's edge the water is taken to go on.
export function ringsOf(near) {
  for (let r = 1; r <= 3; r++) {
    for (let i = -r; i <= r; i++) {
      for (const [dx, dy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
        const g = near.ground(dx, dy)
        if (g !== null && !isPlain(g)) return r - 1
      }
    }
  }
  return 3
}

// The country a world tile lies in, for what its water is like: read once
// for every block of eight cells (what goes by it is scattered, so the
// blocks do not show), and kept.
const lands = new Map()
export function landAt(X, Y, seed) {
  const bx = X >> 3, by = Y >> 3, key = `${seed}:${bx}:${by}`
  let land = lands.get(key)
  if (land === undefined) {
    if (lands.size > 4096) lands.clear()
    land = biomeAt(seed, bx * 8 + 4, by * 8 + 4)
    lands.set(key, land)
  }
  return land
}

// ---- under a bridge ----------------------------------------------------------
// The sun stands north-west (data/scenery-village.js): a deck throws a thin
// shade on the water along its south side and its east side. The shade is
// read from each deck tile (tools/make-water-tiles.mjs), so it follows a
// slanted edge: `south` on the cell south of it, `east` on the cell east,
// `self` on the water that shows in a deck cell with a corner cut away.
// Laid on the ground, so the planks of a deck that lies there too cover it.
const pic = tile => tile.slice(3)
function deckShade(near, skin, out) {
  const here = near(0, 0)
  if (!isWet(skin) || isWholeDeck(here)) return
  const s = DECK_SHADE.south[near(0, -1)], e = DECK_SHADE.east[near(-1, 0)], q = DECK_SHADE.self[here]
  if (s) out.push({ pics: [pic(s)], under: true, salt: 80 })
  if (e) out.push({ pics: [pic(e)], under: true, salt: 81 })
  if (q) out.push({ pics: [pic(q)], under: true, salt: 79 })
}
const SHADE = [...new Set(Object.values(DECK_SHADE).flatMap(side => Object.values(side)))].map(pic)

// the pack's rocks in the water, cut out of their square of blue
const ROCKS = Object.fromEntries(['gray', 'brown'].flatMap(c => [0, 1, 2].map(i => [`ow_rock_water_${c}_${i}`, `sc_wt_rock_${c}_${i}`])))
const ROCK_PICTURES = Object.values(ROCKS).map(t => t.slice(3))
const rockArt = (near, name) => ROCKS[name]

// ---- deeps: the water has depth ---------------------------------------------
// The pack's blue is the shallows; a cell out is deeper, two cells out deep.
// A round patch on every cell of a tone, half a cell wider than the cell,
// its rim dithered: side by side they run together, and the line where the
// water deepens follows the bank at a distance, rounded.
//   under 4  the deeper tone (on cells one ring out)
//   under 3  the deep tone (two rings out; three rings out a plain tile of
//            it does, since nothing but deep water is near)
const DEPTH = { mid: seq('wt_mid_', 2), deep: seq('wt_deep_', 2), plain: seq('wt_deep_t', 2) }
function depth(rings, out) {
  if (rings === 1) out.push({ pics: DEPTH.mid, under: 4, salt: 82 })
  else if (rings === 2) out.push({ pics: DEPTH.deep, under: 3, salt: 82 })
  else if (rings === 3) out.push({ pics: DEPTH.plain, under: 3, salt: 82 })
}
const GLINTS = seq('wt_glint_', 3), STONES = seq('wt_stone_', 3)
function deepWater(near, skin, X, Y, seed, out) {
  if (!isPlain(skin)) return
  const rings = ringsOf(near)
  depth(rings, out)
  if (near(0, 0)) return
  // stones on the bed show through the shallows; the sun glints on deep water, in drifts
  if (rings === 0) out.push({ pics: STONES, chance: 0.07, dx: [-3, 3], dy: [-7, -1], flip: true, under: true, salt: 83 })
  else if (rings >= 2) out.push({ pics: GLINTS, chance: 0.25 * Math.max(0, drift(X, Y, seed, 21, 7) - 0.45) * 4, dx: [-4, 4], dy: [-10, -2], under: true, salt: 84 })
}
const DEEP_PICTURES = [...ROCK_PICTURES, ...DEPTH.mid, ...DEPTH.deep, ...DEPTH.plain, ...GLINTS, ...STONES]
function deeps() {
  const ground = (near, skin, X, Y, seed) => { const out = []; deckShade(near, skin, out); deepWater(near, skin, X, Y, seed, out); return out }
  return { ground, art: rockArt, pictures: [...SHADE, ...DEEP_PICTURES] }
}

// ---- reedbank: the banks grow -----------------------------------------------
// Which of the four sides of a cell has dry land: [n, s, w, e].
const landSides = near => [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => { const g = near.ground(dx, dy); return g !== null && !isWet(g) })
// nothing grows against a bridge, a pier or a boat: the landing stays clear
function nearBuilt(near) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isBuilt(near(dx, dy))) return true
  return false
}
// how thick the reeds stand here, 0..1: beds along a bank with open bank between
const bedAt = (X, Y, seed) => Math.max(0, Math.min(1, (drift(X, Y, seed, 22, 6) - 0.4) * 8))
const REEDS = seq('wt_reed_', 3), RUSHES = seq('wt_rush_', 2), CATS = seq('wt_cat_', 2)
const PADS = ['wt_lily_0', 'wt_lily_1', 'wt_pad_0', 'wt_pad_1'], BLOOM = ['wt_lily_2'], WEED = seq('wt_weed_', 2)
const SHELLS = seq('wt_shell_', 3), SEDGE = ['gr_tall_1', 'gr_tall_2']
function grownBanks(near, skin, X, Y, seed, out) {
  const here = near(0, 0)
  // a pile under the south edge of a deck, every other cell
  if (isWet(skin) && !isDeck(here) && isDeck(near(0, -1)) && !(X & 1)) out.push({ pics: ['wt_pile'], under: true, salt: 85 })
  if (here || near.deco(0, 0)) return out
  const land = landAt(X, Y, seed), marsh = land === 'marsh', salt = land === 'sea' || land === 'desert'
  const bed = bedAt(X, Y, seed)
  if (!isWet(skin)) {
    // the dry side of the bank: sedge in the grass by a reed bed, flotsam on the sand
    const wet = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => isWet(near.ground(dx, dy)))
    if (!wet || nearBuilt(near)) return out
    if (isGrass(skin) || isEarth(skin)) out.push({ pics: SEDGE, chance: 0.5 * bed, dx: [-3, 2], dy: [-6, 0], flip: true, salt: 86 })
    else if (isSand(skin)) out.push({ pics: SHELLS, chance: 0.1, dx: [-4, 4], dy: [-8, -1], flip: true, under: true, salt: 86 })
    return out
  }
  if (!isPlain(skin)) {
    // a water cell at the foot of a bank of grass or mud: the reeds stand
    // in the water there (none against sand: a beach is bare)
    if (nearBuilt(near)) return out
    const [n, s, w, e] = landSides(near)
    // (and none at the foot of a north bank that something stands on: a reed is no taller than what it would hide)
    if ((!n && !s && !w && !e) || (n && !isLow(near(0, -1)))) return out
    const bank = near.ground(n ? 0 : s ? 0 : w ? -1 : 1, n ? -1 : s ? 1 : 0)
    if (isSandRim(skin) || isSand(bank)) return out
    const dx = w ? [-5, -2] : e ? [2, 5] : [-5, 5], dy = n ? [-9, -7] : s ? [-6, -4] : [-8, -1]
    const thick = bed * (marsh ? 1 : 0.85)
    out.push({ pics: marsh ? [...REEDS, ...RUSHES, ...RUSHES] : [...REEDS, ...REEDS, ...RUSHES], chance: thick, n: [1, 3], dx, dy, flip: true, salt: 87 })
    // cattails rise over the water, never over the land one walks north of it
    if (!n && isLow(near(0, -1))) out.push({ pics: CATS, chance: thick * 0.6, dx, dy, flip: true, salt: 88 })
    if (marsh) out.push({ pics: WEED, chance: Math.min(1, Math.max(0, drift(X, Y, seed, 26, 4) - 0.45) * 6), flip: true, under: 2, salt: 89 })
    return out
  }
  if (salt) return out
  const rings = ringsOf(near)
  if (rings > 1) return out
  // the bed reaches a cell out; pads lie in drifts on still water near a bank
  if (rings === 0 && bed > 0.6 && !nearBuilt(near)) out.push({ pics: RUSHES, chance: 0.4, dx: [-4, 4], dy: [-8, 0], flip: true, salt: 87 })
  const pads = Math.max(0, drift(X, Y, seed, 23, 5) - (marsh ? 0.5 : 0.58)) * 5
  out.push({ pics: PADS, chance: Math.min(0.8, pads), n: [1, 2], dx: [-4, 4], dy: [-8, -1], flip: true, under: true, salt: 90 })
  out.push({ pics: BLOOM, chance: Math.min(0.2, pads * 0.3), dx: [-3, 3], dy: [-6, -2], under: true, salt: 91 })
  if (marsh) out.push({ pics: WEED, chance: Math.min(1, Math.max(0, drift(X, Y, seed, 26, 4) - 0.5) * 6), flip: true, under: 2, salt: 89 })
  return out
}
const GROWN_PICTURES = ['wt_pile', ...REEDS, ...RUSHES, ...CATS, ...PADS, ...BLOOM, ...WEED, ...SHELLS, ...SEDGE]
function reedbank() {
  const ground = (near, skin, X, Y, seed) => { const out = []; deckShade(near, skin, out); return grownBanks(near, skin, X, Y, seed, out) }
  return { ground, pictures: [...SHADE, ...GROWN_PICTURES] }
}

// ---- waterside: the user's pick ---------------------------------------------
// (2026-12-07: "I like reedbank and deeps. The bridge poles are also a nice
// touch".) The water with its depth, and the banks grown: the two laid
// together, the depth under everything, with the shade and the piles of the
// bridges. (The bridges themselves are to be gone through separately.)
function waterside() {
  const ground = (near, skin, X, Y, seed) => { const out = []; deckShade(near, skin, out); deepWater(near, skin, X, Y, seed, out); return grownBanks(near, skin, X, Y, seed, out) }
  return { ground, art: rockArt, pictures: [...SHADE, ...DEEP_PICTURES, ...GROWN_PICTURES] }
}

// ---- swell: the water moves --------------------------------------------------
// Wave marks in loose rows across open water, thicker and with white caps at
// sea; surf breaking along every sand shore (the pack's pale rim drawn as
// foam: a picture of it for each shore tile), and its swash a cell out.
const SAND_RIMS = [...new Set([...RIM_TILES.shore, ...SHORE_SKINS.filter(isSandRim), ...CUT_SKINS.filter(is(/^ow_bank_sand_/))])]
const foamOf = skin => `wt_foam_${skin.slice(3)}`
const WAVES = seq('wt_wave_', 4), CAPS = seq('wt_cap_', 2)
function swell() {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    if (isSandRim(skin) || skin.startsWith('ow_bank_sand_')) out.push({ pics: [foamOf(skin)], under: 3, salt: 92 })
    deckShade(near, skin, out)
    if (!isPlain(skin) || near(0, 0)) return out
    const rings = ringsOf(near), sea = landAt(X, Y, seed) === 'sea'
    if (rings === 0) {
      // the swash: a broken line along a sand shore, a cell out from it
      const n = isSandRim(near.ground(0, -1)), s = isSandRim(near.ground(0, 1)), w = isSandRim(near.ground(-1, 0)), e = isSandRim(near.ground(1, 0))
      if ((n || s) && !w && !e) out.push({ pics: seq('wt_swash_h', 2), chance: 0.7, dy: n ? [-10, -8] : [-6, -4], flip: true, under: true, salt: 93 })
      else if ((w || e) && !n && !s) out.push({ pics: seq('wt_swash_v', 2), chance: 0.7, dx: w ? [-3, -1] : [1, 3], under: true, salt: 93 })
      return out
    }
    // rows: every other line of cells carries most of the marks, and the
    // lines wander with the land
    const row = ((Y + Math.floor(drift(X, Y, seed, 24, 9) * 4)) & 1) === 0
    const wind = 0.5 + drift(X, Y, seed, 25, 12)
    out.push({ pics: WAVES, chance: (row ? 0.5 : 0.1) * wind * (sea ? 1 : 0.6), dx: [-4, 4], dy: [-9, -3], flip: true, under: true, salt: 94 })
    if (sea && rings >= 2) out.push({ pics: CAPS, chance: 0.07 * wind, dx: [-4, 4], dy: [-9, -3], flip: true, under: true, salt: 95 })
    return out
  }
  return { ground, pictures: [...SHADE, ...SAND_RIMS.map(foamOf), ...WAVES, ...CAPS, ...seq('wt_swash_h', 2), ...seq('wt_swash_v', 2)] }
}

const LILIES = { wt_lily_0: one('ow_lily_0'), wt_lily_1: one('ow_lily_1'), wt_lily_2: one('ow_lily_2') }
export const FOAM_TILES = Object.fromEntries(SAND_RIMS.map(skin => [skin, `sc_${foamOf(skin)}`]))
export const WATER_PICTURES = {
  ...LILIES,
  ...Object.fromEntries(REEDS.map((p, i) => [p, one(`ow_deco_reeds_${i}`)])),
  // (cut: where not all the ground under a patch is seen yet, it is drawn on the cells that are)
  ...Object.fromEntries([...DEPTH.mid, ...DEPTH.deep].map(p => [p, { ...grid(`sc_${p}`, 2, 2, [16, 23]), cut: true }])),
  ...Object.fromEntries(CATS.map(p => [p, { tiles: [[`sc_${p}_0_0`], [`sc_${p}_0_1`]], foot: [8, 31] }])),
  ...Object.fromEntries([...DEPTH.plain, ...GLINTS, ...STONES, ...RUSHES, 'wt_pad_0', 'wt_pad_1', ...WEED, ...SHELLS, 'wt_pile', ...SHADE, ...WAVES, ...CAPS,
    ...seq('wt_swash_h', 2), ...seq('wt_swash_v', 2), ...ROCK_PICTURES, ...SAND_RIMS.map(foamOf)].map(p => [p, one(`sc_${p}`)])),
}

// What a look may do with the water: { ground, pictures, art? }.
export const WATERS = { deeps: deeps(), reedbank: reedbank(), swell: swell(), waterside: waterside() }
