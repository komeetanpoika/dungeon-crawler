// The spell roster: a data table over four primitives (bolt, cone, zone,
// self) plus one bespoke module (Call Lightning). A wand in the magic hand
// picks the row; wandless casting stays Gust of Wind. Everything is priced
// in stamina — the one tank — and gated by the same charge tiers the gust
// already used, so a wand is a different shape of the same cast.
//
// Pure logic: no DOM, no game.js. Primitives return what game.js needs to
// spawn and show the cast (projectile specs, the caught count, the new
// zone, the blink trail) and nothing more. Call Lightning is injected as
// `modules.lightning` rather than imported, so this file never depends on
// the one spell that reaches into the weather layer.
import { WAND_TYPES, isWalkable, DIRS } from './entities.js'
import { castCone, GUST, GUST_TIERS } from './magic.js'
import { FIREBALL_RANGE_TILES } from './fire.js'
import { classOf, offhand } from './inventory.js'
import { affordableTier, GUST_COSTS, spendStamina } from './stamina.js'
import { makeBrambleZone } from './zones.js'
import { raiseShell } from './shell.js'
import { echoTurn } from './worn.js'

const TILE_SIZE = 32

export const CHAIN_RANGE = 96          // 3 tiles: how far a spark arcs onward
const BRAMBLE_AHEAD = 3                // tiles in front of the caster
const BLINK_TILES = 4
const BLINK_INVULN = 0.5

// Every row: { id, name, primitive, cooldown, cost: {tap,full,over},
// tiers: {tap,full,over} }. Tier objects are the primitive's parameters —
// bolts carry projectile fields, cones the wedge and its effects, zones the
// patch's shape and timings, self the blink's extras.
export const SPELLS = {
  // The wandless cast keeps its own tables so existing callers (and the
  // charge UI) see exactly what they always did.
  gust: { id: 'gust', name: 'Gust of Wind', primitive: 'cone',
    cooldown: GUST.cooldown, cost: GUST_COSTS, tiers: GUST_TIERS },

  // Cheap and fast: the caster's jab. Higher tiers don't hit harder, they
  // arc to more enemies.
  spark: { id: 'spark', name: 'Spark', primitive: 'bolt', cooldown: 0.5,
    cost: { tap: 8, full: 14, over: 22 },
    tiers: {
      tap:  { damage: 2, speed: 340, shape: 'spark', color: '#22d3ee' },
      full: { damage: 2, speed: 340, shape: 'spark', color: '#22d3ee', chain: 2 },
      over: { damage: 2, speed: 340, shape: 'spark', color: '#22d3ee', chain: 4 },
    } },

  // The gust's cold cousin: no damage, but it takes the legs off a pack.
  // The cone stays the same width at every tier and only reaches further —
  // the tier upgrade is the chill, not the sweep.
  rime: { id: 'rime', name: 'Rime', primitive: 'cone', cooldown: 3,
    cost: { tap: 12, full: 18, over: 30 },
    tiers: {
      tap:  { reach: 80,  halfAngle: GUST.halfAngle, slow: { mul: 0.4, dur: 3 } },
      full: { reach: 100, halfAngle: GUST.halfAngle, slow: { mul: 0.4, dur: 4 } },
      over: { reach: 120, halfAngle: GUST.halfAngle, freeze: 2 },
    } },

  // The old fireball, unchanged in flight; the tiers widen the blast the
  // detonation floods out (game.js passes blastTiles to computeBlastTiles).
  fireball: { id: 'fireball', name: 'Fireball', primitive: 'bolt', cooldown: 1.0,
    cost: { tap: 18, full: 26, over: 40 },
    tiers: {
      tap:  { damage: 4, speed: 280, shape: 'bolt', color: '#f97316', explodes: true, blastTiles: 16 },
      full: { damage: 4, speed: 280, shape: 'bolt', color: '#f97316', explodes: true, blastTiles: 24 },
      over: { damage: 4, speed: 280, shape: 'bolt', color: '#f97316', explodes: true, blastTiles: 32 },
    } },

  // Area denial: thorns ahead of the caster that hold whatever walks in.
  bramble: { id: 'bramble', name: 'Bramble', primitive: 'zone', cooldown: 4,
    cost: { tap: 14, full: 20, over: 32 },
    tiers: {
      tap:  { radius: 1, dur: 6,  root: 2, dps: 1 },
      full: { radius: 1, dur: 8,  root: 3, dps: 1 },
      over: { radius: 2, dur: 10, root: 3, dps: 1 },
    } },

  // The escape: a short hop through anything living, stopped only by walls.
  blink: { id: 'blink', name: 'Blink', primitive: 'self', cooldown: 2.5,
    cost: { tap: 12, full: 18, over: 30 },
    tiers: {
      tap:  { tiles: BLINK_TILES },
      full: { tiles: BLINK_TILES, invuln: BLINK_INVULN },
      over: { tiles: BLINK_TILES, invuln: BLINK_INVULN, gustBack: true },
    } },

  // Bespoke: marks, the strike, water conduction and the weather flash all
  // live in systems/lightning.js, injected as modules.lightning. The tiers
  // are empty on purpose — the module owns the mark distances and gets the
  // tier name, not a table this file would have to keep in step with it.
  lightning: { id: 'lightning', name: 'Call Lightning', primitive: 'module', cooldown: 4,
    cost: { tap: 20, full: 30, over: 50 },
    tiers: { tap: {}, full: {}, over: {} } },

  // The battery: a weak bolt that gives back more breath than a tap of it
  // costs, so it pays for whatever else the Mage holds. Held long it runs
  // through two more and a foe it kills closes a wound (game.js lands
  // `siphon` on the hit: the breath, and the wound on a kill).
  siphon: { id: 'siphon', name: 'Siphon', primitive: 'bolt', cooldown: 0.8,
    cost: { tap: 10, full: 16, over: 28 },
    tiers: {
      tap:  { damage: 2, speed: 300, shape: 'spark', color: '#f43f5e', siphon: { stamina: 14 } },
      full: { damage: 3, speed: 300, shape: 'spark', color: '#f43f5e', siphon: { stamina: 14 } },
      over: { damage: 3, speed: 300, shape: 'spark', color: '#f43f5e', siphon: { stamina: 14, heal: 1 }, pierce: 2 },
    } },

  // Trading places: the bolt barely hurts, but caster and target swap where
  // they stand (game.js, on the hit). Held, the target arrives stunned;
  // held long, the caster arrives untouchable for a moment.
  swap: { id: 'swap', name: 'Trading Places', primitive: 'bolt', cooldown: 2,
    cost: { tap: 12, full: 18, over: 28 },
    tiers: {
      tap:  { damage: 1, speed: 380, shape: 'spark', color: '#fbbf24', swap: {} },
      full: { damage: 1, speed: 380, shape: 'spark', color: '#fbbf24', swap: { stun: 0.8 } },
      over: { damage: 1, speed: 380, shape: 'spark', color: '#fbbf24', swap: { stun: 1.2, invuln: 0.5 } },
    } },

  // The gust turned round: everything in the cone is dragged to the caster
  // (a boss barely). For whoever wants them close: an axe's whirl, a maul.
  undertow: { id: 'undertow', name: 'Undertow', primitive: 'cone', cooldown: 2.5,
    cost: { tap: 12, full: 18, over: 30 },
    tiers: {
      tap:  { reach: 120, halfAngle: GUST.halfAngle, pull: 70,  bossPull: 14 },
      full: { reach: 150, halfAngle: GUST.halfAngle, pull: 100, bossPull: 18 },
      over: { reach: 180, halfAngle: GUST.halfAngle, pull: 140, bossPull: 24, stun: 0.8 },
    } },

  // A shell on the caster that takes the next blow whole (systems/shell.js).
  // Held it takes two; held long, breaking throws back whatever stands near.
  ward: { id: 'ward', name: 'Ward', primitive: 'ward', cooldown: 6,
    cost: { tap: 16, full: 24, over: 36 },
    tiers: {
      tap:  { hits: 1 },
      full: { hits: 2 },
      over: { hits: 2, burst: true },
    } },

  // Sleep for everything in the cone (never a boss), until something hurts
  // it (systems/afflict.js). No damage at any tier.
  slumber: { id: 'slumber', name: 'Slumber', primitive: 'cone', cooldown: 5,
    cost: { tap: 14, full: 22, over: 34 },
    tiers: {
      tap:  { reach: 90,  halfAngle: GUST.halfAngle, sleep: 3 },
      full: { reach: 110, halfAngle: GUST.halfAngle, sleep: 4.5 },
      over: { reach: 130, halfAngle: GUST.halfAngle, sleep: 6 },
    } },
}

// Which spell a hand casts: the wand it holds, or the wandless gust when the
// hand is empty (or holds something the table doesn't know — a dagger in the
// offhand casts nothing, and game.js never asks it to).
export function spellFor(player, hand = 'main') {
  const held = hand === 'off' ? offhand(player) : player?.wand
  const wand = hand === 'off' && held?.kind !== 'wand' ? null : held
  const spell = SPELLS[WAND_TYPES[wand?.weaponType]?.spell]
  return spell ?? SPELLS.gust
}

export { affordableTier }

// What a cast at `tier` would cost: the tier actually affordable (degraded
// as stamina.js's affordableTier does), its stamina price and the cooldown
// it starts — or null when even the cheapest tier is unaffordable. No
// effects, no writes: tryCast below applies this and dispatches the
// primitive. predict.js calls this too, so a charge spell's predicted
// release pays exactly what the server would. `override` (PvP's
// SPELL_OVERRIDES row) replaces fields of the spell's row, its cooldown here.
const withOverride = (spellId, override) => {
  const spell = SPELLS[spellId] ?? SPELLS.gust
  return override ? { ...spell, ...override } : spell
}

export function castCost(hero, spellId, tier, override = null) {
  const spell = withOverride(spellId, override)
  const paid = affordableTier(hero.stamina ?? 0, spell.cost, tier)
  if (!paid) return null
  return { spell, tier: paid, stamina: spell.cost[paid], cooldown: spell.cooldown }
}

// --- primitives -------------------------------------------------------

// bolt: one projectile from the caster along their facing, shaped for
// systems/projectiles.js. game.js pushes the specs onto state.projectiles.
function castBolt(state, t, p = state.player) {
  const [dx, dy] = DIRS[p.facing] ?? DIRS.east
  const spec = {
    px: p.px, py: p.py, dx: dx * t.speed, dy: dy * t.speed,
    damage: t.damage, color: t.color, shape: t.shape, friendly: true,
  }
  if (p.id !== undefined) spec.owner = p.id
  if (t.chain) spec.chain = { left: t.chain, range: CHAIN_RANGE }
  if (t.pierce !== undefined) spec.pierce = t.pierce
  if (t.siphon) spec.siphon = { ...t.siphon }
  if (t.swap) spec.swap = { ...t.swap }
  if (t.explodes) {
    spec.explodes = true
    spec.blastTiles = t.blastTiles
    spec.maxDist = FIREBALL_RANGE_TILES * TILE_SIZE
    spec.distTraveled = 0
    spec.lastPx = p.px; spec.lastPy = p.py   // last walkable spot, for wall detonations
  }
  return { projectiles: [spec] }
}

// zone: a patch of thorns a few tiles ahead, trimmed to walkable ground.
function castZone(state, t, p = state.player) {
  const [dx, dy] = DIRS[p.facing] ?? DIRS.east
  const cx = Math.floor(p.px / TILE_SIZE) + dx * BRAMBLE_AHEAD
  const cy = Math.floor(p.py / TILE_SIZE) + dy * BRAMBLE_AHEAD
  const zone = makeBrambleZone(state.map, cx, cy, t.radius, t.dur, t.root, t.dps)
  state.zones = state.zones ?? []
  state.zones.push(zone)
  return { zone }
}

// A hop of up to `tiles` along the facing: tile by tile, stopping at the last
// walkable cell — enemies are passed straight over (that's the point), only
// walls end it. Moves `p` and returns the two ends and how far it got. The
// blink below and the Hare-foot Boots' bound (systems/footwork.js) share it.
export function hopTiles(state, p, tiles, { settle = true } = {}) {
  const [dx, dy] = DIRS[p.facing] ?? DIRS.east
  const from = { px: p.px, py: p.py }
  let tx = Math.floor(p.px / TILE_SIZE)
  let ty = Math.floor(p.py / TILE_SIZE)
  let n = 0
  for (let i = 0; i < tiles; i++) {
    const nx = tx + dx, ny = ty + dy
    const cell = state.map?.[ny]?.[nx]
    if (!cell || !isWalkable(cell.tile, cell)) break
    tx = nx; ty = ny; n++
  }
  // (`settle`: with no room at all the hopper is still set on the middle of
  // his own tile, as the blink always did; the boots' bound passes false and
  // then moves nothing. Nor is he set on the middle of a tile with a finer
  // line, fine.js: it may lie in the wall he is pressed against)
  if (n > 0 || (settle && state.map?.[ty]?.[tx]?.edge === undefined)) {
    p.px = tx * TILE_SIZE + TILE_SIZE / 2
    p.py = ty * TILE_SIZE + TILE_SIZE / 2
    p.x = tx; p.y = ty
  }
  return { from, to: { px: p.px, py: p.py }, tiles: n }
}

// self: the blink. Returns the two ends so game.js can draw the trail.
function castSelf(state, t, p = state.player) {
  const { from } = hopTiles(state, p, t.tiles)
  if (t.invuln) p.invulnTimer = Math.max(p.invulnTimer ?? 0, t.invuln)
  const result = { from, to: { px: p.px, py: p.py } }
  // The parting shot is a real gust from the origin, so game.js casts it
  // (it owns the feedback and SFX for a cone) rather than this primitive.
  if (t.gustBack) result.gustBack = true
  return result
}

// Cast `spellId` at `tier`. Gates in order — the Mage, cooldown, stamina
// (degrading the tier before refusing) — then spends, starts the cooldown
// and dispatches on the primitive. `modules` carries the bespoke spells;
// game.js injects { lightning }. Offhand wand keeps its own cooldown, shares
// the stamina tank.
// `caster` defaults to state.player; PvP passes the hero casting, and its
// SPELL_OVERRIDES row as `override`: fields that replace the row's own (the
// cooldown), handed on whole to a bespoke module (Call Lightning reads its
// delay, damage and stun there). Without one, single-player's numbers.
export function tryCast(state, spellId, tier = 'tap', { modules, hand = 'main', caster = state.player, override = null } = {}) {
  const p = caster
  const spell = withOverride(spellId, override)
  if (classOf(p) !== 'magic') return { ok: false, reason: 'not_learned' }
  const cd = hand === 'off' ? 'offCooldown' : 'magicCooldown'
  if ((p[cd] ?? 0) > 0) return { ok: false, reason: 'cooldown' }
  // An un-wired bespoke spell refuses like an unlearned one — better than
  // charging the tank for a cast that would do nothing.
  const module = spell.primitive === 'module' ? modules?.[spell.id] : null
  if (spell.primitive === 'module' && !module) return { ok: false, reason: 'not_learned' }
  const resolved = castCost(p, spellId, tier, override)
  if (!resolved) return { ok: false, reason: 'stamina' }
  // (the Ring of Echoes: every fourth swing, shot or spell is free)
  const free = echoTurn(p)
  if (!free) spendStamina(p, resolved.stamina)
  p[cd] = resolved.cooldown
  const t = spell.tiers[resolved.tier]
  let result
  switch (spell.primitive) {
    case 'bolt': result = castBolt(state, t, p); break
    case 'cone': result = castCone(state, t, p); break
    case 'zone': result = castZone(state, t, p); break
    case 'self': result = castSelf(state, t, p); break
    case 'ward': raiseShell(p, t.hits, t.burst); result = { shell: true }; break
    default:     result = module(state, resolved.tier, p, spell); break
  }
  return { ok: true, spell, tier: resolved.tier, ...(free && { free: true }), ...result }
}
