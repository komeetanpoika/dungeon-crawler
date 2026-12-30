// What only the strand has: the walrus's prize and his gong's hum, the drowned captain's round and his bell, and the
// three who rise when the sword is taken out of the salt of the white gate. life.js calls tickStrandLife once a frame
// while the party is there. (What the walrus does is his own: systems/monsters/mursu.js. Iku-Turso at the pier:
// life-ends.js.)
import { LIFE } from '../data/kaleva-life.js'
import { DAY_LENGTH } from '../data/weather.js'
import { rollChest } from './life-list.js'
import { struck, waySteps, along, keepHours, stirred } from './life-hours.js'
import { S, leadOf, bodiesOf } from './common.js'
import { inBout } from '../systems/monsters/mursu.js'
import { groundSteps, stepsFrom } from '../systems/ground.js'
import { noticed } from '../systems/brain.js'
import { sfx } from '../systems/sfx.js'
import { DAWN_AT } from '../systems/weather.js'

const WALRUS = 'strand/court/mursu-1', GONG = 'strand/court/kumistin-1'
const PRIZE = 'strand/court/prize'   // (its name among what is gone; it is nothing of the list's)
const RUNG = 4, HUM = 24             // what the prize is as a chest's; s from one hum to the next
const PACE = 50, BEHIND = [0, 1.6, 3, 4.4]   // px a second on his round; how many tiles behind him each of his goes
const BELL = 15, STROKES = [0, 0.9]  // s: two strokes of his bell in every fifteen seconds
const RISE = 5, NEAR = 10            // tiles from the driven hero that the three rise; from the sword, if he is still there

// The walrus as he is made: what he gives whoever beats him a second time, the same all through a game, and whether he has.
export function owes(life, e) {
  e.prize = rollChest(life.record.seed, PRIZE, RUNG)
  e.paid = PRIZE in life.record.gone
}
// It is given when it lies there, and not when he has yielded (`pay`: he is about to): so it is never lost with a save,
// nor there twice. Asked of whoever stands on a map before any of them is made anew, and before the game is written.
export function noteGiven(list, life) {
  if (PRIZE in life.record.gone) return
  const e = list.find(o => o.lifeKey === WALRUS)
  if (!e?.paid || e.walrus?.pay) return
  life.record.gone[PRIZE] = life.record.day
  life.asked = true
}

// The drowned captain's round, by the points of the list and back to the first; and where on it the hour has the one
// of that rank (0: himself). `day` counts the dawns there have been, so between midnight and dawn it is one behind.
const { round } = LIFE.strand.places.find(p => p.id === 'captain')
const stepsOf = map => waySteps(map, round.map(([x, y]) => [x, y]), { closed: true })
// (a stretch of it at a time, and then his ground: all at once it would be felt, the first time this is asked of a browser)
function workWay(life, map) {
  const c = life.captain ??= { way: null, steps: stepsOf(map), ground: null, each: new Map() }
  if (!c.way) { const { done, value } = c.steps.next(); if (done) c.way = value }
  return !!c.way
}
const wayOf = (life, map) => { while (!workWay(life, map)); return life.captain.way }
export const captainsWay = map => wayOf({}, map)
// A little more of both is worked out; his ground, when all is done.
export function workRound(life, map) {
  if (!workWay(life, map)) return null
  const c = life.captain, { done, value } = (c.ground ??= groundSteps(map, captainsReach(life, map))).next()
  return done ? value : null
}
const gone = (day, clock, rank) => ((day + (clock < DAWN_AT * DAY_LENGTH ? 1 : 0)) * DAY_LENGTH + clock) * PACE - BEHIND[rank] * S
export const captainAt = (way, day, clock, rank) => along(way, gone(day, clock, rank))

// Every seventh tile of it, and how many steps round that his ground reaches: what the list says of the stretch it lies
// on. (Round every tile of it he would come to where the path is seen.)
function captainsReach(life, map) {
  let leg = -1
  return wayOf(life, map).points.flatMap(({ x, y }, i) => {
    if (round[leg + 1]?.[0] === x && round[leg + 1][1] === y) leg++
    return i % 7 ? [] : [[x, y, round[leg][2]]]
  })
}

// He and his go by the clock (life-hours.js), and are met together: when one of them is after somebody, or struck, none
// of them walks on. His bell goes with him, and is still while they fight, and for good when he is dead.
function tickCaptain(state, life, delta, was, clock) {
  const crew = state.entities.filter(e => e.hp > 0 && !(e.dying > 0) && life.by.get(e.lifeKey)?.round)
  if (!crew.length) return
  const way = wayOf(life, state.map), { each } = life.captain
  const kept = e => { let m = each.get(e.lifeKey); if (!m) each.set(e.lifeKey, m = { way }); return m }
  const met = crew.some(e => e.onHisWay && stirred(e, kept(e)))
  for (const e of crew) keepHours(state, e, kept(e), gone(life.record.day, clock, life.by.get(e.lifeKey).rank), delta, { near: met })
  const he = crew.find(e => life.by.get(e.lifeKey).rank === 0)
  if (he && STROKES.some(at => struck(was, clock, BELL, at)) && !crew.some(noticed)) sfx(state, 'ship-bell', { px: he.px, py: he.py })
}

// The three of the white gate, just made (life.js bring), rise round whoever has taken the sword: on open ground, a third
// of a turn from one another, each in a ring on the ground. If the party is not by the gate any more they stand at it.
export function riseRound(state, pocket, three, sword) {
  const lead = leadOf(state)
  if (pocket.where !== 'strand' || Math.hypot(lead.x - sword.x, lead.y - sword.y) > NEAR) return
  const { map } = state, w = map[0].length, taken = bodiesOf(state).map(b => [b.x, b.y])
  const open = [...stepsFrom(map, lead.x, lead.y, RISE + 3).keys()].map(i => [i % w, Math.floor(i / w)]).filter(([x, y]) => Math.abs(Math.hypot(x - lead.x, y - lead.y) - RISE) <= 1)
  three.forEach((e, i) => {
    const turn = (i / three.length - 0.25) * Math.PI * 2, u = lead.x + Math.cos(turn) * RISE, v = lead.y + Math.sin(turn) * RISE
    const free = open.filter(([x, y]) => taken.every(([a, b]) => Math.hypot(a - x, b - y) >= 2))
    if (!free.length) return
    const far = ([x, y]) => Math.hypot(x - u, y - v), [x, y] = free.reduce((a, b) => (far(b) < far(a) ? b : a))
    taken.push([x, y])
    Object.assign(e, { x, y, px: x * S + S / 2, py: y * S + S / 2 })
    state.shockwaves.push({ px: e.px, py: e.py, t: 0, dur: 0.6, maxRadius: 1.5 * S, color: '#c4e2ff' })
  })
  sfx(state, 'bones-rise', { px: lead.px, py: lead.py })
}

export function tickStrandLife(state, life, delta, was, clock) {
  tickCaptain(state, life, delta, was, clock)
  if (!struck(was, clock, HUM)) return
  const one = key => state.entities.find(e => e.lifeKey === key), gong = one(GONG), walrus = one(WALRUS)
  if (gong && !(walrus && inBout(walrus))) sfx(state, 'gong-hum', { px: gong.px, py: gong.py })
}
