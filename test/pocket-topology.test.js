import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REGION, GATES, gateCell, inRegion } from '../renderer/pocket/layout.js'
import { funnelTopology, COPY, VIEW } from '../renderer/pocket/topology.js'

const T = funnelTopology()
const c = REGION.x0 + REGION.size / 2, sq = T.square

test('map size and square', () => {
  assert.equal(T.w, 320 + 2 * (VIEW.w + 2))
  assert.equal(T.h, T.w)
  assert.equal(sq.size, 320)
})

test('the centre stands for the region centre', () => {
  const o = T.outsideOf(sq.x0 + 160, sq.y0 + 160)
  assert.ok(Math.abs(o.X - c) <= 0.6 && Math.abs(o.Y - (REGION.y0 + 40)) <= 0.6)
})

test('honest rims: each rim of the square stands for the same edge of the region', () => {
  // east rim, a third of the way down (no gate there)
  const o = T.outsideOf(sq.x0 + 319, sq.y0 + 106)
  assert.ok(Math.abs(o.X - (REGION.x0 + 79.5)) <= 1)
  assert.ok(Math.abs(o.Y - (REGION.y0 + 26.6)) <= 1.5)
  const n = T.outsideOf(sq.x0 + 200, sq.y0)          // north rim
  assert.ok(Math.abs(n.Y - (REGION.y0 + 0.5)) <= 1)
})

test('gates sit on the inside rim at their place along the side', () => {
  const w = T.gates.find(g => g.id === 'west'), s = T.gates.find(g => g.id === 'south')
  assert.deepEqual(w.inside, { x: sq.x0, y: sq.y0 + Math.floor((GATES[0].at + 0.5) / 80 * 320) })
  assert.deepEqual(s.inside, { x: sq.x0 + Math.floor((GATES[1].at + 0.5) / 80 * 320), y: sq.y0 + 319 })
  assert.deepEqual(w.outside, gateCell(GATES[0]))
  assert.deepEqual(w.offset, { dx: w.outside.X - w.inside.x, dy: w.outside.Y - w.inside.y })
})

test('inside a patch the copy is 1:1, both ways', () => {
  for (const g of T.gates) for (const [dx, dy] of [[0, 0], [5, -7], [-COPY, COPY], [COPY, 0]]) {
    const o = T.outsideOf(g.inside.x + dx, g.inside.y + dy)
    assert.equal(o.X, g.outside.X + dx); assert.equal(o.Y, g.outside.Y + dy)
    const l = T.lookAt(g.inside.x + dx, g.inside.y + dy)
    assert.ok(l.copy && l.X === g.outside.X + dx && l.Y === g.outside.Y + dy)
  }
})

test('continuous: neighbours stand at most 1.5 tiles apart outside (4 in a patch band)', () => {
  for (let iy = sq.y0; iy < sq.y0 + 320; iy += 3) for (let ix = sq.x0; ix < sq.x0 + 319; ix++) {
    const a = T.outsideOf(ix, iy), b = T.outsideOf(ix + 1, iy)
    const band = [T.patchOf(ix, iy), T.patchOf(ix + 1, iy)].some(p => p && p.d > COPY)
    assert.ok(Math.hypot(a.X - b.X, a.Y - b.Y) <= (band ? 4 : 1.5), `${ix},${iy}`)
  }
})

test('monotonic along a line from the centre, away from the patches', () => {
  let last = -1
  for (let i = 0; i < 160; i++) {
    const o = T.outsideOf(sq.x0 + 160 + i, sq.y0 + 60)
    const r = Math.max(Math.abs(o.X - c), Math.abs(o.Y - (REGION.y0 + 40)))
    assert.ok(r >= last - 1e-9)
    last = r
  }
})

test('the funnel: about 1 tile per step at the rim, about 0.1 at the centre', () => {
  const at = (ix, iy) => T.outsideOf(ix, iy).X
  assert.ok(Math.abs((at(sq.x0 + 318, sq.y0 + 60) - at(sq.x0 + 317, sq.y0 + 60)) - 1) < 0.1)
  assert.ok(Math.abs((at(sq.x0 + 162, sq.y0 + 160) - at(sq.x0 + 161, sq.y0 + 160)) - 0.1) < 0.05)
})

// the readout's dot must never run backwards: gate-local walks
const INTO = { W: [1, 0], E: [-1, 0], N: [0, 1], S: [0, -1] }
test('walking in along a gate\'s line, the outside position always advances, by no more a step than the step before', () => {
  for (const g of T.gates) {
    const [px, py] = INTO[g.side]
    let last = null, lastGain = Infinity
    for (let s = 0; s < 156; s++) {
      const o = T.outsideOf(g.inside.x + px * s, g.inside.y + py * s)
      const into = (o.X - g.outside.X) * px + (o.Y - g.outside.Y) * py
      if (last !== null) {
        const gain = into - last
        assert.ok(gain > 0, `${g.id} step ${s}: went back ${gain.toFixed(3)}`)
        assert.ok(gain <= lastGain + 0.02, `${g.id} step ${s}: sped up ${lastGain.toFixed(3)} -> ${gain.toFixed(3)}`)
        lastGain = gain
      }
      last = into
    }
  }
})

test('walking away from a gate\'s line, at any depth, the outside position does not go back for 80 steps', () => {
  for (const g of T.gates) {
    const [px, py] = INTO[g.side], ax = Math.abs(py), ay = Math.abs(px)
    for (const depth of [3, 12, 26, 34, 50, 80]) for (const dir of [1, -1]) {
      let last = -Infinity
      for (let a = 0; a <= 80; a++) {
        const o = T.outsideOf(g.inside.x + px * depth + ax * a * dir, g.inside.y + py * depth + ay * a * dir)
        const along = ((o.X - g.outside.X) * ax + (o.Y - g.outside.Y) * ay) * dir
        assert.ok(along >= last - 1e-9, `${g.id} depth ${depth} dir ${dir} at ${a}: ${last.toFixed(2)} -> ${along.toFixed(2)}`)
        last = along
      }
    }
  }
})

test('past a patch the funnel takes over without a jump: the copy\'s last row and the next stand a step apart', () => {
  for (const g of T.gates) {
    const [px, py] = INTO[g.side], ax = Math.abs(py), ay = Math.abs(px)
    for (const a of [-COPY, -9, 0, 9, COPY]) {
      const at = s => T.outsideOf(g.inside.x + px * s + ax * a, g.inside.y + py * s + ay * a)
      const p = at(COPY), q = at(COPY + 1)
      assert.ok(Math.hypot(p.X - q.X, p.Y - q.Y) <= 1.05, `${g.id} at ${a}: ${Math.hypot(p.X - q.X, p.Y - q.Y).toFixed(2)}`)
    }
  }
})

test('depth: 0 in a patch and its band, 1 near the centre, always in [0, 1]', () => {
  for (const g of T.gates) assert.equal(T.depthOf(g.inside.x, g.inside.y), 0)
  assert.equal(T.depthOf(sq.x0 + 160, sq.y0 + 160), 1)
  for (let i = 0; i < 2000; i++) {
    const d = T.depthOf((i * 7919) % T.w, (i * 104729) % T.h)
    assert.ok(d >= 0 && d <= 1)
  }
})

test('exits: only in a patch, on cells that stand outside the region', () => {
  const w = T.gates.find(g => g.id === 'west')
  const e = T.exitAt(w.inside.x - 1, w.inside.y)
  assert.ok(e && e.gate === 'west' && e.X === w.outside.X - 1 && e.Y === w.outside.Y)
  assert.equal(T.exitAt(w.inside.x, w.inside.y), null)              // the gap itself is in the region
  assert.equal(T.exitAt(sq.x0 + 160, sq.y0 + 160), null)
  assert.ok(inRegion(w.outside.X, w.outside.Y))
})

test('the funnel has no seams', () => {
  for (let i = 0; i < 500; i++) {
    const x = (i * 31) % T.w, y = (i * 17) % T.h
    assert.equal(T.seam(x, y, x + 1, y), null)
  }
})

test('a gate\'s copy agrees with the square: region tiles inside it, outside tiles beyond it', () => {
  const inSq = (x, y) => x >= sq.x0 && y >= sq.y0 && x < sq.x0 + sq.size && y < sq.y0 + sq.size
  for (const g of T.gates) for (let dy = -COPY; dy <= COPY; dy++) for (let dx = -COPY; dx <= COPY; dx++) {
    const x = g.inside.x + dx, y = g.inside.y + dy
    const o = T.outsideOf(x, y)
    assert.equal(inRegion(o.X, o.Y), inSq(x, y), `${g.id} ${dx},${dy}`)
  }
})

test('the copies of two gates share no outside cell', () => {
  const seen = new Map()
  for (const g of T.gates) for (let dy = -COPY; dy <= COPY; dy++) for (let dx = -COPY; dx <= COPY; dx++) {
    const k = `${g.outside.X + dx},${g.outside.Y + dy}`
    assert.ok(!seen.has(k) || seen.get(k) === g.id, `${k} is in both copies`)
    seen.set(k, g.id)
  }
})

// A gate's box: how far the two maps are kept alike round it, for a window
// wider than a copy. Out of the region it is the outside's land, copied;
// under the copy it is the inside's, which the outside is made a picture of.
test('a gate\'s box holds its copy, the land outside it as far as a wide window shows, and as much under it', () => {
  for (const g of T.gates) {
    const [px, py] = INTO[g.side], ax = Math.abs(py), ay = Math.abs(px)
    const at = (s, a) => [g.inside.x + px * s + ax * a, g.inside.y + py * s + ay * a]
    for (let dy = -COPY; dy <= COPY; dy += 4) for (let dx = -COPY; dx <= COPY; dx += 4)
      assert.ok(T.boxOf(g.inside.x + dx, g.inside.y + dy) === g, `${g.id}: its copy at ${dx},${dy}`)
    const far = g.side === 'W' || g.side === 'E' ? VIEW.w : VIEW.h      // how far the box reaches along the way in
    const [ox, oy] = at(-(far - 1), 3)
    assert.ok(T.boxOf(ox, oy) === g, `${g.id}: the land outside`)
    const l = T.lookAt(ox, oy)
    assert.ok(l.copy && l.X === ox + g.offset.dx && l.Y === oy + g.offset.dy, `${g.id}: copied 1:1`)
    assert.ok(!inRegion(l.X, l.Y))
    const [ix, iy] = at(far - 1, 3)                                     // (past the copy on either side: 25 at the least)
    assert.ok(T.boxOf(ix, iy) === g, `${g.id}: under the copy`)
    assert.equal(T.lookAt(ix, iy).copy, false)
    assert.ok(T.boxOfOutside(ix + g.offset.dx, iy + g.offset.dy) === g)
    assert.equal(T.boxOf(...at(far + 30, 0)), null)
  }
  assert.equal(T.boxOf(sq.x0 + 160, sq.y0 + 160), null)
})

test('no outside cell is in two boxes, and a box cell under the copy stands in the region', () => {
  const seen = new Set()
  for (let iy = 0; iy < T.h; iy++) for (let ix = 0; ix < T.w; ix++) {
    const g = T.boxOf(ix, iy)
    if (!g) continue
    const X = ix + g.offset.dx, Y = iy + g.offset.dy, k = Y * 1000 + X
    assert.ok(!seen.has(k), `outside ${X},${Y} twice`)
    seen.add(k)
    assert.ok(T.boxOfOutside(X, Y) === g, `${X},${Y}`)
    if (!T.lookAt(ix, iy).copy) assert.ok(inRegion(X, Y), `${ix},${iy} is not a copy, yet stands for land outside the region`)
  }
  assert.ok(seen.size > 2 * (2 * COPY + 1) ** 2)
})

test('what a 1920 by 1080 window shows from a gate (30 tiles across, 17 down) is all that gate\'s own', () => {
  for (const g of T.gates) for (let dy = -17; dy <= 17; dy++) for (let dx = -30; dx <= 30; dx++) {
    const X = g.outside.X + dx, Y = g.outside.Y + dy
    for (const other of T.gates) if (other !== g)
      assert.ok(Math.max(Math.abs(X - other.outside.X), Math.abs(Y - other.outside.Y)) > COPY, `${g.id}'s window holds ${other.id}'s copy at ${X},${Y}`)
    const o = T.boxOfOutside(X, Y)
    assert.ok(o === g || o === null, `${X},${Y} is ${o?.id}'s`)
  }
})
