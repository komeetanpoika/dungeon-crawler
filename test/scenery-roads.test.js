// The roads' look (round 9 of the scenery programme, data/scenery-roads.js):
// a paved road only by a town, its stones thinning out quickly. What it lays
// on a road's cells, on the gallery's own road spots. The rules every look
// keeps are test/scenery-looks.test.js's, which walks this look too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { ROADS, ROAD_PICTURES, FULL, FAR, isTownStone } from '../renderer/data/scenery-roads.js'
import { artOf, nearOf, sceneryOf, itemsIn } from '../renderer/scenery/place.js'
import { SPOTS, SEED, spotsOf } from '../tools/scenery-lab/spots.mjs'
import { pieceOfSpot } from '../tools/scenery-lab/piece.mjs'
import { PIECE } from '../renderer/wilds/layout.js'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const LOOK = 'townstone', BASE = 'drylands'
const pieceOf = id => { const spot = SPOTS.find(s => s.id === id); return { spot, cells: pieceOfSpot(SEED, spot).cells } }
// pieces with a town in them (a green village, a marsh one, a desert one, the city's harbour wall) and without
const towns = ['rcobble', 'rmvillage', 'rdvillage', 'rgate'].map(pieceOf)
const country = ['rfarm', 'rmarsh', 'rmtn', 'rdesert'].map(pieceOf)
const each = (p, f) => { for (let y = 3; y < PIECE - 3; y++) for (let x = 3; x < PIECE - 3; x++) f(x, y, p.cells[y][x]) }
const at = (look, p, x, y) => sceneryOf(LOOKS[look], artOf(p.cells), x, y, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y, SEED)
const skin = (p, x, y) => p.cells[y]?.[x]?.skin ?? ''
const isRoad = n => typeof n === 'string' && n.startsWith('ow_road_'), isCobble = n => n.startsWith('ow_cobble'), isTrail = n => /^ow_(dirt|path)/.test(n)
const setOf = n => /^ow_road_([a-z]+)_\d+$/.exec(n)?.[1] ?? null
const STEP4 = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
const roadPics = items => items.map(it => it.pic).filter(n => n.startsWith('rd_'))
// how many steps along the road a road's cell lies from a town's stone (0: none within FAR), worked out here on its own
function stepsFrom(p, x0, y0) {
  let edge = [[x0, y0]]
  const seen = new Set([`${x0},${y0}`])
  for (let n = 1; n <= FAR; n++) {
    const next = []
    for (const [x, y] of edge) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = `${x + dx},${y + dy}`
      if (seen.has(k)) continue
      seen.add(k)
      const g = skin(p, x + dx, y + dy)
      if (isTownStone(g)) return n
      if (isRoad(g)) next.push([x + dx, y + dy])
    }
    edge = next
  }
  return 0
}

test('the roads have their spots and their look, the game draws it, and every picture has its tiles', () => {
  assert.ok(spotsOf('roads').length >= 12)
  assert.equal(DEFAULT_LOOK, LOOK)
  assert.ok(ROADS[LOOK].pictures.every(p => PICTURES[p]))
  assert.equal(typeof LOOKS[LOOK].about, 'string')
  for (const [name, def] of Object.entries(ROAD_PICTURES)) for (const t of def.tiles.flat()) assert.ok(fs.existsSync(path.join(TILES, `${t}.png`)), `${name}: ${t}.png`)
  // no tile of the looks that were not picked is left behind
  const drawn = new Set(Object.values(ROAD_PICTURES).flatMap(def => def.tiles.flat()))
  for (const f of fs.readdirSync(TILES)) if (f.startsWith('sc_rd_')) assert.ok(drawn.has(f.replace(/\.png$/, '')), `${f} is no picture's`)
})

test('near.steps: the steps along a way to the nearest cell asked for, corners too, and 0 when it is too far or off the way', () => {
  // a way (r) from a stone (c) east and round a corner; a second stone lies across grass (.) from the way's end
  const rows = ['crrrr....c', '....r.....', '....rrrrrr']
  const nameAt = () => null
  nameAt.ground = (x, y) => ({ c: 'ow_cobble_green', r: 'ow_road_grass_0', '.': 'ow_grass' })[rows[y]?.[x]] ?? null
  const steps = (x, y, far = 10) => nearOf(nameAt, x, y).steps(isTownStone, isRoad, far)
  assert.equal(steps(1, 0), 1)
  assert.equal(steps(4, 0), 4)
  assert.equal(steps(4, 2), 5)   // (across the corner: 4,2 -> 4,1 -> 3,0)
  assert.equal(steps(7, 2), 7)
  assert.equal(steps(9, 2), 9)   // (the stone two cells north of it is not on the way)
  assert.equal(steps(7, 2, 5), 0)
})

test('the look keeps everything the look before it draws, and adds only what lies on the ground', () => {
  for (const p of [towns[0], country[0]]) {
    const all = name => itemsIn(LOOKS[name], artOf(p.cells), 20, 20, 60, 60, p.spot.wx * PIECE, p.spot.wy * PIECE, SEED)
    const base = all(BASE).map(it => `${it.pic} ${it.x} ${it.y}`), got = all(LOOK)
    assert.deepEqual(got.filter(it => !it.pic.startsWith('rd_')).map(it => `${it.pic} ${it.x} ${it.y}`), base)
    for (const it of got) if (it.pic.startsWith('rd_')) assert.ok(it.under, `${it.pic} stands`)
  }
})

test('the road\'s ground thins out over a trail that meets it, from each side the road lies at', () => {
  let joins = 0
  for (const p of [...towns, ...country]) each(p, (x, y, c) => {
    if (!isTrail(c.skin ?? '')) return
    const want = STEP4.filter(([dx, dy]) => isRoad(skin(p, x + dx, y + dy))).map(([dx, dy, side]) => `rd_join_${setOf(skin(p, x + dx, y + dy))}_${side}`)
    assert.deepEqual(roadPics(at(LOOK, p, x, y)).filter(n => n.startsWith('rd_join_')).sort(), want.sort(), `${p.spot.id} ${x},${y}`)
    joins += want.length
  })
  assert.ok(joins >= 30, `${joins} joins`)
})

test('away from a town a road is the gravel it was: no stone on it or beside it', () => {
  let roads = 0
  for (const p of country) each(p, (x, y, c) => {
    if (isRoad(c.skin ?? '')) roads++
    const pics = roadPics(at(LOOK, p, x, y)).filter(n => !n.startsWith('rd_join_'))
    assert.deepEqual(pics, [], `${p.spot.id} ${x},${y}`)
  })
  assert.ok(roads > 1000, `${roads} road cells`)
})

test('a village\'s cobbles are setts, with a kerb where the street ends', () => {
  let cobbles = 0, kerbed = 0
  for (const p of towns) each(p, (x, y, c) => {
    if (!isCobble(c.skin ?? '')) return
    cobbles++
    const pics = roadPics(at(LOOK, p, x, y))
    assert.ok(pics.some(n => /^rd_pave_grass_\d$/.test(n)), `bare cobbles at ${p.spot.id} ${x},${y}`)
    const open = STEP4.some(([dx, dy]) => { const g = skin(p, x + dx, y + dy); return !isRoad(g) && !isTownStone(g) })
    if (open) { kerbed++; assert.ok(pics.some(n => n.startsWith('rd_kerb_')), `no kerb at ${p.spot.id} ${x},${y}`) }
  })
  assert.ok(cobbles > 150 && kerbed > 60, `${cobbles} cobbled cells, ${kerbed} with a kerb`)
})

test('by a town the road is paved for its first cells, then its stones thin out, and past the last of them it is gravel', () => {
  const seen = { whole: 0, broken: 0, thin: 0, bare: 0 }, tiers = new Map()
  for (const p of towns) each(p, (x, y, c) => {
    const set = setOf(c.skin ?? '')
    if (!set) return
    const d = stepsFrom(p, x, y), pics = roadPics(at(LOOK, p, x, y)), where = `${p.spot.id} ${x},${y} (${d} steps): ${pics}`
    if (!d) { seen.bare++; assert.deepEqual(pics, [], where); return }
    if (d <= FULL) {
      const stones = pics.filter(n => n.startsWith('rd_pave_'))
      assert.equal(stones.length, 1, where)
      assert.match(stones[0], new RegExp(`^rd_pave_${set}_${d === FULL ? 'b' : ''}\\d$`), where)
      assert.ok(pics.every(n => n.startsWith('rd_pave_') || n.startsWith(`rd_kerb_${set}_`)), where)
      seen[d === FULL ? 'broken' : 'whole']++
      return
    }
    // (the last step's stones lie on some cells only)
    assert.ok(pics.length <= 1 && pics.every(n => n.startsWith(`rd_thin_${set}_`)), where)
    if (pics.length) { seen.thin++; const t = tiers.get(d) ?? []; t.push(Number(pics[0].split('_')[3])); tiers.set(d, t) } else assert.ok(d >= FAR - 2, where)
  })
  assert.ok(seen.whole > 25 && seen.broken > 25 && seen.thin > 250 && seen.bare > 500, JSON.stringify(seen))
  // fewer stones at every step out
  const mean = d => { const t = tiers.get(d) ?? []; return t.reduce((a, b) => a + b, 0) / t.length }
  for (let d = FULL + 2; d <= FAR; d++) assert.ok(mean(d) > mean(d - 1), `step ${d}: ${mean(d)} against ${mean(d - 1)}`)
  assert.ok(mean(FULL + 1) < 0.5 && mean(FAR) > 3.5, `${mean(FULL + 1)} to ${mean(FAR)}`)
})

test('a wedge of paving lies only in the crook of two paved cells', () => {
  let wedges = 0
  const pavedCell = (p, x, y) => { const g = skin(p, x, y); return isCobble(g) || (isRoad(g) && [1, 2].includes(stepsFrom(p, x, y))) }
  for (const p of towns) each(p, (x, y, c) => {
    const g = c.skin ?? ''
    if (isRoad(g) || isCobble(g)) return
    const pics = roadPics(at(LOOK, p, x, y)).filter(n => !n.startsWith('rd_join_'))
    if (isTownStone(g)) { assert.deepEqual(pics, [], `on the town's own stone at ${p.spot.id} ${x},${y}`); return }
    for (const n of pics) {
      const m = /^rd_kerb_[a-z]+_(nw|ne|sw|se)_wedger?$/.exec(n)
      assert.ok(m, `${n} at ${p.spot.id} ${x},${y}`)
      const dx = m[1][1] === 'w' ? -1 : 1, dy = m[1][0] === 'n' ? -1 : 1
      assert.ok(pavedCell(p, x + dx, y) && pavedCell(p, x, y + dy), `a wedge with no paved crook (${m[1]}) at ${p.spot.id} ${x},${y}`)
      wedges++
    }
  })
  assert.ok(wedges > 15, `${wedges} wedges`)
})

test('the city: the road is paved where it meets the city\'s stone', () => {
  const p = towns[3]
  let paved = 0
  each(p, (x, y, c) => { if (isRoad(c.skin ?? '') && roadPics(at(LOOK, p, x, y)).some(n => n.startsWith('rd_pave_'))) paved++ })
  assert.ok(paved >= 4, `${paved} paved road cells by the city`)
})
