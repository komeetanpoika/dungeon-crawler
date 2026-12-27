// The endless plain (renderer/endless/plains.js) and a land of open ground
// (land.js): nothing holds the hero to a trail there, so what is kept of where
// he went, and what leads him home, is the track he trod.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeLand, step, startOf, doorOf, leadsTo, stockDue, keyOf } from '../renderer/endless/land.js'
import { plains } from '../renderer/endless/plains.js'
import { mulberry32 } from '../renderer/wilds/rand.js'
import { TILE } from '../renderer/systems/entities.js'
import { isOpen } from './helpers/woodcutter.js'

const N = 160, SEEN = 24
const keyAt = (l, x, y) => keyOf(l.ox + x, l.oy + y)
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
// A door as crossing.js makes one: a wall of trees, one gap through it, and the
// world outside to the east of it, stepped onto by the gap.
const wall = []
for (let dy = -6; dy <= 6; dy++) for (let dx = -4; dx <= 5; dx++) {
  const out = dx > 0, gap = Math.abs(dy) <= 1
  wall.push({ dx, dy, skin: null, overlay: out || gap ? null : 'ow_tree_small', walk: out || gap, ...(out && { out: true }) })
}
const FORM = { cells: wall, box: { x0: -4, y0: -6, x1: 5, y1: 6 }, approach: { dx: -5, dy: 0, steps: 6 }, home: { X: 1000, Y: 2000 } }
const ground = { ...plains, door: FORM }
const land = (seed = 1) => makeLand(ground, seed, { door: { X: 0, Y: 0, form: FORM }, start: { X: 0, Y: 0 } })

// How far a track is to walk: slantwise where it turns, as he goes on open ground.
function far(path) {
  let n = 0
  for (let i = 1; i < path.length; i++) {
    const [a, b, c] = [path[i - 1], path[i], path[i + 1]]
    if (c && a.x !== c.x && a.y !== c.y) { n += Math.SQRT2; i++ } else n++
  }
  return n
}

// Somebody who walks the plain as the hero does, eight ways, round what stands in the way.
const EIGHT = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
function rambler(l, { onMark = null } = {}) {
  const at = startOf(l)
  const look = () => Array.from({ length: 2 * SEEN + 1 }, (_, j) => Array.from({ length: 2 * SEEN + 1 }, (_, i) => { const x = at.x + i - SEEN, y = at.y + j - SEEN, c = l.map[y][x]; return `${c.tile}|${c.skin}|${c.overlay ?? ''}|${l.track.get(keyAt(l, x, y))?.to}` }))
  const been = new Map()   // world cell -> how often he has stood on it
  const me = {
    at, steps: 0, marks: 0,
    out: () => !!l.map[at.y][at.x].wayOut,
    go(k) {
      // (where he has been least, and then as little aside as may be: so he finds his way out of any copse)
      const ways = [0, 1, -1, 2, -2, 3, -3, 4].map(turn => EIGHT[(k + turn + 16) % 8]).map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy }))
        .filter(({ x, y }) => isOpen(l.map, x, y) && isOpen(l.map, x, at.y) && isOpen(l.map, at.x, y))
        .map(c => ({ ...c, times: been.get(keyAt(l, c.x, c.y)) ?? 0 }))
      if (!ways.length) return false
      const { x, y, times } = ways.reduce((a, b) => b.times < a.times ? b : a)
      been.set(keyAt(l, x, y), times + 1)
      at.x = x; at.y = y; me.steps++
      const view = onMark && look(), moved = step(l, x, y)
      if (moved) { me.marks++; at.x += moved.dx; at.y += moved.dy; onMark?.(view, look()) }
      return true
    },
    // his track home: over trodden ground and the door's own floor, nothing else
    home() {
      const on = (x, y) => isOpen(l.map, x, y) && (l.track.has(keyAt(l, x, y)) || l.laid.get(keyAt(l, x, y))?.walk)
      const came = new Map([[keyAt(l, at.x, at.y), null]]), queue = [{ ...at }]
      for (const c of queue) {
        if (l.map[c.y][c.x].wayOut) { const path = []; for (let p = c; p; p = came.get(keyAt(l, p.x, p.y))) path.push(p); return path.reverse() }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c.x + dx, y = c.y + dy, key = keyAt(l, x, y); if (on(x, y) && !came.has(key)) { came.set(key, c); queue.push({ x, y }) } }
      }
      return null
    },
    follow() {
      for (let n = 0; n < 600; n++) {
        const path = me.home()
        assert.ok(path, `the track is lost after ${me.steps} steps`)
        if (path.length === 1) return n
        at.x = path[1].x; at.y = path[1].y
        const moved = step(l, at.x, at.y)
        if (moved) { at.x += moved.dx; at.y += moved.dy }
      }
      assert.fail('the track does not end')
    },
  }
  step(l, at.x, at.y)
  return me
}
const WEST = 4

test('it is open: whatever stands on it, one walks round, and everywhere is one', () => {
  for (const seed of [1, 9, 77]) for (const [X0, Y0] of [[0, 0], [-4000, 900]]) {
    const map = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => plains.grow(seed, X0 + x, Y0 + y)))
    let open = 0, from = null
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (isOpen(map, x, y)) { open++; if (!from && x > 70 && y > 70) from = { x, y } }
    assert.ok(open > 0.9 * N * N, `${Math.round(100 * open / N / N)}% of it is open`)
    assert.ok(open < 0.995 * N * N, 'nothing grows on it at all')
    const seen = new Set([from.y * N + from.x]), stack = [from]
    while (stack.length) { const { x, y } = stack.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = (y + dy) * N + x + dx; if (isOpen(map, x + dx, y + dy) && !seen.has(i)) { seen.add(i); stack.push({ x: x + dx, y: y + dy }) } } }
    assert.ok(seen.size > 0.99 * open, `${open - seen.size} cells of it are shut off`)
    for (const row of map) for (const c of row) if (c.tile === TILE.WALL) assert.ok(c.overlay)
  }
})

test('it goes on for ever to every side, and his track is four or five phone screens long', () => {
  for (let k = 0; k < 8; k++) {
    const l = land(k + 3), me = rambler(l)
    // (out by the open side of the wall, then away)
    for (let n = 0; n < 12; n++) me.go(WEST)
    let worst = 0
    for (let n = 0; n < 900; n++) {
      assert.ok(me.go(k), 'he is stuck')
      if (me.out()) break   // (east past the wall lies the world outside)
      const home = me.home()
      assert.ok(home, `heading ${k}: no track home after ${me.steps} steps`)
      if (n > 200) worst = Math.max(worst, far(home))
    }
    if (me.out()) continue
    assert.ok(me.marks > 20 && worst > 80, `heading ${k}`)
    // (a door opens to the west: whoever comes back to it from the east goes round it)
    assert.ok(worst <= (EIGHT[k][0] > 0 ? 175 : 150), `heading ${k}: ${worst.toFixed(0)} paces home`)
    const turned = me.home().length - 1, walked = me.follow()
    // (or less: he may come by another gap on the way)
    assert.ok(walked <= turned, `heading ${k}: the track is ${walked} cells long, and was ${turned} when he turned`)
    assert.ok(me.out())
  }
})

test('however he rambles there is a track home, and it ends at the way out', () => {
  const lengths = []
  for (let seed = 1; seed <= 24; seed++) {
    const l = land(seed * 17), me = rambler(l), rng = mulberry32(seed)
    let k = WEST
    for (let n = 0; n < 14; n++) me.go(WEST)
    for (let n = 0; n < 700; n++) {
      if (rng() < [0.03, 0.1, 0.25][seed % 3]) k = Math.floor(rng() * 8)
      me.go(k)
      if (me.out()) break
      const home = me.home()
      assert.ok(home, `seed ${seed}: no track home after ${me.steps} steps`)
      lengths.push(far(home))
    }
    if (!me.out()) { me.follow(); assert.ok(me.out()) }
  }
  lengths.sort((a, b) => a - b)
  assert.ok(lengths.length > 8000, 'they all walked out by chance')
  assert.ok(lengths[lengths.length >> 1] <= 120, `half of the tracks are over ${lengths[lengths.length >> 1].toFixed(0)} paces`)
  assert.ok(lengths[Math.floor(lengths.length * 0.95)] <= 160, `one track in twenty is over ${lengths[Math.floor(lengths.length * 0.95)].toFixed(0)} paces`)
})

// (but for the cell he has just stepped onto)
test('what he can see of it never changes: not the ground, not a tree, not his own track', () => {
  let marks = 0
  for (let seed = 1; seed <= 6; seed++) {
    const rng = mulberry32(seed)
    const me = rambler(land(seed * 5), { onMark(before, after) { marks++; for (let j = 0; j < before.length; j++) for (let i = 0; i < before.length; i++) if (before[j][i] !== after[j][i] && Math.max(Math.abs(i - SEEN), Math.abs(j - SEEN)) > 1) assert.fail(`the cell ${i - SEEN},${j - SEEN} from him: ${before[j][i]} to ${after[j][i]}`) } })
    let k = WEST
    for (let n = 0; n < 14; n++) me.go(WEST)
    for (let n = 0; n < 700 && !me.out(); n++) { if (rng() < 0.06) k = Math.floor(rng() * 8); me.go(k) }
  }
  assert.ok(marks > 40, `only ${marks} marks`)
})

test('his track joins the cells he went between, and one that was laid for him joins on to it', () => {
  // out to the west, then a turn south-west, slantwise
  const l = land(6), me = rambler(l), to = (x, y) => l.track.get(keyAt(l, x, y))?.to
  for (let n = 0; n < 10; n++) me.go(WEST)
  const { x, y } = me.at
  assert.deepEqual([to(x + 1, y), to(x, y)], [2 | 8, 2], 'east and west, and the last cell east only')
  me.go(3)
  assert.deepEqual([to(x, y), to(x - 1, y), to(x - 1, y + 1)], [2 | 8, 2 | 4, 1], 'round the corner')
  // (back over it slantwise he treads the same corner)
  me.at.x = x; me.at.y = y; step(l, x, y)
  assert.equal(to(x, y + 1), undefined)
  // every cell of the way home joins the next one, however often it was laid anew
  for (let n = 0; n < 500; n++) me.go(WEST)
  const path = me.home()
  assert.ok(l.folds > 5)
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], side = [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([dx, dy]) => dx === b.x - a.x && dy === b.y - a.y)
    if (!l.track.has(keyAt(l, a.x, a.y)) || !l.track.has(keyAt(l, b.x, b.y))) continue
    assert.ok(to(a.x, a.y) & 1 << side && to(b.x, b.y) & 1 << (side + 2) % 4, `a break ${i} cells from him`)
  }
})

test('leaping over trees he leaves no track among them, and is not lost for it: once they are out of sight the way is trodden', () => {
  const l = land(6), me = rambler(l)
  for (let n = 0; n < 12; n++) me.go(WEST)
  // a hedge before him, three trees thick and as long as he can see; he goes over it in one leap
  const { x, y } = me.at, hedge = [-1, -2, -3], X = l.ox + x, Y = l.oy + y
  for (let dy = -40; dy <= 40; dy++) for (const dx of hedge) { Object.assign(l.map[y + dy][x + dx], { tile: TILE.WALL, overlay: 'ow_tree_small' }); l.laid.set(keyOf(X + dx, Y + dy), { X: X + dx, Y: Y + dy, skin: null, overlay: 'ow_tree_small', walk: false }) }
  me.at.x = x - 4
  step(l, me.at.x, y)
  for (const dx of hedge) assert.ok(!l.track.has(keyOf(X + dx, Y)), 'a track through a tree')
  assert.equal(me.home(), null)
  for (let n = 0; n < 60; n++) me.go(WEST)
  assert.ok(l.folds === 0 && me.home(), 'the way home is still broken')
  for (const dx of hedge) assert.ok(l.track.get(keyOf(X + dx, Y)).to & 10, 'it is not one track')
})

test('it keeps no more of a long walk than of a short one', () => {
  const l = land(2), me = rambler(l)
  for (let n = 0; n < 400; n++) me.go(WEST)
  const early = l.track.size + l.laid.size
  for (let n = 0; n < 3000; n++) me.go(WEST)
  assert.ok(l.track.size + l.laid.size <= early * 1.5, `${early} cells after 400 steps, ${l.track.size + l.laid.size} after 3400`)
})

test('its beasts and chests come up out of sight, on open ground, never outside the plain', () => {
  const l = land(8), me = rambler(l)
  let things = 0, first = true
  const people = () => {
    for (const s of stockDue(l)) {
      things++
      assert.ok(isOpen(l.map, s.x, s.y), `a ${s.kind} in a tree`)
      assert.ok(!l.map[s.y][s.x].wayOut, `a ${s.kind} in the world outside`)
      if (!first) assert.ok(cheb(s, me.at) > SEEN - 1, `a ${s.kind} came up ${cheb(s, me.at)} cells from him`)
    }
    first = false
  }
  people()
  for (let n = 0, marks = 0; n < 900; n++) { me.go(WEST); if (me.marks !== marks) { marks = me.marks; people() } }
  assert.ok(things > 20, `${things} things in 900 steps`)
})

test('the door he comes to is where it says: any ground outside it leads to its own place in the world', () => {
  const l = land(4), me = rambler(l)
  for (let n = 0; n < 500; n++) me.go(WEST)
  me.follow()
  const { x, y } = me.at, door = l.doors.find(d => Math.abs(d.X - l.ox - x) <= 6 && Math.abs(d.Y - l.oy - y) <= 7)
  assert.ok(door)
  assert.deepEqual(leadsTo(l, x, y), { X: 1000 + l.ox + x - door.X, Y: 2000 + l.oy + y - door.Y })
  assert.deepEqual(leadsTo(l, x + 1, y + 1), { X: 1001 + l.ox + x - door.X, Y: 2001 + l.oy + y - door.Y })
  assert.equal(leadsTo(l, x - 1, y), null, 'the gap itself is the plain')
  assert.deepEqual(doorOf(l), { x, y })
})
