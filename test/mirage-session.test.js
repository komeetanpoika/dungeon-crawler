// The mirage's switch (renderer/pocket/mirage-session.js): the map is
// swapped where only sand is in view, the sand in view is carried across,
// and the way back retraces the way in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makePocket, enterPocket, tickPocket, pocketWhere, sceneryAt } from '../renderer/pocket/session.js'
import { mirageTopology, boxFor, DESERT, SPAWN, PAD, HYST, BAND, STEP, OUTSIDE } from '../renderer/pocket/mirage.js'
import { makeParty } from '../renderer/systems/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const DEEP = 240                                   // a small deep: quick to build
const SMALL = { w: 1024, h: 693 }, WIDE = { w: 1920, h: 1080 }
const mk = () => makePocket({ topology: mirageTopology({ deep: DEEP }) })
const put = (b, x, y) => { b.x = x; b.y = y; b.px = x * 32 + 16; b.py = y * 32 + 16 }
function start(p) {
  const s = mkState(mkHero())
  s.party = makeParty(s.player)
  enterPocket(s, p)
  tickPocket(s, p, SMALL)
  return s
}
// walk east along the spawn's row until the maps switch; the outside cell he switched on
function walkIn(s, p, view = SMALL) {
  for (let x = s.player.x + 1; x < OUTSIDE; x++) {
    put(s.player, x, SPAWN.y)
    const r = tickPocket(s, p, view)
    if (r.switched) return { at: { x, y: SPAWN.y }, r }
  }
  return null
}
// walk straight back west until the maps switch: how many steps, and what the tick said
function backOut(s, p, view = SMALL) {
  for (let k = 1; k <= HYST + 5; k++) {
    put(s.player, s.player.x - 1, s.player.y)
    const r = tickPocket(s, p, view)
    if (r.switched) return { k, r }
  }
  return null
}
const look = c => `${c.tile}|${c.skin}|${c.overlay ?? ''}|${!!c.explored}`
// every cell of the window's box round the hero looks the same on both maps
function boxAlike(s, p, view, off) {
  const box = boxFor(view), h = s.player, onDeep = s.map === p.inside.map
  let n = 0
  for (let ry = -box.u; ry <= box.d; ry++) for (let rx = -box.l; rx <= box.r; rx++) {
    const hx = h.x + rx, hy = h.y + ry
    const d = onDeep ? p.inside.map[hy][hx] : p.inside.map[hy + off.dy][hx + off.dx]
    const o = onDeep ? p.outside.map[hy - off.dy][hx - off.dx] : p.outside.map[hy][hx]
    assert.ok(look(d) === look(o), `the cell ${rx},${ry} from him: ${look(d)} in the deep, ${look(o)} outside`)
    n++
  }
  return n
}

test('the mirage is a pocket of its own kind, the hero at its spawn outside', () => {
  const p = mk(), s = start(p)
  assert.equal(p.kind, 'mirage')
  assert.ok(s.map === p.outside.map)
  assert.deepEqual([s.player.x, s.player.y], [SPAWN.x, SPAWN.y])
  assert.equal(p.where, 'outside')
  assert.equal(pocketWhere(s, p).inside, false)
})

test('walking onto the sand switches nothing until only sand is in view; then the deep is under him, just inside its west rim', () => {
  const p = mk(), s = start(p), T = p.topology, box = boxFor(SMALL)
  const { at, r } = walkIn(s, p)
  assert.equal(r.switched, 'in')
  assert.ok(T.core(at.x, at.y, box) && !T.core(at.x - 1, at.y, box), 'on the first cell of the core')
  assert.ok(at.x > DESERT.cx - DESERT.r + box.l, 'well onto the sand')
  assert.ok(s.map === p.inside.map)
  assert.equal(p.where, 'inside')
  assert.ok(s.player.x >= PAD && s.player.x < PAD + STEP, `x ${s.player.x}`)
  assert.deepEqual([r.dx, r.dy], [s.player.x - at.x, s.player.y - at.y])
  // a whole number of the tile cache's chunks, and the cells that are the
  // same on both maps named for it: the chunks on screen are carried along
  assert.ok(r.dx % STEP === 0 && r.dy % STEP === 0, `${r.dx},${r.dy}`)
  assert.deepEqual(r.keep, { x0: s.player.x - box.l, y0: s.player.y - box.u, x1: s.player.x + box.r, y1: s.player.y + box.d })
  assert.equal(s.player.px, s.player.x * 32 + 16)
  assert.equal(tickPocket(s, p, SMALL).switched, null)
  const w = pocketWhere(s, p)
  assert.ok(w.inside && w.X < DESERT.cx)
})

test('at the switch the window\'s box is the same on both maps, what he has seen included', () => {
  const p = mk(), s = start(p)
  // he has seen the sand he walked over
  for (let x = DESERT.cx - DESERT.r - 6; x < DESERT.cx; x++) for (let dy = -6; dy <= 6; dy++) p.outside.map[SPAWN.y + dy][x].explored = true
  const { r } = walkIn(s, p)
  const n = boxAlike(s, p, SMALL, r)
  assert.ok(n > 1000)
  assert.ok(p.inside.map[s.player.y][s.player.x - 3].explored, 'the sand behind him is remembered in the deep')
})

test('the scenery of a carried cell stands where it stood: the same tuft on both maps', () => {
  const p = mk(), s = start(p)
  const outside = sceneryAt(p)
  assert.equal(outside(100, 100).offX, 0)
  const { at, r } = walkIn(s, p)
  const offAt = sceneryAt(p), h = s.player
  assert.ok(offAt === outside, 'one function on both maps: the tile cache keeps its chunks across the switch')
  // a carried cell answers its outside cell's own place
  const o = offAt(h.x - 4, h.y + 2)
  assert.deepEqual([h.x - 4 + o.offX, h.y + 2 + o.offY], [at.x - 4, at.y + 2])
  // a cell of the deep's own stands far from the outside's
  const far = offAt(h.x + 100, h.y)
  assert.ok(far.offX > 10000)
})

test('turning round at the switch: he is outside again a few steps back, where those steps lead', () => {
  const p = mk(), s = start(p)
  const { at } = walkIn(s, p)
  const q = { x: s.player.x, y: s.player.y }
  const { k, r } = backOut(s, p)
  assert.equal(r.switched, 'out')
  assert.ok(k >= HYST + 1 && k <= HYST + 4, `out after ${k} steps back, not at the first`)
  assert.ok(s.map === p.outside.map)
  assert.ok(r.keep && r.dx % STEP === 0, 'carried on the way out too')
  assert.deepEqual([s.player.x, s.player.y], [at.x - k, at.y])
  boxAlike(s, p, SMALL, { dx: -r.dx, dy: -r.dy })
  assert.equal(tickPocket(s, p, SMALL).switched, null)
  // and in again: the same cell of the deep as before
  for (let j = k - 1; j >= 1; j--) { put(s.player, at.x - j, at.y); assert.equal(tickPocket(s, p, SMALL).switched, null) }
  put(s.player, at.x, at.y)
  assert.equal(tickPocket(s, p, SMALL).switched, 'in')
  assert.deepEqual([s.player.x, s.player.y], [q.x, q.y])
})

test('across the deep and out on its east side: he stands east of the desert\'s middle, and no land has changed', () => {
  const p = mk(), s = start(p), T = p.topology
  const land = []
  for (let y = 0; y < OUTSIDE; y++) for (let x = 0; x < OUTSIDE; x++) if (!T.plain(x, y)) land.push([x, y, look(p.outside.map[y][x])])
  walkIn(s, p)
  const y = s.player.y
  put(s.player, PAD + DEEP - 1, y); assert.equal(tickPocket(s, p, SMALL).switched, null)
  // he walks on east past the rim: out within a chunk's walk, at a step that fits the tile cache
  let r = null, steps = 0
  for (; steps < HYST + STEP + 2 && !r?.switched; steps++) { put(s.player, s.player.x + 1, y); r = tickPocket(s, p, SMALL) }
  assert.equal(r.switched, 'out')
  assert.ok(steps > HYST, `not before he is past the rim (${steps} steps)`)
  assert.ok(r.keep && r.dx % STEP === 0 && r.dy % STEP === 0, `carried (${r.dx},${r.dy})`)
  assert.ok(s.map === p.outside.map)
  assert.ok(s.player.x > DESERT.cx, `east of the middle (${s.player.x})`)
  assert.ok(!T.core(s.player.x, s.player.y, boxFor(SMALL)))
  boxAlike(s, p, SMALL, { dx: -r.dx, dy: -r.dy })
  for (const [x, yy, was] of land) assert.ok(look(p.outside.map[yy][x]) === was, `land at ${x},${yy}`)
})

test('a thing near him crosses with him; a thing far off stays with its map', () => {
  const p = mk(), s = start(p)
  const near = { type: 'item', x: 0, y: SPAWN.y + 2 }, far = { type: 'item', x: SPAWN.x + 3, y: SPAWN.y }
  put(far, far.x, far.y)
  s.entities.push(far)
  // the near thing lies a few tiles behind where he will switch
  const probe = mk(), ps = start(probe), at = walkIn(ps, probe).at
  put(near, at.x - 5, at.y + 2)
  s.entities.push(near)
  const { r } = walkIn(s, p)
  assert.ok(s.entities.includes(near) && !s.entities.includes(far))
  assert.deepEqual([near.x, near.y, near.px], [at.x - 5 + r.dx, at.y + 2 + r.dy, (at.x - 5 + r.dx) * 32 + 16])
  assert.ok(p.kept.outside.includes(far))
  // back out: the far thing is there again
  assert.equal(backOut(s, p).r.switched, 'out')
  assert.ok(s.entities.includes(far) && s.entities.includes(near))
  assert.deepEqual([near.x, near.y], [at.x - 5, at.y + 2])
  assert.deepEqual([far.x, far.y], [SPAWN.x + 3, SPAWN.y])
})

test('a thing carried in and left by the rim is back on the outside once he has walked away from it', () => {
  const p = mk(), s = start(p)
  const probe = mk(), ps = start(probe), at = walkIn(ps, probe).at
  const thing = { type: 'item', x: 0, y: 0 }
  put(thing, at.x - 8, at.y)
  s.entities.push(thing)
  walkIn(s, p)
  assert.ok(s.entities.includes(thing))
  put(s.player, s.player.x + 10, s.player.y); tickPocket(s, p, SMALL)
  assert.ok(s.entities.includes(thing), 'still in view: it stays')
  put(s.player, s.player.x + 80, s.player.y); tickPocket(s, p, SMALL)
  assert.ok(!s.entities.includes(thing) && p.kept.outside.includes(thing))
  assert.deepEqual([thing.x, thing.y, thing.px], [at.x - 8, at.y, (at.x - 8) * 32 + 16])
})

test('a thing that lay ahead of him, where the outside is already the deep, stays in the deep', () => {
  const p = mk(), s = start(p)
  const probe = mk(), ps = start(probe), at = walkIn(ps, probe).at
  const thing = { type: 'item', x: 0, y: 0 }
  put(thing, at.x + 2, at.y)                         // a core cell: nobody stands there on the outside
  s.entities.push(thing)
  walkIn(s, p)
  const dropped = { type: 'item', x: 0, y: 0 }
  put(dropped, s.player.x + 1, s.player.y + 1)       // and one he drops in the deep
  s.entities.push(dropped)
  put(s.player, s.player.x + 90, s.player.y); tickPocket(s, p, SMALL)
  assert.ok(s.entities.includes(thing) && s.entities.includes(dropped))
})

test('a wider window switches further in', () => {
  const a = mk(), sa = start(a), b = mk(), sb = start(b)
  const wide = walkIn(sb, b, WIDE), small = walkIn(sa, a, SMALL)
  assert.ok(wide.at.x > small.at.x)
  boxAlike(sb, b, WIDE, wide.r)
})

test('the deep: level sand with nothing standing on it for a band in from the rim, dunes and landmarks beyond; the outside\'s sand bare', () => {
  const p = mk(), T = p.topology
  let dunes = 0
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) {
    const c = p.inside.map[y][x], d = T.rimDepth(x, y)
    if (d < BAND) {
      assert.ok(/^ow_sand_ripple_/.test(c.skin), `level sand at ${x},${y} (${c.skin})`)
      assert.ok(!c.overlay, `nothing stands at ${x},${y}`)
    } else if (/^ow_(dune|sand_shade|sand_slip)_/.test(c.skin)) dunes++
  }
  assert.ok(dunes > 500, `${dunes} dune cells past the band`)
  assert.ok(p.inside.landmarks.every(l => T.rimDepth(l.x, l.y) >= BAND))
  for (let y = 0; y < OUTSIDE; y++) for (let x = 0; x < OUTSIDE; x++) if (T.plain(x, y)) {
    const c = p.outside.map[y][x]
    assert.ok(/^ow_sand_ripple_/.test(c.skin) && !c.overlay, `bare sand at ${x},${y} (${c.skin} ${c.overlay ?? ''})`)
  }
})

// The switch frame is to be a frame like any other: what a new map costs
// the game the first time (its path grid, the followers' fields, a sweep of
// every cell's `visible`) is paid when the maps are built, or not at all.
test('both maps have their path grids from the start', () => {
  const p = mk()
  assert.ok(p.outside.map._nav && p.inside.map._nav)
  assert.ok(p.inside.map._navWard === p.inside.map._nav || p.inside.map._navWard)
})

test('each map keeps the followers\' fields: a switch hands the game the arrived map\'s own, made beforehand', () => {
  const p = mk(), s = start(p)
  const mine = { x: 1, y: 1, nav: p.outside.map._nav, field: { dist: new Float64Array(1) } }, slots = [null, { nav: p.outside.map._nav }]
  s._partyField = mine; s._slotFields = slots
  walkIn(s, p)
  const nav = p.inside.map._nav
  assert.ok(s._partyField && s._partyField !== mine && s._partyField.nav === nav, 'the deep\'s field')
  assert.equal(s._partyField.field.dist.length, nav.w * nav.h)
  assert.ok(Array.isArray(s._partyField.field.touched), 'one that is filled again in place')
  assert.ok(s._slotFields.filter(Boolean).length >= 2 && s._slotFields.every(c => !c || c.nav === nav))
  const deep = s._partyField
  backOut(s, p)
  assert.ok(s._partyField === mine && s._slotFields === slots, 'and the outside\'s own on the way back')
  walkIn(s, p)
  assert.ok(s._partyField === deep)
})

test('sight: the map left holds no lit cell, and the bodies know the map arrived at, so it is not swept', () => {
  const p = mk(), s = start(p)
  const probe = mk(), at = walkIn(start(probe), probe).at
  for (let x = s.player.x + 1; x < at.x; x++) { put(s.player, x, SPAWN.y); tickPocket(s, p, SMALL) }
  const out = p.outside.map, lit = [out[at.y][at.x], out[at.y][at.x - 1], out[at.y - 2][at.x + 3]]
  for (const c of lit) c.visible = true
  s.player._fovLit = lit; s.player._fovLitMap = out; s.player._fovMap = out
  put(s.player, at.x, at.y)
  assert.equal(tickPocket(s, p, SMALL).switched, 'in')
  assert.ok(lit.every(c => !c.visible), 'nothing lit is left behind')
  assert.ok(s.player._fovLitMap === s.map && s.player._fovLit.length === 0, 'the new map needs no sweep')
  assert.ok(s.player._fovMap !== s.map, 'and sight is worked out again')
  const h = s.player
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) assert.ok(!s.map[h.y + dy][h.x + dx].visible)
})
