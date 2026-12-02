// The party wired into game.js (systems/party.js, systems/party-step.js).
// game.js needs a DOM, so this checks its source, as
// test/hero-input-wiring.test.js does: a rebuilt driven member is taken in
// before anyone steps and before each draw, the followers step once a frame
// between the driver's walk and the world's triggers, the coach sets them
// down, the camera follows the party, the bag's yellow button and the cheat.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SRC = readFileSync(new URL('../renderer/game.js', import.meta.url), 'utf8')
const SHIFT = readFileSync(new URL('../renderer/wilds/shift.js', import.meta.url), 'utf8')
const fn = name => {
  const at = SRC.indexOf(`function ${name}(`)
  assert.ok(at >= 0, `function ${name} is in game.js`)
  return SRC.slice(at, SRC.indexOf('\nfunction ', at + 1))
}

test('update takes a rebuilt driven member in first, before the presses', () => {
  // its first statement past the guard that a run is going at all
  assert.match(fn('update'), /^function update\(delta\) \{\n\s*if \(!state\) return\n(\s*\/\/[^\n]*\n)*\s*adoptLead\(state\)\n/)
})

test('a rebuild made inside the Wilds tick (the giant\'s belly) is taken in before anyone walks', () => {
  const update = fn('update')
  const wilds = update.indexOf('tickWilds(')
  const again = update.indexOf('adoptLead(state)', wilds)
  const read = update.indexOf('const { player, map } = state')
  assert.ok(wilds > 0 && again > wilds && read > again, `tickWilds at ${wilds}, adoptLead at ${again}, the read at ${read}`)
  assert.equal(update.split('adoptLead(').length - 1, 2)
})

test('the followers step after the driver\'s walk and the gate and mirror lines, before anything underfoot', () => {
  const update = fn('update')
  const sun = update.indexOf('tickSunroom(')
  const step = update.indexOf('if (state.party && onFoot) stepFollowers(state, delta, heroHooks)')
  const chest = update.indexOf('// Chest interaction')
  assert.ok(sun > 0 && step > sun && chest > step, `tickSunroom at ${sun}, stepFollowers at ${step}, the chest at ${chest}`)
  assert.equal(update.split('stepFollowers(').length - 1, 1)
  assert.ok(update.indexOf('heroMove(state, player, input, delta, heroHooks)') < step)
})

test('each frame is drawn with a rebuilt member taken in, so no follower is drawn on the old map', () => {
  assert.match(fn('gameLoop'), /if \(state\) \{ adoptLead\(state\); render\(\) \}/)
  assert.match(SRC, /watchViewSize\(renderer, \(\) => \{ if \(state\) \{ adoptLead\(state\); render\(\) \} \}\)/)
})

test('off the coach, the followers are set down beside the driven member', () => {
  const arrive = fn('arriveByCoach')
  const said = arrive.indexOf('announce(state, `You reach ${town.name}.`)')
  const seat = arrive.indexOf('seatFollowers(state)')
  assert.ok(said > 0 && seat > said, `announce at ${said}, seatFollowers at ${seat}`)
})

test('put in the stocks, the followers are set down beside them', () => {
  assert.match(fn('seatInStocks'), /toStocks\([\s\S]*\n {2}\}\)\n(\s*\/\/[^\n]*\n)*\s*seatFollowers\(state\)\n\}/)
})

test('the camera looks where the party says', () => {
  assert.match(fn('render'), /renderer\.updateCamera\(cameraPoint\(state\), state\.shake \?\? 0, fx, frame\)/)
})

test('the bag\'s yellow button hands control on', () => {
  assert.match(fn('openInventory'), /onSwap: \(\) => \{ if \(switchLead\(state\)\) afterInventoryChange\(\) \}/)
})

test('the window\'s shift moves the party', () => {
  assert.match(SHIFT, /const SINGLES = \[[^\]]*'party'/)
})

test('typing party brings in whoever is missing, with a kit, in any run but the arena and online', () => {
  const at = SRC.indexOf('let gameCheatBuffer')
  const listener = SRC.slice(at, SRC.indexOf('\n})', at))
  assert.match(listener, /if \(parsePartyCheat\(gameCheatBuffer\)\) \{\s*gameCheatBuffer = ''\s*partyCheat\(\)/)
  const cheat = fn('partyCheat')
  assert.match(cheat, /if \(pvp \|\| net\) return/)
  // made, and carried onto the surface when typed indoors (systems/party.js ensureParty)
  assert.match(cheat, /if \(pvp \|\| net\) return\n\s*ensureParty\(state\)/)
  for (const s of ["!ownsGarb(lead, 'ranger')", '!lead.ranged', "handPayload(makeRangedContents('shortbow'))",
    '!(lead.ammo.arrow > 0)', "addAmmo(lead, 'arrow', PARTY.cheatArrows)", "!ownsGarb(lead, 'robe')",
    'joinMember(state, key)', 'seatFollowers(state)', 'updateHUD(state)',
    "'The party falls in beside you. Shift hands control on.'", "'The party is all here.'"])
    assert.ok(cheat.includes(s), s)
  assert.ok(cheat.indexOf('joinMember(state, key)') < cheat.indexOf('seatFollowers(state)'))
})

test('the party is saved by persistRun and rebuilt by startNewRun after the map arrives', () => {
  assert.ok(fn('persistRun').includes('activeSave.party = state.party ? partyRecord(state.party) : null'))
  const run = fn('startNewRun')
  const at = run.indexOf('if (openMap) arriveOnMap()')
  assert.ok(at > 0)
  const after = run.slice(at)
  assert.match(after, /runMode !== 'timewarp' && activeSave\.party/)
  assert.ok(after.indexOf('makeParty(state.player)') > 0)
  assert.ok(after.indexOf('joinMember(state, k)') < after.indexOf('seatFollowers(state)'))
})
