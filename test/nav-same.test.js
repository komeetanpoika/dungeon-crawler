// The faster path finding (systems/nav.js) gives what the plain one gave, to
// the tile: the same grids, the same paths and the same fields, so nobody in
// the game walks another way than before.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as was from './fixtures/nav-before.js'
import * as now from '../renderer/systems/nav.js'
import { TILE } from '../renderer/systems/entities.js'

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// open land, thick rubble and rooms with walls between them, some of it warded
function land(seed) {
  const r = rng(seed), w = 12 + Math.floor(r() * 50), h = 12 + Math.floor(r() * 50), p = [0.03, 0.15, 0.3, 0.42][seed % 4]
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ tile: r() < p ? TILE.WALL : TILE.FLOOR })))
  if (seed % 3 === 0) for (let y = 0; y < h; y++) map[y][w >> 1].tile = TILE.WALL
  if (seed % 5 === 0) for (let i = 0; i < 40; i++) map[Math.floor(r() * h)][Math.floor(r() * w)].ward = true
  return { map, w, h, r }
}
const copy = map => map.map(row => row.map(c => ({ ...c })))
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

test('the grids, plain and warded', () => {
  for (let seed = 0; seed < 60; seed++) {
    const { map } = land(seed), other = copy(map)
    for (const ward of [false, true]) {
      const a = was.buildNavGrid(map, { ward }), b = now.buildNavGrid(other, { ward })
      assert.ok(a.w === b.w && a.h === b.h && same(a.walk, b.walk), `walk ${seed} ${ward}`)
      assert.ok(same(a.clear, b.clear), `clear ${seed} ${ward}`)
      assert.ok(now.buildNavGrid(other, { ward }) === b, 'kept on the map')
    }
  }
})

test('every path is the same path, and none where there was none', () => {
  let paths = 0, none = 0
  for (let seed = 0; seed < 60; seed++) {
    const { map, w, h, r } = land(seed), a = was.buildNavGrid(map), b = now.buildNavGrid(copy(map))
    for (let i = 0; i < 40; i++) {
      const at = [r() * w, r() * h, r() * w, r() * h].map(Math.floor), c = 1 + (i % 4 === 0)
      const p = was.findPath(a, ...at, c), q = now.findPath(b, ...at, c)
      assert.ok(JSON.stringify(p) === JSON.stringify(q), `path ${seed} ${at} at ${c}`)
      if (p) paths++; else none++
    }
  }
  assert.ok(paths > 500 && none > 200, `${paths} paths, ${none} without one`)
})

test('the flow fields and the steps on them', () => {
  for (let seed = 0; seed < 40; seed++) {
    const { map, w, h, r } = land(seed), a = was.buildNavGrid(map), b = now.buildNavGrid(copy(map))
    let fa = null, fb = null
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(r() * w), y = Math.floor(r() * h), limit = i % 2 ? 12 : Infinity
      fa = was.buildFlowField(a, x, y, 1, limit, limit === 12 ? fa : null); fb = now.buildFlowField(b, x, y, 1, limit, limit === 12 ? fb : null)
      assert.ok(same(fa.dist, fb.dist), `field ${seed} ${i}`)
      for (let k = 0; k < 30; k++) {
        const sx = Math.floor(r() * w), sy = Math.floor(r() * h), dir = k % 2 ? 'up' : 'down'
        assert.deepEqual(now.fieldStep(fb, b, sx, sy, 1, dir), was.fieldStep(fa, a, sx, sy, 1, dir))
      }
    }
  }
})

test('where a body may stand', () => {
  for (let seed = 0; seed < 40; seed++) {
    const { map, w, h, r } = land(seed)
    for (let i = 0; i < 400; i++) {
      // off the map too, and exactly on the tiles' edges
      const px = i % 3 ? (r() * (w + 2) - 1) * 32 : Math.floor(r() * w) * 32, py = i % 5 ? (r() * (h + 2) - 1) * 32 : Math.floor(r() * h) * 32
      const half = [4, 8, 16, 24][i % 4], ward = i % 2 === 0
      assert.equal(now.canMoveTo(map, px, py, half, ward), !!was.canMoveTo(map, px, py, half, ward), `${seed} ${px},${py} half ${half}`)
    }
  }
})
