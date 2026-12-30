// The mirage (renderer/pocket/mirage.js): the pocket's second test map, a
// desert with an open edge. Its shape, the core where only sand is in view,
// and where a crossing of the core's edge lands on the deep and back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DESERT, OUTSIDE, DEEP, PAD, BAND, HYST, STEP as STEP_TILES, desertAt, boxFor, mirageTopology } from '../renderer/pocket/mirage.js'
import { CHUNK } from '../renderer/render/tile-layer.js'

const T = mirageTopology()
const WIDE = boxFor({ w: 1920, h: 1080 }), SMALL = boxFor({ w: 1024, h: 693 })
const mid = PAD + (DEEP - 1) / 2

test('the desert is one rounded patch about a hundred tiles across, clear of the map\'s edge', () => {
  assert.ok(desertAt(DESERT.cx, DESERT.cy))
  let n = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let y = 0; y < OUTSIDE; y++) for (let x = 0; x < OUTSIDE; x++) if (desertAt(x, y)) {
    n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  assert.ok(x1 - x0 >= 84 && x1 - x0 <= 104, `width ${x1 - x0}`)
  assert.ok(y1 - y0 >= 84 && y1 - y0 <= 104, `height ${y1 - y0}`)
  assert.ok(x0 >= 50 && y0 >= 50 && x1 < OUTSIDE - 50 && y1 < OUTSIDE - 50, 'forest all round it, wider than a window')
  // its edge is not a ruler's: the west edge's column changes from row to row
  const westEdge = y => { for (let x = 0; x < OUTSIDE; x++) if (desertAt(x, y)) return x; return -1 }
  const cols = new Set(); for (let y = DESERT.cy - 20; y <= DESERT.cy + 20; y++) cols.add(westEdge(y))
  assert.ok(cols.size >= 3, `the west edge wanders (${[...cols]})`)
  // one piece (a bay in its edge is fine): all of it is reached from the middle
  const seen = new Set([DESERT.cy * OUTSIDE + DESERT.cx]), todo = [[DESERT.cx, DESERT.cy]]
  while (todo.length) {
    const [x, y] = todo.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = (y + dy) * OUTSIDE + x + dx
      if (!seen.has(k) && desertAt(x + dx, y + dy)) { seen.add(k); todo.push([x + dx, y + dy]) }
    }
  }
  assert.equal(seen.size, n)
  assert.ok(n > 6000)
})

test('the deep is far bigger than the desert looks', () => {
  assert.ok(DEEP >= 7 * 96, `the deep is ${DEEP} across`)
  assert.equal(T.w, DEEP + 2 * PAD)
  assert.equal(T.rimDepth(PAD, PAD + 100), 0)
  assert.equal(T.rimDepth(PAD - 3, PAD + 100), -3)
  assert.equal(T.rimDepth(PAD + 40, PAD + 100), 40)
})

test('a window\'s box: what it can show round the hero, and a little more', () => {
  assert.ok(WIDE.l >= 30 + 2 && WIDE.r >= 30 + 2, 'half of 1920 px is 30 tiles')
  assert.ok(WIDE.u >= 17 + 1 && WIDE.d >= 17 + 4, 'tall things rooted below the window still show')
  assert.ok(SMALL.l < WIDE.l && SMALL.d < WIDE.d)
})

test('the core: where the box holds nothing but plain sand, with room to step back out', () => {
  for (const [name, box] of [['1920x1080', WIDE], ['1024x693', SMALL]]) {
    let n = 0
    for (let y = 0; y < OUTSIDE; y++) for (let x = 0; x < OUTSIDE; x++) {
      if (!T.core(x, y, box)) continue
      n++
      for (const [rx, ry] of [[-box.l - HYST - 1, -box.u - HYST - 1], [box.r + HYST + 1, -box.u - HYST - 1], [-box.l - HYST - 1, box.d + HYST + 1], [box.r + HYST + 1, box.d + HYST + 1]])
        assert.ok(T.plain(x + rx, y + ry), `${name}: the box's corner at ${x + rx},${y + ry} is sand`)
    }
    assert.ok(n >= 40, `${name}: the core has ${n} cells`)
    assert.ok(T.core(DESERT.cx, DESERT.cy, box), `${name}: the middle is core`)
  }
  let wide = 0, small = 0
  for (let y = 0; y < OUTSIDE; y++) for (let x = 0; x < OUTSIDE; x++) { if (T.core(x, y, WIDE)) wide++; if (T.core(x, y, SMALL)) small++ }
  assert.ok(small > wide, 'a smaller window opens the deep sooner')
})

test('plain sand is desert with desert all round it: the frayed edge is the outside\'s own', () => {
  assert.ok(T.plain(DESERT.cx, DESERT.cy))
  let edge = null
  for (let x = 0; x < OUTSIDE && !edge; x++) if (desertAt(x, DESERT.cy)) edge = x
  assert.ok(desertAt(edge, DESERT.cy) && !T.plain(edge, DESERT.cy))
  assert.ok(!T.plain(10, 10))
})

test('a window too big for the desert still gets a box with a core', () => {
  const huge = T.fit(boxFor({ w: 4200, h: 2600 }))
  assert.ok(T.core(DESERT.cx, DESERT.cy, huge))
  const same = T.fit(WIDE)
  assert.deepEqual(same, WIDE)
})

const STEP = CHUNK
const whole = (q, p) => (q.x - p.x) % STEP === 0 && (q.y - p.y) % STEP === 0
const coreEdge = (dx, dy, y0 = 0) => { let x = DESERT.cx, y = DESERT.cy + y0; while (T.core(x + dx, y + dy, WIDE)) { x += dx; y += dy } return { x, y } }

test('walking into the core lands just inside the deep\'s rim, on the side he came from, a whole number of chunks away', () => {
  const w = coreEdge(-1, 0), e = coreEdge(1, 0), n = coreEdge(0, -1), s = coreEdge(0, 1)
  const qw = T.enterAt(w, { x: w.x - 1, y: w.y }), qe = T.enterAt(e, { x: e.x + 1, y: e.y })
  const qn = T.enterAt(n, { x: n.x, y: n.y - 1 }), qs = T.enterAt(s, { x: s.x, y: s.y + 1 })
  for (const [q, p] of [[qw, w], [qe, e], [qn, n], [qs, s]]) {
    assert.ok(whole(q, p), `${q.x - p.x},${q.y - p.y} is whole chunks`)
    const d = T.rimDepth(q.x, q.y)
    assert.ok(d >= 0 && d < STEP, `${d} tiles in from the rim`)
  }
  assert.ok(qw.x < PAD + STEP && qe.x > PAD + DEEP - 1 - STEP && qn.y < PAD + STEP && qs.y > PAD + DEEP - 1 - STEP)
  assert.ok(Math.abs(qw.y - mid) < DEEP / 4 && Math.abs(qn.x - mid) < DEEP / 4, 'from the middle of a side, to the middle of a rim')
  // further south on the core's west edge is further south on the rim
  const w2 = { x: w.x, y: w.y + 3 }
  if (T.core(w2.x, w2.y, WIDE)) assert.ok(T.enterAt(w2, { x: w2.x - 1, y: w2.y }).y > qw.y)
  // standing on the very middle, the side is the one he stepped in from
  const c = { x: DESERT.cx, y: DESERT.cy }
  assert.ok(T.enterAt(c, { x: c.x + 1, y: c.y }).x > PAD + DEEP - 1 - STEP)
})

test('the chunk the landings step by is the tile cache\'s', () => {
  assert.equal(STEP_TILES, CHUNK)
})

test('walking out of the deep far from where he came in: within a chunk\'s walk past the rim he lands by the core, on that side, whole chunks away', () => {
  for (const [q0, step, side] of [[{ x: PAD, y: PAD + 500 }, [-1, 0], 'W'], [{ x: PAD + DEEP - 1, y: PAD + 90 }, [1, 0], 'E'], [{ x: PAD + 300, y: PAD }, [0, -1], 'N'], [{ x: PAD + 640, y: PAD + DEEP - 1 }, [0, 1], 'S']]) {
    let q = q0, out = null, k = 0
    for (; k <= HYST + STEP + 1 && !out; k++) { q = { x: q0.x + step[0] * k, y: q0.y + step[1] * k }; out = T.exitFar(q, WIDE) }
    assert.ok(out, `${side}: out within ${HYST + STEP + 1} steps of the rim`)
    assert.ok(k - 1 > HYST, `${side}: not before he is ${HYST + 1} past the rim (${k - 1})`)
    const p = out.p
    assert.ok(out.whole && whole(q, p), `${side}: whole chunks`)
    assert.ok(!T.core(p.x, p.y, WIDE), `${side}: not in the core`)
    assert.ok(T.clearBox(p.x, p.y, WIDE), `${side}: nothing but sand in view`)
    const dx = p.x - DESERT.cx, dy = p.y - DESERT.cy
    assert.ok(side === 'W' ? dx < 0 : side === 'E' ? dx > 0 : side === 'N' ? dy < 0 : dy > 0, `${side}: on that side of the middle (${dx},${dy})`)
  }
})

test('the way out lands on the side he walked out by, at every window size and all along each rim', () => {
  for (const [w, h, allWhole] of [[1024, 693, true], [1366, 768, true], [1920, 1080, true], [2560, 1440, false]]) {
    const box = T.fit(boxFor({ w, h }))
    let unfit = 0, n = 0
    for (const side of ['W', 'E', 'N', 'S']) for (let a = 20; a < DEEP - 20; a += 7) {
      let out = null, q = null
      for (let k = HYST + 1; k < 2 * STEP + 8 && !out; k++) {
        q = side === 'W' ? { x: PAD - k, y: PAD + a } : side === 'E' ? { x: PAD + DEEP - 1 + k, y: PAD + a } : side === 'N' ? { x: PAD + a, y: PAD - k } : { x: PAD + a, y: PAD + DEEP - 1 + k }
        out = T.exitFar(q, box)
      }
      assert.ok(out, `${w}: ${side} ${a}: out`)
      n++; if (!out.whole) unfit++
      const dx = out.p.x - DESERT.cx, dy = out.p.y - DESERT.cy
      assert.ok(side === 'W' ? dx < 0 : side === 'E' ? dx > 0 : side === 'N' ? dy < 0 : dy > 0, `${w}: ${side} ${a}: lands at ${dx},${dy} from the middle`)
      assert.ok(!T.core(out.p.x, out.p.y, box) && (!out.whole || T.clearBox(out.p.x, out.p.y, box)))
    }
    if (allWhole) assert.equal(unfit, 0, `${w}: every way out fits the tile cache`)
    else assert.ok(unfit < n / 4, `${w}: ${unfit} of ${n} do not fit`)
  }
})

test('past the rim by more than a chunk with no whole landing: he is let out all the same', () => {
  // a box so big that the ring round the core holds no such cell is hard to
  // come by; asked far past the rim, the answer is never "wait"
  const q = { x: PAD - HYST - STEP - 2, y: PAD + 333 }
  const out = T.exitFar(q, WIDE)
  assert.ok(out && !T.core(out.p.x, out.p.y, WIDE))
  assert.equal(T.exitFar({ x: PAD - HYST, y: PAD + 333 }, WIDE), null, 'and not at all before he is past the rim')
})

test('near where he came in, the way out is the way in walked backwards, three steps out of the core', () => {
  const p = coreEdge(-1, 0, 2), q = T.enterAt(p, { x: p.x - 1, y: p.y })
  const anchor = { p, q }
  // straight back: out once no core cell is within HYST of him (HYST + 1 steps, a few more where the core's edge slants)
  let k = 0, back = null
  for (; k <= HYST + 5 && !back?.out; k++) {
    back = T.exitNear({ x: q.x - k, y: q.y }, WIDE, anchor)
    assert.deepEqual(back.p, { x: p.x - k, y: p.y })
    if (k <= HYST) assert.equal(back.out, false, `${k} steps back: not yet`)
  }
  k--
  assert.ok(back.out && k >= HYST + 1 && k <= HYST + 4, `out after ${k} steps`)
  assert.ok(T.clearBox(back.p.x, back.p.y, WIDE), 'still nothing but sand in view')
  // walking on inward he is not let out, however far past the rim the tile cache's step put him
  assert.equal(T.exitNear({ x: q.x + 5, y: q.y }, WIDE, anchor).out, false)
  // far from that crossing it does not speak
  assert.equal(T.exitNear({ x: q.x + 40, y: q.y }, WIDE, anchor), null)
  // and in again from where he came out: the same offset holds
  const out = { p: back.p, q: { x: q.x - k, y: q.y } }
  assert.deepEqual(T.enterAt(p, { x: p.x - 1, y: p.y }, out), q)
})

test('an old way in is not used from the other side of the core', () => {
  const p = coreEdge(-1, 0), q = T.enterAt(p, { x: p.x - 1, y: p.y })
  const e = coreEdge(1, 0)
  const east = T.enterAt(e, { x: e.x + 1, y: e.y }, { p, q })
  assert.ok(east.x > PAD + DEEP - 1 - STEP, 'from the east he stands by the east rim')
})

test('where the deep stands on the map: the rim near the desert\'s edge, the middle in the middle', () => {
  const c = T.outsideOf(mid, mid)
  assert.ok(Math.abs(c.X - DESERT.cx) < 1 && Math.abs(c.Y - DESERT.cy) < 1)
  const w = T.outsideOf(PAD, mid)
  assert.ok(w.X < DESERT.cx - 20 && w.X > DESERT.cx - DESERT.r)
  assert.equal(T.depthOf(PAD, mid), 0)
  assert.equal(T.depthOf(mid, mid), 1)
  assert.ok(T.depthOf(PAD + BAND - 1, mid) === 0, 'the band by the rim is level sand')
})
