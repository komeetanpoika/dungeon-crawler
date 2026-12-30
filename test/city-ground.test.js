// Where the map under the hero lies in the world, as the town asks it (wilds/city/ground.js): the Wilds' window, or a
// fixed map with a ground of its own, bigger than a window and with the city at no whole piece of it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundOf, cityNear } from '../renderer/wilds/city/ground.js'
import { arriveCity, tickCity } from '../renderer/wilds/city/runtime.js'
import { stocksWorld, seat } from '../renderer/wilds/city/law.js'
import { cityFor } from '../renderer/wilds/city/build.js'
import { makeNpc } from '../renderer/systems/npc.js'
import { makeFeedback } from '../renderer/systems/feedback.js'
import { TILE } from '../renderer/systems/entities.js'
import { DAY_LENGTH } from '../renderer/data/weather.js'

const S = 32, W = 320, H = 336, AT = { x: 112, y: 80 }

test('in the Wilds it is the window: its first piece, and no cell past it', () => {
  const g = groundOf({ origin: { wx: -1, wy: 1 } })
  assert.deepEqual([g.ox, g.oy], [-80, 80])
  assert.deepEqual([g.holds(0, 0), g.holds(239, 239), g.holds(240, 0), g.holds(0, 240), g.holds(-1, 5)], [true, true, false, false, false])
  assert.equal(groundOf({}), null)
  assert.equal(cityNear({}), false)
  assert.deepEqual([cityNear({ origin: { wx: -1, wy: 1 } }), cityNear({ origin: { wx: 2, wy: 2 } }), cityNear({ origin: { wx: -2, wy: 2 } })], [true, false, true])
})

test('a world with a ground of its own gives that one, and says itself whether the town is near', () => {
  const ground = { ox: 3, oy: 4, holds: () => true }
  assert.ok(groundOf({ ground, origin: { wx: 9, wy: 9 } }) === ground)
  assert.deepEqual([cityNear({ ground, near: true }), cityNear({ ground, near: false })], [true, false])
})

// the city in a field of grass 320 x 336, its cell (0, 0) at (112, 80)
function field({ at, holds = (x, y) => x >= 0 && y >= 0 && x < W && y < H, frac = 0.5 }) {
  const city = cityFor(7)
  const map = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
    const c = city.cells[y - AT.y]?.[x - AT.x]
    return c ? { ...c } : { tile: TILE.FLOOR, skin: 'ow_grass_0', overlay: null }
  }))
  const x = at.x + AT.x, y = at.y + AT.y
  const state = { map, entities: [], feedback: makeFeedback(), sfx: { cues: [], muted: false }, player: { x, y, px: x * S + 16, py: y * S + 16, hp: 5, maxHp: 5 } }
  const world = { seed: 7, near: true, day: 3, ground: { ox: -AT.x, oy: 160 - AT.y, holds } }
  const hooks = { spawn: list => list.map(makeNpc).filter(Boolean), clock: () => frac * DAY_LENGTH, day: () => 3, viewHalf: () => ({ w: 20, h: 12 }), sfx() {}, hurt() {} }
  arriveCity(state, world, hooks, { fresh: true })
  return { state, world, hooks }
}
const townOf = state => state.entities.filter(e => e.cityKey !== undefined)

test('people stand past a window\'s width, each where his day has him', () => {
  const { state, world, hooks } = field({ at: { x: 136, y: 74 } })
  for (let n = 0; n < 5; n++) tickCity(state, world, 0.05, hooks)
  const town = townOf(state)
  assert.ok(town.some(e => e.x >= 240), 'nobody east of map column 240')
  for (const e of town) {
    const w = state.cityRun.people.get(e.cityKey) ?? state.cityRun.animals.get(e.cityKey)
    assert.ok(w.entity === e && Math.hypot(e.px / S - 0.5 - AT.x - w.X, e.py / S - 0.5 + (160 - AT.y) - w.Y) < 1.5, `${e.cityKey} is not where he is`)
    assert.equal(state.map[e.y][e.x].tile, TILE.FLOOR)
  }
})

test('nobody is made on ground that is not the town\'s', () => {
  const all = townOf(field({ at: { x: 79, y: 74 } }).state).length
  const west = field({ at: { x: 79, y: 74 }, holds: x => x < AT.x + 79 })
  assert.ok(townOf(west.state).length > 3 && townOf(west.state).length < all)
  assert.ok(townOf(west.state).every(e => e.x < AT.x + 80))
})

test('the stocks are found on it too', () => {
  const { state, world } = field({ at: { x: 79, y: 74 } }), { X, Y } = stocksWorld(world)
  state.player.stocks = { t: 60, fade: 0, seated: false }
  assert.equal(seat(state, world), true)
  assert.deepEqual([state.player.x, state.player.y, world.stocksDay], [X + AT.x, Y - 160 + AT.y, 3])
  const off = field({ at: { x: 79, y: 74 }, holds: () => false })
  off.state.player.stocks = { t: 60, fade: 0, seated: false }
  assert.equal(seat(off.state, off.world), false)
})
