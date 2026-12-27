// Crossing into the lands of the cove (renderer/endless/crossing.js), on the
// cells of real worlds: what he sees as he crosses is what he saw a moment
// before, out by the gap as in; and whoever hacks at the trees gets nowhere but
// into the wood.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { landBehind } from '../renderer/endless/crossing.js'
import { sideOf, gateOf } from '../renderer/endless/cove.js'
import { step, startOf, leadsTo, keyOf, SIZE, REACH, TETHER } from '../renderer/endless/land.js'
import { plains } from '../renderer/endless/plains.js'
import { makeWorld, getPiece } from '../renderer/wilds/world.js'
import { assemble } from '../renderer/wilds/window.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { mulberry32 } from '../renderer/wilds/rand.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'
import { TILE } from '../renderer/systems/entities.js'
import { tileVersion } from '../renderer/systems/tile-dirty.js'
import { sceneryOf, artOf, tileOf, BOX } from '../renderer/scenery/place.js'
import { LOOKS } from '../renderer/data/scenery.js'
import { isOpen, pathOver } from './helpers/woodcutter.js'

const PHONE = { w: 844 / 64, h: 390 / 64 }   // half a phone's screen, in cells
const WIDE = { w: 956 / 64, h: 440 / 64 }    // and half the widest one's
const TABLET = { w: 1180 / 64, h: 820 / 64 }, DESK = { w: 24, h: 17 }
const SEEDS = [11, 91, 5, 77, 1234, 480061764, 99, 2024]

// The window of a world with its cove in it, as the game has it: { map, cove, X0, Y0 }.
// (Each is made once; whoever asks has cells of their own to fell trees on.)
const made = new Map()
function worldOf(seed) {
  if (!made.has(seed)) made.set(seed, makeOne(seed))
  const { map, ...rest } = made.get(seed)
  return { ...rest, map: map.map(row => row.map(c => ({ ...c }))) }
}
function makeOne(seed) {
  const warn = console.warn
  console.warn = () => {}
  try {
    const world = makeWorld(null, { seed })
    for (const [wx, wy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const { cove } = getPiece(world, wx, wy)
      if (!cove) continue
      const rows = [-1, 0, 1].map(dy => [-1, 0, 1].map(dx => getPiece(world, wx + dx, wy + dy)))
      return { map: assemble(rows), cove: { ...cove, x: cove.x + PIECE, y: cove.y + PIECE }, X0: (wx - 1) * PIECE, Y0: (wy - 1) * PIECE }
    }
  } finally { console.warn = warn }
  return assert.fail(`seed ${seed}: no cove`)
}
const into = (out, endless, x, y, { view = PHONE, seed = 3 } = {}) => landBehind({ ...out, endless, at: { x, y }, view, seed, scenery: 1 })
const looks = c => c && `${c.tile}|${c.skin}|${c.overlay ?? ''}|${c.deco ?? ''}|${!!c.over}`
// The world cells on screen with him in the middle of it at (px, py), in cells;
// not those of which less than a quarter shows.
function onScreen({ w, h }, px, py) {
  const out = []
  for (let y = Math.floor(py - h + 0.25); y <= Math.floor(py + h - 0.25); y++) for (let x = Math.floor(px - w + 0.25); x <= Math.floor(px + w - 0.25); x++) out.push([x, y])
  return out
}
const cellOut = (out, X, Y) => out.map[Y - out.Y0]?.[X - out.X0]
const cellIn = (land, X, Y) => land.map[Y - land.oy]?.[X - land.ox]

test('stepping in by the gap he sees nothing change, however wide his phone', () => {
  const sizes = new Set()
  for (const view of [PHONE, WIDE]) for (const seed of [...SEEDS, 7, 21, 33, 42]) for (const dy of [-1, 0, 1]) {
    const out = worldOf(seed), x = gateOf(out.cove).x, y = out.cove.y + dy, land = into(out, 'plains', x, y, { view })
    sizes.add(out.cove.outer)
    // he stands where he stood
    const at = startOf(land)
    assert.deepEqual([at.x + land.ox, at.y + land.oy], [out.X0 + x, out.Y0 + y])
    assert.ok(isOpen(land.map, at.x, at.y))
    // (he has just come over its eastern edge)
    for (const [X, Y] of onScreen(view, out.X0 + x + 1, out.Y0 + y + 0.5)) assert.equal(looks(cellIn(land, X, Y)), looks(cellOut(out, X, Y)), `seed ${seed}, row ${dy}: the cell ${X - out.X0 - x},${Y - out.Y0 - y} from him`)
  }
  assert.deepEqual([...sizes].sort(), [10, 8, 9], 'not every size of it was tried')
})

test('half a tree that stands outside stands in there as it is', () => {
  const out = worldOf(11), x = gateOf(out.cove).x, y = out.cove.y
  Object.assign(out.map[y + 4][x + 4], { tile: TILE.WALL, overlay: 'ow_tree_pine_top' })
  Object.assign(out.map[y + 5][x + 4], { tile: TILE.FLOOR, overlay: null })
  const land = into(out, 'plains', x, y), at = startOf(land)
  assert.equal(land.map[at.y + 4][at.x + 4].overlay, 'ow_tree_pine_top')
})

test('whoever leaps into the meadow over the trees is on the plain too, and never in a tree', () => {
  // (at its western side, where the plain goes on already: in three plains that have a tree just there)
  const out = worldOf(11), x = out.cove.x - out.cove.inner, y = out.cove.y
  const seeds = Array.from({ length: 4000 }, (_, i) => i).filter(seed => plains.natural(seed, out.X0 + x, out.Y0 + y) === null).slice(0, 3)
  assert.equal(seeds.length, 3)
  for (const seed of seeds) {
    const land = into(out, 'plains', x, y, { seed }), at = startOf(land)
    assert.ok(isOpen(land.map, at.x, at.y), `he stands in ${land.map[at.y][at.x].overlay}`)
    step(land, at.x, at.y)
    assert.ok(trackHome(land, at), 'and has no way out')
  }
})

test('and there the plain is: open for ever to the west, and shut off from the world but for the gap', () => {
  for (const view of [PHONE, TABLET, DESK]) for (const seed of SEEDS.slice(0, 5)) {
    const out = worldOf(seed), { cove } = out, land = into(out, 'plains', gateOf(cove).x, cove.y, { view })
    const from = startOf(land), seen = new Set([from.y * SIZE + from.x]), stack = [from]
    let west = 0, gates = 0
    while (stack.length) {
      const { x, y } = stack.pop(), dx = land.ox + x - out.X0 - cove.x, dy = land.oy + y - out.Y0 - cove.y
      if (x === 0) west++
      for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + ex, ny = y + ey, i = ny * SIZE + nx
        if (!isOpen(land.map, nx, ny) || seen.has(i)) continue
        if (land.map[ny][nx].wayOut) { gates++; assert.equal(sideOf(cove, dx, dy), 'gap', `seed ${seed}, a view of ${view.w}: one walks out at ${dx},${dy}`); continue }
        seen.add(i)
        stack.push({ x: nx, y: ny })
      }
    }
    assert.ok(west > 0.9 * SIZE, 'the plain does not reach the edge of what is laid out')
    assert.ok(gates > 0, 'no way back out')
  }
})

test('he comes home as he went: out by the gap, onto the very cells of the world, and sees nothing change', () => {
  for (const seed of SEEDS) {
    const out = worldOf(seed), { cove } = out, land = into(out, 'plains', gateOf(cove).x, cove.y), at = startOf(land)
    const go = (dx, dy) => { at.x += dx; at.y += dy; const moved = step(land, at.x, at.y); if (moved) { at.x += moved.dx; at.y += moved.dy } }
    step(land, at.x, at.y)
    // (he has seen all of the world outside)
    for (const row of out.map) for (const c of row) c.explored = c.visible = true
    // out over the plain, round whatever stands on it
    const rng = mulberry32(seed)
    for (let n = 0; n < 420; n++) {
      const [dx, dy] = isOpen(land.map, at.x - 1, at.y) && rng() < 0.8 ? [-1, 0] : [[0, 1], [0, -1], [-1, 0]].find(([ex, ey]) => isOpen(land.map, at.x + ex, at.y + ey)) ?? [1, 0]
      go(dx, dy)
    }
    assert.ok(land.folds > 3, `seed ${seed}: ${land.folds} folds`)
    // (but of the gap he is to come home by he has not seen a cell)
    const gap = land.doors.at(-1)
    for (let dy = -6; dy <= 6; dy++) for (let dx = -12; dx <= 12; dx++) assert.ok(!land.map[gap.Y - land.oy + dy][gap.X - land.ox + dx].explored, `${dx},${dy} from the new gap is seen already`)
    assert.ok(land.home <= 160, `seed ${seed}: ${land.home} paces home`)
    // and home by his track
    for (let n = 0; !land.map[at.y][at.x].wayOut; n++) {
      assert.ok(n < 400, `seed ${seed}: the track does not end`)
      const next = trackHome(land, at)
      assert.ok(next, `seed ${seed}: the track is lost`)
      go(next.x - at.x, next.y - at.y)
    }
    const { X, Y } = leadsTo(land, at.x, at.y), dx = X - out.X0 - gateOf(cove).x, dy = Y - out.Y0 - cove.y
    // (by the gate, or a step aside from the clear ground before the gap)
    assert.ok(dx === 1 && Math.abs(dy) <= 1 || dx <= 0 && dx >= -1 && Math.abs(dy) === 2, `seed ${seed}: he comes out at ${dx},${dy} from the gate`)
    assert.ok(isOpen(out.map, X - out.X0, Y - out.Y0))
    // (he has just come over its western edge, or its northern or southern one)
    for (const [ex, ey] of onScreen(PHONE, dx === 1 ? 0 : 0.5, dx === 1 ? 0.5 : dy < 0 ? 1 : 0)) assert.equal(looks(land.map[at.y + ey][at.x + ex]), looks(cellOut(out, X + ex, Y + ey)), `seed ${seed}: the cell ${ex},${ey} from him`)
    // what is drawn on those cells is the same too, to the last flower, and so is what hangs into the picture from outside it
    let drawn = 0
    for (let ey = -PHONE.h - BOX.down; ey <= PHONE.h + 1 + BOX.up; ey++) for (let ex = cove.x + 5 - gateOf(cove).x; ex <= PHONE.w + BOX.side; ex++) {
      const [x, y, wx, wy] = [at.x, at.y, X - out.X0, Y - out.Y0].map((v, i) => Math.floor(v + (i % 2 ? ey : ex)))
      const here = pictures(land.map, x, y, land.ox, land.oy), there = pictures(out.map, wx, wy, out.X0, out.Y0)
      drawn += there.length
      assert.deepEqual(here, there, `seed ${seed}: what is drawn ${ex},${ey} from him`)
    }
    assert.ok(drawn > 100)
    // and the pictures of the ground, sixteen cells to one, can be taken along
    assert.deepEqual([(X - at.x - land.ox) % 16, (Y - at.y - land.oy) % 16].map(Math.abs), [0, 0])
  }
})
// Somebody who goes about on the plain, one of eight ways at a time: where he has
// been least, and else as near the way he means to go as he can; never out.
const EIGHT = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
// Each time the land is laid anew it is looked over: nothing within REACH of him may
// have changed, no two gaps may lie over one another, and the gap that was nearest must
// be there still if it was within the tether (unless the way there would have run off
// the land laid out now); a new one is never farther than twice that, for all that he
// may have wound about in the patches.
function stroller(land, { watched = true } = {}) {
  const at = startOf(land), been = new Map()
  const look = () => Array.from({ length: (2 * REACH + 1) ** 2 }, (_, i) => { const x = at.x + i % (2 * REACH + 1) - REACH, y = at.y + Math.floor(i / (2 * REACH + 1)) - REACH; return `${looks(land.map[y][x])}|${!!land.map[y][x].wayOut}|${land.track.get(keyOf(land.ox + x, land.oy + y))?.to}` })
  const apart = (a, b) => a.X + a.form.box.x1 < b.X + b.form.box.x0 || b.X + b.form.box.x1 < a.X + a.form.box.x0 || a.Y + a.form.box.y1 < b.Y + b.form.box.y0 || b.Y + b.form.box.y1 < a.Y + a.form.box.y0
  const checked = (view, home, folds) => {
    look().forEach((c, i) => { const [dx, dy] = [i % (2 * REACH + 1) - REACH, Math.floor(i / (2 * REACH + 1)) - REACH]; if (Math.max(Math.abs(dx), Math.abs(dy)) > 1) assert.equal(c, view[i], `the cell ${dx},${dy} from him changed`) })
    land.doors.forEach((a, i) => land.doors.slice(i + 1).forEach(b => assert.ok(apart(a, b), 'two gaps lie over one another')))
    // (what he trod on the way to a gap that stays is trodden still, and no track runs through a tree)
    for (const { cells } of land.others) for (const { X, Y } of cells) if (home.trodden.has(keyOf(X, Y))) assert.ok(land.track.has(keyOf(X, Y)), 'some of the track to a gap that stays is gone')
    for (const { X, Y } of land.track.values()) assert.ok(isOpen(land.map, X - land.ox, Y - land.oy) || !land.map[Y - land.oy]?.[X - land.ox], `a track through ${land.map[Y - land.oy]?.[X - land.ox]?.overlay}`)
    if (land.folds === folds || home.far >= 100) return
    if (home.long <= TETHER - 5) {
      assert.ok(land.doors.includes(home.door), `a gap ${home.long} paces off is gone`)
      // (and one can still walk there, hardly farther than before, and by the track that led there)
      const way = pathOver(land.map, at, { x: home.door.X - land.ox + 1, y: home.door.Y - land.oy })
      assert.ok(way && way.length <= home.cells * 1.25 + 8, `there is no way to it now but one of ${way?.length} cells, and it was ${home.cells}`)
    } else assert.ok(land.home <= 2 * TETHER, `${home.long} paces home, and then ${land.home}`)
  }
  step(land, at.x, at.y)
  const go = way => {
    const ways = [0, 1, -1, 2, -2, 3, -3, 4].map(turn => EIGHT[(way + turn + 16) % 8]).map(([dx, dy]) => [at.x + dx, at.y + dy])
      .filter(([x, y]) => isOpen(land.map, x, y) && isOpen(land.map, x, at.y) && isOpen(land.map, at.x, y) && !land.map[y][x].wayOut)
      .map(([x, y]) => ({ x, y, times: been.get(keyOf(land.ox + x, land.oy + y)) ?? 0 }))
    const { x, y, times } = ways.reduce((a, b) => b.times < a.times ? b : a)
    been.set(keyOf(land.ox + x, land.oy + y), times + 1)
    at.x = x; at.y = y
    // (the step that takes him past the patch he is in: the land is laid anew)
    const due = watched && Math.max(Math.abs(land.ox + x - land.here.X), Math.abs(land.oy + y - land.here.Y)) > REACH, view = due && look(), folds = land.folds
    const door = land.exit, across = due && pathOver(land.map, at, { x: land.door.X - land.ox + 1, y: land.door.Y - land.oy })
    const home = { cells: across?.length, trodden: due && new Set(land.track.keys()), door: land.door, long: land.home + 1, far: Math.max(Math.abs(door.X - land.ox - x), Math.abs(door.Y - land.oy - y)) }
    const moved = step(land, x, y)
    if (moved) { at.x += moved.dx; at.y += moved.dy; if (watched) checked(view, home, folds) }
    return !!moved
  }
  for (let n = 0; n < 40; n++) go(4)
  return { at, go }
}

test('however his track winds, the way home by it never runs off the land that is laid out', () => {
  // (each of these walks once lost it, at the last step: he had wound about so much that no
  // new way was any shorter; the last two went by another gap, still standing, and it was in the way)
  const out = worldOf(11), { cove } = out
  for (const [view, seed, turns, steps] of [[PHONE, 44, 0.02, 386], [PHONE, 139, 0.12, 407], [TABLET, 82, 0.02, 106], [TABLET, 38, 0.05, 252], [DESK, 73, 0.05, 316], [PHONE, 169, 0.05, 1052], [DESK, 74, 0.12, 891]]) {
    const land = into(out, 'plains', gateOf(cove).x, cove.y, { view, seed }), me = stroller(land), rng = mulberry32(seed)
    for (let n = 0, k = 4; n < steps; n++) {
      if (rng() < turns) k = Math.floor(rng() * 8)
      if (me.go(k)) assert.ok(trackHome(land, me.at), `a view of ${view.w}, seed ${seed}: the track home is gone after ${n + 1} steps`)
    }
  }
})

test('if ever there is no way out left at all, one is laid for him, and he comes upon it', () => {
  const out = worldOf(11), { cove } = out
  for (const endless of ['plains', 'woods']) {
    const at0 = endless === 'plains' ? [gateOf(cove).x, cove.y] : [cove.x, cove.y + cove.outer]
    if (endless === 'woods') fell(out.map, ...at0)
    const land = into(out, endless, ...at0), at = startOf(land)
    step(land, at.x, at.y)
    for (const row of land.map) for (const c of row) delete c.wayOut
    for (const l of land.laid.values()) delete l.out
    for (let n = 0; n < 160; n++) {
      at.y += endless === 'plains' ? 0 : -1; at.x += endless === 'plains' ? -1 : 0
      Object.assign(land.map[at.y][at.x], { tile: TILE.FLOOR, overlay: null })
      const moved = step(land, at.x, at.y)
      if (moved) { at.x += moved.dx; at.y += moved.dy }
    }
    assert.ok(land.folds > 0, `${endless}: none was`)
    assert.ok(land.map[land.exit.Y - land.oy][land.exit.X - land.ox].wayOut && land.home > 0 && land.home < 130, `${endless}: ${land.home} steps home`)
    if (endless === 'plains') assert.ok(trackHome(land, at), 'and no track leads there')
  }
})

test('on any screen, whichever way he goes, he is never far from home', () => {
  const out = worldOf(11), { cove } = out
  for (const view of [PHONE, TABLET, DESK]) for (let k = 0; k < 8; k++) for (const seed of [1, 8]) {
    const land = into(out, 'plains', gateOf(cove).x, cove.y, { view, seed }), { go } = stroller(land, { watched: false }), rng = mulberry32(seed), homes = []
    for (let n = 0; n < 500; n++) { go(rng() < 0.15 ? Math.floor(rng() * 8) : k); if (n > 250) homes.push(land.home) }
    homes.sort((a, b) => a - b)
    // (from the east he goes round the wood by the gap, which opens to the west)
    const [mostly, atMost] = EIGHT[k][0] > 0 ? [160, 210] : [130, 170]
    assert.ok(homes[homes.length >> 1] <= mostly && homes.at(-1) <= atMost, `a view of ${view.w}, heading ${EIGHT[k]}, seed ${seed}: ${homes[homes.length >> 1]} paces home, ${homes.at(-1)} at worst`)
  }
})
// The next cell of the shortest way home over the track and the door's own ground.
function trackHome(land, from) {
  const key = (x, y) => keyOf(land.ox + x, land.oy + y), on = (x, y) => isOpen(land.map, x, y) && (land.track.has(key(x, y)) || land.laid.get(key(x, y))?.walk)
  const came = new Map([[key(from.x, from.y), null]]), queue = [{ ...from }]
  for (const c of queue) {
    if (land.map[c.y][c.x].wayOut) { let at = c; while (came.get(key(at.x, at.y)) && came.get(key(at.x, at.y)) !== queue[0]) at = came.get(key(at.x, at.y)); return at }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c.x + dx, y = c.y + dy; if (on(x, y) && !came.has(key(x, y))) { came.set(key(x, y), c); queue.push({ x, y }) } }
  }
  return null
}

// What the look puts on map cell (x, y), counted from the cell's corner.
const pictures = (map, x, y, ox, oy) => {
  const { X, Y } = tileOf(map, x, y, ox, oy)
  return sceneryOf(LOOKS.townstone, artOf(map), x, y, X, Y, 1).map(it => `${it.pic} ${it.x - x * 16},${it.y - y * 16} ${it.flip} ${it.under}`)
}

// Every cell of the ring that open ground outside lies against, its tree felled as he would.
function* breaches(out) {
  const { map, cove } = out
  for (let dy = -cove.outer; dy <= cove.outer; dy++) for (let dx = -cove.outer; dx <= cove.outer; dx++) {
    if (sideOf(cove, dx, dy) !== 'ring') continue
    const x = cove.x + dx, y = cove.y + dy
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => sideOf(cove, dx + ex, dy + ey) === 'out' && isOpen(map, x + ex, y + ey))) yield { dx, dy, x, y }
  }
}
const fell = (map, x, y) => { const t = resolveHarvest(map, x, y); while (!isOpen(map, x, y)) assert.ok(!harvest(map, t.x, t.y, { chop: 2 }).keeps, 'a tree that stands') }

// Is what lies at (cx, cy) from the middle of the C on its far side from (dx, dy)?
const isBehind = (dx, dy, cx, cy) => cx * dx + cy * dy < -0.3 * Math.hypot(cx, cy) * Math.hypot(dx, dy)

test('hacking in, only the meadow changes, and that to a wood', () => {
  for (const view of [PHONE, WIDE]) for (const seed of SEEDS) {
    let n = 0
    for (const { dx, dy, x, y } of breaches(worldOf(seed))) {
      if (n++ % 9) continue
      const out = worldOf(seed), { cove } = out
      fell(out.map, x, y)
      const land = into(out, 'woods', x, y, { view })
      for (const [X, Y] of onScreen(view, out.X0 + x + 0.5, out.Y0 + y + 0.5)) {
        const side = sideOf(cove, X - out.X0 - cove.x, Y - out.Y0 - cove.y), c = cellIn(land, X, Y)
        // (and what lies behind it, past the far side of the C, if that is on his screen)
        if (side === 'out' && isBehind(dx, dy, X - out.X0 - cove.x, Y - out.Y0 - cove.y)) continue
        if (side === 'in') assert.ok(!isOpen(land.map, X - land.ox, Y - land.oy) && /tree/.test(c.overlay), `seed ${seed}: open ground where the meadow was`)
        else assert.equal(looks(c), looks(cellOut(out, X, Y)), `seed ${seed}: the cell ${X - out.X0 - x},${Y - out.Y0 - y} from him, ${side}`)
      }
    }
    assert.ok(n > 15, `seed ${seed}: only ${n} places to hack in`)
  }
})

test('out of the wood again he gets where he came in, and sees nothing change that is outside; nowhere else does an axe take him out', () => {
  for (const view of [PHONE, WIDE]) for (const seed of [...SEEDS.slice(0, 3), 7, 21]) {
    let n = 0
    for (const { dx, dy, x, y } of breaches(worldOf(seed))) {
      if (n++ % 9) continue
      const out = worldOf(seed), { cove } = out
      fell(out.map, x, y)
      const land = into(out, 'woods', x, y, { view }), at = (x, y) => [x + out.X0 - land.ox, y + out.Y0 - land.oy]
      const ring = []
      for (let ey = -cove.outer; ey <= cove.outer; ey++) for (let ex = -cove.outer; ex <= cove.outer; ex++) if (sideOf(cove, ex, ey) === 'ring') ring.push([cove.x + ex, cove.y + ey])
      // he has his axe to every tree of the ring
      for (const [tx, ty] of ring) { const t = resolveHarvest(land.map, ...at(tx, ty)); for (let i = 0; t && i < 20; i++) harvest(land.map, t.x, t.y, { chop: 5 }) }
      // wherever he comes out then, through the ring and by the gap
      const seen = new Set([`${x},${y}`]), exits = [], queue = [[x, y]]
      for (const [cx, cy] of queue) for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = [cx + ex, cy + ey], m = at(...c)
        if (seen.has(c.join()) || !isOpen(land.map, ...m)) continue
        seen.add(c.join())
        ;(land.map[m[1]][m[0]].wayOut ? exits : queue).push(c)
      }
      assert.ok(exits.length > 0, `seed ${seed}: in at ${dx},${dy}, and no way back`)
      for (const [ex, ey] of exits) for (const [X, Y] of onScreen(view, out.X0 + ex + 0.5, out.Y0 + ey + 0.5))
        // (what lies past the far side of the C is behind the meadow, and that is a wood in there)
        if (sideOf(cove, X - out.X0 - cove.x, Y - out.Y0 - cove.y) === 'out' && !isBehind(dx, dy, X - out.X0 - cove.x, Y - out.Y0 - cove.y)) assert.equal(looks(cellIn(land, X, Y)), looks(cellOut(out, X, Y)), `seed ${seed}, a view of ${view.w}: in at ${dx},${dy}, out ${ex - x},${ey - y} from there, the cell ${X - out.X0 - ex},${Y - out.Y0 - ey} from him`)
    }
  }
})

test('nobody hacks his way to the meadow, or through: towards it and straight on there is wood without end', () => {
  for (const seed of SEEDS.slice(0, 4)) for (const view of [PHONE, DESK]) {
    let n = 0
    for (const { dx, dy, x, y } of breaches(worldOf(seed))) {
      if (n++ % 11) continue
      const out = worldOf(seed)
      fell(out.map, x, y)
      const land = into(out, 'woods', x, y, { view }), at = startOf(land)
      step(land, at.x, at.y)
      // to the middle of the C, a step to a side at a time, and as far again, and on
      const far = Math.abs(dx) + Math.abs(dy)
      let along = 0
      for (let i = 0; i < 90; i++) {
        const byX = Math.abs(dx) * (i + 1) / far > along + 0.5 || !dy
        if (byX) along++
        const [ex, ey] = byX ? [-Math.sign(dx), 0] : [0, -Math.sign(dy)]
        const nx = at.x + ex, ny = at.y + ey
        if (!isOpen(land.map, nx, ny)) { assert.ok(resolveHarvest(land.map, nx, ny), `${land.map[ny][nx].overlay} is no tree`); fell(land.map, nx, ny); step(land, at.x, at.y) }
        at.x = nx; at.y = ny
        assert.ok(!land.map[ny][nx].wayOut, `seed ${seed}: in at ${dx},${dy} and out again after ${i + 1} steps straight on`)
        const moved = step(land, nx, ny)
        if (moved) { at.x += moved.dx; at.y += moved.dy }
      }
      assert.ok(land.home > 60 && land.home <= 130, `seed ${seed}, in at ${dx},${dy}: ${land.home} steps home`)
    }
  }
})

test('a step back from where he hacked in he is outside again, on the cell he came from', () => {
  const out = worldOf(11)
  for (const { dx, dy, x, y } of breaches(worldOf(11))) {
    const back = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([ex, ey]) => sideOf(out.cove, dx + ex, dy + ey) === 'out' && isOpen(out.map, x + ex, y + ey))
    // (a step to the side may be the far side of nothing: any step out is onto its own cell)
    const land = into(out, 'woods', x, y), at = startOf(land)
    assert.ok(land.map[at.y + back[1]][at.x + back[0]].wayOut, `in at ${dx},${dy}, a step back is no way out`)
    assert.deepEqual(leadsTo(land, at.x + back[0], at.y + back[1]), { X: out.X0 + x + back[0], Y: out.Y0 + y + back[1] })
    assert.equal(leadsTo(land, at.x, at.y), null)
  }
})

test('a tree of the world outside felled from inside is felled there', () => {
  const out = worldOf(11), { cove } = out
  // (one stands three cells off, south-east of where he steps in)
  Object.assign(out.map[cove.y + 3][gateOf(cove).x + 3], { tile: TILE.WALL, overlay: 'ow_tree_small' })
  const land = into(out, 'plains', gateOf(cove).x, cove.y), at = startOf(land), tree = { x: at.x + 3, y: at.y + 3 }
  step(land, at.x, at.y)
  assert.ok(!isOpen(land.map, tree.x, tree.y))
  const { X, Y } = leadsTo(land, tree.x, tree.y)
  fell(land.map, tree.x, tree.y)
  step(land, at.x, at.y)
  assert.ok(isOpen(out.map, X - out.X0, Y - out.Y0), 'it still stands outside')
  assert.equal(looks(out.map[Y - out.Y0][X - out.X0]), looks(land.map[tree.y][tree.x]), 'and looks the same')
  assert.deepEqual(leadsTo(land, tree.x, tree.y), { X, Y }, 'where it stood is outside')
})

test('from the plain no axe takes him out through the trees round the gap', () => {
  for (const view of [PHONE, DESK]) for (const seed of SEEDS.slice(0, 4)) {
    const out = worldOf(seed), { cove } = out, land = into(out, 'plains', gateOf(cove).x, cove.y, { view }), [{ form }] = land.doors
    const gate = { x: gateOf(cove).x + out.X0 - land.ox, y: cove.y + out.Y0 - land.oy }
    let struck = 0
    for (const { dx, dy, out: leads } of form.cells) {
      const t = !leads && !isOpen(land.map, gate.x + dx, gate.y + dy) && resolveHarvest(land.map, gate.x + dx, gate.y + dy)
      if (!t) continue
      for (let i = 0; i < 20; i++) assert.equal(harvest(land.map, t.x, t.y, { chop: 5 }).felled, false, `the tree ${dx},${dy} from the gate falls`)
      struck++
    }
    assert.ok(struck > 300)
  }
})

test('what he felled outside from the one gap lies felled at the next', () => {
  const out = worldOf(11), { cove } = out
  Object.assign(out.map[cove.y + 3][gateOf(cove).x + 3], { tile: TILE.WALL, overlay: 'ow_tree_small' })
  const land = into(out, 'plains', gateOf(cove).x, cove.y), at = startOf(land)
  step(land, at.x, at.y)
  fell(land.map, at.x + 3, at.y + 3)
  step(land, at.x, at.y)
  for (let n = 0; n < 200; n++) { at.x--; Object.assign(land.map[at.y][at.x], { tile: TILE.FLOOR, overlay: null }); const moved = step(land, at.x, at.y); if (moved) { at.x += moved.dx; at.y += moved.dy } }
  const door = land.doors.at(-1), x = door.X - land.ox + 3, y = door.Y - land.oy + 3
  assert.ok(land.folds > 0 && land.map[y][x].wayOut)
  assert.ok(isOpen(land.map, x, y), `${land.map[y][x].overlay} stands there again`)
  // (and one may walk out over it)
  assert.ok(land.laid.get(keyOf(door.X + 3, door.Y + 3)).walk)
})

test('a land nobody has drawn yet has no news for whoever keeps pictures of it', () => {
  const out = worldOf(11), { cove } = out
  for (const endless of ['plains', 'woods']) assert.equal(tileVersion(into(out, endless, gateOf(cove).x, cove.y + (endless === 'woods' ? 3 : 0)).map), 0)
})

test('it is drawn with the pictures of the world outside, and never sees past what is kept still', () => {
  const out = worldOf(11), land = into(out, 'plains', gateOf(out.cove).x, out.cove.y, { view: { w: 60, h: 40 } })
  assert.equal(land.scenery, 1)
  assert.equal((land.ox - out.X0) % 16, 0)
  assert.equal((land.oy - out.Y0) % 16, 0)
  // however wide the screen, no more of the outside is copied than anybody sees
  for (const [, c] of land.laid) if (c.out) assert.ok(Math.abs(c.X - out.X0 - gateOf(out.cove).x) <= REACH + 10 && Math.abs(c.Y - out.Y0 - out.cove.y) <= REACH + 10)
})
