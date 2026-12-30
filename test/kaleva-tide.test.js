// The level of the strand's sea in the running game (renderer/pocket/kaleva-tide.js): the
// tiles an ebb changes put on the map, how deep the water is at each level, and how far
// he sees there. (What the levels are: kaleva-countries.test.js. How they are stored:
// kaleva-stored.test.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { makeTide, turnTiles, seaSteps, strandSight, bedsOn, workTide } from '../renderer/pocket/kaleva-tide.js'
import { makeLandStore, SORRY } from '../renderer/pocket/land-store.js'
import { packLand } from '../renderer/pocket/land-file.js'
import { rankOf } from '../renderer/data/strand-beds.js'
import { TILE } from '../renderer/systems/entities.js'
import { Renderer } from '../renderer/render/canvas.js'
import { fakeCanvas } from './helpers/recording-ctx.js'
import { gzipSync } from 'node:zlib'
import { storedLand } from '../tools/pocket/lay-land.mjs'

const LEVELS = [0, 1, 2, 3, 4, 5], NEVER = 99
let stored, pocket, strand, T, w, h, maps, steps, seas
const run = it => { let n = 0; for (let s = it.next(); ; s = it.next(), n++) if (s.done) return { ...s.value, steps: n } }
const copy = map => map.map(row => row.map(c => ({ ...c })))
// a tide on a map of its own, so that the pocket's stays as it was opened
const fresh = () => makeTide({ ...strand, map: copy(strand.map) })
const isWater = c => c.bed ? c.bed === 'sea' : /^ow_(water|pond_|shore_|mud_)/.test(c.skin)
const isRock = c => c.bed === 'sea' && !!c.over && c.thing >= 100 && c.thing < 200
const said = c => { const { visible, explored, ...rest } = c; return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))) }
const alike = (a, b) => { for (const k in a) if (a[k] !== b[k] && !/^(visible|explored)$/.test(k)) return typeof a[k] === 'object' && said(a) === said(b); for (const k in b) if (!(k in a) && !/^(visible|explored)$/.test(k)) return false; return true }
before(() => {
  stored = storedLand()
  pocket = makeKaleva(stored)
  strand = pocket.regions.strand; ({ topology: T, w, h } = strand)
  // the map at every level, made here from the lists alone
  maps = [copy(strand.map)]
  for (const list of strand.tides) { const map = maps.at(-1).map(row => row.slice()); for (const [tile, cell] of list) map[Math.floor(tile / w)][tile % w] = cell; maps.push(map) }
  // which ebb bares each tile
  steps = new Uint8Array(w * h).fill(NEVER)
  for (const k of [...LEVELS].reverse()) for (let i = 0; i < w * h; i++) if (!isWater(maps[k][Math.floor(i / w)][i % w])) steps[i] = k
  const tide = fresh()
  seas = LEVELS.map(k => run(seaSteps(tide, k)))
})
// how far it is from tile i to the nearest of the tiles that `are`, no further than `most`
const far = (i, are, most) => { const x = i % w, y = Math.floor(i / w); let best = Infinity; for (let v = Math.max(0, y - most); v <= Math.min(h - 1, y + most); v++) for (let u = Math.max(0, x - most); u <= Math.min(w - 1, x + most); u++) if (are(v * w + u)) best = Math.min(best, Math.hypot(u - x, v - y)); return best }
const inEntrance = i => { const x = i % w, y = Math.floor(i / w); return T.inField(x, y) }
const shared = i => { const o = T.toOutside(i % w, Math.floor(i / w)); return T.zone(o.X, o.Y) }
const citys = i => { const c = maps[0][Math.floor(i / w)][i % w]; return !c.bed && /^ow_water_[01]$/.test(c.skin) }

test('turned ebb by ebb, the land is what is stored for every level', () => {
  for (const most of [Infinity, 700]) {
    const tide = fresh()
    assert.equal(tide.level, 0)
    for (const k of [1, 2, 3, 4, 5]) {
      let left = Infinity, turns = 0
      while (left) { const now = turnTiles(tide, k, most); assert.ok(now < left); if (now) assert.equal(tide.level, k - 1); left = now; turns++ }
      assert.equal(tide.level, k)
      assert.equal(turns > 1, most < Infinity)
      for (let i = 0; i < w * h; i++) if (tide.sea.depth[i] !== seas[k].depth[i]) assert.fail(`the sea of level ${tide.level}, ${i % w},${Math.floor(i / w)}`)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!alike(tide.map[y][x], maps[k][y][x])) assert.fail(`level ${k} ${x},${y}: ${said(tide.map[y][x])} for ${said(maps[k][y][x])}`)
    }
    for (const k of [6, 5]) assert.throws(() => turnTiles(tide, k), /after/)
  }
  assert.throws(() => turnTiles(fresh(), 2), /after/)
})

test('the depths of the next level, where they were worked out before, are the ones it takes', () => {
  const tide = fresh(), was = tide.sea, next = tide.next = { depth: [], ink: [], calm: [] }
  turnTiles(tide, 1, 5)
  assert.ok(tide.sea === was && tide.next === next)
  turnTiles(tide, 1)
  assert.ok(tide.sea === next && tide.next === null)
})

test('he keeps what he has seen, and whoever holds a cell holds the new one', () => {
  const tide = fresh(), was = tide.map.map(row => row.slice()), [[first]] = [[...strand.tides[0]][0]], x = first % w, y = Math.floor(first / w)
  for (const row of tide.map) for (const c of row) { c.explored = (c.skin.length & 1) === 1; c.visible = !c.explored }
  const seen = was.map(row => row.map(c => [c.explored, c.visible]))
  turnTiles(tide, 1)
  assert.ok(was[y][x] === tide.map[y][x] && said(was[y][x]) === said(maps[1][y][x]))
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const c = tide.map[v][u]; if (c !== was[v][u] || c.explored !== seen[v][u][0] || c.visible !== seen[v][u][1]) assert.fail(`${u},${v}`) }
  // and what is stored is nobody's to write on
  for (const [, cell] of strand.tides[0]) { cell.probe = 1; break }
  assert.equal(tide.map[y][x].probe, undefined)
  for (const [, cell] of strand.tides[0]) { delete cell.probe; break }
})

test('what lies under the next ebb is pale, what lies under none is dark', () => {
  for (const k of LEVELS) {
    let pale = 0, dark = 0
    for (let i = 0; i < w * h; i++) if (steps[i] === k + 1 && !inEntrance(i)) { pale++; if (seas[k].depth[i] > 1.65) assert.fail(`level ${k} ${i % w},${Math.floor(i / w)}: ${seas[k].depth[i]}`) }
    // (a rock that stands in the sea has its own shallows)
    const shore = j => steps[j] !== NEVER || isRock(maps[k][Math.floor(j / w)][j % w])
    for (let i = 0; i < w * h; i += 7) if (steps[i] === NEVER && far(i, shore, 12) > 12) { dark++; if (seas[k].depth[i] <= 4) assert.fail(`level ${k} ${i % w},${Math.floor(i / w)}: ${seas[k].depth[i]}`) }
    assert.ok(dark > 1000 && (k === 5 || pale > 3000), `${pale} pale, ${dark} dark`)
    assert.ok(seas[k].depth[140 * w + 60] > 4)
  }
})

test('by the pier the water is dark at every level', () => {
  for (const s of seas) assert.ok(s.ink[354 * w + 206] === 1 && s.ink[200 * w + 60] === 0)
})

test('no ebb shows from the city', () => {
  for (const list of strand.tides) for (const [tile] of list) assert.ok(!shared(tile) && !inEntrance(tile), `${tile % w},${Math.floor(tile / w)}`)
  let n = 0
  for (let i = 0; i < w * h; i++) if (shared(i) || inEntrance(i)) { n++; for (const s of seas) if (s.depth[i] !== seas[0].depth[i] || s.ink[i] !== seas[0].ink[i] || s.calm[i] !== seas[0].calm[i]) assert.fail(`${i % w},${Math.floor(i / w)}`) }
  assert.ok(n > 20000)
})

test('where its sea meets the city\'s water no line shows: as deep as that is drawn, and as still', () => {
  // (the game draws that by how many rings of water lie round a tile: pale by the shore, then the middle tone, then deep)
  const rings = (x, y) => { for (let r = 1; r <= 2; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const c = maps[0][y + v]?.[x + u]; if (c && !/^ow_water_[01]$/.test(c.skin)) return r - 1 } return 2 }
  let met = 0
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x
    if (maps[0][y][x].bed !== 'sea' || ![i - 1, i + 1, i - w, i + w].some(citys)) continue
    met++
    for (const s of seas) {
      assert.ok(s.calm[i] === 1 && s.ink[i] === 0, `${x},${y}: calm ${s.calm[i]}, ink ${s.ink[i]}`)
      assert.equal(Math.floor(s.depth[i]), [2, 3, 4][rings(x, y)], `${x},${y}`)
    }
  }
  assert.ok(met > 300, `${met}`)
  // and from there it deepens no faster than off any shore: a shade in a tile and a half at most
  for (const s of seas) for (let y = 128; y < 160; y++) for (let x = 3; x < w - 3; x++) { const i = y * w + x; if (steps[i] === NEVER && steps[i + 3] === NEVER && far(i, j => steps[j] !== NEVER, 6) > 6 && Math.abs(s.depth[i] - s.depth[i + 3]) > 2) assert.fail(`${x},${y}: ${s.depth[i]} to ${s.depth[i + 3]}`) }
})

test('the line where it turns darker than the city\'s water wanders: nowhere does it follow the tiles', () => {
  for (const s of seas) for (const [name, x0, x1] of [['west', 0, 170], ['east', 310, w]]) {
    const row = []
    for (let x = x0; x < x1; x++) { let y = 146; while (s.depth[y * w + x] < 5.5) y++; row.push(y) }
    let straight = 1, most = 1
    for (let i = 1; i < row.length; i++) most = Math.max(most, straight = row[i] === row[i - 1] ? straight + 1 : 1)
    assert.ok(most <= 12 && Math.max(...row) - Math.min(...row) >= 8, `${name}: ${most} tiles straight, rows ${Math.min(...row)} to ${Math.max(...row)}`)
  }
})

test('bays are not taken for the city\'s water, and the depths come a little at a time', () => {
  for (const s of seas) {
    assert.ok(s.steps > 40, `${s.steps} steps`)
    for (let i = 0; i < w * h; i += 11) if (steps[i] && far(i, citys, 16) > 16) assert.ok(s.calm[i] <= 0.9, `${i % w},${Math.floor(i / w)}`)
    for (const n of ['depth', 'ink', 'calm']) { assert.equal(s[n].length, w * h); let least = Infinity, most = -Infinity; for (const v of s[n]) { least = Math.min(least, v); most = Math.max(most, v) } assert.ok(least >= 0 && most < (n === 'depth' ? 60 : 1.0001), `${n} ${least} to ${most}`) }
  }
})

test('the sea goes round a tall rock that stands in it, as round a shore', () => {
  let rocks = 0
  for (const k of LEVELS) for (let y = 160; y < h; y += 3) for (let x = 0; x < w; x += 3) { const c = maps[k][y][x]; if (isRock(c)) { rocks++; assert.ok(seas[k].depth[y * w + x] < 1.2, `level ${k} ${x},${y}`) } }
  assert.ok(rocks > 100, `${rocks}`)
})

test('what ground is painted on which map: the strand\'s and the outside\'s are one, the others have none', () => {
  const field = bedsOn(pocket), here = field(strand.map), there = field(pocket.outside.map)
  assert.ok(here && there && field(pocket.regions.mountain.map) === null && field(pocket.regions.marsh.map) === null && field([]) === null)
  assert.ok(here.sea === there.sea && here.sea === pocket.regions.strand.tide.sea)
  let n = 0
  for (let y = 48; y < 146; y++) for (let x = 170; x < 310; x++) {
    const o = T.toOutside(x, y), X = o.X, Y = o.Y
    assert.deepEqual([x - here.dx - X - there.dx + here.dx, y - Y - there.dy], [0, 0])
    if (!T.inField(x, y)) continue
    n++
    assert.equal(here.rank(x, y), there.rank(X, Y)); assert.equal(here.bed(x, y), there.bed(X, Y))
    assert.equal(here.rank(x, y), rankOf(strand.map[y][x]))
  }
  assert.ok(n > 8000)
  assert.equal(here.rank(-1, 0), -1); assert.equal(here.bed(w, h), null)
  // asked for again it is the same: the drawing asks every frame
  assert.ok(field(strand.map) === here && field(pocket.outside.map) === there)
})

test('the ground to paint is told to whatever lays the tiles, before each frame of them; none on any other map', () => {
  const canvas = Object.assign(fakeCanvas(), { width: 640, height: 480, offsetWidth: 640, offsetHeight: 480 }), told = []
  const r = new Renderer(canvas, { tileLayer: { setScenery() {}, setBeds: beds => told.push(beds), draw() { told.push('laid') }, drawOver() {} } })
  r.viewW = 640; r.viewH = 480
  const player = { x: 30, y: 40, px: 976, py: 1296, facing: 'south', invulnTimer: 0, hp: 5, maxHp: 5, inventory: [] }
  const state = { map: Array.from({ length: 80 }, () => Array.from({ length: 80 }, () => ({ tile: 1, explored: true, visible: true }))), player, entities: [], projectiles: [], shockwaves: [], hitEffects: [], fireZones: [], feedback: { floats: [], bubble: null, banner: null, toasts: [] } }
  const beds = { paint() {}, field: () => null, key: 0 }
  r.render(state, null); r.beds = beds; r.render(state, null); r.beds = null; r.render(state, null)
  assert.ok(told.length === 6 && told[0] === null && told[2] === beds && told[4] === null && [1, 3, 5].every(i => told[i] === 'laid'), String(told))
})

test('he sees 14 tiles in the wood and 20 on the strand, one more at a time', () => {
  const wood = { skin: 'ow_grass_0' }, heath = { skin: 'ow_grass_1', bed: 'heath' }, sand = { skin: 'ow_sand_0', bed: 'dry' }
  assert.equal(strandSight(14, wood, 120, 10), 14)
  assert.equal(strandSight(14, heath, 120, 10), 14)
  assert.equal(strandSight(14, sand, 120, 10), 20)
  assert.equal(strandSight(14, wood, 146, 10), 20)
  assert.equal(strandSight(20, heath, 145, 10), 14)
  let sees = 14
  const seen = []
  for (let t = 0; t < 30; t++) { sees = strandSight(sees, sand, 120, 0.1); seen.push(Math.round(sees * 100) / 100) }
  assert.deepEqual([seen[3], seen[7], seen[23], seen[29]], [15, 16, 20, 20])
  assert.equal(strandSight(17.2, null, 120, 0), 17.2)
})

test('the depths are worked out a few ms a frame once it is open: its own, then the next level\'s; or at once for whoever asks', () => {
  const same = (sea, k) => { for (let i = 0; i < w * h; i++) if (sea.depth[i] !== seas[k].depth[i]) assert.fail(`level ${k}, ${i % w},${Math.floor(i / w)}`) }
  let clock = 0, frames = 0
  const tide = fresh(), now = () => clock++   // (every look at the clock is a ms later)
  while (!workTide(tide, 2, now)) { frames++; assert.ok(frames < 5000) }
  assert.ok(frames > 200, `${frames} frames`)
  same(tide.next, 1); same(tide.sea, 0)
  // and none is left for later when the sea has drawn back for the last time
  for (const k of LEVELS.slice(1)) turnTiles(tide, k)
  while (!workTide(tide, 50, now));
  assert.equal(tide.next, null)
  same(tide.sea, 5)
  // asked for half way through
  const early = fresh()
  for (let i = 0; i < 90; i++) workTide(early, 2, now)
  same(early.sea, 0)
  // turned half way through the next level's
  const hasty = fresh()
  while (!hasty.next) { workTide(hasty, 2, now); if (hasty.job?.k === 1) break }
  turnTiles(hasty, 1); same(hasty.sea, 1)
  while (!workTide(hasty, 50, now));
  same(hasty.next, 2)
})

test('it is opened with the sea in', () => {
  const { tide } = strand
  assert.ok(tide.level === 0 && tide.next === null && tide.map === strand.map && tide.w === w && tide.h === h)
  assert.ok(tide.ways === strand.place.ways && tide.zones === strand.place.zones)
  for (let i = 0; i < w * h; i++) if (tide.sea.depth[i] !== seas[0].depth[i]) assert.fail(`${i}`)
  assert.equal(pocket.regions.marsh.tide, undefined)
  assert.equal(strand.map[352][207].tile, TILE.FLOOR)
})

test('a stored strand from before the ebbs is not opened, and it is said', async () => {
  const { map, laid, place, finds, places, from, blocked } = strand, b = { ground: [], prop: [], walkG: [], palette: [], skin: () => 0 }
  const without = packLand({ name: 'strand', land: { T, b: raw(b) }, deep: { map, laid, w, h, place, finds, places, from, blocked } })
  const store = makeLandStore(async name => gzipSync(name === 'strand' ? without : stored[name], { level: 1 }))
  await assert.rejects(store.get(), e => e.message === SORRY && /ebbs/.test(e.cause.message))
  await makeLandStore(async name => gzipSync(stored[name], { level: 1 })).get()
})
// a builder with nothing but plain sand in it: enough of one to be written down
function raw(b) {
  const row = () => Array(w).fill(0)
  return Object.assign(b, { palette: ['ow_sand_0'], ground: Array.from({ length: h }, row), prop: Array.from({ length: h }, () => Array(w).fill(-1)), walkG: Array.from({ length: h }, () => Array(w).fill(true)) })
}
