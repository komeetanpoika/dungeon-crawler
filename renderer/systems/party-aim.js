// Whom each enemy goes for in a party (systems/party.js). An enemy's update
// runs with `state.player` pointed at the member it chose (game.js stepFoe,
// under the lens), so its brain, its swing and its hooks need no change.
//
// It looks round every PARTY.aimEvery seconds: it goes for the nearest member
// it can see (within PARTY.aimSight tiles, in its line of sight), and keeps
// that one while it stays in sight; a target out of sight for PARTY.aimLost
// seconds, farther than PARTY.aimDrop tiles, fainted or riding unseen on the
// coach is dropped, at once. One that holds a member in its grip keeps it
// whoever is nearer and whoever the player switches to, and lets go of it
// when it drops out (a crab's pinch passes to nobody). With nobody to go
// for it runs as the driven member, and its brain
// hunts and patrols as it does for a hero alone.
//
// The story's creatures, the city's people and villagers go only for the
// driven member (`leadOnly`): a tale, the law and a village quarrel are the
// player's affair. A villager turned hostile counts; a wolf, born hostile,
// does not.
//
// What it keeps on the enemy is plain data: `aimKey` (the member's class key,
// never the member), `aimT` (seconds to its next look) and `aimLostT`
// (seconds its target has been out of sight).
//
// No top-level calls into imported modules here: factions.js → monsters.js →
// enemy-attack.js → this file is an import cycle, and so are this file →
// crab.js → enemy-attack.js and this file → tribes.js → monsters.js; all are
// safe only while bindings are read at call time.
import { PARTY } from '../data/party.js'
import { NPC_SPECIES } from '../data/npcs.js'
import { isEnemy } from './factions.js'
import { hasLineOfSight } from './entities.js'
import { TILE_SIZE as S } from './movement.js'
import { leadOf, partyBodies, isDriven } from './party.js'
import { letGo } from './crab.js'
import { noticed, homing } from './brain.js'
import { roleOf } from './tribes.js'

// Whether `e` goes only for the driven member and lands blows only on it.
export function leadOnly(e) {
  return e.cityKey !== undefined
      || e.taleKey !== undefined
      || PARTY.storyTypes.includes(e.type)
      || (e.type === 'npc' && !NPC_SPECIES[e.species]?.hostile)
}

// The party's foe: an enemy that fights the whole party.
export const foeOfParty = e => isEnemy(e) && !leadOnly(e)

// Whether `e` has noticed the party or is in a fight with it (struck, or
// striking): brain.js noticed, or inCombat for one with no brain or that has
// lost sight of the party since a blow. The helpers' brain takes on only such
// a foe (systems/party-brain.js engaged).
// A champion walking home (ai.mode 'return') is no part of a fight, whatever
// blow it took: helpers do not wear it down on the way.
export const awake = e => !homing(e) && (noticed(e) || e.inCombat === true)

// A boss: a lair's (isBoss), the dragon, or a tribe's chief (systems/tribes.js roleOf).
const isBoss = e => e.isBoss === true || e.type === 'dragon_boss' || roleOf(e) === 'boss'

// Whether the party is already fighting `e`: the driven member's blow or its
// own attack on the party sets the flag (`openFoe`). A helper never opens a
// fight: it neither strikes nor takes on a foe that is not opened.
export const opened = e => e?.opened === true

// Marks `e` opened. Does nothing for null or anything with no numeric hp.
export function openFoe(e) {
  if (e && typeof e.hp === 'number') e.opened = true
}

// Whether `hero`'s blow, shot, cone, fire, thorns or lightning passes through
// `e`: a helper (a member the player does not drive) spares all but the
// party's foe that is opened (a helper never opens a fight), and a boss that
// is not yet `awake` (the user's call after playtest 2: no stray shot or
// blast of a helper's wakes a boss); the driven member and a body in no party
// spare nothing. Asked with the member who made the thing
// (systems/hero-swing.js, magic.js, and game.js's hooks for projectiles.js,
// fire.js, zones.js and lightning.js).
export const helperSpares = (state, hero, e) => !!state.party && !isDriven(state, hero) &&
  (!foeOfParty(e) || (isBoss(e) && !awake(e)) || !opened(e))

// The members `e`'s blows can land on.
export const struckBodies = (state, e) => leadOnly(e) ? [leadOf(state)] : partyBodies(state)

// What `e` shot in its step this frame (the projectiles from index `from`
// on) flies for the driven member alone when `e` goes only for them: a
// wronged seal watch's harpoon passes through the followers as its blows do
// (game.js's enemy loop marks it, its projectileHooks.heroes reads
// `leadOnly`). A body in no party marks nothing.
export function markLeadOnlyShots(state, e, from) {
  if (!state.party || !leadOnly(e)) return
  for (let i = from; i < state.projectiles.length; i++) state.projectiles[i].leadOnly = true
}

// A foe whose step launched a hostile shot (a projectile from index `from` of
// state.projectiles on, not `friendly`) has opened the fight with the party,
// as a blow of its own would (game.js's enemy loop). A body in no party opens
// nothing: only helpers read the flag.
export function openOnShots(state, e, from) {
  if (!state.party) return
  for (let i = from; i < state.projectiles.length; i++) {
    if (!state.projectiles[i].friendly) { openFoe(e); return }
  }
}

// Drops the memories of how fast the hero moves, which a change of target
// would read as a sprint: the sand worm's (hiekkamato.js) and the rockfall
// troll's (louhija.js `quarry`).
export function forgetAim(e) {
  for (const m of [e.worm, e.quarry]) {
    if (!m) continue
    m.last = null; m.vx = 0; m.vy = 0
  }
}

const distOf = (e, b) => Math.hypot(b.px - e.px, b.py - e.py)
const sees = (state, e, b) => !b.riding && distOf(e, b) <= PARTY.aimSight * S && hasLineOfSight(state.map, e.y, e.x, b.y, b.x)
const keyOf = (state, b) => PARTY.order.find(k => state.party.members[k] === b)
// Whether `e` holds a body: Monsteri's grip or a crab's pinch.
const holds = e => !!e.mech?.grip || e.grabState === 'grabbing'

// A holder that caught someone in its own step with no key yet (it ran as
// the driven member: game.js stepFoe calls this right after its update)
// names the one it caught there and then, so a switch before its next look
// does not move the hold to the member taken over. A named holder, one
// holding nothing and a body in no party are left as they are.
export function pinHold(state, e) {
  if (state.party && e.aimKey === undefined && holds(e)) e.aimKey = keyOf(state, state.player)
}

// The body `e`'s update runs as this frame: the member it goes for, or the
// driven member.
export function aimFor(state, e, dt) {
  if (!state.party) return state.player
  const lead = leadOf(state)
  if (!isEnemy(e) || leadOnly(e)) return lead
  const bodies = partyBodies(state)
  let cur = e.aimKey !== undefined ? state.party.members[e.aimKey] : undefined
  const holding = holds(e)
  // a target that dropped out of the bodies since the last frame (fainted,
  // at 0 health, riding unseen) is forgotten now, not at the next look
  if (e.aimKey !== undefined && !(cur && bodies.includes(cur))) {
    cur = undefined
    e.aimKey = undefined
    forgetAim(e)
    // and a holder lets go of it: the crab's pinch ends as its own does, with
    // the cooldown, so it does not catch the driven member beside it at once
    // (crab.js letGo; Monsteri's grip record went with the faint,
    // player-bind.js releaseHolds), and it runs as the driven member without
    // naming them, so its hold does not pass on
    if (holding) {
      if (e.grabState === 'grabbing') letGo(e)
      return lead
    }
  }
  // A holder does not look round: it keeps the body it holds. With no target
  // it ran as the driven member, so that is the one it caught, and it names
  // it now if its step did not (pinHold): a switch to another member does
  // not move the grip
  if (holding) {
    if (e.aimKey === undefined) e.aimKey = keyOf(state, lead)
    return cur ?? lead
  }
  // a foe that names whom it turns on (the dragon, at the end of an attack:
  // the member who hurt it most) goes for them at once, if it can see them
  if (e.turnOn !== undefined) {
    const want = state.party.members[e.turnOn]
    e.turnOn = undefined
    if (want && want !== cur && bodies.includes(want) && sees(state, e, want)) {
      e.aimKey = keyOf(state, want)
      e.aimT = PARTY.aimEvery
      e.aimLostT = 0
      forgetAim(e)
      return want
    }
  }
  e.aimT = (e.aimT ?? 0) - dt
  if (e.aimT > 0) return cur ?? lead
  e.aimT = PARTY.aimEvery
  const was = e.aimKey
  if (cur) {
    e.aimLostT = sees(state, e, cur) ? 0 : (e.aimLostT ?? 0) + PARTY.aimEvery
    if (e.aimLostT >= PARTY.aimLost || distOf(e, cur) > PARTY.aimDrop * S) cur = undefined
  }
  if (!cur) {
    let best = Infinity
    for (const b of bodies) {
      const d = distOf(e, b)
      if (d < best && sees(state, e, b)) { best = d; cur = b }
    }
    e.aimLostT = 0
  }
  e.aimKey = cur ? keyOf(state, cur) : undefined
  // (no key runs as the driven member, so a change to or from none is a
  // change of body too)
  if (e.aimKey !== was) forgetAim(e)
  return cur ?? lead
}
