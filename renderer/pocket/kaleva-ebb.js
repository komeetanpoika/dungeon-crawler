// The ebb of the strand (the Kalevanlinna map's third region): at each of its five
// landmarks, once and in their order, the sea draws back. The view leaves him and goes out
// along the way he will walk next, rests on the next landmark and comes home; meanwhile the
// world stands still. Here is what sets it off, how long it lasts, where the view is, when
// the edge of the sea passes a tile, and what is left of it. The land it bares:
// kaleva-tide.js; how it is drawn: render/ebb.js. DOM-free.
import { turnTiles, wayOf, edgeOf } from './kaleva-tide.js'
import { ease } from './strand-noise.js'
import { leadOf, S } from './common.js'
import { cameraPoint } from '../systems/party.js'
import { announce } from '../systems/feedback.js'
import { sfx } from '../systems/sfx.js'
import { dropNav, tickNav } from '../systems/nav.js'
import { bumpTileVersion } from '../systems/tile-dirty.js'

// The landmark each ebb is set off by: ORDER[n] by the one after level n.
export const ORDER = ['boats', 'whale', 'wreck', 'tower', 'pier']

// The view: tiles a second on its way out, and between which times (s); how long it rests; its way home
const PACE = 36, OUT = [3, 6.4], REST = 1.3, HOME = { least: 0.7, pace: 130, most: 2 }
// A fresh press makes it so many times as fast, but not in the first half second (he was walking, or striking).
const HURRY = 6, DEAF = 0.5
// The tiles turn within the first second, so many a frame at least. Its pictures it waits for no longer than this.
const TURN = 1, FEW = 60
export const WAIT = 0.5
// How far to either side of the view's way he has seen the land when it is over, in tiles.
const SEEN = 13
// The night while the view is away: moonlight, come and gone within so many seconds.
const MOON = { dark: 0.55, ambient: [110, 140, 205], fade: 0.6 }

const clamp = t => Math.max(0, Math.min(1, t)), smooth = t => ease(clamp(t))
const lengthOf = e => e.go + e.rest + e.back

// Does this event of the page hurry the one that runs? A key pressed anew, or a tap; a press the page made up itself
// does not: the touch stick (ui/touch-controls.js) makes one whenever the thumb held on it shifts a little.
export const hurries = e => e.isTrusted && !e.repeat

// Whether he, at (x, y) in tiles (a tile's middle at the whole number), sets off the next one: he is by its landmark.
export function due(tide, x, y) {
  const z = tide.zones[tide.level]
  return !!z && x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1
}

// The next one asked for wherever he stands (the cheat): those asked for while one runs come after it.
export function callEbb(state, tide) {
  tide.called = Math.min((tide.called ?? 0) + 1, tide.tides.length - (state.ebb?.to ?? tide.level))
}

// The next ebb begins: `state.ebb`. `line`: the view's way from him, in tiles, its corners rounded; `far`: how far
// along it each of its points lies. `still` (a device set to less motion): the land is there at once, and it is said.
export function startEbb(state, tide, { still = false } = {}) {
  const lead = leadOf(state), eye = cameraPoint(state), to = tide.level + 1
  const raw = [[eye.px / S - 0.5, eye.py / S - 0.5], ...wayOf(tide, to)], n = raw.length
  const line = raw.map((_, i) => {
    const r = Math.min(7, i, n - 1 - i)
    let x = 0, y = 0
    for (let j = i - r; j <= i + r; j++) { x += raw[j][0]; y += raw[j][1] }
    return [x / (2 * r + 1), y / (2 * r + 1)]
  })
  const far = [0]
  for (let i = 1; i < n; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const [x, y] = line[n - 1], home = Math.hypot(x - lead.px / S + 0.5, y - lead.py / S + 0.5)
  const ebb = state.ebb = {
    to, t: 0, go: Math.max(OUT[0], Math.min(OUT[1], far[n - 1] / PACE)), rest: REST, back: Math.min(HOME.most, HOME.least + home / HOME.pace),
    line, far, home: { px: lead.px, py: lead.py }, fast: false, waited: 0,
  }
  sfx(state, 'sea-ebbs')
  if (still) {
    turn(tide, ebb, Infinity)
    state.ebb = null
    announce(state, 'The sea draws back')
  }
  return ebb
}

// Once a frame while one runs: true, the world stands still. `pressed`: a fresh press since the last frame; `ready`:
// whether its pictures are there.
export function tickEbb(state, tide, delta, { pressed = false, ready = true } = {}) {
  const ebb = state.ebb
  if (!ebb) return false
  if (!ebb.t && !ready && ebb.waited < WAIT) { ebb.waited += delta; return true }
  if (pressed && ebb.t >= DEAF) ebb.fast = true
  // (home is where the camera would be without it: another lead may be taken in the bag, and it glides on to that one)
  ebb.home = cameraPoint(state)
  ebb.t += delta * (ebb.fast ? HURRY : 1)
  if (tide.level < ebb.to) {
    const all = tide.tides[ebb.to - 1].at.length
    turn(tide, ebb, ebb.t >= TURN ? Infinity : Math.max(FEW, Math.ceil(all * ebb.t / TURN) - tide.turned))
  }
  tickNav(tide.map)
  if (ebb.t >= lengthOf(ebb)) state.ebb = null
  return true
}

// Once a frame on the strand, before anything acts: sets off what is due or called, and from the next frame on goes on with it.
export function tickStrand(state, tide, delta, how) {
  if (!state.ebb) {
    const { px, py } = leadOf(state)
    if (tide.called > 0) tide.called--
    else if (!due(tide, px / S - 0.5, py / S - 0.5)) return false
    startEbb(state, tide, how)
    return !!state.ebb
  }
  return tickEbb(state, tide, delta, how)
}

// Some of its tiles put on the map. When they all are, the search for a way learns of it: the grids it has serve
// until new ones are made, a little a frame (nav.js tickNav; nothing he could walk on is shut). And what the view
// shows on its way counts as seen from then on: the fog is away by that time, and closes on it.
function turn(tide, ebb, most) {
  if (turnTiles(tide, ebb.to, most)) return
  bumpTileVersion(tide.map)
  tide.map._navJob ??= null
  dropNav(tide.map)
  const { map } = tide, { line } = ebb
  for (let i = 0; i < line.length; i++) {
    const [x, y] = line[i], [u, v] = line[i - 1] ?? line[i], n = Math.max(1, Math.ceil(Math.hypot(x - u, y - v) / 2))
    for (let k = 1; k <= n; k++) see(map, u + (x - u) * k / n, v + (y - v) * k / n)
  }
}
function see(map, x, y) {
  for (let b = Math.max(0, Math.ceil(y - SEEN)); b <= Math.min(map.length - 1, y + SEEN); b++) {
    const half = Math.sqrt(SEEN * SEEN - (b - y) * (b - y)), row = map[b]
    for (let a = Math.max(0, Math.ceil(x - half)); a <= Math.min(row.length - 1, x + half); a++) if (!row[a].explored) row[a].explored = true
  }
}

// Where the view is, in the map's pixels.
export function eyeOf({ t, go, rest, back, line, far, home }) {
  const l = smooth(t / go) * far[far.length - 1]
  let i = 1
  while (i < far.length - 1 && far[i] < l) i++
  const f = (l - far[i - 1]) / (far[i] - far[i - 1] || 1), [a, b] = line[i - 1], [c, d] = line[i], q = smooth((t - go - rest) / back)
  const px = (a + (c - a) * f + 0.5) * S, py = (b + (d - b) * f + 0.5) * S
  return { px: px + (home.px - px) * q, py: py + (home.py - py) * q }
}

// How far the sea has fallen, 0 to 1: a little before the view sets out, then with it, and the rest while it rests.
export function fallen({ t, go }) {
  const p = 0.14 * Math.min(1, t / 0.6) + 0.8 * smooth(t / go) + 0.3 * Math.max(0, t - go)
  return Math.min(1, p < 0.9 ? p + 0.012 * Math.sin(t * 5) : p)
}

// When its edge passes each tile, as `fallen` counts, 0.05 to 0.97: along the view's way, a little later to the
// sides of it, and what lies highest first.
export function whenOf({ to, far }, tide) {
  const { near, own } = edgeOf(tide, to), when = new Float32Array(near.length), all = far[far.length - 1]
  const at = Float32Array.from(far, f => 0.1 + 0.8 * f / all)
  // (the line has one point more than the way: him)
  for (let i = 0; i < when.length; i++) when[i] = Math.max(0.05, Math.min(0.97, at[near[i] + 1] + own[i]))
  return when
}

// The night's look (systems/weather.js weatherLook) while the view is away: thinned to moonlight, never darker than it was.
export function moonlit(look, ebb) {
  const over = look && ebb ? look.dark - MOON.dark : 0
  if (over <= 0) return look
  const away = clamp(Math.min(ebb.t, lengthOf(ebb) - ebb.t) / MOON.fade), much = away * Math.min(1, over / 0.3)
  const dark = look.dark - over * away
  // (what the thinner wash takes from a black dot its colour gives back)
  return { ...look, dark, ambient: look.ambient.map((c, i) => Math.min(255, Math.max(Math.ceil(c * look.dark / dark), Math.round(c + (MOON.ambient[i] - c) * much)))) }
}
