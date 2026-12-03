// tickCaptive (systems/party-join.js): walking onto the bound captive.
// Members and entities are compared by identity, never deep-equal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tickCaptive, joinParty } from '../renderer/systems/party-join.js'
import { gearOf } from '../renderer/systems/inventory.js'
import { leadOf } from '../renderer/systems/party.js'
import { PARTY } from '../renderer/data/party.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const TS = 32
const mk = bossAlive => {
  const s = mkState(mkHero()); s.mode = 'adventure'
  const captive = { type: 'captive', x: 2, y: 2, px: 2 * TS + 16, py: 2 * TS + 16 }
  s.entities = [captive]
  if (bossAlive !== undefined) s.entities.push({ type: 'boss', isBoss: true, hp: bossAlive ? 5 : 0, x: 4, y: 4 })
  return { s, captive }
}

test('tickCaptive: walking onto the captive while the boss lives frees nobody', () => {
  const { s, captive } = mk(true)
  assert.equal(tickCaptive(s), 'bound')
  assert.ok(s.entities.includes(captive))
  assert.ok(!s.party?.members?.ranged)
})

test('tickCaptive: with the boss dead, the Archer is freed where the captive sat', () => {
  const { s, captive } = mk(false)
  assert.equal(tickCaptive(s), 'freed')
  assert.ok(!s.entities.includes(captive))
  const m = s.party.members.ranged
  assert.ok(m)
  assert.equal(m.x, 2); assert.equal(m.y, 2)
  const lead = leadOf(s)
  assert.equal(gearOf(lead, 'ranged').garb.garbType, 'ranger')
  assert.equal(lead.ranged.weaponType, 'shortbow')
  assert.equal(s.feedback.toasts.at(-1).title, PARTY.join.ranged.title)
})

test('tickCaptive: a follower on the captive\'s tile frees nobody', () => {
  const { s, captive } = mk(false)
  joinParty(s, 'magic', { at: { x: 2, y: 2 } })   // the Mage stands on the captive's tile
  const lead = leadOf(s)
  lead.x = 1; lead.y = 1
  assert.equal(tickCaptive(s), null)
  assert.ok(s.entities.includes(captive))
  assert.ok(!s.party.members.ranged)
})

test('tickCaptive: freed underground, the Archer is on the stashed surface\'s party too', () => {
  const { s } = mk(false)
  s.cave = { surface: {} }
  assert.equal(tickCaptive(s), 'freed')
  assert.ok(s.cave.surface.party === s.party)
  assert.ok(s.party.members.ranged)
})

test('update frees the captive on foot, after the floating-item pickup', () => {
  const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
  const at = SRC.indexOf('// Floating item pickup')
  const call = SRC.indexOf('tickCaptive(state)', at)
  assert.ok(call > at)
  assert.match(SRC.slice(call - 40, call + 400), /if \(onFoot\)[\s\S]*throttledThink\('captive', PARTY\.captiveBound\)[\s\S]*persistRun\(\)/)
})
