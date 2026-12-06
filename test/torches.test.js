import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { torchesOf, stairsOf, stairRunsOf, cellHash } from '../renderer/systems/torches.js'
import { TORCH } from '../renderer/data/light.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { generateLevel } from '../renderer/systems/map.js'
import { LEVEL_CONFIG } from '../renderer/data/levels.js'

// A w × h block of wall with floor carved at each [x0, y0, x1, y1) given.
function carved(w, h, rects) {
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ tile: TILE.WALL })))
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map[y][x].tile = TILE.FLOOR
  return map
}
// A level as the game makes it, the same on every run (Math.random seeded).
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
function level(depth, seed) {
  const real = Math.random
  Math.random = mulberry(seed)
  try {
    const cfg = LEVEL_CONFIG.find(c => c.depth === depth)
    return generateLevel(depth, cfg.mapW, cfg.mapH)
  } finally { Math.random = real }
}
const OPEN = new Set([TILE.FLOOR, TILE.SAND, TILE.FLOOR_WOOD])
const candidate = (map, x, y) => map[y][x].tile === TILE.WALL && !map[y][x].overlay && OPEN.has(map[y + 1]?.[x]?.tile)
const near = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= TORCH.gap
const cells = ts => ts.map(t => [t.x, t.y])

describe('wall torches', () => {
  it('the cell hash is a number in [0, 1), the same for the same cell, another for another salt', () => {
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
      const h = cellHash(x, y)
      assert.ok(h >= 0 && h < 1)
      assert.equal(h, cellHash(x, y))
      assert.notEqual(h, cellHash(x, y, 1))
    }
    // spread: about a fifth of the cells of a 60 × 60 block fall under 0.2
    let n = 0
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) if (cellHash(x, y) < 0.2) n++
    assert.ok(n > 3600 * 0.17 && n < 3600 * 0.23, `${n} of 3600`)
  })

  it('the same map gives the same torches, and they are kept for it', () => {
    const a = carved(120, 9, [[1, 4, 119, 5]]), b = carved(120, 9, [[1, 4, 119, 5]])
    assert.ok(torchesOf(a).length > 0)
    assert.deepEqual(cells(torchesOf(a)), cells(torchesOf(b)))
    assert.ok(torchesOf(a) === torchesOf(a), 'worked out once a map')
    for (const t of torchesOf(a)) {
      assert.equal(t.id, `t${t.x},${t.y}`)
      assert.ok(t.ph >= 0 && t.ph < Math.PI * 2)
    }
  })

  it('a torch hangs only on a wall with open floor to its south', () => {
    // a corridor (row 4), a room further down (rows 14-20, so the gap leaves
    // its wall free of the corridor's torches) with columns along its top row,
    // and walls over nothing but wall: the room's south wall, the bottom row
    const map = carved(140, 24, [[1, 4, 139, 5], [1, 14, 139, 21]])
    for (let x = 1; x < 139; x += 2) map[14][x].tile = TILE.COLUMN   // half the room's top row is columns
    for (let x = 3; x < 139; x += 6) map[13][x].overlay = 'ow_banner'   // and some of the wall above it carries a thing
    const ts = torchesOf(map)
    assert.ok(ts.length > 10, `${ts.length} torches`)
    for (const t of ts) assert.ok(candidate(map, t.x, t.y), `(${t.x}, ${t.y}) is no wall over open floor`)
    assert.ok(ts.some(t => t.y === 3) && ts.some(t => t.y === 13), 'the corridor and the room both have some')
  })

  it('no two torches lie within the gap, and none is left out that the rule takes', () => {
    for (const map of [carved(140, 24, [[1, 4, 139, 5], [1, 14, 139, 21]]), level(2, 3).map, level(4, 9).map]) {
      const ts = torchesOf(map)
      for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
        assert.ok(!near(ts[i], ts[j]), `(${ts[i].x}, ${ts[i].y}) and (${ts[j].x}, ${ts[j].y})`)
      }
      // in row order, a candidate under the share is taken unless one taken before it is near
      const taken = new Set(ts.map(t => t.id)), before = []
      for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
        if (!candidate(map, x, y) || cellHash(x, y) >= TORCH.share) continue
        const want = !before.some(b => near(b, { x, y }))
        assert.equal(taken.has(`t${x},${y}`), want, `(${x}, ${y})`)
        if (want) before.push({ x, y })
      }
    }
  })

  it('a wall cell that changes moves the torches once it is marked dirty', () => {
    const map = carved(120, 9, [[1, 4, 119, 5]])
    const first = torchesOf(map), t = first[0]
    map[t.y + 1][t.x].tile = TILE.WALL   // the floor in front of it walled up
    assert.ok(torchesOf(map) === first, 'unmarked, the kept torches stand')
    markTileDirty(map, t.x, t.y + 1)
    const after = torchesOf(map)
    assert.ok(after !== first)
    assert.ok(!after.some(u => u.x === t.x && u.y === t.y), 'no torch over the new wall')
  })

  it('stairs: every stair cell, by its cell', () => {
    const map = carved(12, 12, [[1, 1, 11, 11]])
    map[2][3].tile = TILE.STAIR; map[1][3].tile = TILE.STAIRS_UP; map[9][9].tile = TILE.STAIRS_DOWN
    assert.deepEqual(stairsOf(map).map(s => s.id).sort(), ['s3,1', 's3,2', 's9,9'])
    assert.ok(stairsOf(map) === stairsOf(map))
  })

  it('stair runs: stair cells side by side (not corner to corner) are one run, known by its first cell in row order', () => {
    const map = carved(12, 12, [[1, 1, 11, 11]])
    // a run bent round a corner (its first cell in row order is not where a walk along it starts), a lone
    // cell touching it only at a corner, and a pair
    for (const [x, y] of [[4, 2], [4, 3], [3, 3], [2, 3], [2, 2], [5, 4], [8, 8], [9, 8]]) map[y][x].tile = TILE.STAIR
    const runs = stairRunsOf(map)
    assert.deepEqual(runs.map(r => r.id), ['s2,2', 's5,4', 's8,8'])
    assert.deepEqual(runs[0].cells.map(c => [c.x, c.y]), [[2, 2], [4, 2], [2, 3], [3, 3], [4, 3]], 'its cells in row order')
    assert.deepEqual(runs[1].cells.map(c => [c.x, c.y]), [[5, 4]])
    assert.ok(stairRunsOf(map) === runs, 'kept as the torches are')
  })

  it('on two levels a depth as the game makes them, a screen holds two to five on average and at most ten', () => {
    // a 32 × 22-cell view (1024 × 704) centred on every floor cell, the torches whose cell's middle is in it.
    // (Over 600 levels, 5 had a spot where a view held eleven: the hash and the gap make no hard cap.)
    for (let depth = 1; depth <= 5; depth++) {
      let views = 0, sum = 0, most = 0
      for (const seed of [1, 2]) {
        const { map, rooms } = level(depth, seed)
        if (rooms.length === 1) continue   // the generator's empty fallback room
        const ts = torchesOf(map)
        for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
          if (!OPEN.has(map[y][x].tile)) continue
          let n = 0
          for (const t of ts) if (Math.abs(t.x - x) <= 16 && Math.abs(t.y - y) <= 11) n++
          views++; sum += n; most = Math.max(most, n)
        }
      }
      assert.ok(views > 0)
      assert.ok(sum / views >= 2 && sum / views <= 5 && most <= 10, `depth ${depth}: ${(sum / views).toFixed(2)} on average, ${most} at most`)
    }
  })
})
