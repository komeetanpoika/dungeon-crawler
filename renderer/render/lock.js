// The lock of the copper bowl in the dark (pocket/kaleva-bowl.js says how dark
// it is, which of its three fires burn and how strongly): the lit bowls and
// their flames, and over the night the warm light on it, the sparks out of the
// seam round the door and the eagle's eyes. It all lies on the lock's own
// pictures (data/monuments.js), so it is measured in their art pixels: the
// lock's picture has the middle of the door, which is the middle of its tile,
// at DOOR. test/lock.test.js holds the boxes below to the pictures, and
// `npm run lay-land` says so when the lock is painted anew and they no longer fit.
import { SQUARE } from './sheet.js'
import { seeKey } from './see-behind.js'
import { groundCam } from './frame-budget.js'

const DOOR = { x: 328, y: 360 }
const FULL = 0.85        // the night at full dark (systems/weather.js)
// lock-fire.png: the lit bowl, its foot on the ground at `foot`, of which only
// the embers differ from the cold one that is drawn already; then six flames
const BOWL = { foot: { x: 18, y: 37 }, x: 0, y: 11, w: 36, h: 9 }
const FLAME = { x: 36, w: 26, h: 34, n: 6, up: 20 }   // `up`: from the bowl's foot to the flame's
const FOOT = 7           // from the middle of a stand's tile down to its foot
const LIT = 0.25         // how strong a fire has to be for its embers to show
// what a flame hides of whoever is behind it: two boxes on its picture (its
// middle line, half its width; rows), narrow over wide, down to its bowl's rim
const COVER = [{ half: 4, y0: 4, y1: 16 }, { half: 7.5, y0: 16, y1: 27 }]
// The light the lock adds to the night (lockLight), each at its strongest:
// lock-bloom.png, the seam's own glow, four art pixels a pixel, black where it
// adds nothing, of which this box shows; and a wide warm light on the door's
// middle and one on every fire, `r` tiles far
const BLOOM = { x: 50, y: 67, w: 61, h: 42, by: 4 }
const DOOR_LIGHT = { r: 6, alpha: 0.12, tone: '255,190,90' }
const FIRE_LIGHT = { r: 5.3, alpha: 0.24, tone: '255,160,60', up: 15 }   // `up`: art px over the middle of the stand's tile
const FIRE_STEPS = 32    // a fire's strength as the kept light is painted
const HALO = { r: 1.6, alpha: 0.16, play: 0.04 }   // the small light that flickers round a flame
const EYES = [[320, 99, 3, 1], [334, 99, 3, 1], [321, 100, 1, 1], [335, 100, 1, 1], [322, 101, 1, 1], [334, 101, 1, 1]], EYE = '#ffd46b'
const FLAT = 0.84        // the bowl is seen from above and aslant: a circle's height to its width
const SPARKS = Array.from({ length: 34 }, (_, i) => ({ a: i * 2.399, r: 50 + i * 37 % 13, from: i * 0.618 % 1, speed: 0.22 + i * 0.37 % 0.2, color: i * 0.618 % 1 > 0.6 ? '#fff6cf' : '#ffc04d' }))

// What of all this is measured off the painting: tools/pocket/monuments.mjs
// lightOff says when the two have come apart.
export const MEASURED = { door: DOOR, foot: FOOT, bowl: BOWL, flame: FLAME, eyes: EYES, eye: EYE }

// What of the lock shines through the night whole, the gold of the seam and of
// the cracks, as render/weather.js wants it (makeWeatherLayer `shines`).
export const lockShine = art => ({ img: art.shine, sx: 200, sy: 271, sw: 243, sh: 162, x: DOOR.x, y: DOOR.y, r: 8.5 })

// The flames as render/see-behind.js wants them (`more`): whoever stands behind
// one is seen through it, and it goes see-through with the stand it burns on.
export function lockFlames(lock, map, S) {
  const p = S / SQUARE, out = []
  for (const { x, y, a, seen } of lock.fires) {
    if (!seen || a <= LIT) continue
    const X = x * S + S / 2, top = y * S + S / 2 + (FOOT - FLAME.up - FLAME.h * a) * p, thing = map[y - 1]?.[x]?.thing
    for (const c of COVER) out.push({ x0: X - c.half * p, y0: top + c.y0 * a * p, x1: X + c.half * p, y1: top + c.y1 * a * p, thing })
  }
  return out
}

// The fires that burn, over the people and under the night: each on its cold
// stand, as see-through as that is (`see`: render/see-behind.js), its flame as
// high as it is strong. `t` is the map's own clock, seconds.
export function drawLockFires(ctx, lock, art, { camX, camY }, S, see, t) {
  const p = S / SQUARE, gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  lock.fires.forEach(({ x, y, a, seen }, i) => {
    if (!seen || a <= 0.02) return
    const X = x * S + S / 2 - gx, Y = y * S + S / 2 + FOOT * p - gy   // its foot on the screen
    ctx.globalAlpha = see?.get(seeKey(x, y - 1)) ?? 1
    if (a > LIT) ctx.drawImage(art.fire, BOWL.x, BOWL.y, BOWL.w, BOWL.h, X - BOWL.foot.x * p, Y - (BOWL.foot.y - BOWL.y) * p, BOWL.w * p, BOWL.h * p)
    const half = Math.round(FLAME.w / 2 * (0.6 + 0.4 * a)), h = Math.round(FLAME.h * a), frame = Math.floor(t * 9 + i * 2) % FLAME.n
    ctx.drawImage(art.fire, FLAME.x + FLAME.w * frame, 0, FLAME.w, FLAME.h, X - half * p, Y - (FLAME.up + h) * p, 2 * half * p, h * p)
  })
  ctx.globalAlpha = 1
}

// What glows of itself, over the night: the light on the door and round the
// fires, breathing; the small one that plays round each flame; the eagle's
// eyes; and the sparks, which are seen without the dark too. Only where `map` is
// explored. `look` is the night's (systems/weather.js); the light is kept on
// `layer`, the weather's (render/weather.js), as the night's own mask is.
export function drawLockGlow(ctx, lock, art, { camX, camY }, S, look, map, see, layer) {
  const p = S / SQUARE, gx = groundCam(ctx, camX), gy = groundCam(ctx, camY), { t } = look
  const X0 = lock.x * S + S / 2 - DOOR.x * p - gx, Y0 = lock.y * S + S / 2 - DOOR.y * p - gy   // the picture's corner on the screen
  const tile = (x, y) => [lock.x + Math.floor(x / SQUARE) - Math.floor(DOOR.x / SQUARE), lock.y + Math.floor(y / SQUARE) - Math.floor(DOOR.y / SQUARE)]
  const seen = (x, y) => { const [c, r] = tile(x, y); return !!map[r]?.[c]?.explored }
  const dark = Math.min(1, look.dark / FULL)
  if (dark > 0) {
    const light = lockLight(layer, lock, art, S, map)
    ctx.globalCompositeOperation = 'lighter'
    if (light) {
      ctx.globalAlpha = dark * (0.9 + 0.1 * Math.sin(1.3 * t))
      ctx.drawImage(light.canvas, light.x * S - gx, light.y * S - gy)
      ctx.globalAlpha = 1
    }
    for (const f of lock.fires) {
      if (!f.seen || f.a <= 0.02) continue
      const x = f.x * S + S / 2 - gx, y = f.y * S + S / 2 + (FOOT - 28) * p - gy
      roundLight(ctx, x, y, HALO.r * S, '255,170,70', (HALO.alpha + HALO.play * Math.sin(9 * t + f.x)) * dark * f.a)
    }
    ctx.globalCompositeOperation = 'source-over'
    if (seen(EYES[0][0], EYES[0][1])) {
      ctx.globalAlpha = dark * (see?.get(seeKey(...tile(EYES[0][0], EYES[0][1]))) ?? 1)
      ctx.fillStyle = EYE
      for (const [x, y, w, h] of EYES) ctx.fillRect(X0 + x * p, Y0 + y * p, w * p, h * p)
    }
  }
  for (const s of SPARKS) {
    const q = (t * s.speed + s.from) % 1
    const x = Math.round(DOOR.x + Math.cos(s.a) * s.r + Math.sin(t + s.a) * 2), y = Math.round(DOOR.y + Math.sin(s.a) * s.r * FLAT - q * 46)
    if (!seen(x, y)) continue
    ctx.globalAlpha = Math.sin(q * Math.PI) * (0.25 + 0.65 * dark)
    ctx.fillStyle = s.color
    ctx.fillRect(X0 + x * p, Y0 + y * p, p, p)
  }
  ctx.globalAlpha = 1
}

function roundLight(ctx, x, y, r, tone, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${tone},${alpha})`)
  g.addColorStop(1, `rgba(${tone},0)`)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
}

// The light the lock adds to the night, all of it in one picture, a window px
// to a px, kept on the layer from frame to frame: { canvas, x, y }, (x, y) the
// tile of its corner; null while he has seen none of what it lies on. Drawn
// light by light it was near half of a frame there on a software canvas. It is
// painted anew when a fire has changed by a step, or when he sees more of the
// place: over what he has not seen it holds nothing.
function lockLight(layer, lock, art, S, map) {
  const p = S / SQUARE, lights = [{ ...DOOR_LIGHT, x: lock.x * S + S / 2, y: lock.y * S + S / 2 }]
  for (const f of lock.fires) {
    const a = f.seen ? Math.round(f.a * FIRE_STEPS) / FIRE_STEPS : 0
    if (a > 0) lights.push({ ...FIRE_LIGHT, alpha: FIRE_LIGHT.alpha * a, x: f.x * S + S / 2, y: f.y * S + S / 2 - FIRE_LIGHT.up * p })
  }
  const bloom = { x: lights[0].x + (BLOOM.x * BLOOM.by - DOOR.x) * p, y: lights[0].y + (BLOOM.y * BLOOM.by - DOOR.y) * p, w: BLOOM.w * BLOOM.by * p, h: BLOOM.h * BLOOM.by * p }
  // whole tiles round all of it
  const x0 = Math.floor(Math.min(bloom.x, ...lights.map(l => l.x - l.r * S)) / S), x1 = Math.ceil(Math.max(bloom.x + bloom.w, ...lights.map(l => l.x + l.r * S)) / S)
  const y0 = Math.floor(Math.min(bloom.y, ...lights.map(l => l.y - l.r * S)) / S), y1 = Math.ceil(Math.max(bloom.y + bloom.h, ...lights.map(l => l.y + l.r * S)) / S)
  let seen = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (map[y]?.[x]?.explored) seen++
  if (!seen) return null
  const kept = layer.lockLight ??= { canvas: layer.createCanvas(), key: null, map: null, art: null, x: 0, y: 0 }
  const key = [S, x0, y0, x1, y1, seen, ...lights.map(l => l.alpha)].join()
  if (kept.key === key && kept.map === map && kept.art === art) return kept
  Object.assign(kept, { key, map, art, x: x0, y: y0 })
  const w = (x1 - x0) * S, h = (y1 - y0) * S, { canvas } = kept
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, w, h)
  c.globalCompositeOperation = 'lighter'
  c.imageSmoothingEnabled = true
  c.drawImage(art.bloom, BLOOM.x, BLOOM.y, BLOOM.w, BLOOM.h, bloom.x - x0 * S, bloom.y - y0 * S, bloom.w, bloom.h)
  for (const l of lights) roundLight(c, l.x - x0 * S, l.y - y0 * S, l.r * S, l.tone, l.alpha)
  c.globalCompositeOperation = 'source-over'
  if (seen < (x1 - x0) * (y1 - y0)) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!map[y]?.[x]?.explored) c.clearRect((x - x0) * S, (y - y0) * S, S, S)
  return kept
}
