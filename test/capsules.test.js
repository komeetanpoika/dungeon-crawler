import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { pointInCapsule, dragonCapsules, partsAt, partsStruck, coreBlocks, pushOutOfCore } from '../renderer/systems/capsules.js'
import { rigPose, toWorld, headWorld, NECK_SEGS, TAIL_SEGS, TAIL_SEG, BH, TILE } from '../renderer/systems/dragon-rig.js'

describe('pointInCapsule', () => {
  it('true at a point on the segment', () => {
    assert.equal(pointInCapsule(5, 0, 0, 0, 10, 0, 2), true)
  })
  it('true within radius perpendicular to the segment', () => {
    assert.equal(pointInCapsule(5, 1.9, 0, 0, 10, 0, 2), true)
  })
  it('false beyond the radius perpendicular to the segment', () => {
    assert.equal(pointInCapsule(5, 2.1, 0, 0, 10, 0, 2), false)
  })
  it('true within radius past the endpoint (rounded cap)', () => {
    assert.equal(pointInCapsule(11.5, 0, 0, 0, 10, 0, 2), true)
  })
  it('false past the endpoint beyond the radius', () => {
    assert.equal(pointInCapsule(12.5, 0, 0, 0, 10, 0, 2), false)
  })
  it('handles a zero-length segment as a circle', () => {
    assert.equal(pointInCapsule(1, 1, 0, 0, 0, 0, 2), true)
    assert.equal(pointInCapsule(3, 0, 0, 0, 0, 0, 2), false)
  })
})

const T = TILE
// lunge: 1 stills the neck's idle sway, so the pose is exact
const boss = (over = {}) => ({ px: 20 * T, py: 20 * T, facing: 0, breathTime: 0, lunge: 1, ...over })
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `expected ${b}, got ${a}`)

describe('dragonCapsules', () => {
  it('lays a head, a neck, a core and a tail along the skeleton', () => {
    const caps = dragonCapsules(boss())
    const count = part => caps.filter(c => c.part === part).length
    assert.equal(count('head'), 1)
    assert.equal(count('neck'), NECK_SEGS)
    assert.equal(count('core'), 2)
    assert.equal(count('tail'), TAIL_SEGS)
  })

  it('the head capsule starts on the drawn head, the last tail capsule ends on the drawn tail tip', () => {
    for (const pose of [{}, { headAim: 0.8, tailSwing: -1.4, facing: 2.2 }, { neckRear: 1, lunge: 0, tailSwing: 2, facing: -1 }]) {
      const e = boss(pose), p = rigPose(e), caps = dragonCapsules(e)
      const head = caps.find(c => c.part === 'head'), hw = toWorld(p.head.x, p.head.y, e)
      near(head.ax, hw.x); near(head.ay, hw.y)
      const tails = caps.filter(c => c.part === 'tail'), tip = toWorld(p.tail[TAIL_SEGS].x, p.tail[TAIL_SEGS].y, e)
      near(tails[TAIL_SEGS - 1].bx, tip.x); near(tails[TAIL_SEGS - 1].by, tip.y)
    }
  })

  it('reaches as far back as the tail is drawn (it used to stop three tiles short)', () => {
    const e = boss({ tailSwing: 0 })
    assert.ok(BH * 0.46 + TAIL_SEGS * TAIL_SEG > 7 * T, 'the drawn tail runs over seven tiles from the centre')
    const p = rigPose(e)
    const tip = toWorld(p.tail[TAIL_SEGS].x, p.tail[TAIL_SEGS].y, e)
    assert.ok(Math.hypot(tip.x - e.px, tip.y - e.py) > 6 * T, 'even swaying, its tip is six tiles out')
    assert.ok(partsAt(tip.x, tip.y, e).has('tail'), 'no tail capsule at the drawn tail tip')
  })

  it('facing 0 puts the head ahead in +x and the tail behind in -x', () => {
    const caps = dragonCapsules(boss())
    assert.ok(caps.find(c => c.part === 'head').ax > 20 * T + 4 * T)
    assert.ok(caps.filter(c => c.part === 'tail').at(-1).bx < 20 * T - 4 * T)
  })

  it('does not depend on the skin', () => {
    for (const pose of [{}, { neckRear: 1, headAim: 0.7, tailSwing: -0.6, facing: Math.PI / 3 }]) {
      assert.deepEqual(dragonCapsules(boss({ ...pose, skin: 'pixel' })), dragonCapsules(boss(pose)))
    }
  })
})

describe('partsAt', () => {
  it('is empty far away', () => {
    assert.equal(partsAt(0, 0, boss()).size, 0)
  })
  it('finds the core at the body centre and the head at the head', () => {
    const e = boss()
    assert.ok(partsAt(e.px, e.py, e).has('core'))
    const { head } = headWorld(e)
    assert.ok(partsAt(head.x + 8, head.y, e).has('head'))
  })
  it('follows a turned head: the old straight-line neck would have missed it', () => {
    const e = boss({ headAim: 1.0 })
    const { mouth } = headWorld(e)
    assert.ok(Math.abs(mouth.y - e.py) > 1.5 * T, 'a head turned a radian is well off the body line')
    assert.ok(partsAt(mouth.x, mouth.y, e, 4).has('head'))
    // and where the head would be were it not turned, there is nothing
    const straight = headWorld(boss()).mouth
    assert.equal(partsAt(straight.x, straight.y, e).size, 0)
  })
})

describe('partsStruck', () => {
  const reach = 40
  const swingFrom = p => (x, y) => Math.hypot(x - p.px, y - p.py) <= reach
  it('a swing beside the flank reaches the core alone', () => {
    const e = boss(), p = { px: e.px, py: e.py + 1.5 * T + 20 }
    assert.deepEqual([...partsStruck(p, e, swingFrom(p)).keys()], ['core'])
  })
  it('a swing at the head reaches the head', () => {
    const e = boss(), { mouth } = headWorld(e), p = { px: mouth.x + 30, py: mouth.y }
    assert.ok(partsStruck(p, e, swingFrom(p)).has('head'))
  })
  it('a swing out of reach strikes nothing', () => {
    const e = boss(), p = { px: e.px, py: e.py + 6 * T }
    assert.equal(partsStruck(p, e, swingFrom(p)).size, 0)
  })
})

describe('coreBlocks', () => {
  it('blocks a player at the body centre', () => {
    assert.equal(coreBlocks(20 * T, 20 * T, 6, boss()), true)
  })
  it('does not block a player two tiles clear of the body', () => {
    assert.equal(coreBlocks(20 * T, 20 * T + 3.6 * T, 6, boss()), false)
  })
  it('blocks nobody while the dragon is in the air', () => {
    assert.equal(coreBlocks(20 * T, 20 * T, 6, boss({ lift: 1 })), false)
  })
})

describe('pushOutOfCore', () => {
  it('is null for a hero clear of the body', () => {
    assert.equal(pushOutOfCore(20 * T, 20 * T + 4 * T, 6, boss()), null)
  })
  it('puts a hero the body walked onto just outside it, on the side he was', () => {
    const e = boss()
    const out = pushOutOfCore(e.px + 4, e.py + 30, 6, e)
    assert.ok(out.y > e.py + 1.5 * T, 'pushed out through the near flank')
    assert.equal(coreBlocks(out.x, out.y, 6, e), false)
  })
})
