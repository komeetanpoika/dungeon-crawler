// The strand as cells (renderer/pocket/kaleva-strand.js): open where its land is, in its ground's name, with its cliffs, its
// places and its things on it; the waves that come ashore; and its place, its landmarks. (What its land has to be:
// kaleva-strand-land.test.js, kaleva-strand.test.js. That both maps are one land: kaleva-join.test.js. The mountain and the
// marsh: kaleva-planned.test.js, kaleva-marsh.test.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { layStrandParts } from '../renderer/pocket/strand-dress.js'
import { STRAND, deckOf } from '../renderer/pocket/plan-strand.js'
import { TALL, RUN, PIECES } from '../renderer/pocket/strand-cliffs.js'
import { BUSHES, bushesOn } from '../renderer/pocket/strand-edge.js'
import { LAND } from '../renderer/pocket/strand-land.js'
import { facesOf } from '../renderer/pocket/strand-waves.js'
import { CRASH, PICTURES } from '../renderer/render/waves.js'
import { RANKS, BEDS, rankOf, isWater } from '../renderer/data/strand-beds.js'
import { THINGS, SHADES, thingSquare } from '../renderer/data/strand-things.js'
import { MONUMENTS, squareName } from '../renderer/data/monuments.js'
import { KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { TILE } from '../renderer/systems/entities.js'
import { given } from '../tools/pocket/lay-land.mjs'

const files = given()
let T, w, h, deep, land, sheet, spray, map
// a cell of the strand's own, not of the field and not the outside's beside it
const mine = (x, y) => { const o = T.toOutside(x, y); return !T.zone(o.X, o.Y) && !T.inField(x, y) && T.adOf(x, y).d >= T.mouth.length }
const each = f => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mine(x, y)) f(x, y, map[y][x], y * w + x) }
before(() => {
  const laid = layKaleva(files, ['strand'])
  ;({ T } = laid.lands.strand)
  deep = laid.deeps.strand; ({ w, h, map } = deep)
  land = layStrandParts({ ...files, strip: files.strips.strand })
  sheet = laid.sheets['strand-squares.png']; spray = laid.sheets['strand-spray.png']
})

test('it is open where its land is, and nowhere else', () => {
  let n = 0
  each((x, y, c, i) => { if ((c.tile === TILE.FLOOR) !== !!land.open[i]) assert.fail(`${x},${y}: ${JSON.stringify(c)}`); n += land.open[i] })
  assert.ok(n > 30000, `${n}`)
})

test('each tile has the ground its land has there', () => {
  const seen = new Set()
  each((x, y, c, i) => {
    const is = RANKS[land.shore.bed[i]]
    if ((c.bed ?? null) !== (BEDS.includes(is) ? is : null)) assert.fail(`${x},${y}: ${c.bed} for ${is}`)
    if (is === 'grass' || is === 'earth') assert.ok((is === 'grass' ? /^ow_grass_\d/ : /^ow_(dirt|grass|sand)/).test(c.skin), `${x},${y}: ${c.skin} for ${is}`)
    seen.add(is)
  })
  // (the trail's earth is in its entrance alone)
  assert.deepEqual([...seen].sort(), RANKS.filter(is => is !== 'earth').sort())
})

test('nobody walks off its edge', () => {
  for (const [y, row] of map.entries()) for (const [x, c] of row.entries()) if (Math.min(x, w - 1 - x, h - 1 - y) < 3 && c.tile === TILE.FLOOR) assert.fail(`${x},${y} is walked on`)
})

const dotsOf = name => { const n = +/^tide_(\d+)$/.exec(name)[1]; return (u, v) => { const i = (((n >> 7) * 16 + v) * sheet.width + (n & 127) * 16 + u) * 4; return sheet.pixels.subarray(i, i + 4) } }
test('every picture its cells name is there', () => {
  const skins = new Set([...WILDS_SKINS, ...KALEVA_SKINS]), squares = new Set(), used = new Set()
  for (const { at: [c, r], w: tw, h: th } of Object.values(THINGS)) for (let v = 0; v < th; v++) for (let u = 0; u < tw; u++) squares.add(thingSquare(c + u, r + v))
  for (const [wide, [c, r]] of Object.entries(SHADES)) for (let u = 0; u < wide; u++) squares.add(thingSquare(c + u, r))
  for (const { id } of land.places) for (let v = 0; v < MONUMENTS[id].h; v++) for (let u = 0; u < MONUMENTS[id].w; u++) for (const layer of ['g', 's']) squares.add(squareName(id, layer, u, v))
  const count = (sheet.width >> 4) * (sheet.height >> 4)
  each((x, y, c) => { for (const key of ['skin', 'overlay', 'deco', 'lies']) {
    const name = c[key], n = /^tide_(\d+)$/.exec(name)?.[1]
    if (name == null) continue
    if (n !== undefined) { used.add(+n); if (+n >= count) assert.fail(`${x},${y} ${key}: ${name} of ${count}`) }
    else if (!(skins.has(name) || squares.has(name))) assert.fail(`${x},${y} ${key}: ${name}`)
  } })
  // and no square of the strand's own sheet is there for nothing, but the empty ones that fill its last row
  const blank = n => { const dot = dotsOf(`tide_${n}`); for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) if (dot(u, v)[3]) return false; return true }
  assert.equal(sheet.width, 128 * 16)
  for (let n = 0; n < count; n++) if (used.has(n) === blank(n)) assert.fail(`square ${n} is ${blank(n) ? 'empty' : 'not used'}`)
})

// ---- its steep coast, as drawn ----
const PALE = 'bdeee8', hex = d => [...d.subarray(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('')
// what lies under people on a dot of the land: its colour, '' where there is nothing
const lying = (X, Y) => { const n = map[Y >> 4][X >> 4].lies; if (!/^tide_/.test(n ?? '')) return ''; const d = dotsOf(n)(X & 15, Y & 15); return d[3] ? hex(d) : '' }
// the lowest tile of each column of rock that stands there, a cliff's or a tall rock's, but where the shade or the ground of a thing lies on it
const feet = () => {
  const shaded = new Set(land.things.flatMap(({ id, x, y }) => { const { w: tw, h: th, flat } = THINGS[id]; return Array.from({ length: tw * th }, (_, i) => (flat || i >= tw * (th - 1) ? (y + Math.floor(i / tw)) * w + x + i % tw : -1)) }))
  const out = land.cliffs.flat().flatMap(({ x, y, piece }) => [0, 1, 2].filter(u => PIECES[piece].side[TALL - 1][u] === '#').map(u => [x + u, y]))
  for (const r of land.rocks) for (let u = 0; u < r.w; u++) { const last = Math.max(-1, ...r.cells.filter(c => c.kind === 'stop' && c.dx === u).map(c => c.dy)); if (last >= 0) out.push([r.x + u, r.y + last]) }
  return out.filter(([x, y]) => !shaded.has(y * w + x) && !shaded.has((y + 1) * w + x))
}
// the tiles rock stands on and stops him: a cliff's side, a tall rock's foot
const rock = () => new Set([...[...land.face].flatMap((v, i) => (v ? [i] : [])), ...land.rocks.flatMap(r => r.cells.filter(c => c.kind === 'stop').map(c => (r.y + c.dy) * w + r.x + c.dx))])
// how far the rock goes in a column of dots, beyond the lower edge of the tile (x, y)
const footAt = (X, y) => { for (let v = 31; v >= 0; v--) { const c = lying(X, y * 16 + v); if (c && c !== PALE) return v - 15 } }

test('a cliff is drawn on every tile of its side, whole, and stops him; beside water or higher ground it ends in a dark line', () => {
  let ends = 0
  for (const { x, y, top, piece } of land.cliffs.flat()) for (let v = 0; v < TALL; v++) for (let u = 0; u < RUN; u++) {
    const X = x + u, Y = y - TALL + 1 + v, { side } = PIECES[piece], c = map[Y][X], at = `${X},${Y}`
    if (side[v][u] !== '#') continue
    assert.ok(c.tile !== TILE.FLOOR && !!c.over === !!c.overlay, `${at}: ${JSON.stringify(c)}`)
    assert.match(c.lies ?? '', /^tide_/, at)
    if (side[v - 1]?.[u] === '#' && side[v + 1]?.[u] === '#') for (let b = 0; b < 16; b++) for (let a = 0; a < 16; a++) if (!lying(X * 16 + a, Y * 16 + b)) assert.fail(`${at}: a hole at ${a},${b}`)
    for (const [is, beside, column] of [[u === 0, X - 1, 0], [u === RUN - 1, X + 1, 15]]) if (is && !land.face[Y * w + beside]) {
      const turf = hex(files.cliffs.pixels.subarray((['grass', 'heath', 'rock', 'salt'].indexOf(RANKS[top]) * 64 * files.cliffs.width) * 4)), seen = new Set(Array.from({ length: 16 }, (_, b) => lying(X * 16 + column, Y * 16 + b)))
      for (const not of ['', turf, PALE]) seen.delete(not)
      if (!seen.size) continue
      assert.deepEqual([...seen], [RANKS[top] === 'salt' ? '4c6f8f' : '3f2631'], `${at}, column ${column}`)
      ends++
    }
  }
  assert.ok(ends > 60, `${ends} tiles at an end`)
})

test('what stops him shows rock on a quarter of its tile at least, and what he walks on beside it is no more than a low stone', () => {
  const seen = new Set(), over = (X, Y) => { const n = map[Y >> 4][X >> 4].overlay; return /^tide_/.test(n ?? '') && dotsOf(n)(X & 15, Y & 15)[3] > 0 }
  const count = (x, y, is) => { let n = 0; for (let i = 0; i < 256; i++) if (is(x * 16 + (i & 15), y * 16 + (i >> 4))) n++; return n }
  for (const { x, y, top, piece } of land.cliffs.flat()) {
    if (!['grass', 'heath'].includes(RANKS[top])) continue   // (what lies on the others has the colours of the rock itself)
    const turf = hex(files.cliffs.pixels.subarray((['grass', 'heath'].indexOf(RANKS[top]) * 64 * files.cliffs.width) * 4))
    for (let v = 0; v < TALL; v++) for (let u = 0; u < RUN; u++) {
      const X = x + u, Y = y - TALL + 1 + v, dots = count(X, Y, (a, b) => !['', PALE, turf].includes(lying(a, b)))
      if (PIECES[piece].side[v][u] === '#') assert.ok(dots >= 64, `${piece} ${X},${Y} stops him with ${dots} dots of rock`)
      else assert.ok(dots <= 150, `${piece} ${X},${Y} is walked on, with ${dots} dots of rock`)
    }
    seen.add(piece)
  }
  assert.deepEqual([...seen].sort(), Object.keys(PIECES).sort())
  for (const r of land.rocks) for (const { kind, dx, dy } of r.cells) if (kind === 'stop') { const dots = count(r.x + dx, r.y + dy, (a, b) => !['', PALE].includes(lying(a, b)) || over(a, b)); assert.ok(dots >= 128, `rock ${r.n}, ${r.x + dx},${r.y + dy} stops him with ${dots} dots`) }
})

test('no two pieces of a cliff alike side by side, and every foot jagged', () => {
  let level = 0, all = 0
  for (const [x, y] of feet()) { const rows = Array.from({ length: 16 }, (_, k) => footAt(x * 16 + k, y)); all++; if (Math.max(...rows) - Math.min(...rows) < 2) level++; assert.ok(rows.every(v => v >= -8 && v <= 8), `${x},${y}: ${rows}`) }
  assert.ok(all > 400 && level < all / 10, `${level} of ${all} feet run level for a whole tile`)
  const looks = r => Array.from({ length: RUN }, (_, u) => map[r.y - 1][r.x + u].lies).join()
  for (const cliff of land.cliffs) cliff.slice(1).forEach((r, n) => assert.notEqual(looks(r), looks(cliff[n]), `${r.x},${r.y}`))
})

test('round every foot that stands in water a pale line, on the sand none', () => {
  let wet = 0
  for (const [x, y] of feet()) for (let X = x * 16; X < x * 16 + 16; X++) {
    const Y = y * 16 + 16 + footAt(X, y), sea = isWater(rankOf(map[Y >> 4][x]))
    assert.equal(lying(X, Y) === PALE, sea, `${x},${y}: under the foot at ${X},${Y}`)
    if (sea) wet++
  }
  assert.ok(wet > 3000, `${wet} dots of it`)
})

test('something grows on the edge of every cliff, over people, and stops nobody', () => {
  const under = new Map(), names = new Map()
  for (const { x, y } of land.cliffs.flat()) for (let Y = y - TALL + 1; Y <= y; Y++) for (let X = x; X < x + RUN; X++) under.set(Y * w + X, { dots: Uint32Array.from({ length: 256 }, (_, i) => { const d = /^tide_/.test(map[Y][X].lies ?? '') ? dotsOf(map[Y][X].lies)(i & 15, i >> 4) : [0, 0, 0, 0]; return (d[3] << 24 | d[2] << 16 | d[1] << 8 | d[0]) >>> 0 }) })
  const all = bushesOn(land, under, files.cliffs), wide = land.cliffs.flat().reduce((n, r) => n + 16 * [...PIECES[r.piece].turf].filter(c => c === '#').length, 0)
  for (const cliff of land.cliffs) assert.ok(all.some(b => cliff.some(r => b.X + b.w > r.x * 16 && b.X < (r.x + RUN) * 16 && Math.abs((b.y + b.h - 1) - (r.y - 1)) <= 3)), `nothing on the one at ${cliff[0].x},${cliff[0].y}`)
  for (const b of all) {
    names.set(b.id, (names.get(b.id) ?? 0) + 1)
    for (let v = 0; v < b.h; v++) for (let u = 0; u < b.w; u++) {
      const dots = b.square(u, v)[0], c = map[b.y + v][b.x + u], at = `${b.id} ${b.x + u},${b.y + v}`
      if (!dots.some(Boolean)) continue
      assert.ok(c.over && /^tide_/.test(c.overlay), `${at}: ${JSON.stringify(c)}`)
      assert.equal(c.tile === TILE.FLOOR, !!land.open[(b.y + v) * w + b.x + u], at)
      const dot = dotsOf(c.overlay); dots.forEach((d, i) => { if (d && !dot(i & 15, i >> 4)[3]) assert.fail(`${at}: not all of it`) })
    }
  }
  const share = all.reduce((n, b) => n + BUSHES[b.id][1], 0) / wide
  assert.ok(share > 0.3 && share < 0.6, `${Math.round(100 * share)} in 100 of their edges`)
  assert.ok(names.size >= 8 && Math.max(...names.values()) < all.length / 3, [...names].join(' '))
})

test('the lowest row of a tall rock lies under people as a cliff does, the rest of it stands over them', () => {
  for (const r of land.rocks) {
    const own = Math.max(...r.cells.map(c => c.thing))
    for (let u = 0; u < r.w; u++) {
      const stops = r.cells.filter(c => c.kind === 'stop' && c.dx === u).map(c => c.dy), last = Math.max(...stops)
      if (!stops.length) continue
      const c = map[r.y + last][r.x + u]
      assert.ok(/^tide_/.test(c.lies) && c.tile !== TILE.FLOOR && c.thing !== own, `rock ${r.n}, ${r.x + u},${r.y + last}: ${JSON.stringify(c)}`)
      for (const dy of stops) if (dy < last) assert.ok(map[r.y + dy][r.x + u].over, `rock ${r.n}, ${r.x + u},${r.y + dy}`)
    }
  }
})

// ---- the waves ----
test('waves come ashore from one side: half of the shore takes them, never what looks north or east', () => {
  const { waves } = deep.place, wet = (x, y) => isWater(rankOf(map[y]?.[x])), stands = rock(), crashes = []
  let far = 0   // (past the entrance)
  for (let k = 0; k < waves.length; k += 3) {
    const [col, u, v] = waves.slice(k, k + 3)
    if (col >= CRASH) { if (u % 2 === 0) crashes.push((v + 1) / 2 * w + u / 2); continue }
    // (it lies round the corner between four cells)
    const x = (u + 1) / 2, y = (v + 1) / 2, bits = [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]].reduce((b, [a, c], i) => b | (wet(a, c) ? 0 : 1 << i), 0)
    assert.equal(bits, col, `${x},${y}`)
    assert.ok(facesOf(bits).some(f => f === 's' || f === 'w'), `${x},${y}: ${facesOf(bits)}`)
    if ([[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]].every(([a, c]) => mine(a, c))) far++
  }
  // of all the corners where land and water meet, about half; and one breaks at every foot of rock in the water, a cliff's or a tall rock's
  let shore = 0
  for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { const four = [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]; if (four.some(([a, b]) => stands.has(b * w + a) || !mine(a, b))) continue; const m = four.filter(([a, b]) => wet(a, b)).length; if (m && m < 4) shore++ }
  assert.ok(far / shore > 0.4 && far / shore < 0.65, `${far} of ${shore} corners`)
  const foot = [...stands].map(i => i + w).filter(i => !stands.has(i) && map[Math.floor(i / w)][i % w].bed !== undefined && wet(i % w, Math.floor(i / w)))
  assert.deepEqual(crashes.sort((a, b) => a - b), foot.sort((a, b) => a - b))
  assert.ok(foot.filter(i => land.face[i - w]).length > 150 && foot.filter(i => !land.face[i - w]).length > 100, `${foot.length} of them`)
})

test('where a wave breaks on rock its foam starts at that rock\'s own foot, however it goes; and a beach\'s wave ends half way before it', () => {
  const { waves } = deep.place, ground = new Set(feet().map(([x, y]) => (y + 1) * w + x)), stands = rock(), used = new Set(), n = { cliff: 0, rock: 0, west: 0, east: 0 }
  const stood = (x, y) => stands.has(y * w + x), wet = (x, y) => !stood(x, y) && isWater(rankOf(map[y][x])), goesOn = (x, y) => wet(x, y) && (stood(x, y - 1) || !wet(x, y - 1))
  // the first dot painted in a column of dots, in any of a wave's pictures
  const first = (img, x, y, step) => { for (let v = 0; v < step; v++) for (let p = 0; p < PICTURES; p++) if (img.pixels[((y + p * step + v) * img.width + x) * 4 + 3]) return v }
  const foam = (c, u) => first(spray, (c & 127) * 16 + u, (c >> 7) * PICTURES * 32, 32), painted = (col, u) => { const v = first(files.waves, col * 16 + u, 0, 16); return v === undefined ? v : 8 + v }
  for (let k = 0; k < waves.length; k += 3) {
    const c = waves[k] - CRASH, x = waves[k + 1] / 2, y = (waves[k + 2] + 1) / 2
    if (c < 0) continue
    used.add(c)
    if (x % 1) {
      // (it lies round the corner between the last tile of sand and the first of rock: a beach that looks south, on the side of the sand)
      const X = x + 0.5, west = stood(X, y - 1)
      assert.ok(stood(X - 1, y - 1) !== west && !stood(west ? X - 1 : X, y - 1) && !wet(west ? X - 1 : X, y - 1) && wet(X - 1, y) && wet(X, y), `${x},${y}`)
      for (let u = 0; u < 16; u++) assert.equal(foam(c, u), (u < 8) === west ? painted(3, u) : undefined, `${x},${y}, column ${u}`)
      n[west ? 'west' : 'east']++
      continue
    }
    if (!ground.has(y * w + x)) continue   // (a thing's shade lies over it)
    const ends = (goesOn(x - 1, y) ? 0 : 1) + (goesOn(x + 1, y) ? 0 : 2)
    for (let u = 0; u < 16; u++) { const plain = painted(CRASH + ends, u); assert.equal(foam(c, u), plain === undefined ? plain : plain + footAt(x * 16 + u, y - 1), `${x},${y}, column ${u}`) }
    n[land.face[(y - 1) * w + x] ? 'cliff' : 'rock']++
  }
  assert.ok(n.cliff > 120 && n.rock > 80 && n.west > 5 && n.east > 5, JSON.stringify(n))
  // and no column of that sheet is there for nothing
  assert.deepEqual([...used].sort((a, b) => a - b), Array.from({ length: used.size }, (_, i) => i))
  assert.ok(spray.width === 128 * 16 && spray.height === Math.ceil(used.size / 128) * PICTURES * 32, `${spray.width} x ${spray.height} for ${used.size}`)
})

// ---- what stands ----
test('what stands is over the people, and opens as one where it is broad', () => {
  const ids = new Map()
  for (const { id, x, y } of land.things) {
    const { w: tw, h: th, foot, flat } = THINGS[id], sort = id.replace(/\d+m?$/, ''), numbers = new Set()
    for (let v = 0; v < th; v++) for (let u = 0; u < tw; u++) {
      const c = map[y + v][x + u]
      if (flat) { assert.ok(!c.over && !c.overlay, `${id} ${x + u},${y + v} lies`); continue }
      if (foot[v][u] === '#') assert.ok(c.overlay && c.tile !== TILE.FLOOR, `${id} ${x + u},${y + v} stops him`)
      if (!c.overlay) continue
      // (people stand among the lowest blades)
      assert.equal(!!c.over, !(v === th - 1 && sort === 'grass'), `${id} ${x + u},${y + v}`)
      if (c.over) numbers.add(c.thing)
    }
    if (flat) continue
    assert.ok(numbers.size <= 1, `${id} ${x},${y}: ${[...numbers]}`)
    const [n] = numbers
    if (tw >= 4) { assert.ok(n > 0 && !ids.has(n), `${id} ${x},${y}: ${n}`); ids.set(n, id) } else assert.equal(n, undefined, `${id} ${x},${y}`)
  }
  assert.ok(ids.size > 10, `${ids.size} broad ones`)
  // each of the tall rocks has its own as well, and the places keep theirs
  for (const r of land.rocks) {
    const own = new Set(r.cells.map(c => map[r.y + c.dy][r.x + c.dx]).filter(c => c.over).map(c => c.thing))
    assert.ok([...own].some(n => n > 0 && !ids.has(n)), `rock ${r.n}: ${[...own]}`)
  }
})

test('the pier lies over the water, and its shade on it', () => {
  const { m, x, y } = land.places.find(p => p.id === 'pier'), by = new Set(deckOf(STRAND).flatMap(([X, Y]) => [-1, 0, 1, 2].map(v => (Y + v) * w + X)))
  let wet = 0
  for (const c of m.cells) if (c.lies && by.has((y + c.dy) * w + x + c.dx)) {
    const cell = map[y + c.dy][x + c.dx]
    assert.ok(cell.lies, `${x + c.dx},${y + c.dy}`)
    if (cell.bed === 'sea' && cell.tile !== TILE.FLOOR) wet++
  }
  assert.ok(wet > 10, `${wet} tiles of shade`)
})

test('what hides him hides him only where it is painted', () => {
  let part = 0
  for (const row of map) for (const c of row) if (c.over && /^tide_/.test(c.overlay)) {
    const dot = dotsOf(c.overlay)
    for (let i = 0; i < 16; i++) {
      let n = 0
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) if (dot((i & 3) * 4 + u, (i >> 2) * 4 + v)[3] >= 128) n++
      if (((c.hides ?? 0xffff) >> i & 1) !== (n >= 8 ? 1 : 0)) assert.fail(`${c.overlay} ${i}: ${n} dots, hides ${c.hides}`)
    }
    if (c.hides !== undefined) part++
  }
  assert.ok(part > 60, `${part}`)
})

test('its place is the pier\'s end, its landmarks are the four before it, and it hides nothing to find', () => {
  const { place, laid, finds, places, monuments } = deep
  assert.deepEqual([place.id, place.x, place.y], ['sampo_sea', 207, 352])
  assert.ok(place.points.length > 0)
  for (const p of place.points) assert.equal(map[p.y][p.x].tile, TILE.FLOOR, p.label)
  assert.deepEqual(laid.marks.map(m => [m.id, m.name]), [['boats', 'the boats'], ['whale', 'the whale'], ['wreck', 'the wreck'], ['tower', 'the beacon tower']])
  for (const [n, m] of laid.marks.entries()) {
    const p = STRAND.places[m.id], c = T.cell(m.a, m.d), next = laid.marks[n + 1] ?? laid.place
    assert.ok(Math.hypot(c.x - p.x, c.y - p.y) < 1, `${m.id}: ${c.x},${c.y}`)
    assert.deepEqual([m.to.a, m.to.d, m.stamp], [next.a, next.d, undefined], `${m.id} leads to the next`)
  }
  assert.deepEqual([finds, places], [[], []])
  // where each picture stands, the two smaller places among them; and all of them on dry land
  assert.deepEqual(monuments.map(m => [m.id, m.x, m.y]), land.places.map(p => [p.id, p.x, p.y]))
  for (const p of Object.values(STRAND.places)) assert.equal(land.shore.kind[p.y * w + p.x], LAND)
})
