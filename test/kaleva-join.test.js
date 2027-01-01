// Both Kalevanlinna maps built from one land (renderer/pocket/deep-parts.js,
// kaleva-outside.js): each deep's land laid first, the outside's fields
// filled from it, the outside's land laid into each deep where the deep takes
// it, then both finished, each deep holding the outside's own cells over its
// region's shared zone (mouth.js). One build of the whole map, in its phases
// (as kaleva-lay.js layKaleva runs them), the outside's field compared with its
// deep's land between the phases.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { REGIONS, MAP, FIELDS, BODIES, CITY_AT, CITY_SIZE, axesOf, bodyAt, fieldAt } from '../renderer/pocket/kaleva.js'
import { MARGIN } from '../renderer/pocket/mouth.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { kindAt, seaAt } from '../renderer/pocket/kaleva-land.js'
import { makeLagoon } from '../renderer/pocket/lagoon.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { PAIRS } from '../renderer/pocket/kaleva-growth.js'
import { plainFor } from '../renderer/data/strand-beds.js'
import { TILE } from '../renderer/systems/entities.js'

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const walkable = (map, x, y) => map[y]?.[x]?.tile === TILE.FLOOR

// the build; and, between the outside's laying and its finishing, every field
// cell whose ground, prop or way differs from its deep's land
const files = given(), { strips, monuments } = files
let outside, deeps, lands, fieldOff
before(() => {
  lands = Object.fromEntries(REGIONS.map(n => [n, layRegion(n, strips[n], monuments, files)]))
  const o = layKalevaOutside(lands)
  fieldOff = {}
  for (const name of REGIONS) {
    const { T, b } = lands[name], off = []
    let n = 0
    for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
      if (!fieldAt(name, X, Y)) continue
      const p = T.toDeep(X, Y), skin = (bb, i) => i < 0 ? null : bb.palette[i]
      const g = [skin(o.b, o.b.ground[Y][X]), skin(b, b.ground[p.y][p.x])], q = [skin(o.b, o.b.prop[Y][X]), skin(b, b.prop[p.y][p.x])]
      const k = [o.b.walkG[Y][X], b.walkG[p.y][p.x]], m = [kindAt(o.b, X, Y), kindAt(b, p.x, p.y)]
      if (g[0] !== g[1] || q[0] !== q[1] || k[0] !== k[1] || m[0] !== m[1]) off.push(`${X},${Y}: ${g} ${q} ${k} ${m}`)
      n++
    }
    fieldOff[name] = { off, n }
  }
  for (const name of REGIONS) joinLand(lands[name], o)
  outside = finishKalevaOutside(o)
  deeps = Object.fromEntries(REGIONS.map(n => [n, finishKalevaDeep(lands[n], outside)]))
})
const DRAWN = ['skin', 'overlay', 'deco', 'tile', 'tone', 'bed', 'lies']

// the zone's cells, as outside cells with their deep cell
function zoneCells(T) {
  const z = T.zoneBox, out = []
  for (let Y = z.Y0; Y <= z.Y1; Y++) for (let X = z.X0; X <= z.X1; X++) out.push({ X, Y, ...T.toDeep(X, Y) })
  return out
}
const inZone = (T, x, y) => { const { X, Y } = T.toOutside(x, y); return T.zone(X, Y) }
const onMap = (X, Y) => X >= 0 && Y >= 0 && X < MAP.w && Y < MAP.h
// a deep cell that shows the outside's own land: what it takes of it beside the
// region's body and towards the city (mouth.js `taken`)
const outsidesOwn = (T, x, y) => T.taken(x, y) > 0
// the deepest row of the zone across the mouth (its far edge, by d)
function zoneFar(T) {
  let far = -Infinity
  for (const c of zoneCells(T)) { const { a, d } = T.adOf(c.x, c.y); if (a >= T.body.a0 && a <= T.body.a1) far = Math.max(far, d) }
  return far
}
// a two-cell thing's other half, by the half on (x, y): [dx, dy, the skin it
// must wear], or null. (An autumn tree's top alone is its kit's small kind,
// terrain/kit.js AUTUMN: a whole thing of one cell.)
function partner(skin) {
  if (skin === 'ow_tree_autumn_top') return null
  for (const [first, second, dx, dy] of PAIRS) {
    if (skin === first) return [dx, dy, second]
    if (skin === second) return [-dx, -dy, first]
  }
  return null
}
// the city's own cells (copied in whole; its top row's pines have their tops
// in the Wilds' piece above, which the outside never had: as at 6300223c)
const inCity = (X, Y) => X >= CITY_AT.x && Y >= CITY_AT.y && X <= CITY_AT.x + CITY_SIZE && Y <= CITY_AT.y + CITY_SIZE
// every half thing on a map: a half of a pair whose other half is not there
function halves(map, f = () => true) {
  const out = []
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    const o = map[y][x].overlay, p = partner(o)
    if (!p || !f(x, y)) continue
    if (map[y + p[1]]?.[x + p[0]]?.overlay !== p[2]) out.push(`${o} at ${x},${y}`)
  }
  return out
}

for (const name of REGIONS) {
  test(`${name}: every cell of the zone is one object on both maps`, () => {
    const T = lands[name].T, deep = deeps[name], cells = zoneCells(T)
    let n = 0
    for (const c of cells) {
      assert.ok(c.x >= 0 && c.y >= 0 && c.x < deep.w && c.y < deep.h, `zone cell ${c.X},${c.Y} off the deep at ${c.x},${c.y}`)
      assert.ok(deep.map[c.y][c.x] === outside.map[c.Y][c.X], `zone cell ${c.X},${c.Y} (deep ${c.x},${c.y}) is two objects`)
      n++
    }
    // the zone holds the band between the switch lines across the body's whole width
    for (let a = T.body.a0; a <= T.body.a1; a++) for (let d = T.lines.out; d <= T.lines.in; d++) {
      const p = T.cell(a, d)
      assert.ok(inZone(T, p.x, p.y), `the band's ${a},${d} is not in the zone`)
    }
    assert.ok(n > 10000, `${n} cells shared`)
  })

  test(`${name}: beyond the zone, for MARGIN cells, the two maps draw the same`, () => {
    const T = lands[name].T, deep = deeps[name], far = zoneFar(T), off = [], across = zoneCells(T).map(c => T.adOf(c.x, c.y).a), from = across.reduce((m, a) => Math.min(m, a)), to = across.reduce((m, a) => Math.max(m, a))
    let n = 0
    for (let d = far + 1; d <= far + MARGIN; d++) for (let a = from; a <= to; a++) {
      const p = T.cell(a, d), { X, Y } = T.toOutside(p.x, p.y)
      assert.ok(!inZone(T, p.x, p.y), `${a},${d} is in the zone`)
      const c = deep.map[p.y][p.x], q = outside.map[Y][X]
      assert.ok(c !== q, `${a},${d}: one object past the zone`)
      for (const k of DRAWN) if ((c[k] ?? null) !== (q[k] ?? null)) off.push(`${a},${d} (outside ${X},${Y}) ${k}: ${c[k]} / ${q[k]}`)
      n++
    }
    assert.ok(n === MARGIN * (to - from + 1) && n > MARGIN * 90, `${n} cells compared`)
    assert.ok(off.length === 0, `${off.length} of ${n} differ: ${off.slice(0, 6).join('; ')}`)
  })

  test(`${name}: nothing two cells tall is cut by the zone's edge`, () => {
    const T = lands[name].T, deep = deeps[name]
    // the pairs that straddle the zone's edge on the deep, each whole (the
    // mountain has some; the marsh and the strand, today, none)
    for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
      const o = deep.map[y][x].overlay, p = partner(o) ?? (o === 'ow_tree_autumn_top' && deep.map[y + 1]?.[x]?.overlay === 'ow_tree_autumn_trunk' ? [0, 1, 'ow_tree_autumn_trunk'] : null)
      if (!p) continue
      const X = x + p[0], Y = y + p[1]
      if (inZone(T, x, y) === inZone(T, X, Y)) continue
      assert.equal(deep.map[Y]?.[X]?.overlay, p[2], `${o} at ${x},${y} across the zone's edge`)
    }
    // and none anywhere on either map: by the field's edge, the zone's, the
    // edge of what the deep takes from the outside, or a map's edge
    assert.deepEqual(halves(deep.map, (x, y) => { const o = T.toOutside(x, y); return !inCity(o.X, o.Y) }), [], 'in the deep')
    assert.deepEqual(halves(outside.map, (x, y) => !inCity(x, y) && (REGIONS.some(r => fieldAt(r, x, y)) || T.zone(x, y))), [], 'in the outside\'s fields and this zone')
  })

  // The way in is the entrance's: from the wide part a walk meets the first
  // stretch (d < the mouth's length) only in its tiles, and past the switch
  // lines no step of it leads onto the land beside the body, which is the
  // outside's: on the outside one walks round the region there.
  test(`${name}: the mouth is the only way in`, () => {
    const T = lands[name].T, deep = deeps[name], { length } = T.mouth
    const p = deep.place, seen = new Uint8Array(deep.w * deep.h), stack = [p.y * deep.w + p.x]
    assert.ok(walkable(deep.map, p.x, p.y), 'the place is walked on')
    seen[stack[0]] = 1
    let met = 0, n = 0
    while (stack.length) {
      const i = stack.pop(), x = i % deep.w, y = (i / deep.w) | 0
      n++
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx, ny = y + dy, j = ny * deep.w + nx
        if (!walkable(deep.map, nx, ny) || seen[j]) continue
        if (T.adOf(nx, ny).d < length) {
          // the flood stops at the mouth: what it meets there is the entrance's
          assert.ok(T.inStrip(nx, ny), `the wide part meets ${nx},${ny} (a ${T.adOf(nx, ny).a}, d ${T.adOf(nx, ny).d}), not the mouth`)
          seen[j] = 1; met++
          continue
        }
        seen[j] = 1; stack.push(j)
      }
    }
    // (the marsh is a maze of banks in the water, the strand has the sea round it)
    assert.ok(n > { mountain: 50000, marsh: 13000, strand: 30000 }[name], `${n} cells of the wide part reached`)
    // (the mountain's entrance ends in a gap between the rocks, the marsh's at the maze's gate)
    assert.ok(met >= { mountain: 20, marsh: 5, strand: 50 }[name], `the wide part meets ${met} cells of the mouth`)
    // and on through the entrance to the out line, never off its tiles
    const mid = T.adOf(p.x, p.y), from = Array.from({ length: deep.w * deep.h }, (_, i) => i).filter(i => seen[i] && T.adOf(i % deep.w, Math.floor(i / deep.w)).d === length - 1)
    assert.ok(from.length && mid)
    const in2 = new Set(from), todo = [...from]
    for (const i of todo) { const x = i % deep.w, y = (i - x) / deep.w; for (const [dx, dy] of ORTHO) { const X = x + dx, Y = y + dy, j = Y * deep.w + X, { d } = T.adOf(X, Y); if (in2.has(j) || d >= length || d <= T.lines.out || !walkable(deep.map, X, Y)) continue; assert.ok(T.inStrip(X, Y) && (d >= T.body.share || T.inField(X, Y)), `off the region at ${X},${Y} (d ${d})`); in2.add(j); todo.push(j) } }
    assert.ok([...in2].some(i => T.adOf(i % deep.w, Math.floor(i / deep.w)).d === T.lines.out + 1), 'the way out is walked to')
  })

  // (the outside's own land the deep shows, in the zone and beside the mouth,
  // is walked as the outside walks it: on the outside it is reached from the
  // city, and the outside has pockets of wood its spawn does not reach; a
  // wood beyond the flank's peaks is such a pocket in a deep. Every other
  // cell, the field's among them, is the deep's. An entrance of set tiles is as it was painted, nooks in its woods and
  // all: kaleva-strip.test.js says what it has to be)
  test(`${name}: every walkable cell of the deep reaches the mouth`, () => {
    const T = lands[name].T, deep = deeps[name], mid = Math.round((T.mouth.a0 + T.mouth.a1) / 2)
    // from behind the mouth, as near its middle as is walked on: he gets there
    // from the city, or no strip is sound (and the test above meets the mouth)
    const row = Array.from({ length: 41 }, (_, k) => T.cell(mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2), T.mouth.length)), from = row.find(c => walkable(deep.map, c.x, c.y))
    assert.ok(from, 'the land behind the mouth\'s middle is walked on')
    const seen = new Uint8Array(deep.w * deep.h), stack = [from.y * deep.w + from.x]
    seen[stack[0]] = 1
    while (stack.length) {
      const i = stack.pop(), x = i % deep.w, y = (i / deep.w) | 0
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx, ny = y + dy, j = ny * deep.w + nx
        if (walkable(deep.map, nx, ny) && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    const shut = []
    let n = 0
    for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
      if (!walkable(deep.map, x, y) || outsidesOwn(T, x, y) || (strips[name] && T.inStrip(x, y))) continue
      n++
      if (!seen[y * deep.w + x]) shut.push(`${x},${y} (d ${T.adOf(x, y).d})`)
    }
    assert.ok(n > { mountain: 50000, marsh: 14000, strand: 30000 }[name], `${n} walkable cells`)
    assert.ok(shut.length === 0, `${shut.length} walkable cells shut off: ${shut.slice(0, 12).join(' ')}`)
  })

  test(`${name}: beside and in the mouth, the deep walks where the outside walks`, () => {
    // over the deep's cells of the first stretch, as far in as the two look
    // alike: the body, and the outside's land beside it
    const T = lands[name].T, deep = deeps[name], length = T.body.share + MARGIN, off = []
    let n = 0, flank = 0
    for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
      const d = T.adOf(x, y).d
      if (d < 0 || d >= length) continue
      const { X, Y } = T.toOutside(x, y)
      if (!onMap(X, Y) || !(T.inField(x, y) || T.taken(x, y))) continue
      const a = walkable(deep.map, x, y), b = walkable(outside.map, X, Y)
      if (a !== b) off.push(`${x},${y} (outside ${X},${Y}, d ${d}): ${a} / ${b}`)
      n++
      if (!T.inField(x, y)) flank++
    }
    assert.ok(n > 4000 && flank > 2000, `${n} cells, ${flank} beside the body`)
    assert.ok(off.length === 0, `${off.length} of ${n} walk otherwise: ${off.slice(0, 8).join('; ')}`)
  })

  test(`${name}: what the outside has of the region is the deep's land`, () => {
    const T = lands[name].T, deep = deeps[name], { off, n } = fieldOff[name]
    // laid: every field cell's ground, prop and way are its deep's
    assert.ok(n > 1400, `${n} field cells`)
    assert.ok(off.length === 0, `${off.length} of ${n} field cells laid otherwise: ${off.slice(0, 6).join('; ')}`)
    // drawn: and so drawn alike on both maps, but in the last two rows that look
    // alike and past them (where the outside closes it, and the deep goes on)
    const drawn = []
    let k = 0, grown = 0
    for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
      if (!fieldAt(name, X, Y)) continue
      const p = T.toDeep(X, Y)
      if (T.adOf(p.x, p.y).d >= T.body.share + MARGIN - 2) continue
      const c = deep.map[p.y][p.x], q = outside.map[Y][X]
      for (const key of DRAWN) if ((c[key] ?? null) !== (q[key] ?? null)) drawn.push(`${X},${Y} ${key}: ${c[key]} / ${q[key]}`)
      k++
      if (q.overlay) grown++
    }
    assert.ok(drawn.length === 0, `${drawn.length} of ${k} drawn otherwise: ${drawn.slice(0, 6).join('; ')}`)
    // and it is dressed land, not plain ground
    assert.ok(grown > 0.03 * k, `${grown} of ${k} field cells hold something`)
  })
}

test('a ground of the strand\'s own has the game\'s plain ground under it on both maps, and no bank or edge lies on it or by it', () => {
  const { T } = lands.strand, { map, w, h } = deeps.strand, bad = [], lagoon = makeLagoon(seaAt)
  let field = 0
  const look = (what, at, X, Y, x, y) => {
    const c = at(X, Y)
    if (c.bed && c.skin !== plainFor(c.bed, x, y)) bad.push(`${what} ${X},${Y}: ${c.skin} under ${c.bed}`)
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (at(X + u, Y + v)?.bed) { if (/_edge_|^ow_(bank|shore)_|^ow_water_(?![01]$)/.test(c.skin)) bad.push(`${what} ${X},${Y}: ${c.skin} by ${at(X + u, Y + v).bed}`); return !!c.bed }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) look('strand', (X, Y) => map[Y]?.[X], x, y, x, y)
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) { const p = T.toDeep(X, Y); if (look('outside', (u, v) => outside.map[v]?.[u], X, Y, p.x, p.y)) field++ }
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length}`)
  // (on the outside they are the islet's and its lagoon's: lagoon.js)
  assert.ok(field > 2500, `${field} cells have one`)
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) if (![undefined, null, 'heath'].includes(outside.map[Y][X].bed)) { const p = T.toDeep(X, Y); assert.ok(T.inField(p.x, p.y) || lagoon(X, Y) === outside.map[Y][X].bed, `${X},${Y}: ${outside.map[Y][X].bed}`) }
})

// The user, 2027-01-01: the regions are to be things one goes round. On the outside map, from the square, every tile of
// the way round each is walked to, and along that way nothing switches him (mouth-session.js switchesIn: on the body alone).
test('one walks all the way round each region, a tile and no more off it at the nearest, and nobody gets onto it but by its mouth', () => {
  const at = (x, y) => y * MAP.w + x, { spawn } = outside
  for (const may of [c => c.tile === TILE.FLOOR, c => c.tile === TILE.FLOOR || /^ow_(tree|bush|deadtree)/.test(c.overlay ?? '')]) for (const name of REGIONS) {
    const T = lands[name].T, line = (x, y) => bodyAt(name, x, y) && axesOf(name, x, y).d >= T.lines.in
    const seen = new Uint8Array(MAP.w * MAP.h), todo = [at(spawn.x, spawn.y)]
    seen[todo[0]] = 1
    for (const i of todo) { const x = i % MAP.w, y = (i - x) / MAP.w; if (line(x, y)) { assert.equal(axesOf(name, x, y).d, T.lines.in, `${name}: in at ${x},${y}`); continue } for (const [dx, dy] of ORTHO) { const c = outside.map[y + dy]?.[x + dx], j = at(x + dx, y + dy); if (c && !seen[j] && may(c)) { seen[j] = 1; todo.push(j) } } }
    // round its middle, in steps of five degrees: in every direction past the line somebody can stand within 16 tiles of it
    const mid = BODIES[name].deep / 2, near = new Map()
    for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) {
      if (!seen[at(x, y)] || bodyAt(name, x, y)) continue
      const { v, d } = axesOf(name, x, y), k = Math.floor((Math.atan2(d - mid, v) + Math.PI) / (Math.PI / 36)), far = Math.hypot(v, d - mid)
      near.set(k, Math.min(near.get(k) ?? Infinity, far))
    }
    for (let k = 0; k < 72; k++) { const a = (k + 0.5) * Math.PI / 36 - Math.PI; let edge = 0; for (let r = 0; r < 90; r++) { const v = Math.cos(a) * r, d = mid + Math.sin(a) * r, [x, y] = name === 'marsh' ? [FIELDS.marsh.x1 - d, (FIELDS.marsh.y0 + FIELDS.marsh.y1) / 2 + v] : [191.5 + v, name === 'mountain' ? FIELDS.mountain.y1 - d : FIELDS.strand.y0 + d]; if (bodyAt(name, Math.round(x), Math.round(y))) edge = r } assert.ok((near.get(k) ?? Infinity) <= edge + 16, `${name}, ${k * 5} degrees: ${near.get(k)} from its middle, its edge at ${edge}`) }
    // and those places are one way round: cut it behind the region, and it is still one piece by the city's side only
    const ring = new Uint8Array(MAP.w * MAP.h), ok = (x, y) => seen[at(x, y)] && !bodyAt(name, x, y) && (d => d < mid + 60)(axesOf(name, x, y).d)
    const sides = [-1, 1].map(side => todo.find(i => { const x = i % MAP.w, y = (i - x) / MAP.w, { v, d } = axesOf(name, x, y); return ok(x, y) && Math.sign(v) === side && Math.abs(d - mid) < 1 && Math.abs(v) < BODIES[name].half + 16 }))
    assert.ok(sides.every(i => i !== undefined), `${name}: nobody stands beside it`)
    const walk = [sides[0]]
    ring[sides[0]] = 1
    for (const i of walk) { const x = i % MAP.w, y = (i - x) / MAP.w; for (const [dx, dy] of ORTHO) { const X = x + dx, Y = y + dy, j = at(X, Y); if (ok(X, Y) && axesOf(name, X, Y).d > 8 && !ring[j]) { ring[j] = 1; walk.push(j) } } }
    assert.equal(ring[sides[1]], 1, `${name}: no way round behind it`)
  }
})
