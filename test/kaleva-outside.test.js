// The Kalevanlinna map's outside (renderer/pocket/kaleva-outside.js): the
// city's own cells in the middle of a fixed map, three fields round it (each
// its deep's land: kaleva-join.test.js), trails from the city's ways out to
// a signpost at each field and a closed road east.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cityFor } from '../renderer/wilds/city/build.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { TILE } from '../renderer/systems/entities.js'
import { signNearby } from '../renderer/systems/signs.js'
import { resolveHarvest } from '../renderer/systems/lumber.js'
import { KALEVA_SEED, MAP, CITY_AT, CITY_SIZE, REGIONS, FIELDS, fieldAt } from '../renderer/pocket/kaleva.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { KALEVA_SKINS, STAMPS } from '../renderer/pocket/kaleva-kit.js'
import { isLoose, isRock } from '../renderer/pocket/stones.js'
import { isWaterSkin, MapBuilder } from '../renderer/terrain/lib.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { layStamp } from '../renderer/pocket/deep-parts.js'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { signLines, EAST_SIGN } from '../renderer/pocket/kaleva-chain.js'

const digest = cells => {
  const h = createHash('sha1')
  for (const row of cells) for (const c of row) h.update(`${c.skin}|${c.overlay ?? ''}|${c.tile};`)
  return h.digest('hex')
}

// built once: cityFor costs about a second the first time
const files = given(), { strips } = files
let out, before1, after1
before(() => {
  before1 = digest(cityFor(KALEVA_SEED).cells)
  out = layKaleva(files).outside
  after1 = digest(cityFor(KALEVA_SEED).cells)
})

const walkable = (x, y) => out.map[y]?.[x]?.tile === TILE.FLOOR
function flood(from, open = walkable) {
  const seen = new Uint8Array(MAP.w * MAP.h)
  if (!open(from.x, from.y)) return seen
  const stack = [from.y * MAP.w + from.x]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % MAP.w, y = (i / MAP.w) | 0
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const j = ny * MAP.w + nx
      if (open(nx, ny) && !seen[j]) { seen[j] = 1; stack.push(j) }
    }
  }
  return seen
}
const reached = (seen, p) => seen[p.y * MAP.w + p.x] === 1
test('the city\'s cells are the city\'s own, copied, its small stones walked over and its thin rock gone', () => {
  const city = cityFor(KALEVA_SEED)
  assert.equal(out.w, MAP.w); assert.equal(out.h, MAP.h)
  assert.equal(out.map.length, MAP.h); assert.equal(out.map[0].length, MAP.w)
  let stones = 0
  const thin = []
  for (let cy = 0; cy < CITY_SIZE; cy++) for (let cx = 0; cx < CITY_SIZE; cx++) {
    const m = out.map[CITY_AT.y + cy][CITY_AT.x + cx], c = city.cells[cy][cx]
    assert.ok(m.skin === c.skin, `city ${cx},${cy}: its ground`)
    if (isLoose(c.overlay) && !isWaterSkin(c.skin)) { stones++; assert.ok(m.overlay === c.overlay && m.tile === TILE.FLOOR, `city ${cx},${cy}: a small stone`); continue }
    if (isRock(c.overlay) && !isRock(m.overlay)) { thin.push(`${cx},${cy}`); assert.ok(m.tile === TILE.FLOOR, `city ${cx},${cy}: rock gone, not open`); continue }
    assert.ok(m.tile === c.tile, `city ${cx},${cy}`)
    // (rock beside what went shows its face there: the same cell of the lattice)
    if (m.overlay !== c.overlay) assert.ok(isRock(c.overlay) && m.overlay.split('_').at(-1) === c.overlay.split('_').at(-1), `city ${cx},${cy}: ${c.overlay}, here ${m.overlay}`)
  }
  assert.ok(stones > 0, `${stones} small stones`)
  // by the city's north-east corner, where the massif ends in strings one cell wide
  assert.deepEqual(thin, ['146,11', '147,11', '144,12', '145,12', '153,36', '152,41'])
  for (const [cx, cy] of [[0, 0], [79, 73], [159, 159], [80, 20], [62, 132]])
    assert.ok(out.map[CITY_AT.y + cy][CITY_AT.x + cx] !== city.cells[cy][cx], `city ${cx},${cy} is a copy`)
})

test('the city generator\'s cache is untouched', () => {
  assert.equal(after1, before1)
})

// The massif stands in the meadow on a foot of its own floor: none of that lies farther than two tiles from its rock,
// and none of its stones before it.
test('no grey ground and no stones of the mountain\'s lie before its field, but at the foot of its rock', () => {
  const f = FIELDS.mountain, by = (x, y) => [-2, -1, 0, 1, 2].some(v => [-2, -1, 0, 1, 2].some(u => isRock(out.map[y + v][x + u].overlay)))
  let n = 0
  for (let x = f.x0 + 14; x <= f.x1 - 14; x++) for (let y = f.y1 + 1; y <= f.y1 + 7; y++) {
    const c = out.map[y][x]
    n++
    if (/^ow_(mtn|road_mtn)/.test(c.skin)) assert.ok(by(x, y), `${x},${y}: ${c.skin}`)
    assert.ok(!isLoose(c.overlay), `${x},${y}: ${c.overlay}`)
  }
  assert.ok(n > 700, `${n} cells`)
})

test('a roof in a region\'s field is walked behind on the outside map too', () => {
  const T = kalevaMouth('mountain'), b = new MapBuilder('hut', 'pocket', 'pocket', T.w, T.h), at = T.cell(240, 40)
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) b.g(x, y, 'ow_grass_0')
  layStamp(b, STAMPS.hermit, at.x, at.y, () => {})
  const o = finishKalevaOutside(layKalevaOutside({ mountain: { T, b, planned: true } })), { X, Y } = T.toOutside(at.x, at.y)
  for (const dx of [-1, 0, 1]) {
    assert.ok(o.map[Y - 1][X + dx].over && o.map[Y - 1][X + dx].tile === TILE.FLOOR, `its roof at ${dx}: ${o.map[Y - 1][X + dx].overlay}`)
    for (const dy of [0, 1]) assert.ok(!o.map[Y + dy][X + dx].over && o.map[Y + dy][X + dx].tile !== TILE.FLOOR, `under its roof at ${dx},${dy}`)
  }
})

test('each signpost is reached on foot from the square', () => {
  const seen = flood(out.spawn)
  for (const k of ['mountain', 'marsh', 'strand', 'east']) assert.ok(reached(seen, out.posts[k]), `${k} at ${out.posts[k].x},${out.posts[k].y}`)
})

test('each region\'s switch lines are reached on foot from its signpost', () => {
  // across the mouth, at both lines (mouth.js), what is walkable is reached:
  // a walk from the signpost crosses into the deep wherever the field is open
  for (const name of REGIONS) {
    const T = kalevaMouth(name), seen = flood(out.posts[name])
    for (const d of [T.lines.out, T.lines.in]) {
      let open = 0, got = 0
      for (let a = T.mouth.a0; a <= T.mouth.a1; a++) {
        const c = T.toOutside(T.cell(a, d).x, T.cell(a, d).y), p = { x: c.X, y: c.Y }
        if (!fieldAt(name, p.x, p.y) || !walkable(p.x, p.y)) continue
        open++
        if (reached(seen, p)) got++
      }
      // (an entrance of set tiles is as open as it was painted, a glade closed
      // by trees and all: kaleva-strip.test.js says what it has to be)
      if (strips[name]) { assert.ok(got > 0, `${name} d ${d}: not reached`); continue }
      assert.ok(open > 0.6 * (T.mouth.a1 - T.mouth.a0 + 1), `${name} d ${d}: ${open} open`)
      assert.ok(got === open, `${name} d ${d}: ${got} of ${open} open cells reached`)
    }
  }
})

test('the border is shut', () => {
  for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++)
    if (Math.min(x, y, MAP.w - 1 - x, MAP.h - 1 - y) < 2) assert.ok(!walkable(x, y), `${x},${y} is walkable`)
  // the fallen tree across the road east, past its signpost
  const e = out.posts.east, logs = []
  for (let y = e.y - 3; y <= e.y + 3; y++) for (let x = e.x + 1; x < MAP.w; x++) if (out.map[y][x].overlay === 'ow_prop_log') logs.push({ x, y })
  assert.ok(logs.length >= 2, 'a log across the road')
  const seen = flood(out.spawn)
  for (const l of logs) {
    assert.ok(!walkable(l.x, l.y), `log ${l.x},${l.y}`)
    assert.ok(l.x + 3 < MAP.w && !reached(seen, { x: l.x + 3, y: l.y }), `3 past the log at ${l.x},${l.y}`)
  }
})

// The old wood along the map's edge, and the sea: a phone shows 16 tiles to either side of him (1000 x 448) and has no
// sight to end before that (render/canvas.js), and no axe opens the wood.
test('nobody comes within 16 tiles of the map\'s edge, whatever he fells on the way', () => {
  const opens = (x, y) => walkable(x, y) || (() => { const t = resolveHarvest(out.map, x, y); return t && !out.map[t.y][t.x].keeps })() || /bush/.test(out.map[y]?.[x]?.overlay ?? '') && !out.map[y][x].keeps
  const seen = flood(out.spawn, opens), near = []
  let kept = 0
  for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) {
    if (Math.min(x, y, MAP.w - 1 - x, MAP.h - 1 - y) < 16 && seen[y * MAP.w + x]) near.push(`${x},${y}`)
    if (out.map[y][x].keeps) { kept++; assert.ok(out.map[y][x].tile !== TILE.FLOOR, `${x},${y}: a gap in the old wood`) }
  }
  assert.deepEqual(near.slice(0, 5), [], `${near.length} tiles`)
  assert.ok(kept > 12000, `${kept}`)
})

test('further from the city than ten tiles no trail of the outside\'s own runs straight for more than ten, but where it ends at a region', () => {
  const road = (x, y) => /^ow_road_/.test(out.map[y]?.[x]?.skin ?? ''), long = []
  const off = (x, y) => Math.max(CITY_AT.x - x, x - CITY_AT.x - CITY_SIZE + 1, CITY_AT.y - y, y - CITY_AT.y - CITY_SIZE + 1)
  // (a side of it that runs on without a step)
  for (const [dx, dy] of [[1, 0], [0, 1]]) for (const side of [1, -1]) {
    const edge = (x, y) => road(x, y) && !road(x + side * dy, y + side * dx) && off(x, y) > 10
    for (let y = 1; y < MAP.h - 1; y++) for (let x = 1; x < MAP.w - 1; x++) if (edge(x, y) && !edge(x - dx, y - dy)) { let n = 1; while (edge(x + n * dx, y + n * dy)) n++; if (n > 10) long.push(`${n} from ${x},${y}`) }
  }
  assert.deepEqual(long, [])
})

test('the signs by the city\'s gates stand where the city has them, and tell of this map\'s countries', () => {
  const gates = out.signs.slice(4)
  for (const s of gates) assert.equal(out.map[s.y][s.x].overlay, 'ow_sign', `${s.x},${s.y}`)
  assert.deepEqual(gates.map(s => s.lines.at(-1)).sort(), ['East: the road is closed.', 'North: the copper mountain.', 'South: the strand.', 'South: the strand.', 'West: the pike\'s marsh.'])
  const north = gates.find(s => s.lines[0] === 'North gate.')
  assert.deepEqual([north.x, north.y], [CITY_AT.x + 77, CITY_AT.y + 17])
})

test('each sign names its region', () => {
  assert.equal(out.signs.length, 4 + 5)   // (the map's own, then those by the city's gates)
  const names = { mountain: /mountain/i, marsh: /marsh/i, strand: /strand/i, east: /east/i }
  for (const [k, re] of Object.entries(names)) {
    const p = out.posts[k], s = signNearby(out.signs, p.x, p.y)
    assert.ok(s, `${k}: a sign beside ${p.x},${p.y}`)
    assert.ok(walkable(p.x, p.y), `${k}: the post is walkable`)
    assert.ok(re.test(s.title) && Array.isArray(s.lines) && s.lines.length > 0, `${k}: ${s.title}`)
    const c = out.map[s.y][s.x]
    assert.ok(c.overlay === 'ow_sign' && c.tile === TILE.WALL, `${k}: the signpost stands`)
  }
  // each at a cell of its own; the map's own each beside its post, with its region's words
  assert.equal(new Set(out.signs.map(s => `${s.x},${s.y}`)).size, 9)
  const words = { mountain: signLines('mountain'), marsh: signLines('marsh'), strand: signLines('strand'), east: EAST_SIGN }
  for (const [k, lines] of Object.entries(words)) {
    const p = out.posts[k], beside = out.signs.filter(s => Math.abs(s.x - p.x) + Math.abs(s.y - p.y) === 1)
    assert.equal(beside.length, 1, `${k}: one sign beside its post`)
    assert.equal(beside[0].title, lines[0], `${k}: title`)
    assert.deepEqual(beside[0].lines, lines.slice(1), `${k}: lines`)
  }
})

const before8 = (x, y) => !fieldAt('strand', x, y) && Array.from({ length: 8 }, (_, k) => fieldAt('strand', x, y + k + 1)).some(Boolean)
test('no log, stone or boat lies before the strand', () => {
  const lying = []
  let sand = 0
  for (let y = 0; y < MAP.h; y++) for (let x = 2; x < MAP.w - 2; x++) if (before8(x, y)) {
    const c = out.map[y][x]
    if (/^ow_sand/.test(c.skin)) sand++
    if (/^ow_(rock|prop_log|boat)/.test(c.overlay ?? '')) lying.push(`${c.overlay} at ${x},${y}`)
  }
  assert.ok(sand > 150, `${sand}`)
  assert.deepEqual(lying, [])
})

test('every skin laid is one the game loads', () => {
  // (the regions' own things stand in the fields too)
  const known = new Set([...WILDS_SKINS, ...KALEVA_SKINS])
  for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) {
    const c = out.map[y][x]
    for (const n of [c.skin, c.overlay, c.deco]) if (n != null) assert.ok(known.has(n), `${x},${y}: ${n}`)
  }
})
