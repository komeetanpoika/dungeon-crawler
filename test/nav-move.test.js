// The Wilds window moves (wilds/session.js): the new map is given the old
// one's path grids, moved, and its own are made over the next frames
// (systems/nav.js moveNav, tickNav). What it ends with is what it would have
// had at once; what it has meanwhile is right wherever the old map reached.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildNavGrid, moveNav, tickNav, dropNav, findPath } from '../renderer/systems/nav.js'
import { TILE } from '../renderer/systems/entities.js'

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const N = 60, STEP = 20
// a window of N tiles on a wide piece of land, at (x0, y0): the cells are the land's own
function wide(seed, wards = false) {
  const r = rng(seed)
  return Array.from({ length: 4 * N }, () => Array.from({ length: 4 * N }, () => ({ tile: r() < 0.3 ? TILE.WALL : TILE.FLOOR, ...(wards && r() < 0.05 ? { ward: true } : {}) })))
}
const view = (land, x0, y0) => Array.from({ length: N }, (_, y) => land[y0 + y].slice(x0, x0 + N))
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
const plain = map => map.map(row => row.slice())   // the same cells with no grids kept on it
const finish = map => { let frames = 0, t = 0; while (map._navJob) { tickNav(map, 1, () => t++); assert.ok(++frames < 5000) } return frames }
const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]]

test('the moved grids are right where the old map reached and blocked in the new land', () => {
  for (const [mx, my] of MOVES) {
    const land = wide(3 + mx + 5 * my), from = view(land, N, N), to = view(land, N + mx * STEP, N + my * STEP)
    const old = buildNavGrid(from)
    moveNav(from, to, -mx * STEP, -my * STEP)
    const nav = buildNavGrid(to)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const ox = x + mx * STEP, oy = y + my * STEP, inOld = ox >= 0 && oy >= 0 && ox < N && oy < N
      assert.equal(nav.walk[y * N + x], inOld ? old.walk[oy * N + ox] : 0)
      assert.equal(nav.clear[y * N + x], inOld ? old.clear[oy * N + ox] : 0)
    }
  }
})

test('the map ends with the grids it would have had at once, warded ones and joined stretches too', () => {
  for (const wards of [false, true]) for (const [mx, my] of MOVES) {
    const land = wide(40 + mx + 5 * my, wards), from = view(land, N, N), to = view(land, N + mx * STEP, N + my * STEP)
    const r = rng(9), ask = (map, ward) => { const nav = buildNavGrid(map, { ward }); return Array.from({ length: 60 }, () => findPath(nav, ...[0, 0, 0, 0].map(() => Math.floor(r() * N)), 1)) }
    ask(from, false); ask(from, true)
    moveNav(from, to, -mx * STEP, -my * STEP)
    const meanwhile = buildNavGrid(to)
    assert.ok(finish(to) > 3, 'over some frames')
    const fresh = plain(to)
    for (const ward of [false, true]) {
      const a = buildNavGrid(to, { ward }), b = buildNavGrid(fresh, { ward })
      assert.ok(a !== meanwhile && same(a.walk, b.walk) && same(a.clear, b.clear), `${mx},${my} ward ${ward}`)
      assert.ok(a.stretches?.[1], 'the stretches were made ready with it')
      const r1 = rng(5), at = Array.from({ length: 200 }, () => [0, 0, 0, 0].map(() => Math.floor(r1() * N)))
      for (const p of at) assert.ok(JSON.stringify(findPath(a, ...p, 1)) === JSON.stringify(findPath(b, ...p, 1)))
    }
    assert.equal(buildNavGrid(to) === buildNavGrid(to, { ward: true }), !wards, 'one grid serves both on land with no ward')
  }
})

test('a path asked for before the new grids are done is a path on the old land', () => {
  const land = wide(8), from = view(land, N, N), to = view(land, N + STEP, N)
  buildNavGrid(from)
  moveNav(from, to, -STEP, 0)
  const at = [0, 1].flatMap(k => { for (let y = 0; y < N; y++) for (let x = 5 + 15 * k; x < N; x++) if (to[y][x].tile === TILE.FLOOR && buildNavGrid(to).clear[y * N + x]) return [[x, y]] })
  const path = findPath(buildNavGrid(to), ...at[0], ...at[1], 1)
  if (path) for (const c of path) assert.ok(to[c.y][c.x].tile === TILE.FLOOR)
  assert.ok(to._navJob, 'asking does not hurry them')
})

test('the ways changed: the grids are made anew, at once or by the frames still to come', () => {
  const land = wide(12), from = view(land, N, N), to = view(land, N + STEP, N)
  buildNavGrid(from)
  moveNav(from, to, -STEP, 0)
  let t = 0
  tickNav(to, 1, () => t++)
  to[2][2].tile = to[2][2].tile === TILE.WALL ? TILE.FLOOR : TILE.WALL   // behind what was gone over already
  dropNav(to)
  finish(to)
  assert.ok(same(buildNavGrid(to).walk, buildNavGrid(plain(to)).walk))
  to[3][3].tile = to[3][3].tile === TILE.WALL ? TILE.FLOOR : TILE.WALL
  dropNav(to)
  const old = buildNavGrid(to)
  assert.ok(to._navJob, 'the old ones serve meanwhile')
  finish(to)
  assert.ok(buildNavGrid(to) !== old && same(buildNavGrid(to).walk, buildNavGrid(plain(to)).walk))
  // a map nobody moved: made at once when asked for
  buildNavGrid(from, { ward: true })
  from[3][3].tile = from[3][3].tile === TILE.WALL ? TILE.FLOOR : TILE.WALL
  dropNav(from)
  assert.ok(!from._nav && !from._navWard && !from._navJob)
  assert.ok(same(buildNavGrid(from).walk, buildNavGrid(plain(from)).walk))
})

test('a map whose grids were never asked for gives none, and tickNav lets other maps be', () => {
  const land = wide(1), from = view(land, N, N), to = view(land, N + STEP, N)
  moveNav(from, to, -STEP, 0)
  assert.ok(!to._nav && !to._navJob)
  tickNav(to); tickNav(null)
  assert.ok(buildNavGrid(to).w === N)
})
