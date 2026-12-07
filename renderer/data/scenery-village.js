// The village kit (round 5 of the scenery programme): what a look adds round
// houses, fences and props so that they stand on the ground instead of lying
// on it, and how it may redraw a roof. Like the plain ground
// (data/scenery-ground.js) this goes through `look.ground`: pictures laid by
// what the cell and its neighbours hold, no tile replaced, no cell changed.
// A look's `swap` ({ tile: tile }) is the one thing here that does replace
// art: the tile layer draws the second name wherever a cell holds the first,
// walked-under tops included (render/tile-layer.js). The sc_vl_* tiles are
// drawn by tools/make-village-tiles.mjs.

import { colourAt, flowersOf } from './scenery-ground.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const is = re => n => typeof n === 'string' && re.test(n)

// a house, a mill, a chapel, and the standing walls of a ruin
export const isBuilding = is(/^ow_((house|roof)_|brick|castle_parapet)/)
// (a windmill tapers: it stands on its shade, but throws no square one beside it)
const isSquare = n => isBuilding(n) && !/mill/.test(n)
const isDoor = is(/^ow_house_(door|dbl|adobe_door|adobe_dbl)/)
const isWindow = is(/^ow_house_(win|adobe_win)/)
const isFence = is(/^ow_fence_/)
const isTentOrStall = is(/^ow_(tent|stall)/)
// low things that stand on one cell: a round shade under each
export const castsBlob = is(/^ow_(prop_(amphora|barrel|bell|bucket|cart|counter|crate|cross|grave|hay|horse|log|milestone|pot|sack|signpost|stele$|stump|target|trough|woodpile)|well$|well_sand$|sign|beehive|statue$|kiln)/)
const isGrass = is(/^ow_grass/)
const isWallEnd = is(/^ow_house_wall_(stone|brown)_[lr]$/)
const isEave = is(/^ow_roof_(red|blue)_e[lmr]$/)

// The sun stands north-west: a building's shade lies along its south side
// and its east side, a fence's along its south.
function shade(near, out) {
  const here = near(0, 0)
  if (castsBlob(here)) out.push({ pics: ['vl_sh_blob'], under: true, salt: 60 })
  if (isBuilding(here)) return
  const n = near(0, -1), w = near(-1, 0), nw = near(-1, -1)
  if (isBuilding(n)) out.push({ pics: [isBuilding(nw) ? 'vl_sh_s' : 'vl_sh_sl'], under: true, salt: 61 })
  else if ((isFence(n) && !isFence(here)) || (isTentOrStall(n) && !isTentOrStall(here))) out.push({ pics: ['vl_sh_thin'], under: true, salt: 61 })
  if (isSquare(w)) out.push({ pics: [isBuilding(nw) ? 'vl_sh_e' : 'vl_sh_et'], under: true, salt: 62 })
  else if (isSquare(nw) && !isBuilding(n) && !isBuilding(w)) out.push({ pics: ['vl_sh_c'], under: true, salt: 62 })
}
// grass worn to earth before a door (a path that already leads there is earth)
function doorstep(near, skin, out) {
  if (isDoor(near(0, -1)) && isGrass(skin) && !near(0, 0) && !near.deco(0, 0)) out.push({ pics: ['vl_step'], under: 2, salt: 63 })
}
const SHADES = ['vl_sh_blob', 'vl_sh_s', 'vl_sh_sl', 'vl_sh_e', 'vl_sh_et', 'vl_sh_c', 'vl_sh_thin', 'vl_step']

// Grounded: the kit as it is, standing on the ground: shade and doorsteps.
function grounded() {
  return { ground: (near, skin) => { const out = []; shade(near, out); doorstep(near, skin, out); return out }, pictures: SHADES }
}

// Homely: grounded, and lived in: flowers under the windows, ivy up a wall's
// end, moss on the eaves.
function homely() {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    shade(near, out)
    doorstep(near, skin, out)
    const here = near(0, 0)
    if (!here && isWindow(near(0, -1)) && isGrass(skin) && !near.deco(0, 0)) out.push({ pics: flowersOf(colourAt(X, Y, seed)), chance: 0.7, n: [2, 3], dx: [-5, 5], dy: [-6, -5], salt: 64 })
    if (isWallEnd(here)) out.push({ pics: [here.endsWith('_l') ? 'vl_ivy_l' : 'vl_ivy_r'], chance: 0.4, salt: 65 })
    if (isEave(here)) out.push({ pics: ['vl_moss_0', 'vl_moss_1'], chance: 0.3, dx: [-4, 4], dy: [-8, -3], flip: true, salt: 66 })
    return out
  }
  return { ground, pictures: [...SHADES, 'vl_ivy_l', 'vl_ivy_r', 'vl_moss_0', 'vl_moss_1', ...['y', 'w', 'p', 'b'].flatMap(c => [`gr_fl_${c}0`, `gr_fl_${c}1`])] }
}

// Thatched: grounded, and the red roofs are thatch (the blue stay slate).
const THATCH = ['l', 'm', 'r', 'chim', 'el', 'em', 'er']
function thatched() {
  const swap = { ...Object.fromEntries(THATCH.map(p => [`ow_roof_red_${p}`, `sc_vl_thatch_${p}`])), ow_roof_gable_red: 'sc_vl_thatch_gable' }
  return { ...grounded(), swap }
}

export const VILLAGE_PICTURES = Object.fromEntries([...SHADES, 'vl_ivy_l', 'vl_ivy_r', 'vl_moss_0', 'vl_moss_1'].map(p => [p, one(`sc_${p}`)]))

// What a look may do with the village kit: { ground, pictures, swap? }.
export const VILLAGES = { grounded: grounded(), homely: homely(), thatched: thatched() }
