// The Kalevanlinna map's layout: the numbers every later task builds on.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP, CITY_AT, CITY_SIZE, REGIONS, FIELDS, DEEPS, SPAWN, fieldAt, worldOf } from '../renderer/pocket/kaleva.js'

const city = { x0: CITY_AT.x, y0: CITY_AT.y, x1: CITY_AT.x + CITY_SIZE - 1, y1: CITY_AT.y + CITY_SIZE - 1 }
// Chebyshev gap between two inclusive boxes (0 when they touch or overlap)
const gap = (a, b) => Math.max(0, Math.max(a.x0 - b.x1, b.x0 - a.x1), Math.max(a.y0 - b.y1, b.y0 - a.y1))
// the edge facing the city, and a unit step across it away from the city
const nearEdge = f => ({ N: { axis: 'y', v: f.y1, dir: -1 }, S: { axis: 'y', v: f.y0, dir: 1 }, W: { axis: 'x', v: f.x1, dir: -1 } })[f.side]

test('the city fits inside the map with a ring on every side', () => {
  assert.ok(CITY_AT.x >= 100)
  assert.ok(CITY_AT.y >= 72)
  assert.ok(MAP.w - CITY_AT.x - 160 >= 40)
  assert.ok(MAP.h - CITY_AT.y - 160 >= 88)
})

test('every field is big enough for a 1920 x 1080 core', () => {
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

test('fieldAt agrees with the box away from the near edge', () => {
  for (const r of REGIONS) {
    const f = FIELDS[r], e = nearEdge(f)
    for (let y = f.y0 - 3; y <= f.y1 + 3; y++) for (let x = f.x0 - 3; x <= f.x1 + 3; x++) {
      const inBox = x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1
      // how far into the box from its near edge (negative: on the city's side of it)
      const into = ((e.axis === 'y' ? y : x) - e.v) * e.dir
      // only the wobble band (the 3 cells in from the near edge) may differ from the box
      if (into >= 0 && into < 3) continue
      assert.equal(fieldAt(r, x, y), inBox, `${r} ${x},${y}`)
    }
  }
})

test('the near edge wanders by 3 at most', () => {
  for (const r of REGIONS) {
    const f = FIELDS[r], e = nearEdge(f)
    const along = e.axis === 'y' ? [f.x0, f.x1] : [f.y0, f.y1]
    let max = 0, min = 99
    for (let t = along[0]; t <= along[1]; t++) {
      // how many cells in from the box's near edge are cut off along this line
      let cut = 0
      for (; cut <= 6; cut++) {
        const d = e.v + e.dir * cut
        if (e.axis === 'y' ? fieldAt(r, t, d) : fieldAt(r, d, t)) break
      }
      max = Math.max(max, cut); min = Math.min(min, cut)
    }
    assert.ok(max <= 3, `${r} cuts ${max}`)
    assert.ok(max > min, `${r} does wander`)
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
