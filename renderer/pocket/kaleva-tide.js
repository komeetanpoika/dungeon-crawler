// The level of the strand's sea in the running game (the Kalevanlinna map's third region).
// The land is stored with the sea in, and for each of the five ebbs with the tiles it
// changes (land-file.js `tides`); here they are put on the map, the depths of the water at
// a level worked out, and what the painter of the ground (render/beds.js) is to paint
// handed to it. Also how far he sees there. DOM-free.
import { distanceSteps } from './distance.js'
import { askew, ease } from './strand-noise.js'
import { rankOf } from '../data/strand-beds.js'
import { SIGHT } from '../wilds/desert.js'
import { markTileDirty } from '../systems/tile-dirty.js'

const NEVER = 99
// the sea's own run of numbers; where it is at its saltiest, and how far that reaches: at the end of the pier
const SEED = 7373, INK = { x: 206, y: 354, r: 40 }
// The entrance is the same at every level: down to this row the depths are those of the first, and from there
// they pass into the level's own over so many rows.
const ENTRANCE = 146, PASSES = 12
// The city's water is drawn by the look: its fifth shade in the open, two paler ones by a shore
// (data/scenery-water.js). Beside it the sea is the same, and still; it grows darker from this row south.
const CITY = 4.5, DARKER = 128, DEEPEST = 6.9

const smooth = t => ease(Math.max(0, Math.min(1, t)))
// (a plain loop: Uint8Array.from with a function costs ten times as much)
const marks = (n, is) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = is(i) ? 1 : 0; return a }
const isWater = c => c.bed ? c.bed === 'sea' : /^ow_(water|pond_|shore_|mud_)/.test(c.skin ?? '')
const isPlain = c => c.skin === 'ow_water_0' || c.skin === 'ow_water_1'
// one of the tall rocks, its foot in the water (pocket/strand-rocks.js: their numbers)
const isRock = c => !!c.over && c.thing >= 100 && c.thing < 200

// The tide of the strand's deep `R` (land-file.js `inside`): { map, w, h, level, sea, next, place, ways, zones }. `sea` is
// { w, h, depth, ink, calm } at its level, `next` the same for the level after, null until it has been worked out.
// `ways` and `zones` are the land's own, [n - 1] for ebb n. Nothing is worked out here: that is done a little a frame
// (workTide), and what is left of it at once when somebody asks for `sea`.
export function makeTide({ map, w, h, tides, place }) {
  return {
    map, w, h, level: 0, next: null, place, ways: place.ways, zones: place.zones, tides, turned: 0, kept: null, edge: null, views: null, job: null, shape: null, first: null, joins: null,
    get sea() { if (!this.kept) workTide(this, Infinity, () => 0, true); return this.kept },
  }
}

// Some of the work on the depths of the tide's level, then on those of the next and on when the edge of the sea
// passes there, `ms` or so: true when there is no more to do. (`own`: its own level's depths alone.)
export function workTide(tide, ms, now = () => performance.now(), own = false) {
  const t0 = now()
  do {
    const to = tide.level + 1, more = !own && tide.level < tide.tides.length
    const [what, k, steps] = !tide.kept ? ['kept', tide.level, seaSteps] : more && !tide.next ? ['next', to, seaSteps] : more && tide.edge?.to !== to ? ['edge', to, edgeSteps] : []
    if (!what) return true
    if (tide.job?.k !== k || tide.job.of !== steps) tide.job = { k, of: steps, steps: steps(tide, k) }
    const s = tide.job.steps.next()
    if (s.done) { tide.job = null; tide[what] = s.value }
  } while (now() - t0 < ms)
  return false
}

// What the tiles are at all the levels, from the map as it lies with the sea in and the lists of the ebbs.
function* shapeSteps({ map, w, h, tides }) {
  // `bared`: the ebb that bares a tile, 0 for one that is dry from the first; `rocks`: a bit for each level a rock stands in the sea there
  const bared = new Uint8Array(w * h).fill(NEVER), rocks = new Uint8Array(w * h), city = new Uint8Array(w * h), open = new Uint8Array(w * h), every = (1 << tides.length + 1) - 1
  for (let y = 0, i = 0; y < h; y++) {
    if (y % 16 === 0) yield
    for (let x = 0; x < w; x++, i++) {
      const c = map[y][x]
      if (!isWater(c)) bared[i] = 0
      else if (isRock(c)) rocks[i] = every
      open[i] = isPlain(c)
      city[i] = !c.bed && open[i]
    }
  }
  for (const [n, { at, cell }] of tides.entries()) {
    yield
    const from = every & ~((1 << n + 1) - 1)
    for (let j = 0; j < at.length; j++) {
      if (j % 4096 === 0) yield
      const i = at[j], c = cell(j), sea = isWater(c)
      if (!sea) bared[i] = Math.min(bared[i], n + 1)
      rocks[i] = rocks[i] & ~from | (sea && isRock(c) ? from : 0)
    }
  }
  return { bared, rocks, city, open }
}

// The next `most` tiles of ebb `to` put on the map: how many are left. A cell stays the object it is, so whoever
// holds it holds what it has become, and keeps what he has seen of it. (All else on it is written over: what play
// changes, a felled tree or an opened chest, must not stand on such a tile. None does.) After the last, that is the
// level of the tide and of its sea.
export function turnTiles(tide, to, most = Infinity) {
  const { map, w, tides, level } = tide
  if (to !== level + 1 || !tides[to - 1]) throw new Error(`kaleva-tide: ebb ${to} does not come after ${level}`)
  tide.shape ??= finished(shapeSteps(tide))   // (which is read off the map before it changes)
  const { at, cell } = tides[to - 1], end = Math.min(at.length, tide.turned + most)
  for (; tide.turned < end; tide.turned++) {
    const i = at[tide.turned], here = map[Math.floor(i / w)][i % w], now = cell(tide.turned)
    for (const k in here) if (!(k in now) && k !== 'explored' && k !== 'visible') delete here[k]
    for (const k in now) if (k !== 'explored' && k !== 'visible') here[k] = now[k]
  }
  if (end < at.length) return at.length - end
  tide.level = to; tide.kept = tide.next; tide.next = null; tide.turned = 0
  return 0
}
function finished(steps) { for (let s = steps.next(); ; s = steps.next()) if (s.done) return s.value }

// How deep the sea is at level `k`, in small steps: a generator that returns { w, h, depth, ink, calm }, a number a
// tile each (beds.js makePainter). It deepens from the shore, and from the rocks that stand in it; what the next ebb
// bares shows pale through it, and what a later one does a little less so.
export function* seaSteps(tide, k) {
  const { w, h, tides } = tide, N = w * h, last = tides.length, { bared, rocks } = tide.shape ??= yield* shapeSteps(tide)
  const first = k ? tide.first ??= yield* seaSteps(tide, 0) : null
  const joins = tide.joins ??= yield* joinSteps(tide)
  const off = yield* distanceSteps(marks(N, i => bared[i] <= k || rocks[i] >> k & 1), w)
  const next = k < last ? yield* distanceSteps(marks(N, i => bared[i] === k + 1), w) : null
  const later = k < last ? yield* distanceSteps(marks(N, i => bared[i] > k && bared[i] <= last), w) : null
  const depth = new Float32Array(N)
  for (let y = 0, i = 0; y < h; y++) {
    yield
    const own = first ? smooth((y - ENTRANCE) / PASSES) : 1
    for (let x = 0; x < w; x++, i++) {
      if (!own) { depth[i] = first.depth[i]; continue }
      // (nobody asks how deep the middle of the land is, and the city's water is as deep as it is drawn)
      if (!off[i] && !(off[i - 1] || off[i + 1] || off[i - w] || off[i + w] || off[i - w - 1] || off[i - w + 1] || off[i + w - 1] || off[i + w + 1])) { depth[i] = 0.1; continue }
      if (joins.calm[i] === 1) { depth[i] = joins.depth[i]; continue }
      const most = joins.most[i]
      let d = 0.1 + off[i] * 0.5
      if (d < most + 0.6) d += 1.2 * (askew(SEED, 31, x, y, 1 / 19) - 0.5)
      let pale = Infinity
      if (next && bared[i] > k) {
        pale = next[i] ? 1.9 + next[i] * 0.6 : 1.15 + 0.5 * askew(SEED, 32, x, y, 1 / 9)
        if (2.15 + later[i] * 0.4 < d) d = Math.min(d, 2.7 + later[i] * 0.4 + 1.1 * (askew(SEED, 33, x, y, 1 / 21) - 0.5))
      }
      d = Math.min(d, most)
      const near = joins.calm[i]
      if (near) d += (joins.depth[i] - d) * near
      if (own < 1) d = first.depth[i] + (d - first.depth[i]) * own
      depth[i] = Math.max(0.02, Math.min(d, pale))
    }
  }
  const sea = { w, h, depth, ink: joins.ink, calm: joins.calm }
  if (!k) tide.first = sea
  return sea
}

// What is the same at every level: how near the city's water a tile is (`calm`: 1 on it and beside it, 0 from some 5 to
// 15 tiles off, the line between them wavy), how deep that is drawn there, how deep the sea may be drawn at all (`most`: it stays
// as light as the city's up to a line that wanders, so that the row where one ends and the other begins shows nowhere),
// and the ink.
function* joinSteps({ w, h, shape: { city, open } }) {
  const far = yield* distanceSteps(city, w), shore = yield* distanceSteps(marks(w * h, i => !open[i]), w)
  const calm = new Float32Array(w * h), depth = new Float32Array(w * h), most = new Float32Array(w * h), ink = new Float32Array(w * h)
  for (let y = 0, i = 0; y < h; y++) {
    yield
    for (let x = 0; x < w; x++, i++) {
      const f = far[i]
      if (f < 22) calm[i] = f < 1.5 ? 1 : 1 - smooth((f - 1.5 - 13 * askew(SEED, 34, x, y, 1 / 9)) / 7)
      // (by a shore the look is paler: a ring of tiles, and another)
      depth[i] = Math.min(CITY, CITY - 2 + Math.max(0, Math.floor(shore[i] + 0.01) - 1))
      // (the line lies less than 29 tiles off: past that the sea is as deep as it is; by the city's water it is its depth)
      const past = Math.min(f - 2, y - DARKER)
      most[i] = past <= 0 ? CITY : past > 40 ? DEEPEST : Math.min(DEEPEST, CITY + Math.max(0, past - 20 * askew(SEED, 35, x, y, 1 / 24) - 9 * askew(SEED, 36, x, y, 1 / 7)) / 4)
      const r = Math.hypot(x - INK.x, y - INK.y) / INK.r
      if (r < 1.35) ink[i] = smooth(1.35 - r)
    }
  }
  return { calm, depth, most, ink }
}

// The land before ebb `to` and after it, for the pictures of it (render/ebb.js): two maps that hold the cells of the
// tide's own, all but those the ebb changes. Made before the first of its tiles turns.
export function seaViews(tide, to) {
  if (to !== tide.level + 1 || tide.turned || !tide.tides[to - 1]) throw new Error(`kaleva-tide: ebb ${to} is not to come at level ${tide.level}`)
  const { map, w } = tide, was = map.map(row => row.slice()), will = map.map(row => row.slice()), { at, cell } = tide.tides[to - 1]
  for (let j = 0; j < at.length; j++) {
    const i = at[j], x = i % w, y = (i - x) / w
    was[y][x] = { ...map[y][x] }; will[y][x] = cell(j)
  }
  return tide.views = { was, will }
}
// A cell of the strand's map was marked (a tree felled): whoever draws the land before and after an ebb is told.
export function tellViews({ views }, x, y) { if (views) for (const map of [views.was, views.will]) markTileDirty(map, x, y) }

// The way the view takes at ebb `to`, a point every three tiles: the one he will walk then, and on to the middle of
// the landmark there (after the last ebb: home).
export function wayOf({ w, ways, zones }, to) {
  const way = ways[to - 1], z = zones[to], line = []
  for (let i = 0; i < way.length; i += 3) line.push([way[i] % w, Math.floor(way[i] / w)])
  const end = way[way.length - 1], a = end % w, b = Math.floor(end / w)
  if ((way.length - 1) % 3) line.push([a, b])
  if (z) {
    const u = (z.x0 + z.x1) / 2, v = (z.y0 + z.y1) / 2, n = Math.ceil(Math.hypot(u - a, v - b) / 3)
    for (let i = 1; i <= n; i++) line.push([a + (u - a) * i / n, b + (v - b) * i / n])
  }
  return line
}

// When the edge of the sea passes a tile at ebb `to`, as far as it does not hang on where he stands, in small steps:
// { to, near, own }, a number a tile each. `near`: the point of the way (wayOf) that is nearest; `own`: how much
// later the tile's turn comes than that point's. What lies far from the water that stays lies highest, and is bared first.
function* edgeSteps(tide, to) {
  const { w, h } = tide, N = w * h, { bared } = tide.shape ??= yield* shapeSteps(tide)
  const off = new Float32Array(N).fill(999), near = new Uint16Array(N), own = new Float32Array(N)
  wayOf(tide, to).forEach(([x, y], n) => { const i = Math.round(y) * w + Math.round(x); off[i] = 0; near[i] = n })
  const take = (i, j, by) => { if (off[j] + by < off[i]) { off[i] = off[j] + by; near[i] = near[j] } }
  for (let y = 0, i = 0; y < h; y++) {
    if (y % 16 === 0) yield
    for (let x = 0; x < w; x++, i++) { if (x) take(i, i - 1, 1); if (y) { take(i, i - w, 1); if (x) take(i, i - w - 1, Math.SQRT2); if (x < w - 1) take(i, i - w + 1, Math.SQRT2) } }
  }
  for (let y = h - 1, i = N - 1; y >= 0; y--) {
    if (y % 16 === 0) yield
    for (let x = w - 1; x >= 0; x--, i--) { if (x < w - 1) take(i, i + 1, 1); if (y < h - 1) { take(i, i + w, 1); if (x) take(i, i + w - 1, Math.SQRT2); if (x < w - 1) take(i, i + w + 1, Math.SQRT2) } }
  }
  const water = yield* distanceSteps(marks(N, i => bared[i] > to), w)
  for (let y = 0, i = 0; y < h; y++) {
    if (y % 4 === 0) yield
    for (let x = 0; x < w; x++, i++) own[i] = 0.1 * Math.min(1, off[i] / 18) + (bared[i] === to ? 0.07 - 0.12 * Math.min(1, water[i] / 6) : 0.03) + 0.09 * (askew(SEED, 37, x, y, 1 / 5) - 0.5)
  }
  return { to, near, own }
}
export const edgeOf = (tide, to) => (tide.edge?.to === to ? tide.edge : tide.edge = finished(edgeSteps(tide, to)))

// A map's ground for the painter (beds.js `field`), its sea as `sea()` has it.
export const fieldOf = (map, sea, dx = 0, dy = 0) => ({ rank: (x, y) => rankOf(map[y]?.[x]), bed: (x, y) => map[y]?.[x]?.bed ?? null, dx, dy, get sea() { return sea() } })

// What of a map's ground is painted (beds.js `field`), of the pocket's maps: the strand's, and as much of it as lies
// on the outside map too, both by the strand's own tiles, so that no dot changes at the switch. Null for the others.
export function bedsOn({ outside, regions: { strand } }) {
  const sea = () => strand.tide.sea, { dx, dy } = strand.topology.offset, here = fieldOf(strand.map, sea), there = fieldOf(outside.map, sea, dx, dy)
  return map => (map === strand.map ? here : map === outside.map ? there : null)
}

// How far he sees in the strand, in tiles: as in any wood on plain ground and on heath in the entrance, and as far as
// in the desert on everything else. From `was` it comes one tile nearer to that every 0.4 s.
const SECONDS_A_TILE = 0.4
export function strandSight(was, cell, y, delta) {
  const to = y < ENTRANCE && (!cell?.bed || cell.bed === 'heath') ? SIGHT.base : SIGHT.desert, by = delta / SECONDS_A_TILE
  return was < to ? Math.min(to, was + by) : Math.max(to, was - by)
}
