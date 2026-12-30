// The Kalevanlinna map's own scenery, drawn on top of the look the game draws
// (data/scenery.js): dead trees of three woods in eight shapes, the peaks again
// with copper in them, and the marsh's trees, reeds and plants. Its pictures are
// two sheets that only this map asks for (pocket/kaleva-art.js), and only on it
// does the renderer draw by this (`mapScenery`, render/canvas.js): no other map's
// look or pictures change.
//
// A dead tree's cell says which wood it is of, and whether it stands:
//   ow_deadtree_<wood>       stands: it stops him, and is felled like any dead
//                            tree (systems/lumber.js)
//   ow_deco_deadwood_<wood>  lies, a stump or a trunk: he walks over it
//   <wood>  kelo, pines dead so long they are silver, on bare stone; bog,
//           birches and dark trunks; char, burnt
// The marsh's (the user's pick: dark tall conifers, golden birches):
//   ow_tree_birch, ow_tree_bogpine, ow_tree_spruce    felled as trees are
//   ow_deadtree_mire         a dead trunk in the black bog, felled as the dead are
//   ow_deadtree_wet          one that stands in water, rings round it: it stays
//   ow_deco_tallreed         tall reed, on land walked through, in the shallows not
//   ow_boards                a walk of logs over the bog
// and what grows there by itself is data/scenery-tones.js's.
// Which of its pictures it has follows from its tile, as with all scenery.
// Copper rock is a rock's own name and `_cu` (copperOf; pocket/stones.js
// veinRock says where).
import { MTN } from '../terrain/mountain.js'
import { picturesOf } from '../scenery/place.js'
import { PICTURES } from './scenery.js'
import { TONED_PICTURES, groundInTones } from './scenery-tones.js'

export const copperOf = name => `${name}_cu`
// every tile of copper rock, and the plain one it is drawn as where no look is on
export const COPPER_ROCK = Object.fromEntries([...MTN.lat.flat(), ...Object.values(MTN.ridge).flat()].map(n => [copperOf(n), n]))
const PEAKS = Object.keys(PICTURES).filter(n => /^pk_[mnl]\d$/.test(n))

// Each wood's pictures: shape, colours, how often.
const WOODS = {
  kelo: {
    stands: [['snag', 'kelo', 3], ['fork', 'kelo', 3], ['gnarl', 'kelo', 3], ['spine', 'kelo', 2], ['lean', 'kelo', 2], ['twin', 'kelo', 1]],
    lies: [['stump', 'kelo', 2], ['log', 'kelo', 2]],
  },
  bog: {
    stands: [['snag', 'birch', 4], ['snag', 'bark', 1], ['fork', 'bark', 2], ['spine', 'bark', 3], ['lean', 'birch', 2], ['twin', 'birch', 3]],
    lies: [['stump', 'birch', 2], ['log', 'bark', 2]],
  },
  char: {
    stands: [['snag', 'char', 3], ['fork', 'char', 3], ['gnarl', 'char', 2], ['spine', 'char', 2]],
    lies: [['stump', 'char', 2], ['log', 'char', 1]],
  },
}
// a shape's size, in squares; its foot is in the middle, four pixels up
const SIZE = { snag: [2, 3], fork: [2, 3], spine: [2, 3], twin: [2, 3], lean: [3, 3], gnarl: [3, 3], stump: [2, 2], log: [3, 2] }
const nameOf = (shape, colours) => `bare_${colours}_${shape}`

// A sheet: the pictures side by side from its north-west corner, the tallest
// first, a new row of them where one is full. assets/kaleva/scenery.png has the
// dead trees and the copper peaks, marsh.png what is the marsh's.
const SHEET_COLS = 27
export const sheetSquare = (col, row) => `ks_${col}_${row}`, marshSquare = (col, row) => `km_${col}_${row}`
function onSheet(list, square) {
  let col = 0, row = 0, tall = 0
  return Object.fromEntries([...list].sort((a, b) => b.h - a.h).map(({ name, w, h, foot }) => {
    if (col + w > SHEET_COLS) { col = 0; row += tall; tall = 0 }
    const x = col, y = row
    col += w; tall = Math.max(tall, h)
    return [name, { tiles: Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => square(x + c, y + r))), foot }]
  }))
}
export const SHEET_PICTURES = onSheet([
  ...Object.values(WOODS).flatMap(w => [...w.stands, ...w.lies]).map(([shape, colours]) => {
    const [w, h] = SIZE[shape]
    return { name: nameOf(shape, colours), w, h, foot: [8 * w, 16 * h - 4] }
  }),
  ...PEAKS.map(p => ({ name: copperOf(p), w: PICTURES[p].tiles[0].length, h: PICTURES[p].tiles.length, foot: PICTURES[p].foot })),
], sheetSquare)

// The marsh's pictures, marsh_<kind>_<number>: the size of each, in squares, and its foot.
const few = (n, ...size) => Array(n).fill(size)
const MARSH = {
  birch: few(8, 1, 2, 8, 31),
  pine: [[3, 4, 22, 61], [2, 4, 13, 61], [2, 5, 17, 71], [2, 3, 15, 45]],
  spruce: [[2, 4, 16, 61], [2, 3, 16, 45], [2, 3, 16, 45], [1, 2, 8, 29]],
  dead: [[2, 3, 16, 45], [1, 2, 7, 29], [2, 3, 16, 45], [1, 2, 5, 29], [2, 2, 10, 29], [2, 2, 10, 29]],
  reed: [[2, 2, 16, 31], [2, 2, 16, 31], [2, 2, 15, 31], [1, 2, 7, 31]],
  cotton: few(5, 1, 1, 8, 14), berry: few(3, 1, 1, 8, 14), heath: few(4, 1, 1, 8, 14), sedge: few(4, 1, 1, 8, 14), puddle: few(3, 1, 1, 8, 15),
  cushion: [[1, 1, 8, 13], [2, 1, 13, 13], [1, 1, 8, 13], [2, 1, 15, 13], [1, 1, 8, 13], [2, 1, 13, 13]],
}
// a walk of logs: which way it runs, and which of its edges a tile is (both: a walk one tile wide)
const WAYS = ['ew', 'ns'], SIDES = ['mid', 'lo', 'hi', 'one'], logs = (way, side) => [0, 1].map(i => `marsh_log_${way}_${side}${i}`)
export const MARSH_PICTURES = onSheet([
  ...Object.entries(MARSH).flatMap(([kind, list]) => list.map(([w, h, ...foot], i) => ({ name: `marsh_${kind}_${i}`, w, h, foot }))),
  { name: 'marsh_rings', w: 2, h: 1, foot: [16, 9] },
  ...WAYS.flatMap(way => SIDES.flatMap(side => logs(way, side))).map(name => ({ name, w: 1, h: 1, foot: [8, 15] })),
], marshSquare)
// ... and the game's own pictures of ground and water in this map's colours, whose
// tiles are made when it opens (scenery-tones.js, render/tones.js)
export { TONED_PICTURES }
export const KALEVA_PICTURES = { ...SHEET_PICTURES, ...MARSH_PICTURES, ...TONED_PICTURES }

const recipe = list => ({ items: [{ pics: list.flatMap(([shape, colours, often]) => Array(often).fill(nameOf(shape, colours))), dx: [-4, 4], dy: [-3, 0], flip: true }] })
const DEAD_WOOD = Object.fromEntries(Object.entries(WOODS).flatMap(([wood, { stands, lies }]) => [[`ow_deadtree_${wood}`, recipe(stands)], [`ow_deco_deadwood_${wood}`, recipe(lies)]]))
// the marsh's: one picture a tile, and pine 1 twice as often as the others
const marsh = kind => MARSH[kind].map((_, i) => `marsh_${kind}_${i}`)
const one = (pics, dx = 4, dy = [-3, 0]) => ({ pics, dx: [-dx, dx], dy, flip: true })
// a walk of logs runs the way it goes on farther, and lies across it
const isLog = n => n === 'ow_boards'
function boards(near) {
  const run = (dx, dy) => [-1, 1].reduce((n, s) => { let k = 1; while (k <= 3 && isLog(near(dx * k * s, dy * k * s))) k++; return n + k - 1 }, 0)
  const way = run(1, 0) >= run(0, 1) ? 'ew' : 'ns', [dx, dy] = way === 'ew' ? [0, 1] : [1, 0], lo = isLog(near(-dx, -dy)), hi = isLog(near(dx, dy))
  return [{ pics: logs(way, lo && hi ? 'mid' : lo ? 'hi' : hi ? 'lo' : 'one'), under: 1.2 }]
}
const MARSH_RECIPES = {
  ow_tree_birch: { items: [one(marsh('birch'))] },
  ow_tree_bogpine: { items: [one([...marsh('pine'), 'marsh_pine_1'])] },
  ow_tree_spruce: { items: [one(marsh('spruce'))] },
  ow_deadtree_mire: { items: [one(marsh('dead'), 3)] },
  ow_deadtree_wet: { items: [{ pics: ['marsh_rings'], under: true }, one(marsh('dead'), 3)] },
  ow_deco_tallreed: { items: [one(marsh('reed'), 6, [-6, 5])] },
  ow_boards: boards,
}
// a rock's recipe with copper in every peak it draws; its boulders and its rubble are as they were
const veined = rock => (...at) => rock(...at)?.map(s => ({ ...s, pics: s.pics.map(p => SHEET_PICTURES[copperOf(p)] ? copperOf(p) : p) }))

// Painted ground (data/strand-beds.js) has all its borders from its painter
// (render/beds.js). So the look lays nothing on such a cell, and to the ground beside it that
// cell is more of the same: no edge of it runs there. Open water alone tells the
// sea from the land, since it goes by how far off that is; it is given its depth and
// nothing of what the look lays along a shore.
const WITHIN = Array.from({ length: 49 }, (_, i) => [i % 7 - 3, Math.floor(i / 7) - 3])   // (place.js REACH)
export const besideBeds = ground => (near, skin, X, Y, seed) => {
  if (near.bed?.(0, 0)) return []
  if (!near.bed || !WITHIN.some(([dx, dy]) => near.bed(dx, dy))) return ground(near, skin, X, Y, seed)
  const water = /^ow_water/.test(skin), tone = near.tone(0, 0), same = (dx, dy) => { const bed = near.bed(dx, dy); return bed && (!water || bed === 'sea') }
  const out = ground(Object.assign((dx, dy) => near(dx, dy), near, {
    ground: (dx, dy) => (same(dx, dy) ? skin : near.ground(dx, dy)), tone: (dx, dy) => (same(dx, dy) ? tone : near.tone(dx, dy)),
  }), skin, X, Y, seed)
  return water ? out.filter(s => s.under >= 3) : out
}

// `look` with this map's own added: the same object however often it is asked
// for (the tile layer bakes everything again when it is handed another look).
const made = new WeakMap()
export function kalevaLook(look) {
  if (!made.has(look)) {
    const recipes = { ...look.recipes, ...DEAD_WOOD, ...MARSH_RECIPES }
    for (const [copper, n] of Object.entries(COPPER_ROCK)) if (look.recipes[n]) recipes[copper] = veined(look.recipes[n])
    made.set(look, { ...look, recipes, ...(look.ground && { ground: besideBeds(groundInTones(look.ground)) }), pictures: [...picturesOf(look), ...Object.keys(KALEVA_PICTURES)] })
  }
  return made.get(look)
}

export const KALEVA_SCENERY = { look: kalevaLook, pictures: KALEVA_PICTURES }
