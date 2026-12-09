// The desert (round 8 of the scenery programme): what a look draws on sand,
// hardpan and the desert's trails, and in place of its cacti, palms, rocks
// and dry scrub. Like the rounds before it nothing here changes a cell: what
// blocks, what is walked and what is seen over is as it was, and no tile name
// on a cell changes. What stands is drawn through `recipes`
// (pictures in place of a cell's own tile, scenery/place.js), what lies on
// the ground through `ground`. The sc_ds_* tiles are drawn by
// tools/make-desert-pictures.mjs.
//
// Two looks were the halves of the user's pick, each on top of the game's
// (data/scenery.js withDesert), and stay for the gallery:
//   giants    what stands grows up: saguaros two and three cells tall, organ
//             pipes, palms with a whole crown, boulders, each on its shade
//   windworn  the ground: a trodden trail with a mended edge, hardpan in
//             pale baked clay, drifts, gravel and ripples on the sand
// and the pick itself, the game's look: `drylands`, the giants on the
// windworn's ground. (Where the tall things stand is the generator's: since
// GEN 16 on the banks of the dry washes and by water, wilds/terrain.js. A
// third look shown, `thornland`, was not picked and is gone.)

import { drift } from '../scenery/place.js'
import { quarterState, QUARTERS, EDGE_STATES } from './scenery-ground.js'
import { HARDPAN_SKINS, HARDPAN_EDGES, washAt, WASH } from '../wilds/desert-art.js'
import { VERGE_SKINS } from '../wilds/road-art.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const pair = (top, trunk) => ({ tiles: [[top], [trunk]], foot: [8, 31] })
const grid = (name, cols, rows, foot) => ({ tiles: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${name}_${c}_${r}`)), foot })
const seq = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`)
const is = re => n => typeof n === 'string' && re.test(n)

// ---- what the desert is made of ---------------------------------------------------
export const isTrail = is(/^ow_path_sand/)
export const isHardpan = is(/^ow_hardpan/)
// loose sand a trail's edge is mended against: rippled sand and a dune's lit and shaded slopes
// (not a slip face, which is darker, nor the sand's frayed edge against grass)
export const isLooseSand = is(/^ow_sand_(ripple|shade)_/)
const isRipple = is(/^ow_sand_ripple_/)
// a way or water: nothing large may lie over it (data/scenery.js isKeptClear)
const isKeptClear = is(/^ow_(dirt|path|road|pave|city_pave|cobble|patch|water|pond|bank|shore|pier|mud)/)
// what a tall thing may rise over, and a wide one reach beside: nothing, a tree, the low things of the land
const isLow = n => n == null || /^ow_(tree|deadtree|greytree|bush|shrub|deco|rock|mushroom|stump|mtn_rock|outcrop|landmark_palm)/.test(n)
// rock that stands as a mass and throws a shade like a wall: an outcrop, the great landmarks
const isRockMass = is(/^ow_(outcrop_|landmark_(pillar|arch|bones)_)/)
// the desert's own standing things, where a look leaves them as tiles: a round shade under each
const castsShade = is(/^ow_(cactus|rock_brown|shrub|deadtree|landmark_(spire|cairn)$|tree_palm_small|tree_palm$|landmark_palm$)/)

// ---- shade ----------------------------------------------------------------------------
// The sun stands north-west (data/scenery-village.js): rock throws its shade
// south and east, in the village's own pictures.
function rockShade(near, out) {
  const here = near(0, 0)
  if (isRockMass(here)) return
  const n = near(0, -1), w = near(-1, 0), nw = near(-1, -1)
  if (isRockMass(n)) out.push({ pics: [isRockMass(nw) ? 'vl_sh_s' : 'vl_sh_sl'], under: true, salt: 110 })
  if (isRockMass(w)) out.push({ pics: [isRockMass(nw) ? 'vl_sh_e' : 'vl_sh_et'], under: true, salt: 111 })
  else if (isRockMass(nw) && !isRockMass(n)) out.push({ pics: ['vl_sh_c'], under: true, salt: 111 })
}
const ROCK_SHADE = ['vl_sh_s', 'vl_sh_sl', 'vl_sh_e', 'vl_sh_et', 'vl_sh_c']
// under a thing left as its tile
function tileShade(near, out) {
  if (castsShade(near(0, 0))) out.push({ pics: ['ds_sh_0'], under: true, salt: 112 })
}
// under a picture: `low` for a thing of one cell, `wide` for one two cells wide, `tall` the long shade of a tall one
const SH = { low: { pics: ['ds_sh_0'], under: true, salt: 20 }, wide: { pics: ['ds_sh_1'], under: true, dy: [-1, -1], salt: 20 }, tall: { pics: ['ds_sh_2'], under: true, dy: [-1, -1], salt: 20 } }
const SHADES = ['ds_sh_0', 'ds_sh_1', 'ds_sh_2']

// ---- room ------------------------------------------------------------------------------
// May a picture rise over the cell `up` cells north of its own? Only over
// nothing or a low thing, and never over a way or water.
const free = (near, up) => isLow(near(0, -up)) && !isKeptClear(near.ground(0, -up))
// May a picture two cells wide and `rows` cells tall stand here? The cells
// beside it, as far up as it reaches, hold nothing that is to stay in sight
// and are no way.
function room(near, rows) {
  for (let dy = 0; dy > -rows; dy--) for (const dx of [-1, 0, 1]) {
    if ((dx || dy) && (!isLow(near(dx, dy)) || isKeptClear(near.ground(dx, dy)))) return false
  }
  return !isKeptClear(near.ground(0, 0))
}
// how far a thing of one cell may lean to a side: hardly at all towards what is to stay in sight
const lean = (near, dx, most) => (isLow(near(dx, 0)) && isLow(near(dx, -1)) && !isKeptClear(near.ground(dx, 0)) ? most : 1)
const side = (near, most) => [-lean(near, -1, most), lean(near, 1, most)]

// ---- giants: what stands grows up --------------------------------------------------------
const SAG = seq('ds_sag_', 3), SAGX = seq('ds_sagx_', 2), SAGS = seq('ds_sags_', 2)
const PIPE = seq('ds_pipe_', 2), PIPES = seq('ds_pipes_', 2), BAR = seq('ds_bar_', 3)
const PEAR = seq('ds_pear_', 2), PEARX = seq('ds_pearx_', 2)
const PALM = seq('ds_palm_', 2), PALMS = seq('ds_palms_', 2)
const ROCK = seq('ds_rock_', 3), BOULDER = seq('ds_boulder_', 2)
const BUSH = seq('ds_bush_', 3)

// The palms, in every look that redraws them: a palm with a whole crown
// where there is room for it, and the pack's own where there is not.
function palms(recipes, { grove = false } = {}) {
  const tall = near => (free(near, 2) && room(near, 3)
    ? [SH.tall, { pics: PALM, n: [1, 1], dx: [-2, 2], dy: [-2, 0], flip: true, salt: 3 }, ...(grove ? [{ pics: PALMS, chance: 0.5, dx: [-7, 7], dy: [-1, 0], flip: true, salt: 4 }] : [])]
    : null)
  recipes.ow_tree_palm = tall
  recipes.ow_tree_palm_top = { partOf: 'ow_tree_palm' }
  recipes.ow_landmark_palm = tall
  recipes.ow_landmark_palm_top = { partOf: 'ow_landmark_palm' }
  recipes.ow_tree_palm_small = near => (free(near, 1) && room(near, 2)
    ? [SH.wide, { pics: PALMS, n: grove ? [1, 2] : [1, 1], dx: grove ? [-5, 5] : [-2, 2], dy: [-2, 0], flip: true, salt: 3 }]
    : null)
}
const PALM_PICTURES = [...PALM, ...PALMS]

function giants() {
  const recipes = {}
  // a saguaro: three cells tall now and then where it has the room, two where
  // the cell north is free, and one where it is not
  recipes.ow_cactus = near => {
    if (!free(near, 1)) return [SH.low, { pics: SAGS, n: [1, 2], dx: side(near, 4), dy: [-3, 0], flip: true, salt: 3 }]
    return [SH.tall,
      ...(free(near, 2) && room(near, 3) ? [{ pics: SAGX, chance: 0.3, dx: [-2, 2], dy: [-2, 0], flip: true, salt: 2 }] : []),
      { pics: SAG, n: [1, 1], dx: side(near, 3), dy: [-2, 0], flip: true, salt: 3 },
      { pics: SAGS, chance: 0.35, dx: side(near, 6), dy: [-1, 0], flip: true, salt: 4 }]
  }
  recipes.ow_cactus_column = near => (free(near, 1)
    ? [SH.tall, { pics: PIPE, n: [1, 1], dx: side(near, 3), dy: [-2, 0], flip: true, salt: 3 }]
    : [SH.low, { pics: PIPES, n: [1, 1], dx: side(near, 3), dy: [-2, 0], flip: true, salt: 3 }])
  recipes.ow_cactus_barrel = near => [SH.low, { pics: BAR, n: [1, 2], dx: side(near, 4), dy: [-3, 0], flip: true, salt: 3 }]
  recipes.ow_cactus_pear = near => [room(near, 2) && free(near, 1) ? SH.wide : SH.low,
    ...(room(near, 2) && free(near, 1) ? [{ pics: PEARX, chance: 0.4, dx: [-2, 2], dy: [-1, 0], flip: true, salt: 2 }] : []),
    { pics: PEAR, n: [1, 2], dx: side(near, 4), dy: [-2, 0], flip: true, salt: 3 }]
  for (const i of [0, 1, 2]) {
    recipes[`ow_rock_brown_${i}`] = near => [room(near, 2) && free(near, 1) ? SH.wide : SH.low,
      ...(room(near, 2) && free(near, 1) ? [{ pics: BOULDER, chance: 0.3, dx: [-2, 2], dy: [-1, 0], flip: true, salt: 2 }] : []),
      { pics: ROCK, n: [1, 2], dx: side(near, 4), dy: [-2, 0], flip: true, salt: 3 }]
    recipes[`ow_shrub_dry_${i}`] = near => [SH.low, { pics: [`ds_bush_${i}`, ...BUSH], n: [1, 2], dx: side(near, 4), dy: [-2, 0], flip: true, salt: 3 }]
  }
  palms(recipes)
  const ground = near => { const out = []; rockShade(near, out); return out }
  return { recipes, ground, pictures: [...SHADES, ...ROCK_SHADE, ...SAG, ...SAGX, ...SAGS, ...PIPE, ...PIPES, ...BAR, ...PEAR, ...PEARX, ...ROCK, ...BOULDER, ...BUSH, ...PALM_PICTURES] }
}

// ---- windworn: the ground ----------------------------------------------------------------
// Where a trail meets other ground: the rule of the green lands' earth and
// grass (data/scenery-ground.js quarterState), the trail in the earth's part,
// so a trail laid in steps runs slanted. Twice over, for what lies beside it:
//   sand   loose sand of every kind, a dune's slope and the hardpan (whose
//          edge tile has frayed to sand on the trail's side): the trail
//          gives up its corners to sand (ds_tr_*), the sand takes a wedge of
//          trail
//   grass  an oasis's or a well's green, the grass at the desert's edge: the
//          trail gives up its corners to grass (the meadow's own pieces,
//          gr_*), the grass takes a wedge of trail
// A path of earth (ow_dirt, the green lands' orange) with sand beside it is
// trodden pale as a trail is and mended as one; where it runs on between
// grass the pale thins out over the next cell of earth (ds_fade_*).
const isSandy = is(/^ow_(sand_|dune_|hardpan)/)
const isGrassy = is(/^ow_grass/)
const isEarth = is(/^ow_dirt/)
const STEP4 = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
const sandBeside = (near, ox, oy) => STEP4.some(([dx, dy]) => isSandy(near.ground(ox + dx, oy + dy)))
// is the cell that far away trodden pale: a trail, or earth with sand beside it
const paleAt = (near, ox, oy) => { const g = near.ground(ox, oy); return isTrail(g) || (isEarth(g) && sandBeside(near, ox, oy)) }
const isVerge = is(/^ow_deco_road_/)
const QUARTER_LIST = Object.entries(QUARTERS)
const edgePic = (q, state, v) => `ds_tr_${q}_${state}${v}`
const grassPic = (q, state, v) => `gr_${q}_${state}${v}`
const edgePictures = () => Object.keys(QUARTERS).flatMap(q => EDGE_STATES.flatMap(s => [edgePic(q, s, 0), edgePic(q, s, 1)]))
const FADES = Object.fromEntries(STEP4.map(([, , side]) => [side, `ds_fade_${side}`]))
// (`pale`: whether this cell is; `own`: an earth cell, whose corners the meadow gives up to grass itself)
function trailEdges(near, skin, pale, own, out) {
  const sandy = !pale && isSandy(skin), grassy = !pale && isGrassy(skin)
  if (!pale && !sandy && !grassy) return
  // (a road's verge is drawn on the ground it lies on: no trail over it)
  if (!pale && isVerge(near.deco(0, 0))) return
  const other = pale ? g => isSandy(g) || isGrassy(g) : null
  if (pale ? !STEP4.some(([dx, dy]) => other(near.ground(dx, dy))) : !STEP4.some(([dx, dy]) => paleAt(near, dx, dy))) return
  const kSand = (ox, oy) => (paleAt(near, ox, oy) ? 'earth' : isSandy(near.ground(ox, oy)) ? 'grass' : null)
  const kGrass = (ox, oy) => (paleAt(near, ox, oy) ? 'earth' : isGrassy(near.ground(ox, oy)) ? 'grass' : null)
  QUARTER_LIST.forEach(([q, [dx, dy]], i) => {
    if (pale || sandy) {
      const state = quarterState(kSand, dx, dy)
      if (state) out.push({ pics: [edgePic(q, state, 0), edgePic(q, state, 1)], under: true, salt: 120 + i })
    }
    if ((pale && !own) || grassy) {
      const state = quarterState(kGrass, dx, dy)
      // (a wedge of trail lies over the wedge of earth the meadow may have laid in the same corner)
      if (state) out.push(pale ? { pics: [grassPic(q, state, 0), grassPic(q, state, 1)], under: true, salt: 130 + i } : { pics: [edgePic(q, state, 0), edgePic(q, state, 1)], under: 0.5, salt: 130 + i })
    }
  })
}
const TRAILS = seq('ds_trail_', 2)
const VERGES = Object.fromEntries(VERGE_SKINS.filter(is(/^ow_deco_road_sand_/)).map(n => [n, `ds_rv_${n.slice('ow_deco_road_sand_'.length)}`]))
const clayOf = skin => `ds_hp_${skin.slice('ow_hardpan_'.length)}`
const CLAYS = [...HARDPAN_SKINS, ...HARDPAN_EDGES].map(clayOf)
const PALE = seq('ds_pale_', 2), WARM = seq('ds_warm_', 2), GRAVEL = seq('ds_grav_', 4), RIPPLES = seq('ds_rip_', 3), TUFTS = seq('ds_tuft_', 3)
// May a drift's patch lie round this cell? It spreads half a cell to every
// side: all of that must be rippled sand (a dune's shaded slope has tones of
// its own) with nothing on it but the low things of the land.
function roomForPatch(near) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!isRipple(near.ground(dx, dy)) || near.deco(dx, dy) || !isLow(near(dx, dy))) return false
  }
  return true
}
// the trail trodden and its edge mended, the hardpan baked pale
function wornWays(near, skin, out) {
  if (isTrail(skin)) {
    // (a road's verge lying on the trail is laid again over the trodden ground)
    const deco = near.deco(0, 0)
    if (!deco || VERGES[deco]) out.push({ pics: TRAILS, under: 4, salt: 100 })
    if (VERGES[deco]) out.push({ pics: [VERGES[deco]], under: 3, salt: 107 })
    trailEdges(near, skin, true, false, out)
    return true
  }
  if (isEarth(skin)) {
    // earth with sand beside it is trodden pale (over the meadow's earth, under its edge against grass);
    // earth beside that takes the pale thinning out
    if (sandBeside(near, 0, 0)) { out.push({ pics: TRAILS, under: 2.5, salt: 100 }); trailEdges(near, skin, true, true, out) }
    else for (const [dx, dy, side] of STEP4) if (paleAt(near, dx, dy)) out.push({ pics: [FADES[side]], under: 2.5, salt: 140 })
    return true
  }
  if (isHardpan(skin)) {
    out.push({ pics: [clayOf(skin)], under: 4, salt: 101 })
    // (a road's verge lying on the clay is laid again over it, as on a trail)
    const deco = near.deco(0, 0)
    if (VERGES[deco]) out.push({ pics: [VERGES[deco]], under: 3, salt: 107 })
  }
  trailEdges(near, skin, false, false, out)
  return isHardpan(skin)
}
// (`dressed`: the recipes of the look this ground lies under, whose pictures bring their own shade)
function windworn(dressed = {}) {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    rockShade(near, out)
    const here = near(0, 0)
    const recipe = here ? dressed[here] : null
    if (!(typeof recipe === 'function' ? recipe(near) : recipe)) tileShade(near, out)
    if (wornWays(near, skin, out)) {
      // a flat of clay is bare; the bed of a dry wash (wilds/desert-art.js washAt) is strewn with what the water left
      if (isHardpan(skin) && !here) {
        const bed = washAt(seed, X, Y) < WASH.bed
        out.push({ pics: GRAVEL, chance: bed ? 0.4 : 0.05, dx: [-3, 3], dy: [-2, 0], flip: true, under: true, salt: 102 })
        if (bed) out.push({ pics: GRAVEL, chance: 0.2, dx: [-5, 5], dy: [-6, -3], flip: true, under: true, salt: 108 })
      }
      return out
    }
    if (!isRipple(skin)) return out
    // drifts of paler and of warmer sand
    const tone = drift(X, Y, seed, 31, 9)
    const patch = tone > 0.6 ? PALE : tone < 0.38 ? WARM : null
    if (patch && roomForPatch(near)) out.push({ pics: patch, under: 2, dx: [-3, 3], dy: [-3, 3], salt: 103 })
    if (near(0, 0) || near.deco(0, 0)) return out
    // gravel gathers where the wind has taken the sand; ripples run where it lays it down
    const stony = drift(X, Y, seed, 32, 7), laid = drift(X, Y, seed, 33, 11)
    out.push({ pics: GRAVEL, chance: Math.min(0.45, Math.max(0, stony - 0.6) * 4), dx: [-3, 3], dy: [-2, 0], flip: true, under: true, salt: 104 })
    out.push({ pics: RIPPLES, chance: Math.min(0.6, Math.max(0, laid - 0.5) * 4), dx: [-2, 2], dy: [-2, 0], under: true, salt: 105 })
    out.push({ pics: TUFTS, chance: Math.min(0.3, Math.max(0, drift(X, Y, seed, 34, 6) - 0.64) * 4), dx: [-4, 4], dy: [-6, 2], flip: true, salt: 106 })
    return out
  }
  return { recipes: {}, ground, pictures: [...SHADES, ...ROCK_SHADE, ...TRAILS, ...Object.values(FADES), ...Object.values(VERGES), ...edgePictures(), ...CLAYS, ...PALE, ...WARM, ...GRAVEL, ...RIPPLES, ...TUFTS] }
}

export const DESERT_PICTURES = {
  ...Object.fromEntries([...SAG, ...PIPE].map(p => [p, { tiles: [[`sc_${p}_0_0`], [`sc_${p}_0_1`]], foot: [8, 31] }])),
  ...Object.fromEntries([...SAGX, ...PALM].map(p => [p, grid(`sc_${p}`, 2, 3, [16, 47])])),
  ...Object.fromEntries([...PALMS, ...PEARX, ...BOULDER].map(p => [p, grid(`sc_${p}`, 2, 2, [16, 31])])),
  ...Object.fromEntries([...SAGS, ...PIPES, ...BAR, ...PEAR, ...ROCK].map(p => [p, one(`sc_${p}`)])),
  // dry scrub: the pack's own shrubs, stood in knots
  ...Object.fromEntries(BUSH.map((p, i) => [p, one(`ow_shrub_dry_${i}`)])),
  ...Object.fromEntries([...TUFTS, ...GRAVEL, ...RIPPLES, ...TRAILS, ...Object.values(FADES), ...edgePictures(), ...CLAYS, 'ds_sh_0'].map(p => [p, one(`sc_${p}`)])),
  ...Object.fromEntries(Object.entries(VERGES).map(([tile, p]) => [p, one(tile)])),
  ds_sh_1: grid('sc_ds_sh_1', 2, 1, [16, 14]),
  ds_sh_2: grid('sc_ds_sh_2', 2, 1, [14, 12]),
  ...Object.fromEntries([...PALE, ...WARM].map(p => [p, grid(`sc_${p}`, 2, 2, [16, 23])])),
  // the pack's own palm, for where the whole crown has no room
  ds_palm_a: pair('ow_tree_palm_top', 'ow_tree_palm'),
}

// The user's pick (2026-12-09): "Giants on Windworn's ground": what stands
// by the giants, the ground by the windworn.
function drylands() {
  const g = giants(), w = windworn(g.recipes)
  return { recipes: g.recipes, ground: w.ground, pictures: [...new Set([...g.pictures, ...w.pictures])] }
}

// What a look may do with the desert: { recipes, ground, pictures }.
export const DESERTS = { giants: giants(), windworn: windworn(), drylands: drylands() }
