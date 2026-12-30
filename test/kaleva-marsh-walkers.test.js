// Eighty who have never been in the marsh, on each kind of screen, look for the
// pond on the finished land: its trees and buildings in the way.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { MARSH_MAZE } from '../renderer/pocket/plan-marsh.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { SCREENS, middle, openCells, walker } from '../tools/pocket/maze-checks.mjs'
import { MARSH_PLACES } from './helpers/marsh-places.js'

const { w: W, h: H } = kalevaMouth('marsh'), WALKERS = 80
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
let on
before(() => { on = openCells(layKaleva(given(), ['marsh']).deeps.marsh.map, W, H) })

for (const [name, screen] of Object.entries(SCREENS)) test(`eighty who have never been there find the pond, on a ${name}`, t => {
  // (he has found a place when its middle comes on the screen)
  const places = MARSH_PLACES.map(p => middle(p.box))
  const all = Array.from({ length: WALKERS }, (_, seed) => walker(on, W, { start: MARSH_MAZE.start, screen, seed: seed + 1, places })), times = all.map(a => a.seconds).sort((a, b) => a - b)
  t.diagnostic(`quickest ${clock(times[0])}, middle ${clock(times[WALKERS / 2])}, nine in ten within ${clock(times[WALKERS * 0.9 - 1])}, slowest ${clock(times.at(-1))}`)
  assert.ok(times[WALKERS * 0.9 - 1] <= 420, `nine in ten within ${clock(times[WALKERS * 0.9 - 1])}`)
  assert.ok(times.at(-1) < Infinity, 'all of them find it')
})
