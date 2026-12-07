// How the things a kind of dungeon holds are drawn (systems/dungeon-features.js
// lays them out, systems/dungeon-mechanics.js runs them and leaves on each
// entity what is read here: a plate's `frame`, a tomb's `opened` and `stir`,
// a rock's `state` and `t`, a crystal's `broken`, bones' `rattle`).
// Their tiles are made by tools/make-dungeon-tiles.mjs.
import { ROCK } from '../systems/dungeon-mechanics.js'

export const THING_TYPES = new Set(['spikes', 'tomb', 'rockfall', 'crystal', 'bones'])
export const THING_TILES = ['dg_spikes_0', 'dg_spikes_1', 'dg_spikes_2', 'in_tomb_t', 'in_tomb_b', 'dg_tomb_open_t', 'dg_tomb_open_b',
  'dg_bones', 'dg_roof_loose', 'dg_rock', 'dg_roof_fallen', 'dg_cave_crystal_0', 'dg_crystal_stub', 'dg_key']

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000
const put = (ctx, s, x, y, S) => { if (s) ctx.drawImage(s, Math.round(x), Math.round(y), S, S) }
// a pixel's shake, now and then: `every` seconds apart, `long` seconds each
const shake = (now, S, every, long, phase = 0) => ((now + phase) % every < long ? (Math.floor(now * 28) % 2 ? 1 : -1) * (S / 16) : 0)

// A chest that is a mimic gives itself away to whoever watches: its lid lifts a pixel, now and then.
export const mimicLift = (e, S, now = clock()) => (e.mimic && (now + e.x * 0.37 + e.y * 0.61) % 2.9 < 0.26 ? S / 16 : 0)

export function drawDungeonThing(ctx, e, px, py, S, sprites, now = clock()) {
  if (e.type === 'spikes') return put(ctx, sprites[`dg_spikes_${e.frame ?? 0}`], px, py, S)
  if (e.type === 'tomb') {
    // it stands against the wall north of its cell: its head on the wall's face
    const dx = e.stir ? shake(now, S, 1.7, 0.4, e.x) : 0
    put(ctx, sprites[e.opened ? 'dg_tomb_open_t' : 'in_tomb_t'], px + dx, py - S, S)
    put(ctx, sprites[e.opened ? 'dg_tomb_open_b' : 'in_tomb_b'], px + dx, py, S)
    return
  }
  if (e.type === 'bones') return put(ctx, sprites.dg_bones, px + (e.rattle ? shake(now, S, 0.5, 0.3, e.y) : 0), py, S)
  if (e.type === 'crystal') {
    if (e.broken) return put(ctx, sprites.dg_crystal_stub, px, py, S)
    // its light: a soft round of it on the ground, breathing
    const r = S * (0.95 + 0.08 * Math.sin(now * 1.7 + e.x)), cx = px + S / 2, cy = py + S * 0.7
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, 'rgba(120,255,240,0.30)')
    g.addColorStop(1, 'rgba(120,255,240,0)')
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = g
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    ctx.restore()
    return put(ctx, sprites.dg_cave_crystal_0, px, py, S)
  }
  if (e.type === 'rockfall') {
    if (e.state === 'spent') return put(ctx, sprites.dg_roof_fallen, px, py, S)
    put(ctx, sprites.dg_roof_loose, px, py, S)
    if (e.state !== 'falling') return
    // coming down: its shadow grows on the cell, grit runs ahead of it, then the rock itself
    const k = Math.max(0, Math.min(1, 1 - e.t / ROCK.fall)), cx = px + S / 2, cy = py + S * 0.62
    ctx.save()
    ctx.fillStyle = `rgba(0,0,0,${(0.15 + 0.4 * k).toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(cx, cy, S * (0.14 + 0.34 * k), S * (0.08 + 0.2 * k), 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#b3b0c6'
    const u = S / 16
    for (let i = 0; i < 5; i++) {
      const fall = (now * 2.3 + i * 0.37) % 1
      ctx.fillRect(Math.round(cx + (i - 2) * 3 * u), Math.round(py - S * 1.2 + fall * S * 1.7), u, u)
    }
    ctx.restore()
    // (the last part of the fall: from three cells up, faster as it comes)
    if (k > 0.55) put(ctx, sprites.dg_rock, px, py - S * 3 * (1 - ((k - 0.55) / 0.45) ** 2), S)
  }
}
