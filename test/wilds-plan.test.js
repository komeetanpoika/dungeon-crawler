// The Wilds' generator following a plan (terrain.js `plan`, planned-piece.js):
// what the plan says is what is laid, and the Wilds itself never notices.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTerrain } from '../renderer/wilds/terrain.js'
import { layPlannedPiece } from '../renderer/wilds/planned-piece.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE, FRAME, MARGIN } from '../renderer/wilds/layout.js'
import { noise2 } from '../renderer/wilds/rand.js'
import { hashRecord } from '../tools/wilds/record-hash.mjs'

const SEED = 70707
const SHUT = Object.freeze({ at: 40, open: false, road: false, wet: false })
const OPEN = Object.freeze({ at: 40, open: true, road: false, wet: false })
// Forest with no trees, a square of rock, a pond and one gate, east at 40.
const toy = (over = {}) => ({
  country: () => 'forest',
  kind: (X, Y) => Y < 30 || Y > 39 ? 'land' : X >= 30 && X <= 39 ? 'mass' : X >= 50 && X <= 59 ? 'water' : 'land',
  trees: () => -1,
  bare: () => false,
  gate: (wx, wy, side) => wy === 0 && ((wx === 0 && side === 'E') || (wx === 1 && side === 'W')) ? OPEN : SHUT,
  main: () => null,
  small: () => [],
  built: () => 0,
  ...over,
})
// ... all of it dry land, with `kind` built in the middle of piece (0, 0)
const built = (kind, over = {}) => toy({ kind: () => 'land', main: (wx, wy) => wx === 0 && wy === 0 ? { kind, x: 40, y: 40 } : null, ...over })

const at = (b, grid, x, y) => { const i = b[grid][y + MARGIN][x + MARGIN]; return i < 0 ? null : b.palette[i] }
const groundOf = (b, x, y) => at(b, 'ground', x, y)
const propOf = (b, x, y) => at(b, 'prop', x, y)
const opens = (b, x, y) => b.walkG[y + MARGIN][x + MARGIN]
function* cells() { for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) yield [x, y] }
// the cells of the piece walked to from (x, y), step by step over an edge
function walked(b, x, y) {
  const seen = new Uint8Array(PIECE * PIECE), stack = [[x, y]]
  seen[y * PIECE + x] = 1
  while (stack.length) {
    const [cx, cy] = stack.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= PIECE || ny >= PIECE || seen[ny * PIECE + nx] || !opens(b, nx, ny)) continue
      seen[ny * PIECE + nx] = 1; stack.push([nx, ny])
    }
  }
  return (px, py) => seen[py * PIECE + px] === 1
}

test('rock, water and land are where the plan says', () => {
  const t = makeTerrain(SEED, 0, 0, 0, { plan: toy() })
  assert.deepEqual([t.rawKind(35, 35), t.rawKind(55, 35), t.rawKind(10, 10)], ['mass', 'water', 'land'])
  assert.deepEqual([t.kind(35, 35), t.kind(55, 35), t.kind(10, 10)], ['mass', 'water', 'land'])
})

test("the country and the bare stone are the plan's", () => {
  const t = makeTerrain(SEED, 0, 0, 0, { plan: toy({ country: () => 'mountain', bare: X => X < 40 }) })
  assert.equal(t.biome(20, 60), 'mountain')
  assert.match(t.groundAt(20, 60), /^ow_mtn_ground/)
  assert.match(t.groundAt(60, 60), /^ow_grass/)
})

test('how much wood grows is the plan\'s', () => {
  const trees = plan => { const { b } = makeTerrain(SEED, 0, 0, 0, { plan }); let n = 0; for (const [x, y] of cells()) if (/tree|bush/.test(propOf(b, x, y) ?? '')) n++; return n }
  const none = trees(toy({ kind: () => 'land' })), some = trees(toy({ kind: () => 'land', trees: () => 0 })), thick = trees(toy({ kind: () => 'land', trees: () => 0.5 }))
  assert.ok(none < 200 && none < some && some < thick && thick > 3000, `${none} ${some} ${thick}`)
})

test("the noise is the world tile's alone, in the middle of a piece too", () => {
  const given = new Map()
  const plan = toy({ kind: (X, Y, biome, fMass, fWater, fMud) => { given.set(`${X},${Y}`, [biome, fMass, fWater, fMud]); return 'land' } })
  makeTerrain(SEED, 2, 3, 0, { plan })
  const X = 2 * PIECE + 40, Y = 3 * PIECE + 40
  const [biome, fMass, fWater, fMud] = given.get(`${X},${Y}`)
  assert.equal(biome, 'forest')
  assert.ok(Math.abs(fMass - noise2(SEED + 12, X, Y, { freq: 1 / 18, octaves: 3 })) < 1e-12)
  for (const f of [fWater, fMud]) assert.ok(f >= 0 && f <= 1, String(f))
})

test('two pieces agree on the land along their shared edge', () => {
  // (rock by the noise it is handed, so the edge is not all one kind)
  const plan = toy({ kind: (X, Y, biome, fMass) => fMass > 0.5 ? 'mass' : 'land' })
  const a = makeTerrain(SEED, 0, 0, 0, { plan }), b = makeTerrain(SEED, 1, 0, 0, { plan })
  const kinds = new Set()
  for (let k = -FRAME; k < FRAME; k++) for (let y = 0; y < PIECE; y++) {
    assert.equal(a.rawKind(PIECE + k, y), b.rawKind(k, y), `${k}, ${y}`)
    kinds.add(b.rawKind(k, y))
  }
  assert.equal(kinds.size, 2)
})

test('a trail crosses an edge only where the plan opens it', () => {
  const { b } = layPlannedPiece(SEED, 0, 0, built('bend'))
  assert.match(groundOf(b, PIECE - 1, 40), /^ow_dirt/)
  assert.ok(opens(b, PIECE - 1, 40))
  for (const [x, y] of cells()) if (y < FRAME || y >= PIECE - FRAME || x < FRAME) assert.doesNotMatch(groundOf(b, x, y), /^ow_dirt/, `${x}, ${y}`)
})

for (const kind of ['camp', 'graves', 'den', 'ruin', 'statue', 'shrine', 'tower', 'quarry', 'rest'])
  test(`a ${kind} stands where the plan puts it, with nobody home and nothing lit`, () => {
    // (in a wood thick enough that what is walked is what was opened)
    const laid = layPlannedPiece(SEED, 0, 0, built(kind, { trees: () => 0.3 })), { b } = laid
    assert.deepEqual(Object.keys(laid).sort(), ['b', 'main', 'small', 'way'])
    assert.deepEqual(laid.main, { kind, x: 40, y: 40 })
    let props = 0
    for (const [x, y] of cells()) {
      const p = propOf(b, x, y) ?? ''
      assert.ok(p !== 'ow_prop_torch' && p !== 'ow_prop_campfire' && !/chest/.test(p), `${p} at ${x}, ${y}`)
      if (p && !/^ow_(tree|bush|rock)/.test(p) && Math.hypot(x - 40, y - 40) <= 8) props++
    }
    assert.ok(props >= 3, `${props} things within 8`)
    const to = walked(b, PIECE - 1, 40)
    let near = Infinity
    for (const [x, y] of cells()) if (to(x, y)) near = Math.min(near, Math.hypot(x - 40, y - 40))
    assert.ok(near <= 3, `from the gate he comes within ${near} of it`)
  })

test('a camp left behind has its fire, burnt out', () => {
  const { b } = layPlannedPiece(SEED, 0, 0, built('camp'))
  assert.equal(propOf(b, 40, 40), 'ow_prop_campfire_cold')
})

test('a bend is where trails meet, and nothing else', () => {
  const { b, main } = layPlannedPiece(SEED, 0, 0, built('bend', { trees: () => 0.5 }))
  assert.deepEqual(main, { kind: 'bend', x: 40, y: 40 })
  for (const [x, y] of cells()) if (Math.hypot(x - 40, y - 40) <= 3) assert.equal(propOf(b, x, y), null, `${x}, ${y}`)
  assert.match(groundOf(b, 40, 40), /^ow_dirt/)
})

test('a trail comes in by every gate that is open, and each can be walked to from the others', () => {
  const plan = built('ruin', { trees: () => 0.5, gate: () => OPEN })
  const { b } = layPlannedPiece(SEED, 0, 0, plan)
  const to = walked(b, 40, 0)
  assert.ok(to(PIECE - 1, 40) && to(40, PIECE - 1) && to(0, 40))
})

// What a plan puts there itself (`built`): a ring of stones round the middle
// of the piece, its one gate, two wide, in the south.
const ring = (X, Y) => { const e = Math.hypot(X - 40, Y - 40); return e <= 8 ? 1 : e < 10 && !(Y > 40 && (X === 40 || X === 41)) ? 2 : 0 }
const isTrail = (b, x, y) => /^ow_dirt/.test(groundOf(b, x, y))

test('no trail goes through what the plan has standing: it winds up to it as ever, and round it to its gate', () => {
  for (const seed of [SEED, 1, 2, 3, 4, 5]) {
    const lay = built => layPlannedPiece(seed, 0, 0, toy({ kind: () => 'land', trees: () => 0.5, gate: () => OPEN, main: () => ({ kind: 'bend', x: 40, y: 40 }), built })).b
    const b = lay(ring), free = lay(() => 0), through = [], moved = []
    for (const [x, y] of cells()) {
      if (ring(x, y) === 2 && isTrail(b, x, y)) through.push(`${x},${y}`)
      if (Math.hypot(x - 40, y - 40) > 20 && isTrail(b, x, y) !== isTrail(free, x, y)) moved.push(`${x},${y}`)
    }
    assert.deepEqual(through, [], `seed ${seed}: under a stone`)
    assert.deepEqual(moved, [], `seed ${seed}: elsewhere it lies as it would with nothing there`)
    // from the middle, over trail alone, to the gate on every side
    const seen = new Set(['40,40'])
    for (const k of seen) { const [x, y] = k.split(',').map(Number); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + dx >= 0 && y + dy >= 0 && x + dx < PIECE && y + dy < PIECE && isTrail(b, x + dx, y + dy)) seen.add(`${x + dx},${y + dy}`) }
    for (const g of ['40,0', '79,40', '40,79', '0,40']) assert.ok(seen.has(g), `seed ${seed}: the gate at ${g}`)
  }
})

test('a piece says where its trails run, on bare stone too, where they are not seen', () => {
  const plan = built('bend', { country: () => 'mountain', bare: X => X < 60 })
  const { b, way } = layPlannedPiece(SEED, 0, 0, plan)
  let seen = 0, unseen = 0
  for (const [x, y] of cells()) if (way(x, y)) { if (isTrail(b, x, y)) seen++; else { unseen++; assert.ok(x < 60 && /^ow_mtn_ground/.test(groundOf(b, x, y)), `${x},${y}`) } }
  assert.ok(seen > 10 && unseen > 20, `${seen} seen and ${unseen} not`)
})

test('no small thing lies on or right by what the plan puts there itself', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const plan = built('bend', { small: () => ['rocks', 'mushrooms', 'nest'], built: X => X >= 36 && X < 44 ? 1 : X >= 44 ? 2 : 0 })
    for (const s of layPlannedPiece(seed, 0, 0, { ...plan, gate: () => SHUT }).small) assert.ok(s.x <= 32, `seed ${seed}: ${s.kind} at ${s.x}`)
  }
})

test('no gravestone and no fallen stone shuts the way a trail left, in the thickest wood', () => {
  const cut = []
  for (const kind of ['graves', 'ruin']) for (let seed = 1; seed <= 40; seed++) {
    const gx = 22 + (seed * 7 + 3) % 36, gy = 22 + (seed * 7 + 11) % 36
    const main = { kind, x: 30 + seed % 20, y: 32 + (seed * 3) % 18 }
    const plan = toy({
      kind: () => 'land', trees: () => 0.5, main: () => main, small: () => ['rocks', 'mushrooms', 'nest'],
      gate: (wx, wy, side) => ({ ...OPEN, at: side === 'N' || side === 'S' ? gx : gy }),
    })
    const { b, small } = layPlannedPiece(seed, 0, 0, plan)
    const to = walked(b, gx, 0)
    const near = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (to(x + dx, y + dy)) return true; return false }
    if (!to(gx, PIECE - 1) || !to(0, gy) || !to(PIECE - 1, gy) || !near(main.x, main.y, 2) || !small.every(s => near(s.x, s.y, 2))) cut.push(`${kind} ${seed}`)
  }
  assert.deepEqual(cut, [])
})

test('nothing planned in a piece: no trail, nothing built, the land as it grows', () => {
  const plan = toy({ trees: () => 0, small: () => ['rocks'] })
  const { b, main, small } = layPlannedPiece(SEED, 0, 0, plan)
  assert.equal(main, null)
  assert.deepEqual(small, [])
  const bare = makeTerrain(SEED, 0, 0, 0, { plan }).b
  for (const [x, y] of cells()) assert.ok(groundOf(b, x, y) === groundOf(bare, x, y) && propOf(b, x, y) === propOf(bare, x, y), `${x}, ${y}`)
})

test('small things: only what was asked for, only where he can get to', () => {
  // a river ten wide from north to south, wider than any footbridge: all of it stays on the main thing's side
  const plan = toy({
    kind: X => X >= 44 && X <= 53 ? 'water' : 'land',
    gate: (wx, wy, side) => wx === 0 && wy === 0 && side === 'W' ? OPEN : SHUT,
    main: () => ({ kind: 'bend', x: 26, y: 40 }),
    small: () => ['rocks', 'mushrooms', 'nest'],
  })
  const { b, small } = layPlannedPiece(SEED, 0, 0, plan)
  assert.deepEqual(small.map(s => s.kind), ['rocks', 'mushrooms', 'nest'])
  const holds = { rocks: /^ow_rock/, mushrooms: /^ow_mushroom/, nest: /^ow_prop_mound/ }
  const to = walked(b, 0, 40)
  for (const [i, s] of small.entries()) {
    let held = 0, reached = false
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (holds[s.kind].test(propOf(b, s.x + dx, s.y + dy) ?? '')) held++
      reached ||= to(s.x + dx, s.y + dy)
    }
    assert.ok(held > 0, `no ${s.kind} at ${s.x}, ${s.y}`)
    assert.ok(reached && s.x < 44, `${s.kind} at ${s.x}, ${s.y} cannot be walked to`)
    assert.ok(s.x >= 11 && s.x <= 68 && s.y >= 11 && s.y <= 68 && Math.hypot(s.x - 26, s.y - 40) >= 11)
    for (const o of small.slice(0, i)) assert.ok(Math.hypot(s.x - o.x, s.y - o.y) >= 10)
  }
  // none asked for, none there
  const { b: none } = layPlannedPiece(SEED, 0, 0, { ...plan, small: () => [] })
  for (const [x, y] of cells()) assert.doesNotMatch(propOf(none, x, y) ?? '', /mushroom|mound/)
})

test('a small thing with no room is left out', () => {
  // land for the main thing and its trail alone, a cell to either side of it
  const plan = built('bend', { kind: (X, Y) => (Y >= 39 && Y <= 42 && X >= 36) || Math.hypot(X - 40, Y - 40) <= 6 ? 'land' : 'water', small: () => ['nest'] })
  assert.deepEqual(layPlannedPiece(SEED, 0, 0, plan).small, [])
})

test('a kind nobody knows is refused by name', () => {
  assert.throws(() => layPlannedPiece(SEED, 0, 0, built('castle')), /planned-piece: .*'castle'/)
  assert.throws(() => layPlannedPiece(SEED, 0, 0, built('camp', { small: () => ['chest'] })), /planned-piece: .*'chest'/)
})

test('a piece is laid the same every time', () => {
  const plan = built('ruin', { trees: () => 0, small: () => ['rocks', 'nest'] })
  const once = () => { const { b, main, small } = layPlannedPiece(SEED, 0, 0, plan); return hashRecord({ ground: b.ground, prop: b.prop, walk: b.walkG, palette: b.palette, main, small }) }
  assert.equal(once(), once())
})

test('a plain piece is the same before and after a planned one', () => {
  const warn = console.warn
  console.warn = () => {}
  try {
    const before = hashRecord(generatePiece(7, 3, -2))
    layPlannedPiece(7, 3, -2, toy({ gate: () => OPEN, main: () => ({ kind: 'camp', x: 40, y: 40 }) }))
    makeTerrain(7, 3, -2, 0, { plan: toy() })
    assert.equal(hashRecord(generatePiece(7, 3, -2)), before)
  } finally { console.warn = warn }
})
