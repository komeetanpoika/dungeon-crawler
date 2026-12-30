// What only the mountain has: the ogre's day, with his hammer, and the Mountain King's drum. life.js calls both once a
// frame while the party is there. (The lion at the lock: life-ends.js.)
//
// The ogre works at the smelter while it is light, goes home to his fire at dusk, and back at dawn: where he is follows
// from the clock alone (life-hours.js).
import { LIFE } from '../data/kaleva-life.js'
import { DAY_LENGTH } from '../data/weather.js'
import { DAWN_AT, DUSK_AT } from '../systems/weather.js'
import { noticed } from '../systems/brain.js'
import { getEnemyWeapon } from '../systems/enemy-attack.js'
import { putToSleep, wake } from '../systems/afflict.js'
import { sfx } from '../systems/sfx.js'
import { S, bodiesOf } from './common.js'
import { CALM, struck, wayThrough, along, keepHours } from './life-hours.js'

const DAWN = DAWN_AT * DAY_LENGTH, DUSK = DUSK_AT * DAY_LENGTH
const OGRE = 'mountain/smelter/ogre-1', DRUMMER = 'mountain/hall/rumpali-1', KING = 'mountain/hall/vuorenkuningas-1'
const PACE = 50                     // px a second, by the clock
const HEARS = 3                     // tiles: whoever comes nearer wakes him
const BLOW = 2.4                    // s from one fall of his hammer to the next
const DRUM = 5, BEATS = [0, 0.45, 0.9]   // s: the drum's three beats in every five seconds
// Asleep he sits by his fire, his hammer beside him: how far each piece of him is turned (degrees), and how much lower
// he is than he stands (px of his drawing) (render/monster-rigs/cutout.js).
const SITS = { drop: 15, still: { leg_l: { turn: 70 }, leg_r: { turn: -40 }, head: { turn: -26 }, hammer: { turn: 21 }, hammer_butt: { turn: 21 } } }

// The ogre's way from the smelter to his bed.
export function ogreWay(map) {
  const place = id => LIFE.mountain.places.find(p => p.id === id)
  return wayThrough(map, [place('smelter').who[0].slice(1, 3), place('ogre').bed])
}

// Where the hour has him, `walked` px from the smelter, and what he does there.
export function ogreAt(way, clock) {
  const night = clock >= DUSK || clock < DAWN, gone = Math.min(way.length, (clock - (night ? DUSK : DAWN) + DAY_LENGTH) % DAY_LENGTH * PACE)
  const walked = night ? gone : way.length - gone
  return { doing: gone < way.length ? 'walk' : night ? 'sleep' : 'work', walked, ...along(way, walked) }
}

export function tickOgre(state, life, delta, was, clock) {
  const e = state.entities.find(o => o.lifeKey === OGRE)
  if (!e || !(e.hp > 0) || e.dying > 0) return
  const m = life.ogre ??= { way: ogreWay(state.map) }, hour = ogreAt(m.way, clock)
  const near = hour.doing === 'sleep' && bodiesOf(state).some(b => Math.hypot(b.px - e.px, b.py - e.py) < HEARS * S)
  const rise = () => { m.sleeps = false; e.channels = null; wake(e) }
  if (!keepHours(state, e, m, hour.walked, delta, { near })) { if (m.sleeps && m.calm < CALM) rise(); return }

  const there = m.walked === hour.walked
  if (there && hour.doing === 'sleep') {
    if (!m.sleeps || e.stunTimer < 1) putToSleep(e, 20)
    m.sleeps = true
    e.channels = SITS
    if (e.pose) e.pose.facing = 0   // (to the east: the fire is west of him)
  } else if (m.sleeps) {
    rise()
    e.stunTimer = 0
  }
  if (there && hour.doing === 'work' && struck(was, clock, BLOW)) {
    const { duration } = getEnemyWeapon(e)
    // (begun in its second half, a swing strikes nobody: enemy-attack.js)
    e.attack = { weaponId: e.weaponId, phase: 'swing', timer: duration, duration, angle: 0 }
    sfx(state, 'ogre-hammer', { px: e.px, py: e.py })
  }
}

// The Mountain King's drum, from the drummer in his hall: silent when either of them is dead, and while the hall fights.
export function tickDrum(state, was, clock) {
  if (!BEATS.some(at => struck(was, clock, DRUM, at))) return
  const hall = state.entities.filter(e => e.hp > 0 && e.lifeKey?.startsWith('mountain/hall/')), one = key => hall.find(e => e.lifeKey === key), drummer = one(DRUMMER)
  if (drummer && one(KING) && !hall.some(noticed)) sfx(state, 'king-drum', { px: drummer.px, py: drummer.py })
}
