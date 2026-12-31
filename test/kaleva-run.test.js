// The Kalevanlinna map as the game runs it (renderer/pocket/kaleva-session.js):
// the pocket built from the stored regions, entered with the hero on the
// square, one walk from the strand's signpost into the strand's deep, the
// land he stands in, and the signs he can read.
// The real map, built once (about two seconds). (That what is stored is what
// the rules lay, and that the map built from it is theirs: kaleva-stored.test.js.)
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { makeKaleva, kalevaSteps, buildInSteps, signsFor, landAt } from '../renderer/pocket/kaleva-session.js'
import { enterPocket, tickPocket } from '../renderer/pocket/session.js'
import { switchesIn, switchesOut } from '../renderer/pocket/mouth-session.js'
import { MARGIN } from '../renderer/pocket/mouth.js'
import { REGIONS, SPAWN } from '../renderer/pocket/kaleva.js'
import { sightNow } from '../renderer/wilds/storm.js'
import { SIGHT, BEACON_RANGE } from '../renderer/wilds/desert.js'
import { TILE } from '../renderer/systems/entities.js'
import { makeParty } from '../renderer/systems/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'
import { storedLand, storedStrips } from '../tools/pocket/lay-land.mjs'
import { createHash } from 'node:crypto'

const VIEW = { w: 1024, h: 693 }
const put = (b, x, y) => { b.x = x; b.y = y; b.px = x * 32 + 16; b.py = y * 32 + 16 }
const walkable = (map, x, y) => map[y]?.[x]?.tile === TILE.FLOOR
function start(p) {
  const s = mkState(mkHero())
  s.party = makeParty(s.player)
  enterPocket(s, p)
  tickPocket(s, p, VIEW)
  return s
}

// a digest of a map's cells: each cell's skin, overlay, deco and tile, row by row
function digest(map) {
  const h = createHash('sha256')
  for (const row of map) for (const c of row) h.update(`${c.skin ?? ''}|${c.overlay ?? ''}|${c.deco ?? ''}|${c.tile};`)
  return h.digest('hex')
}

const stored = storedLand(), strips = storedStrips()
let p, fresh
// (the maps' digests as built, before any walk carries cells across: digest below)
before(() => { p = makeKaleva(stored); fresh = { outside: digest(p.outside.map), ...Object.fromEntries(REGIONS.map(n => [n, digest(p.regions[n].map)])) } })

test('the map has its three regions, in their order, and the hero starts on the square', () => {
  assert.deepEqual(Object.keys(p.regions), REGIONS)
  assert.equal(p.kind, 'mouth')
  assert.deepEqual(p.outside.spawn, SPAWN)
  assert.ok(walkable(p.outside.map, SPAWN.x, SPAWN.y), 'the spawn is walked on')
  // each region's fixed mouth reaches the session, its zone one land with the outside's
  for (const name of REGIONS) {
    const R = p.regions[name], T = R.topology, z = T.zoneBox
    assert.equal(T.kind, 'mouth', name)
    assert.ok(R.shared.size > 10000, `${name}: ${R.shared.size} cells shared`)
    const c = T.toDeep(z.X0 + 20, z.Y0 + 20)
    assert.ok(R.map[c.y][c.x] === p.outside.map[z.Y0 + 20][z.X0 + 20] && R.shared.has(R.map[c.y][c.x]), name)
  }
})

test('entering resets every region\'s kept things and the region he was last in', () => {
  const s = start(p)
  p.kept = { outside: [{}], mountain: [{}], marsh: [], strand: [{}], inside: [{}] }
  p.lastRegion = 'marsh'
  enterPocket(s, p)
  assert.deepEqual(Object.keys(p.kept).sort(), ['outside', ...REGIONS].sort())
  for (const k of Object.keys(p.kept)) assert.equal(p.kept[k].length, 0, `${k} keeps nothing`)
  assert.equal(p.lastRegion, null)
  assert.equal(p.where, 'outside')
  assert.ok(s.map === p.outside.map)
  assert.deepEqual([s.player.x, s.player.y], [SPAWN.x, SPAWN.y])
})

test('from the strand\'s signpost south: one switch, into the strand\'s deep; the land and the signs go with him', () => {
  const s = start(p)
  assert.equal(landAt(p), 'forest', 'the square is the Wilds\' forest')
  assert.ok(signsFor(p) === p.outside.signs, 'outside, the outside\'s signs')
  assert.equal(signsFor(p).length, 4 + 5, 'the map\'s four and the city gates\' five')
  const post = p.outside.posts.strand
  put(s.player, post.x, post.y)
  tickPocket(s, p, VIEW)
  const switches = [], T = p.regions.strand.topology
  let at = null
  // (south, and round the trees that stand in the way)
  let been = new Set()
  for (let k = 0; k < 400; k++) {
    const { x, y } = s.player, to = [[x, y + 1], [x + 1, y], [x - 1, y]].find(([a, b]) => walkable(s.map, a, b) && !been.has(`${a},${b}`))
    been.add(`${x},${y}`)
    if (to) put(s.player, ...to)
    const r = tickPocket(s, p, VIEW)
    if (r.switched) { switches.push(r.switched); at = { x: s.player.x, y: s.player.y, r }; been = new Set() }
  }
  assert.deepEqual(switches, ['in'])
  assert.equal(p.where, 'strand')
  // at the in line, by the region's offset, onto the same cell
  assert.equal(T.adOf(at.x, at.y).d, T.lines.in)
  assert.ok(at.r.dx === T.offset.dx && at.r.dy === T.offset.dy)
  assert.ok(T.adOf(s.player.x, s.player.y).d > T.lines.in + 20, `walked on into the deep: d ${T.adOf(s.player.x, s.player.y).d}`)
  assert.ok(s.map === p.regions.strand.map)
  assert.equal(landAt(p), 'sea')
  assert.equal(signsFor(p).length, 0, 'in a deep, none of the outside\'s signs')
  // the Wilds' own sight rule for the land he is in: the open country's, the landmarks to BEACON_RANGE
  assert.deepEqual(sightNow({}, landAt(p) === 'desert'), { radius: SIGHT.base, far: BEACON_RANGE })
})

test('landAt names the Wilds\' country of each region', () => {
  const was = p.where
  const lands = {}
  for (const where of ['outside', ...REGIONS]) { p.where = where; lands[where] = landAt(p) }
  p.where = was
  assert.deepEqual(lands, { outside: 'forest', mountain: 'mountain', marsh: 'marsh', strand: 'sea' })
})

test('built in steps (the game\'s way, a frame between them) it is the same map, region for region', () => {
  const steps = kalevaSteps(stored), names = []
  let q
  for (;;) { const s = steps.next(); if (s.done) { q = s.value; break } names.push(s.value) }
  // (the outside on the regions' fields, then each deep with the outside's cells: kaleva-session.js)
  assert.deepEqual(names, ['city', 'outside', 'mountain', 'marsh', 'strand'])
  assert.equal(q.kind, 'mouth')
  assert.deepEqual(Object.keys(q.regions), Object.keys(p.regions))
  assert.equal(digest(q.outside.map), fresh.outside, 'the outside')
  for (const name of REGIONS) assert.equal(digest(q.regions[name].map), fresh[name], name)
})

// ---- the switch lines across the whole band, the field's flanks among it ----
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// the walkable cells of `map` reached from `from`, never into a cell `stop` holds
function flood(map, from, stop) {
  const w = map[0].length, h = map.length, seen = new Uint8Array(w * h), st = [from.y * w + from.x]
  seen[st[0]] = 1
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i / w) | 0
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx, ny = y + dy, j = ny * w + nx
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[j] || !walkable(map, nx, ny) || stop(nx, ny)) continue
      seen[j] = 1; st.push(j)
    }
  }
  return seen
}
// where a region's land goes on behind its mouth: the open cell of that row
// nearest the middle
function behindMouth(n) {
  const { topology: T, map } = p.regions[n], mid = Math.round((T.mouth.a0 + T.mouth.a1) / 2)
  for (let k = 0; ; k++) for (const a of [mid - k, mid + k]) { const c = T.cell(a, T.mouth.length); if (walkable(map, c.x, c.y)) return c }
}
// the outside's cells reached from the spawn and the cells where a step from
// them switches him (by `rule`, an outside cell's region or null), by region:
// those beside the field past the in line, and the switching ones
function outsideWalk(rule) {
  const O = p.outside.map, w = O[0].length, h = O.length, seen = flood(O, SPAWN, (X, Y) => !!rule(X, Y))
  const by = Object.fromEntries(REGIONS.map(n => [n, { past: [], frontier: new Set() }]))
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
    if (!seen[Y * w + X]) continue
    for (const n of REGIONS) {
      const T = p.regions[n].topology, q = T.toDeep(X, Y), { a, d } = T.adOf(q.x, q.y)
      if (d >= T.lines.in && d < T.mouth.length + MARGIN && a >= T.mouth.a0 - 14 && a <= T.mouth.a1 + 14) by[n].past.push(`${X},${Y} (a ${a}, d ${d})`)
    }
    for (const [dx, dy] of ORTHO) {
      const nx = X + dx, ny = Y + dy
      const n = walkable(O, nx, ny) ? rule(nx, ny) : null
      if (n) by[n].frontier.add(ny * w + nx)
    }
  }
  return by
}
// the region's field alone, nothing beside it
const byFieldAlone = (X, Y) => REGIONS.find(n => { const T = p.regions[n].topology, q = T.toDeep(X, Y); return T.inField(q.x, q.y) && T.adOf(q.x, q.y).d >= T.lines.in }) ?? null

test('from the spawn, no walk on the outside passes a region\'s in line unswitched, beside its field or in it; the switch lands on the deep\'s same cell, walked on and reached from the land behind the mouth', () => {
  const now = outsideWalk((X, Y) => switchesIn(p, X, Y)), alone = outsideWalk(byFieldAlone), w = p.outside.map[0].length
  for (const n of REGIONS) {
    const T = p.regions[n].topology, R = p.regions[n]
    assert.ok(now[n].past.length === 0, `${n}: ${now[n].past.length} cells past the in line reached unswitched: ${now[n].past.slice(0, 6).join(' ')}`)
    // (a) every cell where a walk switches him: its deep cell, the same place, walked on and reached from behind the mouth
    const deepSeen = flood(R.map, behindMouth(n), () => false), dw = R.map[0].length
    let rim = 0
    for (const i of now[n].frontier) {
      const X = i % w, Y = (i / w) | 0, q = T.toDeep(X, Y)
      assert.ok(walkable(R.map, q.x, q.y), `${n}: switched at ${X},${Y} onto the deep's ${q.x},${q.y}, not walked on`)
      assert.ok(deepSeen[q.y * dw + q.x] === 1, `${n}: switched at ${X},${Y} onto the deep's ${q.x},${q.y}, not reached from the land behind`)
      if (!T.inField(q.x, q.y)) rim++
    }
    // (an entrance of set tiles is as open as it was painted)
    assert.ok(now[n].frontier.size > (strips[n] ? 0 : 50), `${n}: ${now[n].frontier.size} cells switch`)
    // (d) nothing beside a field is walked to: the field alone switches the same cells
    // (who gets there none the less is switched too: mouth-session.test.js)
    assert.ok(alone[n].past.length === 0 && rim === 0, `${n}: ${alone[n].past.length} past by the field alone, ${rim} rim cells switch`)
    assert.ok(now[n].frontier.size === alone[n].frontier.size && [...now[n].frontier].every(i => alone[n].frontier.has(i)), `${n}: not the field's cells`)
  }
})

test('(b) in a deep, no walk back through the mouth reaches the out line unswitched (no cell where neither map switches), and where it switches the outside walks and does not switch back', () => {
  for (const n of REGIONS) {
    const T = p.regions[n].topology, R = p.regions[n], dw = R.map[0].length
    const seen = flood(R.map, behindMouth(n), (x, y) => switchesOut(p, n, x, y))
    let reached = 0, out = 0
    for (let y = 0; y < R.map.length; y++) for (let x = 0; x < dw; x++) {
      if (!seen[y * dw + x]) continue
      reached++
      assert.ok(T.adOf(x, y).d > T.lines.out, `${n}: the deep's ${x},${y} (d ${T.adOf(x, y).d}) reached, unswitched`)
      for (const [dx, dy] of ORTHO) {
        const nx = x + dx, ny = y + dy
        if (!walkable(R.map, nx, ny) || !switchesOut(p, n, nx, ny)) continue
        const o = T.toOutside(nx, ny)
        assert.ok(walkable(p.outside.map, o.X, o.Y) && switchesIn(p, o.X, o.Y) === null, `${n}: out at ${nx},${ny} onto the outside's ${o.X},${o.Y}`)
        out++
      }
    }
    // (the marsh is a maze of banks in the water, the strand a beach round a bay)
    assert.ok(reached > { mountain: 50000, marsh: 15000, strand: 5000 }[n] && out > (strips[n] ? 0 : 50), `${n}: ${reached} reached, ${out} steps out`)
  }
})

test('(c) between the lines, across the band (the field and its flanks), neither map switches', () => {
  for (const n of REGIONS) {
    const T = p.regions[n].topology
    let k = 0
    for (let a = T.mouth.a0 - 14; a <= T.mouth.a1 + 14; a++) for (let d = T.lines.out + 1; d < T.lines.in; d++) {
      const c = T.cell(a, d), o = T.toOutside(c.x, c.y)
      if (!walkable(p.regions[n].map, c.x, c.y)) continue
      assert.ok(switchesIn(p, o.X, o.Y) === null && !switchesOut(p, n, c.x, c.y), `${n}: a ${a}, d ${d} switches`)
      k++
    }
    assert.ok(k > (strips[n] ? 0 : 50), `${n}: ${k} cells`)
  }
})

test('a teleport onto the outside\'s field past the in line, off the zone: the next tick switches him onto the same cell', () => {
  for (const n of REGIONS) {
    const s = start(p), T = p.regions[n].topology, d = T.mouth.length - 6
    let at = null
    for (let a = T.mouth.a0; a <= T.mouth.a1 && !at; a++) {
      const c = T.cell(a, d), o = T.toOutside(c.x, c.y)
      if (T.inField(c.x, c.y) && walkable(p.outside.map, o.X, o.Y) && !T.zone(o.X, o.Y)) at = { ...o, c }
    }
    assert.ok(at, `${n}: a walkable field cell off the zone at d ${d}`)
    put(s.player, at.X, at.Y)
    const r = tickPocket(s, p, VIEW)
    assert.equal(r.switched, 'in', n)
    assert.equal(p.where, n)
    assert.ok(s.player.x === at.c.x && s.player.y === at.c.y && walkable(s.map, s.player.x, s.player.y), `${n}: onto the same cell`)
    assert.equal(tickPocket(s, p, VIEW).switched, null, `${n}: and stays`)
  }
})

// steps that count themselves, for buildInSteps
function* counted(log, n) { for (let i = 0; i < n; i++) { log.push(i); yield i } return 'built' }

test('a build in steps runs to its end while it is wanted, a frame awaited between the steps', async () => {
  const log = [], frames = []
  const got = await buildInSteps(counted(log, 5), { between: async () => { frames.push(log.length) }, alive: () => true })
  assert.equal(got, 'built')
  assert.deepEqual(log, [0, 1, 2, 3, 4])
  assert.deepEqual(frames, [1, 2, 3, 4, 5])
})

test('a build left behind stops at the next step: no step runs after it, and it hands back nothing', async () => {
  const log = []
  let wanted = true
  const got = await buildInSteps(counted(log, 5), { between: async () => { if (log.length === 2) wanted = false }, alive: () => wanted })
  assert.equal(got, null)
  assert.deepEqual(log, [0, 1])
  // and one never wanted runs no step at all
  const none = []
  assert.equal(await buildInSteps(counted(none, 5), { between: async () => {}, alive: () => false }), null)
  assert.deepEqual(none, [])
})

test('a build left behind after the outside (no deep built) hands back nothing, and a fresh one builds the whole map', async () => {
  const steps = kalevaSteps(stored), names = []
  const watched = { next: () => { const r = steps.next(); if (!r.done) names.push(r.value); return r }, return: v => steps.return(v) }
  const got = await buildInSteps(watched, { between: async () => {}, alive: () => names.at(-1) !== 'outside' })
  assert.equal(got, null)
  assert.deepEqual(names, ['city', 'outside'])
  assert.equal(steps.next().done, true, 'the steps left behind run no more')
  const q = await buildInSteps(kalevaSteps(stored), { between: async () => {}, alive: () => true })
  assert.equal(q.kind, 'mouth')
  assert.equal(digest(q.outside.map), fresh.outside, 'the outside')
  for (const name of REGIONS) assert.equal(digest(q.regions[name].map), fresh[name], name)
})
