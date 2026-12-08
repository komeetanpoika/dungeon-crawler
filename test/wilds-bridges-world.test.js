// The bridges round, seen world-wide: seed 7's 7x7 pieces round home stitched
// together and walked from home, and their bridges counted
// (tools/wilds/bridges.mjs; spec docs/superpowers/specs/2026-12-07-bridges-design.md).
// The spec's check names seeds 1, 7 and 42 over 11x11: minutes in a suite, so
// the suite walks this one block and the tool walks the three
// (node tools/wilds/bridges.mjs reach <seed> 5).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bridgeStats, bridgeReach } from '../tools/wilds/bridges.mjs'

let walk = null, count = null
const quiet = f => { const warn = console.warn; console.warn = () => {}; try { return f() } finally { console.warn = warn } }
const reach = () => walk ??= quiet(() => bridgeReach(7, 3))
const stats = () => count ??= quiet(() => bridgeStats(7, 3))

test('every village is reached from home on foot', () => {
  const { villages } = reach()
  assert.ok(villages.all >= 2, `${villages.all} villages in the block`)
  assert.equal(villages.lost.join('; '), '')
})

test('every road arrives: each road gate of the block is walked to from home', () => {
  const { roads } = reach()
  assert.ok(roads.all >= 30, `${roads.all} road gates in the block`)
  assert.equal(roads.lost.join('; '), '')
})

test('what the water keeps is little: nearly every main thing and nearly all the ground is walked to', () => {
  const { mains, ground, walked } = reach()
  assert.equal(mains.all, 45)
  // (measured: 45 of 45, 95.8 %. A ruin or a landmark on a far shore may be lost: the user's "simply a barrier")
  assert.ok(mains.reached >= mains.all - 2, `main things not reached: ${mains.lost.join('; ')}`)
  assert.ok(walked / ground >= 0.93, `${(100 * walked / ground).toFixed(1)} % of the ground walked to`)
})

test('every place a tale may send the player to is walked into from its village', () => {
  const { places } = reach()
  assert.ok(places.all >= 30, `${places.all} pieces a tale may pick in the block`)
  assert.equal(places.lost.join('; '), '')
})

test('the Sampo\'s places with land in the block are walked to (the sea\'s lies beyond it: wilds-city-sampo-places.test.js)', () => {
  const { sampo } = reach()
  assert.ok(sampo.all >= 1, `${sampo.all} of the Sampo's places in the block`)
  assert.equal(sampo.lost.join('; '), '')
})

test('every plank no site laid is a straight footbridge of at most 8, or a road bridge', () => {
  const s = stats()
  assert.equal(s.wrong.join('\n'), '')
  assert.ok(s.lengths.every(l => l <= 8), `footbridge lengths ${s.lengths}`)
  assert.ok(s.foot >= 3 && s.road >= 3, `${s.foot} footbridges, ${s.road} road bridges`)
})

test('bridges are rare: a guard set, with slack, from the tuned result', () => {
  const s = stats()
  // tuned (COST.TOLL 80): 6 of the block's 27 roadless pieces hold a footbridge, 200 plank cells
  // (before the round, on these same pieces: 21 of 27 and 2 690)
  assert.ok(s.wildWithFoot <= 0.25 * s.wild, `${s.wildWithFoot} of ${s.wild} roadless pieces with a footbridge`)
  assert.ok(s.deck <= 400, `${s.deck} plank cells`)
})
