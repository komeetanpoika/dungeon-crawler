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
const STEP = readFileSync(new URL('../renderer/systems/party-step.js', import.meta.url), 'utf8')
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

test('the party is saved by persistRun, and a load builds it before anything persists the run', () => {
  assert.ok(fn('persistRun').includes('activeSave.party = state.party ? partyRecord(state.party) : null'))
  const run = fn('startNewRun')
  // made as soon as the state is, before a fresh world's persistRun and the arrival hooks
  assert.match(run, /\n\s*if \(openMap && runMode !== 'timewarp' && activeSave\.party\) \{\n\s*state\.party = makeParty\(state\.player\)\n\s*for \(const k of activeSave\.party\.joined\) joinMember\(state, k\)\n\s*\}\n/)
  const made = run.indexOf('state.party = makeParty(state.player)')
  const at = { state: run.indexOf('\n  state = {'), wilds: run.indexOf('enterWilds('), fresh: run.indexOf('if (fresh) persistRun()'),
    seat: run.indexOf('if (state.party) seatFollowers(state)'), arrive: run.indexOf('if (openMap) arriveOnMap()') }
  assert.ok(at.state > 0 && made > at.state && at.wilds > made && at.fresh > made, JSON.stringify({ made, ...at }))
  // set down once the hero stands where he wakes (enterWilds places him), before the arrival hooks
  assert.ok(at.seat > at.wilds && at.arrive > at.seat, JSON.stringify({ made, ...at }))
  assert.equal(run.split('makeParty(').length - 1, 1)
  assert.equal(run.split('seatFollowers(').length - 1, 1)
})

test('a ware under a body just taken over is not bought until the driver steps off it', () => {
  const update = fn('update')
  const buy = update.indexOf("const got = item.price ? !state.wareHold && tryBuy(state, item, grantContents) === 'bought' : grantContents(item.contents)")
  const clear = update.indexOf('if (state.wareHold && !(onFoot && state.entities.some(e => lying(e) && e.price))) state.wareHold = false')
  assert.ok(buy > 0 && clear > 0, `the gated purchase at ${buy}, the clear at ${clear}`)
})

test('each enemy steps as the member it goes for: stepFoe under the lens, the sleep test on the driver', () => {
  const update = fn('update')
  const loop = update.slice(update.indexOf('for (const e of [...state.entities]) {'), update.indexOf('// Footfall screenshake'))
  assert.ok(loop.length > 0, 'the enemy loop is in update')
  assert.ok(loop.includes('asleep(e, player)'), 'asleep reads the driven member')
  assert.match(loop, /const aim = aimFor\(state, e, delta\)\n\s*if \(aim === state\.player\) stepFoe\(e, delta\)\n\s*else withHero\(state, aim, \(\) => stepFoe\(e, delta\)\)\n\s*\}\s*$/)
  assert.ok(loop.indexOf('tickAfflictions(') < loop.indexOf('aimFor('), 'the afflictions tick before the aim')
  for (const s of ['updateNpc(', 'tryStartEnemyAttack(', 'updateBrain(', 'DRAGON_SHOOT_RANGE'])
    assert.ok(!loop.includes(s), `${s} moved out of the loop`)
  const foe = fn('stepFoe')
  assert.match(foe, /^function stepFoe\(e, delta\) \{\n(\s*\/\/[^\n]*\n)*\s*const \{ player, map \} = state\n/)
  assert.ok(!/\bcontinue\b/.test(foe), 'stepFoe has no continue')
  for (const s of ["if (e.type === 'npc') { updateNpc(e, state, delta); return }", 'tryStartEnemyAttack(e, state)', 'act(e, state, delta, updateBrain(e, state, delta))'])
    assert.ok(foe.includes(s), s)
  assert.equal(SRC.split('stepFoe(').length - 1, 3)
})

test('the camera\'s glide advances once a frame, at the top of update, on every frame', () => {
  // past the first adoptLead and above the presses, the rite's and the pull's returns and the coach
  assert.match(fn('update'), /^function update\(delta\) \{\n\s*if \(!state\) return\n(\s*\/\/[^\n]*\n)*\s*adoptLead\(state\)\n(\s*\/\/[^\n]*\n)*\s*tickGlide\(state\.party, delta\)\n/)
  assert.equal(SRC.split('tickGlide(').length - 1, 1)
  assert.ok(!STEP.includes('tickGlide('), 'stepFollowers leaves the glide alone')
})
