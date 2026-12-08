// Pixel-art dragon boss. Every part is a sprite from
// assets/tiles/dragon_boss_parts.png, composited into a single low-resolution
// buffer and blitted up with nearest-neighbour — so all rotated parts share one
// pixel grid instead of aliasing independently.
//
// Where the parts go is the skeleton of systems/dragon-rig.js, the same one
// the vector renderer (render/dragonboss.js), the hit shapes and the attacks
// read; dragonPartPlacements() only turns its joints into sprite placements.
// Positions are art pixels local to the boss centre, -y forward (head), +y
// back (tail). Facing is NOT applied here: the finished buffer is rotated as a
// unit, which is what keeps the grid coherent.
//
// The fire, the floor warnings and the soft-spot tells are not sprites: they
// are drawn by render/dragon-fx.js straight onto the game canvas, as squares on
// the art-pixel grid (the fire is longer than the buffer could hold).
import { PARTS, SHEET_SPRITE, ART_PX } from '../data/dragon-parts.js'
import { rigPose, footPose, FOOT_HOMES, WING_PIVOTS, TILE } from '../systems/dragon-rig.js'
import { drawGroundFx, drawLocalWarnings, drawBreath, drawOverlays, LIFT_TILES, LIFT_SCALE } from './dragon-fx.js'

// Buffer side in art px. The rig's reach is fixed in SCREEN px (every position
// below is a multiple of S), and put() divides by A = ART_PX * S / 32 — so an
// art-px coordinate scales INVERSELY with ART_PX. Halving ART_PX doubles every
// coordinate, and a buffer sized for one value would silently clip at another.
// Hence: budget the reach in screen px and convert, so BUF tracks ART_PX.
//
// The budget is measured, not guessed: test/dragon-parts.test.js sweeps every
// pose the fight can strike (the lunging neck of the bite, the tail through
// its whole lash, the wings from folded to raised) and fails, with the
// overrun, if any opaque sprite corner passes BUF / 2. The far ends are the
// tail tip at full lash and the head at full lunge, both inside 320 screen px
// (640 across).
//
// Halved-then-doubled rather than dividing 640 straight through, so BUF comes
// out a whole EVEN number (BUF / 2 a whole art pixel) for any ART_PX, not just
// the divisors of 640. At ART_PX = 4 that is exactly 160.
const HALF_REACH_PX = 320             // screen px the rig may reach from centre
export const BUF = 2 * Math.ceil(HALF_REACH_PX / ART_PX)

export function dragonPartPlacements(e, S) {
  const A = ART_PX * S / 32             // screen px per art px at this tile size
  const k = S / TILE                    // the skeleton is in px at the 32 px tile
  const t = e.breathTime ?? 0
  const pose = rigPose(e)
  const out = []
  // Positions arrive in screen px and land on whole art px — the snap is what
  // stops parts jittering off the grid between frames.
  const put = (part, x, y, ang, flipX = false) =>
    out.push({ part, x: Math.round(x / A), y: Math.round(y / A), ang, flipX })

  // Feet — bottom layer, each where it is planted, claws fanning the way they
  // do at rest (outward from the body centre). The sheet's foot was baked with
  // both its translate and its rotate(wig) cancelled, so the placement owns the
  // full outward + wig angle.
  footPose(e).forEach((f, i) => {
    const home = FOOT_HOMES[i]
    const wig = Math.sin((t + (i > 1 ? 1 : 0)) * 2.0 + home.x * k) * 0.05
    put('foot', f.x * k, f.y * k, Math.atan2(home.y, home.x) + wig)
  })

  // Tail — 7 segments; plates 0..4 are their own sprites, segments 5 and 6 are
  // covered by the single fused tip. Ascending, so plate 0 is the bottom layer
  // and the tip lies over it — the order the vector renderer's plates() draws in.
  const tail = pose.tail
  for (let i = 0; i < 5; i++) {
    const a = tail[i], b = tail[i + 1]
    put(`tail${i}`, (a.x + b.x) / 2 * k, (a.y + b.y) / 2 * k, b.ang - Math.PI / 2)
  }
  put('tail_tip', (tail[5].x + tail[7].x) / 2 * k, (tail[5].y + tail[7].y) / 2 * k,
      tail[7].ang - Math.PI / 2)

  // Neck — 5 segments, drawn below the body so the body overlaps its base.
  const neck = pose.neck
  for (let i = 0; i < 5; i++) {
    const a = neck[i], b = neck[i + 1]
    put(`neck${i}`, (a.x + b.x) / 2 * k, (a.y + b.y) / 2 * k, b.ang - Math.PI / 2)
  }

  // Body — rigid. The vector version breathes by scaling ±2%, which would
  // destroy the pixel grid; here it bobs by a whole art pixel instead.
  const bob = Math.sin(t * 1.4) > 0 ? A : 0
  put('body', 0, bob, 0)

  // The head, on top of the body.
  put('head', pose.head.x * k, pose.head.y * k, pose.headAng + Math.PI / 2)

  // Wings last — the top layer. The sheet holds the right wing (baked with
  // wing()'s own rotate(-flap) cancelled); the left is the same sprite mirrored.
  // The vector does scale(-1,1) then rotate(-flap); mirroring after the rotation
  // instead needs the sign flipped, since M·R(-f) === R(f)·M for M = scale(-1,1).
  put('wing', WING_PIVOTS[0].x * k, WING_PIVOTS[0].y * k, pose.flap, true)
  put('wing', WING_PIVOTS[1].x * k, WING_PIVOTS[1].y * k, -pose.flap, false)

  return out
}

let sharedBuffer = null
function getBuffer() {
  if (!sharedBuffer) {
    sharedBuffer = document.createElement('canvas')
    sharedBuffer.width = BUF
    sharedBuffer.height = BUF
  }
  return sharedBuffer
}

export function drawDragonBossPixel(ctx, e, camX, camY, S, sprites, buffer) {
  const sheet = sprites?.[SHEET_SPRITE]
  if (!sheet) return                    // sheet missing: draw nothing, never throw
  const A = ART_PX * S / 32
  const buf = buffer ?? getBuffer()
  const half = BUF / 2
  const bctx = buf.getContext('2d')
  bctx.clearRect(0, 0, BUF, BUF)
  bctx.imageSmoothingEnabled = false

  for (const p of dragonPartPlacements(e, S)) {
    const f = PARTS[p.part]
    if (!f) continue
    bctx.save()
    bctx.translate(half + p.x, half + p.y)
    bctx.rotate(p.ang)
    if (p.flipX) bctx.scale(-1, 1)
    bctx.drawImage(sheet, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h)
    bctx.restore()
  }

  const ox = Math.round((e.px ?? (e.x * S + S / 2)) - camX)
  const oy = Math.round((e.py ?? (e.y * S + S / 2)) - camY)
  const pose = rigPose(e)
  const lift = e.lift ?? 0
  const turn = (e.facing ?? 0) + Math.PI / 2

  // on the floor first: the warnings, and the shadow of a dragon in the air
  ctx.save()
  ctx.translate(ox, oy)
  drawGroundFx(ctx, e, S)
  ctx.rotate(turn)
  drawLocalWarnings(ctx, e, pose, S)
  ctx.restore()

  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.translate(ox, oy - lift * LIFT_TILES * S)
  ctx.rotate(turn)
  if (lift > 0) ctx.scale(1 + lift * LIFT_SCALE, 1 + lift * LIFT_SCALE)
  ctx.drawImage(buf, -half * A, -half * A, BUF * A, BUF * A)
  // the fire and the tells go over the sprite, in blocks of one art pixel
  drawBreath(ctx, e, pose, S, A)
  drawOverlays(ctx, e, pose, S, A)
  ctx.restore()
  // No manual smoothing reset here on purpose. imageSmoothingEnabled is part of
  // the canvas drawing state, so the restore() above already puts it back; and
  // this game's canvas-wide default is false (canvas.js sets it in the Renderer
  // constructor and again in resize(), because the whole tileset is
  // nearest-neighbour). Forcing it true after the restore would blur every
  // sprite drawn after the boss, for every frame until the next resize().
}

// ART_PX belongs to renderer/data/dragon-parts.js — re-exporting it here would
// give callers a second place to import the same constant from. BUF is exported
// only so test/dragon-parts.test.js can assert the rig still fits inside it:
// clipping is this design's one silent failure mode, and the headroom is small
// enough that an automated guard is worth more than keeping the surface tidy.
// It is not a knob — nothing outside that test should read it.
