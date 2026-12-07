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
// (its face), and only LIGHT.faceBack when the light is behind it (north);
// the back of a wall walked behind (systems/light.js solidOf `back`) takes
// only that from a light in its own row too: whoever stands there is under
// its top, and must not light the top drawn over him.
// The sum goes into bands of LIGHT.band, dithered on the world's art pixels.
//
// It began as the dithered one of the pixel lightmaps the light lab
// (tools/light-lab) compared; the lab now draws with this pass itself.
//
// Kept cheap: a light sits on a pixel of the art, so a pixel's direction and
// distance from it come out of two tables made once (no atan2, no sqrt in the
// loop); lights that do not touch are worked and laid on in boxes of their
// own, and the dark between the boxes is one fill. On top of that:
// - A light that stands still (a campfire, a burning patch, and the hero's
//   light while he stands) keeps its work between frames: one number an art
//   pixel round it, what that pixel takes of it with the walls in the way.
//   Each frame that is added in at the light's colour and strength of the
//   moment, and the bodies of the frame lay their shadows over it. Such a
//   light takes no place under LIGHT.cap; one not kept yet waits a frame at
//   most when the cap is full.
// - A fixed light (a wall torch, a stair's glow: one whose place, reach,
//   colour and strength never change) is baked: what the fixed lights light
//   is worked out once for each chunk of 16 × 16 cells they reach, kept as
//   numbers and as a picture, and the picture is laid on each frame in a
//   blit, where the fill would have laid the flat dark. A box of other
//   lights over a chunk starts from its numbers. A fixed light throws the
//   walls' shadows only, no body's, since bodies move and a bake cannot.
// - Moving lights over the cap are drawn plain: a glow, and in the dark a
//   round opening, both ready-made pictures, so they cost a blit or two each.
// - A watchdog times the pass; on a machine too slow for it every moving
//   light is drawn plain until the pass has been quick for a while.
import { LIGHT } from '../data/light.js'
import { pickLights, solidOf, bodiesOf, makeShadowMap, shadowMap, bodyMarks, bodySpan, stepOf, makeWatchdog } from '../systems/light.js'

// The loops find a pixel's cell by `>> 5`: cells are 32 px, as systems/light.js has them.
const TILE_SIZE = 32
const BINS = LIGHT.bins, TAU = Math.PI * 2
const LR = LIGHT.reachArt, LN = 2 * LR + 1          // art pixels a light may reach, and the tables' side
const RMAX = LR * 2 - 2                              // so a light is worked out to at most this many px
const { addK: ADD_K, glowK: GLOW_K } = LIGHT
const DT_MAX = 0.1                                   // a frame counts for the watchdog as at most this long (s): a pause is no slow frame
const HERO = Symbol('the hero’s light')              // its place among the kept boxes
const CHUNK = 256, CHUNK_PX = CHUNK * 2              // a chunk of fixed light: 16 × 16 cells, in art pixels and in world px
const WHOLE_CHUNK = [0, 0, CHUNK, CHUNK]
const NONE = []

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
// (three floats a buffer pixel), the fixed lights' light under a box (laid
// from the chunks' bakes), the shadow map, and the light as the shadow map
// is handed it (on its art pixel).
let acc = new Float32Array(0)
let base = new Float32Array(0)
const marks = makeShadowMap()
const at = { x: 0, y: 0, r: 0, carrier: null }
const NO_BODIES = []

// The per-pixel work comes in pieces, with no canvas in them. buf: { ox, oy,
// w, h } the art-pixel buffer (ox, oy the world px of its corner, even; w the
// row length); box: [x0, y0, x1, y1] in buffer pixels.

// No light yet in the box.
function clearBox(buf, box) {
  const w = buf.w
  if (acc.length < buf.w * buf.h * 3) acc = new Float32Array(buf.w * buf.h * 3)
  for (let y = box[1]; y < box[3]; y++) acc.fill(0, (y * w + box[0]) * 3, (y * w + box[2]) * 3)
}

// A light worked out for this frame alone: it looks round itself (by
// `castShadows`, systems/light.js shadowMap) and lights each pixel of the box
// it reaches, the bodies' shadows and all.
function addLight(buf, box, l, solid, bodies, castShadows) {
  const { ox, oy, w } = buf
  const ux0 = box[0], uy0 = box[1], ux1 = box[2], uy1 = box[3]
  const { wall, body, who } = marks
  const g = solid.g, back = solid.back, sw = solid.w, sh = solid.h
  const r = Math.min(l.r, RMAX)
  const bx = Math.floor((l.x - ox) / 2), by = Math.floor((l.y - oy) / 2)
  const lx = ox + bx * 2 + 1, ly = oy + by * 2 + 1
  const cr = l.rgb[0] / 255 * l.a, cg = l.rgb[1] / 255 * l.a, cb = l.rgb[2] / 255 * l.a
  at.x = lx; at.y = ly; at.r = l.r; at.carrier = l.carrier
  castShadows(at, solid, bodies, marks)
  const br = Math.ceil(r / 2), fallK = FALL_N / r
  const x0 = Math.max(ux0, bx - br), x1 = Math.min(ux1, bx + br + 1), y0 = Math.max(uy0, by - br), y1 = Math.min(uy1, by + br + 1)
  const lightRow = ly / TILE_SIZE
  for (let y = y0; y < y1; y++) {
    const wy = oy + y * 2 + 1, cy = wy >> 5
    const rowSolid = wy >= 0 && cy < sh ? cy * sw : -1
    const behind = lightRow < cy   // the light is north of this row of cells: a thing standing here shows its unlit side
    const under = lightRow < cy + 1   // or in it: under a wall's top, if this is a wall's back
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
      if (inSolid) { if (behind || (under && back[rowSolid + cx] === 1)) f *= LIGHT.faceBack }
      else if (d > body[k] && d < body[k] + LIGHT.shadowLen) {
        const b = bodies[who[k]].box
        if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) f *= 1 - (1 - LIGHT.bodyShade) * (1 - (d - body[k]) / LIGHT.shadowLen)
      }
      acc[i] += cr * f; acc[i + 1] += cg * f; acc[i + 2] += cb * f
    }
  }
}

// A light's work, to keep: for each art pixel of its box (n × n, the middle
// on the light's art pixel ax, ay) what it takes of the light, the walls'
// shadows and the face rule in it; no colour, no strength, no bodies, no
// sight. Made into `e` (its array reused when the size is the same) or anew.
// e.lit: [x0, y0, x1, y1] the part of the box it lights (a torch lights
// nothing north of its wall), in the box's pixels, or null if none.
function workTerm(e, l, ax, ay, solid, map, castShadows) {
  const r = Math.min(l.r, RMAX), br = Math.ceil(r / 2), n = 2 * br + 1
  if (!e || e.n !== n) e = { ax: 0, ay: 0, r: 0, map: null, version: -1, br, n, term: new Float32Array(n * n), lit: null }
  e.ax = ax; e.ay = ay; e.r = l.r; e.map = map; e.version = solid.version
  const lx = ax * 2 + 1, ly = ay * 2 + 1
  at.x = lx; at.y = ly; at.r = l.r; at.carrier = l.carrier
  castShadows(at, solid, NO_BODIES, marks)   // the bodies are laid on each frame (layBodyShadows)
  const wall = marks.wall, g = solid.g, back = solid.back, sw = solid.w, sh = solid.h, term = e.term
  const fallK = FALL_N / r, lightRow = ly / TILE_SIZE
  let x0 = n, y0 = n, x1 = 0, y1 = 0
  for (let py = -br, j = 0; py <= br; py++) {
    const wy = ly + py * 2, cy = wy >> 5
    const rowSolid = wy >= 0 && cy < sh ? cy * sw : -1
    const behind = lightRow < cy, under = lightRow < cy + 1
    const lut = (py + LR) * LN + LR
    for (let px = -br; px <= br; px++, j++) {
      const d = DIST_AT[lut + px]
      if (d >= r) { term[j] = 0; continue }
      const k = BIN_AT[lut + px]
      const wx = lx + px * 2, cx = wx >> 5
      const inSolid = rowSolid >= 0 && wx >= 0 && cx < sw && g[rowSolid + cx] === 1
      if (d > wall[k] + (inSolid ? TILE_SIZE * 1.05 : 0.5)) { term[j] = 0; continue }
      const f = FALL_AT[(d * fallK) | 0]
      term[j] = inSolid && (behind || (under && back[rowSolid + cx] === 1)) ? f * LIGHT.faceBack : f
      if (f > 0) {
        const tx = px + br, ty = py + br
        if (tx < x0) x0 = tx; if (tx >= x1) x1 = tx + 1; if (ty < y0) y0 = ty; if (ty >= y1) y1 = ty + 1
      }
    }
  }
  e.lit = x1 > x0 ? [x0, y0, x1, y1] : null
  return e
}

// A kept light added in at its colour and strength of this frame, into the
// frame's sum or (a chunk's bake) into `out`.
function addTerm(buf, box, e, l, out = acc) {
  const { ox, oy, w } = buf
  const cr = l.rgb[0] / 255 * l.a, cg = l.rgb[1] / 255 * l.a, cb = l.rgb[2] / 255 * l.a
  const n = e.n, term = e.term
  const tx0 = e.ax - e.br - (ox >> 1), ty0 = e.ay - e.br - (oy >> 1)   // the kept box's corner in buffer pixels
  const x0 = Math.max(box[0], tx0), x1 = Math.min(box[2], tx0 + n)
  const y0 = Math.max(box[1], ty0), y1 = Math.min(box[3], ty0 + n)
  for (let y = y0; y < y1; y++) {
    let j = (y - ty0) * n + x0 - tx0, i = (y * w + x0) * 3
    for (let x = x0; x < x1; x++, j++, i += 3) {
      const f = term[j]
      if (f === 0) continue
      out[i] += cr * f; out[i + 1] += cg * f; out[i + 2] += cb * f
    }
  }
}

// The bodies of this frame over a kept light: what addLight takes off the
// ground just behind a body, taken off what addTerm put on, in each body's
// wedge only (the bins it holds, out to LIGHT.shadowLen past it).
function layBodyShadows(buf, box, e, l, solid, bodies) {
  if (!bodies.length) return
  const { ox, oy, w } = buf
  const lx = e.ax * 2 + 1, ly = e.ay * 2 + 1
  at.x = lx; at.y = ly; at.r = l.r; at.carrier = l.carrier
  bodyMarks(at, bodies, marks)
  const { body, who } = marks
  const cr = l.rgb[0] / 255 * l.a, cg = l.rgb[1] / 255 * l.a, cb = l.rgb[2] / 255 * l.a
  const g = solid.g, sw = solid.w, sh = solid.h, n = e.n, br = e.br, term = e.term
  const SL = LIGHT.shadowLen, TAKE = 1 - LIGHT.bodyShade, Q = Math.PI / 2
  const shiftX = e.ax - (ox >> 1), shiftY = e.ay - (oy >> 1)   // buffer pixel = art pixel from the light + shift
  for (let i = 0; i < bodies.length; i++) {
    const s = bodySpan(at, bodies[i])
    if (!s) continue
    // the wedge's box, in px from the light: its corners, and its far arc where it crosses an axis
    const near = s.d, far = s.d + SL, a0 = s.k0 / BINS * TAU - Math.PI, a1 = (s.k1 + 1) / BINS * TAU - Math.PI
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1)
    let minX = Math.min(near * c0, near * c1, far * c0, far * c1), maxX = Math.max(near * c0, near * c1, far * c0, far * c1)
    let minY = Math.min(near * s0, near * s1, far * s0, far * s1), maxY = Math.max(near * s0, near * s1, far * s0, far * s1)
    for (let q = Math.ceil(a0 / Q); q * Q <= a1; q++) {
      const x = far * Math.cos(q * Q), y = far * Math.sin(q * Q)
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y
    }
    // in art pixels from the light (a pixel's middle is 2 px a pixel out), inside the kept box and the frame's
    const px0 = Math.max(-br, Math.floor(minX / 2) - 1, box[0] - shiftX), px1 = Math.min(br, Math.ceil(maxX / 2) + 1, box[2] - 1 - shiftX)
    const py0 = Math.max(-br, Math.floor(minY / 2) - 1, box[1] - shiftY), py1 = Math.min(br, Math.ceil(maxY / 2) + 1, box[3] - 1 - shiftY)
    const bb = bodies[i].box
    for (let py = py0; py <= py1; py++) {
      const wy = ly + py * 2, cy = wy >> 5
      const rowSolid = wy >= 0 && cy < sh ? cy * sw : -1
      const lut = (py + LR) * LN + LR
      let j = (py + br) * n + px0 + br, o = ((py + shiftY) * w + px0 + shiftX) * 3
      for (let px = px0; px <= px1; px++, j++, o += 3) {
        const k = BIN_AT[lut + px]
        if (who[k] !== i) continue
        const d = DIST_AT[lut + px], bd = body[k]
        if (d <= bd || d >= bd + SL) continue
        const f = term[j]
        if (f === 0) continue
        const wx = lx + px * 2, cx = wx >> 5
        if (rowSolid >= 0 && wx >= 0 && cx < sw && g[rowSolid + cx] === 1) continue   // a standing thing's face takes no body's shadow
        if (wx >= bb[0] && wx <= bb[2] && wy >= bb[1] && wy <= bb[3]) continue       // nor does the body itself
        const off = f * TAKE * (1 - (d - bd) / SL)
        acc[o] -= cr * off; acc[o + 1] -= cg * off; acc[o + 2] -= cb * off
      }
    }
  }
}

// The summed light of the box into the two images: mul: [r, g, b] 0..1 the
// flat dark; mulData / addData: RGBA of w × h, written inside the box only.
// A pixel whose cell is off the map or never explored gets the flat dark and
// nothing added: light shows nothing sight has not. (So a kept light needs no
// sight of its own: a room explored after it was kept lights up at once.)
// True when some pixel passes daylight, so addData holds something to lay on;
// with none the box's colour-dodge would change nothing and is not drawn.
// base: the fixed lights' light under the box (laidBase), or null. It is
// added in; and since a chunk cuts the fixed light at daylight (shadeChunk),
// a box over one lays on only what passes the fixed light so cut, or the
// box's edge would show where the chunk's picture meets it.
function composite(buf, box, map, mul, mulData, addData, base = null) {
  const { ox, oy, w } = buf
  const ux0 = box[0], uy0 = box[1], ux1 = box[2], uy1 = box[3]
  const md = mulData, ad = addData
  const ax0 = ox >> 1, ay0 = oy >> 1
  const flatR = mul[0] * 255, flatG = mul[1] * 255, flatB = mul[2] * 255
  let over = false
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
      let cutR = 1, cutG = 1, cutB = 1
      if (base !== null) {
        const fr = base[i], fg = base[i + 1], fb = base[i + 2]
        const fm = fr > fg ? (fr > fb ? fr : fb) : (fg > fb ? fg : fb)
        if (fm > 0) {
          // the fixed light alone, as its chunk shades it
          const fq = stepOf(fm, ax0 + x, ay) / fm
          const FR = mul[0] + fr * fq, FG = mul[1] + fg * fq, FB = mul[2] + fb * fq
          if (FR > 1) cutR = FR; if (FG > 1) cutG = FG; if (FB > 1) cutB = FB
          r += fr; g += fg; b += fb
        }
      }
      const m = r > g ? (r > b ? r : b) : (g > b ? g : b)
      if (m > 0) {
        const q = stepOf(m, ax0 + x, ay) / m
        r *= q; g *= q; b *= q
      }
      const R = mul[0] + r, G = mul[1] + g, B = mul[2] + b
      md[o] = R >= 1 ? 255 : R * 255; md[o + 1] = G >= 1 ? 255 : G * 255; md[o + 2] = B >= 1 ? 255 : B * 255; md[o + 3] = 255
      ad[o] = R > cutR ? (R - cutR) * ADD_K : 0; ad[o + 1] = G > cutG ? (G - cutG) * ADD_K : 0; ad[o + 2] = B > cutB ? (B - cutB) * ADD_K : 0; ad[o + 3] = 255
      if (R > cutR || G > cutG || B > cutB) over = true
    }
  }
  return over
}

// A chunk's fixed light (nums: its summed light, CHUNK × CHUNK × 3) into its
// picture, RGBA `data`, in rect r ([x0, y0, x1, y1] of the chunk's pixels):
// as composite shades a box, on the world's art pixels (a chunk's corner is
// one), and what passes daylight cut there: a fixed light never lays a
// colour-dodge.
function shadeChunk(cx, cy, nums, map, mul, data, r) {
  const ax0 = cx * CHUNK, ay0 = cy * CHUNK
  const flatR = mul[0] * 255, flatG = mul[1] * 255, flatB = mul[2] * 255
  for (let y = r[1]; y < r[3]; y++) {
    const ay = ay0 + y
    const row = map[(ay * 2 + 1) >> 5]
    let cellX = NaN, seen = false
    for (let x = r[0], i = (y * CHUNK + x) * 3, o = (y * CHUNK + x) * 4; x < r[2]; x++, i += 3, o += 4) {
      const col = ((ax0 + x) * 2 + 1) >> 5
      if (col !== cellX) { cellX = col; seen = !!(row && row[col] && row[col].explored) }
      if (!seen) { data[o] = flatR; data[o + 1] = flatG; data[o + 2] = flatB; data[o + 3] = 255; continue }
      let r = nums[i], g = nums[i + 1], b = nums[i + 2]
      const m = r > g ? (r > b ? r : b) : (g > b ? g : b)
      if (m > 0) {
        const q = stepOf(m, ax0 + x, ay) / m
        r *= q; g *= q; b *= q
      }
      const R = mul[0] + r, G = mul[1] + g, B = mul[2] + b
      data[o] = R >= 1 ? 255 : R * 255; data[o + 1] = G >= 1 ? 255 : G * 255; data[o + 2] = B >= 1 ? 255 : B * 255; data[o + 3] = 255
    }
  }
}

// The fixed lights' light under a box (buffer px), laid into `base` from the
// bakes of the chunks drawn this frame, or null when none lies under it.
function laidBase(buf, box, chunks) {
  const w = buf.w, bx0 = buf.ox >> 1, by0 = buf.oy >> 1
  let any = false
  for (const c of chunks) {
    const cu = c.cx * CHUNK - bx0, cv = c.cy * CHUNK - by0
    if (cu < box[2] && cu + CHUNK > box[0] && cv < box[3] && cv + CHUNK > box[1]) { any = true; break }
  }
  if (!any) return null
  if (base.length < acc.length) base = new Float32Array(acc.length)
  for (let y = box[1]; y < box[3]; y++) base.fill(0, (y * w + box[0]) * 3, (y * w + box[2]) * 3)
  for (const c of chunks) {
    const cu = c.cx * CHUNK - bx0, cv = c.cy * CHUNK - by0
    const x0 = Math.max(box[0], cu), x1 = Math.min(box[2], cu + CHUNK), y0 = Math.max(box[1], cv), y1 = Math.min(box[3], cv + CHUNK)
    if (x1 <= x0 || y1 <= y0) continue
    const nums = c.nums, n = (x1 - x0) * 3
    for (let y = y0; y < y1; y++) {
      let i = (y * w + x0) * 3, j = ((y - cv) * CHUNK + x0 - cu) * 3
      for (let k = 0; k < n; k++) base[i++] = nums[j++]
    }
  }
  return base
}

// The parts of rect a ([x0, y0, x1, y1]) outside every box, as rects that do
// not overlap: what of a chunk its blit lays, the boxes being laid apart.
// (Measured on the software canvas, blits of a chunk's parts cost less than
// one blit of it through a clip, which pays for a mask.)
function outside(a, boxes) {
  let parts = [a]
  for (const b of boxes) {
    const next = []
    for (const p of parts) {
      if (p[0] >= b[2] || b[0] >= p[2] || p[1] >= b[3] || b[1] >= p[3]) { next.push(p); continue }
      if (p[1] < b[1]) next.push([p[0], p[1], p[2], b[1]])
      if (b[3] < p[3]) next.push([p[0], b[3], p[2], p[3]])
      const y0 = Math.max(p[1], b[1]), y1 = Math.min(p[3], b[3])
      if (p[0] < b[0]) next.push([p[0], y0, b[0], y1])
      if (b[2] < p[2]) next.push([b[2], y0, p[2], y1])
    }
    parts = next
  }
  return parts
}

// How many cells of chunk (cx, cy) are explored.
function exploredIn(map, cx, cy) {
  let n = 0
  const y1 = Math.min(map.length, (cy + 1) * 16), x0 = cx * 16
  for (let y = cy * 16; y < y1; y++) {
    const row = map[y], x1 = Math.min(row.length, x0 + 16)
    for (let x = x0; x < x1; x++) if (row[x].explored) n++
  }
  return n
}

// Whether a chunk was baked with these very lights.
function sameLights(was, now) {
  if (was.length !== now.length) return false
  for (let i = 0; i < now.length; i++) {
    const a = was[i], b = now[i]
    if (a.id !== b.id || a.x !== b.x || a.y !== b.y || a.r !== b.r || a.a !== b.a ||
      a.rgb[0] !== b.rgb[0] || a.rgb[1] !== b.rgb[1] || a.rgb[2] !== b.rgb[2]) return false
  }
  return true
}

// The box's lights worked out anew, all of them, into mulData / addData.
// lights: those that reach the box. True when some pixel passes daylight.
export function shadeBox(buf, box, lights, solid, bodies, map, mul, mulData, addData) {
  clearBox(buf, box)
  for (const l of lights) addLight(buf, box, l, solid, bodies, shadowMap)
  at.carrier = null   // hold no hero between frames
  return composite(buf, box, map, mul, mulData, addData)
}

// An edge (CSS px) moved onto a whole device pixel. Every edge the pass draws
// a dark or a light up to goes through this one rounding: at a pixel ratio
// such as 1.5 an odd CSS px is half a device pixel, where a path's edge is
// antialiased and a blit's is not, so the flat dark's hole and its box's blit
// would both lay their dark on that row. At ratio 1 and 2 it changes nothing.
const onDevice = (v, dpr) => Math.round(v * dpr) / dpr

// What is drawn next kept to the explored cells a plain light reaches, as
// the lightmap keeps to them (light shows nothing sight has not): a clip of
// the runs of explored cells in each row, put on the screen as the tile
// layer puts the map and then on whole device pixels (a clip's edge is
// antialiased too). False when there is none of them. With every cell
// explored there is no clip, since a clip costs a mask on a software canvas.
function keepToSeen(ctx, map, x, y, r, camX, camY, dpr) {
  const reach = r + 8   // the pictures reach a few px past r: theirs is rounded to steps of 4 px, at least 8
  const c0 = Math.floor((x - reach) / TILE_SIZE), c1 = Math.floor((x + reach) / TILE_SIZE)
  const r0 = Math.floor((y - reach) / TILE_SIZE), r1 = Math.floor((y + reach) / TILE_SIZE)
  let seen = 0
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) if (map[row]?.[col]?.explored) seen++
  if (seen === 0) return false
  if (seen === (r1 - r0 + 1) * (c1 - c0 + 1)) return true
  ctx.beginPath()
  for (let row = Math.max(0, r0); row <= Math.min(map.length - 1, r1); row++) {
    const cells = map[row]
    let run = -1
    for (let col = c0; col <= c1 + 1; col++) {
      if (col <= c1 && cells[col]?.explored) { if (run < 0) run = col; continue }
      if (run >= 0) {
        const left = Math.round(run * TILE_SIZE - camX), top = Math.round(row * TILE_SIZE - camY)
        const x0 = onDevice(left, dpr), y0 = onDevice(top, dpr)
        ctx.rect(x0, y0, onDevice(left + (col - run) * TILE_SIZE, dpr) - x0, onDevice(top + TILE_SIZE, dpr) - y0)
        run = -1
      }
    }
  }
  ctx.clip()
  return true
}

// Boxes [x0, y0, x1, y1, lights, kept] that touch, joined, until none touch
// (kept: each light's kept work or null, in the lights' order). A joined
// box gets a seventh element in draw, its place on the screen.
function joinBoxes(boxes) {
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < boxes.length && !again; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      if (a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3]) continue
      boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3]), a[4].concat(b[4]), a[5].concat(b[5])]
      boxes.splice(j, 1)
      again = true
      break
    }
  }
  return boxes
}

// Ready-made pictures of a light, drawn once a colour and reach and kept,
// laid on the frame at the light. Nothing knows of walls: they lie over
// whatever is there, so they are kept for the small glow at a light's heart
// and for the lights the pass does not work out in full.
// - A glow, added on ('lighter').
// - An opening in the flat dark f, laid on by 'color-dodge'. Its pixel is
//   l / (f + l), l the light the pixel takes: colour-dodge divides the frame
//   by 1 - l / (f + l) = f / (f + l), which turns the dark f into f + l, as
//   the lightmap has it. At an alpha a up to 1 it turns f into exactly
//   f + a l, so one picture serves those strengths. The pass cuts what it
//   lays at 1 (a plain light at daylight, the heart's glow at full), so each
//   picture is one blit. Openings that overlap one another or a box only
//   lift each other's light the more, never darken it.
//
// The picture is an odd number of art pixels across, and its middle pixel is
// laid on the light's own art pixel (the one the lightmap lights it from),
// put on the screen as the tile layer puts the map: so it sits in the middle
// of its pool and keeps to the world's art pixels as the camera moves. Its
// dither is on its own pixels, so a moving plain light carries it along.
function makeStamps(createCanvas) {
  const kept = new Map()
  function picture(rgb, rArt, flat) {
    const key = `${rgb[0]},${rgb[1]},${rgb[2]}|${rArt}` + (flat ? `|${flat[0]},${flat[1]},${flat[2]}` : '')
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
      if (flat) {
        for (let k = 0; k < 3; k++) { const l = v * rgb[k] / 255; d[i + k] = l / (flat[k] + l) * 255 }
        d[i + 3] = 255
      } else {
        d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.min(255, v * GLOW_K * 255)
      }
    }
    g.putImageData(img, 0, 0)
    if (kept.size > 160) kept.delete(kept.keys().next().value)
    kept.set(key, c)
    return c
  }
  // x, y in world px; laid once, at strength a up to 1 (one too faint to see is not laid)
  function lay(ctx, img, x, y, rArt, a, camX, camY) {
    if (a <= 0.01) return
    const side = (2 * rArt + 1) * 2
    // the world px of the light's art pixel's corner, as the lightmap snaps it
    const ax = Math.floor(x / 2) * 2, ay = Math.floor(y / 2) * 2
    const dx = Math.round(ax - camX) - rArt * 2, dy = Math.round(ay - camY) - rArt * 2
    ctx.globalAlpha = Math.min(1, a)
    ctx.drawImage(img, dx, dy, side, side)
  }
  const reachArt = r => Math.max(4, Math.round(r / 4) * 2)   // radius in art pixels, in steps of two
  return {
    // The caller sets 'lighter' and no smoothing.
    glow(ctx, x, y, r, rgb, a, camX, camY) {
      const rArt = reachArt(r)
      lay(ctx, picture(rgb, rArt, null), x, y, rArt, a, camX, camY)
    },
    // The caller sets 'color-dodge' and no smoothing; flat: [r, g, b] 0..1, the dark as the fill lays it.
    opening(ctx, x, y, r, rgb, flat, a, camX, camY) {
      const rArt = reachArt(r)
      lay(ctx, picture(rgb, rArt, flat), x, y, rArt, a, camX, camY)
    },
  }
}

// The pass, made once a Renderer. draw(ctx, state, view) lights the frame by
// state.light (systems/light.js lightLook; nothing when it is null), view:
// { camX, camY, W, H, S } in CSS px, and dpr the device pixels a CSS px
// (1 when not given). stats is written every draw: ms the JS
// time of the call, mode 'plain' while moving lights are drawn plain (the
// look's mode, or the watchdog's), else the look's; full and plain how many
// lights were worked out per pixel (kept or anew) and how many drawn plain;
// fixed how many fixed lights reach into the view, chunks how many chunks of
// their light were laid, baked how many of those were baked this frame and
// bakeMs in how long (of ms), summed how many fixed lights' kept work was
// added up into those bakes and shadedBake how many of their pixels were
// shaded; shaded how many pixels were shaded one by one this frame in the
// boxes.
// shadowMap: what a light looks round itself with (a test counts the calls).
export function makeLightLayer(createCanvas, { now = () => performance.now(), shadowMap: castShadows = shadowMap } = {}) {
  const stats = { ms: 0, mode: null, full: 0, plain: 0, fixed: 0, chunks: 0, baked: 0, bakeMs: 0, summed: 0, shadedBake: 0, shaded: 0 }
  const stamps = makeStamps(createCanvas)
  const flat = [1, 1, 1]
  const buf = { ox: 0, oy: 0, w: 0, h: 0 }
  let viewW = -1, viewH = -1, mulC = null, addC = null, mulG = null, addG = null, mulI = null, addI = null
  // The kept work of lights that stand still, by id (the hero's light by
  // HERO), the one longest unused first; all of one map. `frame` counts the
  // draws, and each piece of work holds the last it was used in (`used`).
  const kept = new Map()
  let keptMap = null, frame = 0
  // Where the hero's light was last frame, and since when (ms) it has been
  // there: once he has stood LIGHT.heroKeep its work is kept. (Kept from his
  // second frame on one art pixel, a hero who creeps a pixel every other
  // frame, slowed or on a 144 Hz screen, had a box worked to be kept and
  // thrown away the next frame, which costs more than working it anew.)
  const heroWas = { ax: 0, ay: 0, r: 0, map: null, version: -1, since: 0 }
  let heroSeen = false
  // The ids of still lights the cap left plain last frame, owed a place this
  // frame, and those it leaves plain this frame; and the ids chosen to be
  // worked this frame (two fires on one tile share one id and one work).
  let owed = new Set(), owing = new Set()
  const working = new Set()
  const watchdog = makeWatchdog()
  let dogSays = 'full', lastT = null
  // The bakes of the fixed lights, by chunk (cy × 65536 + cx), all of one
  // map (keptMap's): { cx, cy, nums, canvas, g, rects, lights, count,
  // version, flat }; rects where in the chunk its lights reach (the rest of
  // its picture is the flat dark, left to the fill: on the software canvas
  // a blit costs half as much again as the fill a pixel), and what it was
  // baked with the last four. One image is written and put into each
  // chunk's canvas in turn. `reach`: for each chunk of the
  // view this frame, the fixed lights that reach into it (reused).
  const bakes = new Map()
  let bakeImg = null
  const reach = [], chunks = []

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

  // Whether kept work e is still right for light l: on the same art pixel,
  // of the same reach, on this map with these walls.
  const fits = (e, l, solid, map) => !!e && e.ax === Math.floor(l.x / 2) && e.ay === Math.floor(l.y / 2) &&
    e.r === l.r && e.map === map && e.version === solid.version

  // A light's kept work, made now if it is not kept yet or no longer fits
  // (it moved, its reach changed, a wall went), or null when the light is
  // worked out anew this frame. Kept: a light that stands still, by its id;
  // the hero's light once he has stood LIGHT.heroKeep (t: this frame, ms).
  function keptWorkOf(l, solid, map, t) {
    const ax = Math.floor(l.x / 2), ay = Math.floor(l.y / 2)
    let id
    if (l.still && l.id) id = l.id
    else if (l.carrier) {
      heroSeen = true
      const same = heroWas.map === map && heroWas.ax === ax && heroWas.ay === ay && heroWas.r === l.r && heroWas.version === solid.version
      if (!same) { heroWas.map = map; heroWas.ax = ax; heroWas.ay = ay; heroWas.r = l.r; heroWas.version = solid.version; heroWas.since = t }
      if (t - heroWas.since < LIGHT.heroKeep * 1000) return null
      id = HERO
    } else return null
    let e = kept.get(id)
    if (!fits(e, l, solid, map)) e = workTerm(e, l, ax, ay, solid, map, castShadows)
    e.used = frame
    // the most lately used goes last, so the first is the one longest unused
    kept.delete(id); kept.set(id, e)
    return e
  }

  // A light's kept work marked as used this frame, if it is kept: a fixed
  // light's, whose chunks were baked from it, so that a chunk baked again
  // (a cell of it explored) need not have its lights look round again.
  function touch(id) {
    const e = kept.get(id)
    if (!e) return
    e.used = frame
    kept.delete(id); kept.set(id, e)
  }

  // The chunk (cx, cy) baked: its fixed lights' kept work added up into its
  // numbers, at their colour and strength, and shaded into its picture where
  // they reach (rects). With the same lights and walls as its last bake (a
  // cell explored, the dark changed) its numbers stand and it is shaded alone.
  function bake(rec, cx, cy, lights, count, solid, map, t) {
    if (!rec) {
      const canvas = createCanvas()
      canvas.width = CHUNK; canvas.height = CHUNK
      rec = { cx, cy, nums: new Float32Array(CHUNK * CHUNK * 3), canvas, g: canvas.getContext('2d'), rects: null, lights: null, count: 0, version: -1, flat: [0, 0, 0] }
      bakes.set(cy * 65536 + cx, rec)
    }
    if (rec.version !== solid.version || !rec.lights || !sameLights(rec.lights, lights)) {
      rec.nums.fill(0)
      const at = { ox: cx * CHUNK_PX, oy: cy * CHUNK_PX, w: CHUNK }
      const rects = []
      for (const l of lights) {
        const e = keptWorkOf(l, solid, map, t)
        addTerm(at, WHOLE_CHUNK, e, l, rec.nums)
        if (!e.lit) continue
        const x0 = e.ax - e.br - cx * CHUNK, y0 = e.ay - e.br - cy * CHUNK
        const r = [Math.max(0, x0 + e.lit[0]), Math.max(0, y0 + e.lit[1]), Math.min(CHUNK, x0 + e.lit[2]), Math.min(CHUNK, y0 + e.lit[3]), NONE, NONE]
        if (r[2] > r[0] && r[3] > r[1]) rects.push(r)
      }
      rec.rects = joinBoxes(rects)
      rec.lights = lights.map(l => ({ id: l.id, x: l.x, y: l.y, r: l.r, a: l.a, rgb: l.rgb.slice() }))
      stats.summed += lights.length
    }
    bakeImg ??= rec.g.createImageData(CHUNK, CHUNK)
    for (const r of rec.rects) {
      shadeChunk(cx, cy, rec.nums, map, flat, bakeImg.data, r)
      rec.g.putImageData(bakeImg, 0, 0, r[0], r[1], r[2] - r[0], r[3] - r[1])
      stats.shadedBake += (r[2] - r[0]) * (r[3] - r[1])
    }
    rec.count = count; rec.version = solid.version
    rec.flat[0] = flat[0]; rec.flat[1] = flat[1]; rec.flat[2] = flat[2]
    return rec
  }

  // The chunks of fixed light to lay this frame, into `chunks`: those of the
  // view (the buffer: art pixels ax0, ay0 on, w × h) on the map that a fixed
  // light reaches into, each baked anew when it is not baked yet or what it
  // was baked with changed (its lights, the walls, its explored cells, the
  // dark). At most LIGHT.bakeFrame are baked a frame, nearest the view's
  // middle first; one waiting for its turn is laid as it was last baked, or
  // left to the flat dark if it never was (a chunk laid flat for a frame each
  // time a cell of it is explored would flash). Counts stats.fixed and baked.
  function chunksOf(look, map, solid, view, ax0, ay0, w, h, t) {
    chunks.length = 0
    const mw = map[0].length, mh = map.length
    const cx0 = Math.max(0, Math.floor(ax0 / CHUNK)), cx1 = Math.min(Math.ceil(mw / 16), Math.floor((ax0 + w - 1) / CHUNK) + 1)
    const cy0 = Math.max(0, Math.floor(ay0 / CHUNK)), cy1 = Math.min(Math.ceil(mh / 16), Math.floor((ay0 + h - 1) / CHUNK) + 1)
    const ncx = cx1 - cx0, n = ncx * (cy1 - cy0)
    if (ncx <= 0 || n <= 0) return chunks
    for (let i = 0; i < n; i++) { if (reach[i]) reach[i].length = 0; else reach[i] = [] }
    const { camX, camY, W, H } = view
    for (const l of look.lights) {
      if (!l.fixed) continue
      if (l.x + l.r > camX && l.x - l.r < camX + W && l.y + l.r > camY && l.y - l.r < camY + H) stats.fixed++
      // the art pixels its kept work covers (workTerm), and so the chunks
      const br = Math.ceil(Math.min(l.r, RMAX) / 2), ax = Math.floor(l.x / 2), ay = Math.floor(l.y / 2)
      const a0 = Math.max(cx0, Math.floor((ax - br) / CHUNK)), a1 = Math.min(cx1 - 1, Math.floor((ax + br) / CHUNK))
      const b0 = Math.max(cy0, Math.floor((ay - br) / CHUNK)), b1 = Math.min(cy1 - 1, Math.floor((ay + br) / CHUNK))
      for (let cy = b0; cy <= b1; cy++) for (let cx = a0; cx <= a1; cx++) reach[(cy - cy0) * ncx + cx - cx0].push(l)
    }
    const waiting = []
    for (let i = 0; i < n; i++) {
      const cx = cx0 + i % ncx, cy = cy0 + Math.floor(i / ncx), key = cy * 65536 + cx
      const lights = reach[i], rec = bakes.get(key)
      if (!lights.length) { if (rec) bakes.delete(key); continue }
      for (const l of lights) touch(l.id)
      const count = exploredIn(map, cx, cy)
      if (rec && rec.count === count && rec.version === solid.version && rec.flat[0] === flat[0] && rec.flat[1] === flat[1] &&
        rec.flat[2] === flat[2] && sameLights(rec.lights, lights)) chunks.push(rec)
      else waiting.push({ cx, cy, rec, lights, count })
    }
    if (!waiting.length) return chunks
    const t0 = now()
    const mx = ax0 + w / 2, my = ay0 + h / 2
    const far = c => Math.hypot((c.cx + 0.5) * CHUNK - mx, (c.cy + 0.5) * CHUNK - my)
    waiting.sort((a, b) => far(a) - far(b))
    for (let i = 0; i < waiting.length; i++) {
      const c = waiting[i]
      if (i < LIGHT.bakeFrame) { chunks.push(bake(c.rec, c.cx, c.cy, c.lights, c.count, solid, map, t)); stats.baked++ }
      else if (c.rec) chunks.push(c.rec)
    }
    stats.bakeMs = now() - t0
    return chunks
  }

  // Once a frame's lights have all been looked up: the store back to
  // LIGHT.keep, the longest unused first, but never one used this frame. With
  // more still lights in view than that (a screen of torches) it holds them
  // all, or each would put out another and be worked anew the next frame;
  // trimming as each is looked up would put out, one by one, those not yet
  // looked up. (If the first was used this frame, so was every one after it.)
  function trimKept() {
    while (kept.size > LIGHT.keep) {
      const [oldest, old] = kept.entries().next().value
      if (old.used === frame) break
      kept.delete(oldest)
    }
  }

  // Which lights are worked out per pixel this frame and which are drawn
  // plain, from pickLights' choice (systems/light.js; made with no cap in
  // plain mode). Lights that move are ranked against the cap there, the
  // hero's first; in plain mode every one of them is plain, the hero's too.
  // A light that stands still takes no place under the cap once its work is
  // kept: each frame that is an add of kept numbers, while the cap is there
  // to bound the shadow maps and per-pixel work done anew. One not kept yet
  // takes a place in the frame it is worked; when none is left it is plain
  // for that frame and owed one the next, which it takes over the cap if it
  // must, so no still light is plain two frames running.
  function choose(pick, plainMode, solid, map) {
    const full = plainMode ? [] : pick.full, plain = plainMode ? pick.full : pick.plain
    let room = LIGHT.cap - full.length
    const was = owed
    owed = owing; owing = was
    owing.clear(); working.clear()
    const rest = []
    for (const l of pick.still) {
      if (working.has(l.id) || fits(kept.get(l.id), l, solid, map)) full.push(l)
      else if (owed.has(l.id)) { full.push(l); working.add(l.id); room-- }
      else rest.push(l)
    }
    for (const l of rest) {
      if (working.has(l.id)) full.push(l)
      else if (room > 0) { full.push(l); working.add(l.id); room-- }
      else { plain.push(l); owing.add(l.id) }
    }
    return { full, plain }
  }

  function draw(ctx, state, view) {
    frame++
    // work kept on another map is never right on this one
    if (state.map !== keptMap) { kept.clear(); bakes.clear(); keptMap = state.map; heroWas.map = null; owing.clear() }
    const look = state.light
    stats.fixed = 0; stats.chunks = 0; stats.baked = 0; stats.bakeMs = 0; stats.summed = 0; stats.shadedBake = 0; stats.shaded = 0
    if (!look) { stats.ms = 0; stats.mode = null; stats.full = 0; stats.plain = 0; return }
    const t0 = now()
    const { camX, camY, W, H } = view
    const dpr = view.dpr ?? 1
    const plainMode = look.mode === 'plain' || dogSays === 'plain'
    const pick = pickLights(look.lights, view, plainMode ? Infinity : LIGHT.cap)
    const isDark = look.dark > 0
    // fixed lights are cut at daylight, so by day they show nothing
    const fixedOn = isDark && look.lights.some(l => l.fixed)
    // the walls, if any light may be worked out per pixel
    const solid = fixedOn || ((plainMode ? 0 : pick.full.length) + pick.still.length) > 0 ? solidOf(state.map, look.kind) : null
    const { full, plain } = choose(pick, plainMode, solid, state.map)
    for (let c = 0; c < 3; c++) flat[c] = 1 + (look.ambient[c] / 255 - 1) * look.dark
    // the buffer's pixels are the world's art pixels: its corner sits on an
    // even world px, a pixel or none left of and above the view's
    const ox = Math.floor(camX / 2) * 2, oy = Math.floor(camY / 2) * 2
    const w = Math.ceil((camX + W - ox) / 2), h = Math.ceil((camY + H - oy) / 2)
    // where the buffer's corner lands on the screen, rounded as the tile layer rounds the map's
    const sx = Math.round(ox - camX), sy = Math.round(oy - camY)
    // each light on a pixel of the art, with the box of the buffer it reaches, and its kept work if it has any
    heroSeen = false
    const boxes = []
    for (const l of full) {
      const r = Math.min(l.r, RMAX)
      const bx = Math.floor((l.x - ox) / 2), by = Math.floor((l.y - oy) / 2), br = Math.ceil(r / 2)
      const x0 = Math.max(0, bx - br), x1 = Math.min(w, bx + br + 1), y0 = Math.max(0, by - br), y1 = Math.min(h, by + br + 1)
      if (x1 > x0 && y1 > y0) boxes.push([x0, y0, x1, y1, [l], [keptWorkOf(l, solid, state.map, t0)]])
    }
    if (!heroSeen) heroWas.map = null
    const baked = fixedOn ? chunksOf(look, state.map, solid, view, ox >> 1, oy >> 1, w, h, t0) : NONE
    stats.chunks = baked.length
    trimKept()
    joinBoxes(boxes)
    // each box's place on the screen, [left, top, right, bottom] in CSS px on
    // whole device pixels, kept as the box's index 6: the fill's hole and the
    // box's two blits all use it
    const screenOf = (x0, y0, x1, y1) => [onDevice(sx + x0 * 2, dpr), onDevice(sy + y0 * 2, dpr), onDevice(sx + x1 * 2, dpr), onDevice(sy + y1 * 2, dpr)]
    for (const box of boxes) box[6] = screenOf(box[0], box[1], box[2], box[3])
    // each baked chunk's lit parts outside the boxes, [chunk, x0, y0, w, h
    // (in its picture), screen rect]: each is a hole in the fill and a blit
    // of its picture, through the same rounding as the boxes
    const parts = []
    for (const c of baked) {
      const cu = c.cx * CHUNK - (ox >> 1), cv = c.cy * CHUNK - (oy >> 1)
      for (const r of c.rects) {
        const lit = [Math.max(0, cu + r[0]), Math.max(0, cv + r[1]), Math.min(w, cu + r[2]), Math.min(h, cv + r[3])]
        if (lit[2] <= lit[0] || lit[3] <= lit[1]) continue
        for (const p of outside(lit, boxes)) parts.push([c, p[0] - cu, p[1] - cv, p[2] - p[0], p[3] - p[1], screenOf(p[0], p[1], p[2], p[3])])
      }
    }
    if (isDark || boxes.length) {
      ctx.save()
      if (isDark) {
        // the flat dark everywhere but in the boxes, in one fill (a plain
        // light's opening is laid over it, below), out to the buffer's last
        // device pixel
        const right = onDevice(W, dpr), bottom = onDevice(H, dpr)
        ctx.globalCompositeOperation = 'multiply'
        ctx.fillStyle = `rgb(${Math.round(flat[0] * 255)},${Math.round(flat[1] * 255)},${Math.round(flat[2] * 255)})`
        ctx.beginPath()
        ctx.rect(0, 0, right, bottom)
        const hole = ([l, t, r, b]) => {
          const dx0 = Math.max(0, l), dy0 = Math.max(0, t), dx1 = Math.min(right, r), dy1 = Math.min(bottom, b)
          if (dx1 > dx0 && dy1 > dy0) ctx.rect(dx0, dy0, dx1 - dx0, dy1 - dy0)
        }
        for (const box of boxes) hole(box[6])
        for (const p of parts) hole(p[5])
        ctx.fill('evenodd')
        // the baked chunks where the fill left them out
        if (parts.length) {
          ctx.imageSmoothingEnabled = false
          for (const [c, u, v, pw, ph, [dl, dt, dr, db]] of parts) ctx.drawImage(c.canvas, u, v, pw, ph, dl, dt, dr - dl, db - dt)
        }
      }
      if (boxes.length) {
        buffersFor(W, H)
        buf.ox = ox; buf.oy = oy
        const bodies = bodiesOf(state, solid, view)
        ctx.imageSmoothingEnabled = false
        for (const box of boxes) {
          clearBox(buf, box)
          const lights = box[4], work = box[5]
          for (let i = 0; i < lights.length; i++) {
            if (work[i]) { addTerm(buf, box, work[i], lights[i]); layBodyShadows(buf, box, work[i], lights[i], solid, bodies) }
            else addLight(buf, box, lights[i], solid, bodies, castShadows)
          }
          const over = composite(buf, box, state.map, flat, mulI.data, addI.data, baked.length ? laidBase(buf, box, baked) : null)
          stats.shaded += (box[2] - box[0]) * (box[3] - box[1])
          // at a fractional ratio its art pixels come out a device pixel wider or narrower here and there, as the tiles' do
          const [ux0, uy0, ux1, uy1] = box, [dl, dt, dr, db] = box[6]
          const bw = ux1 - ux0, bh = uy1 - uy0
          if (isDark) {
            mulG.putImageData(mulI, 0, 0, ux0, uy0, bw, bh)
            ctx.globalCompositeOperation = 'multiply'
            ctx.drawImage(mulC, ux0, uy0, bw, bh, dl, dt, dr - dl, db - dt)
          }
          // what passes daylight; a box with none would lay zeros, a blit for nothing
          if (!over) continue
          addG.putImageData(addI, 0, 0, ux0, uy0, bw, bh)
          ctx.globalCompositeOperation = 'color-dodge'
          ctx.drawImage(addC, ux0, uy0, bw, bh, dl, dt, dr - dl, db - dt)
        }
        at.carrier = null   // hold no hero between frames
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    }
    // a plain light: in the dark its round opening, then its glow, both kept
    // to the explored cells it reaches. Its strength is cut at 1 (daylight in
    // the opening) so each is one blit: a stronger one, a burst, would be laid
    // twice, and every blit through the clip is paid in raster
    for (const l of plain) {
      ctx.save()
      if (keepToSeen(ctx, state.map, l.x, l.y, l.r, camX, camY, dpr)) {
        ctx.imageSmoothingEnabled = false
        const a = Math.min(1, l.a)
        if (isDark) {
          ctx.globalCompositeOperation = 'color-dodge'
          stamps.opening(ctx, l.x, l.y, l.r, l.rgb, flat, a, camX, camY)
        }
        ctx.globalCompositeOperation = 'lighter'
        stamps.glow(ctx, l.x, l.y, l.r, l.rgb, a, camX, camY)
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    }
    // the small glow at the heart of a light in the air (without it a fireball
    // lights the room and is itself still a dull square); not kept to sight,
    // since it is the shot itself, drawn wherever the shot is
    if (full.some(l => l.core) || plain.some(l => l.core)) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = false
      for (const l of full) if (l.core) stamps.glow(ctx, l.x, l.y, l.r * LIGHT.core.r, l.rgb, Math.min(1, l.a * LIGHT.core.a), camX, camY)
      for (const l of plain) if (l.core) stamps.glow(ctx, l.x, l.y, l.r * LIGHT.core.r, l.rgb, Math.min(1, l.a * LIGHT.core.a), camX, camY)
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    }
    stats.ms = now() - t0; stats.mode = plainMode ? 'plain' : look.mode; stats.full = full.length; stats.plain = plain.length
    // the watchdog decides the next frame's mode by this one's time, less
    // the baking: a one-off, as a tile chunk's bake, which plain mode would
    // not take off anyway
    const dt = lastT === null ? 0 : Math.min(DT_MAX, (t0 - lastT) / 1000)
    lastT = t0
    dogSays = watchdog.note(stats.ms - stats.bakeMs, dt)
  }

  return { draw, stats }
}
