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
const STEP_HERO = readFileSync(new URL('../renderer/systems/hero-step.js', import.meta.url), 'utf8')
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
  // (a third where all three have fallen on the Kalevanlinna map: they are set down round the one who wakes)
  assert.equal(update.split('adoptLead(').length - 1, 3)
  assert.match(deathBlock(), /reviveParty\(state\)\n\s*adoptLead\(state\)[^\n]*\n\s*layBefore\(laid\)[^\n]*\n\s*const line = wakeParty\(state, /)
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

test('the camera looks where the party says, and along the sea\'s edge while an ebb runs', () => {
  assert.match(fn('render'), /renderer\.updateCamera\(state\.ebb \? eyeOf\(state\.ebb\) : cameraPoint\(state\), state\.shake \?\? 0, fx, frame\)/)
})

test('the bag\'s yellow button hands control on', () => {
  // through the same helper as Shift, so a refusal thinks the same line (systems/party.js trySwitch)
  assert.match(fn('openInventory'), /onSwap: \(\) => \{ if \(trySwitch\(state\)\) afterInventoryChange\(\) \}/)
  assert.match(STEP_HERO, /if \(input\.swap && handsFree\(hero\)\) trySwitch\(state\)\n/)
  assert.ok(!/\bswitchLead\(/.test(STEP_HERO), 'hero-step.js hands on only through trySwitch')
  assert.ok(!/think\(state, '(I walk alone|No one else is standing)\.'\)/.test(STEP_HERO), 'the lines are the helper\'s')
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
  for (const s of ['joinParty(state, key)', "key === 'ranged'", "addAmmo(lead, 'arrow', PARTY.cheatArrows", 'updateHUD(state)',
    "'The party falls in beside you. Shift hands control on.'", "'The party is all here.'"])
    assert.ok(cheat.includes(s), s)
  assert.ok(!cheat.includes('joinMember('), 'every join goes through joinParty')
  // (each joinParty sets its joiner down, with a puff: the cheat seats nobody again)
  assert.ok(!cheat.includes('seatFollowers('), 'no second seating')
})

test('in a timewarp run the party cheat only thinks the switch key\'s line, and makes no party', () => {
  const cheat = fn('partyCheat')
  assert.match(cheat, /^function partyCheat\(\) \{\n(\s*\/\/[^\n]*\n)*\s*if \(state\.mode === 'timewarp'\) \{ think\(state, switchRefusal\(state\)\); return \}\n/)
  const tw = cheat.indexOf("state.mode === 'timewarp'")
  for (const s of ['ensureParty(', 'joinParty(', 'addAmmo(', 'announce('])
    assert.ok(tw < cheat.indexOf(s), `the refusal comes before ${s}`)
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
  const loop = update.slice(update.indexOf('for (const e of [...state.entities]) {'), update.indexOf('// Advance fountain animation timers'))
  assert.ok(loop.length > 0, 'the enemy loop is in update')
  assert.ok(loop.includes('asleep(e, player)'), 'asleep reads the driven member')
  assert.match(loop, /const aim = aimFor\(state, e, delta\)\n(\s*\/\/[^\n]*\n)*\s*const shots = state\.projectiles\.length\n(\s*\/\/[^\n]*\n)*\s*state\.striker = e\n\s*try \{\n\s*if \(aim === state\.player\) stepFoe\(e, delta\)\n\s*else withHero\(state, aim, \(\) => stepFoe\(e, delta\)\)\n\s*\} finally \{ state\.striker = null \}\n\s*markLeadOnlyShots\(state, e, shots\)\n\s*openOnShots\(state, e, shots\)\n\s*stampShots\(state, e, shots\)\n\s*\}\s*$/)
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

test('a holder names whom it caught in its own step: after the crab\'s update and after a monster\'s hook', () => {
  const foe = fn('stepFoe')
  assert.ok(foe.includes("if (e.type === 'crab')       { updateCrab(e, state, delta); pinHold(state, e); return }"))
  assert.ok(foe.includes('if (getMonsterDef(e.type)) { updateMonsterPose(e, delta); CREATURE_UPDATE[e.type]?.(e, state, delta); pinHold(state, e) }'))
  assert.equal(SRC.split('pinHold(').length - 1, 2)
})

test('a hostile shot meets the bodies the hook gives for it: the driven member alone for a story creature\'s or the city\'s', () => {
  const at = SRC.indexOf('const projectileHooks = {')
  const hooks = SRC.slice(at, SRC.indexOf('\n}', at))
  assert.match(hooks, /\n\s*heroes: p => p\.leadOnly \? \[leadOf\(state\)\] : partyBodies\(state\),/)
  const PROJ = readFileSync(new URL('../renderer/systems/projectiles.js', import.meta.url), 'utf8')
  assert.ok(PROJ.includes('(hooks.heroes?.(p) ?? [player])'), 'the stepper hands the hook the shot')
})

test('a kill is the striker\'s, and what it drops is the driven member\'s', () => {
  const cull = fn('cullEntities')
  assert.ok(cull.includes('rollChestLoot(depth, Math.random, leadOf(state))'), 'the loot is rolled for the driven member')
  assert.ok(cull.includes('purseMul(leadOf(state))'), 'the purse is the driven member\'s Miser\'s Ring')
  // it runs inside a swing's or a shot's lens, where state.player is the maker
  assert.ok(!cull.includes('state.player'), 'the cull reads no state.player')
  assert.match(fn('noteHeroKill'), /const player = memberOf\(state, e\.struckBy\)/)
  const hurt = fn('hurtEntity')
  assert.match(hurt, /const by = source === 'player' && !e\.notHero \? keyOf\(state, state\.player\) : undefined\n\s*if \(by !== undefined\) e\.struckBy = by\n/)
  assert.ok(hurt.indexOf('e.notHero = ') < hurt.indexOf('e.struckBy = by'), 'a watchman\'s or a tribe\'s blow names no member')
})

test('a shot lands as its maker, and a reflected one is the reflecting member\'s', () => {
  const at = SRC.indexOf('const projectileHooks = {')
  const hooks = SRC.slice(at, SRC.indexOf('\n}', at))
  assert.match(hooks, /\n\s*as: asMaker,/)
  assert.match(SRC, /\nconst asMaker = \(made, fn\) => withMaker\(state, made\.by, fn\)\n/)
  assert.match(hooks, /\n\s*reflected: \(p, hero\) => \{ const by = keyOf\(state, hero\); if \(by !== undefined\) p\.by = by \},/)
})

test('the offhand cast stamps what it made with the caster\'s key', () => {
  const cast = fn('castOffhand')
  assert.ok(cast.includes('stampFrom('))
  for (const list of ['state.projectiles', 'state.zones', 'state.lightning'])
    assert.ok(cast.includes(`stampFrom(${list}, `), list)
  // the lengths are taken before the cast
  assert.ok(cast.indexOf('state.lightning?.length') < cast.indexOf('tryCast('))
  assert.ok(cast.indexOf('showCast(cast)') < cast.indexOf('stampFrom('))
})

test('fire burns its maker: the fireball\'s own zone and its burst, and the lingering flames', () => {
  const det = fn('detonateFireball')
  assert.ok(det.includes('const by = keyOf(state, state.player)'))
  assert.equal(det.split('makeFireZone(tiles, by)').length - 1, 2, 'a tarred arrow\'s patch and a fireball\'s')
  const update = fn('update')
  assert.ok(update.includes('updateFireZones(state.fireZones, state.entities, z => z.hostile ? partyBodies(state) : memberOf(state, z.by), delta, { hurt: hurtEntity, spares: sparedBy, as: asMaker, opens: z => !z.hostile && isDriven(state, memberOf(state, z.by)) })'))
  assert.match(update, /for \(const \{ hero, damage \} of fz\.burns\) if \(!wornPower\(hero, 'ember'\)\) damagePlayer\(state, damage, 'dot', null, hero\)/)
  assert.ok(!update.includes('fz.playerDamage'), 'every burn is its own body\'s')
})

test('the shock and the afflictions tick as whoever struck the foe', () => {
  const update = fn('update')
  const loop = update.slice(update.indexOf('for (const e of [...state.entities]) {'), update.indexOf('// Footfall screenshake'))
  assert.ok(loop.includes('withMaker(state, e.struckBy, () => tickShock(e, delta, { hurt: hurtEntity }))'))
  assert.ok(loop.includes('withMaker(state, e.struckBy, () => tickAfflictions(e, delta, '))
})

// ---- Task 4: fainting, waking and defeat ----
// the death block: from its faint pass to the boss gating after it
const deathBlock = () => {
  const update = fn('update')
  const at = update.indexOf('if (state.party) { faintFallen(state); tickWake(state, delta) }')
  assert.ok(at > 0, 'the faint pass is in update')
  return update.slice(at, update.indexOf('// Boss gating', at))
}

test('the death block faints the fallen and wakes the rested first, outside any lens, after the enemy loop', () => {
  const update = fn('update')
  const loop = update.indexOf('for (const e of [...state.entities]) {')
  const pass = update.indexOf('if (state.party) { faintFallen(state); tickWake(state, delta) }')
  assert.ok(loop > 0 && pass > loop, `the enemy loop at ${loop}, the faint pass at ${pass}`)
  assert.equal(SRC.split('faintFallen(').length - 1, 1)
  assert.equal(SRC.split('tickWake(').length - 1, 1)
})

test('the death block reads allDown(state) behind state.party', () => {
  const block = deathBlock()
  assert.match(block, /\n\s*if \(state\.party \? allDown\(state\) : player\.hp <= 0\) \{\n/)
  assert.ok(block.indexOf('faintFallen(') < block.indexOf('allDown(state)'))
})

test('the death sound plays once: in a party the last faint played it, so the death block does not', () => {
  const block = deathBlock()
  const death = block.slice(block.indexOf('if (state.party ? allDown(state) : player.hp <= 0) {'))
  assert.match(death, /^if \(state\.party \? allDown\(state\) : player\.hp <= 0\) \{\n(\s*\/\/[^\n]*\n)*\s*if \(!state\.party\) sfx\(state, 'player-death'\)\n/)
  assert.equal(block.split("sfx(state, 'player-death')").length - 1, 1)
})

test('the lingering flames say a foe\'s zone (the dragon\'s, hostile) burns every member standing in it', () => {
  const update = fn('update')
  const call = update.indexOf('updateFireZones(state.fireZones')
  const above = update.slice(update.lastIndexOf('// Lingering fireball flames', call), call)
  assert.match(above, /hostile/)
  assert.match(above, /every member/)
  assert.ok(update.slice(call, call + 200).includes('z => z.hostile ? partyBodies(state)'))
})

test('reviveParty(state) follows each adventureRespawn( in it', () => {
  const block = deathBlock()
  const calls = block.split('adventureRespawn(').length - 1
  assert.equal(calls, 3, 'the Wilds branch, the Kalevanlinna map\'s and the map branch')
  assert.equal(block.match(/state = adventureRespawn\([^\n]*\)\n\s*reviveParty\(state\)\n/g)?.length, calls)
})

test('exitCave calls releaseHolds( before restoreSurface(', () => {
  const exit = fn('exitCave')
  const release = exit.indexOf('releaseHolds(')
  const restore = exit.indexOf('state = restoreSurface(state)')
  assert.ok(release > 0 && restore > release, `releaseHolds at ${release}, restoreSurface at ${restore}`)
  assert.match(exit, /for \(const k of followerKeys\(state\)\) releaseHolds\(state\.party\.members\[k\]\)/)
})

test('a blow the party deals keeps it in a fight, and the frame\'s last shove moves whoever is driven now', () => {
  const hurt = fn('hurtEntity')
  assert.match(hurt, /if \(state\.party && source === 'player'[^\n]*\) state\.party\.blowT = PARTY\.blowMemory\n/)
  // a hand-over in the faint pass changes state.player, which update()'s `player` does not follow
  const update = fn('update')
  assert.ok(update.includes('eachBody(state, h => stepKnockback(h, delta, (px, py) => canMoveTo(map, px, py, PLAYER_HALF)))'))
  assert.ok(!update.includes('stepKnockback(player, delta'))
})

test('the camera\'s glide advances once a frame, at the top of update, on every frame', () => {
  // past the first adoptLead and above the presses, the rite's and the pull's returns and the coach
  assert.match(fn('update'), /^function update\(delta\) \{\n\s*if \(!state\) return\n(\s*\/\/[^\n]*\n)*\s*adoptLead\(state\)\n(\s*\/\/[^\n]*\n)*\s*tickGlide\(state\.party, delta\)\n/)
  assert.equal(SRC.split('tickGlide(').length - 1, 1)
  assert.ok(!STEP.includes('tickGlide('), 'stepFollowers leaves the glide alone')
})

test('update settles every member in one call, and game.js no longer ticks poison itself', () => {
  assert.match(fn('update'), /settleBodies\(state, delta\)/)
  assert.ok(!SRC.includes('tickPoison('))
  assert.match(fn('update'), /eachBody\(state, h => stepKnockback\(h, delta/)
  assert.match(fn('update'), /tickRamCooldowns\(state\.entities, delta\)/)
})

test('startNewRun brings Rush\'s party and an arena\'s named party in before the followers are seated', () => {
  const body = fn('startNewRun')
  const seat = body.indexOf('if (state.party) seatFollowers(state)')
  const rush = body.indexOf("startingParty(state, ['ranged', 'magic'])")
  const arena = body.indexOf('startingParty(state, arenaCfg.party, { kit: false })')
  assert.ok(rush > 0 && arena > 0 && seat > 0)
  assert.ok(rush < seat && arena < seat)
  // Rush and the test arena with no config of its own start with all three
  assert.match(body, /const rushStart = runMode === 'rush' \|\| \(depth === 0 && !arenaCfg\)/)
  assert.match(body, /if \(rushStart\) startingParty\(state, \['ranged', 'magic'\]\)/)
  assert.match(body, /if \(rushStart\) \{\n\s*player\.talents = \[\.\.\.RUSH_START_TALENTS\]/)
})

test('a load whose save gained members through v10 queues the join news once, then forgets it', () => {
  const run = fn('startNewRun')
  assert.match(run, /\n\s*if \(state\.party && activeSave\.joinedNews\?\.length\) \{\n\s*queueToast\(state, joinNewsToast\(activeSave\.joinedNews\)\)\n\s*delete activeSave\.joinedNews\n\s*\}\n/)
  const made = run.indexOf('state.party = makeParty(state.player)')
  const news = run.indexOf('activeSave.joinedNews?.length')
  // right after the load builds the party, before a fresh world's persistRun writes the save
  assert.ok(made > 0 && news > made && run.indexOf('enterWilds(') > news && run.indexOf('if (fresh) persistRun()') > news, JSON.stringify({ made, news }))
  assert.equal(run.split('joinNewsToast(').length - 1, 1)
})
