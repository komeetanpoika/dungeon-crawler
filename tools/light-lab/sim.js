// The lab's little world clock: the scripted shots, their flight, the burst
// and the fire they leave, and the list of lights all of that makes. The
// numbers of a shot's flight are the game's (spells.js: 280 px/s, a 3 s fire).
import { S } from '/lab/scene.js'

export const KIND = {
  fire:  { color: '#f97316', speed: 280, rgb: [255, 140, 50], r: 3.8, a: 1.2, flick: 0.1 },
  frost: { color: '#7dd3fc', speed: 360, rgb: [110, 190, 255], r: 3.0, a: 0.95, flick: 0.04 },
}
const BURST = {
  fire:  { rgb: [255, 205, 130], r: 6.2, a: 1.9, dur: 0.42 },
  frost: { rgb: [190, 230, 255], r: 4.4, a: 1.5, dur: 0.28 },
}
const ZONE = { rgb: [255, 128, 40], r: 3.9, a: 0.9 }
const CAMPFIRE = { rgb: [255, 160, 60], r: 4.5, a: 1.0 }
const LANTERN = { rgb: [255, 205, 150], r: 3.2, a: 0.72 }
const CURSOR = { rgb: [255, 232, 190], r: 4.2, a: 1.0 }
const FIRE_LIFE = 3.0, FIRE_FADE = 0.7, RANGE = 16 * S, SHOT_EVERY = 2.5, BLAST = 12

export function makeSim() { return { t: 0, next: 0.4, shot: 0, bursts: [] } }

export function resetSim(sim, scene) {
  sim.t = 0; sim.next = 0.4; sim.shot = 0; sim.bursts.length = 0
  scene.state.projectiles.length = 0
  scene.state.fireZones.length = 0
}

const solidAt = (scene, px, py) => {
  const { w, h, g } = scene.solid, x = Math.floor(px / S), y = Math.floor(py / S)
  return x < 0 || y < 0 || x >= w || y >= h || g[y * w + x] !== 0
}

// The bench's hero: walks `px` pixels a frame along his heading and turns a
// quarter right whenever the next step would be into something solid, so he
// goes round the pillar room and his own light moves every frame.
const HEADS = [[1, 0], [0, 1], [-1, 0], [0, -1]]
export function walkHero(sim, scene, px = 1.5) {
  const p = scene.state.player
  sim.head ??= 0
  for (let tries = 0; tries < 4; tries++) {
    const [dx, dy] = HEADS[sim.head]
    const nx = p.px + dx * px, ny = p.py + dy * px
    // the feet's four corners, so he never stands half in a wall
    const free = [[-7, -3], [7, -3], [-7, 5], [7, 5]].every(([ox, oy]) => !solidAt(scene, nx + ox, ny + oy))
    if (free) { p.px = nx; p.py = ny; return }
    sim.head = (sim.head + 1) % 4
  }
}

export function fire(scene, kind, to) {
  const p = scene.state.player, k = KIND[kind]
  const dx = to.x - p.px, dy = to.y - p.py, len = Math.hypot(dx, dy) || 1
  p.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north')
  scene.state.projectiles.push({ px: p.px + dx / len * 10, py: p.py + dy / len * 10, dx: dx / len * k.speed, dy: dy / len * k.speed,
    color: k.color, shape: 'bolt', kind, flown: 0, reach: Math.min(RANGE, len), seed: Math.random() * 10 })
}

function detonate(scene, sim, p, x, y) {
  sim.bursts.push({ x, y, t: 0, kind: p.kind })
  if (p.kind !== 'fire') return
  // the fire it leaves: the open cells nearest the burst, by flood
  const { w, h, g } = scene.solid
  const cx = Math.floor(x / S), cy = Math.floor(y / S)
  if (cx < 0 || cy < 0 || cx >= w || cy >= h || g[cy * w + cx]) return
  const tiles = [{ x: cx, y: cy }], seen = new Set([cy * w + cx])
  for (let i = 0; i < tiles.length && tiles.length < BLAST; i++) {
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = tiles[i].x + ox, ny = tiles[i].y + oy, k = ny * w + nx
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || g[k] || seen.has(k) || tiles.length >= BLAST) continue
      seen.add(k); tiles.push({ x: nx, y: ny })
    }
  }
  scene.state.fireZones.push({ age: 0, tiles })
}

export function step(sim, scene, dt, { auto = true } = {}) {
  sim.t += dt
  const st = scene.state
  if (auto && sim.t >= sim.next) {
    const s = scene.shots[sim.shot++ % scene.shots.length]
    fire(scene, s.kind, s.to)
    sim.next = sim.t + SHOT_EVERY
  }
  for (const z of st.fireZones) z.age += dt
  st.fireZones = st.fireZones.filter(z => z.age < FIRE_LIFE)
  for (const b of sim.bursts) b.t += dt
  sim.bursts = sim.bursts.filter(b => b.t < BURST[b.kind].dur)
  const keep = []
  for (const p of st.projectiles) {
    const sx = p.dx * dt, sy = p.dy * dt
    const nx = p.px + sx, ny = p.py + sy
    p.flown += Math.hypot(sx, sy)
    if (solidAt(scene, nx, ny)) { detonate(scene, sim, p, p.px, p.py); continue }
    p.px = nx; p.py = ny
    const hit = st.entities.find(e => e.px !== undefined && (e.type === 'monster' || e.type === 'guard' || e.type === 'npc') &&
      Math.abs(e.px - nx) < 11 && Math.abs(e.py - ny) < 13)
    if (hit || p.flown >= p.reach) { detonate(scene, sim, p, nx, ny); continue }
    keep.push(p)
  }
  st.projectiles = keep
  for (const e of st.entities) if (e.type === 'campfire') e.t = 5   // an eternal flame; canvas.js reads t for nothing else
}

// Every light there is this instant: { x, y (world px), r (px), rgb, a, kind,
// still (it does not move: a kept night mask may hold it), carrier (the
// entity that holds it and so does not shade it) }.
export function lightsOf(sim, scene, { lantern = false, cursor = null } = {}) {
  const out = [], t = sim.t, st = scene.state
  for (const s of scene.statics) {
    out.push({ x: s.x, y: s.y, r: CAMPFIRE.r * S, rgb: CAMPFIRE.rgb, a: CAMPFIRE.a * (1 + 0.06 * Math.sin(t * 9 + s.x)), kind: 'campfire', still: true })
  }
  for (const z of st.fireZones) {
    let x = 0, y = 0
    for (const c of z.tiles) { x += c.x; y += c.y }
    const fade = Math.max(0, Math.min(1, (FIRE_LIFE - z.age) / FIRE_FADE))
    out.push({ x: (x / z.tiles.length + 0.5) * S, y: (y / z.tiles.length + 0.5) * S, r: ZONE.r * S, rgb: ZONE.rgb,
      a: ZONE.a * fade * (0.9 + 0.1 * Math.sin(z.age * 11) * Math.sin(z.age * 23.7)), kind: 'zone' })
  }
  for (const p of st.projectiles) {
    const k = KIND[p.kind]
    out.push({ x: p.px, y: p.py, r: k.r * S, rgb: k.rgb, a: k.a * (1 + k.flick * Math.sin(t * 31 + p.seed)), kind: p.kind })
  }
  for (const b of sim.bursts) {
    const k = BURST[b.kind], u = 1 - b.t / k.dur
    out.push({ x: b.x, y: b.y, r: k.r * S * (0.7 + 0.3 * u), rgb: k.rgb, a: k.a * u * u, kind: 'burst' })
  }
  if (lantern) out.push({ x: st.player.px, y: st.player.py - 4, r: LANTERN.r * S, rgb: LANTERN.rgb, a: LANTERN.a * (1 + 0.03 * Math.sin(t * 7)), kind: 'lantern', carrier: st.player })
  if (cursor) out.push({ x: cursor.x, y: cursor.y, r: CURSOR.r * S, rgb: CURSOR.rgb, a: CURSOR.a, kind: 'cursor' })
  return out.filter(l => l.a > 0.01)
}

// What stands in a light's way without being a wall: the bodies and things
// of the scene, as discs on the ground at their feet, each with the box its
// picture fills (so a body is not shaded by its own feet).
export function blockersOf(scene) {
  const out = []
  const st = scene.state
  const add = (px, py, rad, e) => out.push({ x: px, y: py + 7, rad, box: [px - 13, py - 26, px + 13, py + 15], e })
  for (const e of st.entities) {
    if (e.type === 'campfire' || e.type === 'trap' || e.type === 'puzzle') continue
    const px = e.px ?? e.x * S + S / 2, py = e.py ?? e.y * S + S / 2
    if (e.type === 'prop' || e.type === 'chest') add(px, py, 9, e)
    else add(px, py, 6.5, e)
  }
  add(st.player.px, st.player.py, 6.5, st.player)
  // the low things of the map itself, each lit as its own cell (they never move: found once)
  if (!scene.low) {
    scene.low = []
    const { w, g } = scene.solid
    for (let i = 0; i < g.length; i++) {
      if (g[i] !== 2) continue
      const x = (i % w) * S, y = Math.floor(i / w) * S
      scene.low.push({ x: x + S / 2, y: y + S / 2 + 5, rad: 9, box: [x, y - 6, x + S, y + S], e: null })
    }
  }
  for (const b of scene.low) out.push(b)
  return out
}
