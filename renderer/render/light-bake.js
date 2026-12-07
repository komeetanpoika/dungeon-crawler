// The fixed lights' bakes, a part of the light pass (render/light.js). A
// fixed light (a dungeon's torch, candle or crystal, a stair run's glow: one
// whose place, reach, colour and strength never change) is not worked out a
// frame: what the fixed lights light is worked out once for each chunk of
// 16 × 16 cells they reach, kept as numbers (for a box of other lights over
// the chunk to start from) and as a picture, which the pass lays on each
// frame in a blit where the fill would have laid the flat dark.
//
// A chunk is baked again only when what it shows would change: its lights,
// the walls, the dark, or a cell explored under where its lights reach (a
// cell explored elsewhere in it is the fill's flat dark either way). At most
// LIGHT.bakeFrame are baked a frame, those a light's box lies over first (the
// box starts from their numbers, and one not baked yet would leave its fixed
// light out of the box), then those nearest the view's middle; and at most
// LIGHT.bakeKeep bakes are kept, the one laid longest ago let go first.
import { LIGHT } from '../data/light.js'
import { stepOf } from '../systems/light.js'

export const CHUNK = 256, CHUNK_PX = CHUNK * 2   // a chunk: 16 × 16 cells, in art pixels and in world px
const CELLS = 16, CELL_ART = 16                  // its side in cells, a cell's in art pixels
const WHOLE_CHUNK = [0, 0, CHUNK, CHUNK]
const NONE = []

// Boxes [x0, y0, x1, y1, lights, kept] that touch, joined, until none touch
// (kept: each light's kept work or null, in the lights' order). The pass
// joins its boxes of lights with it, a bake the parts its lights reach.
export function joinBoxes(boxes) {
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

// A chunk's fixed light (nums: its summed light, CHUNK × CHUNK × 3) into its
// picture, RGBA `data`, in rect r ([x0, y0, x1, y1] of the chunk's pixels):
// as the pass shades a box, on the world's art pixels (a chunk's corner is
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

// How many cells of chunk (cx, cy) are explored; with `under` (a mark a cell
// of the chunk, in rows) only those marked.
function exploredIn(map, cx, cy, under = null) {
  let n = 0
  const y0 = cy * CELLS, y1 = Math.min(map.length, y0 + CELLS), x0 = cx * CELLS
  for (let y = y0; y < y1; y++) {
    const row = map[y], x1 = Math.min(row.length, x0 + CELLS)
    for (let x = x0; x < x1; x++) if (row[x].explored && (!under || under[(y - y0) * CELLS + x - x0])) n++
  }
  return n
}

// The cells of a chunk its rects (where its lights reach) lie over, marked.
function cellsUnder(rects, under) {
  under.fill(0)
  for (const r of rects) {
    for (let y = Math.floor(r[1] / CELL_ART); y <= Math.floor((r[3] - 1) / CELL_ART); y++) {
      for (let x = Math.floor(r[0] / CELL_ART); x <= Math.floor((r[2] - 1) / CELL_ART); x++) under[y * CELLS + x] = 1
    }
  }
  return under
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

// The bakes of one light layer. Its pass hands it: createCanvas and now
// (its own), stats (the bake writes fixed, baked, bakeMs, summed and
// shadedBake), flat (the frame's flat dark, [r, g, b] 0..1, the array the
// pass sets each frame), workOf(l, solid, map, t) a still light's kept work
// (made now if it has none), touch(id) a light's kept work marked used, and
// addTerm(buf, box, work, l, out) a light's kept work added into `out`.
export function makeBaker({ createCanvas, now, stats, flat, workOf, touch, addTerm }) {
  // The bakes, by chunk (cy × 65536 + cx), all of one map: { cx, cy, nums,
  // canvas, g, rects, under, seenUnder, lights, count, version, flat, laid };
  // rects where in the chunk its lights reach (the rest of its picture is
  // the flat dark, left to the fill: on the software canvas a blit costs half
  // as much again as the fill a pixel), under the cells those lie over and
  // seenUnder how many of them were explored, count how many of all its cells,
  // laid the frame it was last laid in; and what it was baked with the last
  // four. Kept in the order they were laid, the one laid longest ago first.
  // One image is written and put into each chunk's canvas in turn. `reach`:
  // for each chunk of the view this frame, the fixed lights that reach into it.
  const bakes = new Map()
  let bakeImg = null
  const reach = [], chunks = []

  // The chunk (cx, cy) baked: its fixed lights' kept work added up into its
  // numbers, at their colour and strength, and shaded into its picture where
  // they reach (rects). With the same lights and walls as its last bake (a
  // cell explored, the dark changed) its numbers stand and it is shaded alone.
  function bake(rec, cx, cy, lights, count, solid, map, t) {
    if (!rec) {
      const canvas = createCanvas()
      canvas.width = CHUNK; canvas.height = CHUNK
      rec = { cx, cy, nums: new Float32Array(CHUNK * CHUNK * 3), canvas, g: canvas.getContext('2d'), rects: null, under: new Uint8Array(CELLS * CELLS),
        seenUnder: 0, lights: null, count: 0, version: -1, flat: [0, 0, 0], laid: -1 }
    }
    if (rec.version !== solid.version || !rec.lights || !sameLights(rec.lights, lights)) {
      rec.nums.fill(0)
      // the chunk as a buffer of the pass's: its corner in world px, its row in art pixels
      const chunkBuf = { ox: cx * CHUNK_PX, oy: cy * CHUNK_PX, w: CHUNK }
      const rects = []
      for (const l of lights) {
        const e = workOf(l, solid, map, t)
        addTerm(chunkBuf, WHOLE_CHUNK, e, l, rec.nums)
        if (!e.lit) continue
        const x0 = e.ax - e.br - cx * CHUNK, y0 = e.ay - e.br - cy * CHUNK
        const r = [Math.max(0, x0 + e.lit[0]), Math.max(0, y0 + e.lit[1]), Math.min(CHUNK, x0 + e.lit[2]), Math.min(CHUNK, y0 + e.lit[3]), NONE, NONE]
        if (r[2] > r[0] && r[3] > r[1]) rects.push(r)
      }
      rec.rects = joinBoxes(rects)
      cellsUnder(rec.rects, rec.under)
      rec.lights = lights.map(l => ({ id: l.id, x: l.x, y: l.y, r: l.r, a: l.a, rgb: l.rgb.slice() }))
      stats.summed += lights.length
    }
    bakeImg ??= rec.g.createImageData(CHUNK, CHUNK)
    for (const r of rec.rects) {
      shadeChunk(cx, cy, rec.nums, map, flat, bakeImg.data, r)
      rec.g.putImageData(bakeImg, 0, 0, r[0], r[1], r[2] - r[0], r[3] - r[1])
      stats.shadedBake += (r[2] - r[0]) * (r[3] - r[1])
    }
    rec.count = count; rec.seenUnder = exploredIn(map, cx, cy, rec.under); rec.version = solid.version
    rec.flat[0] = flat[0]; rec.flat[1] = flat[1]; rec.flat[2] = flat[2]
    return rec
  }

  // A bake laid this frame: last in the order, so the first is the one laid longest ago.
  function lay(rec, frame) {
    const key = rec.cy * 65536 + rec.cx
    rec.laid = frame
    bakes.delete(key); bakes.set(key, rec)
    chunks.push(rec)
  }

  // The chunks of fixed light to lay this frame (the pass's `frame`th draw),
  // into `chunks`: those of the view (the pass's buffer: art pixels ax0, ay0
  // on, w × h) on the map that a fixed light reaches into, each baked anew
  // when it is not baked yet or what it shows changed (see the top). One
  // waiting for its turn is laid as it was last baked, or left to the flat
  // dark if it never was (a chunk laid flat for a frame each time a cell of
  // it is explored would flash). boxes: the frame's boxes of lights worked
  // out per pixel, [x0, y0, x1, y1] in the buffer's pixels. Counts
  // stats.fixed and baked.
  function chunksOf(look, map, solid, view, ax0, ay0, w, h, t, boxes, frame) {
    chunks.length = 0
    const mw = map[0].length, mh = map.length
    const cx0 = Math.max(0, Math.floor(ax0 / CHUNK)), cx1 = Math.min(Math.ceil(mw / CELLS), Math.floor((ax0 + w - 1) / CHUNK) + 1)
    const cy0 = Math.max(0, Math.floor(ay0 / CHUNK)), cy1 = Math.min(Math.ceil(mh / CELLS), Math.floor((ay0 + h - 1) / CHUNK) + 1)
    const ncx = cx1 - cx0, n = ncx * (cy1 - cy0)
    if (ncx <= 0 || n <= 0) return chunks
    for (let i = 0; i < n; i++) { if (reach[i]) reach[i].length = 0; else reach[i] = [] }
    const { camX, camY, W, H } = view
    for (const l of look.lights) {
      if (!l.fixed) continue
      if (l.x + l.r > camX && l.x - l.r < camX + W && l.y + l.r > camY && l.y - l.r < camY + H) stats.fixed++
      // the art pixels its kept work covers (render/light.js workTerm), and so the chunks
      const br = Math.ceil(Math.min(l.r, LIGHT.reachArt * 2 - 2) / 2), ax = Math.floor(l.x / 2), ay = Math.floor(l.y / 2)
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
      const same = rec && rec.version === solid.version && rec.flat[0] === flat[0] && rec.flat[1] === flat[1] && rec.flat[2] === flat[2] &&
        sameLights(rec.lights, lights)
      // cells explored, but none where its lights reach: its picture stands
      if (same && rec.count !== count && exploredIn(map, cx, cy, rec.under) === rec.seenUnder) rec.count = count
      if (same && rec.count === count) lay(rec, frame)
      else waiting.push({ cx, cy, rec, lights, count })
    }
    if (waiting.length) {
      const t0 = now()
      const mx = ax0 + w / 2, my = ay0 + h / 2
      const far = c => Math.hypot((c.cx + 0.5) * CHUNK - mx, (c.cy + 0.5) * CHUNK - my)
      const boxed = c => {
        const u = c.cx * CHUNK - ax0, v = c.cy * CHUNK - ay0
        return boxes.some(b => u < b[2] && u + CHUNK > b[0] && v < b[3] && v + CHUNK > b[1])
      }
      for (const c of waiting) { c.first = boxed(c) ? 0 : 1; c.far = far(c) }
      waiting.sort((a, b) => a.first - b.first || a.far - b.far)
      for (let i = 0; i < waiting.length; i++) {
        const c = waiting[i]
        if (i < LIGHT.bakeFrame) {
          const rec = bake(c.rec, c.cx, c.cy, c.lights, c.count, solid, map, t)
          lay(rec, frame)
          stats.baked++
        } else if (c.rec) lay(c.rec, frame)
      }
      stats.bakeMs = now() - t0
    }
    // the bakes back to LIGHT.bakeKeep, the one laid longest ago first, but
    // never one laid this frame (a view of more chunks holds them all)
    while (bakes.size > LIGHT.bakeKeep) {
      const [key, rec] = bakes.entries().next().value
      if (rec.laid === frame) break
      bakes.delete(key)
    }
    return chunks
  }

  return { chunksOf, clear: () => bakes.clear() }
}
