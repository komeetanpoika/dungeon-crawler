import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { lightGiversOf, torchesOf, stairsOf, stairRunsOf, cellHash } from '../renderer/systems/torches.js'
import { FIXTURES } from '../renderer/data/light.js'
import { TILE } from '../renderer/systems/entities.js'
import { markTileDirty } from '../renderer/systems/tile-dirty.js'
import { dressedLevel, plainLevel } from './helpers/dressed-level.js'

// A w × h block of wall with floor carved at each [x0, y0, x1, y1) given.
function carved(w, h, rects) {
  const map = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ tile: TILE.WALL })))
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map[y][x].tile = TILE.FLOOR
  return map
}
const cells = ts => ts.map(t => [t.x, t.y])

describe('the fixtures of a map: what the dressing put there that gives light', () => {
  it('on a dressed level of each kind: every cell whose overlay is named in FIXTURES, and only those', () => {
    // depth 1 a keep, 2 a crypt, 5 the cavern (data/levels.js kind)
    const seen = new Set()
    for (const [depth, seed] of [[1, 11], [2, 23], [4, 8], [5, 3]]) {
      const { map } = dressedLevel(depth, seed)
      const want = []
      for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) if (FIXTURES[map[y][x].overlay]) want.push([x, y])
      const got = lightGiversOf(map)
      assert.deepEqual(cells(got), want, `depth ${depth}`)
      assert.ok(got.length > 0, `depth ${depth} has some`)
      for (const f of got) {
        const c = map[f.y][f.x]
        assert.equal(f.name, c.overlay)
        assert.equal(f.hung, c.tile === TILE.WALL, `${f.name} at (${f.x}, ${f.y}): hung on a wall's face, or lying on a floor`)
        if (f.hung) assert.ok(map[f.y + 1][f.x].tile !== TILE.WALL, 'a hung thing is on a face: floor south of it')
        assert.equal(f.id, `${f.name === 'in_torch' ? 't' : 'f'}${f.x},${f.y}`)
        assert.ok(f.ph >= 0 && f.ph < Math.PI * 2)
        seen.add(`${f.name.startsWith('dg_cave_crystal') ? 'crystal' : f.name} ${f.hung ? 'hung' : 'lying'}`)
      }
      assert.ok(lightGiversOf(map) === got, 'worked out once a map')
    }
    // the kinds of things the dressing makes, each found somewhere
    for (const k of ['in_torch hung', 'in_candle lying', 'crystal hung', 'crystal lying']) assert.ok(seen.has(k), k)
  })

  it('a name not in the table gives nothing: webs, cracks, bones, a wall top walked behind', () => {
    const map = carved(20, 9, [[1, 4, 19, 6]])
    map[3][3].overlay = 'in_web_wall'; map[3][5].overlay = 'in_crack'; map[4][7].overlay = 'in_bones'
    map[3][9].overlay = 'dg_keep_t_12'; map[3][11].overlay = 'in_torch'; map[5][13].overlay = 'in_candle'
    assert.deepEqual(lightGiversOf(map).map(f => [f.name, f.x, f.y]), [['in_torch', 11, 3], ['in_candle', 13, 5]])
  })

  it('a level the dressing never touched has none: no torch where the decoration hung none', () => {
    for (const [depth, seed] of [[1, 11], [2, 23], [5, 3]]) assert.equal(lightGiversOf(plainLevel(depth, seed).map).length, 0, `depth ${depth}`)
  })

  it('torchesOf: the hung torches alone', () => {
    const { map } = dressedLevel(2, 23)
    const ts = torchesOf(map)
    assert.ok(ts.length > 0)
    assert.deepEqual(cells(ts), cells(lightGiversOf(map).filter(f => f.name === 'in_torch')))
    assert.ok(torchesOf(map) === ts)
  })

  it('a torch taken down and marked dirty is gone', () => {
    const map = carved(20, 9, [[1, 4, 19, 6]])
    map[3][5].overlay = 'in_torch'; map[3][12].overlay = 'in_torch'
    const first = lightGiversOf(map)
    assert.equal(first.length, 2)
    delete map[3][5].overlay
    assert.ok(lightGiversOf(map) === first, 'unmarked, the kept list stands')
    markTileDirty(map, 5, 3)
    assert.deepEqual(cells(lightGiversOf(map)), [[12, 3]])
  })

  it('the flame’s phase is a hash of its cell: the same on every machine', () => {
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
      const h = cellHash(x, y)
      assert.ok(h >= 0 && h < 1)
      assert.equal(h, cellHash(x, y))
      assert.notEqual(h, cellHash(x, y, 1))
    }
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
    assert.ok(stairRunsOf(map) === runs, 'kept as the fixtures are')
  })
})
