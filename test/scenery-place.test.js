import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REACH, CELL, hidesOverlay, sceneryOf, itemsIn, picturesOf } from '../renderer/scenery/place.js'
import { LOOKS } from '../renderer/data/scenery.js'

// a patch of names: rows of strings, '.' nothing, 'T' pine top, 'P' pine trunk
const NAMES = { T: 'ow_tree_pine_top', P: 'ow_tree_pine_trunk' }
const patch = rows => (x, y) => NAMES[rows[y]?.[x]] ?? null
const wood = patch(['TTTTTT', 'PPPPPP', 'TTTTTT', 'PPPPPP', '......', '......'])

test('today places nothing and hides nothing', () => {
  assert.equal(itemsIn(LOOKS.today, wood, 0, 0, 6, 6).length, 0)
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) assert.equal(hidesOverlay(LOOKS.today, wood, x, y), false)
})

test('same input, same output', () => {
  assert.deepEqual(itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 100, 200, 7), itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 100, 200, 7))
  assert.notDeepEqual(itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 100, 200, 7), itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 100, 200, 8))
})

test('placement follows the world tile, not the window', () => {
  const shifted = (x, y) => wood(x - 80, y)
  const a = sceneryOf(LOOKS.menu, wood, 2, 1, 1002, 501, 7)
  const b = sceneryOf(LOOKS.menu, shifted, 82, 1, 1002, 501, 7)
  assert.ok(a.length >= 2)
  assert.deepEqual(b.map(it => ({ ...it, x: it.x - 80 * CELL })), a)
})

test('a foot never leaves the recipe\'s room round its root cell', () => {
  for (const look of Object.values(LOOKS)) for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) for (const it of sceneryOf(look, wood, x, y, x + 900, y - 40, 3)) {
    assert.ok(Math.abs(it.x - (x * CELL + 8)) <= CELL, `x of ${JSON.stringify(it)}`)
    assert.ok(it.y <= y * CELL + 15 + 3 && it.y >= y * CELL - 1, `y of ${JSON.stringify(it)}`)
  }
  assert.ok(REACH >= 1)
})

test('a pine\'s top is a part only over its trunk', () => {
  assert.equal(hidesOverlay(LOOKS.menu, wood, 1, 0), true)
  assert.equal(sceneryOf(LOOKS.menu, wood, 1, 0, 1, 0).length, 0)
  const alone = patch(['T', '.'])
  assert.equal(hidesOverlay(LOOKS.menu, alone, 0, 0), false)
  assert.equal(sceneryOf(LOOKS.menu, alone, 0, 0, 0, 0).length, 0)
})

test('items come back to front', () => {
  const items = itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 5, 5, 1)
  assert.ok(items.length >= 24)
  for (let i = 1; i < items.length; i++) assert.ok(items[i - 1].y <= items[i].y)
})

test('felling removes the scenery and gives the top back', () => {
  const felled = patch(['T', '.'])
  assert.equal(sceneryOf(LOOKS.menu, felled, 0, 1, 0, 1).length, 0)
  assert.equal(hidesOverlay(LOOKS.menu, felled, 0, 1), false)
  assert.equal(hidesOverlay(LOOKS.menu, felled, 0, 0), false)
})

test('only rooted cells are drawn', () => {
  const all = itemsIn(LOOKS.menu, wood, 0, 0, 6, 6)
  const some = itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 0, 0, 0, (x, y) => y === 1)
  assert.ok(some.length > 0 && some.length < all.length)
})

test('picturesOf lists what a look draws', () => {
  assert.ok(picturesOf(LOOKS.menu).includes('pine_a'))
  assert.deepEqual(picturesOf(LOOKS.today), [])
})

test('a map may say where each of its cells lies in the world (offAt), in place of one offset', () => {
  // the left three columns lie at (100, 200), the right three at (40, 900)
  const offAt = (x, y) => x < 3 ? { offX: 100, offY: 200 } : { offX: 40, offY: 900 }
  const mixed = itemsIn(LOOKS.menu, wood, 0, 0, 6, 6, 0, 0, 7, null, true, offAt)
  const left = itemsIn(LOOKS.menu, wood, 0, 0, 3, 6, 100, 200, 7), right = itemsIn(LOOKS.menu, wood, 3, 0, 6, 6, 40, 900, 7)
  assert.ok(left.length + right.length > 0)
  assert.equal(mixed.length, left.length + right.length)
  const key = it => `${it.pic}@${it.x},${it.y}`
  assert.deepEqual(mixed.map(key).sort(), [...left, ...right].map(key).sort())
})
