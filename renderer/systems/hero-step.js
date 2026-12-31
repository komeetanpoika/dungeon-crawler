// The hero's own step, once a frame: the presses that act at the top of the
// frame (heroPresses), the walk (heroMove) and the fight (heroFight). Lifted
// out of game.js's update() so the same code can run any hero from an input
// record (systems/hero-input.js), whether the keyboard filled it or not.
// DOM-free: what only game.js knows comes in on `hooks` (game.js's `heroHooks`):
//   useOffhand      use whatever the active offhand holds (a potion, the offhand wand)
//   darkNow         whether it is dark on the level (a cave, not an open map, or night):
//                   the level's answer, not where a hero stands
//   strides         () => how many strides the walk takes this frame: 1, more with the `speed` cheat
//   throttledThink  a thought on its key's cooldown, so a held key does not spam it
//   showCast        the feedback of a cast that went off (what it spawned, ringed, moved)
//   wildsWorld      () => the live Wilds world, or null (read at each call: game.js reassigns it)
// and heroFight hands the same `hooks` on to the swing (systems/hero-swing.js), which names its own.
import { addFloat } from './feedback.js'
import { sfx } from './sfx.js'
import { tickBinds, playerBound, struggle } from './player-bind.js'
import { tickHex, hasHands, frogSpeedMul } from './hex.js'
import { DRAW_CHARGE, tryFire, fireBurst, freeShot, BURST_GAP, resolveDrawTier, shouldAutoReleaseDraw, FIRE_FAIL_MESSAGES, noAmmoMessage } from './ranged.js'
import { GUST_CHARGE, resolveGustTier, shouldAutoReleaseGust } from './magic.js'
import { chargeMoveFactor, isChargeWeapon, resolveCharge, shouldAutoRelease } from './melee.js'
import { tickTavern, tavernSpeedMul, stagger } from './tavern.js'
import { tickShield, blockSpeedMul } from './shield.js'
import { spendStamina, sprintProfile, tickStamina } from './stamina.js'
import { wornSprintMul, walkMul, rushMul, tickArmor, tickMending, tickRush, tickDawn } from './worn.js'
import { rainSlow } from './hammer.js'
import { sandSlowMul } from './sand-slow.js'
import { wadeMul } from './wade.js'
import { moveEntity, PLAYER_HALF, PLAYER_SPEED } from './movement.js'
import { tickRam } from './ram.js'
import { tickFootwork, STOMP } from './footwork.js'
import { tickShell } from './shell.js'
import { tickFlurry } from './arms.js'
import { PARTY } from '../data/party.js'
import { trySwitch, isDriven, keyOf, stampFrom } from './party.js'
import { spellFor, tryCast } from './spells.js'
import { castLightning } from './spells/lightning.js'
import { offhand } from './inventory.js'
import { DIRS } from './entities.js'
import { noteCitySwing } from '../wilds/city/runtime.js'
import { heroSwing } from './hero-swing.js'

// What takes hands: the sack, the map, the offhand and Shift's thought
// (game.js's I and M keys and the vendor menu's way into the bag, the menu
// openTrade opens; and heroPresses here), and every swing, shot, cast and
// raised shield (heroFight and heroMove here). A bound hero has none
// (systems/player-bind.js), and neither has a frog (the coven's hex,
// systems/hex.js), who can still walk and sprint.
export const handsFree = hero => !playerBound(hero) && hasHands(hero)

// The presses act first, in the order their listeners always did, and a rite
// or a trip-pull does not stop them: the off hand, each struggle, Shift's
// thought. The off hand and Shift need free hands: each Q press asks for
// them in turn, as each keydown did.
export function heroPresses(state, hero, input, hooks) {
  for (let n = 0; n < input.offPress; n++) {
    if (handsFree(hero)) hooks.useOffhand()
  }
  for (let n = 0; n < input.struggle; n++) {
    if (hero.stocks) sfx(state, 'jeer', { px: hero.px, py: hero.py })
    else struggle(hero)
  }
  // Shift: control passes on, or the driven member thinks why not (systems/party.js trySwitch)
  if (input.swap && handsFree(hero)) trySwitch(state)
}

// The walk, and what rides on it: binds, the hex, the taproom's leavings, the
// shield, the sprint, the worn gear's run. Returns what the rest of the frame
// reads: the heading after the tavern's reel (`vx`, `vy`), where the step
// began (`walkedFrom`), and whether the hero is bound, a frog, blocking, or
// was grabbed by a crab this frame.
export function heroMove(state, hero, input, dt, hooks) {
  const { map } = state
  // Hero movement — skip if grabbed by a crab this frame
  const wasGrabbed = hero.grabbed ?? false
  hero.grabbed = false
  // Frozen solid or held in a grip (systems/player-bind.js): no walking,
  // turning, sprinting, shield, swing, cast or talk until it ends.
  tickBinds(hero, dt, state.entities)
  const bound = playerBound(hero)
  // The coven's hex (systems/hex.js): a frog walks and sprints, but has no
  // hands for a shield, a swing, a shot or a cast until it ends.
  tickHex(hero, dt)
  const frog = !hasHands(hero)
  // The taproom's leavings (systems/tavern.js): drink and a full belly fade; a hiccup now and then.
  if (tickTavern(hero, dt) === 'hic') {
    addFloat(state.feedback, { px: hero.px, py: hero.py - 12, text: 'Hic!', kind: 'coin' })
    sfx(state, 'hic')
  }
  // The shield: up while Q is held with a shield in the offhand. Raised, the
  // player walks at half speed, cannot sprint, and every attack is dead.
  hero.blockedHit = false
  const blocking = tickShield(hero, !bound && !frog && input.off, dt)
  if (blocking || bound || frog) hero.charging = null
  let vx = 0, vy = 0
  if (!bound) {
    vx = input.move.x
    vy = input.move.y
    if (input.facing) hero.facing = input.facing
  }
  if (vx !== 0 && vy !== 0) { const len = Math.SQRT2; vx /= len; vy /= len }
  const boss = state.entities.find(e => e.type === 'dragon_boss') ?? null
  const moving = vx !== 0 || vy !== 0
  const profile = sprintProfile(hero.attackMode, { drainMul: wornSprintMul(hero) })
  const sprinting = moving && !hero.charging && !blocking && hero.stamina > 0 && !wasGrabbed &&
    input.sprint
  hero.sprinting = sprinting   // for whoever draws or reads the run (the boots' puff, the Horned Helm's ram)
  const chargeFactor = hero.charging
    ? (hero.charging.kind === 'spell' ? GUST_CHARGE.moveFactor
      : hero.charging.kind === 'draw' ? DRAW_CHARGE.moveFactor
                                      : chargeMoveFactor(hero.weapon?.weaponType))
    : 1
  // a tipsy hero's steps wander from where he means to go, a stuffed one's are slow (systems/tavern.js)
  const reel = moving ? stagger(hero, performance.now() / 1000) : 0
  if (reel) { const c = Math.cos(reel), s = Math.sin(reel); [vx, vy] = [vx * c - vy * s, vx * s + vy * c] }
  // (the Wolf's-head Hood: quicker after a kill; a Tower Shield raised is slower still than
  // another; Bog Shoes take the sand and the rain out of their own multipliers: systems/worn.js, systems/shield.js)
  const speed = PLAYER_SPEED * chargeFactor * rainSlow(hero) * sandSlowMul(hero) * wadeMul(map, hero) * frogSpeedMul(hero) * tavernSpeedMul(hero) * rushMul(hero) * (blocking ? blockSpeedMul(hero) : 1) * (sprinting ? profile.speedMul : walkMul(hero))
  if (sprinting) spendStamina(hero, profile.drain * dt)
  const walkedFrom = { px: hero.px, py: hero.py }
  // (the `speed` cheat walks several strides a frame, each as long as ever: one
  // long leap would pass through a thin wall and miss a narrow gap)
  if (!wasGrabbed) for (let i = hooks.strides(); i > 0; i--) moveEntity(hero, vx * speed * dt, vy * speed * dt, map, PLAYER_HALF, boss)
  // What a sprint does with gear is the driven member's alone: a follower
  // runs, but its helm rams nothing and its boots neither bound, burn nor
  // stomp (a body in no party is the driven one). The rams' cooldowns run
  // down once a frame in update(), not here.
  const verbs = isDriven(state, hero)
  tickRam(state, hero, { sprinting: verbs && sprinting })   // the Horned Helm (systems/ram.js)
  // the boots that change a sprint (systems/footwork.js): the hare's bound, the embers' trail, the clogs' stomp
  const foot = tickFootwork(state, hero, { sprinting: verbs && sprinting, dt })
  if (foot.leapt) {
    state.blinkTrail = { from: foot.leapt.from, to: foot.leapt.to, t: 0 }
    sfx(state, 'magic-cast', { px: hero.px, py: hero.py })
  }
  if (foot.stomped) {
    state.shockwaves.push({ px: hero.px, py: hero.py, t: 0, dur: 0.3, maxRadius: STOMP.radius, color: '#d6d3d1' })
    state.shake = Math.max(state.shake ?? 0, 5)
    sfx(state, 'wall-slam', { px: hero.px, py: hero.py })
  }
  // how long the hero has stood where he stands (the Seer's Circlet), and whether it is
  // dark where he is (the Moon Ring; the Owl-feather Hood reads the same in render)
  hero.stillT = hero.px === walkedFrom.px && hero.py === walkedFrom.py ? (hero.stillT ?? 0) + dt : 0
  hero.moonlit = hooks.darkNow()
  return { vx, vy, walkedFrom, bound, frog, blocking, wasGrabbed }
}

// Which stance owns each kind of charge. heroFight checks against this
// as the backstop for any path that could move attackMode under a live
// charge, so the move-speed penalty and the charge ring can never outlive the
// stance that can release them. A melee wind-up carries no `kind` and is
// governed by its own branch instead.
export const CHARGE_STANCE = { draw: 'ranged', spell: 'magic' }
// px/s: the hero's own arrows, bolts, stones and darts (spawnShot below)
export const PROJECTILE_SPEED = 280

// The fight, after the walk and the world's triggers: the cooldowns and the
// gear's clocks, then Space in whichever stance
// is held (the swing or its wind-up, the spell's hold and cast, the shot, the
// burst, the draw). Reads `bound` and `frog` off what heroMove returned
// (`moved`). Every charge it lets go sets `hero.needRelease`; game.js lets
// Space go straight after (systems/hero-input.js keyboardRelease).
export function heroFight(state, hero, input, dt, hooks, moved) {
  const { bound, frog } = moved
  // Combat cooldowns
  // A helper's attack timers run slow (PARTY.helperPace), so the member the
  // player drives lands more of every fight; the other clocks keep real time.
  const pace = isDriven(state, hero) ? 1 : PARTY.helperPace
  hero.meleeCooldown  = Math.max(0, hero.meleeCooldown  - dt * pace)
  hero.rangedCooldown = Math.max(0, hero.rangedCooldown - dt * pace)
  hero.attackTimer    = Math.max(0, hero.attackTimer    - dt)
  hero.invulnTimer = Math.max(0, (hero.invulnTimer ?? 0) - dt)
  hero.magicCooldown = Math.max(0, (hero.magicCooldown ?? 0) - dt * pace)
  hero.offCooldown = Math.max(0, (hero.offCooldown ?? 0) - dt * pace)
  tickStamina(hero, dt)
  tickArmor(hero, dt)
  if (tickMending(hero, dt)) addFloat(state.feedback, { px: hero.px, py: hero.py - 10, text: '+1', kind: 'heal' })   // the Ring of Mending
  tickRush(hero, dt)      // the Wolf's-head Hood's quickened walk
  tickDawn(hero, dt)      // the Ring of Second Dawn's sleep
  tickShell(hero, dt)     // the Ward Wand's shell
  tickFlurry(hero, dt)    // the Rapier's run of hits
  hero.staminaRefusedT = Math.max(0, (hero.staminaRefusedT ?? 0) - dt)
  // A raised shield kills every attack: the hand that would swing is holding
  // it up. A frog (systems/hex.js) swings, shoots and casts nothing.
  const attacking = input.attack && !hero.needRelease && !hero.blocking && !bound && !frog

  // Melee (Space): light blades swing the instant the key lands; charge
  // weapons wind up while held and swing on release, tiered by hold time.
  // The charge path is the main hand's alone, so it keeps reading meleeWT;
  // inside the swing the hand that actually swings names its own weapon. A
  // charge weapon in the main hand therefore suspends alternation outright:
  // its wind-up belongs to that weapon, and handing every second release to
  // the offhand blade would spend the main hand's charge on the wrong steel.
  const meleeWT = hero.weapon?.weaponType
  const off = offhand(hero)
  // Nor does the off hand swing beside the flute: a tune kept going would
  // otherwise stab, on every second press, the mice it is leading.
  const offBlade = off?.kind === 'weapon' && !isChargeWeapon(meleeWT) && !hero.weapon?.tune ? off : null
  // the swing itself, on the hero it is handed: systems/hero-swing.js
  const swing = mods => heroSwing(state, hero, mods, offBlade, hooks)
  if (hero.charging?.kind && CHARGE_STANCE[hero.charging.kind] !== hero.attackMode)
    hero.charging = null
  if (hero.attackMode === 'melee' && !hero.weapon) {
    // Truly unarmed: no swing at all — like the empty ranged slot, the fix
    // is finding a weapon, and the game says so instead of doing nothing.
    hero.charging = null
    hero.nextHand = 'main'
    if (attacking) hooks.throttledThink('melee', 'Unarmed — you need a weapon.')
  } else if (hero.attackMode === 'melee' && isChargeWeapon(meleeWT)) {
    if (hero.charging) {
      if (input.attack && !hero.needRelease && !shouldAutoRelease(meleeWT, hero.charging.t)) {
        hero.charging.t += dt
      } else {
        const held = hero.charging.t
        hero.charging = null
        swing(resolveCharge(meleeWT, held))
        hero.needRelease = true     // an auto-release must not instantly re-wind
      }
    } else if (attacking && hero.meleeCooldown <= 0) hero.charging = { t: 0 }
  } else {
    if (hero.charging && !hero.charging.kind) hero.charging = null   // weapon swapped mid-wind-up
    if (attacking && hero.attackMode === 'melee' && hero.meleeCooldown <= 0) swing(resolveCharge(meleeWT, 0))
  }

  // Magic (Space in the magic stance): hold to charge, release to cast the
  // held wand's spell — or Gust of Wind with an empty wand hand. Overlong
  // holds auto-release, and tryCast degrades the tier to what the tank can
  // cover rather than refusing the cast outright.
  if (hero.attackMode === 'magic') {
    if (hero.charging?.kind === 'spell') {
      if (input.attack && !hero.needRelease && !shouldAutoReleaseGust(hero.charging.t)) {
        hero.charging.t += dt
      } else {
        const reached = resolveGustTier(hero.charging.t)
        hero.charging = null
        hero.needRelease = true
        // what the cast makes is the caster's (systems/party.js stampFrom):
        // the bolt, the thorns, the marks, from the lengths before it
        const from = [state.projectiles?.length ?? 0, state.zones?.length ?? 0, state.lightning?.length ?? 0]
        const cast = tryCast(state, spellFor(hero).id, reached, { modules: { lightning: castLightning } })
        if (cast.ok) {
          hooks.showCast(cast)
          const by = keyOf(state, hero)
          stampFrom(state.projectiles, from[0], by); stampFrom(state.zones, from[1], by); stampFrom(state.lightning, from[2], by)
        } else if (cast.reason === 'stamina') {
          hero.staminaRefusedT = 0.4
          hooks.throttledThink('magic', 'Too winded to shape the wind.')
        }
      }
    } else if (attacking && (hero.magicCooldown ?? 0) <= 0) {
      hero.charging = { t: 0, kind: 'spell' }
    }
  }

  // Ranged (Space in the ranged stance). tryFire gates on the weapon, the
  // shared quiver and the per-weapon cooldown; failures (except cooldown)
  // get a throttled thought. A helper (a member the player does not drive)
  // with an empty quiver or no bow looses the free shot instead, a stone on
  // its own cooldown (ranged.js freeShot); the driven member is told he is out.
  const loose = (tier = 'tap') => {
    let shot = tryFire(hero, tier)
    if (!shot.ok && (shot.reason === 'no_ammo' || shot.reason === 'no_weapon') && !isDriven(state, hero)) {
      shot = freeShot(hero)
      if (!shot) return
    }
    if (!shot.ok) {
      // A no_ammo failure never carries an ammoKind of its own (tryFire only
      // sets one on a successful shot), so the held weapon's kind names the
      // noun — and noAmmoMessage falls back to "ammo" if there is no weapon.
      const msg = shot.reason === 'no_ammo'
        ? noAmmoMessage(hero.ranged?.ammoKind)
        : FIRE_FAIL_MESSAGES[shot.reason]
      if (msg) hooks.throttledThink('fire', msg, 1.5)
      return
    }
    spawnShot(shot)
    // a burst (the Repeating Crossbow): the rest of the trigger's bolts follow on their beat
    hero.burstShots = shot.burst ? { left: shot.burst, t: BURST_GAP } : null
  }
  function spawnShot(shot) {
    const dir = DIRS[hero.facing] ?? DIRS.east
    const speed = shot.speed ?? PROJECTILE_SPEED   // the free shot flies slower
    const proj = { px: hero.px, py: hero.py,
      dx: dir[0]*speed, dy: dir[1]*speed,
      damage: shot.damage, color: shot.color, shape: shot.shape, friendly: true, via: 'shot' }
    // Only the flags the shot actually carries — projectiles.js reads their
    // presence, not their value, for pierce/fork/chain decisions.
    if (shot.pierce !== undefined) proj.pierce = shot.pierce
    if (shot.fork) proj.fork = { ...shot.fork }
    if (shot.onHit) proj.onHit = { ...shot.onHit }
    if (shot.piercesShield) proj.piercesShield = true
    if (shot.explodes) { proj.explodes = true; proj.blastTiles = shot.blastTiles; if (shot.fireOnly) proj.fireOnly = true }
    if (shot.bounce) proj.bounce = shot.bounce
    if (shot.chain) proj.chain = { ...shot.chain }
    // the shooter's key, in a party (systems/party.js keyOf): the shot lands as them
    const by = keyOf(state, hero)
    if (by !== undefined) proj.by = by
    state.projectiles.push(proj)
    sfx(state, 'ranged-shot', { px: hero.px, py: hero.py })
    // the townsfolk flinch at the driven member's shot, never at a helper's
    if (isDriven(state, hero)) noteCitySwing(state, hooks.wildsWorld())
  }
  if (hero.burstShots) {
    const b = hero.burstShots
    b.t -= dt
    if (hero.attackMode !== 'ranged' || frog || bound) hero.burstShots = null
    else if (b.t <= 0) {
      const shot = fireBurst(hero)
      if (shot.ok) { spawnShot(shot); b.left -= 1; b.t = BURST_GAP }
      if (!shot.ok || b.left <= 0) hero.burstShots = null
    }
  }

  // A `draw` bow (the longbow) winds up while Space is held and looses on
  // release, tiered by hold time; every other bow fires on its cooldown, so
  // holding Space streams shots as it always did.
  if (hero.attackMode === 'ranged') {
    if (hero.charging?.kind === 'draw') {
      if (input.attack && !hero.needRelease && !shouldAutoReleaseDraw(hero.charging.t)) {
        hero.charging.t += dt
      } else {
        const held = hero.charging.t
        hero.charging = null
        hero.needRelease = true     // an auto-release must not instantly re-draw
        loose(resolveDrawTier(held))
      }
    } else if (attacking) {
      if (hero.ranged?.draw) { if (hero.rangedCooldown <= 0) hero.charging = { t: 0, kind: 'draw' } }
      else loose()
    }
  }
}
