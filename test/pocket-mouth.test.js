// A region's fixed mouth (renderer/pocket/mouth.js): one offset between the
// outside and the deep, the two switch lines and the shared zone, for the
// Kalevanlinna map's three regions.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REGIONS, FIELDS, DEEPS, MAP, CITY_AT, CITY_SIZE, BODIES, bodyAt, fieldAt } from '../renderer/pocket/kaleva.js'
import { STEP, PAD } from '../renderer/pocket/mirage.js'
import { SIGHT } from '../renderer/wilds/desert.js'
import { LINE, MARGIN, VIEW_MAX, reachFor, kalevaMouth, exactWindow } from '../renderer/pocket/mouth.js'

const AXES = { N: { city: [0, 1] }, S: { city: [0, -1] }, W: { city: [1, 0] } }
const CITY = { x0: CITY_AT.x, y0: CITY_AT.y, x1: CITY_AT.x + CITY_SIZE - 1, y1: CITY_AT.y + CITY_SIZE - 1 }
// Chebyshev distance from a cell to the city's box (0 inside it)
const toCity = (X, Y) => Math.max(CITY.x0 - X, X - CITY.x1, CITY.y0 - Y, Y - CITY.y1, 0)
// the cells of a field at one d, as outside cells
function fieldRow(T, d) {
  const out = []
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
    if (!fieldAt(T.name, X, Y)) continue
    const o = T.toDeep(X, Y)
    if (T.adOf(o.x, o.y).d === d) out.push({ X, Y })
  }
  return out
}

test('no outside cell is of two regions, and none takes another\'s for the land beside it', () => {
  const Ts = REGIONS.map(kalevaMouth)
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
    const of = REGIONS.filter(n => bodyAt(n, X, Y))
    assert.ok(of.length <= 1, `${X},${Y}: ${of}`)
    if (of.length) for (const T of Ts) if (T.name !== of[0]) { const c = T.toDeep(X, Y); assert.ok(T.taken(c.x, c.y) !== 2, `${X},${Y}: the ${of[0]}'s, in the ${T.name}'s deep`) }
  }
})

test('reachFor is boxFor without the clamp, plus 3', () => {
  const r = reachFor(VIEW_MAX)
  assert.ok(r.l === 46 && r.r === 46 && r.u === 28 && r.d === 31)
  assert.ok(LINE.out === 4 && LINE.in === 6 && MARGIN === 4)
})

for (const name of REGIONS) {
  const T = kalevaMouth(name), f = FIELDS[name], side = f.side
  const reach = reachFor(VIEW_MAX)

  test(`${name}: the offset is whole steps`, () => {
    assert.ok(T.offset.dx % STEP === 0 && T.offset.dy % STEP === 0, `${T.offset.dx}, ${T.offset.dy}`)
  })

  test(`${name}: toDeep and toOutside undo each other, and d is 0 on the field's first row`, () => {
    for (const [X, Y] of [[0, 0], [f.x0, f.y0], [f.x1, f.y1], [123, 77]]) {
      const o = T.toDeep(X, Y), b = T.toOutside(o.x, o.y)
      assert.ok(b.X === X && b.Y === Y)
    }
    // the field's box row nearest the city
    const row = side === 'N' ? f.y1 : side === 'S' ? f.y0 : f.x1
    const [X, Y] = side === 'W' ? [row, f.y0 + 5] : [f.x0 + 5, row]
    const o = T.toDeep(X, Y)
    assert.ok(T.adOf(o.x, o.y).d === 0 && T.rimDepth(o.x, o.y) === 0)
    // and the field's far row is d = length - 1
    const far = side === 'N' ? f.y0 : side === 'S' ? f.y1 : f.x0
    const q = T.toDeep(...(side === 'W' ? [far, f.y0 + 5] : [f.x0 + 5, far]))
    assert.ok(T.adOf(q.x, q.y).d === T.mouth.length - 1)
    // the mouth is the field's width laid on the deep, centred
    assert.ok(T.mouth.a1 - T.mouth.a0 + 1 === (side === 'W' ? f.y1 - f.y0 + 1 : f.x1 - f.x0 + 1))
    assert.ok(Math.abs((T.mouth.a0 + T.mouth.a1) / 2 - (DEEPS[name].along - 1) / 2) <= STEP / 2)
    assert.ok(T.mouth.length === (side === 'W' ? f.x1 - f.x0 + 1 : f.y1 - f.y0 + 1))
  })

  test(`${name}: no city cell within sight while he stands in the deep`, () => {
    const row = fieldRow(T, LINE.out)
    assert.ok(row.length > 0)
    for (const { X, Y } of row) assert.ok(toCity(X, Y) > SIGHT.base, `${X},${Y}: ${toCity(X, Y)}`)
  })

  test(`${name}: the window at the in line ends where both maps are one land, at 2560 x 1440`, () => {
    // the reach away from the city: up for the north, left for the west, down for the south
    const away = side === 'N' ? reach.u : side === 'W' ? reach.l : reach.d
    assert.ok(LINE.in + away < T.body.share, `${LINE.in} + ${away} >= ${T.body.share}`)
    assert.ok(T.body.share + MARGIN < BODIES[name].deep && BODIES[name].deep < T.mouth.length + MARGIN, 'the body closes behind it')
  })

  test(`${name}: the zone holds the whole window from every cell between the lines`, () => {
    let n = 0
    for (let d = LINE.out; d <= LINE.in; d++) for (const { X, Y } of fieldRow(T, d)) {
      n++
      assert.ok(T.inField(T.toDeep(X, Y).x, T.toDeep(X, Y).y), `${X},${Y} in the field`)
      for (const [dx, dy] of [[-reach.l, -reach.u], [reach.r, -reach.u], [-reach.l, reach.d], [reach.r, reach.d]]) {
        const cx = Math.max(0, Math.min(MAP.w - 1, X + dx)), cy = Math.max(0, Math.min(MAP.h - 1, Y + dy))
        assert.ok(T.zone(cx, cy), `${X},${Y} + ${dx},${dy}`)
      }
    }
    assert.ok(n > 0)
  })

  test(`${name}: the largest window a switch shows exactly is 2560 x 1440 or more`, t => {
    const e = exactWindow(T)
    t.diagnostic(`${name}: exact to ${e.w} x ${e.h} (room in tiles ${JSON.stringify(e.room)})`)
    assert.ok(e.w >= VIEW_MAX.w && e.h >= VIEW_MAX.h, `${e.w} x ${e.h}`)
    // and the zone holds that window's reach from the body's corners between the lines
    const r = reachFor(e)
    for (const a of [T.body.a0, T.body.a1]) for (const d of [LINE.out, LINE.in]) {
      const c = T.cell(a, d), o = T.toOutside(c.x, c.y)
      for (const [dx, dy] of [[-r.l, -r.u], [r.r, -r.u], [-r.l, r.d], [r.r, r.d]]) assert.ok(T.zone(o.X + dx, o.Y + dy), `${a},${d} + ${dx},${dy}`)
    }
    // one chunk more is not
    const r2 = reachFor({ w: e.w + 64, h: e.h }), r3 = reachFor({ w: e.w, h: e.h + 64 })
    assert.ok(r2.l > e.room.l || r2.r > e.room.r, 'wider is exact too')
    assert.ok(r3.u > e.room.u || r3.d > e.room.d, 'taller is exact too')
  })

  test(`${name}: in its deep the body is its own, and what lies beside it is the outside's, a little past what both maps hold`, () => {
    let field = 0, beside = 0
    for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
      const c = T.toDeep(X, Y), { a, d } = T.adOf(c.x, c.y), how = T.taken(c.x, c.y)
      if (fieldAt(name, X, Y)) { field++; assert.ok(bodyAt(name, X, Y) && d >= 0 && d < BODIES[name].deep && a >= T.body.a0 && a <= T.body.a1, `${X},${Y}`) }
      assert.equal(T.inField(c.x, c.y), fieldAt(name, X, Y), `${X},${Y}`)
      if (bodyAt(name, X, Y)) { assert.equal(how, 0, `${X},${Y}`); if (d < T.body.share + MARGIN) assert.ok(fieldAt(name, X, Y), `${X},${Y}: not laid as the deep has it`) }
      else if (T.zone(X, Y)) { assert.equal(how, d < 0 ? 1 : 2, `${X},${Y}`); if (d >= 0) beside++ }
      if (how === 2) assert.ok(d >= 0 && d < T.body.share + MARGIN + 8, `${X},${Y}: taken ${d} deep`)
      if (T.inStrip(c.x, c.y)) assert.ok(!how && a >= T.mouth.a0 && a <= T.mouth.a1 && d >= 0 && d < T.mouth.length, `${X},${Y}`)
    }
    assert.ok(field > 1400 && field < 3000 && beside > 2000, `${field} ${beside}`)
  })

  test(`${name}: the zone lies on the outside map and its box is whole`, () => {
    const z = T.zoneBox
    assert.ok(z.X0 >= 0 && z.Y0 >= 0 && z.X1 < MAP.w && z.Y1 < MAP.h)
    // (its far edge is the last row both maps hold; its others lie on whole chunks)
    const edges = { X0: z.X0, Y0: z.Y0, X1: z.X1 + 1, Y1: z.Y1 + 1 }, far = { N: 'Y0', S: 'Y1', W: 'X0' }[side]
    for (const [k, v] of Object.entries(edges)) if (k !== far) assert.equal(v % STEP, 0, k)
    assert.equal(edges[far], { N: f.y1 + 1 - T.body.share, S: f.y0 + T.body.share, W: f.x1 + 1 - T.body.share }[side])
    assert.ok(T.zone(z.X0, z.Y0) && T.zone(z.X1, z.Y1) && !T.zone(z.X0 - 1, z.Y0) && !T.zone(z.X1 + 1, z.Y1))
    // and on the deep: both corners shifted by the offset are on its map
    for (const [X, Y] of [[z.X0, z.Y0], [z.X1, z.Y1]]) {
      const o = T.toDeep(X, Y)
      assert.ok(o.x >= 0 && o.y >= 0 && o.x < T.w && o.y < T.h, `${o.x},${o.y} on ${T.w} x ${T.h}`)
    }
    // the whole field's mouth lies on the deep
    for (const [X, Y] of [[f.x0, f.y0], [f.x1, f.y1]]) {
      const o = T.toDeep(X, Y)
      assert.ok(o.x >= 0 && o.y >= 0 && o.x < T.w && o.y < T.h)
    }
    // the readout is 1 to 1 inside the zone
    const o = T.toDeep(z.X0 + 3, z.Y0 + 3), r = T.outsideOf(o.x, o.y)
    assert.ok(r.X === z.X0 + 3 && r.Y === z.Y0 + 3)
  })

  test(`${name}: the topology asks for no window`, () => {
    for (const fn of [T.cell, T.adOf, T.toDeep, T.toOutside, T.inField, T.inStrip, T.taken, T.zone, T.outsideOf, T.depthOf, T.rimDepth]) assert.ok(fn.length <= 2)
    const U = kalevaMouth(name)
    for (const k of ['w', 'h']) assert.ok(T[k] === U[k])
    assert.ok(T.offset.dx === U.offset.dx && T.offset.dy === U.offset.dy)
    for (const k of ['X0', 'Y0', 'X1', 'Y1']) assert.ok(T.zoneBox[k] === U.zoneBox[k])
    assert.ok(T.mouth.a0 === U.mouth.a0 && T.mouth.a1 === U.mouth.a1 && T.mouth.length === U.mouth.length)
    assert.ok(T.lines.out === LINE.out && T.lines.in === LINE.in && T.seam() === null && T.kind === 'mouth')
  })

  test(`${name}: the two axes turn with the side`, () => {
    const { along, depth } = DEEPS[name]
    assert.ok(T.name === name && T.side === side)
    assert.ok(T.deep.along === along && T.deep.depth === depth)
    const [pw, ph] = side === 'W' ? [depth, along] : [along, depth]
    const c0 = T.cell(0, 0), c1 = T.cell(along - 1, depth - 1)
    assert.ok(Math.abs(c1.x - c0.x) === pw - 1 && Math.abs(c1.y - c0.y) === ph - 1)
    const pad = side === 'S' ? T.h - depth : PAD // the south's pad is the smallest of 72 or more that makes the offset whole
    assert.ok(pad >= PAD)
    // the deep proper and the pad past the open rim are on the map; one more is not
    for (const c of [c0, c1, T.cell(0, -pad), T.cell(along - 1, -pad)]) assert.ok(c.x >= 0 && c.y >= 0 && c.x < T.w && c.y < T.h, `${c.x},${c.y}`)
    const off = T.cell(5, -pad - 1)
    assert.ok(off.x < 0 || off.y < 0 || off.x >= T.w || off.y >= T.h)
    // the open rim faces the city
    const r = T.cell(100, 0), r1 = T.cell(100, 1), city = AXES[side].city
    assert.ok(r.x - r1.x === city[0] && r.y - r1.y === city[1])
    for (const [a, d] of [[0, 0], [7, 300], [along - 1, depth - 1], [200, -5], [123, -PAD]]) {
      const c = T.cell(a, d), back = T.adOf(c.x, c.y)
      assert.ok(back.a === a && back.d === d && T.rimDepth(c.x, c.y) === d)
    }
    const at = d => T.depthOf(T.cell(9, d).x, T.cell(9, d).y)
    assert.ok(at(-3) === 0 && at(0) === 0 && at(1) > 0 && at(depth - 1) === 1)
  })
}
