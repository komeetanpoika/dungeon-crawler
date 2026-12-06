// Three ways of lighting the finished frame on a plain 2D canvas, cheapest
// first. Each is made once a panel and called after the game's Renderer has
// drawn: apply(env), env = { ctx, W, H, camX, camY, lights, blockers, scene,
// style, mul (the dark's colour as it multiplies the frame, 0..1 a channel,
// [1,1,1] when nothing is dark), t }. ctx is in CSS px (the Renderer's dpr
// transform is on it). `style`: 'banded' | 'dither' | 'smooth'.
import { S } from '/lab/scene.js'

export const BAND = 0.2          // a band of light is this much brighter than the one outside it
export const FACE_BACK = 0.3     // what a standing thing keeps of a light that is behind it (north of it)
export const BODY_SHADE = 0.45   // what the ground keeps of a light in a body's shadow
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

export const fall = u2 => { const k = 1 - u2; return k * Math.sqrt(k) }   // u2 = (d / r)^2 < 1: full in the middle, gone at the rim
export const SHADOW_LEN = 44     // px a body's shadow reaches behind it before it has faded out
// A light's strength put into bands: whole steps of BAND, the step taken at
// the middle of a band or, dithered, where the 4x4 pattern says.
export function banded(m, style, bx, by) {
  if (style === 'smooth') return m
  const bias = style === 'dither' ? BAYER[(by & 3) * 4 + (bx & 3)] : 0.5
  return Math.floor(m / BAND + bias) * BAND
}

const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

// The frame outside the box (x0, y0, x1, y1) multiplied by the flat dark.
function darkenOutside(ctx, mul, W, H, x0, y0, x1, y1) {
  if (mul[0] >= 1 && mul[1] >= 1 && mul[2] >= 1) return
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = `rgb(${mul.map(v => Math.round(v * 255)).join(',')})`
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1)
  if (x1 <= x0 || y1 <= y0) { ctx.fillRect(0, 0, W, H); return }
  if (y0 > 0) ctx.fillRect(0, 0, W, y0)
  if (y1 < H) ctx.fillRect(0, y1, W, H - y1)
  if (x0 > 0) ctx.fillRect(0, y0, x0, y1 - y0)
  if (x1 < W) ctx.fillRect(x1, y0, W - x1, y1 - y0)
}

// ---- A: glow stamps ---------------------------------------------------------------
// One picture of a light, drawn once and kept, added onto the frame at each
// light. The dark, where there is any, is the game's own night pass: the lab
// hands it the moving lights as more holes to punch (main.js). Nothing knows
// of walls: the glow lies over whatever is there.
export function makeStamps() {
  const kept = new Map()
  function stamp(rgb, rArt, style) {
    const key = `${style}|${rgb.join(',')}|${rArt}`
    let c = kept.get(key)
    if (c) return c
    const n = 2 * rArt
    c = makeCanvas(n, n)
    const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - rArt, dy = y + 0.5 - rArt, u2 = (dx * dx + dy * dy) / (rArt * rArt)
      if (u2 >= 1) continue
      const v = banded(fall(u2), style, x, y), i = (y * n + x) * 4
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.min(255, v * 0.62 * 255)
    }
    g.putImageData(img, 0, 0)
    if (kept.size > 160) kept.delete(kept.keys().next().value)
    kept.set(key, c)
    return c
  }
  return {
    apply({ ctx, camX, camY, lights, style }) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = style === 'smooth'
      for (const l of lights) {
        const rArt = Math.max(4, Math.round(l.r / 4) * 2)   // radius in art pixels, in steps of two
        const img = stamp(l.rgb, rArt, style)
        const x = Math.round((l.x - camX) / 2) * 2 - rArt * 2, y = Math.round((l.y - camY) / 2) * 2 - rArt * 2
        for (let a = Math.min(l.a, 1.35); a > 0.01; a -= 1) {   // a light stronger than 1 is stamped again
          ctx.globalAlpha = Math.min(1, a)
          ctx.drawImage(img, x, y, rArt * 4, rArt * 4)
        }
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
    },
  }
}

// The small glow right at a light, for the lightmaps: without it a fireball
// lights the room and is itself still a dull square.
const CORE = { r: 0.3, a: 0.7 }
const coresOf = lights => lights.filter(l => l.kind !== 'lantern' && l.kind !== 'cursor').map(l => ({ ...l, r: l.r * CORE.r, a: Math.min(1, l.a * CORE.a) }))

// Is the way from (ax, ay) to cell (cx, cy) clear, in cell units? The cell
// itself may be solid: a wall is lit, and stops the light there.
function clearTo(solid, ax, ay, cx, cy) {
  const { w, h, g } = solid
  const tx = cx + 0.5, ty = cy + 0.5, dx = tx - ax, dy = ty - ay
  const n = Math.ceil(Math.hypot(dx, dy) * 3)
  const sx = Math.floor(ax), sy = Math.floor(ay)
  for (let i = 1; i < n; i++) {
    const x = Math.floor(ax + dx * i / n), y = Math.floor(ay + dy * i / n)
    if ((x === cx && y === cy) || (x === sx && y === sy)) continue
    if (x < 0 || y < 0 || x >= w || y >= h || g[y * w + x] === 1) return false
  }
  return true
}

// ---- B: the cell lightmap ---------------------------------------------------------
// One value of light a map cell, worked out in JS with the walls in the way
// (a straight line over the grid), written into a picture one pixel a cell
// and stretched over the frame: multiplied on for the dark, added on for
// what is brighter than day. Smoothed, the cells run into each other; banded,
// each cell is one flat step (the old lit-tiles look).
export function makeCells() {
  const cores = makeStamps()
  let mulC = null, addC = null, mulI = null, addI = null, cw = 0, ch = 0
  return {
    apply({ ctx, W, H, camX, camY, lights, scene, style, mul }) {
      const solid = scene.solid
      const c0 = Math.floor(camX / S) - 1, r0 = Math.floor(camY / S) - 1
      const w = Math.ceil((camX + W) / S) + 1 - c0, h = Math.ceil((camY + H) / S) + 1 - r0
      if (w !== cw || h !== ch) {
        cw = w; ch = h
        mulC = makeCanvas(w, h); addC = makeCanvas(w, h)
        mulI = mulC.getContext('2d').createImageData(w, h); addI = addC.getContext('2d').createImageData(w, h)
      }
      const acc = new Float32Array(w * h * 3)
      let bx0 = w, by0 = h, bx1 = 0, by1 = 0
      for (const l of lights) {
        const lx = l.x / S, ly = l.y / S, rr = l.r / S
        const x0 = Math.max(c0, Math.floor(lx - rr)), x1 = Math.min(c0 + w - 1, Math.floor(lx + rr))
        const y0 = Math.max(r0, Math.floor(ly - rr)), y1 = Math.min(r0 + h - 1, Math.floor(ly + rr))
        for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
          const dx = cx + 0.5 - lx, dy = cy + 0.5 - ly, u2 = (dx * dx + dy * dy) / (rr * rr)
          if (u2 >= 1 || !clearTo(solid, lx, ly, cx, cy)) continue
          let f = fall(u2) * l.a
          const isSolid = cx >= 0 && cy >= 0 && cx < solid.w && cy < solid.h && solid.g[cy * solid.w + cx] === 1
          if (isSolid && ly < cy) f *= FACE_BACK
          const i = ((cy - r0) * w + cx - c0) * 3
          acc[i] += l.rgb[0] / 255 * f; acc[i + 1] += l.rgb[1] / 255 * f; acc[i + 2] += l.rgb[2] / 255 * f
        }
        bx0 = Math.min(bx0, x0 - c0 - 1); by0 = Math.min(by0, y0 - r0 - 1); bx1 = Math.max(bx1, x1 - c0 + 2); by1 = Math.max(by1, y1 - r0 + 2)
      }
      bx0 = Math.max(0, bx0); by0 = Math.max(0, by0); bx1 = Math.min(w, bx1); by1 = Math.min(h, by1)
      ctx.save()
      if (bx1 <= bx0 || by1 <= by0) { darkenOutside(ctx, mul, W, H, 0, 0, 0, 0); ctx.restore(); return }
      const md = mulI.data, ad = addI.data
      const flat = false   // always smoothed: flat cells read as a mistake, not as a style
      for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
        const i = (y * w + x) * 3, o = (y * w + x) * 4
        let r = acc[i], g = acc[i + 1], b = acc[i + 2]
        const m = Math.max(r, g, b)
        if (flat && m > 0) { const q = banded(m, 'banded', 0, 0) / m; r *= q; g *= q; b *= q }
        const R = mul[0] + r, G = mul[1] + g, B = mul[2] + b
        md[o] = Math.min(1, R) * 255; md[o + 1] = Math.min(1, G) * 255; md[o + 2] = Math.min(1, B) * 255; md[o + 3] = 255
        ad[o] = Math.max(0, R - 1) * 150; ad[o + 1] = Math.max(0, G - 1) * 150; ad[o + 2] = Math.max(0, B - 1) * 150; ad[o + 3] = 255
      }
      mulC.getContext('2d').putImageData(mulI, 0, 0, bx0, by0, bx1 - bx0, by1 - by0)
      addC.getContext('2d').putImageData(addI, 0, 0, bx0, by0, bx1 - bx0, by1 - by0)
      // the box of cells the lights reach, in from its rim by half a cell so
      // the smoothed stretch has a neighbour to lean on everywhere
      const sx = bx0 + 0.5, sy = by0 + 0.5, sw = bx1 - bx0 - 1, sh = by1 - by0 - 1
      const dx = (c0 + sx) * S - camX, dy = (r0 + sy) * S - camY
      darkenOutside(ctx, mul, W, H, dx, dy, dx + sw * S, dy + sh * S)
      ctx.imageSmoothingEnabled = !flat
      ctx.globalCompositeOperation = 'multiply'
      if (mul[0] < 1 || mul[1] < 1 || mul[2] < 1) ctx.drawImage(mulC, sx, sy, sw, sh, dx, dy, sw * S, sh * S)
      ctx.globalCompositeOperation = 'lighter'
      ctx.drawImage(addC, sx, sy, sw, sh, dx, dy, sw * S, sh * S)
      ctx.restore()
      ctx.imageSmoothingEnabled = false
      cores.apply({ ctx, camX, camY, lights: coresOf(lights), style })
    },
  }
}

// ---- C: the pixel lightmap --------------------------------------------------------
// The light worked out in JS for every pixel of the art (2 x 2 screen
// pixels) that a light reaches. Each light first looks round itself: BINS
// rays over the map's grid, each remembering how far it gets before a wall,
// and how far before a body. A pixel past the wall's mark gets nothing, one
// just past a body's mark gets as little as BODY_SHADE of it: walls, pillars
// and trees throw shadows that swing as the light flies by, and bodies and
// low things short ones. A standing thing is lit a cell deep (its face), and
// only FACE_BACK when the light is behind it. The sum goes into bands
// (world-anchored when dithered), then onto the frame: multiplied for the
// dark, and what is brighter than day dodged on, which brightens a thing by
// its own colour instead of laying haze over it.
//
// Kept cheap: a light sits on a pixel of the art, so a pixel's direction and
// distance from it come out of two tables made once (no atan2, no sqrt in the
// loop); lights that do not touch are worked and laid on in boxes of their
// own, and the dark between the boxes is one fill.
const BINS = 720, TAU = Math.PI * 2
const LR = 112, LN = 2 * LR + 1          // art pixels a light may reach, and the tables' side
const BIN_AT = new Uint16Array(LN * LN), DIST_AT = new Float32Array(LN * LN)
for (let ay = -LR; ay <= LR; ay++) for (let ax = -LR; ax <= LR; ax++) {
  const i = (ay + LR) * LN + ax + LR
  BIN_AT[i] = Math.floor((Math.atan2(ay, ax) + Math.PI) / TAU * BINS) % BINS
  DIST_AT[i] = 2 * Math.hypot(ax, ay)
}
const FALL_N = 256, FALL_AT = new Float32Array(FALL_N + 1)
for (let i = 0; i <= FALL_N; i++) FALL_AT[i] = fall(Math.min(1, (i / FALL_N) ** 2))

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

export function makePixels() {
  const cores = makeStamps()
  let bw = 0, bh = 0, acc = null, mulC = null, addC = null, mulG = null, addG = null, mulI = null, addI = null
  const wall = new Float32Array(BINS), body = new Float32Array(BINS), who = new Int16Array(BINS)

  // What the light at (lx, ly) meets, by direction. The hero's light is kept
  // while he stands still: the same place, reach and bodies give the same
  // marks, so the rays are not walked again.
  let kept = null
  const keepSig = (l, lx, ly, blockers) => {
    let sum = 0
    for (let i = 0; i < blockers.length; i++) sum += blockers[i].x * 3 + blockers[i].y * 7
    return `${lx},${ly},${l.r},${blockers.length},${sum}`
  }
  function look(l, lx, ly, solid, blockers) {
    if (l.kind === 'lantern') {
      const sig = keepSig(l, lx, ly, blockers)
      if (kept && kept.sig === sig) { wall.set(kept.wall); body.set(kept.body); who.set(kept.who); return }
      lookWork(l, lx, ly, solid, blockers)
      kept = { sig, wall: wall.slice(), body: body.slice(), who: who.slice() }
      return
    }
    lookWork(l, lx, ly, solid, blockers)
  }
  function lookWork(l, lx, ly, solid, blockers) {
    const { w, h, g } = solid
    const ox = lx / S, oy = ly / S, reach = l.r / S
    for (let k = 0; k < BINS; k++) {
      const a = (k + 0.5) / BINS * TAU - Math.PI, dx = Math.cos(a), dy = Math.sin(a)
      // a walk over the grid's lines (DDA) to the first tall cell
      let cx = Math.floor(ox), cy = Math.floor(oy)
      const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1
      const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity
      let tx = dx !== 0 ? ((dx > 0 ? cx + 1 - ox : ox - cx) * tdx) : Infinity
      let ty = dy !== 0 ? ((dy > 0 ? cy + 1 - oy : oy - cy) * tdy) : Infinity
      let t = 0, hit = reach + 2
      while (t < reach) {
        if (tx < ty) { t = tx; tx += tdx; cx += stepX } else { t = ty; ty += tdy; cy += stepY }
        if (cx < 0 || cy < 0 || cx >= w || cy >= h || g[cy * w + cx] === 1) { hit = t; break }
      }
      wall[k] = hit * S
      body[k] = Infinity
      who[k] = -1
    }
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i]
      if (b.e !== null && b.e === l.carrier) continue
      const dx = b.x - lx, dy = b.y - ly
      if (dx > l.r || dx < -l.r || dy > l.r || dy < -l.r) continue
      const d = Math.hypot(dx, dy)
      if (d > l.r || d < b.rad + 3) continue
      const mid = Math.atan2(dy, dx) + Math.PI, half = Math.asin(b.rad / d)
      const k0 = Math.floor((mid - half) / TAU * BINS), k1 = Math.ceil((mid + half) / TAU * BINS)
      for (let k = k0; k <= k1; k++) {
        const j = ((k % BINS) + BINS) % BINS
        if (d < body[j]) { body[j] = d; who[j] = i }
      }
    }
  }

  return {
    apply({ ctx, W, H, camX, camY, lights, blockers, scene, style, mul }) {
      const solid = scene.solid
      const isDark = mul[0] < 1 || mul[1] < 1 || mul[2] < 1
      // the buffer's pixels are the world's art pixels: its corner sits on an
      // even world px, a pixel or none left and above the view's
      const ox = Math.floor(camX / 2) * 2, oy = Math.floor(camY / 2) * 2
      const w = Math.ceil((camX + W - ox) / 2), h = Math.ceil((camY + H - oy) / 2)
      if (w !== bw || h !== bh) {
        bw = w; bh = h
        acc = new Float32Array(w * h * 3)
        mulC = makeCanvas(w, h); addC = makeCanvas(w, h)
        mulG = mulC.getContext('2d'); addG = addC.getContext('2d')
        mulI = mulG.createImageData(w, h); addI = addG.createImageData(w, h)
      }
      // each light on a pixel of the art, with the box of the buffer it reaches
      const boxes = []
      for (const l of lights) {
        const r = Math.min(l.r, LR * 2 - 2)
        const bx = Math.floor((l.x - ox) / 2), by = Math.floor((l.y - oy) / 2), br = Math.ceil(r / 2)
        const x0 = Math.max(0, bx - br), x1 = Math.min(w, bx + br + 1), y0 = Math.max(0, by - br), y1 = Math.min(h, by + br + 1)
        if (x1 > x0 && y1 > y0) boxes.push([x0, y0, x1, y1, [{ l, r, bx, by }]])
      }
      joinBoxes(boxes)
      ctx.save()
      if (isDark) {
        // the flat dark everywhere but in the boxes, in one fill
        ctx.globalCompositeOperation = 'multiply'
        ctx.fillStyle = `rgb(${mul.map(v => Math.round(v * 255)).join(',')})`
        ctx.beginPath()
        ctx.rect(0, 0, W, H)
        for (const [x0, y0, x1, y1] of boxes) {
          const dx0 = Math.max(0, ox + x0 * 2 - camX), dy0 = Math.max(0, oy + y0 * 2 - camY)
          const dx1 = Math.min(W, ox + x1 * 2 - camX), dy1 = Math.min(H, oy + y1 * 2 - camY)
          if (dx1 > dx0 && dy1 > dy0) ctx.rect(dx0, dy0, dx1 - dx0, dy1 - dy0)
        }
        ctx.fill('evenodd')
      }
      const md = mulI.data, ad = addI.data
      const ax0 = ox >> 1, ay0 = oy >> 1
      const smooth = style === 'smooth', dither = style === 'dither'
      for (const [ux0, uy0, ux1, uy1, own] of boxes) {
        for (let y = uy0; y < uy1; y++) acc.fill(0, (y * w + ux0) * 3, (y * w + ux1) * 3)
        for (const { l, r, bx, by } of own) {
          const lx = ox + bx * 2 + 1, ly = oy + by * 2 + 1
          const cr = l.rgb[0] / 255 * l.a, cg = l.rgb[1] / 255 * l.a, cb = l.rgb[2] / 255 * l.a
          look(l, lx, ly, solid, blockers)
          const br = Math.ceil(r / 2), fallK = FALL_N / r
          const x0 = Math.max(ux0, bx - br), x1 = Math.min(ux1, bx + br + 1), y0 = Math.max(uy0, by - br), y1 = Math.min(uy1, by + br + 1)
          const lightRow = ly / S
          for (let y = y0; y < y1; y++) {
            const wy = oy + y * 2 + 1, cy = wy >> 5
            const rowSolid = wy >= 0 && cy < solid.h ? cy * solid.w : -1
            const behind = lightRow < cy   // the light is north of this row of cells: a thing standing here shows its unlit side
            const lut = (y - by + LR) * LN + LR - bx
            let i = (y * w + x0) * 3
            for (let x = x0; x < x1; x++, i += 3) {
              const d = DIST_AT[lut + x]
              if (d >= r) continue
              const k = BIN_AT[lut + x]
              const wx = ox + x * 2 + 1
              const inSolid = rowSolid >= 0 && wx >= 0 && solid.g[rowSolid + (wx >> 5)] === 1
              // light goes a cell deep into what it meets, so its face is lit; past that, nothing
              if (d > wall[k] + (inSolid ? S * 1.05 : 0.5)) continue
              let f = FALL_AT[(d * fallK) | 0]
              if (inSolid) { if (behind) f *= FACE_BACK }
              else if (d > body[k] && d < body[k] + SHADOW_LEN) {
                const b = blockers[who[k]].box
                if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) f *= 1 - (1 - BODY_SHADE) * (1 - (d - body[k]) / SHADOW_LEN)
              }
              acc[i] += cr * f; acc[i + 1] += cg * f; acc[i + 2] += cb * f
            }
          }
        }
        for (let y = uy0; y < uy1; y++) {
          let i = (y * w + ux0) * 3, o = (y * w + ux0) * 4
          const pat = ((ay0 + y) & 3) * 4
          for (let x = ux0; x < ux1; x++, i += 3, o += 4) {
            let r = acc[i], g = acc[i + 1], b = acc[i + 2]
            const m = r > g ? (r > b ? r : b) : (g > b ? g : b)
            if (m > 0 && !smooth) {
              const q = Math.floor(m / BAND + (dither ? BAYER[pat + ((ax0 + x) & 3)] : 0.5)) * BAND / m
              r *= q; g *= q; b *= q
            }
            const R = mul[0] + r, G = mul[1] + g, B = mul[2] + b
            md[o] = R >= 1 ? 255 : R * 255; md[o + 1] = G >= 1 ? 255 : G * 255; md[o + 2] = B >= 1 ? 255 : B * 255; md[o + 3] = 255
            ad[o] = R > 1 ? (R - 1) * 120 : 0; ad[o + 1] = G > 1 ? (G - 1) * 120 : 0; ad[o + 2] = B > 1 ? (B - 1) * 120 : 0; ad[o + 3] = 255
          }
        }
        const sw = ux1 - ux0, sh = uy1 - uy0
        const dx = ox + ux0 * 2 - camX, dy = oy + uy0 * 2 - camY
        ctx.imageSmoothingEnabled = smooth
        if (isDark) {
          mulG.putImageData(mulI, 0, 0, ux0, uy0, sw, sh)
          ctx.globalCompositeOperation = 'multiply'
          ctx.drawImage(mulC, ux0, uy0, sw, sh, dx, dy, sw * 2, sh * 2)
        }
        addG.putImageData(addI, 0, 0, ux0, uy0, sw, sh)
        ctx.globalCompositeOperation = 'color-dodge'
        ctx.drawImage(addC, ux0, uy0, sw, sh, dx, dy, sw * 2, sh * 2)
      }
      ctx.restore()
      ctx.imageSmoothingEnabled = false
      cores.apply({ ctx, camX, camY, lights: coresOf(lights), style })
    },
  }
}
