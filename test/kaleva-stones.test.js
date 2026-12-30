// What stops him on the Kalevanlinna map, and what does not
// (renderer/pocket/stones.js): a small stone, one tile big, lies on the ground
// and is walked over, and so are the small signs along the way; mountain rock
// that stands has body, two tiles at the least and no scrap of it.
import { test, before, describe } from 'node:test'
import assert from 'node:assert/strict'
import { MapBuilder, isWaterSkin } from '../renderer/terrain/lib.js'
import { TILE } from '../renderer/systems/entities.js'
import { resolveHarvest } from '../renderer/systems/lumber.js'
import { cityFor } from '../renderer/wilds/city/build.js'
import { isLoose, isRock, loosen, bodyOnly, bodyOnMap } from '../renderer/pocket/stones.js'
import { KALEVA_SEED, REGIONS } from '../renderer/pocket/kaleva.js'
import { POINTERS, MARKER } from '../renderer/pocket/kaleva-kit.js'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { thinRock } from './helpers/thin-rock.js'

// A small builder drawn in letters: '#' mountain rock, '.' bare floor.
const ROCK = 'ow_mtn_lat_0_0', FLOOR = 'ow_mtn_ground_0'
function drawn(rows) {
  const b = new MapBuilder('t', 't', 't', rows[0].length, rows.length)
  rows.forEach((row, y) => [...row].forEach((c, x) => { b.g(x, y, FLOOR); if (c === '#') b.p(x, y, ROCK) }))
  return b
}
const propOf = (b, x, y) => b.prop[y][x] < 0 ? null : b.palette[b.prop[y][x]]
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const letters = b => b.prop.map((row, y) => row.map((_, x) => isRock(propOf(b, x, y)) ? '#' : '.').join(''))

test('the names of small stones and of mountain rock', () => {
  for (const n of ['ow_mtn_rock_0', 'ow_mtn_rock_5', 'ow_rock_gray_2', 'ow_rock_gray_moss_1']) assert.ok(isLoose(n) && !isRock(n), n)
  for (const n of ['ow_mtn_lat_0_0', 'ow_mtn_lat_15_11', 'ow_mtn_ridge_dr_3']) assert.ok(isRock(n) && !isLoose(n), n)
  // (stones in water, big landmarks, old standing stones, the floor)
  for (const n of ['ow_rock_water_gray_0', 'ow_kaleva_boulder_00', 'ow_ruin_stub_0', 'ow_mtn_ground_3', 'ow_tree_small_green', null, undefined]) assert.ok(!isLoose(n) && !isRock(n), `${n}`)
})

test('loosen opens small stones on land, and nothing else', () => {
  const b = drawn(Array(9).fill('.........'))
  const stones = [[2, 2, 'ow_mtn_rock_3'], [3, 2, 'ow_rock_gray_1'], [4, 2, 'ow_rock_gray_moss_2']]
  const stand = [[2, 4, 'ow_deadtree_0'], [3, 4, ROCK], [4, 4, 'ow_ruin_stub_0'], [5, 4, 'ow_kaleva_boulder_00']]
  for (const [x, y, n] of [...stones, ...stand]) b.p(x, y, n)
  b.g(2, 6, 'ow_water_0'); b.p(2, 6, 'ow_rock_gray_0'); b.block(2, 6)
  b.p(5, 6, 'ow_rock_gray_0', { walkable: true })   // one that lies open already
  assert.equal(loosen(b), 3)
  for (const [x, y, n] of stones) assert.ok(b.walkable(x, y) && propOf(b, x, y) === n, `${n}: lies there, walked over`)
  for (const [x, y, n] of stand) assert.ok(!b.walkable(x, y) && propOf(b, x, y) === n, `${n}: stands`)
  assert.ok(!b.walkable(2, 6), 'a stone in water stays shut')
})

describe('rock keeps only what has body', () => {
  const cases = [
    ['a string one wide goes', ['........', '.######.', '........', '........'], ['........', '........', '........', '........'], { thin: 6, small: 0, cells: 6 }],
    ['a patch of nine goes', ['.....', '.###.', '.###.', '.###.', '.....'], ['.....', '.....', '.....', '.....', '.....'], { thin: 0, small: 1, cells: 9 }],
    ['a patch of twelve stays', ['......', '.####.', '.####.', '.####.', '......'], ['......', '.####.', '.####.', '.####.', '......'], { thin: 0, small: 0, cells: 0 }],
    ['a tail one wide goes', ['........', '.####...', '.######.', '.####...', '.####...', '........'], ['........', '.####...', '.####...', '.####...', '.####...', '........'], { thin: 2, small: 0, cells: 2 }],
    ['the map\'s edge counts as rock', ['#....', '#....', '.....', '.....', '....#'], ['#....', '#....', '.....', '.....', '....#'], { thin: 0, small: 0, cells: 0 }],
    ['one cell against the edge is a string all the same', ['.....', '.....', '....#', '.....', '.....'], ['.....', '.....', '.....', '.....', '.....'], { thin: 1, small: 0, cells: 1 }],
  ]
  for (const [name, from, to, count] of cases) test(name, () => {
    const b = drawn(from)
    assert.deepEqual(bodyOnly(b), count)
    assert.deepEqual(letters(b), to)
    // what went is ground he walks on, a small stone lying on one cell in four or so
    from.forEach((row, y) => [...row].forEach((c, x) => {
      if (c !== '#' || to[y][x] === '#') return
      assert.ok(propOf(b, x, y) === null || isLoose(propOf(b, x, y)), `${x},${y}: ${propOf(b, x, y)}`)
      if (!b.isBorder(x, y)) assert.ok(b.walkable(x, y), `${x},${y}: open`)
    }))
  })

  test('what is shut without a rock on it may be rock all the same: a massif goes on behind a tower', () => {
    const rows = ['.......', '.#####.', '...ooo.', '...ooo.', '.......'], b = drawn(rows.map(row => row.replaceAll('o', '.')))
    bodyOnly(b, { also: (x, y) => rows[y][x] === 'o' })
    assert.deepEqual(letters(b), ['.......', '...###.', '.......', '.......', '.......'])
  })

  test('a small stone is left on some of what went', () => {
    const b = drawn(Array.from({ length: 42 }, (_, y) => y % 2 && y < 41 ? `.${'#'.repeat(40)}.` : '.'.repeat(42)))
    const { cells } = bodyOnly(b)
    let left = 0
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (isLoose(propOf(b, x, y))) left++
    assert.equal(cells, 800)
    assert.ok(left > 0.15 * cells && left < 0.35 * cells, `${left} of ${cells}`)
  })

  test('rock that is not ours stays, and counts for its neighbours', () => {
    // the left half is somebody else's: a string there stays; ours beside their two rows has body
    const rows = ['........', '.###....', '........', '.####...', '.####...', '........'], ours = x => x >= 4
    const b = drawn(rows)
    assert.deepEqual(bodyOnly(b, { least: 1, ours }), { thin: 0, small: 0, cells: 0 })
    assert.deepEqual(letters(b), rows)
    // a patch under the least goes only if all of it is ours
    assert.deepEqual(bodyOnly(b, { ours }), { thin: 0, small: 0, cells: 0 })
    assert.deepEqual(bodyOnly(b), { thin: 3, small: 1, cells: 11 })
  })
})

test('the same rule over finished cells', () => {
  const cell = (overlay, more = {}) => ({ skin: FLOOR, tile: overlay ? TILE.WALL : TILE.FLOOR, ...(overlay ? { overlay, losTall: true } : {}), ...more })
  const rows = ['........', '.####...', '.######.', '.####...', '.####...', '........']
  const map = rows.map(r => [...r].map(c => cell(c === '#' ? ROCK : null)))
  // (the block's east side by the tail: closed there, by its lattice's first number)
  map[2][4].overlay = 'ow_mtn_lat_0_6'
  map[1][4].overlay = 'ow_mtn_lat_3_2'
  const kept = map[2][3], gone = [map[2][5], map[2][6]]
  bodyOnMap(map)
  assert.ok(map[2][3] === kept && kept.tile === TILE.WALL && kept.overlay === ROCK && kept.losTall === true, 'the block stands as it was')
  for (const c of gone) assert.ok(c.tile === TILE.FLOOR && !isRock(c.overlay) && !c.losTall && !c.losSoft && !c.losClear && c.skin === FLOOR, 'the tail is floor')
  assert.ok(map[2][5] === gone[0], 'the cell is the same object: what holds it sees it')
  assert.equal(map[2][4].overlay, 'ow_mtn_lat_2_6', 'the block shows its face where the tail was (2: its east side open)')
  assert.equal(map[1][4].overlay, 'ow_mtn_lat_3_2', 'and is as it was elsewhere')
})

const DRY = 'strand at low water'
describe('on the map as the rules lay it', () => {
  let lands, maps, got, cityBefore
  const shot = cells => cells.map(row => row.map(c => ({ c, tile: c.tile, overlay: c.overlay, skin: c.skin, losClear: c.losClear, losSoft: c.losSoft, losTall: c.losTall })))
  before(() => {
    cityBefore = shot(cityFor(KALEVA_SEED).cells)
    const k = layKaleva(given())
    lands = k.lands
    maps = { outside: k.outside.map, ...Object.fromEntries(REGIONS.map(n => [n, k.deeps[n].map])) }
    // (the strand once more, as it lies when the sea has drawn back for the last time)
    maps[DRY] = maps.strand.map(row => row.slice())
    for (const list of k.deeps.strand.tides) for (const [tile, cell] of list) maps[DRY][Math.floor(tile / lands.strand.T.w)][tile % lands.strand.T.w] = cell
    lands = { ...lands, [DRY]: lands.strand }
    got = Object.fromEntries(Object.entries(maps).map(([map, m]) => [map, reached(m, map === 'outside' ? k.outside.spawn : middle(lands[map].T))]))
  })
  const middle = T => T.cell(Math.round((T.mouth.a0 + T.mouth.a1) / 2), T.lines.in)
  const besides = (m, x, y) => ORTHO.map(([dx, dy]) => [x + dx, y + dy]).filter(([X, Y]) => m[Y]?.[X])
  // the cells he gets to from `at`, on foot or by felling
  function reached(m, at) {
    const w = m[0].length, seen = new Uint8Array(w * m.length), q = [at.y * w + at.x]
    seen[q[0]] = 1
    for (const i of q) for (const [x, y] of besides(m, i % w, Math.floor(i / w)))
      if (!seen[y * w + x] && (m[y][x].tile === TILE.FLOOR || resolveHarvest(m, x, y))) { seen[y * w + x] = 1; q.push(y * w + x) }
    return { cells: q, to: (x, y) => seen[y * w + x] === 1 }
  }

  test('no small stone stops him on any map', () => {
    const shut = []
    let lying = 0
    for (const [map, m] of Object.entries(maps)) for (let y = 0; y < m.length; y++) for (let x = 0; x < m[0].length; x++) {
      const c = m[y][x]
      if (!isLoose(c.overlay) || isWaterSkin(c.skin)) continue
      if (c.tile === TILE.FLOOR) { lying++; continue }
      // (shut whatever lies on them: the outside's outer two cells, and the land
      // a deep only shows, before its first row; he is switched 8 rows in)
      if (map === 'outside' ? Math.min(x, y, m[0].length - 1 - x, m.length - 1 - y) < 2 : lands[map].T.adOf(x, y).d < 0) continue
      // (nor does one he never comes to: in the marsh's far wood, across the water)
      if (map === 'marsh' && !besides(m, x, y).some(p => got[map].to(...p))) continue
      shut.push({ map, x, y, skin: c.overlay })
    }
    assert.deepEqual(shut.slice(0, 8), [], `${shut.length} small stones shut a cell`)
    assert.ok(lying > 500, `${lying} small stones lie there still`)
  })

  test('no bare ground stops him: wherever he gets, on foot or by felling, what shuts a cell stands on it', () => {
    const bare = []
    for (const [map, m] of Object.entries(maps)) {
      const w = m[0].length, h = m.length, T = lands[map]?.T, { cells, to } = got[map], seen = new Set()
      for (const i of cells) for (const [x, y] of besides(m, i % w, Math.floor(i / w))) {
        if (to(x, y) || seen.has(y * w + x)) continue
        // (shut whatever lies on them: see above)
        if (T ? T.adOf(x, y).d < 0 : Math.min(x, y, w - 1 - x, h - 1 - y) < 2) continue
        // (nor a tile that stops him by small squares: monuments.js refuses one with nothing to see there)
        if (!m[y][x].overlay && !m[y][x].lies && m[y][x].edge === undefined && !isWaterSkin(m[y][x].skin)) { seen.add(y * w + x); bare.push(`${map} ${x},${y} (${m[y][x].skin})`) }
      }
      // (the marsh is a maze of banks in the water, the strand a beach until the sea draws back)
      assert.ok(cells.length > ({ marsh: 20000, strand: 10000, [DRY]: 40000 }[map] ?? 45000), `${map}: ${cells.length} cells reached`)
    }
    assert.deepEqual(bare, [])
  })

  test('nor does one that lies there stop his sight', () => {
    for (const m of Object.values(maps)) for (const row of m) for (const c of row)
      if (isLoose(c.overlay) && c.tile === TILE.FLOOR) assert.ok(!c.losClear && !c.losSoft && !c.losTall, c.overlay)
  })

  test('rock has body on the outside map too', () => {
    const { thin, scraps } = thinRock(maps.outside)
    assert.deepEqual(thin, []); assert.deepEqual(scraps, [])
  })

  test('cairns are walked over', () => {
    const signs = new Set([...Object.values(POINTERS).flatMap(p => Object.values(p)), ...Object.values(MARKER)])
    let n = 0
    for (const [name, m] of Object.entries(maps)) m.forEach((row, y) => row.forEach((c, x) => {
      if (!signs.has(c.overlay)) return
      n++
      assert.ok(c.tile === TILE.FLOOR, `${name} ${x},${y}: ${c.overlay} stands in the way`)
    }))
    assert.ok(n > 30, `${n} of them`)
  })

  test('a mushroom by the way is walked over, and does not stop his sight', () => {
    const all = Object.entries(maps).flatMap(([name, m]) => m.flatMap((row, y) => row.map((c, x) => ({ c, at: `${name} ${x},${y}` })))).filter(({ c }) => c.overlay === 'ow_mushroom')
    assert.ok(all.length > 5, `${all.length} of them`)
    assert.deepEqual(all.filter(({ c }) => c.tile !== TILE.FLOOR || c.losClear || c.losSoft || c.losTall).map(m => m.at), [])
  })

  test('the city\'s own cells are not touched', () => {
    const now = cityFor(KALEVA_SEED).cells
    cityBefore.forEach((row, y) => row.forEach((b, x) => {
      const c = now[y][x]
      assert.ok(c === b.c, `${x},${y}: another cell`)
      for (const f of ['tile', 'overlay', 'skin', 'losClear', 'losSoft', 'losTall']) assert.ok(c[f] === b[f], `${x},${y}: its ${f}`)
    }))
  })
})
