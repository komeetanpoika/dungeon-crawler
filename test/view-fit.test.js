import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { watchViewSize } from '../renderer/ui/view-fit.js'

// A renderer whose canvas box the test can change, as a rotation would.
function makeRenderer(w, h) {
  const canvas = { offsetWidth: w, offsetHeight: h }
  const r = {
    canvas, viewW: w, viewH: h, fits: 0,
    fit() {
      r.fits++
      if (canvas.offsetWidth === r.viewW && canvas.offsetHeight === r.viewH) return false
      r.viewW = canvas.offsetWidth; r.viewH = canvas.offsetHeight
      return true
    },
  }
  return r
}

// Just enough window: resize listeners, and a ResizeObserver the test fires by hand.
function makeWin({ observer = true } = {}) {
  const listeners = {}
  const observers = []
  const win = {
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn) },
    resize: () => (listeners.resize ?? []).forEach(fn => fn()),
    boxChanged: () => observers.forEach(o => o.cb([{ target: o.target }])),
    observers,
  }
  if (observer) {
    win.ResizeObserver = class {
      constructor(cb) { this.cb = cb; observers.push(this) }
      observe(target) { this.target = target }
    }
  }
  return win
}

describe('watchViewSize', () => {
  it('refits and repaints when the window is resized', () => {
    const r = makeRenderer(412, 915), win = makeWin()
    let painted = 0
    watchViewSize(r, () => painted++, win)
    r.canvas.offsetWidth = 915; r.canvas.offsetHeight = 412
    win.resize()
    assert.deepEqual([r.viewW, r.viewH], [915, 412])
    assert.equal(painted, 1)
  })

  // The case a window `resize` listener alone misses: the box changes with no
  // resize event behind it, or the event came before the layout settled.
  it("follows the canvas's own box, with no window resize at all", () => {
    const r = makeRenderer(412, 915), win = makeWin()
    let painted = 0
    watchViewSize(r, () => painted++, win)
    assert.equal(win.observers.length, 1)
    assert.equal(win.observers[0].target, r.canvas)
    r.canvas.offsetWidth = 915; r.canvas.offsetHeight = 412
    win.boxChanged()
    assert.deepEqual([r.viewW, r.viewH], [915, 412])
    assert.equal(painted, 1)
  })

  it('does not repaint when nothing changed: both signals for one rotation paint once', () => {
    const r = makeRenderer(412, 915), win = makeWin()
    let painted = 0
    watchViewSize(r, () => painted++, win)
    win.boxChanged()                 // the observer's first report, on observe()
    assert.equal(painted, 0)
    r.canvas.offsetWidth = 915; r.canvas.offsetHeight = 412
    win.resize()
    win.boxChanged()
    assert.equal(painted, 1)
  })

  it('still follows window resizes where there is no ResizeObserver', () => {
    const r = makeRenderer(412, 915), win = makeWin({ observer: false })
    let painted = 0
    assert.doesNotThrow(() => watchViewSize(r, () => painted++, win))
    r.canvas.offsetWidth = 915; r.canvas.offsetHeight = 412
    win.resize()
    assert.equal(painted, 1)
  })
})
