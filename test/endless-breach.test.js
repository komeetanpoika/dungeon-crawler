// The way home of one who hacked into the cove's trees, or the thicket's (renderer/endless/
// crossing.js ringForm): however far he went in there, it ends where he hacked in,
// with the country he left beyond the hole he cut, and he sees nothing of it change
// as he steps out. No lamps, no clearing, and no other way out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sideOf } from '../renderer/endless/cove.js'
import { leadsTo } from '../renderer/endless/land.js'
import { resolveHarvest } from '../renderer/systems/lumber.js'
import { mulberry32 } from '../renderer/wilds/rand.js'
import { woodcutter, isOpen, SIDES } from './helpers/woodcutter.js'
import { PHONE, TABLET, DESK, EDGES, THICKET, worldOf, into, looks, onScreen, cellOut, cellIn, pictures, breaches, fell, isBehind } from './helpers/cove-world.js'

const SEEN = 24
const NAMES = Object.keys(SIDES)
// Some of the places to hack in, all round the ring.
// (`places` as cove-world.js worldOf has it)
const some = (seed, n, places) => { const all = [...breaches(worldOf(seed, places))]; return Array.from({ length: n }, (_, i) => all[Math.floor((i + 0.5) * all.length / n)]) }
// Somebody who has hacked in at (x, y): { out, land, me }.
function hackIn(seed, { x, y }, { view = PHONE, onMark = null, places } = {}) {
  const out = worldOf(seed, places)
  fell(out.map, x, y)
  const land = into(out, 'woods', x, y, { view }), me = woodcutter(land, { sees: SEEN, onMark: onMark && (v => onMark(v, land, me)) })
  return { out, land, me }
}
// Away from the hole he cut, through the middle of the C and on, till the way home has been
// laid anew `folds` times: round whatever no axe fells, before the gap and by the outside.
function goIn({ land, me }, { dx, dy }, folds = 1) {
  const [ahead, aside] = Math.abs(dx) > Math.abs(dy) ? [[-Math.sign(dx), 0], [0, 1]] : [[0, -Math.sign(dy)], [1, 0]]
  const from = me.world(), far = { X: from.X - dx + 34 * ahead[0], Y: from.Y - dy + 34 * ahead[1] }
  for (const { X, Y } of axeWay(land, from, far)) {
    const at = me.world()
    assert.ok(me.go([X - at.X, Y - at.Y]), `in at ${dx},${dy}: stuck after ${me.steps} steps`)
  }
  for (let n = 0; land.folds < folds; n++) {
    assert.ok(n < 700, `${land.folds} ways home after ${n} steps`)
    if (!me.go(ahead) && !me.go(aside)) assert.fail(`in at ${dx},${dy}: stuck after ${me.steps} steps`)
  }
}
// The world cells from one to another by open ground and what an axe fells, and never out.
function axeWay({ map, ox, oy }, from, to) {
  const W = map.length, key = (x, y) => y * W + x, came = new Map([[key(from.X - ox, from.Y - oy), null]]), queue = [...came.keys()]
  for (const k of queue) {
    const x = k % W, y = (k - x) / W
    if (x + ox === to.X && y + oy === to.Y) { const way = []; for (let at = k; came.get(at) !== null; at = came.get(at)) way.push({ X: at % W + ox, Y: Math.floor(at / W) + oy }); return way.reverse() }
    for (const [dx, dy] of EDGES) if (canGo(map, x + dx, y + dy) && !map[y + dy][x + dx].wayOut && !came.has(key(x + dx, y + dy))) { came.set(key(x + dx, y + dy), k); queue.push(key(x + dx, y + dy)) }
  }
  return assert.fail(`no axe gets him from ${JSON.stringify(from)} to ${JSON.stringify(to)}`)
}
const canGo = (map, x, y) => { const t = !isOpen(map, x, y) && resolveHarvest(map, x, y); return isOpen(map, x, y) || (!!t && !map[t.y][t.x].keeps) }

// What he sees of the outside where he is about to step out, and what is really there.
function compare(name, { out, land }, breach, view, from, to) {
  const { cove } = out, dX = to.X - (land.ox + from.x), dY = to.Y - (land.oy + from.y)
  for (const [x, y] of onScreen(view, from.x + 0.5, from.y + 0.5)) {
    if (!land.map[y]?.[x]) continue   // (off the land laid out round him now: it goes on as he comes nearer)
    const X = x + land.ox + dX, Y = y + land.oy + dY, cx = X - out.X0 - cove.x, cy = Y - out.Y0 - cove.y
    // (half a tall tree whose other half is behind the C is a wood's tree)
    if (sideOf(cove, cx, cy) !== 'out' || [-1, 0, 1].some(ey => isBehind(breach.dx, breach.dy, cx, cy + ey))) continue
    assert.equal(looks(land.map[y][x]), looks(cellOut(out, X, Y)), `${name}: the cell ${cx},${cy} from the middle of the C`)
    // (what is by the ring has the trees he cut there beside it, what is by the far side a wood, and by the edge of the map nothing yet)
    const beside = [-4, 0, 4].some(ex => [-4, 0, 4].some(ey => isBehind(breach.dx, breach.dy, cx + ex, cy + ey) || !land.map[y + ey]?.[x + ex]))
    if (![-4, 0, 4].some(ex => [-4, 0, 4].some(ey => sideOf(cove, cx + ex, cy + ey) !== 'out')) && !beside) assert.deepEqual(pictures(land.map, x, y, land.ox, land.oy), pictures(out.map, X - out.X0, Y - out.Y0, out.X0, out.Y0), `${name}: what is drawn ${cx},${cy} from the middle of the C`)
  }
}

test('far in, the way home ends where he hacked in, and stepping out he sees nothing of the outside change', () => {
  for (const [seed, view, places] of [[11, PHONE], [91, PHONE], [5, TABLET], [77, DESK], [11, PHONE, THICKET], [5341182, PHONE, THICKET]]) for (const breach of some(seed, 6, places)) for (const folds of [1, 3]) {
    const name = `${places ? 'thicket, ' : ''}seed ${seed}, in at ${breach.dx},${breach.dy}, ${folds} ways laid`, trip = hackIn(seed, breach, { view, places }), { out, land, me } = trip
    goIn(trip, breach, folds)
    assert.ok(land.home >= 40 && land.home <= 170, `${name}: ${land.home} steps home`)
    let from = null, n = 0
    for (; ; n++) {
      const path = me.wayHome()
      assert.ok(path, `${name}: no way home`)
      for (const c of path) if (!land.map[c.y][c.x].copied) assert.doesNotMatch(land.map[c.y][c.x].skin, /cobble/, `${name}: a door on the way`)
      if (path.length === 1) break
      from = { ...me.at }
      assert.ok(me.go([path[1].x - me.at.x, path[1].y - me.at.y], { axe: false }))
      if (land.map[me.at.y][me.at.x].wayOut) break
    }
    const to = leadsTo(land, me.at.x, me.at.y)
    assert.ok(to, `${name}: he is out by a door like a cave's`)
    // on open ground, right by the hole he cut (or by the gap, if he cut it beside that)
    assert.ok(isOpen(out.map, to.X - out.X0, to.Y - out.Y0))
    assert.ok(Math.abs(to.X - out.X0 - breach.x) + Math.abs(to.Y - out.Y0 - breach.y) <= 6, `${name}: he comes out ${to.X - out.X0 - breach.x},${to.Y - out.Y0 - breach.y} from where he went in`)
    compare(name, trip, breach, view, me.at, to)
    assert.ok(from && n > 30, name)
  }
})

test('nothing he can see ever changes as the way home is laid anew', () => {
  for (const [seed, view, places] of [[11, PHONE], [91, DESK], [91, PHONE, THICKET]]) for (const breach of some(seed, 3, places)) {
    let marks = 0
    const trip = hackIn(seed, breach, { view, places, onMark(seen, land, me) {
      marks++
      for (let dy = -SEEN; dy <= SEEN; dy++) for (let dx = -SEEN; dx <= SEEN; dx++)
        assert.equal(looks(land.map[me.at.y + dy][me.at.x + dx]), looks(seen[dy + SEEN][dx + SEEN]), `seed ${seed}, in at ${breach.dx},${breach.dy}: the cell ${dx},${dy} from him, ${me.steps} steps on`)
    } })
    goIn(trip, breach, 5)
    assert.ok(marks >= 5)
  }
})

test('however he wanders in there, there is a way home, and it is never far', () => {
  for (const [seed, places] of [[11], [5], [11, THICKET]]) for (const [k, breach] of some(seed, 4, places).entries()) for (const view of [PHONE, DESK]) {
    const trip = hackIn(seed, breach, { view, places }), { land, me } = trip, rng = mulberry32(seed + k), homes = []
    goIn(trip, breach, 1)
    let side = NAMES[Math.floor(rng() * 4)]
    for (let n = 0; n < 700; n++) {
      if (rng() < 0.05) side = NAMES[Math.floor(rng() * 4)]
      if (!me.go(SIDES[side])) side = NAMES[Math.floor(rng() * 4)]
      if (land.map[me.at.y][me.at.x].wayOut) break
      homes.push(land.home)
      if (n % 10 === 0) assert.ok(me.wayHome(), `seed ${seed}, in at ${breach.dx},${breach.dy}: no way home after ${me.steps} steps`)
    }
    homes.sort((a, b) => a - b)
    // (where he sees far, the copies of the place he hacked in at are large, and one that stands near may be long to go round)
    const [mostly, atMost] = view === DESK ? [200, 320] : [170, 250]
    assert.ok(homes[homes.length >> 1] <= mostly && homes.at(-1) <= atMost, `seed ${seed}, a view of ${view.w}, in at ${breach.dx},${breach.dy}: ${homes[homes.length >> 1]} steps home, ${homes.at(-1)} at worst`)
  }
})

test('no axe takes him out of the wood but where he hacked in: not round the ring, and not by its later copies', () => {
  for (const [seed, view, places] of [[11, PHONE], [91, TABLET], [5, DESK], [11, PHONE, THICKET], [4398621, PHONE, THICKET]]) for (const breach of some(seed, 5, places)) for (const folds of [0, 1]) {
    const name = `seed ${seed}, in at ${breach.dx},${breach.dy}, ${folds} ways laid`, trip = hackIn(seed, breach, { view, places }), { out, land, me } = trip
    if (folds) goIn(trip, breach, folds)
    const { map } = land, W = map.length, seen = new Set([me.at.y * W + me.at.x]), queue = [me.at], outs = []
    // wherever an axe can take him
    for (const { x, y } of queue) for (const [dx, dy] of EDGES) {
      const nx = x + dx, ny = y + dy
      if (!map[ny]?.[nx] || seen.has(ny * W + nx) || !canGo(map, nx, ny)) continue
      seen.add(ny * W + nx)
      if (!map[ny][nx].wayOut) queue.push({ x: nx, y: ny })
      else if (isOpen(map, nx, ny)) outs.push({ x: nx, y: ny })
    }
    assert.ok(outs.length > 0, `${name}: no way out at all`)
    for (const at of outs) {
      const to = leadsTo(land, at.x, at.y)
      assert.ok(to, `${name}: a door like a cave's`)
      compare(`${name}, out ${to.X - out.X0 - breach.x},${to.Y - out.Y0 - breach.y} from there`, trip, breach, view, at, to)
    }
  }
})
