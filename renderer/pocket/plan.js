// A region's plan as the Wilds' generator asks it (docs: the design "Pocket
// regions by plan"; what the generator asks: the head of
// wilds/planned-piece.js). A plan is a short list of things on a map of the
// region (plan-mountain.js): countries, ranges and their passes, lakes, what is
// built where. The rules here turn it into an answer for any tile, the same for
// a piece and its neighbour. Places are [x, d]: tiles across the region, and
// tiles in from the city.
//
//   lands     every tile belongs to the nearest spot, its neighbours' numbers
//             shared across the border and the two countries' tiles mingled there
//   ridges    rock lifted along a line: full to `w` tiles off it, `h` high
//   gaps      ridges cut through: [x, d, r]
//   ways      lines nothing may shut: no rock, no water, no wood
//   waters    lakes: water within `r` of a line
//   crater    a ring of rock round the place, open towards the city
//   end       how deep in the region closes
//   wet       water closes the region, not rock, and no rock stands in it (such a
//             plan has no crater)
//   maze      (a wet plan's) past the entrance the land is a maze of water, written
//             down as strokes (maze.js), the far bank a dark wood nobody walks in.
//             No trail runs through it but
//   course    the one trail that goes on from the gate, { pts, boards }: two wide
//             along pts, and from depth `boards` to its end boards, in one straight row
//   strip     the entrance (its first T.mouth.length tiles): its two walls, the
//             crags of its gate, groves, a pond
//   mains     what is built, one thing to a piece; small, what lies about
//   monuments the places kept as pictures (monuments.js), by their north-west
//             tiles. One whose text plan marks where its trail comes to is its
//             piece's one thing: the trails meet there. In a wet plan their letters
//             say what is water, whatever the plan would have there
// Lands, ridges, gaps, walls and crags stand on a bent map, less bent in the
// entrance: nothing runs straight, and they come out up to twenty tiles from
// their numbers. The rest comes out where its numbers say.
//
// Rock stands where the Wilds' own mountain noise, lifted, passes 0.54.
//
// Pure in (data, T), everything kept inside the plan made: two plans side by
// side know nothing of each other. DOM-free.
import { PIECE, FRAME } from '../wilds/layout.js'
import { noise2, hash, hashInt } from '../wilds/rand.js'
import { WATER_FIELD, MUD_FIELD } from '../wilds/water-field.js'
import { builtBy, cellBy } from './monuments.js'
import { layMaze } from './maze.js'

// What each kind of land is: the generator's own country, how much its rock is
// lifted (or held down), how much wood is added, and how bare its ground is. Of
// those where no rock stands, how much is bog, too (`boggy`).
const soft = (boggy, trees, country = 'forest') => ({ country, rock: -1, trees, bare: -1, boggy })
const LANDS = {
  meadow: { country: 'forest', rock: -0.30, trees: -0.10, bare: -0.1 },
  pines: { country: 'forest', rock: -0.10, trees: 0.07, bare: 0 },
  golden: { country: 'autumn', rock: -0.08, trees: 0.08, bare: 0 },
  bog: { country: 'marsh', rock: -0.16, trees: 0.02, bare: -0.02 },
  stone: { country: 'mountain', rock: -0.035, trees: -0.07, bare: 0.075 },
  scorched: { country: 'mountain', rock: -0.12, trees: -0.4, bare: 0.4 },
  wetmeadow: soft(0.15, -0.12), drypines: soft(0, 0.09), birch: soft(0.25, 0.05, 'autumn'), carr: soft(0.8, 0.17),
  mire: soft(1, -0.4), peatbog: soft(1, -0.4), reeds: soft(1, -0.4), wildwood: soft(0.8, 0.6),
}
const MASS = { salt: 12, freq: 1 / 18, octaves: 3 }   // terrain.js's mountain noise
const ROCK = 0.54, SOLID = 0.55                       // rock from here; what closes a region is lifted to
const SIDE = 26                                       // rock this far in from either side
// nothing grows this near a kept-open way or a lane
export const LANE = 3.4
// (how near the region's end or side a piece's thing may stand: features.js keeps the same)
const EDGE = 18
const NO_GATE = { road: false, wet: false }
// (no lane, no far bank: a plan without a maze)
const NO_MAZE = { lane: 99, wild: false }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
// how far (x, d) lies from a run of points
function toLine(pts, x, d) {
  let best = Infinity
  if (pts.length === 1) return Math.hypot(x - pts[0][0], d - pts[0][1])
  for (let i = 1; i < pts.length; i++) {
    const [ax, ad] = pts[i - 1], [bx, bd] = pts[i], vx = bx - ax, vd = bd - ad, L = vx * vx + vd * vd
    const t = L ? clamp(((x - ax) * vx + (d - ad) * vd) / L, 0, 1) : 0
    best = Math.min(best, Math.hypot(x - ax - t * vx, d - ad - t * vd))
  }
  return best
}
// where a wall's line, or a trail's, stands across at depth d, eased from point to point
export function acrossAt(pts, d) {
  if (d <= pts[0][1]) return pts[0][0]
  for (let i = 1; i < pts.length; i++) {
    const [ax, ad] = pts[i - 1], [bx, bd] = pts[i]
    if (d <= bd) return ax + (bx - ax) * smooth((d - ad) / (bd - ad))
  }
  return pts.at(-1)[0]
}

// a plan's own noise, by the region's cell (its salts beside the generator's)
export const noiseOf = seed => (salt, x, y, freq) => noise2(seed + salt, x + 5000, y + 5000, { freq, octaves: 2 })

// `monuments`: the places kept as pictures, read (monuments.js readMonument), by
// id; the ones the plan names must be among them.
export function makePlan(data, T, monuments = {}) {
  const { seed, world, end, lands, ridges, gaps, ways, crater, strip } = data
  const MOUTH = T.mouth.length, W = T.deep.along, CLEAR = crater ? 26 : 14   // (no wood this near the place)
  const tileOf = (x, y) => [x + world.X, y + world.Y]
  const pieceOf = (x, y) => {
    const [X, Y] = tileOf(x, y), wx = Math.floor(X / PIECE), wy = Math.floor(Y / PIECE)
    return { wx, wy, lx: X - wx * PIECE, ly: Y - wy * PIECE }
  }
  const noiseAt = (X, Y, { salt, freq, octaves }) => noise2(seed + salt, X, Y, { freq, octaves })
  const n = noiseOf(seed)
  // What is worked out once a tile and kept: the region, its pieces' margins
  // and what a gate looks at (tiles outside are worked out each time asked).
  const M = 2 * PIECE, KW = T.w + 2 * M, KH = T.h + 2 * M
  const kept = f => {
    const memo = new Array(KW * KH)
    return (X, Y) => {
      const x = X - world.X, y = Y - world.Y
      if (x < -M || y < -M || x >= T.w + M || y >= T.h + M) return f(X, Y, x, y)
      return memo[(y + M) * KW + x + M] ??= f(X, Y, x, y)
    }
  }

  const places = (data.monuments ?? []).map(([id, x, d]) => {
    if (!monuments[id]) throw new Error(`plan: the ${id} is not at hand`)
    return { m: monuments[id], ...T.cell(x, d) }
  })
  const pictured = cellBy(places), builtOn = builtBy(places)
  const maze = data.maze ? layMaze(data.maze, { w: T.w, h: T.h, noise: n }) : null

  const spots = lands.map(([kind, x, d]) => ({ kind, x, d, L: LANDS[kind] })), E = new Float64Array(spots.length)
  const crags = [...strip.crags, ...(data.crags ?? [])], waters = [strip.pond, ...data.waters]

  // the nearest kept-open way, on a line that wanders a little
  const wayAt = (x, y, x0, d0) => {
    let way = 99
    const xw = x0 + 9 * (n(10, x, y, 1 / 12) - 0.5), dw = d0 + 9 * (n(11, x, y, 1 / 12) - 0.5)
    for (const w of ways) way = Math.min(way, toLine(w, xw, dw))
    return way
  }
  // whether a lake lies there, its shore ragged
  const lakeAt = (x, y, x0, d0) => {
    const xl = x0 + 7 * (n(8, x, y, 1 / 9) - 0.5), dl = d0 + 7 * (n(9, x, y, 1 / 9) - 0.5)
    return waters.some(w => toLine(w.pts, xl, dl) < w.r)
  }
  const withGroves = (trees, x0, d0) => {
    if (d0 < MOUTH) for (const [gx, gd, r, much] of strip.groves) { const g = Math.hypot(x0 - gx, d0 - gd); if (g < r) trees += much * (1 - (g / r) ** 2) }
    return trees
  }

  // Everything the plan says of a tile, but its rock: which kind of land it is
  // (`kind`), how far its rock is lifted (`lift`), its wood and bareness, how
  // much of it is bog or wood (for the pools), or bog where no rock stands
  // (`boggy`), how far into the solid edge it lies (`rim`, 1 all rock, or water),
  // whether a lake covers it, how far off the nearest kept-open way (`way`), the
  // nearest lane of the maze (`lane`) and the place (`toPlace`) are, and whether
  // it is the maze's far bank (`wild`).
  const at = kept((X, Y, x, y) => {
    const { a: x0, d: d0 } = T.adOf(x, y)
    // the bent map
    const bend = d0 < MOUTH ? 0.3 : Math.min(1, 0.3 + (d0 - MOUTH) / 50)
    const xb = x0 + bend * (46 * (n(1, x, y, 1 / 46) - 0.5) + 14 * (n(2, x, y, 1 / 13) - 0.5))
    const db = d0 + bend * (46 * (n(3, x, y, 1 / 46) - 0.5) + 14 * (n(4, x, y, 1 / 13) - 0.5))
    // the land: the nearest spot's (depth counts for a quarter more), its
    // numbers shared with the others near by
    let first = -1, second = -1
    for (let q = 0; q < spots.length; q++) {
      const e = E[q] = Math.hypot(xb - spots[q].x, (db - spots[q].d) * 1.25)
      if (first < 0 || e < E[first]) { second = first; first = q } else if (second < 0 || e < E[second]) second = q
    }
    const nearest = E[first]
    const kind = second >= 0 && E[second] - nearest < 5 * hash(seed, X, Y, 51) ? spots[second].kind : spots[first].kind
    let sum = 0, lift = 0, trees = 0, bare = 0, bog = 0, wood = 0, boggy = 0
    for (let q = 0; q < spots.length; q++) {
      if (E[q] - nearest > 41) continue
      const w = Math.exp(-(E[q] - nearest) / 9), L = spots[q].L
      sum += w; lift += w * L.rock; trees += w * L.trees; bare += w * L.bare; boggy += w * (L.boggy ?? 0)
      if (L.country === 'marsh') bog += w; else if (L.country !== 'mountain') wood += w
    }
    lift /= sum; trees /= sum; bare /= sum; bog /= sum; wood /= sum; boggy /= sum
    // the region's own edge: the entrance's walls; past it both sides, the end,
    // and the near side but for the gate
    let rim
    if (d0 < MOUTH) rim = 1 - smooth(Math.min(xb - acrossAt(strip.walls.left, db), acrossAt(strip.walls.right, db) - xb) / 9)
    else {
      const l = strip.walls.left.at(-1)[0] + 2, r = strip.walls.right.at(-1)[0] - 2, near = MOUTH - 4
      const beside = xb < l || xb > r ? db - near : Math.min(Math.hypot(xb - l, db - near), Math.hypot(r - xb, db - near)) + 4
      rim = 1 - smooth((Math.min(x0 - SIDE, W - 1 - SIDE - x0, end - db, beside) + 2) / 22)
    }
    if (data.wet) return amongWater({ kind, rim, lift, trees, bare, bog, wood, boggy }, x, y, x0, d0)
    if (rim > 0.999) return { kind, rim, lift: SOLID, trees, bare, bog, wood, boggy, wet: false, way: 99, toPlace: 99, ...NO_MAZE }
    // ranges, cut through at the passes; crags
    let ridge = 0
    for (const g of ridges) {
      const e = toLine(g.pts, xb, db)
      if (e < g.w * 1.7) ridge = Math.max(ridge, g.h * 1.25 * (1 - smooth(e / (g.w * 1.7))) * (0.75 + 0.6 * (n(7, x, y, 1 / 34) - 0.5)))
    }
    for (const [gx, gd, r] of gaps) {
      const e = Math.hypot(xb - gx, (db - gd) * 0.6)
      if (e < r) { ridge *= smooth((e - r * 0.35) / (r * 0.65)); lift -= 0.12 * (1 - smooth(e / r)) }
    }
    for (const [cx, cd, r] of crags) { const e = Math.hypot(xb - cx, db - cd); if (e < r * 1.6) ridge = Math.max(ridge, 0.48 * (1 - smooth(e / (r * 1.6)))) }
    lift += ridge
    // the place stands open, its rock round it
    const notch = Math.abs(x0 - crater.x) < crater.notch.half && d0 > crater.d && d0 < crater.notch.d
    const toPlace = Math.min(Math.hypot(x0 - crater.x, (d0 - crater.d) / crater.flat), notch ? crater.from - 3 : Infinity), e = toPlace + 5 * (n(13, x, y, 1 / 7) - 0.5)
    lift -= 0.5 * (1 - smooth((toPlace - crater.from + 2) / 3))
    if (d0 > crater.past && e >= crater.from) lift += e < crater.to ? 0.6 : e < crater.to + 5 ? 0.25 : 0
    lift = lift * (1 - rim) + rim * SOLID
    const way = wayAt(x, y, x0, d0)
    return { kind, rim, lift, trees: withGroves(trees, x0, d0), bare, bog, wood, boggy, wet: way > 3 && lakeAt(x, y, x0, d0), way, toPlace, ...NO_MAZE }
  })
  // The same of a tile where no rock stands (`land`: what its country says of it).
  // It is water where the rim closes the region, to a ragged edge; past the
  // entrance where the maze has water; elsewhere where a lake lies.
  function amongWater(land, x, y, x0, d0) {
    const way = wayAt(x, y, x0, d0), toPlace = Math.hypot(x0 - data.place.x, d0 - data.place.d)
    let wet, { lane, wild } = NO_MAZE
    if (maze && d0 >= MOUTH && x >= 0 && y >= 0 && x < T.w && y < T.h) {
      const i = y * T.w + x
      // (the far bank keeps off the entrance as it does off the maze's own land)
      wild = maze.wild[i] === 1 && d0 - MOUTH + 10 * (n(83, x, y, 1 / 10) - 0.5) > data.maze.far
      wet = !maze.land[i] && !wild
      if (!wild) lane = maze.lane[i]
    } else wet = way > 3 && lakeAt(x, y, x0, d0)
    if (land.rim + 0.5 * (n(82, x, y, 1 / 10) - 0.5) > 0.5) wet = true
    const letter = pictured(x, y)?.kind
    if (letter && letter !== 'land') wet = letter === 'water'
    if (wet) wild = false
    const { kind, trees } = wild ? { kind: 'wildwood', trees: LANDS.wildwood.trees } : { kind: land.kind, trees: withGroves(land.trees, x0, d0) }
    return { ...land, kind, trees, wet, way: Math.min(way, lane), lane, wild, toPlace }
  }
  // how much of a rock a tile is: the mountain noise, lifted; none on a kept-open way
  const rockAt = kept((X, Y) => {
    if (data.wet) return 0
    const v = at(X, Y), r = noiseAt(X, Y, MASS) + v.lift
    return v.way < 4.5 ? Math.min(r, 0.5) : r
  })
  // `fWater`, `fMud`: the generator's two water fields, asked for only where a pool may lie
  function kindAt(X, Y, fWater, fMud) {
    if (data.wet) return at(X, Y).wet ? 'water' : 'land'
    const v = at(X, Y), r = rockAt(X, Y)
    if (v.wet && v.rim < 0.5 && r < 0.66) return 'water'
    if (r > ROCK) return 'mass'
    // no pool of the generator's own in the entrance, round the place or on a way
    if (T.adOf(X - world.X, Y - world.Y).d < MOUTH || v.toPlace < 30 || v.way < 5) return 'land'
    const dry = r > 0.44 ? 0.5 * (r - 0.44) : 0
    return (v.bog > 0.5 && fMud() > 0.62 + 0.3 * (1 - v.bog) + dry) || (v.wood > 0.6 && fWater() > 0.75 + dry) ? 'water' : 'land'
  }
  const wetAt = (X, Y) => kindAt(X, Y, () => noiseAt(X, Y, WATER_FIELD), () => noiseAt(X, Y, MUD_FIELD)) === 'water'

  // ---- what is built ----
  const key = (wx, wy) => `${wx},${wy}`
  // (a monument's trails meet at its `+`, and the generator builds nothing there)
  const meets = places.filter(({ m }) => m.way).map(({ m, x, y }) => { const { a, d } = T.adOf(x + m.way.dx, y + m.way.dy); return ['bend', a, d, m.id] })
  const mains = new Map(), names = new Map()
  for (const [kind, x, d, name = kind] of [...data.mains, ...meets]) {
    const c = T.cell(x, d), p = pieceOf(c.x, c.y), k = key(p.wx, p.wy)
    if (mains.has(k)) throw new Error(`plan: the ${name} at ${x}, ${d} lies in one piece with the ${names.get(k)}: one thing to a piece`)
    if (Math.min(p.lx, p.ly, PIECE - 1 - p.lx, PIECE - 1 - p.ly) < EDGE) throw new Error(`plan: the ${name} at ${x}, ${d} stands at its piece's edge (cell ${p.lx}, ${p.ly} of ${PIECE}; ${EDGE} in at least)`)
    names.set(k, name)
    mains.set(k, Object.freeze({ kind, x: p.lx, y: p.ly }))
  }
  const has = (wx, wy) => mains.has(key(wx, wy))
  // whether a piece holds nothing but the entrance and what lies before it
  const inStrip = (wx, wy) => {
    const x = wx * PIECE - world.X, y = wy * PIECE - world.Y, m = PIECE - 1
    return [[0, 0], [m, 0], [0, m], [m, m]].every(([dx, dy]) => T.adOf(x + dx, y + dy).d < MOUTH)
  }

  // ---- where the trails cross ----
  // An edge is the E or the S of one piece. A trail crosses it only between two
  // pieces where something is built, where the least rock and water lies across
  // it, and not where a bridge of 8 would not get it over; out of the entrance
  // at strip.gate alone. In a maze that is the only one there is: past it the plan's
  // `course` goes on, and nothing is built there for it to come to.
  const gates = new Map()
  function edge(wx, wy, side) {
    const k = `${wx},${wy},${side}`
    let g = gates.get(k)
    if (!g) gates.set(k, g = Object.freeze({ ...crossing(wx, wy, side), ...NO_GATE }))
    return g
  }
  function crossing(wx, wy, side) {
    const [ox, oy] = side === 'E' ? [wx + 1, wy] : [wx, wy + 1]
    const at0 = 20 + hashInt(seed, wx, wy, side === 'E' ? 321 : 322) % 40
    const near = has(wx, wy), far = has(ox, oy)
    if (inStrip(wx, wy) !== inStrip(ox, oy) && (maze ? near || far : near && far)) {
      const c = T.cell(strip.gate, MOUTH), [X, Y] = tileOf(c.x, c.y), at = side === 'E' ? Y - wy * PIECE : X - wx * PIECE
      return { at, open: at >= FRAME && at < PIECE - FRAME }
    }
    if (maze || !near || !far) return { at: at0, open: false }
    const tile = (o, k) => side === 'E' ? [ox * PIECE + k, wy * PIECE + o] : [wx * PIECE + o, oy * PIECE + k]
    let best = null
    for (let o = 20; o < 60; o++) {
      let cost = 0.12 * Math.abs(o - at0), ok = true
      for (let lane = -1; lane <= 2; lane++) {
        let run = 0
        for (let k = -12; k < 12; k++) {
          const [X, Y] = tile(o + lane, k), wet = wetAt(X, Y)
          if (rockAt(X, Y) > ROCK) cost += 1
          if (wet) cost += 3
          run = wet ? run + 1 : 0
          if (run > 8 || (wet && (k <= -6 || k >= 5))) ok = false
        }
      }
      if (ok && (!best || cost < best.cost)) best = { cost, at: o }
    }
    // (the ranges run across: of the ways along a valley only some carry a trail)
    if (!best) return { at: at0, open: false }
    return { at: best.at, open: best.cost < 26 && (side === 'S' || hash(seed, wx, wy, 77) < 0.6) }
  }

  return {
    data, T, tileOf, pieceOf, at, rockAt, maze,
    // the monuments on the region's map, [{ m, x, y }], (x, y) the north-west tile
    monuments: places,
    // where the entrance's trail runs at depth d, across; null past its end
    trailAt: d => d > strip.trail.at(-1)[1] ? null : acrossAt(strip.trail, d),
    country(X, Y) {
      const c = LANDS[at(X, Y).kind].country
      // (round every rock the ground is the mountain's)
      return c === 'mountain' || rockAt(X, Y) > 0.43 ? 'mountain' : c
    },
    kind: (X, Y, biome, fMass, fWater, fMud) => kindAt(X, Y, () => fWater, () => fMud),
    trees(X, Y) { const v = at(X, Y); return v.toPlace < CLEAR || v.way < LANE ? -1 : v.trees },
    bare(X, Y) {
      const v = at(X, Y)
      if (v.bare > 0.27 || rockAt(X, Y) + v.bare > 0.46) return true
      // (and round the place, to a ragged edge)
      if (!crater || v.toPlace >= 40) return false
      const { a, d } = T.adOf(X - world.X, Y - world.Y)
      return v.toPlace + 22 * (n(62, a, d, 1 / 12) - 0.5) < 27
    },
    gate: (wx, wy, side) => side === 'N' ? edge(wx, wy - 1, 'S') : side === 'W' ? edge(wx - 1, wy, 'E') : edge(wx, wy, side),
    built: (X, Y) => builtOn(X - world.X, Y - world.Y),
    main: (wx, wy) => mains.get(key(wx, wy)) ?? null,
    small(wx, wy) {
      if (inStrip(wx, wy) || !data.small.length) return []
      return Array.from({ length: 1 + hashInt(seed, wx, wy, 78) % 3 }, (_, i) => data.small[hashInt(seed, wx, wy, 790 + i) % data.small.length])
    },
  }
}
