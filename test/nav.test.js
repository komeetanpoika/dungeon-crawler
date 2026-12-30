import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createMap } from '../renderer/systems/map.js'
import { TILE } from '../renderer/systems/entities.js'
import { buildNavGrid, passable, clearanceFor, nearestPassable, canMoveTo, findPath, buildFlowField, fieldStep, patchNavCell } from '../renderer/systems/nav.js'
import { loadMonuments } from '../tools/pocket/monuments.mjs'

// 12x9 map: solid wall border, floor interior, one column at (x=6, y=4)
function columnMap() {
  const map = createMap(12, 9)
  for (let y = 1; y < 8; y++) for (let x = 1; x < 11; x++) map[y][x].tile = TILE.FLOOR
  map[4][6].tile = TILE.COLUMN
  return map
}

// Wall off every neighbour of (9,6) so it becomes a sealed 1-tile pocket.
// (Do this BEFORE buildNavGrid — the nav grid caches on map._nav.)
function sealPocket(map) {
  for (const [x, y] of [[8, 5], [9, 5], [10, 5], [8, 6], [10, 6], [8, 7], [9, 7], [10, 7]]) {
    map[y][x].tile = TILE.WALL
  }
}

describe('clearanceFor', () => {
  it('small entities need clearance 1, wide ones 2', () => {
    assert.equal(clearanceFor(4), 1)    // rats, guards
    assert.equal(clearanceFor(16), 1)   // exactly one tile
    assert.equal(clearanceFor(28), 2)   // cyclops (56px wide)
  })
})

describe('buildNavGrid', () => {
  it('computes walkability and clearance distances', () => {
    const map = columnMap()
    const nav = buildNavGrid(map)
    assert.equal(nav.w, 12)
    assert.equal(nav.h, 9)
    assert.equal(nav.clear[0 * 12 + 0], 0)          // wall tile: 0
    assert.equal(nav.clear[4 * 12 + 6], 0)          // column tile: 0
    assert.equal(nav.clear[4 * 12 + 5], 1)          // next to column: 1
    assert.ok(nav.clear[2 * 12 + 3] >= 2, 'open interior tile has clearance >= 2')
  })

  it('caches on map._nav', () => {
    const map = columnMap()
    assert.equal(buildNavGrid(map), buildNavGrid(map))
  })
})

describe('passable', () => {
  it('clearance 2 rejects tiles hugging a wall', () => {
    const nav = buildNavGrid(columnMap())
    assert.equal(passable(nav, 1, 1, 1), true)   // corner floor ok for small
    assert.equal(passable(nav, 1, 1, 2), false)  // too tight for wide entities
    assert.equal(passable(nav, 3, 2, 2), true)   // open interior ok
    assert.equal(passable(nav, -1, 0, 1), false) // out of bounds
  })
})

describe('nearestPassable', () => {
  it('finds an adjacent floor tile from inside a wall', () => {
    const nav = buildNavGrid(columnMap())
    const t = nearestPassable(nav, 0, 0, 1)
    assert.ok(t && passable(nav, t.x, t.y, 1))
  })
  it('returns null when nothing is close', () => {
    const map = createMap(30, 30) // all wall
    const nav = buildNavGrid(map)
    assert.equal(nearestPassable(nav, 15, 15, 1), null)
  })
})

describe('canMoveTo', () => {
  it('allows a small body on open floor, blocks overlap with the column', () => {
    const map = columnMap()
    assert.equal(canMoveTo(map, 3 * 32 + 16, 2 * 32 + 16, 4), true)
    // column tile spans x 192..224, y 128..160; body centre 2px left of it overlaps
    assert.equal(canMoveTo(map, 6 * 32 - 2, 4 * 32 + 16, 4), false)
  })

  it('a body as wide as a tile (half 16) stands at the centre of a tile beside a wall: touching is not overlapping', () => {
    const map = columnMap()   // column tile at (6,4)
    const cx = 5 * 32 + 16, cy = 4 * 32 + 16   // the tile west of it: the body's east edge is exactly the column's west edge
    assert.equal(canMoveTo(map, cx, cy, 16), true)
    assert.equal(canMoveTo(map, cx + 1, cy, 16), false, 'a pixel further is overlap')
  })
})

// The copper bowl's ring stops one by small squares, sixteen to the tile (`edge`,
// systems/fine.js). canMoveTo asks for no arrays since the phones' round; it has to
// answer as before for every such tile, whichever corner of the body is on it.
describe('canMoveTo by a line finer than a tile', () => {
  const S = 32, edges = [...new Set(loadMonuments(['lock']).lock.cells.map(c => c.edge))].filter(e => e !== undefined)
  const room = edge => { const map = createMap(9, 9); for (let y = 1; y < 8; y++) for (let x = 1; x < 8; x++) map[y][x].tile = TILE.FLOOR; Object.assign(map[4][4], { tile: TILE.WALL, edge }); return map }
  // by hand: every px of a square four px wider than the body, is it on one that stops?
  const free = (map, px, py, half) => {
    const corner = (x, y) => map[Math.floor(y / S)][Math.floor(x / S)], hi = half - 1e-6
    const under = [corner(px - half, py - half), corner(px + hi, py - half), corner(px - half, py + hi), corner(px + hi, py + hi)]
    if (under.some(t => t.edge === undefined && t.tile !== TILE.FLOOR)) return false
    if (under.every(t => t.edge === undefined)) return true
    let on = 0, all = 0
    for (let y = py - half - 4; y < py + half + 4; y++) for (let x = px - half - 4; x < px + half + 4; x++) {
      const t = corner(x, y)
      all++
      if (t.edge !== undefined && (t.edge >> ((Math.floor(y / 8) & 3) * 4 + (Math.floor(x / 8) & 3)) & 1)) on++
    }
    return on < all / 2
  }
  it('every tile of the ring, from all sides', () => {
    assert.ok(edges.length > 20, `${edges.length} kinds`)
    let stopped = 0, passed = 0
    for (const edge of edges) {
      const map = room(edge)
      for (const half of [4, 6, 12]) for (let py = 4 * S - 12; py <= 5 * S + 12; py += 7) for (let px = 4 * S - 12; px <= 5 * S + 12; px += 7) {
        const is = canMoveTo(map, px, py, half)
        assert.equal(is, free(map, px, py, half), `edge ${edge}, body ${half} at ${px},${py}`)
        is ? passed++ : stopped++
      }
    }
    assert.ok(stopped > 1000 && passed > 1000, `${stopped} stopped, ${passed} passed`)
  })
  it('a warded one stops whoever wards count for', () => {
    const map = room(0)
    assert.equal(canMoveTo(map, 4.5 * S, 4.5 * S, 6, true), true)
    map[4][4].ward = true
    assert.equal(canMoveTo(map, 4.5 * S, 4.5 * S, 6, true), false)
    assert.equal(canMoveTo(map, 4.5 * S, 4.5 * S, 6), true)
  })
})

describe('findPath', () => {
  it('routes around the column instead of through it', () => {
    const map = columnMap()
    const nav = buildNavGrid(map)
    const path = findPath(nav, 4, 4, 8, 4, 1)   // column at (6,4) sits on the straight line
    assert.ok(path && path.length >= 4)
    assert.ok(!path.some(p => p.x === 6 && p.y === 4), 'path avoids the column tile')
    assert.deepEqual(path[path.length - 1], { x: 8, y: 4 })
    // contiguous king-moves from the start tile
    let prev = { x: 4, y: 4 }
    for (const p of path) {
      assert.ok(Math.abs(p.x - prev.x) <= 1 && Math.abs(p.y - prev.y) <= 1)
      prev = p
    }
  })

  it('returns [] when start equals target and null when sealed off', () => {
    const map = columnMap()
    sealPocket(map) // walls around (9,6), see helper below
    const nav = buildNavGrid(map)
    assert.deepEqual(findPath(nav, 2, 2, 2, 2, 1), [])
    assert.equal(findPath(nav, 2, 2, 9, 6, 1), null)
  })

  it('wide entities get wide routes', () => {
    // 16x11 map, two rooms joined by a 1-tile-wide door at x=8
    const map = createMap(16, 11)
    for (let y = 1; y < 10; y++) for (let x = 1; x < 15; x++) map[y][x].tile = TILE.FLOOR
    for (let y = 1; y < 10; y++) if (y !== 5) map[y][8].tile = TILE.WALL
    const nav = buildNavGrid(map)
    assert.ok(findPath(nav, 3, 5, 13, 5, 1), 'small entity fits through the door')
    assert.equal(findPath(nav, 3, 5, 13, 5, 2), null, 'wide entity cannot')
  })

  it('substitutes an impassable start or target with the nearest passable tile', () => {
    const map = columnMap()
    const nav = buildNavGrid(map)
    // target is the column tile (6,4): impassable, resolves to an adjacent floor tile
    const path = findPath(nav, 2, 4, 6, 4, 1)
    assert.ok(path && path.length, 'path found to substituted target')
    const end = path[path.length - 1]
    assert.ok(!(end.x === 6 && end.y === 4), 'does not end on the column')
    assert.equal(Math.max(Math.abs(end.x - 6), Math.abs(end.y - 4)), 1, 'ends adjacent to it')
    // start inside the border wall (0,0) resolves to a floor tile and still paths
    const p2 = findPath(nav, 0, 0, 4, 2, 1)
    assert.ok(p2 && p2.length, 'path found from substituted start')
    assert.deepEqual(p2[p2.length - 1], { x: 4, y: 2 })
  })
})

describe('buildFlowField', () => {
  it('distance is 0 at the target and grows outward around obstacles', () => {
    const map = columnMap()
    const nav = buildNavGrid(map)
    const f = buildFlowField(nav, 8, 4, 1)
    assert.equal(f.dist[4 * 12 + 8], 0)
    assert.ok(f.dist[4 * 12 + 4] > 3, 'tile behind the column costs more than the crow flies')
    assert.equal(f.dist[0], Infinity)   // wall tile unreachable
  })

  it('clearance-2 field treats a 1-tile door as a wall', () => {
    const map = createMap(16, 11)
    for (let y = 1; y < 10; y++) for (let x = 1; x < 15; x++) map[y][x].tile = TILE.FLOOR
    for (let y = 1; y < 10; y++) if (y !== 5) map[y][8].tile = TILE.WALL
    const nav = buildNavGrid(map)
    const wide = buildFlowField(nav, 3, 5, 2)
    assert.equal(wide.dist[5 * 16 + 13], Infinity, 'far room unreachable for wide entities')
    const small = buildFlowField(nav, 3, 5, 1)
    assert.ok(isFinite(small.dist[5 * 16 + 13]))
  })

  it('a reused field gives the distances a fresh one does, and forgets cells it no longer reaches', () => {
    const map = createMap(20, 20)
    for (let y = 1; y < 19; y++) for (let x = 1; x < 19; x++) map[y][x].tile = TILE.FLOOR
    for (let y = 3; y < 15; y++) map[y][9].tile = TILE.WALL
    const nav = buildNavGrid(map)
    const first = buildFlowField(nav, 5, 5, 1, 6)
    assert.ok(Array.isArray(first.touched) && first.touched.length > 0, 'a limited field notes the cells it set')
    assert.ok(isFinite(first.dist[5 * 20 + 5]) && isFinite(first.dist[5 * 20 + 8]))
    const firstDist = first.dist
    const second = buildFlowField(nav, 12, 12, 1, 6, first)
    const fresh = buildFlowField(nav, 12, 12, 1, 6)
    assert.ok(second.dist === firstDist, 'filled in place')
    const differ = []
    for (let i = 0; i < 400; i++) if (!Object.is(second.dist[i], fresh.dist[i])) differ.push(i)
    assert.deepEqual(differ, [])
    assert.equal(second.dist[5 * 20 + 5], Infinity, 'the old target is forgotten')
    assert.equal(second.touched.length, fresh.touched.length)
    assert.equal(buildFlowField(nav, 12, 12, 1).touched, undefined, 'an unlimited field notes nothing')
  })
})

describe('fieldStep', () => {
  it('descending steps reach the target even around the column', () => {
    const map = columnMap()
    const nav = buildNavGrid(map)
    const f = buildFlowField(nav, 8, 4, 1)
    let pos = { x: 4, y: 4 }
    for (let i = 0; i < 40; i++) {
      const next = fieldStep(f, nav, pos.x, pos.y, 1, 'down')
      if (!next) break
      pos = next
    }
    assert.deepEqual(pos, { x: 8, y: 4 })
  })

  it('ascending increases distance, and returns null when cornered', () => {
    // dead-end corridor: floor only at y=4, x=1..5; player flood from (5,4)
    const map = createMap(8, 8)
    for (let x = 1; x <= 5; x++) map[4][x].tile = TILE.FLOOR
    const nav = buildNavGrid(map)
    const f = buildFlowField(nav, 5, 4, 1)
    const up = fieldStep(f, nav, 3, 4, 1, 'up')
    assert.deepEqual(up, { x: 2, y: 4 })       // away from the player
    assert.equal(fieldStep(f, nav, 1, 4, 1, 'up'), null)  // closed end: cornered
  })
})

describe('patchNavCell', () => {
  it('after any run of cells opening and closing, the grids are what a fresh build gives', () => {
    let seed = 7
    const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n }
    const w = 48, h = 30, map = createMap(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      map[y][x].tile = rnd(9) === 0 ? TILE.WALL : TILE.FLOOR
      if (rnd(40) === 0) map[y][x].ward = true
    }
    buildNavGrid(map); buildNavGrid(map, { ward: true })
    assert.ok(map._navWard !== map._nav)
    for (let k = 0; k < 150; k++) {
      const x = rnd(w), y = rnd(h)
      map[y][x].tile = map[y][x].tile === TILE.WALL ? TILE.FLOOR : TILE.WALL
      if (rnd(5) === 0) map[y][x].ward = !map[y][x].ward
      patchNavCell(map, x, y)
    }
    const kept = [map._nav, map._navWard]
    delete map._nav; delete map._navWard
    const fresh = [buildNavGrid(map), buildNavGrid(map, { ward: true })]
    for (let g = 0; g < 2; g++) for (let i = 0; i < w * h; i++) {
      if (kept[g].walk[i] !== fresh[g].walk[i] || kept[g].clear[i] !== fresh[g].clear[i]) assert.fail(`grid ${g} cell ${i}: ${kept[g].clear[i]} vs ${fresh[g].clear[i]}`)
    }
  })
  it('a tree felled in a wall joins what lay on either side of it, and one that shuts the way parts them, though a way was asked for before', () => {
    const w = 40, h = 20, map = createMap(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) map[y][x].tile = x === 20 ? TILE.WALL : TILE.FLOOR
    map[9][5].ward = true   // (so that the grid for those a ward keeps out is one of its own)
    const nav = buildNavGrid(map), warded = buildNavGrid(map, { ward: true })
    assert.ok(nav !== warded)
    for (const grid of [nav, warded]) assert.equal(findPath(grid, 10, 9, 30, 9, 1), null)
    map[9][20].tile = TILE.FLOOR
    patchNavCell(map, 20, 9)
    for (const grid of [nav, warded]) assert.ok(findPath(grid, 10, 9, 30, 9, 1)?.some(p => p.x === 20 && p.y === 9))
    map[9][20].tile = TILE.WALL
    patchNavCell(map, 20, 9)
    for (const grid of [nav, warded]) assert.equal(findPath(grid, 10, 9, 30, 9, 1), null)
  })
  it('an open meadow with one rock: clearing it raises the clearance round it, to the edge', () => {
    const w = 60, h = 60, map = createMap(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) map[y][x].tile = TILE.FLOOR
    map[30][30].tile = TILE.WALL
    buildNavGrid(map)
    map[30][30].tile = TILE.FLOOR
    patchNavCell(map, 30, 30)
    const kept = map._nav; delete map._nav
    const fresh = buildNavGrid(map)
    for (let i = 0; i < w * h; i++) if (kept.clear[i] !== fresh.clear[i]) assert.fail(`cell ${i}`)
  })
})
