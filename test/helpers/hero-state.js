// A hero and the level he stands on, for the tests of the hero's own code
// (systems/hero-step.js, systems/hero-swing.js): a 5×5 room of floor, the
// hero in the middle of its middle cell facing south with a full tank, and
// the queues and lists a frame writes to. `state.player` is the hero, as it
// is in the game (mkDecoyState below makes it another).
import { makePlayer, TILE } from '../../renderer/systems/entities.js'
import { makeFeedback } from '../../renderer/systems/feedback.js'
import { makeSfx } from '../../renderer/systems/sfx.js'

export const room = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ({ tile: TILE.FLOOR })))
export const mkHero = (over = {}) => ({ ...makePlayer(2, 2), px: 80, py: 80, facing: 'south', stamina: 100, ...over })
export const mkState = hero => ({ player: hero, map: room(), entities: [], projectiles: [], feedback: makeFeedback(), sfx: makeSfx(), shockwaves: [], hitEffects: [] })

// The same level, but `state.player` is another hero (the decoy) and not the
// one handed in: for the tests that the hero's code acts on the hero it is
// handed and leaves state.player alone. The decoy stands in its own cell
// facing north, with its own tank, clocks and quiver (nothing shared).
export const mkDecoyState = hero => {
  const decoy = mkHero({ x: 1, y: 1, px: 48, py: 48, facing: 'north', meleeCooldown: 0, rangedCooldown: 0, attackTimer: 0, ammo: { arrow: 10, bolt: 10, stone: 10 } })
  return { state: { ...mkState(hero), player: decoy }, decoy }
}
// What the hero's step, fight and swing write on a hero, as plain values, so
// a decoy's can be compared field by field before and after.
export const heroFields = h => ({
  px: h.px, py: h.py, x: h.x, y: h.y, facing: h.facing, hp: h.hp, stamina: h.stamina,
  meleeCooldown: h.meleeCooldown, rangedCooldown: h.rangedCooldown, magicCooldown: h.magicCooldown, offCooldown: h.offCooldown,
  attackTimer: h.attackTimer, invulnTimer: h.invulnTimer, staminaRefusedT: h.staminaRefusedT,
  arrows: h.ammo?.arrow, bolts: h.ammo?.bolt, stones: h.ammo?.stone,
  charging: JSON.stringify(h.charging ?? null), burstShots: JSON.stringify(h.burstShots ?? null), needRelease: h.needRelease,
  sprinting: h.sprinting, stillT: h.stillT, moonlit: h.moonlit, grabbed: h.grabbed, blocking: h.blocking,
  swingHand: h.swingHand, nextHand: h.nextHand, attackStyle: h.attackStyle, attackFacing: h.attackFacing, attackReachMul: h.attackReachMul,
})
// the names of the fields of `h` that differ from `before` (its heroFields as they were)
export const changedFields = (h, before) => Object.entries(heroFields(h)).filter(([k, v]) => !Object.is(v, before[k])).map(([k]) => k)

// game.js's heroHooks, as spies: each call is noted by name in `calls`; what a
// thought was handed is kept in `thoughts` ([key, text, secs] as game.js's
// throttledThink takes them) and each cast shown in `casts`.
export const heroHookSpies = () => {
  const calls = [], thoughts = [], casts = []
  const note = name => () => { calls.push(name) }
  return {
    calls, thoughts, casts,
    hooks: {
      useOffhand: note('useOffhand'),
      darkNow: () => { calls.push('darkNow'); return true },
      strides: () => 1,
      wildsWorld: () => null,
      sampoHooks: {},
      deathCue: () => { calls.push('deathCue'); return 'enemy-death' },
      npcStruck: note('npcStruck'),
      cullEntities: note('cullEntities'),
      npcSnapshot: () => { calls.push('npcSnapshot'); return [] },
      npcsStruckSince: note('npcsStruckSince'),
      hurtEntity: note('hurtEntity'),
      persistIfSurface: note('persistIfSurface'),
      throttledThink: (...args) => { calls.push('throttledThink'); thoughts.push(args); return true },
      showCast: cast => { calls.push('showCast'); casts.push(cast) },
    },
  }
}
