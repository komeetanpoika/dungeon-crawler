import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  rigPose, toWorld, toLocal, headWorld, wingFlap, stepFeet, footPose, footHomes,
  NECK_SEGS, TAIL_SEGS, NECK_SEG, TAIL_SEG, SNOUT, BH, STEP_TRIGGER, TILE,
} from '../renderer/systems/dragon-rig.js'

const T = TILE
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} expected ${b} ± ${eps}, got ${a}`)
// breathTime 0 with these offsets leaves a little idle sway in the chains; the
// tests that need a dead-straight chain rear or lunge it (both still the sway).
const body = (over = {}) => ({ px: 20 * T, py: 20 * T, facing: 0, breathTime: 0, ...over })

describe('rigPose', () => {
  it('has a joint per segment end, the head on the last neck joint', () => {
    const p = rigPose(body())
    assert.equal(p.neck.length, NECK_SEGS + 1)
    assert.equal(p.tail.length, TAIL_SEGS + 1)
    assert.ok(p.head === p.neck[NECK_SEGS])
  })

  it('a lunging neck is a straight line ahead, stretched', () => {
    const p = rigPose(body({ lunge: 1 }))
    near(p.head.x, 0, 0.01)
    assert.ok(p.head.y < -BH * 0.46 - NECK_SEGS * NECK_SEG, 'a lunge reaches past the resting neck')
    near(p.headAng, -Math.PI / 2, 1e-9)
    near(p.mouth.y, p.head.y - SNOUT, 1e-9)
  })

  it('headAim turns the head by exactly headAim', () => {
    const a = rigPose(body({ lunge: 1 })), b = rigPose(body({ lunge: 1, headAim: 0.6 }))
    near(b.headAng - a.headAng, 0.6, 1e-9)
  })

  it('rearing pulls the head back without turning it', () => {
    const a = rigPose(body({ lunge: 1 })), b = rigPose(body({ lunge: 1, neckRear: 1 }))
    near(b.headAng, a.headAng, 1e-9, 'the coil sums to no turn:')
    assert.ok(Math.abs(b.head.y) < Math.abs(a.head.y) - 0.3 * T, 'the head is drawn back')
  })

  it('tailSwing turns the tail tip by exactly tailSwing, and a swinging tail does not sway', () => {
    const a = rigPose(body({ tailSwing: 1 })), b = rigPose(body({ tailSwing: -1 }))
    near(a.tail[TAIL_SEGS].ang, Math.PI / 2 + 1, 1e-9)
    near(b.tail[TAIL_SEGS].ang, Math.PI / 2 - 1, 1e-9)
  })

  it('the tail is as long as it is drawn: seven segments from the rump', () => {
    const p = rigPose(body({ tailSwing: 0 }))
    let len = 0
    for (let i = 0; i < TAIL_SEGS; i++) len += Math.hypot(p.tail[i + 1].x - p.tail[i].x, p.tail[i + 1].y - p.tail[i].y)
    near(len, TAIL_SEGS * TAIL_SEG, 1e-6)
  })
})

describe('frames', () => {
  it('toLocal undoes toWorld at any facing', () => {
    for (const facing of [0, 1.1, -2.4, Math.PI]) {
      const e = body({ facing })
      const w = toWorld(37, -81, e), l = toLocal(w.x, w.y, e)
      near(l.x, 37, 1e-9); near(l.y, -81, 1e-9)
    }
  })

  it('facing 0 puts the head toward +x, facing PI/2 toward +y', () => {
    const a = headWorld(body({ lunge: 1, facing: 0 }))
    assert.ok(a.head.x > 20 * T + 4 * T); near(a.head.y, 20 * T, 0.01); near(a.ang, 0, 1e-9)
    const b = headWorld(body({ lunge: 1, facing: Math.PI / 2 }))
    assert.ok(b.head.y > 20 * T + 4 * T); near(b.head.x, 20 * T, 0.01)
  })

  it('the mouth is ahead of the head along the way the head looks', () => {
    const e = body({ lunge: 1, facing: 0.7, headAim: -0.5 })
    const { head, mouth, ang } = headWorld(e)
    near(Math.atan2(mouth.y - head.y, mouth.x - head.x), ang, 1e-9)
    near(Math.hypot(mouth.x - head.x, mouth.y - head.y), SNOUT, 1e-9)
    near(ang, 0.2, 1e-9, 'facing + headAim:')
  })
})

describe('wingFlap', () => {
  it('a folded wing lies further back than a resting one, a raised one further forward (a bigger flap is further forward)', () => {
    assert.ok(wingFlap(body({ wing: -1 })) < wingFlap(body({ wing: 0 })))
    assert.ok(wingFlap(body({ wing: 1 })) > wingFlap(body({ wing: 0 })))
  })
})

describe('feet', () => {
  it('start at rest under the body', () => {
    const e = body()
    assert.equal(stepFeet(e, 1 / 60), 0)
    const homes = footHomes(e)
    e.feet.forEach((f, i) => { near(f.x, homes[i].x, 1e-9); near(f.y, homes[i].y, 1e-9) })
  })

  it('stay planted in the world while the body moves a little over them', () => {
    const e = body(); stepFeet(e, 1 / 60)
    const before = e.feet.map(f => ({ ...f }))
    e.px += STEP_TRIGGER * 0.5
    assert.equal(stepFeet(e, 1 / 60), 0)
    e.feet.forEach((f, i) => { assert.equal(f.x, before[i].x); assert.equal(f.y, before[i].y) })
    // …so in the body's own frame they have slid back
    assert.ok(footPose(e)[0].y > footPose(body())[0].y)
  })

  it('step to catch up when the body has gone on, one diagonal pair at a time', () => {
    const e = body(); stepFeet(e, 1 / 60)
    let landed = 0, maxUp = 0
    for (let i = 0; i < 240; i++) {
      e.px += 60 / 60                       // a walk of 60 px/s
      landed += stepFeet(e, 1 / 60)
      const up = e.feet.map((f, j) => f.k !== undefined ? j : -1).filter(j => j >= 0)
      maxUp = Math.max(maxUp, up.length)
      // front-left (0) flies with back-right (3), front-right (1) with back-left (2)
      assert.ok(!(up.includes(0) && up.includes(1)), 'both front feet in the air')
      assert.ok(!(up.includes(2) && up.includes(3)), 'both back feet in the air')
    }
    assert.ok(landed >= 8, `feet should land again and again over 4 s of walking, landed ${landed}`)
    assert.ok(maxUp >= 1 && maxUp <= 2)
    // and none is ever left far behind
    const homes = footHomes(e)
    e.feet.forEach((f, i) => assert.ok(Math.hypot(f.x - homes[i].x, f.y - homes[i].y) < 1.6 * STEP_TRIGGER))
  })

  it('step when the body only turns', () => {
    const e = body(); stepFeet(e, 1 / 60)
    let landed = 0
    for (let i = 0; i < 120; i++) { e.facing += 1 / 60; landed += stepFeet(e, 1 / 60) }
    assert.ok(landed >= 4, `a turn of 2 rad should take steps, landed ${landed}`)
  })

  it('tuck to rest at once when it flies', () => {
    const e = body(); stepFeet(e, 1 / 60)
    e.px += 5 * T
    stepFeet(e, 1 / 60, true)
    const homes = footHomes(e)
    e.feet.forEach((f, i) => { near(f.x, homes[i].x, 1e-9); assert.equal(f.k, undefined) })
  })
})
