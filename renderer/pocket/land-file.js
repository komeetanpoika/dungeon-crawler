// A region of the Kalevanlinna map written down. Its rules lay it once
// (kaleva-lay.js), a tool stores it (tools/pocket/lay-land.mjs,
// renderer/data/pocket/), and the game reads it back in a moment, with none of
// the code that lays it. Two things are written, and in a region the sea draws
// back from a third:
//   - the finished deep: every cell but those of the shared zone, which are the
//     outside map's own (mouth.js), and all else deep-parts.js finishKalevaDeep
//     hands back
//   - its field, raw: the first stretch, which the outside map holds too, as it
//     was before its edges were drawn (kaleva-outside.js draws them with its own)
//   - what each ebb changes: its tiles, and what cell each is after it
// The form: 4 bytes, the length of the head; the head, JSON, with each distinct
// cell once; then 2 bytes a cell, its number in the head, rows from the north:
// the deep's cells, then the field's box. Then, where the head has `tides`, how
// many of them for each ebb, entries of 4 bytes: how many tiles on from the last
// one (from tile 0 at each ebb's first), and the number of its cell; FAR goes that
// far and puts nothing.
// Pure; DOM-free.
import { FIELDS, fieldAt } from './kaleva.js'
import { STAMPS } from './kaleva-kit.js'
import { kalevaMouth } from './mouth.js'
import { groundName, kindOf } from './kaleva-land.js'

const FORMAT = 1
// the number of a cell that is not written: one of the outside's in the deep,
// one off the field in its box
const NONE = 0xffff
const FAR = 0xffff

// each distinct value once, and its number, by what is in it
function numbered() {
  const known = new Map(), values = []
  const of = v => {
    const key = JSON.stringify(v)
    let n = known.get(key)
    if (n === undefined) { known.set(key, n = values.length); values.push(v) }
    if (n >= NONE) throw new Error('land-file: more kinds of cell than 2 bytes can number')
    return n
  }
  return { values, of }
}

// `land`: { T, b, planned }, b the region's builder before its edges were drawn
// (kaleva-lay.js layKaleva hands them back so); `deep`: the region finished, its
// `tides` lists of [tile, cell] with the tiles from the lowest up (as deep-parts.js
// makes them and readLand hands them back).
export function packLand({ name, land: { T, b, planned = false }, deep: { map, laid, tides, ...deep } }) {
  const f = FIELDS[name], at = T.toDeep(f.x0, f.y0), box = { x: at.x, y: at.y, w: f.x1 - f.x0 + 1, h: f.y1 - f.y0 + 1 }
  const cells = numbered(), raw = numbered(), numbers = []
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) { const o = T.toOutside(x, y); numbers.push(T.zone(o.X, o.Y) ? NONE : cells.of(map[y][x])) }
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    const o = T.toOutside(x, y), p = b.prop[y]?.[x]
    numbers.push(fieldAt(name, o.X, o.Y) ? raw.of([groundName(b, x, y), p < 0 ? null : b.palette[p], b.walkG[y][x]]) : NONE)
  }
  const counts = tides && Array.from(tides, list => {
    const before = numbers.length
    let last = 0
    for (const [tile, cell] of list) {
      for (; tile - last >= FAR; last += FAR) numbers.push(FAR, 0)
      numbers.push(tile - last, cells.of(cell))
      last = tile
    }
    return (numbers.length - before) / 2
  })
  // (a landmark's stamp is the kit's, by its name; one kept as a picture has none)
  const marks = laid.marks.map(({ stamp, ...m }) => { if (stamp !== STAMPS[m.id]) throw new Error(`land-file: ${m.id} is no landmark of the kit`); return m })
  const head = new TextEncoder().encode(JSON.stringify({ format: FORMAT, name, w: T.w, h: T.h, field: { ...box, planned }, laid: { ...laid, marks }, deep, ...(counts && { tides: counts }), cells: cells.values, raw: raw.values }))
  const out = new Uint8Array(4 + head.length + 2 * numbers.length)
  new DataView(out.buffer).setUint32(0, head.length, true)
  out.set(head, 4)
  numbers.forEach((n, i) => { const j = 4 + head.length + 2 * i; out[j] = n & 255; out[j + 1] = n >> 8 })
  return out
}

// The head, the number of the i-th cell of the deep and of the field's box, and
// for each ebb its tiles (`at`) and the numbers of their cells (`of`), null where
// there are none. Throws on anything but a whole land of this form.
function open(bytes) {
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(0, true), from = 4 + length
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from)))
  if (head.format !== FORMAT) throw new Error(`land-file: form ${head.format}, not ${FORMAT}`)
  const deeps = head.w * head.h, grids = deeps + head.field.w * head.field.h
  if (bytes.length !== from + 2 * grids + 4 * (head.tides ?? []).reduce((sum, n) => sum + n, 0)) throw new Error(`land-file: the ${head.name} is not whole`)
  const number = i => bytes[from + 2 * i] | bytes[from + 2 * i + 1] << 8
  let start = grids
  const tides = head.tides?.map(n => {
    let p = from + 2 * start, had = null
    start += 2 * n
    const list = () => {
      if (had) return had
      const at = new Uint32Array(n), of = new Uint16Array(n)
      let tile = 0, m = 0
      for (const end = p + 4 * n; p < end; p += 4) {
        const on = bytes[p] | bytes[p + 1] << 8
        tile += on
        if (on !== FAR) { at[m] = tile; of[m++] = bytes[p + 2] | bytes[p + 3] << 8 }
      }
      return had = { at: at.subarray(0, m), of: of.subarray(0, m) }
    }
    // (read when it is first asked for: the map opens without)
    return { get at() { return list().at }, get of() { return list().of } }
  }) ?? null
  return { head, cell: number, raw: i => number(deeps + i), tides }
}

// The bytes again, if they are the whole land of that region; throws if not.
// (EBBS: how often the sea draws back from one)
const EBBS = { strand: 5 }
export function wholeLand(bytes, name) {
  const { head, tides } = open(bytes)
  if (head.name !== name) throw new Error(`land-file: the ${head.name}, not the ${name}`)
  if ((tides?.length ?? 0) !== (EBBS[name] ?? 0)) throw new Error(`land-file: the ${name} with ${tides?.length ?? 0} ebbs, not ${EBBS[name] ?? 0}`)
  return bytes
}

// What packLand wrote, as { name, field, inside }: `field` is { T, b, planned },
// b as much of a builder as laying the outside map asks of it (kaleva-land.js
// copyCell); inside(outside) is the deep on that finished outside map, every
// cell a new object but the zone's, which are the outside's. Its `tides`, where it
// has any: for each ebb { at, cell }, the tiles it changes, y * w + x, and cell(i),
// what the i-th of them is after it (one cell for all that are alike: to be copied
// onto the map, not laid on it); to be gone through as [tile, cell] as well.
export function readLand(bytes) {
  const { head, cell, raw, tides } = open(bytes), { name, w, h, field: f, cells } = head, T = kalevaMouth(name)
  const b = { palette: [], ground: [], prop: [], walkG: [] }
  const skin = s => { const i = b.palette.indexOf(s); return i < 0 ? b.palette.push(s) - 1 : i }
  const raws = head.raw.map(([name, prop, walk]) => { const { skin: s, kind } = kindOf(name); return [skin(s), prop === null ? -1 : skin(prop), walk, kind] })
  if (raws.some(r => r[3])) b.kinds = []
  for (let y = 0; y < f.h; y++) {
    const ground = b.ground[f.y + y] = [], prop = b.prop[f.y + y] = [], walkG = b.walkG[f.y + y] = [], kind = b.kinds && (b.kinds[f.y + y] = [])
    for (let x = 0; x < f.w; x++) {
      const n = raw(y * f.w + x), X = f.x + x
      if (n === NONE) continue
      ;[ground[X], prop[X], walkG[X]] = raws[n]
      if (kind) kind[X] = raws[n][3]
    }
  }
  const inside = outside => {
    const map = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
      const n = cell(y * w + x)
      if (n !== NONE) return { ...cells[n] }
      const o = T.toOutside(x, y)
      return outside.map[o.Y][o.X]
    }))
    const lists = tides?.map(t => ({ get at() { return t.at }, cell: i => cells[t.of[i]], *[Symbol.iterator]() { for (let i = 0; i < t.at.length; i++) yield [t.at[i], cells[t.of[i]]] } }))
    return { ...head.deep, map, laid: { ...head.laid, marks: head.laid.marks.map(m => m.id in STAMPS ? { ...m, stamp: STAMPS[m.id] } : m) }, ...(lists && { tides: lists }) }
  }
  return { name, field: { T, b, planned: f.planned }, inside }
}

// Whether two lands written down are the same land, by what is in them, however
// their cells are numbered: null, or the first difference { what, x, y, was, is }
// (`x`, `y` the deep's cell, null for what is no cell; `what` 'ebb 3' for a tile the
// third ebb changes in one of them otherwise than in the other, or not at all).
export function sameLand(a, b) {
  const A = open(a), B = open(b)
  const text = v => JSON.stringify(v, (_, u) => u && typeof u === 'object' && !Array.isArray(u) ? Object.fromEntries(Object.entries(u).sort()) : u)
  const rest = ({ head: { cells, raw, deep, tides, ...h } }) => ({ ...h, ...deep, ...(tides && { tides: tides.length }) }), ra = rest(A), rb = rest(B)
  const other = keys => { for (const what of keys) if (text(ra[what]) !== text(rb[what])) return { what, x: null, y: null, was: ra[what], is: rb[what] }; return null }
  const cells = (what, box, na, nb, va, vb) => {
    const ta = va.map(text), tb = vb.map(text)
    for (let i = 0; i < box.w * box.h; i++) {
      const p = na(i), q = nb(i)
      if (ta[p] !== tb[q]) return { what, x: box.x + i % box.w, y: box.y + Math.floor(i / box.w), was: va[p] ?? null, is: vb[q] ?? null }
    }
    return null
  }
  const ebbs = () => {
    const ta = A.head.cells.map(text), tb = B.head.cells.map(text)
    for (const [k, p] of A.tides?.entries() ?? []) for (let i = 0, j = 0, q = B.tides[k]; i < p.at.length || j < q.at.length; i++, j++) {
      const at = p.at[i] ?? Infinity, bt = q.at[j] ?? Infinity, tile = Math.min(at, bt)
      if (at !== bt || ta[p.of[i]] !== tb[q.of[j]]) return { what: `ebb ${k + 1}`, x: tile % ra.w, y: Math.floor(tile / ra.w), was: at === tile ? A.head.cells[p.of[i]] : null, is: bt === tile ? B.head.cells[q.of[j]] : null }
    }
    return null
  }
  return other(['name', 'w', 'h', 'field', 'tides'])
    ?? cells('cell', { x: 0, y: 0, w: ra.w, h: ra.h }, A.cell, B.cell, A.head.cells, B.head.cells)
    ?? cells('raw cell', ra.field, A.raw, B.raw, A.head.raw, B.head.raw)
    ?? ebbs()
    ?? other([...new Set([...Object.keys(ra), ...Object.keys(rb)])])
}
