// The plain ground of the green lands (round 4 of the scenery programme):
// what a look lays on grass and bare earth, by what the cell and its
// neighbours are made of (`look.ground`, scenery/place.js). Nothing here
// replaces a tile or changes a cell: it adds pictures, and where one may walk
// is as it was. The sc_gr_* tiles are drawn by tools/make-ground-tiles.mjs.

import { drift } from '../scenery/place.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const grid = (name, cols, rows, foot) => ({ tiles: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${name}_${c}_${r}`)), foot })
const seq = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`)

const isGrass = g => typeof g === 'string' && g.startsWith('ow_grass')
const isEarth = g => typeof g === 'string' && g.startsWith('ow_dirt')
const isTree = n => typeof n === 'string' && /^ow_(tree|deadtree|greytree)_/.test(n)
const isLow = n => n == null || isTree(n) || /^ow_(bush|shrub|deco|rock|mushroom|stump)/.test(n)

// ---- where grass meets bare earth ------------------------------------------
// A cell is cut in four quarters. What a quarter of an earth cell shows goes
// by its two neighbours on that corner (A: north or south, B: east or west)
// and the one across the corner (D):
//   out   grass at A and at B, and the edge runs on slanted past this
//         quarter (the next quarter along is a ta or tb): the corner is cut
//         off at 45 degrees
//   outr  grass at A and at B otherwise: the corner is rounded
//   sa/sb grass at A (or B) only: a fringe along that side
//   ta/tb the same, but earth lies across the corner: the grass cell at A (or
//         B) then has earth on two sides and gives up its own corner (wedge),
//         so this fringe runs out towards the corner
// and a quarter of a grass cell with earth at A and at B is a `wedge` of
// earth. out, ta/tb and wedge lie on one 45 degree line (the tile tool draws
// them so): a path laid in steps gets a straight slanted edge. Where the
// edge does not run on slanted (the end of a strip of grass, a lone bend)
// the same three are rounded instead: wedger, tar/tbr. Both sides of the
// edge are walked alike, so the art need not agree with the cells.
export const QUARTERS = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] }   // [dx towards B, dy towards A]
export const EDGE_STATES = ['out', 'outr', 'sa', 'sb', 'ta', 'tar', 'tb', 'tbr', 'wedge', 'wedger']
// The state of the quarter (dx, dy) of a cell; k(ox, oy) is what the cell that
// far from it is made of: 'grass', 'earth' or null (anything else).
export function quarterState(k, dx, dy) {
  const me = k(0, 0), A = k(0, dy), B = k(dx, 0)
  if (me === 'earth') {
    const gA = A === 'grass', gB = B === 'grass'
    // (a tip, grass on three sides, is no step of a slant: it is rounded)
    const tip = k(-dx, 0) === 'grass' || k(0, -dy) === 'grass'
    if (gA && gB) return !tip && (k(-dx, dy) === 'earth' || k(dx, -dy) === 'earth') ? 'out' : 'outr'
    // (slanted when the grass cell's wedge is: the two cells asked are the
    // ones its own rule below asks, seen from here)
    if (gA) return k(dx, dy) !== 'earth' ? 'sa' : k(dx, 2 * dy) === 'grass' || k(-dx, 0) === 'grass' ? 'ta' : 'tar'
    if (gB) return k(dx, dy) !== 'earth' ? 'sb' : k(2 * dx, dy) === 'grass' || k(0, -dy) === 'grass' ? 'tb' : 'tbr'
    return null
  }
  if (me !== 'grass' || A !== 'earth' || B !== 'earth') return null
  // slanted when one of the two earth cells is cut off (out) beyond this corner
  return k(dx, -dy) === 'grass' || k(-dx, dy) === 'grass' ? 'wedge' : 'wedger'
}
const kindOf = g => (isEarth(g) ? 'earth' : isGrass(g) ? 'grass' : null)
const QUARTER_LIST = Object.entries(QUARTERS)
const edgePic = (q, state, v) => `gr_${q}_${state}${v}`

// the edge pieces of a cell, as specs laid on the ground
function edges(near, skin, out) {
  const kind = kindOf(skin)
  if (!kind) return out
  // (a road's verge is drawn on the grass it lies on: no earth over it)
  if (kind === 'grass' && near.deco(0, 0)) return out
  const n = near.ground(0, -1), s = near.ground(0, 1), w = near.ground(-1, 0), e = near.ground(1, 0)
  const other = kind === 'earth' ? isGrass : isEarth
  if (!other(n) && !other(s) && !other(w) && !other(e)) return out
  const k = (ox, oy) => kindOf(near.ground(ox, oy))
  QUARTER_LIST.forEach(([q, [dx, dy]], i) => {
    const state = quarterState(k, dx, dy)
    if (state) out.push({ pics: [edgePic(q, state, 0), edgePic(q, state, 1)], under: true, salt: 40 + i })
  })
  return out
}

// ---- what grows -------------------------------------------------------------
// (what is scattered keeps to its own cell: each sprite is small in its tile,
// and the reach given here leaves its drawn pixels inside the cell)
const TUFTS = seq('gr_tuft_', 4), TALL = seq('gr_tall_', 3), SEEDS = seq('gr_seed_', 2), PEBBLES = seq('gr_peb_', 2)
const COLOURS = ['y', 'w', 'p', 'b']
// a flower's colour goes by the land: whole slopes of one, others here and there
export const colourAt = (X, Y, seed) => { const c = drift(X, Y, seed, 3, 14); return COLOURS[c < 0.4 ? 0 : c < 0.5 ? 1 : c < 0.6 ? 2 : 3] }
export const flowersOf = c => [`gr_fl_${c}0`, `gr_fl_${c}0`, `gr_fl_${c}1`]

// May a drift's patch lie round this cell? It spreads half a cell to every
// side, so all of that must be grass with nothing on it that is to stay in
// sight; and not in a wood, which has a floor of its own (data/scenery.js).
function roomForPatch(near) {
  let trees = 0
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!isGrass(near.ground(dx, dy)) || near.deco(dx, dy) || !isLow(near(dx, dy))) return false
    if (isTree(near(dx, dy))) trees++
  }
  return trees < 3
}
// Bare earth swept clean: the pack's earth has square tufts in its corners,
// which the mended edges cut into odd shapes. A plain tile goes over it, and
// stones, trodden specks and a sprig of grass are scattered on that.
const BITS = seq('gr_bit_', 3)
function sweep(skin, out) {
  if (!isEarth(skin)) return
  out.push({ pics: ['gr_earth'], under: 3 })
  out.push({ pics: BITS, chance: 0.3, dx: [-4, 4], dy: [-8, 0], flip: true, under: 2, salt: 6 })
  out.push({ pics: ['gr_sprig'], chance: 0.07, dx: [-4, 4], dy: [-8, 0], flip: true, under: 2, salt: 7 })
}
const SWEPT = ['gr_earth', 'gr_sprig', ...BITS]

// The pack's ground as it is, with its edges mended: nothing else changes.
function mended() {
  return { ground: (near, skin) => edges(near, skin, []), pictures: edgePictures() }
}

// A living meadow: the grass in drifts of lighter and deeper green, the
// flowers gathered by colour into drifts of their own, tufts between.
function meadow() {
  const ground = (near, skin, X, Y, seed) => {
    const out = edges(near, skin, [])
    sweep(skin, out)
    if (!isGrass(skin)) return out
    // the pack's own tuft and flower cells go plain: the meadow sets its own
    if (skin !== 'ow_grass_0') out.push({ pics: ['gr_plain'], under: 3 })
    const tone = drift(X, Y, seed, 1, 10)
    const patch = tone > 0.6 ? 'lite' : tone < 0.4 ? 'deep' : null
    if (patch && roomForPatch(near)) out.push({ pics: [`gr_${patch}_0`, `gr_${patch}_1`], under: 2, dx: [-3, 3], dy: [-3, 3], salt: 1 })
    if (near(0, 0) || near.deco(0, 0)) return out
    const thick = drift(X, Y, seed, 2, 6)
    out.push(thick > 0.58
      ? { pics: flowersOf(colourAt(X, Y, seed)), chance: Math.min(0.75, (thick - 0.58) * 4), n: [1, 2], dx: [-5, 5], dy: [-6, 3], salt: 2 }
      : { pics: flowersOf(COLOURS[(X * 7 + Y * 13) & 3]), chance: 0.012, dx: [-5, 5], dy: [-6, 3], salt: 2 })
    out.push({ pics: TUFTS, chance: patch === 'deep' ? 0.22 : 0.09, dx: [-4, 4], dy: [-7, 3], flip: true, salt: 3 })
    return out
  }
  return { ground, pictures: [...edgePictures(), ...SWEPT, 'gr_plain', ...seq('gr_lite_', 2), ...seq('gr_deep_', 2), ...TUFTS, ...COLOURS.flatMap(c => [`gr_fl_${c}0`, `gr_fl_${c}1`])] }
}

// Rough country: tall grass standing in thickets on rank ground, seed heads
// over it, stones and a lone flower between.
function rough() {
  const ground = (near, skin, X, Y, seed) => {
    const out = edges(near, skin, [])
    sweep(skin, out)
    if (!isGrass(skin)) return out
    if (skin !== 'ow_grass_0') out.push({ pics: ['gr_plain'], under: 3 })
    const rank = drift(X, Y, seed, 4, 8)
    if (rank > 0.52 && roomForPatch(near)) out.push({ pics: seq(rank > 0.6 ? 'gr_lush_' : 'gr_deep_', 2), under: 2, dx: [-3, 3], dy: [-3, 3], salt: 1 })
    if (near(0, 0) || near.deco(0, 0)) return out
    if (rank > 0.57) {
      // a thicket is thick in clumps and thin between them (`knot`: a quicker
      // drift inside the slow one), or it would stand in rows like a crop
      const thick = Math.min(1, (rank - 0.57) * 6), knot = drift(X, Y, seed, 5, 3)
      // (the broad clump fills its cell from side to side: it hardly moves)
      out.push({ pics: TALL.slice(1), chance: thick * (0.1 + 0.8 * knot), n: [1, 2], dx: [-3, 2], dy: [-7, 0], flip: true, salt: 2 })
      out.push({ pics: TALL.slice(0, 1), chance: thick * knot * 0.45, dx: [-1, 0], dy: [-7, 0], flip: true, salt: 8 })
      out.push({ pics: SEEDS, chance: 0.15, dx: [-3, 2], dy: [-5, 0], flip: true, salt: 3 })
      out.push({ pics: TUFTS, chance: 0.25, dx: [-4, 4], dy: [-7, 3], flip: true, salt: 9 })
    } else {
      out.push({ pics: TUFTS, chance: 0.1, dx: [-4, 4], dy: [-7, 3], flip: true, salt: 3 })
      out.push({ pics: PEBBLES, chance: 0.02, dx: [-4, 4], dy: [-7, 0], flip: true, salt: 4 })
      out.push({ pics: [`gr_fl_${colourAt(X, Y, seed)}1`], chance: 0.03, dx: [-5, 5], dy: [-6, 3], salt: 5 })
    }
    return out
  }
  return { ground, pictures: [...edgePictures(), ...SWEPT, 'gr_plain', ...seq('gr_deep_', 2), ...seq('gr_lush_', 2), ...TUFTS, ...TALL, ...SEEDS, ...PEBBLES, ...COLOURS.map(c => `gr_fl_${c}1`)] }
}

const edgePictures = () => Object.keys(QUARTERS).flatMap(q => EDGE_STATES.flatMap(s => [edgePic(q, s, 0), edgePic(q, s, 1)]))

export const GROUND_PICTURES = {
  ...Object.fromEntries(edgePictures().map(p => [p, one(`sc_${p}`)])),
  gr_plain: one('ow_grass_0'),
  gr_earth: one('ow_patch_m'),
  gr_sprig: one('sc_gr_sprig'),
  ...Object.fromEntries(BITS.map(p => [p, one(`sc_${p}`)])),
  ...Object.fromEntries(['lite', 'deep', 'lush'].flatMap(n => [0, 1].map(v => [`gr_${n}_${v}`, grid(`sc_gr_${n}_${v}`, 2, 2, [16, 23])]))),
  ...Object.fromEntries([...TUFTS, ...TALL, ...SEEDS, ...PEBBLES, ...COLOURS.flatMap(c => [`gr_fl_${c}0`, `gr_fl_${c}1`])].map(p => [p, one(`sc_${p}`)])),
}

// The grounds a look may take: { ground, pictures }.
export const GROUNDS = { mended: mended(), meadow: meadow(), rough: rough() }
