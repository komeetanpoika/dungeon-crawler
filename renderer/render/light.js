// The light pass: the light of the frame's lights worked out in JS for every
// pixel of the art (2 × 2 CSS px) that a light reaches, and laid on the
// finished frame where the night wash is (canvas.js render): multiplied for
// the dark, and what is brighter than daylight colour-dodged on, which
// brightens a thing by its own colour instead of laying haze over it.
//
// Each light first looks round itself (systems/light.js shadowMap): how far
// it gets in each of 720 directions before a tall cell, and before a body. A
// pixel past the wall's mark gets nothing, one just past a body's mark gets
// as little as LIGHT.bodyShade of it. A standing thing is lit a cell deep
// (its face), and only LIGHT.faceBack when the light is behind it (north).
// The sum goes into bands of LIGHT.band, dithered on the world's art pixels.
//
// Ported from the light lab's pixel lightmap (tools/light-lab/tech.js,
// makePixels and makeStamps), its dithered style only.
//
// Kept cheap: a light sits on a pixel of the art, so a pixel's direction and
// distance from it come out of two tables made once (no atan2, no sqrt in the
// loop); lights that do not touch are worked and laid on in boxes of their
// own, and the dark between the boxes is one fill.
import { LIGHT } from '../data/light.js'
import { pickLights, solidOf, bodiesOf, makeShadowMap, shadowMap, stepOf } from '../systems/light.js'

// The loops find a pixel's cell by `>> 5`: cells are 32 px, as systems/light.js has them.
const TILE_SIZE = 32
const BINS = LIGHT.bins, TAU = Math.PI * 2
const LR = LIGHT.reachArt, LN = 2 * LR + 1          // art pixels a light may reach, and the tables' side
const ADD_K = 120                                    // what is past daylight, laid on at this much of a byte per unit
const GLOW_K = 0.62                                  // a glow stamp lays this share of its colour on at its heart
const GLOW_MAX = 1.35                                // a stamp is laid on again for a strength over 1, up to this

const fall = u2 => { const k = 1 - u2; return k * Math.sqrt(k) }   // u2 = (d / r)^2 < 1: full in the middle, gone at the rim

const BIN_AT = new Uint16Array(LN * LN), DIST_AT = new Float32Array(LN * LN)
for (let ay = -LR; ay <= LR; ay++) for (let ax = -LR; ax <= LR; ax++) {
  const i = (ay + LR) * LN + ax + LR
  BIN_AT[i] = Math.floor((Math.atan2(ay, ax) + Math.PI) / TAU * BINS) % BINS
  DIST_AT[i] = 2 * Math.hypot(ax, ay)
}
const FALL_N = 256, FALL_AT = new Float32Array(FALL_N + 1)
for (let i = 0; i <= FALL_N; i++) FALL_AT[i] = fall(Math.min(1, (i / FALL_N) ** 2))

// Kept between calls so a frame allocates nothing here: the summed light
// (three floats a buffer pixel), the shadow map, and the light as the shadow
// map is handed it (on its art pixel).
let acc = new Float32Array(0)
const marks = makeShadowMap()
const at = { x: 0, y: 0, r: 0, carrier: null }

// The per-pixel work, with no canvas in it. buf: { ox, oy, w, h } the
// art-pixel buffer (ox, oy the world px of its corner, even; w the row
// length); box: [x0, y0, x1, y1] in buffer pixels; lights: those that reach
// the box; mul: [r, g, b] 0..1 the flat dark; mulData / addData: RGBA of
// w × h, written inside the box only. A pixel whose cell is off the map or
// never explored gets the flat dark and nothing added: light shows nothing
// sight has not.
export function shadeBox(buf, box, lights, solid, bodies, map, mul, mulData, addData) {
  const { ox, oy, w } = buf
  const ux0 = box[0], uy0 = box[1], ux1 = box[2], uy1 = box[3]
  if (acc.length < buf.w * buf.h * 3) acc = new Float32Array(buf.w * buf.h * 3)
  const { wall, body, who } = marks
  const g = solid.g, sw = solid.w, sh = solid.h
  for (let y = uy0; y < uy1; y++) acc.fill(0, (y * w + ux0) * 3, (y * w + ux1) * 3)
  for (const l of lights) {
    const r = Math.min(l.r, LR * 2 - 2)
    const bx = Math.floor((l.x - ox) / 2), by = Math.floor((l.y - oy) / 2)
    const lx = ox + bx * 2 + 1, ly = oy + by * 2 + 1
    const cr = l.rgb[0] / 255 * l.a, cg = l.rgb[1] / 255 * l.a, cb = l.rgb[2] / 255 * l.a
    at.x = lx; at.y = ly; at.r = l.r; at.carrier = l.carrier
    shadowMap(at, solid, bodies, marks)
    const br = Math.ceil(r / 2), fallK = FALL_N / r
    const x0 = Math.max(ux0, bx - br), x1 = Math.min(ux1, bx + br + 1), y0 = Math.max(uy0, by - br), y1 = Math.min(uy1, by + br + 1)
    const lightRow = ly / TILE_SIZE
    for (let y = y0; y < y1; y++) {
      const wy = oy + y * 2 + 1, cy = wy >> 5
      const rowSolid = wy >= 0 && cy < sh ? cy * sw : -1
      const behind = lightRow < cy   // the light is north of this row of cells: a thing standing here shows its unlit side
      const lut = (y - by + LR) * LN + LR - bx
      let i = (y * w + x0) * 3
      for (let x = x0; x < x1; x++, i += 3) {
        const d = DIST_AT[lut + x]
        if (d >= r) continue
        const k = BIN_AT[lut + x]
        const wx = ox + x * 2 + 1, cx = wx >> 5
        const inSolid = rowSolid >= 0 && wx >= 0 && cx < sw && g[rowSolid + cx] === 1
        // light goes a cell deep into what it meets, so its face is lit; past that, nothing
        if (d > wall[k] + (inSolid ? TILE_SIZE * 1.05 : 0.5)) continue
        let f = FALL_AT[(d * fallK) | 0]
        if (inSolid) { if (behind) f *= LIGHT.faceBack }
        else if (d > body[k] && d < body[k] + LIGHT.shadowLen) {
          const b = bodies[who[k]].box
          if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) f *= 1 - (1 - LIGHT.bodyShade) * (1 - (d - body[k]) / LIGHT.shadowLen)
        }
        acc[i] += cr * f; acc[i + 1] += cg * f; acc[i + 2] += cb * f
      }
    }
  }
  at.carrier = null   // hold no hero between frames
  const md = mulData, ad = addData
  const ax0 = ox >> 1, ay0 = oy >> 1
  const flatR = mul[0] * 255, flatG = mul[1] * 255, flatB = mul[2] * 255
  for (let y = uy0; y < uy1; y++) {
    let i = (y * w + ux0) * 3, o = (y * w + ux0) * 4
    const ay = ay0 + y
    const row = map[(oy + y * 2 + 1) >> 5]
    let cellX = NaN, seen = false
    for (let x = ux0; x < ux1; x++, i += 3, o += 4) {
      // the cell changes once in 16 pixels: look it up then
      const cx = (ox + x * 2 + 1) >> 5
      if (cx !== cellX) { cellX = cx; seen = !!(row && row[cx] && row[cx].explored) }
      if (!seen) {
        md[o] = flatR; md[o + 1] = flatG; md[o + 2] = flatB; md[o + 3] = 255
        ad[o] = 0; ad[o + 1] = 0; ad[o + 2] = 0; ad[o + 3] = 255
        continue
      }
      let r = acc[i], g = acc[i + 1], b = acc[i + 2]
      const m = r > g ? (r > b ? r : b) : (g > b ? g : b)
      if (m > 0) {
        const q = stepOf(m, ax0 + x, ay) / m
        r *= q; g *= q; b *= q
      }
      const R = mul[0] + r, G = mul[1] + g, B = mul[2] + b
      md[o] = R >= 1 ? 255 : R * 255; md[o + 1] = G >= 1 ? 255 : G * 255; md[o + 2] = B >= 1 ? 255 : B * 255; md[o + 3] = 255
      ad[o] = R > 1 ? (R - 1) * ADD_K : 0; ad[o + 1] = G > 1 ? (G - 1) * ADD_K : 0; ad[o + 2] = B > 1 ? (B - 1) * ADD_K : 0; ad[o + 3] = 255
    }
  }
}

// Boxes [x0, y0, x1, y1, lights] that touch, joined, until none touch.
function joinBoxes(boxes) {
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < boxes.length && !again; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      if (a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3]) continue
      boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3]), a[4].concat(b[4])]
      boxes.splice(j, 1)
      again = true
      break
    }
  }
  return boxes
}

// Glow stamps: one dithered picture of a light, drawn once a colour and
// reach and kept, added onto the frame at the light. Nothing knows of walls:
// the glow lies over whatever is there, so it is kept for the small glow at
// a light's heart and for the lights the pass does not work out in full.
//
// The picture is an odd number of art pixels across, and its middle pixel is
// laid on the light's own art pixel (the one the lightmap lights it from),
// put on the screen as the tile layer puts the map: so a glow sits in the
// middle of its pool and keeps to the world's art pixels as the camera moves.
function makeStamps(createCanvas) {
  const kept = new Map()
  function picture(rgb, rArt) {
    const key = `${rgb[0]},${rgb[1]},${rgb[2]}|${rArt}`
    let c = kept.get(key)
    if (c) return c
    const n = 2 * rArt + 1
    c = createCanvas()
    c.width = n; c.height = n
    const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = x - rArt, dy = y - rArt, u2 = (dx * dx + dy * dy) / (rArt * rArt)
      if (u2 >= 1) continue
      const v = stepOf(fall(u2), x, y), i = (y * n + x) * 4
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.min(255, v * GLOW_K * 255)
    }
    g.putImageData(img, 0, 0)
    if (kept.size > 160) kept.delete(kept.keys().next().value)
    kept.set(key, c)
    return c
  }
  // The caller sets 'lighter' and no smoothing. x, y, r in world px.
  return function stamp(ctx, x, y, r, rgb, a, camX, camY) {
    const rArt = Math.max(4, Math.round(r / 4) * 2)   // radius in art pixels, in steps of two
    const img = picture(rgb, rArt), side = (2 * rArt + 1) * 2
    // the world px of the light's art pixel's corner, as the lightmap snaps it
    const ax = Math.floor(x / 2) * 2, ay = Math.floor(y / 2) * 2
    const dx = Math.round(ax - camX) - rArt * 2, dy = Math.round(ay - camY) - rArt * 2
    for (let k = Math.min(a, GLOW_MAX); k > 0.01; k -= 1) {   // a light stronger than 1 is stamped again
      ctx.globalAlpha = Math.min(1, k)
      ctx.drawImage(img, dx, dy, side, side)
    }
  }
}

// The pass, made once a Renderer. draw(ctx, state, view) lights the frame by
// state.light (systems/light.js lightLook; nothing when it is null), view:
// { camX, camY, W, H, S } in CSS px. stats is written every draw: ms the JS
// time of the call, mode the look's, full and plain how many lights were
// worked out per pixel and how many drawn as stamps.
export function makeLightLayer(createCanvas, { now = () => performance.now() } = {}) {
  const stats = { ms: 0, mode: null, full: 0, plain: 0 }
  const stamp = makeStamps(createCanvas)
  const flat = [1, 1, 1]
  const buf = { ox: 0, oy: 0, w: 0, h: 0 }
  let viewW = -1, viewH = -1, mulC = null, addC = null, mulG = null, addG = null, mulI = null, addI = null

  // Big enough for the view wherever the camera sits on the art's pixels
  // (the view's left edge may fall in a pixel or between two), so a camera
  // that moves never makes them again; only a new view size does.
  function buffersFor(W, H) {
    if (W === viewW && H === viewH) return
    viewW = W; viewH = H
    buf.w = Math.ceil(W / 2) + 1; buf.h = Math.ceil(H / 2) + 1
    mulC = createCanvas(); addC = createCanvas()
    mulC.width = addC.width = buf.w; mulC.height = addC.height = buf.h
    mulG = mulC.getContext('2d'); addG = addC.getContext('2d')
    mulI = mulG.createImageData(buf.w, buf.h); addI = addG.createImageData(buf.w, buf.h)
  }

  function draw(ctx, state, view) {
    const look = state.light
    if (!look) { stats.ms = 0; stats.mode = null; stats.full = 0; stats.plain = 0; return }
    const t0 = now()
    const { camX, camY, W, H } = view
    const { full, plain } = pickLights(look.lights, view, LIGHT.cap)
    const isDark = look.dark > 0
    for (let c = 0; c < 3; c++) flat[c] = 1 + (look.ambient[c] / 255 - 1) * look.dark
    // the buffer's pixels are the world's art pixels: its corner sits on an
    // even world px, a pixel or none left of and above the view's
    const ox = Math.floor(camX / 2) * 2, oy = Math.floor(camY / 2) * 2
    const w = Math.ceil((camX + W - ox) / 2), h = Math.ceil((camY + H - oy) / 2)
    // where the buffer's corner lands on the screen, rounded as the tile layer rounds the map's
    const sx = Math.round(ox - camX), sy = Math.round(oy - camY)
    // each light on a pixel of the art, with the box of the buffer it reaches
    const boxes = []
    for (const l of full) {
      const r = Math.min(l.r, LR * 2 - 2)
      const bx = Math.floor((l.x - ox) / 2), by = Math.floor((l.y - oy) / 2), br = Math.ceil(r / 2)
      const x0 = Math.max(0, bx - br), x1 = Math.min(w, bx + br + 1), y0 = Math.max(0, by - br), y1 = Math.min(h, by + br + 1)
      if (x1 > x0 && y1 > y0) boxes.push([x0, y0, x1, y1, [l]])
    }
    joinBoxes(boxes)
    if (isDark || boxes.length) {
      ctx.save()
      if (isDark) {
        // the flat dark everywhere but in the boxes, in one fill. (The lights
        // over the cap make no opening in it yet: they are only stamps, below.)
        ctx.globalCompositeOperation = 'multiply'
        ctx.fillStyle = `rgb(${Math.round(flat[0] * 255)},${Math.round(flat[1] * 255)},${Math.round(flat[2] * 255)})`
        ctx.beginPath()
        ctx.rect(0, 0, W, H)
        for (const [x0, y0, x1, y1] of boxes) {
          const dx0 = Math.max(0, sx + x0 * 2), dy0 = Math.max(0, sy + y0 * 2)
          const dx1 = Math.min(W, sx + x1 * 2), dy1 = Math.min(H, sy + y1 * 2)
          if (dx1 > dx0 && dy1 > dy0) ctx.rect(dx0, dy0, dx1 - dx0, dy1 - dy0)
        }
        ctx.fill('evenodd')
      }
      if (boxes.length) {
        buffersFor(W, H)
        buf.ox = ox; buf.oy = oy
        const solid = solidOf(state.map, look.kind)
        const bodies = bodiesOf(state, solid, view)
        ctx.imageSmoothingEnabled = false
        for (const box of boxes) {
          shadeBox(buf, box, box[4], solid, bodies, state.map, flat, mulI.data, addI.data)
          const [ux0, uy0, ux1, uy1] = box
          const bw = ux1 - ux0, bh = uy1 - uy0, dx = sx + ux0 * 2, dy = sy + uy0 * 2
          if (isDark) {
            mulG.putImageData(mulI, 0, 0, ux0, uy0, bw, bh)
            ctx.globalCompositeOperation = 'multiply'
            ctx.drawImage(mulC, ux0, uy0, bw, bh, dx, dy, bw * 2, bh * 2)
          }
          addG.putImageData(addI, 0, 0, ux0, uy0, bw, bh)
          ctx.globalCompositeOperation = 'color-dodge'
          ctx.drawImage(addC, ux0, uy0, bw, bh, dx, dy, bw * 2, bh * 2)
        }
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    }
    // the small glow at the heart of a light in the air (without it a fireball
    // lights the room and is itself still a dull square), and the lights over
    // the cap, which are a glow and no more
    if (plain.length || full.some(l => l.core)) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = false
      for (const l of full) if (l.core) stamp(ctx, l.x, l.y, l.r * LIGHT.core.r, l.rgb, Math.min(1, l.a * LIGHT.core.a), camX, camY)
      for (const l of plain) {
        stamp(ctx, l.x, l.y, l.r, l.rgb, l.a, camX, camY)
        if (l.core) stamp(ctx, l.x, l.y, l.r * LIGHT.core.r, l.rgb, Math.min(1, l.a * LIGHT.core.a), camX, camY)
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    }
    stats.ms = now() - t0; stats.mode = look.mode; stats.full = full.length; stats.plain = plain.length
  }

  return { draw, stats }
}
