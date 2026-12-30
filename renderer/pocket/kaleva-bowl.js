// The copper bowl of the Kalevanlinna map as it is played: the lock over the
// door (its pictures are drawn by render/lock.js). It is dark there at any
// hour, at the distances the Wilds' own bowl is (wilds/city/sampo-places.js);
// each of the three fires round the door lights for whoever comes beside it and
// burns a campfire's minute; while all three burn, the eagle over the door is
// lit out of the dark. When the lion that keeps it is dead (life-ends.js:
// `place.beaten`) it is dark there no more. Pure; DOM-free.
import { GLOOM_FULL, GLOOM_EDGE, GLOOM_FADE } from '../wilds/city/sampo-places.js'
import { makeCampfire, campfireAlpha } from '../systems/campfire.js'
import { sfx } from '../systems/sfx.js'

const S = 32
const CATCH = 0.5       // seconds a fire takes to catch
const EAGLE = 11.5      // tiles north of the door, the middle of the eagle's light
const FLAME = 30        // px over the middle of a stand's tile, the middle of its fire's
const middle = p => ({ px: p.x * S + S / 2, py: p.y * S + S / 2 })
const beside = (p, q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= 1
const unit = v => Math.max(0, Math.min(1, v))

// One frame of it: `place` is the mountain's (deep-parts.js: its points name
// the door, `vault`, and the three stands, `brazier 1` to `3`) while he is on
// that map, null anywhere else. Sets
//   state.gloom   0 to 1, how dark it is by the place (systems/weather.js)
//   state.lock    null far from it, else { x, y, fires, eagle, lights }:
//                 the door's tile; each stand's, how strongly its fire burns, `a`
//                 0 to 1, and whether he has seen it; how strongly the eagle is
//                 lit, by the weakest of the three; and the lights the night is
//                 told of (lightSources), those of what he has seen: how far each
//                 opens the dark, and `own` for the door's, which is no fire's
//                 (systems/monsters/pohjanvahti.js). The warm glow over it is
//                 render/lock.js's
// Off the mountain the lock is gone at once: on another map its tiles are
// other places. The dark goes as it came.
export function tickBowl(state, place, delta) {
  const door = place?.points.find(p => p.label === 'vault'), { player } = state
  const near = door ? unit((GLOOM_EDGE - Math.hypot(door.x - player.x, door.y - player.y)) / (GLOOM_EDGE - GLOOM_FULL)) : 0
  const dark = place?.beaten ? 0 : near
  const was = state.gloom ?? 0, step = delta / GLOOM_FADE
  state.gloom = dark > was ? Math.min(dark, was + step) : Math.max(dark, was - step)
  state.lock = door && (near > 0 || state.gloom > 0) ? lockOf(state, door, place.points.filter(p => p.label.startsWith('brazier '))) : null
}

function lockOf(state, door, stands) {
  const seen = (x, y) => !!state.map[y]?.[x]?.explored
  const fires = stands.map(({ x, y }) => {
    let fire = state.entities.find(e => e.type === 'campfire' && e.x === x && e.y === y)
    if (!fire && beside({ x, y }, state.player)) {
      // `stand`: drawn and lit as part of the lock (render/lock.js), not as a fire on the ground
      state.entities.push(fire = { ...makeCampfire(x, y), brazier: true, stand: 'lock' })
      sfx(state, 'campfire-light', middle(fire))
    }
    return { x, y, a: fire ? campfireAlpha(fire) * unit(fire.t / CATCH) : 0, seen: seen(x, y) }
  })
  const eagle = Math.min(...fires.map(f => f.a)), lights = []
  if (seen(door.x, door.y)) lights.push({ ...middle(door), r: 7.4, strength: 0.92, glow: 0, shine: 'lock', own: true })
  for (const f of fires) if (f.a > 0 && f.seen) {
    const { px, py } = middle(f)
    lights.push({ px, py: py - FLAME, r: 7.6, strength: f.a, glow: 0 })
  }
  const { px, py } = middle(door), high = py - EAGLE * S
  if (eagle > 0 && seen(door.x, Math.floor(high / S))) lights.push({ px, py: high, r: 8.5, strength: 0.62 * eagle, glow: 0 })
  return { x: door.x, y: door.y, fires, eagle, lights }
}
