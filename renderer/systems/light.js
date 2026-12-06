// What is lit: turns the game's state into a list of lights. Pure (no canvas,
// no DOM) so the render pass, the tests and the lab can all ask it.
import { LIGHT, LIGHTS, DUNGEON_DARK } from '../data/light.js'
import { FIRE_DURATION } from './fire.js'
import { STRIKE_LIFE } from './spells/lightning.js'
import { campfireAlpha, isBlueFire } from './campfire.js'

const TILE_SIZE = 32
const WHITE = [255, 255, 255]

// '#f97316' -> [249, 115, 22]; anything else is white, never NaN.
export function rgbOf(colour) {
  if (typeof colour !== 'string') return WHITE
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : WHITE
}

// Where the player is, as light sees it. `dark` is what the pass itself
// draws; `scale` is the dark a light's strength is scaled by (a dungeon is
// always at full strength, out of doors the weather's dark, underground 0).
export function placeOf(state, { bench = false } = {}) {
  const row = DUNGEON_DARK[state.level]
  if (row && !bench) return { dark: row.dark, ambient: row.ambient, scale: 1, heroLight: true, kind: 'dungeon' }
  return { dark: 0, ambient: [0, 0, 0], scale: state.cave ? 0 : (state.weather?.look?.dark ?? 0), heroLight: false, kind: 'open' }
}

// A fire patch is lit by a few lights, not one at its middle: the burst cell
// first, then the tile furthest from every light so far, while any tile is
// more than `gap` tiles from them all.
export function zoneLights(tiles) {
  if (!tiles?.length) return []
  const out = [tiles[0]]
  const near = t => Math.min(...out.map(o => Math.hypot(o.x - t.x, o.y - t.y)))
  while (out.length < LIGHT.zone.max) {
    let best = null, bestD = LIGHT.zone.gap
    for (const t of tiles) {
      const d = near(t)
      if (d > bestD) { best = t; bestD = d }
    }
    if (!best) break
    out.push(best)
  }
  return out
}

const clamp01 = v => Math.max(0, Math.min(1, v))
const centre = tile => (tile + 0.5) * TILE_SIZE

// Every light there is this instant (strengths already scaled by the place).
export function lightsOf(state, place, t) {
  const out = []
  const push = (def, x, y, o = {}) => {
    out.push({ x, y, r: (o.r ?? def.r) * TILE_SIZE, rgb: o.rgb ?? def.rgb, a: o.a ?? def.a, still: !!o.still,
      core: !!def.core, carrier: o.carrier ?? null, id: o.id ?? null })
  }
  for (const p of state.projectiles ?? []) {
    if (p.light === false) continue
    if (p.light && typeof p.light === 'object') {
      push({ ...LIGHTS.spark, ...p.light }, p.px, p.py, { rgb: p.light.rgb ?? rgbOf(p.color) })
    } else if (p.explodes) {
      const d = LIGHTS.fireball
      push(d, p.px, p.py, { a: d.a * (1 + d.flick * Math.sin(t * 31)) })
    } else if (p.shape === 'spark' || p.shape === 'bolt') {
      push(LIGHTS.spark, p.px, p.py, { rgb: rgbOf(p.color) })
    }
  }
  for (const w of state.shockwaves ?? []) {
    if (w.light !== 'burst') continue
    const d = LIGHTS.burst, u = 1 - w.t / w.dur
    if (u <= 0) continue
    push(d, w.px, w.py, { r: d.r * (0.7 + 0.3 * u), a: d.a * u * u })
  }
  ;(state.fireZones ?? []).forEach((z, zi) => {
    const d = LIGHTS.zone, fade = clamp01((FIRE_DURATION - z.age) / 0.7)
    for (const c of zoneLights(z.tiles)) {
      push(d, centre(c.x), centre(c.y), { a: d.a * fade, still: true, id: `z${zi}:${c.x},${c.y}` })
    }
  })
  for (const s of state.strikes ?? []) {
    if (s.t >= STRIKE_LIFE) continue
    const d = LIGHTS.strike
    push(d, centre(s.x), centre(s.y), { a: d.a * (1 - s.t / STRIKE_LIFE) })
  }
  // Out of doors the night wash already opens a campfire; in a dungeon or a
  // cave (no wash there) the light pass does, or it would give no light.
  if (place.kind === 'dungeon' || state.cave) {
    for (const e of state.entities ?? []) {
      if (e.type !== 'campfire') continue
      const d = isBlueFire(e) ? LIGHTS.blueFire : LIGHTS.campfire
      push(d, e.px, e.py, { a: d.a * campfireAlpha(e), still: true, id: `c${e.x},${e.y}` })
    }
  }
  if (place.heroLight && state.player) {
    const d = LIGHTS.hero
    push(d, state.player.px, state.player.py - 4, { a: d.a * (1 + d.flick * Math.sin(t * 7)), carrier: state.player })
  }
  const k = LIGHT.dayShare + (1 - LIGHT.dayShare) * place.scale
  const lit = []
  for (const l of out) {
    l.a *= k
    if (l.a > 0.01) lit.push(l)
  }
  return lit
}

// Which lights are worked in full this frame: the hero's always, then the
// strongest (a x r) up to the cap; the rest are drawn plain. A light whose
// reach is wholly outside the view is dropped.
export function pickLights(lights, view, cap = LIGHT.cap) {
  const { camX, camY, W, H } = view
  const mx = camX + W / 2, my = camY + H / 2
  const seen = lights.filter(l => l.carrier ||
    (l.x + l.r > camX && l.x - l.r < camX + W && l.y + l.r > camY && l.y - l.r < camY + H))
  const hero = seen.filter(l => l.carrier)
  const rest = seen.filter(l => !l.carrier)
  const dist = l => Math.hypot(l.x - mx, l.y - my)
  rest.sort((a, b) => (b.a * b.r) - (a.a * a.r) || dist(a) - dist(b))
  const room = Math.max(0, cap - hero.length)
  return { full: [...hero, ...rest.slice(0, room)], plain: rest.slice(room) }
}

// What the render pass is told this frame, or null when it has nothing to do.
export function lightLook(state, { bench = false, t = 0, mode = 'full' } = {}) {
  if (mode === 'off') return null
  const place = placeOf(state, { bench })
  const lights = lightsOf(state, place, t)
  if (place.dark === 0 && !lights.length) return null
  return { dark: place.dark, ambient: place.ambient, kind: place.kind, lights, mode }
}
