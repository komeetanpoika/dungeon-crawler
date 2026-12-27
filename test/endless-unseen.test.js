// How large the cove is, and why (renderer/endless/cove.js): whoever hacks into its
// trees is in the endless wood from the first one on, and there the meadow is a wood.
// So on a phone the meadow must be off the screen wherever an axe can let him in. And how
// large the thicket is (mouth.js): there it is the country on its far side that is gone.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sideOf } from '../renderer/endless/cove.js'
import { EDGES, THICKET, worldOf, into, looks, onScreen, cellOut, cellIn, breaches, fell, drawn, isBehind } from './helpers/cove-world.js'
import { isOpen } from './helpers/woodcutter.js'

// (the last has no room for all of it in any piece, and bushes round what there is)
const SEEDS = [11, 91, 5, 77, 1234, 480061764, 99, 2024, 7, 21, 332601]
// Worlds with no good room for the thicket: it is a smaller one there.
const POOR = [4398621, 5341182, 2932415]
// Half the screen of the widest phones there are, 1000 by 448 CSS px, and of a small one.
const WIDEST = { w: 1000 / 64, h: 448 / 64 }, SMALL = { w: 780 / 64, h: 360 / 64 }

test('wherever he can hack in, a phone shows nothing of the meadow', () => {
  let all = 0
  for (const seed of SEEDS) {
    const { cove } = worldOf(seed)
    let n = 0
    for (const { dx, dy } of breaches(worldOf(seed))) {
      n++
      // (he may stand anywhere on the cell)
      for (const [px, py] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const [x, y] of onScreen(WIDEST, dx + px, dy + py))
        assert.notEqual(sideOf(cove, x, y), 'in', `seed ${seed}: from ${dx},${dy} he sees the meadow at ${x},${y}`)
    }
    all += n
  }
  assert.ok(all > 30 * SEEDS.length, `only ${all} places to hack in`)
})

test('and wherever he can cut into the thicket, nothing of the country on its far side', () => {
  let all = 0
  for (const seed of [...SEEDS, ...POOR]) for (const { dx, dy } of breaches(worldOf(seed, THICKET))) {
    all++
    const { cove } = worldOf(seed, THICKET)
    for (const [px, py] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const [x, y] of onScreen(WIDEST, dx + px, dy + py))
      assert.ok(sideOf(cove, x, y) !== 'out' || !isBehind(dx, dy, x, y), `seed ${seed}: from ${dx},${dy} he sees the far side at ${x},${y}`)
  }
  assert.ok(all > 20 * (SEEDS.length + POOR.length), `only ${all} places to cut in`)
})

for (const [what, places] of [['the cove', undefined], ['the thicket', THICKET]]) test(`and as he hacks into ${what} not a cell or a picture on it changes`, () => {
  for (const view of [WIDEST, SMALL]) for (const seed of places ? [...SEEDS.slice(0, 4), ...POOR] : SEEDS.slice(0, 6)) for (const [i, { dx, dy, x, y }] of [...breaches(worldOf(seed, places))].entries()) {
    if (i % 11) continue
    const out = worldOf(seed, places)
    fell(out.map, x, y)
    const land = into(out, 'woods', x, y, { view }), name = `seed ${seed}, in at ${dx},${dy}`
    // (he has just come over the edge of that cell, from open ground outside)
    const [ex, ey] = EDGES.find(([ex, ey]) => sideOf(out.cove, dx + ex, dy + ey) === 'out' && isOpen(out.map, x + ex, y + ey)), X = out.X0 + x + 0.5 + ex / 2, Y = out.Y0 + y + 0.5 + ey / 2
    for (const [cx, cy] of onScreen(view, X, Y)) assert.equal(looks(cellIn(land, cx, cy)), looks(cellOut(out, cx, cy)), `${name}: the cell ${cx - out.X0 - x},${cy - out.Y0 - y} from him`)
    assert.deepEqual(drawn(land.map, land.ox, land.oy, X, Y, view), drawn(out.map, out.X0, out.Y0, X, Y, view), name)
  }
})
