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

// A party of one, led by `lead`, whose things become the party's.
// Party = { members: { melee?, ranged?, magic? }, lead: key, shared, glide: null | { px, py, t } }
export function makeParty(lead) {
  const key = classOf(lead)
  const party = { members: { [key]: lead }, lead: key, shared: {}, glide: null }
  wireMember(party, lead, { adopt: true })
  party.shared.joinedClasses = joinedKeys(party)
  return party
}

// The hero the player drives, and whether `hero` is that one.
export const leadOf = state => state.party ? state.party.members[state.party.lead] : state.player
export const isDriven = (state, hero) => !state.party || leadOf(state) === hero

// A new body of class `key` standing where the lead stands, set up as a run
// sets a hero up, with the lead's tanks full. The party's things win over the
// new body's empty ones. Not seated: the caller seats it.
export function joinMember(state, key) {
  const party = state.party, lead = leadOf(state)
  const member = makePlayer(lead.x, lead.y, lead.bonuses)
  Object.assign(member, HERO_START, {
    px: lead.px, py: lead.py, attackMode: key,
    maxHp: lead.maxHp, hp: lead.maxHp,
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

// The `party` cheat word, suffix-matched like the others (systems/cheats.js).
export const parsePartyCheat = buffer => /party$/i.test(String(buffer))
