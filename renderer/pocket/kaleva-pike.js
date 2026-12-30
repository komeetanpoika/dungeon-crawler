// What moves and what sounds in the pike's marsh of the Kalevanlinna map, as it is
// played: the pike's shadow, going round its pond (drawn by render/pike.js), and the
// bell of the drowned church, which tolls for whoever comes by. Pure; DOM-free.
import { sfx } from '../systems/sfx.js'

const S = 32
const SPEED = 1               // tiles a second
const LONG = 6, EVERY = 0.25  // tiles from its nose to its tail; from one point of its spine to the next
const SWAY = 0.22             // tiles its tail swings to either side
const SINK = 1, RISE = 2      // seconds it takes to go under, and to come up again
const QUICK = 0.2, CHASE = 7  // the same when it hunts beside the pier; how fast it keeps up with him there, tiles a second
const NEAR = 12, AWAY = 40    // tiles from the jetty: so near the bell tolls; so far off it will toll again

// One frame of it: `place` is the marsh's (deep-parts.js layPlace: its points name the
// pier, the jetty and the bell, `swim` is the way round the pond) while he is on that
// map, null anywhere else. Sets
//   state.pike    null off that map, and for good once the pike is dead (life-ends.js:
//                 `place.beaten`), else { spine, a, at }: its spine as [px, py], from the
//                 nose to the tail; how much of it is seen, 0 to 1 (it is down out of sight
//                 while he is out on the pier, and while the pike itself is up:
//                 life-marsh.js `place.up`); how far it has swum, tiles. Roused, it is
//                 seen beside the planks where it is about to come up (`place.hunt`), its
//                 nose at `nose`, px
//   state.tolled  whether the bell has tolled for him since he last was away from it
export function tickMarsh(state, place, delta) {
  if (!place) { state.pike = null; state.tolled = false; return }
  const { player } = state, point = label => place.points.find(p => p.label === label)
  const { at: from, a: was, nose: before } = state.pike ?? { at: 0, a: 1 }, at = from + SPEED * delta
  const nose = noseAt(place.hunt, was > 0 ? before : null, delta)
  const down = place.up || place.roused || onPier(player, point('pier bank'), point('pier end'))
  const a = place.hunt ? Math.min(1, was + delta / QUICK) : down || nose ? Math.max(0, was - delta / (nose ? QUICK : SINK)) : Math.min(1, was + delta / RISE)
  state.pike = place.beaten ? null : { spine: nose ? spineBeside(nose, at) : spineAt(wayRound(place.swim), at), a, at, nose }
  const jetty = point('jetty'), off = Math.hypot(jetty.x - player.x, jetty.y - player.y)
  if (off >= AWAY) state.tolled = false
  else if (off <= NEAR && !state.tolled) {
    const { x, y } = point('bell')
    state.tolled = true
    sfx(state, 'marsh-bell', { px: x * S + S / 2, py: y * S + S / 2 })
  }
}

// on one of the planks, from the first beyond the bank to the last
function onPier({ x, y }, bank, end) {
  const between = (v, p, q) => v >= Math.min(p, q) && v <= Math.max(p, q)
  return between(x, bank.x, end.x) && between(y, bank.y, end.y) && !(x === bank.x && y === bank.y)
}

// ---- beside the pier ----
// Where its nose is while it hunts: it keeps up with the cell it makes for along the planks; seen no more (`was` null) or
// on the other side of them it is there at once. It stays where it was until it is out of sight.
function noseAt(hunt, was, delta) {
  if (!hunt) return was ?? null
  const [x, y] = [hunt.x, hunt.y].map(v => (v + 0.5) * S), far = was?.[1] === y ? x - was[0] : 0, most = CHASE * S * delta
  return [far ? was[0] + Math.max(-most, Math.min(most, far)) : x, y]
}
// Its spine there: along the planks, its tail to the deep water in the west, swinging.
function spineBeside([x, y], at) {
  const count = LONG / EVERY
  return Array.from({ length: count + 1 }, (_, k) => [x - k * EVERY * S, y + SWAY * S * (k / count) ** 2 * Math.sin(at * 9 - k * 0.26)])
}

// ---- its way ----
// The ring of cells rounded off (a closed cubic B-spline) and cut into even steps, about
// an eighth of a tile each: { points: [px, py] each, step: px }. Once for each ring.
const rounded = new WeakMap(), FINE = 16
function wayRound(swim) {
  let way = rounded.get(swim)
  if (way) return way
  const n = swim.length, middle = i => swim[(i + n) % n].map(v => (v + 0.5) * S), curve = []
  for (let i = 0; i < n; i++) for (let k = 0; k < FINE; k++) {
    const t = k / FINE, w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t ** 2 + 4) / 6, (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6, t ** 3 / 6]
    curve.push([0, 1].map(c => w.reduce((sum, v, j) => sum + v * middle(i + j - 1)[c], 0)))
  }
  curve.push(curve[0])
  const along = [0]
  for (let i = 1; i < curve.length; i++) along.push(along[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]))
  const round = along.at(-1), count = Math.round(round / (S / 8)), step = round / count, points = []
  for (let i = 0, j = 0; i < count; i++) {
    while (along[j + 1] < i * step) j++
    const t = (i * step - along[j]) / (along[j + 1] - along[j])
    points.push([0, 1].map(c => curve[j][c] + (curve[j + 1][c] - curve[j][c]) * t))
  }
  rounded.set(swim, way = { points, step })
  return way
}

// Its spine when it has swum `at` tiles: on the way behind its nose, and the farther
// back the more it swings from side to side.
function spineAt({ points, step }, at) {
  const n = points.length, spine = [], count = LONG / EVERY
  for (let k = 0; k <= count; k++) {
    const along = (at - k * EVERY) * S / step, i = Math.floor(along), t = along - i
    const [x0, y0] = points[((i % n) + n) % n], [x1, y1] = points[(((i + 1) % n) + n) % n]
    const swing = SWAY * (k / count) ** 2 * Math.sin(at * 2.4 - k * 0.26) * S / step
    spine.push([x0 + (x1 - x0) * t - (y1 - y0) * swing, y0 + (y1 - y0) * t + (x1 - x0) * swing])
  }
  return spine
}
