// The people of the city on the Kalevanlinna map. The town's own code runs as it does in the Wilds (wilds/city/
// runtime.js and what hangs on it); this file is what stands in for the Wilds' world there: where the city lies on the
// map the party is on, which day it is, and when the town is near enough to be lived in. On the outside it is there
// always; into a region it goes along for the first stretch, for from a region's mouth the city's edge can be seen, and
// its people are there on both sides of the line. Farther in there is no town, and on the way home everybody is where
// the clock says (as in the Wilds, when the city comes back into the window). DOM-free: the game's hooks are passed in.
//
//   pocket.town = { seed, day, near, ground, stocksDay, sampo, elsewhere, local, news, tale, … }
//     day         counts midnights (the map's own `day` counts mornings)
//     stocksDay   the day the party sat in the stocks, kept in the map's record (life-save.js `stocks`)
//     local, news what its people and its crier tell of this map, and `tale` Seppo of the Sampo's pieces
//                 (data/kaleva-town.js)
//     sampo       the city's long story, how far it has come (wilds/city/sampo.js): the flags in the map's record itself.
//                 Those the Wilds set when a guardian falls there (`won_…`) stay unset: here the map's list says who is gone
//     elsewhere   the lists of all that is not under the party's feet: the Sampo lies about once, on whatever map
import { CITY } from '../wilds/city/geometry.js'
import { arriveCity, tickCity } from '../wilds/city/runtime.js'
import { clearCrime } from '../wilds/city/law.js'
import { loadSampo } from '../wilds/city/sampo.js'
import { DAY_LENGTH } from '../data/weather.js'
import { TALE, localLine, newsOf, wonOf } from '../data/kaleva-town.js'
import { DAWN_AT } from '../systems/weather.js'
import { worldOf } from './kaleva.js'
import { elsewhere } from './kaleva-indoors.js'
import { signsFor } from './kaleva-session.js'
import { leadOf } from './common.js'

// Tiles from the city within which the town is there, and beyond which it is gone. (Nobody of it is an entity farther
// than 52 tiles from the party: runtime.js nearRadius.)
export const NEAR = 64, GONE = 72

export function makeTown(pocket, record) {
  record.sampo = loadSampo(record.sampo)
  const town = { seed: pocket.seed, day: 0, near: false, where: null, ground: null, record, sampo: record.sampo, won: null, local: null, tale: TALE, news: () => newsOf(record.gone),
    elsewhere: state => elsewhere(state, pocket) }
  Object.defineProperty(town, 'stocksDay', { get: () => record.stocks, set: day => { record.stocks = day } })
  return town
}

// The town's day at that hour of the map's: its mornings, and one more from midnight until dawn, when the map's own
// count comes after it.
export const townDay = (day, clock) => day + (clock < DAWN_AT * DAY_LENGTH ? 1 : 0)

// Where the map the party is on lies in the world of the city's tiles (wilds/city/ground.js).
function groundAt({ where, outside, regions }) {
  const o = worldOf(0, 0)
  // (mends: mouth-session.js tellMaps puts the grids right as a cell is marked)
  if (where === 'outside') return { ox: o.X, oy: o.Y, mends: true, holds: (x, y) => x >= 0 && y >= 0 && x < outside.w && y < outside.h }
  const T = regions[where].topology
  return { ox: o.X - T.offset.dx, oy: o.Y - T.offset.dy, mends: true, holds: (x, y) => { const p = T.toOutside(x, y); return T.zone(p.X, p.Y) } }
}

// how many tiles off the city's cells the party is
function apart(state, { ox, oy }) {
  const { x, y } = leadOf(state), X = x + ox - CITY.wx0 * 80, Y = y + oy - CITY.wy0 * 80, far = v => Math.max(0, -v, v - CITY.size + 1)
  return Math.max(far(X), far(Y))
}

// Whoever of the town stayed on a map the party has left is a body no more, and goes on with his day from there.
function leaveBehind(state, pocket) {
  const run = state.cityRun
  for (const [map, list] of Object.entries(pocket.kept)) {
    if (!list.some(e => e.cityKey !== undefined)) continue
    for (const e of list) {
      const w = e.cityKey !== undefined && (run?.people.get(e.cityKey) ?? run?.animals.get(e.cityKey))
      if (w && w.entity === e) { w.entity = null; w.mode = 'far' }
    }
    pocket.kept[map] = list.filter(e => e.cityKey === undefined)
  }
}
function settleOn(state, pocket) {
  const { town } = pocket
  if (town.where === pocket.where) return
  leaveBehind(state, pocket)
  town.where = pocket.where
  town.ground = groundAt(pocket)
}

// the hour, and what has been won: when that changes the townsfolk speak of it in the same moment (runtime.js keepLines)
function tellTime(town, hooks) {
  const { record } = town, won = wonOf(record.gone)
  town.day = townDay(record.day, hooks.clock())
  if (won !== town.won) { town.won = won; town.local = person => localLine(person, record.gone) }
}

// The party is set down anew, by a new game, one gone on with, or a fall: everybody is where the clock says in this very
// frame, and the watch knows of nothing.
export function arriveTown(state, pocket, hooks) {
  const { town } = pocket
  town.where = null
  settleOn(state, pocket)
  tellTime(town, hooks)
  town.near = apart(state, town.ground) <= NEAR
  arriveCity(state, town, hooks, { fresh: true })
  clearCrime(state)
}

// Once a surface frame, after life.js tickLife (which counts the mornings).
export function tickTown(state, pocket, delta, hooks) {
  const { town } = pocket
  settleOn(state, pocket)
  tellTime(town, hooks)
  const off = apart(state, town.ground)
  if (town.near ? off > GONE : off <= NEAR) {
    town.near = !town.near
    arriveCity(state, town, hooks, { later: true })
  }
  tickCity(state, town, delta, hooks)
}

// Has the driven one just stepped on the coach's stop? (Once a step, as in the Wilds: wilds/coach.js tickCoach.)
export function onStop(state, { where, outside: { coach } }) {
  const on = where === 'outside' && state.player.x === coach.x && state.player.y === coach.y, stepped = on && !state.coachHold
  state.coachHold = on
  return stepped
}

// What the party can read and enter where it stands: the outside's signs, and the city's doors while its people are
// there; in a region neither, for they lie at the outside's tiles.
export function landThings(state, pocket) {
  state.signs = signsFor(pocket)
  state.houseDoors = pocket.town && pocket.where === 'outside' ? pocket.outside.doors : []
}
