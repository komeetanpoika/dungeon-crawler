// Rantarapu, the shore crab of the Kalevanlinna map's strand: it lies buried in the sand under a few bubbles, digs
// itself out when somebody comes near, walks up slowly, and takes hold.
//
// Its claws warn before they close: they stand up for `warn` seconds, clicking, over the tile the hero stood on as
// they rose, and close on that tile. Whoever has left it goes free, and the claws are stuck in the sand a while; so
// they are when a shield stops them. Whoever is caught is hurt at once, cannot walk, is hurt once more when `hold`
// seconds are over, and then let go. Any blow at the crab opens its claws, whoever strikes, and so does whatever
// stuns, roots, freezes or puts it to sleep. No two of them hold the same person. That is all it can do: it has no
// weapon of the game's.
//
// A hold carries the old crab's marks (systems/crab.js), by which the party's code knows one (party-aim.js, party.js):
// `e.grabState` is 'grabbing', and the held one's `grabbed` is set in every frame. While the claws are only up it is
// 'raised'. A stunned foe's step ends before its hook (game.js stepFoe, which wipes the mark), so whoever finds
// it gone here opens the claws.
//
// The def is `driver: 'hook'` so that a buried one runs no brain. Out of the sand the enemy brain moves it
// (`e.brainDriven`) and this runs after it, so "pinned" means undoing the frame's movement. Pure: no browser imports.
//
//   e.claws       { state: 'buried' | 'digging' | 'out' | 'up' | 'hold' | 'stuck' | 'burying', t, cd, lost, hp, at, who, anchor }
//                 (`hp`: its health at the last frame; `at`: the tile aimed at; `who`: the class key of whom it holds)
//   e.sink        how far it is in the sand, 1 to 0
//   e.channels    for its drawing: `claws`, rising under 1 while they are up and 1 closed; `stuck`; `at`, where they
//                 reach, in px from its middle
import { CREATURE_HIT, CREATURE_UPDATE } from '../creatures.js'
import { tuningOf } from '../monsters.js'
import { hasLineOfSight } from '../entities.js'
import { homing } from '../brain.js'
import { damagePlayer } from '../player-damage.js'
import { startKnockback } from '../knockback.js'
import { shatterBonus } from '../status.js'
import { partyBodies, keyOf } from '../party.js'
import { sfx } from '../sfx.js'

const S = 32
const LOOK = 7             // tiles: nobody nearer than this, and it digs in again after a while
const HOLDS = 1.6          // tiles: whoever is farther off than this is held no more
const AFTER_MISS = 0.5     // s from the claws coming loose to their next rise
const SAND = ['dry', 'wet', 'shoal']   // the grounds it digs in (data/strand-beds.js)

export const TUNING_SCHEMA = [
  { key: 'wake', label: 'Wake distance', group: 'buried', type: 'range', min: 1, max: 10, step: 0.5, default: 5, hint: 'tiles: anybody this near rouses a buried one' },
  { key: 'dig', label: 'Digging', group: 'buried', type: 'range', min: 0.1, max: 2, step: 0.05, default: 0.6, hint: 'seconds out of the sand, and into it' },
  { key: 'rebury', label: 'Digs in after', group: 'buried', type: 'range', min: 1, max: 30, step: 0.5, default: 4, hint: 'seconds with nobody near' },
  { key: 'reach', label: 'Claws rise within', group: 'claws', type: 'range', min: 0.6, max: 3, step: 0.05, default: 1.3, hint: 'tiles' },
  { key: 'warn', label: 'Claws up for', group: 'claws', type: 'range', min: 0.1, max: 2, step: 0.05, default: 0.5, hint: 'seconds before they close' },
  { key: 'snapR', label: 'Closes on', group: 'claws', type: 'range', min: 0.3, max: 1.5, step: 0.05, default: 0.7, hint: 'tiles round the middle of the tile aimed at' },
  { key: 'dmg', label: 'Damage as they close', group: 'claws', type: 'range', min: 0, max: 4, step: 1, default: 1 },
  { key: 'hold', label: 'Holds for', group: 'claws', type: 'range', min: 0.2, max: 4, step: 0.1, default: 1.2, hint: 'seconds' },
  { key: 'squeeze', label: 'Damage at the end', group: 'claws', type: 'range', min: 0, max: 4, step: 1, default: 1 },
  { key: 'stuck', label: 'Stuck after a miss', group: 'claws', type: 'range', min: 0.2, max: 4, step: 0.1, default: 1, hint: 'seconds' },
  { key: 'again', label: 'Rests after a hold', group: 'claws', type: 'range', min: 0.5, max: 10, step: 0.5, default: 3, hint: 'seconds' },
]

const apart = (e, b) => Math.hypot(b.px - e.px, b.py - e.py) / S
const canBeCaught = b => !!b && b.hp > 0 && !b.fainted && !b.riding
const anyNear = (e, state, tiles) => partyBodies(state).some(b => canBeCaught(b) && apart(e, b) <= tiles)
const onSand = (e, state) => { const { bed, skin } = state.map[e.y]?.[e.x] ?? {}; return bed ? SAND.includes(bed) : !/^ow_grass/.test(skin ?? '') }
// whether another of them has him already
const taken = (e, state, who) => state.entities.some(o => o !== e && o.hp > 0 && o.grabState === 'grabbing' && o.claws?.who === who)

function ensure(e, state) {
  if (e.claws) return e.claws
  const buried = onSand(e, state)
  e.spellOpen = true
  e.sink = buried ? 1 : 0
  e.brainDriven = !buried
  return e.claws = { state: buried ? 'buried' : 'out', t: 0, cd: 0, lost: 0, hp: e.hp, at: null, who: undefined, anchor: null }
}
function pin(e, m) {
  m.anchor ??= { px: e.px, py: e.py, x: e.x, y: e.y }
  Object.assign(e, m.anchor)
}
function rouse(e, m, state) {
  m.state = 'digging'
  e.inCombat = true
  sfx(state, 'sink', { px: e.px, py: e.py })
}
// It walks again, and its claws rise no sooner than in `cd` seconds.
function open(e, m, cd) {
  Object.assign(m, { state: 'out', t: 0, cd, lost: 0, anchor: null })
  Object.assign(e, { grabState: null, channels: null, sink: 0, brainDriven: true })
}
// Where the claws are for its drawing, and that it looks there.
function show(e, claws, x, y, stuck = 0) {
  const at = { x: x - e.px, y: y - e.py }
  e.channels = { claws, stuck, at }
  if (e.pose) e.pose.facing = Math.atan2(at.y, at.x)
}

export function update(e, state, delta) {
  const T = tuningOf(e.type), m = ensure(e, state), { player } = state, hurt = e.hp < m.hp
  m.hp = e.hp
  m.cd = Math.max(0, m.cd - delta)

  if (m.state === 'buried' || m.state === 'digging' || m.state === 'burying') {
    e.brainDriven = false
    pin(e, m)
    if (m.state === 'digging') {
      e.sink = Math.max(0, e.sink - delta / T.dig)
      if (e.sink === 0) open(e, m, 0)
    } else if (hurt || e.knockback || anyNear(e, state, T.wake)) rouse(e, m, state)
    else if (m.state === 'burying' && (e.sink = Math.min(1, e.sink + delta / T.dig)) === 1) m.state = 'buried'
    return
  }

  if (m.state === 'stuck') {
    pin(e, m)
    if ((m.t += delta) >= T.stuck) open(e, m, AFTER_MISS)
    return
  }

  if (m.state === 'up') {
    pin(e, m)
    // (stunned meanwhile, or rooted)
    if (e.grabState !== 'raised' || e.rootTimer > 0) return open(e, m, T.again)
    const x = m.at.x * S + S / 2, y = m.at.y * S + S / 2, who = keyOf(state, player)
    show(e, Math.min(0.95, (m.t += delta) / T.warn), x, y)
    if (m.t < T.warn) return
    sfx(state, 'crab-snap', { px: e.px, py: e.py })
    m.t = 0
    const caught = canBeCaught(player) && Math.hypot(player.px - x, player.py - y) <= T.snapR * S && !taken(e, state, who) &&
      damagePlayer(state, T.dmg, 'hit', { px: e.px, py: e.py })
    if (!caught) { m.state = 'stuck'; e.grabState = null; show(e, 0, x, y, 1); return }
    m.state = 'hold'; m.who = who
    e.grabState = 'grabbing'
    show(e, 1, player.px, player.py)
    player.grabbed = true
    return
  }

  if (m.state === 'hold') {
    pin(e, m)
    // struck, stunned, rooted; or he has fallen, is somewhere else, or it goes for another by now
    if (hurt || e.grabState !== 'grabbing' || e.rootTimer > 0 || !canBeCaught(player) || apart(e, player) > HOLDS || keyOf(state, player) !== m.who) return open(e, m, T.again)
    player.grabbed = true
    show(e, 1, player.px, player.py)
    if ((m.t += delta) < T.hold) return
    // (no armour helps against it, and no shield: he cannot raise one)
    damagePlayer(state, T.squeeze, 'dot', { px: e.px, py: e.py })
    return open(e, m, T.again)
  }

  // out: the brain has moved it this frame
  if (m.cd <= 0 && !homing(e) && !(e.rootTimer > 0) && canBeCaught(player) && apart(e, player) <= T.reach &&
      hasLineOfSight(state.map, e.y, e.x, player.y, player.x) && !taken(e, state, keyOf(state, player))) {
    Object.assign(m, { state: 'up', t: 0, at: { x: player.x, y: player.y }, anchor: null })
    e.grabState = 'raised'
    e.inCombat = true
    pin(e, m)
    sfx(state, 'crab-click', { px: e.px, py: e.py })
    return
  }
  m.lost = anyNear(e, state, LOOK) ? 0 : m.lost + delta
  if (m.lost < T.rebury || !onSand(e, state) || e.knockback) return
  Object.assign(m, { state: 'burying', anchor: null })
  Object.assign(e, { brainDriven: false, inCombat: false })
  // (its brain stands still from here on: left hunting it would be a foe of the party's fight for ever, brain.js noticed)
  if (e.ai && !homing(e)) Object.assign(e.ai, { mode: 'patrol', lastSeen: null, giveUp: 0 })
}

// A blow always lands; what it opens or rouses the next step sees by the health that is gone. One that walks about, or
// holds somebody, is shoved back by a blade as any monster is (`opts.knockback`, px).
export function hit(e, state, dmg, opts = {}) {
  const m = ensure(e, state)
  e.hp -= dmg + shatterBonus(e)
  e.inCombat = true
  if (e.hp <= 0) sfx(state, 'crab-crack', { px: e.px, py: e.py })
  else if ((m.state === 'out' || m.state === 'hold') && opts.knockback > 0 && state.player) startKnockback(e, e.px - state.player.px, e.py - state.player.py, opts.knockback)
  return { entity: e, absorbed: false, cue: 'melee-hit' }
}

export function debugState(e) {
  const m = e.claws
  return m ? `${m.state} cd ${m.cd.toFixed(1)} lost ${m.lost.toFixed(1)}` : '-'
}
// Bench overlay: where it wakes, and where its claws rise.
export function debugDraw(ctx, e, S) {
  const T = tuningOf(e.type)
  for (const [r, colour] of [[T.wake, '#ffe14a'], [T.reach, '#ff5a3a']]) {
    ctx.strokeStyle = colour
    ctx.beginPath(); ctx.arc(0, 0, r * S, 0, Math.PI * 2); ctx.stroke()
  }
}

CREATURE_UPDATE.rantarapu = update
CREATURE_HIT.rantarapu = hit
