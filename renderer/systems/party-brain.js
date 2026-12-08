// The helpers' brain (the party of three): what a follower presses, one input
// record a frame (systems/hero-input.js), as the PvP bots' botInput does
// (renderer/pvp/bots.js). Pure: no `state`. Once a frame stepFollowers
// (systems/party-step.js) hands it the driven member, the party's field, the
// follower's slot and the frame's foes, and steps the follower through the
// hero's own step with the record it gets back. So a helper swings, shoots and
// raises its shield through the player's own code, and does nothing the
// record does not press: no consumable, no Blink, no swap, no talk, and no
// sprint in a fight.
//
// Whom: only a foe of the party that has noticed it or been struck and is
// opened (`engaged`): a helper never opens a fight, and story creatures, the city
// and villagers are the driven member's. Of those within PARTY.leash tiles of
// the driven member, the one nearest the helper, picked again every frame and
// never kept (a struck plain monster is replaced by a copy). A helper farther
// than the leash from the driven member, a frog, or one with no foe follows.
// The leash has a margin: a helper out of a fight takes one on only
// PARTY.leashBack inside it (both it and the foe), so it does not flick
// between the fight and the follow walk at the edge.
//
// How: each class keeps its band of distance from the foe (`band`) and must
// be lined up on it (`lined`): the Warrior within a swing's reach, the Archer
// 4 to 6 tiles off on the foe's row or column with a clear line, since every
// shot flies along a facing. Out of place it walks a path to a spot where it
// would be in place (`firingSpot`); in place it stands, faces the foe and
// presses what the hand it holds wants: a light blade or a bow on its
// cooldown, a charge blade let go at its full tier (never held to the
// overcharge), a longbow drawn full only at a foe that is not closing. It
// keeps a share of its tank back from the blade and the Blowpipe, raises a
// shield against a blow wound up in front of it, and struggles in a grip.
// The dragon boss is fought by its own rule (`fightDragon`, with
// systems/party-dragon.js): aimed at its neck from where it may stand,
// struck only when a blow would bite, and stepped away from.
//
// Its memory is plain data on the member, `member.fight` = { engaged, path,
// goal, repathT, struggleT, lastFoeDist }: whether it was in the fight last
// frame, the path and the tile it leads to (tiles, with no leading
// underscore, so the Wilds shift moves them with the member), seconds to the
// next path search and to the next struggle, and the foe's distance a frame
// ago (tiles). The search clock runs every frame, in or out of the fight;
// out of the fight the rest is dropped at once, and the record itself once
// that clock has run out, so stepping back into a fight never searches again
// sooner than PARTY.repath.
//
// No top-level calls into imported modules here: party-aim.js sits in an
// import cycle (factions.js → monsters.js → enemy-attack.js → party-aim.js),
// safe only while bindings are read at call time.
import { PARTY } from '../data/party.js'
import { TILE_SIZE as S } from './movement.js'
import { hasLineOfSight } from './entities.js'
import { findPath, passable } from './nav.js'
import { neutralInput } from './hero-input.js'
import { followInput, pushToward } from './party-follow.js'
import { foeOfParty, awake, opened } from './party-aim.js'
import { CHARGE, isChargeWeapon } from './melee.js'
import { DRAW_CHARGE } from './ranged.js'
import { playerBound } from './player-bind.js'
import { hasHands } from './hex.js'
import { heldShield, inBlockArc, BLOCK_HALF_ARC } from './shield.js'
import { spellFor } from './spells.js'
import { offhand } from './inventory.js'
import { GUST } from './magic.js'
import { neckAim, safeFrom, wouldBite, dodgeFrom } from './party-dragon.js'

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const tilesApart = (a, b) => Math.hypot(b.px - a.px, b.py - a.py) / S
const centre = t => t * S + S / 2
// The party's field at tile (x, y): path steps from the driven member's tile,
// Infinity off the grid or out of the field's reach.
const fieldAt = (nav, field, x, y) => x >= 0 && y >= 0 && x < nav.w && y < nav.h ? field.dist[y * nav.w + x] : Infinity
const freshFight = () => ({ engaged: false, path: null, goal: null, repathT: 0, struggleT: 0, lastFoeDist: null })
// path steps from the driven member within which a helper walks to fight
const inside = () => PARTY.leash - PARTY.leashBack

// Whether helpers may take `e` on: a living foe of the party (not the
// peaceful, a story creature, the city or a villager: party-aim.js
// foeOfParty) that has noticed the party or is in a fight with it (struck, or
// striking) and is opened (the driven member struck it, or it struck the
// party). A helper never opens a fight.
export const engaged = e => foeOfParty(e) && e.hp > 0 && awake(e) && opened(e)

// Where a foe is measured from: its own point, but the dragon boss (seven
// tiles from snout to tail) from its neck, where the helpers fight it.
const foeAt = e => e.type === 'dragon_boss' ? neckAim(e) : e

// The foe nearest `member` among those within `reach` tiles of the driven
// member (PARTY.leash unless the caller says less), or null. (The dragon by
// its neck: foeAt.)
export function pickFoe(member, lead, foes, reach = PARTY.leash) {
  let best = null, bestD = Infinity
  for (const e of foes) {
    const at = foeAt(e)
    if (tilesApart(at, lead) > reach) continue
    const d = tilesApart(member, at)
    if (d < bestD) { bestD = d; best = e }
  }
  return best
}

// How far from the foe `member` fights, in tiles: the Warrior within a
// swing's reach of it with a blade in hand (not the flute, which strikes
// nothing in a helper's hand), the Archer PARTY.keepMin to keepMax off, with
// a bow or without (the free shot). The Mage by the spell her wand casts
// (`spellBand`). Null when it does not fight from a band: an unarmed
// Warrior (there are no fists), the flute, and a Mage whose spell is the
// Ward, Blink or Trading Places.
export function band(member) {
  if (member.attackMode === 'melee') return member.weapon && !member.weapon.tune ? { min: 0, max: PARTY.swingReach } : null
  if (member.attackMode === 'ranged') return { min: PARTY.keepMin, max: PARTY.keepMax }
  if (member.attackMode === 'magic') return spellBand(spellFor(member))
  return null
}

// The band a spell is cast from, in tiles: a bolt like an arrow, a fireball
// never nearer than PARTY.blastSafe, a cone within four fifths of its tap
// tier's reach, the 3-tiles-ahead spells (the bramble, Call Lightning) from
// 3 tiles. The Ward, Blink and Trading Places have none.
export function spellBand(spell) {
  switch (spell.primitive) {
    case 'bolt':
      if (spell.id === 'swap') return null
      return { min: spell.id === 'fireball' ? Math.max(PARTY.keepMin, PARTY.blastSafe) : PARTY.keepMin, max: PARTY.keepMax }
    case 'cone': {
      const t = spell.tiers.tap
      return { min: 0, max: 0.8 * (t.reach ?? GUST.reach * t.mul) / S }
    }
    case 'zone': case 'module': return { min: 2.5, max: 3.5 }
    default: return null
  }
}

// The Mage's offhand wand, when its spell is a bolt or a cone: { spell, band }.
// A potion, food, a blade, a shield or any other wand is null: she presses
// nothing that is drunk, eaten or swung.
function offWand(member) {
  const off = offhand(member)
  if (off?.kind !== 'wand') return null
  const spell = spellFor(member, 'off')
  if (spell.primitive !== 'bolt' && spell.primitive !== 'cone') return null
  const b = spellBand(spell)
  return b ? { spell, band: b } : null
}

// Whether a blow, a shot or a spell from where `member` stands would meet
// `foe`: the Warrior within his band's reach in any direction; a cone (it
// sweeps the wedge it faces, wide enough for the larger axis) with a line of
// sight; the others within PARTY.align px of the foe's row or column, with a
// line of sight between their tiles. `spell` is the Mage's, the wand in hand
// unless the caller names the offhand's.
export function lined(member, foe, map, spell = member.attackMode === 'magic' ? spellFor(member) : null) {
  if (member.attackMode === 'melee') return tilesApart(member, foe) <= (band(member)?.max ?? PARTY.swingReach)
  const sight = hasLineOfSight(map, member.y, member.x, foe.y, foe.x)
  if (spell?.primitive === 'cone') return sight
  const onLine = Math.abs(member.px - foe.px) <= PARTY.align || Math.abs(member.py - foe.py) <= PARTY.align
  return onLine && sight
}

// The facing toward `foe`: the larger axis wins.
export function faceToward(member, foe) {
  const dx = foe.px - member.px, dy = foe.py - member.py
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'east' : 'west') : (dy >= 0 ? 'south' : 'north')
}

// The tile `member` makes for to fight `foe` from its band `b`: the
// Warrior's is the foe's own tile (with the party's `field`, only one at
// most PARTY.leash - PARTY.leashBack steps from the driven member by path,
// as below). Anyone else's is the passable tile on the foe's row or column,
// at a distance from the foe in the band, in a clear line to it (the search
// runs out from the foe and stops at the first tile that is not passable),
// nearest the member. Null when there is none.
// - The distance runs from the foe (in px: it need not stand mid-tile) to
//   the tile's middle along the line, and is kept a quarter tile
//   (PARTY.align) inside each end of the band, so a helper standing on the
//   spot, give or take its steering's dead zone, is inside the band.
// - With `map`, the line of sight is asked of the map too (a dune crest is
//   walked over but hides what is behind it).
// - With the party's `field`, only a tile at most PARTY.leash -
//   PARTY.leashBack steps from the driven member by path is taken: one the
//   helper can walk to, and where it stands inside the leash wherever the
//   driven member stands in its tile (else it would walk out past the
//   leash, be called back, and walk out again).
export function firingSpot(nav, member, foe, b, { map = null, field = null, safe = null } = {}) {
  if (member.attackMode === 'melee') {
    if (!safe) return field && !(fieldAt(nav, field, foe.x, foe.y) <= inside()) ? null : { x: foe.x, y: foe.y }
    return meleeSpot(nav, member, foe, b, field, safe)
  }
  const slack = PARTY.align / S
  let best = null, bestD = Infinity
  for (const [dx, dy] of STEPS) {
    for (let r = 1; r <= Math.ceil(b.max); r++) {
      const x = foe.x + dx * r, y = foe.y + dy * r
      if (!passable(nav, x, y, 1)) break
      const along = Math.abs(dx ? centre(x) - foe.px : centre(y) - foe.py) / S
      if (along < b.min + slack || along > b.max - slack) continue
      if (field && !(fieldAt(nav, field, x, y) <= inside())) continue
      if (safe && !safe(x, y)) continue
      if (map && !hasLineOfSight(map, y, x, foe.y, foe.x)) continue
      const d = Math.hypot(x - member.x, y - member.y)
      if (d < bestD) { bestD = d; best = { x, y } }
    }
  }
  return best
}

// With `safe` (the dragon: party-dragon.js safeFrom), the Warrior's spot is
// the passable tile within his reach of the foe's point that `safe` allows,
// nearest him (inside the party's field, as above), or null.
function meleeSpot(nav, member, foe, b, field, safe) {
  const r = Math.ceil(b.max)
  let best = null, bestD = Infinity
  for (let y = foe.y - r; y <= foe.y + r; y++) {
    for (let x = foe.x - r; x <= foe.x + r; x++) {
      if (!passable(nav, x, y, 1) || !safe(x, y)) continue
      if (Math.hypot(centre(x) - foe.px, centre(y) - foe.py) / S > b.max) continue
      if (field && !(fieldAt(nav, field, x, y) <= inside())) continue
      const d = Math.hypot(x - member.x, y - member.y)
      if (d < bestD) { bestD = d; best = { x, y } }
    }
  }
  return best
}

// The record for helper `member` this frame, whether it is to be set down
// beside the driven member `lead` instead (only on the follow walk), and
// whether it is in a fight. `view` = { nav, field, slot, foes, map }: the
// party's nav grid and field (systems/party.js partyField), its slot
// (party-follow.js slotTile), the frame's engaged foes, the map.
export function helperInput(member, lead, view, dt) {
  const { foes, map } = view
  // the search clock runs whatever the helper does, so no turn of events restarts it
  if (member.fight) member.fight.repathT -= dt
  // 1. held in a grip, it struggles, a press every PARTY.struggleEvery; frozen
  // solid (or bound any other way), it stands. No follow timer runs meanwhile.
  if (playerBound(member)) {
    const input = neutralInput()
    if (member.held) {
      const f = member.fight ??= freshFight()
      f.struggleT -= dt
      if (f.struggleT <= 0) { input.struggle = 1; f.struggleT = PARTY.struggleEvery }
    }
    return { input, seat: false, engaged: false }
  }
  // 2. a frog (it runs to the driven member), no foe, or past the leash: the
  // follow walk, with its set-down rules. In a fight the leash is
  // PARTY.leash; out of one, PARTY.leashBack less, for the helper and the foe.
  const reach = member.fight?.engaged ? PARTY.leash : PARTY.leash - PARTY.leashBack
  const foe = hasHands(member) && tilesApart(member, lead) <= reach ? pickFoe(member, lead, foes, reach) : null
  if (!foe) {
    standDown(member)
    const { input, seat } = followInput(member, lead, view, dt)
    // still no sprint while a foe of the party is inside the leash: it is a fight yet
    if (foes.some(e => tilesApart(foeAt(e), lead) <= PARTY.leash)) input.sprint = false
    return { input, seat, engaged: false }
  }
  // 3. the fight. The set-down rules sleep (the leash brings it back instead).
  member.follow = null
  const f = member.fight ??= freshFight()
  f.engaged = true
  const d = tilesApart(member, foe)
  const closing = f.lastFoeDist != null && d < f.lastFoeDist
  f.lastFoeDist = d
  const busy = input => ({ input, seat: false, engaged: true })
  if (foe.type === 'dragon_boss') return busy(fightDragon(member, lead, foe, view, dt, f, closing))
  // a blow wound up in front of it: the shield, facing the blow, and nothing else
  const shield = heldShield(member)
  const blow = shield ? windUpInFront(member, foes, shield) : null
  if (blow) {
    const input = neutralInput()
    input.off = true
    input.facing = faceToward(member, blow)
    return busy(input)
  }
  const b = band(member)
  const mage = member.attackMode === 'magic'
  const wand = mage ? offWand(member) : null
  // the offhand wand in place for its own spell: a pulse of the offhand press
  const offIn = !!wand && d >= wand.band.min && d <= wand.band.max && lined(member, foe, map, wand.spell)
  if (!b) {
    // the Ward goes up when a foe is beside her, once; otherwise she follows
    // (or, in place for her offhand wand, shoots it)
    if (mage && spellFor(member).primitive === 'ward' && !member.shell && d <= PARTY.wardNear) return busy(strike(member, foe, closing, offIn))
    if (offIn) return busy(strike(member, foe, closing, offIn, false))
    return busy(followAtWalk(member, lead, view, dt, foe))
  }
  if (d >= b.min && d <= b.max && lined(member, foe, map)) return busy(strike(member, foe, closing, offIn))
  return busy(walkTo(member, lead, foe, b, view, dt, f))
}

// Out of the fight: what the helper knew of its foe and the way there is
// dropped; the search clock is kept until it has run out, and the record
// with it.
function standDown(member) {
  const f = member.fight
  if (f?.repathT > 0) { f.engaged = false; f.path = null; f.goal = null; f.lastFoeDist = null }
  else member.fight = null
}

// The nearest foe winding up a blow within PARTY.shieldRange tiles of
// `member` and inside the arc its shield covers, or null.
function windUpInFront(member, foes, shield) {
  let best = null, bestD = Infinity
  for (const e of foes) {
    if (e.attack?.phase !== 'windup') continue
    const d = tilesApart(member, e)
    if (d <= PARTY.shieldRange && d < bestD && inBlockArc(member, e, shield.arc ?? BLOCK_HALF_ARC)) { bestD = d; best = e }
  }
  return best
}

// The follow walk's record in a fight: no set-down (its state is dropped
// again at once, so none of its timers run) and no sprint. Standing, it
// watches `foe` (faces it) instead of where the driven member looks, so a
// shield it holds is raised against a blow from whatever side it comes.
function followAtWalk(member, lead, view, dt, foe) {
  const { input } = followInput(member, lead, view, dt)
  member.follow = null
  input.sprint = false
  if (!input.move.x && !input.move.y) input.facing = faceToward(member, foe)
  return input
}

// In place: stand, face the foe, and press what the hand wants. Nothing is
// pressed while the fight code asks for a release (`needRelease`), or the
// ask would never end (hero-input.js brainRelease). Below PARTY.reserve of
// the tank the blade, the Blowpipe and every spell, which spend stamina,
// wait. The Mage's spell is a tap: pressed when it is ready and not already
// charging, so the next frame's no press lets it go below the full tier.
// `offIn`: her offhand wand is in place too, a pulse of the offhand press (on
// its own cooldown); `main` false leaves the main hand alone.
function strike(member, foe, closing, offIn = false, main = true) {
  const input = neutralInput()
  input.facing = faceToward(member, foe)
  const spent = (member.stamina ?? 0) < PARTY.reserve * member.maxStamina
  const mage = member.attackMode === 'magic'
  const tires = mage || member.attackMode === 'melee' || !!member.ranged?.breath
  if (mage) {
    input.attack = main && !member.needRelease && !member.charging && (member.magicCooldown ?? 0) <= 0 && !spent
    input.offPress = offIn && !spent && (member.offCooldown ?? 0) <= 0 ? 1 : 0
    return input
  }
  input.attack = !member.needRelease && pressed(member, closing) && !(spent && tires)
  return input
}

// Whether the hand `member` holds wants the attack held this frame: a charge
// blade until its full tier (the frame it reaches it, the release swings
// that tier); a longbow until its full draw, and not even that at a foe
// closing in (it is loosed at once, a tap); anything else always, on its own
// cooldown.
function pressed(member, closing) {
  const c = member.charging
  if (member.attackMode === 'melee') {
    const wt = member.weapon.weaponType
    return isChargeWeapon(wt) ? !c || c.t < CHARGE[wt].full : true
  }
  if (member.ranged?.draw) return !c || (c.t < DRAW_CHARGE.full && !closing)
  return true
}

// Out of place: walk toward the spot to fight from, at a walk. A new path
// every PARTY.repath seconds, and never more often (the frame's budget); the
// goal's tile is found again every frame, and when it has moved more than a
// tile from where the path leads, that path is dropped and the helper heads
// straight for the new spot until the next search. With no spot, or no way
// to it inside the party's field, the helper keeps by the driven member; so
// it does with a path that runs farther out than PARTY.leash -
// PARTY.leashBack steps from the driven member (or than where the helper
// stands, if that is farther), which would take it past the leash, call it
// back and send it out again.
function walkTo(member, lead, foe, b, view, dt, f, safe = null) {
  const { nav, field, map } = view
  const goal = firingSpot(nav, member, foe, b, { map, field, safe })
  if (!goal) return followAtWalk(member, lead, view, dt, foe)
  if (f.goal && Math.max(Math.abs(f.goal.x - goal.x), Math.abs(f.goal.y - goal.y)) > 1) { f.path = []; f.goal = goal }
  if (f.repathT <= 0) {
    const from = fieldAt(nav, field, member.x, member.y)
    const reach = Number.isFinite(from) && Number.isFinite(fieldAt(nav, field, goal.x, goal.y))
    f.path = reach ? findPath(nav, member.x, member.y, goal.x, goal.y, 1) : null
    const out = Math.max(inside(), from)
    if (f.path?.some(t => fieldAt(nav, field, t.x, t.y) > out)) f.path = null
    f.goal = goal
    f.repathT = PARTY.repath
  }
  if (!f.path) return followAtWalk(member, lead, view, dt, foe)
  // the tiles already reached come off the front of the path
  const at = f.path.findIndex(t => t.x === member.x && t.y === member.y)
  if (at >= 0) f.path.splice(0, at + 1)
  const [tx, ty] = f.path.length ? [centre(f.path[0].x), centre(f.path[0].y)] : aimPoint(foe, goal)
  const input = neutralInput()
  const { move, facing } = pushToward(member, tx, ty)
  input.move = move
  input.facing = facing
  return input
}

// Where the last stretch to `goal` steers, in px: onto the foe's own row (or
// column) at the spot's middle, so the helper ends lined up on it wherever
// it stands in its tile; for the Warrior (whose goal is the foe's tile), at
// the foe itself.
function aimPoint(foe, goal) {
  if (goal.x === foe.x && goal.y === foe.y) return [foe.px, foe.py]
  if (goal.y === foe.y) return [centre(goal.x), foe.py]
  if (goal.x === foe.x) return [foe.px, centre(goal.y)]
  return [centre(goal.x), centre(goal.y)]
}

// The dragon boss (systems/party-dragon.js). Out of its way first: a step
// across a bite or the fire, back from a swipe, out of the lane, the tail,
// the wings or the landing ring (at a run). Then to a spot it may stand on,
// in its band of the neck's point and lined up on it, and there the attack
// only when a blow from it would bite (busy with another member, or open).
// A Mage with no bolt in either hand (the Gust, the Ward…) does it no harm:
// she keeps clear of it (`keepClear`) and only steps out of its way.
function fightDragon(member, lead, dragon, view, dt, f, closing) {
  const key = member.attackMode
  const aim = neckAim(dragon)
  const away = dodgeFrom(member, dragon, key)
  if (away) {
    const input = neutralInput()
    input.move = pushToward(member, member.px + away.x * 2 * S, member.py + away.y * 2 * S).move
    input.facing = faceToward(member, aim)
    input.sprint = true
    f.path = null
    return input
  }
  const mage = member.attackMode === 'magic'
  const wand = mage ? offWand(member) : null
  const bolt = !mage || spellFor(member).primitive === 'bolt'
  const offBolt = wand?.spell.primitive === 'bolt'
  const b = bolt ? band(member) : null
  const safe = safeFrom(dragon, member)
  if (!b && !offBolt) return keepClear(member, lead, aim, view, dt, safe)
  const d = tilesApart(member, aim)
  const here = safe(member.x, member.y)
  const offIn = offBolt && here && d >= wand.band.min && d <= wand.band.max && lined(member, aim, view.map, wand.spell)
  const mainIn = !!b && here && d >= b.min && d <= b.max && lined(member, aim, view.map)
  if (mainIn || offIn) {
    const input = strike(member, aim, closing, offIn, mainIn)
    if (!wouldBite(dragon, key)) { input.attack = false; input.offPress = 0 }
    return input
  }
  return walkTo(member, lead, aim, b ?? wand.band, view, dt, f, safe)
}

// Out of the dragon's way: on a tile `safe` allows she stands and watches its
// neck; off one, she walks to the nearest such tile within PARTY.leash steps
// of the driven member by path (the party's field), or keeps by the driven
// member when there is none.
function keepClear(member, lead, aim, view, dt, safe) {
  const { nav, field } = view
  if (safe(member.x, member.y)) {
    const input = neutralInput()
    input.facing = faceToward(member, aim)
    return input
  }
  let best = null, bestD = Infinity
  for (let y = member.y - 5; y <= member.y + 5; y++) {
    for (let x = member.x - 5; x <= member.x + 5; x++) {
      if (!passable(nav, x, y, 1) || !safe(x, y) || !(fieldAt(nav, field, x, y) <= inside())) continue
      const d = Math.hypot(x - member.x, y - member.y)
      if (d < bestD) { bestD = d; best = { x, y } }
    }
  }
  if (!best) return followAtWalk(member, lead, view, dt, aim)
  const input = neutralInput()
  input.move = pushToward(member, centre(best.x), centre(best.y)).move
  input.facing = faceToward(member, aim)
  return input
}
