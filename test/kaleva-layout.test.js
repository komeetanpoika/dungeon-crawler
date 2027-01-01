// The Kalevanlinna map's layout: the numbers every later task builds on.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP, CITY_AT, CITY_SIZE, REGIONS, FIELDS, BODIES, MARGIN, DEEPS, SPAWN, axesOf, bodyAt, fieldAt, worldOf } from '../renderer/pocket/kaleva.js'

const city = { x0: CITY_AT.x, y0: CITY_AT.y, x1: CITY_AT.x + CITY_SIZE - 1, y1: CITY_AT.y + CITY_SIZE - 1 }
// Chebyshev gap between two inclusive boxes (0 when they touch or overlap)
const gap = (a, b) => Math.max(0, Math.max(a.x0 - b.x1, b.x0 - a.x1), Math.max(a.y0 - b.y1, b.y0 - a.y1))
test('the city fits inside the map with a ring on every side', () => {
  assert.ok(CITY_AT.x >= 100)
  assert.ok(CITY_AT.y >= 72)
  assert.ok(MAP.w - CITY_AT.x - 160 >= 40)
  assert.ok(MAP.h - CITY_AT.y - 160 >= 88)
})

test('every entrance is as wide and as deep as it was, whatever of it stands outside', () => {
  for (const r of REGIONS) {
    const f = FIELDS[r]
    assert.ok(f.x1 - f.x0 + 1 >= 96, `${r} east-west`)
    assert.ok(f.y1 - f.y0 + 1 >= 64, `${r} north-south`)
  }
})

test('no field touches the city\'s cells or another field', () => {
  for (const r of REGIONS) {
    assert.ok(gap(FIELDS[r], city) >= 8, `${r} to the city`)
    for (const o of REGIONS) if (o !== r) assert.ok(gap(FIELDS[r], FIELDS[o]) >= 16, `${r} to ${o}`)
    const f = FIELDS[r]
    assert.ok(f.x0 >= 0 && f.y0 >= 0 && f.x1 < MAP.w && f.y1 < MAP.h, `${r} on the map`)
  }
})

test('each deep has the numbers the map needs', () => {
  for (const r of REGIONS) assert.ok(DEEPS[r].along > 0 && DEEPS[r].depth > 0 && DEEPS[r].virtual > 0)
  assert.equal(new Set(REGIONS.map(r => DEEPS[r].virtual)).size, 3)
})

// the outside's tiles of a region, by `is`
const tilesOf = (is, r) => { const out = []; for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) if (is(r, x, y)) out.push([x, y]); return out }

test('a region is small on the outside: no wider than 60 tiles, no deeper than 72, in one piece, with open country on every side', () => {
  const all = Object.fromEntries(REGIONS.map(r => [r, tilesOf(bodyAt, r)]))
  for (const r of REGIONS) {
    const { half, deep } = BODIES[r], at = new Set(all[r].map(String)), ax = all[r].map(([x, y]) => axesOf(r, x, y))
    const wide = Math.max(...ax.map(a => a.v)) - Math.min(...ax.map(a => a.v)) + 1, far = Math.max(...ax.map(a => a.d)) + 1
    assert.ok(wide <= 60 && wide <= 2 * half + 1 && wide > 36 && far <= 72 && far <= deep && far > 48 - 4 && Math.min(...ax.map(a => a.d)) === 0, `${r}: ${wide} x ${far}`)
    const seen = new Set([String(all[r][0])]), todo = [all[r][0]]
    for (const [x, y] of todo) for (const n of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (at.has(String(n)) && !seen.has(String(n))) { seen.add(String(n)); todo.push(n) }
    assert.equal(seen.size, at.size, `${r} in one piece`)
    // room to walk round it: 8 tiles to the map's edge, to the city and to the next one
    for (const [x, y] of all[r]) {
      assert.ok(Math.min(x, y, MAP.w - 1 - x, MAP.h - 1 - y) >= 8, `${r} by the map's edge at ${x},${y}`)
      assert.ok(gap({ x0: x, y0: y, x1: x, y1: y }, city) >= 8, `${r} by the city at ${x},${y}`)
    }
  }
  const box = r => ({ x0: Math.min(...all[r].map(t => t[0])), x1: Math.max(...all[r].map(t => t[0])), y0: Math.min(...all[r].map(t => t[1])), y1: Math.max(...all[r].map(t => t[1])) })
  for (const r of REGIONS) for (const o of REGIONS) if (o !== r) assert.ok(gap(box(r), box(o)) >= 16, `${r} to ${o}`)
})

test('what both maps have alike of it is all of it as far in as that goes, and ends in no straight line', () => {
  for (const r of REGIONS) {
    const alike = BODIES[r].share + MARGIN, last = new Map()
    for (const [x, y] of tilesOf(bodyAt, r)) { const { v, d } = axesOf(r, x, y); if (d < alike) assert.ok(fieldAt(r, x, y), `${r} ${x},${y}`); if (fieldAt(r, x, y)) last.set(v, Math.max(last.get(v) ?? 0, d)) }
    for (const [x, y] of tilesOf(fieldAt, r)) assert.ok(bodyAt(r, x, y), `${r} ${x},${y}`)
    const ends = [...last.values()].filter(d => d >= alike - 1)
    assert.ok(new Set(ends).size >= 3, `${r}: it ends at ${[...new Set(ends)]}`)
  }
})

test('worldOf maps the city\'s corner to the Wilds tile (0, 160)', () => {
  const w = worldOf(CITY_AT.x, CITY_AT.y)
  assert.equal(w.X, 0); assert.equal(w.Y, 160)
})

test('the spawn is one cell south of the fountain', () => {
  assert.equal(SPAWN.x, CITY_AT.x + 79)
  assert.equal(SPAWN.y, CITY_AT.y + 74)
})
