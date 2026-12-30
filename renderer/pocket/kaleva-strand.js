// The strand, the Kalevanlinna map's southern region, as the game's tiles: what
// its plan (plan-strand.js) and the rules after it (strand-land.js, strand-heights.js,
// strand-dress.js) lay, once for each of the six levels of its sea. deep-parts.js
// finishes each of them as if it were the only one; what differs from the one before
// is what an ebb changes.
//   - the ground: its own go by the skin of the game's own ground next to them and a
//     kind (kaleva-land.js, data/strand-beds.js), grass and earth are the game's
//   - under people (`lies`): the sides of its heights, the ground of a place's picture,
//     what lies flat, and the shade before the foot of what stops him
//   - over people (`overlay`, `over`): what stands, the tall rocks and the places, as
//     much of each as is out of the water
// A square that shows one picture alone goes by that picture's own name; what is painted
// over another, or cut by the sea, is on the strand's own sheet of squares
// (assets/kaleva/strand-squares.png, 'tide_<n>').
// Its entrance lies in the mouth's field, which both maps hold: set tiles (strip.js), or as
// strand-wood.js lays it, the same at every level.
// Pure in the plan and the pictures; DOM-free, and never part of the game.
import { RANKS, plainFor } from '../data/strand-beds.js'
import { THINGS, SHADES, thingSquare } from '../data/strand-things.js'
import { squareName } from '../data/monuments.js'
import { KALEVA_SEED } from './kaleva.js'
import { CHAINS } from './kaleva-chain.js'
import { deepBuilder, layBeside } from './deep-parts.js'
import { grassSkin, dirtSkin } from './plan-ground.js'
import { kindFor, setKind, setWater } from './kaleva-land.js'
import { hidesOf } from './monuments.js'
import { spread } from './maze.js'
import { STRAND, W, ORDER, deckOf, zoneOf } from './plan-strand.js'
import { layStrandParts, sortOf, standsAt } from './strand-dress.js'
import { layStrip } from './strip.js'
import { makeSheet } from './strand-sides.js'
import { rockAt } from './strand-rocks.js'

const PX = 16, LEVELS = 6
const BROAD = 4, BROAD_THING = 200      // what is this many tiles wide opens as one round whoever is behind it; its number
const AMONG = ['grass']                 // people stand among the lowest blades of beach grass

// Its land at each level (deep-parts.js), the first of them the land itself; `squares` its sheet.
// `monuments`, `rocks`, `things` and `strip` as strand-dress.js layStrandParts takes them.
function lay(T, files) {
  const strand = layStrandParts(files), { plan, shore: { step, bed } } = strand, squares = makeSheet(), levels = []
  const at = ([x, y]) => { const { a, d } = T.adOf(x, y); return { a, d } }
  const names = CHAINS[T.name], stops = [...names.marks.map(([id]) => at([plan.places[id].x, plan.places[id].y])), at(plan.pier.to)]
  const laid = { marks: names.marks.map(([id, name], i) => ({ id, name, ...stops[i], to: { ...stops[i + 1] } })), place: stops.at(-1) }
  const place = { ...placeOf(strand, names.placeId), ...movesOf(strand) }
  let own
  for (let k = 0; k < LEVELS; k++) {
    const { b, rng } = deepBuilder(T, T.name), { ours } = layBeside(b, T, country), open = strand.openAt(k)
    own = (x, y) => ours(x, y) && T.adOf(x, y).d >= T.mouth.length      // past the entrance
    for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) {
      if (!own(x, y)) continue
      const i = y * W + x
      layGround(b, T, x, y, step[i] <= k ? RANKS[bed[i]] : 'sea')
      if (open[i]) b.unblock(x, y)
      else b.block(x, y)
    }
    layStrip(b, strand.entrance)
    levels.push({
      T, b, rng, nearStamp: new Uint8Array(T.w * T.h), planned: false, laid, place, finds: [], places: [], blocked: [],
      monuments: strand.places, dress: map => dress(map, dressed[k]),
    })
  }
  // (named tile by tile, the levels of each side by side: they differ little, and the picture of them all is a tenth smaller)
  const dressed = levels.map((_, k) => dressing(strand, k, own))
  place.lights = lightsOf(strand, dressed)
  for (const layer of ['under', 'over']) for (let i = 0; i < W * T.h; i++) for (const d of dressed) { const s = d[layer].get(i); if (s) s.name ??= squares.add(s.dots) }
  return { ...levels[0], levels, squares }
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

// The region's place, the end of its pier; and where each ebb is set off, and what the view goes over then: `zones` in
// tiles and parts of them, `ways` lists of tiles, y * w + x, from the landmark he is at to the next one, the last of them
// from the pier right over the bay to the beach he came by.
function placeOf({ plan, heights, openAt }, id) {
  const { from, to } = plan.pier, tile = ([x, y]) => y * W + x, open = openAt(LEVELS - 1), beach = [plan.start[0], 173]
  const shortest = (a, b) => { const { d, from: via } = spread(open, W, [tile(b)]); if (d[tile(a)] === Infinity) throw new Error(`kaleva-strand: no way from ${a} to ${b}`); const out = []; for (let i = tile(a); i >= 0; i = via[i]) out.push(i); return out }
  const ways = [...heights.ways.slice(1).map(way => [...way].reverse()), [...shortest(to, plan.home), ...shortest(plan.home, beach).slice(1)]]
  return { id, x: to[0], y: to[1], points: [{ label: 'pier end', x: to[0], y: to[1] }, { label: 'pier bank', x: from[0], y: from[1] }], ways, zones: ORDER.map(name => zoneOf(name, plan)) }
}
// what moves there (kaleva-shore.js), each with the level of the sea it is there from: flocks of gulls [x, y, from]; seals
// [id, x, y, from, u, v], the tile of its picture's corner and that of the water it slips into; the middle of the whirl
const movesOf = ({ plan, seals, gulls }) => ({ gulls, seals: seals.map(({ id, x, y, from, to }) => [id, x, y, from, ...to]), whirl: plan.whirl })
// what gives light, [kind, X, Y, from], in dots of the land: from the level on at which what it hangs on is seen
function lightsOf({ plan, places }, dressed) {
  return plan.lights.map(([kind, id, dx, dy]) => {
    const { x, y } = places.find(p => p.id === id), X = x * PX + dx, Y = y * PX + dy, from = dressed.findIndex(({ over }) => over.has(Math.floor(Y / PX) * W + Math.floor(X / PX)))
    if (from < 0) throw new Error(`kaleva-strand: nothing the ${kind} on ${X},${Y} could hang on`)
    return [kind, X, Y, from]
  })
}

// ---- what lies and what stands on its tiles at level k ----
// { under, over }, each a Map by tile of { dots, name }: `name` that of the picture it is, null when it is more than one, or is
// cut; and of what stands { thing, low }
function dressing(strand, k, own) {
  const { plan, shore, painted, places, rocks, things, sheet } = strand, under = new Map(), over = new Map()
  const put = (tiles, x, y, dots, name, more) => {
    if (!dots.some(Boolean)) return
    if (!own(x, y)) throw new Error(`kaleva-strand: ${name ?? 'a square'} on ${x},${y}, which is not the strand's own`)
    const i = y * W + x, was = tiles.get(i)
    tiles.set(i, was ? { ...was, ...more, dots: laidOver(was.dots, dots), name: null } : { ...more, dots, name })
  }

  for (const [i, dots] of painted[k].squares) put(under, i % W, Math.floor(i / W), dots, null)
  // (the pier stands over the sea, its shade on the water by it)
  const deck = new Set(deckOf(plan).flatMap(([x, y]) => [-1, 0, 1, 2].map(v => (y + v) * W + x)))
  for (const { id, m, x, y } of places) for (const c of m.cells) {
    const X = x + c.dx, Y = y + c.dy, i = Y * W + X
    if (c.lies && (shore.step[i] <= k || (id === 'pier' && deck.has(i)))) put(under, X, Y, squareOf(m.ground, c.dx, c.dy), c.lies)
  }
  const fromSheet = (x, y, col, row) => put(under, x, y, squareOf(sheet, col, row), thingSquare(col, row))
  for (const { id, x, y, from } of things) if (from <= k) {
    const { at: [col, row], w, h, flat, foot } = THINGS[id]
    if (flat) for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) fromSheet(x + u, y + v, col + u, row + v)
    else if (foot.some(letters => letters.includes('#'))) for (let u = 0; u < w; u++) fromSheet(x + u, y + h - 1, SHADES[w][0] + u, SHADES[w][1])
  }

  // (each place's own numbers, a tall rock's by its cells, a broad thing's by its turn)
  const numbers = new Map([...places.map(p => [p.id, p.m]), ...rocks.map(r => [r, r])].map(([key, { cells }]) => [key, new Map(cells.map(c => [c.dy * W + c.dx, c.thing]))]))
  const turn = new Map(things.map((t, n) => [t.y * W + t.x, BROAD_THING + n])), isPlace = new Set(places.map(p => p.id))
  const stand = [...standsAt(strand, k), ...rocks.map(rock => ({ ...rock, rock, picture: rockAt(rock, shore, k), whole: false }))].sort((a, b) => a.y + a.h - b.y - b.h || a.x - b.x)
  for (const { id, rock, x, y, w, h, picture, whole } of stand) for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const of = rock ?? id, known = numbers.get(of), [col, row] = known ? [u, v] : [THINGS[id].at[0] + u, THINGS[id].at[1] + v]
    const thing = known ? known.get(v * W + u) : w >= BROAD ? turn.get(y * W + x) : undefined
    put(over, x + u, y + v, squareOf(picture, u, v), !whole ? null : isPlace.has(id) ? squareName(id, 's', u, v) : thingSquare(col, row), { thing, low: v === h - 1 && !known && AMONG.includes(sortOf(id)) })
  }

  return { under, over }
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

// a tile of a picture as 256 dots, each the four bytes of its colour in one number
function squareOf({ width, pixels }, col, row) {
  const dots = new Uint32Array(PX * PX), to = new Uint8Array(dots.buffer)
  for (let v = 0; v < PX; v++) { const i = ((row * PX + v) * width + col * PX) * 4; to.set(pixels.subarray(i, i + PX * 4), v * PX * 4) }
  return dots
}
// one square over another: what is half clear, as a shade, darkens what is there
function laidOver(low, top) {
  const out = low.slice()
  for (let i = 0; i < out.length; i++) {
    const a = top[i] >>> 24, was = out[i]
    if (a === 255 || (a && !(was >>> 24))) out[i] = top[i]
    else if (a) { const q = a / 255, mix = s => Math.round((was >> s & 255) * (1 - q) + (top[i] >> s & 255) * q); out[i] = ((was >>> 24) << 24 | mix(16) << 16 | mix(8) << 8 | mix(0)) >>> 0 }
  }
  return out
}
