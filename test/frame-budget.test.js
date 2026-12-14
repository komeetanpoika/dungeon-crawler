import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { backingRatio, MAX_BACKING_RATIO, ratioCapOf, makePacer } from '../renderer/render/frame-budget.js'

describe('backingRatio', () => {
  it('keeps a ratio at or under the cap', () => {
    assert.equal(backingRatio(1), 1)
    assert.equal(backingRatio(1.25), 1.25)
    assert.equal(backingRatio(MAX_BACKING_RATIO), MAX_BACKING_RATIO)
  })

  it('caps a phone screen ratio', () => {
    assert.equal(backingRatio(2.625), MAX_BACKING_RATIO)
    assert.equal(backingRatio(3.5), MAX_BACKING_RATIO)
  })

  it('takes a cap of its own', () => {
    assert.equal(backingRatio(2.625, 2), 2)
    assert.equal(backingRatio(2.625, 1), 1)
  })

  it('leaves a zoomed-out page under 1 alone, and reads a missing ratio as 1', () => {
    assert.equal(backingRatio(0.8), 0.8)
    assert.equal(backingRatio(undefined), 1)
    assert.equal(backingRatio(0), 1)
  })
})

describe('ratioCapOf', () => {
  it('reads ?dpr= as the cap, within 0.5 to 4', () => {
    assert.equal(ratioCapOf('?dpr=1'), 1)
    assert.equal(ratioCapOf('?dpr=2.625'), 2.625)
    assert.equal(ratioCapOf('?x=1&dpr=2'), 2)
  })

  it('falls back to the default cap when it is absent or nonsense', () => {
    assert.equal(ratioCapOf(''), MAX_BACKING_RATIO)
    assert.equal(ratioCapOf('?dpr=abc'), MAX_BACKING_RATIO)
    assert.equal(ratioCapOf('?dpr=0'), MAX_BACKING_RATIO)
    assert.equal(ratioCapOf('?dpr=9'), MAX_BACKING_RATIO)
  })
})

// A pacer is told of every animation frame and says whether to draw it. A
// drawn frame of workMs holds the next frame back to the vsync after it ends.
// (each pacer's clock carries on from one run to the next)
const clocks = new WeakMap()
function run(pacer, intervalMs, n, workMs = 0) {
  let t = clocks.get(pacer) ?? 0, drawn = 0
  for (let i = 0; i < n; i++) {
    if (pacer.due(t)) { drawn++; t += Math.max(1, Math.ceil(workMs / intervalMs)) * intervalMs } else t += intervalMs
  }
  clocks.set(pacer, t)
  return drawn
}

describe('makePacer', () => {
  it('draws every frame on a 60 Hz screen', () => {
    assert.equal(run(makePacer(), 1000 / 60, 300), 300)
  })

  it('draws every frame on 75, 90 and 100 Hz screens', () => {
    for (const hz of [75, 90, 100]) assert.equal(run(makePacer(), 1000 / hz, 300), 300, `${hz} Hz`)
  })

  it('draws every second frame on a 120 Hz screen, once it has measured it', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60)   // measuring
    assert.equal(run(p, 1000 / 120, 240), 120)
  })

  it('draws every second frame at 144 Hz and every fourth at 240 Hz', () => {
    const p144 = makePacer(); run(p144, 1000 / 144, 60)
    assert.equal(run(p144, 1000 / 144, 240), 120)
    const p240 = makePacer(); run(p240, 1000 / 240, 60)
    assert.equal(run(p240, 1000 / 240, 240), 60)
  })

  // a drawn frame of 12 ms on a 120 Hz screen takes two vsyncs: the device
  // already runs at 60, and skipping the frame after it would make that 40
  it('draws every frame when a drawn frame takes two vsyncs of a 120 Hz screen', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60)   // measured at 120 first
    // (but for the one frame where the work changed)
    assert.ok(run(p, 1000 / 120, 240, 12) >= 239)
  })

  it('goes back to every second frame when the work is light again', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60, 12)
    run(p, 1000 / 120, 60)
    assert.equal(run(p, 1000 / 120, 240), 120)
  })

  it('draws every frame when the device cannot keep up with a fast screen', () => {
    const p = makePacer()
    // a 120 Hz screen whose every frame takes three vsyncs to draw: 40 frames a second
    assert.equal(run(p, 1000 / 120, 200, 20), 200)
  })

  it('draws the first frame after a long pause at once', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60)
    let t = 10_000
    assert.equal(p.due(t), true)
  })
})
