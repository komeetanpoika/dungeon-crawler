// Wading: the shallows of the strand (a cell whose `bed` is 'shoal', data/strand-beds.js) are walked in, slower, and
// whoever does it is seen to: sunk a little and cut off at the water (render/wade.js), with drops and a ring at each step and a
// ring now and then round one who stands. Off that map nothing has such cells. DOM-free.
import { sfx } from './sfx.js'

const S = 32
export const WADE = 0.6                 // of the speed on land
const FEET = 12                         // px from somebody's middle down to the feet
const SINKS = 0.14                      // seconds from the sand to all the way in
const STEP = 16                         // px from one step to the next
const RINGS = 1.1                       // seconds from one ring to the next round who stands
export const RING = 0.8                 // seconds a ring takes to spread and go
const FALL = 240, UP = 60               // px a second: how a drop falls, and is thrown up
const HEARD = 20                        // tiles from the driven hero: nothing is stirred up further off

// Who lives in the sea is as quick there as on land, and so is what does not touch it; the last are not in it at all.
const AT_HOME = new Set(['rantarapu', 'mursu', 'kumistin', 'norppavahti', 'norppakauppias', 'norppalaulaja'])
const ABOVE = new Set(['ikuturso', 'hauki', 'wraith', 'echo', 'campfire', 'chest'])
// (the classic `monster` is three: a bat, one of the drowned, a spider)
const atHome = e => (e.type === 'monster' ? e.variant === 'medium' : AT_HOME.has(e.type)), above = e => (e.type === 'monster' ? e.variant === 'weak' : ABOVE.has(e.type))
// Whether the water is stirred by somebody in it: not by a crab under the sand there, nor by who lies dying or in a faint.
export const stirs = e => !(e.sink >= 1) && !(e.dying > 0) && !e.fainted

const cellAt = (map, px, py) => map?.[Math.floor(py / S)]?.[Math.floor(px / S)]
// Whether somebody's feet are in shallow water: the edge of the deep, where they reach over it, counts as well.
export function wades(map, { px, py }) {
  const at = cellAt(map, px, py + FEET)?.bed
  return at === 'shoal' || (at === 'sea' && cellAt(map, px, py)?.bed === 'shoal')
}
// what that does to the speed
export const wadeMul = (map, e) => (atHome(e) || above(e) || !wades(map, e) ? 1 : WADE)

// how deep somebody is in, 0 to 1
const kept = new WeakMap()
export const wadeOf = e => kept.get(e)?.deep ?? 0

// Once a frame. Sets `state.water`: { t, drops, rings }, null where no ground is painted; a drop { px, py, h }, `h` how high over the
// water, a ring { px, py, t, wide }. `still`: less motion is asked for.
export function tickWade(state, delta, { still = false } = {}) {
  if (!state.pocket || state.cave) {
    if (state.water) for (const e of all(state)) kept.delete(e)
    state.water = null
    return
  }
  const water = state.water ??= { t: 0, drops: [], rings: [] }, { player } = state
  water.t += delta
  for (const e of all(state)) if (e.px !== undefined && (e === player || e.hp !== undefined || e.fainted) && !above(e)) step(state, water, e, delta, still || Math.abs(e.px - player.px) > HEARD * S || Math.abs(e.py - player.py) > HEARD * S)
  water.rings = water.rings.filter(r => (r.t += delta) < RING)
  water.drops = water.drops.filter(d => { d.v -= FALL * delta; d.h += d.v * delta; d.px += d.vx * delta; return d.h > 0 })
}
const all = ({ player, party, entities }) => new Set([player, ...Object.values(party?.members ?? {}), ...entities])

function step(state, water, e, delta, quiet) {
  const wet = wades(state.map, e), was = kept.get(e)
  // (whoever is first seen in the water has been in it: come to the map there, or put in his own place by a blow as a copy)
  const w = was ?? { deep: wet ? 1 : 0, px: e.px, py: e.py, gone: 0, stood: 0 }
  if (!was) kept.set(e, w)
  w.deep = wet ? Math.min(1, w.deep + delta / SINKS) : Math.max(0, w.deep - delta / SINKS)
  const dx = e.px - w.px, dy = e.py - w.py, went = Math.hypot(dx, dy)
  w.px = e.px; w.py = e.py
  if (quiet || !wet || went > S || !stirs(e)) { w.gone = 0; return }
  if (went > 0.01) {
    w.stood = 0
    if ((w.gone += went) < STEP) return
    w.gone -= STEP
    const back = dx / went
    water.rings.push({ px: e.px - back * 6, py: e.py + FEET, t: 0, wide: 4 })
    for (const s of [-1, 1]) water.drops.push({ px: e.px + s * 10, py: e.py + FEET, h: 1, v: UP + 8 * s, vx: s * 28 - back * 20 })
    if (e === state.player) sfx(state, 'wade', { px: e.px, py: e.py })
  } else if ((w.stood += delta) >= RINGS) { w.stood -= RINGS; water.rings.push({ px: e.px, py: e.py + FEET, t: 0, wide: 6 }) }
}
