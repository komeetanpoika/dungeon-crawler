// Tagged items teach (systems/teach.js) wired into game.js. game.js needs a
// DOM, so this checks its source, as test/hero-input-wiring.test.js does:
// every frame learns from what the party holds, and a new run learns quietly
// before its first frame, so a Rush start or a load pauses on no toast.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const fn = name => {
  const at = SRC.indexOf(`function ${name}(`)
  assert.ok(at >= 0, `function ${name} is in game.js`)
  return SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
}

test('every frame learns from what is held, straight after the presses', () => {
  const update = fn('update')
  const presses = update.indexOf('heroPresses(')
  const learn = update.indexOf('learnHeld(state)')
  assert.ok(presses > 0 && learn > presses, `heroPresses at ${presses}, learnHeld at ${learn}`)
  assert.equal(update.split('learnHeld(').length - 1, 1)
  // nothing but comments between them, so a rite holding the frame still learns
  assert.match(update, /heroPresses\([^\n]*\n(\s*\/\/[^\n]*\n)*[^\n]*learnHeld\(state\)/)
})

test('a new run learns quietly from its body, kits and garb before the talents are settled', () => {
  const run = fn('startNewRun')
  const quiet = run.indexOf('learnQuietly(player)')
  const settle = run.indexOf('applyTalents(player)')
  assert.ok(quiet > 0 && settle > quiet, `learnQuietly at ${quiet}, applyTalents at ${settle}`)
  // after the body, the Rush garb, the arena kit and the Timewarp kit
  for (const before of ['wearGarb(player, payload)', 'applyLoadout(player, arenaCfg.player)', "applyLoadout(player, episodeFor(OPEN_MAPS[depth])?.kit)", 'player.gear = structuredClone('])
    assert.ok(run.indexOf(before) > 0 && run.indexOf(before) < quiet, before)
})

test('no frame toasts a talent the run began with: learnHeld is not called in startNewRun', () => {
  assert.doesNotMatch(fn('startNewRun'), /learnHeld\(/)
})
