// A hero and the level he stands on, for the tests of the hero's own code
// (systems/hero-step.js, systems/hero-swing.js): a 5×5 room of floor, the
// hero in the middle of its middle cell facing south with a full tank, and
// the queues and lists a frame writes to. `state.player` is the hero, as it
// is in the game.
import { makePlayer, TILE } from '../../renderer/systems/entities.js'
import { makeFeedback } from '../../renderer/systems/feedback.js'
import { makeSfx } from '../../renderer/systems/sfx.js'

export const room = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ({ tile: TILE.FLOOR })))
export const mkHero = (over = {}) => ({ ...makePlayer(2, 2), px: 80, py: 80, facing: 'south', stamina: 100, ...over })
export const mkState = hero => ({ player: hero, map: room(), entities: [], projectiles: [], feedback: makeFeedback(), sfx: makeSfx(), shockwaves: [], hitEffects: [] })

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
      wildsWorld: () => null,
      sampoHooks: {},
      deathCue: () => 'enemy-death',
      npcStruck: note('npcStruck'),
      cullEntities: note('cullEntities'),
      npcSnapshot: () => [],
      npcsStruckSince: note('npcsStruckSince'),
      hurtEntity: note('hurtEntity'),
      persistIfSurface: note('persistIfSurface'),
      TILE_SIZE: 32,
      STONES_PER_ROCK: 3,
      throttledThink: (...args) => { calls.push('throttledThink'); thoughts.push(args); return true },
      showCast: cast => { calls.push('showCast'); casts.push(cast) },
    },
  }
}
