// Whoever wades (systems/wade.js), drawn: sunk a dot and cut off at the water, two short lines of foam where the
// legs go in, rings that spread and drops that fall back. All of it in whole dots of the art.
import { groundCam } from './frame-budget.js'
import { wadeOf, stirs, RING } from '../systems/wade.js'
import { COLOURS } from '../data/strand-beds.js'

const T = 16                          // dots a tile
const DEEP = 1                        // dots somebody sinks
const LINE = 14                       // dots from the top of somebody's own tile to the water
const [FOAM, PALE] = COLOURS.foam

// `draw()` somebody whose tile has its corner at (x, y) on the screen, standing in what they stand in. `wide`: how many tiles the picture reaches to a side at most.
export function drawWading(ctx, e, x, y, S, draw, { wide = 3 } = {}) {
  const deep = Math.round(wadeOf(e) * DEEP)
  if (!deep || !stirs(e)) return draw()
  const p = S / T, line = y + LINE * p
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - wide * S, line - 6 * S, (2 * wide + 1) * S, 6 * S)
  ctx.clip()
  ctx.translate(0, deep * p)
  const out = draw()
  ctx.restore()
  ctx.fillStyle = FOAM
  ctx.fillRect(x + 2 * p, line, 4 * p, p); ctx.fillRect(x + 11 * p, line, 4 * p, p)
  ctx.fillStyle = PALE
  ctx.fillRect(x + 4 * p, line + p, 9 * p, p)
  return out
}

const OVAL = Array.from({ length: 32 }, (_, i) => [Math.cos(i / 16 * Math.PI), Math.sin(i / 16 * Math.PI)])
// under the people: the rings; over them: the drops; both only where he sees (`map`: the land's cells)
const seen = (map, { px, py }, S) => !!map[Math.floor(py / S)]?.[Math.floor(px / S)]?.visible
export function drawRings(ctx, { rings }, { camX, camY, w, h }, S, map) {
  if (!rings.length) return
  const p = S / T, gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  ctx.save()
  ctx.fillStyle = FOAM
  for (const r of rings) {
    if (r.px < camX - S || r.py < camY - S || r.px > camX + w + S || r.py > camY + h + S || !seen(map, r, S)) continue
    const k = r.t / RING, rx = r.wide + k * 7, ry = 2 + k * 3, X = Math.round(r.px / p), Y = Math.round(r.py / p)
    ctx.globalAlpha = 1 - k
    let last = ''
    for (const [c, s] of OVAL) { const u = X + Math.round(c * rx), v = Y + Math.round(s * ry), key = `${u},${v}`; if (key !== last) ctx.fillRect(u * p - gx, v * p - gy, p, p); last = key }
  }
  ctx.restore()
}
export function drawDrops(ctx, { drops }, { camX, camY }, S, map) {
  const p = S / T, gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  ctx.fillStyle = FOAM
  for (const d of drops) if (seen(map, d, S)) ctx.fillRect(Math.round(d.px / p) * p - gx, Math.round((d.py - d.h) / p) * p - gy, p, p)
}
