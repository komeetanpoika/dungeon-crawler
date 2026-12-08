// The bridges of a block of Wilds pieces, counted, and what the water leaves
// reachable: how the bridges round's prices (renderer/wilds/ways.js COST) are
// tuned and its before and after are shown.
//
//   node tools/wilds/bridges.mjs stats <seed> <n> [--deals N]
//   node tools/wilds/bridges.mjs reach <seed> <n> [--no-tales]
//
// To try other prices without editing ways.js: --toll N, --span-cell N,
// --bank N (COST.TOLL, COST.SPAN_CELL, COST.BANK), with either command.
//
// Both take the (2n+1) x (2n+1) pieces round home. Kalevanlinna's four are
// left out of `stats` and walked through in `reach`.
//
// stats: pieces holding planks no site laid, the planks grouped into bridges
// (cells sharing an edge): footbridges with their lengths, road bridges, and
// every group that is neither one straight footbridge (two lanes at most, the
// cap long at most, dry ground at both ends of every lane) nor all a road's;
// gates open and shut and shore trails; and made ground, the interior cells
// the land lays as water that end up dry without a plank (pads and tales'
// ways make it: spec rule 11).
//
// reach: the block stitched together and walked from home's spawn point over
// the game's own cells: main things, villages and road gates come to, the
// share of walkable ground, and each tale's place, generated on every piece
// its village's tale may pick and walked into from a gate the walk reached;
// and the Sampo's three places, each on the fitting piece of the block the
// world takes for it (nearest the city first), walked to its pier's end.
//
// It reads only what the generator has had since before the round, so the
// same file run from a checkout of older code gives the numbers to compare.
// The two commands are also exported (bridgeStats, bridgeReach) for
// test/wilds-bridges-world.test.js.
import { pathToFileURL } from 'node:url'
import { makeTerrain } from '../../renderer/wilds/terrain.js'
import { placeFeatures } from '../../renderer/wilds/features.js'
import { generatePiece } from '../../renderer/wilds/piece.js'
import * as worlds from '../../renderer/wilds/world.js'
import * as tales from '../../renderer/wilds/tales.js'
import * as sampoPlaces from '../../renderer/wilds/city/sampo-places.js'
import * as sampo from '../../renderer/wilds/city/sampo.js'
import { PIECE, pieceKey, tierAt, pieceBiome, lootDepthFor, villageAt } from '../../renderer/wilds/layout.js'
import { pieceClass, roadSides } from '../../renderer/wilds/roads.js'
import { isCityPiece } from '../../renderer/wilds/city/geometry.js'
import { TILE } from '../../renderer/systems/entities.js'

const CAP = 8
const SIDES = ['N', 'E', 'S', 'W']
const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
const OPPOSITE = { N: 'S', E: 'W', S: 'N', W: 'E' }
const N4 = Object.values(STEP)
const isPier = s => (s ?? '').startsWith('ow_pier')

// A piece as piece.js makes it, with its terrain kept.
function built(seed, wx, wy, deal) {
  const t = makeTerrain(seed, wx, wy, deal)
  const tier = tierAt(wx, wy)
  const piece = {
    key: pieceKey(wx, wy), wx, wy, deal, tier, biome: pieceBiome(seed, wx, wy), cls: pieceClass(seed, wx, wy), road: null, coach: null,
    main: null, small: [], packs: [], tale: null, points: [], villageTale: null, villagePoints: [], cells: null, spawns: [], caves: [], doors: [], signs: [], village: null,
    spawnPoint: null, gates: t.gates, lootDepth: lootDepthFor(tier), pockets: [],
  }
  placeFeatures(t, piece)
  t.finish()
  return { t, piece }
}

export function bridgeStats(seed, n, deals = 1) {
  const sum = { seed, n, deals, pieces: 0, wild: 0, withDeck: 0, wildWithFoot: 0, deck: 0, siteDeck: 0, foot: 0, trail: 0, road: 0, wrong: [], lengths: [], made: 0, open: 0, shut: 0, pockets: 0, bare: 0, small: 0 }
  for (let wy = -n; wy <= n; wy++) for (let wx = -n; wx <= n; wx++) for (let deal = 0; deal < deals; deal++) {
    if (isCityPiece(wx, wy)) continue
    const { t, piece } = built(seed, wx, wy, deal)
    const at = `${wx},${wy} deal ${deal}`
    const isRoad = SIDES.some(side => roadSides(seed, wx, wy)[side])
    sum.pieces++
    if (!isRoad) sum.wild++
    sum.small += piece.small.length
    for (const side of SIDES) { if (t.gateOpen?.(side) ?? true) sum.open++; else sum.shut++ }
    for (const k of piece.pockets) { sum.pockets++; if (k.end.x === piece.gates[k.side].x && k.end.y === piece.gates[k.side].y) sum.bare++ }
    const deck = (x, y) => t.inside(x, y) && isPier(t.propAt(x, y)) && !t.onSite(x, y)
    const dry = (x, y) => (t.walkable(x, y) || t.onSite(x, y)) && !isPier(t.propAt(x, y)) && t.kind(x, y) !== 'water'
    const seen = new Uint8Array(PIECE * PIECE)
    let foot = 0, any = 0
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      if (t.inside(x, y) && t.rawKind(x, y) === 'water' && t.kind(x, y) !== 'water') sum.made++
      if (t.inside(x, y) && isPier(t.propAt(x, y)) && t.onSite(x, y)) sum.siteDeck++
      if (!deck(x, y) || seen[y * PIECE + x]) continue
      const cells = [], stack = [[x, y]]
      seen[y * PIECE + x] = 1
      while (stack.length) {
        const [cx, cy] = stack.pop()
        cells.push({ x: cx, y: cy })
        for (const [dx, dy] of N4) if (deck(cx + dx, cy + dy) && !seen[(cy + dy) * PIECE + cx + dx]) { seen[(cy + dy) * PIECE + cx + dx] = 1; stack.push([cx + dx, cy + dy]) }
      }
      any++
      sum.deck += cells.length
      if (cells.every(c => t.onRoad(c.x, c.y))) { sum.road++; continue }
      const why = notFootbridge(cells, dry)
      // (a group that is no straight footbridge counts as a footbridge all the same: it is some bridge of a path's)
      foot++
      if (why.reason) sum.wrong.push(`${at}: ${cells.length} cells from ${cells[0].x},${cells[0].y}: ${why.reason}`)
      else { sum.foot++; sum.lengths.push(why.long); if (why.lanes === 1) sum.trail++ }
    }
    if (any) sum.withDeck++
    if (!isRoad && foot) sum.wildWithFoot++
  }
  return sum
}
// Why a group of plank cells is not one straight footbridge ({ reason }), or
// how long and how wide it is ({ long, lanes }).
function notFootbridge(cells, dry) {
  const has = new Set(cells.map(c => c.y * PIECE + c.x))
  const xs = cells.map(c => c.x), ys = cells.map(c => c.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const reasons = []
  for (const horizontal of [true, false]) {
    const [a0, a1, b0, b1] = horizontal ? [x0, x1, y0, y1] : [y0, y1, x0, x1]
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
    if (!why) return { long: a1 - a0 + 1, lanes: b1 - b0 + 1 }
    reasons.push(why)
  }
  return { reason: reasons.join(' / ') }
}
function printStats(sum) {
  const hist = {}
  for (const l of sum.lengths) hist[l] = (hist[l] ?? 0) + 1
  console.log(`seed ${sum.seed}, ${2 * sum.n + 1}x${2 * sum.n + 1} pieces less the city's, ${sum.deals} deal${sum.deals > 1 ? 's' : ''}: ${sum.pieces} pieces (${sum.wild} with no road)`)
  console.log(`pieces with planks no site laid: ${sum.withDeck} of ${sum.pieces}; with a footbridge, of those with no road: ${sum.wildWithFoot} of ${sum.wild} (${(100 * sum.wildWithFoot / Math.max(1, sum.wild)).toFixed(0)} %)`)
  console.log(`plank cells: ${sum.deck} (sites' own piers and jetties besides: ${sum.siteDeck})`)
  console.log(`bridges: ${sum.foot} straight footbridges (${sum.trail} one lane wide: a trail's), ${sum.road} road bridges, ${sum.wrong.length} that are neither`)
  console.log(`footbridge lengths: ${Object.entries(hist).map(([l, c]) => `${l}: ${c}`).join(', ') || 'none'}`)
  console.log(`gates: ${sum.open} open, ${sum.shut} shut; shore trails: ${sum.pockets} (${sum.bare} with the corridor alone)`)
  console.log(`made ground (water the land lays, dry with no plank): ${sum.made} cells; small things: ${sum.small}`)
  for (const w of sum.wrong.slice(0, 20)) console.log(`  not a straight footbridge: ${w}`)
}

export function bridgeReach(seed, n, { withTales = true } = {}) {
  const world = worlds.makeWorld(null, { seed })
  const size = (2 * n + 1) * PIECE
  const inBlock = (wx, wy) => Math.abs(wx) <= n && Math.abs(wy) <= n
  const pieces = new Map()
  for (let wy = -n; wy <= n; wy++) for (let wx = -n; wx <= n; wx++) pieces.set(pieceKey(wx, wy), worlds.getPiece(world, wx, wy))
  const floor = new Uint8Array(size * size)
  for (const p of pieces.values()) for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++)
    if (p.cells[y][x].tile === TILE.FLOOR) floor[((p.wy + n) * PIECE + y) * size + (p.wx + n) * PIECE + x] = 1
  const idx = (p, c) => ((p.wy + n) * PIECE + c.y) * size + (p.wx + n) * PIECE + c.x
  const home = pieces.get('0,0')
  const seen = new Uint8Array(size * size)
  const stack = [idx(home, home.spawnPoint)]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % size, y = (i - x) / size
    if (x > 0 && floor[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1) }
    if (x < size - 1 && floor[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1) }
    if (y > 0 && floor[i - size] && !seen[i - size]) { seen[i - size] = 1; stack.push(i - size) }
    if (y < size - 1 && floor[i + size] && !seen[i + size]) { seen[i + size] = 1; stack.push(i + size) }
  }
  let ground = 0, walked = 0
  for (let i = 0; i < floor.length; i++) { ground += floor[i]; walked += seen[i] }
  const out = {
    seed, n, ground, walked,
    mains: { all: 0, reached: 0, lost: [] }, villages: { all: 0, reached: 0, lost: [] }, roads: { all: 0, reached: 0, lost: [] },
    // (a piece the world would have a tale pass over, its place on an island of its own, is counted apart)
    places: withTales ? { all: 0, reached: 0, lost: [], passed: [] } : null,
  }
  const { mains, villages, roads, places } = out
  for (const p of pieces.values()) {
    if (isCityPiece(p.wx, p.wy)) continue
    const here = p.spawnPoint && seen[idx(p, p.spawnPoint)] === 1
    mains.all++
    if (here) mains.reached++; else mains.lost.push(`${p.key} ${p.biome} ${p.main.kind}`)
    if (p.village) { villages.all++; if (here) villages.reached++; else villages.lost.push(p.key) }
    for (const side of SIDES) if (roadSides(seed, p.wx, p.wy)[side]) {
      roads.all++
      if (seen[idx(p, p.gates[side])] === 1) roads.reached++; else roads.lost.push(`${p.key} ${side}`)
    }
  }
  if (!withTales) return out
  // The Sampo's places (code of before the round has no check of them: it takes the nearest).
  out.sampo = { all: 0, reached: 0, lost: [], passed: [] }
  for (const kind of sampo.PIECE_KINDS ?? []) {
    const w = worlds.makeWorld(null, { seed })
    Object.assign(w.sampo.flags, { heard: true, mark: true, smith: true, gift: true })
    const fits = [...pieces.values()].filter(p => sampoPlaces.fitsPiece(seed, kind, p.wx, p.wy))
      .sort((a, b) => Math.hypot(a.wx - 0.5, a.wy - 2.5) - Math.hypot(b.wx - 0.5, b.wy - 2.5))
    let at = null
    for (const f of fits) { if (sampoPlaces.admitSampo(w, [f]).length) { at = f; break } out.sampo.passed.push(`${kind} on ${f.key}`) }
    if (!at) continue
    out.sampo.all++
    const T = generatePiece(seed, at.wx, at.wy, 0, sampo.PIECES[kind].place)
    const inT = floodPiece(T, T.spawnPoint)
    const ok = SIDES.some(side => {
      const nb = pieces.get(pieceKey(at.wx + STEP[side][0], at.wy + STEP[side][1]))
      return nb && seen[idx(nb, nb.gates[OPPOSITE[side]])] === 1 && inT[T.gates[side].y * PIECE + T.gates[side].x] === 1
    }) && (sampo.PLACE_WALK?.[kind] ?? []).every(label => { const q = T.points.find(o => o.label === label); return q && inT[q.y * PIECE + q.x] === 1 })
    if (ok) out.sampo.reached++; else out.sampo.lost.push(`${kind} on ${at.key}`)
  }
  // Each tale's place: on every piece of the block its village's tale may
  // pick, built for the tale and walked into from a gate the walk came to.
  for (const v of pieces.values()) {
    if (!(v.wx === 0 && v.wy === 0) && !villageAt(seed, v.wx, v.wy)) continue
    const id = tales.taleOf(seed, v)
    if (!id) continue
    const walkedTo = tales.walkedTo?.(seed, v)
    for (const f of tales.fitsOf(seed, v)[id]) {
      const key = pieceKey(f.wx, f.wy)
      if (!inBlock(f.wx, f.wy) || isCityPiece(f.wx, f.wy) || pieceClass(seed, f.wx, f.wy) === 'farmland' || (walkedTo && !walkedTo.has(key))) continue
      if (worlds.placeWalkable && !worlds.placeWalkable(world, v, id, f.wx, f.wy)) { places.passed.push(`${id} of ${v.key} on ${key}`); continue }
      const T = generatePiece(seed, f.wx, f.wy, 0, id)
      places.all++
      const inT = floodPiece(T, T.spawnPoint)
      const ok = SIDES.some(side => {
        const nb = pieces.get(pieceKey(f.wx + STEP[side][0], f.wy + STEP[side][1]))
        return nb && seen[idx(nb, nb.gates[OPPOSITE[side]])] === 1 && inT[T.gates[side].y * PIECE + T.gates[side].x] === 1
      })
      if (ok) places.reached++; else places.lost.push(`${id} of ${v.key} on ${key}`)
    }
  }
  return out
}
function floodPiece(p, from) {
  const seen = new Uint8Array(PIECE * PIECE)
  if (p.cells[from.y]?.[from.x]?.tile !== TILE.FLOOR) return seen
  const stack = [from.y * PIECE + from.x]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % PIECE, y = (i - x) / PIECE
    for (const [dx, dy] of N4) {
      const nx = x + dx, ny = y + dy, j = ny * PIECE + nx
      if (nx < 0 || ny < 0 || nx >= PIECE || ny >= PIECE || seen[j] || p.cells[ny][nx].tile !== TILE.FLOOR) continue
      seen[j] = 1; stack.push(j)
    }
  }
  return seen
}
function printReach({ seed, n, ground, walked, mains, villages, roads, places, sampo: three }) {
  console.log(`seed ${seed}, ${2 * n + 1}x${2 * n + 1} pieces, walked from home's spawn point:`)
  console.log(`main things: ${mains.reached} of ${mains.all}; walkable ground: ${(100 * walked / ground).toFixed(1)} %`)
  console.log(`villages: ${villages.reached} of ${villages.all}; road gates: ${roads.reached} of ${roads.all}`)
  if (mains.lost.length) console.log(`  main things not reached: ${mains.lost.join('; ')}`)
  if (villages.lost.length) console.log(`  villages not reached: ${villages.lost.join('; ')}`)
  if (roads.lost.length) console.log(`  road gates not reached: ${roads.lost.join('; ')}`)
  if (!places) return
  console.log(`tale places (every piece a tale may pick): ${places.reached} of ${places.all}`)
  if (places.lost.length) console.log(`  not reached: ${places.lost.join('; ')}`)
  if (places.passed.length) console.log(`  passed over by its tale (the place cannot be walked into): ${places.passed.join('; ')}`)
  console.log(`the Sampo's places (those with fitting land in the block): ${three.reached} of ${three.all}`)
  if (three.lost.length) console.log(`  not reached: ${three.lost.join('; ')}`)
  if (three.passed.length) console.log(`  passed over (the place cannot be walked into): ${three.passed.join('; ')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
  const has = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true }
  const deals = Number(flag('--deals', 1)), noTales = has('--no-tales')
  const tried = [['--toll', 'TOLL'], ['--span-cell', 'SPAN_CELL'], ['--bank', 'BANK']].map(([name, key]) => [key, flag(name, null)]).filter(([, v]) => v !== null)
  const [cmd, seedArg, nArg] = args
  const seed = Number(seedArg), n = Number(nArg)
  if (!['stats', 'reach'].includes(cmd) || !Number.isFinite(seed) || !Number.isFinite(n)) {
    console.error('usage: bridges.mjs stats <seed> <n> [--deals N]\n       bridges.mjs reach <seed> <n> [--no-tales]\n       (either: --toll N --span-cell N --bank N)')
    process.exit(1)
  }
  console.warn = () => {}
  if (tried.length) {
    const { COST } = await import('../../renderer/wilds/ways.js')
    for (const [key, v] of tried) COST[key] = Number(v)
    console.log(`prices: ${tried.map(([key, v]) => `${key} ${v}`).join(', ')}`)
  }
  if (cmd === 'stats') printStats(bridgeStats(seed, n, deals)); else printReach(bridgeReach(seed, n, { withTales: !noTales }))
}
