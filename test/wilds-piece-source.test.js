// Pieces made on a thread of their own: how they are packed for the way
// (wilds/piece-pack.js), the game's side of the worker (piece-source.js) and
// how a world takes them in (world.js getPiece, session.js tickWilds).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generatePiece } from '../renderer/wilds/piece.js'
import { packPiece, unpackPiece } from '../renderer/wilds/piece-pack.js'
import { makePieceSource } from '../renderer/wilds/piece-source.js'
import { makeWorld, getPiece, pieceArgs } from '../renderer/wilds/world.js'
import { enterWilds, tickWilds } from '../renderer/wilds/session.js'
import { scout } from '../renderer/wilds/scout.js'
import { PIECE, pieceKey } from '../renderer/wilds/layout.js'

const text = p => JSON.stringify(p)
const scouted = (id, note) => { const { walks, pieces } = scout(note); return { id, walks, pieces: pieces.map(p => ({ args: p.args, packed: packPiece(p.piece) })) } }
// a worker that answers when told to, over a structured clone as a real one does
function fakeWorker() {
  const w = { queue: [], asked: [], terminated: false, terminate() { w.terminated = true },
    notes: 0,
    postMessage(m) { w.queue.push(structuredClone(m)); if (m.note) w.notes++; else w.asked.push(m.args) },
    answer(n = Infinity) {
      while (n-- > 0 && w.queue.length) { const { id, args, note } = w.queue.shift(); w.onmessage({ data: structuredClone(note ? scouted(id, note) : { id, packed: packPiece(generatePiece(...args)) }) }) }
    } }
  return w
}

test('a piece comes out of its packing exactly as it was made', () => {
  // plain land, home, a tale's place, a dealt-anew piece, desert and coast
  for (const args of [[7, 0, 0], [7, 3, -2], [7, -4, 1, 2], [7, 2, 2, 0, 'elk'], [7, 10, -1], [11, -5, 5], [3, 6, 0]]) {
    const piece = generatePiece(...args), was = text(piece)
    const back = unpackPiece(structuredClone(packPiece(piece)))
    assert.ok(text(back) === was, `piece ${args} differs`)
  }
})

test('no cell holds an object, which the packing would share between cells', () => {
  for (const args of [[7, 0, 0], [7, 10, -1], [11, -5, 5]])
    for (const row of generatePiece(...args).cells) for (const c of row) for (const k in c)
      assert.ok(c[k] === null || typeof c[k] !== 'object', `cell.${k} is an object`)
})

test('every cell of an unpacked piece is its own', () => {
  const back = unpackPiece(packPiece(generatePiece(7, 0, 0)))
  const seen = new Set(back.cells.flat())
  assert.equal(seen.size, 6400)
})

test('the source: asked once, given once, only for what was asked', () => {
  const w = fakeWorker(), s = makePieceSource(() => w)
  const args = [7, 1, 1, 0, null, null]
  assert.ok(s.take(args) === null)
  s.ask(args); s.ask([...args])
  assert.equal(w.asked.length, 1)
  assert.equal(s.busy, 1)
  assert.ok(s.take(args) === null, 'not here yet')
  w.answer()
  assert.equal(s.busy, 0)
  s.ask(args)
  assert.equal(w.asked.length, 1, 'here already, so not asked again')
  assert.ok(s.take([7, 1, 1, 1, null, null]) === null, 'another deal is another piece')
  assert.equal(s.take(args).key, '1,1')
  assert.ok(s.take(args) === null, 'given out once')
})

test('a worker that fails leaves the source dead and quiet', t => {
  t.mock.method(console, 'warn', () => {})
  const w = fakeWorker(), s = makePieceSource(() => w)
  s.ask([7, 1, 1, 0, null, null])
  w.onerror({ message: 'gone' })
  assert.ok(s.dead && w.terminated)
  assert.equal(s.busy, 0)
  s.ask([7, 1, 1, 0, null, null])
  assert.equal(w.asked.length, 1)
  assert.ok(makePieceSource(() => { throw new Error('no workers here') }).dead)
})

const hooks = { buildEntities: (spawns) => spawns.map(s => ({ ...s, type: s.kind })) }
function start(source) {
  const world = makeWorld(null, { seed: 7 })
  world.source = source
  const state = { player: { x: 0, y: 0, px: 0, py: 0 }, entities: [] }
  enterWilds(state, world, { wx: 0, wy: 0 }, hooks)
  return { world, state }
}
const ring = world => { const out = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) out.push([world.origin.wx + 1 + dx, world.origin.wy + 1 + dy]); return out }

test('with a worker the ring comes from it, and is the same land', () => {
  const w = fakeWorker(), { world, state } = start(makePieceSource(() => w))
  // (Kalevanlinna's pieces are only cut from the city, so those are not asked for)
  const made = () => [...world.pieces.values()].filter(p => !p.city).length
  const before = made()
  for (let i = 0; i < 5; i++) tickWilds(state, world, 0.016, hooks)
  assert.ok(w.asked.length > 0 && w.asked.length <= 2, `${w.asked.length} asked at once`)
  assert.equal(made(), before, 'nothing made on the spot')
  for (let i = 0; i < 60; i++) { w.answer(); const had = world.pieces.size; tickWilds(state, world, 0.016, hooks); assert.ok(world.pieces.size <= had + 1, 'one taken in a frame') }
  for (const [wx, wy] of ring(world)) {
    const got = world.pieces.get(pieceKey(wx, wy))
    assert.ok(got, `ring piece ${wx},${wy}`)
    const plain = makeWorld(null, { seed: 7 })
    plain.places = new Map(world.places); plain.tales = new Map(world.tales); plain.origin = world.origin
    assert.ok(text(got) === text(getPiece(plain, wx, wy)), `ring piece ${wx},${wy} differs`)
  }
  const asked = w.asked.length
  for (let i = 0; i < 20; i++) tickWilds(state, world, 0.3, hooks)
  assert.equal(w.asked.length, asked, 'a full ring asks for nothing')
})

test('a piece needed before it has come is made on the spot', () => {
  const w = fakeWorker(), { world, state } = start(makePieceSource(() => w))
  tickWilds(state, world, 0.016, hooks)
  const [, wx, wy] = w.asked[0]
  const p = getPiece(world, wx, wy)
  assert.equal(p.key, pieceKey(wx, wy))
  w.answer()
  for (let i = 0; i < 5; i++) tickWilds(state, world, 0.016, hooks)
  assert.ok(world.pieces.get(p.key) === p, 'the late one does not take its place')
})

test('a piece that became a tale\'s place on the way is not taken in as ordinary land', () => {
  const w = fakeWorker(), { world, state } = start(makePieceSource(() => w))
  tickWilds(state, world, 0.016, hooks)
  const [, wx, wy] = w.asked[0], key = pieceKey(wx, wy)
  world.places.set(key, { id: 'elk', village: '0,0', done: false })
  assert.equal(pieceArgs(world, wx, wy)[4], 'elk')
  for (let i = 0; i < 60; i++) { w.answer(); tickWilds(state, world, 0.016, hooks) }
  assert.equal(world.pieces.get(key).tale, 'elk')
})

test('a dead source: the ring is made on the spot, as without one', t => {
  t.mock.method(console, 'warn', () => {})
  const { world, state } = start(makePieceSource(() => { throw new Error('no') }))
  const before = world.pieces.size
  tickWilds(state, world, 0.3, hooks)
  assert.equal(world.pieces.size, before + 1)
})

// Walk the hero east (or south) into the next piece, a worker answering or none at all.
function walk(seed, moves, withWorker) {
  const w = withWorker ? fakeWorker() : null
  const world = makeWorld(null, { seed })
  let taken = 0
  if (w) { const s = makePieceSource(() => w), walkOf = s.walk; s.walk = key => { const ok = walkOf(key); if (ok !== undefined) taken++; return ok }; world.source = s }
  const state = { player: { x: 0, y: 0, px: 0, py: 0 }, entities: [] }
  enterWilds(state, world, { wx: 0, wy: 0 }, hooks)
  for (const [dx, dy] of moves) {
    for (let i = 0; i < 60; i++) { w?.answer(); tickWilds(state, world, 0.3, hooks) }
    const p = state.player
    p.x += dx * PIECE; p.y += dy * PIECE
    tickWilds(state, world, 0.016, hooks)
  }
  return { world, state, taken, w }
}

test('the scout answers what the moves ask, and nothing turns out otherwise', () => {
  let answered = 0
  for (const seed of [7, 21]) {
    const moves = [[1, 0], [1, 0], [0, 1], [1, 0]]
    const plain = walk(seed, moves, false), ahead = walk(seed, moves, true)
    assert.ok(text([...ahead.world.places]) === text([...plain.world.places]), `places of seed ${seed}`)
    assert.ok(text([...ahead.world.tales]) === text([...plain.world.tales]), `tales of seed ${seed}`)
    assert.ok(text(ahead.state.map) === text(plain.state.map), `the window's cells, seed ${seed}`)
    assert.ok(text(ahead.state.entities) === text(plain.state.entities), `who stands there, seed ${seed}`)
    assert.ok(ahead.w.notes >= moves.length && ahead.w.notes <= 3 * moves.length, `${ahead.w.notes} scouts for ${moves.length} moves`)
    answered += ahead.taken
  }
  assert.ok(answered > 0, 'at least one answer came from the scout')
})
