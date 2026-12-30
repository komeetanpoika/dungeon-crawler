// Eighty people on each kind of screen who have never been to the strand: whether they come to the end of its pier, and how
// soon. They see what the screen shows and remember it; at each landmark the sea draws back and they are shown the way it bares.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layStrandParts } from '../renderer/pocket/strand-dress.js'
import { explorers } from '../tools/pocket/strand-checks.mjs'
import { loadMonuments, loadRocks, loadThings } from '../tools/pocket/monuments.mjs'

const strand = layStrandParts({ monuments: loadMonuments(['boats', 'whale', 'wreck', 'tower', 'gate', 'rings', 'pier']), rocks: loadRocks(), things: loadThings() })

for (const screen of ['computer', 'phone']) test(`eighty who have never been there, on a ${screen}`, t => {
  const took = explorers(strand, { screen, many: 80 }).sort((a, b) => a - b), clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
  t.diagnostic(`the quickest ${clock(took[0])}, half of them ${clock(took[40])}, 9 of 10 ${clock(took[71])}, the slowest ${clock(took[79])}`)
  assert.equal(took.filter(s => s === Infinity).length, 0, 'all come to the pier')
  assert.ok(took[71] <= 7 * 60, `72 of them within ${clock(took[71])}`)
})
