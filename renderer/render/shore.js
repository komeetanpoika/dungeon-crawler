// What moves on the strand (pocket/kaleva-shore.js says where it is), drawn: under the people the
// whirl off the pier, the seals and the gulls that stand; over them the gulls in the air and the
// flame on the tower. Only where he sees it, but all of it while an ebb shows him the land from
// above. On the ground's own dots.
import { groundCam } from './frame-budget.js'
import { seeKey } from './see-behind.js'
import { flockSprites } from '../wilds/city/fx.js'
import { THINGS, FIRE, thingSquare } from '../data/strand-things.js'
import { COLOURS } from '../data/strand-beds.js'

const T = 16                          // dots a tile
const FLAMES = 8                      // pictures of the flame a second
const ON_GROUND = 0.05                // tiles up: a bird higher than this flies
const REMEMBERED = 0.5                // how strongly a flame shows on a tower he has seen, but does not see now

// `cam`: { camX, camY, w, h, map, sprites, see, all }: the view's corner and size, px; the land's cells;
// how see-through what stands over somebody is (see-behind.js); `all`: whether he sees all there is.
const seenBy = ({ map, all }) => (x, y) => all || !!map[y]?.[x]?.visible
const inView = ({ camX, camY, w, h }, S, x0, y0, x1, y1) => x1 * S > camX && x0 * S < camX + w && y1 * S > camY && y0 * S < camY + h

export function drawShore(ctx, shore, cam, S) {
  drawWhirl(ctx, shore.whirl, cam, S)
  for (const seal of shore.seals) drawSeal(ctx, seal, cam, S)
  for (const b of birdsOf(shore, cam, S)) if (b.alt <= ON_GROUND) drawBird(ctx, b, cam, S)
}

export function drawShoreAir(ctx, shore, cam, S) {
  for (const [X, Y] of shore.fires) drawFlame(ctx, X, Y, shore.t, cam, S)
  for (const b of birdsOf(shore, cam, S)) if (b.alt > ON_GROUND) {
    ctx.fillStyle = 'rgba(30,30,40,0.22)'
    ctx.fillRect(Math.round(b.X * S - cam.camX) + S / 2 - 4, Math.round(b.Y * S - cam.camY) + S - 5, 8, 3)
    drawBird(ctx, b, cam, S)
  }
}

// ---- gulls ----
const VIEW = {}, BIRDS = []
function birdsOf({ gulls }, cam, S) {
  VIEW.X0 = cam.camX / S - 1; VIEW.X1 = (cam.camX + cam.w) / S; VIEW.Y0 = cam.camY / S - 1; VIEW.Y1 = (cam.camY + cam.h) / S
  const seen = seenBy(cam)
  return flockSprites(gulls, VIEW, BIRDS).filter(b => seen(Math.round(b.X), Math.round(b.Y)))
}
function drawBird(ctx, b, { camX, camY, sprites }, S) {
  const img = sprites[b.name], x = Math.round(b.X * S - camX), y = Math.round((b.Y - b.alt) * S - camY)
  if (!img) return
  if (!b.flip) { ctx.drawImage(img, x, y, S, S); return }
  ctx.save(); ctx.translate(x + S, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, S, S); ctx.restore()
}

// ---- seals ----
// On its way it hops over the rock to the water, its nose before it; there it goes under, a ring of foam round it.
const UNDER = 0.75                    // of `out`: from here on it sinks
function drawSeal(ctx, { id, x, y, to, out, down }, cam, S) {
  if (out >= 1) return
  const { w, h } = THINGS[id], p = S / T, way = Math.min(1, out / UNDER), sunk = Math.max(0, (out - UNDER) / (1 - UNDER))
  const X = x + (to[0] + 0.5 - w / 2 - x) * way, Y = y + (to[1] + 1 - h - y) * way
  if (!inView(cam, S, X, Y, X + w, Y + h) || !seenBy(cam)(Math.floor(X + w / 2), Math.floor(Y + h - 0.5))) return
  const east = (to[0] + 0.5 > x + w / 2) === down, turned = out ? id.replace(/m$/, '') + (east ? '' : 'm') : id
  const [col, row] = THINGS[turned].at, { sheet, sx, sy } = cam.sprites[thingSquare(col, row)] ?? {}
  if (!sheet) return
  const rows = Math.round(h * T * (1 - sunk)), hop = way < 1 ? Math.round(3 * Math.abs(Math.sin(way * Math.PI * 4))) : 0
  const left = Math.round(X * T) * p - groundCam(ctx, cam.camX), top = (Math.round(Y * T) - hop) * p - groundCam(ctx, cam.camY)
  if (rows) ctx.drawImage(sheet, sx, sy, w * T, rows, left, top + (h * T - rows) * p, w * S, rows * p)
  if (!sunk) return
  const wide = Math.round(14 + 12 * sunk), mid = left + w * S / 2, line = top + (h * T - 5) * p
  ctx.fillStyle = COLOURS.foam[0]
  for (const [a, b, n] of [[-wide, 0, 7], [wide - 7, 0, 7], [-wide + 6, 3, 9], [wide - 15, 3, 9], [-5, 4, 10]]) ctx.fillRect(mid + a * p, line + b * p, n * p, p)
}

// ---- the whirl ----
// One line that winds in on a dark eye, broken where the water swallows its foam; it turns inwards.
const WINDS = 5, EYE = [8, 5], IN = 12, APART = 13, FLAT = 0.6   // turns of the line; half the eye, dots; how far from the middle it ends, from one turn to the next; how much lower than wide
const STROKES = (() => {
  const out = []
  for (let a = 0; a < WINDS * 2 * Math.PI;) {
    const r = IN + APART * a / (2 * Math.PI), broken = Math.sin(a * 2.2 + 0.6) + 0.8 * Math.sin(a * 3.7 + 2) + 0.5 * Math.sin(a * 0.9)
    if (broken > -0.35) out.push({ a, r, wide: r < 40 ? 3 : 2, colour: r < 38 ? COLOURS.foam[0] : r < 54 ? COLOURS.foam[1] : COLOURS.ink[1] })
    a += 2 / r
  }
  return out
})()
function drawWhirl(ctx, { x, y, a: turn, s }, cam, S) {
  if (!s) return
  const p = S / T, far = IN + APART * WINDS + 3
  if (!inView(cam, S, x + 0.5 - far / T, y + 0.5 - far / T, x + 0.5 + far / T, y + 0.5 + far / T)) return
  const seen = seenBy(cam), X = x * T + T / 2, Y = y * T + T / 2, gx = groundCam(ctx, cam.camX), gy = groundCam(ctx, cam.camY)
  const dash = (u, v, wide, colour) => {
    if (!seen(u >> 4, v >> 4) || !seen(u + wide - 1 >> 4, v >> 4)) return
    ctx.fillStyle = colour
    ctx.fillRect(u * p - gx, v * p - gy, wide * p, p)
  }
  ctx.globalAlpha = s   // (running down it fades into the water)
  for (let v = -EYE[1]; v <= EYE[1]; v++) { const half = Math.round(EYE[0] * Math.sqrt(1 - (v / (EYE[1] + 0.5)) ** 2)); dash(X - half, Y + v, half, COLOURS.ink[6]); dash(X, Y + v, half, COLOURS.ink[6]) }
  for (const { a, r, wide, colour } of STROKES) dash(Math.round(X + Math.cos(a + turn) * r), Math.round(Y + Math.sin(a + turn) * r * FLAT), wide, colour)
  ctx.globalAlpha = 1
}

// ---- the flame ----
function drawFlame(ctx, X, Y, t, cam, S) {
  const { at: [col, row], n, w, h } = FIRE, p = S / T, x = X >> 4, y = Y >> 4
  if (!inView(cam, S, x - w, y - h, x + w, y + 1) || !(cam.all || cam.map[y]?.[x]?.explored)) return
  const { sheet, sx, sy } = cam.sprites[thingSquare(col + w * (Math.floor(t * FLAMES) % n), row)] ?? {}
  if (!sheet) return
  ctx.globalAlpha = (cam.see?.get(seeKey(x, y)) ?? 1) * (seenBy(cam)(x, y) ? 1 : REMEMBERED)
  ctx.drawImage(sheet, sx, sy, w * T, h * T, (X - w * T / 2) * p - groundCam(ctx, cam.camX), (Y - h * T) * p - groundCam(ctx, cam.camY), w * S, h * S)
  ctx.globalAlpha = 1
}
