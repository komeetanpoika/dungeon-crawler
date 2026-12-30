// A place kept as two pictures and a text plan (data/monuments.js), made ready
// for the land and put on it. The tool that lays the regions does this ahead of
// time (tools/pocket/lay-land.mjs): the game reads the finished tiles.
//
// The text plan, `<id>.txt`. Lines that begin with `;` are notes. Then what its
// floor is, `floor stone`, `floor grass`, or `floor land` for whatever the land
// has there. Then the rows, a letter a tile:
//   #  stops him           .  is walked on       +  is walked on, and its trail comes to it
//   ~  water               (a space)  the land's own
// With four times as many rows it is a letter a small square (systems/fine.js),
// and only `#`, `.` and spaces. After a line `[things]`, rows again, a letter a
// tile: `0` is never seen through, `1` to `9` and `a` to `z` are things, each of
// which opens as a whole, `.` is none (render/see-behind.js). Those too may be told a
// letter a small square, four rows to a tile; then every one that is painted has its
// letter, a tile is the thing most of it belongs to, and `parts` keeps them apart.
// A tile the plan leaves to the land but one of the pictures paints on (a shadow, the
// top of what towers up) is cleared, and is the land's still: its ground, or its water.
//
// On a finished tile (dressMonument): `lies`, the square of the ground's
// picture; `overlay` with `over`, the square of what stands; `hides`, which
// sixteenths of that are painted, unless all are; `thing`; and `edge` on a tile
// of small squares.
// Pure; DOM-free. Pictures are { width, height, pixels }, four bytes a pixel.
import { MONUMENTS, squareName } from '../data/monuments.js'
import { WATER_SKINS } from '../terrain/lib.js'
import { edgeBit } from '../systems/fine.js'
import { floorSkin, dirtSkin, grassSkin } from './plan-ground.js'

const PX = 16                                   // art pixels a tile
const PAINTED = 128                             // a pixel this opaque is painted (less is shadow or glow)
const FEET = 8                                  // his feet are this far below his middle, art px
const FLOORS = ['stone', 'grass', 'land']
const THINGS = '0123456789abcdefghijklmnopqrstuvwxyz'
const NONE = 255                                // a small square that is no thing's

// The place, or an error that names the file and the tile of the first slip in it:
//   { id, w, h, reach, floor, way, cells, ground, parts }
// `way`: the tile its trail comes to, { dx, dy }, or null. A cell:
//   { dx, dy, kind, lies, stands, hides, thing, edge }
// `kind`: 'open', 'stop', 'part' (small squares, `edge`), 'water', or 'land' where
// the plan says nothing; `lies` and `stands`: the names of its squares, null where
// nothing is painted. `ground`: that picture. `parts`: null, or where the things are told in small squares
// { of, picture }: each one's number, 4 * w to a row, 255 for none, and the
// picture of what stands. `file`: what a slip in the text is told by.
export function readMonument(id, text, { ground, stands }, size = MONUMENTS[id], file = `${id}.txt`) {
  const { w, h, reach } = size
  for (const [pic, name] of [[ground, 'ground'], [stands, 'stands']]) {
    if (pic.width !== w * PX || pic.height !== h * PX) throw new Error(`${id}-${name}.png is ${pic.width} x ${pic.height}, not ${w * PX} x ${h * PX}`)
  }
  const plan = readPlan(file, text, w, h), cells = []
  const alpha = (pic, x, y) => (x >= 0 && y >= 0 && x < pic.width && y < pic.height ? pic.pixels[(y * pic.width + x) * 4 + 3] : 0)
  const seen = (x, y) => alpha(ground, x, y) >= PAINTED || alpha(stands, x, y) >= PAINTED
  const nothing = (dx, dy) => new Error(`${file} ${dx},${dy}: stops him with nothing to see there`)
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    const lies = isPainted(ground, dx, dy), up = isPainted(stands, dx, dy)
    let { kind, edge } = plan.at(dx, dy)
    if (!kind && !lies && !up) continue
    kind ??= 'land'
    if (kind === 'stop') {
      let n = 0
      for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) if (seen(dx * PX + x, dy * PX + y)) n++
      if (n < PX * PX / 4) throw nothing(dx, dy)
    }
    // (of a small square: something within 4 of where his feet would be)
    if (kind === 'part') for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      if (!(edge & edgeBit(c, r))) continue
      const mx = dx * PX + c * 4 + 2, my = dy * PX + r * 4 + 2 + FEET
      let any = false
      for (let y = my - 4; y < my + 4 && !any; y++) for (let x = mx - 4; x < mx + 4 && !any; x++) any = seen(x, y)
      if (!any) throw nothing(dx, dy)
    }
    cells.push({
      dx, dy, kind,
      lies: lies ? squareName(id, 'g', dx, dy) : null,
      stands: up ? squareName(id, 's', dx, dy) : null,
      hides: up ? hidesOf(stands, dx, dy) : undefined,
      thing: up ? plan.thing(dx, dy) : undefined,
      edge,
    })
  }
  if (plan.of) for (let i = 0; i < plan.of.length; i++) {
    const c = i % (w * 4), r = (i - c) / (w * 4)
    if (plan.of[i] === NONE && anyOn(stands, c * 4, r * 4, 4)) throw new Error(`${file} [things] ${c >> 2},${r >> 2}: painted, and no thing's`)
  }
  return { id, w, h, reach, floor: plan.floor, way: plan.way, cells, ground, parts: plan.of && { of: plan.of, picture: stands } }
}

function readPlan(file, text, w, h) {
  const lines = text.replaceAll('\r', '').replace(/\n$/, '').split('\n').filter(line => !line.startsWith(';'))
  const [, floor = lines[0]] = /^floor (.*\S)\s*$/.exec(lines[0] ?? '') ?? []
  if (!FLOORS.includes(floor)) throw new Error(`${file}: floor '${floor}'`)
  const cut = lines.indexOf('[things]')
  const rows = lines.slice(1, cut < 0 ? lines.length : cut), things = cut < 0 ? [] : lines.slice(cut + 1)
  const count = n => `${n} row${n === 1 ? '' : 's'}`
  if (rows.length !== h && rows.length !== 4 * h) throw new Error(`${file}: ${count(rows.length)}, not ${h} or ${4 * h}`)
  if (cut >= 0 && things.length !== h && things.length !== 4 * h) throw new Error(`${file} [things]: ${count(things.length)}, not ${h} or ${4 * h}`)

  // each letter looked at once, in rows of `k` letters a tile
  const check = (list, name, known, k) => list.forEach((row, r) => [...row].forEach((letter, c) => {
    const at = `${name} ${Math.floor(c / k)},${Math.floor(r / k)}: '${letter}'`
    if (!known.includes(letter)) throw new Error(at)
    if (c >= w * k && letter !== ' ') throw new Error(`${at} past the last tile`)
  }))
  const k = rows.length / h, small = k === 4, fine = things.length === 4 * h
  check(rows, file, small ? '#. ' : '#.+~ ', k)
  check(things, `${file} [things]`, `${THINGS}. `, fine ? 4 : 1)

  let way = null
  if (!small) rows.forEach((row, dy) => [...row].forEach((letter, dx) => {
    if (letter !== '+') return
    if (way) throw new Error(`${file}: two '+'`)
    way = { dx, dy }
  }))
  const kinds = { '#': 'stop', '.': 'open', '+': 'open', '~': 'water' }
  const at = (dx, dy) => {
    if (!small) return { kind: kinds[rows[dy][dx]] }
    let edge = 0, open = false
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const letter = rows[dy * 4 + r][dx * 4 + c]
      if (letter === '#') edge |= edgeBit(c, r)
      if (letter === '.') open = true
    }
    return edge ? { kind: 'part', edge } : { kind: open ? 'open' : undefined }
  }
  const number = (row, col) => { const n = THINGS.indexOf(things[row]?.[col] ?? ' '); return n < 0 ? NONE : n }
  const of = fine ? Uint8Array.from({ length: 16 * w * h }, (_, i) => number(Math.floor(i / (4 * w)), i % (4 * w))) : null
  // (of a tile of small squares: the one it has most of)
  const thing = (dx, dy) => {
    if (!fine) { const n = number(dy, dx); return n === NONE ? undefined : n }
    const n = new Map()
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const v = of[(dy * 4 + r) * 4 * w + dx * 4 + c]; if (v !== NONE) n.set(v, (n.get(v) ?? 0) + 1) }
    return [...n].reduce((a, b) => (b[1] > a[1] ? b : a), [undefined, 0])[0]
  }
  return { floor, way, at, thing, of }
}

// is there anything at all on the picture in a square of `n` pixels, (x0, y0) its first; and on its tile (dx, dy)
function anyOn({ width, pixels }, x0, y0, n) {
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) if (pixels[(y * width + x) * 4 + 3]) return true
  return false
}
const isPainted = (pic, dx, dy) => anyOn(pic, dx * PX, dy * PX, PX)

// the sixteenths of it that are painted over at least half, or undefined when all of them are
export function hidesOf({ width, pixels }, dx, dy) {
  let bits = 0
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    let n = 0
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (pixels[((dy * PX + r * 4 + y) * width + dx * PX + c * 4 + x) * 4 + 3] >= PAINTED) n++
    if (n >= 8) bits |= edgeBit(c, r)
  }
  return bits === 0xffff ? undefined : bits
}

// The place's tiles on the builder, (x, y) its north-west one: what stood there
// cleared, what stops him shut, its water laid; all of it held (deep-parts.js
// makeHeld), with `reach` kept clear round what stops him. And before the foot of
// what stands nothing tall: four rows down from each tile of it and two columns
// to either side, for a crown there reaches up and would be drawn under it.
// (Beside it and behind it trees and rock may stand close: there the crown is
// behind it.)
export function layMonument(b, m, x, y, { holdPlace, keep }) {
  const up = new Set(m.cells.filter(c => c.stands).map(c => c.dy * m.w + c.dx))
  for (const c of m.cells) {
    const X = x + c.dx, Y = y + c.dy
    b.clearProp(X, Y)
    if (c.kind === 'water') b.g(X, Y, WATER_SKINS[(X + Y) & 1])
    if (c.kind !== 'open' && c.kind !== 'land') b.block(X, Y)
    holdPlace(X, Y, c.kind !== 'land', m.floor !== 'land')
    if (c.kind === 'stop' || c.kind === 'part') keep(X - m.reach, Y - m.reach, X + m.reach, Y + m.reach)
    if (!c.stands) continue
    let foot = c.dy
    while (up.has((foot + 1) * m.w + c.dx)) foot++
    keep(X - 2, y + foot + 1, X + 2, Y + 4)
  }
}

// Its floor, over the land laid round it, on every tile its plan has a letter
// for: stone; or grass, and trail on that wherever `way(x, y)` says that one
// runs (over bare stone too, where none was seen). The plan's own seed picks
// the tiles.
export function floorMonument(b, m, x, y, seed, way) {
  if (m.floor === 'land') return
  for (const c of m.cells) {
    const X = x + c.dx, Y = y + c.dy
    if (c.kind !== 'water' && c.kind !== 'land') b.g(X, Y, (m.floor === 'stone' ? floorSkin : way(X, Y) ? dirtSkin : grassSkin)(seed, X, Y))
  }
}

// Its squares on the finished tiles.
export function dressMonument(map, m, x, y) {
  for (const c of m.cells) {
    const cell = map[y + c.dy][x + c.dx]
    if (c.lies) cell.lies = c.lies
    if (c.edge !== undefined) cell.edge = c.edge
    if (!c.stands) continue
    cell.overlay = c.stands
    cell.over = true
    if (c.hides !== undefined) cell.hides = c.hides
    if (c.thing !== undefined) cell.thing = c.thing
  }
}

// The cell (readMonument) that one of the places in `list` ([{ m, x, y }]) has
// on tile (x, y), or null.
export function cellBy(list) {
  const at = new Map()
  for (const { m, x, y } of list) for (const c of m.cells) at.set((y + c.dy) * 65536 + x + c.dx, c)
  return (x, y) => at.get(y * 65536 + x) ?? null
}

// The same for the land round them: (x, y) → 0 nothing, 1 something that does not
// stop him, 2 something that does, 3 the top of what towers up over land that is
// not theirs.
export function builtBy(list) {
  const cell = cellBy(list)
  return (x, y) => {
    const c = cell(x, y)
    if (!c) return 0
    if (c.kind === 'land') return c.stands ? 3 : 1
    return c.kind === 'open' ? 1 : 2
  }
}
