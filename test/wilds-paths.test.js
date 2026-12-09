// The paths and bridges of a Wilds piece can be walked from end to end.
//
// Found broken in play: a trail one cell wide stepped corner to corner, which
// over water is a bridge nobody can cross (and through rock or thick wood a
// pass nobody can use), and things built after the paths were laid stood on
// them. A thing the piece could then not reach was silently dropped.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { generatePiece } from '../renderer/wilds/piece.js'
import { makeTerrain, ROAD_WIDTH } from '../renderer/wilds/terrain.js'
import { placeFeatures } from '../renderer/wilds/features.js'
import { layoutTale, isVillageStreet } from '../renderer/wilds/sites.js'
import { roadSides, pieceClass } from '../renderer/wilds/roads.js'
import { PIECE, FRAME, BIOMES, pieceKey, tierAt, pieceBiome, lootDepthFor, villageAt, biomeAt } from '../renderer/wilds/layout.js'
import { hashInt, mulberry32 } from '../renderer/wilds/rand.js'
import { isCityPiece } from '../renderer/wilds/city/geometry.js'
import { TILE } from '../renderer/systems/entities.js'

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const padOf = kind => kind === 'hut' ? 5 : kind === 'stones' ? 3 : 2   // as features.js opens them
const isPier = s => (s ?? '').startsWith('ow_pier')

// Cells reached from `from` by steps that share an edge, over cells `ok` allows.
function flood(from, ok) {
  const seen = new Uint8Array(PIECE * PIECE)
  if (!ok(from.x, from.y)) return seen
  const stack = [from.y * PIECE + from.x]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % PIECE, y = (i / PIECE) | 0
    for (const [dx, dy] of N4) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= PIECE || ny >= PIECE || seen[ny * PIECE + nx] || !ok(nx, ny)) continue
      seen[ny * PIECE + nx] = 1; stack.push(ny * PIECE + nx)
    }
  }
  return seen
}
// Pairs of walkable cells that touch only at a corner, both of them `kind`.
function cornerJoints(walk, kind) {
  const out = []
  for (let y = 0; y < PIECE - 1; y++) for (let x = 0; x < PIECE; x++) for (const dx of [1, -1]) {
    if (!kind(x, y) || !kind(x + dx, y + 1) || !walk(x, y) || !walk(x + dx, y + 1)) continue
    if (!walk(x + dx, y) && !walk(x, y + 1)) out.push(`${x},${y}/${x + dx},${y + 1}`)
  }
  return out
}

// A piece as piece.js makes it, with its terrain kept so the test can ask
// what is path and what is a site's own ground, which small thing got a
// trail, and every path and road the features laid.
function built(seed, wx, wy, deal = 0, tale = null, villageTale = null) {
  const t = makeTerrain(seed, wx, wy, deal)
  const trails = [], laid = []
  const lay = t.path, layRoad = t.road
  t.path = (x0, y0, x1, y1, width = 2) => {
    if (width === 1) trails.push(`${x0},${y0}`)
    laid.push({ kind: 'path', x0, y0, x1, y1, width })
    return lay(x0, y0, x1, y1, width)
  }
  t.road = (x0, y0, x1, y1) => { laid.push({ kind: 'road', x0, y0, x1, y1 }); return layRoad(x0, y0, x1, y1) }
  const tier = tierAt(wx, wy)
  const piece = {
    key: pieceKey(wx, wy), wx, wy, deal, tier, biome: pieceBiome(seed, wx, wy), cls: pieceClass(seed, wx, wy), road: null,
    main: null, small: [], packs: [], tale, points: [], villageTale, villagePoints: [], cells: null, spawns: [], caves: [], doors: [], signs: [], village: null,
    spawnPoint: null, gates: t.gates, lootDepth: lootDepthFor(tier),
  }
  placeFeatures(t, piece)
  t.finish()
  const opened = new Set([...piece.doors, ...piece.caves].map(d => d.y * PIECE + d.x))
  const walk = (x, y) => x >= 0 && y >= 0 && x < PIECE && y < PIECE && (t.walkable(x, y) || opened.has(y * PIECE + x))
  return { seed, t, piece, walk, laid, trailed: piece.small.filter(s => trails.includes(`${s.x},${s.y}`)), at: `seed ${seed} piece ${wx},${wy} deal ${deal}${tale ? ' ' + tale : ''}${villageTale ? ' village of ' + villageTale : ''} (${piece.biome} ${piece.cls} ${piece.main.kind})` }
}
// The walk a path promises: on path, in a gate's corridor, or on the ground
// of the site at either end. Never across the open country beside it.
const alongPaths = ({ t, walk }) => (x, y) => walk(x, y) && (t.onPath(x, y) || t.onSite(x, y) || Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) < FRAME)
const inPad = (seen, s) => {
  const r = padOf(s.kind)
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
    if (dx * dx + dy * dy <= r * r && seen[(s.y + dy) * PIECE + s.x + dx] === 1) return true
  return false
}
function checkPaths(b) {
  const { t, piece, walk, at } = b
  assert.deepEqual(cornerJoints(walk, (x, y) => isPier(t.propAt(x, y))), [], `${at}: pier cells joined only at a corner`)
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++)
    if (t.onPath(x, y) && !t.onSite(x, y)) assert.ok(walk(x, y), `${at}: the path is built over at ${x},${y} (${t.propAt(x, y) ?? t.groundAt(x, y)})`)
  const seen = flood(piece.spawnPoint, alongPaths(b))
  for (const [side, g] of Object.entries(piece.gates)) {
    if (!t.gateOpen(side)) continue
    // (a gate the land cannot join to the hub has a shore trail instead: features.js, piece.pockets)
    const pocket = piece.pockets.find(p => p.side === side)
    if (!pocket) assert.equal(seen[g.y * PIECE + g.x], 1, `${at}: the road to gate ${side} is broken`)
    else assert.equal(flood(g, alongPaths(b))[pocket.end.y * PIECE + pocket.end.x], 1, `${at}: the shore trail from gate ${side} is broken`)
  }
  for (const s of b.trailed) assert.ok(inPad(seen, s), `${at}: the trail to the ${s.kind} at ${s.x},${s.y} is broken`)
}

// Home and the land round it, and pieces far out in every direction.
const SEEDS = [1, 3, 2024]
const samplePieces = seed => {
  const out = []
  for (let wy = -2; wy <= 2; wy++) for (let wx = -2; wx <= 2; wx++) out.push({ wx, wy, deal: 0 })
  for (let i = 0; i < 12; i++) out.push({ wx: (hashInt(seed, i, 0, 6) % 25) - 12, wy: (hashInt(seed, i, 1, 6) % 25) - 12, deal: 1 + i % 2 })
  return out
}
// A piece well inside the named country.
function pieceIn(seed, biome) {
  for (let r = 2; r < 40; r++) for (let wy = -r; wy <= r; wy++) for (let wx = -r; wx <= r; wx++) {
    if (Math.max(Math.abs(wx), Math.abs(wy)) !== r) continue
    if ([8, 40, 72].every(y => [8, 40, 72].every(x => biomeAt(seed, wx * PIECE + x, wy * PIECE + y) === biome))) return { wx, wy }
  }
  throw new Error(`no ${biome} piece found for seed ${seed}`)
}

test('a trail one cell wide is a stair: every step shares an edge', () => {
  let laidTrails = 0
  for (const seed of SEEDS) for (const biome of ['sea', 'mountain', 'forest']) {
    const { wx, wy } = pieceIn(seed, biome)
    // long diagonals, each alone on its piece so nothing else joins it up
    for (const [x0, y0, x1, y1] of [[12, 14, 66, 61], [64, 10, 13, 58], [10, 40, 68, 52], [38, 9, 47, 70]]) {
      const t = makeTerrain(seed, wx, wy, 0)
      const there = t.path(x0, y0, x1, y1, 1)
      const seen = flood({ x: x0, y: y0 }, (x, y) => t.onPath(x, y) && t.walkable(x, y))
      let cells = 0
      for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (t.onPath(x, y)) {
        cells++
        assert.equal(seen[y * PIECE + x], 1, `${biome} seed ${seed}: the trail ${x0},${y0} to ${x1},${y1} breaks before ${x},${y}`)
      }
      // (the bridges round: over the sea a trail goes round by land or by a
      // short span, or there is no way and not a cell of it is laid)
      if (biome !== 'sea') assert.equal(there, true)
      if (!there) { assert.equal(cells, 0, `${biome} seed ${seed}: ${cells} cells of a trail that has no way`); continue }
      laidTrails++
      assert.equal(seen[y1 * PIECE + x1], 1)
      // still a trail: a stair of n steps, not a road (one that goes round water may be longer)
      if (biome !== 'sea') assert.ok(cells < 2.2 * Math.hypot(x1 - x0, y1 - y0), `${cells} cells for a trail ${Math.hypot(x1 - x0, y1 - y0).toFixed(0)} long`)
    }
  }
  assert.ok(laidTrails >= 24, `${laidTrails} trails laid`)
})

test('two paths that brush past each other are joined, not left corner to corner', () => {
  const { wx, wy } = pieceIn(3, 'sea')
  const t = makeTerrain(3, wx, wy, 0)
  // a fan of trails and roads out of one hub, as a piece lays them
  for (const [x, y, w] of [[10, 12, 2], [66, 14, 2], [12, 66, 2], [68, 60, 2], [30, 9, 1], [9, 34, 1], [52, 70, 1], [70, 38, 1], [22, 62, 1]]) t.path(x, y, 40, 40, w)
  assert.deepEqual(cornerJoints((x, y) => t.walkable(x, y), (x, y) => t.onPath(x, y)), [])
})

test('off a site\'s own ground nothing is built on a path', () => {
  for (const biome of ['forest', 'sea']) {
    const { wx, wy } = pieceIn(77, biome)
    const t = makeTerrain(77, wx, wy, 0)
    t.open(40, 40, 4)
    // (from the first of these the pad can be come to: over the sea not every one can)
    assert.ok([40, 25, 55, 12, 68].some(y0 => t.path(10, y0, 40, 40, 2)), `${biome}: no way to the pad`)
    const far = []
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < 30; x++) if (t.onPath(x, y)) far.push({ x, y })
    assert.ok(far.length >= 30 && far.every(c => !t.onSite(c.x, c.y)))
    const was = far.map(c => [t.groundAt(c.x, c.y), t.propAt(c.x, c.y)])
    for (const c of far) { t.setProp(c.x, c.y, 'ow_rock_gray_0'); t.setMass(c.x, c.y); t.setWater(c.x, c.y) }
    assert.deepEqual(far.map(c => [t.groundAt(c.x, c.y), t.propAt(c.x, c.y)]), was, `${biome}: the path was changed`)
    assert.ok(far.every(c => t.walkable(c.x, c.y)), `${biome}: the path was blocked`)
    // what is walked on may still be laid there
    t.setProp(far[0].x, far[0].y, 'ow_deco_flower_0', { walkable: true })
    assert.equal(t.propAt(far[0].x, far[0].y), 'ow_deco_flower_0')
    // on the pad, and on ground a site claims, the site may build what it likes
    // (where the path comes onto the pad: from the west on dry land, from wherever its way round the water brings it by the sea)
    let on = null
    for (let y = 36; y <= 44 && !on; y++) for (let x = 36; x <= 44; x++) if (t.onPath(x, y) && t.onSite(x, y)) { on = { x, y }; break }
    assert.ok(on, `${biome}: the path does not come onto the pad`)
    t.setProp(on.x, on.y, 'ow_well')
    assert.ok(!t.walkable(on.x, on.y))
    t.claim(far[3].x, far[3].y)
    t.setWater(far[3].x, far[3].y)
    assert.ok(!t.walkable(far[3].x, far[3].y))
  }
})

test('every road and trail of a piece can be walked from end to end, and no bridge is joined at a corner', () => {
  const seen = { biomes: new Set(), mains: new Set() }
  let piers = 0, trails = 0
  for (const seed of SEEDS) for (const { wx, wy, deal } of samplePieces(seed)) {
    const b = built(seed, wx, wy, deal)
    checkPaths(b)
    seen.biomes.add(b.piece.biome); seen.mains.add(b.piece.main.kind)
    trails += b.trailed.length
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (isPier(b.t.propAt(x, y))) piers++
  }
  // the sample is worth its name: every country, every kind of main thing, and
  // bridges (few since the bridges round: 6 400 pier cells before it, 880 after)
  assert.deepEqual([...seen.biomes].sort(), [...BIOMES].sort())
  for (const kind of ['village', 'ring', 'cave', 'camp', 'boss', 'ruin', 'landmark']) assert.ok(seen.mains.has(kind), `no ${kind} in the sample`)
  assert.ok(piers > 300 && trails > 250, `${piers} pier cells, ${trails} trails`)
})

const TALE_SPOTS = { elk: ['forest', 'autumn'], tar: ['sea', 'marsh'], kivihiisi: ['mountain'], nakki: ['forest', 'autumn', 'marsh'], fold: ['forest', 'autumn', 'mountain'], flame: ['marsh', 'autumn', 'forest'], lalli: ['forest', 'autumn', 'marsh'] }
test('the same in a tale\'s place and in a village built for a tale', () => {
  for (const seed of [3, 77]) {
    for (const [id, lands] of Object.entries(TALE_SPOTS)) {
      let n = 0
      for (let r = 1; r <= 9 && n < 3; r++) for (let wy = -r; wy <= r; wy++) for (let wx = -r; wx <= r; wx++) {
        if (Math.max(Math.abs(wx), Math.abs(wy)) !== r || villageAt(seed, wx, wy) || n >= 3 || !lands.includes(pieceBiome(seed, wx, wy))) continue
        checkPaths(built(seed, wx, wy, n++ % 2, id))
      }
      assert.equal(n, 3, `too little ${lands} land for ${id}`)
    }
    const villages = [{ wx: 0, wy: 0 }]
    for (let wy = -6; wy <= 6; wy++) for (let wx = -6; wx <= 6; wx++) if (villageAt(seed, wx, wy) && villages.length < 3) villages.push({ wx, wy })
    for (const { wx, wy } of villages) for (const vt of ['nakki', 'fold', 'flame', 'lalli']) checkPaths(built(seed, wx, wy, 0, null, vt))
  }
})

// The same promise seen from the game's side, on the cells it is handed.
test('the game\'s cells: no bridge joined at a corner, and nothing a trail leads to is cut off', () => {
  const walk = p => (x, y) => p.cells[y]?.[x]?.tile === TILE.FLOOR
  const pieces = [[1, 2, 2, 0]]   // the piece the bug was first seen on: 20 such joints
  for (const seed of SEEDS) for (let wy = -1; wy <= 1; wy++) for (let wx = -1; wx <= 1; wx++) pieces.push([seed, wx, wy, 1])
  for (const seed of SEEDS) for (const biome of ['sea', 'marsh', 'mountain']) { const { wx, wy } = pieceIn(seed, biome); pieces.push([seed, wx, wy, 0]) }
  let huts = 0
  for (const [seed, wx, wy, deal] of pieces) {
    const p = generatePiece(seed, wx, wy, deal)
    const at = `seed ${seed} piece ${wx},${wy} deal ${deal} (${p.biome} ${p.main.kind})`
    assert.deepEqual(cornerJoints(walk(p), (x, y) => isPier(p.cells[y]?.[x]?.overlay)), [], `${at}: pier cells joined only at a corner`)
    const seen = flood(p.spawnPoint, walk(p))
    for (const [side, g] of Object.entries(p.gates).filter(([side]) => !p.shut.includes(side) && !p.pockets.some(k => k.side === side))) assert.equal(seen[g.y * PIECE + g.x], 1, `${at}: gate ${side} cut off`)
    for (const s of p.small) {
      assert.ok(inPad(seen, s), `${at}: the ${s.kind} at ${s.x},${s.y} is cut off`)
      // a hut whose door could not be reached lost it without a word
      if (s.kind === 'hut') { huts++; assert.ok(p.doors.some(d => d.x === s.x && d.y === s.y), `${at}: the hut at ${s.x},${s.y} has no door`) }
    }
  }
  assert.ok(huts >= 5, `${huts} huts`)
})

// ---- the road inside a piece ------------------------------------------------------
// A piece with a road edge is laid round its roads (features.js): a road from
// each road gate to a junction beside the main thing, or to the hub of a
// village or of a tale's place; a piece with no road edge as it always was.
const SIDES = ['N', 'E', 'S', 'W']
const PAD = { village: 12, ring: 6, cave: 5, camp: 6, boss: 7, ruin: 8, landmark: 7,   // as features.js opens them
  farmstead: 10, orchard: 8, mill: 7, peat: 7, fisher: 8, fold: 7, quarry: 7, well: 6, field: 6,
  rest: 5, shrine: 5, inn: 10, tower: 8 }
// the roadside's wayside places stand by the junction, their ground reaching the road (test/wilds-land.test.js)
const WAYSIDE = ['rest', 'shrine', 'inn', 'tower']
const CALM = 10   // at toughness 1 and 2, no foe of a pack this near a road
const sidesOf = sides => SIDES.filter(s => sides[s])
// Road pieces round home that are neither a village nor Kalevanlinna, nearest first.
function roadPieces(seed, n, keep = () => true) {
  const out = []
  for (let r = 0; r <= 30 && out.length < n; r++) for (let wy = -r; wy <= r && out.length < n; wy++) for (let wx = -r; wx <= r && out.length < n; wx++) {
    if (Math.max(Math.abs(wx), Math.abs(wy)) !== r) continue
    const cls = pieceClass(seed, wx, wy)
    if (cls === 'village' || cls === 'city' || cls === 'wild' || sidesOf(roadSides(seed, wx, wy)).length === 0) continue
    if (keep(wx, wy)) out.push({ wx, wy })
  }
  return out
}
function villagePieces(seed, n) {
  const out = []
  for (let r = 0; r <= 12 && out.length < n; r++) for (let wy = -r; wy <= r && out.length < n; wy++) for (let wx = -r; wx <= r && out.length < n; wx++)
    if (Math.max(Math.abs(wx), Math.abs(wy)) === r && pieceClass(seed, wx, wy) === 'village') out.push({ wx, wy })
  return out
}
// Ten road pieces a seed, each dealt four times, and four villages a seed
// dealt twice; built once, shared by the tests below.
let sample = null, villages = null
const roadSample = () => sample ??= SEEDS.flatMap(seed => roadPieces(seed, 10).flatMap(({ wx, wy }) => [0, 1, 2, 3].map(deal => built(seed, wx, wy, deal))))
const villageSample = () => villages ??= SEEDS.flatMap(seed => villagePieces(seed, 4).flatMap(({ wx, wy }) => [0, 1].map(deal => built(seed, wx, wy, deal))))

// Every road gate of the piece reaches every other, and the junction, over
// walkable road cells alone.
function checkRoads({ t, piece, walk, at }) {
  assert.ok(piece.road, `${at}: no road recorded`)
  const names = sidesOf(piece.road.sides), gates = names.map(s => t.gateInner(s))
  assert.ok(gates.length >= 1, `${at}: a road piece with no road gate`)
  const seen = flood(gates[0], (x, y) => t.onRoad(x, y) && walk(x, y))
  for (const [i, g] of gates.entries()) assert.equal(seen[g.y * PIECE + g.x], 1, `${at}: the road from gate ${names[0]} does not reach gate ${names[i]}`)
  const j = piece.road.junction
  assert.equal(seen[j.y * PIECE + j.x], 1, `${at}: the roads do not meet at the junction ${j.x},${j.y}`)
}

test('in a road piece every road gate reaches every other over road cells alone, for deals 0..3', () => {
  const pieces = roadSample()
  assert.equal(pieces.length, 120)
  const ways = new Set()
  for (const b of pieces) { checkRoads(b); ways.add(sidesOf(b.piece.road.sides).length) }
  // through roads and junctions both
  assert.ok(ways.has(2) && ways.has(3), `only pieces with ${[...ways]} road sides in the sample`)
})

test('the same holds where the piece is mostly sea or mostly mountain', () => {
  const seeds = [...SEEDS, 7]
  for (const biome of ['sea', 'mountain']) {
    let n = 0, decks = 0, cuts = 0
    for (const seed of seeds) for (const { wx, wy } of roadPieces(seed, 2, (wx, wy) => pieceBiome(seed, wx, wy) === biome)) for (const deal of [0, 1]) {
      const b = built(seed, wx, wy, deal)
      checkRoads(b)
      n++
      for (let y = FRAME; y < PIECE - FRAME; y++) for (let x = FRAME; x < PIECE - FRAME; x++) {
        if (!b.t.onRoad(x, y)) continue
        if (isPier(b.t.propAt(x, y))) decks++
        if (/^ow_road_mtn_/.test(b.t.groundAt(x, y))) cuts++
      }
    }
    assert.ok(n >= 8, `found only ${n / 2} road pieces of ${biome} country round home in seeds ${seeds}`)
    // the sample crosses what it is meant to cross
    if (biome === 'sea') assert.ok(decks > 50, `${decks} road cells of deck over the sea`)
    else assert.ok(cuts > 200, `${cuts} road cells of mountain road`)
  }
})

test('the junction keeps clear of the main thing', () => {
  for (const b of roadSample()) {
    const { t, piece, at } = b
    const j = piece.road.junction, m = piece.main, pad = PAD[m.kind]
    for (const v of [j.x, j.y]) assert.ok(v >= FRAME + 8 && v <= PIECE - FRAME - 9, `${at}: the junction ${j.x},${j.y} is out of its box`)
    if (WAYSIDE.includes(m.kind)) continue
    assert.ok(Math.hypot(j.x - m.x, j.y - m.y) >= pad + 4, `${at}: the junction ${j.x},${j.y} is ${Math.hypot(j.x - m.x, j.y - m.y).toFixed(1)} from the ${m.kind} at ${m.x},${m.y}`)
    // nor does a road run through the main thing's pad
    for (let dy = -pad; dy <= pad; dy++) for (let dx = -pad; dx <= pad; dx++)
      if (dx * dx + dy * dy <= pad * pad) assert.ok(!t.onRoad(m.x + dx, m.y + dy), `${at}: a road runs through the ${m.kind}'s pad at ${m.x + dx},${m.y + dy}`)
  }
})

test('a tale place on a road piece keeps its hub and the road reaches it', () => {
  // (a Sampo piece is laid out as a tale's place, and goes the same way)
  const lands = { nakki: ['forest', 'autumn', 'marsh'], tar: ['sea', 'marsh'], sampo_mountain: ['mountain'] }
  for (const seed of [3, 77]) for (const [id, land] of Object.entries(lands)) {
    const spots = roadPieces(seed, 2, (wx, wy) => pieceClass(seed, wx, wy) === 'roadside' && land.includes(pieceBiome(seed, wx, wy)))
    assert.equal(spots.length, 2, `seed ${seed}: too little roadside ${land} land for ${id}`)
    for (const [deal, { wx, wy }] of spots.entries()) {
      const b = built(seed, wx, wy, deal, id)
      const { t, piece, at } = b
      // the place is laid out as on a piece with no road: its hub is where the roads meet
      const hub = layoutTale(id, mulberry32(hashInt(seed, wx, wy, 500 + deal)), side => t.gateInner(side)).hub
      assert.deepEqual(piece.road?.junction, hub, `${at}: the roads meet at ${JSON.stringify(piece.road?.junction)}, not at the hub`)
      assert.deepEqual(piece.spawnPoint, hub, at)
      const seen = flood(hub, alongPaths(b))
      for (const s of sidesOf(piece.road.sides)) {
        const g = t.gateInner(s)
        assert.ok(t.onRoad(g.x, g.y), `${at}: gate ${s} carries no road into the piece`)
        assert.equal(seen[g.y * PIECE + g.x], 1, `${at}: the road from gate ${s} does not reach the hub`)
      }
      checkPaths(b)
    }
  }
})

test('every gate and small thing of a road piece is still reached on foot from the spawn point', () => {
  let small = 0
  for (const b of [...roadSample(), ...villageSample()]) {
    const { piece, walk, at } = b
    const seen = flood(piece.spawnPoint, walk)
    for (const [side, g] of Object.entries(piece.gates)) if (b.t.gateOpen(side) && !piece.pockets.some(k => k.side === side)) assert.equal(seen[g.y * PIECE + g.x], 1, `${at}: gate ${side} cut off`)
    for (const s of piece.small) { small++; assert.ok(inPad(seen, s), `${at}: the ${s.kind} at ${s.x},${s.y} is cut off`) }
    checkPaths(b)
  }
  assert.ok(small > 200, `${small} small things`)
})

test('no pack near the road at toughness 1 and 2', () => {
  let packs = 0, pieces = 0
  for (const b of [...roadSample(), ...villageSample()]) {
    const { t, piece, at } = b
    if (piece.tier > 2) continue
    pieces++
    const road = []
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (t.onRoad(x, y)) road.push({ x, y })
    const gap = p => Math.min(...road.map(c => Math.hypot(c.x - p.x, c.y - p.y)))
    for (const k of piece.packs) {
      packs++
      assert.ok(!k.road, `${at}: a pack posted on the road`)
      for (const s of piece.spawns.filter(s => s.kind !== 'chest' && Math.hypot(s.x - k.x, s.y - k.y) <= 3))
        assert.ok(gap(s) >= CALM, `${at}: a ${s.species ?? s.kind} of the pack at ${k.x},${k.y} stands ${gap(s).toFixed(1)} tiles from the road`)
    }
  }
  assert.ok(pieces >= 40 && packs >= 20, `${packs} packs in ${pieces} calm road pieces`)
})

test('a wild piece is laid out as before', () => {
  let n = 0
  for (const seed of SEEDS) for (const { wx, wy, deal } of samplePieces(seed)) {
    if (sidesOf(roadSides(seed, wx, wy)).length) continue
    const { t, piece, laid, at } = built(seed, wx, wy, deal)
    n++
    assert.equal(piece.road, null, at)
    assert.equal(piece.cls, 'wild', at)
    assert.ok(!laid.some(l => l.kind === 'road'), `${at}: a road laid on a wild piece`)
    const hub = { x: piece.main.x, y: piece.main.y }
    const endsAtHub = l => l.x1 === hub.x && l.y1 === hub.y
    // (the bridges round: a shut gate has no path; one the land cannot join to the hub has a shore trail)
    for (const side of SIDES) {
      const g = t.gateInner(side)
      const from = laid.filter(l => l.kind === 'path' && l.width === 2 && l.x0 === g.x && l.y0 === g.y)
      if (!t.gateOpen(side)) { assert.equal(from.length, 0, `${at}: a path from shut gate ${side}`); continue }
      assert.ok(from.some(endsAtHub), `${at}: no path two wide from gate ${side} to the hub`)
      const pocket = piece.pockets.find(k => k.side === side)
      if (pocket && !(pocket.end.x === piece.gates[side].x && pocket.end.y === piece.gates[side].y)) assert.ok(from.some(l => l.x1 === pocket.end.x && l.y1 === pocket.end.y), `${at}: no shore trail from gate ${side}`)
    }
    for (const s of piece.small) for (const l of laid.filter(l => l.x0 === s.x && l.y0 === s.y)) assert.ok(endsAtHub(l), `${at}: the ${s.kind}'s trail leads elsewhere`)
  }
  assert.ok(n >= 20, `only ${n} wild pieces in the sample`)
})

test('a village is entered by its roads: each reaches the square over road cells, cobbled inside the village', () => {
  // the village's layout keeps its streets clear for a road three wide (features.js street)
  assert.equal(ROAD_WIDTH, 3)
  let streets = 0
  // and a desert village (seed 7 Sammalranta), whose streets are sand paving
  const desert = built(7, 8, -2, 0)
  assert.ok(desert.piece.doors.filter(d => d.tier === 'safe').every(d => d.look.wall === 'adobe'), `${desert.at}: not a desert village`)
  for (const b of [...villageSample(), desert]) {
    const { t, piece, walk, laid, at } = b
    const c = piece.main
    assert.deepEqual(piece.road?.junction, { x: c.x, y: c.y }, `${at}: the roads do not meet at the hub`)
    for (const s of sidesOf(piece.road.sides)) {
      const seen = flood(t.gateInner(s), (x, y) => t.onRoad(x, y) && walk(x, y))
      let square = false
      for (let y = c.y - 4; y <= c.y + 4; y++) for (let x = c.x - 4; x <= c.x + 4; x++) if (Math.hypot(x - c.x, y - c.y) <= 4 && seen[y * PIECE + x]) square = true
      assert.ok(square, `${at}: the road from gate ${s} does not reach the square`)
      streets++
    }
    // a gate with no road keeps a trail
    // (an open one: a gate the water shuts has no way at all)
    for (const s of SIDES.filter(s => !piece.road.sides[s] && t.gateOpen(s))) {
      const g = t.gateInner(s)
      assert.ok(laid.some(l => l.kind === 'path' && l.width === 1 && l.x0 === g.x && l.y0 === g.y), `${at}: gate ${s} has no trail`)
    }
    for (let y = c.y - 12; y <= c.y + 12; y++) for (let x = c.x - 12; x <= c.x + 12; x++) {
      if (Math.hypot(x - c.x, y - c.y) > 12 || !t.onRoad(x, y) || t.kind(x, y) === 'water') continue
      assert.ok(isVillageStreet(t.groundAt(x, y)), `${at}: the street at ${x},${y} is ${t.groundAt(x, y)}, not cobbled`)
      assert.ok(walk(x, y), `${at}: the street at ${x},${y} is built on (${t.propAt(x, y)})`)
    }
  }
  assert.ok(streets >= 40, `${streets} streets`)
})

// The sheep fold of a fold village stands south-east of the square; where a
// road gate opens right beside it, the road passes through its corner and the
// fence leaves a gap there. Seeds 1 (2,13), 42 (2,-2) deal 1 and 11 (11,8)
// deal 1 are three such villages.
test('a fold village\'s pen never stands on a road, and every road gate reaches the square', () => {
  const cases = [[1, 2, 13, 0], [42, 2, -2, 1], [11, 11, 8, 1]]
  for (const seed of [1, 7, 42]) for (const { wx, wy } of villagePieces(seed, 5)) for (const deal of [0, 1]) cases.push([seed, wx, wy, deal])
  let fences = 0
  for (const [seed, wx, wy, deal] of cases) {
    const { t, piece, walk, at } = built(seed, wx, wy, deal, null, 'fold')
    const c = piece.main
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const p = t.propAt(x, y)
      if (p?.startsWith('ow_fence')) fences++
      if (!t.onRoad(x, y)) continue
      assert.ok(walk(x, y), `${at}: the road at ${x},${y} is blocked (${p ?? t.groundAt(x, y)})`)
      assert.ok(!p || isPier(p), `${at}: ${p} stands on the road at ${x},${y}`)
    }
    for (const s of sidesOf(piece.road.sides)) {
      const seen = flood(t.gateInner(s), (x, y) => walk(x, y) && (t.onRoad(x, y) || t.groundAt(x, y).startsWith('ow_cobble')))
      let square = false   // (the well stands in the middle)
      for (let y = c.y - 4; y <= c.y + 4; y++) for (let x = c.x - 4; x <= c.x + 4; x++) if (Math.hypot(x - c.x, y - c.y) <= 4 && seen[y * PIECE + x]) square = true
      assert.ok(square, `${at}: the road from gate ${s} does not reach the square`)
    }
  }
  assert.ok(fences > 0, 'no pen was built')
})

// A house's door label is its name in a save (world.solved and world.looted
// name the glassmaker's house by it) and seeds what is inside: a village keeps
// the square and the houses it had before roads. Pinned from main (a39a509):
// the village houses of each village in villageSample(), as label, story,
// kind and look. Re-pinned in the bridges round (GEN 15, which wakes old saves at
// their last village, so no save names a house that went): a gate went to dry
// land where its edge has any (gates.js), and four of the 24 village deals, all
// seed 1, deal their houses along the ways in as they now run (seed 1's home: its
// south road gate moved from 47 to 29). The square and its four houses stay.
const MAIN_HOUSES = {
  '1:0,0:0': '19003265b615', '1:0,0:1': '5ca4b5ce5c04', '1:1,-1:0': '22c934cf565c', '1:1,-1:1': 'e98e01dedb13',
  '1:-1,0:0': '88a2e96bd537', '1:-1,0:1': 'ea54f4e77375', '1:-1,-2:0': '73d90961604e', '1:-1,-2:1': 'f29af7d83f45',
  '3:0,0:0': '39c36c0968b7', '3:0,0:1': '98aba61623d7', '3:3,-4:0': '444497116155', '3:3,-4:1': '670582985d21',
  '3:-4,-1:0': 'c9a15eea71bc', '3:-4,-1:1': 'fa1ec35cd324', '3:-4,0:0': '74d800a8da06', '3:-4,0:1': 'c3de4fb6c445',
  '2024:0,0:0': '2f59c8a1d9a5', '2024:0,0:1': '8b383679a58b', '2024:2,-1:0': '40d1c16cc04e', '2024:2,-1:1': '6a90bceac18b',
  '2024:-2,2:0': '1d2e3fdd55c5', '2024:-2,2:1': 'c7ca8dda9a20', '2024:-2,-3:0': '8f73b53563d9', '2024:-2,-3:1': '7b2a8922b22f',
}
test('a village keeps the square and the houses it had before roads', () => {
  const seen = new Set()
  for (const { seed, piece, at } of villageSample()) {
    const { wx, wy, deal } = piece
    // the square's middle comes from the piece's first two draws, as it always did
    const r = mulberry32(hashInt(seed, wx, wy, 500 + deal))
    const want = wx === 0 && wy === 0 ? { x: 40, y: 40 } : { x: 18 + Math.floor(r() * 44), y: 18 + Math.floor(r() * 44) }
    assert.deepEqual({ x: piece.main.x, y: piece.main.y }, want, `${at}: the square moved`)
    // the four houses every village has, by label
    const labels = new Set(piece.doors.map(d => d.label))
    for (const [dx, dy] of [[-7, -3], [6, -4], [-7, 5], [7, 4]])
      assert.ok(labels.has(`house:wilds:${wx * PIECE + want.x + dx},${wy * PIECE + want.y + dy}`), `${at}: no house at ${dx},${dy} from the square`)
    const houses = piece.doors.filter(d => d.tier === 'safe').map(d => [d.label, d.story, d.kind ?? null, d.look.w, d.look.storeys, d.look.wall]).sort()
    const key = `${seed}:${wx},${wy}:${deal}`
    assert.equal(createHash('sha1').update(JSON.stringify(houses)).digest('hex').slice(0, 12), MAIN_HOUSES[key], `${at}: its houses are not the ones it had on main`)
    seen.add(key)
  }
  assert.equal(seen.size, Object.keys(MAIN_HOUSES).length)
})

// ---- the bridges round: ways go round water, a bridge is one straight span ----------
// (spec docs/superpowers/specs/2026-12-07-bridges-design.md, rules 1-4 and 6)
const CAP = 8
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/wilds-piece-hashes.json', import.meta.url), 'utf8'))
// as tools/wilds/piece-hashes.mjs hashes a piece
const pieceHash = p => {
  const h = createHash('sha1')
  for (const row of p.cells) for (const c of row) h.update(`${c.skin}|${c.overlay ?? ''}|${c.deco ?? ''}|${c.tile};`)
  return h.digest('hex')
}

// whether a piece or the frame's reach round it holds desert country
const holdsDesert = (seed, wx, wy) => {
  for (let y = -8; y < PIECE + 8; y += 2) for (let x = -8; x < PIECE + 8; x += 2) if (biomeAt(seed, wx * PIECE + x, wy * PIECE + y) === 'desert') return true
  return false
}
test('a dry piece is laid exactly as before', () => {
  // (the fixture: main before the bridges round. A piece with no plank on it and its hashed gates on dry land)
  let n = 0
  const moved = []
  const warn = console.warn
  console.warn = () => {}
  try {
    for (const [key, was] of Object.entries(FIXTURE)) {
      if (was.deck !== 0 || !was.dryGates) continue
      const [seed, at, deal] = key.split(':'), [wx, wy] = at.split(',').map(Number)
      // (a piece that holds desert is laid anew since GEN 16: its dry washes, and what grows tall
      // gathered on their banks: test/wilds-wash.test.js. The rule holds for every other.)
      if (holdsDesert(Number(seed), wx, wy)) continue
      n++
      if (pieceHash(generatePiece(Number(seed), wx, wy, Number(deal))) !== was.hash) moved.push(key)
    }
  } finally { console.warn = warn }
  assert.ok(n >= 15, `only ${n} dry pieces with no desert in the fixture`)
  assert.equal(moved.join(' '), '', 'dry pieces laid differently')
})

// The sample of the tests above, built once; and home's block of seed 1 re-dealt.
let sampled = null
const sampleBuilt = () => sampled ??= [
  ...SEEDS.flatMap(seed => samplePieces(seed).map(({ wx, wy, deal }) => built(seed, wx, wy, deal))),
  ...[1, 2, 3].flatMap(deal => [-1, 0, 1].flatMap(wy => [-1, 0, 1].map(wx => built(1, wx, wy, deal)))),
]
// The decks of a piece's interior that no site laid, as groups of cells sharing an edge.
function deckGroups({ t }) {
  const deck = (x, y) => t.inside(x, y) && isPier(t.propAt(x, y)) && !t.onSite(x, y)
  const id = new Int32Array(PIECE * PIECE).fill(-1), groups = []
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    if (!deck(x, y) || id[y * PIECE + x] >= 0) continue
    const cells = [], stack = [[x, y]]
    id[y * PIECE + x] = groups.length
    while (stack.length) {
      const [cx, cy] = stack.pop()
      cells.push({ x: cx, y: cy })
      for (const [dx, dy] of N4) {
        const nx = cx + dx, ny = cy + dy
        if (deck(nx, ny) && id[ny * PIECE + nx] < 0) { id[ny * PIECE + nx] = groups.length; stack.push([nx, ny]) }
      }
    }
    groups.push(cells)
  }
  return { groups, id }
}
// Why a group of deck cells is not one straight footbridge (null: it is one):
// at most two lanes side by side, each unbroken, at most CAP long, with dry
// ground to walk on at both ends of every lane.
function notFootbridge({ t, walk }, cells) {
  const has = new Set(cells.map(c => c.y * PIECE + c.x))
  const xs = cells.map(c => c.x), ys = cells.map(c => c.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  // (a site's own ground is an end too: what stands on it there is walked round)
  const dry = (x, y) => (walk(x, y) || t.onSite(x, y)) && !isPier(t.propAt(x, y)) && t.kind(x, y) !== 'water'
  const reasons = []
  for (const horizontal of [true, false]) {
    const [a0, a1, b0, b1] = horizontal ? [x0, x1, y0, y1] : [y0, y1, x0, x1]   // a along the span, b across it
    const at = (a, b) => horizontal ? [a, b] : [b, a]
    if (b1 - b0 + 1 > 2) { reasons.push(`${b1 - b0 + 1} lanes`); continue }
    if (a1 - a0 + 1 > CAP) { reasons.push(`${a1 - a0 + 1} long`); continue }
    let why = null
    for (let b = b0; b <= b1 && !why; b++) {
      const lane = []
      for (let a = a0; a <= a1; a++) { const [x, y] = at(a, b); if (has.has(y * PIECE + x)) lane.push(a) }
      if (lane.length !== lane.at(-1) - lane[0] + 1) why = 'a lane with a gap'
      else if (!dry(...at(lane[0] - 1, b)) || !dry(...at(lane.at(-1) + 1, b))) why = 'a lane that ends on no land'
    }
    if (!why) return null
    reasons.push(why)
  }
  return reasons.join(' / ')
}

test('every deck cell is one straight span or a road\'s', () => {
  const wrong = []
  let foot = 0, road = 0, cells = 0
  for (const b of sampleBuilt()) {
    for (const g of deckGroups(b).groups) {
      cells += g.length
      if (g.every(c => b.t.onRoad(c.x, c.y))) { road++; continue }
      const why = notFootbridge(b, g)
      if (why) wrong.push(`${b.at}: ${g.length} cells from ${g[0].x},${g[0].y}: ${why}`)
      else foot++
    }
  }
  assert.equal(wrong.length, 0, `${wrong.length} decks that are no straight footbridge:\n${wrong.slice(0, 12).join('\n')}`)
  // the sample is worth its name: some footbridges, some road bridges
  assert.ok(foot >= 5 && road >= 3, `${foot} footbridges, ${road} road bridges, ${cells} deck cells`)
})

test('no footbridge touches another', () => {
  const wrong = []
  for (const b of sampleBuilt()) {
    const { id } = deckGroups(b)
    for (let y = 1; y < PIECE; y++) for (let x = 1; x < PIECE - 1; x++) {
      const a = id[y * PIECE + x]
      if (a < 0) continue
      for (const dx of [-1, 1]) { const o = id[(y - 1) * PIECE + x + dx]; if (o >= 0 && o !== a) wrong.push(`${b.at}: at ${x},${y}`) }
    }
  }
  assert.equal(wrong.length, 0, wrong.slice(0, 8).join('\n'))
})

test('a pass through the mountains is still cut', () => {
  let cut = 0
  for (const seed of SEEDS) {
    const { wx, wy } = pieceIn(seed, 'mountain')
    for (const deal of [0, 1]) {
      const b = built(seed, wx, wy, deal)
      checkPaths(b)   // every open gate is reached along the paths
      for (let y = FRAME; y < PIECE - FRAME; y++) for (let x = FRAME; x < PIECE - FRAME; x++) {
        if (!b.t.onPath(x, y) || b.t.onSite(x, y) || b.t.rawKind(x, y) !== 'mass') continue
        cut++
        assert.ok(b.walk(x, y) && /^ow_(mtn_|road_mtn)/.test(b.t.groundAt(x, y)), `${b.at}: the pass at ${x},${y} is ${b.t.propAt(x, y) ?? b.t.groundAt(x, y)}`)
      }
    }
  }
  assert.ok(cut > 100, `${cut} cells of pass`)
})

test('a path says whether it was laid, and lays nothing when there is no way', () => {
  // seed 7's piece 2,3: a lake country piece (the spec's worst picture)
  const t = makeTerrain(7, 2, 3, 0)
  let dry = null, far = null
  for (let y = FRAME + 2; y < PIECE - FRAME - 2 && !far; y++) for (let x = FRAME + 2; x < PIECE - FRAME - 2; x++) {
    if (t.kind(x, y) !== 'land' || t.kind(x + 1, y) !== 'land') continue
    dry ??= { x, y }
    // a cell of land that water more than the cap wide keeps from the first
    if (dry && Math.abs(x - dry.x) + Math.abs(y - dry.y) > 30) far ??= { x, y }
  }
  assert.ok(dry)
  assert.equal(t.path(dry.x, dry.y, dry.x + 1, dry.y, 1), true)
  // out in the lake there is nothing to stand on: no way, and not a cell laid
  let lake = null
  for (let y = FRAME + 10; y < PIECE - FRAME - 10 && !lake; y++) for (let x = FRAME + 10; x < PIECE - FRAME - 10; x++) {
    let wet = true
    for (let dy = -9; dy <= 9 && wet; dy++) for (let dx = -9; dx <= 9; dx++) if (t.rawKind(x + dx, y + dy) !== 'water') { wet = false; break }
    if (wet) { lake = { x, y }; break }
  }
  assert.ok(lake, 'no open water in the piece')
  const before = []
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (t.onPath(x, y)) before.push(y * PIECE + x)
  assert.equal(t.path(dry.x, dry.y, lake.x, lake.y, 2), false)
  let after = 0
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (t.onPath(x, y)) after++
  assert.equal(after, before.length)
})

// ---- the bridges round: the mainland, shore trails, shut gates -------------------------
// (spec rules 5, 5a, 8 and 9.) Seed 7's pieces round home, deals 0 and 1, each
// built once and judged on the spot: only what was found wrong is kept.
let block = null
const blockOf7 = () => {
  if (block) return block
  block = { pieces: 0, wild: 0, split: 0, offMainland: [], gates: 0, pockets: 0, bare: 0, cutOff: [], badTrail: [], small: 0, smallCut: [], shut: 0, shutPath: [] }
  const overlap = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] && b[i]) return true; return false }
  for (let wy = -4; wy <= 4; wy++) for (let wx = -4; wx <= 4; wx++) for (const deal of [0, 1]) {
    if (isCityPiece(wx, wy)) continue
    const b = built(7, wx, wy, deal)
    const { t, piece, walk, at, laid } = b
    block.pieces++
    const open = SIDES.filter(side => t.gateOpen(side))
    const wet = (x, y) => t.kind(x, y) === 'water' && !isPier(t.propAt(x, y))
    const dryRound = (c, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (wet(c.x + dx, c.y + dy)) return false; return true }
    // rule 8: a main thing free to stand anywhere stands on the land most open gates come to
    if (!sidesOf(roadSides(7, wx, wy)).length && piece.main.kind !== 'village' && !(wx === 0 && wy === 0)) {
      block.wild++
      const raw = makeTerrain(7, wx, wy, deal)
      const sets = open.map(side => { const g = raw.gateInner(side); return raw.reach(g.x, g.y, 2) })
      const held = sets.map(r => sets.filter(o => overlap(r, o)).length)
      const most = Math.max(0, ...held)
      if (held.some(n => n < most)) block.split++
      const lands = sets.filter((r, i) => held[i] === most)
      const room = lands.some(r => { for (let y = 18; y <= 61; y++) for (let x = 18; x <= 61; x++) if (r[y * PIECE + x] && [-2, -1, 0, 1, 2].every(dy => [-2, -1, 0, 1, 2].every(dx => raw.kind(x + dx, y + dy) !== 'water'))) return true; return false })
      if (room && !lands.some(r => r[piece.main.y * PIECE + piece.main.x])) block.offMainland.push(at)
    }
    // rules 5 and 5a: an open gate is reached from the spawn point, or has a shore trail onto dry land
    const seen = flood(piece.spawnPoint, walk)
    for (const side of open) {
      block.gates++
      const g = piece.gates[side], pocket = piece.pockets.find(k => k.side === side)
      if (seen[g.y * PIECE + g.x] === 1) continue
      if (!pocket) { block.cutOff.push(`${at}: gate ${side}`); continue }
      block.pockets++
      // (where the gate's own land has no cell two back from the water, the trail is the corridor alone)
      if (pocket.end.x === g.x && pocket.end.y === g.y) { block.bare++; continue }
      if (flood(g, alongPaths(b))[pocket.end.y * PIECE + pocket.end.x] !== 1) block.badTrail.push(`${at}: gate ${side}: the trail does not come to ${pocket.end.x},${pocket.end.y}`)
      else if (!dryRound(pocket.end, 2)) block.badTrail.push(`${at}: gate ${side}: the trail ends by the water at ${pocket.end.x},${pocket.end.y}`)
    }
    // rule 9: nothing small is dealt where nobody can walk
    for (const s of piece.small) { block.small++; if (!inPad(seen, s)) block.smallCut.push(`${at}: the ${s.kind} at ${s.x},${s.y}`) }
    // rule 5: a shut gate has no way to it
    for (const side of SIDES.filter(side => !open.includes(side))) {
      block.shut++
      // (no path or road is laid from it or to it; one bound elsewhere may pass by)
      const g = t.gateInner(side)
      if (laid.some(l => (l.x0 === g.x && l.y0 === g.y) || (l.x1 === g.x && l.y1 === g.y))) block.shutPath.push(`${at}: gate ${side}`)
    }
  }
  return block
}
const few = list => `${list.length}:\n${list.slice(0, 10).join('\n')}`

test('a free-placed main stands on the mainland', () => {
  const k = blockOf7()
  assert.equal(k.offMainland.length, 0, few(k.offMainland))
  // the sample is worth its name: wild pieces whose gates the water parts
  assert.ok(k.wild >= 60 && k.split >= 5, `${k.wild} wild pieces, ${k.split} with gates on more than one land`)
})

test('every open gate is reached or has a shore trail', () => {
  const k = blockOf7()
  assert.equal(k.cutOff.length, 0, few(k.cutOff))
  assert.equal(k.badTrail.length, 0, few(k.badTrail))
  assert.ok(k.gates >= 500 && k.pockets >= 3, `${k.gates} open gates, ${k.pockets} shore trails`)
  // a gate with no land of its own to lay a trail on is rare
  assert.ok(k.bare <= k.gates / 50, `${k.bare} gates of ${k.gates} with a corridor and nothing more`)
})

test('every small thing can be walked to from the spawn point', () => {
  const k = blockOf7()
  assert.equal(k.smallCut.length, 0, few(k.smallCut))
  assert.ok(k.small >= 300, `${k.small} small things`)
})

test('a shut gate has no path to it', () => {
  const k = blockOf7()
  assert.equal(k.shutPath.length, 0, few(k.shutPath))
  assert.ok(k.shut >= 10, `${k.shut} shut gates`)
})

test('a tale\'s place lays out toward an open gate', () => {
  // the fold's wood lies along the way in from the farthest gate: of the open ones
  const inner = { N: { x: 40, y: 6 }, E: { x: 73, y: 40 }, S: { x: 40, y: 73 }, W: { x: 6, y: 40 } }
  const lay = shut => layoutTale('fold', mulberry32(5), side => shut.includes(side) ? null : inner[side])
  const all = lay([])
  const dist = (g, geo) => Math.hypot(g.x - geo.cx, g.y - geo.cy)
  const far = SIDES.slice().sort((a, b) => dist(inner[b], all) - dist(inner[a], all))
  // (the first band lies a fifth of the way in from the gate)
  const from = (geo, side) => Math.hypot(geo.burns[0].x - Math.round(inner[side].x + (geo.cx - inner[side].x) * 0.2), geo.burns[0].y - Math.round(inner[side].y + (geo.cy - inner[side].y) * 0.2))
  assert.equal(from(all, far[0]), 0)
  const less = lay([far[0]])
  assert.equal(less.cx, all.cx)
  assert.equal(from(less, far[1]), 0, 'the wood does not lie toward the farthest open gate')
  // with every gate shut it is laid as before, not left out
  assert.equal(lay(SIDES).burns.length, 4)
})
