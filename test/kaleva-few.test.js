// Few small things on the mountain (renderer/pocket/few.js): dead trees and
// loose stones, how many, which and where, on the finished land. What a dead
// tree looks like: kaleva-scenery.test.js. Depth: tiles in from the city.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { few } from '../renderer/pocket/few.js'
import { isRock } from '../renderer/pocket/stones.js'
import { MOUNTAIN_PLAN as P } from '../renderer/pocket/plan-mountain.js'
import { MONUMENTS } from '../renderer/data/monuments.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { TILE } from '../renderer/systems/entities.js'
import { given } from '../tools/pocket/lay-land.mjs'

const T = kalevaMouth('mountain'), WOODS = ['kelo', 'bog', 'char']
const STANDS = WOODS.map(w => `ow_deadtree_${w}`), LIES = WOODS.map(w => `ow_deco_deadwood_${w}`)
let deep, own
const cell = (x, y) => deep.map[y]?.[x], art = c => c.overlay ?? ''
// the cells `is` holds for, of the mountain's own land: its entrance, and all beyond it (beside the entrance the marsh's shows, and the city's)
const all = is => own.filter(({ c }) => is(c))
before(() => {
  const { strips, monuments } = given(), land = layRegion('mountain', strips.mountain, monuments), o = layKalevaOutside({ mountain: land })
  joinLand(land, o)
  deep = finishKalevaDeep(land, finishKalevaOutside(o))
  own = deep.map.flatMap((row, y) => row.map((c, x) => ({ c, x, y }))).filter(({ x, y }) => { const { d } = T.adOf(x, y); return d >= T.mouth.length || (d >= 0 && T.inField(x, y)) })
})

test('few dead trees, of every kind, and few loose stones', () => {
  const dead = all(c => STANDS.includes(art(c)) || LIES.includes(art(c))), stones = all(c => /^ow_mtn_rock_\d$/.test(art(c)))
  assert.ok(dead.length >= 220 && dead.length <= 290, `${dead.length} dead trees`)
  assert.deepEqual([...new Set(dead.map(({ c }) => c.overlay))].sort(), [...LIES, ...STANDS].sort())
  assert.ok(stones.length >= 360 && stones.length <= 460, `${stones.length} loose stones`)
  assert.equal(all(c => /^ow_(deadtree|greytree)_\d$/.test(art(c))).length, 0, 'one of the Wilds\' two')
})

test('a standing one stops him, a stump and a trunk he walks over', () => {
  for (const { c, x, y } of all(c => STANDS.includes(art(c)))) assert.equal(c.tile, TILE.WALL, `${c.overlay} at ${x},${y}`)
  for (const { c, x, y } of all(c => LIES.includes(art(c)))) assert.equal(c.tile, TILE.FLOOR, `${c.overlay} at ${x},${y}`)
})

test('no floor with pebbles in its picture', () => {
  assert.deepEqual(all(c => /^ow_mtn_(ground|shade)_([789]|1\d)$/.test(c.skin)).slice(0, 5).map(({ c, x, y }) => `${x},${y}: ${c.skin}`), [])
})

test('the stones lie at the foot of the rock', () => {
  const stones = all(c => /^ow_mtn_rock_\d$/.test(art(c)))
  const by = stones.filter(({ x, y }) => { for (let v = -2; v <= 1; v++) for (let u = -1; u <= 1; u++) if (isRock(cell(x + u, y + v)?.overlay)) return true; return false })
  assert.ok(by.length >= 0.7 * stones.length, `${by.length} of ${stones.length}`)
})

test('where wood was cleared in the bog, some of it lives', () => {
  const { dead } = few(P.seed), n = { dead: 0, living: 0, none: 0 }
  for (let i = 0; i < 10000; i++) {
    const to = dead(80200 + i % 100, 80200 + Math.floor(i / 100), { stone: false, water: false, scorched: false })
    n[!to ? 'none' : /dead/.test(to) ? 'dead' : 'living']++
    if (to) assert.match(to, /_bog$|^ow_tree_small_autumn$|^ow_bush_1$/)
  }
  assert.ok(n.dead >= 1800 && n.dead <= 2200, `${n.dead} dead`)
  assert.ok(n.living >= 2000 && n.living <= 2400, `${n.living} living`)
})

test('dead wood by the land it stands on: silver on stone, charred on scorched land, birches in the bog and most by its water', () => {
  const { dead } = few(P.seed), share = land => { const met = {}; let n = 0; for (let i = 0; i < 4000; i++) { const to = dead(80200 + i % 80, 80400 + Math.floor(i / 80), { stone: false, water: false, scorched: false, ...land }); if (/dead/.test(to ?? '')) { n++; met[to] = (met[to] ?? 0) + 1 } } return { met, n } }
  for (const [wood, land, lie] of [['kelo', { stone: true }, 4 / 18], ['char', { scorched: true, stone: true }, 3 / 13], ['bog', { water: true }, 4 / 19]]) {
    const { met, n } = share(land)
    assert.deepEqual(Object.keys(met).sort(), [`ow_deadtree_${wood}`, `ow_deco_deadwood_${wood}`])
    assert.ok(Math.abs(met[`ow_deco_deadwood_${wood}`] / n - lie) < 0.05, `${wood}: ${met[`ow_deco_deadwood_${wood}`]} of ${n} lie`)
  }
  assert.ok(share({ water: true }).n > 1.6 * share({}).n)
})

// (counted on the land as it was before the places and this: outside the places' boxes and 4 tiles round them, and the bowl's hollow)
test('bones, dry grass, flowers and mushrooms lie as they lay', () => {
  const boxes = P.monuments.map(([id, x, d]) => ({ ...T.cell(x, d), ...MONUMENTS[id] })), door = T.cell(P.place.x, P.place.d)
  const away = ({ x, y }) => Math.hypot(x - door.x, y - door.y) > 30 && !boxes.some(b => x >= b.x - 4 && x < b.x + b.w + 4 && y >= b.y - 4 && y < b.y + b.h + 4)
  const count = is => all(c => is.test(art(c))).filter(away).length
  assert.deepEqual({ bones: count(/^ow_deco_(skull|bones)/), dry: count(/^ow_deco_drygrass/), flowers: count(/^ow_deco_flower/), mushrooms: count(/^ow_mushroom/) }, { bones: 32, dry: 347, flowers: 23, mushrooms: 10 })
})
