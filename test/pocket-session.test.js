// The pocket's gate switch (renderer/pocket/session.js): the maps swap at
// the gap lines with the party carried across, the inside is built once,
// and a topology's seam moves the party.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makePocket, enterPocket, tickPocket, pocketWhere, sceneryAt } from '../renderer/pocket/session.js'
import { VIEW } from '../renderer/pocket/topology.js'
import { GATES, gateCell } from '../renderer/pocket/layout.js'
import { makeParty, joinMember } from '../renderer/systems/party.js'
import { TILE } from '../renderer/systems/entities.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const P = makePocket()   // the outside is built once for the file; each test gets its own pocket over it
const fresh = () => ({ ...P, inside: null, where: 'outside', last: null, gate: null })
const put = (b, x, y) => { b.x = x; b.y = y; b.px = x * 32 + 16; b.py = y * 32 + 16 }
function stateOn(p, x, y) {
  const s = mkState(mkHero())
  s.party = makeParty(s.player)
  enterPocket(s, p)
  put(s.player, x, y)
  tickPocket(s, p)      // the first look: where he stands, no switch
  return s
}
const archerOf = s => joinMember(s, 'ranged')
const west = gateCell(GATES[0]), south = gateCell(GATES[1])
const gateIn = (p, id) => p.topology.gates.find(g => g.id === id)

test('enterPocket puts the outside map up and the hero at the spawn', () => {
  const p = fresh(), s = mkState(mkHero())
  enterPocket(s, p)
  assert.ok(s.map === p.outside.map)
  assert.deepEqual([s.player.x, s.player.y], [p.outside.spawn.x, p.outside.spawn.y])
  assert.equal(s.pocket, true)
  assert.equal(s.cave, null)
})

test('walking through the west gap switches in, onto the matching patch cell', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  assert.equal(tickPocket(s, p).switched, null)
  put(s.player, west.X, west.Y)
  const r = tickPocket(s, p)
  assert.equal(r.switched, 'in')
  assert.ok(s.map === p.inside.map)
  const w = gateIn(p, 'west')
  assert.deepEqual([s.player.x, s.player.y], [w.inside.x, w.inside.y])
  assert.deepEqual([r.dx, r.dy], [-w.offset.dx, -w.offset.dy])
  assert.equal(p.where, 'inside')
})

test('crossing back and forth switches once per crossing', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  put(s.player, west.X, west.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.equal(tickPocket(s, p).switched, null)                     // standing in the gap: nothing more
  put(s.player, s.player.x - 1, s.player.y)                          // a step back out
  assert.equal(tickPocket(s, p).switched, 'out')
  assert.ok(s.map === p.outside.map)
  assert.deepEqual([s.player.x, s.player.y], [west.X - 1, west.Y])
  assert.equal(tickPocket(s, p).switched, null)
  put(s.player, west.X, west.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
})

test('the inside is built once and the other gate lands in its own patch', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  put(s.player, west.X, west.Y); tickPocket(s, p)
  const inside = p.inside
  put(s.player, s.player.x - 1, s.player.y); tickPocket(s, p)
  put(s.player, south.X, south.Y + 1); tickPocket(s, p)
  put(s.player, south.X, south.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.ok(p.inside === inside)
  const sg = gateIn(p, 'south')
  assert.deepEqual([s.player.x, s.player.y], [sg.inside.x, sg.inside.y])
  assert.equal(p.gate, 'south')
})

test('the inside is built with the pocket, so the switch at a gate builds nothing', () => {
  assert.ok(P.inside?.map, 'makePocket built it')
  const p = { ...P, where: 'outside', last: null, gate: null }, s = stateOn(p, west.X - 1, west.Y)
  put(s.player, west.X, west.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.ok(s.map === P.inside.map)
})

test('what he saw and felled outside is so in the copies, and what he did inside comes back out', () => {
  const p = { ...P, where: 'outside', last: null, gate: null }, s = stateOn(p, west.X - 1, west.Y)
  const w = gateIn(p, 'west'), sg = gateIn(p, 'south')
  const outAt = (X, Y) => p.outside.map[Y][X], inAt = (g, X, Y) => p.inside.map[Y - g.offset.dy][X - g.offset.dx]
  // seen and felled outside, after the inside was built: by the west gate and by the south one
  const seen = outAt(west.X - 6, west.Y + 2), felled = outAt(west.X - 5, west.Y - 3), far = outAt(south.X + 2, south.Y + 7)
  const before = [seen, felled, far].map(c => ({ ...c }))
  try {
    seen.explored = true; far.explored = true
    felled.overlay = 'ow_stump'; felled.tile = TILE.FLOOR
    put(s.player, west.X, west.Y)
    assert.equal(tickPocket(s, p).switched, 'in')
    const seenIn = inAt(w, west.X - 6, west.Y + 2), felledIn = inAt(w, west.X - 5, west.Y - 3), farIn = inAt(sg, south.X + 2, south.Y + 7)
    assert.ok(seenIn !== seen, 'the copy keeps cells of its own')
    assert.equal(seenIn.explored, true)
    assert.equal(seenIn.visible, false)
    assert.equal(felledIn.overlay, 'ow_stump'); assert.equal(felledIn.tile, TILE.FLOOR)
    assert.equal(farIn.explored, true, 'the other gate\'s copy too')
    // inside he sees more of the copy, by the south gate; out by the west gate
    const more = inAt(sg, south.X - 3, south.Y + 5)
    more.explored = true; more.visible = true
    put(s.player, s.player.x - 1, s.player.y)
    assert.equal(tickPocket(s, p).switched, 'out')
    const moreOut = outAt(south.X - 3, south.Y + 5)
    assert.equal(moreOut.explored, true)
    assert.equal(moreOut.visible, false)
    moreOut.explored = false
  } finally {
    for (const [i, c] of [seen, felled, far].entries()) { for (const k of Object.keys(c)) delete c[k]; Object.assign(c, before[i]) }
  }
})

test('followers keep their offsets in the copy', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  const archer = archerOf(s)
  put(archer, west.X - 3, west.Y)
  put(s.player, west.X, west.Y); tickPocket(s, p)
  assert.deepEqual([archer.x - s.player.x, archer.y - s.player.y], [-3, 0])
  assert.equal(archer.px, archer.x * 32 + 16)
})

test('a follower outside the copy lands on a walkable cell', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  const archer = archerOf(s)
  put(archer, west.X - VIEW.w - 16, west.Y)          // past the gate's box, which reaches VIEW.w out
  put(s.player, west.X, west.Y); tickPocket(s, p)
  assert.equal(s.map[archer.y][archer.x].tile, TILE.FLOOR)
  assert.ok(Math.max(Math.abs(archer.x - s.player.x), Math.abs(archer.y - s.player.y)) <= 6)
})

test('a seam carries the party (loop topology)', () => {
  const N = 40
  const room = Array.from({ length: N }, () => Array.from({ length: N }, () => ({ tile: TILE.FLOOR })))
  const loop = {
    w: N, h: N, square: { x0: 0, y0: 0, size: N }, gates: [],
    outsideOf: (x, y) => ({ X: x, Y: y }), depthOf: () => 0, lookAt: (x, y) => ({ copy: false, X: x, Y: y }),
    patchOf: () => null, exitAt: () => null,
    // stepping east onto column 39 lands on column 20: a fold back into the room
    seam: (ix, iy, nx, ny) => (ix === 38 && nx === 39 ? { x: 20, y: ny } : null),
  }
  const p = { ...fresh(), topology: loop, inside: { map: room }, where: 'inside' }
  const s = mkState(mkHero()); s.party = makeParty(s.player); s.pocket = true; s.map = room
  const archer = archerOf(s)
  put(s.player, 38, 10); put(archer, 36, 11)
  tickPocket(s, p)
  put(s.player, 39, 10)
  const r = tickPocket(s, p)
  assert.equal(r.switched, null)
  assert.deepEqual([r.dx, r.dy], [-19, 0])
  assert.deepEqual([s.player.x, s.player.y], [20, 10])
  assert.deepEqual([archer.x, archer.y], [17, 11])      // three behind and one down, as before the step
  assert.ok(s.map === room)
})

test('no fade, no message: a switch leaves the feedback and the cave alone', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  const fb = JSON.stringify(s.feedback)
  put(s.player, west.X, west.Y); tickPocket(s, p)
  assert.equal(JSON.stringify(s.feedback), fb)
  assert.equal(s.cave, null)
})

test('pocketWhere: outside it is the hero\'s tile; inside, the topology\'s answer', () => {
  const p = fresh(), s = stateOn(p, west.X - 1, west.Y)
  assert.deepEqual(pocketWhere(s, p), { inside: false, ix: west.X - 1, iy: west.Y, X: west.X - 1, Y: west.Y, depth: 0 })
  put(s.player, west.X, west.Y); tickPocket(s, p)
  const w = pocketWhere(s, p)
  assert.equal(w.inside, true)
  assert.deepEqual([w.X, w.Y], [west.X, west.Y])
  assert.equal(w.depth, 0)
})

// ---- a window wider than a copy: the two maps are kept alike over a gate's whole box ----
const eager = () => ({ ...P, where: 'outside', last: null, gate: null })
const pairOf = (p, g, dx, dy) => ({ o: p.outside.map[g.outside.Y + dy][g.outside.X + dx], i: p.inside.map[g.inside.y + dy][g.inside.x + dx] })

test('under a gate\'s copy the outside is a picture of the inside', () => {
  const w = gateIn(P, 'west'), sg = gateIn(P, 'south')
  let n = 0
  for (const [g, cells] of [[w, [[30, 5], [40, -12], [VIEW.w - 2, 20]]], [sg, [[5, -(VIEW.h - 1)], [-30, -10], [20, -25]]]]) for (const [dx, dy] of cells) {
    if (P.topology.boxOf(g.inside.x + dx, g.inside.y + dy) !== g) continue
    const { o, i } = pairOf(P, g, dx, dy)
    assert.ok(o !== i && o.skin === i.skin && o.overlay === i.overlay && o.tile === i.tile && o.losDune === i.losDune, `${g.id} ${dx},${dy}`)
    n++
  }
  assert.ok(n >= 5)
})

test('what he has seen past a copy comes across too, both ways', () => {
  const p = eager(), s = stateOn(p, west.X - 1, west.Y), w = gateIn(p, 'west')
  const back = pairOf(p, w, -(VIEW.w - 4), 6), under = pairOf(p, w, 34, -9)
  try {
    back.o.explored = true                       // the trail he came by, 40 tiles back
    put(s.player, west.X, west.Y)
    assert.equal(tickPocket(s, p).switched, 'in')
    assert.equal(back.i.explored, true)
    under.i.explored = true                      // the sand he saw, 34 tiles in
    put(s.player, s.player.x - 1, s.player.y)
    assert.equal(tickPocket(s, p).switched, 'out')
    assert.equal(under.o.explored, true)
  } finally { for (const c of [back.o, back.i, under.o, under.i]) c.explored = false }
})

test('a thing left by a gate comes across; a thing left in the deep stays there', () => {
  const p = eager(), s = stateOn(p, west.X - 1, west.Y), w = gateIn(p, 'west'), sg = gateIn(p, 'south')
  const fire = { type: 'campfire', x: west.X - 3, y: west.Y + 1, px: (west.X - 3) * 32 + 16, py: (west.Y + 1) * 32 + 16 }
  const bySouth = { type: 'item', x: south.X + 2, y: south.Y + 6, px: (south.X + 2) * 32 + 16, py: (south.Y + 6) * 32 + 16 }
  const away = { type: 'item', x: 40, y: 40, px: 40 * 32 + 16, py: 40 * 32 + 16 }
  s.entities = [fire, bySouth, away]
  put(s.player, west.X, west.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.ok(s.entities.includes(fire) && s.entities.includes(bySouth) && !s.entities.includes(away))
  assert.deepEqual([fire.x, fire.y, fire.px], [west.X - 3 - w.offset.dx, west.Y + 1 - w.offset.dy, (west.X - 3 - w.offset.dx) * 32 + 16])
  assert.deepEqual([bySouth.x, bySouth.y], [south.X + 2 - sg.offset.dx, south.Y + 6 - sg.offset.dy])
  // a thing dropped in the deep
  const deepThing = { type: 'item', x: w.inside.x + 120, y: w.inside.y, px: 0, py: 0 }
  s.entities.push(deepThing)
  put(s.player, s.player.x - 1, s.player.y)
  assert.equal(tickPocket(s, p).switched, 'out')
  assert.ok(s.entities.includes(fire) && s.entities.includes(bySouth) && s.entities.includes(away) && !s.entities.includes(deepThing))
  assert.deepEqual([fire.x, fire.y], [west.X - 3, west.Y + 1])
  assert.deepEqual([away.x, away.y], [40, 40])
  put(s.player, west.X, west.Y)
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.ok(s.entities.includes(deepThing) && !s.entities.includes(away))
  assert.deepEqual([deepThing.x, deepThing.y], [w.inside.x + 120, w.inside.y])
})

test('a shot in flight and the walk\'s sway ride along with the party', () => {
  const p = eager(), s = stateOn(p, west.X - 1, west.Y), w = gateIn(p, 'west')
  s.projectiles = [{ px: west.X * 32, py: west.Y * 32, vx: 1, vy: 0 }]
  s.player._wpx = s.player.px; s.player._wpy = s.player.py
  put(s.player, west.X, west.Y)
  const wpx = s.player._wpx
  assert.equal(tickPocket(s, p).switched, 'in')
  assert.equal(s.projectiles.length, 1)
  assert.equal(s.projectiles[0].px, west.X * 32 - w.offset.dx * 32)
  assert.equal(s.player._wpx, wpx - w.offset.dx * 32)
})

test('the scenery stands by a gate\'s offset in its box and by its own cell in the deep, whichever gate he came by', () => {
  const p = eager(), s = stateOn(p, west.X - 1, west.Y), w = gateIn(p, 'west'), sg = gateIn(p, 'south')
  assert.equal(sceneryAt(p), null)                                   // outside: the map's own cells
  put(s.player, west.X, west.Y); tickPocket(s, p)
  const at = sceneryAt(p)
  assert.ok(at === sceneryAt(p), 'one function for the run (the tile layer keeps its bakes by it)')
  assert.deepEqual(at(w.inside.x - 10, w.inside.y + 3), { offX: w.offset.dx, offY: w.offset.dy })
  assert.deepEqual(at(sg.inside.x + 4, sg.inside.y - 30 < 0 ? 0 : sg.inside.y - 20), { offX: sg.offset.dx, offY: sg.offset.dy })
  assert.deepEqual(at(p.topology.square.x0 + 160, p.topology.square.y0 + 160), { offX: 0, offY: 0 })
})
