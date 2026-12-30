// The marsh's own ground and growth, laid over what the Wilds' generator laid
// (its country's `dress`, plan-land.js). The generator knows lawn, earth and green
// woods. Here lie moss, black peat and dark water among dark conifers and golden
// birches, and it all darkens the farther in he goes. In this order (dressMarsh):
//   layGround   moss or black peat, by the country, by slow noise and by how near
//               the water is; its rim along a shore is one to three tiles wide.
//               Lawn by the city alone
//   layFarBank  the maze's far bank: a wood of spruce, golden birch in stands
//   grow        what each country grows, in place of what the generator set there;
//               its green trees give way to spruce, from GREEN tiles in to DARK
//   growWet     reeds in beds along the water and in its shallows, and dead trunks
//               out in the water of the drowned wood. No rocks: in a ring of water
//               they look like a way across
//   shadeWater  the pack's blue by the city, the darkest shade 144 tiles in
// What somebody put there stays, 4 tiles round it, but the ground under it is the
// land's; nothing is planted on a trail, by a lane or round the pond (CLEARING).
// Every pick is by the tile: its numbers are this file's own, 201 to 242.
// DOM-free, and never part of the game.
import { hash } from '../wilds/rand.js'
import { isWaterSkin } from '../terrain/lib.js'
import { SHADES } from '../data/kaleva-tones.js'
import { distances, patches } from './maze.js'
import { noiseOf, LANE } from './plan.js'
import { isGrowth, clearTree } from './plan-land.js'
import { dirtSkin, grassSkin } from './plan-ground.js'
import { setKind, kindAt, setShade, PEAT, MOSS } from './kaleva-land.js'

const LAWN = 0                              // beside PEAT and MOSS
const NONE = 255
const SPECK = 12, LEVEL = 4, CLEARING = 15
const GREEN = 100, DARK = 160
const REED = 'ow_deco_tallreed', BIRCH = 'ow_tree_birch', SPRUCE = 'ow_tree_spruce', BOGPINE = 'ow_tree_bogpine'
const BOG = new Set(['mire', 'peatbog'])

// A country's ground: peat where `slow` of a slow noise and the rest of a quick
// one come to more than `peat`, the water near by counting `wet` as much as in the
// open bog; else moss, or lawn where the slow noise is under `lawn`.
const GROUND = {
  mire: { slow: 0.62, wet: 1, peat: 0.63, lawn: 0 },
  peatbog: { slow: 0.62, wet: 1, peat: 0.49, lawn: 0 },
  carr: { slow: 0.6, wet: 0.7, peat: 0.62, lawn: 0 },
  birch: { slow: 0.6, wet: 0.6, peat: 0.64, lawn: 0.54 },
  wetmeadow: { slow: 0.6, wet: 0.6, peat: 0.68, lawn: 0.54 },
  drypines: { slow: 0.6, wet: 0.6, peat: 1, lawn: 1 },
}
// how much likelier peat is this near the water: 5 beside it, down to 1 four tiles off
const SOAKED = [0, 0, 0.03, 0.1, 0.17, 0.17]
// by the city all is lawn: the marsh begins along a line that wanders, up to this many tiles in
const CITY = 18

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }

export function dressMarsh(ctx) {
  const { b, plan, ours, seed } = ctx, { w, h } = b
  const ground = (x, y) => b.palette[b.ground[y][x]], prop = (x, y) => (b.prop[y][x] < 0 ? null : b.palette[b.prop[y][x]])
  const wet = (x, y) => isWaterSkin(ground(x, y))
  const water = new Uint8Array(w * h), dry = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) if (wet(i % w, Math.floor(i / w))) water[i] = 1; else dry[i] = 1
  // how far each tile lies from water, and from land
  const land = { n: noiseOf(seed), ground, prop, wet, toWater: distances(water, w), toLand: distances(dry, w), says: (x, y) => plan.at(...plan.tileOf(x, y)) }
  // (each tile it may lay, in turn)
  const each = f => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ours(x, y)) f(x, y, y * w + x) }
  for (const pass of [layGround, layFarBank, grow, growWet, shadeWater]) pass(ctx, land, each)
}

// ---- in order ----
// What lies on each tile (`now`: a ground or a shade of water, NONE where neither
// does), put in order where it `may` change: no spike one tile wide, no patch under
// SPECK tiles, no two that meet in a straight line. Their edges are drawn ragged,
// which hides a step to the side but none of these.
function settle(now, w, may) {
  noSpikes(now, w, may)
  noSpecks(now, w, may)
  unrule(now, w, may)
  noSpecks(now, w, may)
}
const beside = (i, w) => [i - 1, i + 1, i - w, i + w]
// what there is most of on `cells`, but for `kind` and nothing; null for none, or for fewer than `least`
function mostOf(now, cells, kind, least = 1) {
  const n = new Map()
  let most = null
  for (const j of cells) if (now[j] !== undefined && now[j] !== NONE && now[j] !== kind) {
    n.set(now[j], (n.get(now[j]) ?? 0) + 1)
    if (most === null || n.get(now[j]) > n.get(most)) most = now[j]
  }
  return most !== null && n.get(most) >= least ? most : null
}
function noSpikes(now, w, may) {
  for (let round = 0; round < 3; round++) for (let i = 0; i < now.length; i++) if (may[i]) now[i] = mostOf(now, beside(i, w), now[i], 3) ?? now[i]
}
// (a speck gone makes another bigger, or a speck of it: looked at again)
function noSpecks(now, w, may) {
  for (let round = 0, went = 1; went && round < 6; round++) {
    went = 0
    for (const patch of patches(now.map(v => (v === NONE ? 0 : v + 1)), w)) {
      if (patch.length >= SPECK || !patch.every(i => may[i])) continue
      const most = mostOf(now, patch.flatMap(i => beside(i, w)), now[patch[0]])
      if (most === null) continue
      for (const i of patch) now[i] = most
      went++
    }
  }
}
// where two meet in a straight line for more than LEVEL tiles, one goes over to the other side
function unrule(now, w, may) {
  const h = now.length / w
  for (let round = 0; round < 2; round++) for (const [lines, long, along, across] of [[h - 1, w, 1, w], [w - 1, h, w, 1]])
    for (let l = 0; l < lines; l++) for (let k = 0, i = l * across, n = 0, was = null; k < long; k++, i += along) {
      const p = now[i], q = now[i + across], met = p === q || p === NONE || q === NONE ? null : p * 256 + q
      n = met === null ? 0 : met === was ? n + 1 : 1
      was = met
      if (n <= LEVEL) continue
      if (may[i]) now[i] = q; else if (may[i + across]) now[i + across] = p; else continue
      was = null
    }
}

// ---- the ground ----
// What lies on a tile of land by its country alone.
function groundAt(x, y, d, kind, near, n) {
  const { slow, wet, peat, lawn } = GROUND[kind]
  // asked on a bent map whose grid lies askew to the tiles: an edge would run along them
  const X = x + 9 * (n(212, x, y, 1 / 9) - 0.5) + 5 * (n(213, x, y, 1 / 4) - 0.5), Y = y + 9 * (n(214, x, y, 1 / 9) - 0.5) + 5 * (n(215, x, y, 1 / 4) - 0.5)
  const u = 0.83 * X + 0.56 * Y, v = 0.83 * Y - 0.56 * X, broad = n(210, u, v, 1 / 13)
  if (d < CITY * smooth(1.9 * (0.7 * n(218, u, v, 1 / 9) + 0.3 * n(219, u, v, 1 / 4)) - 0.45)) return LAWN
  // a stretch of shore has a rim of moss, the next one of peat; where lawns lie, moss
  const mossy = n(216, x, y, 1 / 22) <= (kind === 'carr' ? 0.46 : 0.4)
  if (near >= 4 || (near > 1 && n(217, u, v, 1 / 4) > (near === 3 ? 0.4 : 0.56))) return mossy || lawn ? MOSS : PEAT
  if (slow * broad + (1 - slow) * n(211, u, v, 1 / 5) + wet * (mossy ? -0.05 * near : SOAKED[near]) > peat) return PEAT
  return broad < lawn * (1 - smooth((d - 130) / 70)) ? LAWN : MOSS
}

function layGround({ b, seed, depth, trail, far }, { n, ground, toWater, says }, each) {
  const { w } = b, now = new Uint8Array(w * b.h).fill(NONE), mine = new Uint8Array(w * b.h)
  // (what lies beside it and is not its own to lay counts as it is)
  for (let y = 0; y < b.h; y++) for (let x = 0; x < w; x++) if (/^ow_(grass|dirt)/.test(ground(x, y)) && !trail(x, y)) now[y * w + x] = kindAt(b, x, y)
  each((x, y, i) => {
    if (now[i] === NONE || b.isBorder(x, y)) return
    mine[i] = 1
    now[i] = far(x, y) ? MOSS : groundAt(x, y, depth(x, y), says(x, y).kind, Math.max(0, 5 - Math.round(toWater[i])), n)
  })
  settle(now, w, mine)
  each((x, y, i) => {
    if (!mine[i]) return
    const grass = ground(x, y).startsWith('ow_grass')
    if (now[i] === PEAT) b.g(x, y, dirtSkin(seed, x, y))
    else if (now[i] === MOSS) b.g(x, y, 'ow_grass_0')
    else if (!grass) b.g(x, y, grassSkin(seed, x, y))
    setKind(b, x, y, now[i])
  })
}

// ---- what grows ----
function layFarBank({ b, plan, may, seed, far }, { n }, each) {
  each((x, y) => {
    if (!far(x, y) || !may(x, y)) return
    const [X, Y] = plan.tileOf(x, y), golden = n(224, x, y, 1 / 15) > 0.66
    b.clearProp(x, y)
    if (hash(seed, X, Y, 201) < 0.44) b.p(x, y, golden && hash(seed, X, Y, 202) < 0.7 ? BIRCH : SPRUCE)
  })
}

function grow({ b, plan, may, seed, depth, trail, far }, { n, prop, wet, says }, each) {
  each((x, y) => {
    if (!may(x, y) || far(x, y) || wet(x, y) || trail(x, y)) return
    const [X, Y] = plan.tileOf(x, y), { kind, way, toPlace } = says(x, y)
    const roll = salt => hash(seed, X, Y, salt), peat = kindAt(b, x, y) === PEAT, stood = prop(x, y)
    if (isGrowth(stood)) {
      if (BOG.has(kind)) clearTree(b, x, y)
      else if (kind === 'birch' && /autumn/.test(stood)) { b.clearProp(x, y); if (!/_top$/.test(stood) || roll(201) < 0.3) b.p(x, y, BIRCH) }
      else if (kind === 'carr' && peat && roll(201) < 0.55) clearTree(b, x, y)
      else if (kind === 'carr' && stood === 'ow_tree_small' && roll(202) < 0.2) b.p(x, y, BIRCH)
      else if (roll(206) < (depth(x, y) - GREEN) / (DARK - GREEN) && /^ow_tree_(small(_\d)?|pine_trunk)$/.test(stood)) { clearTree(b, x, y); b.p(x, y, SPRUCE) }
    }
    if (prop(x, y) || way < LANE || toPlace < CLEARING || !BOG.has(kind)) return
    // bog pines stand together, with open bog between the groups; dead trunks in the blackest of it
    if (!peat && n(222, x, y, 1 / 12) > 0.6 && roll(201) < 0.34) b.p(x, y, BOGPINE)
    else if (kind === 'peatbog' && toPlace > 32 && n(220, x, y, 1 / 8) > 0.65 && roll(201) < 0.13) b.p(x, y, 'ow_deadtree_mire')
  })
}

function growWet({ b, plan, may, seed, trail }, { n, prop, wet, toWater, toLand, says }, each) {
  each((x, y, i) => {
    if (/^ow_rock_water/.test(prop(x, y) ?? '')) { b.clearProp(x, y); b.block(x, y) }
    if (!may(x, y) || trail(x, y)) return
    const [X, Y] = plan.tileOf(x, y), { kind, way, toPlace } = says(x, y), bed = n(230, x, y, 1 / 9), roll = salt => hash(seed, X, Y, salt)
    if (prop(x, y) || toPlace < CLEARING) return
    if (!wet(x, y)) { if (toWater[i] < 1.5 && way >= 3 && bed > 0.6 && roll(231) < 0.5) b.p(x, y, REED, { walkable: true }) }
    else if (kind === 'mire' && toLand[i] < 2.5 && way >= 4 && bed > 0.66 && roll(232) < 0.55) b.p(x, y, REED)
    else if (kind === 'carr' && toLand[i] > 1.5 && toLand[i] < 3.5 && n(204, x, y, 1 / 9) > 0.58 && roll(201) < 0.13) b.p(x, y, 'ow_deadtree_wet')
  })
}

// ---- the water ----
// 0 to 98 tiles in, the darkest from 144 on, less dark where the land is less of a
// bog. The line between two shades wanders (`wander`; it has no hold on the first
// of them, so where the darkening begins wanders by itself, up to START tiles
// farther in); where the water is as dark, or as light, as it gets it is so all over.
const START = 30
function shadeWater({ b, depth }, { n, wet, toLand, says }, each) {
  const { w } = b, now = new Uint8Array(w * b.h).fill(NONE), may = new Uint8Array(w * b.h)
  each((x, y, i) => {
    if (!wet(x, y)) return
    const d = depth(x, y), u = 0.83 * x + 0.56 * y, v = 0.83 * y - 0.56 * x, wander = 1.7 * (n(240, u, v, 1 / 14) - 0.5) + 0.7 * (n(241, u, v, 1 / 4) - 0.5)
    const dark = part => { part = clamp(part, 0, 1); return part + part * (1 - part) * wander }, from = 98 + START * smooth(1.6 * n(242, u, v, 1 / 13) - 0.3)
    may[i] = d >= 98 ? 1 : 0
    now[i] = Math.round(SHADES * dark((d - from) / (144 - from)) * dark(0.4 + 0.7 * says(x, y).boggy))
  })
  settle(now, w, may)
  // (a tile of the shore is drawn as a bank, whose edge to the next is not ragged: as dark as the open water it lies by)
  const open = i => toLand[i] >= 1.5
  each((x, y, i) => {
    if (may[i]) setShade(b, x, y, open(i) ? now[i] : mostOf(now, beside(i, w).filter(open), NONE) ?? now[i])
  })
}
