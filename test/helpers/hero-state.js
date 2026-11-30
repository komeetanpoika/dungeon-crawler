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
export const mkState = hero => ({ player: hero, map: room(), entities: [], feedback: makeFeedback(), sfx: makeSfx(), shockwaves: [], hitEffects: [] })
