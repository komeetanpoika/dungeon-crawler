// The pocket's debug readout (typed "pocket" during a pocket run): where the
// hero stands inside and outside, how deep, and a small picture of the
// region with a dot on the matching outside tile. Draws only.
import { REGION, GATES, gateCell } from './layout.js'
import { DESERT, desertAt } from './mirage.js'

const BOX = 96, PAD = 10
// below the hearts and the stamina bar, which are drawn over the canvas's top left
const TOP = 84

export function drawPocketDebug(ctx, where, topology) {
  if (topology.kind === 'mouth' || (topology.kind === 'mirage' && !topology.square)) return drawRegionDebug(ctx, where, topology)
  if (topology.kind === 'mirage') return drawMirageDebug(ctx, where, topology)
  const rate = (() => {
    if (!where.inside) return 1
    const a = topology.outsideOf(where.ix + 1, where.iy), b = topology.outsideOf(where.ix, where.iy + 1)
    const step = Math.max(Math.hypot(a.X - where.X, a.Y - where.Y), Math.hypot(b.X - where.X, b.Y - where.Y))
    return step > 0 ? 1 / step : Infinity
  })()
  const lines = [
    where.inside ? `inside ${where.ix - topology.square.x0},${where.iy - topology.square.y0}` : `outside ${where.X},${where.Y}`,
    `region ${(where.X - REGION.x0).toFixed(1)},${(where.Y - REGION.y0).toFixed(1)}`,
    `depth ${where.depth.toFixed(2)} · ${rate.toFixed(1)} steps/tile`,
  ]
  ctx.save()
  ctx.font = '14px monospace'
  const w = Math.max(BOX, ...lines.map(l => ctx.measureText(l).width)) + PAD * 2
  const h = BOX + PAD * 3 + lines.length * 18
  ctx.fillStyle = 'rgba(20, 14, 8, 0.78)'
  ctx.translate(0, TOP)
  ctx.fillRect(PAD, PAD, w, h)
  ctx.fillStyle = '#f1e3c3'
  lines.forEach((l, i) => ctx.fillText(l, PAD * 2, PAD * 2 + 12 + i * 18))
  // the region, with its gates and the dot
  const x0 = PAD * 2, y0 = PAD * 2 + lines.length * 18 + 4, k = BOX / REGION.size
  ctx.fillStyle = '#e9cf96'
  ctx.fillRect(x0, y0, BOX, BOX)
  ctx.strokeStyle = '#8a5a36'; ctx.lineWidth = 3
  ctx.strokeRect(x0, y0, BOX, BOX)
  ctx.fillStyle = '#5d944e'
  for (const g of GATES) { const c = gateCell(g); ctx.fillRect(x0 + (c.X - REGION.x0) * k - 4, y0 + (c.Y - REGION.y0) * k - 4, 8, 8) }
  const dx = Math.max(-4, Math.min(BOX + 4, (where.X - REGION.x0) * k)), dy = Math.max(-4, Math.min(BOX + 4, (where.Y - REGION.y0) * k))
  ctx.beginPath(); ctx.arc(x0 + dx, y0 + dy, 4, 0, Math.PI * 2)
  ctx.fillStyle = '#e2462b'; ctx.fill()
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke()
  ctx.restore()
}

// The mirage's readout: which map he is on, where on it, and the desert as
// it lies on the outside map with a dot where he stands (in the deep: the
// matching spot, by the direction from the middle).
const SPAN = 56            // tiles from the desert's middle to the picture's edge
let shape = null
function desertShape() {
  if (shape) return shape
  shape = document.createElement('canvas')
  shape.width = shape.height = BOX
  const c = shape.getContext('2d'), k = BOX / (SPAN * 2)
  c.fillStyle = '#4f7d43'; c.fillRect(0, 0, BOX, BOX)
  c.fillStyle = '#e9cf96'
  for (let y = -SPAN; y < SPAN; y++) for (let x = -SPAN; x < SPAN; x++)
    if (desertAt(DESERT.cx + x, DESERT.cy + y)) c.fillRect((x + SPAN) * k, (y + SPAN) * k, k + 0.5, k + 0.5)
  return shape
}
function drawMirageDebug(ctx, where, topology) {
  const sq = topology.square
  const lines = [
    where.inside ? `the deep ${where.ix - sq.x0},${where.iy - sq.y0} of ${sq.size}` : `outside ${where.X},${where.Y}`,
    where.inside ? `${where.rim} from the rim` : `${Math.round(Math.hypot(where.X - DESERT.cx, where.Y - DESERT.cy))} from the middle`,
  ]
  ctx.save()
  ctx.font = '14px monospace'
  const w = Math.max(BOX, ...lines.map(l => ctx.measureText(l).width)) + PAD * 2
  const h = BOX + PAD * 3 + lines.length * 18
  ctx.fillStyle = 'rgba(20, 14, 8, 0.78)'
  ctx.translate(0, TOP)
  ctx.fillRect(PAD, PAD, w, h)
  ctx.fillStyle = '#f1e3c3'
  lines.forEach((l, i) => ctx.fillText(l, PAD * 2, PAD * 2 + 12 + i * 18))
  const x0 = PAD * 2, y0 = PAD * 2 + lines.length * 18 + 4, k = BOX / (SPAN * 2)
  ctx.drawImage(desertShape(), x0, y0)
  const dx = Math.max(0, Math.min(BOX, (where.X - DESERT.cx + SPAN) * k)), dy = Math.max(0, Math.min(BOX, (where.Y - DESERT.cy + SPAN) * k))
  ctx.beginPath(); ctx.arc(x0 + dx, y0 + dy, 4, 0, Math.PI * 2)
  ctx.fillStyle = '#e2462b'; ctx.fill()
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke()
  ctx.restore()
}

// The Kalevanlinna map's readout (a region's mouth, mouth.js, or the older
// field's topology, field.js; the one of the region he is in, or was last
// in): which map he is on, by the region's name, where on it, and how far in
// from the open rim. No picture.
function drawRegionDebug(ctx, where, topology) {
  const lines = where.inside
    ? [`${topology.name} ${where.ix},${where.iy} of ${topology.w}x${topology.h}`, `${where.rim} from the rim`]
    : [`outside ${where.X},${where.Y}`]
  ctx.save()
  ctx.font = '14px monospace'
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + PAD * 2
  const h = PAD * 2 + lines.length * 18
  ctx.fillStyle = 'rgba(20, 14, 8, 0.78)'
  ctx.translate(0, TOP)
  ctx.fillRect(PAD, PAD, w, h)
  ctx.fillStyle = '#f1e3c3'
  lines.forEach((l, i) => ctx.fillText(l, PAD * 2, PAD * 2 + 12 + i * 18))
  ctx.restore()
}
