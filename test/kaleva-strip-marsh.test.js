// The marsh's entrance as set tiles (renderer/data/pocket/strip-marsh.json): what
// kaleva-strip.test.js asks of the mountain's and of painting in general, asked of
// this one where it is another: it lies on its side, and has moss and peat among its
// tiles. As there, no more is asked of the painted one than that it is sound; the
// rest is tried on the entrance as the generator lays it.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../renderer/pocket/deep-parts.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { MARSH_PLAN, MARSH_MAZE } from '../renderer/pocket/plan-marsh.js'
import { JOIN, makeStrip, stripCell, stripFrom, checkStrip, walkOf } from '../renderer/pocket/strip.js'
import { isWalkable } from '../renderer/systems/entities.js'
import { stripToCase, caseToStrip, loads } from '../tools/pocket/strip-case.mjs'
import { entrance, stripText } from '../tools/pocket/strip.mjs'
import { given, layAll, landFile, stripFile, storedStrips } from '../tools/pocket/lay-land.mjs'
import { narrowest, openCells } from '../tools/pocket/maze-checks.mjs'
import { same, painted } from './helpers/strips.js'

const T = kalevaMouth('marsh'), LENGTH = T.mouth.length
const { strips, monuments } = given(), set = strips.marsh, unset = layRegion('marsh', null, monuments), own = stripFrom(unset)
const depthOf = (x, y) => T.adOf(own.x + x, own.y + y).d, joined = (x, y) => depthOf(x, y) >= LENGTH - JOIN
const at = (a, d, strip = own) => { const { x, y } = T.cell(a, d); return stripCell(strip, x - own.x, y - own.y) }
const cells = f => { const out = []; for (let y = 0; y < own.h; y++) for (let x = 0; x < own.w; x++) { const c = stripCell(own, x, y); if (c && f(c, x, y)) out.push([x, y]) } return out }
// two bare cells of lawn well inside
const [[bx, by], [cx, cy]] = cells((c, x, y) => c.ground === 'ow_grass_0' && !c.prop && depthOf(x, y) > 20 && depthOf(x, y) < 60).filter((_, i) => i === 20 || i === 60)
const strokes = [['base', bx, by, 'ow_grass_0~m'], ['base', cx, cy, 'ow_dirt_1~p']]

test('it is sound, its last 8 columns the generator\'s own', () => {
  assert.deepEqual(checkStrip(set, { T, loads }), [])
  // (if not, the plan has changed: npm run entrance -- join marsh)
  same(set, own, joined)
})

test('to the editor and back with nothing painted: the same strip, its moss too', () => {
  assert.ok(own.names.some(n => /^ow_grass_\d~m$/.test(n)), own.names.join(' '))   // (its peat begins behind it)
  for (const strip of [set, own]) {
    const kase = stripToCase(strip)
    assert.deepEqual([kase.w, kase.h], [LENGTH, T.mouth.a1 - T.mouth.a0 + 1])
    // opened on the way in, half way up
    assert.deepEqual(kase.start, { x: LENGTH - 1 - 24, y: 70 })
    const back = caseToStrip(painted(kase), strip)
    same(back, strip)
    assert.ok(stripText(back) === stripText(strip), 'and written alike')
  }
})

test('moss and peat are on offer; no bank, edge or shade of water is', () => {
  const { palette } = stripToCase(set)
  for (const n of ['ow_grass_0~m', 'ow_dirt_0~p', 'ow_dirt_1~p', 'ow_dirt_2~p', 'ow_dirt_3~p']) assert.ok(palette.includes(n), n)
  assert.deepEqual(palette.filter(n => /~/.test(n)).length, 5)
  assert.deepEqual(palette.filter(n => !loads(n)), [])
  assert.deepEqual(set.names.filter(n => !palette.includes(n)), [])
  assert.deepEqual(palette.filter(n => /_edge_|_bank_|_shore_|_pond_|_k_|^ow_boards/.test(n)), [])
  for (const n of ['ow_grass_0~p', 'ow_water_0~w3', 'ow_dirt_0~pm', 'ow_nothing~m']) assert.equal(loads(n), false, n)
})

test('moss and peat painted are laid as moss and peat on both maps, and are walked on', () => {
  const land = layRegion('marsh', caseToStrip(painted(stripToCase(own), ...strokes), own), monuments), o = layKalevaOutside({ marsh: land })
  joinLand(land, o)
  const outside = finishKalevaOutside(o), deep = finishKalevaDeep(land, outside)
  for (const [[x, y], skin, tone] of [[[bx, by], 'ow_grass_0', 'm'], [[cx, cy], 'ow_dirt_1', 'p']]) {
    const X = own.x + x, Y = own.y + y, q = T.toOutside(X, Y)
    for (const c of [deep.map[Y][X], outside.map[q.Y][q.X]]) {
      assert.deepEqual([c.skin, c.tone], [skin, tone])
      assert.ok(isWalkable(c.tile, c))
    }
  }
})

test('as the generator lays it, a trail leads from the city\'s road past a burnt-out fire and a tent to the gate', () => {
  const isTrail = (a, d) => { const c = at(a, d); return !!c && /^ow_dirt_\d$/.test(c.ground) && walkOf(c.ground, c.prop, c.open) }
  // two tiles wide at every depth, and all of it one trail
  const { fire, gate } = MARSH_PLAN.strip, seen = new Set(), todo = []
  const go = (a, d) => { if (d >= 0 && d < LENGTH && !seen.has(`${a},${d}`) && isTrail(a, d)) { seen.add(`${a},${d}`); todo.push([a, d]) } }
  for (const a of [243, 244, 245, 246, 247]) go(a, 3)
  for (const [a, d] of todo) { go(a + 1, d); go(a - 1, d); go(a, d + 1); go(a, d - 1) }
  const narrow = Array.from({ length: LENGTH - 3 }, (_, i) => i + 3).filter(d => [...seen].filter(k => k.endsWith(`,${d}`)).length < 2)
  assert.deepEqual(narrow, [])
  assert.ok(seen.has(`${gate},${LENGTH - 1}`) && [...seen].some(k => { const [a, d] = k.split(','); return Math.hypot(a - fire[0], d - fire[1]) <= 3 }))
  const by = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].flatMap(e => [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(k => at(fire[0] + k, fire[1] + e)?.prop ?? ''))
  assert.ok(by.includes('ow_prop_campfire_cold') && by.some(p => /^ow_tent/.test(p)))
  // no other trail, the narrow end of the maze's among them
  assert.deepEqual(cells(c => /^ow_dirt_\d$/.test(c.ground)).filter(([x, y]) => { const { a, d } = T.adOf(own.x + x, own.y + y); return d >= 3 && !seen.has(`${a},${d}`) }), [])
})

test('as the generator lays it, five clear tiles lead through it into the maze', () => {
  const land = layRegion('marsh', own, monuments), o = layKalevaOutside({ marsh: land })
  joinLand(land, o)
  const { map } = finishKalevaDeep(land, finishKalevaOutside(o)), from = T.cell(245, T.lines.in)
  assert.ok(narrowest(openCells(map, T.w, T.h), T.w, { start: [from.x, from.y], goal: MARSH_MAZE.start }) >= 5)
})

test('as the generator lays it, its moss gives way to the city\'s lawn along a line that wanders', () => {
  // row by row: how far in from the city the first moss or peat lies
  const first = []
  for (let a = T.mouth.a0; a <= T.mouth.a1; a++) first.push(Array.from({ length: LENGTH }, (_, d) => d).find(d => /~[pm]$/.test(at(a, d)?.ground ?? '')) ?? null)
  assert.ok(first.filter(d => d !== null).length > 40, `${first.filter(d => d !== null).length} rows`)
  // the most of any thirty rows whose moss begins within three tiles
  let most = 0, from = 0
  for (let i = 0; i + 30 <= first.length; i++) {
    const rows = first.slice(i, i + 30).filter(d => d !== null)
    for (const d of rows) { const n = rows.filter(e => e >= d && e <= d + 2).length; if (n > most) { most = n; from = i } }
  }
  assert.ok(most <= 18, `in ${most} of thirty rows from ${from} on it begins within three tiles`)
})

test('the land behind carries straight on', () => {
  // laid round the set entrance and laid with the generator's: the same land
  const { b } = unset, round = layRegion('marsh', set, monuments).b, off = []
  const cell = (m, x, y) => [m.palette[m.ground[y][x]], m.kinds?.[y][x] ?? 0, m.shades?.[y][x] ?? 0, m.prop[y][x] < 0 ? '' : m.palette[m.prop[y][x]], m.walkG[y][x]].join(' ')
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) if (T.adOf(x, y).d >= LENGTH && cell(b, x, y) !== cell(round, x, y)) off.push(`${x},${y}`)
  assert.ok(off.length <= 40, `${off.length} cells: ${off.slice(0, 20).join(' ')}`)
})

// ---- the command ----
const homes = []
function home(strip) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleva-strip-')), asked = []
  homes.push(dir)
  if (strip) fs.writeFileSync(stripFile('marsh', dir), stripText(strip))
  for (const name of ['mountain', 'marsh', 'strand']) fs.copyFileSync(landFile(name), landFile(name, dir))
  return { dir, cases: path.join(dir, 'strip-cases.generated.json'), own: () => own, lay: given => { asked.push(given); return stored }, asked }
}
let stored
before(() => { stored = layAll() })
test.after(() => { for (const dir of homes) fs.rmSync(dir, { recursive: true, force: true }) })

test('it is laid from its plan by the command', () => {
  const h = home(null), r = entrance('make', 'marsh', h)
  assert.ok(r.ok, r.said.join('\n'))
  same(storedStrips(h.dir).marsh, own)
})

test('joined anew after a change of plan: the plan\'s last 8 columns, and nothing else of its', () => {
  const [jx, jy] = cells((c, x, y) => depthOf(x, y) === LENGTH - 3 && c.ground === 'ow_grass_0' && !c.prop)[0], bush = (s, ...spots) => makeStrip(s.region, (x, y) => (spots.some(([ax, ay]) => ax === x && ay === y) ? { ground: 'ow_grass_0', prop: 'ow_bush_0' } : stripCell(s, x, y)))
  const painting = caseToStrip(painted(stripToCase(own), ...strokes), own), h = home(painting)
  h.own = () => bush(own, [jx, jy], [bx, by])
  const r = entrance('join', 'marsh', h)
  assert.ok(r.ok, r.said.join('\n'))
  same(storedStrips(h.dir).marsh, bush(painting, [jx, jy]))
})
