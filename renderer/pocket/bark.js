// What the birch-bark map of the Kalevanlinna map knows (render/bark.js draws it). In the city and round it, on the
// bark's white side, it knows where the party is. In a region the bark is turned over, and of the region it never says
// where anything is: only which landmarks the party has come to, in their order; about how far it is from the last one
// to the next; about which way the next one lies; and by which of them the party would wake. A region stays a place to
// find one's way in. What has been come to is kept in the map's save (life-save.js `seen`). DOM-free.
import { LIFE } from '../data/kaleva-life.js'
import { CHAINS } from './kaleva-chain.js'

export const COME = 15     // tiles: this near a landmark they have come to it (the shortest way goes by the drowned
                           // church at 13, and the sea draws back at the tower at 14)
const BESIDE = 8           // this near what the sparks lead to they lead no further
export const STEPS = 6     // in how many steps the ember goes from one landmark to the next

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// A region's landmarks in the order they come, [{ id, name, x, y }], and last its guardian's place, `end`.
export function chainOf(pocket, region) {
  const { topology: T, laid } = pocket.regions[region]
  const at = ({ a, d }) => { const { x, y } = T.cell(a, d); return { x, y } }
  return [...laid.marks.map(m => ({ id: m.id, name: m.name, ...at(m) })), { id: 'end', name: CHAINS[region].place, ...at(laid.place) }]
}
// where the region opens onto the city's land
const homeOf = ({ topology: T }) => T.cell((T.mouth.a0 + T.mouth.a1) >> 1, 0)

// Whether the region's guardian is dead.
const ENDS = Object.fromEntries(Object.entries(LIFE).map(([region, { places }]) => [region, places.filter(p => p.kind === 'end').flatMap(p => p.who.map(([who]) => `${region}/${p.id}/${who}`))]))
const wonIn = (region, { gone }) => ENDS[region].every(name => name in gone)

// The party is at (x, y): a landmark it has come to is burnt in. True if there is a new one.
export function noteMarks(pocket, { record }, { x, y }) {
  const region = pocket.where
  if (region === 'outside') return false
  const mine = record.seen?.[region] ?? [], come = chainOf(pocket, region).filter(m => !mine.includes(m.id) && far(m, { x, y }) <= COME)
  if (!come.length) return false
  record.seen = { ...record.seen, [region]: [...mine, ...come.map(m => m.id)] }
  return true
}

// What is to be seen on the bark now.
//   outside:  { where, x, y, won }        `won`: the regions whose guardian is dead
//   region:   { where, seen, next, won, step, dir, wake }
//     seen    the landmarks come to, in their order on the way
//     next    the one the sparks blow towards: the first after the furthest they have come to; `home` when it is won
//     step    0 to STEPS - 1: how much nearer it is than the last one was (won: how much nearer home than the end is)
//     dir     the way there, 0 to 7 from the east by the south; null beside it
//     wake    the landmark nearest to the fire they would wake at, null if none has been come to: where the way
//             begins; undefined if that fire is not here
export function barkOf(pocket, { record, by }, { x, y }) {
  const { where } = pocket
  if (where === 'outside') return { where, x, y, won: Object.keys(pocket.regions).filter(region => wonIn(region, record)) }
  const chain = chainOf(pocket, where), home = homeOf(pocket.regions[where]), here = { x, y }, won = wonIn(where, record)
  const seen = chain.filter(m => record.seen?.[where]?.includes(m.id)), last = chain.indexOf(seen.at(-1))
  const to = won ? home : chain[Math.min(last + 1, chain.length - 1)], from = won ? chain.at(-1) : chain[last] ?? home
  const gone = from === to ? 1 : 1 - far(here, to) / far(from, to), fire = by.get(record.fire)
  return {
    where, seen: seen.map(m => m.id), next: won ? 'home' : to.id, won,
    step: Math.max(0, Math.min(STEPS - 1, Math.floor(gone * STEPS))),
    dir: far(here, to) <= BESIDE ? null : Math.round(Math.atan2(to.y - y, to.x - x) / (Math.PI / 4)) & 7,
    wake: fire?.region !== where ? undefined : seen.reduce((best, m) => (best && far(best, fire) <= far(m, fire) ? best : m), null)?.id ?? null,
  }
}

// The line under the bark held up, in the signposts' words.
export function barkLine({ where, seen, next, won }) {
  if (where === 'outside') return 'Kalevanlinna.'
  const { title, marks, place } = CHAINS[where], name = id => (id === 'end' ? place : marks.find(([m]) => m === id)[1])
  if (won) return 'It is done here. The sparks blow home.'
  if (seen.includes('end')) return `This is ${place}.`
  return seen.length ? `Past ${name(seen.at(-1))}. Next, ${name(next)}.` : `${title} First, ${name(next)}.`
}
