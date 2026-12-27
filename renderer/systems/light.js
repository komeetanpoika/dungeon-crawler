// What is lit: turns the game's state into a list of lights. Pure (no canvas,
// no DOM) so the render pass, the tests and the lab can all ask it.
import { LIGHT, LIGHTS, DUNGEON_DARK, FIXTURES } from '../data/light.js'
import { FIRE_DURATION } from './fire.js'
import { STRIKE_LIFE } from './spells/lightning.js'
import { campfireAlpha, isBlueFire } from './campfire.js'
import { TILE } from './entities.js'
import { isStructure } from '../wilds/over.js'
import { tileVersion } from './tile-dirty.js'
import { visibleFollowers } from './party.js'
import { INTERIOR_DEPTH } from './houses.js'
import { isDrawn } from './monsters.js'
import { underRoof } from './cave.js'
import { lightGiversOf, stairRunsOf } from './torches.js'

const TILE_SIZE = 32
const HUNG_BELOW = 3   // a hung thing's light sits this far (px) into the floor below its face, so the wall does not block it
const GLOW_CRYSTAL = 'dg_cave_crystal_0'   // what a glow crystal of the cavern is drawn as (render/dungeon-things.js)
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
// `kind` says what blocks light there (cellClass): a house, inn, church or
// castle floor has walls of its own making, unlike the open maps.
export function placeOf(state, { bench = false } = {}) {
  const row = DUNGEON_DARK[state.level]
  if (row && !bench) return { dark: row.dark, ambient: row.ambient, scale: 1, heroLight: true, kind: 'dungeon' }
  return { dark: 0, ambient: [0, 0, 0], scale: underRoof(state) ? 0 : (state.weather?.look?.dark ?? 0), heroLight: false,
    kind: state.level === INTERIOR_DEPTH ? 'interior' : 'open' }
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
// fixtures: an array the light-givers lit this instant are put in (for the
// Renderer to draw again over the dark), or null. placeLights: false leaves
// out the lights that belong to the place (the light lab's switch, to weigh
// the hero's light alone; in the game they are always on).
export function lightsOf(state, place, t, { fixtures = null, placeLights = true } = {}) {
  const out = []
  const push = (def, x, y, o = {}) => {
    out.push({ x, y, r: (o.r ?? def.r) * TILE_SIZE, rgb: o.rgb ?? def.rgb, a: o.a ?? def.a, still: !!o.still,
      fixed: !!o.fixed, core: !!def.core, carrier: o.carrier ?? null, id: o.id ?? null })
  }
  for (const p of state.projectiles ?? []) {
    if (p.light === false) continue
    // a shot may bring its own light { r, a, rgb } (r in tiles), each part a
    // spark's when it is left out, rgb then the shot's own colour (the wizard's)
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
  // a zone light is known by its tile alone: its kept work (render/light.js)
  // holds no colour and no strength, so it stays right when an earlier fire
  // ends, and two fires on one tile share it
  for (const z of state.fireZones ?? []) {
    const d = LIGHTS.zone, fade = clamp01((FIRE_DURATION - z.age) / 0.7)
    for (const c of zoneLights(z.tiles)) {
      push(d, centre(c.x), centre(c.y), { a: d.a * fade, still: true, id: `z${c.x},${c.y}` })
    }
  }
  for (const s of state.strikes ?? []) {
    if (s.t >= STRIKE_LIFE) continue
    const d = LIGHTS.strike
    push(d, centre(s.x), centre(s.y), { a: d.a * (1 - s.t / STRIKE_LIFE) })
  }
  // Out of doors the night wash already opens a campfire; in a dungeon or a
  // cave (no wash there) the light pass does, or it would give no light.
  if (place.kind === 'dungeon' || underRoof(state)) {
    for (const e of state.entities ?? []) {
      if (e.type !== 'campfire') continue
      const d = isBlueFire(e) ? LIGHTS.blueFire : LIGHTS.campfire
      push(d, e.px, e.py, { a: d.a * campfireAlpha(e), still: true, id: `c${e.x},${e.y}` })
    }
  }
  if (placeLights && place.kind === 'dungeon' && place.dark > 0 && state.map?.length) placeLightsOf(state, push, fixtures)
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

// What belongs to a dark dungeon itself (levels 1-5 and the Wilds' caves):
// what its dressing hung and laid that gives light (systems/torches.js, by
// name in FIXTURES) and a cool glow over each run of stair cells, known by
// their cell (a run by its first). The decoration decides where they are;
// this lights them. They are fixed lights: their place, reach, colour and
// strength never change, so the render pass bakes what they light once
// (render/light.js) and they cost nothing a frame after. That is why a
// torch's light does not flicker (its flame's picture does, canvas.js
// drawFixtures). Only what has been seen gives light, and only those go into
// `lit` to be drawn: an unexplored cell takes no light anyway, and a torch
// must not show through the black. A hung thing is seen once its face and
// the floor it faces are (a wall cell is explored from any side, and one seen
// only from behind would show a torch over the black), its light a little
// into that floor; a lying thing once its own cell is, its light at the
// cell's middle (the floor it lies on is open to light, so it does not shade
// its own). The cavern's glow crystals are things, not dressing, but drawn
// as one of its lying crystals: each gives that light until it is broken. A
// run's glow stands on the cell of the run nearest the middle of its explored
// cells (the first in row order of two as near): one glow, where a glow a
// cell made a stair passage a shaft of light.
function placeLightsOf(state, push, lit) {
  const map = state.map
  for (const f of lightGiversOf(map)) {
    if (!map[f.y][f.x].explored || (f.hung && !map[f.y + 1]?.[f.x]?.explored)) continue
    push(FIXTURES[f.name], centre(f.x), f.hung ? (f.y + 1) * TILE_SIZE + HUNG_BELOW : centre(f.y), { still: true, fixed: true, id: f.id })
    lit?.push(f)
  }
  for (const e of state.entities ?? []) {
    if (e.type !== 'crystal' || e.broken || !map[e.y]?.[e.x]?.explored) continue
    push(FIXTURES[GLOW_CRYSTAL], centre(e.x), centre(e.y), { still: true, fixed: true, id: `k${e.x},${e.y}` })
    lit?.push({ x: e.x, y: e.y, name: GLOW_CRYSTAL, hung: false, ph: 0 })
  }
  const s = LIGHTS.stairs
  for (const run of stairRunsOf(map)) {
    let n = 0, sx = 0, sy = 0
    for (const c of run.cells) if (map[c.y][c.x].explored) { n++; sx += c.x; sy += c.y }
    if (!n) continue
    const mx = sx / n, my = sy / n
    let on = null, best = Infinity
    for (const c of run.cells) {
      const d = (c.x - mx) ** 2 + (c.y - my) ** 2
      if (d < best) { on = c; best = d }
    }
    push(s, centre(on.x), centre(on.y), { still: true, fixed: true, id: run.id })
  }
}

// Which lights are worked in full this frame. Lights that move are ranked
// against the cap: the hero's always, then the strongest (a x r); the rest
// of them are drawn plain. Lights that stand still (`still`, with an id to
// keep their work by) are not ranked here but handed back as `still`, the
// strongest first: whether one takes a place under the cap depends on
// whether the render pass has kept its work, which only the pass knows
// (render/light.js choose). A light whose reach is wholly outside the view
// is dropped, and so is a fixed light: the pass bakes those apart.
export function pickLights(lights, view, cap = LIGHT.cap) {
  const { camX, camY, W, H } = view
  const mx = camX + W / 2, my = camY + H / 2
  const seen = lights.filter(l => !l.fixed && (l.carrier ||
    (l.x + l.r > camX && l.x - l.r < camX + W && l.y + l.r > camY && l.y - l.r < camY + H)))
  const hero = seen.filter(l => l.carrier)
  const still = seen.filter(l => !l.carrier && l.still && l.id)
  const rest = seen.filter(l => !l.carrier && !(l.still && l.id))
  const dist = l => Math.hypot(l.x - mx, l.y - my)
  const strongest = (a, b) => (b.a * b.r) - (a.a * a.r) || dist(a) - dist(b)
  rest.sort(strongest)
  still.sort(strongest)
  const room = Math.max(0, cap - hero.length)
  return { full: [...hero, ...rest.slice(0, room)], plain: rest.slice(room), still }
}

// The pass's modes, as a developer switches them (game.js): from `?light=` at
// load, anything but plain or off being full, and a cheat steps to the next.
const MODES = ['full', 'plain', 'off']
export const lightModeOf = query => (MODES.includes(query) ? query : 'full')
export const nextLightMode = mode => MODES[(MODES.indexOf(mode) + 1) % MODES.length]

// What the render pass is told this frame, or null when it has nothing to do.
// `fixtures` are the light-givers lit (the Renderer draws exactly those again
// over the dark), `t` the clock a torch's flame flickers by. placeLights:
// lightsOf's (the light lab's switch).
export function lightLook(state, { bench = false, t = 0, mode = 'full', placeLights = true } = {}) {
  if (mode === 'off') return null
  const place = placeOf(state, { bench })
  const fixtures = []
  const lights = lightsOf(state, place, t, { fixtures, placeLights })
  if (place.dark === 0 && !lights.length) return null
  return { dark: place.dark, ambient: place.ambient, kind: place.kind, lights, fixtures, mode, t }
}

// ---- what blocks light --------------------------------------------------

// What a cell is to light: 0 open, 1 tall (throws a long shadow), 2 low (a
// bush, a fence, a barrel: it only shades the ground just behind it).
// Underground only walls and columns block, and the back of a wall walked
// behind (`over`, dungeon/dress.js: floor to walk on, but its top is what is
// seen there, so to light it is the wall). Indoors a wall is tall and a
// thing that blocks the way but is seen over (`losClear`: a table, a bed, a
// barred door; interior/furnish.js) is low. Out of doors a cell is tall when
// it is walk-behind scenery, a structure or a tree, low when it is any other
// blocked scenery, and water and bare ground are open.
export function cellClass(cell, kind) {
  if (cell.tile === TILE.COLUMN) return 1
  if (kind === 'dungeon') return cell.tile === TILE.WALL || cell.over === true ? 1 : 0
  if (kind === 'interior') return cell.tile !== TILE.WALL ? 0 : cell.losClear ? 2 : 1
  if (cell.over === true) return 1
  if (cell.tile !== TILE.WALL) return 0
  const n = cell.overlay ?? cell.deco ?? ''
  if (isStructure(cell.overlay) || isStructure(cell.deco) || n.startsWith('ow_tree_')) return 1
  if (n.startsWith('ow_water') || n.startsWith('ow_pond') || n === '') return 0
  return 2
}

// One grid per map object, kept until a cell is marked dirty. The Wilds'
// window builds a new map array at every re-centre (session.js assemble), so
// keying by the array is enough there; nothing moves cells inside one.
const solids = new WeakMap()

export function solidOf(map, kind) {
  const version = tileVersion(map)
  const kept = solids.get(map)
  if (kept && kept.version === version && kept.kind === kind) return kept
  const h = map.length, w = map[0].length, g = new Uint8Array(w * h), back = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    g[y * w + x] = cellClass(map[y][x], kind)
    // underground, the back of a wall walked behind: its top is lit only as a
    // wall seen from behind (render/light.js), even by a light in its own row,
    // or the hero standing under it would light the top drawn over him
    if (kind === 'dungeon' && map[y][x].over === true) back[y * w + x] = 1
  }
  const solid = { w, h, g, back, version, kind, low: null }
  solids.set(map, solid)
  return solid
}

// Everything that stands in a light's way and shades what is behind it: the
// bodies drawn in the view, the hero and the followers, and the map's low
// cells (found once per grid) within reach of the view.
const BODY_BELOW = 7   // the disc sits this far below the sprite's centre: at the feet
// the dungeons' things (render/dungeon-things.js) that lie flat or hang overhead
// (a spike plate, loose roof, bones, a glow crystal, which gives light) throw
// no shadow; a tomb stands as high as a chest
const FLAT = new Set(['spikes', 'rockfall', 'bones', 'crystal'])
const BULKY = new Set(['prop', 'chest', 'tomb'])
const addBody = (out, px, py, rad, e) => out.push({ x: px, y: py + BODY_BELOW, rad, box: [px - 13, py - 26, px + 13, py + 15], e })

export function bodiesOf(state, solid, view) {
  const out = []
  const map = state.map
  for (const e of state.entities ?? []) {
    if (e.type === 'campfire' || e.type === 'trap' || e.type === 'puzzle' || FLAT.has(e.type)) continue
    if (!map[e.y]?.[e.x]?.visible || !isDrawn(e, state)) continue
    const px = e.px ?? e.x * TILE_SIZE + TILE_SIZE / 2, py = e.py ?? e.y * TILE_SIZE + TILE_SIZE / 2
    addBody(out, px, py, BULKY.has(e.type) ? 9 : 6.5, e)
  }
  const hero = state.player
  addBody(out, hero.px ?? hero.x * TILE_SIZE + TILE_SIZE / 2, hero.py ?? hero.y * TILE_SIZE + TILE_SIZE / 2, 6.5, hero)
  for (const m of visibleFollowers(state)) {
    addBody(out, m.px ?? m.x * TILE_SIZE + TILE_SIZE / 2, m.py ?? m.y * TILE_SIZE + TILE_SIZE / 2, 6.5, m)
  }
  if (!solid.low) {
    solid.low = []
    for (let i = 0; i < solid.g.length; i++) {
      if (solid.g[i] !== 2) continue
      const x = (i % solid.w) * TILE_SIZE, y = Math.floor(i / solid.w) * TILE_SIZE
      solid.low.push({ x: x + TILE_SIZE / 2, y: y + TILE_SIZE / 2 + 5, rad: 9, box: [x, y - 6, x + TILE_SIZE, y + TILE_SIZE], e: null })
    }
  }
  const reach = LIGHT.reachArt * 2
  for (const b of solid.low) {
    if (b.x < view.camX - reach || b.x > view.camX + view.W + reach || b.y < view.camY - reach || b.y > view.camY + view.H + reach) continue
    out.push(b)
  }
  return out
}

// ---- the shadow map -----------------------------------------------------

const BINS = LIGHT.bins, TAU = Math.PI * 2

export function makeShadowMap() {
  return { wall: new Float32Array(BINS), body: new Float32Array(BINS), who: new Int16Array(BINS) }
}

// For each of BINS directions round a light: how far (px) it gets before a
// tall cell (`wall`) and before a body (`body`, Infinity if none; `who` is the
// body's index in `bodies`, -1 if none). Outside the map counts as tall.
export function shadowMap(light, solid, bodies, out) {
  const { w, h, g } = solid
  const { wall } = out
  const ox = light.x / TILE_SIZE, oy = light.y / TILE_SIZE, reach = light.r / TILE_SIZE
  for (let k = 0; k < BINS; k++) {
    const a = (k + 0.5) / BINS * TAU - Math.PI, dx = Math.cos(a), dy = Math.sin(a)
    // a walk over the grid's lines to the first tall cell
    let cx = Math.floor(ox), cy = Math.floor(oy)
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity
    let tx = dx !== 0 ? ((dx > 0 ? cx + 1 - ox : ox - cx) * tdx) : Infinity
    let ty = dy !== 0 ? ((dy > 0 ? cy + 1 - oy : oy - cy) * tdy) : Infinity
    let t = 0, hit = reach + 2
    while (t < reach) {
      if (tx < ty) { t = tx; tx += tdx; cx += stepX } else { t = ty; ty += tdy; cy += stepY }
      if (cx < 0 || cy < 0 || cx >= w || cy >= h || g[cy * w + cx] === 1) { hit = t; break }
    }
    wall[k] = hit * TILE_SIZE
  }
  bodyMarks(light, bodies, out)
}

// The bodies' half of shadowMap alone (`body` and `who`): cheap, so a light
// whose walls are kept between frames (render/light.js) still has the bodies
// of this frame throw their shadows.
export function bodyMarks(light, bodies, out) {
  const { body, who } = out
  body.fill(Infinity)
  who.fill(-1)
  for (let i = 0; i < bodies.length; i++) {
    const s = bodySpan(light, bodies[i])
    if (!s) continue
    for (let k = s.k0; k <= s.k1; k++) {
      const j = ((k % BINS) + BINS) % BINS
      if (s.d < body[j]) { body[j] = s.d; who[j] = i }
    }
  }
}

// How a body stands to a light: its distance d and the bins k0..k1 it covers
// (they may run past 0 or BINS - 1: take them modulo BINS), or null when it
// throws no shadow from it (it carries the light, it is out of reach, or the
// light is in it). The same object every call: read it before the next.
const span = { d: 0, k0: 0, k1: 0 }
export function bodySpan(light, b) {
  if (b.e !== null && b.e === light.carrier) return null
  const dx = b.x - light.x, dy = b.y - light.y
  if (dx > light.r || dx < -light.r || dy > light.r || dy < -light.r) return null
  const d = Math.hypot(dx, dy)
  if (d > light.r || d < b.rad + 3) return null
  const mid = Math.atan2(dy, dx) + Math.PI, half = Math.asin(b.rad / d)
  span.d = d
  span.k0 = Math.floor((mid - half) / TAU * BINS)
  span.k1 = Math.ceil((mid + half) / TAU * BINS)
  return span
}

// ---- the dither ---------------------------------------------------------

const BAND = 0.2   // a band of light is this much brighter than the one outside it
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

// A light's strength put into bands of 0.2, the step taken where the 4x4
// pattern says. (ax, ay) are world art-pixel coordinates, so a pixel keeps
// its step wherever the camera is.
export function stepOf(m, ax, ay) {
  return Math.floor(m / BAND + BAYER[(ay & 3) * 4 + (ax & 3)]) * BAND
}

// ---- the watchdog -------------------------------------------------------

// Told how long the pass took each frame (ms) and how long the frame was (dt,
// seconds), it says whether lights that move may still be worked out in full.
// - It goes plain once the frames of the last `tripOver` seconds took more
//   than `tripMs` on the mean. A frame counts as at most `clip` × `tripMs`, so
//   neither one slow frame nor one long hitch does it.
// - It goes back to full once the frames since then have taken under
//   `clearMs` on the mean for the hold (at first `clearOver` seconds); a
//   stretch whose mean goes over starts the count again.
// - On a machine too slow for the full pass the plain pass is quick, so the
//   hold always runs out and the full pass trips it again: a trip within
//   `again` seconds of going full doubles the hold, up to `maxOver`, so the
//   slow pass comes back ever more rarely. Full for `calm` seconds with no
//   trip, and the hold is `clearOver` again.
export function makeWatchdog({ tripMs, tripOver, clearMs, clearOver, again, maxOver, calm, clip } = LIGHT.watchdog) {
  const KEEP = 4096                          // frames held at most, so a clock that stands still cannot grow it
  const ms = new Float64Array(KEEP), dts = new Float64Array(KEEP)
  let head = 0, count = 0, secs = 0, sum = 0     // the frames held: how many, the seconds they cover, their ms summed
  let mode = 'full', calmFor = 0, calmSum = 0, calmN = 0
  let clock = 0, hold = clearOver, wentFull = -Infinity, fullFor = 0
  return {
    note(frameMs, dt) {
      const m = Math.min(frameMs, clip * tripMs)
      clock += dt
      // the last tripOver seconds of frames, oldest at head
      if (count === KEEP) { secs -= dts[head]; sum -= ms[head]; head = (head + 1) % KEEP; count-- }
      const at = (head + count) % KEEP
      ms[at] = m; dts[at] = dt; count++; secs += dt; sum += m
      while (count > 1 && secs - dts[head] >= tripOver) { secs -= dts[head]; sum -= ms[head]; head = (head + 1) % KEEP; count-- }
      if (mode === 'full') {
        fullFor += dt
        if (fullFor >= calm) hold = clearOver
        if (secs >= tripOver && sum / count > tripMs) {
          if (clock - wentFull <= again) hold = Math.min(maxOver, hold * 2)
          mode = 'plain'; calmFor = 0; calmSum = 0; calmN = 0
        }
        return mode
      }
      calmSum += m; calmN++; calmFor += dt
      if (calmSum / calmN >= clearMs) { calmFor = 0; calmSum = 0; calmN = 0 }
      else if (calmFor >= hold) { mode = 'full'; wentFull = clock; fullFor = 0 }
      return mode
    },
  }
}
