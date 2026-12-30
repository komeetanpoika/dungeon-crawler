import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { GATES, REGION, gateCell } from '../renderer/pocket/layout.js'
import { funnelTopology, COPY, VIEW } from '../renderer/pocket/topology.js'
import { buildOutside } from '../renderer/pocket/outside.js'
import { buildInside } from '../renderer/pocket/inside.js'
import { TILE } from '../renderer/systems/entities.js'
import { deep } from '../renderer/wilds/desert.js'

const T = funnelTopology()
const out = buildOutside()
const deepBefore = deep(400, 40)
const t0 = performance.now()
const ins = buildInside(T, out.map)
const built = performance.now() - t0
after(() => console.log(`buildInside: ${built.toFixed(0)} ms`))

const walk = (m, x, y) => m[y]?.[x]?.tile === TILE.FLOOR
function reach(m, from) {
  const seen = new Set()
  if (!walk(m, from.x, from.y)) return seen
  const stack = [[from.x, from.y]]
  seen.add(`${from.x},${from.y}`)
  while (stack.length) {
    const [x, y] = stack.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`
      if (!seen.has(k) && walk(m, nx, ny)) { seen.add(k); stack.push([nx, ny]) }
    }
  }
  return seen
}

test('outside: sizes and a closed ridge with two gaps reached from the spawn', () => {
  assert.equal(out.map.length, 240)
  assert.ok(out.map.every(row => row.length === 240))
  const seen = reach(out.map, out.spawn)
  for (const g of GATES) { const c = gateCell(g); assert.ok(seen.has(`${c.X},${c.Y}`), g.id) }
  const { x0, y0, size } = REGION, last = size - 1
  let open = 0
  for (let i = 0; i < size; i++) for (const [X, Y] of [[x0 + i, y0], [x0 + i, y0 + last], [x0, y0 + i], [x0 + last, y0 + i]]) if (walk(out.map, X, Y)) open++
  assert.equal(open, 6)
})

test('inside: sizes', () => {
  assert.equal(ins.map.length, T.h)
  assert.ok(ins.map.every(row => row.length === T.w))
})

test('inside: the copy matches the outside cell for cell, in fresh objects', () => {
  for (const g of T.gates) for (let dy = -COPY; dy <= COPY; dy += 3) for (let dx = -COPY; dx <= COPY; dx += 3) {
    const a = ins.map[g.inside.y + dy][g.inside.x + dx], b = out.map[g.outside.Y + dy][g.outside.X + dx]
    assert.ok(a !== b, `${g.id} ${dx},${dy} shares the object`)
    assert.ok(a.skin === b.skin && a.overlay === b.overlay && a.tile === b.tile && a.deco === b.deco, `${g.id} ${dx},${dy}`)
  }
})

test('inside: the land outside a gate is copied as far as a wide window shows', () => {
  let n = 0
  for (const g of T.gates) for (let dy = -VIEW.h; dy <= VIEW.h; dy += 2) for (let dx = -VIEW.w; dx <= VIEW.w; dx += 2) {
    const ix = g.inside.x + dx, iy = g.inside.y + dy
    if (T.boxOf(ix, iy) !== g || !T.lookAt(ix, iy).copy || Math.max(Math.abs(dx), Math.abs(dy)) <= COPY) continue
    const a = ins.map[iy][ix], b = out.map[iy + g.offset.dy][ix + g.offset.dx]
    assert.ok(a !== b && a.skin === b.skin && a.overlay === b.overlay && a.tile === b.tile, `${g.id} ${dx},${dy}`)
    n++
  }
  assert.ok(n > 300, `${n} cells past the copies`)
})

test('inside: from each gate the oasis is reachable', () => {
  for (const g of T.gates) {
    const seen = reach(ins.map, g.inside)
    let near = false
    for (const k of seen) { const [x, y] = k.split(',').map(Number); if (Math.hypot(x - ins.oasis.x, y - ins.oasis.y) <= 8) { near = true; break } }
    assert.ok(near, g.id)
  }
})

test('inside: the square\'s rim is shut but for the patches', () => {
  const sq = T.square, last = sq.size - 1
  for (let i = 0; i < sq.size; i++) for (const [x, y] of [[sq.x0 + i, sq.y0], [sq.x0 + i, sq.y0 + last], [sq.x0, sq.y0 + i], [sq.x0 + last, sq.y0 + i]])
    if (!T.patchOf(x, y)) assert.ok(!walk(ins.map, x, y), `${x},${y}`)
})

test('inside: the deep has crests, the patches none', () => {
  let deepCrest = 0, patchCrest = 0
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) if (ins.map[y][x].losDune) (T.patchOf(x, y) ? patchCrest++ : deepCrest++)
  assert.ok(deepCrest > 200, `${deepCrest} crest cells`)
  assert.equal(patchCrest, 0)
})

test('inside: six landmarks that block and are seen from afar', () => {
  assert.equal(ins.landmarks.length, 6)
  for (const l of ins.landmarks) assert.ok(ins.map[l.y][l.x].losBeacon, `${l.x},${l.y}`)
})

test('building the inside leaves the Wilds\' deep as it was', () => {
  assert.equal(deep(400, 40), deepBefore)
})
