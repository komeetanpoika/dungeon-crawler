import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { parsePocketFlag, lifeOff } from '../renderer/systems/cheats.js'
import { KALEVA_DEPTH } from '../renderer/data/levels.js'
const { benchNameFrom, benchQuery } = createRequire(import.meta.url)('../tools/monster-bench/argv.cjs')

describe('bench argv', () => {
  it('reads a valid bench name', () => {
    const argv = ['electron', '.', '--bench', 'glorp']
    assert.equal(benchNameFrom(argv), 'glorp')
    assert.equal(benchQuery(argv), 'bench=glorp&dcdebug=1')
  })
  it('rejects a bad or missing bench name', () => {
    assert.equal(benchNameFrom(['electron', '.', '--bench', '../x']), null)
    assert.equal(benchNameFrom(['electron', '.', '--bench']), null)
    assert.equal(benchQuery(['electron', '.', '--bench', '../x']), undefined)
  })
  it('keeps --dcdebug alone working', () => {
    assert.equal(benchQuery(['electron', '.', '--dcdebug']), 'dcdebug=1')
  })
  // (npm run entrance -- take mountain --play)
  it('--kaleva opens the Kalevanlinna map', () => {
    const query = benchQuery(['electron', '.', '--kaleva'])
    assert.equal(query, 'kaleva=1')
    assert.deepEqual(parsePocketFlag(`?${query}`), { debug: false, depth: KALEVA_DEPTH })
    assert.equal(benchQuery(['electron', '.', '--kaleva', '--dcdebug', '--look', 'menu']), 'dcdebug=1&look=menu&kaleva=1')
  })
  it('and --life=off nobody on it', () => {
    const query = benchQuery(['electron', '.', '--kaleva', '--dcdebug', '--life=off'])
    assert.equal(query, 'dcdebug=1&kaleva=1&life=off')
    assert.ok(lifeOff(`?${query}`))
  })
  it('no flags: undefined', () => {
    assert.equal(benchQuery(['electron', '.']), undefined)
  })
})
