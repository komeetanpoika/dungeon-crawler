// Weather: the day clock, the day's light keyframes, and the fog mask.
// Pure — no canvas, no DOM. render/weather.js paints from the `look` this
// module produces each frame; game.js wires the clock and the arrival build.
import { DAY_LENGTH, DAY_START, weatherFor } from '../data/weather.js'
import { campfireAlpha, isBlueFire } from './campfire.js'
import { FIRE_DURATION } from './fire.js'
import { LOS_CLEAR_PREFIXES } from './openmap.js'
import { doorLamps } from '../endless/lamps.js'

// Light through the day, at fractions of DAY_LENGTH. `dark` is the multiply
// wash's alpha, `ambient` its colour, `fog` scales the mist. Linear between
// rows; the last row equals the first so the day wraps without a seam.
export const KEYFRAMES = [
  { at: 0.00, dark: 0.85, ambient: [40, 60, 120],   fog: 1.0 },   // night
  { at: 0.20, dark: 0.45, ambient: [230, 140, 110], fog: 1.0 },   // dawn
  { at: 0.30, dark: 0.05, ambient: [255, 240, 220], fog: 0.5 },   // morning
  { at: 0.50, dark: 0.00, ambient: [255, 255, 255], fog: 0.15 },  // noon
  { at: 0.70, dark: 0.10, ambient: [255, 210, 150], fog: 0.3 },   // evening
  { at: 0.80, dark: 0.50, ambient: [220, 110, 80],  fog: 0.8 },   // dusk
  { at: 0.90, dark: 0.85, ambient: [40, 60, 120],   fog: 1.0 },   // night
  { at: 1.00, dark: 0.85, ambient: [40, 60, 120],   fog: 1.0 },
]

// The night window: from dusk (0.70) through midnight until dawn breaks
// (0.20) — the hours the hermit episode's villagers keep their hearths lit.
export const DUSK_AT = 0.70, DAWN_AT = 0.20
export function isNight(clock) {
  const frac = (((clock % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH) / DAY_LENGTH
  return frac >= DUSK_AT || frac < DAWN_AT
}

export function dayPhase(clock) {
  const frac = (((clock % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH) / DAY_LENGTH
  let i = 0
  while (i < KEYFRAMES.length - 2 && KEYFRAMES[i + 1].at <= frac) i++
  const a = KEYFRAMES[i], b = KEYFRAMES[i + 1]
  const u = (frac - a.at) / (b.at - a.at)
  const lerp = (p, q) => p + (q - p) * u
  return {
    frac,
    dark: lerp(a.dark, b.dark),
    fog: lerp(a.fog, b.fog),
    ambient: a.ambient.map((v, j) => Math.round(lerp(v, b.ambient[j]))),
  }
}

// Seconds into the day, wrapped. Lives on the adventure-shaped save so each
// timewarp episode carries its own; reaches disk on the usual persistRun.
export function advanceClock(save, delta) {
  const next = (save.clock ?? DAY_START) + delta
  save.clock = ((next % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH
  return save.clock
}

const FOG_CELL_MIN_WEIGHT = 0.01   // drop cells this faint at build time — invisible in the mask, not worth carrying
const TILE_SIZE = 32
const CAMPFIRE_LIGHT_TILES = 4.5
const FIRE_ZONE_LIGHT_TILES = 2
const FIRE_ZONE_FADE = 0.7   // last seconds of a zone, same clamp the flame draw uses

// The same predicate openmap.js uses for losClear: open water by palette skin.
const isOpenWater = (data, x, y) => LOS_CLEAR_PREFIXES.some(p => String(data.palette[data.ground[y]?.[x]] ?? '').startsWith(p))

// Open-water cells within `radius` tiles of the anchor POI, weighted by a
// smoothstep from 1 at the anchor to 0 at the rim. Null (with a warning)
// when the POI is not on the map — a bad label must not take the map down.
function fogCells(data, { at, radius }) {
  const poi = data.pois.find(p => p.label === at)
  if (!poi) { console.warn(`weather: fog anchor "${at}" is not a POI on ${data.name}`); return null }
  const cells = []
  const y0 = Math.max(0, poi.y - radius), y1 = Math.min(data.h - 1, poi.y + radius)
  const x0 = Math.max(0, poi.x - radius), x1 = Math.min(data.w - 1, poi.x + radius)
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!isOpenWater(data, x, y)) continue
      const d = Math.hypot(x - poi.x, y - poi.y) / radius
      if (d >= 1) continue
      const s = 1 - d
      const w = s * s * (3 - 2 * s)
      if (w < FOG_CELL_MIN_WEIGHT) continue
      cells.push({ x, y, w })
    }
  }
  return { cx: poi.x, cy: poi.y, radius, cells }
}

// Built once on arrival for maps with a config entry; stored on the surface
// state. `t` is the animation timer — separate from the day clock so the
// clock's wrap never jumps the fog drift.
export function makeWeather(mapData) {
  const cfg = weatherFor(mapData)
  if (!cfg) return null
  // lightningT: seconds left of a lightning strike's daylight. Set and counted
  // down by systems/spells/lightning.js — this module only reads it.
  return { dayCycle: !!cfg.dayCycle, t: 0, lightningT: 0, fog: cfg.fog ? fogCells(mapData, cfg.fog) : null }
}

// Everything that punches a hole in the night: campfires (the hermit's
// deadwood hearth glows grey), burning fire-zone tiles, the lamps by the
// thicket and the endless wood's doors, Kalevanlinna's lamps, lit windows and forge round
// the screen (wilds/city/fx.js keeps them on the city run, in window pixels), and
// the door, the fires and the eagle of the copper bowl's lock (pocket/kaleva-bowl.js:
// a fire with a `stand` is one of those), and the fire, the windows and the lamp of
// the strand (pocket/kaleva-shore.js). `r` is in tiles.
export function lightSources(state) {
  const out = doorLamps(state)
  for (const e of state.entities ?? []) {
    if (e.type !== 'campfire' || e.stand) continue
    out.push({ px: e.px, py: e.py, r: CAMPFIRE_LIGHT_TILES, strength: campfireAlpha(e), grey: isBlueFire(e) })
  }
  for (const z of state.fireZones ?? []) {
    const strength = Math.max(0, Math.min(1, (FIRE_DURATION - z.age) / FIRE_ZONE_FADE))
    for (const t of z.tiles) {
      out.push({ px: t.x * TILE_SIZE + TILE_SIZE / 2, py: t.y * TILE_SIZE + TILE_SIZE / 2,
                 r: FIRE_ZONE_LIGHT_TILES, strength, grey: false })
    }
  }
  const city = state.cave ? null : state.cityRun?.lights?.sources   // the street's, never a house's
  if (city) for (const l of city) out.push(l)
  if (state.lock) out.push(...state.lock.lights)
  if (state.shore) out.push(...state.shore.lights)
  return out
}

const DAYLIGHT = { dark: 0, ambient: [255, 255, 255], fog: 1 }
const GLOOM = { dark: 0.85, ambient: [40, 60, 120] }   // the night's own

// The per-frame object the renderer paints from. Null off weather maps.
export function weatherLook(state, save) {
  const w = state.weather
  if (!w) return null
  const ph = w.dayCycle ? dayPhase(save.clock ?? DAY_START) : DAYLIGHT
  // A lightning strike lights the map as day for its quarter-second: the
  // night wash comes off entirely (and with it the lamp scan, since nothing
  // is dark to punch a hole in). The keyframe colour and the fog stay — only
  // the darkness blinks. lightning.js counts w.lightningT down, because this
  // module builds a look and never ticks anything itself.
  // state.gloom (0..1): a place dark at any hour (the copper mountain of the
  // Sampo's story, wilds/city/sampo-places.js) is night as far as it reaches.
  const g = Math.max(0, Math.min(1, state.gloom ?? 0))
  const lit = g > 0 && GLOOM.dark * g > ph.dark
  const dark = w.lightningT > 0 ? 0 : lit ? GLOOM.dark * g : ph.dark
  const ambient = lit ? ph.ambient.map((c, i) => Math.round(c + (GLOOM.ambient[i] - c) * g)) : ph.ambient
  return { dark, ambient, fog: ph.fog, t: w.t, lights: dark > 0 ? lightSources(state) : [], storm: stormLook(state), heat: heatLook(state) }
}

// A sandstorm blowing on the hero (wilds/storm.js tickStorm): its strength
// `s`, the wind's direction (radians), where he stands (window px) and how
// far he sees in it (tiles), for render/weather.js drawHaze. Null in calm.
function stormLook(state) {
  if (!(state.storm > 0)) return null
  return { s: state.storm, wind: state.stormWind ?? 0, px: state.player.px, py: state.player.py, r: state.sightCap }
}

// The day's heat on the hero (wilds/heat.js tickHeat): how strong its
// shimmer is, 0..1, for render/weather.js drawHeat. 0 while it is off.
const heatLook = state => (state.heat > 0 ? state.heat : 0)
