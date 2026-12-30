// What the tests of the set entrances share (kaleva-strip.test.js the mountain's,
// kaleva-strip-marsh.test.js the marsh's).
import assert from 'node:assert/strict'
import { stripCell } from '../../renderer/pocket/strip.js'
import { serializeGrid, extraOf } from '../../tools/tile-editor/painter-maps.js'

// two strips told apart by their first cell that differs (node is never asked
// for a diff of ten thousand cells)
export function same(is, was, rows = () => true) {
  assert.deepEqual([is.region, is.x, is.y, is.w, is.h], [was.region, was.x, was.y, was.w, was.h])
  for (let y = 0; y < was.h; y++) for (let x = 0; x < was.w; x++) {
    if (!rows(x, y)) continue
    const [p, q] = [is, was].map(s => JSON.stringify(stripCell(s, x, y)))
    if (p !== q) assert.fail(`${x},${y}: ${p} for ${q}`)
  }
}

// A case as the Build tab hands it back: each stroke [layer, x, y, what] put on
// it, saved with the painter's own code and read from its file.
export function painted(kase, ...strokes) {
  const grids = structuredClone({ base: kase.base, overlay: kase.overlay, props: kase.props })
  for (const [layer, x, y, what] of strokes) grids[layer][y][x] = what
  return JSON.parse(JSON.stringify({ ...serializeGrid(grids.base, grids.overlay, grids.props), ...extraOf(kase) }))
}
