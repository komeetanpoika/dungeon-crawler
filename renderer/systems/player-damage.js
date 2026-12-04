// Single funnel for all player damage — for state.player, or any hero passed as the fifth argument (PvP).
// 'hit' respects and grants i-frames and
// can be blocked (a raised shield, frontal, with a `from` position), lands
// one lighter on a hero with the talent Kivinahka when it is a blow of three
// or more, and is taken by the played character's armor points before hp
// (systems/worn.js: a blow the armor holds whole clanks and floats grey);
// 'dot' and 'lightning' always apply untouched (but for the Quilted
// Gambeson, whose wearer's armor takes those too). Returns whether damage
// landed (a block returns false and sets player.blockedHit for the striker).
// `soak` (PvP's Ward, 2b) may take some or all of what gets past the block
// and the armor before hp does: it returns what is left. Single-player never
// passes one.
//
// What the played character wears and what was cast on the hero join in, in
// this order (each is a rule of systems/worn.js or systems/shell.js):
//   the Fool's Cap        a 'hit' in four misses outright
//   the shield            (systems/shield.js)
//   the Ward Wand's shell takes a 'hit' whole
//   Kivinahka, then the Glass Ring's one more
//   the armor
//   the Rune-sewn Cloak   what is left of a 'hit' is paid in breath
//   the Ring of Second Dawn   a blow that would kill leaves one hitpoint
//   Dancer's Silks        the i-frames last longer
//   the Crown of Thorns   a melee striker whose blow came through takes one
// A miss and a shell's catch set `blockedHit` like a block does: the
// striker's swing is spent, not waiting out i-frames to land again.
//
// `state.mercy(from, state)` (set by Kalevanlinna, wilds/city/law.js) may
// spare the player's life: a blow it spares that would take hp to 0 or below
// leaves 1 hp and sets state.arrest instead (the watch takes a wanted player
// alive, to the stocks). The hero riding on top of the coach takes nothing.
import { addFloat } from './feedback.js'
import { sfx } from './sfx.js'
import { tryBlock } from './shield.js'
import { absorbHit, dodges, takenBonus, runesPay, invulnMul, thornsFor, THORNS, dawnSaves, dawnShields, DAWN } from './worn.js'
import { shellTakes } from './shell.js'
import { strikerOf, reprise } from './reprisal.js'
import { hasTalent } from './talents.js'
import { PARTY } from '../data/party.js'
import { openFoe } from './party-aim.js'
import { numbers } from './champion.js'

export const INVULN_DURATION = 0.8
// A blow the Fool's Cap or the shell turned grants this much, enough that the
// same swing's next frame does not land.
export const TURNED_INVULN = 0.4
// Kivinahka (the Mountain King's talent, systems/talents.js): a 'hit' that is
// this heavy after the block lands one lighter.
export const KIVINAHKA_FROM = 3

// The monster bench's seam: (state, player, amount, kind) => the hp the
// hit actually takes, seen after block, armor and soak. The float still
// shows what the hit dealt, so an invulnerable bench hero reads the damage.
// Null outside the bench.
let observer = null
export function setDamageObserver(fn) { observer = fn }

// a blow that never reached the hero: spent like a blocked one
function turned(state, player, text, cue) {
  player.blockedHit = true
  player.lastBlock = null
  player.invulnTimer = Math.max(player.invulnTimer ?? 0, TURNED_INVULN)
  addFloat(state.feedback, { px: player.px, py: player.py, text, kind: 'armor' })
  sfx(state, cue, { px: player.px, py: player.py })
  return false
}

// The foe that struck: `from` when it is a foe (a body with hp and maxHp that
// is neither the hero nor a member of the party), else the foe whose step is
// running (`state.striker`, set by game.js's enemy loop) when the blow names
// only a position, else null.
export function attackerOf(state, from, hero) {
  const mine = e => e === hero || e === state.player || Object.values(state.party?.members ?? {}).includes(e)
  if (from && typeof from.hp === 'number' && typeof from.maxHp === 'number' && !mine(from)) return from
  return state.striker ?? null
}

export function damagePlayer(state, amount, kind, from = null, hero = state.player, soak = null) {
  const player = hero
  // a foe's own attack on any member opens the fight, whether the blow lands
  // or is turned (systems/party-aim.js: helpers fight only an opened foe)
  const striker = attackerOf(state, from, hero)
  openFoe(striker)
  // a champion hits twice as hard, whichever way its blow names it; once, before any soak or armour
  if (striker?.champion) amount *= numbers(striker).damage
  // a fainted body takes nothing more
  if (player.fainted) return false
  // a blow at a member of the party, landed or turned, keeps the party in a
  // fight a while: its fainted do not wake (systems/party-faint.js)
  if (state.party) state.party.blowT = PARTY.blowMemory
  // on top of the coach (wilds/coach-ride.js) nothing reaches the hero
  if (player.riding) return false
  // the moment after the Ring of Second Dawn held: nothing reaches him, fire and venom included
  if (dawnShields(player)) return false
  if (kind === 'hit' && (player.invulnTimer ?? 0) > 0) return false
  if (kind === 'hit' && dodges(player, state.rng ?? Math.random)) return turned(state, player, 'miss', 'melee-swing')
  if (kind === 'hit' && tryBlock(state, from, player)) return false
  if (kind === 'hit' && shellTakes(state, player)) return turned(state, player, 'ward', 'shield-block')
  if (kind === 'hit' && amount >= KIVINAHKA_FROM && hasTalent(player, 'kivinahka')) amount -= 1
  if (kind === 'hit') amount += takenBonus(player)
  // the armor takes what it can; `clank`: it took the whole blow
  const armor = absorbHit(player, amount, kind)
  let clank = armor.soaked > 0 && armor.left === 0
  amount = armor.left
  // the Rune-sewn Cloak: breath for hp
  let paid = 0
  if (kind === 'hit' && amount > 0) {
    const left = runesPay(player, amount)
    paid = amount - left
    if (left === 0) clank = true
    amount = left
  }
  if (soak) amount = soak(player, amount)
  const taken = observer ? observer(state, player, amount, kind) : amount
  const loss = Number.isFinite(taken) ? taken : amount
  let dawn = false
  if (loss > 0 && player.hp - loss <= 0 && state.mercy?.(from, state)) { player.hp = 1; state.arrest = true }
  else if (loss > 0 && player.hp - loss <= 0 && dawnSaves(player)) { player.hp = 1; dawn = true }
  else player.hp -= loss
  if (kind === 'hit') player.invulnTimer = Math.max(INVULN_DURATION * invulnMul(player), dawn ? DAWN.invuln : 0)
  else if (dawn) player.invulnTimer = Math.max(player.invulnTimer ?? 0, DAWN.invuln)
  if (dawn) addFloat(state.feedback, { px: player.px, py: player.py - 14, text: 'second dawn', kind: 'heal' })
  // the Crown of Thorns: a striker within arm's reach bleeds for a blow that came through
  if (kind === 'hit' && thornsFor(player)) {
    const striker = strikerOf(state, from)
    if (striker && Math.hypot(striker.px - player.px, striker.py - player.py) <= THORNS.reach) reprise(state, striker, thornsFor(player))
  }
  if (clank) {
    addFloat(state.feedback, { px: player.px, py: player.py, text: `-${armor.soaked + paid}`, kind: 'armor' })
    sfx(state, 'armor-clank', { px: player.px, py: player.py })
    return true
  }
  addFloat(state.feedback, { px: player.px, py: player.py, text: amount > 0 ? `-${amount}` : '0', kind: 'taken' })
  sfx(state, 'player-hurt', { px: player.px, py: player.py })
  return true
}
