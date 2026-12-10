// Scenery: the pictures and the looks (renderer/scenery/place.js works out
// where things stand, render/tile-layer.js bakes them).
//
// A picture is rows of 16x16 tiles, top row first (null for an empty
// square), and the art pixel of it that stands on the ground. Composing
// pictures from tiles keeps every file on disk one size, so the web build's
// tile sheet carries them all. The sc_* tiles are drawn by
// tools/make-scenery-tiles.mjs.
//
// A look is { about, cover, recipes, pictures? }: `about` says what it is in a
// line (the gallery's caption). recipes[tileName] is
//   { items: [spec, ...], when?: (near, name) => bool }   or an array of
//     those, the first whose `when` holds being used (none: today's tile);
//   (near, name) => [spec, ...] | null   the same worked out in code;
//   { partOf: tileName, alone?: recipe }   a tile drawn by the recipe of the
//     cell below it when that cell holds `partOf` (a tall tree's top), and
//     standing alone drawn by `alone`, or as today.
// near(dx, dy) is what stands on a neighbour (its overlay tile), and
// near.ground(dx, dy) what it is made of (its skin), out to place.js REACH.
// near.deco(dx, dy) is what is drawn on that ground (a road's verge).
// A spec is { pics, n: [min, max], dx: [lo, hi], dy: [lo, hi], flip?,
// chance?, under?, salt? }: how many pictures, which, and how far (art
// pixels) the foot may stand from the middle of the cell's bottom row.
// `under` lays the picture on the ground, below everything else. `salt`
// names the spec's run of random numbers (place.js sceneryOf), for a recipe
// whose list changes with the neighbours.
// cover: 'front' draws people over all scenery; 'ghost' lets whoever stands
// behind a crown show through it.
// `pictures` lists what a look with recipes in code draws.

import { MTN } from '../terrain/mountain.js'
import { GROUND_PICTURES, GROUNDS } from './scenery-ground.js'
import { VILLAGE_PICTURES, VILLAGES } from './scenery-village.js'
import { WATER_PICTURES, WATERS } from './scenery-water.js'
import { BRIDGE_PICTURES, BRIDGES, keepsShade } from './scenery-bridges.js'
import { DESERT_PICTURES, DESERTS } from './scenery-desert.js'
import { ROAD_PICTURES, ROADS } from './scenery-roads.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const pair = (top, trunk) => ({ tiles: [[top], [trunk]], foot: [8, 31] })
const grid = (name, cols, rows, foot) => ({ tiles: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${name}_${c}_${r}`)), foot })
const TONES = ['a', 'b', 'c']

export const PICTURES = {
  // the pack's own trees (tone a) and their deeper tones
  pine_a: pair('ow_tree_pine_top', 'ow_tree_pine_trunk'),
  small_a: one('ow_tree_small'),
  round_a: one('ow_bush_round'),
  apine_a: pair('ow_tree_autumn_top', 'ow_tree_autumn_trunk'),
  asmall_a: one('ow_tree_small_autumn'),
  atop_a: one('ow_tree_autumn_top'),
  ...Object.fromEntries(['b', 'c'].flatMap(t => [
    [`pine_${t}`, pair(`sc_pine_${t}_top`, `sc_pine_${t}_trunk`)],
    [`small_${t}`, one(`sc_small_${t}`)],
    [`round_${t}`, one(`sc_round_${t}`)],
    [`apine_${t}`, pair(`sc_autumn_${t}_top`, `sc_autumn_${t}_trunk`)],
    [`asmall_${t}`, one(`sc_asmall_${t}`)],
    [`atop_${t}`, one(`sc_autumn_${t}_top`)],
  ])),
  // the great fir, two cells wide and three tall
  ...Object.fromEntries(TONES.flatMap(t => [[`fir_${t}`, grid(`sc_fir_${t}`, 2, 3, [16, 46])], [`afir_${t}`, grid(`sc_afir_${t}`, 2, 3, [16, 46])]])),
  // the floor of a wood: a patch of darker ground, its middle on the cell's
  ...Object.fromEntries([0, 1].flatMap(v => [[`floor_${v}`, grid(`sc_floor_${v}`, 2, 2, [16, 23])], [`afloor_${v}`, grid(`sc_afloor_${v}`, 2, 2, [16, 23])]])),
  fern_0: one('sc_fern_0'),
  fern_1: one('sc_fern_1'),
  dead_0: one('ow_deadtree_0'),
  dead_1: one('ow_deadtree_1'),
  // mountains (tools/make-mountain-pictures.mjs). Peaks in the pack's manner:
  // a rock of one cell, a peak two cells wide and tall (n: under snow), a
  // great peak three by three, and the dark foot a range stands on
  ...Object.fromEntries([0, 1, 2, 3].flatMap(v => [[`pk_s${v}`, one(`sc_pk_s${v}`)], [`pk_m${v}`, grid(`sc_pk_m${v}`, 2, 2, [16, 30])]])),
  ...Object.fromEntries([0, 1].flatMap(v => [[`pk_n${v}`, grid(`sc_pk_n${v}`, 2, 2, [16, 30])], [`pk_foot${v}`, grid(`sc_pk_foot${v}`, 2, 2, [16, 23])]])),
  ...Object.fromEntries([0, 1, 2].map(v => [`pk_l${v}`, grid(`sc_pk_l${v}`, 3, 3, [24, 46])])),
  // the plain ground (data/scenery-ground.js; tools/make-ground-tiles.mjs)
  ...GROUND_PICTURES,
  // the village kit (data/scenery-village.js; tools/make-village-tiles.mjs)
  ...VILLAGE_PICTURES,
  // the water (data/scenery-water.js; tools/make-water-tiles.mjs)
  ...WATER_PICTURES,
  ...BRIDGE_PICTURES,
  // the desert (data/scenery-desert.js; tools/make-desert-pictures.mjs)
  ...DESERT_PICTURES,
  ...ROAD_PICTURES,
}

const isTree = n => typeof n === 'string' && /^ow_(tree|deadtree|greytree)_/.test(n)
// ground a crown must never lie on, whatever the look: a way, or water
export const isKeptClear = g => typeof g === 'string' && /^ow_(dirt|path|road|pave|city_pave|cobble|patch|water|pond|bank|shore|pier|mud)/.test(g)
// the only ground the floor of a wood is painted for
const isGrass = g => typeof g === 'string' && g.startsWith('ow_grass')
// What a crown may lie on, and the floor of a wood reach under: nothing,
// another tree, or the low things of a wood. Anything else (a sign, a
// fence, a house, a pier, a rock face) stays in sight.
// (an oasis's palm is a tree by another name: ow_landmark_palm, seen from afar)
export const isSoft = n => n == null || isTree(n) || /^ow_(bush|shrub|deco|rock|mushroom|stump|mtn_rock|outcrop|landmark_palm)/.test(n)

// One kind of wood (the pines, or the autumn trees): its tile names and the
// pictures that stand for them.
const GREEN = { pairTrunk: 'ow_tree_pine_trunk', pairTop: 'ow_tree_pine_top', small: ['ow_tree_small'], tall: 'pine', low: 'small', fir: 'fir', floor: ['floor_0', 'floor_1'] }
const AUTUMN = { pairTrunk: 'ow_tree_autumn_trunk', pairTop: 'ow_tree_autumn_top', small: ['ow_tree_small_autumn'], tall: 'apine', low: 'asmall', fir: 'afir', floor: ['afloor_0', 'afloor_1'], topAlone: true }

// The recipes of a wood.
//   tones    which tones of each tree are mixed in
//   gaps     'open': a crown rises only where a tree stands north of it, and
//            keeps to its own cell at an open side, so the ground one can
//            walk stays in sight; 'closed': crowns lie over the gaps too
//            (never over a way or water)
//   count    tall trees to a tree cell, [min, max]
//   fir      the chance of a great fir on a tall tree's cell (0: none)
//   floor    darker ground under the trees
function wood({ tones, gaps, count, fir = 0, floor = false, jitter = 6 }) {
  const closed = gaps === 'closed'
  const recipes = {}, pictures = new Set()
  const use = names => { names.forEach(n => pictures.add(n)); return names }
  for (const f of [GREEN, AUTUMN]) {
    const tall = use(tones.map(t => `${f.tall}_${t}`)), low = use(tones.map(t => `${f.low}_${t}`))
    const firs = fir ? use(tones.map(t => `${f.fir}_${t}`)) : []
    // The floor spreads half a cell round its tree: only where all of that
    // is grass, and none under a tree that stands by itself (a wood has a
    // floor, a tree in a meadow has grass).
    // (the wood's own things, a bush or a mushroom, lie on it; a road's
    // verge, a sign or a fence within its reach, and there is none)
    const patch = floor ? [{ pics: use(f.floor), under: true, dx: [-3, 3], dy: [-3, 3], salt: 1 }] : []
    const under = near => {
      let trees = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!isGrass(near.ground(dx, dy)) || near.deco(dx, dy) || !isSoft(near(dx, dy))) return []
        if ((dx || dy) && isTree(near(dx, dy))) trees++
      }
      return trees >= 3 ? patch : []
    }
    // How far a tree may lean to one side: its whole jitter over a gap (in
    // a closed wood) or towards another tree, and hardly at all towards
    // something that is to stay in sight beside it or beside its crown.
    const lean = (near, dx) => (!isSoft(near(dx, 0)) || !isSoft(near(dx, -1)) ? 2 : closed || isTree(near(dx, 0)) ? jitter : 2)
    const side = near => [-lean(near, -1), lean(near, 1)]
    // may a crown lie on the cell `up` cells north of this one?
    const free = (near, up) => (isTree(near(0, -up)) ? true : closed && !isKeptClear(near.ground(0, -up)) && isSoft(near(0, -up)))
    // a great fir is two cells wide and three tall: none where a way or
    // water runs beside it, or something that is to stay in sight stands
    const room = near => [-1, 1].every(dx => [0, -1, -2].every(dy => !isKeptClear(near.ground(dx, dy)) && isSoft(near(dx, dy))))
    const single = near => [...under(near), free(near, 1)
      ? { pics: [...tall, ...low], n: [1, 2], dx: side(near), dy: [-4, 0], flip: true, salt: 3 }
      : { pics: low, n: [1, 2], dx: side(near), dy: [-3, 0], flip: true, salt: 3 }]
    recipes[f.pairTrunk] = near => [...under(near),
      ...(firs.length && free(near, 2) && room(near) ? [{ pics: firs, chance: fir, dx: [-3, 3], dy: [-2, 0], salt: 2 }] : []),
      { pics: tall, n: count, dx: side(near), dy: [-5, 0], flip: true, salt: 3 }]
    recipes[f.pairTop] = f.topAlone ? { partOf: f.pairTrunk, alone: single } : { partOf: f.pairTrunk }
    for (const name of f.small) recipes[name] = single
  }
  const rounds = use(tones.map(t => `round_${t}`)), ferns = floor ? use(['fern_0', 'fern_1']) : []
  recipes.ow_bush_round = [{ items: [
    { pics: rounds, n: [1, 1], dx: [-3, 3], dy: [-2, 0], flip: true },
    ...(ferns.length ? [{ pics: ferns, chance: 0.5, dx: [-7, 7], dy: [-1, 0] }] : []),
  ] }]
  // a dead tree leans where it likes, and in a thick wood has company
  for (const i of [0, 1]) recipes[`ow_deadtree_${i}`] = { items: [{ pics: use([`dead_${i}`, `dead_${1 - i}`]), n: closed ? [1, 2] : [1, 1], dx: [-4, 4], dy: [-3, 0], flip: true }] }
  return { recipes, pictures: [...pictures] }
}

// The look the game draws is DEFAULT_LOOK, below: since round 9 the townstone
// (the drylands with a paved road by a town, its stones thinning out quickly
// into the gravel road). Before it, since round 8, the drylands
// (the crossings with the desert dressed: tall cactus and palms, a pale trodden
// ground). Before it, since round 7, the crossings
// (the waterside with its bridges in stone and timber). Before it, since round 6, the waterside
// (the hamlet with the water's depth and its grown banks). Before it, since round 5, the hamlet
// (the deep wood and the peaks on the living meadow's ground, round 4, with
// the village kit dressed house by house). Before it: the deep wood (the user's
// pick of round 1, 2026-12-06) with the peaks (their pick of round 2, the
// same day). The others stay for the gallery (tools/scenery-lab) and for
// ?look=<name>: `deepwood` is the game's wood with the mountains as they were.
// ---- mountains --------------------------------------------------------------
// A mountain is a mass of blocked cells (terrain/mountain.js): each holds one
// cell of a cone lattice, or a piece of a one-cell ridge. A look draws the
// mass with pictures instead, and keeps them on the mass's own cells, so the
// ground one can walk beside a range is never under rock: a picture is as
// tall as there are mass cells north of its own, and as wide as there are
// to either side.
export const isMass = n => typeof n === 'string' && (n.startsWith('ow_mtn_lat_') || n.startsWith('ow_mtn_ridge_'))
const MASS_TILES = [...MTN.lat.flat(), ...Object.values(MTN.ridge).flat()]
const seqOf = (name, n) => Array.from({ length: n }, (_, i) => `${name}${i}`)
// how the mass lies round a cell: cells of it north (0, 1, 2 or more), and
// whether a picture two or three cells wide stays on it
function massAt(near) {
  const north = !isMass(near(0, -1)) ? 0 : !isMass(near(0, -2)) ? 1 : 2
  const w = isMass(near(-1, 0)), e = isMass(near(1, 0))
  const two = north >= 1 && w && e && isMass(near(-1, -1)) && isMass(near(1, -1))
  const three = two && north >= 2 && isMass(near(-1, -2)) && isMass(near(1, -2))
  let inside = true
  for (let dy = -1; dy <= 1 && inside; dy++) for (let dx = -1; dx <= 1; dx++) if (!isMass(near(dx, dy))) { inside = false; break }
  return { north, w, e, two, three, inside }
}

// Peaks in the pack's manner: rocks along the rim, peaks behind them, the
// great ones under snow where the range is deep.
function peaks({ great = 0.2, tall = 0.7, deep = 0.5 } = {}) {
  const S = seqOf('pk_s', 4), M = seqOf('pk_m', 4), N = seqOf('pk_n', 2), L = seqOf('pk_l', 3), FOOT = seqOf('pk_foot', 2)
  const recipe = near => {
    const m = massAt(near)
    return [
      ...(m.inside ? [{ pics: FOOT, under: true, dx: [-2, 2], dy: [-2, 2], salt: 1 }] : []),
      ...(m.three ? [{ pics: L, chance: great, dx: [-2, 2], dy: [-2, 0], salt: 2 }] : []),
      // (deep in a range fewer and larger: the rocks are for its rim)
      ...(m.two ? [{ pics: m.three ? [...M, ...M, ...M, ...N] : M, chance: m.inside && m.three ? deep : tall, dx: [-3, 3], dy: [-3, 0], salt: 3 }] : []),
      m.inside && m.three ? { pics: S, chance: deep, dx: [-4, 4], dy: [-4, 0], salt: 4 } : { pics: S, n: [1, 2], dx: [m.w ? -4 : -1, m.e ? 4 : 1], dy: [m.north ? -4 : -1, 0], salt: 4 },
    ]
  }
  return { recipes: Object.fromEntries(MASS_TILES.map(t => [t, recipe])), pictures: [...S, ...M, ...N, ...L, ...FOOT] }
}

// the game's wood (the user's pick of round 1), which every mountain look keeps
const DEEPWOOD = wood({ tones: ['b', 'c'], gaps: 'closed', count: [2, 3], fir: 0.35, floor: true })
const withWood = m => ({ recipes: { ...DEEPWOOD.recipes, ...m.recipes }, pictures: [...DEEPWOOD.pictures, ...m.pictures] })
// the game's wood and mountains (the picks of rounds 1 and 2) on a ground of data/scenery-ground.js
const PEAKS = withWood(peaks())
const withGround = g => ({ ...PEAKS, ground: g.ground, pictures: [...PEAKS.pictures, ...g.pictures] })
// the game's look (the meadow, the pick of round 4) with the village kit dressed by data/scenery-village.js
const MEADOW = withGround(GROUNDS.meadow)
const withVillage = v => ({
  ...MEADOW,
  ground: (...at) => { const out = MEADOW.ground(...at), more = v.ground(...at); return more.length ? out.concat(more) : out },
  pictures: [...MEADOW.pictures, ...v.pictures],
  ...(v.art && { art: v.art }),
})

// the game's look (the hamlet, the pick of round 5) with the water dressed by data/scenery-water.js
const HAMLET = withVillage(VILLAGES.hamlet)
const withWater = w => ({
  ...HAMLET,
  ground: (...at) => { const out = HAMLET.ground(...at), more = w.ground(...at); return more.length ? out.concat(more) : out },
  pictures: [...HAMLET.pictures, ...w.pictures],
  art: w.art ? (...at) => HAMLET.art(...at) ?? w.art(...at) : HAMLET.art,
})

// the game's look (the waterside, the pick of round 6) with its bridges drawn by data/scenery-bridges.js:
// the water's own piles go (each make stands on its own), and the shade of what is no longer drawn
const WATERSIDE = withWater(WATERS.waterside)
const withBridges = b => ({
  ...WATERSIDE,
  ground: (near, ...at) => {
    const out = WATERSIDE.ground(near, ...at).filter(s => s.pics[0] !== 'wt_pile' && keepsShade(near, s)), more = b.ground(near, ...at)
    return more.length ? out.concat(more) : out
  },
  pictures: [...WATERSIDE.pictures, ...b.pictures],
  art: (...at) => WATERSIDE.art(...at) ?? b.art(...at),
  rails: b.rails,
})

// the game's look (the crossings, the pick of round 7) with the desert dressed by data/scenery-desert.js
const CROSSINGS = withBridges(BRIDGES.crossings)
const withDesert = d => ({
  ...CROSSINGS,
  recipes: { ...CROSSINGS.recipes, ...d.recipes },
  ground: (...at) => { const out = CROSSINGS.ground(...at), more = d.ground(...at); return more.length ? out.concat(more) : out },
  pictures: [...CROSSINGS.pictures, ...d.pictures],
})

// the game's look (the drylands, the pick of round 8) with the roads dressed by data/scenery-roads.js
const DRYLANDS = withDesert(DESERTS.drylands)
const withRoads = r => ({
  ...DRYLANDS,
  ground: (...at) => { const out = DRYLANDS.ground(...at), more = r.ground(...at); return more.length ? out.concat(more) : out },
  pictures: [...DRYLANDS.pictures, ...r.pictures],
})

export const LOOKS = {
  // the game as it was before the scenery: no recipe, every cell its own tile
  // (`dungeon: 'none'`: the dungeons too as they were, before the kits of data/dungeon-kits.js)
  today: { about: 'The game as it was: one thing to a cell.', cover: 'front', recipes: {}, dungeon: 'none' },
  // The title screen's wood, as it is there: the pack's own trees, two or
  // three to a tree cell, off the grid and overlapping. Crowns lie over the
  // gaps one can walk, and people are drawn in front of everything.
  menu: { about: 'The title screen\'s wood: the same trees, two or three to a cell, overlapping. People in front of everything.', cover: 'front', ...wood({ tones: ['a'], gaps: 'closed', count: [2, 3] }) },
  // An old wood with room in it: trees of two tones and three sizes, great
  // firs where the wood is deep, darker ground under them. A crown rises
  // only over other trees, so every gap one can walk stays in sight.
  oldwood: { about: 'An old wood with room in it: two tones, three sizes, great firs, darker ground. Gaps you can walk stay in sight.', cover: 'ghost', ...wood({ tones: ['a', 'b'], gaps: 'open', count: [1, 2], fir: 0.3, floor: true }) },
  // A deep, dark wood: the deeper tones, crowns closed over the gaps, great
  // firs, dark ground. Whoever walks under the crowns shows through them.
  deepwood: { about: 'A deep, dark wood: deeper greens, crowns closed over the gaps, great firs. You show through the crowns you walk under.', cover: 'ghost', ...DEEPWOOD },
  // Round 2, the mountains: the game's wood with the peaks. (The looks not picked, a massif of the
  // mountain sheet's own cones and a tableland with cliff faces, are in the branch's history: d9258663.)
  peaks: { about: 'Peaks in the hand of the trees: grey rock with an ink outline, rocks at the rim, peaks behind, the great ones under snow.', cover: 'ghost', ...PEAKS },
  // Round 4, the plain ground of the green lands: the game's wood and peaks on three grounds.
  mended: { about: 'The ground as it is, its edges mended: grass grows a little way onto bare earth, corners are cut, and a path laid in steps runs slanted.', cover: 'ghost', ...withGround(GROUNDS.mended) },
  meadow: { about: 'A living meadow: the mended edges, grass in drifts of lighter and deeper green, flowers of four colours gathered into drifts, tufts between.', cover: 'ghost', ...MEADOW },
  rough: { about: 'Rough country: the mended edges, tall grass and seed heads standing in thickets on rank ground, stones and a lone flower between.', cover: 'ghost', ...withGround(GROUNDS.rough) },
  // Round 5, the village kit: the game's look with houses, fences and props dressed three ways.
  grounded: { about: 'The village as it is, standing on the ground: shade south and east of every building, under fences and barrels, and grass worn to earth before a door.', cover: 'ghost', ...withVillage(VILLAGES.grounded) },
  homely: { about: 'Lived in: the shade and doorsteps, flowers under the windows, ivy up a wall\'s end, moss on the eaves.', cover: 'ghost', ...withVillage(VILLAGES.homely) },
  thatched: { about: 'Thatch: the shade and doorsteps, and the red roofs laid with reed (the blue stay slate).', cover: 'ghost', ...withVillage(VILLAGES.thatched) },
  // The pick of round 5 (2026-12-07): the shade everywhere, and all three as varieties, house by house.
  hamlet: { about: 'The game before the water: shade and doorsteps everywhere, and every house its own: tile or thatch, ivy and moss or bare walls, flowers under the windows or none.', cover: 'ghost', ...HAMLET },
  // Round 6, the water: the game's look with ponds, lakes, the sea and their banks dressed three ways.
  deeps: { about: 'Water with depth: the shallows by the bank as they are, deeper blue a cell out and deep blue beyond, stones on the bed, the sun glinting far out. Bridges shade the water.', cover: 'ghost', ...withWater(WATERS.deeps) },
  reedbank: { about: 'Grown banks: reeds, rushes and cattails in beds along grass and mud, lily pads in drifts, duckweed on the marsh, sedge on the bank, shells on the sand. Bridges stand on piles.', cover: 'ghost', ...withWater(WATERS.reedbank) },
  swell: { about: 'Water that moves: wave marks in rows, white caps at sea, surf breaking along every sand shore and its swash a cell out.', cover: 'ghost', ...withWater(WATERS.swell) },  // The pick of round 6 (2026-12-07): the depth and the grown banks together.
  waterside: { about: 'The game before the bridges: water with depth, shallows by the bank and deep blue far out, and banks grown with reeds, cattails and lily pads; bridges shade the water and stand on piles.', cover: 'ghost', ...withWater(WATERS.waterside) },
  // Round 7, the bridges (stage 2: how a bridge is drawn). The pick (2026-12-09): stone for a road, timber for a trail, rails on some.
  // (The makes not picked, lashed logs on cribs and a footbridge of great slabs, are in the branch's history: d1242fd9.)
  crossings: { about: 'The game\'s look: a road crosses water on a stone bridge, between parapets and on arches; a trail on tarred timber, with a handrail where the bridge is long.', cover: 'ghost', ...CROSSINGS },
  // Round 8, the desert: the two halves of the pick, as they were shown.
  giants: { about: 'What stands grows up: saguaros two and three cells tall, organ pipes, palms with a whole crown, boulders, thorn bushes in knots, every one on its shade. The ground as it is.', cover: 'ghost', ...withDesert(DESERTS.giants) },
  windworn: { about: 'The ground: trails trodden pale with a mended, slanted edge, hardpan baked to pale clay, drifts of lighter and warmer sand, gravel, ripples, dry tufts. What stands as it is, on its shade.', cover: 'ghost', ...withDesert(DESERTS.windworn) },
  // The pick (2026-12-09): "Giants on Windworn's ground", with the tall things gathered by the generator on the banks of dry washes and by water (GEN 16).
  drylands: { about: 'The game\'s look: a desert of tall saguaros, organ pipes and whole-crowned palms on the banks of its dry washes and by its water, low scrub in the open; trails trodden pale, hardpan and the washes\' beds in pale baked clay.', cover: 'ghost', ...withDesert(DESERTS.drylands) },
  // Round 9, the roads and ways: the game's look with the roads dressed three ways (nothing wired in before the pick).
  townstone: { about: 'The drylands, and a paved road by a town: a village\'s cobbles are setts between kerbs, the road is paved for its first cells out of a town (a village, the city\'s gates), and its stones then thin out quickly into the gravel it was. The road\'s ground thins out over a trail that meets it.', cover: 'ghost', ...withRoads(ROADS.townstone) },
}

// Trees no look touches, each for a reason: the hermit's grey trees and
// Lalli's pine are found by their look, the apple and the palms have no
// thicker picture yet.
export const LEFT_AS_TODAY = ['ow_greytree_0', 'ow_greytree_1', 'ow_tree_apple', 'ow_tree_palm', 'ow_tree_palm_top', 'ow_tree_palm_small', 'ow_lalli_pine_top', 'ow_lalli_pine_trunk']

// Things picked up or bumped into for what they give: whatever look is on,
// they are drawn after the scenery, so no crown ever hides one.
export const KEEP_SEEN = new Set(['ow_mushroom', 'ow_bush_berry'])

// every tile the pictures are made of (the game loads them with the Wilds' own)
export const pictureTiles = (defs = PICTURES) => [...new Set(Object.values(defs).flatMap(p => p.tiles.flat()).filter(Boolean))]

export const DEFAULT_LOOK = 'townstone'
