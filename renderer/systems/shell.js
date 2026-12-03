// The Ward Wand's shell (systems/spells.js `ward`): a few blows taken whole,
// for a while. It stands on the hero, not on the character: it was cast, not
// worn. systems/player-damage.js asks it before the armor; game.js counts it
// down and the canvas rings the hero while it holds.
import { startKnockback } from './knockback.js'
import { isEnemy } from './factions.js'

export const SHELL = { dur: 8, burst: { radius: 76, shove: 44, stun: 0.6 } }

export function raiseShell(player, hits, burst = false) {
  player.shell = { hits, t: SHELL.dur, burst: !!burst }
}
export const shellUp = player => (player.shell?.hits ?? 0) > 0

export function tickShell(player, dt) {
  const s = player.shell
  if (!s) return
  s.t -= dt
  if (s.t <= 0 || s.hits <= 0) player.shell = null
}

// A blow on the shell. Null when there is none; else { broke } after it has
// taken the blow. A bursting shell that breaks throws back and staggers the
// enemies round the hero (a boss keeps its ground and its wits).
export function shellTakes(state, player) {
  const s = player.shell
  if (!s || !(s.hits > 0)) return null
  s.hits -= 1
  const broke = s.hits <= 0
  if (broke) {
    if (s.burst) {
      const { radius, shove, stun } = SHELL.burst
      for (const e of state.entities ?? []) {
        if (!(e.hp > 0) || !isEnemy(e)) continue
        if (Math.hypot(e.px - player.px, e.py - player.py) > radius) continue
        if (e.isBoss || e.type === 'dragon_boss') continue
        e.stunTimer = Math.max(e.stunTimer ?? 0, stun)
        startKnockback(e, e.px - player.px, e.py - player.py, shove)
      }
      state.shockwaves?.push({ px: player.px, py: player.py, t: 0, dur: 0.35, maxRadius: radius, color: '#e2e8f0' })
    }
    player.shell = null
  }
  return { broke }
}
