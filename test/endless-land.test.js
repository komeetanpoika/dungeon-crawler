// A land without end on a short tether (renderer/endless/land.js), walked
// through the endless wood: out for as long as he likes, home in four screens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeLand, startOf, doorOf, stockDue, SIZE } from '../renderer/endless/land.js'
import { woods } from '../renderer/endless/woods.js'
import { mulberry32 } from '../renderer/wilds/rand.js'
import { resolveHarvest } from '../renderer/systems/lumber.js'
import { woodcutter, pathOver, isOpen, SIDES } from './helpers/woodcutter.js'

// A phone on its side shows 26 cells across (844 px of 32), so four screens
// are 105. A mark is made every 25 steps and the way home is 96 when it is.
const SHORTEST = 96, LONGEST = 121
const SEEN = 24          // how far anybody sees in the wood, on any screen
const land = (seed = 1) => makeLand(woods, seed)
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
// ways to wander, each a side for the n-th step
const WANDERS = {
  drunk: rng => { let s = 'east'; return () => SIDES[s = rng() < 0.8 ? s : Object.keys(SIDES)[Math.floor(rng() * 4)]] },
  spiral: () => { let leg = 1, left = 1, turn = 0; return () => { if (left-- === 0) { turn++; leg += turn % 2 ? 0 : 6; left = leg - 1 } return [[1, 0], [0, 1], [-1, 0], [0, -1]][turn % 4] } },
  square: () => { let n = 0; return () => [[1, 0], [0, 1], [-1, 0], [0, -1]][Math.floor(n++ / 40) % 4] },
  // out and back again beside his own trail, a little further on each time
  mower: () => { let n = 0; return () => { const k = n++ % 66; return k < 30 ? [1, 0] : k < 33 ? [0, 1] : k < 63 ? [-1, 0] : [0, 1] } },
  stairs: () => { let n = 0; return () => n++ % 2 ? [1, 0] : [0, -1] },
}

test('the wood begins in a clearing with the door in it, and no way on but by the axe', () => {
  for (const seed of [1, 2, 3, 99]) {
    const l = land(seed), at = startOf(l), door = doorOf(l)
    assert.equal(l.map.length, SIZE)
    assert.equal(cheb(at, door), 1, 'he comes in beside the door')
    let open = 0
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (!isOpen(l.map, x, y) || !pathOver(l.map, at, { x, y })) continue
      open++
      assert.ok(cheb({ x, y }, door) <= 6, `the clearing runs on to ${x - door.x},${y - door.y} from the door`)
    }
    assert.ok(open >= 20, `a clearing of ${open} cells`)
  }
})

test('near the door the wood is as deep as it looks: the way back is the way he came', () => {
  for (const [name, side] of Object.entries(SIDES)) {
    const l = land(4), me = woodcutter(l), door = JSON.stringify(l.door)
    me.walk(side, 90)
    assert.equal(JSON.stringify(l.door), door, `the door moved, 90 steps ${name} of it`)
    const back = me.wayHome().length - 1
    assert.ok(back >= 84 && back <= 91, `${back} steps back after 90 ${name}`)
  }
})

test('however far he cuts, the way home is about four phone screens, whichever way he went', () => {
  for (const [name, side] of Object.entries(SIDES)) {
    const l = land(7), me = woodcutter(l)
    me.walk(side, 200)
    for (let n = 0; n < 1300; n++) {
      me.walk(side, 1)
      const home = me.wayHome()
      assert.ok(home, `no way home ${me.steps} steps ${name}`)
      assert.ok(home.length - 1 >= SHORTEST && home.length - 1 <= LONGEST, `${home.length - 1} steps home after ${me.steps} ${name}`)
    }
  }
})

test('he walks home on open ground, in the steps it was when he turned round', () => {
  for (const [name, side] of Object.entries(SIDES)) for (const out of [150, 613, 1000]) {
    const l = land(out), me = woodcutter(l)
    me.walk(side, out)
    const felled = me.felled, home = me.wayHome().length - 1
    assert.equal(me.goHome(), home, `home from ${out} steps ${name}`)
    assert.equal(me.felled, felled, 'he felled a tree on the way')
    assert.deepEqual({ x: me.at.x, y: me.at.y }, doorOf(l))
  }
})

test('there is a way home at every step, however he wanders', () => {
  for (const [name, wander] of Object.entries(WANDERS)) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const l = land(seed * 31), me = woodcutter(l), next = wander(mulberry32(seed))
    for (let n = 0; n < 700; n++) {
      me.go(next())
      const home = me.wayHome()
      assert.ok(home, `${name} ${seed}: no way home after ${me.steps} steps`)
      assert.ok(home.length - 1 <= me.steps + 1, `${name} ${seed}: ${home.length - 1} steps home, and he only walked ${me.steps}`)
    }
    me.goHome()
  }
})

test('nothing he can see ever changes: the wood closes and the door moves out of sight', () => {
  let marks = 0
  for (const [name, wander] of Object.entries(WANDERS)) {
    const l = land(12)
    const me = woodcutter(l, { sees: SEEN, onMark(view) {
      marks++
      for (let dy = -SEEN; dy <= SEEN; dy++) for (let dx = -SEEN; dx <= SEEN; dx++) {
        const a = view[dy + SEEN][dx + SEEN], b = l.map[me.at.y + dy][me.at.x + dx]
        if (a.tile !== b.tile || a.skin !== b.skin || (a.overlay ?? null) !== (b.overlay ?? null))
          assert.fail(`${name}: the cell ${dx},${dy} from him changed after ${me.steps} steps: ${a.skin} ${a.overlay} to ${b.skin} ${b.overlay}`)
      }
    } })
    const next = wander(mulberry32(9))
    for (let n = 0; n < 900; n++) me.go(next())
  }
  assert.ok(marks > 60, `only ${marks} marks were made`)
})

test('it remembers his last two marks and the way home, not how far he went', () => {
  const l = land(3), me = woodcutter(l)
  me.walk(SIDES.south, 400)
  const early = l.laid.size
  me.walk(SIDES.south, 3600)
  assert.ok(l.laid.size <= early * 1.5, `${early} cells kept after 400 steps, ${l.laid.size} after 4000`)
  assert.ok(l.laid.size < 400, `${l.laid.size} cells kept`)
})

test('the way laid for him is cut as he cuts: ragged for a wide axe, a bare track for a neat one, and no shorter for it', () => {
  // cells open to a step of the way home, where it runs past his last two patches
  const width = (seed, wide) => {
    const l = land(seed), me = woodcutter(l)
    for (let n = 0; n < 420; n++) {
      me.walk(SIDES.east, 1)
      if (wide && n % 3) { me.fell(SIDES.north); me.fell(SIDES.south) }
    }
    const made = c => me.marks.slice(-2).every(m => Math.max(Math.abs(l.ox + c.x - m.X), Math.abs(l.oy + c.y - m.Y)) > SEEN + 1) && cheb(c, doorOf(l)) > 8
    const steps = me.wayHome().filter(made)
    let open = 0
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++)
      if (isOpen(l.map, x, y) && made({ x, y }) && steps.some(c => cheb(c, { x, y }) <= 1)) open++
    assert.ok(steps.length > 20, `only ${steps.length} steps of it were laid`)
    // (420 steps out, the last mark 20 or fewer back: test 'however far he cuts' has the bounds)
    assert.ok(me.wayHome().length - 1 >= SHORTEST, `${me.wayHome().length - 1} steps home: a wide way was cut across`)
    return open / steps.length
  }
  const mean = wide => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + width(seed, wide), 0) / 6
  const neat = mean(false), ragged = mean(true)
  assert.ok(neat < 1.5, `${neat.toFixed(2)} cells to a step for a neat axe`)
  assert.ok(ragged > 1.7, `${ragged.toFixed(2)} cells to a step for a wide one`)
})

test('once it is laid the way home stays as it is while he walks it', () => {
  const l = land(6), me = woodcutter(l)
  for (let n = 0; n < 300; n++) { me.walk(SIDES.east, 1); if (n % 3) { me.fell(SIDES.north); me.fell(SIDES.south) } }
  // the open cells of the last forty steps of it, and beside them
  const last = () => new Set(me.wayHome().slice(-40).flatMap(c => [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [c.x + dx, c.y + dy])))
    .filter(([x, y]) => isOpen(l.map, x, y)).map(([x, y]) => `${l.ox + x},${l.oy + y}`))
  const laid = last()
  let marks = me.marks.length
  for (let n = 0; n < 60; n++) {
    me.homeward()
    if (me.wayHome().length > 41) assert.deepEqual(last(), laid, `it changed ${n} steps on the way home`)
  }
  assert.ok(me.marks.length > marks, 'no mark was made on the way')
})

test('what is forgotten grows over: a trail he left long ago is a wood again, and can be cut again', () => {
  const l = land(21), me = woodcutter(l)
  me.walk(SIDES.east, 300)
  // forty steps north, and west again above his old trail, far from it
  me.walk(SIDES.north, 45)
  me.walk(SIDES.west, 120)
  // all that is still open is round his last two marks, on the way home, at the door, or a clearing
  let old = 0
  const near = c => me.marks.slice(-2).some(m => Math.max(Math.abs(l.ox + c.x - m.X), Math.abs(l.oy + c.y - m.Y)) <= SEEN + 1)
  // (the way and what is cut beside it)
  const way = new Set(me.wayHome().flatMap(c => [[0, 0], ...Object.values(SIDES)].map(([dx, dy]) => `${c.x + dx},${c.y + dy}`))), door = doorOf(l)
  // (a tree on the map's rim has its other half beyond it; he never comes near one)
  for (let y = 2; y < SIZE - 2; y++) for (let x = 2; x < SIZE - 2; x++) {
    if (!isOpen(l.map, x, y) || woods.natural(l.seed, l.ox + x, l.oy + y) !== null) {
      if (!isOpen(l.map, x, y)) assert.ok(cheb({ x, y }, door) <= 2 || resolveHarvest(l.map, x, y), `${l.map[y][x].overlay} at ${x},${y} stands where no axe can fell it`)
      continue
    }
    if (!near({ x, y }) && !way.has(`${x},${y}`) && cheb({ x, y }, door) > 6) old++
  }
  assert.equal(old, 0, `${old} cells of an old trail still lie open`)
})

test('turning out again half way home, the wood goes on for ever once more', () => {
  const l = land(8), me = woodcutter(l)
  me.walk(SIDES.west, 400)
  for (let n = 0; n < 55; n++) me.homeward()
  assert.ok(me.wayHome().length - 1 < 70)
  me.walk(SIDES.north, 400)
  const home = me.wayHome().length - 1
  assert.ok(home >= SHORTEST && home <= LONGEST, `${home} steps home`)
  me.goHome()
})

test('it knows how far out he is and how far home, and home again he is nowhere far', () => {
  const l = land(5), me = woodcutter(l)
  me.walk(SIDES.east, 1000)
  assert.ok(Math.abs(l.out - 1000) < 60, `${l.out} steps out after walking 1000 straight`)
  do assert.equal(l.home, me.wayHome().length - 1)
  while (me.homeward())
  assert.equal(l.home, 0)
  assert.equal(l.out, 0, 'at the door he is not out at all')
})

// (his own loop, as long as it lies in his last two patches, he has to walk: 75
// steps after he turned it is behind them)
test('passing close by the door, trees between, he is soon no further from home for it', () => {
  let nearest = Infinity
  for (let seed = 1; seed <= 12; seed++) for (const beside of [9, 16, 24]) {
    const l = land(seed), me = woodcutter(l)
    // out, a little aside, and back past where the door must be by now
    me.walk(SIDES.east, 260)
    me.walk(SIDES.north, beside)
    for (let n = 0; n < 260; n++) {
      me.walk(SIDES.west, 1)
      const home = me.wayHome()
      assert.ok(home, `seed ${seed}, ${beside} aside: no way home after ${me.steps} steps`)
      if (n > 80) assert.ok(home.length - 1 <= LONGEST, `seed ${seed}, ${beside} aside: ${home.length - 1} steps home ${n} steps after turning`)
      for (const d of l.doors) nearest = Math.min(nearest, cheb({ x: d.X - l.ox, y: d.Y - l.oy }, me.at))
    }
    me.goHome()
  }
  assert.ok(nearest < 20, `he never passed nearer a door than ${nearest} cells`)
})

test('leaping over the trees into a shut clearing loses nobody: the way home opens again as he goes on', () => {
  const l = land(14), me = woodcutter(l)
  me.walk(SIDES.east, 260)
  // a clearing nobody has cut into, a short way off
  const X = l.ox + me.at.x, Y = l.oy + me.at.y
  const c = woods.clearings(l.seed, X - 22, Y - 22, X + 22, Y + 22)
    .find(c => !pathOver(l.map, me.at, { x: c.X - l.ox, y: c.Y - l.oy }))
  assert.ok(c, 'no shut clearing near by')
  me.at.x = c.X - l.ox; me.at.y = c.Y - l.oy
  me.settle()
  assert.equal(me.wayHome(), null)
  me.walk(SIDES.south, 110)
  me.goHome()
})

test('a clearing is peopled once, before it comes into sight, and never on the way home', () => {
  for (const wander of ['drunk', 'square', 'stairs']) {
    const l = land(33), seen = new Set(), me = woodcutter(l), next = WANDERS[wander](mulberry32(4))
    let first = true
    const people = () => {
      for (const s of stockDue(l)) {
        const at = { x: s.x, y: s.y }
        assert.ok(isOpen(l.map, s.x, s.y), `a ${s.kind} among the trees`)
        if (!first) assert.ok(cheb(at, me.at) > SEEN, `a ${s.kind} came up ${cheb(at, me.at)} cells from him`)
        const key = `${l.ox + s.x},${l.oy + s.y}`
        assert.ok(!seen.has(key) || cheb(at, me.at) > SEEN, 'a clearing was peopled twice in his sight')
        seen.add(key)
      }
      first = false
    }
    people()
    for (let n = 0, marks = 0; n < 600; n++) {
      me.go(next())
      if (me.marks.length !== marks) { marks = me.marks.length; people() }
    }
    assert.ok(seen.size > 20, `${seen.size} things in 600 steps`)
  }
})
