// What a kind of dungeon does, each frame (game.js update → tickDungeon), for
// the things systems/dungeon-features.js laid out and the rule a crypt keeps:
//
//   keep    spikes     a band of plates: down, points showing, up. Whoever
//                      the player drives, and any foe, standing on one as it
//                      stands up (or walking onto one that is up) takes 1.
//           mimic      a chest that bites whoever opens it and gets up as a
//                      foe carrying what the chest held (game.js opens chests;
//                      wakeMimic says what gets up).
//   crypt   tomb       walked onto, it opens: loot, or the restless dead (one
//                      that holds the dead stirs when somebody is near: the tell).
//           bones      what a foe leaves when it dies in a crypt: unless
//                      somebody of the party walks over them, it gets up
//                      again after RISE.after seconds, once, at half its life.
//   cavern  rockfall   loose roof: somebody of the party under or beside it
//                      and it comes down after ROCK.fall seconds on whoever
//                      is still there; once.
//           crystal    walked onto, it breaks, and its light stays with the
//                      party a while: GLOW.sight cells further sight.
//
// Helpers (the party members nobody drives) are spared by plates and rocks:
// they walk where they are led. Everything here is plain data on the entity,
// so a stored cave keeps it. The side effects (hurting, sounds, building
// entities) come in as `api`, so this runs under test without the game.
import { SPIKES, SPIKE_CYCLE } from './dungeon-features.js'
import { TILE_SIZE } from './movement.js'

export const RISE = { after: 8, rattle: 3, life: 0.5 }
export const ROCK = { reach: 1.6, fall: 0.9, hero: 2, foe: 3, wide: 0.85 }
export const GLOW = { time: 45, sight: 3 }
export const SPIKE_DAMAGE = 1
export const MIMIC_BITE = 1
const NEAR = 11          // cells from the driven hero within which plates bite foes and sound

// 0 down, 1 points showing, 2 up
export function spikeFrame(t, off = 0) {
  const at = (((t + off) % SPIKE_CYCLE) + SPIKE_CYCLE) % SPIKE_CYCLE
  return at < SPIKES.down ? 0 : at < SPIKES.down + SPIKES.warn ? 1 : 2
}
const spikeTurn = (t, off = 0) => Math.floor((t + off) / SPIKE_CYCLE)

export const glowSight = state => ((state.glowT ?? 0) > 0 ? GLOW.sight : 0)

const isFoe = e => e.maxHp !== undefined && e.hp > 0 && e.type !== 'npc'
const onCell = (who, e) => who.x === e.x && who.y === e.y

// What a dead foe leaves in a crypt, or null: a boss, somebody who rose
// already, a mimic and whatever the game cannot build again leave nothing.
export function bonesOf(state, e, canRise = () => true) {
  if (state.theme?.kind !== 'crypt' || e.maxHp === undefined || e.isBoss || e.risen || e.type === 'npc' || e.variant === 'mimic' || !canRise(e)) return null
  const spawn = { kind: e.type, hp: Math.max(1, Math.ceil(e.maxHp * RISE.life)) }
  if (e.variant) spawn.variant = e.variant
  return { type: 'bones', x: e.x, y: e.y, t: RISE.after, spawn }
}

// The cull's own call (game.js cullEntities): a dead foe leaves its bones once.
// A monster with a death pose stays in the list at 0 hp while the pose plays
// (systems/dying.js), and the frame culls again for as long as it is there.
export function leaveBones(state, e, canRise) {
  if (e.bonesLeft) return null
  const bones = bonesOf(state, e, canRise)
  if (bones) e.bonesLeft = true
  return bones
}

// What gets up when a mimic is opened: a foe on the chest's cell, carrying
// the chest's contents (it drops them where it dies: systems/drops.js carriedDrop).
export const wakeMimic = chest => ({ kind: 'monster', variant: 'mimic', x: chest.x, y: chest.y, loot: chest.contents })

export function tickDungeon(state, dt, api) {
  const kind = state.theme?.kind
  if (!kind) return
  state.dungeonT = (state.dungeonT ?? 0) + dt
  if (state.glowT > 0) { state.glowT = Math.max(0, state.glowT - dt); if (state.glowT === 0) api.say?.('glow-end') }
  const t = state.dungeonT, lead = state.player, party = api.members()
  const nearLead = e => Math.abs(e.x - lead.x) <= NEAR && Math.abs(e.y - lead.y) <= NEAR
  const add = [], gone = new Set()
  let foes = null
  // (`wide`: within that many cells of the cell's middle, by where a body stands, not which cell it counts as in)
  const under = (who, e, wide) => Math.hypot((who.px ?? (who.x + 0.5) * TILE_SIZE) - (e.x + 0.5) * TILE_SIZE, (who.py ?? (who.y + 0.5) * TILE_SIZE) - (e.y + 0.5) * TILE_SIZE) <= wide * TILE_SIZE
  const foesAt = (e, wide = 0) => (foes ??= state.entities.filter(isFoe)).filter(f => (wide ? under(f, e, wide) : onCell(f, e)))

  for (const e of state.entities) {
    if (e.type === 'spikes') {
      const frame = spikeFrame(t, e.off)
      if (frame === 2 && e.frame !== 2 && nearLead(e) && state.spikeCue !== `${e.off}:${spikeTurn(t, e.off)}`) {
        state.spikeCue = `${e.off}:${spikeTurn(t, e.off)}`          // (a band sounds once, not once a plate)
        api.sfx('spikes', e)
      }
      e.frame = frame
      if (frame !== 2 || !nearLead(e)) continue
      const turn = spikeTurn(t, e.off)
      if (onCell(lead, e) && lead.spiked !== turn && !lead.fainted) { lead.spiked = turn; api.hurtHero(lead, SPIKE_DAMAGE, e) }
      for (const f of foesAt(e)) if (f.spiked !== turn) { f.spiked = turn; api.hurtFoe(f, SPIKE_DAMAGE) }
    } else if (e.type === 'rockfall') {
      if (e.state === 'spent') continue
      if (e.state !== 'falling') {
        if (party.some(m => under(m, e, ROCK.reach))) { e.state = 'falling'; e.t = ROCK.fall; api.sfx('rock-crack', e) }
        continue
      }
      e.t -= dt
      if (e.t > 0) continue
      e.state = 'spent'
      api.sfx('rockfall', e)
      api.dust?.(e)
      if (!lead.fainted && under(lead, e, ROCK.wide)) api.hurtHero(lead, ROCK.hero, e)
      for (const f of foesAt(e, ROCK.wide)) api.hurtFoe(f, ROCK.foe)
    } else if (e.type === 'crystal') {
      if (e.broken || !party.some(m => onCell(m, e))) continue
      e.broken = true
      state.glowT = GLOW.time
      api.sfx('crystal-break', e)
      api.say?.('glow')
    } else if (e.type === 'tomb') {
      if (e.opened) continue
      e.stir = e.holds === 'dead' && under(lead, e, 2.5)
      if (!onCell(lead, e)) continue
      e.opened = true
      e.stir = false
      api.sfx('tomb-open', e)
      if (e.holds === 'dead') { add.push(...api.build([{ kind: 'monster', variant: 'medium', x: e.x, y: e.y }]).map(m => ({ ...m, risen: true }))); api.say?.('tomb-dead') }
      else add.push(...api.build([{ kind: 'floating_pickup', contents: api.loot(), x: e.x, y: e.y }]))
    } else if (e.type === 'bones') {
      if (party.some(m => onCell(m, e))) { gone.add(e); api.sfx('bones-scatter', e); continue }
      e.t -= dt
      e.rattle = e.t < RISE.rattle
      if (e.t > 0) continue
      gone.add(e)
      api.sfx('bones-rise', e)
      add.push(...api.build([{ ...e.spawn, x: e.x, y: e.y }]).map(m => ({ ...m, risen: true, dropped: true, lootDropped: true })))
    }
  }
  if (gone.size) state.entities = state.entities.filter(e => !gone.has(e))
  if (add.length) state.entities.push(...add)
}
