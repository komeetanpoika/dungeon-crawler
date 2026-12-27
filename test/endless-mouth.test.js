// The way into the endless wood by its door (renderer/endless/mouth.js): a thicket west
// of the home village, set into the piece the Wilds' generator made without taking
// anything from it. (That one goes in without seeing it: endless-unseen.test.js. And
// out again: endless-breach.test.js.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openMouth, hasMouth, mouthFoot } from '../renderer/endless/mouth.js'
import { sideOf, coveAt, landing } from '../renderer/endless/cove.js'
import { woods } from '../renderer/endless/woods.js'
import { harvest, resolveHarvest } from '../renderer/systems/lumber.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { makeWorld, getPiece } from '../renderer/wilds/world.js'
import { PIECE, FRAME } from '../renderer/wilds/layout.js'
import { WILDS_SKINS } from '../renderer/wilds/terrain.js'
import { TILE } from '../renderer/systems/entities.js'
import { signNearby } from '../renderer/systems/signs.js'

const SEEDS = Array.from({ length: 80 }, (_, i) => i * 104729 + 3)
const quiet = fn => { const warn = console.warn; console.warn = () => {}; try { return fn() } finally { console.warn = warn } }
const made = seed => quiet(() => generatePiece(seed, -1, 0))
function reach(cells, from) {
  const seen = new Uint8Array(PIECE * PIECE), stack = [from.y * PIECE + from.x]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % PIECE, y = (i - x) / PIECE
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cells[y + dy]?.[x + dx], j = (y + dy) * PIECE + x + dx
      if (c?.tile === TILE.FLOOR && !seen[j]) { seen[j] = 1; stack.push(j) }
    }
  }
  return (x, y) => seen[y * PIECE + x] === 1
}

test('in every world there is one, and a trail\'s walk leads to its lamps', () => {
  let whole = 0
  for (const seed of SEEDS) {
    const piece = made(seed), thicket = openMouth(piece, seed)
    assert.ok(thicket, `seed ${seed}: no room for the thicket`)
    assert.equal(piece.cove, thicket, 'it is met with as a cove is')
    const { x, y, high, outer, lamps, foot } = thicket, { cells } = piece, can = reach(cells, piece.spawnPoint)
    if (outer === 13) whole++
    // stones up to a notch in its south side, a lamp to either side of that, and trees behind it
    assert.ok(can(x + foot[0], y + foot[1]) && can(x, y + high), `seed ${seed}: nobody can walk to it`)
    assert.equal(sideOf(thicket, 0, high), 'out')
    assert.match(cells[y + high][x].skin, /cobble/)
    assert.deepEqual(lamps, [[-1, high], [1, high]])
    for (const [dx, dy] of lamps) assert.match(cells[y + dy][x + dx].overlay, /lamp_lit/)
    assert.equal(sideOf(thicket, 0, high - 1), 'ring')
    const tree = resolveHarvest(cells, x, y + high - 1)
    assert.ok(tree, `seed ${seed}: no tree to cut into between the lamps`)
    // and that is the way in: the first tree he fells there, and nothing before it
    for (let dy = high; dy <= foot[1]; dy++) assert.equal(coveAt([thicket], x, y + dy), null)
    while (!harvest(cells, tree.x, tree.y, { chop: 2 }).felled);
    assert.deepEqual([coveAt([thicket], x, y + high - 1)?.endless, cells[y + high - 1][x].tile], ['woods', TILE.FLOOR])
    // and a sign beside the way up to it
    const sign = signNearby(piece.signs, x, y + high + 2)
    assert.ok(sign?.lines.length && sign.title, `seed ${seed}: no sign`)
  }
  assert.ok(whole > 0.85 * SEEDS.length, `only ${whole} of ${SEEDS.length} are as large as they should be`)
})

test('a hatchet lies by its stones, and is one of the piece\'s own things: once taken it is gone', () => {
  for (const seed of SEEDS.slice(0, 20)) {
    const before = made(seed), piece = made(seed), { x, y, high } = openMouth(piece, seed), [axe, ...more] = piece.spawns.slice(before.spawns.length)
    assert.equal(more.length, 0)
    assert.deepEqual([axe.kind, axe.contents.weaponType, axe.contents.chop], ['floating_pickup', 'hatchet', 1])
    assert.deepEqual([axe.x, axe.y], [x - 1, y + high + 2])
    assert.ok(reach(piece.cells, piece.spawnPoint)(axe.x, axe.y))
  }
})

test('a game left on its ground is taken up beside it', () => {
  const piece = made(5), thicket = openMouth(piece, 5), { x, y, high, foot } = thicket, open = (cx, cy) => piece.cells[cy]?.[cx]?.tile === TILE.FLOOR
  // (where he cut in between the lamps; and an old save's, in the middle of what stands there now)
  assert.deepEqual(landing(thicket, x, y + high - 1, open), { x, y: y + high })
  assert.deepEqual(landing(thicket, x, y, open), { x: x + foot[0], y: y + foot[1] })
  assert.equal(landing(thicket, x, y + high + 1, open), null)
})

test('nothing the piece held is lost, moved or cut off, and its frame is as its neighbours know it', () => {
  for (const seed of SEEDS) {
    const before = made(seed), piece = made(seed)
    openMouth(piece, seed)
    assert.deepEqual(piece.spawns.slice(0, before.spawns.length), before.spawns)
    assert.deepEqual(piece.doors, before.doors)
    assert.deepEqual(piece.gates, before.gates)
    assert.deepEqual(piece.caves, before.caves)
    assert.deepEqual(piece.signs.slice(0, before.signs.length), before.signs)
    const could = reach(before.cells, before.spawnPoint), can = reach(piece.cells, piece.spawnPoint)
    const gates = Object.entries(piece.gates).filter(([side]) => !piece.shut.includes(side)).map(([, g]) => g)
    for (const p of [...piece.spawns, ...piece.doors, ...before.caves, ...gates]) if (could(p.x, p.y)) assert.ok(can(p.x, p.y), `seed ${seed}: ${JSON.stringify(p)} is cut off`)
    let changed = 0
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const a = before.cells[y][x], b = piece.cells[y][x]
      if (a.tile === b.tile && a.skin === b.skin && a.overlay === b.overlay) continue
      changed++
      assert.ok(Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) >= FRAME, `seed ${seed}: the frame changed at ${x},${y}`)
      // what is walked on by a trail or a road is never taken for it
      assert.doesNotMatch(a.skin, /^ow_(dirt|path|road|cobble|pave)/, `seed ${seed}: it stands on a way at ${x},${y}`)
    }
    assert.ok(changed <= 33 * 23, `seed ${seed}: ${changed} cells changed: that is no thicket any more`)
  }
})

test('it never stands where it would shut a way: not in the one neck of land that leads on, though that is nearest', () => {
  // two meadows, one north of the other, joined by a neck as wide as the thicket right by the gate from home
  const wall = () => ({ tile: TILE.WALL, skin: 'ow_water_0' }), grass = () => ({ tile: TILE.FLOOR, skin: 'ow_grass_0' })
  const inside = (x, y) => (y >= 8 && y <= 22 && x >= 40 && x <= 71) || (y > 22 && y < 50 && x >= 56 && x <= 66) || (y >= 50 && y <= 71 && x >= 8 && x <= 71)
  const cells = Array.from({ length: PIECE }, (_, y) => Array.from({ length: PIECE }, (_, x) => inside(x, y) ? grass() : wall()))
  const piece = { key: '-1,0', cells, spawns: [{ kind: 'chest', x: 45, y: 12 }], doors: [], caves: [], signs: [], points: [], coach: null, spawnPoint: { x: 20, y: 60 }, gates: { E: { x: 71, y: 36 } } }
  const mouth = openMouth(piece, 1)
  assert.ok(mouth, 'the meadow has room for it')
  const can = reach(piece.cells, piece.spawnPoint)
  assert.ok(can(45, 12), `the chest is cut off by a thicket at ${mouth.x},${mouth.y}`)
  assert.ok(can(mouth.x, mouth.y + mouth.high))
})

test('it stands on grass and what grows there, and nowhere that rocks lay together: those are a place', () => {
  const isRock = ({ cells }, x, y) => /^ow_rock/.test(cells[y]?.[x]?.overlay ?? ''), near = Array.from({ length: 49 }, (_, i) => [i % 7 - 3, Math.floor(i / 7) - 3]).filter(([dx, dy]) => dx || dy)
  for (const seed of [11, 23, 37, 41, 59, 73, 97, 113]) {
    const before = quiet(() => generatePiece(seed, -1, 0)), piece = quiet(() => generatePiece(seed, -1, 0))
    if (!openMouth(piece, seed)) continue
    piece.cells.forEach((row, y) => row.forEach((c, x) => { if (isRock(before, x, y) && near.some(([dx, dy]) => isRock(before, x + dx, y + dy))) assert.equal(c.overlay, before.cells[y][x].overlay, `seed ${seed}: a rock at ${x},${y} is gone`) }))
  }
})

test('the world has the one, by the home village, and keeps it as it is', () => {
  const world = makeWorld(null, { seed: 77 }), pieceAt = (wx, wy) => quiet(() => getPiece(world, wx, wy))
  const west = pieceAt(-1, 0)
  assert.ok(west.cove.solid)
  assert.equal(pieceAt(-1, 0), west, 'asked again it is the same piece, not given a second one')
  for (const [wx, wy] of [[0, 0], [1, 0], [0, -1], [-1, -1], [-1, 1], [-2, 0], [5, 5]]) {
    assert.equal(hasMouth(wx, wy), false)
    assert.ok(!pieceAt(wx, wy).cove?.solid, `piece ${wx},${wy}`)
  }
  assert.deepEqual(mouthFoot(pieceAt), { X: west.cove.x - PIECE, Y: west.cove.y + west.cove.high + 3 })
})

test('everything the thicket and the wood are drawn with is loaded with the Wilds', () => {
  const have = new Set(WILDS_SKINS), missing = new Set()
  const look = c => { for (const name of [c.skin, c.overlay]) if (name && !have.has(name)) missing.add(name) }
  const piece = made(5)
  openMouth(piece, 5)
  piece.cells.flat().forEach(look)
  woods.door.cells.forEach(look)
  for (let Y = 0; Y < 90; Y++) for (let X = 0; X < 90; X++) { look(woods.grow(1, X, Y)); look(woods.cut(1, X, Y)) }
  assert.deepEqual([...missing], [])
})
