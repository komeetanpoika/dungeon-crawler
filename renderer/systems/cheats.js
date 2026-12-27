import { LEVEL_CONFIG } from '../data/levels.js'
import { WORN_TYPES, makeWornContents, WEAPON_TYPES, weaponContents, SHIELD_TYPES, makeShieldContents,
  RANGED_WEAPON_TYPES, makeRangedContents, WAND_TYPES, makeWandContents } from './entities.js'

// Returns a valid starting depth when `buffer` ends with "level<N>"
// (N must have a LEVEL_CONFIG entry — currently 0..6), otherwise null.
// Matches on the suffix so stray earlier keystrokes don't block a later
// valid code. Case-insensitive.
export function parseLevelCheat(buffer) {
  const m = /level(\d+)$/.exec(String(buffer).toLowerCase())
  if (!m) return null
  const depth = Number(m[1])
  return LEVEL_CONFIG.some(c => c.depth === depth) ? depth : null
}

// In-game weapon cheat: typing "mauno" equips the Maunonmiekka. Suffix-matched
// like the level cheat so stray earlier keystrokes don't block it.
export function parseWeaponCheat(buffer) {
  return /mauno$/.test(String(buffer).toLowerCase()) ? 'maunonmiekka' : null
}

// In-game light cheat: typing "lux" steps the light pass to its next mode
// (full, plain, off; game.js). Not "lights": its "i" opens the bag, which
// pauses the game, and the cheat buffer reads keys only while it plays.
export function parseLightCheat(buffer) {
  return /lux$/.test(String(buffer).toLowerCase())
}

// In-game cheat: typing "grove" puts one before the thicket that leads into the endless
// wood (renderer/endless/mouth.js); `?grove` in the address does it on a phone.
export function parseGroveCheat(buffer) {
  return /grove$/.test(String(buffer).toLowerCase())
}

// In-game cheat: typing "cove" puts one at the foot of the gap in the wood that
// is bent like a C (renderer/endless/cove.js); `?cove` in the address does it on a phone.
export function parseCoveCheat(buffer) {
  return /cove$/.test(String(buffer).toLowerCase())
}

// In-game wardrobe cheat: typing "gear" opens all three characters and puts
// one of every worn piece in the bag (game.js), for trying them on.
export function parseGearCheat(buffer) {
  return /gear$/.test(String(buffer).toLowerCase())
}
export const gearCheatContents = () => Object.keys(WORN_TYPES).map(makeWornContents)

// In-game armoury cheats: "blades" is every blade and shield, "bows" every bow
// (with a full quiver), "wands" every wand. Like "gear", game.js opens the
// three characters first and hands out only what the bag does not hold yet,
// as far as it has room: typing it again after stowing some brings the rest.
export function parseArmsCheat(buffer) {
  const m = /(blades|bows|wands)$/.exec(String(buffer).toLowerCase())
  return m ? m[1] : null
}
const ARMOURY = {
  blades: () => [
    ...Object.keys(WEAPON_TYPES).filter(k => !WEAPON_TYPES[k].tale).map(k => ({ type: 'weapon', ...weaponContents(k) })),
    ...Object.keys(SHIELD_TYPES).map(makeShieldContents),
  ],
  bows: () => Object.keys(RANGED_WEAPON_TYPES).map(makeRangedContents),
  wands: () => Object.keys(WAND_TYPES).map(makeWandContents),
}
export const armsCheatContents = kind => ARMOURY[kind]?.() ?? []

// How long the title screen holds a matched-but-extendable level cheat,
// waiting for another digit.
export const CHEAT_HOLD_MS = 600

// Whether a further digit could turn `depth` into a different valid depth —
// typing "level1" also matches on the way to "level18".
const couldExtend = depth =>
  LEVEL_CONFIG.some(c => c.depth !== depth && String(c.depth).startsWith(String(depth)))

// What the menu should do with the buffer as it stands: nothing (null), fire
// `depth` now (`wait: false`), or hold briefly in case the player is still
// typing a longer depth (`wait: true`). Pure — the timer lives in menu.js.
export function cheatDecision(buffer) {
  const depth = parseLevelCheat(buffer)
  if (depth === null) return null
  return { depth, wait: couldExtend(depth) }
}

// Title-screen cheat: typing "pvp" opens the local PvP arena
// (renderer/pvp/local.js). Suffix-matched like the others.
export function parsePvpCheat(buffer) {
  return /pvp$/.test(String(buffer).toLowerCase())
}

// Title-screen cheats for online PvP (web build): "host" creates a room,
// "join" asks for a code. Suffix-matched like the others.
export function parseNetCheat(buffer) {
  const m = /(host|join)$/.exec(String(buffer).toLowerCase())
  return m ? m[1] : null
}

// Folds one typed key into the running cheat buffer and evaluates every
// cheat against the result in a single, pure step. Some cheat letters (the
// "s" in "host", the "w" a level cheat never uses but could) double as menu
// nav keys; the menu's key handler no longer has to choose between moving
// the selection and feeding the buffer — it does both, and this is the one
// place that decides what the buffer, so far, adds up to.
export function cheatStep(buffer, key) {
  const next = (String(buffer) + key).toLowerCase().slice(-12)
  return { buffer: next, pvp: parsePvpCheat(next), net: parseNetCheat(next), level: cheatDecision(next) }
}
