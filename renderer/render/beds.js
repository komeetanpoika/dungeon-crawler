// The strand's own ground painted, dot by dot (data/strand-beds.js names the
// grounds). Each has one picture, 32 by 32 tiles, that repeats; the seven lie on
// one sheet (assets/kaleva/strand-grounds.png) and may be repainted. What the eye
// would catch repeating is no part of them and is worked out here where it lies:
// the large patches of a second tone and the depth of the sea; and so are the borders.
//
// A border runs through the middle between two tiles, ragged by a noise, the later
// ground of RANKS over the earlier. So it reaches some dots into a plain tile beside
// a bed, and the plain tile's ground as far into the bed. Seen from the south, high
// ground ends in one thin line but where it faces south (the sides of rock that is
// higher than that are pictures of their own, laid over this).
//
// A dot is a sixteenth of a tile, a colour a number as an image's data has it, 0 clear.
import { BEDS, RANKS, COLOURS } from '../data/strand-beds.js'
import { noise, rnd, ease } from '../pocket/strand-noise.js'
import { honest } from './tones.js'

export const SIDE = 512   // dots: how wide and how high each picture is
const M = SIDE - 1, ACROSS = 4, SHEET_W = ACROSS * SIDE, SHEET_H = 2 * SIDE

const [SEA, SHEET, WET, DRY, EARTH, SALT, GRASS, HEATH, ROCK] = RANKS.keys()
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))
const number = ([r, g, b]) => 255 << 24 | b << 16 | g << 8 | r
const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const C = Object.fromEntries(Object.entries(COLOURS).map(([k, list]) => [k, list.map(s => number(rgb(s)))]))

// The sea's colours: seven depths by five steps of ink, each as it is, lit by a stroke, by a
// swell, and a swell's crest. Its picture shows it at the third depth.
const [FOAM, CREST] = COLOURS.foam.map(rgb), PICTURED = 2
const seaColours = (k, i) => { const c = blend(rgb(COLOURS.sea[k]), rgb(COLOURS.ink[k]), i / 4); return [c, blend(c, FOAM, 0.42), blend(c, FOAM, 0.3), CREST].map(number) }
const SEAS = Int32Array.from(COLOURS.sea.flatMap((_, k) => [0, 1, 2, 3, 4].flatMap(i => seaColours(k, i))))
const [STILL, STROKE, SWELL, WHITE] = seaColours(PICTURED, 0), FROTH = number(blend(rgb(COLOURS.sea[0]), FOAM, 0.35))

// a ground's second tone: what it stands in for, how wide and high its patches are, their run of numbers, how few they are
const SECOND = { [SHEET]: [C.sheet[0], C.sheet[1], 66, 40, 33, 0.6], [WET]: [C.wet[1], C.wet[0], 84, 46, 11, 0.7], [HEATH]: [C.heath[1], C.heath[0], 70, 44, 73, 0.6] }
// the game's own grounds where they reach into a bed
const FLAT = { [DRY]: C.sand[0], [EARTH]: C.earth[1], [GRASS]: C.grass[1], [ROCK]: C.stone[0] }

// The pictures' dots, or null where the browser gives no true ones back (or the sheet is
// not what it should be): then the plain tiles are drawn. `makeCanvas(w, h)` an empty canvas.
export function readGrounds(img, makeCanvas) {
  try {
    if (img.width !== SHEET_W || img.height !== SHEET_H) throw new Error(`strand-grounds.png is ${img.width} x ${img.height}, not ${SHEET_W} x ${SHEET_H}`)
    const g = makeCanvas(SHEET_W, SHEET_H).getContext('2d', { willReadFrequently: true })
    if (!honest(g, 0, 0)) throw new Error('canvas readback does not return what was drawn')
    g.imageSmoothingEnabled = false
    g.drawImage(img, 0, 0)
    return { dots: new Int32Array(g.getImageData(0, 0, SHEET_W, SHEET_H).data.buffer) }
  } catch (e) {
    console.warn(`The strand's ground is drawn with plain tiles: ${e.message}`)
    return null
  }
}

// ---- the noise the borders and the sea are drawn by, in tables that repeat every SIDE dots ----
// adds `much` times a noise of nx by ny waves to the table, some rows a step
function* addWaves(table, nx, ny, seed, much) {
  const at = new Uint16Array(SIDE), part = new Float32Array(SIDE), rows = new Map()
  for (let x = 0; x < SIDE; x++) { const u = nx * x / SIDE; at[x] = Math.floor(u); part[x] = ease(u - at[x]) }
  const turn = (i, n) => Math.round(SIDE * ((i % n) / n)) % SIDE
  const rowOf = v => {
    let row = rows.get(v)
    if (!row) {
      const nodes = new Float32Array(nx + 1), down = turn(v, ny)
      for (let u = 0; u <= nx; u++) nodes[u] = rnd(turn(u, nx), down, seed) * much
      row = new Float32Array(SIDE)
      for (let x = 0; x < SIDE; x++) row[x] = nodes[at[x]] * (1 - part[x]) + nodes[at[x] + 1] * part[x]
      rows.set(v, row)
    }
    return row
  }
  for (let y = 0; y < SIDE; y++) {
    if (y % 32 === 0) yield
    const v = ny * y / SIDE, a = rowOf(Math.floor(v)), b = rowOf(Math.floor(v) + 1), q = ease(v - Math.floor(v))
    for (let x = 0, t = y * SIDE; x < SIDE; x++, t++) table[t] += a[x] * (1 - q) + b[x] * q
  }
  return table
}
const waves = f => Math.round(SIDE / f)
let made = null, making = null
function* tableSteps() {
  const middle = function* (list) { const t = new Float32Array(SIDE * SIDE).fill(-list.reduce((s, [, , , much]) => s + much / 2, 0)); for (const [fx, fy, seed, much] of list) yield* addWaves(t, waves(fx), waves(fy), seed, much); return t }
  const bytes = function* (f, seed) { const t = yield* addWaves(new Float32Array(SIDE * SIDE), waves(f), waves(f), seed, 255), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t[i]; return b }
  return {
    ragged: yield* middle([[23, 21, 6, 8], [7.5, 7.5, 3, 6], [2.6, 2.6, 4, 1.5]]), depth: yield* middle([[22, 15, 101, 0.9], [8, 6, 102, 0.3]]), ink: yield* middle([[26, 18, 103, 0.3]]),
    spray: yield* bytes(7, 111), surf: yield* bytes(6, 112), crumbs: yield* bytes(3.4, 113), strand: yield* bytes(5, 114), weed: yield* bytes(2.4, 116),
  }
}
// Some of the work on them, `ms` or so: true when they are there. Whoever paints before that has the rest done at once.
export function warmTables(ms = Infinity, now = () => performance.now()) {
  if (made) return true
  making ??= tableSteps()
  const t0 = now()
  do { const s = making.next(); if (s.done) { made = s.value; making = null; return true } } while (now() - t0 < ms)
  return false
}
const tables = () => { warmTables(); return made }

// by how many dots a border runs out of the middle between two tiles at the dot (X, Y) of the strand: what
// is laid along one (pocket/strand-sides.js) follows it
export const raggedAt = (X, Y) => tables().ragged[(Y & M) * SIDE + (X & M)]

// a noise on axes that lie askew to the tiles
const askew = (X, Y, fx, fy, seed) => noise((0.83 * X - 0.56 * Y) / fx + 90, (0.56 * X + 0.83 * Y) / fy + 90, seed)

// paint(field, x0, y0, w, h, out): the w x h tiles from (x0, y0) of a map into `out`, a Uint32Array
// of their dots, row by row; false, and `out` left alone, where there is nothing to paint.
// field: { rank(x, y), bed(x, y) } of a tile of the map (strand-beds.js); (dx, dy), what a tile's
// place is moved by to be the strand's own tile, which pictures, patches and sea lie by; and
// `sea` { w, h, depth, ink, calm }, for every tile of the strand 0..6, 0..1 and 0..1 (1: no stroke
// on it, and its depth's own colour throughout).
export function makePainter({ dots }) {
  let T = null   // (the tables, once there is something to paint)
  const picture = RANKS.map(n => { const i = BEDS.indexOf(n); return i < 0 ? -1 : Math.floor(i / ACROSS) * SIDE * SHEET_W + (i % ACROSS) * SIDE })
  // a tile's level: twice its rank, and one more for a bed; -1 for ground that is none of them
  let levels = new Int8Array(400)
  // the second tones of the box being painted, a number every eight dots: above 0 there is one
  const tone = {}
  let out, stride, X0, Y0, wide, sea
  const cl = (v, m) => (v < 0 ? 0 : v > m ? m : v)

  function tones(r, w, h) {
    const [, , fx, fy, seed, few] = SECOND[r], a = tone[r] = new Float32Array((2 * w + 1) * (2 * h + 1))
    for (let j = 0, k = 0; j <= 2 * h; j++) for (let i = 0; i <= 2 * w; i++, k++) a[k] = askew(X0 + i * 8, Y0 + j * 8, fx, fy, seed) - few
  }
  // is the dot (ox, oy) of the box in a patch?
  function second(a, ox, oy) {
    const u = (ox & 7) / 8, v = (oy & 7) / 8, k = (oy >> 3) * wide + (ox >> 3)
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + wide] * (1 - u) + a[k + wide + 1] * u) * v > 0
  }

  // 8 x 8 dots of one ground from (ox, oy) of the box
  function plainly(r, ox, oy) {
    const a = tone[r], X = X0 + ox, Y = Y0 + oy, px = picture[r] + (X & M)
    let all = false
    if (a) {
      const k = (oy >> 3) * wide + (ox >> 3), n = (a[k] > 0) + (a[k + 1] > 0) + (a[k + wide] > 0) + (a[k + wide + 1] > 0)
      if (n && n < 4) {
        const [from, to] = SECOND[r]
        for (let j = 0; j < 8; j++) for (let i = 0, p = px + (Y + j & M) * SHEET_W, o = (oy + j) * stride + ox; i < 8; i++, p++, o++) { const c = dots[p]; out[o] = c === from && second(a, ox + i, oy + j) ? to : c }
        return
      }
      all = n === 4
    }
    if (all) {
      const [from, to] = SECOND[r]
      for (let j = 0; j < 8; j++) for (let i = 0, p = px + (Y + j & M) * SHEET_W, o = (oy + j) * stride + ox; i < 8; i++, p++, o++) { const c = dots[p]; out[o] = c === from ? to : c }
    } else for (let j = 0; j < 8; j++) for (let i = 0, p = px + (Y + j & M) * SHEET_W, o = (oy + j) * stride + ox; i < 8; i++, p++, o++) out[o] = dots[p]
  }

  // The sea round one corner of the tiles: how deep, how dark, how still, between its four tiles.
  const S = { a: 0, b: 0, d: 0, e: 0, ia: 0, ib: 0, id: 0, ie: 0, inky: false, still: 0, ca: 0, cb: 0, cd: 0, ce: 0, city: false }
  function seaRound(X, Y) {   // (X, Y) the strand's tile south-east of the corner
    const { w, h, depth, ink, calm } = sea, l = cl(X - 1, w - 1), r = cl(X, w - 1), u = cl(Y - 1, h - 1) * w, v = cl(Y, h - 1) * w
    S.a = depth[u + l]; S.b = depth[u + r]; S.d = depth[v + l]; S.e = depth[v + r]
    S.ia = ink[u + l]; S.ib = ink[u + r]; S.id = ink[v + l]; S.ie = ink[v + r]
    S.inky = S.ia > 0.02 || S.ib > 0.02 || S.id > 0.02 || S.ie > 0.02
    S.ca = S.still = calm[u + l]; S.cb = calm[u + r]; S.cd = calm[v + l]; S.ce = calm[v + r]
    S.city = S.ca > 0.9 || S.cb > 0.9 || S.cd > 0.9 || S.ce > 0.9
  }
  // how dark, 0..4, at (u, v) between the four
  function inkAt(u, v, t) {
    const q = (S.ia * (1 - u) + S.ib * u) * (1 - v) + (S.id * (1 - u) + S.ie * u) * v
    return q > 0.02 ? cl(Math.round((q + T.ink[t]) * 4), 4) : 0
  }
  function seaDot(c, u, v, t) {
    let s = c === STILL ? 0 : c === STROKE ? 1 : c === SWELL ? 2 : c === WHITE ? 3 : -1
    if (s < 0) return c
    let rough = T.depth[t]
    if (S.city) {   // (beside the city's water, which is one colour, the strand's is as still)
      const calm = (S.ca * (1 - u) + S.cb * u) * (1 - v) + (S.cd * (1 - u) + S.ce * u) * v
      if (calm > 0.95) s = 0
      if (calm > 0.9) rough *= Math.max(0, 10 * (1 - calm))
    }
    const k = cl(Math.floor((S.a * (1 - u) + S.b * u) * (1 - v) + (S.d * (1 - u) + S.e * u) * v + rough), 6)
    if (s === 1 ? k < 1 : k < 3 || S.still >= 0.45) s = 0
    return SEAS[(k * 5 + (S.inky ? inkAt(u, v, t) : 0)) * 4 + s]
  }
  // 8 x 8 dots of sea; (iu, iv) where they lie in the square between the four tiles' middles
  function openSea(ox, oy, iu, iv) {
    const X = X0 + ox, Y = Y0 + oy, px = picture[SEA] + (X & M)
    for (let j = 0; j < 8; j++) {
      const row = (Y + j & M), v = (iv + j + 0.5) / 16
      for (let i = 0, p = px + row * SHEET_W, t = row * SIDE + (X & M), o = (oy + j) * stride + ox; i < 8; i++, p++, t++, o++) out[o] = seaDot(dots[p], (iu + i + 0.5) / 16, v, t)
    }
  }

  // 8 x 8 dots where grounds meet: `own` the level of the tile they are of, a b d e those of the four round
  // the corner, north-west, north-east, south-west, south-east. Whether anything was painted.
  const up = [0, 0, 0], west = new Float64Array(3), east = new Float64Array(3)
  function meeting(own, a, b, d, e, ox, oy, iu, iv) {
    const low = Math.min(a, b, d, e), here = [a, b, d, e], X = X0 + ox, Y = Y0 + oy
    // the levels that lie over the lowest, from the lowest up
    let n = 0
    for (let least = low; ;) { let next = 99; for (const l of here) if (l > least && l < next) next = l; if (next === 99) break; up[n++] = least = next }
    let rock = n
    if (low >> 1 < ROCK) while (rock && up[rock - 1] >> 1 === ROCK) rock--
    let did = false
    for (let j = 0; j < 8; j++) {
      const row = (Y + j & M), v = (iv + j + 0.5) / 16
      for (let l = 0; l < n; l++) { const L = up[l]; west[l] = 16 * ((a >= L ? 1 - v : 0) + (d >= L ? v : 0) - 0.5); east[l] = 16 * ((b >= L ? 1 - v : 0) + (e >= L ? v : 0) - 0.5) }
      for (let i = 0, o = (oy + j) * stride + ox; i < 8; i++, o++) {
        const x = (X + i) & M, t = row * SIDE + x, u = (iu + i + 0.5) / 16, rag = T.ragged[t]
        // how many dots inside each of them this one lies, about; `on` the ground it is of
        let k = -1, on = low, inside = 0
        while (k + 1 < n) { const m = west[k + 1] * (1 - u) + east[k + 1] * u + rag; if (m <= 0) break; k++; on = up[k]; inside = m }
        let c = 0
        // one thin line where rock ends: any dot with rock beside it
        if (rock < n && k < rock) {
          const L = up[rock], m = west[rock] * (1 - u) + east[rock] * u, dy = ((d >= L) - (a >= L)) * (1 - u) + ((e >= L) - (b >= L)) * u, dx = (east[rock] - west[rock]) / 16
          if (m + rag > -9 && (m + dx + T.ragged[row * SIDE + (x + 1 & M)] > 0 || m - dx + T.ragged[row * SIDE + (x - 1 & M)] > 0 || m + dy + T.ragged[(row + 1 & M) * SIDE + x] > 0 || m - dy + T.ragged[(row - 1 & M) * SIDE + x] > 0)) c = C.line[0]
        }
        for (let l = n - 1; !c && l > k; l--) if (up[l] >> 1 !== on >> 1) c = beside(on >> 1, up[l] >> 1, -(west[l] * (1 - u) + east[l] * u + rag), faces(up[l], a, b, d, e, u), u, v, t, X + i, Y + j)
        if (!c && k >= 0) c = rim(on, low >> 1, inside, faces(on, a, b, d, e, u))
        if (!c) {
          if (on === own && !(own & 1)) continue
          const r = on >> 1
          if (r === SEA) c = seaDot(dots[picture[SEA] + row * SHEET_W + x], u, v, t)
          else if (!(on & 1)) c = FLAT[r]
          else { c = dots[picture[r] + row * SHEET_W + x]; if (tone[r] && c === SECOND[r][0] && second(tone[r], ox + i, oy + j)) c = SECOND[r][1] }
        }
        out[o] = c
        did = true
      }
    }
    return did
  }
  // does the higher ground here lie to the north, so that what one sees of it faces us?
  const faces = (L, a, b, d, e, u) => ((d >= L) - (a >= L)) * (1 - u) + ((e >= L) - (b >= L)) * u <= -0.35
  // a dot of ground `on`, `q` dots before the edge of the higher ground `r`: its colour, or 0 for none of its own
  function beside(on, r, q, facing, u, v, t, X, Y) {
    if (on === SEA) {
      if (r === ROCK) return facing && q < 3.4 && T.spray[t] > 102 ? C.foam[0] : 0
      if (r === SHEET) return q < 1.6 ? FROTH : 0
      // surf: a white line that breaks, and paler water behind it
      const open = 1 - S.still
      if (q < 1.7 + 1.1 * open) return C.foam[T.surf[t] > 255 * (0.22 + 0.2 * S.still) ? 0 : 1]
      return q < 3.6 + open ? SEAS[(S.inky ? inkAt(u, v, t) : 0) * 4] : 0
    }
    if (r === ROCK) return facing && q < 3 ? (on === SHEET || on === WET ? C.wet[3] : on === DRY ? C.dry[3] : on === SALT ? C.salt[3] : on === GRASS ? C.grass[2] : C.heath[3]) : 0
    if (on === SHEET) return q < 1.3 ? C.wet[3] : 0
    if (r === GRASS || r === HEATH) return q < 1.8 ? (on === WET ? C.wet[3] : on === EARTH ? C.earth[2] : on === SALT ? C.salt[3] : on === GRASS ? C.grass[2] : C.dry[3]) : 0
    if (r === DRY) return q < 1.5 ? C.wet[2] : q < 7 && q > 2.4 + T.strand[t] / 127 && weedy(t, X, Y) ? C.weed[T.weed[t] > 127 ? 0 : 1] : 0
    if (r === SALT) return q < 1.2 ? C.salt[3] : q < 8 && T.crumbs[t] > 204 ? C.salt[1] : 0
    return 0
  }
  // the line of weed the last high water left: here and there along the sand
  const weedy = (t, X, Y) => T.weed[t] > 107 && askew(X, Y, 60, 60, 115) > 0.56
  // a dot of `on` itself, `q` dots inside its edge, `low` the lowest ground it lies on there
  function rim(on, low, q, facing) {
    const r = on >> 1
    if (low === r) return 0
    if (r === WET) return q < 2.6 ? C.wet[low === SEA ? 3 : 2] : 0
    if (r === DRY) return q < 1.4 ? (on & 1 ? C.dry[2] : C.sand[1]) : 0
    if (r === GRASS || r === HEATH) { const c = r === GRASS ? C.grass : C.heath; return q < 1.7 ? c[3] : q < 3 ? c[2] : 0 }
    if (r === ROCK) return facing && q < 2 && on & 1 ? C.rock[0] : 0
    if (r === SALT) return facing && q < 1.6 ? C.salt[0] : 0
    return 0
  }

  return function paint(field, x0, y0, w, h, into) {
    const sw = w + 2
    if (levels.length < sw * (h + 2)) levels = new Int8Array(sw * (h + 2))
    let beds = 0
    for (let y = 0, k = 0; y < h + 2; y++) for (let x = 0; x < sw; x++, k++) {
      const r = field.rank(x0 + x - 1, y0 + y - 1), bed = r >= 0 && !!field.bed(x0 + x - 1, y0 + y - 1)
      levels[k] = r < 0 ? -1 : 2 * r + bed
      if (bed) beds |= 1 << r
    }
    if (!beds) return false
    T ??= tables()
    out = into; stride = w * 16; wide = 2 * w + 1; X0 = (x0 + field.dx) * 16; Y0 = (y0 + field.dy) * 16; sea = field.sea
    for (const r of [SHEET, WET, HEATH]) if (beds >> r & 1) tones(r, w, h); else tone[r] = null
    out.fill(0, 0, stride * h * 16)
    let did = false
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y + 1) * sw + x + 1, own = levels[k]
      if (own < 0) continue
      const bed = own & 1
      for (let q = 0; q < 4; q++) {
        // the quarter of the tile, and the three tiles round its corner: one that is none of the grounds is taken for
        // this one, and beside a plain tile another plain one (where those two meet the game has its own edge)
        const right = q & 1, down = q >> 1, sx = right ? 1 : -1, sy = down ? sw : -sw, ox = x * 16 + right * 8, oy = y * 16 + down * 8
        let side = levels[k + sx], over = levels[k + sy], far = levels[k + sx + sy]
        if (side < 0 || !(bed | side & 1)) side = own
        if (over < 0 || !(bed | over & 1)) over = own
        if (far < 0 || !(bed | far & 1)) far = own
        const alone = side === own && over === own && far === own
        if (alone && !bed) continue
        const wet = own >> 1 === SEA || side >> 1 === SEA || over >> 1 === SEA || far >> 1 === SEA, iu = right ? 0 : 8, iv = down ? 0 : 8
        if (wet) seaRound(x0 + x + field.dx + right, y0 + y + field.dy + down)
        if (alone) { if (wet) openSea(ox, oy, iu, iv); else plainly(own >> 1, ox, oy); did = true; continue }
        // north-west, north-east, south-west, south-east of the corner
        const a = right ? (down ? own : over) : down ? side : far, b = right ? (down ? side : far) : down ? own : over
        const d = right ? (down ? over : own) : down ? far : side, e = right ? (down ? far : side) : down ? over : own
        if (meeting(own, a, b, d, e, ox, oy, iu, iv)) did = true
      }
    }
    return did
  }
}
