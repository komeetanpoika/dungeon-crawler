// Sight with no fog (the Wilds out of doors on a phone): the whole map
// explored, a rect round the player visible (systems/entities.js).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { TILE, computePlayerFOV, maybeComputeFOV, computeOpenSight, maybeComputeOpenSight, exploreAll } from '../renderer/systems/entities.js'
import { createMap } from '../renderer/systems/map.js'

function openMap(w = 60, h = 40) {
  const map = createMap(w, h)
  for (const row of map) for (const t of row) t.tile = TILE.FLOOR
  // a wall line that line of sight would stop at
  for (let y = 0; y < h; y++) map[y][25].tile = TILE.WALL
  return map
}
const count = (map, key) => map.reduce((n, row) => n + row.filter(t => t[key]).length, 0)

describe('computeOpenSight', () => {
  it('explores every cell of the map and lights the rect round the player only', () => {
    const map = openMap()
    computeOpenSight(map, { x: 20, y: 20 }, 10, 6)
    assert.equal(count(map, 'explored'), 60 * 40)
    assert.equal(count(map, 'visible'), 21 * 13)
    assert.equal(map[20][30].visible, true, 'behind the wall, inside the rect')
    assert.equal(map[26][30].visible, true, 'the rect corner')
    assert.equal(map[27][20].visible, false, 'just below the rect')
    assert.equal(map[20][31].visible, false, 'just right of the rect')
  })

  it('keeps the rect inside the map at its edge', () => {
    const map = openMap()
    computeOpenSight(map, { x: 1, y: 1 }, 10, 6)
    assert.equal(count(map, 'visible'), 12 * 8)
  })

  it('moves the rect with the player', () => {
    const map = openMap()
    const p = { x: 20, y: 20 }
    computeOpenSight(map, p, 10, 6)
    p.x = 40
    computeOpenSight(map, p, 10, 6)
    assert.equal(map[20][20].visible, false)
    assert.equal(map[20][50].visible, true)
    assert.equal(count(map, 'visible'), 21 * 13)
  })

  it('leaves the next line-of-sight pass on the same map nothing of its rect', () => {
    const map = openMap()
    const p = { x: 20, y: 20 }
    computeOpenSight(map, p, 10, 6)
    computePlayerFOV(map, p, 8)
    assert.equal(map[20][28].visible, false, 'behind the wall again')
    assert.equal(map[26][30].visible, false)
  })
})

describe('exploreAll', () => {
  // (the pocket map's own maps are explored when the run starts, so a switch
  // between them never loops over a whole map in one frame)
  it('a map is explored whole once; after that open sight only lights', () => {
    const map = openMap()
    exploreAll(map)
    assert.equal(count(map, 'explored'), 60 * 40)
    map[0][0].explored = false            // a second loop over the map would set it again
    exploreAll(map); computeOpenSight(map, { x: 20, y: 20 }, 10, 6)
    assert.equal(map[0][0].explored, false)
    assert.equal(count(map, 'visible'), 21 * 13)
  })
})

describe('maybeComputeOpenSight', () => {
  it('recomputes only when the player tile, the map or the rect changes', () => {
    const map = openMap()
    const p = { x: 20, y: 20 }
    assert.equal(maybeComputeOpenSight(map, p, 10, 6), true)
    assert.equal(maybeComputeOpenSight(map, p, 10, 6), false)
    p.x = 21
    assert.equal(maybeComputeOpenSight(map, p, 10, 6), true)
    assert.equal(maybeComputeOpenSight(map, p, 12, 6), true, 'a wider screen')
    const next = openMap()
    assert.equal(maybeComputeOpenSight(next, p, 12, 6), true)
    assert.equal(count(next, 'explored'), 60 * 40, 'a new map (a re-centred window) is explored whole')
  })

  it('recomputes after a line-of-sight pass ran in between, and the other way round', () => {
    const map = openMap()
    const p = { x: 20, y: 20 }
    maybeComputeOpenSight(map, p, 10, 6)
    maybeComputeFOV(map, p, 8)
    assert.equal(map[20][28].visible, false)
    assert.equal(maybeComputeOpenSight(map, p, 10, 6), true)
    assert.equal(map[20][28].visible, true)
    assert.equal(maybeComputeFOV(map, p, 8), true)
    assert.equal(map[20][28].visible, false)
  })
})
