import { SIZE, idx, wrapIndex, floodFill, hexToRgba, validSize, canWrap, defaultFoot, resizeGrid, imageDataToGrid } from './lib.js'

const MAX_UNDO = 50
const VIEW = 512   // the longer side of the drawing, in screen pixels at most

// The grid of `w` x `h` pixels as a canvas of that size.
export function gridCanvas(grid, w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const imgData = c.getContext('2d').createImageData(w, h)
  grid.forEach((hex, i) => {
    if (!hex) return
    const [r, g, b, a] = hexToRgba(hex)
    imgData.data.set([r, g, b, a], i * 4)
  })
  c.getContext('2d').putImageData(imgData, 0, 0)
  return c
}

// Draws one tile (16x16), or a scenery picture of several tiles (w, h:
// multiples of 16 up to 48x64, see lib.js) with a foot: the pixel that
// stands on the ground.
export class PixelEditor {
  constructor(canvas, { w = SIZE, h = SIZE, onChange, onPickColor } = {}) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.w = w
    this.h = h
    this.grid = new Array(w * h).fill(null)
    this.foot = defaultFoot(w, h)
    this.footMarked = false   // has the foot been set by hand, or come with a picture?
    this.undoStack = []
    this.redoStack = []
    this.tool = 'pencil'
    this.color = '#5a5a72ff'
    this.wrap = canWrap(w, h)
    this.onChange = onChange
    this.onPickColor = onPickColor
    this.drawing = false
    canvas.addEventListener('pointerdown', e => this.#down(e))
    canvas.addEventListener('pointermove', e => this.#move(e))
    window.addEventListener('pointerup', () => { this.drawing = false })
    this.#fit()
    this.render()
  }

  // Wrapping is for a single tile only, whatever the toggle says.
  get wrapping() { return this.wrap && canWrap(this.w, this.h) }
  // The foot is shown once it matters: on a picture, or while it is being set.
  get footShown() { return this.w > SIZE || this.h > SIZE || this.tool === 'foot' || this.footMarked }

  // screen pixels per art pixel: the drawing fills the same square whatever its size
  #fit() {
    const z = Math.floor(VIEW / Math.max(this.w, this.h))
    this.canvas.width = this.w * z
    this.canvas.height = this.h * z
  }

  #cellAt(e) {
    const r = this.canvas.getBoundingClientRect()
    let x = Math.floor((e.clientX - r.left) / r.width * this.w)
    let y = Math.floor((e.clientY - r.top) / r.height * this.h)
    if (this.wrapping) { x = wrapIndex(x, this.w); y = wrapIndex(y, this.h) }
    else {
      x = Math.max(0, Math.min(this.w - 1, x))
      y = Math.max(0, Math.min(this.h - 1, y))
    }
    return { x, y }
  }

  #down(e) {
    // Pointer capture keeps move events coming outside the canvas, which is
    // what makes wrap-drawing past an edge work.
    this.canvas.setPointerCapture(e.pointerId)
    const { x, y } = this.#cellAt(e)
    if (this.tool === 'picker') {
      const c = this.grid[idx(x, y, this.w)]
      if (c && this.onPickColor) this.onPickColor(c)
      return
    }
    this.#snapshot()
    if (this.tool === 'foot') {
      this.foot = [x, y]
      this.footMarked = true
      this.#changed()
      return
    }
    if (this.tool === 'fill') {
      this.grid = floodFill(this.grid, x, y, this.color, this.wrapping, this.w, this.h)
      this.#changed()
      return
    }
    this.drawing = true
    this.#paint(x, y)
  }

  #move(e) {
    if (!this.drawing) return
    const { x, y } = this.#cellAt(e)
    this.#paint(x, y)
  }

  #paint(x, y) {
    const value = this.tool === 'eraser' ? null : this.color
    if (this.grid[idx(x, y, this.w)] === value) return
    this.grid[idx(x, y, this.w)] = value
    this.#changed()
  }

  // One step of history is the whole drawing: its pixels, size and foot.
  #state() { return { grid: this.grid, w: this.w, h: this.h, foot: this.foot, footMarked: this.footMarked } }
  #restore(s) {
    this.grid = s.grid
    this.w = s.w
    this.h = s.h
    this.foot = s.foot
    this.footMarked = s.footMarked
    if (!canWrap(this.w, this.h)) this.wrap = false
    this.#fit()
    this.#changed()
  }

  #snapshot() {
    this.undoStack.push({ ...this.#state(), grid: this.grid.slice() })
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift()
    this.redoStack = []
  }

  undo() {
    if (!this.undoStack.length) return
    this.redoStack.push(this.#state())
    this.#restore(this.undoStack.pop())
  }

  redo() {
    if (!this.redoStack.length) return
    this.undoStack.push(this.#state())
    this.#restore(this.redoStack.pop())
  }

  setGrid(grid) {
    this.#snapshot()
    this.grid = grid.slice()
    this.#changed()
  }

  // Another size, the drawing kept standing where it stood (lib.js
  // resizeGrid) and the foot moved with it. A size that is not whole tiles,
  // or too large, is refused.
  setSize(w, h) {
    if (!validSize(w, h) || (w === this.w && h === this.h)) return false
    this.#snapshot()
    const fx = this.foot[0] + (w - this.w) / 2, fy = this.foot[1] + (h - this.h)
    this.grid = resizeGrid(this.grid, this.w, this.h, w, h)
    this.foot = this.footMarked && fx >= 0 && fx < w && fy >= 0 && fy < h ? [fx, fy] : defaultFoot(w, h)
    this.w = w
    this.h = h
    if (!canWrap(w, h)) this.wrap = false
    this.#fit()
    this.#changed()
    return true
  }

  // A whole drawing at once: a picture opened by name, or a tile as a base.
  load(grid, w = SIZE, h = SIZE, foot = null) {
    this.#snapshot()
    this.grid = grid.slice()
    this.w = w
    this.h = h
    this.foot = foot ? [foot[0], foot[1]] : defaultFoot(w, h)
    this.footMarked = !!foot
    if (!canWrap(w, h)) this.wrap = false
    this.#fit()
    this.#changed()
  }

  #changed() {
    this.render()
    if (this.onChange) this.onChange()
  }

  render() {
    const { ctx, canvas, w, h } = this
    const z = canvas.width / w
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = this.grid[idx(x, y, w)]
      if (!c) continue
      ctx.fillStyle = c
      ctx.fillRect(x * z, y * z, z, z)
    }
    ctx.lineWidth = 1
    for (let i = 1; i < Math.max(w, h); i++) {
      // the edge of a tile is drawn stronger: that is where a picture is cut into pieces
      ctx.strokeStyle = i % SIZE === 0 ? 'rgba(127,255,221,0.45)' : 'rgba(255,255,255,0.08)'
      if (i < w) { ctx.beginPath(); ctx.moveTo(i * z, 0); ctx.lineTo(i * z, canvas.height); ctx.stroke() }
      if (i < h) { ctx.beginPath(); ctx.moveTo(0, i * z); ctx.lineTo(canvas.width, i * z); ctx.stroke() }
    }
    if (this.footShown) this.#drawFoot(z)
  }

  // The foot: its pixel boxed, and the ground line it stands on.
  #drawFoot(z) {
    const { ctx } = this, [fx, fy] = this.foot
    ctx.strokeStyle = '#ff5ccd'
    ctx.lineWidth = 2
    ctx.strokeRect(fx * z + 1, fy * z + 1, z - 2, z - 2)
    ctx.beginPath()
    ctx.moveTo(Math.max(0, (fx - 3) * z), (fy + 1) * z - 1)
    ctx.lineTo(Math.min(this.canvas.width, (fx + 4) * z), (fy + 1) * z - 1)
    ctx.stroke()
    ctx.lineWidth = 1
  }

  // A canvas of the drawing at its own size, for saving and the previews.
  toCanvas() { return gridCanvas(this.grid, this.w, this.h) }

  // A tile's pixels as the drawing (the library's "load as base"): a tile is
  // 16x16, so the editor goes back to that size.
  loadImageData(imgData) {
    this.load(imageDataToGrid(imgData.data, SIZE * SIZE), SIZE, SIZE)
  }
}
