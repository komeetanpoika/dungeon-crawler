// The way home's shape (renderer/endless/way.js): as many steps as it was
// asked for, whatever shape it winds in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wayShapes } from '../renderer/endless/way.js'
import { mulberry32 } from '../renderer/wilds/rand.js'

// how many steps it is from the first of these cells to the last, over them alone
function walked(cells) {
  const key = c => `${c.f},${c.s}`
  const on = new Set(cells.map(key)), dist = new Map([[key(cells[0]), 0]]), queue = [cells[0]]
  for (const c of queue) for (const [df, ds] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n = { f: c.f + df, s: c.s + ds }
    if (!on.has(key(n)) || dist.has(key(n))) continue
    dist.set(key(n), dist.get(key(c)) + 1)
    queue.push(n)
  }
  return dist.get(key(cells.at(-1)))
}

test('every shape is walked in exactly the steps asked for: no bend of it can be cut', () => {
  for (let steps = 24; steps <= 96; steps++) {
    const shapes = wayShapes(steps, mulberry32(steps))
    assert.ok(shapes.length > 0, `no way of ${steps} steps`)
    for (const { cells } of shapes) assert.equal(walked(cells), steps, `a way of ${steps} steps`)
  }
})

test('a way sets out straight from its first cell, never turns back, and keeps to its own side', () => {
  for (const steps of [24, 47, 71, 96]) for (const { cells } of wayShapes(steps, mulberry32(3))) {
    assert.deepEqual(cells[0], { f: 0, s: 0 })
    cells.forEach((c, i) => {
      assert.ok(c.s >= 0, 'it strayed to the other side')
      if (i) assert.ok(c.f >= cells[i - 1].f, 'it turned back')
    })
  }
})

test('the last steps lead straight to the door', () => {
  for (const steps of [24, 47, 96]) for (const { cells } of wayShapes(steps, mulberry32(8))) {
    const last = cells.slice(-7)
    assert.ok(last.every(c => c.s === last[0].s), 'it still winds at the door')
    assert.equal(last.at(-1).f - last[0].f, 6)
  }
})

test('ways of one length come in many shapes, dealt by the draw', () => {
  const sideOf = seed => wayShapes(47, mulberry32(seed))[0].cells.map(c => c.s).join('')
  const first = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(sideOf))
  assert.ok(first.size >= 4, `twelve ways took ${first.size} shapes`)
  assert.equal(sideOf(5), sideOf(5), 'the same draw deals the same way')
  // a way that ends well aside of where it set out, for a door that must stand clear of something ahead
  for (const steps of [24, 30, 47]) assert.ok(wayShapes(steps, mulberry32(1)).some(w => w.cells.at(-1).s >= 5), `no way of ${steps} ends aside`)
})
