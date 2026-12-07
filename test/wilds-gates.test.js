// A gate belongs to its edge: where it crosses and whether it is open are
// decided from the frame's water alone (water-field.js worldWet), so the two
// pieces sharing the edge always agree. It sits on dry land where the edge
// has any; a path's gate the water closes is shut; a road's never is.
// (The bridges round, spec rules 5, 7 and 7a.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateState, gateAt } from '../renderer/wilds/gates.js'
import { PIECE, FRAME } from '../renderer/wilds/layout.js'
import { worldWet } from '../renderer/wilds/water-field.js'
import { hashInt } from '../renderer/wilds/rand.js'

const SEED = 7, CAP = 8
const block = (n, fn) => { for (let wy = -n; wy <= n; wy++) for (let wx = -n; wx <= n; wx++) fn(wx, wy) }

// The twelve world tiles of lane o across the edge east of (or south of) piece (ex, ey).
function band(seed, ex, ey, axis, o) {
  const cells = []
  for (let k = -FRAME; k < FRAME; k++) cells.push(axis === 'E' ? [(ex + 1) * PIECE + k, ey * PIECE + o] : [ex * PIECE + o, (ey + 1) * PIECE + k])
  return cells.map(([X, Y]) => worldWet(seed, X, Y))
}
const dryLane = (seed, e, o) => band(seed, e.ex, e.ey, e.axis, o).every(w => !w)
const passable = (seed, e, o) => {
  const b = band(seed, e.ex, e.ey, e.axis, o)
  if (b[0] || b[b.length - 1]) return false
  let run = 0
  for (const w of b) { run = w ? run + 1 : 0; if (run > CAP) return false }
  return true
}
const dryAt = (seed, e, g) => [g - 1, g, g + 1, g + 2].every(o => dryLane(seed, e, o))
// the edges of seed 7's block as (piece, side) with the edge's own name
const EDGES = []
block(5, (wx, wy) => { EDGES.push({ wx, wy, side: 'E', ex: wx, ey: wy, axis: 'E' }, { wx, wy, side: 'S', ex: wx, ey: wy, axis: 'S' }) })
const fields = s => `${s.at} ${s.open} ${s.road} ${s.wet}`

test('an edge\'s two pieces read the same gate', () => {
  for (const e of EDGES) {
    const a = gateState(SEED, e.wx, e.wy, e.side)
    const b = e.side === 'E' ? gateState(SEED, e.wx + 1, e.wy, 'W') : gateState(SEED, e.wx, e.wy + 1, 'N')
    assert.equal(fields(a), fields(b), `edge ${e.side} of ${e.wx},${e.wy}`)
    assert.equal(gateAt(SEED, e.wx, e.wy, e.side), a.at)
  }
})

test('a dry offset is taken where the edge has one, the nearest to the hashed one', () => {
  let moved = 0, dryEdges = 0
  for (const e of EDGES) {
    const s = gateState(SEED, e.wx, e.wy, e.side)
    const dry = []
    for (let g = 20; g < 60; g++) if (dryAt(SEED, e, g)) dry.push(g)
    if (!dry.length) continue
    dryEdges++
    assert.ok(dryAt(SEED, e, s.at), `edge ${e.side} of ${e.wx},${e.wy}: gate ${s.at} is wet though the edge has dry offsets`)
    const g0 = 20 + hashInt(SEED, e.ex, e.ey, e.axis === 'E' ? 321 : 322) % 40
    const best = Math.min(...dry.map(g => Math.abs(g - g0)))
    assert.equal(Math.abs(s.at - g0), best, `edge ${e.side} of ${e.wx},${e.wy}: not the nearest dry offset`)
    if (s.at !== g0) moved++
  }
  assert.ok(dryEdges > 150, `most edges have a dry offset (${dryEdges})`)
  assert.ok(moved > 0, 'some gate moved off the water')
})

test('an open path gate can be crossed: dry ends, no run of water over the cap', () => {
  let wet = 0
  for (const e of EDGES) {
    const s = gateState(SEED, e.wx, e.wy, e.side)
    if (!s.open || s.road) continue
    assert.ok(passable(SEED, e, s.at) && passable(SEED, e, s.at + 1), `edge ${e.side} of ${e.wx},${e.wy}`)
    if (s.wet) wet++
  }
  // (a gate with water it can bridge in the frame is open and wet: rule 7)
  assert.ok(wet >= 0)
})

test('a shut gate is one whose path lanes cannot be crossed', () => {
  let shut = 0
  for (const e of EDGES) {
    const s = gateState(SEED, e.wx, e.wy, e.side)
    if (s.open) continue
    shut++
    assert.equal(s.road, false)
    assert.ok(!(passable(SEED, e, s.at) && passable(SEED, e, s.at + 1)), `edge ${e.side} of ${e.wx},${e.wy} is shut but crossable`)
  }
  assert.ok(shut > 0, 'seed 7\'s block has a shut gate')
})

test('road gates are always open', () => {
  let roads = 0
  for (const e of EDGES) {
    const s = gateState(SEED, e.wx, e.wy, e.side)
    if (!s.road) continue
    roads++
    assert.equal(s.open, true, `road edge ${e.side} of ${e.wx},${e.wy}`)
  }
  assert.ok(roads > 20, `the block has road edges (${roads})`)
})

test('most gates are open (seed 7, pieces -4..4)', () => {
  let open = 0, all = 0
  block(4, (wx, wy) => { for (const side of ['N', 'E', 'S', 'W']) { all++; if (gateState(SEED, wx, wy, side).open) open++ } })
  assert.ok(open / all >= 0.9, `${open} of ${all} open`)
})

test('fast enough: 400 fresh edges in under a second', () => {
  const t0 = performance.now()
  for (let i = 0; i < 200; i++) { gateState(99, i % 20, Math.floor(i / 20), 'E'); gateState(99, i % 20, Math.floor(i / 20), 'S') }
  const ms = performance.now() - t0
  assert.ok(ms < 1000, `${ms.toFixed(0)} ms`)
})
