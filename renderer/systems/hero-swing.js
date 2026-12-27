// The hero's melee swing: one blow of whichever hand's blade swings, from the
// stamina it costs to what it leaves behind (the flute's tune, the struck, a
// ring's fire or frost, the Maunonmiekka's shockwave, the hammer's lightning,
// a felled tree or a mined rock, Verenjuoja's wound). Lifted out of game.js's
// update(), so the same code can swing for any hero. heroFight
// (systems/hero-step.js) decides when a swing lands (a light blade at the
// press, a charge weapon at its release) and hands over `mods` (what
// systems/melee.js resolveCharge returns) and `offBlade` (the off hand's
// blade when two small blades alternate, else null). DOM-free: what only
// game.js has comes in on `hooks` (game.js's `heroHooks`):
//   wildsWorld        () => the live Wilds world, or null (read at each call: game.js reassigns it)
//   sampoHooks        the Sampo story's seams (wilds/city/sampo-run.js), for the anvil in the giant's belly
//   npcStruck         a blow landed on an npc: its cry, its drop, the village's wrath, the city's law
//   deathCue          the cue a death sounds: an animal's own, or the human one
//   cullEntities      the frame's cull of the dead, with their drops and the hero's kills
//   npcSnapshot       the npcs and their hp before a splash...
//   npcsStruckSince   ...and the reaction of each one the splash hit
//   hurtEntity        the hit path of shots, zones and lightning (the hammer's chain)
//   persistIfSurface  save the run, on a map that keeps one
//   throttledThink    a thought on its key's cooldown
import { getAttack, getSwingArc, inSwing, tierMods, OFFHAND_COOLDOWN_MUL, swingHand, nextHandAfter } from './melee.js'
import { playTune } from './tune.js'
import { meleeCost, canAfford, spendStamina } from './stamina.js'
import { echoTurn, dealtBonus, onDealt } from './worn.js'
import { sfx } from './sfx.js'
import { addFloat, think } from './feedback.js'
import { noteCitySwing } from '../wilds/city/runtime.js'
import { noteSampoSwing } from '../wilds/city/sampo-end.js'
import { FACING_ANGLE } from './entities.js'
import { nearestPoint } from './hitbox.js'
import { isHittable, isSpellTarget } from './factions.js'
import { swingBonus, afterSwing, thirstWhiff, QUAKE } from './arms.js'
import { strikeDragon, landOnDragon } from './dragonboss.js'
import { noteBlow } from './tribes.js'
import { hurtCreature, CREATURE_HIT } from './creatures.js'
import { getMonsterDef } from './monsters.js'
import { shatterBonus } from './status.js'
import { startKnockback } from './knockback.js'
import { applyShockwave, SHOCK_RADIUS } from './shockwave.js'
import { HAMMER, applyShock, chainNodes, applyChain, thunderclap, lightningMods, applyRain } from './hammer.js'
import { damagePlayer } from './player-damage.js'
import { findHarvestHit, harvest, resolveTool, STONES_PER_ROCK } from './lumber.js'
import { addAmmo } from './inventory.js'
import { TILE_SIZE } from './movement.js'
import { keyOf, isDriven } from './party.js'
import { helperSpares, openFoe } from './party-aim.js'

// what he thinks of a tree that no axe fells (systems/lumber.js harvest)
const KEEPS_LINE = 'It does not even mark them. These trees stand.'

export function heroSwing(state, hero, mods, offBlade, hooks) {
  const hand = swingHand(hero, offBlade)
  const wpn = hand === 'off' ? offBlade : hero.weapon
  const wt = wpn.weaponType
  // In a party, a helper (a member the player does not drive) passes its
  // blade, its splash and its lightning through anyone who is not the party's
  // foe (systems/party-aim.js helperSpares), and the flute's tune, the city's
  // notice, the anvil's blows, felling and mining are the driven member's
  // alone. A hero in no party is always the driven one.
  const driven = isDriven(state, hero)
  const spares = e => helperSpares(state, hero, e)
  // The piper's flute strikes nothing and tires nobody: a swing plays its
  // tune (systems/tune.js), and the flute stays in the hand while it sounds.
  // In a helper's hand the swing does nothing at all.
  if (wpn.tune) {
    if (!driven) return
    playTune(state)
    hero.meleeCooldown = 0.6
    hero.swingHand = hand
    hero.nextHand = nextHandAfter(hand, offBlade)
    return
  }
  const cost = meleeCost(wt, mods.tier)
  if (echoTurn(hero)) {
    // the Ring of Echoes: every fourth swing costs nothing (systems/worn.js)
  } else if (!canAfford(hero, cost)) {
    mods = tierMods('tap', wt)                 // starved: weak swing
    hero.staminaRefusedT = 0.4
    spendStamina(hero, hero.stamina)            // starved swing drains all remaining stamina
  } else {
    spendStamina(hero, cost)
  }
  const atk = getAttack(wt)
  hero.meleeCooldown = atk.cooldown * mods.cooldownMul * (hand === 'off' ? OFFHAND_COOLDOWN_MUL : 1)
  hero.swingHand = hand
  hero.nextHand = nextHandAfter(hand, offBlade)
  hero.attackTimer = atk.duration
  hero.attackDuration = atk.duration
  hero.attackStyle = atk.style
  hero.attackFacing = hero.facing
  sfx(state, 'melee-swing', { px: hero.px, py: hero.py })
  if (driven) noteCitySwing(state, hooks.wildsWorld())
  if (driven && hooks.wildsWorld() && state.wilds) noteSampoSwing(state, hooks.wildsWorld(), hooks.sampoHooks)   // a blow on the anvil in the giant's belly
  hero.attackReachMul = mods.reachMul
  const fa = FACING_ANGLE[hero.facing] ?? 0
  const arc = getSwingArc(atk.style)
  const hitAt = (dx, dy) => inSwing(arc.reach * mods.reachMul, arc.halfAngle, fa, dx, dy)
  // The swing bites a body by its nearest edge (systems/hitbox.js), so a
  // big beast is hit where the blade meets it, not at a centre point. A
  // body the player is standing inside is hit whichever way they face —
  // inSwing treats a target on top of the swinger as caught.
  const bodyHit = e => { const n = nearestPoint(e, hero.px, hero.py); return hitAt(n.x - hero.px, n.y - hero.py) }
  // The blow: the blade's own, what the blade adds on this swing (a
  // Rapier's run of hits, a Scythe's count of the caught: systems/arms.js)
  // and, for each thing struck, what the wearer's pieces add (systems/worn.js).
  const caught = wpn.reap ? state.entities.filter(e => isHittable(e) && !spares(e) && bodyHit(e)).length : 0
  const extra = swingBonus(hero, wpn, caught)
  const base = Math.max(1, Math.round((wpn.damage ?? 1) * mods.dmgMul)) + extra
  const blow = e => base + dealtBonus(hero, e, base)
  const landed = []   // everything this swing took hp from, as it stands after the blow
  let met = false     // the swing met a body at all, whether or not it took hp (a shield, a hide that absorbs)
  // the striker's key, in a party (systems/party.js keyOf): a foe the blade
  // lands on names them last, for its kill (game.js noteHeroKill) and for the
  // shock or venom the blow leaves on it (game.js's enemy loop)
  const by = keyOf(state, hero)
  const mark0 = by !== undefined ? { struckBy: by } : null
  // only the driven member's blow opens a fight (a helper's never lands on an
  // unopened foe); the copy that replaces a struck monster carries the flag
  const mark = isDriven(state, hero) ? { ...mark0, opened: true } : mark0
  const miekka = wt === 'maunonmiekka'
  const hammer = !!wpn.lightning                     // Ukonvasara (systems/hammer.js)
  // An overcharged hammer lands no blow of its own: the wedge only decides
  // where the chain starts, and every point of damage is lightning.
  const zap = hammer && mods.tier === 'over'
  const collect = miekka || hammer
  const struck = []   // enemies hit this swing (for the Maunonmiekka's shockwave)
  // a blow's flash on what it lands on (state.hitEffects, aged over HIT_LIFE)
  const slash = e => state.hitEffects?.push({ x: e.x, y: e.y })
  state.entities = state.entities
    .map(e => {
      // (a helper's blade passes through the spared as through air: no blow, no quarrel, no flash)
      if (!isHittable(e) || spares(e)) return e
      if (zap) {
        if (bodyHit(e)) struck.push(e)
        return e
      }
      if (e.type === 'dragon_boss') {
        // The blow is judged by the part it lands on and by how the dragon
        // holds itself (systems/dragonboss.js): scales turn a blade, the head
        // takes it, a dragon spent or stunned is soft. The weapon's own
        // damage is not counted (a hit is worth what the part gives, times
        // the charge); what the wearer's gear adds rides on a hit, never on
        // a glance.
        const swingHit = (cx, cy) => hitAt(cx - hero.px, cy - hero.py)
        const judged = strikeDragon(hero, e, swingHit, by)
        if (!judged) return e
        met = true
        const bossDmg = Math.max(1, Math.round(judged.mult * mods.dmgMul)) + extra + dealtBonus(hero, e, 0)
        const bossHit = landOnDragon(state, e, judged, { dmg: bossDmg, mark })
        if (bossHit === e) return e
        landed.push(bossHit)
        if (collect) struck.push(bossHit)
        return bossHit
      }
      if (!bodyHit(e)) return e
      met = true
      if (e.type === 'wizard' && e.shieldTimer > 0) return e
      // a blade on one of a tribe at peace is that tribe's quarrel (systems/tribes.js)
      noteBlow(state, e)
      if (CREATURE_HIT[e.type] && getMonsterDef(e.type)) {
        // (knockback: for a creature that takes a blade's shove like any monster, the roused scorpion;
        // via: a blade, as against a shot or a spell: see hurtEntity)
        const dmg = blow(e)
        if (isDriven(state, hero)) openFoe(e)   // opened whether or not the hide absorbs it
        const r = hurtCreature(state, e, dmg, { source: 'player', via: 'melee', knockback: atk.knockback * mods.kbMul })
        slash(e)
        if (r.cue) sfx(state, r.cue, { px: e.px, py: e.py })
        if (r.think) think(state, r.think)
        if (!r.absorbed) { addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${dmg}`, kind: 'dealt' }); e.notHero = false; Object.assign(e, mark); landed.push(e) }
        // Only the hammer collects registry creatures: the Maunonmiekka's
        // shockwave never bursts from these (hirvi, boarhound, kivihiisi,
        // etc.) — miekka and hammer never coexist on one weapon, so this
        // doesn't change anything for the miekka.
        if (hammer) struck.push(e)
        return e
      }
      // Shatter: a rimed-over enemy takes +2 and thaws on the blow. Read
      // before the copy is taken, so the cleared `frozen` rides along.
      const total = blow(e) + shatterBonus(e)
      const hitEnemy = { ...e, hp: e.hp - total, inCombat: true, notHero: false, ...mark }
      landed.push(hitEnemy)
      slash(e)
      hooks.npcStruck(hitEnemy)
      addFloat(state.feedback, { px: e.px, py: e.py - 10, text: `-${total}`, kind: 'dealt' })
      sfx(state, hitEnemy.hp <= 0 ? hooks.deathCue(hitEnemy) : 'melee-hit', { px: e.px, py: e.py })
      startKnockback(hitEnemy, hitEnemy.px - hero.px, hitEnemy.py - hero.py, atk.knockback * mods.kbMul)
      if (collect) struck.push(hitEnemy)
      return hitEnemy
    })
  // what the blow leaves behind: a ring's fire or frost on each thing
  // struck, then the blade's own doing (systems/arms.js afterSwing)
  for (const e of landed) onDealt(hero, e, 'melee')
  const arms = afterSwing(state, hero, wpn, landed, mods.tier)
  if (arms.healed) addFloat(state.feedback, { px: hero.px, py: hero.py - 10, text: `+${arms.healed}`, kind: 'heal' })
  if (arms.quaked) {
    state.shockwaves.push({ px: hero.px, py: hero.py, t: 0, dur: 0.35, maxRadius: QUAKE.radius, color: '#d6d3d1' })
    state.shake = Math.max(state.shake ?? 0, 8)
    sfx(state, 'wall-slam', { px: hero.px, py: hero.py })
  }
  hooks.cullEntities()
  // Maunonmiekka magic: a crimson shockwave bursts from every struck enemy,
  // splashing damage + knockback onto its neighbours.
  if (miekka && struck.length) {
    const exclude = new Set(struck)
    for (const s of struck) {
      const snap = hooks.npcSnapshot()
      const res = applyShockwave(state.entities, s.px, s.py, exclude, spares, isDriven(state, hero))
      state.entities = res.entities
      hooks.npcsStruckSince(snap)
      state.shockwaves.push({ px: s.px, py: s.py, t: 0, dur: 0.35, maxRadius: SHOCK_RADIUS })
      sfx(state, 'shockwave', { px: s.px, py: s.py })
    }
    hooks.cullEntities()   // a champion the splash finished is credited and dropped here
  }
  // Ukonvasara: a full swing shocks what it struck (three strokes over
  // three seconds); an overcharge is the thunderclap and the chain. The
  // hero is the chain's last node when the enemies run out, so a lone foe
  // costs 3 hp; a whiff with nothing in reach costs no hp at all — just a
  // rain cloud over the hero that slows the walk for a few seconds.
  if (hammer && mods.tier === 'full') {
    for (const s of struck) if (isSpellTarget(s)) applyShock(s)
  }
  if (zap) {
    // a helper's clap and chain pass over the spared, as its blade does
    const reach = driven ? state.entities : state.entities.filter(e => !spares(e))
    thunderclap(hero, reach)
    state.shockwaves.push({ px: hero.px, py: hero.py, t: 0, dur: 0.35, maxRadius: HAMMER.clap.radius, color: '#e9d5ff' })
    sfx(state, 'thunder', { px: hero.px, py: hero.py })
    const nodes = chainNodes(hero, struck, reach, lightningMods(hero))
    if (nodes.length) {
      const snap = hooks.npcSnapshot()
      applyChain(state, nodes, {
        hurt: hooks.hurtEntity,
        damagePlayer: d => damagePlayer(state, d, 'lightning'),
      })
      hooks.npcsStruckSince(snap)
      sfx(state, 'crackle', { px: hero.px, py: hero.py })
      hooks.cullEntities()
    } else {
      applyRain(hero)
    }
  }
  // Harvesting: a hatchet/axe swing lands on the nearest tree in the
  // wedge, a pick's mine also lands on the nearest rock. Damage is silent
  // bar-less chopHp on the cell; the fall/clear is what you hear and see,
  // and the lumber (trees only) arcs onto the stump for a walk-onto
  // pickup.
  // The belt lends its chop/mine to whichever blade swings (spec §5). Only
  // the driven member fells and mines: a helper's swing, with the belt's
  // axe or with one in its own hand, leaves every tree and rock as it was.
  const tool = driven ? resolveTool(wpn, hero.belt) : {}
  if (tool.chop || tool.mine) {
    const spot = findHarvestHit(state.map, hero, hitAt, arc.reach * mods.reachMul, wpn)
    if (spot) {
      met = true
      const res = harvest(state.map, spot.x, spot.y, tool)
      // no hit flash here: chopping and mining show by the fall, as they always have
      const spx = spot.x * TILE_SIZE + TILE_SIZE / 2, spy = spot.y * TILE_SIZE + TILE_SIZE / 2
      const cue = res.kind === 'rock' ? 'wall-slam' : res.felled ? 'tree-fall' : 'chop'
      sfx(state, cue, { px: spx, py: spy })
      if (res.keeps) hooks.throttledThink('keeps', KEEPS_LINE, 20)
      // A cracked rock is where sling stones come from — straight into the
      // pouch, never a sack slot.
      if (res.felled && res.kind === 'rock') {
        const got = addAmmo(hero, 'stone', STONES_PER_ROCK)
        if (got > 0) addFloat(state.feedback, { px: hero.px, py: hero.py - 10, text: `+${got}`, kind: 'heal' })
      }
      if (res.felled) {
        if (res.yield > 0) {
          state.entities.push({
            type: 'floating_item', contents: { type: res.drop ?? 'lumber', count: res.yield }, x: spot.x, y: spot.y,
            startPx: spx, startPy: spy - TILE_SIZE, targetPx: spx, targetPy: spy,
            px: spx, py: spy - TILE_SIZE, progress: 0, duration: 0.35,
          })
        }
        hooks.persistIfSurface()
      }
    }
  }
  // Verenjuoja: a swing that met nothing (no body, no tree, no rock) opens a wound
  if (!met && thirstWhiff(hero, wpn)) {
    addFloat(state.feedback, { px: hero.px, py: hero.py - 10, text: '-1', kind: 'taken' })
    sfx(state, 'player-hurt', { px: hero.px, py: hero.py })
  }
}
