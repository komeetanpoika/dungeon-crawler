// Registry + loader for generated monsters (rig-drawn, JSON-defined).
// Generated monsters are normal enemies by default: they run the brain and
// take the normal strike path. Their optional hook modules register into
// CREATURE_HIT/UPDATE/ALPHA keyed by monster name; game.js dispatches those
// explicitly for registry types. A def with behavior.driver 'hook' (the
// leap-episode story creatures) hands its whole per-frame update to that
// module instead — see isStoryCreature below.
import { clampParams, schemaErrors } from '../render/monster-rigs/schema.js'
import { TILE_ART_PX, snapFacing, palette, drawKept } from '../render/monster-rigs/pixel.js'
import { cleanAnims, attackTiming, animOf } from '../render/monster-rigs/anims.js'
import { registerMonsterAI } from '../data/enemy-ai.js'
import { creatureAlpha } from './creatures.js'
import { dyingAlpha } from './dying.js'

const REGISTRY = Object.create(null)
const NAME_RE = /^[a-z0-9_]+$/
const HIT_FLASH = 0.18

// Names a generated monster may NEVER take: built-in entity/enemy kinds.
// registerMonsterAI(name, ...) writes BASE[name] in renderer/data/enemy-ai.js
// — for a built-in name (e.g. 'monster', the universal fallback row BASE.monster
// consulted by getAIConfig) that overwrites core AI tuning. getMonsterDef(name)
// also hijacks the buildEntities/canvas draw dispatch for that kind wherever a
// caller checks it before the built-in switch (renderer/systems/map.js
// buildArena). Sources: enemy-ai.js BASE keys + map.js buildArena's
// ENEMY_KINDS (guard, monster, dragon, crab, wizard, cyclops, npc,
// dragon_boss, dragon_boss_pixel), the other non-enemy entity kinds
// game.js buildEntities switches on (trap, puzzle, weapon, ranged, potion,
// door, exit_door, chest, prop, dungeon_entrance, fountain_wall,
// fountain_basin, talent_trigger, wild_mushroom, floating_pickup, echo, ware).
const RESERVED_NAMES = new Set([
  'guard', 'monster', 'dragon', 'crab', 'wizard', 'cyclops', 'npc',
  'dragon_boss', 'dragon_boss_pixel',
  'trap', 'puzzle', 'weapon', 'ranged', 'potion', 'door', 'exit_door', 'chest',
  'prop', 'dungeon_entrance', 'fountain_wall', 'fountain_basin', 'talent_trigger',
  'wild_mushroom', 'floating_pickup', 'echo', 'creature', 'ware',
  'spikes', 'tomb', 'rockfall', 'crystal', 'bones',
])

const defaultLoadRig = id => import(`../render/monster-rigs/${id}.js`)
const defaultLoadHooks = name => import(`./monsters/${name}.js`)

export async function registerMonsters(defs, opts = {}) {
  const { loadRig = defaultLoadRig, loadHooks = defaultLoadHooks, warn = console.warn } = opts
  let loaded = 0
  for (const raw of defs ?? []) {
    if (!raw || typeof raw.name !== 'string' || !NAME_RE.test(raw.name)) {
      warn(`monsters: bad name "${raw?.name}" — skipped`); continue
    }
    if (RESERVED_NAMES.has(raw.name)) {
      warn(`monsters: name "${raw.name}" is reserved for a built-in type — skipped`); continue
    }
    let rig
    try {
      rig = await loadRig(raw.rig)
      if (typeof rig.drawMonster !== 'function' || !Array.isArray(rig.PARAM_SCHEMA)) throw new Error('not a rig')
    } catch {
      warn(`monsters: ${raw.name}: rig "${raw.rig}" missing or invalid — skipped`); continue
    }
    const params = clampParams(rig.PARAM_SCHEMA, raw.params ?? {}, m => warn(`monsters: ${raw.name}: ${m}`))
    params.anims = cleanAnims(raw.anims, m => warn(`monsters: ${raw.name}: anims ${m}`))
    const stats = { hp: 10, dmg: 1, speed: 70, half: 8, ...(raw.stats ?? {}) }
    // A rig that knows its drawn extent owns the hitbox: collision and nav
    // clearance track the visuals, and the def's stats.half is a fallback
    // for rigs without hitHalf.
    if (typeof rig.hitHalf === 'function') stats.half = rig.hitHalf(params)
    // `own` keeps the params/tuning the def file itself holds, before
    // clamping fills in defaults: the bench writes back only those keys and
    // the ones it changed (sparseValues), so later default changes still apply.
    const def = REGISTRY[raw.name] = { name: raw.name, rigId: raw.rig, rig, params, stats,
                          behavior: raw.behavior ?? {}, spawn: raw.spawn ?? null,
                          own: { params: { ...(raw.params ?? {}) }, tuning: { ...(raw.tuning ?? {}) } },
                          tuningSchema: null, tuning: {}, hookModule: null, warnings: [] }
    // This monster's own load warnings stay on the def, so the monster
    // bench can show a broken hook instead of quietly running without it.
    const note = m => { def.warnings.push(m); warn(m) }
    registerMonsterAI(raw.name, { speed: stats.speed, half: stats.half, ...(raw.behavior ?? {}) })
    if (raw.hooks) {
      try { def.hookModule = (await loadHooks(raw.name)) ?? null }
      catch (err) { note(`monsters: ${raw.name}: hooks failed (${err.message}) — default behavior`) }
    }
    // A hook's TUNING_SCHEMA works like a rig's PARAM_SCHEMA: the def's
    // `tuning` values are clamped against it, and the hook reads the result
    // through tuningOf every frame — the monster bench edits it in place.
    const schema = def.hookModule?.TUNING_SCHEMA
    if (Array.isArray(schema)) {
      const errs = schemaErrors(schema)
      if (errs.length) note(`monsters: ${raw.name}: bad TUNING_SCHEMA (${errs.join('; ')}) — ignored`)
      else {
        def.tuningSchema = schema
        def.tuning = clampParams(schema, raw.tuning ?? {}, m => note(`monsters: ${raw.name}: tuning ${m}`))
      }
    }
    loaded++
  }
  return loaded
}

export function clearMonsters() { for (const k of Object.keys(REGISTRY)) delete REGISTRY[k] }
export function getMonsterDef(name) { return REGISTRY[name] ?? null }

// The live tuning object of a monster type (never a copy), so an edit made
// while the game runs reaches the hook on its next frame.
const NO_TUNING = Object.freeze({})
export function tuningOf(type) { return REGISTRY[type]?.tuning ?? NO_TUNING }

// Change a loaded monster's stats and behaviour (the monster bench's
// respawn). Speed and behaviour reach the brain only through its AI row,
// so the row is registered again; hp and dmg take effect on the next
// makeMonsterFromDef.
export function retuneMonster(name, { stats = {}, behavior = {} } = {}) {
  const d = REGISTRY[name]
  if (!d) return false
  Object.assign(d.stats, stats)
  if (typeof d.rig.hitHalf === 'function') d.stats.half = d.rig.hitHalf(d.params)
  d.behavior = { ...d.behavior, ...behavior }
  registerMonsterAI(name, { speed: d.stats.speed, half: d.stats.half, ...d.behavior })
  return true
}

// A registry monster whose hook module owns its movement (behavior.driver
// 'hook'): the enemy loop skips brain/act for it, gust/slam ignore it, and
// it is updated even when it is not an enemy (the passive Näkki) — unless
// the entity itself hands control back with `brainDriven`, which is how the
// Elk of Hiisi's final stand becomes an ordinary fight: the brain moves it,
// the enemy-attack pass reaches it, and spells stop sparing it.
export function isStoryCreature(e) {
  return !e.brainDriven && getMonsterDef(e.type)?.behavior?.driver === 'hook'
}
// Whom a spell's cone, a lightning strike's 3x3 and a wall slam pass over: a
// story creature, unless it says it can be reached just now (`spellOpen`: the
// sand worm while it is up, the antlion with its head out, a scorpion always).
// Stuns still pass over every story creature. A member of a tribe at peace
// (`peaceful`, systems/tribes.js) is passed over whatever drives it: no gust
// shoves a seal about its own camp.
export function spellSpares(e) { return !!e.peaceful || !!e.safe || (isStoryCreature(e) && !e.spellOpen) }
export function monsterNames() { return Object.keys(REGISTRY) }

export function monstersForDepth(depth) {
  return Object.values(REGISTRY)
    .filter(d => Array.isArray(d.spawn?.depths) && depth >= d.spawn.depths[0] && depth <= d.spawn.depths[1])
    .map(d => ({ name: d.name, weight: d.spawn.weight ?? 1 }))
}

// Open-map outskirts roster for a depth: monsters whose spawn.openMaps
// range covers it, with their per-map counts. The three leap story maps
// (depths 8-10, see systems/leap.js) never take random outskirts monsters —
// the episodes own their creature casts.
export function monstersForOpenMap(depth) {
  if (depth >= 8 && depth <= 10) return []
  return Object.values(REGISTRY)
    .filter(d => Array.isArray(d.spawn?.openMaps?.depths) &&
                 depth >= d.spawn.openMaps.depths[0] && depth <= d.spawn.openMaps.depths[1])
    .map(d => ({ name: d.name, count: d.spawn.openMaps.count ?? 1 }))
}

// A melee-capable registry monster names its weapon on the def as
// behavior.weapon (an enemy-attack.js WEAPONS id — 'maul' for the hook
// beasts); makeMonsterFromDef stamps it as the entity's weaponId, the same
// rule npc.js applies to a species' `weapon`, so no hook module has to
// remember to arm what it drives. A def without one cannot melee at all
// (enemy-attack.js's getEnemyWeapon falls back to ENEMY_MELEE[type], which
// has no registry rows). Since 2026-12-08 every brain-driven foe names one;
// the unarmed ones left are the hook-driven, the peaceful and the puzzles.
// A spawn's isBoss (a lair's boss letter, map.js placeTemplate) comes along
// too: the boss gate and the key drop in game.js read it off the entity —
// Monsteri guards the depth-4 lair this way.
export function makeMonsterFromDef(name, x, y, { isBoss = false } = {}) {
  const d = REGISTRY[name]
  if (!d) return null
  // behavior.weaponOverrides ({ damage, reach }) rides along with a weapon:
  // getEnemyWeapon merges it over WEAPONS[id], so the def owns its swing numbers.
  const ov = {}
  if (d.behavior?.weapon) {
    for (const k of ['damage', 'reach']) {
      const v = d.behavior.weaponOverrides?.[k]
      if (Number.isFinite(v)) ov[k] = v
    }
    // The attack sequence owns the timing: windup up to the hit card, the
    // rest as follow-through. Only an armed monster can attack at all.
    const timing = attackTiming(d.params.anims?.attack)
    if (timing) { ov.windup = timing.windup; ov.duration = timing.followThrough }
  }
  return { type: name, x, y, hp: d.stats.hp, maxHp: d.stats.hp, damage: d.stats.dmg, inCombat: false,
    ...(d.behavior?.weapon ? { weaponId: d.behavior.weapon } : {}),
    ...(Object.keys(ov).length ? { weaponOverrides: ov } : {}),
    ...(isBoss ? { isBoss: true } : {}) }
}

// Per-frame pose bookkeeping, stored on the entity. Called from the enemy
// update loop after brain+act so px/py deltas reflect this frame's movement.
export function updateMonsterPose(e, delta) {
  const p = e.pose ?? (e.pose = {
    t: 0, state: 'idle', stateT: 0, facing: 0, speed01: 0,
    seed: (((e.x ?? 0) * 31 + (e.y ?? 0) * 17) & 1023),
    prevPx: e.px, prevPy: e.py, hpSeen: e.hp, hitT: 0,
    anim: null, animT: 0, blend: null,
  })
  p.t += delta
  const dx = e.px - p.prevPx, dy = e.py - p.prevPy
  p.prevPx = e.px; p.prevPy = e.py
  const speed = delta > 0 ? Math.hypot(dx, dy) / delta : 0
  const max = REGISTRY[e.type]?.stats.speed || 70
  p.speed01 = Math.max(0, Math.min(1, speed / max))
  if (speed > max * 0.05) p.facing = Math.atan2(dy, dx)
  if (e.hp < p.hpSeen) p.hitT = HIT_FLASH
  p.hpSeen = e.hp
  if (p.hitT > 0) p.hitT -= delta
  const next = e.hp <= 0 ? 'death'
    : p.hitT > 0 ? 'hit'
    : e.attack ? 'attack'
    : p.speed01 > 0.05 ? 'walk' : 'idle'
  if (next !== p.state) { p.state = next; p.stateT = 0 } else p.stateT += delta
  // Which animation plays, and the clocks the cut-out engine reads: a switch
  // starts a blend from where the old one was left and restarts animT.
  const anim = animOf({ state: next, speed01: p.speed01, attack: e.attack })
  if (e.attack) p.lastAttack = attackClock(e)
  if (p.anim !== null && anim !== p.anim) {
    p.blend = { from: p.anim, at: p.anim === 'attack' ? p.lastAttack : p.animT, t: 0 }
    p.animT = 0
  } else {
    p.animT += delta
    if (p.blend) p.blend.t += delta
  }
  p.anim = anim
}

// The attack's clock as the rig reads it: which half, and seconds into it.
function attackClock(e) {
  return e.attack ? { phase: e.attack.phase === 'windup' ? 'windup' : 'swing',
                      t: Math.max(0, (e.attack.duration ?? 0) - (e.attack.timer ?? 0)) } : null
}

// The pose the rig draws. game.js runs updateMonsterPose before the attack
// starts and steps, so on the frame an attack starts or ends the bookkeeping
// (state, anim, blend) is a frame behind e.attack, which is read live here.
// Those two frames are reported as the next update will record them: an
// attack that has just ended is at its end (no built-in reach, lunge or
// swell for a frame), and an animation that has just switched starts its
// blend from where the old one was left (no jump to the new pose for a
// frame). Pure: nothing on the entity changes. A monster without a sequence
// draws as before: the engine ignores the blend without one, and its
// built-in motion goes by the state, never the attack clock.
export function entityPose(e) {
  const p = e.pose ?? { t: 0, state: 'idle', stateT: 0, facing: 0, speed01: 0, seed: 0 }
  const live = attackClock(e)
  // the finished attack: the follow-through's end (curve 0, the start pose)
  const attack = !live && p.state === 'attack' ? { phase: 'swing', t: Infinity } : live
  const blend = p.anim != null && animOf({ state: p.state, speed01: p.speed01, attack: live }) !== p.anim
    ? { from: p.anim, at: p.anim === 'attack' ? p.lastAttack : p.animT, t: 0 }
    : p.blend ?? null
  // (e.channels: a hook's own named channels for its rig, as the tribes'
  // have: slab, drum, sing, carry, winded...; spread first, so none of them
  // can stand in for a channel named below)
  return { ...(e.channels ?? null),
           t: p.t, state: p.state, stateT: p.stateT, facing: p.facing, speed01: p.speed01, seed: p.seed,
           headAim: p.headAim, eyeGlow: p.eyeGlow ?? 0,
           attack, animT: p.animT ?? 0, blend,
           // hook-written channels live on the entity (a hook may run before
           // the first pose update): how far it has sunk, burned, flickers
           sink: e.sink ?? 0, burn: e.burn ?? 0, flicker: e.flicker ?? 0,
           // the sand worm's furrow, as offsets from where it is now
           trail: e.trail?.length ? e.trail.map(t => ({ x: t.px - e.px, y: t.py - e.py, a: t.a })) : null }
}

// Where a registry monster's drawing tops out, in px from its centre at tile
// size S — null unless its rig says (`drawnTop(params, S)`, monsteri's 3-tile
// drawing), in which case the health bar goes above that head.
export function drawnTop(e, S) {
  const d = REGISTRY[e.type], head = posedHead(e, S)
  if (head) return head.y - S * 0.4
  return typeof d?.rig.drawnTop === 'function' ? d.rig.drawnTop(d.params, S) : null
}

// Where the head is of a figure that is held in a pose (`channels.still`: the ogre asleep by his fire), in px from its
// centre; null for all the others.
export function posedHead(e, S) {
  const d = e.channels?.still && REGISTRY[e.type]
  return d ? d.rig.anchor(d.params, entityPose(e), S, 'head') : null
}

// How opaque a registry monster is drawn: creatureAlpha honors any registered
// CREATURE_ALPHA hook (defaults to 1 for unhooked types), times its fade as
// it dies.
const drawnAlpha = (e, state) => creatureAlpha(e, state) * dyingAlpha(e)

// Whether the canvas draws this entity at all: a registry monster at alpha 0
// (the Näkki or a lurker under water, a wraith faded out) is not; anything
// else is drawn by its own code as ever. The light pass asks too
// (systems/light.js bodiesOf), so what is not drawn throws no shadow.
export function isDrawn(e, state) {
  return !REGISTRY[e.type] || drawnAlpha(e, state) > 0
}

// Draw dispatch for the canvas entity loop: translate to the entity's screen
// centre and hand off to the rig.
export function drawGeneratedMonster(ctx, e, cx, cy, S, state) {
  const d = REGISTRY[e.type]
  if (!d || !isDrawn(e, state)) return
  const alpha = drawnAlpha(e, state)
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(cx, cy)
  // (those of the Kalevanlinna map, wherever their rig has kept pictures; in the Wilds they are drawn as they always were)
  const pose = entityPose(e)
  if (!e.lifeKey || alpha < 1 || !drawKept(ctx, e.type, d.rig, d.params, pose, S)) d.rig.drawMonster(ctx, d.params, pose, S)
  drawLasers(ctx, e, d, S)
  drawTentacles(ctx, e, d, S)
  ctx.restore()
}

// A hook module's effects that belong over the hero — Monsteri's frost
// breath and the arms round a held hero — go in its `drawFx(ctx, e, S)`.
// canvas.js calls this right after drawing the hero; ctx is translated to
// each visible monster's screen centre, as for the rig.
export function drawMonsterFx(ctx, entities, map, camX, camY, S) {
  for (const e of entities) {
    const drawFx = REGISTRY[e.type]?.hookModule?.drawFx
    if (typeof drawFx !== 'function' || !map[e.y]?.[e.x]?.visible) continue
    ctx.save()
    ctx.translate(Math.round(e.px - camX), Math.round(e.py - camY))
    drawFx(ctx, e, S)
    ctx.restore()
  }
}

// The Kivihiisi's tentacles (systems/monsters/kivihiisi.js writes `e.lash`):
// four short stubs writhe around a rooted body (bunching up as the eyes
// charge), and the lashing tentacle runs out along the locked aim to the
// hook's tip — a chunky segmented line in the hide colour over a dark
// outline, a slow sine wobble that dies out toward the pale gripping tip so
// the tip lands where the hook tests. Screen space, like the lasers; a few
// dozen small rects. ctx is already at the entity centre.
const STUBS = 4
// The look, in one place so a lab page can try variants: colour (null = the
// def's hide colour), widths in art px, wobble amplitude/wavelength/speed,
// a bulge that swells the segments along the length (flesh, not chain), and
// pale suckers on the underside.
// `variation` is how far the per-segment shade strays from the base toward
// the outline or the highlight — a fixed pattern along the length, not a
// per-frame roll, so the mottling rides the tentacle instead of flickering.
export const TENTACLE_STYLE = {
  color: '#4a3140', baseW: 6, tipW: 2, amp: 6, wave: 10, speed: 9, tipWobble: 0.35, bulge: 0.35, suckers: true, variation: 0.35,
}
const mix = (a, b, f) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16)
  const ch = sh => Math.round(((pa >> sh) & 255) * (1 - f) + ((pb >> sh) & 255) * f)
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')
}
function fleshShades(pal, variation) {
  return [mix(pal.base, pal.outline, variation), pal.base, mix(pal.base, pal.light, variation * 0.6), mix(pal.base, pal.outline, variation * 0.5)]
}
function tentacle(ctx, pal, k, x0, y0, ang, len, t, phase, taper = 1) {
  const st = TENTACLE_STYLE
  const step = 3 * k
  const dx = Math.cos(ang), dy = Math.sin(ang)
  const nx = -dy, ny = dx
  const shades = st.variation > 0 ? fleshShades(pal, st.variation) : [pal.base]
  const suckers = []
  let i = 0
  for (let s = step; s <= len; s += step, i++) {
    const f = s / len
    const wob = Math.sin(s / (st.wave * k) - t * st.speed + phase) * st.amp * k * (1 - f * (1 - st.tipWobble)) * taper
    const swell = 1 + st.bulge * Math.max(0, Math.sin(s / (5 * k) + t * 4 + phase))
    const w = Math.max(2, Math.round((st.baseW - (st.baseW - st.tipW) * f) * k * swell))
    const x = x0 + dx * s + nx * wob, y = y0 + dy * s + ny * wob
    ctx.fillStyle = pal.outline
    ctx.fillRect(Math.round(x - w / 2 - k), Math.round(y - w / 2 - k), w + 2 * k, w + 2 * k)
    ctx.fillStyle = shades[((i * 7 + Math.round(phase * 3)) * 2654435761 >>> 0) % shades.length]
    ctx.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w)
    if (st.suckers && Math.round(s / step) % 3 === 0 && w >= 3 * k) suckers.push([x + nx * (w / 2 - k), y + ny * (w / 2 - k)])
  }
  ctx.fillStyle = pal.light
  for (const [x, y] of suckers) ctx.fillRect(Math.round(x - k / 2), Math.round(y - k / 2), Math.max(1, Math.round(k)), Math.max(1, Math.round(k)))
  const tw = Math.max(2, Math.round(3 * k))
  ctx.fillRect(Math.round(x0 + dx * len - tw / 2), Math.round(y0 + dy * len - tw / 2), tw, tw)
}
function drawTentacles(ctx, e, d, S) {
  const l = e.lash
  if (!l || !(e.stones > 0)) return
  const k = S / TILE_ART_PX
  const pose = entityPose(e)
  const pal = palette(TENTACLE_STYLE.color ?? d.params.hideColor ?? '#6e6a63')
  const t = pose.t
  const charge = l.state === 'windup' ? (pose.eyeGlow ?? 0) : 0
  const r0 = 5 * k
  for (let i = 0; i < STUBS; i++) {
    const ang = (i + 0.5) * (Math.PI * 2 / STUBS) + Math.sin(t * 1.7 + i) * 0.4
    const len = (9 + 3 * Math.sin(t * 2.3 + i * 2)) * k * (1 - 0.5 * charge)
    tentacle(ctx, pal, k, Math.cos(ang) * r0, Math.sin(ang) * r0, ang, len, t, i * 1.9)
  }
  if ((l.state === 'extend' || l.state === 'retract') && l.len > 0)
    tentacle(ctx, pal, k, 0, 0, l.aim, l.len * (S / 32), t, 0, 0.6)
}

// Beams live outside the rig's pixel stage (they run far past it), so they
// render here in screen space: chunky segmented rects from the rig's eye
// anchors, flickering white / eye colour. ctx is already at the entity
// centre. Beam angles are world angles set by the hook (e.laser.beams).
// Where a rig monster's eyes are drawn: px offsets from the entity centre
// at tile size S, following the body facing and the head aim exactly as the
// rig draws them. Empty for a rig without eyeAnchors. Shared by the laser
// renderer below and by hooks that fire from the eyes (podeboo.js), so the
// beam is tested along the line it is drawn on.
export function eyeOffsets(e, d, S = 32) {
  const anchors = typeof d.rig.eyeAnchors === 'function' ? d.rig.eyeAnchors(d.params) : null
  if (!anchors) return []
  const k = S / TILE_ART_PX
  const pose = entityPose(e)
  const body = snapFacing(pose.facing + Math.PI / 2)
  const head = snapFacing(pose.headAim ?? 0)
  return anchors.eyes.map(eye => {
    const rx = eye.x * Math.cos(head) - eye.y * Math.sin(head) + anchors.pivot.x
    const ry = eye.x * Math.sin(head) + eye.y * Math.cos(head) + anchors.pivot.y
    return { x: (rx * Math.cos(body) - ry * Math.sin(body)) * k,
             y: (rx * Math.sin(body) + ry * Math.cos(body)) * k }
  })
}

function drawLasers(ctx, e, d, S) {
  const l = e.laser
  if (!l || l.state !== 'fire' || !l.beams?.length) return
  const k = S / TILE_ART_PX
  const pose = entityPose(e)
  const pal = palette(d.params.eyeColor ?? '#ff4040')
  const hot = Math.floor(pose.t * 20) % 2 === 0
  const offs = eyeOffsets(e, d, S)
  const origins = offs.length ? offs : [{ x: 0, y: 0 }]
  const len = 320 * (S / 32)
  const step = 4 * k
  const w = Math.max(2, Math.round(2 * k))
  for (const b of l.beams) {
    const dx = Math.cos(b.ang), dy = Math.sin(b.ang)
    for (const o of origins) {
      for (let s = step; s < len; s += step) {
        ctx.fillStyle = hot === (Math.floor(s / step) % 2 === 0) ? '#ffffff' : pal.light
        ctx.fillRect(Math.round(o.x + dx * s - w / 2), Math.round(o.y + dy * s - w / 2), w, w)
      }
    }
  }
}
