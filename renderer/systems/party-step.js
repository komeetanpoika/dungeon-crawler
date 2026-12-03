// The followers' frame (the party of three): game.js calls stepFollowers once
// a frame, on foot, after the driven member has walked and before anything
// underfoot fires. The party's flow field and the foes the helpers may take
// on (systems/party-brain.js engaged) are taken once, outside any lens; then
// each follower gets its slot (systems/party-follow.js) and its record from
// the helpers' brain (party-brain.js helperInput: the follow walk, or the
// fight) and either steps through the hero's own step with it (heroPresses,
// heroMove and heroFight, systems/hero-step.js, with state.player pointed at
// it for the step, and its release between: hero-input.js brainRelease) or is
// set down beside the driven member. Its walk animation ticks either way. No
// second walk or fight code: what the record does not press (a consumable,
// talk, swap) a follower never does. (The camera's glide is not theirs:
// update() advances it once a frame, on the coach too.)
// A follower down (fainted, or at 0 health until the faint pass) is not
// stepped and its walk does not tick: it lies where it fell. It keeps its
// place in the count, so the others' slots do not jump when it falls or wakes.
import { followerKeys, leadOf, partyField, slotField, seatFollower, withHero, isConscious, eachBody } from './party.js'
import { slotTile } from './party-follow.js'
import { engaged, helperInput } from './party-brain.js'
import { heroPresses, heroMove, heroFight } from './hero-step.js'
import { brainRelease } from './hero-input.js'
import { tickWalk } from './walk.js'
import { tickRain } from './hammer.js'
import { tickSandSlow } from './sand-slow.js'
import { tickPoison } from './poison.js'
import { besideWater } from '../wilds/heat.js'

// What wears off on every member, not only the driven one: the cloud's rain,
// the antlion's sand and a sting's poison (its bites, and the water that
// washes it out).
export function settleBodies(state, delta) {
  eachBody(state, h => {
    tickRain(h, delta)
    tickSandSlow(h, delta)
    if (h.poison) tickPoison(state, delta, { water: !state.cave && besideWater(state.map, h.x, h.y) })
  })
}

export function stepFollowers(state, dt, hooks) {
  const keys = followerKeys(state)
  if (!keys.length) return
  const lead = leadOf(state), n = keys.length
  const { nav, field } = partyField(state)
  const foes = state.entities.filter(engaged)
  keys.forEach((k, i) => {
    const m = state.party.members[k]
    if (!isConscious(m)) return
    const slot = slotTile(nav, field, lead, i, n)
    const view = { nav, field, slot, slotField: slotField(state, i, slot), foes, map: state.map }
    const { input, seat } = helperInput(m, lead, view, dt)
    if (seat) seatFollower(state, k, i, n)
    else withHero(state, m, () => {
      heroPresses(state, m, input, hooks)
      const mv = heroMove(state, m, input, dt, hooks)
      brainRelease(m, input)
      heroFight(state, m, input, dt, hooks, mv)
    })
    tickWalk(m, dt)
  })
}
