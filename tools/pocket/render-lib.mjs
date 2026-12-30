// What tools/pocket/render.mjs draws with: a map as drawPieces' blocks, and
// marks laid over a drawn PNG.
import path from 'node:path'
import { PIECE } from '../../renderer/wilds/layout.js'
import { runPixels } from '../static-overworld/px.mjs'

// a map as the PIECE x PIECE blocks drawPieces takes, empty past its edge (a
// square of a big picture that lies on a cell goes where the deco would)
export function artsOf(map, marks) {
  const H = map.length, W = map[0].length
  const rows = Math.ceil(H / PIECE), cols = Math.ceil(W / PIECE)
  const layer = (r, c, f) => Array.from({ length: PIECE }, (_, y) => Array.from({ length: PIECE }, (_, x) => {
    const cell = map[r * PIECE + y]?.[c * PIECE + x]
    return cell ? f(cell) ?? null : null
  }))
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ({
    ground: layer(r, c, k => k.skin), deco: layer(r, c, k => k.lies ?? k.deco), prop: layer(r, c, k => k.overlay),
    marks: marks.filter(m => Math.floor(m.x / PIECE) === c && Math.floor(m.y / PIECE) === r).map(m => ({ ...m, x: m.x - c * PIECE, y: m.y - r * PIECE })),
  })))
}

// A copy of a drawn map with marks laid over it at `scale` pixels a cell:
// cells filled (`fills`: [{ c, cells: [x, y, x, y, …] }]), lines through
// cells' middles, labelled points, and a legend in the top left corner.
// drawPieces marks points only; a field or a core is a set of cells.
export async function overlay(base, out, scale, { fills = [], lines = [], points = [], legend = [] }) {
  await runPixels({ base }, (images, m) => {
    const img = images.base, S = m.scale, c = document.createElement('canvas')
    c.width = img.width; c.height = img.height
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    for (const f of m.fills) { g.fillStyle = f.c; for (let i = 0; i < f.cells.length; i += 2) g.fillRect(f.cells[i] * S, f.cells[i + 1] * S, S, S) }
    for (const l of m.lines) {
      g.strokeStyle = l.c; g.lineWidth = l.width ?? 2; g.setLineDash(l.dash ?? [])
      g.beginPath(); l.pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x + 0.5) * S, (y + 0.5) * S)); g.stroke()
    }
    g.setLineDash([])
    g.font = 'bold 12px monospace'
    for (const k of m.points) {
      const cx = (k.x + 0.5) * S, cy = (k.y + 0.5) * S
      g.fillStyle = k.c; g.strokeStyle = '#000'; g.lineWidth = 1
      g.beginPath(); g.arc(cx, cy, k.r ?? 4, 0, Math.PI * 2); g.fill(); g.stroke()
      if (!k.label) continue
      // `below`: the label under the point (a post stands by its sign)
      const tw = g.measureText(k.label).width, ly = k.below ? cy + 15 : cy
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(cx + 6, ly - 7, tw + 4, 14)
      g.fillStyle = '#fff'; g.fillText(k.label, cx + 8, ly + 4)
    }
    g.font = 'bold 13px monospace'
    m.legend.forEach(([col, text], i) => {
      const y = 8 + i * 18, tw = g.measureText(text).width
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(6, y - 2, tw + 28, 18)
      g.fillStyle = col; g.fillRect(10, y + 2, 12, 10)
      g.fillStyle = '#fff'; g.fillText(text, 28, y + 11)
    })
    return { files: { [m.name]: c.toDataURL() } }
  }, { scale, fills, lines, points, legend, name: path.basename(out) }, path.dirname(out))
  return out
}
