// The hero's own step, once a frame: the presses that act at the top of the
// frame (heroPresses) and the walk (heroMove). Lifted out of game.js's
// update() so the same code can run any hero from an input record
// (systems/hero-input.js), whether the keyboard filled it or not. DOM-free:
// what only game.js knows comes in on `hooks` (game.js's `heroHooks`):
//   useOffhand   use whatever the active offhand holds (a potion, the offhand wand)
//   darkNow      whether it is dark where the hero is (a cave, or not an open map)
import { think, addFloat } from './feedback.js'
import { sfx } from './sfx.js'
import { tickBinds, playerBound, struggle } from './player-bind.js'
import { tickHex, hasHands, frogSpeedMul } from './hex.js'
import { startStanceSwitch, DRAW_CHARGE } from './ranged.js'
import { GUST_CHARGE } from './magic.js'
import { chargeMoveFactor } from './melee.js'
import { tickTavern, tavernSpeedMul, stagger } from './tavern.js'
import { tickShield, blockSpeedMul } from './shield.js'
import { spendStamina, sprintProfile } from './stamina.js'
import { wornSprintMul, walkMul, rushMul } from './worn.js'
import { rainSlow } from './hammer.js'
import { sandSlowMul } from './sand-slow.js'
import { moveEntity, PLAYER_HALF, PLAYER_SPEED } from './movement.js'
import { tickRam } from './ram.js'
import { tickFootwork, STOMP } from './footwork.js'

// What takes hands: the sack, the map, the offhand and a change of stance
// (game.js's I and M keys, and heroPresses here), and every swing, shot, cast
// and raised shield (the update loop). A bound hero has none
// (systems/player-bind.js), and neither has a frog (the coven's hex,
// systems/hex.js), who can still walk and sprint.
export const handsFree = hero => !playerBound(hero) && hasHands(hero)

// The presses act first, in the order their listeners always did, and a rite
// or a trip-pull does not stop them: the off hand, each struggle, the change
// of stance. The off hand and the change of stance need free hands.
export function heroPresses(state, hero, input, hooks) {
  if (input.offPress && handsFree(hero)) hooks.useOffhand()
  for (let n = 0; n < input.struggle; n++) {
    if (hero.stocks) sfx(state, 'jeer', { px: hero.px, py: hero.py })
    else struggle(hero)
  }
  if (input.swap && handsFree(hero)) {
    // startStanceSwitch drops any charge in progress itself (it belongs to the
    // stance being left); `false` back means a switch was already running and
    // this Shift is ignored outright.
    const target = startStanceSwitch(hero)
    if (target === null) think(state, 'I know no other ways to fight.')
  }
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
  const speed = PLAYER_SPEED * chargeFactor * rainSlow(hero) * sandSlowMul(hero) * frogSpeedMul(hero) * tavernSpeedMul(hero) * rushMul(hero) * (blocking ? blockSpeedMul(hero) : 1) * (sprinting ? profile.speedMul : walkMul(hero))
  if (sprinting) spendStamina(hero, profile.drain * dt)
  const walkedFrom = { px: hero.px, py: hero.py }
  if (!wasGrabbed) moveEntity(hero, vx * speed * dt, vy * speed * dt, map, PLAYER_HALF, boss)
  tickRam(state, hero, { sprinting, dt: dt })   // the Horned Helm (systems/ram.js)
  // the boots that change a sprint (systems/footwork.js): the hare's bound, the embers' trail, the clogs' stomp
  const foot = tickFootwork(state, hero, { sprinting, dt: dt })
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
