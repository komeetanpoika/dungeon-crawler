// The roads and ways (round 9 of the scenery programme): what the look lays
// on a road's cells (`look.ground`, scenery/place.js), on top of the game's
// (data/scenery.js withRoads). The user's pick: a paved road, and little of
// it ("pavings are costly"): only by a town, giving out quickly.
//
//   a town's own stone    a village's cobbles are setts between kerbs, the
//                         edge running slanted where the street does
//   the road beside it    paved the same for its first FULL cells from a
//                         town's stone (a village's cobbles, a desert
//                         village's flagstones, the city's streets at its
//                         gates), then only the setts still lying, fewer at
//                         every cell, to none FAR cells out; beyond, the road
//                         is the gravel it was
//   a trail meeting a road   the road's ground thins out over the trail's cell
//
// Art only: a road's cells, its verges (wilds/road-art.js) and where one
// walks are as they were. The sc_rd_* tiles are drawn by
// tools/make-road-pictures.mjs.

import { roll } from '../scenery/place.js'
import { QUARTERS, EDGE_STATES, quarterState } from './scenery-ground.js'

const one = name => ({ tiles: [[name]], foot: [8, 15] })
const SETS = ['grass', 'marsh', 'mtn', 'sand']
const setOf = g => /^ow_road_([a-z]+)_\d+$/.exec(g ?? '')?.[1] ?? null
const isRoad = g => typeof g === 'string' && g.startsWith('ow_road_')
const isCobble = g => typeof g === 'string' && g.startsWith('ow_cobble')
const isTrail = g => typeof g === 'string' && /^ow_(dirt|path)/.test(g)
// a town's own stone: a village's cobbles, a desert village's flagstones, the city's streets
export const isTownStone = g => typeof g === 'string' && (g.startsWith('ow_cobble') || g.startsWith('ow_pave_sand_') || g.startsWith('ow_city_pave_'))
// what a kerb does not part: road from road, road from a town's stone
const isStreet = g => isRoad(g) || isTownStone(g)
const STEP4 = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
const RING8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
const QUARTER_LIST = Object.entries(QUARTERS)

// How far the paving runs out of a town along a road, in steps along it from
// the town's stone: whole for FULL (the second of them already has stones
// gone), then thinning, and none past FAR.
export const FULL = 2, FAR = 10
const TIERS = 5

// ---- where a trail meets the road ---------------------------------------------
const joinPic = (set, side) => `rd_join_${set}_${side}`
function joins(near, skin, out) {
  if (!isTrail(skin)) return
  for (const [dx, dy, side] of STEP4) {
    const set = setOf(near.ground(dx, dy))
    // (over the swept earth and what is strewn on it, under the grass that bites its edge)
    if (set) out.push({ pics: [joinPic(set, side)], under: 1.5, salt: 300 })
  }
}

// ---- the paving ------------------------------------------------------------------
const PAVE = Object.fromEntries(SETS.map(set => [set, [0, 1, 2, 3].map(v => `rd_pave_${set}_${v}`)]))
const BROKEN = Object.fromEntries(SETS.map(set => [set, [0, 1, 2, 3, 4].map(v => `rd_pave_${set}_b${v}`)]))
const THIN = Object.fromEntries(SETS.map(set => [set, Array.from({ length: TIERS }, (_, t) => [0, 1, 2].map(v => `rd_thin_${set}_${t}_${v}`))]))
const kerbPic = (set, q, state) => `rd_kerb_${set}_${q}_${state}`
// The edge of the street, by quarter of a cell and the rule that mends grass
// and earth (data/scenery-ground.js quarterState: the street plays the earth,
// all else the grass): corners cut or rounded, and a wedge on the cell in the
// crook of a step, so a street laid in steps has a straight slanted edge.
function slantedEdge(near, f) {
  const k = (ox, oy) => (isStreet(near.ground(ox, oy)) ? 'earth' : 'grass')
  QUARTER_LIST.forEach(([q, [dx, dy]], i) => { const state = quarterState(k, dx, dy); if (state) f(q, state, i, dx, dy) })
}
// a paved cell: its setts (`broken`: with stones gone) and its kerb
function paved(near, set, broken, out) {
  out.push({ pics: broken ? BROKEN[set] : PAVE[set], under: 4, salt: 304 })
  slantedEdge(near, (q, state, i) => out.push({ pics: [kerbPic(set, q, state)], under: 3, salt: 305 + i }))
}
// a road's cell past the paving's end, `d` steps from the town's stone: the setts still lying
function thinning(set, d, X, Y, seed, out) {
  // (a cell falls a little short of or past its place, so no step of the thinning is a line across the road)
  const along = (d - FULL - 1 + (roll(X, Y, seed, 306) - 0.5) * 1.5) / (FAR - FULL)
  const tier = Math.max(0, Math.min(TIERS - 1, Math.floor(along * TIERS)))
  out.push({ pics: THIN[set][tier], chance: tier === TIERS - 1 ? 0.6 : 1, under: 4, salt: 307 })
}
// Is the road's cell at (x, y) paved whole: within FULL steps of a town's
// stone. (Read off the cells at hand: FULL is 2, and (x, y) at most a cell
// away, so nothing farther than REACH is asked for.)
const stoneBy = (near, x, y) => RING8.some(([dx, dy]) => isTownStone(near.ground(x + dx, y + dy)))
const wholeAt = (near, x, y) => stoneBy(near, x, y) || RING8.some(([dx, dy]) => isRoad(near.ground(x + dx, y + dy)) && stoneBy(near, x + dx, y + dy))
const pavedAt = (near, x, y) => { const g = near.ground(x, y); return isCobble(g) || (isRoad(g) && wholeAt(near, x, y)) }
// a cell beside the street, in the crook of a step: its wedge of paving, where both cells of the crook are paved
function wedges(near, out) {
  if (!STEP4.some(([dx, dy]) => isStreet(near.ground(dx, dy)))) return
  slantedEdge(near, (q, state, i, dx, dy) => {
    if (!pavedAt(near, 0, dy) || !pavedAt(near, dx, 0)) return
    const set = setOf(near.ground(0, dy)) ?? setOf(near.ground(dx, 0)) ?? 'grass'
    out.push({ pics: [kerbPic(set, q, state)], under: 0.5, salt: 330 + i })
  })
}

// ---- the look ------------------------------------------------------------------------
const JOINS = SETS.flatMap(set => STEP4.map(s => joinPic(set, s[2])))
const PAVING = SETS.flatMap(set => [...PAVE[set], ...BROKEN[set], ...THIN[set].flat(), ...QUARTER_LIST.flatMap(([q]) => EDGE_STATES.map(state => kerbPic(set, q, state)))])

function townstone() {
  const ground = (near, skin, X, Y, seed) => {
    const out = []
    joins(near, skin, out)
    const set = setOf(skin)
    if (set) {
      const d = near.steps(isTownStone, isRoad, FAR)
      if (d && d <= FULL) paved(near, set, d === FULL, out)
      else if (d) thinning(set, d, X, Y, seed, out)
    } else if (isCobble(skin)) paved(near, 'grass', false, out)
    else if (!isTownStone(skin)) wedges(near, out)
    return out
  }
  return { ground, pictures: [...JOINS, ...PAVING] }
}

export const ROAD_PICTURES = Object.fromEntries([...JOINS, ...PAVING].map(p => [p, one(`sc_${p}`)]))

// What a look may do with the roads: { ground, pictures }.
export const ROADS = { townstone: townstone() }
