// A creature's ground (renderer/systems/ground.js): the tiles it never leaves, measured by foot, the rounds it walks
// on them, and a search for a way that keeps to one (renderer/systems/nav.js findPath).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { groundOf, groundAlong, onGround, ownGround, roundsOn, stepsFrom } from '../renderer/systems/ground.js'
import { buildNavGrid, findPath } from '../renderer/systems/nav.js'
import { shiftDeep } from '../renderer/wilds/shift.js'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'

// floor with a wall all round, and `walls` as boxes [x0, y0, x1, y1]
function plain(w, h, walls = []) {
  const map = createMap(w, h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map[y][x].tile = TILE.FLOOR
  for (const [x0, y0, x1, y1] of walls) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map[y][x].tile = TILE.WALL
  return map
}
// a ground of any shape: the tiles for which `is(x, y)`
function shaped(w, h, is) {
  const bits = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (is(x, y)) bits[y * w + x] = 1
  return { at: { x: 0, y: 0 }, w, h, bits }
}

describe('a ground', () => {
  it('is the tiles within so many steps by foot', () => {
    const g = groundOf(plain(41, 41, [[1, 24, 38, 24]]), 20, 20, 14)   // (the wall is passed at x 39 only)
    for (const [x, y] of [[20, 20], [34, 20], [6, 6], [34, 6], [20, 23]]) assert.ok(onGround(g, x, y), `${x},${y}`)
    for (const [x, y] of [[35, 20], [5, 20], [20, 5], [20, 24], [20, 26], [-1, 20], [400, 20]]) assert.ok(!onGround(g, x, y), `${x},${y}`)
  })

  it('cuts no corner', () => {
    const map = plain(41, 41, [[21, 20, 21, 20]])
    assert.ok(!onGround(groundOf(map, 20, 20, 1), 21, 19), 'past the corner of a wall')
    assert.ok(onGround(groundOf(map, 20, 20, 2), 21, 19), 'round it, in two steps')
    assert.equal(stepsFrom(map, 20, 20, 14).get(19 * 41 + 21), 2)
  })

  it('moves with its owner and with nobody else', () => {
    const g = groundOf(plain(41, 41), 20, 20, 3), a = { x: 20, y: 20, ground: ownGround(g) }, b = { x: 20, y: 20, ground: ownGround(g) }
    shiftDeep(a, 100, -5)
    assert.ok(onGround(a.ground, 123, 15) && !onGround(a.ground, 23, 20))
    assert.ok(onGround(b.ground, 23, 20) && !onGround(b.ground, 123, 15))
    assert.ok(a.ground.bits === b.ground.bits, 'and what it is made of is there once')
  })

  it('can lie round many places at once, so many steps round each', () => {
    const map = plain(41, 41), g = groundAlong(map, [[8, 8, 2], [30, 30, 3], [12, 8, 2]])
    for (const [x, y] of [[8, 8], [10, 10], [14, 6], [33, 33], [27, 27]]) assert.ok(onGround(g, x, y), `${x},${y}`)
    for (const [x, y] of [[20, 20], [15, 8], [26, 30], [8, 11]]) assert.ok(!onGround(g, x, y), `${x},${y}`)
    // (the same as each of them by itself, whichever is nearer and whatever stands between)
    const walls = plain(41, 41, [[1, 12, 30, 12], [18, 13, 18, 30], [25, 5, 25, 11]]), posts = [[10, 9, 14], [22, 9, 6], [16, 15, 9], [35, 30, 0], [10, 9, 3]]
    const each = posts.map(([x, y, n]) => groundOf(walls, x, y, n)), all = groundAlong(walls, posts)
    for (let y = 0; y < 41; y++) for (let x = 0; x < 41; x++) assert.equal(onGround(all, x, y), each.some(o => onGround(o, x, y)), `${x},${y}`)
  })
})

describe('rounds on a ground', () => {
  const map = plain(41, 41, [[1, 23, 38, 23]]), g = groundOf(map, 20, 20, 14)
  it('are three tiles at most, by foot from the post, and apart from each other', () => {
    const points = roundsOn(map, g, 20, 20, 5), steps = stepsFrom(map, 20, 20, 5)
    assert.equal(points.length, 3)
    for (const p of points) assert.ok(steps.has(p.y * 41 + p.x) && onGround(g, p.x, p.y), `${p.x},${p.y}`)
    assert.equal(steps.get(points[0].y * 41 + points[0].x), 5, 'the first as far as it goes')
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) assert.ok(Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y) >= 3)
  })

  it('never lie where one is walked behind, nor off the ground', () => {
    const roofed = plain(41, 41)
    for (let y = 1; y < 40; y++) for (let x = 1; x < 40; x++) if (x !== 20 && y !== 20) roofed[y][x].over = 'roof'
    for (const p of roundsOn(roofed, groundOf(roofed, 20, 20, 14), 20, 20, 5)) assert.ok(p.x === 20 || p.y === 20, `${p.x},${p.y}`)
    for (const p of roundsOn(map, groundOf(map, 20, 20, 2), 20, 20, 5)) assert.ok(Math.max(Math.abs(p.x - 20), Math.abs(p.y - 20)) <= 2)
  })

  it('are the post alone for one who stands watch', () => {
    assert.deepEqual(roundsOn(map, g, 20, 20, 0), [{ x: 20, y: 20 }])
  })
})

describe('a way on a ground', () => {
  // open floor; the ground has a gap in it, a block from the north down to y 15
  const map = plain(30, 30), nav = buildNavGrid(map), g = shaped(30, 30, (x, y) => !(x >= 8 && x <= 11 && y <= 15))
  const along = (from, p) => [from, ...p.map(({ x, y }) => [x, y])]

  it('keeps to it, however much shorter it is to leave it', () => {
    const free = findPath(nav, 5, 10, 15, 10, 1), kept = findPath(nav, 5, 10, 15, 10, 1, g)
    assert.equal(free.length, 10)
    assert.ok(kept.length > 14 && kept.every(p => onGround(g, p.x, p.y)))
    assert.deepEqual(kept.at(-1), { x: 15, y: 10 })
    // and past the gap's corners it goes square, as past a wall's
    const way = along([5, 10], kept)
    for (let i = 1; i < way.length; i++) { const [[x, y], [u, v]] = [way[i - 1], way[i]]; assert.ok(onGround(g, x, v) && onGround(g, u, y), `${x},${y} to ${u},${v}`) }
  })

  it('is none to a tile off it, and any way to one who stands off it', () => {
    assert.equal(findPath(nav, 5, 10, 9, 10, 1, g), null)
    assert.equal(findPath(nav, 9, 10, 15, 10, 1, g).length, 6)
  })

  it('leaves the search as it was for everybody else', () => {
    const before = JSON.stringify(findPath(nav, 3, 3, 26, 21, 1))
    findPath(nav, 5, 10, 15, 10, 1, g)
    assert.equal(JSON.stringify(findPath(nav, 3, 3, 26, 21, 1)), before)
    findPath(buildNavGrid(plain(50, 50)), 3, 3, 40, 40, 1)
    assert.equal(JSON.stringify(findPath(nav, 3, 3, 26, 21, 1)), before)
  })
})
