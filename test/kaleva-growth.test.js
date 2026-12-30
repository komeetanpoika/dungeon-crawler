// What is left over where wood grows close (renderer/pocket/kaleva-growth.js
// joinPockets), on small maps: a clearing nobody gets to is joined to the rest
// by felling, or, if it is too small to keep, grown over.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinPockets } from '../renderer/pocket/kaleva-growth.js'
import { KITS } from '../renderer/wilds/growth.js'
import { MapBuilder } from '../renderer/terrain/lib.js'

const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const { DEAD, BUSHES } = KITS

// A wood with a way in it from the left, a clearing too small to keep, and one
// behind it that is not.
test('a pocket joined across one that was filled is really joined', () => {
  const rows = [
    '##############',
    '#..T..T......#',
    '#..T..T......#',
    '##############',
  ]
  const b = new MapBuilder('pockets', 'pocket', 'pocket', rows[0].length, rows.length)
  rows.forEach((row, y) => [...row].forEach((c, x) => { b.g(x, y, 'ow_grass_0'); if (c === '#') b.p(x, y, 'ow_mtn_lat_0_0'); if (c === 'T') b.p(x, y, 'ow_tree_small') }))
  const T = { mouth: { a0: 1, a1: 1 }, lines: { in: 1 }, cell: (a, d) => ({ x: a, y: d }) }
  assert.deepEqual(joinPockets(b, { T, kept: () => false }), { blocked: [] })
  const seen = new Set(['1,1'])
  for (const at of seen) for (const [dx, dy] of ORTHO) { const [x, y] = at.split(',').map(Number); if (b.walkable(x + dx, y + dy)) seen.add(`${x + dx},${y + dy}`) }
  const shut = []
  rows.forEach((_, y) => [...rows[0]].forEach((_, x) => { if (b.walkable(x, y) && !seen.has(`${x},${y}`)) shut.push(`${x},${y}`) }))
  assert.deepEqual(shut, [])
  assert.ok(seen.has('12,2'), 'the far clearing is walked to')
})

test('a pocket too small to keep is grown over, on bare stone too', () => {
  // (four tiles behind two trees: with one felled he would stand before them)
  const rows = [
    '########',
    '#...T..#',
    '#...T..#',
    '########',
  ]
  const T = { mouth: { a0: 1, a1: 1 }, lines: { in: 1 }, cell: (a, d) => ({ x: a, y: d }) }
  for (const [ground, kind] of [['ow_grass_0', BUSHES], ['ow_mtn_ground_0', DEAD], ['ow_mtn_edge_3_0_1', DEAD], ['ow_sand_0', DEAD]]) {
    const b = new MapBuilder('pockets', 'pocket', 'pocket', rows[0].length, rows.length)
    rows.forEach((row, y) => [...row].forEach((c, x) => { b.g(x, y, ground); if (c === '#') b.p(x, y, 'ow_mtn_lat_0_0'); if (c === 'T') b.p(x, y, 'ow_tree_small') }))
    b.p(5, 1, 'ow_mtn_rock_0', { walkable: true })   // (a small stone lying in it)
    joinPockets(b, { T, kept: () => false })
    for (const [x, y] of [[5, 1], [6, 1], [5, 2], [6, 2]]) {
      const on = b.prop[y][x] < 0 ? 'nothing' : b.palette[b.prop[y][x]]
      assert.ok(!b.walkable(x, y) && kind.includes(on), `${ground} ${x},${y}: ${on} on it`)
    }
  }
  // (a country whose dead trees are its own says which)
  const b = new MapBuilder('pockets', 'pocket', 'pocket', rows[0].length, rows.length)
  rows.forEach((row, y) => [...row].forEach((c, x) => { b.g(x, y, 'ow_mtn_ground_0'); if (c === '#') b.p(x, y, 'ow_mtn_lat_0_0'); if (c === 'T') b.p(x, y, 'ow_tree_small') }))
  joinPockets(b, { T, kept: () => false, dead: (x, y) => `ow_deadtree_at_${x}_${y}` })
  for (const [x, y] of [[5, 1], [6, 1], [5, 2], [6, 2]]) assert.equal(b.palette[b.prop[y][x]], `ow_deadtree_at_${x}_${y}`)
})
