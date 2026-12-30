import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deep, leastDeep, mostDeep, withDeep } from '../renderer/wilds/desert.js'
import { crestField } from '../renderer/wilds/desert-art.js'
import { VIRTUAL } from '../renderer/pocket/topology.js'

test('withDeep answers through fn and restores the plain deep', () => {
  const before = [deep(400, 40), deep(-900, 2000), leastDeep(300, 0, 50, 50)]
  const seen = withDeep(() => 0.7, () => [deep(400, 40), leastDeep(0, 0, 9, 9), mostDeep(0, 0, 9, 9)])
  assert.deepEqual(seen, [0.7, 0, 1])
  assert.deepEqual([deep(400, 40), deep(-900, 2000), leastDeep(300, 0, 50, 50)], before)
})

test('withDeep clamps what fn answers to [0, 1]', () => {
  assert.deepEqual(withDeep((X) => X, () => [deep(-3, 0), deep(5, 0)]), [0, 1])
})

test('the deep override is cleared after use, even on a throw', () => {
  const before = deep(400, 40)
  assert.throws(() => withDeep(() => 1, () => { throw new Error('boom') }))
  assert.equal(deep(400, 40), before)
})

test('a deeper fn gives more crest in the same field', () => {
  const count = d => withDeep(() => d, () => crestField(3, VIRTUAL, VIRTUAL, 120, 120, { country: () => 'desert' }).reduce((a, b) => a + b, 0))
  assert.ok(count(1) > count(0))
})
