// What gear leaves on an enemy after the blow: venom and fire that go on
// hurting, and sleep. Pure state on the entity; game.js ticks it in the
// enemy loop (beside systems/status.js and the hammer's shock) and supplies
// the hurt hook, the floats and the sound.
//
//   venom  a Viper Fang's cut, a blowpipe's dart: slow and long
//   burn   the Ring of Embers: quick and short
//
// Re-applying one refreshes it; it never stacks with itself. The two run
// side by side. A stroke is the player's damage (kill credit, tribes' and
// villages' grudges) but it is `via: 'dot'`: it sets nothing alight again
// and counts for no ring.
//
// Sleep (the Wand of Slumber) is a stun that any hurt ends: `asleep` rides on
// `stunTimer`, so everything that holds a stunned enemy still holds a sleeper.

export const AFFLICT = {
  venom: { strokes: 4, every: 1.5, damage: 1 },
  burn:  { strokes: 3, every: 1.0, damage: 1 },
}

export function afflict(e, kind) {
  const def = AFFLICT[kind]
  if (!def || !e) return false
  e.dots ??= {}
  e.dots[kind] = { left: def.strokes, t: 0 }
  return true
}

export const afflicted = (e, kind) => (e?.dots?.[kind]?.left ?? 0) > 0

// Per frame, per entity. Returns the kinds that struck this frame (one entry
// a stroke) so the caller can show them. A corpse stops ticking.
export function tickAfflictions(e, delta, hooks = {}) {
  // a sleeper that has lost hp since it fell asleep is awake, whatever hurt it
  if (e.asleep && (!(e.stunTimer > 0) || (Number.isFinite(e.sleepHp) && e.hp < e.sleepHp))) wake(e)
  if (!e.dots) return []
  const struck = []
  const dead = () => Number.isFinite(e.hp) && e.hp <= 0
  for (const kind of Object.keys(e.dots)) {
    const d = e.dots[kind], def = AFFLICT[kind]
    if (!def || dead()) { delete e.dots[kind]; continue }
    d.t += delta
    while (d.left > 0 && d.t >= def.every && !dead()) {
      d.t -= def.every
      d.left--
      struck.push(kind)
      hooks.hurt?.(e, def.damage, kind)
    }
    if (d.left <= 0 || dead()) delete e.dots[kind]
  }
  if (!Object.keys(e.dots).length) e.dots = undefined
  return struck
}

// Sleep. Never shortens a stun already running longer.
export function putToSleep(e, seconds) {
  e.stunTimer = Math.max(e.stunTimer ?? 0, seconds)
  e.asleep = true
  e.sleepHp = e.hp
}
export const isAsleep = e => !!e?.asleep && e.stunTimer > 0
// Hurt wakes a sleeper: the tick above sees the lost hp, so no hit path has
// to remember to call this. The long stun it slept under ends, but not to
// nothing: it wakes dazed for WAKE_DAZE, so the stun of the very blow that
// woke it (a maul's, a sling stone's) is not thrown away with the sleep; and
// one frozen solid stays frozen a while.
export const WAKE_DAZE = 0.5
export const WAKE_FROZEN = 1.5
export function wake(e) {
  if (!e?.asleep) return false
  e.asleep = false
  e.sleepHp = undefined
  e.stunTimer = Math.min(e.stunTimer ?? 0, e.frozen ? WAKE_FROZEN : WAKE_DAZE)
  return true
}
