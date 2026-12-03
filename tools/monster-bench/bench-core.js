// tools/monster-bench/bench-core.js
// The bench's behaviour, apart from its DOM: the hero who never dies (and
// may not be hurt at all), the time controls, freezing the monster,
// respawning it with the panel's current numbers, the arena it fights in,
// and the gate that keeps panel typing away from the game's keys.
import { retuneMonster, makeMonsterFromDef } from '../../renderer/systems/monsters.js'
import { liveBehavior } from './bench-state.js'
import { partyBodies } from '../../renderer/systems/party.js'

// No plate: a hit lands at face value, so the damage numbers read true.
// The bench brings the whole party (benchArenaConfig's `party`), the Warrior
// driven first; Shift moves between the three. A `stance` here ('ranged',
// 'magic') still benches one class at a time (applyLoadout).
export const BENCH_KIT = { weaponType: 'sword', rangedType: 'shortbow', wandType: 'sparkwand', ammo: { arrow: 999 } }

const SPOT_XS = [13, 10, 16, 7, 19, 4, 22]
const SPOT_Y = 7
const HERO = { x: 13, y: 15 }

export function respawnSpots(count) {
  const n = Math.max(1, Math.min(SPOT_XS.length, Math.round(count) || 1))
  return SPOT_XS.slice(0, n).map(x => ({ x, y: SPOT_Y }))
}

export function benchArenaConfig(name, count) {
  return { size: { w: 26, h: 18 }, player: { ...HERO, ...BENCH_KIT }, party: ['ranged', 'magic'],
           enemies: respawnSpots(count).map(p => ({ kind: name, ...p })) }
}

export function makeBenchCore(model) {
  const sw = model.switches
  let stepPending = false
  const core = {
    tally: { taken: 0, deaths: 0 },

    // setDamageObserver's callback (systems/player-damage.js). Every body of
    // the party (just the hero when there is none) is tallied and kept from
    // harm: a follower caught in a blow meant for another member too.
    observe(state, player, amount) {
      if (!partyBodies(state).includes(player)) return amount
      core.tally.taken += amount
      if (sw.invulnerable) return 0
      if (amount >= player.hp) { core.tally.deaths++; player.hp = player.maxHp; return 0 }
      return amount
    },

    // null = skip this frame's update (paused); render goes on regardless.
    frameDelta(delta) {
      if (sw.paused) {
        if (!stepPending) return null
        stepPending = false
        return 1 / 60
      }
      return delta * sw.timeScale
    },
    step() { stepPending = true },

    isFrozen: (e, name) => sw.frozen && e.type === name,

    respawn(seam, name) {
      retuneMonster(name, { stats: model.values.stats, behavior: liveBehavior(model) })
      const state = seam.getState()
      state.entities = state.entities.filter(e => e.type !== name)
      seam.spawn(respawnSpots(sw.count).map(p => ({ kind: name, ...p })))
    },

    // Weapon, damage and reach apply at once. The registry takes the weapon
    // fields only (health, speed and the other behaviour numbers still wait
    // for a respawn), and every monster of the type already in the arena is
    // re-armed the way makeMonsterFromDef arms a new one. A swing begun with
    // the old weapon is dropped: it cannot finish without one.
    rearm(state, name) {
      const { weapon, weaponOverrides } = liveBehavior(model)
      retuneMonster(name, { behavior: { weapon, weaponOverrides } })
      for (const e of state.entities) {
        if (e.type !== name) continue
        const fresh = makeMonsterFromDef(name, e.x, e.y)
        for (const k of ['weaponId', 'weaponOverrides']) { if (fresh && k in fresh) e[k] = fresh[k]; else delete e[k] }
        e.attack = null
      }
    },

    heal(state) { state.player.hp = state.player.maxHp },
  }
  return core
}

// game.js reads keys from window listeners, so a key event stopped at the
// panel never reaches the hero. Focusing the panel fires the window's blur,
// which game.js answers by releasing every held key. Buttons, sliders and
// checkboxes give focus back after use — a focused button would otherwise
// take the attack key (Space) as another click; text fields keep it until
// Escape or a click on the arena. A dropdown keeps focus while its menu is
// open (blurring it on the click's release would close the menu at once)
// and gives it back once a choice is made. The focused control is not always
// the event's target (a press dragged off its button), so both are released.
const KEEPS_FOCUS = new Set(['text', 'number'])
const MENUS = new Set(['select-one', 'select-multiple'])
export function gateKeys(root, win = globalThis.window, doc = globalThis.document) {
  root.addEventListener('focusin', () => win.dispatchEvent(new Event('blur')))
  root.addEventListener('keydown', e => { if (e.key === 'Escape') e.target?.blur?.(); e.stopPropagation() })
  root.addEventListener('keyup', e => e.stopPropagation())
  const release = e => {
    for (const n of new Set([e.target, doc?.activeElement])) {
      if (!n || KEEPS_FOCUS.has(n.type)) continue
      if (e.type === 'pointerup' && MENUS.has(n.type)) continue
      if (n === e.target || root.contains?.(n)) n.blur?.()
    }
  }
  root.addEventListener('pointerup', release)
  root.addEventListener('change', release)
}
