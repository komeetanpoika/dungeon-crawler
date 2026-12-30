// The birch-bark map held up (render/bark.js): a pause overlay with the bark as large as it goes in whole dots, and
// one line under it. The map key and Escape put it down, in game.js; so does a tap or a click.
import { putBark } from '../render/bark.js'
import { N } from '../render/bark-art.js'

const BEAT = 200   // ms
let open = null

const el = () => document.getElementById('bark-overlay')
// (room for the line under it)
export const sideOf = (w, h) => Math.max(1, Math.floor(Math.min(w - 24, h - 72) / N)) * N

// `look(t)`: the bark `t` seconds on, { cells, line } (render/bark.js barkNow).
export function showBark(look, { onClose, still = false }) {
  hideBark()
  const root = el()
  root.innerHTML = '<canvas></canvas><p></p>'
  root.style.display = 'flex'
  const canvas = root.querySelector('canvas'), line = root.querySelector('p')
  const size = () => { canvas.style.width = canvas.style.height = `${sideOf(innerWidth, innerHeight)}px` }
  const draw = () => { const now = look(still ? 0 : performance.now() / 1000); putBark(canvas, now.cells); line.textContent = now.line }
  open = { size, timer: still ? null : setInterval(draw, BEAT) }
  window.addEventListener('resize', size)
  root.onpointerdown = () => onClose()   // (not a click: the tap on the map button that lifts it ends in one, on it)
  size()
  draw()
}

export function hideBark() {
  if (!open) return
  clearInterval(open.timer)
  window.removeEventListener('resize', open.size)
  open = null
  const root = el()
  root.onpointerdown = null
  root.style.display = 'none'
  root.innerHTML = ''
}
