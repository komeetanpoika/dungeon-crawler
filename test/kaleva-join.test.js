// Both Kalevanlinna maps built from one land (renderer/pocket/deep-parts.js,
// kaleva-outside.js): each deep's land laid first, the outside's fields
// filled from it, the outside's land laid into each deep where the deep takes
// it, then both finished, each deep holding the outside's own cells over its
// region's shared zone (mouth.js). One build of the whole map, in its phases
// (as kaleva-lay.js layKaleva runs them), the outside's field compared with its
// deep's land between the phases. The strand is asked for its ways as it is when
// the sea has drawn back for the last time; at its mouth no ebb changes a thing
// (kaleva-stored.test.js).
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { REGIONS, MAP, FIELDS, CITY_AT, CITY_SIZE, fieldAt } from '../renderer/pocket/kaleva.js'
import { MARGIN } from '../renderer/pocket/mouth.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { kindAt } from '../renderer/pocket/kaleva-land.js'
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
let outside, deeps, bared, lands, fieldOff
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
  bared = Object.fromEntries(REGIONS.map(n => [n, afterTheEbbs(deeps[n])]))
})
// a deep with all its ebbs come and gone
function afterTheEbbs(deep) {
  if (!deep.tides) return deep
  const map = deep.map.map(row => row.slice())
  for (const list of deep.tides) for (const [tile, cell] of list) map[Math.floor(tile / deep.w)][tile % deep.w] = cell
  return { ...deep, map }
}
const DRAWN = ['skin', 'overlay', 'deco', 'tile', 'tone', 'bed', 'lies']

// the zone's cells, as outside cells with their deep cell
function zoneCells(T) {
  const z = T.zoneBox, out = []
  for (let Y = z.Y0; Y <= z.Y1; Y++) for (let X = z.X0; X <= z.X1; X++) out.push({ X, Y, ...T.toDeep(X, Y) })
  return out
}
const inZone = (T, x, y) => { const { X, Y } = T.toOutside(x, y); return T.zone(X, Y) }
const onMap = (X, Y) => X >= 0 && Y >= 0 && X < MAP.w && Y < MAP.h
// a deep cell that shows the outside's own land: in the zone, or beside the
// mouth (0 <= d < its length) on the outside map, and not the field
const outsidesOwn = (T, x, y) => {
  if (T.inField(x, y)) return false
  const { X, Y } = T.toOutside(x, y), d = T.adOf(x, y).d
  return T.zone(X, Y) || (d >= 0 && d < T.mouth.length && onMap(X, Y))
}
// the deepest row of the zone across the mouth (its far edge, by d)
function zoneFar(T) {
  let far = -Infinity
  for (const c of zoneCells(T)) { const { a, d } = T.adOf(c.x, c.y); if (a >= T.mouth.a0 && a <= T.mouth.a1) far = Math.max(far, d) }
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
    // the zone holds the band between the switch lines across the field's whole width
    for (let a = T.mouth.a0; a <= T.mouth.a1; a++) for (let d = T.lines.out; d <= T.lines.in; d++) {
      const p = T.cell(a, d)
      assert.ok(inZone(T, p.x, p.y), `the band's ${a},${d} is not in the zone`)
    }
    assert.ok(n > 10000, `${n} cells shared`)
  })

  test(`${name}: beyond the zone, for MARGIN cells, the two maps draw the same`, () => {
    const T = lands[name].T, deep = deeps[name], far = zoneFar(T), off = []
    let n = 0
    for (let d = far + 1; d <= far + MARGIN; d++) for (let a = T.mouth.a0 - 14; a <= T.mouth.a1 + 14; a++) {
      const p = T.cell(a, d), { X, Y } = T.toOutside(p.x, p.y)
      assert.ok(!inZone(T, p.x, p.y), `${a},${d} is in the zone`)
      const c = deep.map[p.y][p.x], q = outside.map[Y][X]
      assert.ok(c !== q, `${a},${d}: one object past the zone`)
      for (const k of DRAWN) if ((c[k] ?? null) !== (q[k] ?? null)) off.push(`${a},${d} (outside ${X},${Y}) ${k}: ${c[k]} / ${q[k]}`)
      n++
    }
    assert.ok(n === MARGIN * (T.mouth.a1 - T.mouth.a0 + 29), `${n} cells compared`)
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

  // The way in is the mouth's: from the wide part a walk meets the first
  // stretch (d < the mouth's length) only in the field. The mouth's flanks
  // are the outside's land walked as the outside walks it: a dead end on the
  // deep's side, the near side of the wide part being shut a tile at least
  // beside the mouth; so no way runs from the wide part round the outside of
  // the mouth to the city's side.
  test(`${name}: the mouth is the only way in`, () => {
    const T = lands[name].T, deep = bared[name], { length } = T.mouth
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
          // the flood stops at the mouth: what it meets there is the field's
          assert.ok(T.inField(nx, ny), `the wide part meets ${nx},${ny} (a ${T.adOf(nx, ny).a}, d ${T.adOf(nx, ny).d}), not the mouth`)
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
  })

  // (the outside's own land the deep shows, in the zone and beside the mouth,
  // is walked as the outside walks it: on the outside it is reached from the
  // city, and the outside has pockets of wood its spawn does not reach; a
  // wood beyond the flank's peaks is such a pocket in a deep. Every other
  // cell, the field's among them, is the deep's. An entrance of set tiles is as it was painted, nooks in its woods and
  // all: kaleva-strip.test.js says what it has to be)
  test(`${name}: every walkable cell of the deep reaches the mouth`, () => {
    const T = lands[name].T, deep = bared[name], mid = Math.round((T.mouth.a0 + T.mouth.a1) / 2)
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
      if (!walkable(deep.map, x, y) || outsidesOwn(T, x, y) || (strips[name] && T.inField(x, y))) continue
      n++
      if (!seen[y * deep.w + x]) shut.push(`${x},${y} (d ${T.adOf(x, y).d})`)
    }
    assert.ok(n > { mountain: 50000, marsh: 14000, strand: 30000 }[name], `${n} walkable cells`)
    assert.ok(shut.length === 0, `${shut.length} walkable cells shut off: ${shut.slice(0, 12).join(' ')}`)
  })

  test(`${name}: beside and in the mouth, the deep walks where the outside walks`, () => {
    // over the deep's cells of the first stretch (0 <= d < the mouth's
    // length) that are on the outside map: the field and its flanks
    const T = lands[name].T, deep = deeps[name], { length } = T.mouth, off = []
    let n = 0, flank = 0
    for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
      const d = T.adOf(x, y).d
      if (d < 0 || d >= length) continue
      const { X, Y } = T.toOutside(x, y)
      if (!onMap(X, Y)) continue
      const a = walkable(deep.map, x, y), b = walkable(outside.map, X, Y)
      if (a !== b) off.push(`${x},${y} (outside ${X},${Y}, d ${d}): ${a} / ${b}`)
      n++
      if (!T.inField(x, y)) flank++
    }
    assert.ok(n > 8000 && flank > 1000, `${n} cells, ${flank} beside the field`)
    assert.ok(off.length === 0, `${off.length} of ${n} walk otherwise: ${off.slice(0, 8).join('; ')}`)
  })

  test(`${name}: the outside's field is the deep's land to its far wall`, () => {
    const T = lands[name].T, deep = deeps[name], { off, n } = fieldOff[name]
    // laid: every field cell's ground, prop and way are its deep's
    assert.ok(n > 8000, `${n} field cells`)
    assert.ok(off.length === 0, `${off.length} of ${n} field cells laid otherwise: ${off.slice(0, 6).join('; ')}`)
    // drawn: and so drawn alike on both maps, but within MARGIN of the far
    // wall (where the outside's peaks or water meet it, and the deep goes on)
    const drawn = []
    let k = 0, grown = 0
    for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) {
      if (!fieldAt(name, X, Y)) continue
      const p = T.toDeep(X, Y)
      if (T.adOf(p.x, p.y).d > T.mouth.length - 1 - MARGIN) continue
      const c = deep.map[p.y][p.x], q = outside.map[Y][X]
      for (const key of DRAWN) if ((c[key] ?? null) !== (q[key] ?? null)) drawn.push(`${X},${Y} ${key}: ${c[key]} / ${q[key]}`)
      k++
      if (q.overlay) grown++
    }
    assert.ok(drawn.length === 0, `${drawn.length} of ${k} drawn otherwise: ${drawn.slice(0, 6).join('; ')}`)
    // and it is dressed land, not plain ground
    assert.ok(grown > 0.05 * k, `${grown} of ${k} field cells hold something`)
  })
}

test('a ground of the strand\'s own has the game\'s plain ground under it on both maps, and no bank or edge lies on it or by it', () => {
  const { T } = lands.strand, { map, w, h } = deeps.strand, bad = []
  let field = 0
  const look = (what, at, X, Y, x, y) => {
    const c = at(X, Y)
    if (c.bed && c.skin !== plainFor(c.bed, x, y)) bad.push(`${what} ${X},${Y}: ${c.skin} under ${c.bed}`)
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (at(X + u, Y + v)?.bed) { if (/_edge_|^ow_(bank|shore)_|^ow_water_(?![01]$)/.test(c.skin)) bad.push(`${what} ${X},${Y}: ${c.skin} by ${at(X + u, Y + v).bed}`); return !!c.bed }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) look('strand', (X, Y) => map[Y]?.[X], x, y, x, y)
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) { const p = T.toDeep(X, Y); if (look('outside', (u, v) => outside.map[v]?.[u], X, Y, p.x, p.y)) field++ }
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length}`)
  // (its sands and its sea begin 30 tiles in; heather there is in the wood too)
  assert.ok(field > 2500, `${field} cells of the field have one`)
  for (let Y = 0; Y < MAP.h; Y++) for (let X = 0; X < MAP.w; X++) if (![undefined, null, 'heath'].includes(outside.map[Y][X].bed)) { const p = T.toDeep(X, Y); assert.ok(T.inField(p.x, p.y) && T.adOf(p.x, p.y).d >= 30, `${X},${Y}: ${outside.map[Y][X].bed}`) }
})

test('no thick row stands along a field\'s near edge', () => {
  // the 4 rows in front of each field (towards the city), along its width:
  // they were thick with the country's things, open only by the trail
  const TOWARD = { N: [0, 1], S: [0, -1], W: [1, 0] }
  for (const name of REGIONS) {
    const f = FIELDS[name], [dx, dy] = TOWARD[f.side], [a0, a1] = f.side === 'W' ? [f.y0, f.y1] : [f.x0, f.x1]
    let n = 0, shut = 0
    for (let a = a0; a <= a1; a++) {
      // the first cell off the field towards the city, at this point along it
      let p = f.side === 'W' ? { x: f.x1, y: a } : { x: a, y: f.side === 'N' ? f.y1 : f.y0 }
      while (!fieldAt(name, p.x, p.y)) p = { x: p.x - dx, y: p.y - dy }
      for (let k = 1; k <= 4; k++) {
        const c = outside.map[p.y + dy * k][p.x + dx * k]
        n++
        if (c.tile !== TILE.FLOOR) shut++
      }
    }
    // (the mountain's and the marsh's begin as the land round the city is, and the
    // wood there stands across their edge in patches, as it does elsewhere)
    assert.ok(shut < (name === 'strand' ? 0.15 : 0.3) * n, `${name}: ${shut} of ${n} cells in front of the field shut`)
  }
})
