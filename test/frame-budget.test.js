import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { backingRatio, MAX_BACKING_RATIO, PHONE_BACKING_RATIO, ratioCapOf, makePacer, groundCam } from '../renderer/render/frame-budget.js'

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

  it('draws a phone at one device pixel a CSS px unless ?dpr= says otherwise', () => {
    assert.equal(PHONE_BACKING_RATIO, 1)
    assert.equal(ratioCapOf('', true), 1)
    assert.equal(ratioCapOf('?dpr=abc', true), 1)
    assert.equal(ratioCapOf('?dpr=1.5', true), 1.5)
    assert.equal(ratioCapOf('', false), MAX_BACKING_RATIO)
    assert.equal(backingRatio(2.625, ratioCapOf('', true)), 1)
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
  // drawn frames a second over five seconds of a screen at hz
  const fpsAt = (hz, workMs = 0) => run(makePacer(), 1000 / hz, Math.round(hz * 5), workMs) / 5

  it('draws about 60 frames a second, whatever the screen', () => {
    for (const hz of [60, 75, 90, 100, 120, 144, 165, 240]) {
      const fps = fpsAt(hz)
      assert.ok(fps <= 62 && fps >= 59, `${hz} Hz drew ${fps} a second`)
    }
  })

  it('draws every frame of a 60 Hz screen, one a touch fast or slow too', () => {
    for (const hz of [59.9, 60, 60.02, 60.5]) {
      // (a minute of it: a slow drift shows late)
      const n = Math.round(hz * 60)
      assert.equal(run(makePacer(), 1000 / hz, n), n, `${hz} Hz`)
    }
  })

  it('draws every second frame of a 120 Hz screen, evenly', () => {
    const p = makePacer()
    let t = 0, pattern = ''
    for (let i = 0; i < 40; i++) { pattern += p.due(t) ? 'D' : '.'; t += 1000 / 120 }
    assert.match(pattern.slice(2), /^(D\.)+$|^(\.D)+$/)
  })

  it('draws every frame of a device slower than 60', () => {
    // a 120 Hz screen whose frames take three vsyncs to draw: 40 a second
    assert.equal(run(makePacer(), 1000 / 120, 200, 20), 200)
  })

  // a drawn frame of 12 ms on a 120 Hz screen takes two vsyncs: the device
  // already runs at 60, and skipping the frame after it would make that 40
  it('draws every frame when a drawn frame takes two vsyncs of a 120 Hz screen', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60)
    assert.ok(run(p, 1000 / 120, 240, 12) >= 239)
  })

  it('draws the first frame after a pause at once, and does not hurry to make up for it', () => {
    const p = makePacer()
    run(p, 1000 / 120, 60)
    assert.equal(p.due(10_000), true)
    let t = 10_000, drawn = 0
    for (let i = 0; i < 120; i++) { t += 1000 / 120; if (p.due(t)) drawn++ }
    assert.ok(drawn <= 61, `drawn ${drawn} in the second after`)
  })
})

// The ground's offset: the camera moves freely, and what lies on the cell
// grid (the chunks, the walked-under tops, the fog's runs, the tree covers) is
// placed at cell * S - groundCam, on a whole device pixel. At 1.5 device px a
// CSS px a chunk at an odd CSS px started half-way into a device pixel, and a
// GPU canvas (every phone) blended its edge with the black under it: a dark
// seam every 16 cells. (Rev 00119 stepped the camera by 2 CSS px instead,
// which the user saw as camera jitter.)
describe('groundCam', () => {
  const ctxAt = k => ({ getTransform: () => ({ a: k }) })

  it('puts every cell-aligned position on a whole device pixel at any camera', () => {
    for (const k of [1, 1.5, 2, 2.625]) {
      for (let cam = 3400; cam < 3440; cam += 0.1) {
        const g = groundCam(ctxAt(k), cam)
        for (const cell of [100, 101, 107, 112]) {
          const dev = (cell * 32 - g) * k
          assert.ok(Math.abs(dev - Math.round(dev)) < 1e-6, `k ${k}, cell ${cell}, camera ${cam}: ${dev}`)
        }
      }
    }
  })

  it('follows the camera to within half a device pixel', () => {
    for (let cam = 0; cam < 20; cam += 0.07) assert.ok(Math.abs(groundCam(ctxAt(1.5), cam) - cam) <= 1 / 3 + 1e-9)
  })

  it('at one device px a CSS px is the rounding the layers always used', () => {
    for (const cam of [3430.5, 3430.4, -12.5, 0, 7.5]) {
      for (const x of [0, 32, 512, 4096]) assert.equal(x - groundCam(ctxAt(1), cam), Math.round(x - cam))
    }
    // (a test's stand-in context with no transform counts as 1)
    assert.equal(groundCam({}, 3430.5), -Math.round(-3430.5))
  })
})
