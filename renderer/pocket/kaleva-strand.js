// The strand, the Kalevanlinna map's southern region, as the game's tiles: what
// its plan (plan-strand.js) and the rules after it (strand-land.js, strand-cliffs.js,
// strand-dress.js) lay.
//   - the ground: its own go by the skin of the game's own ground next to them and a
//     kind (kaleva-land.js, data/strand-beds.js), grass and earth are the game's
//   - under people (`lies`): the sides of its cliffs, the foot of a tall rock, the ground of a
//     place's picture, what lies flat, and the shade before the foot of what stops him
//   - over people (`overlay`, `over`): what stands, the tall rocks, the places and the bushes
//     on the cliffs (strand-edge.js)
//   - where waves come ashore (strand-waves.js), and the foam where they break on rock
// A square that shows one picture alone goes by that picture's own name; what is painted
// over another, and all of a cliff or a tall rock, is on the strand's own sheet of squares
// (assets/kaleva/strand-squares.png, 'tide_<n>'); that foam is on another (strand-spray.png).
// Its entrance, an islet of pines joined to the city's shore, is set tiles (strip.js), or as strand-wood.js lays it.
// Pure in the plan and the pictures; DOM-free, and never part of the game.
import { RANKS, plainFor } from '../data/strand-beds.js'
import { THINGS, SHADES, thingSquare } from '../data/strand-things.js'
import { squareName } from '../data/monuments.js'
import { KALEVA_SEED } from './kaleva.js'
import { CHAINS } from './kaleva-chain.js'
import { deepBuilder, layBeside, wholeAcross } from './deep-parts.js'
import { grassSkin, dirtSkin } from './plan-ground.js'
import { kindFor, setKind, setWater } from './kaleva-land.js'
import { hidesOf } from './monuments.js'
import { W, deckOf } from './plan-strand.js'
import { layStrandParts, sortOf } from './strand-dress.js'
import { LAND } from './strand-land.js'
import { TALL, RUN } from './strand-cliffs.js'
import { rnd } from './strand-noise.js'
import { wavesOf } from './strand-waves.js'
import { layStrip } from './strip.js'
import { PX, makeSheet, squareOf, laidOver } from './strand-squares.js'
import { bushesOn, footOf, half, waterline, makeSpray } from './strand-edge.js'
import { CRASH } from '../render/waves.js'

const BROAD = 4, BROAD_THING = 200      // what is this many tiles wide opens as one round whoever is behind it; its number
const AMONG = ['grass']                 // people stand among the lowest blades of beach grass
// the sheet of the cliffs' sides (assets/kaleva/strand-cliffs.png): for each of the grounds that may lie on one TALL rows and one more, for
// what of its foot reaches out into the water; the pieces side by side, RUN tiles each, so many of every sort (strand-cliffs.js PIECES)
const CLIFF_TOPS = ['grass', 'heath', 'rock', 'salt'], CLIFF_ROWS = TALL + 1
const CLIFF_PIECES = { whole: [0, 6], west2: [6, 2], west1: [8, 2], wests: [10, 2], east1: [12, 2], east2: [14, 2], easts: [16, 2] }   // the first, how many

// Its land (deep-parts.js); `squares` and `spray` its two sheets.
// `monuments`, `rocks`, `things`, `cliffs` and `strip` as strand-dress.js layStrandParts takes them; `waves` the sheet of its waves.
function lay(T, files) {
  const strand = layStrandParts(files), { plan, shore: { bed }, open } = strand, squares = makeSheet(), spray = makeSpray(files.waves)
  const at = ([x, y]) => { const { a, d } = T.adOf(x, y); return { a, d } }
  const names = CHAINS[T.name], stops = [...names.marks.map(([id]) => at([plan.places[id].x, plan.places[id].y])), at(plan.pier.to)]
  const laid = { marks: names.marks.map(([id, name], i) => ({ id, name, ...stops[i], to: { ...stops[i + 1] } })), place: stops.at(-1) }
  const { b, rng } = deepBuilder(T, T.name), { ours } = layBeside(b, T, country)
  const own = (x, y) => ours(x, y) && T.adOf(x, y).d >= T.mouth.length      // past the entrance
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) {
    if (!own(x, y)) continue
    const i = y * W + x
    layGround(b, T, x, y, RANKS[bed[i]])
    if (open[i]) b.unblock(x, y)
    else b.block(x, y)
  }
  layStrip(b, strand.entrance)
  wholeAcross(b, T)
  const dressed = dressing(strand, own), place = { ...placeOf(strand, names.placeId), ...movesOf(strand), lights: lightsOf(strand, dressed) }
  for (const layer of ['under', 'over']) for (const [, s] of [...dressed[layer]].sort((p, q) => p[0] - q[0])) s.name ??= squares.add(s.dots)
  const stands = standing(strand), foam = { breaks: (x, y, ends) => spray.add(dressed.feet.get((y - 1) * W + x), CRASH + ends), beside: west => spray.add(half(west), SOUTH) }
  return {
    T, b, rng, nearStamp: new Uint8Array(T.w * T.h), planned: false, laid, place, finds: [], places: [], blocked: [], monuments: strand.places, squares, spray,
    dress: (map, outside) => {
      dress(map, dressed)
      place.waves = wavesOf(map, (x, y) => stands[y * W + x] === 1, foam)
      place.outer = outerWaves(T, outside)
    },
  }
}
// The waves on the outside map past what both maps hold, on the rest of its lagoon (lagoon.js), by the strand's own tiles.
function outerWaves(T, outside) {
  const all = wavesOf(outside, (x, y) => /_stone_/.test(outside[y][x].overlay ?? '')), { dx, dy } = T.offset, out = []
  for (let i = 0; i < all.length; i += 3) if (all[i + 2] >= 2 * T.zoneBox.Y1) out.push(all[i], all[i + 1] + 2 * dx, all[i + 2] + 2 * dy)
  return out
}
const country = { name: 'strand', barrier: setWater, lay }
export { country as strand }

// One tile's ground
function layGround(b, T, x, y, ground) {
  const { X, Y } = T.toOutside(x, y)
  if (ground === 'grass') b.g(x, y, grassSkin(KALEVA_SEED, X, Y))
  else if (ground === 'earth') b.g(x, y, dirtSkin(KALEVA_SEED, X, Y))
  else { b.g(x, y, plainFor(ground, x, y)); setKind(b, x, y, kindFor(ground)) }
}
const SOUTH = 3                         // the column of the waves' sheet for a beach that looks south: land to the north-west and the north-east
// the tiles on which rock stands: a cliff's side, a tall rock's foot
function standing({ face, rocks }) {
  const out = Uint8Array.from(face, v => (v ? 1 : 0))
  for (const r of rocks) for (const c of r.cells) if (c.kind === 'stop') out[(r.y + c.dy) * W + r.x + c.dx] = 1
  return out
}

// The region's place, the end of its pier.
function placeOf({ plan }, id) {
  const { from, to } = plan.pier
  return { id, x: to[0], y: to[1], points: [{ label: 'pier end', x: to[0], y: to[1] }, { label: 'pier bank', x: from[0], y: from[1] }] }
}
// what moves there (kaleva-shore.js): flocks of gulls [x, y]; seals [id, x, y, u, v], the tile of its picture's corner and
// that of the water it slips into; the middle of the whirl
const movesOf = ({ plan, seals, gulls }) => ({ gulls, seals: seals.map(({ id, x, y, to }) => [id, x, y, ...to]), whirl: plan.whirl })
// what gives light, [kind, X, Y], in dots of the land
function lightsOf({ plan, places }, { over }) {
  return plan.lights.map(([kind, id, dx, dy]) => {
    const { x, y } = places.find(p => p.id === id), X = x * PX + dx, Y = y * PX + dy
    if (!over.has(Math.floor(Y / PX) * W + Math.floor(X / PX))) throw new Error(`kaleva-strand: nothing the ${kind} on ${X},${Y} could hang on`)
    return [kind, X, Y]
  })
}

// ---- what lies and what stands on its tiles ----
// { under, over, feet }: the first two each a Map by tile of { dots, name }, `name` that of the picture it is, null when it is more than
// one, or has no name; and of what stands { thing, low }; `feet` by tile how far the foot of rock goes there (strand-edge.js)
function dressing(strand, own) {
  const { plan, shore: { kind, bed }, face, cliffs, places, rocks, things, sheet, cliffSheet } = strand, under = new Map(), over = new Map()
  const put = (tiles, x, y, dots, name, more) => {
    if (!dots.some(Boolean)) return
    if (!own(x, y)) throw new Error(`kaleva-strand: ${name ?? 'a square'} on ${x},${y}, which is not the strand's own`)
    const i = y * W + x, was = tiles.get(i)
    tiles.set(i, was ? { ...was, ...more, dots: laidOver(was.dots, dots), name: null } : { ...more, dots, name })
  }

  // the cliffs: no piece twice running, and a dark line where rock ends beside water, or beside higher ground
  for (const cliff of cliffs) {
    let was = -1
    for (const { x, y, top, piece } of cliff) {
      const [first, n] = CLIFF_PIECES[piece], row = CLIFF_TOPS.indexOf(RANKS[top]) * CLIFF_ROWS
      if (row < 0) throw new Error(`kaleva-strand: no cliff has ${RANKS[top]} on it`)
      let is = first + Math.floor(rnd(x, y, plan.seed + 700) * n)
      if (is === was) is = first + (is - first + 1) % n
      was = is
      const turf = squareOf(cliffSheet, 0, row)[0], line = RANKS[top] === 'salt' ? BLUE : DARK
      for (let k = 0; k < CLIFF_ROWS; k++) for (let u = 0; u < RUN; u++) {
        const X = x + u, Y = y - TALL + 1 + k, dots = squareOf(cliffSheet, is * RUN + u, row + k)
        for (const [edge, side] of [[0, -1], [PX - 1, 1]]) if (u === (side < 0 ? 0 : RUN - 1) && !face[Y * W + X + side]) lineOn(dots, edge, turf, line)
        put(under, X, Y, dots, null)
      }
    }
  }
  // the lowest row of a tall rock lies like them, for whoever stands before it is before it from head to foot
  const lows = new Map(rocks.map(r => [r, lowest(r)]))
  for (const [r, rows] of lows) rows.forEach((from, u) => { for (let v = from; v < r.h; v++) put(under, r.x + u, r.y + v, squareOf(r.picture, u, v), null) })
  // how their feet go, and the line the water draws round them
  const stood = [...cliffs.flat().flatMap(({ x, y }) => Array.from({ length: RUN }, (_, u) => y * W + x + u)), ...rocks.flatMap(r => r.cells.filter(c => c.kind === 'stop' && c.dy === lows.get(r)[c.dx]).map(c => (r.y + c.dy) * W + r.x + c.dx))]
  const feet = new Map(stood.map(i => [i, footOf(under, i % W, Math.floor(i / W))]))
  waterline(under, stood, bed, (x, y, dots) => put(under, x, y, dots, null))
  // (the pier stands over the sea, its shade on the water by it)
  const deck = new Set(deckOf(plan).flatMap(([x, y]) => [-1, 0, 1, 2].map(v => (y + v) * W + x)))
  for (const { id, m, x, y } of places) for (const c of m.cells) {
    const X = x + c.dx, Y = y + c.dy, i = Y * W + X
    if (c.lies && (kind[i] === LAND || (id === 'pier' && deck.has(i)))) put(under, X, Y, squareOf(m.ground, c.dx, c.dy), c.lies)
  }
  const fromSheet = (x, y, col, row) => put(under, x, y, squareOf(sheet, col, row), thingSquare(col, row))
  for (const { id, x, y } of things) {
    const { at: [col, row], w, h, flat, foot } = THINGS[id]
    if (flat) for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) fromSheet(x + u, y + v, col + u, row + v)
    else if (foot.some(letters => letters.includes('#'))) for (let u = 0; u < w; u++) fromSheet(x + u, y + h - 1, SHADES[w][0] + u, SHADES[w][1])
  }

  // what stands, from the back to the front: each place's own numbers, a tall rock's by its cells, a broad thing's by its turn
  const stand = [
    ...places.map(({ id, m, x, y }) => ({ x, y, w: m.w, h: m.h, cells: m.cells, square: (u, v) => { const c = m.cells.find(q => q.dx === u && q.dy === v); return c?.stands ? [squareOf(m.parts.picture, u, v), squareName(id, 's', u, v)] : null } })),
    ...rocks.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h, cells: r.cells, square: (u, v) => (v < lows.get(r)[u] ? [squareOf(r.picture, u, v), null] : null) })),
    ...bushesOn(strand, under, cliffSheet),
    ...things.flatMap(({ id, x, y }, n) => {
      const { at: [col, row], w, h, flat } = THINGS[id]
      return flat ? [] : [{ x, y, w, h, among: AMONG.includes(sortOf(id)), number: w >= BROAD ? BROAD_THING + n : undefined, square: (u, v) => [squareOf(sheet, col + u, row + v), thingSquare(col + u, row + v)] }]
    }),
  ].sort((a, b) => a.y + a.h - b.y - b.h || a.x - b.x)
  for (const { x, y, w, h, cells, among, number, square } of stand) {
    const things = cells && new Map(cells.map(c => [c.dy * W + c.dx, c.thing]))
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const s = square(u, v), thing = things ? things.get(v * W + u) : number
      if (s) put(over, x + u, y + v, s[0], s[1], { low: !!among && v === h - 1, ...(thing !== undefined && { thing }) })
    }
  }
  return { under, over, feet }
}
// The row of a tall rock's foot, by columns; where a column has none the lower one beside it, and with none there either the one after its last
function lowest({ w, h, cells }) {
  const foot = Array.from({ length: w }, (_, u) => Math.max(-1, ...cells.filter(c => c.kind === 'stop' && c.dx === u).map(c => c.dy)))
  return foot.map((v, u) => { const row = v < 0 ? Math.max(foot[u - 1] ?? -1, foot[u + 1] ?? -1) : v; return row < 0 ? h : row })
}
// put on its finished tiles
function dress(map, { under, over }) {
  for (const [i, { name }] of under) map[Math.floor(i / W)][i % W].lies = name
  for (const [i, { dots, name, thing, low }] of over) {
    const cell = map[Math.floor(i / W)][i % W], hides = hidesOf({ width: PX, pixels: new Uint8Array(dots.buffer, dots.byteOffset, dots.byteLength) }, 0, 0)
    cell.overlay = name
    if (low) continue
    cell.over = true
    if (hides !== undefined) cell.hides = hides
    if (thing !== undefined) cell.thing = thing
  }
}

// a dark line down one column of a square, where that is rock: neither clear nor the ground on top, which is the first dot of its rows on the sheet
const DARK = 0xff31263f, BLUE = 0xff8f6f4c      // #3f2631; #4c6f8f under salt
function lineOn(dots, column, turf, line) {
  for (let v = 0; v < PX; v++) { const i = v * PX + column; if (dots[i] && dots[i] !== turf) dots[i] = line }
}
