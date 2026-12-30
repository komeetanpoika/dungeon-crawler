// The ebb of the strand as it is drawn (when it comes, how long it lasts, where the view is:
// pocket/kaleva-ebb.js). While one runs its own pictures stand for the tile layer's: the
// land before it and the land after it, laid ahead in pieces of 16 x 16 cells, a dot of the
// art a pixel. Every frame they are put together dot by dot: the old land, the new one where
// the edge of the sea has passed, foam along the edge; what people walk under the same way,
// to go over them; and that is blown up on whole device pixels. What is not seen yet and the
// fog lie over it for the first half second and the last.
//
// The pieces are kept as plain numbers in the page's memory (a canvas on a graphics card would have to be
// read back, and is blank for good when a browser loses its card), so they are made on
// canvases of the page's own (sprites.js cpuCanvas).
import { makeTileLayer, CHUNK } from './tile-layer.js'
import { groundCam } from './frame-budget.js'
import { seeKey } from './see-behind.js'
import { honest } from './tones.js'
import { CELL, BOX, REACH } from '../scenery/place.js'
import { rnd, ease } from '../pocket/strand-noise.js'
import { seaViews, fieldOf, wayOf, workTide } from '../pocket/kaleva-tide.js'
import { whenOf, fallen, WAIT } from '../pocket/kaleva-ebb.js'
import { takeDirtyTiles } from '../systems/tile-dirty.js'

export const FOAM = [0xf7, 0xfc, 0xfb]
const FOAM_DOT = (255 << 24 | FOAM[2] << 16 | FOAM[1] << 8 | FOAM[0]) >>> 0
const SIDE = CHUNK * CELL
// The edge is ragged: by this much it passes a dot sooner or later than its tile, and foam lies on the dots it
// passes between these two.
const BAND = 0.075, FOAMS = [-0.004, 0.011]
const FADE = 0.5   // seconds the fog takes to thin out, and to close
// How far past the edge of the view its pieces are laid, in tiles; a piece of the view's way, in tiles.
const PAST = 2, STEP = 3
// How many frames are put together before the first that is seen.
const TRIES = 8

// The rag of the edge, a number for every dot of 128 x 128, which repeats without a seam.
const RAG = 128
let rag = null
function makeRag() {
  const at = (x, y, size, seed) => {
    const X = Math.floor(x / size), Y = Math.floor(y / size), u = x / size - X, v = y / size - Y, n = RAG / size, q = (i, j) => rnd((X + i) % n, (Y + j) % n, seed)
    return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v - 0.5
  }
  rag = new Float32Array(RAG * RAG)
  for (let y = 0; y < RAG; y++) for (let x = 0; x < RAG; x++) rag[y * RAG + x] = at(x, y, 16, 3) * 0.1 + at(x, y, 4, 91) * 0.045
  return rag
}

// How long its pictures are worked on, ms a frame: between ebbs; while he waits for them; and while it runs.
const AHEAD = 2, HASTE = 30, UNDER = 8

// Once a frame on the strand, before anything acts: some more of the pictures of its next ebb, or of the one that
// runs. Whether it can go (kaleva-ebb.js tickEbb `ready`). `scene`: as `begin` has it.
export function readyEbb(view, tide, ebb, scene) {
  if (!ebb) {
    const to = tide.level + 1, last = tide.level === tide.tides.length
    if (last || !view.on(to, tide)) view.drop()
    if (last) return true
    // (the depths of that sea come first, and when its edge passes: workTide)
    return !!tide.next && tide.edge?.to === to && view.begin(tide, to, scene) && view.work(AHEAD)
  }
  if (!ebb.t && !workTide(tide, ebb.waited < WAIT ? HASTE : Infinity)) return false
  return !view.begin(tide, ebb.to, scene, ebb) || view.work(ebb.t ? UNDER : HASTE)
}

const smooth = t => ease(Math.max(0, Math.min(1, t)))
const lookOf = sc => [sc?.look, sc?.pictures, sc?.seed, sc?.offAt]
const lies = (t, map, x, y) => { const c = map[y]?.[x]; return !!c && !c.over && !!c.overlay && c.thing !== undefined }

// (null where the browser gives no true pixels back, for its pieces are read off canvases: the usual layer is
// drawn all through an ebb then, and the land is there when its tiles have turned)
export function makeEbbView(createCanvas, clock = () => performance.now()) {
  // (the layers' canvases go round: a piece is read off them as soon as it is laid)
  const spare = [createCanvas()]
  try { if (!honest(spare[0].getContext('2d', { willReadFrequently: true }), 0, 0)) return null } catch { return null }
  const lend = () => spare.pop() ?? createCanvas()
  let now = null      // the ebb whose pictures these are: { tide, to, views, changed, scene, ways }
  let pieces = new Map(), list = [], at = 0
  let sheets = null   // what a frame is put together on: { w, h, ground, front }
  let scraps = {}     // what a piece is handed over on
  let front = null    // the part of the last frame's front that holds anything: [x0, y0, x1, y1), dots

  function layersFor({ was, will }, { tide }) {
    const seas = { was: tide.sea, will: tide.next }
    return Object.fromEntries(Object.entries({ was, will }).map(([k, map]) => {
      const layer = makeTileLayer(lend, { all: true })
      layer.clock = clock
      return [k, { layer, map, field: fieldOf(map, () => seas[k]) }]
    }))
  }
  // Which pieces the ebb changes anything of: by a cell of theirs or of the margin their scenery is read from, or by
  // how deep the sea is drawn there.
  function changedPieces({ w, h, tides, sea, next }, to) {
    const wide = Math.ceil(w / CHUNK), out = new Uint8Array(wide * Math.ceil(h / CHUNK))
    const mark = (x, y, l, r, u, d) => { for (let cy = Math.max(0, y - d) >> 4; cy <= Math.min(h - 1, y + u) >> 4; cy++) for (let cx = Math.max(0, x - r) >> 4; cx <= Math.min(w - 1, x + l) >> 4; cx++) out[cy * wide + cx] = 1 }
    const side = BOX.side + REACH, up = BOX.up + REACH, down = BOX.down + REACH
    for (const i of tides[to - 1].at) { const x = i % w; mark(x, (i - x) / w, side, side, down, up) }
    for (let i = 0; i < w * h; i++) if (sea.depth[i] !== next.depth[i]) { const x = i % w; mark(x, (i - x) / w, 2, 2, 2, 2) }
    return { wide, has: (cx, cy) => !!out[cy * wide + cx] }
  }

  // The pieces the view shows on its way there and back, the first first. Without an `ebb` (it is to come): from
  // wherever by the landmark he may stand.
  function wanted({ tide, to, scene }, ebb) {
    const { w, h } = tide, half = { x: scene.w / 64 + PAST, y: scene.h / 64 + PAST }, keys = new Set()
    const show = (x, y) => {
      for (let cy = Math.max(0, Math.floor((y - half.y) / CHUNK)); cy <= Math.min(Math.ceil(h / CHUNK) - 1, Math.floor((y + half.y) / CHUNK)); cy++)
        for (let cx = Math.max(0, Math.floor((x - half.x) / CHUNK)); cx <= Math.min(Math.ceil(w / CHUNK) - 1, Math.floor((x + half.x) / CHUNK)); cx++) keys.add(cy * 4096 + cx)
    }
    const along = ([a, b], [c, d]) => { const n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / STEP)); for (let i = 0; i <= n; i++) show(a + (c - a) * i / n, b + (d - b) * i / n) }
    let line = ebb?.line, home = ebb && [ebb.home.px / 32 - 0.5, ebb.home.py / 32 - 0.5]
    if (!ebb) {
      const z = tide.zones[to - 1]
      home = [(z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2]
      line = [home, ...wayOf(tide, to)]
      for (const x of [z.x0, home[0], z.x1]) for (const y of [z.y0, z.y1]) show(x, y)
    }
    show(...home)
    for (let i = 1; i < line.length; i++) along(line[i - 1], line[i])
    along(line[line.length - 1], home)
    return [...keys]
  }

  // Some of a piece laid, `ms` or so: true when it is there.
  function lay(key, ms) {
    if (pieces.has(key)) return true
    const cy = Math.floor(key / 4096), cx = key % 4096, { layers, changed, scene } = now, t0 = clock()
    const half = now.half?.key === key ? now.half : now.half = { key }
    for (const k of changed.has(cx, cy) ? ['was', 'will'] : ['was']) {
      if (half[k]) continue
      const { layer, map, field } = layers[k]
      layer.setScenery(scene.scenery)
      layer.setBeds(scene.beds && { paint: scene.beds, field: () => field, key: 0 })
      if (!layer.warm(map, CELL, scene.sprites, { x0: cx * CHUNK, y0: cy * CHUNK, x1: cx * CHUNK, y1: cy * CHUNK }, ms - (clock() - t0))) return false
      const chunk = layer.chunks.get(`${cx},${cy}`), read = c => new Uint32Array(c.ctx.getImageData(0, 0, SIDE, SIDE).data.buffer)
      half[k] = { ground: read(chunk), top: chunk.top && read(chunk.top) }
      layer.chunks.delete(`${cx},${cy}`)
      spare.push(chunk.canvas)
      if (chunk.top) spare.push(chunk.top.canvas)
    }
    pieces.set(key, { was: half.was, will: half.will ?? half.was })
    now.half = null
    return true
  }
  // (a cell changed under pieces that are laid already: those that show it are laid anew)
  function mend() {
    const news = takeDirtyTiles(now.views.was)
    takeDirtyTiles(now.views.will)
    if (!news) return
    const side = BOX.side + REACH
    for (let i = 0; i < news.length; i += 2) {
      const [x, y] = [news[i], news[i + 1]]
      for (let cy = Math.max(0, y - BOX.up - REACH) >> 4; cy <= (y + BOX.down + REACH) >> 4; cy++) for (let cx = Math.max(0, x - side) >> 4; cx <= (x + side) >> 4; cx++) pieces.delete(cy * 4096 + cx)
    }
    halt(); at = 0
  }
  function halt() { if (now) { now.half = null; for (const { layer } of Object.values(now.layers)) layer.drop() } }

  // a canvas and the dots that are put on it
  function sheet(w, h) {
    const canvas = createCanvas()
    canvas.width = w; canvas.height = h
    const g = canvas.getContext('2d'), img = g.createImageData(w, h)
    return { canvas, g, img, dots: new Uint32Array(img.data.buffer) }
  }
  const sheetsOf = (w, h) => (sheets?.w === w && sheets.h === h ? sheets : sheets = { w, h, ground: sheet(w, h), front: sheet(w, h) })

  // The frame put together: w x h dots from dot (ox, oy) of the map, the sea fallen by `p`.
  function compose(p, when, ox, oy, w, h) {
    const { tide, to, views, changed } = now, { ground, front: over } = sheetsOf(w, h), out = ground.dots, top = over.dots, wave = rag ?? makeRag()
    const W = tide.w, H = tide.h, bared = tide.shape.bared, before = p <= 0, after = p >= 1
    out.fill(0); top.fill(0)
    front = null
    const cell = (x, y) => (y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)
    for (let ty = Math.max(0, Math.floor(oy / CELL)); ty <= Math.min(H - 1, Math.floor((oy + h - 1) / CELL)); ty++) for (let tx = Math.max(0, Math.floor(ox / CELL)); tx <= Math.min(W - 1, Math.floor((ox + w - 1) / CELL)); tx++) {
      const cx = tx >> 4, cy = ty >> 4, key = cy * 4096 + cx
      let piece = pieces.get(key)
      if (!piece) { lay(key, Infinity); piece = pieces.get(key) }
      const { was, will } = piece, x0 = Math.max(0, ox - tx * CELL), x1 = Math.min(CELL, ox + w - tx * CELL), y0 = Math.max(0, oy - ty * CELL), y1 = Math.min(CELL, oy + h - ty * CELL)
      const from = (ty & 15) * CELL * SIDE + (tx & 15) * CELL, to0 = (ty * CELL - oy) * w + tx * CELL - ox
      // what people walk under there, before and after
      const a = views.was[ty][tx].over ? was.top : null, b = views.will[ty][tx].over ? will.top : null
      if (a || b) {
        const l = tx * CELL - ox, t = ty * CELL - oy
        if (!front) front = [l + x0, t + y0, l + x1, t + y1]
        else { front[0] = Math.min(front[0], l + x0); front[1] = Math.min(front[1], t + y0); front[2] = Math.max(front[2], l + x1); front[3] = Math.max(front[3], t + y1) }
      }
      let side = before || !changed.has(cx, cy) ? 0 : after ? 1 : -1
      let c00, c10, c20, c01, c11, c21, c02, c12, c22
      if (side < 0) {
        c00 = cell(tx - 1, ty - 1); c10 = cell(tx, ty - 1); c20 = cell(tx + 1, ty - 1); c01 = cell(tx - 1, ty); c11 = cell(tx, ty); c21 = cell(tx + 1, ty); c02 = cell(tx - 1, ty + 1); c12 = cell(tx, ty + 1); c22 = cell(tx + 1, ty + 1)
        const lo = Math.min(when[c00], when[c10], when[c20], when[c01], when[c11], when[c21], when[c02], when[c12], when[c22]), hi = Math.max(when[c00], when[c10], when[c20], when[c01], when[c11], when[c21], when[c02], when[c12], when[c22])
        if (p >= hi + BAND) side = 1
        else if (p <= lo - BAND) side = 0
      }
      if (side >= 0) {
        const g = side ? will.ground : was.ground, f = side ? b : a
        for (let j = y0; j < y1; j++) for (let i = x0, s = from + j * SIDE + x0, d = to0 + j * w + x0; i < x1; i++, s++, d++) { out[d] = g[s]; if (f) top[d] = f[s] }
        continue
      }
      // the edge is passing: dot by dot. (Foam only by what this ebb bares, and not on the foot of what stands there.)
      const foams = p < 0.99 && !lies(tide, views.was, tx, ty) && !lies(tide, views.will, tx, ty)
      const falls = (i, j, k, l) => foams && (bared[i] === to || bared[j] === to || bared[k] === to || bared[l] === to)
      const f0 = falls(c00, c10, c01, c11), f1 = falls(c10, c20, c11, c21), f2 = falls(c01, c11, c02, c12), f3 = falls(c11, c21, c12, c22)
      for (let j = y0; j < y1; j++) {
        const low = j >= CELL / 2, v = (j + 0.5) / CELL + (low ? -0.5 : 0.5), m0 = low ? when[c01] + (when[c02] - when[c01]) * v : when[c00] + (when[c01] - when[c00]) * v
        const m1 = low ? when[c11] + (when[c12] - when[c11]) * v : when[c10] + (when[c11] - when[c10]) * v, m2 = low ? when[c21] + (when[c22] - when[c21]) * v : when[c20] + (when[c21] - when[c20]) * v
        const row = ((ty * CELL + j) & RAG - 1) * RAG, X = tx * CELL, fl = low ? f2 : f0, fr = low ? f3 : f1
        for (let i = x0, s = from + j * SIDE + x0, d = to0 + j * w + x0; i < x1; i++, s++, d++) {
          const u = (i + 0.5) / CELL, east = i >= CELL / 2, q = p - (east ? m1 + (m2 - m1) * (u - 0.5) : m0 + (m1 - m0) * (u + 0.5)) - wave[row + (X + i & RAG - 1)], passed = q > 0
          out[d] = (east ? fr : fl) && q > FOAMS[0] && q < FOAMS[1] ? FOAM_DOT : passed ? will.ground[s] : was.ground[s]
          const f = passed ? b : a
          if (f) top[d] = f[s]
        }
      }
    }
    return sheets
  }

  // A corner of a frame, put together for nobody: about where the edge begins, some of it old and some new.
  function rehearse(n) {
    const [x, y] = wayOf(now.tide, now.to)[0], { w, h } = now.scene
    compose(n / TRIES / 4, now.tide.edge.own, (x << 4) - (w >> 2), (y << 4) - (h >> 2), (w >> 1) + 1, (h >> 1) + 1)
  }

  // What is not seen yet, and the fog, over the cells walked under (`over`) or over all others.
  function fog(ctx, ebb, { gx, gy, W, H, S, fogAlpha, bg }, over) {
    const end = ebb.go + ebb.rest + ebb.back, thick = 1 - smooth(ebb.t / FADE) + smooth((ebb.t - end + FADE) / FADE)
    if (thick <= 0) return
    const { tide: { map }, views } = now, shape = ebb.t < end / 2 ? views.was : views.will
    const kind = (x, y) => { const c = map[y][x]; return !shape[y][x].over !== !over ? 0 : !c.explored ? 1 : c.visible ? 0 : 2 }
    const x0 = Math.max(0, Math.floor(gx / S)), x1 = Math.min(map[0].length, Math.ceil((gx + W) / S))
    for (let y = Math.max(0, Math.floor(gy / S)); y < Math.min(map.length, Math.ceil((gy + H) / S)); y++) for (let x = x0; x < x1;) {
      const k = kind(x, y)
      let u = x + 1
      while (u < x1 && kind(u, y) === k) u++
      if (k) { ctx.globalAlpha = k > 1 ? thick * fogAlpha : thick; ctx.fillStyle = k > 1 ? '#000' : bg; ctx.fillRect(x * S - gx, y * S - gy, (u - x) * S, S) }
      x = u
    }
    ctx.globalAlpha = 1
  }

  const view = {
    // The pictures of ebb `to`, for a scene as the tile layer has it: { sprites, scenery, beds: the painter, w, h: the
    // window }. Said again whenever something of it may be another: what still holds is kept. `ebb`: the one that
    // runs. False when there is nothing to show it by: it was not begun before its tiles turned.
    begin(tide, to, scene, ebb = null) {
      if (now?.tide !== tide || now.to !== to) {
        view.drop()
        if (tide.level !== to - 1 || tide.turned || !tide.next) return false
        const views = seaViews(tide, to)
        now = { tide, to, views, changed: changedPieces(tide, to), scene, layers: null, half: null, when: null, ebb: undefined, tried: 0, handed: new Set() }
        now.layers = layersFor(views, now)
      } else {
        const was = now.scene, other = was.sprites !== scene.sprites || was.beds !== scene.beds || lookOf(was.scenery).some((v, i) => v !== lookOf(scene.scenery)[i])
        now.scene = scene
        if (other) view.lost()
        if (ebb === now.ebb && was.w === scene.w && was.h === scene.h) return true
      }
      if (ebb !== now.ebb) now.when = null
      now.ebb = ebb
      list = wanted(now, ebb); at = 0
      return true
    },
    // Some more of them, `ms` or so: true when all are there, and what else the first frame of an ebb would be long for:
    // each of those takes a call of its own.
    work(ms) {
      if (!now) return false
      mend()
      const t0 = clock()
      for (; at < list.length; at++) if (!lay(list[at], ms - (clock() - t0))) return false
      if (!rag) { makeRag(); return false }
      if (now.ebb && !now.when) { now.when = whenOf(now.ebb, now.tide); return false }
      // (its hands are kept warm: the first frames put together are slow ones)
      if (now.tried < TRIES && now.tide.edge?.to === now.to) { rehearse(now.tried++); return false }
      return true
    },
    on: (to, tide = now?.tide) => !!now && now.to === to && now.tide === tide,
    held: () => pieces.size,
    // The land under a running ebb, in the place of the tile layer's draw; `cam`: { camX, camY, W, H, S, fogAlpha, bg }.
    ground(ctx, ebb, cam) {
      mend()
      now.when ??= whenOf(ebb, now.tide)
      const { S, W, H } = cam, k = S / CELL, gx = groundCam(ctx, cam.camX), gy = groundCam(ctx, cam.camY), ox = Math.floor(gx / k), oy = Math.floor(gy / k)
      const { w, h, ground } = compose(fallen(ebb), now.when, ox, oy, Math.ceil(W / k) + 1, Math.ceil(H / k) + 1)
      ground.g.putImageData(ground.img, 0, 0)
      ctx.drawImage(ground.canvas, 0, 0, w, h, ox * k - gx, oy * k - gy, w * k, h * k)
      fog(ctx, ebb, { gx, gy, bg: '#000', ...cam }, false)
    },
    // What people walk under, over them, in the place of its drawOver (after `ground`, in the same frame). `see`: how
    // solid the tops are that hide somebody.
    tops(ctx, ebb, cam, see = null) {
      const { S, W } = cam, k = S / CELL, gx = groundCam(ctx, cam.camX), gy = groundCam(ctx, cam.camY), ox = Math.floor(gx / k), oy = Math.floor(gy / k)
      if (front) {
        const { w, h, front: { canvas, g, img, dots } } = sheets, [x0, y0, x1, y1] = front
        if (see?.size) for (let ty = Math.floor((oy + y0) / CELL); ty * CELL < oy + y1; ty++) for (let tx = Math.floor((ox + x0) / CELL); tx * CELL < ox + x1; tx++) {
          const much = see.get(seeKey(tx, ty)) ?? 1
          if (much < 1) for (let y = Math.max(0, ty * CELL - oy); y < Math.min(h, ty * CELL + CELL - oy); y++) for (let x = Math.max(0, tx * CELL - ox); x < Math.min(w, tx * CELL + CELL - ox); x++) { const d = dots[y * w + x]; dots[y * w + x] = (d & 0xffffff | Math.round((d >>> 24) * much) << 24) >>> 0 }
        }
        g.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0)
        ctx.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, (ox + x0) * k - gx, (oy + y0) * k - gy, (x1 - x0) * k, (y1 - y0) * k)
      }
      fog(ctx, ebb, { gx, gy, bg: '#000', ...cam }, true)
    },
    // The pieces of the land after it handed to the usual layer, those of `box` (cells, both ends in), one a call: true when
    // they are all with it. It has nothing to lay then in the frame it draws again.
    hand(layer, map, S, { x0, y0, x1, y1 }) {
      for (let cy = Math.max(0, y0 >> 4); cy <= Math.min(map.length - 1, y1) >> 4; cy++) for (let cx = Math.max(0, x0 >> 4); cx <= Math.min(map[0].length - 1, x1) >> 4; cx++) {
        const key = cy * 4096 + cx, piece = pieces.get(key)?.will
        if (!piece || now.handed.has(key)) continue
        const [ground, top] = ['ground', 'top'].map(k => {
          if (!piece[k]) return null
          const s = scraps[k] ??= sheet(SIDE, SIDE)
          s.dots.set(piece[k])
          s.g.putImageData(s.img, 0, 0)
          return s.canvas
        })
        layer.give(map, cx, cy, S, { ground, top })
        now.handed.add(key)
        return false
      }
      return true
    },
    // Its pieces are gone (or are to go): they are laid again as they are needed.
    lost() { pieces = new Map(); at = 0; halt() },
    // It is over: all of it given back.
    drop() {
      if (!now) return
      now.tide.views = null
      now = null; pieces = new Map(); list = []; at = 0; spare.length = 0; sheets = front = null; scraps = {}
    },
  }
  return view
}
