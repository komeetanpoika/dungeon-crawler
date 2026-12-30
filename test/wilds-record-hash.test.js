// tools/wilds/record-hash.mjs and what tools/wilds/piece-hashes.mjs prints: the
// Wilds written down before a change to the generator, to compare after it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { hashRecord } from '../tools/wilds/record-hash.mjs'

const TOOL = fileURLToPath(new URL('../tools/wilds/piece-hashes.mjs', import.meta.url))
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/wilds-piece-hashes.json', import.meta.url), 'utf8'))
const run = (...args) => JSON.parse(execFileSync(process.execPath, [TOOL, ...args.map(String)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 }))

test('key order does not matter; a changed value does, wherever it sits', () => {
  assert.equal(hashRecord({ a: 1, b: [2, { c: 3 }] }), hashRecord({ b: [2, { c: 3 }], a: 1 }))
  assert.equal(hashRecord({ a: 1, b: undefined }), hashRecord({ a: 1 }))
  assert.equal(hashRecord(new Map([['x', 1], ['y', 2]])), hashRecord(new Map([['y', 2], ['x', 1]])))
  assert.equal(hashRecord(new Set(['x', 'y'])), hashRecord(new Set(['y', 'x'])))
  for (const [p, q] of [
    [{ a: 1 }, { a: 2 }],
    [{ a: 1 }, { b: 1 }],
    [{ a: 1 }, { a: '1' }],
    [{ a: null }, {}],
    [{ a: { b: { c: true } } }, { a: { b: { c: false } } }],
    [new Map([['x', 1]]), new Map([['x', 2]])],
    [new Set(['x']), new Set(['y'])],
    [new Uint8Array([1]), new Uint8Array([2])],
    [[1, 2], [2, 1]],
    [['a', 'b'], ['a,b']],
    [[[1], 2], [[1, 2]]],
    [[undefined, 1], [1]],
  ]) assert.notEqual(hashRecord(p), hashRecord(q))
})

test('a record that holds itself is hashed, not followed for ever', () => {
  const r = { n: 1 }; r.self = r
  assert.match(hashRecord(r), /^[0-9a-f]{40}$/)
  // one thing held twice is not two things alike: changing it through one changes the other
  const one = { n: 1 }
  assert.notEqual(hashRecord([one, one]), hashRecord([one, { n: 1 }]))
})

test('what cannot be written down is said, not passed over', () => {
  assert.throws(() => hashRecord({ f: () => 1 }), /function/)
})

test('without the new flags the tool prints what it printed before', () => {
  // (a piece with no plank on it and no desert: laid as when the fixture was made)
  const key = '7:-1,-4:0'
  assert.deepEqual(run(7, -1, -4, 1, 1), { [key]: FIXTURE[key] })
})

test('--full adds the whole piece, --tales every tale place and, on a village, every village tale', () => {
  const plain = run(7, 3, -2, 1, 1), full = run(7, 3, -2, 1, 1, '--full')
  const key = '7:3,-2:0'
  assert.match(full[key].record, /^[0-9a-f]{40}$/)
  assert.deepEqual({ ...full[key], record: undefined }, { ...plain[key], record: undefined })
  const tales = run(7, 3, -2, 1, 1, '--full', '--tales')
  assert.equal(tales[key].record, full[key].record)
  assert.ok(tales[`${key}:elk`] && tales[`${key}:sampo_sea`], Object.keys(tales).join(' '))
  // home (0,0) is a village: its people's trouble, never a tale's place
  const home = Object.keys(run(7, 0, 0, 1, 1, '--tales'))
  assert.ok(home.includes('7:0,0:0:village-fold') && !home.includes('7:0,0:0:elk'), home.join(' '))
})
