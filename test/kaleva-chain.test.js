// The Kalevanlinna map's words (renderer/pocket/kaleva-chain.js): what each signpost
// says, and what the landmarks and the places are called. (Where they stand is in
// each region's plan: kaleva-plan.test.js, kaleva-marsh.test.js, kaleva-countries.test.js.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REGIONS } from '../renderer/pocket/kaleva.js'
import { CHAINS, signLines, EAST_SIGN } from '../renderer/pocket/kaleva-chain.js'
import { ORDER } from '../renderer/pocket/plan-strand.js'

// (the mountain's: kaleva-way.test.js; the marsh's: kaleva-marsh.test.js)
test('the strand\'s signpost says what lies on the way, in two lines', () => {
  const lines = signLines('strand')
  assert.deepEqual(lines, ['The strand.', 'Past the boats, the whale, the wreck and the tower. Then the long pier.'])
  assert.ok(lines.every(l => l.length <= Math.max(...signLines('marsh').map(o => o.length))), 'no longer than the signs that stand')
  assert.deepEqual(EAST_SIGN, ['The road east.', 'Closed.'])
})

test('its landmarks go by the names of its places, in the order he comes to them', () => {
  const { marks, place, placeId } = CHAINS.strand
  assert.deepEqual(marks, [['boats', 'the boats'], ['whale', 'the whale'], ['wreck', 'the wreck'], ['tower', 'the beacon tower']])
  assert.deepEqual([...marks.map(([id]) => id), 'pier'], ORDER)
  assert.deepEqual([place, placeId], ['the long pier', 'sampo_sea'])
  assert.deepEqual(Object.keys(CHAINS).sort(), [...REGIONS].sort())
})
