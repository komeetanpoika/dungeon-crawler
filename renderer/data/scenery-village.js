// The village kit (round 5 of the scenery programme): what a look adds round
// houses, fences and props so that they stand on the ground instead of lying
// on it, and how it may redraw a roof. Like the plain ground
// (data/scenery-ground.js) this goes through `look.ground`: pictures laid by
// what the cell and its neighbours hold, no tile replaced, no cell changed.
// A look's `art` is the one thing here that does replace art: the tile layer
// draws the name it gives in place of the cell's own, walked-under tops
// included (render/tile-layer.js dressed). The sc_vl_* tiles are
// drawn by tools/make-village-tiles.mjs.

import { colourAt, flowersOf } from './scenery-ground.js'
import { roll } from '../scenery/place.js'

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

// What grows on a house: flowers under its windows, ivy up its wall's ends,
// moss on its eaves. `has(what, dx, dy)` says whether the house the cell at
// (dx, dy) is part of has it.
const BEDS = ['y', 'w', 'p', 'b'].flatMap(c => [`gr_fl_${c}0`, `gr_fl_${c}1`])
const GREEN = ['vl_ivy_l', 'vl_ivy_r', 'vl_moss_0', 'vl_moss_1']
function grown(near, skin, X, Y, seed, out, has, odds) {
  const here = near(0, 0)
  if (!here && isWindow(near(0, -1)) && isGrass(skin) && !near.deco(0, 0) && has('beds', 0, -1)) out.push({ pics: flowersOf(colourAt(X, Y, seed)), chance: odds.beds, n: [2, 3], dx: [-5, 5], dy: [-6, -5], salt: 64 })
  if (isWallEnd(here) && has('green', 0, 0)) out.push({ pics: [here.endsWith('_l') ? 'vl_ivy_l' : 'vl_ivy_r'], chance: odds.ivy, salt: 65 })
  if (isEave(here) && has('green', 0, 0)) out.push({ pics: ['vl_moss_0', 'vl_moss_1'], chance: odds.moss, dx: [-4, 4], dy: [-8, -3], flip: true, salt: 66 })
}

// Homely: grounded, and every house lived in.
function homely() {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    shade(near, out)
    doorstep(near, skin, out)
    grown(near, skin, X, Y, seed, out, () => true, { beds: 0.7, ivy: 0.4, moss: 0.3 })
    return out
  }
  return { ground, pictures: [...SHADES, ...GREEN, ...BEDS] }
}

// Thatch: the pack's red roof drawn with reed (`look.art`: the tile layer
// draws the name this gives in place of the cell's own, render/tile-layer.js
// dressed). The blue roofs stay slate.
const THATCH = { ...Object.fromEntries(['l', 'm', 'r', 'chim', 'el', 'em', 'er'].map(p => [`ow_roof_red_${p}`, `sc_vl_thatch_${p}`])), ow_roof_gable_red: 'sc_vl_thatch_gable' }
// (as pictures too: a look that lists them is not ready before they are loaded)
const REEDS = Object.values(THATCH).map(t => t.slice(3))
const isThatchable = n => Object.hasOwn(THATCH, n)

// Thatched: grounded, and every red roof is thatch.
function thatched() {
  const g = grounded()
  return { ...g, pictures: [...g.pictures, ...REEDS], art: (near, name) => THATCH[name] }
}

// Hamlet (the user's pick, 2026-12-07: "Keeping them all as varieties"): the
// shade and doorsteps everywhere, and every house its own: a red roof is
// tile on one and thatch on the next, one has ivy and moss, one has flowers
// under its windows. What a house has goes by the world tile of its
// north-west corner, so all its cells agree.
const ODDS = { thatch: 0.5, green: 0.45, beds: 0.5 }
const SALT = { thatch: 71, green: 72, beds: 73 }
export function houseHas(what, near, X, Y, seed, dx = 0, dy = 0) {
  const [cx, cy] = near.corner(isBuilding, dx, dy)
  return roll(X + cx, Y + cy, seed, SALT[what]) < ODDS[what]
}
function hamlet() {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    shade(near, out)
    doorstep(near, skin, out)
    grown(near, skin, X, Y, seed, out, (what, dx, dy) => houseHas(what, near, X, Y, seed, dx, dy), { beds: 0.85, ivy: 0.75, moss: 0.4 })
    return out
  }
  const art = (near, name, X, Y, seed) => (isThatchable(name) && houseHas('thatch', near, X, Y, seed) ? THATCH[name] : undefined)
  return { ground, pictures: [...SHADES, ...GREEN, ...BEDS, ...REEDS], art }
}

export const VILLAGE_PICTURES = Object.fromEntries([...SHADES, ...GREEN, ...REEDS].map(p => [p, one(`sc_${p}`)]))

// What a look may do with the village kit: { ground, pictures, art? }.
export const VILLAGES = { grounded: grounded(), homely: homely(), thatched: thatched(), hamlet: hamlet() }
