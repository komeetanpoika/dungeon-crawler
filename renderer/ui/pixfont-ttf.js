// A TrueType font built in memory from the bitmap glyphs of ui/pixfont.js,
// so DOM text (menus, buttons, a text field) can be set in the same pixel
// face the title's signpost draws on canvas. Pure: `buildTTF` returns the
// font's bytes; ui/pixfont.js registers them with the page as a FontFace.
//
// One font pixel is PX units and the em is ten pixel rows (eight above the
// baseline, two below), so at a CSS font-size of 10·k px every font pixel is
// k CSS pixels. Each glyph's pixels are traced into closed outlines along
// the pixel edges: outer contours clockwise, holes counter-clockwise, the
// TrueType rule (ink on the right of travel).

export const PX = 100
export const UNITS_PER_EM = 1000
const ASCENT = 800, DESCENT = 200
const CAP_ROWS = 7          // a glyph's row 0 is the top of a capital
const NOTDEF = '#####|#...#|#...#|#...#|#...#|#...#|#####'

// The outline of a glyph given as rows of '#' and '.' (at most 15 rows): a
// list of contours, each a list of [x, y] corners in font pixels (y up, the
// baseline at 0). Corners are keyed as numbers while tracing, x·32 + y + 8.
const key = (x, y) => x * 32 + y + 8
const kx = k => Math.floor(k / 32), ky = k => k % 32 - 8
export function contoursOf(rows) {
  const h = rows.length
  const ink = (x, r) => r >= 0 && r < h && rows[r][x] === '#'
  const edges = new Map()
  const add = (x1, y1, x2, y2) => {
    const k = key(x1, y1), out = edges.get(k)
    if (out) out.push(key(x2, y2)); else edges.set(k, [key(x2, y2)])
  }
  for (let r = 0; r < h; r++) for (let x = 0; x < rows[r].length; x++) {
    if (!ink(x, r)) continue
    const top = CAP_ROWS - r, bot = top - 1
    if (!ink(x - 1, r)) add(x, bot, x, top)           // left side, going up
    if (!ink(x, r - 1)) add(x, top, x + 1, top)       // top, going right
    if (!ink(x + 1, r)) add(x + 1, top, x + 1, bot)   // right side, going down
    if (!ink(x, r + 1)) add(x + 1, bot, x, bot)       // bottom, going left
  }
  const contours = []
  for (const [start, outs] of edges) {
    while (outs.length) {
      const pts = [start]
      let prev = start, cur = outs.pop()
      while (cur !== start) {
        pts.push(cur)
        const next = edges.get(cur)
        // Where two pixels touch only at a corner, turn right: it keeps
        // them apart as two outlines instead of one pinched one.
        let pick = next.length - 1
        if (next.length > 1) {
          const dx = kx(cur) - kx(prev), dy = ky(cur) - ky(prev)
          const i = next.indexOf(key(kx(cur) + dy, ky(cur) - dx))
          if (i >= 0) pick = i
        }
        prev = cur
        cur = next.splice(pick, 1)[0]
      }
      contours.push(dropStraights(pts.map(k => [kx(k), ky(k)])))
    }
  }
  return contours
}

// Glyphs traced once each: the heavy font carries the plain glyphs too.
const traced = new Map()
const outlineOf = src => {
  if (!traced.has(src)) traced.set(src, contoursOf(src.split('|')))
  return traced.get(src)
}

// Corners only: a point in the middle of a straight run goes.
function dropStraights(pts) {
  const n = pts.length
  return pts.filter((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]
    return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0])
  })
}

// Twice the signed area of a contour; negative is clockwise (y up).
export function signedArea2(contour) {
  let s = 0
  for (let i = 0; i < contour.length; i++) {
    const [x1, y1] = contour[i], [x2, y2] = contour[(i + 1) % contour.length]
    s += x1 * y2 - x2 * y1
  }
  return s
}

class Bytes {
  constructor() { this.a = [] }
  u8(v) { this.a.push(v & 255); return this }
  u16(v) { return this.u8(v >> 8).u8(v) }
  i16(v) { return this.u16(v < 0 ? v + 65536 : v) }
  u32(v) { return this.u16((v >>> 16) & 0xffff).u16(v & 0xffff) }
  tag(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this }
  bytes(b) { for (const v of b) this.u8(v); return this }
  pad4() { while (this.a.length % 4) this.u8(0); return this }
  get length() { return this.a.length }
}

function checksum(bytes) {
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) {
    sum = (sum + ((bytes[i] << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0))) >>> 0
  }
  return sum
}

const utf16be = s => { const out = []; for (const c of s) { const n = c.charCodeAt(0); out.push(n >> 8, n & 255) } return out }

// The font's bytes. glyphs: { char: 'rows|separated|by|bars' }, one
// character each, all in the Basic Multilingual Plane. spacing: empty
// font pixels after each glyph.
export function buildTTF(glyphs, { family = 'DC Pixel', weight = 400, spacing = 1 } = {}) {
  const bold = weight >= 600
  const style = bold ? 'Bold' : 'Regular'
  const chars = Object.keys(glyphs).sort((a, b) => a.codePointAt(0) - b.codePointAt(0))
  const list = [{ code: null, src: NOTDEF }, ...chars.map(c => ({ code: c.codePointAt(0), src: glyphs[c] }))]

  // glyf, loca, hmtx
  const glyf = new Bytes(), loca = [], hmtx = new Bytes()
  let maxPoints = 0, maxContours = 0, advMax = 0, minRsb = 0, xMaxExt = 0, widthSum = 0
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const g of list) {
    const w = g.src.indexOf('|') < 0 ? g.src.length : g.src.indexOf('|')
    const adv = (w + spacing) * PX
    advMax = Math.max(advMax, adv); widthSum += adv
    loca.push(glyf.length)
    const contours = outlineOf(g.src).map(c => c.map(([x, y]) => [x * PX, y * PX]))
    let lsb = 0
    if (contours.length) {
      const pts = contours.flat()
      const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0]))
      const y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]))
      lsb = x0
      box.x0 = Math.min(box.x0, x0); box.y0 = Math.min(box.y0, y0); box.x1 = Math.max(box.x1, x1); box.y1 = Math.max(box.y1, y1)
      minRsb = Math.min(minRsb, adv - x1); xMaxExt = Math.max(xMaxExt, x1)
      maxPoints = Math.max(maxPoints, pts.length); maxContours = Math.max(maxContours, contours.length)
      glyf.i16(contours.length).i16(x0).i16(y0).i16(x1).i16(y1)
      let end = -1
      for (const c of contours) { end += c.length; glyf.u16(end) }
      glyf.u16(0)                                   // no instructions
      for (let i = 0; i < pts.length; i++) glyf.u8(1)   // on-curve, coordinates as int16 deltas
      let last = 0
      for (const [x] of pts) { glyf.i16(x - last); last = x }
      last = 0
      for (const [, y] of pts) { glyf.i16(y - last); last = y }
      glyf.pad4()
    }
    hmtx.u16(adv).i16(lsb)
  }
  loca.push(glyf.length)
  const numGlyphs = list.length

  const head = new Bytes().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5F0F3CF5).u16(0x000B).u16(UNITS_PER_EM)
    .u32(0).u32(0).u32(0).u32(0)                    // created, modified
    .i16(box.x0).i16(box.y0).i16(box.x1).i16(box.y1)
    .u16(bold ? 1 : 0).u16(8).i16(2).i16(1).i16(0)
  const hhea = new Bytes().u32(0x00010000).i16(ASCENT).i16(-DESCENT).i16(0).u16(advMax).i16(0).i16(minRsb).i16(xMaxExt)
    .i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(numGlyphs)
  const maxp = new Bytes().u32(0x00010000).u16(numGlyphs).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2)
    .u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0)
  const codes = list.slice(1).map(g => g.code)
  const os2 = new Bytes().u16(4).i16(Math.round(widthSum / numGlyphs)).u16(weight).u16(5).u16(0)
    .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350)
    .i16(PX).i16(3 * PX).i16(0)
    .bytes(new Array(10).fill(0))
    .u32(0b11).u32(0).u32(0).u32(0)                 // Basic Latin, Latin-1 Supplement
    .tag('NONE').u16((bold ? 0x20 : 0x40) | 0x80)
    .u16(Math.min(...codes)).u16(Math.min(0xffff, Math.max(...codes)))
    .i16(ASCENT).i16(-DESCENT).i16(0).u16(ASCENT).u16(DESCENT)
    .u32(1).u32(0)
    .i16(5 * PX).i16(CAP_ROWS * PX).u16(0).u16(32).u16(1)

  // cmap: format 4, a segment per character (consecutive runs merged)
  const segs = []
  list.forEach((g, gid) => {
    if (g.code === null) return
    const s = segs.at(-1)
    if (s && g.code === s.end + 1 && gid === s.gid + (g.code - s.start)) s.end = g.code
    else segs.push({ start: g.code, end: g.code, gid })
  })
  segs.push({ start: 0xffff, end: 0xffff, gid: 0, last: true })
  const segX2 = segs.length * 2
  const pow = 2 ** Math.floor(Math.log2(segs.length))
  const sub = new Bytes().u16(4).u16(16 + segs.length * 8).u16(0).u16(segX2).u16(pow * 2).u16(Math.log2(pow)).u16(segX2 - pow * 2)
  for (const s of segs) sub.u16(s.end)
  sub.u16(0)
  for (const s of segs) sub.u16(s.start)
  for (const s of segs) sub.u16(s.last ? 1 : (s.gid - s.start + 65536) % 65536)
  for (const s of segs) sub.u16(0)
  const cmap = new Bytes().u16(0).u16(1).u16(3).u16(1).u32(12).bytes(sub.a)

  const names = [[1, family], [2, style], [3, `${family} ${style} 1.0`], [4, `${family} ${style}`], [5, 'Version 1.0'], [6, `${family.replace(/\s/g, '')}-${style}`]]
  const name = new Bytes().u16(0).u16(names.length).u16(6 + names.length * 12)
  const strings = []
  for (const [id, text] of names) {
    const enc = utf16be(text)
    name.u16(3).u16(1).u16(0x409).u16(id).u16(enc.length).u16(strings.length)
    strings.push(...enc)
  }
  name.bytes(strings)
  const post = new Bytes().u32(0x00030000).u32(0).i16(-PX).i16(PX / 2).u32(0).u32(0).u32(0).u32(0).u32(0)
  const locaB = new Bytes(); for (const o of loca) locaB.u32(o)

  const tables = { 'OS/2': os2, cmap, glyf, head, hhea, hmtx, loca: locaB, maxp, name, post }
  const tags = Object.keys(tables).sort()
  const n = tags.length, p2 = 2 ** Math.floor(Math.log2(n))
  const out = new Bytes().u32(0x00010000).u16(n).u16(p2 * 16).u16(Math.log2(p2)).u16(n * 16 - p2 * 16)
  let offset = 12 + n * 16
  const placed = tags.map(t => {
    const b = tables[t].a
    const at = { tag: t, bytes: b, offset, sum: checksum(b) }
    offset += Math.ceil(b.length / 4) * 4
    return at
  })
  for (const t of placed) out.tag(t.tag).u32(t.sum).u32(t.offset).u32(t.bytes.length)
  for (const t of placed) out.bytes(t.bytes).pad4()
  const bytes = new Uint8Array(out.a)
  // head.checkSumAdjustment: makes the whole file sum to 0xB1B0AFBA
  const adj = (0xB1B0AFBA - checksum(bytes) + 0x100000000) >>> 0
  const headAt = placed.find(t => t.tag === 'head').offset + 8
  bytes[headAt] = adj >>> 24; bytes[headAt + 1] = (adj >>> 16) & 255; bytes[headAt + 2] = (adj >>> 8) & 255; bytes[headAt + 3] = adj & 255
  return bytes.buffer
}
