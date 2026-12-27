// The cove (renderer/endless/cove.js): a wide wood bent round a small meadow like the
// letter C, set into one of the pieces beside home. One gap leads in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openCove, placeOfCove, sideOf, coveAt, landing, footOf, gateOf, PLACES } from '../renderer/endless/cove.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { makeWorld, getPiece, exportWorld } from '../renderer/wilds/world.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { TILE } from '../renderer/systems/entities.js'
import { resolveHarvest } from '../renderer/systems/lumber.js'

const SEEDS = Array.from({ length: 14 }, (_, i) => i * 15485863 + 11)
const quiet = fn => { const warn = console.warn; console.warn = () => {}; try { return fn() } finally { console.warn = warn } }
const pieces = new Map()
const made = (seed, wx = -1, wy = -1) => { const key = [seed, wx, wy].join(); if (!pieces.has(key)) pieces.set(key, quiet(() => generatePiece(seed, wx, wy))); return structuredClone(pieces.get(key)) }
// The piece of a world with the cove set into it, and as it was before.
const placed = new Map()
function withCove(seed) {
  if (!placed.has(seed)) {
    const [wx, wy] = placeOfCove(made(seed), (x, y) => made(seed, x, y), () => false).split(',').map(Number), piece = made(seed, wx, wy)
    placed.set(seed, { before: made(seed, wx, wy), piece, cove: openCove(piece, seed) })
  }
  return placed.get(seed)
}
const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
function reach(cells, from, shut = () => false) {
  const seen = new Set([`${from.x},${from.y}`]), stack = [from]
  while (stack.length) {
    const { x, y } = stack.pop()
    for (const [dx, dy] of EDGES) {
      const key = `${x + dx},${y + dy}`
      if (seen.has(key) || cells[y + dy]?.[x + dx]?.tile !== TILE.FLOOR || shut(x + dx, y + dy)) continue
      seen.add(key); stack.push({ x: x + dx, y: y + dy })
    }
  }
  return (x, y) => seen.has(`${x},${y}`)
}

test('it is a letter C: a ring of trees round open ground, with one gap in it, on the east', () => {
  let whole = 0
  for (const seed of SEEDS) {
    const { piece, cove } = withCove(seed)
    assert.equal(piece.cove, cove)
    const at = (dx, dy) => piece.cells[cove.y + dy][cove.x + dx]
    let ring = 0, bushes = 0
    for (let dy = -cove.high - 1; dy <= cove.high + 1; dy++) for (let dx = -cove.outer - 1; dx <= cove.outer + 1; dx++) {
      const side = sideOf(cove, dx, dy), c = at(dx, dy)
      if (side === 'in' || side === 'gap') assert.equal(c.tile, TILE.FLOOR, `seed ${seed}: ${c.overlay} stands ${dx},${dy}, in the ${side}`)
      if (side !== 'ring') continue
      ring++
      if (/^ow_bush/.test(c.overlay)) { bushes++; assert.equal(resolveHarvest(piece.cells, cove.x + dx, cove.y + dy), null, 'a bush that can be felled'); assert.notEqual(c.tile, TILE.FLOOR) }
      else assert.equal(resolveHarvest(piece.cells, cove.x + dx, cove.y + dy)?.def.tool, 'chop', `seed ${seed}: the ring at ${dx},${dy} is ${c.overlay}`)
    }
    assert.ok(ring >= 500 && bushes < 0.12 * ring, `seed ${seed}: a ring of ${ring} trees, ${bushes} of them bushes`)
    if (cove.outer === 19 && cove.high === 10) whole++
    // from outside one gets to the middle by the gap, and with the gap shut by no way at all
    assert.ok(reach(piece.cells, piece.spawnPoint)(cove.x, cove.y), `seed ${seed}: nobody can walk in`)
    assert.ok(!reach(piece.cells, piece.spawnPoint, (x, y) => sideOf(cove, x - cove.x, y - cove.y) === 'gap')(cove.x, cove.y), `seed ${seed}: there is another way in`)
    // the gap: three cells high, on the side of the sunrise
    for (let dy = -2; dy <= 2; dy++) assert.equal(sideOf(cove, cove.outer, dy), Math.abs(dy) <= 1 ? 'gap' : 'ring')
    assert.equal(sideOf(cove, -cove.inner - 1, 0), 'ring')
  }
  assert.ok(whole >= 0.9 * SEEDS.length, `room for all of it in ${whole} worlds of ${SEEDS.length}`)
  // (and where there is no room for all of it there is a smaller one)
  const { cove } = withCove(332601)
  assert.deepEqual([cove.outer, cove.high], [13, 8])
})

// (the outside beside him, and beyond his own hole nothing of it, or he would be shut in)
test('wherever an axe can let him in there is wood to go on into', () => {
  for (const seed of SEEDS) {
    const { piece, cove } = withCove(seed), side = (dx, dy) => sideOf(cove, dx, dy)
    const isDeep = (dx, dy) => side(dx, dy) === 'ring' && EDGES.every(([ex, ey]) => ['ring', 'in'].includes(side(dx + ex, dy + ey)))
    const joined = new Set(['-4,0']), stack = [[-4, 0]]
    while (stack.length) { const [dx, dy] = stack.pop(); for (const [ex, ey] of EDGES) { const key = `${dx + ex},${dy + ey}`; if (!joined.has(key) && isDeep(dx + ex, dy + ey)) { joined.add(key); stack.push([dx + ex, dy + ey]) } } }
    for (let dy = -cove.high; dy <= cove.high; dy++) for (let dx = -cove.outer; dx <= cove.outer; dx++) {
      const x = cove.x + dx, y = cove.y + dy
      if (side(dx, dy) !== 'ring' || !resolveHarvest(piece.cells, x, y)) continue
      if (!EDGES.some(([ex, ey]) => side(dx + ex, dy + ey) === 'out' && (piece.cells[y + ey][x + ex].tile === TILE.FLOOR || resolveHarvest(piece.cells, x + ex, y + ey)))) continue
      assert.ok([-1, 0, 1].some(ey => [-1, 0, 1].some(ex => joined.has(`${dx + ex},${dy + ey}`))), `seed ${seed}: the ring at ${dx},${dy} is a strip by itself`)
    }
  }
})

test('nothing the piece held is lost, moved or cut off by it', () => {
  for (const seed of SEEDS) {
    const { before, piece, cove } = withCove(seed)
    for (const list of ['spawns', 'doors', 'caves', 'gates']) assert.deepEqual(piece[list], before[list])
    assert.deepEqual(piece.signs.slice(0, before.signs.length), before.signs)
    const could = reach(before.cells, before.spawnPoint), can = reach(piece.cells, piece.spawnPoint)
    const gates = Object.entries(piece.gates).filter(([side]) => !piece.shut.includes(side)).map(([, g]) => g)
    for (const p of [...piece.spawns, ...piece.doors, ...before.caves, ...gates]) if (could(p.x, p.y)) assert.ok(can(p.x, p.y), `seed ${seed}: ${JSON.stringify(p)} is cut off`)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const a = before.cells[y][x], b = piece.cells[y][x]
      if (a.tile === b.tile && a.skin === b.skin && a.overlay === b.overlay) continue
      // (the piece's outermost cells are as the next piece has them)
      assert.ok(Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) >= 1, `seed ${seed}: the edge changed at ${x},${y}`)
      assert.doesNotMatch(a.skin, /^ow_(dirt|path|road|cobble|pave)/, `seed ${seed}: it stands on a way at ${x},${y}`)
      assert.ok(Math.abs(x - cove.x) <= cove.outer + 4 && Math.abs(y - cove.y) <= cove.high + 4, `seed ${seed}: it reaches ${x},${y}`)
    }
  }
})

test('no tree is left half a tree by it', () => {
  const HALVES = [[-1, 'ow_tree_pine_trunk', 'ow_tree_pine_top'], [1, 'ow_tree_pine_top', 'ow_tree_pine_trunk']]
  const halves = cells => cells.flatMap((row, y) => row.flatMap((c, x) => HALVES.some(([up, half, mate]) => c.overlay === half && cells[y + up]?.[x]?.overlay !== mate) ? [`${x},${y}`] : []))
  let cut = 0
  for (const seed of SEEDS) {
    const { before, piece, cove } = withCove(seed), was = halves(before.cells)
    assert.deepEqual(halves(piece.cells).filter(at => !was.includes(at)), [], `seed ${seed}`)
    before.cells.forEach((row, y) => row.forEach((c, x) => { if (/pine/.test(c.overlay) && /small/.test(piece.cells[y][x].overlay) && sideOf(cove, x - cove.x, y - cove.y) === 'out') cut++ }))
  }
  assert.ok(cut > 5, `only ${cut} trees were cut in half by them all`)
})

test('stepping on it leads where it should: by the gap to the plain, through the trees into the wood', () => {
  const cove = { x: 50, y: 40, outer: 19, inner: 2, high: 10, held: new Set(['-7,-9']), label: 'cove' }
  const leads = (dx, dy) => coveAt([cove], 50 + dx, 40 + dy)?.endless ?? null
  assert.equal(leads(22, 0), null, 'outside it nothing happens')
  assert.equal(leads(20, 2), null)
  // (from the clear ground before the gap on)
  for (const dy of [-1, 0, 1]) for (const dx of [21, 20, 19, 9]) assert.equal(leads(dx, dy), 'plains')
  assert.equal(leads(0, 0), 'plains', 'whoever is inside, however he came there, is on the plain')
  for (const [dx, dy] of [[-19, 0], [0, 10], [0, -10], [17, 9], [-6, 6], [19, 2], [9, -3]]) assert.equal(leads(dx, dy), 'woods', `${dx},${dy}`)
  assert.equal(leads(-7, -9), null, 'a path that runs through its edge is only a path')
  assert.equal(coveAt([], 50, 40), null)
  assert.equal(coveAt(undefined, 50, 40), null)
})

test('a game left on ground it now stands on is taken up beside it', () => {
  const { piece, cove } = withCove(SEEDS[3])
  const open = (x, y) => piece.cells[y]?.[x]?.tile === TILE.FLOOR
  const foot = footOf(cove)
  assert.ok(open(foot.x, foot.y) && sideOf(cove, foot.x - cove.x, foot.y - cove.y) === 'out')
  assert.deepEqual(landing(cove, cove.x, cove.y, open), foot, 'from the meadow, to the foot of the gap')
  assert.deepEqual(landing(cove, cove.x + cove.outer, cove.y, open), foot)
  assert.deepEqual(landing(cove, cove.x - 8, cove.y, open), foot, 'and from the thick of the trees')
  let beside = 0
  for (let dy = -cove.high; dy <= cove.high; dy++) for (let dx = -cove.outer; dx <= cove.outer; dx++) {
    if (sideOf(cove, dx, dy) !== 'ring') continue
    const at = landing(cove, cove.x + dx, cove.y + dy, open)
    assert.ok(open(at.x, at.y), 'he wakes on open ground')
    assert.equal(sideOf(cove, at.x - cove.x, at.y - cove.y), 'out')
    if (at.x === foot.x && at.y === foot.y) continue
    assert.equal(Math.abs(at.x - cove.x - dx) + Math.abs(at.y - cove.y - dy), 1, 'beside where he was')
    beside++
  }
  assert.ok(beside > 20)
  assert.equal(landing(cove, 2, 2, open), null, 'anywhere else he stays where he was')
})

test('every world has exactly one, in a piece beside home, whichever of them was made first', () => {
  for (const seed of [91, 7, 1718615642, 1627191775]) {
    const where = order => {
      const world = makeWorld(null, { seed })
      const has = order.filter(([wx, wy]) => { const { cove } = quiet(() => getPiece(world, wx, wy)); return cove && !cove.solid })
      return JSON.stringify(has)
    }
    const ring = [-1, 0, 1].flatMap(wy => [-1, 0, 1].map(wx => [wx, wy]))
    const at = where(ring)
    assert.equal(JSON.parse(at).length, 1, `seed ${seed}: coves at ${at}`)
    assert.equal(where([...ring].reverse()), at, `seed ${seed}: it moves with the order the land is seen in`)
    assert.ok(JSON.parse(at)[0].join() !== '0,0', 'not in the home village')
  }
  assert.equal(quiet(() => getPiece(makeWorld(null, { seed: 91 }), 5, 5)).cove, undefined)
})

test('it stands clear of any place a tale has, and where it once stood it stays', () => {
  const pieces = (world, fn) => PLACES.map(([wx, wy]) => quiet(() => getPiece(world, wx, wy))).filter(fn).map(p => p.key)
  const has = world => pieces(world, p => p.cove)
  for (const seed of [91, 7, 5, 1718615642]) {
    const [at] = has(makeWorld(null, { seed }))
    const told = makeWorld(null, { seed })
    told.places.set(at, { id: 'elk', village: '0,0', done: false })
    const [now, ...more] = has(told)
    assert.ok(now && now !== at && !more.length, `seed ${seed}: at ${now}, in the place of a tale`)
    // the tale is done with, and the game taken up again: it does not move back
    const saved = JSON.parse(JSON.stringify(exportWorld(told)))
    saved.places = {}
    assert.deepEqual(has(makeWorld(saved)), [now])
    // (but in land that is made by another generator it finds its place anew)
    assert.deepEqual(has(makeWorld({ ...saved, gen: 1 })), [at])
    // and with a tale in every one of its places it is there all the same
    const full = makeWorld(null, { seed })
    for (const place of PLACES) full.places.set(place.join(), { id: 'elk', village: '0,0', done: false })
    assert.equal(has(full).length, 1)
  }
})

test('it is drawn with what the Wilds load', () => {
  const have = new Set(WILDS_SKINS), missing = new Set(), { piece } = withCove(SEEDS[0])
  for (const c of piece.cells.flat()) for (const name of [c.skin, c.overlay]) if (name && !have.has(name)) missing.add(name)
  assert.deepEqual([...missing], [])
})
