// The Kalevanlinna map's outside (docs: pocket.md; the design's "The map
// (stage 1)" and the fixed-mouth design's "What changes on each map"): the
// walled city's own 160 x 160 cells, copied, in the middle of a fixed map,
// and the country laid round it with the tile library.
//   - the ring meets the city cell for cell: whatever runs off the city's
//     edge (water, mountain, sand, a track) is carried on a few tiles and
//     rounded off, so no coast or ridge is cut at the join; elsewhere grass
//     and pine wood
//   - three fields (kaleva.js FIELDS), each the first stretch of its region:
//     its cells are its deep's land (laid by kaleva-lay.js, or as it is
//     stored, land-file.js), read across by the fixed offset (mouth.js);
//     closed behind and at their ends by their country (peaks, open water,
//     the sea: kaleva-land.js flankKind, which the deeps lay beside their
//     mouths too)
//   - the bay south of the harbour carried on, and a sand shore round it
//   - trails from the city's north, west and east roads and from the
//     harbour's moles, a signpost at each end, the road east closed by a
//     fallen tree
//   - small stones walked over everywhere, the copied city's too, and no
//     mountain rock without body (stones.js)
// In two phases, so the deeps can take its land before its edges are drawn
// (deep-parts.js joinLand): layKalevaOutside, then finishKalevaOutside. The
// game runs both when the map is opened, on the stored fields
// (kaleva-session.js). Every edge pass picks by world tile (the builder's
// origin), as a deep's do. No country is imported here: it is handed their land.
// Pure in the layout; DOM-free. Coordinates are map tiles.
import { MapBuilder, mulberry32, makeNoise, plantTree, stampEdgeBand, shoreline, isWaterSkin } from '../terrain/lib.js'
import { GRASS, PINES, AUTUMN, DIRT } from '../terrain/kit.js'
import { stampSandEdge } from '../terrain/beach.js'
import { MTN, stampMountainRim, stampGroundEdge, isMassSkin, isMountainGround } from '../terrain/mountain.js'
import { hash } from '../terrain/edges.js'
import { sandSkinAt } from '../wilds/desert-art.js'
import { cityFor } from '../wilds/city/build.js'
import { inBay } from '../wilds/city/geometry.js'
import { vergeRoads, roadSetOf } from '../wilds/road-art.js'
import { slopeShores } from '../wilds/shore-art.js'
import { openTops } from '../wilds/over.js'
import { TILE } from '../systems/entities.js'
import { cellsOf } from './outside.js'
import { KALEVA_SEED, MAP, CITY_AT, CITY_SIZE, REGIONS, FIELDS, SPAWN, fieldAt, worldOf } from './kaleva.js'
import { signLines, EAST_SIGN } from './kaleva-chain.js'
import { GATE_SIGNS } from '../data/kaleva-town.js'
import { plainGround, flankKind, layFlank, copyCell, keepBeds, toneCells } from './kaleva-land.js'
import { isLoose, loosen, openCell, bodyOnMap } from './stones.js'

const W = MAP.w, H = MAP.h, S = CITY_SIZE - 1
const X0 = CITY_AT.x, Y0 = CITY_AT.y, X1 = X0 + S, Y1 = Y0 + S
const inCity = (x, y) => x >= X0 && x <= X1 && y >= Y0 && y <= Y1
const fieldOf = (x, y) => REGIONS.find(n => fieldAt(n, x, y)) ?? null
const mod = (n, m) => ((n % m) + m) % m
const pickH = (a, x, y, salt) => a[hash(x, y, salt) % a.length]
const odds = (x, y, salt) => hash(x, y, salt) / 4294967296

// A region's plain ground (kaleva-land.js, which the deeps lay theirs with
// too, without the city build this file pulls in); re-exported for the tests.
export { plainGround }

// The strand's things before its field and at the map's edge, here and there: of
// one cell each (the small stones among them are walked over, stones.js; the rest
// block).
const ON_SAND = ['ow_rock_gray_0', 'ow_rock_gray_1', 'ow_rock_gray_2', 'ow_rock_gray_moss_0', 'ow_rock_gray_0', 'ow_rock_gray_1', 'ow_prop_log', 'ow_prop_log', 'ow_prop_log', 'ow_boat']

// The city's border as one ring of 4 * S cells, clockwise from its NW corner.
const P = 4 * S
const ringCell = i => i < S ? [i, 0] : i < 2 * S ? [S, i - S] : i < 3 * S ? [3 * S - i, S] : [0, 4 * S - i]
const outward = (cx, cy) => (cy === 0 ? 1 : 0) | (cx === S ? 2 : 0) | (cy === S ? 4 : 0) | (cx === 0 ? 8 : 0)
// how far a map cell lies off the city's cells
const offCity = (x, y) => Math.hypot(Math.max(X0 - x, 0, x - X1), Math.max(Y0 - y, 0, y - Y1))
// What a border cell carries out past the city's edge (`out`: its outward
// sides, 1 N 2 E 4 S 8 W, as the edge tiles' open-side mask has them: an
// edge tile frayed on that side had grass beyond it), and how far at most.
function familyOf(c, out) {
  const g = c.skin ?? '', o = c.overlay ?? ''
  if (isWaterSkin(g)) return 'water'
  if (isMassSkin(o)) return 'mass'
  const edge = /^ow_(?:sand|mtn)_edge_(\d+)_/.exec(g)
  if (edge && (+edge[1] & out)) return 'grass'
  if (g.startsWith('ow_sand') || g.startsWith('ow_bank_sand')) return 'sand'
  if (isMountainGround(g)) return 'mtn'
  if (g.startsWith('ow_dirt') || g.startsWith('ow_bank_dirt')) return 'dirt'
  return 'grass'
}
const REACH = { water: 10, mass: 9, sand: 4, mtn: 3, dirt: 3, grass: 0 }

// What runs off the city's edge, carried on past it, for every map cell (null
// where nothing is). Each border cell of a carried family is a disc as wide
// as its reach; along a run of one family round the border the reach is
// half an ellipse, a third of the run deep (up to the family's cap, 1 at
// least, so the cell beyond every border cell of the run continues it), its
// rim wandering with the noise. A cell in several discs takes the one it
// lies deepest in, so a lone cell of one family between two runs of another
// is overgrown by them, not drawn out into a strip.
function carryOut(city, noise) {
  const fam = Array.from({ length: P }, (_, i) => { const [cx, cy] = ringCell(i); return familyOf(city.cells[cy][cx], outward(cx, cy)) })
  const reach = new Float32Array(P)
  let start = Math.max(0, fam.findIndex((f, i) => f !== fam[mod(i - 1, P)]))
  for (let n = 0; n < P;) {
    let L = 1
    while (L < P && fam[mod(start + L, P)] === fam[start]) L++
    const D = Math.min(REACH[fam[start]], Math.max(1, L / 3)), half = L / 2
    for (let j = 0; j < L; j++) { const u = (j + 0.5 - half) / half; reach[mod(start + j, P)] = Math.max(1, D * Math.sqrt(Math.max(0, 1 - u * u))) }
    n += L; start = mod(start + L, P)
  }
  const out = new Array(W * H).fill(null), deep = new Float32Array(W * H).fill(Infinity)
  for (let i = 0; i < P; i++) {
    if (!REACH[fam[i]]) continue
    const [cx, cy] = ringCell(i), px = X0 + cx, py = Y0 + cy, R = Math.ceil(reach[i] + 2)
    for (let y = py - R; y <= py + R; y++) for (let x = px - R; x <= px + R; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || inCity(x, y)) continue
      const wob = offCity(x, y) < 2 ? 0 : (noise(x, y, { freq: 0.15, octaves: 2 }) - 0.5) * 3
      const q = Math.hypot(x - px, y - py) / Math.max(0.5, reach[i] + wob)
      if (q <= 1 && q < deep[y * W + x]) { deep[y * W + x] = q; out[y * W + x] = fam[i] }
    }
  }
  return out
}

// Where the city's road leaves its cells on a side: [first, last] along it.
function roadAt(city, side) {
  const along = []
  for (let i = 0; i <= S; i++) {
    const [cx, cy] = { N: [i, 0], E: [S, i], W: [0, i] }[side]
    if (city.cells[cy][cx].skin?.startsWith('ow_road_')) along.push(i)
  }
  if (!along.length) throw new Error(`kaleva-outside: no road leaves the city's ${side} side`)
  return [along[0], along.at(-1)]
}
// Where the walk from each harbour mole leaves the city's cells (city cells):
// both moles meet the south ring road by planks; from the west one the sand
// spit runs down to the city's south edge, from the east one the farmland
// out to its east edge.
const MOLE_W = { x: 44, y: S }, MOLE_E = { x: S, y: 144 }

function dilate(src, r) {
  const out = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!src[y * W + x]) continue
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) out[ny * W + nx] = 1 }
  }
  return out
}

// The outside's land, its edges not yet drawn: `lands` the deeps' by region,
// each { T, b, planned } (kaleva-lay.js layRegion, or land-file.js readLand's
// field), whose field's cells are read from b at T.toDeep (ground, prop and
// way); a field with no land given is its plain ground (one deep built alone,
// for a test or a tool).
// Hands back { b, kind, city, rng, signs, posts } for finishKalevaOutside
// and the deeps' joinLand.
export function layKalevaOutside(lands = {}) {
  const city = cityFor(KALEVA_SEED)
  const b = new MapBuilder('kaleva', 'pocket', 'pocket', W, H)
  // every edge pass by world tile: the city's own art is the Wilds', and a deep's builder draws by the same
  const at = worldOf(0, 0)
  b.origin = { x: at.X, y: at.Y }
  const rng = mulberry32(KALEVA_SEED)
  const noise = makeNoise(mulberry32(KALEVA_SEED + 1))
  for (const [cx, cy] of [[MOLE_W.x, MOLE_W.y], [MOLE_W.x + 1, MOLE_W.y], [MOLE_E.x, MOLE_E.y], [MOLE_E.x, MOLE_E.y + 1]])
    if (city.cells[cy][cx].tile !== TILE.FLOOR) throw new Error(`kaleva-outside: the shore walk's start ${cx},${cy} is not walkable`)

  // ---- the trails ----
  const trail = new Uint8Array(W * H)
  const lay = (xa, ya, xb, yb) => {
    for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++)
      if (b.in(x, y) && !inCity(x, y) && !fieldOf(x, y)) trail[y * W + x] = 1
  }
  const fm = FIELDS.mountain, fw = FIELDS.marsh, fs = FIELDS.strand
  const midM = Math.floor((fm.x0 + fm.x1) / 2), midW = Math.floor((fw.y0 + fw.y1) / 2), midS = Math.floor((fs.x0 + fs.x1) / 2)
  // north: up from the road, along to the field's middle, up to the field
  const [n0, n1] = roadAt(city, 'N'), nx = X0 + n0, turnN = Y0 - 5
  lay(X0 + n0, Y0 - 2, X0 + n1, Y0 - 1)
  lay(nx, turnN, nx + 1, Y0 - 1); lay(nx, turnN, midM + 1, turnN + 1); lay(midM, fm.y1 - 3, midM + 1, turnN + 1)
  // west: out from the road, to the marsh's middle, out to the marsh
  const [w0, w1] = roadAt(city, 'W'), wy = Y0 + w0, turnW = X0 - 4
  lay(X0 - 2, Y0 + w0, X0 - 1, Y0 + w1)
  lay(turnW, wy, X0 - 1, wy + 1); lay(turnW, wy, turnW + 1, midW + 1); lay(fw.x1 - 3, midW, turnW + 1, midW + 1)
  // east: to the map's edge, a fallen tree across it 3 short of the last cell inside the border
  const [e0, e1] = roadAt(city, 'E'), ey = Y0 + e0, LOG_X = W - 3 - 3
  lay(X1 + 1, Y0 + e0, X1 + 2, Y0 + e1); lay(X1 + 1, ey, W - 3, ey + 1)
  // the strand: from each mole's walk round the bay's shore, to the field's middle
  const shore = fs.y0 - 7, sw = X0 + MOLE_W.x, se = Y0 + MOLE_E.y, eastX = X1 + 13
  lay(sw, Y1 + 1, sw + 1, shore + 1); lay(sw, shore, eastX + 1, shore + 1)
  lay(X1 + 1, se, eastX + 1, se + 1); lay(eastX, se, eastX + 1, shore + 1)
  lay(midS, shore, midS + 1, fs.y0 + 3)
  const near1 = dilate(trail, 1), near2 = dilate(trail, 2)

  // ---- what each cell is ----
  const carried = carryOut(city, noise)
  // The strand's country begins before its field: how far before it a cell lies,
  // towards the city (0: not before it, or over 8 tiles). The regions laid from a
  // plan begin as the land round the city is, and need nothing before them.
  const beforeStrand = (x, y) => { for (let k = 1; k <= 8; k++) if (fieldAt('strand', x, y + k)) return k; return 0 }

  const kind = new Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (inCity(x, y)) { kind[i] = 'city'; continue }
    if (trail[i]) { kind[i] = 'trail'; continue }
    if (fieldOf(x, y)) { kind[i] = 'field'; continue }
    const { X, Y } = worldOf(x, y)
    const c = carried[i]
    if (c) kind[i] = c === 'mass' && near1[i] ? 'mtn' : c
    else if (inBay(X, Y)) kind[i] = 'water'
    else {
      // the country closing each field behind and at its ends (kaleva-land.js)
      const wall = flankKind(x, y)
      if (wall) kind[i] = wall
      else if (y > Y1 + (x > X1 ? 2 + (noise(x, y, { freq: 0.1 }) - 0.5) * 8 : 0)) kind[i] = 'sand'
      else {
        const k = beforeStrand(x, y)
        kind[i] = k && k <= 5 + 2 * noise(x, y, { freq: 0.2, octaves: 2 }) ? 'sand' : 'grass'
      }
    }
  }
  // A trail is drawn as the Wilds draws a road, in the set of the land it
  // crosses, and for its first tiles in the set of the city's road it
  // leaves, so the two run on into each other with no seam.
  const roadSet = (x, y) => {
    const cx = Math.max(0, Math.min(S, x - X0)), cy = Math.max(0, Math.min(S, y - Y0))
    const own = roadSetOf(city.cells[cy][cx].skin)
    if (own && offCity(x, y) <= 4) return own
    if (y > Y1) return 'sand'
    return { mtn: 'mtn', mass: 'mtn', sand: 'sand', water: 'sand' }[carried[y * W + x]] ?? 'grass'
  }
  // mountain floor round the foot of every mass the ring lays
  const mass = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) mass[i] = kind[i] === 'mass' ? 1 : 0
  const foot = dilate(mass, 1)
  for (let i = 0; i < W * H; i++) if (foot[i] && kind[i] === 'grass') kind[i] = 'mtn'

  // ---- grounds ----
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = kind[i]
    if (k === 'city') {
      const c = city.cells[y - Y0][x - X0], walk = c.tile === TILE.FLOOR
      b.g(x, y, c.skin)
      if (c.overlay) b.p(x, y, c.overlay, { walkable: walk })
      else if (!walk) b.block(x, y)
    } else if (k === 'field') {
      const name = fieldOf(x, y), land = lands[name]
      if (!land) { b.g(x, y, plainGround(name, x, y)); continue }
      const p = land.T.toDeep(x, y)
      copyCell(land.b, p.x, p.y, b, x, y)
    } else if (k === 'trail') b.g(x, y, `ow_road_${roadSet(x, y)}_${hash(x, y, 33) % 4}`)
    else if (k === 'dirt') b.g(x, y, DIRT[hash(x, y, 31) % DIRT.length])
    else if (k === 'water' || k === 'mass') layFlank(b, k, x, y, x, y)
    else if (k === 'mtn') b.g(x, y, MTN.ground[hash(x, y, 3) % 7])
    else if (k === 'sand') b.g(x, y, sandSkinAt(KALEVA_SEED, x, y))
    else b.g(x, y, GRASS[hash(x, y, 32) % GRASS.length])
  }

  // ---- the signposts, and the fallen tree across the road east ----
  const signs = [], posts = {}
  const sign = (key, x, y, post, lines) => { b.p(x, y, 'ow_sign'); signs.push({ x, y, title: lines[0], lines: lines.slice(1) }); posts[key] = post }
  const firstOff = (name, x, y, dx, dy) => { while (fieldAt(name, x, y)) { x += dx; y += dy } return { x, y } }
  const om = firstOff('mountain', midM - 1, fm.y1 - 3, 0, 1)
  sign('mountain', om.x, om.y + 2, { x: midM, y: om.y + 2 }, signLines('mountain'))
  const ow = firstOff('marsh', fw.x1 - 3, midW - 1, 1, 0)
  sign('marsh', ow.x + 2, ow.y, { x: ow.x + 2, y: midW }, signLines('marsh'))
  const os = firstOff('strand', midS - 1, fs.y0 + 3, 0, -1)
  sign('strand', os.x, os.y - 2, { x: midS, y: os.y - 2 }, signLines('strand'))
  sign('east', LOG_X - 1, ey - 1, { x: LOG_X - 1, y: ey }, EAST_SIGN)
  for (let y = ey - 1; y <= ey + 2; y++) b.p(LOG_X, y, 'ow_prop_log')
  // past the tree the road runs on through wood too thick to walk round it
  for (let y = ey - 3; y <= ey + 4; y++) for (let x = LOG_X - 2; x < W; x++)
    if (!trail[y * W + x] && b.prop[y][x] === -1) b.p(x, y, pickH(PINES.small, x, y, 43))

  // ---- what stands on the land ----
  const tree = (x, y, kit) => {
    if (inCity(x, y - 1) || fieldOf(x, y - 1) || near1[(y - 1) * W + x]) b.p(x, y, pickH(kit.small, x, y, 44))
    else plantTree(b, rng, x, y, kit)
  }
  // the map's edge dressed as country (water already shows it), never across the road's end
  stampEdgeBand(b, rng, (x, y) => {
    const k = kind[y * W + x]
    if (k === 'sand') b.p(x, y, pickH(ON_SAND, x, y, 46))
    else if (k !== 'water' && k !== 'trail' && k !== 'field') plantTree(b, rng, x, y, PINES)
  })
  for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = kind[i]
    if (b.prop[y][x] !== -1 || !b.walkable(x, y) || near2[i] || !['grass', 'mtn', 'sand'].includes(k)) continue
    // (nothing on the sand before the strand's field, nor on the grass between)
    if (k !== 'grass' || beforeStrand(x, y)) continue
    // the wood: pines round the city, a mixed wood out east
    const east = x > X1
    if (noise(x, y, { freq: 0.07, octaves: 3 }) > (east ? 0.46 : 0.52) && rng() < 0.55) tree(x, y, east && odds(x, y, 49) < 0.4 ? AUTUMN : PINES)
  }
  loosen(b)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.min(x, y, W - 1 - x, H - 1 - y) < 2) b.block(x, y)
  return { b, kind, city, rng, signs, posts }
}

// The outside's edges and cells (after the deeps have taken its land): the
// map, the spawn, the signs and their posts; and the city's own: its doors, the signs by its gates and
// the coach's stop, at the map's tiles.
export function finishKalevaOutside({ b, city, rng, signs, posts }) {
  // ---- edges ----
  // (the cone lattice by world tile, as the Wilds, and so the city's edge, has it: the builder's origin;
  // none of it on the strand's own grounds or by them, as in the strand itself)
  const at = { X: b.origin.x, Y: b.origin.y }
  keepBeds(b, () => {
    stampMountainRim(b, rng)
    stampGroundEdge(b)
    stampSandEdge(b)
    shoreline(b)
    // Coasts slanted as the Wilds draws them, but a stretch that reaches the
    // city's edge stays square: its other half is the city's own art.
    const before = b.ground.map(r => r.slice())
    slopeShores(b, { X0: at.X, Y0: at.Y })
    const changed = (x, y) => b.in(x, y) && b.ground[y][x] !== before[y][x]
    const keep = []
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (changed(x, y) && offCity(x, y) <= 2) keep.push([x, y])
    while (keep.length) {
      const [x, y] = keep.pop()
      b.ground[y][x] = before[y][x]
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (changed(x + dx, y + dy)) keep.push([x + dx, y + dy])
    }
  })

  const deco = new Array(W * H).fill(null)
  vergeRoads(b, deco, { X0: at.X, Y0: at.Y, seed: KALEVA_SEED, skip: inCity })

  const map = cellsOf(b)
  toneCells(map, b)   // (before the city's cells come in: those are drawn as they are)
  for (let i = 0; i < W * H; i++) if (deco[i]) map[(i / W) | 0][i % W].deco = deco[i]
  // what is built in a field gets its tops one walks under; the city's are
  // opened already (a second time would open the row below them)
  openTops(map)
  // the city's cells, copied: in the copies a small stone is walked over too,
  // and rock with no body goes (stones.js), as on the rest of the map
  for (let cy = 0; cy <= S; cy++) for (let cx = 0; cx <= S; cx++) {
    const c = map[Y0 + cy][X0 + cx] = { ...city.cells[cy][cx] }
    if (isLoose(c.overlay) && !isWaterSkin(c.skin)) openCell(c)
  }
  bodyOnMap(map)
  const here = ({ x, y }) => ({ x: x + X0, y: y + Y0 })
  const gates = city.signs.map(s => ({ ...here(s), title: s.title, lines: GATE_SIGNS[s.lines[0]] }))
  return { map, w: W, h: H, spawn: { ...SPAWN }, signs: [...signs, ...gates], posts, doors: city.doors.map(d => ({ ...d, ...here(d) })), coach: here(city.coach) }
}
