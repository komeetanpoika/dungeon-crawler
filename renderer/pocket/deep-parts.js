// What a Kalevanlinna deep is made of, however its land is laid: by a country's
// own rules (kaleva-strand.js) or by the Wilds' generator following a plan
// (planned-deep.js). In the order they are used:
//   deepBuilder       the deep's builder, its generator and its noise
//   layBeside         plain ground, and round the mouth (mouth.js) the land the
//                     outside map shows there, held shut
//   makeHeld          what stands and must stay as it is: `hold` a cell (`kept`
//                     says whether one lies within 4, or as near as it was held
//                     with), `holdStamp` a landmark's, whose picture the banks'
//                     slant leaves alone too; `keep` a cell bare of all that
//                     stands, though nothing stands there
//   layStamp, markerCells, layPlace
//                     a landmark or a find, a landmark's row of three markers,
//                     the region's place
//   wholeAcross       no tree across the field's edge, which the outside map
//                     would show half of
//   joinLand          the outside's land (kaleva-outside.js layKalevaOutside,
//                     before its edges) laid into the deep where it takes it
//   finishKalevaDeep  the edge art, the cells, their tones, the squares of the places kept as
//                     pictures on theirs (monuments.js), the copper in the rock
//                     round the lock, and every cell of the zone the outside
//                     map's own object (one cell on both maps)
// The land laid (what joinLand and finishKalevaDeep are handed) is
//   { T, b, rng, nearStamp, planned, laid, place, finds, places, blocked, monuments }
// (`planned`: the generator's own passes are run on it at the end; `monuments`:
// [{ m, x, y }], none where there are none). A land the sea draws back from has
// `levels` besides, the same land once for each level of the sea, the first of them
// itself, and each with a `dress(map)` of its own in place of the squares: every
// level is joined and finished as if it were the only one, and what differs from the
// one before it is what an ebb changes (`tides`).
// Every ground variant is picked by the cell's tile on the outside
// (T.toOutside), every edge pass's by its world tile (the builder's origin), so
// what both maps hold is drawn alike.
// Pure in the topology and the country; DOM-free. No country is imported here,
// nor the outside map.
import { MapBuilder, mulberry32, makeNoise, shoreline } from '../terrain/lib.js'
import { stampSandEdge } from '../terrain/beach.js'
import { stampMountainRim, stampGroundEdge } from '../terrain/mountain.js'
import { slopeShores } from '../wilds/shore-art.js'
import { skinBridges } from '../wilds/bridge-art.js'
import { openTops } from '../wilds/over.js'
import { cellsOf } from './outside.js'
import { KALEVA_SEED, REGIONS, MAP, fieldAt, worldOf } from './kaleva.js'
import { MARGIN } from './mouth.js'
import { plainGround, flankKind, layFlank, copyCell, pickH, keepBeds, toneCells } from './kaleva-land.js'
import { stampCells } from './kaleva-chain.js'
import { PAIRS, SMALL_OF } from './kaleva-growth.js'
import { dressMonument } from './monuments.js'
import { veinRock } from './stones.js'

const KEPT = 4
const MARKERS = [3, 5, 7]
export const clampTo = (v, n) => Math.max(0, Math.min(n - 1, v))
export const saltOf = name => KALEVA_SEED * 100 + REGIONS.indexOf(name) * 10
// a deep's noise (its country's fields, growth's tree field among them)
export const deepNoise = name => makeNoise(mulberry32(saltOf(name) + 2))
const onOutside = (X, Y) => X >= 0 && Y >= 0 && X < MAP.w && Y < MAP.h
// whether outside cell (X, Y) lies in a region's zone grown by MARGIN
const inZoneM = (T, X, Y) => { const z = T.zoneBox; return X >= z.X0 - MARGIN && X <= z.X1 + MARGIN && Y >= z.Y0 - MARGIN && Y <= z.Y1 + MARGIN }
// What the deep takes from the outside (joinLand), by outside cell (X, Y) at
// depth d (asked of T when not given), the one rule for the land's laying,
// joinLand and a two-cell thing's other half: none of its own field (0); the
// mouth's flanks (0 <= d < the mouth's length, as far as the outside map
// goes) and the zone's margin beyond the field's far wall, walked as the
// outside walks them (2: the two maps agree on the way as on the looks; what
// of it the deep's mouth does not reach is the outside's own land, which no
// way from the deep leads to); the zone's pad towards the city, shut (1: its
// looks; the zone's own cells are the outside's objects in the end).
function takenOf(T, X, Y, d) {
  if (!onOutside(X, Y) || fieldAt(T.name, X, Y)) return 0
  if (d === undefined) { const p = T.toDeep(X, Y); d = T.adOf(p.x, p.y).d }
  if (d < 0) return inZoneM(T, X, Y) ? 1 : 0
  return d < T.mouth.length || inZoneM(T, X, Y) ? 2 : 0
}

export function deepBuilder(T, name) {
  const b = new MapBuilder(`kaleva-${name}`, 'pocket', 'pocket', T.w, T.h)
  // (a fractional origin would break the lattice's index; an odd offset the
  // water's two pictures, which alternate by x + y)
  const o = T.toOutside(0, 0)
  if (!Number.isInteger(o.X) || !Number.isInteger(o.Y)) throw new Error(`deep-parts: the ${name}'s offset is not whole`)
  if ((T.offset.dx + T.offset.dy) % 2) throw new Error(`deep-parts: the ${name}'s offset is odd in x + y`)
  const wo = worldOf(o.X, o.Y)
  b.origin = { x: wo.X, y: wo.Y }
  return { b, rng: mulberry32(saltOf(name) + 1), noise: deepNoise(name) }
}

// Plain ground over the whole deep, and the land round its mouth: what the deep
// takes from the outside (its barrier laid as the outside lays it, so whatever
// is laid beside it sees what will be there, and all of it held shut until
// joinLand), the pad past that, and beside the mouth past the outside map's end
// that land run on. Hands back two questions of a cell: `ours`, whether it is
// the deep's own and not the outside's; `field`, whether it lies in the mouth's
// field (which both maps hold).
export function layBeside(b, T, country) {
  const { w, h } = T, { length } = T.mouth, { dx, dy } = T.offset
  const taken = new Uint8Array(w * h), inField = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, X = x - dx, Y = y - dy, { d } = T.adOf(x, y)
    b.g(x, y, plainGround(T.name, X, Y))
    // (T.inField, and takenOf with the cell's depth at hand)
    if (d < length && onOutside(X, Y) && fieldAt(T.name, X, Y)) { inField[i] = 1; continue }
    taken[i] = takenOf(T, X, Y, d)
    if (taken[i]) {
      const k = d >= 0 ? flankKind(X, Y) : null
      if (k) layFlank(b, k, x, y, X, Y)
      b.block(x, y)
    } else if (d < 0) country.barrier(b, x, y)   // the pad past what the deep takes: no window shows it
    else if (d < length) {
      // beside the mouth, past the outside map's end: its land at the edge, run on
      const k = flankKind(clampTo(X, MAP.w), clampTo(Y, MAP.h))
      if (k) layFlank(b, k, x, y, X, Y)
      else country.barrier(b, x, y)
    }
  }
  return { ours: (x, y) => b.in(x, y) && taken[y * w + x] === 0, field: (x, y) => b.in(x, y) && inField[y * w + x] === 1 }
}

// What is laid to stay. `nearStamp` (a mask) is a landmark's cells and 3 round
// them (a find's too, in a region without a plan): the slant of the coasts
// leaves their pictures as they are.
//   hold, holdStamp   a cell, and `r` round it kept: clear of all that grows or
//                     stands, and dry
//   holdPlace         a cell of a place kept as pictures (monuments.js), `dry` or
//                     not; and `square` if its floor is its own, so no coast by it
//                     is slanted. (Where the floor is the land's, so are the shores.)
//   keep              the cells from (x0, y0) to (x1, y1) kept clear and no more
// `kept(x, y)`: whether a cell is kept; `bare`: whether it is kept clear and no
// more, so that water may lie there.
export function makeHeld(b) {
  const CLEAR = 2   // (`box` marks with a 1)
  const { w, h } = b, near = new Uint8Array(w * h), nearStamp = new Uint8Array(w * h)
  const box = (mask, x, y, r) => { for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) mask.fill(1, yy * w + Math.max(0, x - r), yy * w + Math.min(w - 1, x + r) + 1) }
  const hold = (x, y, r = KEPT) => { if (b.in(x, y)) box(near, x, y, r) }
  const holdStamp = (x, y, r = KEPT) => { hold(x, y, r); box(nearStamp, x, y, 3) }
  const keep = (x0, y0, x1, y1) => { for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) near[y * w + x] ||= CLEAR }
  const holdPlace = (x, y, dry, square) => { if (dry) hold(x, y, 0); else if (b.in(x, y)) keep(x, y, x, y); if (square && b.in(x, y)) box(nearStamp, x, y, 3) }
  const at = (mask, x, y) => (b.in(x, y) ? mask[y * w + x] : 0)
  return { hold, holdStamp, holdPlace, keep, nearStamp, kept: (x, y) => at(near, x, y) > 0, bare: (x, y) => at(near, x, y) === CLEAR }
}

// One stamp (kaleva-kit.js) centred on (cx, cy). A null cell leaves the cell
// as it is; a skin is a prop, unwalkable when the stamp (or the cell) is
// solid; `ground` lays the skin as the cell's ground, clearing what stood on
// it; `on` lays that skin as the ground under the prop. `mark(x, y)` is told
// every cell of the stamp's box.
export function layStamp(b, stamp, cx, cy, mark) {
  const x0 = cx - Math.floor(stamp.w / 2), y0 = cy - Math.floor(stamp.h / 2)
  for (let y = y0; y < y0 + stamp.h; y++) for (let x = x0; x < x0 + stamp.w; x++) mark(x, y)
  for (const { x, y, spec } of stampCells(stamp, cx, cy)) {
    const skin = typeof spec === 'string' ? spec : spec.skin
    const solid = typeof spec === 'string' ? stamp.solid : (spec.solid ?? stamp.solid)
    if (spec.ground) { b.clearProp(x, y); b.g(x, y, skin); if (solid) b.block(x, y); else b.unblock(x, y) }
    else { if (spec.on) b.g(x, y, spec.on); b.p(x, y, skin, { walkable: !solid }); if (!solid) b.unblock(x, y) }
  }
}

// Where a landmark's row of markers stands: 3, 5 and 7 tiles from its middle
// towards the next, the whole row moved out a tile at a time while any of it
// would fall on the stamp itself (the three racks are 8 long).
export function markerCells(stamp, c, to) {
  const len = Math.hypot(to.x - c.x, to.y - c.y), ux = (to.x - c.x) / len, uy = (to.y - c.y) / len
  const x0 = c.x - Math.floor(stamp.w / 2), y0 = c.y - Math.floor(stamp.h / 2)
  const onStamp = p => p.x >= x0 && p.x < x0 + stamp.w && p.y >= y0 && p.y < y0 + stamp.h
  for (let out = 0; ; out++) {
    const row = MARKERS.map(k => ({ x: Math.round(c.x + (k + out) * ux), y: Math.round(c.y + (k + out) * uy) }))
    if (!row.some(onStamp)) return row
  }
}

// The region's place at { a, d }, as its country builds it (in the deep's own
// axes through T, if it needs them; in a planned region by what a place kept as
// pictures has there, monuments.js cellBy, and by the plan); whatever it changed
// is held. Hands back { id, x, y, points }, and `swim` where its country has one.
export function layPlace(b, T, country, id, { a, d }, hold, pictured, plan) {
  const { w, h } = b, at = { ...T.cell(a, d), a, d }
  const before = { g: b.ground.map(r => r.slice()), p: b.prop.map(r => r.slice()), k: b.walkG.map(r => r.slice()) }
  const points = country.place(b, at, T, pictured, plan)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (b.ground[y][x] !== before.g[y][x] || b.prop[y][x] !== before.p[y][x] || b.walkG[y][x] !== before.k[y][x]) hold(x, y)
  hold(at.x, at.y)
  return { id, x: at.x, y: at.y, points, ...(country.swim && { swim: country.swim(b, at, T) }) }
}

// Nothing two cells tall or wide across the field's edge: the outside takes
// the field's cells alone, and would show half of it. Such a tree stands as
// its small kind on its trunk's cell; anything else of two cells goes.
export function wholeAcross(b, T) {
  // (the field's cells and a row round them: the box of a -1 .. along, d -1 .. length)
  const { along } = T.deep, { length } = T.mouth
  const cs = [T.cell(-1, -1), T.cell(along, -1), T.cell(-1, length), T.cell(along, length)]
  const x0 = Math.max(0, Math.min(...cs.map(c => c.x))), x1 = Math.min(b.w - 1, Math.max(...cs.map(c => c.x)))
  const y0 = Math.max(0, Math.min(...cs.map(c => c.y))), y1 = Math.min(b.h - 1, Math.max(...cs.map(c => c.y)))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const p = b.prop[y][x]
    if (p < 0) continue
    for (const [first, second, dx, dy] of PAIRS) {
      if (b.palette[p] !== first) continue
      const X = x + dx, Y = y + dy
      if (!b.in(X, Y) || b.palette[b.prop[Y][X]] !== second || T.inField(x, y) === T.inField(X, Y)) continue
      b.clearProp(x, y)
      if (SMALL_OF[second]) b.p(X, Y, pickH(SMALL_OF[second], X, Y, 1040))
      else b.clearProp(X, Y)
    }
  }
}

// The outside's land, laid (kaleva-outside.js layKalevaOutside) but its edges
// not yet drawn, into the deep's builder where the deep takes it (takenOf):
// ground, prop and way by skin name. A two-cell thing at the edge of what is
// taken is taken whole, its other half with it.
export function joinLand(land, o) { for (const level of land.levels ?? [land]) joinLevel(level, o) }
function joinLevel({ T, b }, o) {
  const from = o.b
  const done = new Uint8Array(b.w * b.h)
  const take = (X, Y, how) => {
    const p = T.toDeep(X, Y)
    if (!b.in(p.x, p.y) || done[p.y * b.w + p.x]) return false
    copyCell(from, X, Y, b, p.x, p.y, how === 2 ? from.walkG[Y][X] : false)
    done[p.y * b.w + p.x] = 1
    return true
  }
  // (what can be taken lies in the zone's box grown by MARGIN and the
  // mouth's flanks: the box of both, on the outside map)
  const { along } = T.deep, z = T.zoneBox
  const cs = [T.cell(0, 0), T.cell(along - 1, 0), T.cell(0, T.mouth.length - 1), T.cell(along - 1, T.mouth.length - 1)].map(c => T.toOutside(c.x, c.y))
  const X0 = Math.max(0, Math.min(z.X0 - MARGIN, ...cs.map(c => c.X))), X1 = Math.min(MAP.w - 1, Math.max(z.X1 + MARGIN, ...cs.map(c => c.X)))
  const Y0 = Math.max(0, Math.min(z.Y0 - MARGIN, ...cs.map(c => c.Y))), Y1 = Math.min(MAP.h - 1, Math.max(z.Y1 + MARGIN, ...cs.map(c => c.Y)))
  const cells = []
  for (let Y = Y0; Y <= Y1; Y++) for (let X = X0; X <= X1; X++) {
    const how = takenOf(T, X, Y)
    if (how && take(X, Y, how)) cells.push(X, Y)
  }
  for (let i = 0; i < cells.length; i += 2) {
    const X = cells[i], Y = cells[i + 1], p = from.prop[Y][X]
    if (p < 0) continue
    const n = from.palette[p]
    for (const [first, second, dx, dy] of PAIRS) {
      const [PX, PY, other] = n === first ? [X + dx, Y + dy, second] : n === second ? [X - dx, Y - dy, first] : []
      // (an autumn tree's top may stand alone: its small kind)
      if (PX === undefined || !onOutside(PX, PY) || fieldAt(T.name, PX, PY) || from.prop[PY][PX] < 0 || from.palette[from.prop[PY][PX]] !== other) continue
      take(PX, PY, Math.max(1, takenOf(T, PX, PY)))
    }
  }
}

// The deep's edge art, its cells, and the zone's cells taken by reference
// from the finished outside map (kaleva-outside.js finishKalevaOutside): the
// deep, its `map` that of the first level where the land has several, and then
// `tides`: for each level after it what is another cell than on the one before,
// [[tile, cell]], a tile being y * w + x, from the lowest up.
export function finishKalevaDeep(land, outside) {
  const { b: { w, h }, laid, place, finds, places, blocked, monuments = [], levels = [land] } = land, tides = []
  let map = null, last = null
  for (const level of levels) {
    const now = finishLevel(level, outside)
    if (last) tides.push(now.flatMap((row, y) => row.flatMap((cell, x) => (sameCell(last[y][x], cell) ? [] : [[y * w + x, cell]]))))
    map ??= now
    last = now
  }
  // (`monuments` and `tides` only where there are some: a region without them is stored as it was)
  return { map, w, h, laid, place, finds, places, from: 0, blocked, ...(monuments.length && { monuments: monuments.map(({ m, x, y }) => ({ id: m.id, x, y })) }), ...(tides.length && { tides }) }
}
function sameCell(a, b) {
  if (a === b) return true
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}

// One level of it as a map.
function finishLevel({ T, b, rng, nearStamp, planned, monuments = [], dress }, outside) {
  const { w, h } = b
  // ---- edge art (each pass does nothing where its ground is absent, and none
  // draws on the strand's own grounds or by them) ----
  keepBeds(b, () => {
    stampMountainRim(b, rng)
    stampGroundEdge(b)
    stampSandEdge(b)
    shoreline(b)
    // coasts slanted as the Wilds draws them (a pool's or the sea's), but a
    // landmark keeps its picture: what the slant changed there goes back to
    // square, with what joins it close by
    const square = b.ground.map(r => r.slice())
    slopeShores(b, { X0: b.origin.x, Y0: b.origin.y })
    const changed = (x, y) => b.in(x, y) && b.ground[y][x] !== square[y][x]
    const back = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (changed(x, y) && nearStamp[y * w + x] === 1) back.push([x, y])
    while (back.length) {
      const [x, y] = back.pop()
      b.ground[y][x] = square[y][x]
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
        if (changed(x + dx, y + dy) && nearStamp[(y + dy) * w + x + dx] === 1) back.push([x + dx, y + dy])
    }
    // the generator's bridges get their planks
    if (planned) skinBridges(b, { X0: b.origin.x, Y0: b.origin.y })
  })

  // (what is built gets its tops one walks under before the zone's cells come in:
  // the city's are opened already)
  const map = cellsOf(b)
  toneCells(map, b)
  if (planned) openTops(map)
  if (dress) dress(map)
  else for (const { m, x, y } of monuments) dressMonument(map, m, x, y)
  // (from the foot of the lock's eagle, four tiles north of its door)
  const lock = monuments.find(({ m }) => m.id === 'lock')
  if (lock) veinRock(map, lock.x + 20, lock.y + 18, KALEVA_SEED)
  // the zone: the outside's own cells
  const z = T.zoneBox
  for (let Y = z.Y0; Y <= z.Y1; Y++) for (let X = z.X0; X <= z.X1; X++) {
    const p = T.toDeep(X, Y)
    if (p.x >= 0 && p.y >= 0 && p.x < w && p.y < h) map[p.y][p.x] = outside.map[Y][X]
  }
  return map
}
