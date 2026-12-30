import { generateLevel } from './systems/map.js'
import { crown, stampShots, championDrops, crownOne, parseChampionCheat } from './systems/champion.js'
import { ROAD_TILES } from './systems/overworld.js'
import { OPEN_MAPS, OPEN_MAP_SPRITES } from './data/open-maps.js'
import { maybeComputeFOV, maybeComputeOpenSight, hasLineOfSight, makePlayer, HERO_START, makeGuard, makeMonster, makeTrap, makeDragon, makePuzzle, makeChest, makeDoor, makeExitDoor, WEAPON_TYPES, RANGED_WEAPON_TYPES, WAND_TYPES, makeRangedContents, makeWandContents, emptyAmmo, weaponContents, isWalkable, FACING_ANGLE, GARB_TYPES, makeGarbContents, defaultGear, SHIELD_TYPES, makeShieldContents, WORN_SLOTS, WORN_TYPES, makeWornContents } from './systems/entities.js'
import { makeCyclops, updateCyclops } from './systems/cyclops.js'
import { makeWizard, updateWizard } from './systems/wizard.js'
import { makeCrab, updateCrab } from './systems/crab.js'
import { makeDragonBoss, updateDragonBoss, shotAtDragon, landOnDragon, PIXEL_SKIN } from './systems/dragonboss.js'
import { getInitialMeta, applyRunResult, getStartingItems, validateMeta, firstTime } from './systems/meta.js'
import { decorateMap, pruneMissingTiles, rulesetHasOverlays, skinFloors } from './systems/decorate.js'
import { Renderer, BLINK_DUR } from './render/canvas.js'
import { updateHUD } from './render/hud.js'
import { makePacer, ratioCapOf } from './render/frame-budget.js'
import { shadeSprites } from './render/interior-shade.js'
import { tickWalk } from './systems/walk.js'
import { FINAL_DEPTH, DEPTH_THEMES, LEVEL_CONFIG, OVERWORLD_DEPTH, ADVENTURE_DEPTH, WILDS_DEPTH, MIRAGE_DEPTH, KALEVA_DEPTH, isPocketDepth } from './data/levels.js'
import { makePocket, enterPocket, tickPocket, pocketWhere, sceneryAt } from './pocket/session.js'
import { openKaleva } from './pocket/kaleva-session.js'
import { makeTown, arriveTown, tickTown, landThings, onStop } from './pocket/kaleva-town.js'
import { laidIndoors, surfaceOf } from './pocket/kaleva-indoors.js'
import { nextScene, setScene } from './pocket/kaleva-story.js'
import { COACH_LINE } from './data/kaleva-town.js'
import { makeLife, tickLife, settleIn, wakeParty, goOn, nextPlace } from './pocket/life.js'
import { freshSave, readLife, writeLife, askSave, saveDue as kalevaDue } from './pocket/life-save.js'
import { loadKalevaArt } from './pocket/kaleva-art.js'
import { tickBowl } from './pocket/kaleva-bowl.js'
import { tickMarsh } from './pocket/kaleva-pike.js'
import { tickShore } from './pocket/kaleva-shore.js'
import { bedsOn, strandSight, workTide } from './pocket/kaleva-tide.js'
import { tickStrand, startEbb, callEbb, eyeOf, moonlit, hurries } from './pocket/kaleva-ebb.js'
import { readGrounds, makePainter, warmTables } from './render/beds.js'
import { KALEVA_SCENERY, TONED_PICTURES } from './data/scenery-kaleva.js'
import { tonedGround } from './data/kaleva-tones.js'
import { addTones } from './render/tones.js'
import { makeLandStore } from './pocket/land-store.js'
import { exploreMaps, putParty } from './pocket/mouth-session.js'
import { KALEVA_SKINS } from './pocket/kaleva-kit.js'
import { drawPocketDebug } from './pocket/debug.js'
import { POCKET_SEED } from './pocket/layout.js'
import { SIGHT, BEACON_RANGE } from './wilds/desert.js'
import { countBosses, spawnBossDrop } from './systems/progression.js'
import { PHASE, canTransition } from './systems/phase.js'
import * as menu from './ui/menu.js'
import { damagePlayer } from './systems/player-damage.js'
import { stepKnockback } from './systems/knockback.js'
import { tryStartEnemyAttack, stepEnemyAttack } from './systems/enemy-attack.js'
import { coreBlocks } from './systems/capsules.js'
import { updateBrain, homing } from './systems/brain.js'
import { act } from './systems/act.js'
import { parseWeaponCheat, parseGearCheat, gearCheatContents, parseArmsCheat, armsCheatContents, parseLightCheat, parseSpeedCheat, SPEED_CHEAT_STRIDES, parsePocketFlag, parseGroveCheat, parseNextCheat, parsePlotCheat, parseCoveCheat, parseEbbCheat, lifeOff, townOff } from './systems/cheats.js'
import { heroPortrait } from './render/hero-look.js'
import { wantsPictures, lookAsked, nextLook } from './scenery/look.js'
import { pictureTiles } from './data/scenery.js'
import { dressLevel } from './dungeon/dressed.js'
import { tickDungeon, leaveBones, wakeMimic, glowSight, MIMIC_BITE } from './systems/dungeon-mechanics.js'
import { kitTiles } from './data/dungeon-kits.js'
import { makeFeedback, tickFeedback, addFloat, speak, speakFrom, speakAt, think, announce, queueToast, drainToasts, ageHitEffects } from './systems/feedback.js'
import { makeSfx, sfx, drainSfx } from './systems/sfx.js'
import { makeAudio, playCues, setVolume } from './render/audio.js'
import { loadSettings, saveSettings, stepVolume } from './systems/settings.js'
import { ACTIONS, route, rebind, keysLabel, defaultBindings, bindable } from './systems/bindings.js'
import { makeLocalMatch, localInputs, viewOf, LOCAL_ID, inputFromKeys } from './pvp/local.js'
import { stepMatch, setClass } from './pvp/sim.js'
import { pvpHudModel, updatePvpHud, hidePvpHud, netHudModel, respawnLine, buffRowModel, updateBuffRow } from './ui/pvp-hud.js'
import { connect, frame as netFrameStep, sessionView, sendClass, leave as netLeave, drainEvents, drainCues } from './net/client.js'
import { netUrl, normalizeCode, validCode, errorText, errorTitle, controlHint, netViewOf } from './net/view.js'
import { validateName } from './net/protocol.js'
import { NET } from './data/net.js'
import { NEUTRAL_INPUT } from './pvp/hero.js'
import { makeNetPanels } from './ui/net-panels.js'
import { PVP_ARENAS, nextArenaIndex } from './data/pvp-arenas.js'
import { comboShake } from './render/pvp-fx.js'
import { openGate, updateGates } from './systems/gates.js'
import { itemFromContents, contentsFromItem, autoEquipOnPickup, addAmmo, removeItem, equipItem, equipGarb, unequipGarb, unequipMain, equipOffhand, unequipOffhand, equipBelt, unequipBelt, equipWorn, unequipWorn, resolveOffhand, offhand, garbOf, gearOf, equipFailMessage } from './systems/inventory.js'
import { showInventory, hideInventory, refreshInventory } from './ui/inventory-panel.js'
import { showMap, hideMap } from './ui/map-panel.js'
import { showBark, hideBark } from './ui/bark-panel.js'
import { watchViewSize } from './ui/view-fit.js'
import { updateMinimap } from './render/minimap.js'
import { updateBark, barkNow } from './render/bark.js'
import { toWorld } from './wilds/window.js'
import { tickStorm, calmStorm, sightHere, sightNow, mapHero, mapHazed } from './wilds/storm.js'
import { tickHeat } from './wilds/heat.js'
import { curePoison } from './systems/poison.js'
import { tickRamCooldowns } from './systems/ram.js'
import { clearOfTops } from './wilds/over.js'
import { makeBuilding, stairAt, shutAt, blockedBy, sayNow, sayKey, travel as travelFloor } from './interior/floors.js'
import { buildBuilding } from './interior/buildings/index.js'
import { buildCaveState, restoreSurface, tickCaveInstances, adventureRespawn, pruneClearedInstances, underRoof } from './systems/cave.js'
import { INTERIOR_DEPTH, doorAt } from './systems/houses.js'
import { generateInterior, houseSpec, markVendors, INTERIOR_SKINS, VERSIONS } from './systems/interior.js'
import { tickSunroom, storedSunroom } from './systems/sunroom-run.js'
import { dungeonLabels, markCleared, isMapComplete, nextMapDepth, normalizeAdventureSave, bodyRecord, npcRecordFor, recordNpcState, resetNpcs, recordVisit, waystoneDestinations } from './systems/adventure.js'
import { modeForDepth } from './systems/mode.js'
import { cpuCanvas } from './render/sprites.js'
import { pieceSource } from './wilds/piece-source.js'
import { tickNav } from './systems/nav.js'
import { enterWilds, tickWilds, snapshotWilds, wildsRespawn, innWake, asleep, capInstances, landOf } from './wilds/session.js'
import { arriveTales, tickTales, storyEpisode } from './wilds/tale-run.js'
import { readyCity, arriveCity, tickCity, noteCitySwing } from './wilds/city/runtime.js'
import { fracOf } from './wilds/city/runtime.js'
import { startTelling, tickSampo } from './wilds/city/sampo-run.js'
import { tickSampoPlaces } from './wilds/city/sampo-places.js'
import { passageFor, guardWaves } from './wilds/city/sampo.js'
import { tickSampoEnd } from './wilds/city/sampo-end.js'
import { cityHouseSpec, cityBuildingSpec, leaveCityHouse, doorShut, struckInBuilding, spareStruck } from './wilds/city/indoors.js'
import { cityViolence, arrest, toStocks, clearCrime } from './wilds/city/law.js'
import { violenceUnseen } from './wilds/city/law.js'
import { ARREST_FADE } from './wilds/city/crime.js'
import { isShutGate, GATE_SHUT_LINE } from './wilds/city/fx.js'
import { tickTune } from './systems/tune.js'
import { makeWorld, hear, getPiece } from './wilds/world.js'
import { tickCoach, refusal, REFUSAL_LINES, destinations, coachLabel } from './wilds/coach.js'
import { startRide, tickCoachRide } from './wilds/coach-ride.js'
import { WILDS_SKINS } from './wilds/terrain.js'
import { PIECE } from './wilds/layout.js'
import { crossOver, crossBack, makeAhead, sendHome, tickLand, leaveLine, noteUnsaved, saveDue, outsideChanged, landSight, holdsStill, wantsHatchet } from './endless/session.js'
import { hatchetAt } from './endless/things.js'
import { coveAt, coveFoot, seesMeadow } from './endless/cove.js'
import { mouthFoot } from './endless/mouth.js'
import { randomSeed } from './pvp/rng.js'
import { normalizeTimewarpSave, enterEpisode, episodeEntries } from './systems/timewarp.js'
import { makeNpc, updateNpc, onNpcHit, interactNpc, nearestPeacefulNpc, rollNpcDrop } from './systems/npc.js'
import { npcSpawnsForMap } from './systems/openmap.js'
import { episodeFor, isMapUnlocked, isResolved, missingSpawn, echoSpawns, ruleCtx, makeEpCtx } from './systems/leap.js'
import { updateEcho } from './systems/echo.js'
import { EPISODE_MODULES } from './systems/episodes/index.js'
import { questFor, questFlags, questLines, makeQuestCtx } from './systems/quests.js'
import { QUEST_MODULES } from './systems/quests/index.js'
import { felledCells } from './systems/lumber.js'
import { canBuildCampfire, spendLumber, buildSpot, makeCampfire, tickCampfires, cookMeat, cooksMeat, tickBlueRest } from './systems/campfire.js'
import { isEnemy, isHittable } from './systems/factions.js'
import { hurtCreature, CREATURE_UPDATE, CREATURE_HIT } from './systems/creatures.js'
import { registerMonsters, getMonsterDef, makeMonsterFromDef, updateMonsterPose, isStoryCreature, spellSpares } from './systems/monsters.js'
import { deathDrop, carriedDrop, foodDrop } from './systems/drops.js'
import { cullDead, tickDying } from './systems/dying.js'
import { NPC_SPECIES } from './data/npcs.js'
import { castCone, GUST, GUST_TIERS } from './systems/magic.js'
import { spellFor, tryCast } from './systems/spells.js'
import { tickZones } from './systems/zones.js'
import { castLightning, tickLightning } from './systems/spells/lightning.js'
import { HAMMER, tickShock, tickArcs } from './systems/hammer.js'
import { stepProjectiles } from './systems/projectiles.js'
import { tickStatus } from './systems/status.js'
import { rollChestLoot } from './systems/loot.js'
import { TALENTS, hasTalent, grantTalent, RUSH_START_TALENTS, applyTalents } from './systems/talents.js'
import { learnHeld, learnQuietly } from './systems/teach.js'
import { tickTribes, noteBlow, clearWrath, atPeace } from './systems/tribes.js'
import { clearHex } from './systems/hex.js'
import { tryBuy } from './systems/trade.js'
import { tradeOf, coinsOf, addCoins, sell, stock, buy, offer, vendorOf, vendorName, vendorNear, greeting, purseOf } from './systems/coin.js'
import { SAID } from './data/coin.js'
import { order, fareCost, sleepItOff, sway } from './systems/tavern.js'
import { RETIRED_TALENT_GARB, MAP_CLEAR_GARB, BOSS_DROP_GARB, BOSS_DROP_WORN, RUSH_START_GARB, RUSH_START_WORN, wearGarb, ownsGarb, garbToast } from './systems/garb.js'
import { startTrance, tickTrance, riteConditionMet, RITE_DURATION, riteVisuals,
  TRANCE_FADE, PULL_DURATION, PULL_TELEPORT_AT, pullTarget } from './systems/rites.js'
import { signNearby } from './systems/signs.js'
import { showSign, hideSign } from './ui/sign-panel.js'
import { showToast, hideToast } from './ui/toast.js'
import { blastFrom, computeBlastTiles, applyBurst, makeFireZone, updateFireZones, leaves, BURST_DAMAGE } from './systems/fire.js'
import { makeSprintDetector } from './systems/stamina.js'
import { purseMul, wornPower, dealtBonus, onDealt, onKill,
  sightBonus, mendAmount } from './systems/worn.js'
import { tickJackdaw } from './systems/jackdaw.js'
import { tickAfflictions } from './systems/afflict.js'
import { landReprisals } from './systems/reprisal.js'
import { makeWeather, advanceClock, weatherLook, isNight } from './systems/weather.js'
import { lightLook, lightModeOf, nextLightMode } from './systems/light.js'
import { DAY_START } from './data/weather.js'
import { canMoveTo, PLAYER_HALF } from './systems/movement.js'
import { applyLoadout, handPayload } from './systems/loadout.js'
import { keyboardInput, keyboardRelease, makePulses, clearPulses, neutralInput } from './systems/hero-input.js'
import { handsFree, heroPresses, heroMove, heroFight } from './systems/hero-step.js'
import { partyBodies, eachBody, ensureParty, joinMember, makeParty, partyRecord, leadOf, isDriven, adoptLead, seatFollowers, trySwitch, switchRefusal, cameraPoint, tickGlide, parsePartyCheat, withHero, keyOf, memberOf, withMaker, stampFrom, followerKeys, holdUnderfoot } from './systems/party.js'
import { joinParty, joinByGarb, riteJoin, startingParty, JOIN_GARB, settleCaptive, tickCaptive, holdsCaptive, joinNewsToast } from './systems/party-join.js'
import { aimFor, helperSpares, pinHold, markLeadOnlyShots, openFoe, openOnShots } from './systems/party-aim.js'
import { stepFollowers, settleBodies } from './systems/party-step.js'
import { faintFallen, tickWake, allDown, reviveParty } from './systems/party-faint.js'
import { releaseHolds } from './systems/player-bind.js'
import { PARTY } from './data/party.js'

// Fresh weather state for a depth's map — rebuilt on every surface-map
// construction so a departing map's weather (and its fog cells, keyed to
// that map's own tiles) is never inherited by the one arrived at.
// The Wilds (renderer/wilds/) has no OPEN_MAPS entry: its surface is generated
// as the player walks. Everything that asks "is this an open-map surface, and
// what is it called" goes through mapDataFor, which answers for the Wilds
// with this stand-in (no POIs: no quest, no episode, no waystone gate).
const WILDS_MAP = { name: 'wilds', title: 'the Wilds', pois: [], wilds: true }
// The pocket test map (renderer/pocket/): an open map with no data of its own.
const POCKET_MAP = { name: 'pocket', title: 'the pocket', pois: [], pocket: true }
const mapDataFor = depth => depth === WILDS_DEPTH ? WILDS_MAP : isPocketDepth(depth) ? POCKET_MAP : OPEN_MAPS[depth]
const weatherForDepth = depth => mapDataFor(depth) ? makeWeather(mapDataFor(depth)) : null

const TILE_SIZE = 32
const CONTACT_RANGE = 20
const ENEMY_HALF = 4
const SPIDER_SHOOT_RANGE = 130
const DRAGON_SHOOT_RANGE = 200
const SPIDER_SHOOT_COOLDOWN = 2.0
const DRAGON_CHARGE_DUR      = 1.0
const DRAGON_EXHALE_DUR      = 0.8
const DRAGON_BREATH_COOLDOWN = 2.5
const DRAGON_CONE_HALF       = Math.PI * 0.21

const keys = {}
// The presses that act once (the off hand, Shift's thought, a struggle):
// raised by their listeners, read once at the top of update() (systems/hero-input.js).
const pulses = makePulses()
const audio = makeAudio()

// The player's settings (systems/settings.js): sound, keys, the minimap.
const settingsStore = { getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) }
const settings = loadSettings(settingsStore)
const keepSettings = () => saveSettings(settingsStore, settings)
setVolume(audio, settings.volume)
const loadMutedPref = () => settings.muted
// Sound on or off, wherever the player is: a run, the arena, an online room.
function setMuted(m) {
  settings.muted = m
  keepSettings()
  if (pvp) pvp.match.sfx.muted = m
  if (net) net.muted = m
  if (state?.sfx) state.sfx.muted = m
}

// One listener ahead of every other turns the key the player pressed into
// the key the game reads for that action (systems/bindings.js). Keys the
// touch layer sends are already the game's own and pass; so does typing in a
// field, and the title's own menus, where cheats are typed. `keyGrab` takes the
// next real key for the Controls screen.
let keyGrab = null
const sentFor = new Map()   // real key held -> the key sent in its place
function routeKey(e) {
  if (!e.isTrusted || e.target?.tagName === 'INPUT') return
  const swallow = () => { e.stopImmediatePropagation(); e.preventDefault() }
  if (keyGrab) {
    swallow()
    if (e.type === 'keydown' && !e.repeat) keyGrab(e.key)
    return
  }
  if (phase === PHASE.TITLE && !pvp && !net) { sentFor.clear(); return }   // the arena and online rooms run under the title phase
  if (e.type === 'keyup' && sentFor.has(e.key)) {
    swallow()
    window.dispatchEvent(new KeyboardEvent('keyup', { key: sentFor.get(e.key) }))
    sentFor.delete(e.key)
    return
  }
  const r = route(settings.bindings, e.key)
  if (r.type === 'pass') { if (e.key === 'Tab') e.preventDefault(); return }
  swallow()
  if (r.type !== 'send') return
  if (e.type === 'keydown') sentFor.set(e.key, r.key)
  window.dispatchEvent(new KeyboardEvent(e.type, { key: r.key, repeat: e.repeat }))
}
window.addEventListener('keydown', routeKey, true)
window.addEventListener('keyup', routeKey, true)
window.addEventListener('keydown', e => { if (e.repeat && (e.key === 'f' || e.key === 'F')) return; keys[e.key] = true })   // a held F is one press (it turns Päivölä's mirrors)
window.addEventListener('keyup',   e => { keys[e.key] = false })
// Focus loss never delivers the keyup, so a key held over an Alt-Tab would
// stay down for good. Q is the one that bites: tickShield would keep the
// player blocking forever — half speed, no sprint, no attacks, and no way
// back short of pressing and releasing Q again.
window.addEventListener('blur', () => releaseAllKeys())
// Every key let go, and the presses not yet read with them: here, and
// wherever play goes on with nothing held (a change of keys, the coach).
function releaseAllKeys() {
  for (const k of Object.keys(keys)) keys[k] = false
  clearPulses(pulses)
}

// Desktop sprint: double-tap a direction and hold. Touch sprint arrives as
// the synthetic 'sprint' key from the stick rim (ui/touch-controls.js).
const SPRINT_DIR_KEYS = { ArrowUp: 'w', w: 'w', ArrowDown: 's', s: 's',
  ArrowLeft: 'a', a: 'a', ArrowRight: 'd', d: 'd' }
const sprintDetector = makeSprintDetector()
// isTrusted gates out the touch layer's synthetic KeyboardEvents (stick
// press() dispatches real `new KeyboardEvent(...)` on window) — the
// double-tap detector is desktop-only; touch sprint arrives separately as
// the synthetic 'sprint' key.
window.addEventListener('keydown', e => {
  if (!e.isTrusted) return
  const dir = SPRINT_DIR_KEYS[e.key]
  if (dir && !e.repeat) sprintDetector.press(dir, performance.now() / 1000)
})
window.addEventListener('keyup', e => {
  if (!e.isTrusted) return
  const dir = SPRINT_DIR_KEYS[e.key]
  if (dir) sprintDetector.release(dir)
})

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (pvp) { stopPvp(); return }
    if (net) {
      // In a joined match Escape (and the touch START pill, which sends it)
      // toggles "Leave the match?" — over the death picker and the results
      // too. Before the welcome, or over a refusal, it just leaves. A held
      // key's repeats would flap the confirm open and shut.
      if (e.repeat) return
      if (net.s.status === 'open') net.panels.escape()
      else stopNet()
      return
    }
    if (inventoryOpen) closeInventory()
    else if (mapOpen) closeMap()
    else if (phase === PHASE.PLAYING) pauseGame()
    else if (phase === PHASE.PAUSED) resumeGame()
  }
})

// I toggles the inventory panel: open while playing, close while it's open
// (with free hands: handsFree, systems/hero-step.js).
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT') return
  if ((e.key !== 'i' && e.key !== 'I') || e.repeat) return
  if (pvp || net) return
  if (phase === PHASE.PLAYING) { if (handsFree(state.player)) openInventory() }
  else if (inventoryOpen) closeInventory()
})

// M (and the touch map icon) opens and shuts the map (the Wilds', the
// Kalevanlinna map's bark); Tab
// shows and hides the corner minimap. The arena and online rooms have no
// map and no pause menu, so there the key still turns the sound on and off.
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT' || e.repeat) return
  if (pvp || net) { if (e.key === 'm' || e.key === 'M') setMuted(!settings.muted); return }
  if (e.key === 'm' || e.key === 'M') {
    if (mapOpen) closeMap()
    else if (phase === PHASE.PLAYING && state && handsFree(state.player)) openMap()
  } else if (e.key === 'Tab' && phase === PHASE.PLAYING && state && (runMode === 'wilds' || barkIs())) {
    e.preventDefault()
    settings.minimap = !settings.minimap
    keepSettings()
  }
})

// Q (and the green touch button): use whatever the active offhand holds.
// Only the two that act on a press land here — a consumable and the offhand
// wand. A shield rises while Q is *held* (heroMove's tickShield,
// systems/hero-step.js, reads the record's `off`) and an offhand blade needs
// no key at all. Each press is counted, and each is used at the top of
// update() (useOffhand, when the hands are free).
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT') return
  if ((e.key !== 'q' && e.key !== 'Q') || e.repeat) return
  if (phase !== PHASE.PLAYING || !state) return
  pulses.off += 1
})

// Held in a monster's grip (systems/player-bind.js), every key press is a
// struggle against it — Escape still only pauses. The touch buttons send
// keys too, so tapping them counts the same. In Kalevanlinna's stocks a key
// press does nothing but make the crowd jeer. Each press is counted here and
// struggled (or jeered) at the top of update().
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT') return
  if (e.repeat || e.key === 'Escape') return
  if (phase !== PHASE.PLAYING || !state) return
  pulses.struggle += 1
})

function useOffhand() {
  const off = resolveOffhand(state.player)
  if (!off) { throttledThink('offhand', 'Nothing in my off hand.'); return }
  if (off.kind === 'consumable') {
    if (off.index === -1) { throttledThink('offhand', 'None left.'); return }
    useInventoryItem(off.index)
  } else if (off.kind === 'wand') {
    castOffhand()
  }
  // A shield rises while Q is held (tickShield reads the record each frame);
  // a blade needs no key — swings alternate on Space.
}

// The offhand wand: a tap cast on its own cooldown, from the shared tank.
// What it makes is the caster's (systems/party.js stampFrom): the bolt, the
// thorns, the marks, from the lengths before the cast.
function castOffhand() {
  const player = state.player
  if (player.attackMode !== 'magic') return
  const from = [state.projectiles?.length ?? 0, state.zones?.length ?? 0, state.lightning?.length ?? 0]
  const cast = tryCast(state, spellFor(player, 'off').id, 'tap', { modules: { lightning: castLightning }, hand: 'off' })
  if (cast.ok) {
    showCast(cast)
    const by = keyOf(state, player)
    stampFrom(state.projectiles, from[0], by); stampFrom(state.zones, from[1], by); stampFrom(state.lightning, from[2], by)
  } else if (cast.reason === 'stamina') {
    player.staminaRefusedT = 0.4
    throttledThink('magic', 'Too winded to shape the wind.')
  }
}

// Shift: hands control to the next member of the party, or the driven member
// thinks why not (heroPresses, systems/party.js trySwitch). Edge-triggered: e.repeat
// filters the held-key auto-repeat. The press is a pulse, answered at the
// top of update().
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT') return
  if (e.key !== 'Shift' || e.repeat) return
  if (phase !== PHASE.PLAYING || !state) return
  pulses.swap = true
})

// The strand's ebb (pocket/kaleva-ebb.js) goes faster after a fresh press of any key, or a
// tap. One that opens or shuts a menu is no such press: it is heard before the game's own
// keys (capture), so setPhase forgets the one, and the other comes while the game rests.
let ebbPressed = false
function hurryEbb(e) { if (phase === PHASE.PLAYING && state?.ebb && hurries(e)) ebbPressed = true }
window.addEventListener('keydown', hurryEbb, true)
window.addEventListener('pointerdown', hurryEbb, true)

// F6: the next scenery look (scenery/look.js), in a game that was opened
// with ?look= (a playtest comparing looks). Without it the key does nothing,
// and the game draws its default look. The look's name shows for a moment.
let lookLabel = null
window.addEventListener('keydown', e => {
  if (e.key !== 'F6' || e.repeat || !lookAsked()) return
  e.preventDefault()
  const name = nextLook()
  lookLabel ??= document.body.appendChild(Object.assign(document.createElement('div'), {
    style: 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:99;padding:4px 10px;background:#000a;color:#fff;font:14px monospace;border-radius:4px;pointer-events:none',
  }))
  lookLabel.textContent = `look: ${name}  (F6: next)`
  lookLabel.hidden = false
  clearTimeout(lookLabel.timer)
  lookLabel.timer = setTimeout(() => { lookLabel.hidden = true }, 1800)
})

// In-game weapon cheat: type "mauno" during a run to wield the Maunonmiekka.
let gameCheatBuffer = ''
window.addEventListener('keydown', e => {
  if (e.target?.tagName === 'INPUT') return
  if (phase !== PHASE.PLAYING || !state || e.key.length !== 1) return
  gameCheatBuffer = (gameCheatBuffer + e.key).toLowerCase().slice(-12)
  const wt = parseWeaponCheat(gameCheatBuffer)
  if (wt) {
    gameCheatBuffer = ''
    const def = WEAPON_TYPES[wt]
    state.player.weapon = weaponContents(wt)
    announce(state, `The ${def.name} answers your call! (${def.damage} dmg)`)
  }
  // "gear": the whole wardrobe. The three garb go on, each on its own class
  // (the tabard teaches Heavy steel on the next frame, so the cuirass can be
  // lifted), and one of every worn piece lands in the bag, as far as it has room.
  if (parseGearCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    const { player } = state
    for (const ot of RUSH_START_GARB) if (!ownsGarb(player, ot)) { const { type, ...payload } = makeGarbContents(ot); wearGarb(player, payload) }
    const n = rainGear(gearCheatContents())
    announce(state, `A wardrobe falls out of the sky: ${n} pieces in the bag.`)
    updateHUD(state)
  }
  // "blades", "bows", "wands": the armoury, a rack at a time, the same way
  // (the three garb on, and Heavy steel from the tabard on the next frame)
  const rack = parseArmsCheat(gameCheatBuffer)
  if (rack) {
    gameCheatBuffer = ''
    const { player } = state
    for (const ot of RUSH_START_GARB) if (!ownsGarb(player, ot)) { const { type, ...payload } = makeGarbContents(ot); wearGarb(player, payload) }
    if (rack === 'bows') for (const kind of Object.keys(player.ammo)) addAmmo(player, kind, 99)
    const n = rainGear(armsCheatContents(rack))
    announce(state, `An armoury falls out of the sky: ${n} ${rack} in the bag.`)
    updateHUD(state)
  }
  // "party": the Archer and the Mage come into the run
  if (parsePartyCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    partyCheat()
  }
  // "lux": the light pass's next mode, full, plain or off (today's look), and
  // its cost shown in the corner from now on
  if (parseLightCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    lightMode = nextLightMode(lightMode)
    renderer.lightCostOn = true
    announce(state, `The light pass: ${lightMode}.`)
  }
  // "speed": super speed for the whole party, on or off
  if (parseSpeedCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    superSpeed = !superSpeed
    announce(state, superSpeed ? 'Super speed is on. Type "speed" again to stop.' : 'Super speed is off.')
  }
  // "pocket" during a pocket run: the readout of where you are, on or off
  if (pocketRun && state.pocket && /pocket$/.test(gameCheatBuffer)) {
    gameCheatBuffer = ''
    pocketRun.debug = !pocketRun.debug
  }
  // "grove": to the thicket that leads into the endless wood (renderer/endless/mouth.js)
  if (parseGroveCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    groveCheat()
  }
  // "ebb": on the Kalevanlinna map's strand, the next ebb (pocket/kaleva-ebb.js)
  if (tideHere() && parseEbbCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    callEbb(state, tideHere())
  }
  // "next": on the Kalevanlinna map, to the next of its places (pocket/life.js), but not while the view is out over an ebb
  if (pocketRun?.life && !state.ebb && parseNextCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    nextCheat()
  }
  // "plot": there too, to the next scene of the Sampo's story (pocket/kaleva-story.js)
  if (pocketRun?.town && !state.ebb && parsePlotCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    plotCheat()
  }
  // "cove": to the wood that is bent like a C (renderer/endless/cove.js)
  if (parseCoveCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    coveCheat()
  }
  // "crown": an ogre champion steps up a few tiles from whoever is driven
  if (parseChampionCheat(gameCheatBuffer)) {
    gameCheatBuffer = ''
    championCheat()
  }
})

// Before a cheat of the Kalevanlinna map leads the party off: the game is kept as it is before the first one, and no more
// after it; and out of whatever holds them.
function offTheRecord() {
  const { life } = pocketRun
  if (!life.off) {
    keepKaleva()
    life.off = true
    queueToast(state, { title: 'From here on nothing is saved.', lines: ['Your save is as it was.', 'Quit to the title and open the map again to go on with it.'] })
  }
  if (state.cave) exitCave()   // (out of the house it may be in, and out of the stocks)
  clearCrime(state)
}

// The `next` cheat: to the next of the map's places.
function nextCheat() {
  offTheRecord()
  const { region, at: [x, y], title, ebb } = nextPlace(pocketRun.life), { tide } = pocketRun.regions.strand
  putParty(state, pocketRun, region, { x, y })
  while (tide.level < ebb) startEbb(state, tide, { still: true })   // (the place may lie under the sea yet)
  landThings(state, pocketRun)
  announce(state, title)
}

// The `plot` cheat: to the next scene of the Sampo's story (pocket/kaleva-story.js), in the morning.
function plotCheat() {
  const scene = nextScene(pocketRun.town)
  if (!scene) { think(state, 'That story is told.'); return }
  offTheRecord()
  const at = setScene(state, pocketRun, scene)
  if (!at) { think(state, 'There is no room in the bag for it.'); return }
  activeSave.clock = DAY_START
  putParty(state, pocketRun, 'outside', at)
  arriveTown(state, pocketRun, cityHooks)
  landThings(state, pocketRun)
  updateHUD(state)
  announce(state, scene.title)
}

// The `party` cheat, in any run but the arena, online and a timewarp run (no
// party there: the cheat thinks the switch key's line and does nothing):
// whoever of the three is missing joins, set down beside the one driven (by
// joinParty, with a puff). Each brings a starting kit into the party's
// things, put there through the lead and only where the party has none: the
// Archer the Ranger's Coat (on the Archer, by its class), a short bow and a
// quiver of arrows; the Mage the robe (with an empty wand hand she casts the
// Gust from her own tank); the Warrior nothing.
function partyCheat() {
  if (state.mode === 'timewarp') { think(state, switchRefusal(state)); return }
  if (pvp || net) return
  ensureParty(state)   // (typed indoors, the surface outside gets it too)
  const lead = leadOf(state)
  const missing = PARTY.order.filter(k => !state.party.members[k])
  for (const key of missing) {
    joinParty(state, key)
    if (key === 'ranged' && !(lead.ammo.arrow >= PARTY.cheatArrows)) addAmmo(lead, 'arrow', PARTY.cheatArrows - (lead.ammo.arrow ?? 0))
  }
  updateHUD(state)
  announce(state, missing.length ? 'The party falls in beside you. Shift hands control on.' : 'The party is all here.')
}

// The `crown` cheat, for playtests and live checks: an ogre champion on a
// free floor tile about four tiles from the one driven, homed where it stands.
function championCheat() {
  if (pvp || net || !state?.map) return
  const { map } = state
  const lead = leadOf(state)
  const free = t => isWalkable(map[t.y]?.[t.x]?.tile, map[t.y]?.[t.x]) && !map[t.y][t.x].over
    && !state.entities.some(e => e.x === t.x && e.y === t.y)
  const ring = []
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    ring.push({ x: Math.round(lead.x) + dx, y: Math.round(lead.y) + dy, off: Math.abs(Math.hypot(dx, dy) - 4) })
  }
  const at = ring.sort((a, b) => a.off - b.off).find(free)
  if (!at) { announce(state, 'No room for a champion here.'); return }
  const built = buildEntities([{ kind: 'ogre', champion: true, home: { x: at.x, y: at.y }, x: at.x, y: at.y }], map, state.level)
  state.entities.push(...built)
  announce(state, 'A champion ogre steps out of the dark.')
}

// A cheat's haul into the bag: only what the hero does not hold already (in
// the bag, in a hand, on the belt or on any character), as far as there is
// room. Typed again after stowing some, the cheat brings the rest.
function rainGear(list) {
  const { player } = state
  const keyOf = x => x?.gearType ?? x?.weaponType ?? null
  const held = new Set()
  for (const it of player.inventory) held.add(keyOf(it.payload))
  for (const hand of [player.weapon, player.ranged, player.wand, player.belt]) held.add(keyOf(hand))
  for (const g of Object.values(player.gear ?? {})) for (const piece of Object.values(g)) held.add(keyOf(piece))
  let n = 0
  for (const contents of list) {
    if (player.inventory.length >= player.maxInventory) break
    if (held.has(keyOf(contents))) continue
    const item = itemFromContents(contents)
    if (!item) continue
    player.inventory.push(item)
    n++
  }
  return n
}

let state = null
// A local PvP match (renderer/pvp/local.js) while one runs. `state` stays
// null meanwhile, so every single-player key handler that checks it no-ops.
let pvp = null
// An online PvP room (renderer/net/) while one is joined. Like `pvp`, it
// keeps `state` null so every single-player handler no-ops.
let net = null
// The monster bench (tools/monster-bench/, `npm run bench -- <name>`) while
// it runs: frame delta, freeze test and overlay hooks; null otherwise.
let bench = null
// The light pass's mode (systems/light.js), for a developer weighing its look
// and cost: 'full', 'plain' (every light that moves drawn plain) or 'off'
// (today's look). `?light=plain` or `?light=off` at load (any other value is
// full); the "lux" cheat steps it. The query (in init) and the cheat both put
// the pass's cost in the corner.
let lightMode = lightModeOf(new URLSearchParams(location.search).get('light'))
// The "speed" cheat: whether the party walks at super speed (never saved).
let superSpeed = false
// Tooling hook (verify-npcs.mjs etc.): only wired up when launched with
// --dcdebug (main.cjs passes it through as a ?dcdebug query param), so a
// normal run never exposes internal state.
if (new URLSearchParams(location.search).has('dcdebug')) {
  window.__dc = { get state() { return state }, get save() { return activeSave }, get wilds() { return wildsWorld }, get pocket() { return pocketRun }, get sprites() { return renderer?.sprites }, get renderer() { return renderer },
    // place one npc the way the Wilds builds them (tile x, y); returns the entity
    spawn(species, x, y) { const [e] = buildEntities([{ kind: 'npc', species, id: `dbg${Math.random()}`, x, y }], state.map, state.depth); if (e) state.entities.push(e); return e },
    // place one monster from a Wilds-style spawn record (kind, variant...) at tile x, y; returns the entity
    spawnFoe(spawn, x, y) { const [e] = buildEntities([{ ...spawn, x, y }], state.map, state.depth); if (e) state.entities.push(e); return e } }
}
let inventoryOpen = false
let mapOpen = false
let meta = null
let renderer = null
let lastTime = 0
const pacer = makePacer()
let rafId = null
let rulesets = {}
let structures = {}
let phase = PHASE.TITLE
// An NPC was hurt (or the village roused) since the last save — the frame
// that ends with this set flushes the record, so kills and wrath survive a
// map change or a quit rather than waiting for some unrelated save.
let npcDirty = false
// Adventure save: cave instances (map name -> label -> instance) plus the
// progression record (furthest map, permanently-cleared dungeons).
let savedAdventure = normalizeAdventureSave(null)
// Which of the three modes (plus the arena) this run is. Set in beginRun;
// mode decisions read this, never depth ranges.
let runMode = 'rush'
let savedTimewarp = normalizeTimewarpSave(null)
// The save the current run reads and writes: the adventure save, or — in
// timewarp — the picked episode's own adventure-shaped mini-save. Every
// map-state helper goes through this so the two modes can't cross-write.
let activeSave = savedAdventure
// The Wilds: its own adventure-shaped save carrying the world record
// (`wilds`, renderer/wilds/world.js), and the live world while a Wilds run
// is up — null in every other mode, which is what keeps its hooks quiet.
let savedWilds = normalizeAdventureSave(null)
let wildsWorld = null
// The pocket test map's run (renderer/pocket/session.js), or null.
let pocketRun = null
const wildsBuild = (spawns, map, depth) => buildEntities(spawns, map, depth, state?.player ?? null)
const wildsHooks = {
  buildEntities: wildsBuild,
  // how far the hero sees now, for the map (wilds/storm.js sightHere)
  sight: () => wildsSight(),
  frames: true,
  // (on the coach the arrival is the coach's to tell: arriveByCoach)
  onVillage: v => { if (state.coachRide) return; announce(state, `You reach ${v.name}.`); persistRun() },
}
// The villages' tales (wilds/tale-run.js) run the Adventure quest modules
// through these: the same seams arriveOnMap gives a quest ctx.
const taleHooks = {
  getState: () => state,
  spawn: (spawns, depth) => buildEntities(spawns, state.map, depth),
  persist: () => persistRun(),
  refreshInventory: () => afterInventoryChange(),
  rollLoot: depth => rollChestLoot(depth, Math.random, state.player),
  save: () => activeSave,
  isNight: () => isNight(activeSave.clock ?? DAY_START),
  grantTalent: id => grantTalent(state, id),
}
// Whose town it is: the Wilds' world, or on the Kalevanlinna map what stands in for one (pocket/kaleva-town.js).
const townWorld = () => wildsWorld ?? pocketRun?.town ?? null
// Kalevanlinna's townsfolk (wilds/city/runtime.js): the clock and the day run
// their schedules, and the screen's size sets who is near enough to be a
// real entity (the visible half-width + 6 tiles).
const cityHooks = {
  spawn: spawns => buildEntities(spawns, state.map, 0),
  clock: () => activeSave.clock ?? DAY_START,
  day: () => townWorld()?.day ?? 0,
  viewHalf: () => (renderer ? { w: renderer.viewW / (2 * TILE_SIZE), h: renderer.viewH / (2 * TILE_SIZE) } : { w: 20, h: 12 }),
  sfx: (name, pos) => sfx(state, name, pos),
  // a watchman's blow (npc.js defend) on a monster: the projectiles' hit path,
  // which is the player's melee path too (a registry monster through its own
  // hook, anything else in place), so a kill culls, drops and is recorded as
  // a player's would be. The blow sounds its own 'melee-hit'.
  hurt: (target, amount) => hurtEntity(target, amount, { source: 'watch', hitCue: null }),
  // the frame's route requests stop once a millisecond is spent (tests run without, by count)
  now: () => performance.now(),
}

// The Sampo's story (wilds/city/sampo-run.js): what it lays on the ground and when it saves.
const sampoHooks = {
  spawn: spawns => buildEntities(spawns, state.map, 0),
  persist: () => persistRun(),
  refreshInventory: () => afterInventoryChange(),
  rollLoot: depth => rollChestLoot(depth, Math.random, state.player),
  getState: () => state,
  // between the floors of a building, where the story says (out of the giant's belly)
  travel: to => { state = travelFloor(state, { id: 'story', to }) },
  // a question in the middle of play: ask = { title, lines, yes, no }
  choose: (ask, onYes) => {
    setPhase(PHASE.PAUSED)
    sfx(state, 'ui-open')
    menu.showChoice({ title: ask.title, lines: ask.lines, buttons: [
      { label: ask.yes, onSelect: () => { resumeGame(); onYes() } },
      { label: ask.no, onSelect: resumeGame },
    ] })
  },
}

function persistRun() {
  // (the Kalevanlinna map has a save of its own, written when no frame waits for it: keepKaleva)
  if (runMode === 'pocket') { if (pocketRun?.life) askSave(pocketRun.life); return }
  if (runMode !== 'adventure' && runMode !== 'timewarp' && runMode !== 'wilds') return
  const surface = state?.cave ? state.cave.surface : state
  const mapName = surface ? mapDataFor(surface.level)?.name : null
  // The Wilds keeps its gone things and felled trees per piece in its own
  // record (snapshotWilds); the per-map lists below are the fixed maps'.
  const wilds = runMode === 'wilds'
  // An endless world would otherwise keep every cave ever left unfinished.
  if (mapName && wilds) surface.caveInstances = capInstances(surface.caveInstances)
  if (mapName) activeSave.caves[mapName] = surface.caveInstances ?? {}
  if (mapName && !wilds) activeSave.gates[mapName] =
    Object.entries(surface.gates ?? {}).filter(([, g]) => g.open).map(([id]) => id)
  if (mapName && !wilds) recordNpcState(activeSave, mapName, surface.npcSpawnIds ?? [], surface.entities, surface.npcWrath)
  if (mapName && !wilds) activeSave.felled[mapName] = felledCells(surface.map)
  if (mapName && wilds && wildsWorld) {
    // (while one is in an endless land the record made on the way in mostly still holds, but for the day)
    if (state.cave?.land && activeSave.wilds && !outsideChanged(state)) activeSave.wilds.day = wildsWorld.day
    else activeSave.wilds = snapshotWilds(state, wildsWorld)
  }
  if (mapName && state.player) {
    activeSave.party = state.party ? partyRecord(state.party) : null
    activeSave.talents = [...(state.player.talents ?? [])]
    activeSave.body = bodyRecord(state.player)
  }
  if (runMode === 'timewarp') window.saveAPI.saveTimewarp?.(savedTimewarp)
  else if (wilds) window.saveAPI.saveWilds?.(savedWilds)
  else window.saveAPI.saveCaves?.(savedAdventure)
}

// The Kalevanlinna map written down as it is now (pocket/life-save.js). `kalevaText` is what was written last, or read,
// since the game was opened: where nothing can be kept, a private window or a full disk, which is said once a visit, it is
// gone on with from there.
let kalevaText = null, kalevaRefused = false, kalevaNews = null
function keepKaleva() {
  if (runMode !== 'pocket' || !pocketRun?.life || pocketRun.life.off) return
  kalevaText = writeLife(state, pocketRun, pocketRun.life, activeSave)
  window.saveAPI.saveKaleva(kalevaText).catch(() => {
    if (kalevaRefused) return
    kalevaRefused = true
    queueToast(state, { title: 'This game cannot be kept here.', lines: ['You can play on. It is forgotten when you close it.'] })
  })
}
// What there is of it to go on with, or a new game (`anew`: whatever there is). With `life=off` nobody lives there:
// nothing is read, and nothing kept. What was wrong with it is said once the new game stands (`kalevaNews`: beginRun).
const DAMAGED = { title: 'Your saved game was damaged.', lines: ['It has been put aside, and a new one begun.'] }
const SHUT = { title: 'Your saved game cannot be read.', lines: ['It stays as it is, and nothing of this new one is saved.', 'Quit to the title and open the map again to try once more.'] }
async function kalevaSave(anew) {
  kalevaRefused = false
  kalevaNews = null
  if (!anew && !lifeOff(location.search)) try {
    const { save, broken } = readLife(kalevaText ??= await loadKaleva())
    if (save) return save
    if (broken) {
      kalevaText = null
      await window.saveAPI.asideKaleva()
      kalevaNews = DAMAGED
    }
  } catch { kalevaNews = SHUT }
  return freshSave(randomSeed())
}
async function loadKaleva() {
  for (let tries = 1; ; tries++) {
    try { return await window.saveAPI.loadKaleva() } catch (e) {
      if (tries === 5) throw e
      for (let n = 12; n > 0; n--) await nextFrame()   // (another program may have the file open for a moment)
    }
  }
}
// Out of sight, the page may never come back: a phone's, a closed tab's, a closed window's.
document.addEventListener('visibilitychange', () => { if (document.hidden) keepKaleva() })

// Progress only persists on the open maps (Adventure/Timewarp) — a
// Dungeon Rush level, or a cave under one, saves nothing mid-run.
function persistIfSurface() {
  if (state.cave?.land) { noteUnsaved(state); return }   // (saved every few seconds there: update)
  if (mapDataFor(state.cave ? state.cave.surface.level : state.level)) persistRun()
}

// What a kind of dungeon does goes through these (systems/dungeon-mechanics.js):
// a plate or a rock hurts as a blow does, a foe it kills is nobody's kill.
const DUNGEON_LINES = {
  mimic: 'That was no chest!',
  glow: 'The crystal\'s light clings to us. We see further.',
  'tomb-dead': 'Something was still in there!',
  'glow-end': 'The crystal\'s light has left us.',
}
const cellPos = at => ({ px: at.x * TILE_SIZE + TILE_SIZE / 2, py: at.y * TILE_SIZE + TILE_SIZE / 2 })
const dungeonApi = {
  members: () => partyBodies(state),
  hurtHero: (hero, amount) => damagePlayer(state, amount, 'hit', null, hero),
  hurtFoe: (e, amount) => hurtEntity(e, amount, { source: 'watch', hitCue: 'melee-hit' }),
  sfx: (name, at) => sfx(state, name, cellPos(at)),
  say: key => throttledThink(`dungeon-${key}`, DUNGEON_LINES[key], 20),
  loot: () => rollChestLoot(state.level, Math.random, leadOf(state)),
  build: spawns => buildEntities(spawns, state.map, state.level),
  dust: at => state.shockwaves.push({ ...cellPos(at), t: 0, dur: 0.4, maxRadius: TILE_SIZE * 1.4, color: '#b8a898' }),
}

// One thought per key per `secs`, so a held key or a stood-on tile can't
// spam the bubble. Returns whether it spoke; tickMsgCooldowns runs the
// clocks down every frame.
function throttledThink(key, text, secs = 2) {
  if (state.party && state.player !== state.party.members[state.party.lead]) return false
  const cd = state.msgCooldown ??= {}
  if ((cd[key] ?? 0) > 0) return false
  think(state, text)
  cd[key] = secs
  return true
}
function tickMsgCooldowns(delta) {
  const cd = state.msgCooldown
  for (const k in cd) cd[k] = Math.max(0, cd[k] - delta)
}

const isRegistryMonster = e => !!getMonsterDef(e.type)
// (a registry monster that leaves something when it dies leaves it here, once:
// its def's chest, and whatever it was carrying: systems/drops.js)
// Whether it is dark where the hero stands (the Owl-feather Hood, the Moon
// Ring): underground and indoors always; out of doors by night, on any map
// that keeps hours (`state.night` is the Wilds' own; the older open maps'
// clock is read here).
const darkNow = () => underRoof(state) || !mapDataFor(state.level)
  || (wildsWorld ? !!state.night : !!state.weather && isNight(activeSave?.clock ?? DAY_START))

// A kill by the hero's hand, for what the played character wears
// (systems/worn.js onKill: the Blood Ring, the Trophy Harness, the Wolf's-head
// Hood). Whatever fell to the watch or to a tribe's own shot (`notHero`,
// hurtEntity) is nobody's trophy, and neither is a beast or a villager that
// was no enemy. In a party the kill is the member's who struck it last
// (`struckBy`: hurtEntity, the swing); with none named, whoever state.player
// is (the lens this runs under: a swing's, a shot's maker's).
function noteHeroKill(e) {
  if (e.notHero || (e.type === 'npc' && !e.hostile)) return
  const player = memberOf(state, e.struckBy)
  const k = onKill(player)
  if (k.healed) addFloat(state.feedback, { px: player.px, py: player.py - 10, text: `+${k.healed}`, kind: 'heal' })
  if (k.mended) addFloat(state.feedback, { px: player.px, py: player.py - 18, text: '+1', kind: 'armor' })
}

// Fire culls its own dead among the built-in kinds (systems/fire.js copies
// and drops them), so cullEntities never meets them: count the living plain
// foes before a blast or a burn and credit what is missing after (those it
// leaves for the cull are credited there: fire.js `leaves`). A registry
// monster burns through hurtEntity and dies in cullEntities like any other.
const plainFoes = () => state.entities.filter(e => e.hp > 0 && !leaves(e) && e.maxHp !== undefined && !getMonsterDef(e.type) && (e.type !== 'npc' || e.hostile)).length
function creditBurned(before) { for (let n = plainFoes(); n < before; n++) noteHeroKill({}) }

// Whether the dead leave coins: in the Wilds, and on the Kalevanlinna map with its life on it.
const purses = () => runMode === 'wilds' || !!pocketRun?.life

// What the dead drop is the driven member's (leadOf): the cull runs inside a
// swing's or a shot's lens too, where state.player is the member who struck.
function cullEntities() {
  // (a copy: the bones below go to the head of the list, and walking the list
  // itself would then meet the same dead foe again at every step, for ever)
  for (const e of [...state.entities]) {
    if (!(e.hp <= 0) || e.maxHp === undefined) continue
    if (!e.killNoted) { e.killNoted = true; noteHeroKill(e) }
    const def = getMonsterDef(e.type)
    const drops = [
      e.dropped ? null : deathDrop(e, def, depth => rollChestLoot(depth, Math.random, leadOf(state))),
      def || e.loot ? carriedDrop(e) : null,
      foodDrop(e, def),
      ...championDrops(e, { rollLoot: depth => rollChestLoot(depth, Math.random, leadOf(state)), wilds: purses() }),
    ].filter(Boolean)
    // in a crypt the dead leave their bones, and get up from them (systems/dungeon-mechanics.js)
    const bones = leaveBones(state, e, d => d.type === 'guard' || d.type === 'monster' || !!getMonsterDef(d.type))
    if (bones) state.entities.unshift(Object.assign(bones, clearOfTops(state.map, bones.x, bones.y, e)))
    // and in the Wilds, whoever carried a purse drops it (systems/coin.js purseOf)
    // (the Miser's Ring on the driven member makes it heavier: systems/worn.js)
    const coins = purses() ? Math.ceil(purseOf(e) * purseMul(leadOf(state))) : 0
    if (coins > 0) drops.push({ kind: 'floating_pickup', contents: { type: 'coins', count: coins }, x: e.x, y: e.y })
    // (what falls behind a wall or under a roof's edge lands beside it, in sight: wilds/over.js)
    for (const d of drops) if (Number.isInteger(d.x) && Number.isInteger(d.y)) Object.assign(d, clearOfTops(state.map, d.x, d.y, e))
    if (drops.length) state.entities.push(...buildEntities(drops, state.map, e.lootDepth ?? 1))
  }
  state.entities = cullDead(state.entities, isRegistryMonster)
}

// Every distinct skin/overlay used by any structure, so the renderer can draw them
// even when the active ruleset doesn't reference those tiles.
function structureTileNames(structs) {
  const names = new Set()
  for (const s of Object.values(structs)) {
    for (const c of s.cells ?? []) {
      if (c.skin) names.add(c.skin)
      if (c.overlay) names.add(c.overlay)
    }
  }
  return [...names]
}

function rulesetTileNames(rs) {
  const names = new Set()
  for (const set of Object.values(rs))
    for (const name of Object.keys(set.tiles ?? {})) names.add(name)
  return [...names]
}

// A blow landed on an npc: hurt cue + species reaction + village wrath (once).
// An animal that survives yelps; villagers keep the human cue the hit site
// already plays. `alive` is passed explicitly by the splash path, where the
// snapshot entity still carries its pre-blast hp. `source` is the hit path's
// (hurtEntity's meta): every blow but the watch's own ('watch') is the
// player's, and on one of Kalevanlinna's people inside the walls it is
// violence the city answers (wilds/city/law.js).
// Drops rolled for NPCs that died this frame. Damage sites run inside
// state.entities rebuilds, so pushing a pickup there would be lost — they
// queue here and land after the frame's final cull.
let pendingDrops = []
let pendingOut = null   // blows struck inside a building this frame: { hit: [npc], killed }
function npcStruck(e, alive = e.hp > 0, source = 'player') {
  if (e.type !== 'npc') return
  npcDirty = true
  if (alive && !NPC_SPECIES[e.species]?.walker) sfx(state, 'npc-hurt', { px: e.px, py: e.py })
  if (!alive) {
    const contents = rollNpcDrop(e)
    // (what falls under a roof's edge lands beside it, in sight: wilds/over.js)
    const at = clearOfTops(state.map, e.x, e.y, e)
    if (contents) pendingDrops.push({
      type: 'floating_item', contents, x: at.x, y: at.y,
      startPx: e.px, startPy: e.py, targetPx: at.x * TILE_SIZE + TILE_SIZE / 2, targetPy: at.y * TILE_SIZE + TILE_SIZE / 2,
      px: e.px, py: e.py, progress: 0, duration: 0.3,
    })
  }
  if (source !== 'watch' && state.cave && struckInBuilding(state)) {
    // church or castle: no one falls here; the player is put out after the frame
    pendingOut ??= { hit: [], killed: false }
    pendingOut.hit.push(e)
    if (!alive) pendingOut.killed = true
    return
  }
  const r = onNpcHit(e, state)
  if (r.wrath) { announce(state, 'The village turns on you!'); sfx(state, 'npc-wrath') }
  if (e.cityKey !== undefined && townWorld()) cityViolence(state, townWorld(), e, { killed: !alive, source })
}

// Animals die with their own small cue; villagers keep the human one.
const deathCue = e => e.type === 'npc' && !NPC_SPECIES[e.species]?.walker ? 'npc-death' : 'enemy-death'

// Splash damage (shockwave, fireball burst, lingering flames) hands back fresh
// entity copies with the dead already culled, so the hits are found by diffing
// an id-keyed snapshot taken before the blast. A killed NPC reacts too — a
// villager who dies to a stray fireball still has to rouse the village.
const npcSnapshot = () => state.entities.filter(e => e.type === 'npc').map(e => ({ e, hp: e.hp }))
function npcsStruckSince(snap) {
  if (!snap.length) return
  const live = new Map(state.entities.filter(e => e.type === 'npc').map(e => [e.id, e]))
  for (const { e, hp } of snap) {
    const now = live.get(e.id)
    if (!now) npcStruck(e, false)          // culled: the splash killed it
    else if (now.hp < hp) npcStruck(now)
  }
}

// Fireball detonation: flood-fill the blast, burst everyone standing in it
// (player included — full friendly fire), light the tiles, flash a ring.
// `fireOnly` (a tarred arrow) skips the burst and shockwave and only lays
// the burning patch. It runs as the shot's maker (projectileHooks.as), so in
// a party the burst burns its maker alone of the party, and the patch is
// stamped with their key: it burns them and nobody else (the fire-zone tick).
// A helper's burst, as its patch, passes over all but the party's foe.
function detonateFireball(px, py, blastTiles, { fireOnly = false } = {}) {
  const from = blastFrom(state.map, px, py)
  const tiles = computeBlastTiles(state.map, from.x, from.y, blastTiles)
  if (!tiles.length) return
  sfx(state, 'fire-burst', { px, py })
  const by = keyOf(state, state.player)
  // A tarred arrow only burns: the patch, no burst damage, no shockwave.
  if (fireOnly) { state.fireZones.push(makeFireZone(tiles, by)); return }
  const before = state.entities
  const npcSnap = npcSnapshot()
  const foesBefore = plainFoes()
  const burst = applyBurst(state.entities, state.player, tiles, { hurt: hurtEntity, spares: e => helperSpares(state, state.player, e), opens: isDriven(state, state.player) })
  // applyBurst hands back a fresh copy for everything it burned and culls the
  // dead, so positional indices shift the moment one entity dies. Diff by
  // identity instead, the way npcsStruckSince does: an entity from the before
  // list that is no longer in the after list by reference was burned — copied
  // if it survived, dropped if the blast killed it.
  // A registry monster is burned in place through hurtEntity (its own float
  // and cue), so it stays identical and this loop leaves it alone.
  const untouched = new Set(burst.entities)
  for (const e of before) {
    if (!isHittable(e) || e.hp <= 0 || untouched.has(e)) continue
    addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${BURST_DAMAGE}`, kind: 'dealt' })
    if (e.hp - BURST_DAMAGE <= 0) sfx(state, deathCue(e), { px: e.px, py: e.py })
  }
  state.entities = burst.entities
  creditBurned(foesBefore)
  cullEntities()   // a champion fire killed is still listed: credit and drop it now, before it can act
  npcsStruckSince(npcSnap)
  if (burst.playerBurned && !wornPower(state.player, 'ember')) damagePlayer(state, BURST_DAMAGE, 'hit')   // (the Ember Boots: fire does not burn the wearer)
  state.fireZones.push(makeFireZone(tiles, by))
  state.shockwaves.push({ px: from.x * TILE_SIZE + TILE_SIZE / 2, py: from.y * TILE_SIZE + TILE_SIZE / 2,
    t: 0, dur: 0.35, maxRadius: TILE_SIZE * 2.5, color: '#f97316', light: 'burst' })
}

// The one hit path shared by projectiles, ground zones and lightning: a
// registry creature decides for itself what a hit does (hurtCreature owns the
// cue, the thought and the absorb rule), everything else takes the damage in
// place with its float, cue and npc reaction. Mutates rather than replacing,
// because the zone and lightning tickers ignore the return value — only
// stepProjectiles uses it, and there `struck === target` is a no-op swap.
// `meta` is whatever the caller had to hand (a projectile, or lightning's
// `{ source }`); only `source` is read from it, and `hitCue` (a blow that
// sounds its own hit: null) in place of the projectile's thud, and `via`:
// how the player's own blow came ('shot' from a bow, 'spell' from a wand's
// bolt or the bramble; the blade passes 'melee' itself), handed on to the
// creature's hook, which may answer steel and spells differently.
// The player's own shot on a tribe at peace is that tribe's quarrel
// (systems/tribes.js noteBlow): any friendly projectile but a tribe's own.
// What the played character wears adds to his own shot or bolt as it adds to
// his blade (systems/worn.js dealtBonus), and whoever fell to somebody
// else's blow is marked `notHero` for the kill's reckoning (noteHeroKill).
// A party member's own blow names them on what it struck (`struckBy`, their
// key: systems/party.js keyOf), for the kill and for the shock and venom it
// leaves (the enemy loop). A shot's hit runs as its maker (projectileHooks.as).
// The sources whose blow, from the driven member, opens a fight: a swing, shot
// or spell ('player'), lightning (Call Lightning, the hammer) and fire.
// (The dragon boss takes nothing here. A blade, a shot or a bolt is judged by
// its own rule where it lands: strikeDragon and shotAtDragon in
// systems/dragonboss.js. Lightning, which strikes by tile, and fire used to
// reach it through this function whatever its scales were doing.)
const OPENING_SOURCES = new Set(['player', 'lightning', 'fire'])
function hurtEntity(e, damage, meta) {
  const source = meta?.source ?? 'player'
  if (meta?.friendly && !meta.tribe) noteBlow(state, e)
  if (e.type === 'dragon_boss') return e
  if (meta?.friendly && !meta.tribe && meta.owner === undefined && (meta.via === 'shot' || meta.via === 'spell'))
    damage += dealtBonus(state.player, e, damage)
  e.notHero = source === 'watch' || !!meta?.tribe
  const by = source === 'player' && !e.notHero ? keyOf(state, state.player) : undefined
  if (by !== undefined) e.struckBy = by
  // a blow the party dealt keeps it in a fight a while: its fainted do not wake (systems/party-faint.js)
  if (state.party && source === 'player' && !e.notHero) state.party.blowT = PARTY.blowMemory
  // the driven member's blow opens the fight (a helper's does not, nor a
  // creature's lightning: its mark names its owner)
  if (OPENING_SOURCES.has(source) && (source === 'player' || meta?.owner === undefined) && !e.notHero && isDriven(state, state.player)) openFoe(e)
  if (CREATURE_HIT[e.type] && getMonsterDef(e.type)) {
    const r = hurtCreature(state, e, damage, { source, ...(meta?.via && { via: meta.via }) })
    e.absorbedHit = !!r.absorbed
    if (r.cue) sfx(state, r.cue, { px: e.px, py: e.py })
    // a watchman's blow is not the player's: the creature's reaction line is no thought of theirs
    if (r.think && source !== 'watch') think(state, r.think)
    if (!r.absorbed) addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${damage}`, kind: 'dealt' })
    return e
  }
  addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${damage}`, kind: 'dealt' })
  e.hp -= damage
  e.inCombat = true
  e.absorbedHit = false
  // credited where it dies: a fireball's own burst (systems/fire.js) drops the
  // corpse before the frame's cull ever meets it
  if (e.hp <= 0 && e.maxHp !== undefined && !e.killNoted) { e.killNoted = true; noteHeroKill(e) }
  npcStruck(e, e.hp > 0, source)
  const cue = e.hp <= 0 ? deathCue(e) : meta?.hitCue !== undefined ? meta.hitCue : 'projectile-hit'
  if (cue) sfx(state, cue, { px: e.px, py: e.py })
  return e
}

// What a member of the party made (a shot, a fire zone, a cast's thorns or
// marks: its key on `by`) passes through whoever its maker spares, and lands
// as its maker. A helper (a member the player does not drive) spares all but
// the party's foe (systems/party-aim.js helperSpares); nothing made by the
// driven member or by nobody spares anyone (memberOf: whoever state.player is).
const sparedBy = (made, e) => helperSpares(state, memberOf(state, made.by), e)
const asMaker = (made, fn) => withMaker(state, made.by, fn)

// Everything the projectile stepper needs from game.js, and nothing more.
const projectileHooks = {
  isHittable,
  hurt: hurtEntity,
  detonate: (px, py, blastTiles, opts) => detonateFireball(px, py, blastTiles, opts),
  // the bodies a hostile shot can meet: the party's, but only the driven
  // member for one a story creature or the city's man let fly (marked in the
  // enemy loop: systems/party-aim.js markLeadOnlyShots), as with their blows
  heroes: p => p.leadOnly ? [leadOf(state)] : partyBodies(state),
  // 'reflect': the hero's Mirror Shield stopped it, and the stepper turns it round
  damagePlayer: (damage, from, hero = state.player) => {
    hero.lastBlock = null
    const landed = damagePlayer(state, damage, 'hit', from, hero)
    return !landed && hero.lastBlock?.mirror ? 'reflect' : landed
  },
  // the member of the party whose Mirror Shield turned it: the shot is theirs now
  reflected: (p, hero) => { const by = keyOf(state, hero); if (by !== undefined) p.by = by },
  landed: shotLanded,
  // A friendly shot's hit and every burst run as the member who made it
  // (`p.by`; none: whoever state.player is), so their gear's bonus, their
  // siphon, their burns and their kills are theirs (systems/party.js withMaker)
  as: asMaker,
  // and a helper's shot flies through all but the party's foe, its chain and its bank seek only them
  spares: sparedBy,
  // A shot or bolt on the dragon boss (run as its maker) meets its scales as a
  // blade does: a glance on guard, in an opening what the part gives (at least
  // 1; the bow's, the wand's and the draw's own damage are not counted, as a
  // blade's are not). Fire and lightning still do nothing to it (hurtEntity).
  dragonShot: (e, p, pad) => {
    const by = keyOf(state, state.player)
    const judged = shotAtDragon(e, p.px, p.py, pad, by)
    if (!judged) return null
    const mark = { ...(by !== undefined && { struckBy: by }), ...(isDriven(state, state.player) && { opened: true }) }
    return landOnDragon(state, e, judged, { dmg: Math.max(1, Math.round(judged.mult)), mark, blade: false, cue: 'projectile-hit' })
  },
  // A corpse sits at 0 hp until it is culled, and would otherwise soak a
  // second projectile arriving the same frame. The frame's own cull, so
  // what a shot kills leaves what a blade's kill leaves (its drop, its purse)
  // and counts for the hero the same (noteHeroKill).
  cull: () => { cullEntities(); return state.entities },
}

// What the hero's own step, fight and swing (systems/hero-step.js, systems/hero-swing.js) ask of game.js.
const heroHooks = {
  useOffhand,
  darkNow,
  strides: () => superSpeed ? SPEED_CHEAT_STRIDES : 1,
  // the fight's
  throttledThink,
  showCast,
  // the swing's, and the shot's (it is reassigned, so it is read at each call; on the
  // Kalevanlinna map it is what stands in for it)
  wildsWorld: () => townWorld(),
  sampoHooks,
  npcStruck,
  deathCue,
  cullEntities,
  npcSnapshot,
  npcsStruckSince,
  hurtEntity,
  persistIfSurface,
}

// The hero's own shot or bolt has landed on `struck` (once for each thing it
// strikes): the rings' fire and frost, the Siphon Wand's breath, the Wand of
// Trading Places.
function shotLanded(p, struck) {
  if (p.tribe || p.owner !== undefined) return
  // a hit the creature's own hook absorbed (the standing elk, a gong) took nothing and gives nothing
  if (struck.absorbedHit) return
  const { player } = state
  onDealt(player, struck, p.via)
  if (p.siphon) {
    player.stamina = Math.min(player.maxStamina ?? 100, (player.stamina ?? 0) + p.siphon.stamina)
    const foe = struck.type !== 'npc' || struck.hostile   // (a wandering beast's death mends nothing)
    if (p.siphon.heal && foe && struck.hp <= 0 && player.hp < player.maxHp) {
      player.hp = Math.min(player.maxHp, player.hp + p.siphon.heal)
      addFloat(state.feedback, { px: player.px, py: player.py - 10, text: `+${p.siphon.heal}`, kind: 'heal' })
    }
  }
  if (p.swap && struck.hp > 0) tradePlaces(struck, p.swap)
}

// Hero and target change places (the Wand of Trading Places). Not with a
// boss or a rooted thing, and not onto ground the hero cannot stand on.
function tradePlaces(e, { stun = 0, invuln = 0 } = {}) {
  const { player, map } = state
  if (e.isBoss || e.type === 'dragon_boss' || e.type === 'dragon' || e.type === 'cyclops' || e.rootTimer > 0) return
  // nor with a creature that keeps to its own place or its own hook (an antlion in its pit, a gong)
  if (isStoryCreature(e) || e.peaceful || (e.aiHalf ?? 4) > 8) return
  const cell = map[e.y]?.[e.x]
  if (!cell || !isWalkable(cell.tile, cell)) return
  // Each lands on the middle of the other's tile, never on the other's exact
  // spot: an enemy stands nearer a wall than the hero's wider body can, and a
  // hero set down there could not walk out again.
  const mid = t => t * TILE_SIZE + TILE_SIZE / 2
  const from = { px: player.px, py: player.py }, at = { x: player.x, y: player.y }, to = { x: e.x, y: e.y }
  player.x = to.x; player.y = to.y; player.px = mid(to.x); player.py = mid(to.y)
  e.x = at.x; e.y = at.y; e.px = mid(at.x); e.py = mid(at.y)
  e.knockback = null
  if (e.ai) { e.ai.path = undefined; e.ai.pathTarget = null }
  if (stun && !e.isBoss) e.stunTimer = Math.max(e.stunTimer ?? 0, stun)
  if (invuln) player.invulnTimer = Math.max(player.invulnTimer ?? 0, invuln)
  state.blinkTrail = { from, to: { px: player.px, py: player.py }, t: 0 }
  sfx(state, 'stance-switch', { px: player.px, py: player.py })
}

const BACKWARDS = { north: 'south', south: 'north', east: 'west', west: 'east' }
// The cone ring's colour per spell — the gust's pale cyan, rime's frost blue.
const CONE_COLOR = { rime: '#bfdbfe', undertow: '#38bdf8', slumber: '#818cf8' }
const GUST_RING = 44   // px: the ring radius a tap-tier cone draws

// Show a successful cast: spawn what it made, ring what it swept, trail what
// it moved. tryCast has already paid for it — this is feedback only.
function showCast(cast) {
  const player = state.player
  sfx(state, 'magic-cast', { px: player.px, py: player.py })
  // the townsfolk flinch at a spell cast near them: the driven member's, never a helper's
  if (isDriven(state, player)) noteCitySwing(state, townWorld())
  // (via: what struck, for a creature's hit hook: see hurtEntity)
  if (cast.projectiles) state.projectiles.push(...cast.projectiles.map(p => ({ ...p, via: 'spell' })))
  if (cast.caught !== undefined) {
    // A cone tier states its reach either as a multiplier of the gust's
    // (gust) or in pixels (rime) — normalise so one ring serves both.
    const t = cast.spell.tiers[cast.tier] ?? {}
    const mul = t.mul ?? (t.reach ?? GUST.reach) / GUST.reach
    const fa = FACING_ANGLE[player.facing] ?? 0
    state.shockwaves.push({
      px: player.px + Math.cos(fa) * GUST_RING * mul, py: player.py + Math.sin(fa) * GUST_RING * mul,
      t: 0, dur: 0.3, maxRadius: GUST_RING * mul, color: CONE_COLOR[cast.spell.id] ?? '#a5f3fc',
    })
  }
  if (cast.from) {
    state.blinkTrail = { from: cast.from, to: cast.to, t: 0 }
    // Blink's over tier leaves a parting gust at the origin, blowing back the
    // way the player came. castCone reads the caster's own position and
    // facing, so stand them back there for the one call and put them back.
    if (cast.gustBack) {
      const { px, py, facing } = player
      player.px = cast.from.px; player.py = cast.from.py
      player.facing = BACKWARDS[facing] ?? facing
      castCone(state, GUST_TIERS.tap)
      const fa = FACING_ANGLE[player.facing] ?? 0
      state.shockwaves.push({
        px: player.px + Math.cos(fa) * GUST_RING, py: player.py + Math.sin(fa) * GUST_RING,
        t: 0, dur: 0.3, maxRadius: GUST_RING, color: '#a5f3fc',
      })
      player.px = px; player.py = py; player.facing = facing
    }
  }
}

// Walk-onto item grant: ammo straight into the quiver, otherwise hand if
// free, else sack. Returns false when the sack is full so the caller can
// leave the item in the world.
function grantContents(contents) {
  // A purse (systems/coin.js): straight into the hero's own, never a bag slot.
  if (contents?.type === 'coins') {
    const n = Math.max(0, Math.floor(contents.count ?? 0))
    if (n > 0) {
      addCoins(state.player, n)
      addFloat(state.feedback, { px: state.player.px, py: state.player.py - 10, text: `+${n}`, kind: 'coin' })
      sfx(state, 'coin')
    }
    return true
  }
  const item = itemFromContents(contents)
  if (!item) return true
  // A coat or robe the party does not yet have brings its member in (party-join.js).
  if (item.kind === 'garb' && joinByGarb(state, item.payload)) { sfx(state, 'pickup'); updateHUD(state); return true }
  const r = autoEquipOnPickup(state.player, item)
  if (!r.ok) {
    throttledThink('pack', 'My pack is full.')
    return false
  }
  // An ammo bundle (or the quiver top-up a bow pickup brings) never reaches a
  // sack slot, so the count is all the feedback there is — float it.
  if (r.ammo > 0) addFloat(state.feedback, { px: state.player.px, py: state.player.py - 10, text: `+${r.ammo}`, kind: 'heal' })
  if (r.garb) garbToast(state, item.payload)
  sfx(state, 'pickup')
  return true
}

// `player` is who the loot roll is for: rollChestLoot suppresses categories
// this body has no talent for (systems/loot.js). Every caller but the initial
// build is placing entities around the player already in `state`, so that is
// the default; startNewRun passes its freshly-assembled body explicitly, since
// `state` there is still the previous run's (or nothing at all).
function buildEntities(spawns, map, depth, player = state?.player ?? null) {
  const build = s => {
    const cx = s.x * TILE_SIZE + TILE_SIZE / 2
    const cy = s.y * TILE_SIZE + TILE_SIZE / 2
    // Arena testing hook: spawn an enemy pre-damaged (e.g. to observe low-HP
    // fleeing) via an `hp` override, clamped to [1, maxHp].
    const aiInit = () => ({ damageCooldown: 0 })
    const hpOverride = e =>
      Number.isFinite(s.hp) ? { ...e, hp: Math.max(1, Math.min(e.maxHp, Math.round(s.hp))) } : e
    switch (s.kind) {
      case 'guard':   return [hpOverride({ ...makeGuard(s.x, s.y),  px: cx, py: cy, facing: 'east', ...aiInit() })]
      case 'monster': {
        const m = hpOverride({ ...makeMonster(s.x, s.y, s.variant), px: cx, py: cy, facing: 'east', ...aiInit() })
        if (s.variant === 'medium') m.shootCooldown = Math.random() * SPIDER_SHOOT_COOLDOWN
        if (s.loot) m.loot = s.loot   // (a mimic carries what its chest held: systems/drops.js carriedDrop)
        return [m]
      }
      case 'dragon':  return [hpOverride({ ...makeDragon(s.x, s.y, s.roomId), px: cx, py: cy, facing: 'east',
  breathState: 'idle', breathTimer: DRAGON_BREATH_COOLDOWN, breathAngle: 0,
  breathProgress: 0, breathParticles: [], breathDamageAcc: 0, ...aiInit(), ...(s.isBoss && { isBoss: true }) })]
      case 'trap':    return [makeTrap(s.x, s.y)]
      case 'puzzle':  return [makePuzzle(s.x, s.y)]
      case 'weapon':
        return [makeChest(s.x, s.y, { type: 'weapon', ...weaponContents(s.weaponType ?? 'dagger') })]
      case 'ranged':  return [makeChest(s.x, s.y, makeRangedContents(s.weaponType))]
      case 'potion': return [makeChest(s.x, s.y, { type: 'potion', amount: 4 })]
      case 'door':    return [makeDoor(s.x, s.y)]
      case 'exit_door': return [makeExitDoor(s.x, s.y)]
      case 'chest':   return [{ ...makeChest(s.x, s.y, s.contents ?? rollChestLoot(depth, Math.random, player)), ...(s.mimic && { mimic: true }) }]
      // what a kind of dungeon holds (systems/dungeon-features.js lays it out, systems/dungeon-mechanics.js runs it)
      case 'spikes':   return [{ type: 'spikes', x: s.x, y: s.y, off: s.off ?? 0, frame: 0 }]
      case 'tomb':     return [{ type: 'tomb', x: s.x, y: s.y, holds: s.holds === 'dead' ? 'dead' : 'loot', opened: false }]
      case 'rockfall': return [{ type: 'rockfall', x: s.x, y: s.y, state: 'idle', t: 0 }]
      case 'crystal':  return [{ type: 'crystal', x: s.x, y: s.y, broken: false }]
      case 'cyclops': return [hpOverride({ ...makeCyclops(s.x, s.y), px: cx, py: cy, ...(s.isBoss && { isBoss: true }) })]
      case 'wizard':  return [hpOverride({ ...makeWizard(s.x, s.y),  px: cx, py: cy, ...(s.isBoss && { isBoss: true }) })]
      case 'crab':    return [hpOverride({ ...makeCrab(s.x, s.y),    px: cx, py: cy, ...(s.isBoss && { isBoss: true }) })]
      case 'dragon_boss': return [hpOverride({ ...makeDragonBoss(s.x, s.y), px: cx, py: cy, ...(s.isBoss && { isBoss: true }) })]
      case 'dragon_boss_pixel': return [hpOverride({ ...makeDragonBoss(s.x, s.y, { skin: PIXEL_SKIN }), px: cx, py: cy, ...(s.isBoss && { isBoss: true }) })]
      case 'prop':           return [{ type: 'prop', propType: s.propType, x: s.x, y: s.y }]
      // Inert until the transitions spec makes it functional. buildEntities
      // drops unknown kinds silently, so this case is what keeps the marker
      // from vanishing without a warning.
      case 'dungeon_entrance': return [{ type: 'prop', propType: 'prop_grave', x: s.x, y: s.y, isDungeonEntrance: true }]
      case 'fountain_wall':  return [{ type: 'prop', propType: s.propType, x: s.x, y: s.y,
        isFountainWall: true, flowing: false, fountainTime: 0, pairX: s.pairX, pairY: s.pairY, gateId: s.gateId }]
      case 'fountain_basin': return [{ type: 'prop', propType: s.propType, x: s.x, y: s.y,
        isFountainBasin: true, flowing: false, fountainTime: 0, pairX: s.pairX, pairY: s.pairY, gateId: s.gateId }]
      case 'talent_trigger': return [{ type: 'talent_trigger', x: s.x, y: s.y, garb: s.garb, rite: s.rite }]
      case 'wild_mushroom':  return [{ type: 'wild_mushroom', x: s.x, y: s.y, hueT: (s.x * 7 + s.y * 13) % 10 }]
      // Something lying on a floor (a house's potions, a tale's things in a
      // story house) — lands already-arrived (progress: 1) rather than arcing in.
      case 'floating_pickup': return [{ type: 'floating_item', contents: s.contents, x: s.x, y: s.y,
        startPx: cx, startPy: cy, targetPx: cx, targetPy: cy, px: cx, py: cy, progress: 1, duration: 0.3 }]
      // A tribe's ware (systems/trade.js): a thing lying still with its price
      // on it. `loot` instead of contents is one chest's roll, made here. A
      // ware with nothing to sell, or no price, is not laid out at all.
      case 'ware': {
        const contents = s.contents ?? (s.loot ? rollChestLoot(depth, Math.random, player) : null)
        if (!contents || !(s.price?.count > 0)) return []
        return [{ type: 'floating_item', contents, price: { item: s.price.item, count: s.price.count }, tribe: s.tribe, x: s.x, y: s.y,
          startPx: cx, startPy: cy, targetPx: cx, targetPy: cy, px: cx, py: cy, progress: 1, duration: 0.3 }]
      }
      case 'echo':    return [{ type: 'echo', id: 'echo', x: s.x, y: s.y, px: cx, py: cy, fadeA: 0, t: 0, trail: [], said: null }]
      // Tapio's peace (a tale's reward): wolves are built calm; striking one still makes it fight
      case 'npc': {
        const n = makeNpc(s.species === 'wolf' && hasTalent(player, 'tapio_peace') ? { ...s, hostile: false } : s)
        if (n && s.lines) n.lines = s.lines   // someone at home says what that household says
        if (n && s.look) n.look = s.look      // one of Kalevanlinna's people at home, as they look outside
        if (n && s.hears) n.hears = s.hears   // a traveller on the road names a town (wilds/world.js hear)
        if (n && s.coachman) n.coachman = true   // the coachman by a village's cart, who says why he will not drive (wilds/coach.js)
        if (n && s.vendor) { n.vendor = s.vendor; if (s.vendorName) n.vendorName = s.vendorName }   // someone who trades for coin (systems/coin.js)
        if (n && s.safe) n.safe = true   // one whom nothing harms (systems/factions.js)
        return n ? [n] : []
      }
      // a Wilds camp's fire (wilds/sites.js): it never burns down, and cooks like any other
      case 'campfire': return [makeCampfire(s.x, s.y, { eternal: true })]
      default: {
        const gen = makeMonsterFromDef(s.kind, s.x, s.y, { isBoss: !!s.isBoss })
        if (!gen) return []
        // (lootDepth: what a monster that leaves loot rolls it at, systems/drops.js)
        const e = hpOverride({ ...gen, px: cx, py: cy, lootDepth: depth, ...aiInit() })
        // A tribe's member (systems/tribes.js): where it belongs (`home`, in
        // tiles, its camp's or seat's middle; the Wilds' re-centre shifts it
        // with every other position) and how wide its ring is (the walrus's
        // court), each its own copy; and at peace from its first frame when
        // its tribe is friendly and holds no grudge.
        if (Number.isFinite(s.home?.x) && Number.isFinite(s.home?.y)) e.home = { x: s.home.x, y: s.home.y }
        if (Number.isFinite(s.ring)) e.ring = s.ring
        if (atPeace(state, e)) e.peaceful = true
        return [e]
      }
    }
  }
  // A champion spawn marks whatever it built (systems/champion.js), once, here.
  return spawns.flatMap(s => {
    const built = build(s)
    return s.champion ? built.map(e => crown(e, s, depth)) : built
  })
}

// Ids of the npcs a build actually placed (the sampler drops any it could
// not home, and those must not be tombstoned as dead).
const npcSpawns = spawns => spawns.filter(s => s.kind === 'npc').map(s => s.id)

// Groundhog Day: every NPC on the current surface returns, alive and calm.
// A resolved leap map's missing person is not part of the declared roster
// (their spawn id must never be tombstoned by recordNpcState), so they are
// re-added separately and left out of npcSpawnIds.
function respawnNpcs() {
  const data = OPEN_MAPS[state.level]
  if (!data) return
  const spawns = npcSpawnsForMap(data)
  state.entities = state.entities.filter(e => e.type !== 'npc')
  state.entities.push(...buildEntities(spawns, state.map, state.level))
  if (episodeFor(data) && isResolved(activeSave, data)) {
    state.entities.push(...buildEntities([missingSpawn(data)], state.map, state.level))
  }
  state.npcSpawnIds = npcSpawns(spawns)
  state.npcWrath = false
}

// Leap maps: install the persona while the episode is open, or bring the
// missing person home if it is already resolved.
function arriveOnMap() {
  const mapData = mapDataFor(state.level)
  const ep = episodeFor(mapData)
  state.episode = ep
  state.villagerLines = null
  state.episodeResolved = false
  state.epCtx = null
  state.quest = questFor(mapData)
  state.qCtx = null

  // Adventure quests: the same story engine as the episodes, on the maps that
  // have no episode. A map never has both (questFor skips leap maps).
  if (state.quest) {
    state.qCtx = makeQuestCtx({
      getState: () => state, save: activeSave, mapData,
      persist: persistRun, refreshInventory: afterInventoryChange,
      spawn: spawns => state.entities.push(...buildEntities(spawns, state.map, state.level)),
      // The villagers are the quest log: every flag write restages their lines.
      onFlag: () => { state.villagerLines = questLines(state.quest, state.qCtx.flags) },
    })
    state.villagerLines = questLines(state.quest, questFlags(activeSave, mapData.name))
    QUEST_MODULES[mapData.name]?.onArrive?.(state.qCtx)
  }

  if (!ep) return
  state.epCtx = makeEpCtx({
    getState: () => state, save: activeSave, mapData,
    persist: persistRun, resolve: resolveEpisode, refreshInventory: afterInventoryChange,
    spawn: spawns => state.entities.push(...buildEntities(spawns, state.map, state.level)),
  })
  state.entities.push(...buildEntities(echoSpawns(mapData, { x: state.player.x, y: state.player.y }), state.map, state.level))
  if (isResolved(activeSave, mapData)) {
    state.episodeResolved = true
    state.entities.push(...buildEntities([missingSpawn(mapData)], state.map, state.level))
    state.villagerLines = ep.resolvedLines ?? null
  } else {
    state.villagerLines = ep.villagerLines
  }
  EPISODE_MODULES[mapData.name]?.onArrive?.(state.epCtx)
}

// Fires the moment an episode's rule is first satisfied: the missing person
// walks back into the village and the runestone hums. Idempotent per visit
// via `state.episodeResolved` — episode modules (Task 5) call this through ctx
// right after setting the flag that might complete the rule.
function resolveEpisode() {
  const mapData = OPEN_MAPS[state.level]
  if (!state.episode || state.episodeResolved || !isResolved(activeSave, mapData)) return
  state.episodeResolved = true
  state.villagerLines = state.episode.resolvedLines ?? null
  state.entities.push(...buildEntities([missingSpawn(mapData)], state.map, state.level))
  sfx(state, 'leap', { px: state.player.px, py: state.player.py })
  announce(state, `${state.episode.persona} walks back into the village. The runestone hums.`)
  if (runMode === 'timewarp') savedTimewarp.episodes[mapData.name].resolved = true
  persistRun()
}

function startNewRun(depth = 1, arenaCfg = null) {
  let theme = DEPTH_THEMES.find(t => t.depths.includes(depth)) ?? DEPTH_THEMES[0]
  const cfg = LEVEL_CONFIG.find(c => c.depth === depth) ?? LEVEL_CONFIG[0]
  // The Wilds builds its own map once `state` exists (enterWilds below).
  const wilds = depth === WILDS_DEPTH
  const pocket = isPocketDepth(depth)   // builds its own maps too (enterPocket)
  const openMap = mapDataFor(depth)
  const npcRecord = openMap && !wilds && !pocket ? npcRecordFor(activeSave, openMap.name) : null
  const felledRecord = openMap && !wilds && !pocket ? activeSave.felled[openMap.name] ?? [] : null
  const { map, entitySpawns, playerSpawn, caveEntrances, houseDoors, gates, mapExit, signs } = wilds || pocket
    ? { map: [], entitySpawns: [], playerSpawn: { x: 0, y: 0 } }
    : generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures, arena: arenaCfg,
      npcs: npcRecord, felled: felledRecord })
  // Dungeon Rush: one monster on the floor, from the third, is a champion.
  if (runMode === 'rush' && !arenaCfg) crownOne(entitySpawns, depth)
  // Timewarp is fully mode-independent of the rush meta: no unlocked
  // bonuses, no meta starting items — episodes run on their fixed kit only.
  const player = makePlayer(playerSpawn.x, playerSpawn.y, runMode === 'timewarp' ? [] : meta.unlockedBonuses)
  player.px = playerSpawn.x * TILE_SIZE + TILE_SIZE / 2
  player.py = playerSpawn.y * TILE_SIZE + TILE_SIZE / 2
  Object.assign(player, HERO_START)
  if (runMode !== 'timewarp') player.inventory.push(...getStartingItems(meta))
  // The test arena with no config of its own (always, on the web: the
  // desktop's arena-config.json is a dev file) starts as Dungeon Rush does:
  // its kit on all three, and the party with it (below)
  const rushStart = runMode === 'rush' || (depth === 0 && !arenaCfg) || pocket
  if (rushStart) {
    player.talents = [...RUSH_START_TALENTS]
    for (const ot of RUSH_START_GARB) { const { type, ...payload } = makeGarbContents(ot); wearGarb(player, payload) }
    applyLoadout(player, { worn: RUSH_START_WORN })
  }
  if (openMap && (!pocket || activeSave.body)) {
    player.talents = [...activeSave.talents]
    if (activeSave.body) {
      // Hand payloads are re-derived from their tables rather than copied.
      // For melee: saves written before lumber landed carry no `chop`, and a
      // hatchet or axe out of one of those must still fell trees. For ranged
      // and wands the same now holds — since ammo moved off the weapon into
      // the shared pool, a bow's payload is pure table data with no run state
      // left on it, so re-deriving repairs a stale one instead of preserving
      // it. (normalizeBody has already done this once on load; doing it here
      // too keeps the seam honest for any body that reaches us another way.)
      player.weapon = activeSave.body.weapon ? weaponContents(activeSave.body.weapon.weaponType) : null
      player.ranged = activeSave.body.ranged ? handPayload(makeRangedContents(activeSave.body.ranged.weaponType)) : null
      player.wand = activeSave.body.wand ? handPayload(makeWandContents(activeSave.body.wand.weaponType)) : null
      player.ammo = { ...emptyAmmo(), ...(activeSave.body.ammo ?? {}) }
      // Gear was normalised (garb rebuilt from the table) by normalizeBody on load.
      player.gear = structuredClone(activeSave.body.gear ?? defaultGear())
      player.belt = activeSave.body.belt ? { ...activeSave.body.belt } : null
      if (Number.isFinite(activeSave.body.coins)) player.coins = Math.max(0, Math.floor(activeSave.body.coins))
      player.inventory = activeSave.body.inventory.map(i => {
        if (!i.payload) return { ...i }
        if (i.kind === 'weapon') return { ...i, payload: weaponContents(i.payload.weaponType) }
        if (i.kind === 'ranged') return { ...i, payload: handPayload(makeRangedContents(i.payload.weaponType)) }
        if (i.kind === 'wand') return { ...i, payload: handPayload(makeWandContents(i.payload.weaponType)) }
        // Shields are table data like the hands: rebuilt so a stale blockCost
        // is retuned, and an unknown type dropped rather than minted as a
        // buckler by makeShieldContents' fallback.
        if (i.kind === 'shield')
          return SHIELD_TYPES[i.payload.weaponType] ? { ...i, payload: handPayload(makeShieldContents(i.payload.weaponType)) } : null
        return { ...i, payload: { ...i.payload } }
      }).filter(Boolean)
    }
  }
  if (depth === 0 && arenaCfg?.player) applyLoadout(player, arenaCfg.player)
  // First entry into an episode: the fixed kit, not the adventure body.
  // A mid-episode resume has a body in the mini-save and restored it above.
  if (runMode === 'timewarp' && !activeSave.body) applyLoadout(player, episodeFor(OPEN_MAPS[depth])?.kit)
  // What the body, the Rush garb and the kits hold teaches its talent before
  // the first frame, quietly: a run opens on no pausing toast (the tabard on
  // a Rush start knows Heavy steel from the first step).
  learnQuietly(player)
  // What the talents the body now has change on it (the walrus's two more
  // hearts): hp is never saved, so a loaded hero is made whole here.
  applyTalents(player)
  if (!wilds && !pocket) decorateMap(map, rulesets[theme.ruleset])
  // (a dungeon's walls and floors in the look's kit: dungeon/dress.js)
  if (!wilds && !openMap) theme = dressLevel(map, depth, theme, entitySpawns)
  state = {
    level: depth,
    mode: runMode,
    map,
    player,
    theme,
    entities: buildEntities(entitySpawns, map, depth, player),
    projectiles: [],
    fireZones: [],
    // Ground zones (bramble), lightning marks, the strikes they became and
    // the white flash of the last one — per-map like every other effect list.
    zones: [],
    lightning: [],
    strikes: [],
    flash: 0,
    blinkTrail: null,
    shockwaves: [],
    arcs: [],
    feedback: makeFeedback(),
    hitEffects: [],
    shake: 0,
    run: { deepestLevel: depth, won: false },
    gameOver: false,
    hasKey: false,
    dropSpawned: false,
    lastBossTile: null,
    caveEntrances: caveEntrances ?? [],
    houseDoors: houseDoors ?? [],
    caveInstances: openMap ? { ...activeSave.caves[openMap.name] } : {},
    gates: gates ?? {},
    mapExit: mapExit ?? null,
    entranceHold: false,
    signs: signs ?? [],
    npcWrath: !!npcRecord?.hostile,
    // Weather (day clock + pier fog) for maps with a config entry; null
    // elsewhere. Cave/interior states spread this along — look is nulled
    // underground and the clock only moves on surface frames.
    weather: weatherForDepth(depth),
    // Creature kills are per-visit: an episode's own flags carry the story
    // forward, this only reports what died on this map since arriving.
    creatureKills: {},
    // The grudges of wronged tribes (systems/tribes.js), seconds left by
    // tribe: one object for the run, shared by every state made from this
    // one (a cave's, a house's, a respawn's), never saved.
    tribeWrath: {},
    // The ids actually built, plus the ones already tombstoned — a dead npc
    // must stay recorded as dead on the next persist rather than be forgotten.
    npcSpawnIds: npcRecord ? [...npcSpawns(entitySpawns), ...npcRecord.dead] : [],
  }
  // A load brings back whoever had joined, standing beside the Warrior (a
  // load starts on him). Health, stamina, who is driven and the followers'
  // places are not saved. Made at once, so that nothing below (a fresh
  // world, the arrival hooks) saves the run without it; set down further on,
  // once the hero stands where he wakes.
  if (openMap && runMode !== 'timewarp' && activeSave.party) {
    state.party = makeParty(state.player)
    for (const k of activeSave.party.joined) joinMember(state, k)
  }
  // An old save whose coat or robe brought members in on this load (v10,
  // systems/adventure.js) says who, once: the next persistRun writes it away.
  if (state.party && activeSave.joinedNews?.length) {
    queueToast(state, joinNewsToast(activeSave.joinedNews))
    delete activeSave.joinedNews
  }
  // The Wilds: load (or begin) the world and build the window around where
  // the player was — or the last village, or home on a fresh world.
  wildsWorld = null
  if (wilds) {
    const fresh = !activeSave.wilds
    wildsWorld = makeWorld(activeSave.wilds, { seed: randomSeed() })
    wildsWorld.source = pieceSource()   // land ahead of the hero is made on another thread
    readyCity(wildsWorld.seed)   // the city's one-time build is paid here, not mid-walk
    enterWilds(state, wildsWorld, wildsWorld.pos ?? wildsWorld.lastVillage, wildsHooks)
    arriveTales(state, wildsWorld, taleHooks, { fresh: true })
    arriveCity(state, wildsWorld, cityHooks, { fresh: true })
    clearCrime(state)   // a load starts calm with Kalevanlinna's watch (never saved)
    if (fresh) persistRun()
  }
  // (the Kalevanlinna map comes built from beginRun, made while its pictures loaded)
  pocketRun = !pocket ? null : depth === KALEVA_DEPTH ? kalevaBuilt : makePocket({ variant: depth === MIRAGE_DEPTH ? 'mirage' : null })
  kalevaBuilt = null
  if (pocket) enterPocket(state, pocketRun)   // its outside up, the hero at its spawn
  // (and who lives on the Kalevanlinna map)
  if (depth === KALEVA_DEPTH) pocketRun.life = lifeOff(location.search) ? null
    : makeLife(state, pocketRun, { record: activeSave.life, build: (spawns, map) => buildEntities(spawns, map, depth) })
  if (pocketRun?.regions && !wildsFog) exploreMaps(pocketRun)   // (the Kalevanlinna map, on a phone)
  if (runMode === 'adventure' && OPEN_MAPS[depth]) recordVisit(activeSave.progress, OPEN_MAPS[depth].name)
  // Dungeon Rush starts with all three (the coat and the robe are already on
  // the shared gear), and so does the bare test arena; an arena's config may
  // name a party of its own
  if (rushStart) startingParty(state, ['ranged', 'magic'])
  if (depth === 0 && Array.isArray(arenaCfg?.party)) startingParty(state, arenaCfg.party, { kit: false })
  // the party made above, set down on the map the hero stands on (in the
  // Wilds enterWilds has just put him there; nothing below moves him)
  if (state.party) seatFollowers(state)
  // (the Kalevanlinna map gone on with: they stand where they stood)
  if (pocketRun?.life) goOn(state, pocketRun, pocketRun.life)
  // (and the people of its city)
  if (depth === KALEVA_DEPTH) pocketRun.town = pocketRun.life && !townOff(location.search) ? makeTown(pocketRun, activeSave.life) : null
  if (pocketRun?.town) {
    arriveTown(state, pocketRun, cityHooks)
    holdUnderfoot(state)   // (gone on with on a doorstep: not in by it before a step)
  }
  // (the signs he can read and the doors he can enter: that map's outside has some, none in a deep)
  if (pocket) landThings(state, pocketRun)
  if (openMap) arriveOnMap()
  // Gates opened on an earlier visit stay open: swap in the open art and
  // set their fountains flowing before the first frame.
  for (const id of activeSave.gates[openMap?.name] ?? []) {
    openGate(state, id)
    for (const e of state.entities) {
      if (e.gateId !== id || !(e.isFountainWall || e.isFountainBasin)) continue
      e.flowing = true
      e.propType = e.isFountainWall ? 'prop_gargoyle_flow' : 'prop_fountain_full'
    }
  }
  announce(state, wilds ? 'The wilds lie open in every direction…'
    : depth >= OVERWORLD_DEPTH ? 'You step out into the open…' : 'You enter the dungeon…')
}

function setPhase(to) {
  ebbPressed = false
  if (canTransition(phase, to)) phase = to
}

function goTitle() {
  // The bench has no title: its never-die hero, lit map and overlay must
  // not carry into a real Adventure or Rush, so Quit to Title starts the
  // bench over (unsaved panel values survive the reload).
  if (bench) { location.reload(); return }
  if (mapOpen) { mapOpen = false; hideMap(); hideBark() }
  updateMinimap(null, null, false)
  updateBark(null, null, null, false)
  phase = PHASE.TITLE
  menu.showTitle(meta, {
    // Adventure is the Kalevanlinna map, a world with an end (renderer/pocket/).
    // The Wilds, the old Adventure chain and Timewarp have no title entry any
    // more; the cheats `wilds` and level<N> (onCheat) still reach them.
    onAdventure: () => beginRun(KALEVA_DEPTH, 'pocket'),
    onRush: () => beginRun(1, 'rush'),
    onPvpArena: () => (window.saveAPI?.isWeb ? goOnline() : goPvpPicker()),
    onSettings: openSettings,
    onOpenEditor: () => window.saveAPI.openEditor(),
    onQuit: () => window.saveAPI.quitApp(),
    onCheat: (depth) => beginRun(depth),
    onPvp: goPvpPicker,
    onNet: goNet,
  })
}

function goEpisodeSelect() {
  phase = PHASE.TITLE
  menu.showEpisodeSelect(episodeEntries(savedTimewarp), {
    onPick: depth => beginRun(depth, 'timewarp'),
    onBack: goTitle,
  })
}

function goPvpPicker() {
  phase = PHASE.TITLE
  menu.showClassPicker({ onPick: startPvp, onBack: goTitle })
}

// arenaIndex: this match's place in PVP_ARENA_ORDER; "Next match" plays the
// one after it (4b spec §1).
function startPvp(cls, arenaIndex = 0) {
  const match = makeLocalMatch({ cls, sfx: makeSfx(loadMutedPref()), arenaIndex })
  const { theme } = match.arena
  decorateMap(match.map, rulesets[theme.ruleset])
  skinFloors(match.map, theme.floorSkins)
  pvp = { match, theme, cls, arenaIndex: match.arenaIndex, picking: false }
  state = null
  setPhase(PHASE.PLAYING)
  menu.hide()
  keys[' '] = false
  document.body?.classList.add('net-match')
}

function stopPvp() {
  pvp = null
  hidePvpHud()
  document.body?.classList.remove('net-match')
  goTitle()
}

function pvpFrame(delta) {
  const { match } = pvp
  for (const ev of stepMatch(match, localInputs(match, keys, sprintDetector.sprinting()), delta)) {
    if (ev.type === 'kill' && ev.victim === LOCAL_ID) {
      pvp.picking = true
      keys[' '] = false
      pvp.backLine = respawnLine(match.heroes.find(h => h.id === LOCAL_ID)?.respawnT)
      menu.showClassPicker({ title: 'Down!', subtitle: pvp.backLine, lines: ['Class for your next life'],
        onPick: cls => { setClass(match, LOCAL_ID, cls); pvp.cls = cls; pvp.picking = false; menu.hide(); keys[' '] = false } })
    }
    if (ev.type === 'respawn' && ev.hero === LOCAL_ID && pvp.picking) { pvp.picking = false; menu.hide() }
    if (ev.type === 'matchEnd') {
      keys[' '] = false
      menu.showPvpResults(ev.standings, { onNext: () => startPvp(pvp.cls, nextArenaIndex(pvp.arenaIndex)), onQuit: stopPvp })
      pvp.done = true
    }
  }
  // The death picker counts the respawn down live (4b spec §5).
  if (pvp.picking) {
    const line = respawnLine(match.heroes.find(h => h.id === LOCAL_ID)?.respawnT)
    if (line !== pvp.backLine) { pvp.backLine = line; menu.setSubtitle(line) }
  }
  // Once the results panel is up the match world is frozen (stepMatch stops
  // advancing it), so one more frame paints its final state under the panel
  // and every frame after that skips FOV/render/HUD work entirely.
  if (pvp.done && pvp.rendered) return
  const view = viewOf(match, pvp.theme)
  maybeComputeFOV(view.map, view.player, 12, { los: true })
  renderer.updateCamera(view.player, comboShake(view.player), null)
  renderer.render(view, null)
  updateHUD(view)
  updatePvpHud(pvpHudModel(match, LOCAL_ID))
  updateBuffRow(buffRowModel(view.player))
  playCues(audio, drainSfx(match), view.player, match.sfx.muted)
  if (pvp.done) pvp.rendered = true
}

const loadName = () => { try { return localStorage.getItem('dc-pvp-name') ?? '' } catch { return '' } }
const saveName = n => { try { localStorage.setItem('dc-pvp-name', n) } catch {} }

// The seat token of the online match this tab is in (4b spec §2): per tab,
// gone with the tab, so a reload can take the same hero back.
const SEAT_KEY = 'dc-pvp-seat'
const loadSeat = () => { try { return sessionStorage.getItem(SEAT_KEY) } catch { return null } }
const saveSeat = t => { try { if (t) sessionStorage.setItem(SEAT_KEY, t) } catch {} }
const clearSeat = () => { try { sessionStorage.removeItem(SEAT_KEY) } catch {} }

const coarseQuery = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null   // (kept: asked every frame)
const coarsePointer = () => !!coarseQuery?.matches
const stillQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null   // (so is this, on the strand)

// Checked before ever opening a socket, so a mistyped name/code shows the
// same one-line refusal the server would give, without a round trip.
function rejectEntry(kind, code, onOk) {
  menu.showMessage({ title: errorTitle(code, kind), lines: [errorText(code)], onOk })
}

// The web title's Online button: a public room with bot fill, or friends.
function goOnline() {
  phase = PHASE.TITLE
  menu.showOnline({ onQuick: () => goNet('quick'), onFriends: goFriends, onBack: goTitle })
}

function goFriends() {
  phase = PHASE.TITLE
  menu.showFriends({ onHost: () => goNet('host'), onJoin: () => goNet('join'), onBack: goOnline })
}

const ENTRY_TITLE = { quick: 'Quick match', host: 'Host a room', join: 'Join with code' }

// kind: 'quick' | 'host' | 'join'. The hidden host/join title cheats land
// here too. Name (prefilled) → [code] → class → the match.
function goNet(kind) {
  phase = PHASE.TITLE
  if (!window.saveAPI?.isWeb) {
    menu.showMessage({ title: 'Online play', lines: ['Online play is in the web build.'], onOk: goTitle })
    return
  }
  const title = ENTRY_TITLE[kind]
  const back = kind === 'quick' ? goOnline : goFriends
  menu.showTextEntry({ title, subtitle: 'Your name', value: loadName(), maxLength: NET.nameMax, onBack: back,
    onSubmit: name => {
      if (!validateName(name)) { rejectEntry(kind, 'bad_name', () => goNet(kind)); return }
      saveName(name)
      const pick = room => menu.showClassPicker({ title, subtitle: controlHint(coarsePointer()), onBack: back,
        onPick: cls => startNet({ name, cls, kind, room }) })
      if (kind !== 'join') pick(null)
      else menu.showTextEntry({ title, subtitle: 'Room code', maxLength: NET.codeLength + 2, autocapitalize: 'characters', onBack: back,
        onSubmit: code => {
          const c = normalizeCode(code)
          if (!validCode(c)) { rejectEntry(kind, 'bad_hello', () => goNet(kind)); return }
          pick(c)
        } })
    } })
}

// menu.js draws what net.panels decides. Every panel drops a held Space, so
// the press that opened it can neither confirm its first button nor keep the
// hero swinging once it closes.
function netPanelUi(s) {
  const drop = () => { keys[' '] = false }
  return {
    hide: () => { drop(); menu.hide() },
    picker: () => {
      drop()
      if (net) net.backLine = respawnLine(net.respawnT)
      menu.showClassPicker({ title: 'Down!', subtitle: net?.backLine ?? respawnLine(0), lines: ['Class for your next life'],
        onPick: cls => { sendClass(s, cls); net?.panels.picked() } })
    },
    results: rows => { drop(); menu.showPvpResults(rows, { onQuit: stopNet, quitLabel: 'Leave' }) },
    wait: () => { drop(); menu.showMessage({ title: 'Next match starting…', onOk: stopNet, okLabel: 'Leave' }) },
    confirm: () => { drop(); menu.showLeaveConfirm({ onStay: () => net?.panels.stay(), onLeave: stopNet }) },
  }
}

// resume: a stored seat token — a reloaded tab going back to its hero.
function startNet({ name, cls, kind, room, resume }) {
  const hello = resume ? { resume }
    : kind === 'quick' ? { name, cls, quick: true }
    : kind === 'host' ? { name, cls, create: true }
    : { name, cls, room }
  const s = connect({ url: netUrl(location), hello })
  // net.map: the session map last decorated; netFrame decorates each new one.
  // respawnT / backLine: the local hero's last respawnT and the death
  // picker's subtitle as last drawn, for the live countdown.
  net = { s, theme: PVP_ARENAS.pillars.theme, map: null, muted: loadMutedPref(), kind, panels: makeNetPanels(netPanelUi(s)),
    respawnT: 0, backLine: null }
  state = null
  if (resume) showReconnecting()
  else menu.showMessage({ title: kind === 'quick' ? 'Finding a match…' : 'Connecting…', onOk: stopNet, okLabel: 'Cancel' })
  setPhase(PHASE.PLAYING)
  keys[' '] = false
  document.body?.classList.add('net-match')
}

const showReconnecting = () => menu.showMessage({ title: 'Reconnecting…', onOk: stopNet, okLabel: 'Leave' })

// The refusal or loss that ends an online session. A drop that could not be
// resumed is "Connection lost" — with the reload line when the server turned
// out to be a newer build.
function showNetEnd(ev) {
  clearSeat()
  const lost = ev.type === 'closed' || ev.reconnect || ev.code === 'resume_failed'
  const lines = ev.type === 'closed' || ev.code === 'resume_failed' ? [] : [errorText(ev.code)]
  menu.showMessage({ title: lost ? 'Connection lost' : errorTitle(ev.code, net.kind), lines, onOk: stopNet })
}

function stopNet() {
  if (net) netLeave(net.s)
  clearSeat()
  net = null
  hidePvpHud()
  document.body?.classList.remove('net-match')
  goTitle()
}

function netFrame() {
  const now = performance.now()
  const { s, panels } = net
  // Under the leave confirm you stand still (4a spec §3); inputs keep
  // flowing, so the server's stale-input rule never kicks in.
  netFrameStep(s, panels.confirming ? NEUTRAL_INPUT : inputFromKeys(keys, sprintDetector.sprinting()), now)
  for (const ev of drainEvents(s)) {
    if (ev.type === 'welcome') {
      saveSeat(ev.token)
      // Back from a drop: whatever the overlay covered (the picker, the
      // results, the leave confirm) comes back.
      if (ev.resumed) panels.refresh()
      else menu.hide()
    }
    else if (ev.type === 'reconnecting') showReconnecting()
    else if (ev.type === 'error' || (ev.type === 'closed' && ev.status === 'lost')) { showNetEnd(ev); return }
    else if (ev.type === 'kill' && ev.victim === s.heroId) panels.died()
    else if (ev.type === 'respawn' && ev.hero === s.heroId) panels.picked()
    else if (ev.type === 'matchEnd') panels.matchEnd(ev.standings)
    else if (ev.type === 'matchStart') panels.matchStart()
  }
  // Refused, kicked or lost: the message above stays up and nothing redraws
  // over it.
  if (s.status !== 'open') return
  const v = sessionView(s, now)
  if (!v) return
  // The events above are how the panels normally change, but a capped or
  // dropped event (a backgrounded tab, a slow-reader-skipped snapshot) can
  // lose the matchStart, matchEnd or respawn that would have done it — and a
  // player joining mid-results never sees that matchEnd at all. The snapshot
  // state backs them up.
  panels.sync({ ended: v.ended, dead: v.me.dead })
  net.respawnT = v.me.respawnT
  if (panels.showing === 'picker') {
    const line = respawnLine(v.me.respawnT)
    if (line !== net.backLine) { net.backLine = line; menu.setSubtitle(line) }
  }
  // The session builds a new map object whenever the arena changes (a
  // welcome, a matchStart); decorate it with that arena's theme once.
  if (net.map !== s.map) {
    net.map = s.map
    net.theme = PVP_ARENAS[s.arena].theme
    decorateMap(s.map, rulesets[net.theme.ruleset])
    skinFloors(s.map, net.theme.floorSkins)
  }
  const view = netViewOf(v, net.theme, s.map)
  maybeComputeFOV(view.map, view.player, 12, { los: true })
  renderer.updateCamera(view.player, comboShake(view.player), null)
  renderer.render(view, null)
  updateHUD(view)
  updatePvpHud(netHudModel(v, s.heroId))
  updateBuffRow(buffRowModel(view.player))
  playCues(audio, drainCues(s), view.player, net.muted)
}

// The Wilds lays several hundred tiles no other mode uses. They load the
// first time the Wilds is entered, so the title does not wait for them; the
// house interiors' tiles (renderer/interior/) come with them, and before the
// other modes that have houses.
let wildsSprites = null
// Furniture gets its lit and shaded edges and shadows once its tiles are in.
const shadeInterior = () => { try { shadeSprites(renderer.sprites, { makeCanvas: cpuCanvas }) } catch (e) { console.warn('Furniture shading failed', e) } }
// (the scenery's own tiles are loaded at the start, with the open maps'; named here too for a look switched to later)
const loadWildsSprites = () => wildsSprites ??= renderer.addSprites([...WILDS_SKINS, ...INTERIOR_SKINS, ...(wantsPictures() ? pictureTiles() : [])]).then(shadeInterior)
// The Kalevanlinna map's own pictures, on top of the Wilds': its tiles
// (pocket/kaleva-kit.js) and its big ones (pocket/kaleva-art.js). Refused, they
// are asked for again when the map is next opened.
let kalevaSprites = null
const loadKalevaSprites = () => kalevaSprites ??= Promise.all([loadKalevaArt(renderer.sprites), renderer.addSprites(KALEVA_SKINS)])
  .then(([art]) => {
    renderer.lockArt = art.lock
    // (the strand's own grounds; none where the browser gives no true pixels, and the plain tiles are drawn)
    const grounds = readGrounds(art.grounds, cpuCanvas)
    paintBeds = grounds && makePainter(grounds)
    return art
  }, e => { kalevaSprites = null; throw e })
let paintBeds = null
const WARM_MS = 2
// Its ground in other colours, peat, moss and dark water, is made of the loaded
// tiles: what the map has of it, and what its look may ask for (render/tones.js).
const toneKaleva = pocket => addTones(renderer.sprites, [...pictureTiles(TONED_PICTURES), ...tonedGround([pocket.outside, ...Object.values(pocket.regions)].map(m => m.map))], cpuCanvas)
// The Kalevanlinna map's regions, fetched the first time it is opened and kept.
const kalevaLand = makeLandStore(name => window.saveAPI.loadPocketLand(name))
// It is built from them while the pictures load, behind the loading line
// (pocket/kaleva-session.js openKaleva): the line painted first (a line set in
// the same task as the build is never drawn), then a step at a time with a
// frame let through between them, so the screen is never held more than a step
// (under a second). Handed to startNewRun.
let kalevaBuilt = null, kalevaSaved = null   // (and what it is gone on with from: kalevaSave)
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))
// The build in flight, at most one. It is wanted while nobody dropped it and
// the screen it was started from is still up (its loading line still in the
// page): Resume, Quit to Title or any other screen leaves it behind, and it
// stops at its next step and starts nothing. A run picked on another screen,
// or any run once its screen is gone, drops it at once (beginRun).
let kalevaLoad = null
function startKalevaLoad() {
  const line = menu.setSubtitle('Loading the world\u2026')
  const load = { dropped: false, alive: () => !load.dropped && kalevaLoad === load && (!line || line.isConnected) }
  return kalevaLoad = load
}
function dropKalevaLoad() {
  kalevaLoad.dropped = true
  kalevaLoad = null
  kalevaBuilt = null
  beginning = false
}
let interiorSprites = null
const loadInteriorSprites = () => interiorSprites ??= renderer.addSprites(INTERIOR_SKINS).then(shadeInterior)
let beginning = false

async function beginRun(depth = 1, mode = modeForDepth(depth), arenaOverride = null, { anew = false } = {}) {
  if (beginning) {
    // a second press while the Wilds' tiles are still coming in; but a build of
    // the Kalevanlinna map gives way to another run, or to any once it is left behind
    if (!kalevaLoad || (kalevaLoad.alive() && depth === KALEVA_DEPTH)) return
    dropKalevaLoad()
  }
  if (mode === 'pocket' && depth === KALEVA_DEPTH) {
    // the loading line painted, the pictures asked for, the map built while they come in, then waited for
    beginning = true
    const load = startKalevaLoad()
    try {
      await nextFrame(); await nextFrame()   // (on the web the pictures hold the page for seconds: the line first)
      const save = await kalevaSave(anew)
      const built = await openKaleva({ store: kalevaLand, pictures: () => loadWildsSprites().then(loadKalevaSprites), colour: toneKaleva, alive: load.alive, between: nextFrame, say: menu.setSubtitle, sea: save.life.sea })
      if (!built) return   // left behind, or something of it could not be had (the title says so): nothing starts
      kalevaBuilt = built; kalevaSaved = save
    } finally { if (kalevaLoad === load) { kalevaLoad = null; beginning = false } }
  } else if (mode === 'wilds' || mode === 'pocket') {
    beginning = true
    if (!wildsSprites) menu.setSubtitle('Loading the world\u2026')
    try { await loadWildsSprites() } finally { beginning = false }
  } else if (mode === 'adventure' || mode === 'timewarp') {
    beginning = true
    try { await loadInteriorSprites() } finally { beginning = false }
  }
  runMode = mode
  // (the pocket test maps read no save and write none: a blank one, thrown away; the Kalevanlinna map has its own)
  activeSave = mode === 'timewarp' ? enterEpisode(savedTimewarp, depth).save : mode === 'wilds' ? savedWilds
    : depth === KALEVA_DEPTH ? kalevaSaved : mode === 'pocket' ? normalizeAdventureSave(null) : savedAdventure
  // The bench builds its arena in memory, so a Restart stays on the bench.
  let arenaCfg = depth === 0 ? arenaOverride ?? bench?.arenaConfig() ?? null : null
  if (depth === 0 && !arenaCfg && window.saveAPI?.loadArenaConfig) {
    const res = await window.saveAPI.loadArenaConfig()
    if (res?.error) console.warn(res.error)
    arenaCfg = res?.config ?? null
  }
  setPhase(PHASE.PLAYING)
  menu.hide()
  keys[' '] = false   // swallow the confirming Space so update() can't read it as an attack
  clearPulses(pulses)   // and no press from the run before acts in this one
  startNewRun(depth, arenaCfg)
  if (kalevaNews && pocketRun?.life) {
    pocketRun.life.off = kalevaNews === SHUT   // (nothing is written over a save that may be a good one)
    queueToast(state, kalevaNews)
  }
  if (anew) keepKaleva()   // (in the place of the game that was left for it, and not before it stands)
}

function resumeGame() {
  keyGrab = null
  setPhase(PHASE.PLAYING)
  menu.hide()
  keys[' '] = false
}

function pauseGame() {
  // The Wilds saves where you stand whenever you pause: there is no map
  // change or waystone hop to do it for you.
  if (runMode === 'wilds' && state && !state.gameOver) persistRun()
  keepKaleva()
  setPhase(PHASE.PAUSED)
  showPauseMenu()
}
function showPauseMenu() {
  const restartDepth = state?.cave ? state.cave.surface.level : state?.level ?? 1
  const kept = runMode === 'pocket' && !!pocketRun?.life
  menu.showPause({
    onResume: resumeGame,
    onSound: () => openSound(showPauseMenu),
    onControls: coarsePointer() ? null : () => openControls(showPauseMenu),
    onRestart: kept ? askStartOver : () => beginRun(restartDepth, runMode), onQuitToTitle: goTitle,
    ...(kept && { restartLabel: 'Start over' }),
  })
}
// The Kalevanlinna map begun anew: its save goes, so it is asked. (The cursor begins on the answer that costs nothing.)
function askStartOver() {
  menu.showChoice({ title: 'Start over?', lines: ['Everything won on this map is lost.'], selected: 1, buttons: [
    { label: 'Start over', onSelect: () => beginRun(KALEVA_DEPTH, 'pocket', null, { anew: true }) },
    { label: 'Keep playing', onSelect: resumeGame },
  ] })
}

// The title's Settings; Sound and Controls come back here.
function openSettings() {
  menu.showSettings({
    onSound: () => openSound(openSettings),
    onControls: coarsePointer() ? null : () => openControls(openSettings),
    onBack: goTitle,
  })
}

// The Sound screen: every change is kept at once and heard at once.
function openSound(back, selected = 0) {
  menu.showSound({ volume: settings.volume, muted: settings.muted, selected }, {
    onVolume: by => {
      settings.volume = stepVolume(settings.volume, by)
      setVolume(audio, settings.volume)
      keepSettings()
      playCues(audio, [{ name: 'ui-move' }], null, settings.muted)
      openSound(back, 0)
    },
    onMute: () => { setMuted(!settings.muted); playCues(audio, [{ name: 'ui-move' }], null, settings.muted); openSound(back, 1) },
    onBack: back,
  })
}

// The Controls screen. Picking an action hands the next real key press to
// `keyGrab` (routeKey): a usable key becomes that action's key, anything
// else leaves things as they were.
function openControls(back, selected = 0, waiting = null) {
  if (waiting === null) keyGrab = null
  menu.showControls({ rows: ACTIONS.map(a => ({ label: a.label, keys: keysLabel(settings.bindings, a.id) })), waiting, selected }, {
    onPick: i => {
      keyGrab = key => {
        keyGrab = null
        if (bindable(key)) {
          settings.bindings = rebind(settings.bindings, ACTIONS[i].id, key)
          keepSettings()
          releaseAllKeys()   // nothing stays held across a change
          sentFor.clear()
        }
        openControls(back, i)
      }
      openControls(back, i, i)
    },
    onReset: () => { settings.bindings = defaultBindings(); keepSettings(); sentFor.clear(); openControls(back, ACTIONS.length) },
    onBack: () => { keyGrab = null; back() },
  })
}

function openWaystoneMenu(dests) {
  setPhase(PHASE.PAUSED)
  state.exitMenuHold = true
  sfx(state, 'ui-open')
  menu.showDestinations(dests, {
    onPick: depth => { resumeGame(); travelToMap(depth) },
    onCancel: resumeGame,
  })
}

// `beside`: the vendor whose menu sent the hero to his bag (closing it goes
// back to that menu). Opened any other way, the bag still sells to a vendor
// who stands within reach: its Drop button is Sell for what they buy.
let tradeReturn = null
function openInventory(beside = null) {
  if (phase !== PHASE.PLAYING || !state) return
  const seller = vendorOf(beside) ? beside : vendorNear(state)
  const buyer = seller ? { kind: vendorOf(seller), name: vendorName(seller) } : null
  tradeReturn = vendorOf(beside) ? beside : null
  setPhase(PHASE.PAUSED)
  inventoryOpen = true
  sfx(state, 'ui-open')
  const report = r => { if (!r.ok) think(state, equipFailMessage(r)); else sfx(state, 'equip'); afterInventoryChange() }
  showInventory(state, {
    onEquip: i => report(state.player.inventory[i]?.kind === 'garb' ? equipGarb(state.player, i) : equipItem(state.player, i)),
    onEquipOff: i => report(equipOffhand(state.player, i)),
    onEquipBelt: i => report(equipBelt(state.player, i)),
    onEquipWorn: i => report(equipWorn(state.player, i)),
    onUnequip: (stance, slot) => report(
      slot === 'main' ? unequipMain(state.player, stance)
      : slot === 'garb' ? unequipGarb(state.player, stance)
      : slot === 'belt' ? unequipBelt(state.player)
      : WORN_SLOTS.includes(slot) ? unequipWorn(state.player, slot, stance)
      : unequipOffhand(state.player, stance)),
    onUse: i => useInventoryItem(i),
    onDrop: i => dropInventoryItem(i),
    onSell: i => { if (buyer && sell(state.player, i, buyer.kind).ok) { sfx(state, 'coin'); afterInventoryChange() } },
    onBuild: slot => buildCampfire(state.player.inventory[slot]?.kind ?? 'lumber'),
    // the yellow button: the next member of the party takes over, and the bag
    // shows theirs; refused, the driven member thinks why, as with Shift
    onSwap: () => { if (trySwitch(state)) afterInventoryChange() },
    onClose: closeInventory,
  }, {
    touch: coarsePointer(),
    keys: {
      red: keysLabel(settings.bindings, 'attack'), green: keysLabel(settings.bindings, 'offhand'),
      blue: keysLabel(settings.bindings, 'interact'), yellow: keysLabel(settings.bindings, 'swap'),
      close: keysLabel(settings.bindings, 'bag'),
    },
    buyer,
    // the character being played, as he stands in the world
    portrait: () => heroPortrait(state.player, renderer?.sprites ?? {}),
  })
}

function closeInventory() {
  sfx(state, 'ui-close')
  inventoryOpen = false
  hideInventory()
  setPhase(PHASE.PLAYING)
  for (const k of [' ', 'q', 'Q', 'f', 'F', 'Shift']) keys[k] = false   // nothing pressed in the bag acts in the world
  // sent here from a vendor's menu: back to it, on its Sell row
  const back = tradeReturn
  tradeReturn = null
  if (back && vendorOf(back)) openTrade(back, tradeRows(back).findIndex(r => r.sell))
}

// ---- trading for coin (systems/coin.js, systems/tavern.js) -------------------------
// The interact key on someone who trades stops the game under their menu: a
// row for everything they sell or serve, with its price, then Sell and Leave.
// Buying and ordering redraw the menu where the cursor stood, with what the
// vendor says to it, so a hero may order until the purse is empty.

// Who else is in the room to drink a round: the people at peace, but the vendor.
const roomGuests = npc => state.entities.filter(e => e.type === 'npc' && e !== npc && !e.hostile && e.hp > 0
  && !!(e.lines ?? NPC_SPECIES[e.species]?.lines))

function tradeRows(npc) {
  const kind = vendorOf(npc), { player } = state
  const guests = roomGuests(npc)
  const short = price => coinsOf(player) < price ? 'short' : ''
  const rows = []
  for (const fare of tradeOf(kind).fare ?? []) {
    const price = fareCost(fare, guests.length), i = rows.length
    rows.push({ label: fare.name, price, className: short(price), onSelect: () => serveFare(npc, fare, guests, i) })
  }
  for (const row of stock(kind)) {
    const i = rows.length
    rows.push({ label: row.label, price: row.price, className: short(row.price), onSelect: () => buyGood(npc, row, i) })
  }
  const i = rows.length
  const wanted = player.inventory.some(item => offer(kind, item) > 0)
  rows.push({ label: 'Sell from the bag', sell: true, className: wanted ? '' : 'short',
    onSelect: () => {
      // (a frog has no hands for his bag: the gate the bag key has)
      if (!wanted || !handsFree(player)) { openTrade(npc, i, wanted ? SAID.noHands : SAID.noSale); return }
      leaveTrade(); openInventory(npc)
    } })
  rows.push({ label: 'Leave', onSelect: leaveTrade })
  return rows
}

function openTrade(npc, selected = 0, said = null) {
  const kind = vendorOf(npc)
  if (!kind || !state) return false
  if (phase === PHASE.PLAYING) {
    setPhase(PHASE.PAUSED)
    sfx(state, 'ui-open')
    npc.facing = state.player.px < npc.px ? 'west' : 'east'
  }
  menu.showTrade({ title: vendorName(npc), said: said ?? greeting(kind), purse: coinsOf(state.player), rows: tradeRows(npc), selected })
  return true
}

function leaveTrade() {
  sfx(state, 'ui-close')
  resumeGame()
  for (const k of ['f', 'F', 'Enter']) keys[k] = false   // nothing pressed at the counter acts in the world
}

function buyGood(npc, row, i) {
  const got = buy(state.player, row, grantContents)
  if (got === 'bought') { sfx(state, 'coin'); afterInventoryChange() }
  openTrade(npc, i, SAID[got])
}

function serveFare(npc, fare, guests, i) {
  const { player } = state
  const served = order(player, fare, guests.length)
  if (!served) { openTrade(npc, i, SAID.short); return }
  sfx(state, fare.food ? 'munch' : 'gulp')
  curePoison(player)   // (eating or drinking is the cure, as from the bag)
  if (served.healed > 0) addFloat(state.feedback, { px: player.px, py: player.py, text: `+${served.healed}`, kind: 'heal' })
  // a round: every guest lifts theirs
  if (fare.round) {
    sfx(state, 'cheer')
    for (const g of guests) addFloat(state.feedback, { px: g.px, py: g.py - 14, text: 'Kippis!', kind: 'coin' })
  }
  updateHUD(state)
  if (served.passedOut) {
    // under the table: the menu shuts, and he wakes to what the innkeeper took
    const fee = sleepItOff(player)
    queueToast(state, { title: 'Under the table', lines: [
      'You wake on the taproom floor with a head like a drum.',
      fee > 0 ? `The innkeeper has taken ${fee} coin for the mopping.` : 'The innkeeper looked in your purse, and sighed.',
    ] })
    persistIfSurface()
    leaveTrade()
    return
  }
  persistIfSurface()
  if (served.remark) think(state, served.remark)
  openTrade(npc, i, served.remark ?? (fare.round ? SAID.round : SAID.served))
}

// Where the hero is on the map of the Wilds, in world tiles: where they
// stand, or the door they went in by. Null anywhere that has no map.
function heroOnMap() {
  if (runMode !== 'wilds' || !wildsWorld?.origin || !state) return null
  const surface = state.cave ? state.cave.surface : state
  return toWorld(wildsWorld.origin, surface.player.x, surface.player.y)
}

// Whether the map of this run is the Kalevanlinna map's birch bark (pocket/bark.js), which says where they are in the
// city, and of a region only what they have come to and which way it goes on.
const barkIs = () => runMode === 'pocket' && !!pocketRun?.life && !!state

// The full map: pauses like the bag; its own key handler pans and zooms.
// While a sandstorm has taken the map (wilds/storm.js) it has no mark for
// the hero and opens where it last knew him.
function openMap() {
  if (barkIs()) {
    setPhase(PHASE.PAUSED)
    mapOpen = true
    sfx(state, 'ui-open')
    showBark(t => barkNow(pocketRun, pocketRun.life, surfaceOf(state).player, t), { onClose: closeMap, still: !!stillQuery?.matches })
    return
  }
  const hero = heroOnMap()
  if (!hero) { think(state, 'I have no map of this place.'); return }
  setPhase(PHASE.PAUSED)
  mapOpen = true
  sfx(state, 'ui-open')
  showMap(wildsWorld, mapHero(state, hero), { onClose: closeMap }, {
    at: lastOnMap ?? hero,
    touch: coarsePointer(),
    keys: {
      red: keysLabel(settings.bindings, 'attack'), green: keysLabel(settings.bindings, 'offhand'),
      yellow: keysLabel(settings.bindings, 'swap'), close: keysLabel(settings.bindings, 'map'),
    },
  })
}

// Where the map last knew the hero: the full map opens there while a storm
// has taken him off it.
let lastOnMap = null

function closeMap() {
  sfx(state, 'ui-close')
  mapOpen = false
  hideMap()
  hideBark()
  setPhase(PHASE.PLAYING)
  for (const k of [' ', 'q', 'Q', 'f', 'F', 'Shift']) keys[k] = false
}

// Signpost panel: pauses like the inventory; the panel's own capture-phase
// key handler (F/Escape/Enter) routes back through closeSign.
function openSign(sign) {
  if (phase !== PHASE.PLAYING) return
  // a Wilds signpost names towns: the map pencils them in (saved, as a village reached is)
  if (state.wilds && wildsWorld && hear(wildsWorld, sign.hears)) persistRun()
  setPhase(PHASE.PAUSED)
  sfx(state, 'ui-open')
  showSign(sign, closeSign)
}

function closeSign() {
  keys['f'] = false; keys['F'] = false   // swallow the closing press so update() can't reopen
  keys[' '] = false
  sfx(state, 'ui-close')
  hideSign()
  setPhase(PHASE.PLAYING)
}

// Toast panel: pauses like the sign, but systems queue toasts (queueToast)
// rather than the player triggering one directly; update() drains one per
// PLAYING frame below.
function openToast(t) {
  if (phase !== PHASE.PLAYING) { state.feedback.toasts.unshift(t); return }  // re-queue; drained next PLAYING frame
  setPhase(PHASE.PAUSED)
  sfx(state, 'ui-open')
  showToast(t, closeToast)
}

function closeToast() {
  keys[' '] = false; keys['f'] = false   // swallow the dismissing press
  sfx(state, 'ui-close')
  hideToast()
  setPhase(PHASE.PLAYING)
}

function afterInventoryChange() {
  refreshInventory(state)
  updateHUD(state)
  persistIfSurface()
}

function useInventoryItem(i) {
  const item = state.player.inventory[i]
  if (!item) return
  // a potion, or anything that heals when eaten (meat, cooked meat, herring)
  if (item.kind === 'potion' || (item.kind !== 'mushroom' && Number.isFinite(item.heal))) {
    // (the Blood Ring halves what food and drink mend: systems/worn.js)
    const healed = Math.min(state.player.maxHp - state.player.hp, mendAmount(state.player, item.kind === 'potion' ? item.amount : item.heal))
    // (a poisoned hero eats or drinks for the cure even when whole: systems/poison.js)
    const cures = !!state.player.poison
    if (healed <= 0 && !cures) { think(state, 'Already full.'); return }
    removeItem(state.player, i)
    state.player.hp += healed
    curePoison(state.player)
    addFloat(state.feedback, { px: state.player.px, py: state.player.py, text: healed > 0 ? `+${healed}` : 'cured', kind: 'heal' })
    sfx(state, 'heal')
    if (inventoryOpen) closeInventory()   // see the effect land
  }
  if (item.kind === 'mushroom') {
    removeItem(state.player, i)
    startTrance(state.player)
    think(state, 'It tastes… strange.')
    if (inventoryOpen) closeInventory()
  }
  afterInventoryChange()
}

// The nearest free walkable neighbour of (x, y), or null.
function freeAdjacentTile(x, y) {
  const { map } = state
  return [[-1,0],[1,0],[0,-1],[0,1]].map(([dx,dy]) => ({ x: x+dx, y: y+dy }))
    .find(t => isWalkable(map[t.y]?.[t.x]?.tile, map[t.y]?.[t.x]) && !map[t.y][t.x].over && !state.entities.some(e => e.x===t.x && e.y===t.y)) ?? null
}

// A garb landing next to a fallen boss (or on the tile itself when nothing
// is free): a floating item like any drop, so walking onto it self-equips.
// `contents` (optional): something other than a garb to throw the same way.
function spawnGarbDrop(tile, garbType, contents = makeGarbContents(garbType)) {
  const at = freeAdjacentTile(tile.x, tile.y) ?? tile
  const px = tile.x * TILE_SIZE + TILE_SIZE / 2, py = tile.y * TILE_SIZE + TILE_SIZE / 2
  state.entities.push({
    type: 'floating_item', contents, x: at.x, y: at.y,
    startPx: px, startPy: py, targetPx: at.x * TILE_SIZE + TILE_SIZE / 2, targetPy: at.y * TILE_SIZE + TILE_SIZE / 2,
    px, py, progress: 0, duration: 0.35,
  })
}

function dropInventoryItem(i) {
  const { player } = state
  const adj = freeAdjacentTile(player.x, player.y)
  if (!adj) { think(state, 'No room to drop here.'); return }
  const item = removeItem(player, i)
  state.entities.push({
    type: 'floating_item', contents: contentsFromItem(item),
    x: adj.x, y: adj.y,
    startPx: player.px, startPy: player.py,
    targetPx: adj.x * TILE_SIZE + TILE_SIZE / 2, targetPy: adj.y * TILE_SIZE + TILE_SIZE / 2,
    px: player.px, py: player.py, progress: 0, duration: 0.35,
  })
  sfx(state, 'drop')
  afterInventoryChange()
}

function buildCampfire(fuel = 'lumber') {
  const gate = canBuildCampfire(state.player, fuel)
  if (!gate.ok) { think(state, 'Not enough wood.'); return }
  const spot = buildSpot(state.map, state.entities, state.player)
  if (!spot) { think(state, 'No room for a fire here.'); return }
  spendLumber(state.player, fuel)
  const fire = makeCampfire(spot.x, spot.y, { fuel })
  // Sinituli (a tale's reward): the player's own fires burn blue and mend them
  if (hasTalent(state.player, 'sinituli')) fire.blue = true
  state.entities.push(fire)
  sfx(state, fuel === 'deadwood' ? 'grey-fire' : 'campfire-light', { px: fire.px, py: fire.py })
  if (inventoryOpen) closeInventory()
  afterInventoryChange()
}

function gameLoop(timestamp) {
  // Only the PLAYING phase animates. While paused / on the title / game-over
  // screens the near-opaque menu overlay covers a frozen frame, so re-rendering
  // it 60×/sec is pure wasted CPU (worse here: rendering is software, GPU off).
  // At most about 60 frames a second: on a faster screen the pacer lets frames pass
  // (render/frame-budget.js); the delta then spans the frames let pass.
  const playing = phase === PHASE.PLAYING
  if (playing && !pacer.due(timestamp)) {
    if (state?.sfx) playCues(audio, drainSfx(state), state.player, state.sfx.muted)
    rafId = requestAnimationFrame(gameLoop)
    return
  }
  // (never negative: the first frame's stamp can lie before the clock read that started the loop,
  // which only shows when a run is already under way on that frame, as ?depth=N makes it)
  const delta = Math.max(0, Math.min(timestamp - lastTime, 100)) / 1000
  lastTime = timestamp
  if (playing) {
    if (pvp) pvpFrame(delta)
    else if (net) netFrame()
    else {
      const d = bench ? bench.frameDelta(delta) : delta
      if (d !== null) update(d)
      // a driven member rebuilt during update() (a cave, a house, a floor, a
      // waystone map, a descent, a wake) is taken in before the draw, so no
      // frame shows the followers still standing on the old map
      if (state) { adoptLead(state); render() }
    }
  }
  // Drain sound cues every frame — UI cues fire while PAUSED too.
  if (state?.sfx) playCues(audio, drainSfx(state), state.player, state.sfx.muted)
  rafId = requestAnimationFrame(gameLoop)
}

// Both ways into the ceremony — walking onto the ring mid-trance, and the call
// that carries you there. Either way the trip drains away over the ceremony's
// first seconds as the wizards take over.
function beginRite(garb) {
  const { player } = state
  state.rite = { t: 0, dur: RITE_DURATION, garb, cx: player.px, cy: player.py }
  player.trance = 0
  player.tranceFade = TRANCE_FADE
  sfx(state, 'rite', { px: player.px, py: player.py })
}

function placePlayerAt(x, y) {
  const { player } = state
  player.x = x
  player.y = y
  player.px = x * TILE_SIZE + TILE_SIZE / 2
  player.py = y * TILE_SIZE + TILE_SIZE / 2
}

// The minute is up and the rite reaches for the player. A ring on this map
// answers by pulling them into it; underground or on a map without one, or
// once the garb is already owned, the call simply fades unanswered.
function answerTheCall() {
  const target = pullTarget(state)
  if (!target) {
    think(state, state.cave ? 'Something called. You were too deep.' : 'Something called. Nothing here answers.')
    return
  }
  state.tripPull = { t: 0, dur: PULL_DURATION, x: target.x, y: target.y, garb: target.garb }
  sfx(state, 'rite', { px: state.player.px, py: state.player.py })
}

// The arrest's darkest moment: the player is put in the stocks on the square
// (wilds/city/law.js). Where the square is beyond the window, the window is
// built round the stocks first, the tales and the town anew.
function seatInStocks() {
  if (!townWorld()) return
  toStocks(state, townWorld(), at => {   // (never asked for on the Kalevanlinna map, where the square always is)
    enterWilds(state, wildsWorld, at, wildsHooks)
    arriveTales(state, wildsWorld, taleHooks, { fresh: true })
    arriveCity(state, wildsWorld, cityHooks, { fresh: true })
  })
  // the party stands by the stocks (across the square, or in a window built
  // anew round them, where the followers' old places mean nothing)
  seatFollowers(state)
}

// Kalevanlinna's watch took the player alive (damagePlayer spared the last
// blow): the screen fades, and at its darkest they sit in the stocks. Once a
// surface frame, after the town's.
function tickArrest(delta) {
  if (state.arrest) arrest(state)
  const st = state.player.stocks
  if (st && st.fade < ARREST_FADE) {
    const was = st.fade
    st.fade = Math.min(ARREST_FADE, st.fade + delta)
    if (was < ARREST_FADE / 2 && st.fade >= ARREST_FADE / 2) seatInStocks()
  }
}

// The Sampo's story on the Kalevanlinna map, told in the street and under a
// roof alike. (It may take the driven one onto another floor: sampoHooks.travel.)
function tickStory(delta) {
  tickSampo(state, pocketRun.town, delta, sampoHooks)
  tickSampoEnd(state, pocketRun.town, delta, sampoHooks)
}

// ---- the coach (wilds/coach.js) ------------------------------------------------
const CART = /^ow_prop_city_cart/

// The player stands on the stop of `town`. The coachman may say no (in the
// one speech bubble); else the game stops under the menu of the towns down
// its roads. Listing them pencils them on the map, kept at once so that
// "Stay" keeps them too.
function boardCoach(town) {
  const why = refusal(state)
  if (why) { coachSays(town, REFUSAL_LINES[why]); return }
  const heard = wildsWorld.heard.size
  const list = destinations(wildsWorld, town)
  if (wildsWorld.heard.size !== heard) persistRun()
  if (!list.length) return
  setPhase(PHASE.PAUSED)
  sfx(state, 'ui-open')
  menu.showChoice({ title: 'The coach', lines: [], buttons: [
    ...list.map(d => ({ label: coachLabel(d), onSelect: () => rideCoach(town, d) })),
    { label: 'Stay', onSelect: resumeGame },
  ] })
}

// A village's coachman says it over his own head; Kalevanlinna's stop has
// none (its runtime owns everyone inside the walls), so there, and where he is
// out of the window, it is said over the cart beside the stop.
function coachSays(town, line) {
  const man = state.entities.find(e => e.type === 'npc' && e.coachman && e.wildsKey === town && e.hp > 0)
  if (man) { speakFrom(state, man, line); return }
  const { x, y } = state.player
  const cart = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .find(c => CART.test(state.map[c.y]?.[c.x]?.overlay ?? '')) ?? { x, y }
  speakAt(state, { px: cart.x * TILE_SIZE + TILE_SIZE / 2, py: cart.y * TILE_SIZE + TILE_SIZE / 2 }, line)
}

// The ride from `town`: the hero climbs onto the coach and the game goes on
// (wilds/coach-ride.js: the land ahead is made while the coach waits at the
// stop, then it rolls along the road; update() ticks it and steps him down
// at the far stop: arriveByCoach).
function rideCoach(town, d) {
  menu.hide()
  sfx(state, 'coach-go')
  startRide(state, wildsWorld, town, d)
  if (state.feedback) state.feedback.bubble = null   // a line said at the stop is left there
  releaseAllKeys()   // nothing pressed at the menu acts on the coach
  setPhase(PHASE.PLAYING)
}

// The coach has parked at the far stop and the hero stands beside it (the
// window came along with him; coach.js arrive has him held off the stop and
// the town visited): said, and saved.
function arriveByCoach(town) {
  calmStorm(wildsWorld)   // nobody steps off the coach into a storm
  sfx(state, 'coach-arrive')
  announce(state, `You reach ${town.name}.`)
  seatFollowers(state)   // the party, left at the stop it set off from, gets down beside him
  persistRun()
  releaseAllKeys()   // nothing pressed on the way acts on arriving
}

// the tide of the strand he stands on, or null
const tideHere = () => (state?.pocket && !state.cave && pocketRun?.where === 'strand' ? pocketRun.regions.strand.tide : null)

function update(delta) {
  if (!state) return
  // A driven member rebuilt since the last frame (by a menu's choice or a
  // wake between frames) is taken in before anything reads or steps it
  // (systems/party.js; never inside withHero)
  adoptLead(state)
  // The camera's glide onto a member switched to runs on once a frame, here
  // above every early return: on the coach and through the rite too
  tickGlide(state.party, delta)
  if (!state.sfx) state.sfx = makeSfx(loadMutedPref())
  // The hero's input this frame (systems/hero-input.js): the keys held, and
  // the presses since the last frame, read once.
  const input = keyboardInput(keys, pulses, sprintDetector.sprinting())
  // The sea draws back from the strand of the Kalevanlinna map (pocket/kaleva-ebb.js):
  // before anything acts, and while it does the world holds its breath. What was
  // pressed under it is read, and forgotten.
  const tide = tideHere(), pressed = ebbPressed
  ebbPressed = false
  if (!tide) renderer.ebbView?.drop()
  else {
    const how = { pressed, ready: renderer.readyEbb(tide, state.ebb), still: !!stillQuery?.matches }
    if (tickStrand(state, tide, delta, how)) {
      tickFeedback(state.feedback, delta)
      return
    }
  }
  // The presses act first (systems/hero-step.js), and a rite or a trip-pull
  // does not stop them: the off hand, each struggle, Shift's thought.
  heroPresses(state, state.player, input, heroHooks)
  // What came into the party's hands since the last frame teaches its talent
  // (systems/teach.js: the Knight's Tabard, Heavy steel), with its own toast;
  // a talent newly learned on a surface map is saved at once.
  if (learnHeld(state).length) persistIfSurface()
  // A running rite is a short cutscene: the world holds its breath.
  if (state.rite) {
    state.rite.t += delta
    tickTrance(state.player, delta)   // the trip drains away under the ceremony
    if (state.rite.t >= state.rite.dur) {
      const garb = state.rite.garb
      const { cx, cy } = state.rite
      state.rite = null
      state.player.trance = 0
      state.player.tranceFade = 0
      // Garb-less anchors (the marsh's ring) play the ceremony and give
      // nothing. Otherwise the robe is simply there, under the player's feet:
      // grantContents self-equips it (or sacks it); a full sack leaves it
      // floating on the ring for the next step.
      if (garb) {
        const joined = garb === JOIN_GARB.magic && !state.party?.members.magic && riteJoin(state, cx, cy)
        if (!joined && !grantContents(makeGarbContents(garb))) spawnGarbDrop({ x: state.player.x, y: state.player.y }, garb)
        persistIfSurface()
        if (joined) updateHUD(state)
      }
    }
    tickFeedback(state.feedback, delta)
    return
  }
  // The call answered: a wash carries the player across to the mushroom ring
  // and the ceremony begins there. A cutscene too — nothing else moves.
  if (state.tripPull) {
    const pull = state.tripPull
    const handOver = pull.dur * PULL_TELEPORT_AT
    const before = pull.t
    pull.t += delta
    tickTrance(state.player, delta)
    if (before < handOver && pull.t >= handOver) {
      placePlayerAt(pull.x, pull.y)
      sfx(state, 'leap', { px: state.player.px, py: state.player.py })
    }
    if (pull.t >= pull.dur) {
      state.tripPull = null
      beginRite(pull.garb)
    }
    tickFeedback(state.feedback, delta)
    return
  }
  // The Wilds: when the player has walked into a neighbouring piece the
  // window re-centres on it — before anything this frame reads the map. The
  // tile cache moves along so the chunks on screen are not baked again.
  // (The pocket: crossing a gate's gap swaps the outside and inside maps,
  // renderer/pocket/session.js, before anything this frame reads the map.)
  if (pocketRun && state.pocket && !state.cave) {
    const before = state.map
    const crossed = tickPocket(state, pocketRun, { w: renderer.viewW, h: renderer.viewH })
    if (crossed.switched) landThings(state, pocketRun)
    // (the mirage: the chunks on screen go with the cells that were carried across)
    if (crossed.keep) renderer.rekeyTiles(before, state.map, crossed.dx, crossed.dy, { keep: crossed.keep })
    // (the Kalevanlinna map: dark at noon by the copper bowl, and its three fires)
    tickBowl(state, pocketRun.where === 'mountain' ? pocketRun.regions.mountain.place : null, delta)
    // (and who lives on that map)
    if (pocketRun.life) tickLife(state, pocketRun, pocketRun.life, delta, { clock: activeSave.clock ?? DAY_START })
    // (and the people of its city, while the party is by it)
    if (pocketRun.town) {
      tickTown(state, pocketRun, delta, cityHooks)
      tickArrest(delta)
    }
    // (and in its marsh the pike's shadow in the pond, and the church's bell)
    tickMarsh(state, pocketRun.where === 'marsh' ? pocketRun.regions.marsh.place : null, delta)
    // (and on its strand the gulls, the seals, the whirl and the fires)
    tickShore(state, pocketRun.where === 'strand' ? pocketRun.regions.strand.tide : null, delta)
    if (pocketRun.regions) {
      // (the ways an ebb opened, where it left them to be found: nav.js)
      tickNav(pocketRun.regions.strand.map)
      // (what its strand is drawn by is worked out from now on, a little a frame: the map opens without)
      if (!paintBeds || warmTables(WARM_MS)) workTide(pocketRun.regions.strand.tide, WARM_MS)
      // (how far he sees: further on its strand, a tile at a time)
      const { x, y } = state.player
      pocketRun.sight = strandSight(pocketRun.sight ?? SIGHT.base, ...(pocketRun.where === 'strand' ? [state.map[y]?.[x], y] : [null, 0]), delta)
    }
  }
  if (pocketRun?.town) tickStory(delta)
  if (wildsWorld && state.wilds) {
    tickNav(state.map)
    const before = state.map
    const { recentred } = tickWilds(state, wildsWorld, delta, wildsHooks)
    if (recentred) {
      renderer.rekeyTiles(before, state.map, -recentred.dx * PIECE, -recentred.dy * PIECE)
      arriveTales(state, wildsWorld, taleHooks, { later: true })
      arriveCity(state, wildsWorld, cityHooks, { later: true })
    }
    // the tales rest underground, as the Adventure quests do, and the town
    // with them (the clock stops indoors)
    if (!state.cave) {
      tickTales(state, wildsWorld, delta, taleHooks)
      tickCity(state, wildsWorld, delta, cityHooks)
      tickSampoPlaces(state, wildsWorld, delta, sampoHooks)
      tickArrest(delta)
    }
    // the Sampo's story is told in the street and under a roof alike
    tickSampo(state, wildsWorld, delta, sampoHooks)
    tickSampoEnd(state, wildsWorld, delta, sampoHooks)
    // on the coach (wilds/coach-ride.js): it carries the hero on along the road
    if (state.coachRide) {
      const town = state.coachRide.dest.town
      if (tickCoachRide(state, wildsWorld, delta) === 'arrived') {
        arriveByCoach(town)
        // arriving let go of every key: nothing held on the way acts in this frame either
        Object.assign(input, neutralInput())
      }
    }
    // a sandstorm on the hero (wilds/storm.js): none indoors, its sight and the monsters' with it
    const land = state.cave ? null : heroLand()
    const clock = activeSave.clock ?? DAY_START
    tickStorm(state, wildsWorld, {
      clock, delta,
      desert: !!land?.desert, ring: !!land?.ring, city: !!land?.city, village: !!land?.village,
    })
    // the day's heat (wilds/heat.js), after the storm that hides the sun:
    // the stamina's regain, a drink at the water, the hero's line, the shimmer
    tickHeat(state, wildsWorld, { clock, delta, desert: !!land?.desert, city: !!land?.city, village: !!land?.village })
    // night or day, for the creatures that keep hours (the scorpions lie buried by day)
    state.night = isNight(clock)
  } else state.player.regenScale = 1   // no heat outside the Wilds, whatever a player carried in
  // and one rebuilt inside the Wilds tick above (the giant's belly coughs the
  // hero out onto another floor: sampoHooks.travel) before anyone walks
  adoptLead(state)
  const { player, map } = state
  // On top of the coach nothing underfoot is opened, picked up, entered or
  // stepped onto: those wait until the hero is on foot again.
  const onFoot = !state.coachRide
  state.shake = Math.max(0, (state.shake ?? 0) - 30 * delta)   // px/s decay
  tickMsgCooldowns(delta)

  // Player movement (systems/hero-step.js): binds, the hex, the taproom, the
  // shield, the sprint and the step itself. What the rest of the frame reads
  // comes back: the heading after the tavern's reel and where the step began.
  tickRamCooldowns(state.entities, delta)   // once a frame, however many members step
  const moved = heroMove(state, player, input, delta, heroHooks)
  const { bound, vx, vy, walkedFrom } = moved
  // the castle gate let down for the night (wilds/city/fx.js): walking into it says so
  if (vy < 0 && player.py === walkedFrom.py && !state.cave && isShutGate(map[player.y - 1]?.[player.x])) throttledThink('castle-gate', GATE_SHUT_LINE)
  // Päivölä: walking into a mirror turns it (systems/sunroom-run.js)
  if (state.cave?.label?.startsWith('house:')) {
    const sun = tickSunroom(state, { vx, vy, blockedX: vx !== 0 && player.px === walkedFrom.px, blockedY: vy !== 0 && player.py === walkedFrom.py })
    if (sun) onSunroom(sun)
  }
  // The party's followers walk to their places beside the driven member, each
  // through the same step under the lens (systems/party-step.js); nothing
  // underfoot below fires for them. None on the coach: arriveByCoach sets them down.
  if (state.party && onFoot) stepFollowers(state, delta, heroHooks)

  // Chest interaction (walk onto chest tile)
  const chestIdx = !onFoot ? -1 : state.entities.findIndex(e =>
    e.type === 'chest' && !e.opening && e.x === player.x && e.y === player.y)
  if (chestIdx !== -1 && state.entities[chestIdx].mimic) {
    // a keep's mimic: it bites whoever lifts its lid and gets up, carrying what it held
    const chest = state.entities[chestIdx]
    state.entities = state.entities.filter((_, i) => i !== chestIdx)
    const [woken] = buildEntities([wakeMimic(chest)], map, state.level)
    if (chest.lifeKey) settleIn(pocketRun.life, woken, chest.lifeKey)
    state.entities.push(woken)
    damagePlayer(state, MIMIC_BITE, 'hit')
    sfx(state, 'mimic', { px: player.px, py: player.py })
    throttledThink('mimic', DUNGEON_LINES.mimic, 20)
  } else if (chestIdx !== -1) {
    const chest = state.entities[chestIdx]
    // Open chest — item jumps to adjacent floor tile
    const adj = [[-1,0],[1,0],[0,-1],[0,1]].map(([dx,dy]) => ({ x: chest.x+dx, y: chest.y+dy }))
      .find(t => isWalkable(map[t.y]?.[t.x]?.tile, map[t.y]?.[t.x]) && !map[t.y][t.x].over && !state.entities.some(e => e.x===t.x && e.y===t.y))
    // With no free adjacent tile, the item grants straight into hand/sack —
    // only mark the chest open if that grant actually lands; a full sack
    // (plus occupied hand and no floor space) must leave it closed and
    // re-triggerable rather than silently destroying the contents.
    const directGrant = !adj && grantContents(chest.contents)
    const granted = adj || directGrant
    if (directGrant) persistIfSurface()
    if (adj) {
      state.entities.push({
        type: 'floating_item',
        contents: chest.contents,
        x: adj.x, y: adj.y,
        startPx: chest.x * TILE_SIZE + TILE_SIZE / 2,
        startPy: chest.y * TILE_SIZE + TILE_SIZE / 2,
        targetPx: adj.x * TILE_SIZE + TILE_SIZE / 2,
        targetPy: adj.y * TILE_SIZE + TILE_SIZE / 2,
        px: chest.x * TILE_SIZE + TILE_SIZE / 2,
        py: chest.y * TILE_SIZE + TILE_SIZE / 2,
        progress: 0, duration: 0.35,
      })
    }
    if (granted) state.entities = state.entities.map((e, i) => i === chestIdx ? { ...e, opening: true, frame: 2 } : e)
    if (granted && chest.sunReward && wildsWorld && state.wilds && state.cave) { wildsWorld.looted.add(state.cave.label); persistRun() }
  }

  // What the kind of dungeon does: plates, tombs, bones, loose roof, crystals
  if (state.theme?.kind && onFoot) {
    const living = plainFoes()
    tickDungeon(state, delta, dungeonApi)
    if (plainFoes() !== living || state.entities.some(e => e.hp <= 0 && e.maxHp !== undefined)) cullEntities()
  }

  // Floating item pickup (step onto landing tile once arc completes)
  // (what simply lies there before a ware on the same cell: a drop that
  // landed on a trader's mat is not held back by the ware's price)
  if (onFoot) tickJackdaw(state, player)   // coins and ammunition fly to the Jackdaw's Ring (systems/jackdaw.js)
  const lying = e => e.type === 'floating_item' && e.progress >= 1 && e.x === player.x && e.y === player.y
  const freeIdx = !onFoot ? -1 : state.entities.findIndex(e => lying(e) && !e.price)
  const floatIdx = !onFoot ? -1 : freeIdx !== -1 ? freeIdx : state.entities.findIndex(lying)
  // A member switched to while standing on a ware does not buy it
  // (systems/party.js holdUnderfoot): the hold lasts until the driver
  // stands on no ware, as the arches' and doors' entranceHold does.
  if (state.wareHold && !(onFoot && state.entities.some(e => lying(e) && e.price))) state.wareHold = false
  if (floatIdx !== -1) {
    const item = state.entities[floatIdx]
    // A ware (systems/trade.js) is paid for first: the price leaves the sack
    // once and the ware is granted, or nothing changes hands and its vendor
    // says why. Anything else lying about is simply picked up.
    const got = item.price ? !state.wareHold && tryBuy(state, item, grantContents) === 'bought' : grantContents(item.contents)
    if (got) {
      state.entities = state.entities.filter((_, i) => i !== floatIdx)
      if (item.price) afterInventoryChange()   // (the price left the sack: the panel, the HUD and the save follow)
      else persistIfSurface()
    }
  }
  // A bound captive in a cave's boss room (systems/party-join.js): freed once the boss is dead.
  if (onFoot) {
    const c = tickCaptive(state)
    if (c === 'bound') throttledThink('captive', PARTY.captiveBound)
    else if (c === 'freed') { persistRun(); updateHUD(state) }
  }

  // Leap episodes: the Echo trails the player and speaks near a spot; the
  // episode module runs. Gated off underground — epCtx/mapData describe the
  // surface, not the cave.
  if (state.epCtx && !state.cave) {
    const echo = state.entities.find(e => e.type === 'echo')
    if (echo) updateEcho(echo, state, { episode: state.episode, mapData: state.epCtx.mapData, flags: state.epCtx.flags,
                                        ctx: ruleCtx(activeSave, state.epCtx.mapData) }, delta)
    EPISODE_MODULES[state.epCtx.mapData.name]?.tick(state.epCtx, delta)
    // The rule can also come true off a module's own flags (a wolf killed,
    // an npc record change), so the surface frame re-checks it rather than
    // relying on the modules' ctx.resolve() calls alone. Self-guarding on
    // episodeResolved/isResolved, so this is a no-op once resolved.
    resolveEpisode()
  }

  // Adventure quests tick on the surface only — qCtx/mapData describe the
  // surface, not the cave.
  if (state.qCtx && !state.cave) QUEST_MODULES[state.qCtx.mapData.name]?.tick?.(state.qCtx, delta)

  // Weather runs under the sky only: the animation timer always, the day
  // clock when the map has a cycle. Underground both hold.
  if (state.weather && !underRoof(state)) {
    state.weather.t += delta
    if (state.weather.dayCycle) {
      const before = activeSave.clock ?? DAY_START
      // a clock that comes out smaller has wrapped: a new day
      if (advanceClock(activeSave, delta) < before && wildsWorld) wildsWorld.day += 1
    }
  }

  // Campfire cooking — standing on a fire cooks every raw meat carried.
  // cookMeat empties the raw stack, so it can't fire twice for the same meat.
  const fire = onFoot && state.entities.find(e => e.type === 'campfire' && e.x === player.x && e.y === player.y)
  if (fire && cooksMeat(fire)) {
    const n = cookMeat(player)
    if (n) {
      sfx(state, 'sizzle', { px: fire.px, py: fire.py })
      think(state, 'You cook the meat.')
      afterInventoryChange()
    }
  }

  // Cave entrance — walking into an arch descends; the hold flag set on
  // emerging keeps the arch from swallowing the player again until they
  // step off it. Inside a cave, returning to the entry stairs retreats.
  const arch = onFoot && state.caveEntrances?.find(e => e.x === player.x && e.y === player.y)
  if (arch && !state.entranceHold) {
    const gate = state.gates?.[arch.label]
    if (gate && !gate.open) {
      // Sealed: stay on the cell and explain on a cooldown, like the waystone.
      throttledThink('gate', 'The vined gate is sealed. The gargoyles beside it are dry…')
    } else { enterCave(arch); return }
  }
  // House doors — same walk-onto/hold pattern as arches, no gate to check.
  const door = onFoot && !state.cave && doorAt(state.houseDoors, player.x, player.y)
  if (door && !state.entranceHold) {
    // a shut door says so (the castle always, the church at night) and stays shut;
    // the hours go by the clock the town keeps (cityHooks.clock)
    const clock = cityHooks.clock()
    const shut = doorShut(door, fracOf(clock))
    if (shut !== null) { think(state, shut); state.entranceHold = true } else { enterHouse(door); return }
  }
  if (!arch && !door) state.entranceHold = false
  // The cove and the thicket (renderer/endless/cove.js, mouth.js): by the cove's gap one
  // is on a plain without end, among the trees of either in the endless wood; and out again by whatever ground
  // there is a piece of the world outside. He sees nothing of it either way.
  const into = onFoot && !state.cave && coveAt(state.coves, player.x, player.y)
  if (into) { crossInto(into); return }
  if (state.cave?.land && crossOut()) return
  if (state.cave) {
    const onStairs = player.x === state.cave.stairs.x && player.y === state.cave.stairs.y
    if (!onStairs) state.cave.offStairs = true
    else if (state.cave.offStairs) { exitCave(); return }
  }
  // A building's stairs and shut doors fire once per step-on (stairHold).
  const building = state.cave?.building
  if (building) {
    const stair = stairAt(building, player.x, player.y)
    const shut = stair ? null : shutAt(building, player.x, player.y)
    if (!stair && !shut) state.cave.stairHold = false
    else if (!state.cave.stairHold) {
      state.cave.stairHold = true
      // the Sampo's story opens a shut way (the crypt's crack, the battlements' door) and waves a guard aside
      const world = townWorld()
      const through = shut ? passageFor(world, shut.line) : null
      const held = shut ? shut.line : blockedBy(building, stair, state.entities)
      const line = held !== null && !shut && guardWaves(world, stair.guard) ? null : held
      if (through) {
        state = travelFloor(state, { id: 'story', to: through.to })
        think(state, through.say)
        sfx(state, 'door-open', { px: state.player.px, py: state.player.py })
        return
      }
      if (line !== null) think(state, line)
      else {
        const say = sayNow(building, stair)
        if (say) building.said.add(sayKey(building, stair))
        state = travelFloor(state, stair)
        if (say) think(state, say)
        sfx(state, 'door-open', { px: state.player.px, py: state.player.py })
        return
      }
    }
  }

  // Waystone. Timewarp: a resolved episode's runestone leads back to the
  // episode select. Adventure: the arch opens a destination menu — every
  // visited map, plus the next chain map once the frontier is cleared; the
  // hold flag keeps a cancelled menu from instantly reopening until the
  // player steps off and back on.
  if (!state.cave && state.mapExit && player.x === state.mapExit.x && player.y === state.mapExit.y) {
    const mapData = OPEN_MAPS[state.level]
    if (mapData && runMode === 'timewarp') {
      if (isMapUnlocked(activeSave, mapData)) { persistRun(); goEpisodeSelect(); return }
      throttledThink('exit', 'The runestone is dark. Something here is still wrong.')
    } else if (mapData) {
      const dests = waystoneDestinations(activeSave).filter(d => d.depth !== state.level)
      if (dests.length && !state.exitMenuHold) { openWaystoneMenu(dests); return }
      if (!dests.length) {
        const done = activeSave.progress.cleared[mapData.name] ?? []
        const remain = dungeonLabels(mapData).filter(l => !done.includes(l)).length
        throttledThink('exit', `The waystone is silent — ${remain} dungeon${remain === 1 ? '' : 's'} remain${remain === 1 ? 's' : ''}.`)
      }
    }
  } else state.exitMenuHold = false

  // The coach (wilds/coach.js): stepping onto a town's stop in the Wilds
  // boards it, once until the player steps off (state.coachHold): the menu
  // of the towns down its roads, or the coachman says why not.
  if (wildsWorld && state.wilds) {
    const stop = tickCoach(state)
    if (stop) { boardCoach(stop.town); if (phase !== PHASE.PLAYING) return }
  }
  if (pocketRun?.town && !state.cave && onStop(state, pocketRun)) coachSays(null, COACH_LINE)

  // Key pickup — walk onto the key the boss dropped
  const keyIdx = !onFoot ? -1 : state.entities.findIndex(e => e.type === 'key' && e.x === player.x && e.y === player.y)
  if (keyIdx !== -1) {
    state.entities = state.entities.filter((_, i) => i !== keyIdx)
    state.hasKey = true
    speak(state, 'You picked up the key!')
    sfx(state, 'key-pickup')
  }

  // Wild mushrooms: walk-onto pickup into the sack
  const shroomIdx = !onFoot ? -1 : state.entities.findIndex(e => e.type === 'wild_mushroom' && e.x === player.x && e.y === player.y)
  if (shroomIdx !== -1 && grantContents({ type: 'mushroom' })) {
    state.entities = state.entities.filter((_, i) => i !== shroomIdx)
    persistIfSurface()
  }

  // Rite triggers: walking onto the ring mid-trance starts the ceremony there
  // and then. Otherwise the call comes on its own once the minute is up.
  if (tickTrance(player, delta) === 'call') answerTheCall()
  const trigger = onFoot && state.entities.find(e => e.type === 'talent_trigger' && e.x === player.x && e.y === player.y)
  if (trigger && (!trigger.garb || !ownsGarb(player, trigger.garb)) && riteConditionMet(trigger.rite, state)) {
    beginRite(trigger.garb)
  }

  // Exit door — open and descend with the key, otherwise it stays locked
  const exitDoor = state.entities.find(e => e.type === 'door' && e.isExit && e.x === player.x && e.y === player.y)
  if (exitDoor) {
    if (state.hasKey) {
      exitDoor.opening = true; exitDoor.frame = 3
      state.hasKey = false
      if (state.cave) exitCave()
      else descendLevel()
      return
    }
    if (throttledThink('locked', 'The door is locked — defeat the boss for its key.')) sfx(state, 'door-locked')
  }

  // Victory: walk onto the treasure the final boss dropped
  const treasureIdx = state.entities.findIndex(e => e.type === 'treasure' && e.x === player.x && e.y === player.y)
  if (treasureIdx !== -1) { state.gameOver = true; endRun(true); return }

  // Fountain toggle (F key — player must stand on basin tile)
  if (!bound && input.interact) {
    keys['f'] = false; keys['F'] = false
    const basin = state.entities.find(e =>
      e.type === 'prop' && e.isFountainBasin && e.x === player.x && e.y === player.y
    )
    // facing one of Päivölä's mirrors, the key turns it
    const sun = !basin && state.cave?.label?.startsWith('house:') ? tickSunroom(state, { interact: true }) : null
    if (sun) { onSunroom(sun); return }
    const sign = basin ? null : signNearby(state.signs, player.x, player.y)
    const npc = (basin || sign) ? null : nearestPeacefulNpc(state)
    // someone with a part of the Sampo's story to tell tells it; anyone else says their line
    // (and a traveller who names a town has the map pencil it in)
    if (npc?.hears && state.wilds && wildsWorld && hear(wildsWorld, npc.hears)) persistRun()
    // (and someone who trades opens their menu: systems/coin.js)
    if (npc) { if (!startTelling(state, npc, townWorld()) && !openTrade(npc)) interactNpc(state, npc); return }
    if (sign) { openSign(sign); return }
    if (basin) {
      basin.flowing = !basin.flowing
      basin.propType = basin.flowing ? 'prop_fountain_full' : 'prop_fountain_empty'
      if (!basin.flowing) basin.fountainTime = 0
      const wall = state.entities.find(e =>
        e.type === 'prop' && e.isFountainWall && e.x === basin.pairX && e.y === basin.pairY
      )
      if (wall) {
        wall.flowing = basin.flowing
        wall.propType = wall.flowing ? 'prop_gargoyle_flow' : 'prop_gargoyle_dry'
        if (!wall.flowing) wall.fountainTime = 0
      }
      // Overworld gate fountains: all of a gate's gargoyles flowing opens it.
      const gate = state.gates?.[basin.gateId]
      const wasOpen = gate?.open
      updateGates(state)
      if (gate && !wasOpen && gate.open) {
        // basin.gateId is a POI label ("cave 1") that repeats across overworld
        // maps — qualify with the map so opening one map's gate doesn't
        // suppress the same-labeled gate's toast on another map.
        const gateId = `${state.level}:${basin.gateId}`
        if (firstTime(meta.gateToastsSeen, gateId)) {
          window.saveAPI.saveMeta(meta)
          queueToast(state, { title: 'A new area opens!', lines: ['Water flows — the vined gate grinds open.'] })
        }
        sfx(state, 'gate-open')
        persistRun()
      }
    }
  }

  // what strikers owe for their blows (the Crown of Thorns, the Spiked Shield: systems/reprisal.js)
  if (landReprisals(state, (e, d) => hurtEntity(e, d, { via: 'dot', hitCue: 'melee-hit' }))) cullEntities()
  // The fight (systems/hero-step.js): the cooldowns and the gear's clocks,
  // then the swing, the cast or the shot
  heroFight(state, player, input, delta, heroHooks, moved)
  // Space let go where the fight code asked for it (an auto-release), in the
  // frame it asked, as it always was
  keyboardRelease(keys, player)

  // Projectiles: movement, walls, pierce/fork/chain, shields and every hit
  // resolve in systems/projectiles.js — game.js only lends it the hooks.
  stepProjectiles(state, delta, projectileHooks)

  // Lingering fireball flames — tick everyone standing in them. A zone a
  // member of the party lit burns that member and nobody else of the party;
  // one nobody's key is on burns the driven member, as ever (memberOf). A
  // zone a helper lit burns none but the party's foes (sparedBy).
  // A zone a foe left (the dragon's, `hostile`) burns every member standing
  // in it (partyBodies), and opens nothing.
  if (state.fireZones?.length) {
    const snap = npcSnapshot()
    const foesBefore = plainFoes()
    const fz = updateFireZones(state.fireZones, state.entities, z => z.hostile ? partyBodies(state) : memberOf(state, z.by), delta, { hurt: hurtEntity, spares: sparedBy, as: asMaker, opens: z => !z.hostile && isDriven(state, memberOf(state, z.by)) })
    state.fireZones = fz.zones
    state.entities = fz.entities
    creditBurned(foesBefore)
    cullEntities()   // as after a burst: a champion burned dead leaves the list before the enemy loop
    npcsStruckSince(snap)
    // (the Ember Boots: fire does not burn the wearer)
    for (const { hero, damage } of fz.burns) if (!wornPower(hero, 'ember')) damagePlayer(state, damage, 'dot', null, hero)
  }

  // Bramble patches: root what walks in, bleed what stays. Same hit path as
  // the projectiles, so a kill here culls like any other. A patch a member
  // cast bleeds as its maker (their key on the struck, so a shock or venom
  // already on it stays theirs), and a helper's spares all but the party's foes.
  if (state.zones?.length) {
    tickZones(state, delta, { hurt: (e, dmg) => hurtEntity(e, dmg, { via: 'spell' }), spares: sparedBy, as: asMaker })
    cullEntities()
  }

  // Call Lightning: unconditional by contract — the tick also counts the
  // weather layer's strike-light down, so skipping it on a quiet frame would
  // leave a night map lit as day. It early-outs on its own when idle. A mark
  // strikes as its maker, and a helper's spares all but the party's foes.
  const sky = tickLightning(state, delta, { hurt: hurtEntity, spares: sparedBy, as: asMaker })
  if (sky.struck) cullEntities()
  state.flash = Math.max(0, (state.flash ?? 0) - delta)

  // Blink's afterimages fade over BLINK_DUR and then stop being drawn.
  if (state.blinkTrail) {
    state.blinkTrail.t += delta
    if (state.blinkTrail.t >= BLINK_DUR) state.blinkTrail = null
  }

  // The tribes (systems/tribes.js): their grudges run down, every member is
  // at peace or not for this frame's loop, and the peaceful greet the hero.
  tickTribes(state, delta)

  // Enemy AI — iterate a snapshot so wizard summons don't re-enter this frame
  state.entities = tickDying(state.entities, delta)
  for (const e of [...state.entities]) {
    // Slow/root/freeze count down for everything a spell can catch — hostile
    // villagers included, whose brain runs inside updateNpc below.
    tickStatus(e, delta)
    // The Wilds: whatever is far from the player sleeps — nine pieces of
    // monsters and villagers thinking at once is more than the frame affords.
    // (and so on the Kalevanlinna map)
    if ((wildsWorld || pocketRun?.life) && (!state.cave || state.cave.land) && e.maxHp !== undefined && asleep(e, player)) continue
    // Ukonvasara's shock: a stroke a second, drawn as a short bolt onto the
    // enemy. Kills are culled with the rest of the frame's dead below. It and
    // the afflictions tick as the member who struck the foe last (`struckBy`).
    if (e.shock) {
      const { strokes } = withMaker(state, e.struckBy, () => tickShock(e, delta, { hurt: hurtEntity }))
      if (strokes) {
        state.arcs.push({ x0: e.px, y0: e.py - 28, x1: e.px, y1: e.py, t: 0, dur: HAMMER.arcLife })
        sfx(state, 'crackle', { px: e.px, py: e.py })
      }
    }
    // Venom, fire and sleep that gear left on it (systems/afflict.js): a
    // stroke is the hero's damage, by no blade (`via: 'dot'`).
    if (e.dots || e.asleep) withMaker(state, e.struckBy, () => tickAfflictions(e, delta, { hurt: (x, dmg) => hurtEntity(x, dmg, { via: 'dot', hitCue: null }) }))
    // The rest of its step runs as the member of the party it goes for
    // (systems/party-aim.js); alone, or going for the driven member, as ever.
    const aim = aimFor(state, e, delta)
    // what a story creature or the city's man shoots in its step flies for
    // the driven member alone (projectileHooks.heroes)
    const shots = state.projectiles.length
    // (state.striker names the foe whose step runs, for a blow that names only a position: player-damage.js attackerOf)
    state.striker = e
    try {
      if (aim === state.player) stepFoe(e, delta)
      else withHero(state, aim, () => stepFoe(e, delta))
    } finally { state.striker = null }
    markLeadOnlyShots(state, e, shots)
    openOnShots(state, e, shots)
    stampShots(state, e, shots)
  }

  // Advance fountain animation timers
  for (const e of state.entities) {
    if (e.type === 'prop' && e.flowing) {
      e.fountainTime = (e.fountainTime ?? 0) + delta
    }
    if (e.type === 'wild_mushroom') e.hueT = (e.hueT ?? 0) + delta
  }

  tickArcs(state, delta)
  // rain, sand in the face (the antlion's throw) and a sting's poison wear off on every member
  settleBodies(state, delta)
  // Advance Maunonmiekka shockwave rings
  if (state.shockwaves?.length) {
    state.shockwaves = state.shockwaves
      .map(w => ({ ...w, t: w.t + delta }))
      .filter(w => w.t < w.dur)
  }

  // Advance floating item arcs
  for (const e of state.entities) {
    if (e.type !== 'floating_item') continue
    e.progress = Math.min(1, e.progress + delta / e.duration)
    const t = e.progress
    const arcH = TILE_SIZE * 1.5
    e.px = e.startPx + (e.targetPx - e.startPx) * t
    e.py = e.startPy + (e.targetPy - e.startPy) * t - arcH * 4 * t * (1 - t)
  }

  // Campfires burn out after a minute.
  const fires = tickCampfires(state.entities, delta)
  eachBody(state, () => tickBlueRest(state, delta))
  tickTune(state, delta)
  state.entities = fires.entities
  for (const f of fires.expired) sfx(state, 'campfire-out', { px: f.px, py: f.py })

  // Walk animation — player + humanoid enemies (guard, wizard); none for the
  // hero sitting on the coach
  if (onFoot) tickWalk(player, delta)
  tickFeedback(state.feedback, delta)
  if (!state.cave && tickCaveInstances(state, delta)) persistRun()
  for (const e of state.entities) {
    if (e.type === 'guard' || e.type === 'wizard' || (e.type === 'npc' && NPC_SPECIES[e.species]?.walker)) tickWalk(e, delta)
  }

  // The party (systems/party-faint.js): a member at 0 health faints, and if
  // it was the driven one the next one standing takes over (so state.player
  // may be another member from here on); the fainted wake once the fight is
  // over. Outside any lens, which would undo a hand-over.
  if (state.party) { faintFallen(state); tickWake(state, delta) }
  // Player death (in a party, all three down): in Adventure it is a setback —
  // wake at the village spawn, everyone on their feet; in the dungeon rush it
  // ends the run as ever.
  if (state.party ? allDown(state) : player.hp <= 0) {
    // (in a party the last one to faint played it a moment ago: systems/party-faint.js faint)
    if (!state.party) sfx(state, 'player-death')
    // he dies a man, and the tribes he wronged hold it against him no longer
    // (systems/hex.js, systems/tribes.js)
    clearHex(player)
    clearWrath(state)
    const surfaceLevel = state.cave ? state.cave.surface.level : state.level
    const mapData = mapDataFor(surfaceLevel)
    if (mapData?.wilds) {
      // The Wilds: wake in the last village visited, the window rebuilt
      // around it. A cave died in is abandoned unstored, as in Adventure.
      resetNpcs(activeSave)
      npcDirty = false
      if (state.cave?.land) sendHome(state)   // (who stands outside it stays there: endless/session.js)
      state = adventureRespawn(state, { x: state.player.x, y: state.player.y })
      reviveParty(state)
      const village = wildsRespawn(state, wildsWorld, wildsHooks)
      arriveTales(state, wildsWorld, taleHooks, { fresh: true })
      arriveCity(state, wildsWorld, cityHooks, { fresh: true })
      clearCrime(state)   // Kalevanlinna forgets: no warning, no wanted, no stocks
      state.npcWrath = false
      persistRun()
      queueToast(state, { title: `You awaken in ${village?.name ?? 'the village'}…`, lines: ['The dark took its toll — but you are alive.'] })
      return
    }
    if (pocketRun?.life) {
      // The Kalevanlinna map: wake by the last blue fire they stood at.
      const laid = laidIndoors(state)
      state = adventureRespawn(state, { x: state.player.x, y: state.player.y })
      reviveParty(state)
      adoptLead(state)   // (before they are set down: the one who wakes is the member they follow)
      layBefore(laid)   // (while the party is on the city's map still)
      const line = wakeParty(state, pocketRun, pocketRun.life)
      if (pocketRun.town) arriveTown(state, pocketRun, cityHooks)
      landThings(state, pocketRun)
      releaseAllKeys()   // nothing pressed as they fell acts as they wake
      queueToast(state, { title: line, lines: [] })
      return
    }
    if (mapData && !mapData.pocket) {
      resetNpcs(activeSave)
      npcDirty = false
      state = adventureRespawn(state, mapData.playerSpawn)
      reviveParty(state)
      respawnNpcs()
      persistRun()
      const wakeTitle = runMode === 'timewarp' ? 'You awaken where you fell asleep…' : 'You awaken back in Aspengrove…'
      queueToast(state, { title: wakeTitle, lines: ['The dark took its toll — but you are alive.'] })
      return
    }
    state.gameOver = true
    endRun(false)
  }

  // Boss gating: remember the living boss's tile; when it dies, materialize the exit
  if (state.gameOver) return
  if (countBosses(state.entities) > 0) {
    const boss = state.entities.find(e => e.isBoss)
    // (only a tile the hero can stand on: the key or the treasure is dropped
    // here and picked up by stepping on it, and the dragon in the air passes over walls)
    const under = state.map[boss.y]?.[boss.x]
    if (!state.lastBossTile || (under && isWalkable(under.tile, under))) state.lastBossTile = { x: boss.x, y: boss.y }
    state.lastBossType = boss.type
  } else if (state.lastBossTile && !state.dropSpawned) {
    // A cave boss always drops the key home — the campaign-ending treasure
    // belongs to Dungeon Rush's final depth alone.
    const isFinal = !state.cave && state.level >= FINAL_DEPTH
    const cfg = LEVEL_CONFIG.find(c => c.depth === state.level) ?? LEVEL_CONFIG[LEVEL_CONFIG.length - 1]
    state.entities.push(spawnBossDrop(state.lastBossTile, isFinal, cfg.weapons))
    state.dropSpawned = true
    sfx(state, 'boss-death', { px: state.lastBossTile.x * TILE_SIZE + TILE_SIZE / 2, py: state.lastBossTile.y * TILE_SIZE + TILE_SIZE / 2 })
    const bossType = state.lastBossType
    // a captive bound in this cave (systems/party-join.js) is pointed at: a
    // line of the toast, or the banner in place of the key's (one line fits)
    const cue = holdsCaptive(state.entities) ? PARTY.captiveCue : null
    if (bossType && !meta.bossToastsSeen.includes(bossType)) {
      meta.bossToastsSeen.push(bossType)
      window.saveAPI.saveMeta(meta)
      queueToast(state, { title: isFinal ? 'The dragon falls!' : 'The boss falls!', lines: [isFinal ? 'Treasure gleams…' : 'It drops a key.', ...(cue ? [cue] : [])] })
    } else {
      announce(state, cue ?? (isFinal ? 'The dragon falls — treasure gleams!' : 'The boss drops a key!'))
    }
    // Garb falls where bosses fall: the cyclops always carries the plate,
    // and the first dungeon cleared on a map with a MAP_CLEAR_GARB entry
    // leaves that garb. Neither drops for a body that already owns it.
    const drops = [BOSS_DROP_GARB[bossType]]
    if (state.cave) drops.push(MAP_CLEAR_GARB[mapDataFor(state.cave.surface.level).name])
    // (the cyclops's helm and cuirass fall with its tabard, and only then)
    const pieces = !ownsGarb(state.player, BOSS_DROP_GARB[bossType]) ? BOSS_DROP_WORN[bossType] ?? [] : []
    for (const ot of new Set(drops.filter(Boolean)))
      if (!ownsGarb(state.player, ot)) spawnGarbDrop(state.lastBossTile, ot)
    for (const key of pieces) spawnGarbDrop(state.lastBossTile, null, makeWornContents(key))
    if (state.cave) {
      const mapData = mapDataFor(state.cave.surface.level)
      const before = isMapComplete(activeSave.progress, mapData)
      markCleared(activeSave.progress, mapData.name, state.cave.label)
      if (!before && isMapComplete(activeSave.progress, mapData)) state.cave.mapJustCompleted = true
      persistRun()
    }
  }

  // Advance in-flight enemy melee attacks (windup → strike → swing)
  for (const e of state.entities) stepEnemyAttack(e, state, delta)

  // Resolve knockback slides after AI has moved everything this frame.
  // An overcharged gust (or the Maunonmiekka shockwave) can flag a slam:
  // a one-shot wall-collision hit, applied only to enemies.
  for (const e of state.entities) {
    const slam = stepKnockback(e, delta, (px, py) => canMoveTo(map, px, py, ENEMY_HALF))
    if (slam && isHittable(e) && !spellSpares(e) && !(e.type === 'wizard' && e.shieldTimer > 0)) {
      // A registry creature's damage goes through its hook (hurtEntity), so a
      // slam that kills it still records the kill the way a blow would —
      // otherwise a Gust could delete the standing elk and stall its quest.
      if (CREATURE_HIT[e.type] && getMonsterDef(e.type)) { hurtEntity(e, slam.damage, { source: 'slam' }); continue }
      e.hp -= slam.damage
      e.inCombat = true
      npcStruck(e)
      addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${slam.damage}`, kind: 'dealt' })
      sfx(state, e.hp <= 0 ? deathCue(e) : 'wall-slam', { px: e.px, py: e.py })
    }
  }
  cullEntities()
  // (whoever is driven now: a faint above may have handed control on)
  eachBody(state, h => stepKnockback(h, delta, (px, py) => canMoveTo(map, px, py, PLAYER_HALF)))

  // Flush NPC deaths and wrath. It has to sit after the cull above, because
  // recordNpcState reads `dead` as "declared id with no entity left".
  // (The Wilds keeps no per-map npc record — its dead are in the piece
  // records — so there a struck animal is no reason to write the save; nor
  // is it on the Kalevanlinna map, where life.js sees who is gone.)
  if (npcDirty && !state.cave && mapDataFor(state.level)) { npcDirty = false; if (runMode !== 'wilds' && runMode !== 'pocket') persistRun() }
  if (pendingDrops.length) { state.entities.push(...pendingDrops); pendingDrops = [] }
  if (pendingOut) {
    const out = pendingOut; pendingOut = null
    if (state.cave && struckInBuilding(state)) {
      for (const e of out.hit) spareStruck(state, e)
      exitCave()
      violenceUnseen(state, { killed: out.killed })
      announce(state, 'Out!')   // said to the player: replaces "You step back out."
    }
  }

  // In an endless land (renderer/endless/session.js) the land is laid anew
  // round the hero as he goes, and the tile cache moves along as it does when
  // the Wilds re-centre. After everything that reads the map, and in the frame
  // a tree falls: its ground is trodden before it is drawn, so it is drawn once.
  if (!state.cave && state.coves?.length) makeAhead(state, { world: wildsWorld, seed: randomSeed, view: halfScreen() })
  if (state.cave?.land) {
    const moved = tickLand(state, { buildEntities, fog: landFog() })
    if (moved) renderer.rekeyTiles(moved.was, state.map, moved.dx, moved.dy)
    if (saveDue(state, delta)) persistRun()
  }

  // The Kalevanlinna map is written down when something was won or lost for good, and now and then (pocket/life-save.js).
  if (pocketRun?.life && kalevaDue(pocketRun.life, delta)) keepKaleva()

  // Hit flashes fade out over their HIT_LIFE (they used to be wiped here,
  // before the render ever drew them)
  ageHitEffects(state, delta)

  // Tier-A toasts: open one pausing panel per frame; the rest stay queued.
  const pending = drainToasts(state)
  if (pending.length) { openToast(pending[0]); state.feedback.toasts.push(...pending.slice(1)) }
}

// One enemy's step in a frame, past its status, its sleep in the Wilds, the
// hammer's shock and its afflictions (update()'s enemy loop). In a party it
// runs under the lens, `state.player` being the member the enemy goes for
// (systems/party-aim.js aimFor), so `player` is read from `state` here and
// is not update()'s driven member.
function stepFoe(e, delta) {
  const { player, map } = state
  // updateNpc drives peaceful AND hostile NPCs (the hostile ones run the
  // enemy brain inside their attack_hostile goal) — never both paths.
  if (e.type === 'npc') { updateNpc(e, state, delta); return }
  if (bench?.isFrozen(e)) return
  if (e.dying > 0) { if (getMonsterDef(e.type)) updateMonsterPose(e, delta); return }
  // (its hook never reads a stun, but one a gust or a quake left on it must still run down, or its stars stay for good)
  if (isStoryCreature(e)) { if (e.stunTimer > 0) e.stunTimer -= delta; CREATURE_UPDATE[e.type]?.(e, state, delta); updateMonsterPose(e, delta); return }
  // One of a tribe at peace (systems/tribes.js): its hook and its pose,
  // and no brain, no swing, whatever drives it when it is wronged.
  if (e.peaceful && getMonsterDef(e.type)) { CREATURE_UPDATE[e.type]?.(e, state, delta); updateMonsterPose(e, delta); return }
  if (!isEnemy(e)) return

  // (a shore crab's claws open: systems/monsters/rantarapu.js)
  if (e.stunTimer > 0) { e.stunTimer -= delta; if (e.claws) e.grabState = null; return }
  if (e.type === 'cyclops')    { updateCyclops(e, state, delta);    return }
  if (e.type === 'wizard')     { updateWizard(e, state, delta);     return }
  // (a holder names the member it caught in this step: systems/party-aim.js pinHold)
  if (e.type === 'crab')       { updateCrab(e, state, delta); pinHold(state, e); return }
  if (e.type === 'dragon_boss') { updateDragonBoss(e, state, delta); return }

  e.damageCooldown = Math.max(0, e.damageCooldown - delta)
  const dist = Math.hypot(e.px - player.px, e.py - player.py)
  const canMove = e.type !== 'dragon' || e.breathState === 'idle'
  const prevPx = e.px
  if (canMove) act(e, state, delta, updateBrain(e, state, delta))
  if (getMonsterDef(e.type)) { updateMonsterPose(e, delta); CREATURE_UPDATE[e.type]?.(e, state, delta); pinHold(state, e) }
  const movedX = e.px - prevPx
  if (Math.abs(movedX) > 0.1) e.facing = movedX > 0 ? 'east' : 'west'

  // Dragon fire breath state machine
  if (e.type === 'dragon') {
    e.breathTimer = Math.max(0, e.breathTimer - delta)

    if (e.breathState === 'idle') {
      if (e.breathTimer <= 0 && dist < DRAGON_SHOOT_RANGE &&
          hasLineOfSight(map, e.y, e.x, player.y, player.x)) {
        e.breathState = 'charge'
        e.breathTimer = DRAGON_CHARGE_DUR
        e.breathProgress = 0
      }

    } else if (e.breathState === 'charge') {
      e.breathProgress = 1 - e.breathTimer / DRAGON_CHARGE_DUR
      if (e.breathTimer <= 0) {
        e.breathState = 'exhale'
        e.breathTimer = DRAGON_EXHALE_DUR
        e.breathProgress = 0
        e.breathAngle = Math.atan2(player.py - e.py, player.px - e.px)
        e.breathParticles = []
        e.breathDamageAcc = 0
      }

    } else if (e.breathState === 'exhale') {
      e.breathProgress = 1 - e.breathTimer / DRAGON_EXHALE_DUR

      // Damage: 3 HP/sec while player is inside cone
      const dx = player.px - e.px, dy = player.py - e.py
      const playerDist = Math.hypot(dx, dy)
      if (playerDist < DRAGON_SHOOT_RANGE && playerDist > 0) {
        let angleDiff = Math.atan2(dy, dx) - e.breathAngle
        while (angleDiff >  Math.PI) angleDiff -= 2 * Math.PI
        while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI
        if (Math.abs(angleDiff) < DRAGON_CONE_HALF) {
          e.breathDamageAcc += 3 * delta
          while (e.breathDamageAcc >= 1) {
            damagePlayer(state, 1, 'dot')
            e.breathDamageAcc -= 1
          }
        }
      }

      // Spawn 5 particles per frame
      for (let i = 0; i < 5; i++) {
        const a = e.breathAngle + (Math.random() - 0.5) * DRAGON_CONE_HALF * 2
        const spd = 1.5 + Math.random() * 2
        const d = 8 + Math.random() * 50
        e.breathParticles.push({
          x: e.px + Math.cos(a) * d, y: e.py + Math.sin(a) * d,
          vx: Math.cos(a + (Math.random() - 0.5) * 0.6) * spd,
          vy: Math.sin(a + (Math.random() - 0.5) * 0.6) * spd,
          heat: 5 + Math.random() * 3, life: 1,
          decay: 0.04 + Math.random() * 0.06,
        })
      }

      // Advance and cull particles
      e.breathParticles = e.breathParticles
        .map(p => ({ ...p,
          x: p.x + p.vx, y: p.y + p.vy,
          vx: p.vx + (Math.random() - 0.5) * 0.2,
          vy: p.vy + (Math.random() - 0.5) * 0.2,
          life: p.life - p.decay,
          heat: Math.max(1, p.heat - 0.06),
        }))
        .filter(p => p.life > 0)

      if (e.breathTimer <= 0) {
        e.breathState = 'idle'
        e.breathTimer = DRAGON_BREATH_COOLDOWN
        e.breathParticles = []
      }
    }
  }

  // Ranged attack — spider (medium) only; dragon uses breath
  const isShooter = e.type === 'monster' && e.variant === 'medium'
  if (isShooter && e.shootCooldown !== undefined) {
    e.shootCooldown = Math.max(0, e.shootCooldown - delta)
    if (e.shootCooldown <= 0 && !homing(e) && dist < SPIDER_SHOOT_RANGE && dist > CONTACT_RANGE && hasLineOfSight(map, e.y, e.x, player.y, player.x)) {
      e.shootCooldown = SPIDER_SHOOT_COOLDOWN
      const len = dist || 1
      const speed = 150
      const dmg = 1
      const color = '#a855f7'
      state.projectiles.push({
        px: e.px, py: e.py,
        dx: ((player.px - e.px) / len) * speed,
        dy: ((player.py - e.py) / len) * speed,
        damage: dmg, friendly: false,
        maxDist: SPIDER_SHOOT_RANGE, distTraveled: 0, color,
      })
    }
  }

  // Contact melee — weapon framework (damage/range/cooldown from the enemy's weapon)
  if (!(e.stunTimer > 0)) tryStartEnemyAttack(e, state)
}

// The land the hero stands on in the Wilds (session.js landOf: desert, the
// gentle ring, Kalevanlinna's ground, a village), asked again only when his
// world tile changes.
let heroLandAt = null
function heroLand() {
  const { X, Y } = toWorld(wildsWorld.origin, state.player.x, state.player.y)
  if (heroLandAt?.X !== X || heroLandAt.Y !== Y || heroLandAt.world !== wildsWorld) {
    heroLandAt = { X, Y, world: wildsWorld, ...landOf(wildsWorld, X, Y) }
  }
  return heroLandAt
}
// How far the hero sees out of doors in the Wilds now (wilds/storm.js).
const wildsSight = () => sightHere(state, heroLand())
// The fog of war in the Wilds out of doors, and on the Kalevanlinna map: off on
// a phone (a coarse pointer), the user's call 2026-12-14; dungeons, caves and
// houses keep theirs.
// `?fog=on|off` decides it on any device. Set in init().
let wildsFog = true
const landFog = () => wildsFog || !holdsStill(renderer.viewW, renderer.viewH)   // (in an endless land: endless/session.js)
// cells past the screen's edge counted in sight with no fog (the camera lags
// the hero a little, and a tall creature stands below its top)
const OPEN_SIGHT_MARGIN = 4
// sight with no fog: the whole map explored, the screen with a margin in sight
const seeOpen = () => maybeComputeOpenSight(state.map, state.player, Math.ceil(renderer.viewW / (2 * TILE_SIZE)) + OPEN_SIGHT_MARGIN,
  Math.ceil(renderer.viewH / (2 * TILE_SIZE)) + OPEN_SIGHT_MARGIN)

// Where the map lies in the world, for the scenery (scenery/place.js): out of
// doors in the Wilds a tree stands by its world tile, so it stays put when the
// window re-centres; in an endless land by that land's own; and in the pocket a
// cell of a gate's box stands where its outside cell does (`offAt`), so a tree
// carried over is the same tree on both maps.
function sceneryPlace() {
  if (state.cave?.land) return { offX: state.cave.land.ox, offY: state.cave.land.oy, seed: state.cave.land.scenery }
  if (state.cave || !mapDataFor(state.level)) return null
  if (state.wilds && wildsWorld?.origin) return { offX: wildsWorld.origin.wx * PIECE, offY: wildsWorld.origin.wy * PIECE, seed: wildsWorld.seed }
  if (state.pocket && pocketRun) return { offX: 0, offY: 0, seed: pocketRun.seed ?? POCKET_SEED, offAt: sceneryAt(pocketRun) }
  return null
}

function render() {
  // Open country sees almost twice as far as a dungeon or cave — 14 tiles
  // matches the audio falloff edge, so what you hear you can usually see.
  // Open-map surfaces see the whole radius; dungeons, caves and interiors
  // keep line of sight.
  const surface = !state.cave && !!mapDataFor(state.level)
  renderer.sceneryWorld = sceneryPlace()
  // (the Kalevanlinna map's own dead trees and copper, on its four maps alone)
  renderer.mapScenery = renderer.sceneryWorld && state.pocket && state.level === KALEVA_DEPTH ? KALEVA_SCENERY : null
  // (and the ground of its strand, as the sea stands)
  if (renderer.mapScenery) {
    pocketRun.bedsOn ??= bedsOn(pocketRun)
    renderer.beds = { paint: paintBeds, field: pocketRun.bedsOn, key: pocketRun.regions.strand.tide.level }
  } else renderer.beds = null
  if (surface && !bench && state.wilds && wildsWorld?.origin) {
    // The Wilds out of doors see by the dune rule: the whole radius but what
    // lies behind a dune crest, further in desert country, and the landmarks
    // out to BEACON_RANGE (wilds/desert.js); a sandstorm closes both in
    // (wilds/storm.js).
    // On a phone there is no fog of war out of doors (wildsFog).
    if (!wildsFog) seeOpen()
    else {
      const { radius, far } = wildsSight()
      // (the Owl-feather Hood sees further in the dark: systems/worn.js)
      maybeComputeFOV(state.map, state.player, radius + sightBonus(state.player, darkNow()), { los: 'dunes', far })
    }
  } else if (surface && !bench && state.pocket && state.level === KALEVA_DEPTH && pocketRun) {
    // The Kalevanlinna map sees as the Wilds does in the country he stands in
    // (wilds/storm.js sightNow, its rule), which differs for desert alone: none
    // of its countries is desert (pocket/kaleva-session.js landAt), so never.
    // But on its strand he sees further (pocket/kaleva-tide.js strandSight).
    // And with no fog on a phone, as there.
    if (!wildsFog) seeOpen()
    else {
      const { far } = sightNow(state, false), radius = Math.floor(pocketRun.sight ?? SIGHT.base)
      maybeComputeFOV(state.map, state.player, radius + sightBonus(state.player, darkNow()), { los: 'dunes', far })
    }
  } else if (surface && !bench && state.pocket) {
    // The pocket sees by the dune rule too: 20 tiles standing on desert
    // ground, 14 elsewhere. It reads the cell, so a gate's copy answers as
    // the outside did.
    const skin = state.map[state.player.y]?.[state.player.x]?.skin ?? ''
    const radius = /^ow_(sand|hardpan|dune|pave_sand)/.test(skin) ? SIGHT.desert : SIGHT.base
    maybeComputeFOV(state.map, state.player, radius + sightBonus(state.player, darkNow()), { los: 'dunes', far: BEACON_RANGE })
  } else if (state.cave?.land && !landFog()) {
    seeOpen()
  } else if (state.cave?.land) {
    // (an endless land is out of doors: one sees over the trees)
    maybeComputeFOV(state.map, state.player, landSight(sightBonus(state.player, darkNow())), { los: 'dunes' })
  } else {
    // The bench lights its whole arena: the monster spawns 11 tiles out and
    // its wind-ups must read from across the room.
    maybeComputeFOV(state.map, state.player, (bench ? 40 : surface ? 14 : 8) + sightBonus(state.player, darkNow()) + glowSight(state), { los: !surface })
  }
  const fx = riteVisuals(state)
  // the clock the frame's own motion runs on (the drift, the flicker)
  const now = performance.now() / 1000
  if (state.weather) state.weather.look = underRoof(state) ? null : moonlit(weatherLook(state, activeSave), state.ebb)
  // What the light pass lights (systems/light.js). For this frame only: it
  // holds the hero himself (his light's carrier), so it goes again once drawn,
  // and no copy of the state (a cave's kept surface, a new level, a save) carries it.
  state.light = lightLook(state, { bench: !!bench, t: now, mode: lightMode })
  // a house is framed whole in the window when it fits
  const frame = state.cave?.label?.startsWith('house:') ? { w: state.map[0].length * TILE_SIZE, h: state.map.length * TILE_SIZE } : null
  // the driven member, or on the way to them after a switch (systems/party.js)
  // (or out over the sea, while it draws back)
  renderer.updateCamera(state.ebb ? eyeOf(state.ebb) : cameraPoint(state), state.shake ?? 0, fx, frame)
  // and the view of a hero in his cups drifts (systems/tavern.js)
  const drift = sway(state.player, now)
  renderer.camX += drift.dx; renderer.camY += drift.dy
  renderer.render(state, fx)
  if (pocketRun?.debug && state.pocket) drawPocketDebug(renderer.ctx, pocketWhere(state, pocketRun), pocketRun.topology)
  state.light = null
  bench?.drawOverlay(renderer.ctx, state, renderer)
  updateHUD(state)
  // the corner minimap: out of doors in the Wilds, where there is a keyboard;
  // a sandstorm turns it to haze
  // (in an endless land it stays as it was where he went in)
  const hero = underRoof(state) ? null : heroOnMap()
  updateMinimap(wildsWorld, hero, settings.minimap && !coarsePointer(), { haze: mapHazed(state) })
  if (hero && mapHero(state, hero)) lastOnMap = hero
  // the bark, on a phone too
  updateBark(pocketRun, pocketRun?.life, barkIs() && !underRoof(state) ? state.player : null, settings.minimap, now / 1000, { still: !!stillQuery?.matches })
}

function enterCave(entrance) {
  // A stored instance means the cave is exactly as it was left — killed
  // enemies dead, loot looted; cleared instances vanish on their reset timer
  // (tickCaveInstances), so missing here means generate fresh.
  const inst = state.caveInstances?.[entrance.label]
  // a bound captive waits in a Wilds cave's boss room until the Archer has joined
  const wanted = !!state.wilds && !state.party?.members.ranged
  if (inst) {
    state = buildCaveState(state, entrance, {
      map: inst.map, entities: settleCaptive(inst.entities, inst.map, inst.stairs, { wanted }), playerSpawn: inst.stairs, theme: inst.theme,
      dropSpawned: inst.dropSpawned, lastBossTile: inst.lastBossTile, hasKey: inst.hasKey,
    })
    // a cleared cave whose captive is still bound says so
    announce(state, inst.cleared ? (holdsCaptive(state.entities) ? PARTY.captiveWaiting : 'The cave lies silent.') : 'You descend into the dark…')
    sfx(state, 'descend')
    return
  }
  const depth = entrance.caveDepth
  const cfg = LEVEL_CONFIG.find(c => c.depth === depth) ?? LEVEL_CONFIG[1]
  let theme = DEPTH_THEMES.find(t => t.depths.includes(depth)) ?? DEPTH_THEMES[0]
  const { map, entitySpawns, playerSpawn } =
    generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures })
  decorateMap(map, rulesets[theme.ruleset])
  theme = dressLevel(map, depth, theme, entitySpawns)
  state = buildCaveState(state, entrance, {
    map, entities: settleCaptive(buildEntities(entitySpawns, map, depth), map, playerSpawn, { wanted }), playerSpawn, theme,
  })
  announce(state, 'You descend into the dark…')
  sfx(state, 'descend')
}

// Over into the land behind the cove or the thicket from where he stands, and out again
// onto the ground of the world he has stepped on; false if he has not. Everything he
// sees goes on as it was (endless/session.js crossOver, crossBack), so nothing is
// said of it: only of a wood where he saw a meadow (on no phone), and of a long way back.
function crossInto(into) {
  persistRun()   // the Wilds as they are left: no save made in there looks at them again
  const gone = into.endless === 'woods' && seesMeadow(into.cove, state.player.x, state.player.y, halfScreen())
  takeOver(crossOver(state, into, { world: wildsWorld, seed: randomSeed(), buildEntities, view: halfScreen() }))
  if (gone) throttledThink('cove', 'There was a meadow here. Now there are only trees.', 60)
}
function crossOut() {
  const back = crossBack(state, { view: halfScreen() })
  if (!back) return false
  const line = state.cave.land.folds ? leaveLine(state) : null
  takeOver(back)
  persistRun()
  if (line) announce(state, line)
  return true
}
const halfScreen = () => ({ w: renderer.viewW / (2 * TILE_SIZE), h: renderer.viewH / (2 * TILE_SIZE) })   // in cells
function takeOver({ state: next, was, dx, dy }) {
  state = next
  renderer.rekeyTiles(was, state.map, dx, dy, { another: sceneryPlace() })
}

// From anywhere in the Wilds to the world cell `foot(pieceAt)`; false if that cannot be.
function goToFoot(foot) {
  if (runMode !== 'wilds' || !state || state.cave || state.coachRide) return false
  const to = foot((wx, wy) => getPiece(wildsWorld, wx, wy))
  if (!to) return false
  enterWilds(state, wildsWorld, to, wildsHooks)
  arriveTales(state, wildsWorld, taleHooks, { fresh: true })
  arriveCity(state, wildsWorld, cityHooks, { fresh: true })
  if (state.party) seatFollowers(state)
  return true
}
// The `grove` cheat: to the foot of the thicket that leads into the endless wood.
const groveCheat = () => goToFoot(mouthFoot)
// The `cove` cheat: to the foot of the cove's gap, with a hatchet lying by it for one
// who has nothing to cut into its trees with. (By the thicket there lies one.)
function coveCheat() {
  if (!goToFoot(coveFoot) || !wantsHatchet(state.player)) return
  const { map, player: { x, y } } = state, at = [[x, y + 1], [x, y - 1], [x + 1, y]].find(([ax, ay]) => isWalkable(map[ay][ax].tile, map[ay][ax]))
  state.entities.push(...buildEntities([hatchetAt(...at)], map, 1))
}

// what the houses of this map are rolled from: the world's seed, or that of the Kalevanlinna map's town
const houseSeed = () => (wildsWorld && state.wilds ? wildsWorld : pocketRun?.town)?.seed ?? 0
// things laid down in a house of the Kalevanlinna map, before its door (pocket/kaleva-indoors.js laidIndoors)
const layBefore = laid => state.entities.push(...cityHooks.spawn(laid.map(thing => ({ kind: 'floating_pickup', ...thing }))))

// House doors reuse the cave transition wholesale — a stored instance means
// killed vermin stay dead and taken pickups stay taken; missing here means
// build the house behind the door (renderer/interior/): the same house every
// time, from the world's seed and the door, with a story house's things laid
// in when the door resolves to one. An instance stored by the old generator
// has no front door of its own and is built afresh. A Kalevanlinna door is
// built afresh at every visit and never kept: inside are exactly the people
// the town's schedules put there now (wilds/city/indoors.js). A door with a
// building laid by hand behind it (door.building: the church) opens onto its
// floors, peopled the same way.
function enterHouse(door) {
  // the crossroads inn (not the city's) is where a fall wakes from now on
  if (door.kind === 'inn' && !door.city && wildsWorld && state.wilds) wildsWorld.lastVillage = innWake(wildsWorld.origin, door)
  if (door.building) {
    const spec = cityBuildingSpec(state, door, houseSeed())
    enterBuilding(door, buildBuilding(spec.kind, { ...spec, strict: false }))
    return
  }
  const entrance = { x: door.x, y: door.y, caveDepth: INTERIOR_DEPTH, label: door.label }
  let inst = door.city ? null : state.caveInstances?.[door.label]
  let version = null
  const world = wildsWorld && state.wilds ? wildsWorld : null
  // a story house's things come from the map's episode, or in the Wilds from the tale whose place this is
  const storyEp = wildsWorld && state.wilds ? storyEpisode(wildsWorld, door) : state.episode
  const worldSeed = houseSeed()
  const story = storyEp?.houses?.[door.story] ?? null
  const owed = inst?.exit && inst.spawn ? storedSunroom(inst.map, inst.entities, { solved: !!world?.solved.has(door.label), looted: !!world?.looted.has(door.label) }) : null
  if (owed?.rebuild) inst = null
  if (inst?.exit && inst.spawn) {
    state = buildCaveState(state, entrance, {
      map: inst.map, entities: inst.entities, playerSpawn: inst.spawn, exit: inst.exit, theme: inst.theme,
      dropSpawned: inst.dropSpawned, lastBossTile: inst.lastBossTile, hasKey: inst.hasKey,
    })
    // a house kept from before there was coin: whoever trades there trades now
    markVendors(state.entities, houseSpec(door, { worldSeed, story }))
    if (owed?.reward) state.entities.push(sunRewardChest(owed.reward))
  } else {
    const spec = door.city ? cityHouseSpec(state, door, worldSeed) : houseSpec(door, { worldSeed, story })
    const house = generateInterior(spec, { solved: !!world?.solved.has(door.label), looted: !!world?.looted.has(door.label) })
    state = buildCaveState(state, entrance, {
      map: house.map, entities: buildEntities(house.entitySpawns, house.map, INTERIOR_DEPTH),
      playerSpawn: house.playerSpawn, exit: house.exit, theme: house.theme,
    })
    if (door.city) state.cave.city = true
    if (house.reward) state.entities.push(sunRewardChest(house.reward))
    version = house.version
  }
  announce(state, (version && VERSIONS[version]?.enter) || 'You step inside.')
  sfx(state, 'door-open', { px: state.player.px, py: state.player.py })
}

// A building of several floors (renderer/interior/floors.js), entered like a
// house. built = { floors: [{ id, map, entitySpawns, stairs, shut, playerSpawn?,
// exit? }], ground, theme }. Only the ground floor is the state's map; the
// others wait in state.cave.building with their own entities. Never kept as a
// cave instance: it is built afresh at every visit.
function enterBuilding(door, built) {
  const entrance = { x: door.x, y: door.y, caveDepth: INTERIOR_DEPTH, label: door.label }
  const floors = built.floors.map(f => ({
    id: f.id, map: f.map, entities: buildEntities(f.entitySpawns, f.map, INTERIOR_DEPTH),
    stairs: f.stairs, shut: f.shut, spawn: f.playerSpawn, exit: f.exit, ...(f.theme && { theme: f.theme }),
  }))
  const building = makeBuilding(floors, built.ground)
  const ground = building.floors.get(built.ground)
  state = buildCaveState(state, entrance, {
    map: ground.map, entities: ground.entities, playerSpawn: ground.spawn, exit: ground.exit, theme: built.theme,
  })
  state.cave.building = building
  state.cave.city = true
  announce(state, 'You step inside.')
  sfx(state, 'door-open', { px: state.player.px, py: state.player.py })
}

// Päivölä's reward: a chest in the alcove the light opened. What it holds is
// rolled when it appears, on the rung of the caves' best but one.
const SUN_LOOT_DEPTH = 4
function sunRewardChest(at) {
  const [chest] = buildEntities([{ kind: 'chest', x: at.x, y: at.y, contents: rollChestLoot(SUN_LOOT_DEPTH, Math.random, state.player) }], state.map, INTERIOR_DEPTH)
  return { ...chest, sunReward: true }
}

function onSunroom(result) {
  if (result === 'turned') { sfx(state, 'mirror-turn', { px: state.player.px, py: state.player.py }); return }
  // the light has reached the seed: the alcove is open, the reward waits in it
  // (unless it was taken before, in a visit a death has since rolled back)
  const world = wildsWorld && state.wilds ? wildsWorld : null
  if (!world?.looted.has(state.cave.label)) state.entities.push(sunRewardChest(state.cave.sun.alcove))
  if (world) { world.solved.add(state.cave.label); persistRun() }
  announce(state, 'The seed drinks the light, and a panel in the wall swings open.')
  sfx(state, 'sun-bloom', { px: state.player.px, py: state.player.py })
}

function exitCave() {
  const isHouse = state.cave.label.startsWith('house:')
  const mapJustCompleted = runMode === 'adventure' && !isHouse && state.cave.mapJustCompleted
  const next = nextMapDepth(state.cave.surface.level)
  const city = state.cave.city ? state.cave.label : null
  const { label } = state.cave, land = state.cave.land ? leaveLine(state) : null
  if (land) sendHome(state)
  // a Kalevanlinna house: whoever was struck down in it is out until tomorrow,
  // and nothing of it is kept (it is built afresh at the next visit)
  if (city) leaveCityHouse(state)
  // a follower in a grip is let go from both ends (systems/player-bind.js
  // releaseHolds): the holder stays behind in the stored cave, which the save
  // must still be able to write
  for (const k of followerKeys(state)) releaseHolds(state.party.members[k])
  const laid = pocketRun?.town ? laidIndoors(state) : []
  state = restoreSurface(state)
  layBefore(laid)
  if (city || land) delete state.caveInstances[label]
  persistRun()
  if (land) announce(state, land)
  else if (isHouse) {
    announce(state, 'You step back out.')
  } else if (mapJustCompleted) {
    announce(state, next ? 'The waystone stirs — the way onward is open.'
                         : 'The wilds are conquered — your adventure is complete!')
  } else announce(state, 'You emerge into the light.')
  sfx(state, 'emerge')
}

// Waystone travel: a fresh open map, the player carried over to its spawn.
function travelToMap(depth) {
  // The map being left still owns its npc record — write it before `state`
  // becomes the new map and the departing kills/wrath are out of reach. Its
  // cleared instances go too: nothing ages them once we are elsewhere, so
  // they would pile up in the save one interior per door opened.
  if (OPEN_MAPS[state.level]) {
    npcDirty = false
    state.caveInstances = pruneClearedInstances(state.caveInstances)
    persistRun()
  }
  const cfg = LEVEL_CONFIG.find(c => c.depth === depth) ?? LEVEL_CONFIG[LEVEL_CONFIG.length - 1]
  const theme = DEPTH_THEMES.find(t => t.depths.includes(depth)) ?? DEPTH_THEMES[0]
  const mapName = OPEN_MAPS[depth].name
  const npcRecord = npcRecordFor(activeSave, mapName)
  const felledRecord = activeSave.felled[mapName] ?? []
  const { map, entitySpawns, playerSpawn, caveEntrances, houseDoors, mapExit, signs } =
    generateLevel(depth, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures,
      npcs: npcRecord, felled: felledRecord })
  decorateMap(map, rulesets[theme.ruleset])
  state = {
    ...state,
    level: depth, map, theme,
    entities: buildEntities(entitySpawns, map, depth),
    projectiles: [], fireZones: [], zones: [], lightning: [], strikes: [], flash: 0,
    shockwaves: [], arcs: [], hitEffects: [], blinkTrail: null,
    feedback: makeFeedback(),
    player: {
      ...state.player,
      x: playerSpawn.x, y: playerSpawn.y,
      px: playerSpawn.x * TILE_SIZE + TILE_SIZE / 2,
      py: playerSpawn.y * TILE_SIZE + TILE_SIZE / 2,
    },
    hasKey: false, dropSpawned: false, lastBossTile: null,
    caveEntrances: caveEntrances ?? [],
    houseDoors: houseDoors ?? [],
    caveInstances: { ...activeSave.caves[mapName] },
    mapExit: mapExit ?? null,
    entranceHold: false,
    signs: signs ?? [],
    npcWrath: npcRecord.hostile,
    creatureKills: {},
    npcSpawnIds: [...npcSpawns(entitySpawns), ...npcRecord.dead],
    run: { ...state.run, deepestLevel: Math.max(state.run.deepestLevel, depth) },
    weather: weatherForDepth(depth),
  }
  activeSave.progress.mapDepth = depth
  recordVisit(activeSave.progress, OPEN_MAPS[depth].name)
  persistRun()
  arriveOnMap()
  announce(state, `You arrive in ${OPEN_MAPS[depth].title}.`)
}

function descendLevel() {
  if (state.level >= FINAL_DEPTH) return  // already on final level
  const next = state.level + 1
  let theme = DEPTH_THEMES.find(t => t.depths.includes(next)) ?? DEPTH_THEMES[0]
  const cfg = LEVEL_CONFIG.find(c => c.depth === next) ?? LEVEL_CONFIG[LEVEL_CONFIG.length - 1]
  const { map, entitySpawns, playerSpawn } =
    generateLevel(next, cfg.mapW, cfg.mapH, { skipProps: rulesetHasOverlays(rulesets[theme.ruleset]), structures })
  decorateMap(map, rulesets[theme.ruleset])
  if (runMode === 'rush') crownOne(entitySpawns, next)
  theme = dressLevel(map, next, theme, entitySpawns)
  state = {
    ...state,
    level: next,
    map,
    theme,
    entities: buildEntities(entitySpawns, map, next),
    projectiles: [],
    fireZones: [],
    // Ground zones (bramble), lightning marks, the strikes they became and
    // the white flash of the last one — per-map like every other effect list.
    zones: [],
    lightning: [],
    strikes: [],
    flash: 0,
    blinkTrail: null,
    shockwaves: [],
    arcs: [],
    player: {
      ...state.player,
      x: playerSpawn.x, y: playerSpawn.y,
      px: playerSpawn.x * TILE_SIZE + TILE_SIZE / 2,
      py: playerSpawn.y * TILE_SIZE + TILE_SIZE / 2,
    },
    feedback: makeFeedback(),
    hitEffects: [],
    shake: 0,
    hasKey: false,
    dropSpawned: false,
    lastBossTile: null,
    run: { ...state.run, deepestLevel: Math.max(state.run.deepestLevel, next) },
    weather: weatherForDepth(next),
  }
  announce(state, `Level ${next}. Deeper…`)
  sfx(state, 'descend')
}

async function endRun(won) {
  state.run.won = won
  if (runMode === 'rush') meta = applyRunResult(meta, { deepestLevel: state.run.deepestLevel, won })
  await window.saveAPI.saveMeta(meta)
  await window.saveAPI.deleteRun()
  setPhase(PHASE.GAMEOVER)
  menu.showGameOver(
    { won, deepestLevel: state.run.deepestLevel },
    { onPlayAgain: () => beginRun(1, 'rush'), onQuitToTitle: goTitle },
  )
}

async function init() {
  const canvas = document.getElementById('game-canvas')
  renderer = new Renderer(canvas)
  // the light pass's cost in the corner whenever `?light=` is given at all
  // (`?light=full` shows it with the full pass, which is how a phone sees it)
  renderer.lightCostOn = new URLSearchParams(location.search).has('light')
  // how sharp the canvas is drawn: less on a phone; ?dpr=<n> for up to n device pixels a CSS px
  renderer.ratioCap = ratioCapOf(location.search, coarsePointer())
  const fog = new URLSearchParams(location.search).get('fog')
  wildsFog = fog === 'on' ? true : fog === 'off' ? false : !coarsePointer()
  renderer.resize()
  // Watched from here on, before anything is loaded: a phone shows "Rotate
  // your device" while the sprites come in, and a turn (or the first tap's
  // fullscreen and landscape lock) that nobody heard left the view stretched.
  // Resizing blanks the canvas, so the current frame is painted again even
  // when not in PLAYING, since the loop no longer renders every frame (and,
  // as the loop does, with a rebuilt driven member taken in first).
  watchViewSize(renderer, () => { if (state) { adoptLead(state); render() } })
  rulesets = (await window.saveAPI.loadRulesets()) ?? {}
  await registerMonsters((await window.saveAPI.loadMonsters?.()) ?? [])
  structures = (await window.saveAPI.loadStructures()) ?? {}
  // (the scenery's pictures are made of tiles too: the woods of the open maps and of the Wilds are drawn with them)
  await renderer.loadSprites([...rulesetTileNames(rulesets), ...structureTileNames(structures), ...ROAD_TILES, ...OPEN_MAP_SPRITES,
    ...(wantsPictures() ? pictureTiles() : []), ...kitTiles()])
  pruneMissingTiles(rulesets, renderer.sprites)
  savedAdventure = normalizeAdventureSave(await window.saveAPI.loadCaves?.())
  savedTimewarp = normalizeTimewarpSave(await window.saveAPI.loadTimewarp?.(), savedAdventure.leaps, savedAdventure.npcs)
  savedWilds = normalizeAdventureSave(await window.saveAPI.loadWilds?.())
  const savedMeta = await window.saveAPI.loadMeta()
  meta = validateMeta(savedMeta) ? savedMeta : getInitialMeta()
  const benchName = new URLSearchParams(location.search).get('bench')
  if (benchName && window.saveAPI?.benchSave) {
    const { startBench } = await import('../tools/monster-bench/bench.js')
    bench = startBench({ name: benchName, renderer, goTitle, getState: () => state,
      startArena: cfg => beginRun(0, 'arena', cfg),
      spawn: spawns => { state.entities.push(...buildEntities(spawns, state.map, state.level, state.player)) } })
  } else goTitle()
  // ?depth=N (1 to 5): Dungeon Rush from that depth, as the level<N> cheat
  // typed on the title does: for a phone, which has no keys to type it on.
  const startDepth = Number(new URLSearchParams(location.search).get('depth'))
  if (!bench && Number.isInteger(startDepth) && startDepth >= 1 && startDepth <= FINAL_DEPTH) beginRun(startDepth)
  // ?pocket: the pocket test map, as its cheat does; ?pocket=debug with the readout on
  // (?mirage, ?mirage=debug: its second test map; ?kaleva: the Kalevanlinna map)
  const pocketAsk = parsePocketFlag(location.search)
  if (!bench && pocketAsk) beginRun(pocketAsk.depth).then(() => { if (pocketRun) pocketRun.debug = pocketAsk.debug })
  // ?wilds: the Wilds, as the cheat typed on the title does.
  else if (!bench && new URLSearchParams(location.search).has('wilds')) beginRun(WILDS_DEPTH, 'wilds')
  // ?grove: the Wilds, and at once to the thicket before the endless wood.
  else if (!bench && new URLSearchParams(location.search).has('grove')) beginRun(WILDS_DEPTH, 'wilds').then(groveCheat)
  // ?cove: the Wilds, and at once to the wood that is bent like a C.
  else if (!bench && new URLSearchParams(location.search).has('cove')) beginRun(WILDS_DEPTH, 'wilds').then(coveCheat)
  // A tab reloaded mid-match goes straight back to its hero (4b spec §2).
  const seat = window.saveAPI?.isWeb ? loadSeat() : null
  if (seat) startNet({ kind: 'quick', resume: seat })
  lastTime = performance.now()
  rafId = requestAnimationFrame(gameLoop)
}

init()
