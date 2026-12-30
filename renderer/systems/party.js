// The party of three: the Warrior, the Archer and the Mage as three bodies,
// keyed by class (`melee`, `ranged`, `magic`; data/party.js PARTY.order).
//
// The bag, purse, hands, gear, quiver, belt and talents are the party's: they
// live once in `party.shared`, and every member reads and writes them through
// itself, so `member.inventory`, `member.coins` and `member.gear[class]` work
// at every call site that knows one hero. They are own, enumerable accessors,
// not shared references: campfire.js reassigns `player.inventory` and `coins`
// is a number, so only an accessor survives assignment; and being own and
// enumerable, `{ ...member }` and JSON.stringify see them as plain values.
// Health, stamina, place, facing, clocks and the class stay each member's own.
//
// Members live only in `party.members`, by key: never in `state.entities`,
// never held by reference anywhere else. A body in no party (PvP, the server,
// the bench, the tests) is untouched by anything here.
import { PARTY } from '../data/party.js'
import { makePlayer, HERO_START } from './entities.js'
import { classOf } from './inventory.js'
import { buildNavGrid, buildFlowField, passable, footing } from './nav.js'
import { TILE_SIZE } from './movement.js'
import { slotTile, slotFieldFor } from './party-follow.js'
import { applyTalents } from './talents.js'
import { sfx } from './sfx.js'
import { think } from './feedback.js'
import { releaseHolds } from './player-bind.js'
import { letGo } from './crab.js'

// What the members share. `weapon`, `ranged`, `wand` and `gear` are keyed by
// class (a member holds only its own class's hand and `gear[its class]`);
// `joinedClasses` is the party's joined keys, which the loot roll asks
// (inventory.js partyClasses).
export const SHARED = ['weapon', 'ranged', 'wand', 'ammo', 'inventory', 'maxInventory', 'gear', 'belt', 'coins', 'talents', 'bonuses', 'joinedClasses']

// Defines `k` on `body` as a read-through to `shared[k]`.
function readThrough(body, shared, k) {
  Object.defineProperty(body, k, {
    get() { return shared[k] },
    set(v) { shared[k] = v },
    enumerable: true,
    configurable: true,
  })
}

// Wires `body` to the party's shared things. With `adopt`, the body's own
// things become the party's first (the lead, whose bag is the bag); without
// it the party's win over whatever the body carried (a new member's empty
// hands and bag).
export function wireMember(party, body, { adopt = false } = {}) {
  if (adopt) for (const k of SHARED) party.shared[k] = body[k]
  for (const k of SHARED) readThrough(body, party.shared, k)
  return body
}

// The joined members' keys in the party's order, and those of the followers
// (everyone joined but the one driven).
export const joinedKeys = party => PARTY.order.filter(k => party.members[k])
export const followerKeys = state => state.party ? joinedKeys(state.party).filter(k => k !== state.party.lead) : []

// What a save keeps of a party: who has joined, nothing else (health, stamina,
// who is driven and the followers' places are rebuilt on a load).
export const partyRecord = party => ({ joined: joinedKeys(party) })

// A saved party record, tidied on every load (no version flag): known keys
// only, once each, in the party's order. No party unless the Warrior and at
// least one other have joined.
export function normalizeParty(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.joined)) return null
  const joined = PARTY.order.filter(k => raw.joined.includes(k))
  return joined.includes('melee') && joined.length >= 2 ? { joined } : null
}

// A party of one, led by `lead`, whose things become the party's.
// Party = { members: { melee?, ranged?, magic? }, lead: key, shared, glide: null | { px, py, t } }
export function makeParty(lead) {
  const key = classOf(lead)
  const party = { members: { [key]: lead }, lead: key, shared: {}, glide: null }
  wireMember(party, lead, { adopt: true })
  party.shared.joinedClasses = joinedKeys(party)
  return party
}

// The run's party, made from the driven hero if there is none yet. Made
// under a roof (a cave, a house, a city building), it is put on the surface
// stashed in `state.cave` too: that surface was copied before the party
// existed, and stepping out (restoreSurface) or waking (adventureRespawn)
// rebuilds the state from it. A building's floors share one `surface`
// (interior/floors.js travel), so its stairs need nothing more.
export function ensureParty(state) {
  state.party ??= makeParty(state.player)
  if (state.cave) state.cave.surface.party = state.party
  return state.party
}

// The followers the player can see: in the party's order, standing on a cell
// of the map the hero has in view. None on the coach: they ride unseen.
export function visibleFollowers(state) {
  if (!state.party || state.coachRide) return []
  return followerKeys(state).map(k => state.party.members[k]).filter(m => state.map?.[m.y]?.[m.x]?.visible)
}

// The hero the player drives, and whether `hero` is that one.
export const leadOf = state => state.party ? state.party.members[state.party.lead] : state.player
export const isDriven = (state, hero) => !state.party || leadOf(state) === hero

// A new body of class `key` standing where the lead stands, set up as a run
// sets a hero up, with the lead's tanks full. The party's things win over the
// new body's empty ones. Not seated: the caller seats it. A key that has
// joined already gets its member back unchanged (joining the lead's own key
// again would otherwise orphan `state.player`).
// The lead's maxHp already holds what Mursun sydän added, so its record of
// that (`talentHp`, talents.js applyTalents) comes along with it: the heart
// is not added a second time.
export function joinMember(state, key) {
  const party = state.party, lead = leadOf(state)
  if (party.members[key]) return party.members[key]
  const member = makePlayer(lead.x, lead.y, lead.bonuses)
  Object.assign(member, HERO_START, {
    px: lead.px, py: lead.py, attackMode: key,
    maxHp: lead.maxHp, hp: lead.maxHp, talentHp: lead.talentHp ?? 0,
    maxStamina: lead.maxStamina, stamina: lead.maxStamina,
  })
  wireMember(party, member, { adopt: false })
  party.members[key] = member
  party.shared.joinedClasses = joinedKeys(party)
  return member
}

// The lens: `state.player` means "the hero this code is about" for the
// length of `fn`, and is put back however `fn` ends.
export function withHero(state, hero, fn) {
  const was = state.player
  state.player = hero
  try { return fn() } finally { state.player = was }
}

// The key a member goes by: its stance (adoptLead keeps it so), only while
// it is the party's member of that key. A body in no party has none, so it
// stamps nothing. What a member makes carries this key (`by` on a shot, a
// cast's thorns and marks, a fire zone), and so does a foe it strikes
// (`struckBy`): a key, never the body, which is found again when read.
export const keyOf = (state, hero) => hero && state.party?.members[hero.attackMode] === hero ? hero.attackMode : undefined

// The member a key names; for no key, a key nobody holds, or no party,
// whoever state.player is (the one the code runs as).
export const memberOf = (state, key) => state.party?.members[key] ?? state.player

// `fn` as the member `key` names (the lens), when that is someone other than
// state.player; otherwise just `fn`. Where what a member made lands (a shot,
// a burst, a shock or venom left on a foe), it lands as its maker: their
// gear's bonus, their siphon, their kill.
export function withMaker(state, key, fn) {
  const maker = key !== undefined ? state.party?.members[key] : undefined
  return maker && maker !== state.player ? withHero(state, maker, fn) : fn()
}

// Stamps `by` on whatever `list` holds from index `from` on that carries no
// maker yet: what a cast added to the projectiles, the thorns or the marks
// (the lengths taken before it). No key (a body in no party) or no list yet
// stamps nothing.
export function stampFrom(list, from, by) {
  if (by === undefined || !list) return
  for (let i = from; i < list.length; i++) if (list[i].by === undefined) list[i].by = by
}

// A member still on its feet: not fainted, and not at 0 hp.
export const isConscious = m => !m.fainted && m.hp > 0

// The bodies a fight is about: the hero alone without a party, the driven
// member alone on the coach (the others ride unseen), otherwise every
// conscious member in the party's order.
export function partyBodies(state) {
  if (!state.party) return [state.player]
  if (state.coachRide) return [leadOf(state)]
  return PARTY.order.map(k => state.party.members[k]).filter(m => m && isConscious(m))
}

// `fn(body)` for each of the bodies, with `state.player` pointed at any body
// that is not it already.
export function eachBody(state, fn) {
  for (const b of partyBodies(state)) {
    if (b === state.player) fn(b)
    else withHero(state, b, () => fn(b))
  }
}

// The followers' flow field: a short search round the driven member's tile
// (PARTY.fieldReach steps, about 1,200 cells), on the plain nav grid of the
// map. Cached on `state._partyField` and rebuilt only when the driven member
// enters another tile or the map's grid changes (a new map, a Wilds re-centre:
// the underscore keeps the Wilds shift off the cache). This rebuild is all the
// replanning the followers do. On the same map it fills the old field's array
// again (nav.js buildFlowField's `reuse`); on another it takes a fresh one,
// since the surface stashed under a cave (`state.cave.surface`) still holds
// the old field and would find it overwritten on the way out. Not act.js's
// getPlayerField: off the Wilds it searches the whole map each time its
// target changes tile. Driven onto a cell with a finer line of its own
// (fine.js), a wall to the grid, he is come to by the nearest tile on his own
// side of it (nav.js footing).
export function partyField(state) {
  const lead = leadOf(state), nav = buildNavGrid(state.map)
  const c = state._partyField
  if (c && c.nav === nav && c.x === lead.x && c.y === lead.y) return c
  const to = (!passable(nav, lead.x, lead.y) && footing(state.map, lead.px, lead.py, (x, y) => passable(nav, x, y))) || lead
  const field = buildFlowField(nav, to.x, to.y, 1, PARTY.fieldReach, c?.nav === nav ? c.field : null)
  return (state._partyField = { x: lead.x, y: lead.y, nav, field })
}

// A set of the followers' fields for `map`, made before the party stands on
// it (the pocket's mirage swaps two maps under the party, and a field of
// its far bigger one is megabytes to make on the frame of the swap): `at`
// is any tile one can stand on. takePartyFields hands a set to the game and
// gives back the one it held.
export function warmPartyFields(map, at) {
  const nav = buildNavGrid(map)
  const slot = () => ({ nav, x: -1, y: -1, field: slotFieldFor(nav, at, null) })
  return { party: { x: -1, y: -1, nav, field: buildFlowField(nav, at.x, at.y, 1, PARTY.fieldReach, null) }, slots: [slot(), slot()] }
}
export function takePartyFields(state, set) {
  const old = { party: state._partyField, slots: state._slotFields }
  if (set?.party) state._partyField = set.party; else delete state._partyField
  if (set?.slots) state._slotFields = set.slots; else delete state._slotFields
  return old
}

// The field round follower `i`'s slot (party-follow.js slotFieldFor), cached
// on `state._slotFields[i]` and rebuilt only when the slot is another tile or
// the map's grid changes; on the same grid it fills the old field's array
// again, as partyField does.
export function slotField(state, i, slot) {
  const { nav } = partyField(state)
  const cache = state._slotFields ??= []
  const c = cache[i]
  if (c && c.nav === nav && c.x === slot.x && c.y === slot.y) return c.field
  const field = slotFieldFor(nav, slot, c?.nav === nav ? c.field : null)
  cache[i] = { nav, x: slot.x, y: slot.y, field }
  return field
}

// Sets follower `key` (index `i` of `n` followers) down in the middle of its
// slot beside the driven member, facing as they face, with a small puff. Its
// knockback, wind-up, run and walk state are dropped, and whatever held it
// lets go (player-bind.js releaseHolds), a crab's pincers too: its grab ends
// with its cooldown (crab.js letGo), so it pinches nobody from afar. The
// walk's memory of where it stood (walk.js `_wpx`, `_wpy`) moves with it, so
// the jump is no step to sway on.
export function seatFollower(state, key, i, n) {
  const m = state.party.members[key], lead = leadOf(state)
  const { nav, field } = partyField(state)
  const t = slotTile(nav, field, lead, i, n)
  releaseHolds(m)
  for (const e of state.entities ?? []) if (e.aimKey === key && e.grabState === 'grabbing') letGo(e)
  m.x = t.x; m.y = t.y
  m.px = t.x * TILE_SIZE + TILE_SIZE / 2; m.py = t.y * TILE_SIZE + TILE_SIZE / 2
  m._wpx = m.px; m._wpy = m.py
  m.facing = lead.facing
  m.knockback = null; m.charging = null; m.sprinting = false; m.follow = null
  const { dur, radius, color } = PARTY.puff
  state.shockwaves?.push({ px: m.px, py: m.py, t: 0, dur, maxRadius: radius, color })
}

// Every follower set down beside the driven member.
export function seatFollowers(state) {
  const keys = followerKeys(state)
  keys.forEach((k, i) => seatFollower(state, k, i, keys.length))
}

// Once a frame (and before each draw): takes a rebuilt driven member back in.
// Entering a cave, a house, a floor, a waystone map or a descent, or waking
// after defeat, spreads `state.player` into a new object, which has lost the
// read-throughs to the party's things and is not the member the party holds.
// That body becomes the member (its things, a snapshot taken a moment ago,
// become the party's again), and the others are set down beside it, as every
// such move should do. Returns whether it took one in; taking one in drops
// the camera's glide (it ran from a place on the map just left).
// Each member's stance is put back to its key first, on every call (a cheap
// guard: nothing moves a stance today); the body taken in gets its key too.
// Each member's talents are settled on it too (talents.js applyTalents, which
// changes nothing unless a talent has changed): a talent is learned by the
// one driven (grantTalent, learnQuietly), and the party shares its talents.
// Never call it inside `withHero`: there `state.player` is the member the
// lens points at, which this would take for a rebuilt driven member, and the
// lens's `finally` would then put back the `state.player` it found.
export function adoptLead(state) {
  const party = state.party
  if (!party) return false
  for (const k of joinedKeys(party)) {
    const m = party.members[k]
    m.attackMode = k
    applyTalents(m)
  }
  if (state.player === party.members[party.lead]) return false
  party.members[party.lead] = state.player
  state.player.attackMode = party.lead
  wireMember(party, state.player, { adopt: true })
  party.shared.joinedClasses = joinedKeys(party)   // the party's fact, not the body's snapshot of it
  party.glide = null
  seatFollowers(state)
  return true
}

// Holds `update()` already reads: a door, arch, stair, stop, waystone or
// priced ware the new driver stands on fires once per step-on, and not on a
// switch.
export function holdUnderfoot(state) {
  state.entranceHold = true
  state.coachHold = true
  state.exitMenuHold = true
  state.wareHold = true
  if (state.cave) { state.cave.offStairs = false; state.cave.stairHold = true }
}

// The next member standing after the lead in PARTY.order, round, or null
// with nobody else standing (or nobody else joined).
function nextStanding(party) {
  const keys = joinedKeys(party), at = keys.indexOf(party.lead)
  for (let i = 1; i < keys.length; i++) {
    const k = keys[(at + i) % keys.length]
    if (isConscious(party.members[k])) return k
  }
  return null
}

// Shift: control passes to the next member standing after the lead in
// PARTY.order, round; the fainted are passed over. Refused (false) with no
// party, in the stocks, in a crab's pincers (`grabbed`, set by crab.js each
// frame it holds), on the coach, during the rite or the pull to it, or with
// nobody else joined and standing. The camera glides on from where it is
// (mid-glide too) to the one taken over.
export function switchLead(state) {
  const party = state.party
  if (!party) return false
  const lead = leadOf(state)
  if (lead.stocks || lead.grabbed || state.coachRide || state.rite || state.tripPull) return false
  const next = nextStanding(party)
  if (!next) return false
  handTo(state, next)
  return true
}

// Why a switch handed nothing on, as the driven member thinks it: nobody
// else has joined, or nobody else is on their feet. Refused for anything
// else (the stocks, a crab's pinch, the coach, the rite, the pull to it)
// there is nothing to say: null.
export function switchRefusal(state) {
  const keys = followerKeys(state)
  if (!keys.length) return 'I walk alone.'
  if (!keys.some(k => isConscious(state.party.members[k]))) return 'No one else is standing.'
  return null
}

// Shift and the bag's yellow button: control passes on (switchLead), or the
// driven member thinks the true reason it did not (switchRefusal). Returns
// whether it passed.
export function trySwitch(state) {
  if (switchLead(state)) return true
  const line = switchRefusal(state)
  if (line) think(state, line)
  return false
}

// The driven member has fainted: control passes at once to the next member
// standing, as Shift would pass it but refused by nothing. A key held for
// the fainted one (Space mid-swing) does nothing for the new driver until it
// is let go (`needRelease`), and nothing the new driver stands on fires
// (holdUnderfoot). Returns the key taken over, or null with nobody standing.
// Never call it inside `withHero`: the lens's `finally` would put back the
// `state.player` it found, and undo the hand-over.
export function passLead(state) {
  const next = state.party ? nextStanding(state.party) : null
  if (!next) return null
  handTo(state, next)
  state.party.members[next].needRelease = true
  return next
}

// The hand-over itself, Shift's and a faint's: the one left behind lets go
// of what it was doing, member `key` is driven, the camera glides on to it
// and nothing underfoot fires. The one taken over drops what the helpers'
// brain had it doing too (a wind-up, a burst, its fight record): a wind-up
// carried over would go off as a blow on the first frame with the attack
// key up, one the player never asked for.
export function handTo(state, key) {
  const party = state.party
  const old = leadOf(state)
  const taken = party.members[key]
  const from = cameraPoint(state)
  old.charging = null; old.sprinting = false; old.burstShots = null
  old.blocking = false; old.regenScale = 1; old.needRelease = false; old.follow = null
  // and the sprint it was on ends here, not in its first step as a follower
  // (footwork.js would read that end as the Giant's Clogs' stomp)
  old.wasSprinting = false; old.sprintT = 0
  taken.needRelease = false; taken.follow = null
  taken.charging = null; taken.burstShots = null; taken.fight = null
  party.lead = key
  state.player = taken
  party.glide = { px: from.px, py: from.py, t: 0 }
  holdUnderfoot(state)
  sfx(state, 'stance-switch', { px: taken.px, py: taken.py })
}

// Advances the camera's glide; it ends after PARTY.glide seconds. update()
// calls it once a frame, on the coach and in a cutscene too.
export function tickGlide(party, dt) {
  if (!party?.glide) return
  party.glide.t += dt
  if (party.glide.t >= PARTY.glide) party.glide = null
}

// Where the camera looks: the lead, or on the way to it from the body the
// player left (ease-out).
export function cameraPoint(state) {
  const lead = leadOf(state), g = state.party?.glide
  if (!g) return { px: lead.px, py: lead.py }
  const k = Math.min(1, g.t / PARTY.glide), e = 1 - (1 - k) * (1 - k)
  return { px: g.px + (lead.px - g.px) * e, py: g.py + (lead.py - g.py) * e }
}

// The `party` cheat word, suffix-matched like the others (systems/cheats.js).
export const parsePartyCheat = buffer => /party$/i.test(String(buffer))
