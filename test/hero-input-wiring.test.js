// The hero's input record (systems/hero-input.js) wired into game.js. game.js
// needs a DOM, so this checks its source, as test/wilds-game.test.js does:
// update() reads the keyboard only through the record, the press listeners
// only raise a pulse, and every key is let go in one place.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const body = SRC.slice(SRC.indexOf('function update(delta)'), SRC.indexOf('\nfunction heroLand'))

test('update reads no key but through the record', () => {
  assert.deepEqual([...new Set([...body.matchAll(/keys\[['"](.+?)['"]\]/g)].map(m => m[1]))].sort(), ['F', 'f'])   // the one F clear
  assert.doesNotMatch(body, /keys\.\w/)
  assert.match(body, /const input = keyboardInput\(keys, pulses, sprintDetector\.sprinting\(\)\)/)
  assert.match(body, /keyboardRelease\(keys, player\)/)
})

test('update swings, shoots and casts nothing itself: the fight is heroFight, between the reprisals and the let-go', () => {
  for (const call of ['swing', 'loose', 'spawnShot', 'tryFire', 'tryCast'])
    assert.doesNotMatch(body, new RegExp(`\\b${call}\\(`), `update calls ${call}(`)
  assert.equal(body.split('heroFight(').length - 1, 1)
  assert.match(body, /\) cullEntities\(\)\n(\s*\/\/[^\n]*\n)*\s*heroFight\(state, player, input, delta, heroHooks, moved\)\n(\s*\/\/[^\n]*\n)*\s*keyboardRelease\(keys, player\)\n/)
  assert.match(body, /if \(landReprisals\(state, [^\n]*\) cullEntities\(\)\n(\s*\/\/[^\n]*\n)*\s*heroFight\(/)
})

test('all keys are let go in one place, and the pulses with them', () => {
  assert.equal((SRC.match(/for \(const k of Object\.keys\(keys\)\) keys\[k\] = false/g) ?? []).length, 1)
  assert.match(SRC, /function releaseAllKeys\(\) \{[^}]*clearPulses\(pulses\)/)
})

test('the one let-go inside a frame (stepping off the coach) lets go of that frame\'s record too', () => {
  // the old reads after arriveByCoach saw every key up; the record was read before it
  assert.match(body, /arriveByCoach\(town\)\n[^\n]*\n\s*Object\.assign\(input, neutralInput\(\)\)/)
})

test('the press listeners only raise a pulse', () => {
  // each keydown listener's own body, from its opening to the `})` that closes it at column 0
  const listeners = SRC.split("window.addEventListener('keydown'").slice(1).map(c => c.slice(0, c.indexOf('\n})')))
  for (const l of listeners) assert.doesNotMatch(l, /useOffhand\(\)|startStanceSwitch\(|struggle\(state\.player\)/)
  assert.equal(listeners.filter(l => /pulses\.(off = true|swap = true|struggle \+= 1)/.test(l)).length, 3)
})
