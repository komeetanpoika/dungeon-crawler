// The lab's little world clock: the scripted shots and the walking hero.
// Everything else is the game's own: a shot is the projectile a wand casts
// (systems/spells.js SPELLS), it flies by systems/projectiles.js, its burst
// floods by systems/fire.js, and what it leaves burns and ages there too, so
// systems/light.js lightsOf finds the lights where the game puts them.
import { S } from '/lab/scene.js'
import { SPELLS } from '/systems/spells.js'
import { stepProjectiles } from '/systems/projectiles.js'
import { computeBlastTiles, makeFireZone, updateFireZones, FIREBALL_RANGE_TILES } from '/systems/fire.js'
import { isHittable } from '/systems/factions.js'
import { isWalkable } from '/systems/entities.js'
import { PLAYER_SPEED } from '/systems/movement.js'

const SHOT_EVERY = 2.5   // seconds between the script's shots

export function makeSim() { return { t: 0, next: 0.4, shot: 0, head: 0 } }

export function resetSim(sim, scene) {
  sim.t = 0; sim.next = 0.4; sim.shot = 0
  const st = scene.state
  st.projectiles = []; st.shockwaves = []; st.fireZones = []
}

// A cast of `kind` ('fireball' or 'spark', the tap tier) from the hero
// towards `to` (world px), as systems/spells.js castBolt makes it but aimed
// at a point, not along a facing: a fireball bursts there (or at the first
// body or wall on the way), a spark flies on until it meets one.
export function fire(scene, kind, to) {
  const st = scene.state, p = st.player, t = SPELLS[kind].tiers.tap
  const dx = to.x - p.px, dy = to.y - p.py, len = Math.hypot(dx, dy) || 1
  p.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north')
  const spec = { px: p.px, py: p.py, dx: dx / len * t.speed, dy: dy / len * t.speed, damage: t.damage, color: t.color, shape: t.shape, friendly: true }
  if (t.explodes) {
    Object.assign(spec, { explodes: true, blastTiles: t.blastTiles, maxDist: Math.min(FIREBALL_RANGE_TILES * S, len), distTraveled: 0, lastPx: p.px, lastPy: p.py })
  }
  st.projectiles.push(spec)
}

// What game.js hands stepProjectiles, cut to what the lab needs: nobody is
// hurt (the cast stands for every shot), and a fireball's burst is
// game.js detonateFireball's patch of fire and its ring, with no damage.
function hooksFor(st) {
  return {
    isHittable,
    hurt: target => target,
    damagePlayer: () => null,
    detonate(px, py, blastTiles) {
      const tx = Math.floor(px / S), ty = Math.floor(py / S)
      const tiles = computeBlastTiles(st.map, tx, ty, blastTiles)
      if (!tiles.length) return
      st.fireZones.push(makeFireZone(tiles))
      st.shockwaves.push({ px: tx * S + S / 2, py: ty * S + S / 2, t: 0, dur: 0.35, maxRadius: S * 2.5, color: '#f97316', light: 'burst' })
    },
  }
}

export function step(sim, scene, dt, { auto = true } = {}) {
  sim.t += dt
  const st = scene.state
  if (auto && sim.t >= sim.next) {
    const s = scene.shots[sim.shot++ % scene.shots.length]
    fire(scene, s.kind, s.to)
    sim.next = sim.t + SHOT_EVERY
  }
  stepProjectiles(st, dt, hooksFor(st))
  // the fire ages as in game.js, burning nobody
  st.fireZones = updateFireZones(st.fireZones, [], null, dt).zones
  st.shockwaves = st.shockwaves.map(w => ({ ...w, t: w.t + dt })).filter(w => w.t < w.dur)
  if (st.weather) st.weather.t = sim.t
}

// The bench's hero: walks `px` pixels a frame along his heading and turns a
// quarter right whenever the next step would put a foot where he cannot
// walk, so he goes round the room. At the game's pace and 60 frames a second
// that is 2 px, an art pixel, a frame: his light moves every frame.
const HEADS = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const FACING = ['east', 'south', 'west', 'north']
export function walkHero(sim, scene, px = PLAYER_SPEED / 60) {
  const st = scene.state, p = st.player
  const open = (x, y) => { const c = st.map[Math.floor(y / S)]?.[Math.floor(x / S)]; return !!c && isWalkable(c.tile, c) }
  for (let tries = 0; tries < 4; tries++) {
    const [dx, dy] = HEADS[sim.head]
    const nx = p.px + dx * px, ny = p.py + dy * px
    // the feet's four corners, so he never stands half in a wall
    if ([[-7, -3], [7, -3], [-7, 5], [7, 5]].every(([ox, oy]) => open(nx + ox, ny + oy))) {
      p.px = nx; p.py = ny; p.x = Math.floor(nx / S); p.y = Math.floor(ny / S); p.facing = FACING[sim.head]
      return
    }
    sim.head = (sim.head + 1) % 4
  }
}

// The worst case at the cap: `n` fireballs in flight round the camera's
// middle at once, each on its own loop, put where they are at time t (they
// are not stepped, so none bursts). With the hero's light that is n + 1
// lights: the cap's worth worked per pixel, the rest drawn plain.
export function circle(scene, t, n = 7) {
  const t0 = SPELLS.fireball.tiers.tap, c = scene.cam, out = []
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + t * 0.8
    const rx = (3 + i % 3 * 2.2) * S, ry = (2 + i % 2 * 2.5) * S
    out.push({ px: c.x * S + Math.cos(a) * rx, py: c.y * S + Math.sin(a) * ry, dx: -Math.sin(a) * t0.speed, dy: Math.cos(a) * t0.speed,
      damage: t0.damage, color: t0.color, shape: t0.shape, friendly: true, explodes: true, blastTiles: t0.blastTiles })
  }
  scene.state.projectiles = out
}
