// The edge passes read a builder's origin (the common tile of its cell (0, 0)),
// so one land laid in two builders placed differently is drawn alike where
// they overlap; a builder with no origin draws exactly as it always has.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { MapBuilder, mulberry32, shoreline, WATER_SKINS } from '../renderer/terrain/lib.js'
import { hash } from '../renderer/terrain/edges.js'
import { stampMass, stampFloor, stampMountainRim, stampGroundEdge } from '../renderer/terrain/mountain.js'
import { stampSandEdge } from '../renderer/terrain/beach.js'
import { slopeShores, SLOPE_SKINS } from '../renderer/wilds/shore-art.js'

// A pure land in common tiles: grass; a mass blob ringed in mountain floor,
// with a wall one cell thick running east of it and one running north (across
// the second builder's top rim); a pond with a sand beach; a pool in peat; and
// a lake across the first builder's bottom rim.
const dist = (X, Y, cx, cy) => Math.hypot(X - cx, Y - cy)
function land(X, Y) {
  const j = (hash(X, Y, 11) % 100) / 100
  const m = dist(X, Y, 44, 52)
  if (m < 8 + 2 * j) return 'mass'
  if (Y === 52 && X > 50 && X < 64) return 'mass'
  if (X === 36 && Y > 28 && Y < 46) return 'mass'
  if (m < 12 + 2 * j || (Y >= 50 && Y <= 54 && X > 50 && X < 66) || (X >= 34 && X <= 38 && Y > 26 && Y < 48)) return 'floor'
  if (dist(X, Y, 74, 62) < 5.5 || dist(X, Y, 60, 80) < 6 || dist(X, Y, 26, 70) < 2.5) return 'water'
  if (dist(X, Y, 80, 64) < 6 + j) return 'sand'
  if (dist(X, Y, 26, 70) < 7 + j) return 'peat'
  return 'grass'
}

// Lay the land and run the edge passes in deep-parts.js's order.
function build(land, { w, h, origin = null, rng }) {
  const b = new MapBuilder('t', 't', 't', w, h)
  if (origin) b.origin = origin
  const ox = origin?.x ?? 0, oy = origin?.y ?? 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = ox + x, Y = oy + y, k = land(X, Y)
    if (k === 'water') b.g(x, y, WATER_SKINS[(X + Y) & 1])
    else if (k === 'sand') b.g(x, y, 'ow_sand_0')
    else if (k === 'peat') b.g(x, y, `ow_dirt_${hash(X, Y, 31) % 4}`)
    else b.g(x, y, 'ow_grass_0')
    if (k === 'floor') stampFloor(b, x, y)
    if (k === 'mass') stampMass(b, null, x, y)
  }
  stampMountainRim(b, rng)
  stampGroundEdge(b)
  stampSandEdge(b)
  shoreline(b)
  slopeShores(b, { X0: ox, Y0: oy })
  return b
}
const name = (b, i) => (i < 0 ? null : b.palette[i])

test('two builds of one land agree', () => {
  // a builder with an origin draws nothing from its generator
  const never = () => { throw new Error('the rim pass drew from its generator') }
  const oA = { x: 0, y: 0 }
  const A = build(land, { w: 96, h: 80, origin: oA, rng: never })
  // the land asks every pass for its art: lattice and ridge, the floor's and the sand's frayed edges, all three rims, a slant
  const used = new Set([...A.ground.flat(), ...A.prop.flat()].map(i => name(A, i)))
  for (const p of ['ow_mtn_lat_', 'ow_mtn_ridge_d', 'ow_mtn_edge_', 'ow_sand_edge_', 'ow_pond_', 'ow_shore_', 'ow_mud_'])
    assert.ok([...used].some(s => s?.startsWith(p)), p)
  assert.ok(SLOPE_SKINS.some(s => used.has(s)), 'a slant')
  const RIM = 4
  const inner = (b, o, X, Y) => X - o.x >= RIM && Y - o.y >= RIM && X - o.x < b.w - RIM && Y - o.y < b.h - RIM
  // (16, 32) puts 32 rows between the two, out of the lattice's 3-row phase;
  // (13, 7) is out of its 4-column phase too; (9, 4) is odd in x + y, the
  // ridge zigzag's parity; (-5, -9) lies before the first
  for (const oB of [{ x: 16, y: 32 }, { x: 13, y: 7 }, { x: 9, y: 4 }, { x: -5, y: -9 }]) {
    const B = build(land, { w: 96, h: 80, origin: oB, rng: never })
    const off = []
    let n = 0
    for (let Y = Math.max(oA.y, oB.y); Y < Math.min(oA.y + A.h, oB.y + B.h); Y++) for (let X = Math.max(oA.x, oB.x); X < Math.min(oA.x + A.w, oB.x + B.w); X++) {
      if (!inner(A, oA, X, Y) || !inner(B, oB, X, Y)) continue
      n++
      const ax = X - oA.x, ay = Y - oA.y, bx = X - oB.x, by = Y - oB.y
      const ga = name(A, A.ground[ay][ax]), gb = name(B, B.ground[by][bx])
      const pa = name(A, A.prop[ay][ax]), pb = name(B, B.prop[by][bx])
      if (ga !== gb || pa !== pb || A.walkG[ay][ax] !== B.walkG[by][bx]) off.push(`(${X}, ${Y}): ground ${ga} / ${gb}, prop ${pa} / ${pb}`)
    }
    assert.ok(n > 2000)
    assert.ok(off.length === 0, `B at (${oB.x}, ${oB.y}): ${off.length} of ${n} common tiles differ, first: ${off.slice(0, 4).join('; ')}`)
  }
})

test('a builder with no origin draws as before', () => {
  const b = build(land, { w: 96, h: 80, rng: mulberry32(7) })
  const skins = { g: b.ground.map(r => r.map(i => name(b, i))), p: b.prop.map(r => r.map(i => name(b, i))), k: b.walkG.map(r => r.map(Number).join('')) }
  // (computed from the library before origins existed)
  const got = createHash('sha1').update(JSON.stringify(skins)).digest('hex')
  assert.ok(got === 'e0c8d40a0b9f1705137819cc96c817d70e0bed8f', got)
})
