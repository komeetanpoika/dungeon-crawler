// The pocket test map in the game's tables: its own depth and run mode, a
// day cycle, no dungeon dark, the Wilds' scenery theme.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POCKET_DEPTH, MIRAGE_DEPTH, KALEVA_DEPTH, isPocketDepth, WILDS_DEPTH, DEPTH_THEMES, LEVEL_CONFIG } from '../renderer/data/levels.js'
import { modeForDepth } from '../renderer/systems/mode.js'
import { WEATHER } from '../renderer/data/weather.js'
import { placeOf } from '../renderer/systems/light.js'

test('depth 21 is its own mode', () => {
  assert.equal(POCKET_DEPTH, 21)
  assert.equal(modeForDepth(POCKET_DEPTH), 'pocket')
  assert.equal(LEVEL_CONFIG.filter(c => c.depth === POCKET_DEPTH).length, 1)
})

test('the pocket has a day cycle and no dungeon dark', () => {
  assert.ok(WEATHER.pocket?.dayCycle)
  assert.equal(placeOf({ level: POCKET_DEPTH, cave: null, weather: null }).kind, 'open')
  assert.equal(placeOf({ level: POCKET_DEPTH, cave: null, weather: null }).dark, 0)
})

test('the pocket wears the Wilds\' theme', () => {
  const theme = d => DEPTH_THEMES.find(t => t.depths.includes(d))
  assert.ok(theme(POCKET_DEPTH) && theme(POCKET_DEPTH) === theme(WILDS_DEPTH))
})

test('depth 22, the mirage, is the second pocket test map: the same mode, tables and theme', () => {
  assert.equal(MIRAGE_DEPTH, 22)
  assert.equal(modeForDepth(MIRAGE_DEPTH), 'pocket')
  assert.equal(LEVEL_CONFIG.filter(c => c.depth === MIRAGE_DEPTH).length, 1)
  assert.ok(isPocketDepth(POCKET_DEPTH) && isPocketDepth(MIRAGE_DEPTH) && !isPocketDepth(WILDS_DEPTH) && !isPocketDepth(1))
  const theme = d => DEPTH_THEMES.find(t => t.depths.includes(d))
  assert.ok(theme(MIRAGE_DEPTH) === theme(WILDS_DEPTH))
  assert.equal(placeOf({ level: MIRAGE_DEPTH, cave: null, weather: null }).kind, 'open')
})

test('depth 23, the Kalevanlinna map, is the third pocket test map: the same mode, tables and theme', () => {
  assert.equal(KALEVA_DEPTH, 23)
  assert.ok(isPocketDepth(23))
  assert.equal(modeForDepth(KALEVA_DEPTH), 'pocket')
  assert.equal(LEVEL_CONFIG.filter(c => c.depth === KALEVA_DEPTH).length, 1)
  const theme = d => DEPTH_THEMES.find(t => t.depths.includes(d))
  assert.ok(theme(KALEVA_DEPTH) === theme(WILDS_DEPTH))
  assert.equal(placeOf({ level: KALEVA_DEPTH, cave: null, weather: null }).kind, 'open')
})
