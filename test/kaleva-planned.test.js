// The mountain region as the Wilds' generator lays it from its plan
// (renderer/pocket/planned-deep.js, plan-land.js), behind its entrance of set
// tiles (what those have to be: kaleva-strip.test.js). What the plan itself says:
// kaleva-plan.test.js; that both maps hold one land at the mouth:
// kaleva-join.test.js. One land, laid once, its outside with it. Places are
// [across, depth]: tiles across the region's map, and tiles in from the city.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { MOUNTAIN_PLAN as P } from '../renderer/pocket/plan-mountain.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { KALEVA_SEED, CITY_AT, CITY_SIZE } from '../renderer/pocket/kaleva.js'
import { STAMPS, KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { COPPER_ROCK } from '../renderer/data/scenery-kaleva.js'
import { stampCells } from '../renderer/pocket/kaleva-chain.js'
import { isRock } from '../renderer/pocket/stones.js'
import { cityFor } from '../renderer/wilds/city/build.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { TILE } from '../renderer/systems/entities.js'
import { passWidths } from '../tools/pocket/passes.mjs'
import { thinRock } from './helpers/thin-rock.js'
import { bareScreens } from './helpers/screens.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { MONUMENTS, squareName } from '../renderer/data/monuments.js'
import { makePlan } from '../renderer/pocket/plan.js'
import { layPlannedPiece } from '../renderer/wilds/planned-piece.js'
import { longestLevel } from '../tools/pocket/longest-level.mjs'

const T = kalevaMouth('mountain'), W = T.w, H = T.h, MOUTH = T.mouth.length
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const depthOf = (x, y) => T.adOf(x, y).d

// what a cell's ground is, before its edges are drawn
const kindOf = skin => isWaterSkin(skin) ? 'water' : skin.startsWith('ow_grass') ? 'grass' : skin.startsWith('ow_dirt') ? 'dirt' : skin.startsWith('ow_mtn_ground') ? 'stone' : 'laid'

let land, deep, outside, ground
before(() => {
  const { strips, monuments } = given()
  land = layRegion('mountain', strips.mountain, monuments)
  ground = land.b.ground.map(row => row.map(g => kindOf(land.b.palette[g])))
  const o = layKalevaOutside({ mountain: land })
  joinLand(land, o)
  outside = finishKalevaOutside(o)
  deep = finishKalevaDeep(land, outside)
})

const cell = (x, y) => deep.map[y]?.[x]
const open = (x, y) => cell(x, y)?.tile === TILE.FLOOR
// every open cell got to on foot (four ways) from [x, d], over cells `may` says
function walkFrom(x, d, may = () => true) {
  const c = T.cell(x, d), seen = new Uint8Array(W * H), stack = [c.y * W + c.x]
  assert.ok(open(c.x, c.y), `${x},${d} is walked on`)
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), cx = i % W, cy = (i - cx) / W
    for (const [dx, dy] of ORTHO) {
      const j = (cy + dy) * W + cx + dx
      if (open(cx + dx, cy + dy) && !seen[j] && may(cx + dx, cy + dy)) { seen[j] = 1; stack.push(j) }
    }
  }
  return { at: (x, y) => x >= 0 && y >= 0 && x < W && y < H && seen[y * W + x] === 1, cells: seen }
}
// (north of the out line: south of it he is on the other map)
// (from the land's first row behind the entrance, whatever was painted there)
const fromEntrance = () => walkFrom(...openBy(240, MOUTH), (x, y) => depthOf(x, y) > T.lines.out)
// the open cell nearest [x, d]
function openBy(x, d) {
  const c = T.cell(x, d)
  let best = null
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (open(c.x + dx, c.y + dy) && (!best || Math.hypot(dx, dy) < best.e)) best = { e: Math.hypot(dx, dy), x: x + dx, d: d - dy }
  assert.ok(best, `nothing open within 4 of ${x},${d}`)
  return [best.x, best.d]
}
// how far from [x, d] the nearest cell lies that `says` holds of, within r
function nearest(x, d, r, says) {
  const c = T.cell(x, d)
  let best = Infinity
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (says(c.x + dx, c.y + dy)) best = Math.min(best, Math.hypot(dx, dy))
  return best
}
// the patches of cells `is` holds of, touching by a side (or, `corners`, at a corner)
function patches(is, corners = false) {
  const seen = new Uint8Array(W * H), out = [], near = corners ? [...ORTHO, [1, 1], [1, -1], [-1, 1], [-1, -1]] : ORTHO
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !is(x, y)) continue
    const patch = [[x, y]]
    seen[y * W + x] = 1
    for (const [cx, cy] of patch) for (const [dx, dy] of near) {
      const X = cx + dx, Y = cy + dy
      if (X < 0 || Y < 0 || X >= W || Y >= H || seen[Y * W + X] || !is(X, Y)) continue
      seen[Y * W + X] = 1; patch.push([X, Y])
    }
    out.push(patch)
  }
  return out
}

test('the four sides are shut and the map is the size it was', () => {
  assert.deepEqual([deep.w, deep.h, deep.map[0].length, deep.map.length], [480, 558, 480, 558])
  const seen = fromEntrance()
  let n = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!seen.at(x, y)) continue
    const { a, d } = T.adOf(x, y)
    n++
    assert.ok(a >= 20 && a < W - 20 && d <= 385, `he gets to ${a}, ${d}`)
    if (d < MOUTH) assert.ok(T.inStrip(x, y) && (T.inField(x, y) || d >= T.body.share), `he leaves the entrance sideways at ${a}, ${d}`)
  }
  assert.ok(n > 55000, `${n} cells`)
})

test('every open cell is reached from the entrance', () => {
  const seen = fromEntrance(), shut = []
  let n = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (depthOf(x, y) < MOUTH || !open(x, y)) continue
    n++
    if (!seen.at(x, y)) shut.push(`${x},${depthOf(x, y)}`)
  }
  assert.deepEqual(shut.slice(0, 8), [], `${shut.length} of ${n}`)
  // (a nook that trees shut in is blocked, not opened: a few cells, never land)
  assert.ok(deep.blocked.every(k => k < 10) && deep.blocked.reduce((sum, k) => sum + k, 0) < 20, `shut for good: ${deep.blocked.join(', ')}`)
})

test('whichever pass of the first range he takes, the bowl is reached without going back to the pines', () => {
  // (where he comes out north of each: by the west one's trail, for a thick
  // wood stands across the rest of it)
  for (const [x, d] of [[95, 166], [256, 172], [410, 172]]) {
    const seen = walkFrom(...openBy(x, d), (cx, cy) => depthOf(cx, cy) >= 140), bowl = T.cell(224, 243)
    assert.ok(seen.at(bowl.x, bowl.y), `from ${x},${d}`)
  }
})

test('the trail runs through the boulder\'s pass, and none through the bowl\'s', () => {
  const dirt = (x0, x1, d) => { let n = 0; for (let x = x0; x <= x1; x++) { const c = T.cell(x, d); if (cell(c.x, c.y).skin.startsWith('ow_dirt')) n++ } return n }
  for (let d = 135; d <= 155; d++) assert.ok(dirt(245, 268, d) > 0, `none at ${d} deep`)
  for (let d = 205; d <= 236; d++) assert.equal(dirt(199, 217, d), 0, `some at ${d} deep`)
})

// what shows that a thing stands: a tile it is built of
const BUILT = {
  rest: /^ow_tent/, camp: /^ow_tent/, graves: /^ow_prop_(grave|cross)/, den: /^ow_prop_(log|stump)/, quarry: /^ow_house_wall/,
  statue: /^ow_statue$/, shrine: /^ow_statue$/,
}
// (the places kept as pictures: kaleva-monuments.test.js)
test('what is built stands within 5 of where the plan says and can be walked up to; so can the find', () => {
  const seen = fromEntrance()
  assert.equal(P.mains.length, 15)
  for (const [kind, x, d] of P.mains) {
    if (d < MOUTH) continue
    if (kind !== 'bend') { const e = nearest(x, d, 5, (cx, cy) => BUILT[kind].test(cell(cx, cy)?.overlay ?? '')); assert.ok(e <= 5, `the ${kind} at ${x},${d}: nothing of it stands within 5`) }
    assert.ok(nearest(x, d, 4, seen.at) <= 4, `the ${kind} at ${x},${d} cannot be walked up to`)
  }
  assert.deepEqual(deep.finds.map(f => [f.id, f.x, depthOf(f.x, f.y)]), P.finds.map(f => [f.id, f.x, f.d]))
  for (const f of deep.finds) {
    const cells = stampCells(STAMPS[f.id], f.x, f.y)
    for (const s of cells) assert.equal(cell(s.x, s.y).overlay, s.spec, `the ${f.id} at ${s.x},${s.y}`)
    assert.ok(cells.some(s => ORTHO.some(([dx, dy]) => seen.at(s.x + dx, s.y + dy))), `the ${f.id} cannot be walked up to`)
  }
})

test('each of the ten passes is five wide or more, country to country', () => {
  const passes = passWidths(deep.map)
  assert.equal(passes.length, 10)
  for (const p of passes) assert.ok(p.wide >= 5, `${p.name}: ${p.wide}`)
})

test('rock has body', () => {
  // (but in the pad south of the mouth, which no window shows)
  const north = at => +at.split(' ')[0].split(',')[1] <= T.cell(0, 0).y, { thin, scraps } = thinRock(deep.map)
  assert.deepEqual(thin.filter(north), [], 'rock in no 2 x 2 of rock')
  assert.deepEqual(scraps.filter(north), [], 'patches of under 12')
})

test('no water is a puddle', () => {
  // (what lies under a bridge is water too)
  const wet = (x, y) => depthOf(x, y) >= MOUTH && isWaterSkin(cell(x, y)?.skin), pools = patches(wet)
  assert.ok(pools.length >= 7, `${pools.length} pools`)
  const small = pools.filter(pool => !pool.some(([x, y]) => [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => wet(x + dx, y + dy)))))
  assert.deepEqual(small.map(([[x, y]]) => `${x},${depthOf(x, y)}`), [])
})

// The scenery draws a lone tile of one ground in another as a disc, a few in
// a row as a pill, a small block as a box: each kind lies in patches. (But
// where something is built, by a landmark, and under a crag; and what lies all
// in the entrance is as it was painted.)
test('no crumbs: grass, stone and trail lie in patches of 20 tiles or more', () => {
  const built = (x, y) => { const n = cell(x, y)?.overlay; return !!n && !isRock(n) && !/^ow_(tree|deadtree|bush|deco|mtn_rock|rock)_/.test(n) }
  const near = [-2, -1, 0, 1, 2], crumbs = []
  for (const kind of ['grass', 'stone', 'dirt']) for (const patch of patches((x, y) => (T.inField(x, y) || depthOf(x, y) >= MOUTH) && ground[y][x] === kind)) {
    if (patch.length >= 20 || patch.every(([x, y]) => depthOf(x, y) < MOUTH) || patch.some(([x, y]) => isRock(cell(x, y).overlay) || near.some(dy => near.some(dx => built(x + dx, y + dy))))) continue
    crumbs.push(`${patch.length} of ${kind} at ${patch[0][0]},${depthOf(...patch[0])}`)
  }
  assert.deepEqual(crumbs, [])
})

// The bogs, west and east: x0, y0, x1, y1 on the region's map.
const BOGS = { western: { x0: 30, y0: 180, x1: 150, y1: 285 }, eastern: { x0: 265, y0: 180, x1: 450, y1: 285 } }
test('the mountain\'s two bogs are peat, and its trails are not', () => {
  const plan = makePlan(P, T, given().monuments), lane = new Uint8Array(W * H)
  // the trails as the generator tells of them, and as they run over the border of two pieces: six tiles either side, two wide
  for (const { wx, wy, x0, y0 } of land.pieces) {
    if (y0 > 290 || y0 < 100) continue
    const { way } = layPlannedPiece(P.seed, wx, wy, plan), on = (side, o) => { const g = plan.gate(wx, wy, side); return g.open && (o === g.at || o === g.at + 1) }
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++)
      if (way(x, y) || (x < 6 && on('W', y)) || (x > 73 && on('E', y)) || (y < 6 && on('N', x)) || (y > 73 && on('S', x))) lane[(y0 + y) * W + x0 + x] = 1
  }
  let rims = 0
  for (const [name, { x0, y0, x1, y1 }] of Object.entries(BOGS)) {
    let peat = 0, trail = 0
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const { skin, tone } = cell(x, y), earth = skin.startsWith('ow_dirt'), bog = plan.at(...plan.tileOf(x, y)).kind === 'bog'
      if (earth && lane[y * W + x]) { trail++; assert.ok(!tone, `${x}, ${y}: a trail drawn as peat`) }
      else if (earth && bog) { peat++; assert.equal(tone, 'p', `${x}, ${y}: a bog's earth in the trail's colours`) }
      else if (skin.startsWith('ow_mtn_edge')) {
        // (bare stone: its rim is of the peat beside it, not the lawn's green)
        const by = ORTHO.map(([dx, dy]) => cell(x + dx, y + dy)), peaty = by.some(c => c.tone === 'p' && c.skin.startsWith('ow_dirt'))
        if (peaty && !by.some(c => c.skin.startsWith('ow_grass'))) { rims++; assert.equal(tone, 'G', `${x}, ${y}: a green rim beside peat`) }
        else assert.ok(!tone || tone === 'G', `${x}, ${y}: ${skin} ${tone}`)
      }
      else if (tone && !isWaterSkin(skin) && !skin.startsWith('ow_bank_')) assert.ok(earth && tone === 'p', `${x}, ${y}: ${skin} ${tone}`)
    }
    assert.ok(peat > (name === 'eastern' ? 1100 : 300) && trail > (name === 'eastern' ? 200 : 0), `${name}: ${peat} of peat, ${trail} of trail`)
  }
  assert.ok(rims > 100, `${rims} tiles of stone beside peat`)
  // and nothing else of the mountain has a tone
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (cell(x, y).tone) assert.ok(Object.values(BOGS).some(q => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1), `${x}, ${y}: ${cell(x, y).tone}`)
})

test('the peat meets no other ground in a straight line, and lies in patches', () => {
  for (const [name, box] of Object.entries(BOGS)) {
    const far = longestLevel(deep.map, box, (p, q) => p === 'peat' || q === 'peat')
    assert.ok(far.tiles <= 8, `${name}: ${far.grounds} for ${far.tiles} tiles from ${far.x}, ${far.y}`)
  }
})

test('no bridge ends in water', () => {
  const plank = (x, y) => depthOf(x, y) >= MOUTH && /^ow_pier_/.test(cell(x, y)?.overlay ?? ''), bank = (x, y) => open(x, y) && !plank(x, y)
  // (none stands there as the plan is: every way goes round its waters)
  for (const planks of patches(plank, true)) {
    const xs = planks.map(p => p[0]), ys = planks.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const across = planks.some(([x, y]) => x === x0 && bank(x - 1, y)) && planks.some(([x, y]) => x === x1 && bank(x + 1, y))
    const along = planks.some(([x, y]) => y === y0 && bank(x, y - 1)) && planks.some(([x, y]) => y === y1 && bank(x, y + 1))
    assert.ok(across || along, `the bridge at ${x0}-${x1}, ${depthOf(x0, y1)}-${depthOf(x0, y0)}`)
  }
})

test('nothing is lit, and nobody\'s chest stands there', () => {
  const lit = /torch|lantern|lamp|candle|chest|brazier(?!_cold)|campfire(?!_cold)/, bad = []
  let burnt = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (depthOf(x, y) < MOUTH) continue
    const c = cell(x, y)
    for (const n of [c.skin, c.overlay, c.deco]) if (n && lit.test(n)) bad.push(`${n} at ${x},${depthOf(x, y)}`)
    if (c.tile === TILE.DOOR) bad.push(`a door at ${x},${depthOf(x, y)}`)
    if (c.overlay === 'ow_prop_campfire_cold') burnt++
  }
  assert.deepEqual(bad, [])
  assert.equal(burnt, P.mains.filter(([kind, , d]) => d >= MOUTH && kind === 'camp').length, 'a burnt-out fire at each camp')
})

test('no screen on the way is a wasteland', () => {
  // (the entrance is as bare as it was painted)
  const { worst } = bareScreens(deep.map, T, deep.laid, { startD: MOUTH })
  assert.ok(worst.share <= 0.75, `${(100 * worst.share).toFixed(0)} % of what he sees at ${worst.x}, ${worst.d} is bare ground`)
})

test('every skin laid is one the game loads', () => {
  const known = new Set([...WILDS_SKINS, ...KALEVA_SKINS, ...Object.keys(COPPER_ROCK)]), bad = new Set()
  // (the squares of the big pictures, and copper rock with the plain rock's tile: kaleva-art.js)
  for (const [id, { w, h }] of Object.entries(MONUMENTS)) for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) for (const layer of ['g', 's']) known.add(squareName(id, layer, col, row))
  for (const row of deep.map) for (const c of row) for (const n of [c.skin, c.overlay, c.deco, c.lies]) if (n && !known.has(n)) bad.add(n)
  assert.deepEqual([...bad], [])
})

test('roofs and walls are walked behind, and the city\'s are not opened a second time', () => {
  const hut = deep.finds.find(f => f.id === 'hermit'), roof = [-1, 0, 1].map(dx => cell(hut.x + dx, hut.y - 1))
  for (const c of roof) assert.ok(c.over && c.tile === TILE.FLOOR, `the hut's roof: ${c.overlay}`)
  for (const dy of [0, 1]) for (const dx of [-1, 0, 1]) assert.ok(!cell(hut.x + dx, hut.y + dy).over && !open(hut.x + dx, hut.y + dy), 'one row of it, no more')
  // the outside: the city's own cells as the city has them, and no other
  const city = cityFor(KALEVA_SEED).cells
  let over = 0
  for (let y = 0; y < outside.h; y++) for (let x = 0; x < outside.w; x++) {
    const own = city[y - CITY_AT.y]?.[x - CITY_AT.x], c = outside.map[y][x]
    assert.equal(!!c.over, !!own?.over, `${x},${y}: ${c.overlay ?? c.skin}`)
    if (c.over) over++
  }
  assert.ok(over > 500 && city.length === CITY_SIZE, `${over} cells of the city are walked under`)
})
