// What is at the end of a region: its guardian, what the party says as it comes near, and what the guardian leaves.
// life.js calls tickEnd once a frame. The words and the things are the Wilds' own (wilds/city/sampo-places.js).
import { JAW, PIECES } from '../wilds/city/sampo.js'
import { REMARK, WON, lay } from '../wilds/city/sampo-places.js'
import { isNight } from '../systems/weather.js'
import { sfx } from '../systems/sfx.js'
import { sayDuration, think } from '../systems/feedback.js'
import { UNSEEN, leadOf } from './common.js'

// (time to read it: these are said once)
export const thinkLong = (state, text) => think(state, text, sayDuration(text))

// `who` keeps it; within `near` tiles of the point `from` the party remarks on it, `byDay` alone or at any hour; and by
// the point `at` lies what it `leaves`. `said`: what the Wilds call the place, where that is not the region's name.
const ENDS = {
  // the lion at the lock (what hurts it: systems/monsters/pohjanvahti.js); by night nobody would see that it is dark there
  mountain: { who: 'mountain/bowl/pohjanvahti-1', from: 'vault', near: 30, byDay: true, at: 'vault', leaves: ['sampo_mountain'] },
  // the pike at the end of its pier (life-marsh.js)
  marsh: { who: 'marsh/pond/hauki-1', from: 'pier bank', near: 10, at: 'pier end', leaves: ['sampo_marsh', JAW] },
  // Iku-Turso, who hunts whoever walks the long pier (systems/monsters/lurker.js, by the `lairs` of the list)
  strand: { who: 'strand/pier/ikuturso-1', from: 'pier bank', near: 10, at: 'pier end', leaves: ['sampo_sea'], said: 'sea' },
}

// Which flag of the story says that somebody in the city has got it (wilds/city/sampo-run.js handovers).
const HANDED = { [JAW]: 'jaw', ...Object.fromEntries(Object.entries(PIECES).map(([kind, { item }]) => [item, kind])) }

// While it lives the party remarks on it, once a visit. Dead, `place.beaten` says so to whatever else goes with it, for
// good (the dark over the bowl: kaleva-bowl.js; the shadow in the pond: kaleva-pike.js; the whirl off the pier:
// kaleva-shore.js), and what it leaves lies there. What is asked is not whether it has just died, but whether the thing is
// anywhere: the party may have fallen in the same moment, and left the game before it was back here. What Seppo or Väinö
// has got is there no more. What was put down somewhere and left there stays, until the party looks for it here: come
// within LOOK tiles of the place, with the thing nowhere in view, they find it here and it is gone from where it was.
const LOOK = 12
export function tickEnd(state, pocket, life, clock) {
  const end = ENDS[pocket.where]
  if (!end) return
  const { place } = pocket.regions[pocket.where], words = end.said ?? pocket.where, point = label => place.points.find(p => p.label === label), lead = leadOf(state)
  place.beaten = end.who in life.record.gone
  if (!place.beaten) {
    const { x, y } = point(end.from)
    if (life.said.has('end') || (end.byDay && isNight(clock)) || state.feedback.bubble || Math.max(Math.abs(x - lead.x), Math.abs(y - lead.y)) > end.near) return
    life.said.add('end')
    thinkLong(state, REMARK[words])
    return
  }
  const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), looking = far(point(end.at), lead) <= LOOK
  const lists = [state.entities, ...Object.values(pocket.kept)]
  const missing = kind => {
    if (lead.inventory.some(i => i.kind === kind)) return false
    if (!lists.some(list => list.some(e => e.contents?.type === kind))) return true
    if (!looking || state.entities.some(e => e.contents?.type === kind && far(e, lead) <= UNSEEN)) return false
    for (const list of lists) for (let i = list.length - 1; i >= 0; i--) if (list[i].contents?.type === kind) list.splice(i, 1)
    return true
  }
  const flags = life.record.sampo?.flags ?? {}
  const laid = end.leaves.filter(kind => !flags[HANDED[kind]] && missing(kind) && lay(state, { spawn: spawns => life.build(spawns, state.map) }, kind, point(end.at)))
  if (!laid.length) return
  thinkLong(state, WON[words])
  sfx(state, 'key-pickup', { px: lead.px, py: lead.py })
}
