// The one way into the endless wood (renderer/endless/mouth.js): a small
// thicket west of the home village, set into the piece the Wilds' generator
// made without taking anything from it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openMouth, hasMouth } from '../renderer/endless/mouth.js'
import { GROUNDS } from '../renderer/endless/session.js'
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

test('in every world there is a way in, and a trail\'s walk leads to it', () => {
  for (const seed of SEEDS) {
    const piece = made(seed), mouth = openMouth(piece, seed)
    assert.ok(mouth, `seed ${seed}: no room for the thicket`)
    const { x, y } = mouth
    assert.ok(GROUNDS[mouth.endless], 'it opens on a land there is')
    assert.ok(piece.caves.includes(mouth), 'it is one of the piece\'s ways down')
    assert.ok(reach(piece.cells, piece.spawnPoint)(x, y), `seed ${seed}: nobody can walk to it`)
    // a gap between two lamps with the trees closed behind it: in from the south, and no other way
    assert.equal(piece.cells[y + 1][x].tile, TILE.FLOOR)
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]]) assert.equal(piece.cells[y + dy][x + dx].tile, TILE.WALL, `seed ${seed}: open ${dx},${dy} of the mouth`)
    // and a sign beside the way up to it
    const sign = signNearby(piece.signs, x, y + 2) ?? signNearby(piece.signs, x + 1, y + 2)
    assert.ok(sign?.lines.length && sign.title, `seed ${seed}: no sign`)
  }
})

test('nothing the piece held is lost, moved or cut off, and its frame is as its neighbours know it', () => {
  for (const seed of SEEDS) {
    const before = made(seed), piece = made(seed)
    const mouth = openMouth(piece, seed)
    assert.deepEqual(piece.spawns, before.spawns)
    assert.deepEqual(piece.doors, before.doors)
    assert.deepEqual(piece.gates, before.gates)
    assert.deepEqual(piece.caves.filter(c => c !== mouth), before.caves)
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
    assert.ok(changed <= 13 * 12, `seed ${seed}: ${changed} cells changed: that is no small thicket`)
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
  assert.ok(can(mouth.x, mouth.y))
})

test('it stands on grass and what grows there, and nowhere that a rock lay', () => {
  for (const seed of [11, 23, 37, 41, 59, 73, 97, 113]) {
    const before = quiet(() => generatePiece(seed, -1, 0)), piece = quiet(() => generatePiece(seed, -1, 0))
    if (!openMouth(piece, seed)) continue
    piece.cells.forEach((row, y) => row.forEach((c, x) => { if (/^ow_rock/.test(before.cells[y][x].overlay ?? '')) assert.equal(c.overlay, before.cells[y][x].overlay, `seed ${seed}: a rock at ${x},${y} is gone`) }))
  }
})

test('the world has the one, by the home village, and keeps it as it is', () => {
  const world = makeWorld(null, { seed: 77 })
  const mouths = piece => piece.caves.filter(c => c.endless)
  const west = quiet(() => getPiece(world, -1, 0))
  assert.equal(mouths(west).length, 1)
  assert.equal(quiet(() => getPiece(world, -1, 0)), west, 'asked again it is the same piece, not given a second mouth')
  for (const [wx, wy] of [[0, 0], [1, 0], [0, -1], [-1, -1], [-1, 1], [-2, 0], [5, 5]]) {
    assert.equal(hasMouth(wx, wy), false)
    assert.equal(mouths(quiet(() => getPiece(world, wx, wy))).length, 0, `piece ${wx},${wy}`)
  }
})

test('everything the thicket and the wood are drawn with is loaded with the Wilds', () => {
  const have = new Set(WILDS_SKINS), missing = new Set()
  const look = c => { for (const name of [c.skin, c.overlay]) if (name && !have.has(name)) missing.add(name) }
  const piece = made(5)
  openMouth(piece, 5)
  piece.cells.flat().forEach(look)
  const { woods } = GROUNDS
  woods.door.cells.forEach(look)
  for (let Y = 0; Y < 90; Y++) for (let X = 0; X < 90; X++) { look(woods.grow(1, X, Y)); look(woods.cut(1, X, Y)) }
  assert.deepEqual([...missing], [])
})
