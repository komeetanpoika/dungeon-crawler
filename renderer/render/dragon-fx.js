// What the dragon boss shows besides its body, shared by the vector renderer
// (dragonboss.js) and the pixel one (dragonboss-pixel.js): the warnings on the
// floor, its shadow when it flies, the fire, and the tells of a soft dragon.
// Sizes come from the numbers the fight itself uses (data/dragon-boss.js,
// BREATH in systems/dragon-rig.js), so a warning is the size of what it warns
// of and the fire drawn is the fire that burns.
//
// Every function draws nothing at all when it has nothing to show (an idle
// dragon costs no canvas calls here). `block` is the pixel renderer's art
// pixel in screen px: with it, round things are drawn as squares on that grid.
import { BREATH, TILE, neckWidth, guardOf, rigPose, toWorld } from '../systems/dragon-rig.js'
import { DRAGON } from '../data/dragon-boss.js'

const warn = a => `rgba(255,118,40,${a.toFixed(3)})`
const progress = e => e.stateDur > 0 ? Math.max(0, Math.min(1, 1 - e.stateTimer / e.stateDur)) : 1
function hash(i, j) { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s) }

function ring(ctx, r, a) {
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = warn(0.05 + 0.11 * a); ctx.fill()
  ctx.strokeStyle = warn(0.35 + 0.45 * a); ctx.lineWidth = 2; ctx.stroke()
}

// Is the dragon to be drawn? Other enemies are hidden while the tile they
// stand on is out of the hero's sight; a beast fourteen tiles long is seen as
// soon as its head or the end of its tail is, and a dragon in the air is seen
// from anywhere (it would otherwise vanish for the whole of its flight, which
// crosses floor the hero cannot see).
export function dragonSeen(map, e) {
  const seen = (wx, wy) => !!map[Math.floor(wy / TILE)]?.[Math.floor(wx / TILE)]?.visible
  if ((e.lift ?? 0) > 0.05 || map[e.y]?.[e.x]?.visible) return true
  if (e.px === undefined) return false
  const pose = rigPose(e)
  const head = toWorld(pose.mouth.x, pose.mouth.y, e)
  const tip = toWorld(pose.tail[pose.tail.length - 1].x, pose.tail[pose.tail.length - 1].y, e)
  return seen(head.x, head.y) || seen(tip.x, tip.y)
}

// How high the flying body is drawn above its place on the floor, in tiles,
// and how much bigger.
export const LIFT_TILES = 1.4
export const LIFT_SCALE = 0.16

// On the floor, around the dragon's place on it. The frame is the ground one:
// origin at the dragon, NOT turned by its facing, screen px.
export function drawGroundFx(ctx, e, S) {
  const k = S / TILE
  if (e.strafeTo && (e.state === 'takeoff' || e.state === 'strafe')) {
    // the line it will fly, as wide as the fire it drops
    ctx.strokeStyle = warn(0.18); ctx.lineCap = 'round'; ctx.lineWidth = 2 * DRAGON.flight.burnRadius * k
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo((e.strafeTo.x - e.px) * k, (e.strafeTo.y - e.py) * k); ctx.stroke()
    ctx.lineCap = 'butt'
  }
  if (e.state === 'buffet_wind') ring(ctx, DRAGON.buffet.radius * k, progress(e))
  if (e.state === 'hover' || e.state === 'dive') {
    const locked = e.state === 'dive' || e.stateTimer <= DRAGON.flight.lock
    ring(ctx, DRAGON.flight.slamRadius * k, locked ? 1 : 0.3)
  }
  if ((e.gust ?? 0) > 0.01) {
    // the wind of a wingbeat, a roar or a landing, running outward
    ctx.beginPath(); ctx.arc(0, 0, S + (1 - e.gust) * 5.5 * S, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(255,240,214,${(0.6 * e.gust).toFixed(3)})`; ctx.lineWidth = 2 + 6 * e.gust; ctx.stroke()
  }
  if ((e.lift ?? 0) > 0.02) {
    ctx.save(); ctx.rotate((e.facing ?? 0) + Math.PI / 2)
    ctx.fillStyle = `rgba(0,0,0,${(0.3 * Math.min(1, e.lift * 1.5)).toFixed(3)})`
    ctx.beginPath(); ctx.ellipse(0, 0, 1.7 * S, 2.3 * S, 0, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
  }
}

// On the floor, in the dragon's own frame (turned by its facing, -y forward):
// the cone the fire will fill and the lane the charge will run.
export function drawLocalWarnings(ctx, e, pose, S) {
  const k = S / TILE
  if (e.state === 'breath_wind') {
    const a = progress(e)
    let a0 = pose.headAng - BREATH.half, a1 = pose.headAng + BREATH.half
    // a sweep warns of all the floor it will cross
    if (e.sweepDir > 0) a1 += 2 * DRAGON.breath.sweepArc
    if (e.sweepDir < 0) a0 -= 2 * DRAGON.breath.sweepArc
    ctx.beginPath(); ctx.moveTo(pose.mouth.x * k, pose.mouth.y * k)
    ctx.arc(pose.mouth.x * k, pose.mouth.y * k, BREATH.len * k, a0, a1); ctx.closePath()
    ctx.fillStyle = warn(0.06 + 0.16 * a); ctx.fill()
    ctx.strokeStyle = warn(0.25 + 0.45 * a); ctx.lineWidth = 2; ctx.stroke()
  }
  if (e.state === 'charge_wind') {
    const a = progress(e), half = DRAGON.charge.width * k / 2, len = (e.lane ?? 0) * k
    ctx.fillStyle = warn(0.06 + 0.16 * a); ctx.fillRect(-half, -len, half * 2, len)
    ctx.strokeStyle = warn(0.25 + 0.45 * a); ctx.lineWidth = 2; ctx.strokeRect(-half, -len, half * 2, len)
  }
}

// The fire, from the mouth along the head, exactly as long and as wide as
// BREATH. In the dragon's own frame. A flying dragon breathes it down at the
// floor under its neck: a short gout.
export function drawBreath(ctx, e, pose, S, block = 0) {
  const flying = e.state === 'strafe'
  if (e.state !== 'breath' && !flying) return
  const k = S / TILE, t = e.breathTime ?? 0
  const grow = Math.min(1, progress(e) * 7 + 0.15)             // it leaps out of the mouth, it does not appear
  const len = BREATH.len * k * (flying ? 0.42 : 1) * grow
  const tan = Math.tan(BREATH.half)
  ctx.save()
  ctx.translate(pose.mouth.x * k, pose.mouth.y * k)
  ctx.rotate(pose.headAng)
  const g = ctx.createLinearGradient(0, 0, len, 0)
  g.addColorStop(0, 'rgba(255,224,138,0.75)'); g.addColorStop(0.5, 'rgba(255,122,42,0.5)'); g.addColorStop(1, 'rgba(200,40,0,0.04)')
  ctx.fillStyle = g
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, -tan * len); ctx.lineTo(len, tan * len); ctx.closePath(); ctx.fill()
  // tongues of flame running down the cone
  const N = 26
  for (let i = 0; i < N; i++) {
    const ph = (t * 1.9 + i * 0.618) % 1
    const d = ph * len
    const y = (hash(i, 7) * 2 - 1) * tan * d * 0.85
    const r = S * (0.14 + 0.4 * ph) * (0.8 + 0.4 * hash(i, 3))
    ctx.fillStyle = ph < 0.25 ? '#fff3b0' : ph < 0.55 ? '#ffb347' : ph < 0.8 ? '#ff6a1f' : '#c8320a'
    ctx.globalAlpha = ph < 0.8 ? 0.85 : 0.85 * (1 - ph) / 0.2
    if (block) {
      const side = Math.max(block, Math.round(r * 1.6 / block) * block)
      ctx.fillRect(Math.round((d - side / 2) / block) * block, Math.round((y - side / 2) / block) * block, side, side)
    } else {
      ctx.beginPath(); ctx.arc(d, y, r, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.restore()
}

function star(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, rr = i % 2 ? r * 0.4 : r
    if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.moveTo(x + rr, y)
  }
  ctx.closePath(); ctx.fill()
}

// Over the body, in the dragon's own frame: the fire gathering in its throat,
// the pale shimmer on whatever is soft just now (the tell that a blade will
// bite there), the stars of a stunned head, and the flash of a blow that landed.
export function drawOverlays(ctx, e, pose, S, block = 0) {
  const k = S / TILE, t = e.breathTime ?? 0
  const guard = guardOf(e)
  const hx = pose.head.x * k, hy = pose.head.y * k
  const glow = e.state === 'breath' || e.state === 'strafe' ? 0 : (e.glow ?? 0)
  // what is soft just now: head and neck when it is spent or down, the neck
  // alone while it breathes (the head is in its own fire) or, for the driven
  // member, while it is busy with another (`softFor`, systems/dragonboss.js)
  const softHead = guard === 'open' || guard === 'down'
  const soft = softHead || guard === 'fire' || (!!e.softFor && guard !== 'air')
  const hurt = Math.max(0, e.hurtT ?? 0)
  if (glow <= 0.05 && !soft && hurt <= 0 && e.state !== 'stunned') return
  // the skull's middle, a little ahead of the joint it hangs from
  const cx = hx + Math.cos(pose.headAng) * S * 0.5, cy = hy + Math.sin(pose.headAng) * S * 0.5
  // a soft light of colour `rgb` (an "r,g,b" string) and strength `a`: a
  // square of art pixels for the pixel dragon, a glow that fades to its rim otherwise
  const blob = (x, y, r, rgb, a) => {
    if (block) {
      const s = Math.max(block, Math.round(r * 1.7 / block) * block)
      ctx.fillStyle = `rgba(${rgb},${(a * 0.8).toFixed(3)})`
      ctx.fillRect(Math.round((x - s / 2) / block) * block, Math.round((y - s / 2) / block) * block, s, s)
    } else {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.25)
      g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`); g.addColorStop(0.55, `rgba(${rgb},${(a * 0.7).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`)
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(x, y, r * 1.25, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  if (glow > 0.05) {
    blob(pose.mouth.x * k, pose.mouth.y * k, S * (0.35 + 0.35 * glow), '255,150,50', 0.5 * glow)
    blob(cx, cy, S * 0.5 * glow, '255,150,50', 0.5 * glow)
  }
  if (soft) {
    const a = 0.2 + 0.24 * (0.5 + 0.5 * Math.sin(t * 9))
    if (softHead) blob(cx, cy, S * 0.8, '255,236,200', a)
    for (let i = 1; i < pose.neck.length - 1; i++) blob(pose.neck[i].x * k, pose.neck[i].y * k, neckWidth(i) * k * 0.55, '255,236,200', a)
  }
  if (hurt > 0) blob(cx, cy, S * 0.9, '255,255,255', Math.min(0.75, hurt * 5))
  ctx.restore()
  if (e.state === 'stunned') {
    ctx.fillStyle = '#ffe066'
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.094
      star(ctx, cx + Math.cos(a) * S * 0.95, cy + Math.sin(a) * S * 0.6, S * 0.2)
    }
  }
}
