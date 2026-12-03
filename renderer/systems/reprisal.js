// What a striker takes back for a blow: the Crown of Thorns, the Spiked
// Shield. The damage funnel (systems/player-damage.js, systems/shield.js) is
// pure and cannot hurt an enemy itself (the floats, the death cue and the
// kill are game.js's), so it queues the wound on `state.reprisals` and
// game.js lands the queue once a frame.

// Who struck: the entity itself when the blow names it (enemy-attack.js
// passes the striker), or the living thing standing exactly where a blow
// that names only a place came from (a registry monster's bite). A shot's
// place is the shot's, so nobody.
export function strikerOf(state, from) {
  if (!from) return null
  if (from.hp !== undefined) return from.hp > 0 ? from : null
  if (!Number.isFinite(from.px) || !Number.isFinite(from.py)) return null
  return (state.entities ?? []).find(e => e.hp > 0 && e.maxHp !== undefined
    && Math.abs(e.px - from.px) < 1 && Math.abs(e.py - from.py) < 1) ?? null
}

export function reprise(state, e, damage) {
  if (!e || !(damage > 0)) return
  ;(state.reprisals ??= []).push({ e, damage })
}

// game.js, once a frame: land what is owed. `hurt(e, damage)` is its
// hurtEntity. Returns how many landed (the caller culls the dead).
export function landReprisals(state, hurt) {
  const owed = state.reprisals
  if (!owed?.length) return 0
  state.reprisals = []
  let n = 0
  for (const { e, damage } of owed) {
    const live = (state.entities ?? []).find(x => x === e || (e.id !== undefined && x.id === e.id))
    if (!live || !(live.hp > 0)) continue
    hurt(live, damage)
    n++
  }
  return n
}
