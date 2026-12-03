// The crossroads inn is a place to wake (wilds/session.js innWake, game.js's
// house-door branch, wildsRespawn, world.js load).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { innWake, wildsRespawn } from '../renderer/wilds/session.js'
import { makeWorld } from '../renderer/wilds/world.js'
import { PIECE } from '../renderer/wilds/layout.js'

const GAME = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const SESSION = readFileSync(new URL('../renderer/wilds/session.js', import.meta.url), 'utf8')

test('innWake gives the doorstep world tile and its piece', () => {
  const w = innWake({ wx: 3, wy: -1 }, { x: 100, y: 30 })
  assert.equal(w.X, 100 + 3 * PIECE)
  assert.equal(w.Y, 31 - PIECE)
  assert.equal(w.wx, Math.floor(w.X / PIECE))
  assert.equal(w.wy, Math.floor(w.Y / PIECE))
})

test('a saved waking tile loads with X and Y, a malformed one is dropped', () => {
  const ok = makeWorld({ seed: 7, lastVillage: { wx: 1, wy: 2, X: 90, Y: 170 } })
  assert.deepEqual(ok.lastVillage, { wx: 1, wy: 2, X: 90, Y: 170 })
  const bad = makeWorld({ seed: 7, lastVillage: { wx: 1, wy: 2, X: 'x', Y: 170 } })
  assert.deepEqual(bad.lastVillage, { wx: 1, wy: 2 })
})

test('entering a house records the inn doorstep, the city\'s doors excepted', () => {
  const at = GAME.indexOf('function enterHouse(door) {')
  assert.ok(at >= 0)
  const body = GAME.slice(at, at + 400)
  assert.match(body, /door\.kind === 'inn' && !door\.city && wildsWorld && state\.wilds\) wildsWorld\.lastVillage = innWake\(wildsWorld\.origin, door\)/)
  // a shut door never reaches enterHouse, so only a real entry records
  assert.match(GAME, /else \{ enterHouse\(door\); return \}/)
})

test('wildsRespawn enters at the inn tile when the record has one', () => {
  const at = SESSION.indexOf('export function wildsRespawn')
  const body = SESSION.slice(at)
  assert.match(body, /v\.X !== undefined/)
  assert.match(body, /\{ X: v\.X, Y: v\.Y \}/)
  assert.match(body, /name: 'the inn'/)
})
