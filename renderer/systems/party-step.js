// The followers' frame (the party of three): game.js calls stepFollowers once
// a frame, on foot, after the driven member has walked and before anything
// underfoot fires. The party's flow field is taken once, outside any lens;
// then each follower gets its slot and its record (systems/party-follow.js)
// and either walks there through the hero's own step (heroMove and
// heroFight, systems/hero-step.js, with state.player pointed at it for the
// step) or is set down beside the driven member. Its walk animation ticks
// either way. No second walk or fight code: what the record does not press
// (attack, shield, talk, swap) a follower never does. (The camera's glide is
// not theirs: update() advances it once a frame, on the coach too.)
import { followerKeys, leadOf, partyField, seatFollower, withHero } from './party.js'
import { slotTile, followInput } from './party-follow.js'
import { heroMove, heroFight } from './hero-step.js'
import { tickWalk } from './walk.js'

export function stepFollowers(state, dt, hooks) {
  const keys = followerKeys(state)
  if (!keys.length) return
  const lead = leadOf(state), n = keys.length
  const { nav, field } = partyField(state)
  keys.forEach((k, i) => {
    const m = state.party.members[k]
    const slot = slotTile(nav, field, lead, i, n)
    const { input, seat } = followInput(m, lead, { nav, field, slot }, dt)
    if (seat) seatFollower(state, k, i, n)
    else withHero(state, m, () => {
      const mv = heroMove(state, m, input, dt, hooks)
      heroFight(state, m, input, dt, hooks, mv)
    })
    tickWalk(m, dt)
  })
}
