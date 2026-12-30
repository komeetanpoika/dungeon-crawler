// What only the marsh has: the great pike at the end of its pier. What it does is its own (systems/monsters/lurker.js):
// it comes up for a piece of raw meat, which it takes, and goes down at the first blow. It keeps its wounds (`scars`:
// life.js). What it leaves when it is dead: life-ends.js.
import { NO_BAIT } from '../wilds/city/sampo-places.js'
import { leadOf } from './common.js'
import { thinkLong } from './life-ends.js'

const PIKE = 'marsh/pond/hauki-1', BAIT = 'meat'

// Once a frame while the party is in the marsh. It is told where it may come up and where the bait is held out; and
// whoever stands there without any is told what it wants, once a visit, after the party has seen that something is there.
// `place.up`: it is up, so nothing else swims round the pond (kaleva-pike.js).
export function tickPike(state, pocket, life) {
  const { place } = pocket.regions.marsh, e = state.entities.find(o => o.lifeKey === PIKE)
  place.up = !!e?.lurk && e.lurk.state !== 'under'
  if (!e) return
  const point = label => place.points.find(p => p.label === label), end = point('pier end'), lead = leadOf(state)
  e.lurkSpots ??= [point('lair 1')]
  e.lurkPier ??= end
  if (place.up || !e.lurk || !life.said.has('end') || life.said.has('bait') || state.feedback.bubble || lead.x !== end.x || lead.y !== end.y || lead.inventory.some(i => i.kind === BAIT)) return
  life.said.add('bait')
  thinkLong(state, NO_BAIT)
}
