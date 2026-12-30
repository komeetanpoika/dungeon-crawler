// What only the marsh has: the great pike at the end of its pier. What it does is its own (systems/monsters/lurker.js):
// it comes up for a piece of raw meat, which it takes, and goes down at the first blow; from then on it hunts whoever is
// on the planks (hauki-hunt.js). It keeps its wounds (`scars`: life.js). What it leaves when it is dead: life-ends.js.
import { NO_BAIT } from '../wilds/city/sampo-places.js'
import { leadOf } from './common.js'
import { thinkLong } from './life-ends.js'
import { isWaterSkin } from '../terrain/lib.js'

const PIKE = 'marsh/pond/hauki-1', BAIT = 'meat'
const ANGRY = 'Now it is angry. Watch for its shadow.'

// Once a frame while the party is in the marsh. It is told where it may come up and where the bait is held out; and
// whoever stands there without any is told what it wants, once a visit, after the party has seen that something is there.
// For its shadow (kaleva-pike.js): `place.up`: it is up, so nothing swims round the pond; `place.hunt`: the cell beside
// the planks it is making for, null while it makes for none; `place.roused`: it hunts.
export function tickPike(state, pocket, life) {
  const { place } = pocket.regions.marsh, e = state.entities.find(o => o.lifeKey === PIKE)
  const does = e?.lurk?.state ?? 'under'
  place.up = does !== 'under' && does !== 'stalk'
  place.roused = !!e?.hunter?.on
  place.hunt = place.roused && does === 'stalk' ? { x: e.lurk.col, y: e.hunter.y + e.lurk.side } : null
  if (!e) return
  const point = label => place.points.find(p => p.label === label), end = point('pier end'), lead = leadOf(state)
  e.lurkSpots ??= [point('lair 1')]
  e.lurkPier ??= end
  e.hunter ??= { ...planks(pocket.regions.marsh.map, end, point('pier bank')), on: false, off: 0 }
  if (place.roused && !life.said.has('angry') && !state.feedback.bubble) {
    life.said.add('angry')
    thinkLong(state, ANGRY)
  }
  if (place.up || place.roused || !e.lurk || !life.said.has('end') || life.said.has('bait') || state.feedback.bubble || lead.x !== end.x || lead.y !== end.y || lead.inventory.some(i => i.kind === BAIT)) return
  life.said.add('bait')
  thinkLong(state, NO_BAIT)
}

// The planks beside which it can come up: from the pier's end towards the bank as far as there is water on both sides.
function planks(map, end, bank) {
  const wet = (x, y) => isWaterSkin(map[y][x].skin)
  let x = end.x
  while (x + 1 < bank.x && wet(x + 1, end.y - 1) && wet(x + 1, end.y + 1)) x++
  return { y: end.y, x0: end.x, x1: x }
}
