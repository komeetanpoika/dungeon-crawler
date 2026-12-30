// Perception + intent: decides WHAT an enemy wants — chase the player, hunt a
// last-known position, patrol, flee, kite — and emits an intent object for
// act() to execute. Never moves anything itself.
import { hasLineOfSight, TILE } from './entities.js'
import { buildNavGrid, findPath, clearanceFor, passable } from './nav.js'
import { isWarded } from './ward.js'
import { getAIConfig } from '../data/enemy-ai.js'
import { shadowMul } from './worn.js'
import { onGround, ownGround, nearestOn, roundsOn } from './ground.js'
import { CHAMPION } from '../data/champion.js'

const S = 32
export const HUNT_PAUSE = 1.5        // s spent looking around where the trail ends
export const RETURN_STALL = 6  // s a champion's walk home may go without gaining half a tile before home is given up
export const UNREACHABLE_GIVEUP = 3  // s steering at an unpathable target before quitting
export const EDGE_WAIT = 2           // s one is held at its ground's edge, he still on it, before it turns home
const DWELL = 1.2                    // s paused at each patrol point

// Hysteresis multipliers (x sightRange). Every perception boundary needs a gap
// between its enter and exit radius, or entities flap between modes right at
// the ring: a chaser at exactly sightRange alternated chase<->hunt steering
// every frame, and a routed enemy stuck to the fear-radius edge in a
// flee-out / hunt-back oscillation.
export const CHASE_DROP = 4 / 3      // engaged chase persists to here (the old CHASE_RANGE 180 -> CHASE_DROP_RANGE 240 pair)
const FLEE_ENTER = 1.25              // hurt enemies start fleeing inside this fear radius
const FLEE_EXIT  = 1.6               // and keep fleeing until they are out to here

// How far anything sees the hero in a sandstorm (wilds/storm.js): no further
// than his own sight in it (state.sightCap), plus a tile; no limit without one.
export const stormReach = state => state.sightCap == null ? Infinity : (state.sightCap + 1) * S

// A foe after the player: where the enemy brain keeps watch (ai.mode),
// chasing them or hunting where it saw them last; a foe with no brain, in a
// fight with them. (inCombat is set by a blow and never cleared: a brain that
// has since lost the player knows better.) The coachman asks it before he
// drives (wilds/coach.js refusal), and the party before its fainted wake
// (systems/party-faint.js inFight).
// A champion walking home to its camp (see walkHome): it pays the party no
// mind, so nothing it does (a blow, a shot, a laser, a sting) is aimed at it.
export const homing = e => e.ai?.mode === 'return'

export const noticed = e => (typeof e.ai?.mode === 'string'
  ? e.ai.mode === 'chase' || (e.ai.mode === 'hunt' && !!e.ai.lastSeen)
  : e.inCombat === true)

const PATROL_RADIUS = 8
const FEATURE_TILES = new Set([TILE.DOOR, TILE.TREASURE, TILE.SHRINE, TILE.STAIRS_DOWN, TILE.STAIRS_UP])

// Up to 3 patrol points near (x,y): feature tiles first, then the farthest
// open tiles; every point A*-reachable and >= 3 tiles from the others.
// Deterministic on purpose (stable tests, reproducible behavior).
// `avoid` ({px, py, r} in pixels) excludes candidates near a known threat —
// used when a routed enemy re-anchors its patrol at its refuge.
export function generatePatrol(nav, map, x, y, cfg = {}, avoid = null) {
  const R = cfg.patrolRadius ?? PATROL_RADIUS
  const clearance = clearanceFor(cfg.half ?? 4)
  const cands = []
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const tx = x + dx, ty = y + dy
      const t = map[ty]?.[tx]
      if (!t || !passable(nav, tx, ty, clearance)) continue
      const d = Math.hypot(dx, dy)
      if (d < 2 || d > R) continue
      if (avoid && Math.hypot(tx * S + S / 2 - avoid.px, ty * S + S / 2 - avoid.py) < avoid.r) continue
      cands.push({ x: tx, y: ty, feature: FEATURE_TILES.has(t.tile) ? 1 : 0, d })
    }
  }
  cands.sort((a, b) => (b.feature - a.feature) || (b.d - a.d))
  const points = []
  for (const c of cands) {
    if (points.length >= 3) break
    if (points.some(p => Math.hypot(p.x - c.x, p.y - c.y) < 3)) continue
    if (!findPath(nav, x, y, c.x, c.y, clearance)) continue
    points.push({ x: c.x, y: c.y })
  }
  return points
}

// a brain with nothing on its mind but these rounds
const freshAI = patrolPoints => ({
  mode: 'patrol', lastSeen: null, huntWait: 0, dwell: 0, giveUp: 0, patrolIdx: 0, fleeing: false,
  patrolPoints, path: undefined, pathTarget: null, repath: 0,
})

export function ensureAI(e, state, cfg) {
  if (e.ai?.patrolPoints) return e.ai
  e.aiHalf = cfg.half
  e.ai = {
    ...(e.ai ?? {}),
    ...freshAI(generatePatrol(buildNavGrid(state.map, { ward: isWarded(e) }), state.map, e.x, e.y,
      e.wanderPatrol ? { ...cfg, patrolRadius: e.wanderPatrol } : cfg)),
  }
  return e.ai
}

// Gives a foe a ground to keep to (systems/ground.js), a post on it, which is
// where it stands unless told, and rounds that lead at most `roam` steps from
// the post. From then on it never leaves the ground of its own will (act.js),
// and keepsGround below brings it home.
export function settle(e, map, ground, roam = 0, post = e) {
  e.ground = ownGround(ground)
  e.home = onGround(ground, post.x, post.y) ? { x: post.x, y: post.y } : nearestOn(ground, post.x, post.y)
  // (a body exactly a tile wide, the ogre's, would stick fast in a gap of one: it never stands in its middle to the last digit)
  const { half } = getAIConfig(e)
  e.aiHalf = half === S / 2 ? half - 0.1 : half
  e.ai = { ...(e.ai ?? {}), ...freshAI(roundsOn(map, ground, e.home.x, e.home.y, roam)) }
}

// A champion with a camp (e.home, e.leash; systems/champion.js) keeps to it:
// one that has chased or hunted past its leash walks home without looking at
// the hero (this runs before perception, or the first sight of him would
// turn it back into a chase), and heals once it is within leashBack tiles.
// A home it cannot reach is given up like an unreachable hunt target: home
// becomes where it stands, so it never stays frozen in its walk home.
// Healing ends the fight: it forgets the blows it traded, the opening a hero's
// blow made and any flight, so the party's helpers leave it alone until it
// notices them again or is struck (party-aim.js awake / opened).
function healAtHome(e, ai) {
  e.hp = e.maxHp
  e.inCombat = false; e.opened = false; ai.fleeing = false
  ai.mode = 'patrol'; ai.lastSeen = null; ai.giveUp = 0; ai.homeBest = undefined; ai.homeStall = 0
  ai.path = undefined; ai.pathTarget = null
}

// A home it cannot reach becomes where it stands, and its patrol is rebuilt
// round it: points left at the old camp would walk it back there, and any
// chase from them past the leash would turn it round again.
function reanchor(e, ai, state) {
  e.home = { x: e.x, y: e.y }
  const cfg = getAIConfig(e)
  ai.patrolPoints = generatePatrol(buildNavGrid(state.map, { ward: isWarded(e) }), state.map, e.x, e.y,
    e.wanderPatrol ? { ...cfg, patrolRadius: e.wanderPatrol } : cfg)
  ai.patrolIdx = 0; ai.dwell = 0
}

const fromHome = e => Math.hypot(e.home.x * S + S / 2 - e.px, e.home.y * S + S / 2 - e.py) / S
function turnHome(e, ai) {
  ai.mode = 'return'; ai.lastSeen = null; ai.giveUp = 0
  ai.path = undefined; ai.pathTarget = null
  ai.homeBest = fromHome(e); ai.homeStall = 0
}

function walkHome(e, ai, delta, state) {
  if (!e.leash || !e.home) return null
  if (ai.mode !== 'return') {
    if (!((ai.mode === 'chase' || ai.mode === 'hunt') && fromHome(e) > e.leash)) return null
    turnHome(e, ai)
  }
  return homeward(e, ai, delta, () => reanchor(e, ai, state))
}

// One with a ground: a chase or a hunt ends at its edge, at once when what it
// is after is off the ground, after EDGE_WAIT when that still stands on it;
// thrown over the edge it comes back; one that ran away, hurt, and has calmed
// down goes home too (`routed`: npc.js flee_hurt). One that throws is not
// turned by a chase: it stays inside and goes on throwing. Home and rounds
// are never given up; one that finds no way back (`lost`) stays where it is.
function keepsGround(e, ai, delta, state) {
  const here = onGround(e.ground, e.x, e.y), { edged, routed } = ai
  ai.edged = ai.routed = false
  if (here) ai.lost = false
  if (ai.mode !== 'return') {
    const after = !edged || ai.fleeing ? null
      : ai.mode === 'hunt' ? ai.lastSeen
      : ai.mode === 'chase' && !getAIConfig(e).kiteBand ? state.player : null
    ai.edgeT = after ? (ai.edgeT ?? 0) + delta : Math.max(0, (ai.edgeT ?? 0) - delta)
    const turns = routed || (after && (ai.edgeT >= EDGE_WAIT || !onGround(e.ground, after.x, after.y))) || !(here || ai.lost)
    if (!turns) return null
    turnHome(e, ai)
    ai.edgeT = 0
  }
  return homeward(e, ai, delta, () => { ai.lost = true })
}

// A step of the walk home; null once it is there and healed. `lost()` is
// called when it does not get there.
function homeward(e, ai, delta, lost) {
  const h = e.home, tiles = fromHome(e)
  if (tiles <= CHAMPION.leashBack) { healAtHome(e, ai); return null }
  // A walk that gains no ground (a path the body cannot follow, wedged on a
  // wall) is given up like an unreachable home, whatever the path says.
  if (ai.homeBest === undefined || tiles < ai.homeBest - 0.5) { ai.homeBest = tiles; ai.homeStall = 0 }
  else if (!(e.rootTimer > 0 || e.stunTimer > 0)) ai.homeStall = (ai.homeStall ?? 0) + delta   // held in place is not a stalled walk
  if (ai.homeStall >= RETURN_STALL) {
    lost()
    healAtHome(e, ai)
    return { mode: 'hold' }
  }
  if (ai.path === null && ai.pathTarget && ai.pathTarget.x === h.x && ai.pathTarget.y === h.y) {
    ai.giveUp += delta
    if (ai.giveUp >= UNREACHABLE_GIVEUP) {
      lost()
      healAtHome(e, ai)
      return { mode: 'hold' }
    }
  }
  return { mode: 'approach', target: { x: h.x, y: h.y }, speed: getAIConfig(e).speed }
}

export function updateBrain(e, state, delta) {
  const cfg = getAIConfig(e)
  const ai = ensureAI(e, state, cfg)
  const { player, map } = state
  const homeOut = e.ground ? keepsGround(e, ai, delta, state) : walkHome(e, ai, delta, state)
  if (homeOut) return homeOut
  const dist = Math.hypot(player.px - e.px, player.py - e.py)
  // acquisition needs the base sight range; an already-engaged chaser keeps
  // perception out to the wider drop radius (hysteresis, see CHASE_DROP)
  // a sandstorm blinds them as it blinds the hero (stormReach)
  // (the Shadow Cloak: who has not seen its wearer yet sees less far: systems/worn.js)
  const perceiveRange = Math.min(ai.mode === 'chase' ? cfg.sightRange * CHASE_DROP : cfg.sightRange * shadowMul(player), stormReach(state))
  // the hero on top of the coach (wilds/coach-ride.js) is gone by too fast to
  // follow: unseen, so nothing gives chase to the coach
  const seen = !player.riding && dist <= perceiveRange && hasLineOfSight(map, e.y, e.x, player.y, player.x)

  if (seen) {
    ai.mode = 'chase'
    ai.lastSeen = { x: player.x, y: player.y }
    ai.huntWait = 0; ai.giveUp = 0
  } else if (ai.mode === 'chase') {
    ai.mode = 'hunt'; ai.huntWait = 0; ai.giveUp = 0
  }

  // hurt + threat nearby -> run; config decides who routs (taxon sets defaults)
  // no LOS gate: a badly hurt enemy panics when the threat is merely close (fear radius), even unseen
  const hurt = cfg.fleeHp > 0 && e.maxHp && e.hp / e.maxHp <= cfg.fleeHp
  if (ai.fleeing) {
    if (hurt && dist < cfg.sightRange * FLEE_EXIT) return { mode: 'flee', speed: cfg.speed }
    // Safely away: cower here. Re-anchor the patrol around the refuge (skipping
    // points near the threat) and forget lastSeen — a routed enemy must not
    // turn around and hunt the thing it just escaped.
    ai.fleeing = false
    if (e.ground) { ai.routed = true; return { mode: 'hold' } }   // (home from the next frame on)
    ai.mode = 'patrol'
    ai.lastSeen = null
    ai.path = undefined; ai.pathTarget = null
    ai.patrolPoints = generatePatrol(buildNavGrid(state.map, { ward: isWarded(e) }), state.map, e.x, e.y, cfg,
      { px: player.px, py: player.py, r: cfg.sightRange * FLEE_ENTER })
    ai.patrolIdx = 0; ai.dwell = 0
  } else if (hurt && dist < cfg.sightRange * FLEE_ENTER) {
    ai.fleeing = true
    return { mode: 'flee', speed: cfg.speed }
  }

  if (ai.mode === 'chase') {
    if (cfg.combat === 'strafe') return { mode: 'strafe', inward: cfg.inward ?? 0.3, speed: cfg.speed }
    if (cfg.kiteBand) return { mode: 'kite', band: cfg.kiteBand, speed: cfg.speed }
    return { mode: 'approach', speed: cfg.speed, stopRange: cfg.stopRange }
  }

  if (ai.mode === 'hunt' && ai.lastSeen) {
    const t = ai.lastSeen
    // A wide enemy hunting a wall-adjacent lastSeen gets a nearestPassable-
    // substituted path that ends >= 1 tile short — an exhausted path for this
    // exact target counts as arrival, or the hunt would never resolve.
    const pathExhausted = Array.isArray(ai.path) && ai.path.length === 0 &&
                          ai.pathTarget && ai.pathTarget.x === t.x && ai.pathTarget.y === t.y
    const arrived = pathExhausted ||
                    Math.hypot(t.x * S + S / 2 - e.px, t.y * S + S / 2 - e.py) < S
    // act() left path === null for this exact target -> it is unreachable
    const unpathable = ai.path === null && ai.pathTarget &&
                       ai.pathTarget.x === t.x && ai.pathTarget.y === t.y
    if (unpathable) {
      ai.giveUp += delta
      if (ai.giveUp >= UNREACHABLE_GIVEUP) {
        ai.mode = 'patrol'; ai.lastSeen = null; ai.giveUp = 0
        return { mode: 'hold' }
      }
    }
    if (arrived) {
      ai.huntWait += delta
      if (ai.huntWait >= HUNT_PAUSE) { ai.mode = 'patrol'; ai.lastSeen = null }
      return { mode: 'hold' }
    }
    return { mode: 'approach', target: t, speed: cfg.speed }
  }

  // patrol (points generated in Task 8; empty -> stand watch)
  ai.mode = 'patrol'
  if (!ai.patrolPoints.length) return { mode: 'hold' }
  const pt = ai.patrolPoints[ai.patrolIdx]
  const arrivedAtPt = Math.hypot(pt.x * S + S / 2 - e.px, pt.y * S + S / 2 - e.py) < S * 0.75
  const unpathablePt = ai.path === null && ai.pathTarget &&
                       ai.pathTarget.x === pt.x && ai.pathTarget.y === pt.y
  if (unpathablePt) {
    ai.giveUp += delta
    if (ai.giveUp >= UNREACHABLE_GIVEUP) {
      ai.giveUp = 0
      ai.patrolIdx = (ai.patrolIdx + 1) % ai.patrolPoints.length
      return { mode: 'hold' }
    }
  }
  if (arrivedAtPt) {
    ai.dwell += delta
    if (ai.dwell >= DWELL) {
      ai.dwell = 0
      ai.patrolIdx = (ai.patrolIdx + 1) % ai.patrolPoints.length
    }
    return { mode: 'hold' }
  }
  return { mode: 'patrol', target: pt, speed: cfg.wanderSpeed }
}
