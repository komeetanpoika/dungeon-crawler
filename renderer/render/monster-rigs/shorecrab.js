// The shore crab of the Kalevanlinna map's strand: two pictures side by side in renderer/assets/monsters/rantarapu.png,
// each 16 dots wide and 18 high, their feet on the last row. The first is the tile pack's own crab (`tile_0110`), the
// second the same one with both claws up. Upright, and never turned: a crab looks the same from both sides.
//
//   pose.sink     1 buried: a few bubbles rise from the sand and burst, and nothing else shows; under 1 it comes up,
//                 its top first, sand flying at its foot
//   pose.claws    above 0 the claws are up and shiver; 1 they have closed on somebody
//   pose.at       where they reach, in px from its middle: it leans there as they close
//   pose.stuck    1: they missed, and it tugs at them in the sand
//
// Without a DOM Image (Node tests), or before the picture has loaded, a plain red shell stands in for it.
import { TILE_ART_PX, drawSheetCell } from './pixel.js'

export const RIG_ID = 'shorecrab'

export const PARAM_SCHEMA = [
  { key: 'scale',  label: 'Size',    group: 'body',   type: 'range', min: 0.6, max: 2, step: 0.05, default: 1 },
  { key: 'sway',   label: 'Sidle',   group: 'motion', type: 'range', min: 0, max: 3, step: 1, default: 1, hint: 'dots to either side as it walks' },
  { key: 'bubble', label: 'Bubbles', group: 'sand',   type: 'range', min: 2, max: 6, step: 1, default: 3 },
]

const R = Math.round, clamp01 = v => Math.max(0, Math.min(1, v ?? 0))
const CELL = 16, TALL = 18, LOW = 16   // a picture's width; its height with the claws up, and without
const FOOT = 8                         // dots from its middle down to its foot
const WHITE = '#f8f8f8', INK = '#3f2631', SHELL = '#e84537', FOAM = '#dff1f2', WATER = '#8fb9c4', SAND = '#b79a6c'
const DEATH_TIME = 0.5, LEAN = 6
const SHEET_URL = new URL('../../assets/monsters/rantarapu.png', import.meta.url).href
// where bubbles come up, in dots from its middle, and when in their round of so many seconds
const SPOTS = [[-4, 3, 0], [1, 1, 0.45], [4, 4, 0.8], [-1, 5, 0.2], [-4, 0, 0.62], [3, 0, 0.33]], ROUND = 2.2

let sheet = null
function sheetImage() {
  if (sheet === null && typeof Image !== 'undefined') { sheet = new Image(); sheet.src = SHEET_URL }
  return sheet && sheet.complete && sheet.naturalWidth > 0 ? sheet : null
}
// Test seam: swap in any drawable with naturalWidth > 0 / complete = true.
export function _setSheetImage(img) { sheet = img }

export const hitHalf = p => R(11 * p.scale)
export const hitShape = p => ({ r: R(13 * p.scale) })

export function drawMonster(ctx, p, pose, S) {
  const k = S / TILE_ART_PX * p.scale, t = pose.t ?? 0, sink = clamp01(pose.sink), claws = clamp01(pose.claws), stuck = pose.stuck > 0
  const dead = pose.state === 'death', dot = (colour, x, y, w = 1, h = 1) => { ctx.fillStyle = colour; ctx.fillRect(R(x * k), R(y * k), Math.max(1, R(w * k)), Math.max(1, R(h * k))) }
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (dead) ctx.globalAlpha *= 1 - clamp01((pose.stateT ?? 0) / DEATH_TIME)

  if (sink >= 1) {
    bubbles(dot, p.bubble, t + (pose.seed ?? 0) * 0.37)
    ctx.restore()
    return
  }

  // how far it leans to where its claws reach, how it sidles, and how it shakes with its claws up or caught in the sand
  const at = pose.at ?? { x: 0, y: 0 }, far = Math.hypot(at.x, at.y) || 1, lean = claws >= 1 || stuck ? Math.min(LEAN, far * TILE_ART_PX / S) : 0
  const step = pose.state === 'walk' ? (Math.floor(t * 8) % 2 ? 1 : -1) * p.sway : 0
  const shake = (claws > 0 && claws < 1) || stuck || sink > 0 ? (Math.floor(t * 18) % 2 ? 0.5 : -0.5) : 0
  const x = at.x / far * lean + step + shake, foot = FOOT + at.y / far * lean + (stuck ? 1 : 0)
  // (coming up out of the sand: as many of its rows as are out, on the line where it stands)
  const up = claws > 0, all = up ? TALL : LOW, rows = Math.max(1, R(all * (1 - sink)))
  const dx = R((x - CELL / 2) * k), dw = R(CELL * k), dh = R(rows * k), dy = R(foot * k) - dh
  const img = sheetImage()
  if (img) drawSheetCell(ctx, img, up ? CELL : 0, TALL - all, CELL, rows, dx, dy, dw, dh, pose.state === 'hit' ? { color: WHITE, alpha: 1 } : null)
  else {
    ctx.fillStyle = INK; ctx.fillRect(dx, dy, dw, dh)
    ctx.fillStyle = pose.state === 'hit' ? WHITE : SHELL; ctx.fillRect(dx + R(k), dy + R(k), Math.max(1, dw - R(2 * k)), Math.max(1, dh - R(2 * k)))
  }
  if (sink > 0 || stuck) thrown(dot, x, foot, t)
  ctx.restore()
}

// Each swells, stands, and bursts into a few drops, one after the other: seldom all at once, never none for long.
function bubbles(dot, n, t) {
  for (const [x, low, off] of SPOTS.slice(0, n)) {
    const q = (t / ROUND + off) % 1, y = low - Math.floor(q * 4)
    if (q < 0.25) dot(FOAM, x, y)
    else if (q < 0.7) {
      dot(INK, x - 1, y - 1, 3, 3)
      dot(FOAM, x, y - 1, 1, 3); dot(FOAM, x - 1, y, 3, 1)
      dot(WATER, x, y + 1)
    } else if (q < 0.8) for (const [a, b] of [[-1, -2], [2, -1], [-2, 1], [1, 2]]) dot(FOAM, x + a, y + b)
  }
}

// Grains that fly up at its foot.
function thrown(dot, x, foot, t) {
  for (let i = 0; i < 6; i++) {
    const q = (t * 2.4 + i / 6) % 1, side = i % 2 ? 1 : -1
    dot(SAND, x + side * (4 + 5 * q), foot - 1 - 14 * q * (1 - q))
  }
}
