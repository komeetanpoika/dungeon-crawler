// What goes by the clock on the Kalevanlinna map: the ogre's day (life-mountain.js), the drowned captain's round
// (life-strand.js), and every sound that is heard from far off.
//
// Whoever goes by the clock is where the hour has him on a way of his own, so whoever comes by finds him there. Whoever
// he notices, or whoever strikes him, has him to fight wherever that is; ten seconds after it is over he goes back to his
// way, is whole there, and walks on a little faster until he is where the hour says again. He is moved at once only where
// nobody of the party can see it.
import { DAY_LENGTH } from '../data/weather.js'
import { buildNavGrid, findPath } from '../systems/nav.js'
import { act } from '../systems/act.js'
import { S, leadOf, unseen } from './common.js'

export const CALM = 10              // s after a fight or a blow before he goes by the clock again
const CATCH_UP = 62                 // px a second while he is behind it, or on his way back

// Whether the moment `at` of every `every` seconds has come since the last frame, `was` the hour then.
export const struck = (was, clock, every, at = 0) => (((clock - at) % every) + every) % every < (clock - was + DAY_LENGTH) % DAY_LENGTH

// The way by foot through `stops` ([x, y]), and back to the first if it is `closed`: the middles of its tiles, how far
// along it (px) each lies, and how long it is. (The first tile of a closed one is there twice, as its last too.)
export function wayThrough(map, stops, how) {
  const steps = waySteps(map, stops, how)
  for (;;) { const { done, value } = steps.next(); if (done) return value }
}
// The same, worked out from one stop to the next at each `next()`: a long one all at once would be felt.
export function* waySteps(map, stops, { closed = false } = {}) {
  const nav = buildNavGrid(map), [[x0, y0]] = stops, tiles = [{ x: x0, y: y0 }], at = [0]
  for (const [x, y] of closed ? [...stops.slice(1), stops[0]] : stops.slice(1)) { const from = tiles.at(-1); tiles.push(...findPath(nav, from.x, from.y, x, y, 1)); yield }
  const points = tiles.map(({ x, y }) => ({ x, y, px: x * S + S / 2, py: y * S + S / 2 }))
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].px - points[i - 1].px, points[i].py - points[i - 1].py))
  return { points, at, length: at.at(-1), closed }
}

// Where one is who has gone `walked` px along it; round and round on a closed one.
export function along({ points, at, length, closed }, walked) {
  if (closed) walked = ((walked % length) + length) % length
  let i = 0
  while (i < points.length - 2 && at[i + 1] <= walked) i++
  const a = points[i], b = points[i + 1], k = (walked - at[i]) / (at[i + 1] - at[i])
  return { px: a.px + (b.px - a.px) * k, py: a.py + (b.py - a.py) * k }
}
// from one point of it to another: the shorter way round on a closed one
function gap({ length, closed }, from, to) {
  const d = to - from
  return closed ? d - Math.round(d / length) * length : d
}

// of the points on his way, how far along it the one is for which `cost` is least
const least = ({ points, at }, cost) => at[points.reduce((b, p, i) => (cost(p, at[i]) < cost(points[b], at[b]) ? i : b), 0)]
// as near to `walked` as he can be without the party seeing it
const hidden = (way, walked, lead) => unseen(lead, tileOf(along(way, walked))) ? walked : least(way, (p, at) => (unseen(lead, p) ? Math.abs(gap(way, at, walked)) : Infinity))
const tileOf = ({ px, py }) => ({ x: Math.floor(px / S), y: Math.floor(py / S) })
function moveTo(e, { px, py }) {
  if (Math.abs(px - e.px) > 0.1) e.facing = px > e.px ? 'east' : 'west'
  Object.assign(e, { px, py }, tileOf({ px, py }))
}

// Whether something has come between him and his way since the last frame: he is after somebody, struck, or held fast.
// (`m.sleeps`: a sleeper is held by nothing but his sleep.)
export const stirred = (e, m) => e.rootTimer > 0 || (e.stunTimer > 0 && !m.sleeps) || e.hp < m.hp || e.ai.mode !== 'patrol'

// One frame of `e`, whom the hour has `to` px along `m.way`. `near`: he is not calm whatever he does himself. `m` is
// kept from frame to frame: { way, walked, calm, hp }. True when he is calm and on his way.
export function keepHours(state, e, m, to, delta, { near = false } = {}) {
  const lead = leadOf(state), { way } = m, place = () => along(way, m.walked)
  // seen for the first time, or made anew (life.js rest): he stands on his way, and has no rounds of his own. (He is known
  // by a mark, for a blade puts a copy of him in his place at every stroke: systems/hero-swing.js.)
  if (!e.onHisWay) {
    e.onHisWay = true
    Object.assign(m, { hp: e.hp, calm: CALM, sleeps: false, walked: m.walked === undefined ? to : hidden(way, to, lead) })
    e.ai.patrolPoints = []
    moveTo(e, place())
  }
  m.calm = near || stirred(e, m) ? 0 : m.calm + delta
  m.hp = e.hp
  if (m.calm < CALM) {
    m.walked = least(way, p => Math.hypot(p.px - e.px, p.py - e.py))
    e.home = tileOf(place())
    return false
  }

  const step = CATCH_UP * delta, offWay = () => { const at = place(); return Math.hypot(at.px - e.px, at.py - e.py) }
  if (unseen(lead, e)) {
    const there = hidden(way, to, lead)
    if (offWay() > 1 || Math.abs(gap(way, there, to)) < Math.abs(gap(way, m.walked, to))) { m.walked = there; moveTo(e, place()) }
  }
  const off = offWay()
  if (off > 1) {
    const at = place(), t = tileOf(at), k = Math.min(1, step / off)
    // (`act` stops short of a tile's middle)
    if (e.x === t.x && e.y === t.y) moveTo(e, { px: e.px + (at.px - e.px) * k, py: e.py + (at.py - e.py) * k })
    else act(e, state, delta, { mode: 'patrol', target: t, speed: CATCH_UP })
    return false
  }
  if (e.inCombat || e.hp < e.maxHp) { e.hp = m.hp = e.maxHp; e.inCombat = false; e.opened = false }
  const ahead = gap(way, m.walked, to)
  m.walked = Math.abs(ahead) <= step ? to : m.walked + Math.sign(ahead) * step
  moveTo(e, place())
  return true
}
