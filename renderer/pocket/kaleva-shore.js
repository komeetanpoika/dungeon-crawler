// What moves and what sounds on the strand of the Kalevanlinna map, as it is played: flocks of
// gulls, that fly up before whoever comes and settle again behind him; seals, that slip into the
// water and come back when he is well away; the whirl off the pier's end, which turns and murmurs;
// and what gives light at night, the tower's fire, the huts' windows, the pier's lamp. Where they
// are is stored with the land (kaleva-strand.js). And a wave is heard that breaks near him.
// Drawn by render/shore.js; the light goes by systems/weather.js. DOM-free.
import { sfx } from '../systems/sfx.js'
import { TILE } from '../systems/entities.js'
import { LIFT_R, LIFT_TIME, CIRCLE_TIME } from '../wilds/city/scene-things.js'
import { THINGS } from '../data/strand-things.js'
import { sortWaves, pictureAt, EVERY } from '../render/waves.js'
import { bodiesOf, leadOf, S } from './common.js'

const DOT = S / 16
const BIRDS = 4                      // in a flock
const BEHIND = 8, CLEAR = 7          // tiles: how far behind him a flock comes down; nearer to him than this it does not
const SURF = 9                       // tiles: so near a shore that takes waves he hears one of them
const SLIPS = 5, BACK = 14           // tiles: so near he sends a seal into the water; so far off it is back
const SLIP = 1.2, CLIMB = 2.2        // seconds it takes a seal to get into the water, and out of it
const TURN = 0.55                    // how fast the whirl turns, radians a second
const DIES = 5                       // seconds it takes the whirl to run down when what turned it is dead
const BREAKS = 1                     // the picture of a wave (render/waves.js) it is heard at
const HEARD = 10, MURMUR = 1.7       // tiles from the whirl: so near it is heard; seconds from one murmur to the next
const REACH = { fire: 6, window: 2.5, lamp: 3.5 }   // tiles their light goes

// One frame of it: `strand` is the region ({ map, place }) while he is there, null anywhere else. Sets
// `state.shore`: null off the strand, else
//   gulls   { seed, fx: { t, flocks } }, as wilds/city/fx.js flockSprites takes them
//   seals   { id, x, y, to, out, down }: `out` 0 where it lies, 1 when it is gone under; `down`: on its way there
//   whirl   { x, y, a, s }: how far it has turned; and its strength, 1, or less while it runs down, or 0: gone
//   fires   [X, Y] each, in dots of the land, where a flame's foot is
//   lights  as systems/weather.js lightSources has them, of those he has seen
export function tickShore(state, strand, delta) {
  if (!strand) { state.shore = null; return }
  const shore = state.shore?.of === strand ? state.shore : state.shore = begin(strand), { fx } = shore.gulls
  const near = bodiesOf(state).map(tileOf), lead = tileOf(leadOf(state))
  shore.t += delta; fx.t = shore.t
  for (const f of fx.flocks) stepFlock(state, shore, strand, f, near, lead, delta)
  for (const seal of shore.seals) stepSeal(state, seal, near, delta)
  turnWhirl(state, shore.whirl, lead, delta, strand.place.beaten)
  surf(state, shore, lead, delta)
  shine(shore, strand)
}

const tileOf = ({ px, py }) => [px / S - 0.5, py / S - 0.5]
const middle = (x, y) => ({ px: x * S + S / 2, py: y * S + S / 2 })
const cheb = ([a, b], x, y) => Math.max(Math.abs(a - x), Math.abs(b - y))

function begin(strand) {
  const { whirl: [x, y], beaten, gulls, seals, waves } = strand.place
  return {
    of: strand, t: 0, surf: 0, waves: sortWaves(waves),
    gulls: { seed: 7373, fx: { t: 0, flocks: gulls.map(([X, Y]) => ({ kind: 'gull', X, Y, state: 'settled', t: 0, from: null, target: null, birds: BIRDS, lifts: 0 })) } },
    seals: seals.map(([id, X, Y, u, v]) => ({ id, x: X, y: Y, to: [u, v], out: 0, down: false })),
    whirl: { x, y, a: 0, s: beaten ? 0 : 1, due: 0 }, fires: [], lights: [],
  }
}

// ---- the surf ----
// The nearest wave to him that begins to break is heard, one at a time.
function surf(state, shore, [x, y], delta) {
  if ((shore.surf -= delta) > 0) return
  let best = null, least = SURF
  for (let cy = Math.floor((y - SURF) / 16); cy <= Math.floor((y + SURF) / 16); cy++) for (let cx = Math.floor((x - SURF) / 16); cx <= Math.floor((x + SURF) / 16); cx++) {
    for (const [, u, v, late] of shore.waves.at(cx, cy) ?? []) { const d = Math.hypot(u - x, v - y); if (d < least && pictureAt(state.water?.t ?? shore.t, late) === BREAKS) { least = d; best = [u, v] } }
  }
  if (!best) return
  shore.surf = EVERY * 0.8
  sfx(state, 'surf', middle(...best))
}

// ---- gulls ----
function stepFlock(state, shore, strand, f, near, lead, delta) {
  if (f.state === 'settled') {
    if (!near.some(at => cheb(at, f.X, f.Y) <= LIFT_R)) return
    f.state = 'lifting'; f.t = LIFT_TIME; f.lifts++; f.from = { X: f.X, Y: f.Y }
    sfx(state, 'wings', middle(f.X, f.Y)); sfx(state, 'gull', middle(f.X, f.Y))
    return
  }
  f.t -= delta
  if (f.state === 'lifting') {
    if (f.t <= 0) { f.state = 'circling'; f.t = CIRCLE_TIME; f.target = landing(shore, strand, f, lead) }
  } else if (f.t <= 0) {
    f.state = 'settled'; f.X = f.target.X; f.Y = f.target.Y; f.target = null; f.from = null
  } else {
    const k = 1 - f.t / CIRCLE_TIME
    f.X = f.from.X + (f.target.X - f.from.X) * k; f.Y = f.from.Y + (f.target.Y - f.from.Y) * k
  }
}

const dry = (map, x, y) => { const c = map[y]?.[x]; return c?.tile === TILE.FLOOR && c.bed !== 'shoal' && !c.over }
// Where a flock comes down: as near as can be to the spot behind him, seen from where it flew up; on dry ground, open all
// round if there is such ground close by; clear of him and of the other flocks. Where there is none, where it was.
const FAR = 24, OPEN = 4
function landing(shore, { map }, f, lead) {
  const [x, y] = lead, d = Math.hypot(x - f.from.X, y - f.from.Y), wx = x + (d ? (x - f.from.X) / d : 1) * BEHIND, wy = y + (d ? (y - f.from.Y) / d : 0) * BEHIND
  const others = shore.gulls.fx.flocks.filter(o => o !== f).map(o => o.target ?? o), cx = Math.round(wx), cy = Math.round(wy)
  let best = null, least = Infinity
  for (let v = cy - FAR; v <= cy + FAR; v++) for (let u = cx - FAR; u <= cx + FAR; u++) {
    let far = Math.hypot(u - wx, v - wy)
    if (far >= least || !dry(map, u, v) || cheb(lead, u, v) < CLEAR || others.some(o => Math.hypot(o.X - u, o.Y - v) < 3)) continue
    if (![-1, 0, 1].every(b => [-1, 0, 1].every(a => dry(map, u + a, v + b)))) far += OPEN
    if (far < least) { least = far; best = { X: u, Y: v } }
  }
  return best ?? { ...f.from }
}

// ---- seals ----
function stepSeal(state, seal, near, delta) {
  const { w, h } = THINGS[seal.id], x = seal.x + w / 2 - 0.5, y = seal.y + h - 1, off = Math.min(...near.map(([a, b]) => Math.hypot(a - x, b - y)))
  if (off <= SLIPS) seal.down = true
  else if (off >= BACK) seal.down = false
  const was = seal.out
  seal.out = seal.down ? Math.min(1, was + delta / SLIP) : Math.max(0, was - delta / CLIMB)
  if (seal.out === 1 && was < 1) sfx(state, 'sink', middle(...seal.to))
}

// ---- the whirl ----
// `beaten`: Iku-Turso is dead (life-ends.js), and without him the water comes to rest.
function turnWhirl(state, whirl, lead, delta, beaten) {
  if (beaten) whirl.s = Math.max(0, whirl.s - delta / DIES)
  whirl.a += TURN * whirl.s * delta
  if (beaten) return
  if (Math.hypot(lead[0] - whirl.x, lead[1] - whirl.y) > HEARD) { whirl.due = 0; return }
  if ((whirl.due -= delta) > 0) return
  whirl.due += MURMUR
  sfx(state, 'whirl-murmur', middle(whirl.x, whirl.y))
}

// ---- light ----
function shine(shore, { map, place: { lights } }) {
  const { t } = shore
  shore.fires = lights.filter(([kind]) => kind === 'fire').map(([, X, Y]) => [X, Y])
  shore.lights = lights.filter(([, X, Y]) => map[Y >> 4]?.[X >> 4]?.explored).map(([kind, X, Y]) => ({
    px: X * DOT, py: Y * DOT, r: REACH[kind], strength: kind === 'fire' ? 0.88 + 0.08 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23) : 1, grey: false,
  }))
}
