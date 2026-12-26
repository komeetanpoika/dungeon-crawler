// The endless wood's own ground (renderer/endless/woods.js): what grows at a
// world cell, before anybody has cut anything.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { woods } from '../renderer/endless/woods.js'
import { TILE } from '../renderer/systems/entities.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'

const SEEDS = [1, 77, 4242]
const N = 90
// a block of wood with its corner at world cell (X0, Y0)
const block = (seed, X0, Y0, n = N) => Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => woods.grow(seed, X0 + x, Y0 + y)))
const openCells = map => map.flatMap((row, y) => row.flatMap((c, x) => c.tile === TILE.FLOOR ? [{ x, y }] : []))
function flood(map, from) {
  const seen = new Set([`${from.x},${from.y}`]), stack = [from]
  while (stack.length) {
    const { x, y } = stack.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`
      if (seen.has(key) || map[y + dy]?.[x + dx]?.tile !== TILE.FLOOR) continue
      seen.add(key)
      stack.push({ x: x + dx, y: y + dy })
    }
  }
  return seen
}

test('every cell that is not a clearing is a tree an axe can fell', () => {
  for (const seed of SEEDS) {
    // (negative world cells too: the hero may walk any way he likes)
    for (const [X0, Y0] of [[0, 0], [-500, 320], [100000, -100000]]) {
      const map = block(seed, X0, Y0)
      let trees = 0
      // (the block's own rim is left out: a tree there may have its other half outside it)
      for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
        if (map[y][x].tile === TILE.FLOOR) continue
        trees++
        assert.equal(map[y][x].tile, TILE.WALL)
        const t = resolveHarvest(map, x, y)
        assert.equal(t?.def.tool, 'chop', `${map[y][x].overlay} at ${X0 + x},${Y0 + y} (seed ${seed}) cannot be felled`)
      }
      assert.ok(trees > 0.8 * (N - 4) ** 2, `only ${trees} trees: that is no thick wood`)
    }
  }
})

test('a felled tree leaves every cell it stood on open', () => {
  const map = block(9, 0, 0)
  let felled = 0, tall = 0
  for (let y = 4; y < N - 4; y += 3) for (let x = 4; x < N - 4; x += 5) {
    const t = resolveHarvest(map, x, y)
    if (!t) continue
    felled++
    if (t.def.cells === 2) tall++
    while (map[t.y][t.x].tile !== TILE.FLOOR) harvest(map, t.x, t.y, { chop: 1 })
    assert.equal(map[y][x].tile, TILE.FLOOR, `the axe felled ${t.x},${t.y} and ${x},${y} still stands`)
  }
  assert.ok(felled > 300 && tall > 100, `only ${felled} trees felled, ${tall} of them tall`)
})

test('a clearing is walled in by trees on every side: nothing joins one to the next', () => {
  for (const seed of SEEDS) {
    const map = block(seed, -40, -40, 160), left = new Set(openCells(map).map(c => `${c.x},${c.y}`))
    let whole = 0
    while (left.size) {
      const [x, y] = [...left][0].split(',').map(Number)
      const room = flood(map, { x, y })
      for (const key of room) left.delete(key)
      const cells = [...room].map(k => k.split(',').map(Number))
      if (cells.some(([cx, cy]) => cx === 0 || cy === 0 || cx === 159 || cy === 159)) continue
      whole++
      const wide = Math.max(...cells.map(c => c[0])) - Math.min(...cells.map(c => c[0])) + 1
      const tall = Math.max(...cells.map(c => c[1])) - Math.min(...cells.map(c => c[1])) + 1
      assert.ok(wide <= 11 && tall <= 11, `an opening ${wide} by ${tall} cells (seed ${seed})`)
      assert.ok(cells.length >= 9, `an opening of ${cells.length} cells is too small to stand in`)
    }
    assert.ok(whole >= 12, `only ${whole} clearings in 160 by 160 cells`)
  }
})

test('clearings lists each clearing its rectangle touches, and natural names it on its own floor', () => {
  const seed = 5, map = block(seed, 0, 0, 120)
  const list = woods.clearings(seed, 0, 0, 119, 119)
  const byId = new Map(list.map(c => [c.id, c]))
  assert.equal(byId.size, list.length, 'no clearing is listed twice')
  assert.ok(list.length >= 10, `only ${list.length} clearings in 120 by 120 cells`)
  for (const { x, y } of openCells(map)) {
    const c = byId.get(woods.natural(seed, x, y))
    assert.ok(c, `the floor at ${x},${y} belongs to no listed clearing`)
    assert.ok(Math.max(Math.abs(c.X - x), Math.abs(c.Y - y)) <= c.r, `the floor at ${x},${y} lies outside the reach its clearing gives`)
  }
  for (let y = 0; y < 120; y += 7) for (let x = 0; x < 120; x += 3) if (map[y][x].tile === TILE.WALL) assert.equal(woods.natural(seed, x, y), null)
  assert.ok(list.every(c => woods.natural(seed, c.X, c.Y) === c.id), 'a clearing is open at its middle')
})

test('half a tall tree is set right as a small one, a whole one is left', () => {
  const tree = overlay => ({ tile: TILE.WALL, overlay }), bare = () => ({ tile: TILE.FLOOR })
  const column = (...cells) => cells.map(c => [c])
  const orphanTop = column(bare(), tree('ow_tree_pine_top'), bare())
  assert.equal(woods.settle(orphanTop, 0, 1), true)
  assert.equal(orphanTop[1][0].overlay, 'ow_tree_small')
  const orphanTrunk = column(bare(), tree('ow_tree_pine_trunk'), bare())
  assert.equal(woods.settle(orphanTrunk, 0, 1), true)
  assert.equal(orphanTrunk[1][0].overlay, 'ow_tree_small')
  const whole = column(tree('ow_tree_pine_top'), tree('ow_tree_pine_trunk'), bare())
  assert.equal(woods.settle(whole, 0, 0), false)
  assert.equal(woods.settle(whole, 0, 1), false)
  assert.deepEqual(whole.map(r => r[0].overlay), ['ow_tree_pine_top', 'ow_tree_pine_trunk', undefined])
  assert.equal(woods.settle(whole, 0, 2), false, 'open ground is left alone')
})

test('what a clearing holds stands on its floor, no two things on a cell', () => {
  let things = 0
  const kinds = new Set()
  for (const seed of SEEDS) for (const tier of [1, 2, 3, 4]) {
    for (const c of woods.clearings(seed, -300, -300, 300, 300)) {
      const at = new Set()
      for (const s of woods.things(seed, c, tier)) {
        things++
        kinds.add(s.kind === 'npc' ? s.species : s.kind)
        assert.equal(woods.natural(seed, s.X, s.Y), c.id, `a ${s.kind} of ${c.id} at ${s.X},${s.Y} is not on its floor`)
        assert.ok(!at.has(`${s.X},${s.Y}`), `two things of ${c.id} at ${s.X},${s.Y}`)
        at.add(`${s.X},${s.Y}`)
      }
    }
  }
  assert.ok(things > 500)
  for (const kind of ['chest', 'wild_mushroom', 'deer', 'wolf', 'campfire']) assert.ok(kinds.has(kind), `no ${kind} in any clearing`)
})

test('further out the wood is held by worse things', () => {
  const foes = tier => new Set(SEEDS.flatMap(seed => woods.clearings(seed, -400, -400, 400, 400)
    .flatMap(c => woods.things(seed, c, tier)).map(s => s.kind)))
  assert.ok(foes(4).has('ogre'), 'the ogre holds the far wood')
  assert.ok(!foes(1).has('ogre') && !foes(1).has('boarhound'), 'and nothing like it stands near the door')
})
