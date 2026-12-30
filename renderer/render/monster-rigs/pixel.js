// Shared 16-bit pixel toolkit for monster rigs. Rigs draw axis-aligned art
// into a low-resolution stage (TILE_ART_PX art px per map tile) and the
// finished stage is blitted rotated as one unit with nearest-neighbour —
// the same grid-coherence trick as render/dragonboss-pixel.js. Facing snaps
// to 8 directions (45° steps); animation is frame-stepped via frameOf.
// Pure module: no game imports. Node (tests) has no canvas, so withPixelStage
// falls back to drawing straight onto the target ctx under the same
// transform — op streams stay testable, browsers get the crisp buffer path.
export const TILE_ART_PX = 16

const STEP = Math.PI / 4

export function snapFacing(angle) {
  const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  return (Math.round(a / STEP) % 8) * STEP
}

// One base colour -> a chunky 3-tone ramp (outline / base / light), every
// channel quantized to 8-step levels for the 16-bit look.
const q8 = v => Math.min(248, Math.max(0, Math.round(v / 8) * 8))
const hex = (r, g, b) => '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')

export function palette(baseHex) {
  const n = parseInt(baseHex.slice(1), 16)
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255
  return {
    outline: hex(q8(r * 0.45), q8(g * 0.45), q8(b * 0.45)),
    base: hex(q8(r), q8(g), q8(b)),
    light: hex(q8(r + 64), q8(g + 64), q8(b + 64)),
  }
}

export function frameOf(t, fps, frames) {
  return Math.floor(t * fps) % frames
}

// Reused stages keyed by size — cleared each use, shared by every monster of
// the same footprint (draws are synchronous, so no aliasing between them).
const stages = new Map()
function stageBuffer(w, h) {
  if (typeof OffscreenCanvas === 'undefined') return null
  const key = w + 'x' + h
  let buf = stages.get(key)
  if (!buf) { buf = new OffscreenCanvas(w, h); stages.set(key, buf) }
  return buf
}

// drawFn receives a ctx whose units are art px with the origin at the stage
// centre (-y forward, matching the rig convention). The stage is then blitted
// onto `ctx` rotated by the snapped facing and scaled S / TILE_ART_PX.
export function withPixelStage(ctx, artW, artH, angle, S, drawFn) {
  const k = S / TILE_ART_PX
  const snapped = snapFacing(angle)
  const buf = stageBuffer(artW, artH)
  if (buf) {
    const bctx = buf.getContext('2d')
    bctx.clearRect(0, 0, artW, artH)
    bctx.save()
    bctx.translate(artW / 2, artH / 2)
    drawFn(bctx)
    bctx.restore()
    ctx.save()
    ctx.rotate(snapped)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(buf, -artW / 2 * k, -artH / 2 * k, artW * k, artH * k)
    ctx.restore()
  } else {
    ctx.save()
    ctx.rotate(snapped)
    ctx.scale(k, k)
    drawFn(ctx)
    ctx.restore()
  }
}

// A rig of many small rects that is calm is one of a few pictures, frame after frame: `rig.calm(p, pose)` names the one
// of this moment, { key, flip (-1 mirrored), size (of an art px, beside the tile's own) }, or null while it is about
// anything else. Such a one is drawn once at one px an art px, kept, and blitted from then on; of `type`, whose `p` does
// not change. True when it was: else nothing is drawn, and the rig has to. (The pictures lie in the page's own memory: a
// lost graphics process takes none of them.)
const BOX = 64, MID = [32, 44]   // art px: a picture, and where in it the rig's origin is
const KEPT = new Map()
function ownCanvas(w, h) { return typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(w, h) }
export function drawKept(ctx, type, rig, p, pose, S, { kept = KEPT, make = ownCanvas } = {}) {
  const calm = rig.calm?.(p, pose)
  if (!calm) return false
  const { key, flip, size } = calm, name = `${type} ${key}`, k = S / TILE_ART_PX * size
  let pic = kept.get(name)
  if (!pic) {
    pic = make(BOX, BOX)
    if (!pic) return false
    const to = pic.getContext('2d', { willReadFrequently: true })
    to.translate(...MID)
    rig.drawMonster(to, p, { ...pose, side: 1 }, TILE_ART_PX / size)
    kept.set(name, pic)
  }
  ctx.save()
  ctx.scale(flip * k, k)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(pic, 0, 0, BOX, BOX, -MID[0], -MID[1], BOX, BOX)
  ctx.restore()
  return true
}

// Sprite-sheet rigs (serpent, wraith) blit one cell of a hand-drawn sheet
// instead of drawing shapes. `tint` ({ color, alpha }) recolours the cell's
// opaque pixels through a shared offscreen buffer — the hit flash (white, 1)
// and slow burns (ember, partial) both go through it. Without OffscreenCanvas
// the cell is drawn plain. ctx is expected to already carry any flip.
const cellBufs = new Map()
function cellBuffer(w, h) {
  if (typeof OffscreenCanvas === 'undefined') return null
  const key = w + 'x' + h
  let buf = cellBufs.get(key)
  if (!buf) { buf = new OffscreenCanvas(w, h); cellBufs.set(key, buf) }
  return buf
}

export function drawSheetCell(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh, tint = null) {
  const buf = tint && tint.alpha > 0 ? cellBuffer(sw, sh) : null
  if (!buf) { ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh); return }
  const b = buf.getContext('2d')
  b.clearRect(0, 0, sw, sh)
  b.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
  b.globalCompositeOperation = 'source-atop'
  b.globalAlpha = Math.min(1, tint.alpha)
  b.fillStyle = tint.color
  b.fillRect(0, 0, sw, sh)
  b.globalAlpha = 1
  b.globalCompositeOperation = 'source-over'
  ctx.drawImage(buf, 0, 0, sw, sh, dx, dy, dw, dh)
}
