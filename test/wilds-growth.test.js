// The Wilds' growth rule on its own: what stands on a land cell, by biome.
import test from 'node:test'
import assert from 'node:assert/strict'
import { occupantOf, treeProps, KITS } from '../renderer/wilds/growth.js'

test('on mountain floor only a rock grows, 3.5 % of the time', () => {
  const o = lo => occupantOf('mountain', 'ow_mtn_ground_2', 0.9, () => lo, a => a[0])
  assert.ok(o(0.034)?.skin?.startsWith('ow_mtn_rock'))
  assert.ok(o(0.036) === null)
})

test('a forest is never thinner than 1.2 % nor thicker than 80 %', () => {
  const o = (t, r) => occupantOf('forest', 'ow_grass_0', t, s => s === 20 ? r : 0.5, a => a[0])
  assert.ok(o(0, 0.011)?.kit === KITS.PINES); assert.ok(!o(0, 0.013)?.kit)
  assert.ok(o(1, 0.79)?.kit === KITS.PINES); assert.ok(!o(1, 0.81)?.kit)
})

test('the marsh grows dead trees, bushes and autumn trees, half, a fifth and the rest', () => {
  const o = r2 => occupantOf('marsh', 'ow_dirt_0', 1, s => s === 20 ? 0 : r2, a => a[0])
  assert.ok(KITS.DEAD.includes(o(0.4).skin)); assert.ok(KITS.BUSHES.includes(o(0.6).skin)); assert.ok(o(0.8).kit === KITS.AUTUMN)
})

test('a tall tree is a trunk with its top on the free cell above, else its small kind', () => {
  const kit = KITS.PINES
  const props = canopyFree => treeProps({
    occupant: (x, y) => y === 2 ? { kit } : null,
    draw: (x, y, salt) => salt === 24 ? 0 : 0.5,
    pick: (a) => a[0],
    canopyFree,
  })
  const free = props(() => true)
  assert.ok(free(0, 2) === kit.tall[1]); assert.ok(free(0, 1) === kit.tall[0]); assert.ok(free(0, 0) === null)
  const shut = props(() => false)
  assert.ok(shut(0, 2) === kit.small[0]); assert.ok(shut(0, 1) === null)
})

test('a tree not wanting to be tall is a small kind picked by salt 25', () => {
  const kit = KITS.AUTUMN
  const salts = []
  const p = treeProps({
    occupant: () => ({ kit }), draw: () => 0.9,
    pick: (a, x, y, salt) => { salts.push(salt); return a[1] }, canopyFree: () => true,
  })
  assert.ok(p(3, 3) === kit.small[1]); assert.deepEqual(salts, [25])
})
