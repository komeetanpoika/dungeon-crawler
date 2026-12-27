// Going home over the endless plain as people do (renderer/endless/land.js): not
// cell by cell on their own track, but beside it, or with no eye for it at all,
// back the way they feel they came. A gap comes up before them all the same.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { landBehind } from '../renderer/endless/crossing.js'
import { gateOf } from '../renderer/endless/cove.js'
import { step, startOf, keyOf, REACH, TETHER } from '../renderer/endless/land.js'
import { makeWorld, getPiece } from '../renderer/wilds/world.js'
import { assemble } from '../renderer/wilds/window.js'
import { mulberry32 } from '../renderer/wilds/rand.js'
import { isOpen } from './helpers/woodcutter.js'

const PIECE = 80, PHONE = { w: 844 / 64, h: 390 / 64 }
const EIGHT = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const world = (() => {
  const warn = console.warn
  console.warn = () => {}
  try {
    const w = makeWorld(null, { seed: 11 }), { cove } = getPiece(w, -1, -1)
    return { map: assemble([-2, -1, 0].map(wy => [-2, -1, 0].map(wx => getPiece(w, wx, wy)))), cove: { ...cove, x: cove.x + PIECE, y: cove.y + PIECE }, X0: -2 * PIECE, Y0: -2 * PIECE }
  } finally { console.warn = warn }
})()

// Somebody on the plain, eight ways, round what stands in his way.
function person(seed) {
  const { cove } = world, land = landBehind({ ...world, endless: 'plains', at: { x: gateOf(cove).x, y: cove.y }, view: PHONE, seed, scenery: 1 }), at = startOf(land)
  let round = null
  const key = (x, y) => keyOf(land.ox + x, land.oy + y)
  const looks = () => Array.from({ length: (2 * REACH + 1) ** 2 }, (_, i) => { const x = at.x + i % (2 * REACH + 1) - REACH, y = at.y + Math.floor(i / (2 * REACH + 1)) - REACH, c = land.map[y][x]; return `${c.skin}|${c.overlay ?? ''}|${!!c.wayOut}|${land.track.get(key(x, y))?.to}` })
  const me = {
    land, at, paces: 0, key,
    out: () => !!land.map[at.y][at.x].wayOut,
    to(x, y) {
      me.paces += Math.hypot(x - at.x, y - at.y)
      at.x = x; at.y = y
      const due = Math.max(Math.abs(land.ox + x - land.here.X), Math.abs(land.oy + y - land.here.Y)) > REACH, before = due && looks(), moved = step(land, x, y)
      if (!moved) return
      at.x += moved.dx; at.y += moved.dy
      looks().forEach((c, i) => { const [dx, dy] = [i % (2 * REACH + 1) - REACH, Math.floor(i / (2 * REACH + 1)) - REACH]; if (Math.max(Math.abs(dx), Math.abs(dy)) > 1) assert.equal(c, before[i], `the cell ${dx},${dy} from him changed`) })
    },
    // a step one of eight ways; where something stands there he goes round it, a hand on
    // it, to the side where he sees the end of it sooner
    go(k) {
      const free = (x, y, k) => { const [dx, dy] = EIGHT[k]; return isOpen(land.map, x + dx, y + dy) && isOpen(land.map, x + dx, y) && isOpen(land.map, x, y + dy) }
      if (!round && free(at.x, at.y, k)) return me.to(at.x + EIGHT[k][0], at.y + EIGHT[k][1])
      const along = ({ x, y, h, side }) => { const to = [-2, -1, 0, 1, 2, 3, 4, 5].map(turn => (h + side * turn + 16) % 8).find(k => free(x, y, k)); return { x: x + EIGHT[to][0], y: y + EIGHT[to][1], h: to, side } }
      const past = ({ x, y }, { X, Y, k }) => free(x, y, k) && (x + land.ox - X) * EIGHT[k][0] + (y + land.oy - Y) * EIGHT[k][1] > 0
      const steps = way => {
        let c = { ...way, ...at }, n = 0
        for (; !past(c, way); n++) { if (n > 60 || Math.abs(c.x - at.x) > 13 || Math.abs(c.y - at.y) > 6) return n + 30; c = along(c) }
        return n
      }
      round ??= [1, -1].map(side => ({ side, h: (k + 2 * side + 8) % 8, k, X: at.x + land.ox, Y: at.y + land.oy, n: 0 })).sort((a, b) => steps(a) - steps(b))[0]
      const { x, y, h } = along({ ...round, ...at })
      round.h = h
      me.to(x, y)
      // (that he goes round and round in a ring of trees he sees at some time)
      if (past(at, round) || ++round.n > 50) round = null
    },
    // a step of the shortest way over open ground to (x, y); false if there is none near
    towards(tx, ty) {
      const from = at.y * 1000 + at.x, came = new Map([[from, null]]), queue = [[at.x, at.y]]
      for (const [cx, cy] of queue) {
        if (cx === tx && cy === ty) {
          let k = cy * 1000 + cx
          if (k === from) return false
          while (came.get(k) !== from) k = came.get(k)
          me.to(k % 1000, Math.floor(k / 1000))
          return true
        }
        if (queue.length > 9000) return false
        for (const [dx, dy] of EIGHT) { const x = cx + dx, y = cy + dy, k = y * 1000 + x; if (isOpen(land.map, x, y) && isOpen(land.map, x, cy) && isOpen(land.map, cx, y) && !came.has(k)) { came.set(k, cy * 1000 + cx); queue.push([x, y]) } }
      }
      return false
    },
    // his track home from (x, y), over trodden ground and a door's floor only, or null
    track(fx, fy) {
      const on = (x, y) => isOpen(land.map, x, y) && (land.track.has(key(x, y)) || land.laid.get(key(x, y))?.walk), came = new Map([[fy * 1000 + fx, null]]), queue = [[fx, fy]]
      for (const [cx, cy] of queue) {
        if (land.map[cy][cx].wayOut) { const path = []; for (let k = cy * 1000 + cx; k !== null; k = came.get(k)) path.push([k % 1000, Math.floor(k / 1000)]); return path.reverse() }
        for (const [dx, dy] of EDGES) { const x = cx + dx, y = cy + dy, k = y * 1000 + x; if (on(x, y) && !came.has(k)) { came.set(k, cy * 1000 + cx); queue.push([x, y]) } }
      }
      return null
    },
  }
  step(land, at.x, at.y)
  return me
}
// Out of the bend of the C, to the west.
function outOfBend({ land, at, go }) {
  const [{ X, form }] = land.doors
  while (at.x + land.ox >= X + form.box.x0) go(4)
}
// Out over the plain, more or less one way; then `aside`.
function wander(me, seed, dir, far, aside) {
  const rng = mulberry32(seed)
  outOfBend(me)
  for (let i = 0; i < far && !me.out(); i++) me.go(rng() < 0.1 ? Math.floor(rng() * 8) : dir)
  for (let i = 0; i < aside && !me.out(); i++) me.go(seed % 2 ? 6 : 2)
  return rng
}
// He walks for where he came in, as he remembers it, and looks at no track; but the
// meadow in the bend of the C he knows when any of it comes onto his screen, and goes
// there. If there is nothing at the place, he looks about round it, some screens one way
// and then another. The paces it took him, or null if he gave up.
const FARTHER = 40
function byFeel(me, rng, most) {
  const from = me.paces, { land, at } = me, { start } = land, { outer, inner } = world.cove
  me.goal ??= start
  while (!me.out() && me.paces - from < most) {
    const gap = land.doors.map(d => [d.X - land.ox, d.Y - land.oy]).find(([x, y]) => Math.abs(x - outer - at.x) < 13 + inner && Math.abs(y - at.y) < 6 + inner)
    if (gap && me.towards(gap[0] + 1, gap[1])) continue
    let dx = me.goal.X - land.ox - at.x, dy = me.goal.Y - land.oy - at.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) {
      [dx, dy] = EIGHT[me.looks = ((me.looks ?? 0) + 3) % 8].map(d => FARTHER * d)
      me.goal = me.goal === start ? { X: start.X + dx, Y: start.Y + dy } : start
    }
    me.go(rng() < 0.1 ? Math.floor(rng() * 8) : (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8)
  }
  return me.out() ? me.paces - from : null
}
const share = (list, most) => list.filter(p => p !== null && p <= most).length / list.length

// The same, but a track that he sees and has not trodden on his way back he goes to, and along.
function byTracks(me, rng, most) {
  const from = me.paces, { land, at } = me, today = new Set(), { to } = me
  me.to = (x, y) => { to(x, y); today.add(me.key(at.x, at.y)) }
  let goal = null
  while (!me.out() && me.paces - from < most) {
    if (goal && me.towards(goal[0] - land.ox, goal[1] - land.oy)) continue
    const on = goal && me.track(at.x, at.y)
    goal = on?.length > 1 ? [on[1][0] + land.ox, on[1][1] + land.oy] : null
    if (goal) continue
    let best = null
    for (let dy = -6; dy <= 6; dy++) for (let dx = -13; dx <= 13; dx++) {
      const x = at.x + dx, y = at.y + dy, k = me.key(x, y), way = land.track.has(k) && !today.has(k) ? me.track(x, y) : null
      if (way && (!best || way.length < best.length)) best = way
    }
    if (best) goal = [best[0][0] + land.ox, best[0][1] + land.oy]
    else byFeel(me, rng, 1)
  }
  return me.out() ? me.paces - from : null
}
const said = took => took.map(p => p && Math.round(p)).join(' ')

test('whoever goes back the way he came, with no eye for his track, is home in some five screens', () => {
  for (const [far, aside, dirs] of [[150, 0, [4, 3, 5]], [300, 30, [4, 3, 5]], [700, 60, [4, 3, 5]], [350, 0, [2, 6]]]) {
    const took = []
    for (let seed = 1; seed <= 18; seed++) {
      const me = person(seed), rng = wander(me, seed, dirs[seed % dirs.length], far, aside)
      assert.ok(!me.out(), `seed ${seed}: he never went anywhere`)
      took.push(byFeel(me, rng, 700))
    }
    assert.ok(took.every(p => p !== null) && share(took, 150) >= 0.6 && share(took, 220) >= 0.85, `${far} out and ${aside} aside: ${said(took)}`)
  }
})

test('and from the east, round the wood by the gap, if he follows the track that leads there when he sees it', () => {
  // (the gap opens to the west, for he goes out by it to the east)
  const took = []
  for (let seed = 1; seed <= 24; seed++) {
    const me = person(seed), rng = mulberry32(seed), go = (k, n, loose = 0) => { for (let i = 0; i < n && !me.out(); i++) me.go(rng() < loose ? Math.floor(rng() * 8) : k) }
    const [aside, on] = seed % 2 ? [6, 7] : [2, 1]
    outOfBend(me); go(4, 11); go(aside, 34); go(0, 40); go(seed % 3 ? 0 : on, 290, 0.08)
    assert.ok(!me.out())
    took.push(byTracks(me, rng, 700))
  }
  assert.ok(took.every(p => p !== null) && share(took, 200) >= 0.9, said(took))
})

test('strolling about not far from the gap he came in by he finds it where it was, however long his track is', () => {
  let longest = 0
  for (let seed = 1; seed <= 12; seed++) {
    const me = person(seed), { land } = me, [first] = land.doors, rng = mulberry32(seed), go = (k, n) => { for (let i = 0; i < n; i++) me.go(rng() < 0.05 ? Math.floor(rng() * 8) : k) }
    // west, and then round and round, never more than some sixty paces off
    outOfBend(me); go(4, 11)
    for (const [k, n] of [[4, 24], [2, 34], [0, 20], [4, 26], [6, 68], [0, 26], [4, 24], [2, 36], [0, 22]]) { go(k, n); longest = Math.max(longest, me.track(me.at.x, me.at.y).length) }
    assert.ok(land.doors.includes(first), `seed ${seed}: the gap he came in by is gone`)
    // he goes there, and out by it
    const took = byFeel(me, rng, 300)
    assert.ok(took !== null && took <= 120, `seed ${seed}: ${took && Math.round(took)} paces`)
    assert.ok(first.keys.has(me.key(me.at.x, me.at.y)), `seed ${seed}: he left by another`)
  }
  assert.ok(longest > TETHER + 20, `no track of theirs was longer than ${longest} cells: that proves nothing`)
})

test('beside his track he gets home as well as on it, and where it led', () => {
  for (const beside of [3, 6]) {
    const took = []
    for (let seed = 1; seed <= 16; seed++) {
      const me = person(seed), { land, at } = me
      wander(me, seed, [4, 3, 5, 2, 6][seed % 5], 300, 0)
      if (me.out()) continue
      // the track as it is when he turns; he looks some cells ahead along it
      const way = me.track(at.x, at.y).map(([x, y]) => [x + land.ox, y + land.oy]), from = me.paces, gap = land.exit
      for (let i = 0; !me.out() && me.paces - from < 400;) {
        while (i < way.length - 1 && Math.max(Math.abs(way[i][0] - land.ox - at.x), Math.abs(way[i][1] - land.oy - at.y)) <= beside + 3) i++
        const [x, y] = [way[i][0] - land.ox, way[i][1] - land.oy], off = i < way.length - 30 ? beside : 0
        if (!(isOpen(land.map, x, y + off) && me.towards(x, y + off)) && !me.towards(x, y) && ++i >= way.length) break
      }
      took.push(me.out() ? me.paces - from : null)
      // (it was the gap his track led to when he turned, or it has not moved without need)
      if (me.out()) assert.ok(me.paces - from <= way.length * 1.3 + 20, `seed ${seed}: ${Math.round(me.paces - from)} paces for a track of ${way.length} cells to ${gap.X},${gap.Y}`)
    }
    assert.ok(took.length > 10 && share(took, 220) >= 0.95, `${beside} cells beside it: ${took.map(p => p && Math.round(p)).join(' ')}`)
  }
})

test('his own track leads home at every step, whichever way he turns, though a gap lies before him too', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const me = person(seed), rng = wander(me, seed, [4, 3, 5][seed % 3], 300, 30), { land, at } = me, { start } = land
    // homeward for a while, and then he thinks better of it and turns back by his track
    for (let i = 0; i < 20 + seed * 9 && !me.out(); i++) {
      me.go((Math.round(Math.atan2(start.Y - land.oy - at.y, start.X - land.ox - at.x) / (Math.PI / 4)) + 8) % 8)
      assert.ok(me.out() || me.track(at.x, at.y), `seed ${seed}: no track home after ${i + 1} paces homeward`)
    }
    for (let i = 0; i < 40 && !me.out(); i++) { me.go(Math.floor(rng() * 8)); assert.ok(me.out() || me.track(at.x, at.y), `seed ${seed}: the track is lost`) }
  }
})

test('going home it is not farther and farther: the land knows that he is on his way back', () => {
  const me = person(5), rng = wander(me, 5, 4, 400, 20), { land } = me, { out } = land, homes = [], from = me.paces
  while (!me.out() && homes.length < 300) { byFeel(me, rng, 1); homes.push(land.home) }
  assert.ok(me.out(), 'he is not home')
  assert.ok(land.farthest <= out + 40, `${Math.round(out)} paces out when he turned, and ${Math.round(land.farthest)} at most`)
  // (and what he is told he walked back is what he walked, from where he was farthest)
  assert.ok(Math.abs(land.back - (me.paces - from)) <= 45, `${Math.round(land.back)} paces home, of ${Math.round(me.paces - from)} that he walked`)
})
