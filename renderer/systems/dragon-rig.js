// The dragon boss's skeleton: the one place its shape is worked out. The
// vector renderer (render/dragonboss.js), the pixel renderer
// (render/dragonboss-pixel.js), the hit shapes (systems/capsules.js) and the
// attacks (systems/dragonboss.js) all read rigPose(), so what is drawn is what
// hits and what is hit. Before this module each of those kept its own copy of
// the geometry and they had drifted: a tail drawn 7.4 tiles long with a 4.4
// tile hit shape, a neck drawn as a bending chain and hit as a straight line.
//
// Pure: no DOM, no map. Everything is in px at the 32 px tile, in the body's
// LOCAL frame: origin at the body centre, -y forward (head), +y back (tail).
// toWorld() turns a local point by the facing; a renderer drawing at another
// tile size scales by S / 32.

export const TILE = 32
// The body is drawn 3 tiles wide and 4 long.
export const BW = 3 * TILE
export const BH = 4 * TILE

export const NECK_SEGS = 5
export const NECK_SEG = 0.7 * TILE
export const TAIL_SEGS = 7
export const TAIL_SEG = 0.8 * TILE
// How much longer a full lunge (the bite, the charge) stretches each neck segment.
export const LUNGE_STRETCH = 0.3
// The skull runs this far ahead of the neck's last joint; the mouth is its tip.
export const SNOUT = 1.25 * TILE

// The fire cone, from the mouth along the head. One number for the flame that
// is drawn and the flame that burns.
export const BREATH = { half: 0.34, len: 5.5 * TILE }

// Lifted past this share of its flying height it is in the air: no blade
// reaches it and it blocks nobody.
export const AIR = 0.35

// How the dragon is holding itself, for a blow and for the renderers' tells:
// 'air' (out of reach), 'roar', 'down' (stunned or winded: all of it soft),
// 'open' (spent after an attack: head and neck soft), 'fire' (breathing: the
// neck is bare), or 'up' (on guard). What each is worth to a blade is the
// strike table of data/dragon-boss.js.
export function guardOf(e) {
  if ((e.lift ?? 0) > AIR) return 'air'
  if (e.state === 'roar') return 'roar'
  if (e.state === 'stunned' || e.state === 'winded') return 'down'
  if (e.state === 'spent') return 'open'
  if (e.state === 'breath') return 'fire'
  return 'up'
}

// Where each foot rests under the body: front pair, then back pair.
export const FOOT_HOMES = [
  { x: -BW * 0.40, y: -BH * 0.16 }, { x: BW * 0.40, y: -BH * 0.16 },
  { x: -BW * 0.38, y:  BH * 0.22 }, { x: BW * 0.38, y:  BH * 0.22 },
]
export const WING_PIVOTS = [{ x: -BW * 0.12, y: -BH * 0.22 }, { x: BW * 0.12, y: -BH * 0.22 }]

// A rearing neck coils into an S and pulls the head back. The bends sum to
// zero, so the head still looks where headAim says.
const REAR = [0.6, 0.45, -0.55, -0.85, 0.35]
// headAim is spread along the neck, most of it near the head. Sums to 1, so
// the head ends up turned by exactly headAim.
const AIM = [0.10, 0.15, 0.20, 0.25, 0.30]
// The tail's swing likewise, a little more of it near the tip. Sums to 1.
const SWING = Array.from({ length: TAIL_SEGS }, (_, i) => (i + 3) / 42)
// The neck's idle sway, one bend per segment at time t, with its mean taken
// out: the neck snakes from side to side but the bends sum to nothing, so the
// sway never turns the head. (Left in, it swung the head's aim by 0.7 rad.)
function neckSway(t) {
  const raw = Array.from({ length: NECK_SEGS }, (_, i) => Math.sin(t * 0.9 - i * 0.6))
  const mean = raw.reduce((a, b) => a + b, 0) / NECK_SEGS
  return raw.map(v => (v - mean) * 0.22)
}

export const neckWidth = i => (0.95 - i * 0.07) * TILE
export const tailWidth = i => (TAIL_SEGS - i) / TAIL_SEGS * 1.2 * TILE + 4

function chain(x, y, startAng, segs, segLen, bend) {
  let px = x, py = y, ang = startAng
  const pts = [{ x: px, y: py, ang }]
  for (let i = 0; i < segs; i++) {
    ang += bend(i)
    px += Math.cos(ang) * segLen
    py += Math.sin(ang) * segLen
    pts.push({ x: px, y: py, ang })
  }
  return pts
}

// The wing's rotation about its pivot (the renderers apply -flap on the right
// wing and mirror it for the left): a bigger flap carries the wingtips further
// forward. e.wing poses it: -1 folded back along the body, 0 at rest with a
// slow idle beat, +1 raised and thrown forward; e.wingBeat adds a fast beat on
// top (the buffet, flight).
export function wingFlap(e) {
  const t = e.breathTime ?? 0
  const w = Math.max(-1, Math.min(1, e.wing ?? 0))
  const rest = 0.22 + Math.sin(t * 1.5) * 0.12 * (1 - Math.abs(w))
  const posed = w < 0 ? rest - (-w) * 0.62 : rest + w * 0.5
  return posed + (e.wingBeat ?? 0)
}

// The whole pose in the local frame. `neck` has NECK_SEGS + 1 joints from the
// shoulders to the back of the skull, `tail` TAIL_SEGS + 1 from the rump to
// the tip; each joint carries the heading (`ang`) of the segment that arrives
// at it. `head` is the neck's last joint, `mouth` the snout tip the fire
// leaves from, `headAng` the way the head looks (local; -PI/2 is forward).
export function rigPose(e) {
  const t = e.breathTime ?? 0
  const rear = e.neckRear ?? 0
  const aim = e.headAim ?? 0
  const lunge = e.lunge ?? 0
  // a stunned head lolls; a lunging or rearing neck holds still
  const calm = (1 - rear * 0.6) * (1 - lunge)
  const sway = neckSway(t)
  const neck = chain(0, -BH * 0.46, -Math.PI / 2, NECK_SEGS, NECK_SEG * (1 + LUNGE_STRETCH * lunge), i =>
    sway[i] * calm + rear * REAR[i] + aim * AIM[i])

  const swing = (e.tailSwing ?? 0) + (e.tailLag ?? 0)
  const still = 1 - Math.min(1, Math.abs(e.tailSwing ?? 0))
  const tail = chain(0, BH * 0.46, Math.PI / 2, TAIL_SEGS, TAIL_SEG, i =>
    Math.sin(t * 2.2 - i * 0.7) * 0.18 * still + swing * SWING[i])

  const head = neck[NECK_SEGS]
  const headAng = head.ang
  const mouth = { x: head.x + Math.cos(headAng) * SNOUT, y: head.y + Math.sin(headAng) * SNOUT }
  return { neck, tail, head, headAng, mouth, flap: wingFlap(e) }
}

// Local point -> world. The renderer rotates local up (-y) onto `facing`,
// i.e. ctx.rotate(facing + PI/2).
export function toWorld(lx, ly, e) {
  const a = (e.facing ?? 0) + Math.PI / 2
  const c = Math.cos(a), s = Math.sin(a)
  return { x: e.px + (lx * c - ly * s), y: e.py + (lx * s + ly * c) }
}
// World point -> local (the inverse turn).
export function toLocal(wx, wy, e) {
  const a = (e.facing ?? 0) + Math.PI / 2
  const c = Math.cos(a), s = Math.sin(a)
  const dx = wx - e.px, dy = wy - e.py
  return { x: dx * c + dy * s, y: -dx * s + dy * c }
}
// A local heading as a world heading.
export const worldAngle = (localAng, e) => localAng + (e.facing ?? 0) + Math.PI / 2

// Where the head, the mouth and the fire are in the world.
export function headWorld(e, pose = rigPose(e)) {
  const head = toWorld(pose.head.x, pose.head.y, e)
  const mouth = toWorld(pose.mouth.x, pose.mouth.y, e)
  return { head, mouth, ang: worldAngle(pose.headAng, e) }
}

// --- feet -----------------------------------------------------------------
// Each foot stays planted in the world while the body moves and turns over
// it, and steps when it has fallen too far from where it rests. Diagonal
// pairs take turns, so two feet are always down. e.feet holds, per foot,
// { x, y } (where it is), and while it is in the air { fx, fy, tx, ty, k }.

export const STEP_TRIGGER = 0.5 * TILE   // a foot this far from its rest takes a step
export const STEP_TIME = 0.17
const STEP_LEAD = 0.45                   // how far past its rest a stepping foot reaches, as a share of the lag
const PAIR = [0, 1, 1, 0]                // front-left with back-right, front-right with back-left

export function footHomes(e) {
  return FOOT_HOMES.map(h => toWorld(h.x, h.y, e))
}

// Advance the feet by `delta`. Returns how many feet landed this frame (the
// caller makes the footfall of it). `tuck` pulls every foot to its rest at
// once: the dragon is in the air.
export function stepFeet(e, delta, tuck = false) {
  const homes = footHomes(e)
  if (!e.feet || e.feet.length !== 4) e.feet = homes.map(h => ({ x: h.x, y: h.y }))
  if (tuck) { e.feet = homes.map(h => ({ x: h.x, y: h.y })); return 0 }
  let landed = 0
  const airborne = pair => e.feet.some((f, i) => PAIR[i] === pair && f.k !== undefined)
  for (let i = 0; i < 4; i++) {
    const f = e.feet[i], h = homes[i]
    if (f.k !== undefined) {
      f.k = Math.min(1, f.k + delta / STEP_TIME)
      // the target rides with the body, so a step never lands behind a turn
      const lagX = f.lagX, lagY = f.lagY
      f.tx = h.x + lagX * STEP_LEAD; f.ty = h.y + lagY * STEP_LEAD
      const s = f.k * f.k * (3 - 2 * f.k)
      f.x = f.fx + (f.tx - f.fx) * s
      f.y = f.fy + (f.ty - f.fy) * s
      if (f.k >= 1) { e.feet[i] = { x: f.tx, y: f.ty }; landed++ }
      continue
    }
    const lag = Math.hypot(h.x - f.x, h.y - f.y)
    if (lag > STEP_TRIGGER && !airborne(1 - PAIR[i])) {
      f.fx = f.x; f.fy = f.y; f.k = 0
      f.lagX = h.x - f.x; f.lagY = h.y - f.y
      f.tx = h.x + f.lagX * STEP_LEAD; f.ty = h.y + f.lagY * STEP_LEAD
    }
  }
  return landed
}

// The feet in the local frame, for the renderers: [{ x, y, lift }] where lift
// (0..1) is how high a stepping foot is off the floor.
export function footPose(e) {
  if (!e.feet || e.feet.length !== 4) return FOOT_HOMES.map(h => ({ x: h.x, y: h.y, lift: 0 }))
  return e.feet.map(f => {
    const l = toLocal(f.x, f.y, e)
    return { x: l.x, y: l.y, lift: f.k !== undefined ? Math.sin(f.k * Math.PI) : 0 }
  })
}
