import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { startKnockback, stepKnockback } from '../renderer/systems/knockback.js'

const FREE = () => true

describe('startKnockback', () => {
  it('sets velocity along the normalized direction, scaled to distance', () => {
    const e = { px: 100, py: 100 }
    startKnockback(e, 2, 0, 10)          // DRAG=40 -> v0 = 10*40 = 400
    assert.ok(e.knockback)
    assert.equal(Math.round(e.knockback.vx), 400)
    assert.equal(Math.round(e.knockback.vy), 0)
  })

  it('is a no-op for a zero direction', () => {
    const e = { px: 0, py: 0 }
    startKnockback(e, 0, 0, 10)
    assert.equal(e.knockback, undefined)
  })
})

describe('stepKnockback', () => {
  it('slides the entity approximately the requested distance with no walls', () => {
    const e = { px: 100, py: 100 }
    startKnockback(e, 1, 0, 30)
    for (let i = 0; i < 2000 && e.knockback; i++) stepKnockback(e, 0.001, FREE)
    const travelled = e.px - 100
    assert.ok(travelled > 27 && travelled < 33, `travelled=${travelled}`)
    assert.equal(e.knockback, null)        // cleared once settled
  })

  it('stops at a wall on the blocked axis', () => {
    const e = { px: 100, py: 100 }
    startKnockback(e, 1, 0, 50)
    // Wall: cannot move past x = 110
    const canMove = (px) => px <= 110
    for (let i = 0; i < 2000 && e.knockback; i++) stepKnockback(e, 0.001, canMove)
    assert.ok(e.px <= 110, `px=${e.px}`)
  })

  it('updates tile coords from pixel position', () => {
    const e = { px: 100, py: 100 }
    startKnockback(e, 1, 0, 30)
    stepKnockback(e, 0.05, FREE)
    assert.equal(e.x, Math.floor(e.px / 32))
    assert.equal(e.y, Math.floor(e.py / 32))
  })

  it('is a no-op when there is no knockback', () => {
    const e = { px: 5, py: 5 }
    stepKnockback(e, 0.1, FREE)            // must not throw
    assert.equal(e.px, 5)
  })
})

describe('wall slam', () => {
  it('reports a slam once when a flagged knockback hits a wall at speed', () => {
    const e = { px: 100, py: 100, x: 3, y: 3 }
    startKnockback(e, 1, 0, 70, { slam: { damage: 3 } })
    const wallAt = (px) => px < 105          // wall just to the east
    const r1 = stepKnockback(e, 0.016, (px, py) => wallAt(px))
    assert.deepEqual(r1, { slammed: true, damage: 3 })
    const r2 = stepKnockback(e, 0.016, (px, py) => wallAt(px))
    assert.equal(r2, null)
  })
  it('does not slam without the flag', () => {
    const e = { px: 100, py: 100, x: 3, y: 3 }
    startKnockback(e, 1, 0, 70)
    assert.equal(stepKnockback(e, 0.016, () => false), null)
  })
  it('does not slam a slow drift into a wall', () => {
    const e = { px: 100, py: 100, x: 3, y: 3 }
    startKnockback(e, 1, 0, 70, { slam: { damage: 3 } })
    // burn off speed in open space until below the slam threshold (400 px/s)
    for (let i = 0; i < 200 && e.knockback; i++) {
      if (Math.hypot(e.knockback.vx, e.knockback.vy) < 400) break
      stepKnockback(e, 0.016, () => true)
    }
    if (e.knockback) assert.equal(stepKnockback(e, 0.016, () => false), null)
  })
  it('open-space steps still return null', () => {
    const e = { px: 100, py: 100, x: 3, y: 3 }
    startKnockback(e, 0, 1, 30)
    assert.equal(stepKnockback(e, 0.016, () => true), null)
  })
})

// The slide used to test only where the frame's whole step ends: a hard throw
// (the dragon boss's wing buffet is 85 px in its first frame at 60 fps, twice
// that at 30) carried its victim through walls.
describe('a hard throw does not pass through a wall', () => {
  // a wall two tiles thick, from x = 160 to x = 224
  const wall = (px, py) => !(px + 6 > 160 && px - 6 < 224)
  for (const fps of [60, 30, 20]) {
    it(`a four-tile throw at ${fps} frames a second stops at the wall`, () => {
      const e = { px: 120, py: 100, x: 3, y: 3 }
      startKnockback(e, 1, 0, 128)
      for (let i = 0; i < 200 && e.knockback; i++) stepKnockback(e, 1 / fps, wall)
      assert.ok(e.px + 6 <= 160, `ended at ${e.px}`)
      assert.ok(e.px > 140, 'and came right up to it, not stopped where it began')
    })
  }
  it('still slides its whole length where nothing is in the way', () => {
    const a = { px: 0, py: 0, x: 0, y: 0 }, b = { px: 0, py: 0, x: 0, y: 0 }
    startKnockback(a, 1, 1, 128); startKnockback(b, 1, 1, 128)
    for (let i = 0; i < 200 && a.knockback; i++) stepKnockback(a, 1 / 60, FREE)
    // the same slide, tested point by point the old way
    for (let i = 0; i < 200 && b.knockback; i++) {
      const kb = b.knockback
      b.px += kb.vx / 60; b.py += kb.vy / 60
      const d = Math.exp(-40 / 60); kb.vx *= d; kb.vy *= d
      if (Math.hypot(kb.vx, kb.vy) < 5) b.knockback = null
    }
    assert.ok(Math.abs(a.px - b.px) < 1e-6 && Math.abs(a.py - b.py) < 1e-6, `${a.px} vs ${b.px}`)
  })
})
