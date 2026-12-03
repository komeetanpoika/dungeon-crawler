// Fainting, waking and defeat in the party of three (systems/party.js). A
// member at 0 health faints where it stands: whatever ailed or held it lets
// go, and it lies there taking nothing (player-damage.js), stepping nowhere
// (party-step.js), and no enemy goes for it (party-aim.js). If it was the
// driven member, control passes at once to the next one standing. The
// fainted wake with 1 health once the party has been out of a fight for
// PARTY.wakeAfter seconds; all three down is the defeat a hero alone always
// had (game.js's death block), and they wake whole at the last town.
//
// game.js runs faintFallen and tickWake once a frame after the enemy loop,
// outside any lens: a hand-over sets `state.player`, which a lens's `finally`
// would put back.
//
// What it keeps on the party is plain data: `blowT` (seconds a blow dealt or
// taken keeps the party in a fight; player-damage.js and game.js hurtEntity
// set it) and `calmT` (seconds the party has been out of a fight with someone
// down).
//
// No top-level calls into imported modules here: factions.js → monsters.js →
// enemy-attack.js → party-aim.js → party.js is an import cycle, safe only
// while bindings are read at call time.
import { PARTY } from '../data/party.js'
import { joinedKeys, followerKeys, isConscious, partyBodies, passLead } from './party.js'
import { releaseHolds } from './player-bind.js'
import { clearHex } from './hex.js'
import { isEnemy } from './factions.js'
import { noticed } from './brain.js'
import { restHero } from './cave.js'
import { addFloat } from './feedback.js'
import { sfx } from './sfx.js'

// Everything that ails, holds or drives a body, gone: poison, frost, a
// shove, rain and sand in the face, a wind-up, a burst, the swing it was in,
// the Ward Wand's shell, the follow and fight records, the hex, a grip from
// both ends, a crab's pinch, a raised shield, a run, a key waiting to be let
// go, drink and a full belly. (The fainted are not stepped, so nothing would
// run a swing or a shell down while they lie.) The mushroom trip is left
// alone: the trip and the rite are the driven member's.
export function clearStatuses(hero) {
  hero.poison = null; hero.ice = null; hero.knockback = null; hero.rain = null; hero.sandSlow = null
  hero.charging = null; hero.burstShots = null; hero.attackTimer = 0; hero.shell = null
  hero.follow = null; hero.fight = null
  clearHex(hero)
  releaseHolds(hero)
  hero.grabbed = false; hero.blocking = false; hero.sprinting = false; hero.wasSprinting = false; hero.needRelease = false
  hero.drunk = 0; hero.full = 0; hero.sprintT = 0
}

// Member `key` faints where it stands.
export function faint(state, key) {
  const m = state.party.members[key]
  clearStatuses(m)
  m.hp = 0
  m.fainted = true
  sfx(state, 'player-death', { px: m.px, py: m.py })
}

// Every joined member at 0 health or below faints, once. If the driven
// member is down and someone still stands, control passes to them. Returns
// the keys that fainted now.
export function faintFallen(state) {
  const party = state.party
  const fell = joinedKeys(party).filter(k => party.members[k].hp <= 0 && !party.members[k].fainted)
  for (const k of fell) faint(state, k)
  if (party.members[party.lead].fainted && !allDown(state)) passLead(state)
  return fell
}

// Nobody in the party is standing (a hero alone: he is at 0 health).
export function allDown(state) {
  if (!state.party) return !(state.player.hp > 0)
  return joinedKeys(state.party).every(k => !isConscious(state.party.members[k]))
}

// The party is in a fight: a blow dealt or taken in the last PARTY.blowMemory
// seconds, or a living foe that has noticed it (brain.js noticed) within
// PARTY.fightReach tiles of a member standing, measured as the coach
// measures (wilds/coach.js refusal). However near it lies to a fainted body,
// a foe farther than that from everyone standing is no fight.
export function inFight(state) {
  if ((state.party.blowT ?? 0) > 0) return true
  const bodies = partyBodies(state)
  for (const e of state.entities ?? []) {
    if (!isEnemy(e) || !(e.hp > 0) || !noticed(e)) continue
    if (bodies.some(b => Math.hypot(e.x - b.x, e.y - b.y) <= PARTY.fightReach)) return true
  }
  return false
}

// Once a frame: the blow clock runs down, and with someone down, no fight
// and not everyone down, the calm counts up; at PARTY.wakeAfter seconds every
// fainted member wakes with 1 health, a heal float over it. A fight, nobody
// down or everyone down sets the calm back to nothing. Returns the keys that
// woke now.
export function tickWake(state, dt) {
  const party = state.party
  party.blowT = Math.max(0, (party.blowT ?? 0) - dt)
  const down = joinedKeys(party).filter(k => party.members[k].fainted)
  if (!down.length || allDown(state) || inFight(state)) { party.calmT = 0; return [] }
  party.calmT = (party.calmT ?? 0) + dt
  if (party.calmT < PARTY.wakeAfter) return []
  party.calmT = 0
  for (const k of down) {
    const m = party.members[k]
    m.fainted = false; m.hp = 1; m.follow = null
    addFloat(state.feedback, { px: m.px, py: m.py - 10, text: '+1', kind: 'heal' })
  }
  return down
}

// After a defeat (game.js, right after adventureRespawn): everyone is on
// their feet, and the followers are whole as the driven member wakes whole
// (cave.js restHero). adoptLead takes the rebuilt driven member in on the
// next frame and sets the followers down beside it. A hero alone is left as
// the respawn made him.
export function reviveParty(state) {
  if (!state.party) return
  for (const k of joinedKeys(state.party)) state.party.members[k].fainted = false
  state.player.fainted = false
  for (const k of followerKeys(state)) restHero(state.party.members[k])
}
