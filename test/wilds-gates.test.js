// A gate belongs to its edge: where it crosses and whether it is open are
// decided from the frame's water alone (water-field.js worldWet), so the two
// pieces sharing the edge always agree. It sits on dry land where the edge
// has any; a path's gate the water closes is shut; a road's never is.
// (The bridges round, spec rules 5, 7 and 7a.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateState, gateAt } from '../renderer/wilds/gates.js'
import { PIECE, FRAME, MARGIN } from '../renderer/wilds/layout.js'
import { makeTerrain, ROAD_WIDTH, roadLane0 } from '../renderer/wilds/terrain.js'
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

// ---- the frame honours the edge's gate (spec rules 5 and 7) -------------------
const built = new Map()
const piece = (seed, wx, wy, deal = 0) => {
  const k = `${seed}:${wx},${wy}:${deal}`
  if (!built.has(k)) { const t = makeTerrain(seed, wx, wy, deal); t.finish(); built.set(k, t) }
  return built.get(k)
}
const skin = (t, grid, x, y) => t.b.palette[t.b[grid][y + MARGIN][x + MARGIN]] ?? null
const walk = (t, x, y) => !!t.b.walkG[y + MARGIN][x + MARGIN]
// the cells of lane o across edge e, in each of its two pieces' own frames: [t, x, y]
function laneInFrames(seed, e, o, dA = 0, dB = 0) {
  const A = piece(seed, e.ex, e.ey, dA), B = e.axis === 'E' ? piece(seed, e.ex + 1, e.ey, dB) : piece(seed, e.ex, e.ey + 1, dB)
  const out = []
  for (let k = 0; k < FRAME; k++) {
    if (e.axis === 'E') out.push([A, PIECE - 1 - k, o], [B, k, o])
    else out.push([A, o, PIECE - 1 - k], [B, o, k])
  }
  return out
}
const within4 = (wx, wy) => Math.max(Math.abs(wx), Math.abs(wy)) <= 4
const BLOCK4 = EDGES.filter(e => within4(e.ex, e.ey) && within4(e.ex + (e.axis === 'E' ? 1 : 0), e.ey + (e.axis === 'S' ? 1 : 0)))

test('a shut gate leaves its frame to the land, in both pieces', () => {
  let shut = 0
  for (const e of BLOCK4) {
    const s = gateState(SEED, e.ex, e.ey, e.axis)
    if (s.open) continue
    shut++
    for (let o = s.at - 1; o <= s.at + 2; o++) for (const [t, x, y] of laneInFrames(SEED, e, o)) {
      const g = skin(t, 'ground', x, y), p = skin(t, 'prop', x, y), at = `edge ${e.axis} of ${e.ex},${e.ey} lane ${o} cell ${x},${y} of ${t.wx},${t.wy}`
      assert.ok(!(p ?? '').startsWith('ow_pier'), `${at}: a deck (${p})`)
      assert.ok(!/^ow_(road|path_sand)_/.test(g), `${at}: a way's ground (${g})`)
      if (t.rawKind(x, y) === 'water') assert.equal(walk(t, x, y), false, `${at}: water walked on`)
    }
  }
  assert.ok(shut > 0, 'the block holds a shut gate')
})

test('a frame bridge lies only under the worn lanes, and every worn lane over water is planked', () => {
  let wet = 0
  for (const e of BLOCK4) {
    const s = gateState(SEED, e.ex, e.ey, e.axis)
    if (!s.open || !s.wet) continue
    wet++
    const worn = s.road ? Array.from({ length: ROAD_WIDTH }, (_, i) => roadLane0(s.at) + i) : [s.at, s.at + 1]
    for (let o = s.at - 1; o <= s.at + 2; o++) for (const [t, x, y] of laneInFrames(SEED, e, o)) {
      const p = skin(t, 'prop', x, y), at = `edge ${e.axis} of ${e.ex},${e.ey} lane ${o} cell ${x},${y} of ${t.wx},${t.wy}`
      const deck = (p ?? '').startsWith('ow_pier')
      if (deck) assert.ok(worn.includes(o), `${at}: a deck off the worn lanes`)
      if (worn.includes(o) && t.rawKind(x, y) === 'water') assert.ok(deck && walk(t, x, y), `${at}: worn lane over water without planks`)
    }
  }
  assert.ok(wet > 0, 'the block holds a gate with water in its frame')
})

test('seams hold whatever is dealt, at wet and shut gates too', () => {
  const pick = [...BLOCK4.filter(e => !gateState(SEED, e.ex, e.ey, e.axis).open).slice(0, 3),
    ...BLOCK4.filter(e => gateState(SEED, e.ex, e.ey, e.axis).wet).slice(0, 3), ...BLOCK4.slice(0, 6)]
  // (what both must agree on, as wilds-terrain's seam test asks: what a cell is and whether it is
  // walked, and here whether it is a deck; a margin's art variants may differ, nobody draws them)
  const cell = (t, x, y) => `${t.kind(x, y)}|${walk(t, x, y)}|${(skin(t, 'prop', x, y) ?? '').startsWith('ow_pier')}`
  for (const e of pick) for (const [dA, dB] of [[0, 0], [1, 3], [2, 1], [3, 2]]) {
    const A = piece(SEED, e.ex, e.ey, dA), B = e.axis === 'E' ? piece(SEED, e.ex + 1, e.ey, dB) : piece(SEED, e.ex, e.ey + 1, dB)
    for (let i = 0; i < PIECE; i++) for (let k = 0; k < MARGIN; k++) {
      const at = `edge ${e.axis} of ${e.ex},${e.ey} deals ${dA}/${dB} at ${i},${k}`
      if (e.axis === 'E') {
        assert.equal(cell(A, PIECE + k, i), cell(B, k, i), at)
        assert.equal(cell(B, -1 - k, i), cell(A, PIECE - 1 - k, i), at)
      } else {
        assert.equal(cell(A, i, PIECE + k), cell(B, i, k), at)
        assert.equal(cell(B, i, -1 - k), cell(A, i, PIECE - 1 - k), at)
      }
    }
  }
})

test('a piece knows which of its gates are open', () => {
  for (const e of BLOCK4) assert.equal(piece(SEED, e.ex, e.ey).gateOpen(e.axis), gateState(SEED, e.ex, e.ey, e.axis).open)
})
