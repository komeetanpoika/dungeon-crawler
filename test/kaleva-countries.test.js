// The strand as cells (renderer/pocket/kaleva-strand.js), before the first ebb and
// after each of the five: open where its land is, in its ground's name, with the
// squares of its heights, its places and its things on it; where the view goes when
// the sea draws back, and where that happens. (What its land and its heights have to
// be: kaleva-strand.test.js, kaleva-strand-heights.test.js. That both maps are one
// land: kaleva-join.test.js. The mountain and the marsh: kaleva-planned.test.js,
// kaleva-marsh.test.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { layStrandParts } from '../renderer/pocket/strand-dress.js'
import { STRAND, ORDER, zoneOf, deckOf } from '../renderer/pocket/plan-strand.js'
import { rockAt } from '../renderer/pocket/strand-rocks.js'
import { RANKS, BEDS } from '../renderer/data/strand-beds.js'
import { THINGS, SHADES, thingSquare } from '../renderer/data/strand-things.js'
import { MONUMENTS, squareName } from '../renderer/data/monuments.js'
import { KALEVA_SKINS } from '../renderer/pocket/kaleva-kit.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { TILE } from '../renderer/systems/entities.js'
import { given } from '../tools/pocket/lay-land.mjs'

const files = given(), LEVELS = [0, 1, 2, 3, 4, 5]
let T, w, h, deep, land, sheet, maps
// a cell of the strand's own, not of the field and not the outside's beside it
const mine = (x, y) => { const o = T.toOutside(x, y); return !T.zone(o.X, o.Y) && !T.inField(x, y) && T.adOf(x, y).d >= T.mouth.length }
before(() => {
  const laid = layKaleva(files, ['strand'])
  ;({ T } = laid.lands.strand)
  deep = laid.deeps.strand; ({ w, h } = deep)
  land = layStrandParts(files, STRAND)
  sheet = laid.sheets['strand-squares.png']
  maps = [deep.map]
  for (const list of deep.tides) { const map = maps.at(-1).map(row => row.slice()); for (const [tile, cell] of list) map[Math.floor(tile / w)][tile % w] = cell; maps.push(map) }
})

test('at every level it is open where its land is, and nowhere else', () => {
  for (const k of LEVELS) {
    const open = land.openAt(k)
    let n = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mine(x, y)) {
      if ((maps[k][y][x].tile === TILE.FLOOR) !== !!open[y * w + x]) assert.fail(`level ${k} ${x},${y}: ${JSON.stringify(maps[k][y][x])}`)
      n += open[y * w + x]
    }
    assert.ok(n > 3500, `level ${k}: ${n}`)
  }
})

test('at every level each tile has the ground its land has there, and the sea where that is still under it', () => {
  const { step, bed } = land.shore, seen = new Set()
  for (const k of LEVELS) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mine(x, y)) {
    const i = y * w + x, is = step[i] <= k ? RANKS[bed[i]] : 'sea', c = maps[k][y][x]
    if ((c.bed ?? null) !== (BEDS.includes(is) ? is : null)) assert.fail(`level ${k} ${x},${y}: ${c.bed} for ${is}`)
    if (is === 'grass' || is === 'earth') assert.ok((is === 'grass' ? /^ow_grass_\d/ : /^ow_(dirt|grass|sand)/).test(c.skin), `${x},${y}: ${c.skin} for ${is}`)
    seen.add(is)
  }
  // (the trail's earth is in its entrance alone)
  assert.deepEqual([...seen].sort(), RANKS.filter(is => is !== 'earth').sort())
})

test('nobody walks off its edge', () => {
  for (const [y, row] of maps[5].entries()) for (const [x, c] of row.entries()) if (Math.min(x, w - 1 - x, h - 1 - y) < 3 && c.tile === TILE.FLOOR) assert.fail(`${x},${y} is walked on`)
})

test('every picture its cells name is there', () => {
  const skins = new Set([...WILDS_SKINS, ...KALEVA_SKINS]), squares = new Set(), used = new Set()
  for (const { at: [c, r], w: tw, h: th } of Object.values(THINGS)) for (let v = 0; v < th; v++) for (let u = 0; u < tw; u++) squares.add(thingSquare(c + u, r + v))
  for (const [wide, [c, r]] of Object.entries(SHADES)) for (let u = 0; u < wide; u++) squares.add(thingSquare(c + u, r))
  for (const { id } of land.places) for (let v = 0; v < MONUMENTS[id].h; v++) for (let u = 0; u < MONUMENTS[id].w; u++) for (const layer of ['g', 's']) squares.add(squareName(id, layer, u, v))
  const count = (sheet.width >> 4) * (sheet.height >> 4)
  for (const map of maps) for (const [y, row] of map.entries()) for (const [x, c] of row.entries()) if (mine(x, y)) for (const key of ['skin', 'overlay', 'deco', 'lies']) {
    const name = c[key], n = /^tide_(\d+)$/.exec(name)?.[1]
    if (name == null) continue
    if (n !== undefined) { used.add(+n); if (+n >= count) assert.fail(`${x},${y} ${key}: ${name} of ${count}`) }
    else if (!(skins.has(name) || squares.has(name))) assert.fail(`${x},${y} ${key}: ${name}`)
  }
  // and no square of the strand's own sheet is there for nothing, but the empty ones that fill its last row
  const blank = n => { for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) if (sheet.pixels[(((n >> 7) * 16 + v) * sheet.width + (n & 127) * 16 + u) * 4 + 3]) return false; return true }
  assert.equal(sheet.width, 128 * 16)
  for (let n = 0; n < count; n++) if (used.has(n) === blank(n)) assert.fail(`square ${n} is ${blank(n) ? 'empty' : 'not used'}`)
})

// ---- what stands ----
test('what stands is over the people, and opens as one where it is broad', () => {
  const map = maps[5], ids = new Map()
  for (const { id, x, y } of land.things) {
    const { w: tw, h: th, foot, flat } = THINGS[id], sort = id.replace(/\d+m?$/, ''), numbers = new Set()
    for (let v = 0; v < th; v++) for (let u = 0; u < tw; u++) {
      const c = map[y + v][x + u]
      if (flat) { assert.ok(!c.over && !c.overlay, `${id} ${x + u},${y + v} lies`); continue }
      if (foot[v][u] === '#') assert.ok(c.overlay && c.tile === TILE.WALL, `${id} ${x + u},${y + v} stops him`)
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
  assert.ok(ids.size > 20, `${ids.size} broad ones`)
  // each of the headlands' tall rocks has its own as well, and the places keep theirs
  for (const r of land.rocks) {
    const own = new Set(r.cells.map(c => map[r.y + c.dy][r.x + c.dx]).filter(c => c.over).map(c => c.thing))
    assert.ok([...own].some(n => n > 0 && !ids.has(n)), `rock ${r.n}: ${[...own]}`)
  }
})

test('where two tall rocks share a tile both are seen, the one whose foot is further south before the other', () => {
  const dots = ({ width, pixels }, u, v) => Array.from({ length: 256 }, (_, i) => { const p = (((v * 16 + (i >> 4)) * width) + u * 16 + (i & 15)) * 4; return pixels[p + 3] ? pixels.slice(p, p + 4).join() : null })
  const on = new Map()
  for (const r of land.rocks) { const picture = rockAt(r, land.shore, 5); for (let v = 0; v < r.h; v++) for (let u = 0; u < r.w; u++) { const d = dots(picture, u, v), i = (r.y + v) * w + r.x + u; if (d.some(Boolean)) on.set(i, [...on.get(i) ?? [], { foot: r.y + r.h, d }]) } }
  let both = 0
  for (const [i, list] of on) if (list.length > 1) {
    both++
    const [back, front] = list.sort((a, b) => a.foot - b.foot), name = maps[5][Math.floor(i / w)][i % w].overlay, n = +/^tide_(\d+)$/.exec(name)[1], seen = dots(sheet, n & 127, n >> 7)
    front.d.forEach((c, j) => assert.equal(seen[j], c ?? back.d[j], `${i % w},${Math.floor(i / w)} dot ${j}`))
  }
  assert.ok(both > 0, 'no tile is shared')
})

test('the pier lies over the water, and its shade on it, whatever the sea does', () => {
  const { m, x, y } = land.places.find(p => p.id === 'pier'), by = new Set(deckOf(STRAND).flatMap(([X, Y]) => [-1, 0, 1, 2].map(v => (Y + v) * w + X)))
  let wet = 0
  for (const c of m.cells) if (c.lies && by.has((y + c.dy) * w + x + c.dx)) for (const k of LEVELS) {
    const cell = maps[k][y + c.dy][x + c.dx]
    assert.ok(cell.lies, `level ${k} ${x + c.dx},${y + c.dy}`)
    if (cell.bed === 'sea' && cell.tile !== TILE.FLOOR) wet++
  }
  assert.ok(wet > 10, `${wet} tiles of shade`)
})

test('what hides him hides him only where it is painted', () => {
  let part = 0
  const at = (name, u, v) => { const n = +name.slice(5); return sheet.pixels[(((n >> 7) * 16 + v) * sheet.width + (n & 127) * 16 + u) * 4 + 3] }
  for (const map of maps) for (const row of map) for (const c of row) if (c.over && /^tide_/.test(c.overlay)) {
    for (let i = 0; i < 16; i++) {
      let n = 0
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) if (at(c.overlay, (i & 3) * 4 + u, (i >> 2) * 4 + v) >= 128) n++
      if (((c.hides ?? 0xffff) >> i & 1) !== (n >= 8 ? 1 : 0)) assert.fail(`${c.overlay} ${i}: ${n} dots, hides ${c.hides}`)
    }
    if (c.hides !== undefined) part++
  }
  assert.ok(part > 100, `${part}`)
})

// ---- where the sea draws back, and where the view goes then ----
test('its place is the pier\'s end, its landmarks are the four before it, and it hides nothing to find', () => {
  const { place, laid, finds, places, monuments } = deep
  assert.deepEqual([place.id, place.x, place.y], ['sampo_sea', 207, 352])
  assert.ok(place.points.length > 0)
  for (const p of place.points) assert.equal(maps[4][p.y][p.x].tile, TILE.FLOOR, p.label)
  assert.deepEqual(laid.marks.map(m => [m.id, m.name]), [['boats', 'the boats'], ['whale', 'the whale'], ['wreck', 'the wreck'], ['tower', 'the beacon tower']])
  for (const [n, m] of laid.marks.entries()) {
    const p = STRAND.places[m.id], c = T.cell(m.a, m.d), next = laid.marks[n + 1] ?? laid.place
    assert.ok(Math.hypot(c.x - p.x, c.y - p.y) < 1, `${m.id}: ${c.x},${c.y}`)
    assert.deepEqual([m.to.a, m.to.d, m.stamp], [next.a, next.d, undefined], `${m.id} leads to the next`)
  }
  assert.deepEqual([finds, places], [[], []])
  // where each picture stands, the two smaller places among them
  assert.deepEqual(monuments.map(m => [m.id, m.x, m.y]), land.places.map(p => [p.id, p.x, p.y]))
})

test('the view goes from each landmark to the next, over open ground, tile by tile', () => {
  const { ways } = deep.place, at = i => [i % w, Math.floor(i / w)], away = (i, [x, y]) => Math.hypot(at(i)[0] - x, at(i)[1] - y)
  const middle = name => name === 'pier' ? STRAND.pier.to : [STRAND.places[name].x, STRAND.places[name].y]
  assert.equal(ways.length, 5)
  for (const [n, way] of ways.entries()) {
    const k = n + 1, { step } = land.shore
    for (const [i, t] of way.entries()) {
      const [x, y] = at(t), [u, v] = at(way[i - 1] ?? t + 1)
      if (step[t] > k && maps[k][y][x].tile !== TILE.FLOOR) assert.fail(`way ${k}: ${x},${y} is still sea`)
      if (Math.max(Math.abs(x - u), Math.abs(y - v)) !== 1) assert.fail(`way ${k}: from ${u},${v} to ${x},${y}`)
    }
    // from where he stands to what the sea has bared the way to: a place is some 20 tiles wide
    assert.ok(away(way[0], middle(ORDER[n])) < 16, `way ${k} begins at ${at(way[0])}`)
    if (n < 4) assert.ok(away(way.at(-1), n === 3 ? STRAND.pier.from : middle(ORDER[n + 1])) < 18, `way ${k} ends at ${at(way.at(-1))}`)
  }
  // the last: from the pier's end home, over the bank that is bared then, to the beach he came by
  assert.ok(ways[4].some(t => away(t, STRAND.home) < 2))
  assert.ok(away(ways[4].at(-1), STRAND.start) < 90)
  const long = ways.map(way => way.length)
  assert.ok(long.every(n => n > 80 && n < 330), `${long}`)
})

test('where he has to be for the sea to draw back goes with it', () => {
  assert.deepEqual(deep.place.zones, ORDER.map(name => zoneOf(name, STRAND)))
  for (const [n, z] of deep.place.zones.entries()) {
    let open = 0
    for (let y = Math.ceil(z.y0); y <= z.y1; y++) for (let x = Math.ceil(z.x0); x <= z.x1; x++) if (maps[n][y][x].tile === TILE.FLOOR) open++
    assert.ok(open >= 3, `${ORDER[n]}: ${open} open tiles`)
  }
})
