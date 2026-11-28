// What worn pieces do. Headwear, armor, boots and a ring sit in the played
// character's gear (systems/inventory.js holds the rules for putting them on;
// entities.js WORN_TYPES the table), and everything here is read off the
// character being played: switch character and it all switches with him.
//
// Armor points: a piece's `armor` adds to the character's armor, which takes
// a blow before hp does (systems/player-damage.js) and mends by itself once
// the hero has gone ARMOR.mendDelay without one. What armor has taken is one
// number on the hero, `dents`, and the armor showing is the played
// character's own less the dents: so a change of character mends nothing and
// throws no mended point away. Nothing but time takes a dent out: taking a
// piece off and putting it back on (in the bag, with the game paused) leaves
// the armor as broken as it was, and dents owed beyond what is worn now are
// simply mended away in their turn.
//
// Powers: a piece's `power` names the one thing it does beyond its numbers.
// Each is a small rule below, read where that thing happens:
//
//   head   ram      systems/ram.js            cool    wilds/heat.js
//          owl      sightBonus (game.js)      thorns  thornsFor (player-damage.js)
//          fool     dodges (player-damage.js) rush    onKill, rushMul (game.js)
//          mask     systems/poison.js, hex.js still   breathMul
//   armor  quilt    absorbHit                 trophy  tickArmor, onKill
//          runes    runesPay (player-damage)  fury    dealtBonus
//          shadow   shadowMul (brain.js)      grace   invulnMul (player-damage)
//   boots  wayfarer walkMul                   ember, leap, stomp  systems/footwork.js
//          sure     surefoot (sand-slow.js, hammer.js)   ambush  dealtBonus
//   ring   breath, moon  breathMul            mending tickMending
//          miser    purseMul                  smith   tickArmor
//          blood    onKill, mendMul           embers, rime  onDealt
//          echo     echoTurn                  dawn    dawnSaves (player-damage)
//          jackdaw  systems/jackdaw.js        glass   dealtBonus, takenBonus
//
// Pure and DOM-free; reads `player.gear` without creating it, so a bare
// `{ hp }` hero (a test's, a creature's) simply has no armor and no powers.
import { WORN_SLOTS } from './entities.js'
import { afflict } from './afflict.js'
import { applySlow } from './status.js'

export const ARMOR = { mendDelay: 6, mendEvery: 2.5 }
const active = player => player.attackMode ?? 'melee'

// the pieces a character has on, in slot order
function pieces(player, stance = active(player)) {
  const g = player?.gear?.[stance]
  return g ? WORN_SLOTS.map(slot => g[slot]).filter(Boolean) : []
}

export const armorMax = (player, stance = active(player)) =>
  pieces(player, stance).reduce((sum, p) => sum + (p.armor ?? 0), 0)

export const armorNow = player => Math.max(0, armorMax(player) - (player.dents ?? 0))

// Armor is worn and every point of it is dented.
export const armorBroken = player => armorMax(player) > 0 && armorNow(player) === 0

// A blow of `amount` on the armor: what it took and what is left for hp. Any
// blow, held or not, starts the wait for mending again. Armor takes a 'hit';
// fire, venom and lightning ('dot', 'lightning') go past it unless the
// Quilted Gambeson is worn, which lets the character's armor take those too.
export function absorbHit(player, amount, kind = 'hit') {
  if (kind !== 'hit' && !wornPower(player, 'quilt')) return { soaked: 0, left: amount }
  const soaked = Math.max(0, Math.min(amount, armorNow(player)))
  if (soaked > 0) {
    player.dents = (player.dents ?? 0) + soaked
    // what the Trophy Harness took is owed to a kill, whoever is played afterwards (tickArmor)
    if (wornPower(player, 'trophy')) player.trophyDebt = (player.trophyDebt ?? 0) + soaked
  }
  player.armorRestT = 0
  return { soaked, left: amount - soaked }
}

// Does any of the three characters wear a piece with this power?
const anyWears = (player, power) => Object.keys(player?.gear ?? {}).some(stance => pieces(player, stance).some(p => p.power === power))

// Once a frame: after the delay, a dent comes out every `mendEvery` seconds
// (half that with the Smith's Ring on the character being played). The
// Trophy Harness mends with no time at all: only a kill takes a dent out of
// its wearer (onKill).
// The dents the harness took (`trophyDebt`) are not mended by time under
// any character: the hero's one count of dents would otherwise be rested
// away by playing another for a while. The debt is forgotten when nobody
// wears the harness any more, and can never be more than the dents there are.
export function tickArmor(player, dt) {
  if (player.trophyDebt > 0 && (!anyWears(player, 'trophy') || player.trophyDebt > (player.dents ?? 0)))
    player.trophyDebt = anyWears(player, 'trophy') ? Math.max(0, player.dents ?? 0) : 0
  if (!(player.dents > 0)) return
  if (wornPower(player, 'trophy')) { player.armorRestT = 0; return }
  const owed = player.trophyDebt ?? 0
  if (player.dents <= owed) { player.armorRestT = 0; return }
  const every = ARMOR.mendEvery * (wornPower(player, 'smith') ? 0.5 : 1)
  player.armorRestT = (player.armorRestT ?? 0) + dt
  while (player.dents > owed && player.armorRestT >= ARMOR.mendDelay + every) {
    player.dents -= 1
    player.armorRestT -= every
  }
}

// What the played character's pieces do to the sprint's stamina cost: mail
// and plate weigh, the elk's hide runs like weather.
export const wornSprintMul = player => pieces(player).reduce((mul, p) => mul * (p.sprintMul ?? 1), 1)

// Does the character being played wear a piece with this power?
export const wornPower = (player, power) => pieces(player).some(p => p.power === power)

// ---- breath -----------------------------------------------------------------------
// How fast stamina comes back (systems/stamina.js tickStamina).
//   Ring of Breath   always a little faster
//   Seer's Circlet   twice as fast once the hero has stood still a moment
//                    (game.js counts `player.stillT`)
//   Moon Ring        faster by night and underground, slower in daylight
//                    (game.js sets `player.moonlit` each frame)
export const BREATH_REGAIN = 1.3
export const STILL = { after: 0.6, mul: 2 }
export const MOON = { night: 1.5, day: 0.85 }
export const breathMul = player =>
  (wornPower(player, 'breath') ? BREATH_REGAIN : 1)
  * (wornPower(player, 'still') && (player.stillT ?? 0) >= STILL.after ? STILL.mul : 1)
  * (wornPower(player, 'moon') ? (player.moonlit ? MOON.night : MOON.day) : 1)

// The Miser's Ring: a purse that falls holds this much more (game.js, on the drop).
export const MISER_PURSE = 1.5
export const purseMul = player => wornPower(player, 'miser') ? MISER_PURSE : 1

// ---- the walk ------------------------------------------------------------------
// The Wayfarer's Boots: a walk, not a sprint, is this much quicker (game.js).
export const WAYFARER_WALK = 1.12
export const walkMul = player => wornPower(player, 'wayfarer') ? WAYFARER_WALK : 1

// The Wolf's-head Hood: a kill quickens the feet for a while (onKill starts
// it, game.js counts it down with tickRush and multiplies the speed).
export const RUSH = { dur: 4, mul: 1.3 }
export const rushMul = player => (player.rushT ?? 0) > 0 ? RUSH.mul : 1
export function tickRush(player, dt) { if (player.rushT > 0) player.rushT = Math.max(0, player.rushT - dt) }

// Bog Shoes: sand underfoot and the hammer's rain cloud do not slow
// (systems/sand-slow.js sandSlowMul and systems/hammer.js rainSlow ask this).
export const surefoot = player => wornPower(player, 'sure')

// The Owl-feather Hood: this many tiles more sight wherever it is dark
// (underground, or out of doors at night: game.js decides which).
export const OWL_SIGHT = 3
export const sightBonus = (player, dark) => dark && wornPower(player, 'owl') ? OWL_SIGHT : 0

// The Shadow Cloak: an enemy that has not yet seen the wearer sees this much
// of its usual range (systems/brain.js; once it gives chase it sees as ever).
export const SHADOW_SIGHT = 0.6
export const shadowMul = player => wornPower(player, 'shadow') ? SHADOW_SIGHT : 1

// ---- wounds ----------------------------------------------------------------------
// The Ring of Mending: one hitpoint back every MENDING_EVERY seconds while
// the hero is hurt. The count starts at the wound: no time is banked while
// he is whole. Returns the hitpoints mended this frame (0 or 1).
export const MENDING_EVERY = 40
export function tickMending(player, dt) {
  const max = player.maxHp ?? 10
  if (!wornPower(player, 'mending') || !(player.hp > 0) || player.hp >= max) { player.mendT = 0; return 0 }
  player.mendT = (player.mendT ?? 0) + dt
  if (player.mendT < MENDING_EVERY) return 0
  player.mendT -= MENDING_EVERY
  player.hp = Math.min(max, player.hp + 1)
  return 1
}

// The Blood Ring: what food and potions mend is halved (never under one),
// and every BLOOD_EVERY-th kill closes a wound (onKill).
export const BLOOD_EVERY = 3
export const mendAmount = (player, amount) => wornPower(player, 'blood') && amount > 0 ? Math.max(1, Math.floor(amount / 2)) : amount

// ---- blows the hero deals ------------------------------------------------------
// An enemy that has not noticed the hero: asleep, or neither fighting nor on
// his trail. (The Soft-soled Shoes double a blow on one.)
const great = e => !!(e?.isBoss || e?.type === 'dragon_boss' || e?.type === 'cyclops' || e?.type === 'dragon')
export const unaware = e => !!e && (!!e.asleep || (!e.inCombat && e.ai?.mode !== 'chase' && e.ai?.mode !== 'hunt'))

// What the played character's pieces add to a blow of `base` on `e`:
//   Glass Ring        one more, always
//   Bearskin          one more while his armor is broken through
//   Soft-soled Shoes  the blow again on a foe who has not noticed him
//                     (never on a boss: nothing that size is surprised)
export function dealtBonus(player, e, base = 0) {
  let bonus = 0
  if (wornPower(player, 'glass')) bonus += 1
  if (wornPower(player, 'fury') && armorBroken(player)) bonus += 1
  if (base > 0 && wornPower(player, 'ambush') && unaware(e) && !great(e)) bonus += base
  return bonus
}

// What a blow that landed leaves behind. `via` is how it was dealt: only a
// blade ('melee') or a shot ('shot') carries a ring's fire or frost; a spell
// has its own nature, and a lingering stroke ('dot') lights nothing again.
export const RIME_SLOW = { mul: 0.6, dur: 2 }
export function onDealt(player, e, via) {
  if (!e || (via !== 'melee' && via !== 'shot')) return
  if (wornPower(player, 'embers')) afflict(e, 'burn')
  if (wornPower(player, 'rime')) applySlow(e, RIME_SLOW.mul, RIME_SLOW.dur)
}

// A kill by the hero's hand. Returns what it did, for game.js to show:
// { healed, mended, rush }.
export function onKill(player) {
  const out = { healed: 0, mended: 0, rush: false }
  if (wornPower(player, 'blood')) {
    player.bloodKills = (player.bloodKills ?? 0) + 1
    if (player.bloodKills >= BLOOD_EVERY) {
      player.bloodKills = 0
      const max = player.maxHp ?? 10
      if (player.hp > 0 && player.hp < max) { player.hp += 1; out.healed = 1 }
    }
  }
  if (wornPower(player, 'trophy') && player.dents > 0) {
    player.dents -= 1
    player.trophyDebt = Math.max(0, (player.trophyDebt ?? 0) - 1)
    out.mended = 1
  }
  if (wornPower(player, 'rush')) { player.rushT = RUSH.dur; out.rush = true }
  return out
}

// The Ring of Echoes: every ECHO_EVERY-th swing, shot or spell of the wearer
// costs nothing. Each attack calls this once; true means "this one is free".
export const ECHO_EVERY = 4
export function echoTurn(player) {
  if (!wornPower(player, 'echo')) return false
  player.echoN = (player.echoN ?? 0) + 1
  if (player.echoN < ECHO_EVERY) return false
  player.echoN = 0
  return true
}

// ---- blows the hero takes (systems/player-damage.js) ---------------------------
// The Fool's Cap: one 'hit' in four finds only air.
export const FOOL_ODDS = 0.25
export const dodges = (player, rng = Math.random) => wornPower(player, 'fool') && rng() < FOOL_ODDS

// The Glass Ring: every 'hit' lands one harder on the wearer.
export const takenBonus = player => wornPower(player, 'glass') ? 1 : 0

// The Rune-sewn Cloak: what would reach hp is paid in breath instead, a
// point for RUNES.cost stamina, as far as the tank goes. Returns what is
// still left for hp.
export const RUNES = { cost: 12 }
export function runesPay(player, amount) {
  if (amount <= 0 || !wornPower(player, 'runes')) return amount
  const paid = Math.min(amount, Math.floor((player.stamina ?? 0) / RUNES.cost))
  if (paid > 0) {
    player.stamina -= paid * RUNES.cost
    player.staminaRegenT = 0
  }
  return amount - paid
}

// Dancer's Silks: the untouchable moment after a blow lasts this much longer.
export const GRACE_INVULN = 2
export const invulnMul = player => wornPower(player, 'grace') ? GRACE_INVULN : 1

// The Crown of Thorns: what a melee striker who lands a blow takes back.
export const THORNS = { damage: 1, reach: 72 }
export const thornsFor = player => wornPower(player, 'thorns') ? THORNS.damage : 0

// The Ring of Second Dawn: a blow that would kill leaves one hitpoint and a
// moment's grace in which nothing at all reaches the hero, fire and venom
// included (`dawnGrace`: the funnel asks dawnShields before anything else),
// and the ring then sleeps DAWN.sleep seconds (`dawnT`, counted down by
// tickDawn; a death wakes it: systems/cave.js adventureRespawn).
export const DAWN = { sleep: 300, invuln: 2 }
export const dawnReady = player => wornPower(player, 'dawn') && !((player.dawnT ?? 0) > 0)
export function dawnSaves(player) {
  if (!dawnReady(player)) return false
  player.dawnT = DAWN.sleep
  player.dawnGrace = DAWN.invuln
  return true
}
export const dawnShields = player => (player.dawnGrace ?? 0) > 0
export function tickDawn(player, dt) {
  if (player.dawnT > 0) player.dawnT = Math.max(0, player.dawnT - dt)
  if (player.dawnGrace > 0) player.dawnGrace = Math.max(0, player.dawnGrace - dt)
}
