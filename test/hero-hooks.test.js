// The hooks contract: what the hero's own code (systems/hero-step.js,
// systems/hero-swing.js) asks of game.js through `hooks`, what game.js's
// `heroHooks` gives, and what the tests' spies (test/helpers/hero-state.js)
// stand in for, read off the source text as test/hero-input-wiring.test.js does.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { heroHookSpies } from './helpers/hero-state.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const SRC = read('../renderer/game.js')
const used = new Set(['../renderer/systems/hero-step.js', '../renderer/systems/hero-swing.js']
  .flatMap(f => [...read(f).matchAll(/\bhooks\.(\w+)/g)].map(m => m[1])))
// the keys of game.js's `const heroHooks = { ... }`, one to a line, comments skipped
const literal = SRC.slice(SRC.indexOf('const heroHooks = {'), SRC.indexOf('\n}', SRC.indexOf('const heroHooks = {')))
const given = new Set(literal.split('\n').slice(1).map(l => l.match(/^\s*(\w+)\s*[,:]/)?.[1]).filter(Boolean))
const spied = new Set(Object.keys(heroHookSpies().hooks))

test('the hero\'s code reads hooks', () => {
  // a guard against the reads above silently finding nothing
  assert.ok(used.size >= 10, `found ${[...used].join(', ')}`)
  assert.ok(given.has('useOffhand') && given.has('wildsWorld'), `heroHooks read as ${[...given].join(', ')}`)
})

test('every hook the hero\'s code uses is one game.js gives and the spies stand in for', () => {
  for (const name of used) {
    assert.ok(given.has(name), `hooks.${name} is used, but game.js's heroHooks has no ${name}`)
    assert.ok(spied.has(name), `hooks.${name} is used, but heroHookSpies has no ${name}`)
  }
})

test('game.js gives no hook nothing uses, and the spies stand in for nothing game.js lacks', () => {
  for (const name of given) assert.ok(used.has(name), `heroHooks.${name} is used by neither hero-step.js nor hero-swing.js`)
  for (const name of spied) assert.ok(given.has(name), `heroHookSpies has ${name}, which game.js's heroHooks lacks`)
})
