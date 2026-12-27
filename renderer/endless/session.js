// An endless land in the running game: the glue between land.js, which knows
// the land, and the game's state. It is entered like a cave (systems/cave.js):
// the world outside is set aside whole, so the save, a defeat and the clock treat
// it as they treat any such place. Unlike a cave it is never kept: it is another
// land at every visit. No DOM and no game.js import; game.js hands in its own
// buildEntities.
//
//   state.cave.land    the land, whose map is the state's
//   state.cave.stairs  the cell of the door his way home leads to, now
//
// There are two ways in and out. By a door like a cave's, with a word about it:
// enterLand, and systems/cave.js restoreSurface. Or without noticing (the cove:
// crossing.js): crossOver and crossBack, where he and all that is under way about
// him go on on the other side from where they are.
import { makeLand, comeIn, runThrough, step, startOf, doorOf, leadsTo, keyOf, stockDue, tierOf, FORGET_THINGS, REACH } from './land.js'
import { woods } from './woods.js'
import { stepsBehind } from './crossing.js'
import { gateOf, landing } from './cove.js'
import { buildCaveState } from '../systems/cave.js'
import { isWalkable, weaponContents, TILE } from '../systems/entities.js'
import { canEquipBelt } from '../systems/inventory.js'
import { followerKeys, seatFollower } from '../systems/party.js'
import { tileVersion } from '../systems/tile-dirty.js'
import { dropNav } from '../systems/nav.js'
import { shiftState } from '../wilds/shift.js'
import { lootDepthFor, PIECE } from '../wilds/layout.js'

// What grows in each kind of endless land that has a door, by the name its
// entrance carries (`endless`). Another land is another ground of the same shape:
// see woods.js.
export const GROUNDS = { woods }

// Out of doors one sees this far, as in the Wilds, and a hood that sees in the
// dark further, but never past where the land changes (land.js REACH).
const SIGHT = 14
export const landSight = bonus => Math.min(REACH, SIGHT + bonus)
// Whether all that a view of w by h CSS px shows holds still. A phone or a
// tablet has no fog of war out of doors (game.js wildsFog); a touch screen
// larger than this has one here, or the wood would be seen to move.
const CELL = 32
export const holdsStill = (w, h) => Math.max(w, h) <= 2 * REACH * CELL

// (one in the bag counts if he could take it up: an Axe needs Heavy steel)
const canFell = player => !!(player.weapon?.chop || player.belt?.chop || player.inventory?.some(i => i.payload?.chop && canEquipBelt(player, i).ok))
// A hatchet lying at map cell (x, y), as buildEntities takes it.
export const hatchetAt = (x, y) => ({ kind: 'floating_pickup', x, y, contents: { type: 'weapon', ...weaponContents('hatchet') } })
export const wantsHatchet = player => !canFell(player)

const people = (land, state, buildEntities) => buildEntities(stockDue(land), land.map, lootDepthFor(tierOf(land)))

// The state inside: `entrance` { x, y, label, endless } on the map of `state`.
// `seed`: the land's. A hero with nothing to fell a tree with finds a hatchet
// by the door, or he could go nowhere.
export function enterLand(state, entrance, { seed, buildEntities }) {
  const land = makeLand(GROUNDS[entrance.endless], seed), start = startOf(land)
  const entities = people(land, state, buildEntities)
  if (wantsHatchet(state.player)) entities.push(...buildEntities([hatchetAt(start.x + 1, start.y - 1)], land.map, 1))
  const inside = buildCaveState(state, { ...entrance, caveDepth: state.level }, { map: land.map, entities, playerSpawn: start, exit: doorOf(land), theme: state.theme })
  inside.cave.land = land
  inside.cave.had = outsideNow(inside)
  return inside
}

// ---- over and back ---------------------------------------------------------------
// What goes on on the other side: he, his party, what was said, what is in the
// air or on the ground.
const HIS = ['player', 'party', 'feedback', 'blinkTrail', 'flash', 'shake']
const UNDER_WAY = ['projectiles', 'fireZones', 'zones', 'lightning', 'strikes', 'shockwaves', 'hitEffects', 'arcs']

// `to` with all that of `from`, and with `entities` besides its own, everything
// (dx, dy) cells over from where it was.
function carry(from, to, entities, dx, dy) {
  const moving = { entities }
  for (const k of HIS) moving[k] = from[k]
  for (const k of UNDER_WAY) moving[k] = from[k] ?? []
  shiftState(moving, dx, dy)
  return { ...to, ...moving, entities: [...to.entities, ...moving.entities] }
}

// The land behind the cove's gap is made while he comes near it, a step a frame:
// at once it would be a stutter as he goes over. Call it every frame outside;
// `seed()` gives a new land's seed. It waits on the state, { view, steps, land },
// and goes when he does.
const NEAR = 9, GONE = 16    // cells from its gate
const whereBehind = (state, cove, endless, at, { world, seed, view }) =>
  ({ cove, endless, at, map: state.map, X0: world.origin.wx * PIECE, Y0: world.origin.wy * PIECE, view, seed, scenery: world.seed })
export function makeAhead(state, { world, seed, view }) {
  const { x, y } = state.player, off = cove => { const gate = gateOf(cove); return Math.max(Math.abs(x - gate.x), Math.abs(y - gate.y)) }
  const cove = state.coves.find(c => off(c) <= GONE)
  if (!cove || state.ahead && !isFor(state.ahead, view)) delete state.ahead
  if (!cove || (!state.ahead && off(cove) > NEAR)) return
  state.ahead ??= { view, steps: stepsBehind(whereBehind(state, cove, 'plains', gateOf(cove), { world, seed: seed(), view })), land: null }
  if (!state.ahead.land) state.ahead.land = state.ahead.steps.next().value ?? null
}
const isFor = (ahead, view) => ahead.view.w === view.w && ahead.view.h === view.h

// He has stepped onto ground of the cove outside: `cove` and `endless` as cove.js
// coveAt has them. The state in the land behind it, the map he was on, and how far
// everything on it moved, for the caller's tile cache: { state, was, dx, dy }.
// `view`: half his screen, in cells (crossing.js landBehind).
export function crossOver(state, { cove, endless }, { world, seed, buildEntities, view }) {
  const { map, player, ahead } = state, where = whereBehind(state, cove, endless, { x: player.x, y: player.y }, { world, seed, view }), { X0, Y0 } = where
  const land = endless === 'plains' && ahead && isFor(ahead, view) ? comeIn(ahead.land ?? runThrough(ahead.steps), X0 + player.x, Y0 + player.y) : runThrough(stepsBehind(where))
  // the world as he leaves it, with a likeness of him; he himself goes over
  const surface = { ...state, player: { ...player } }
  delete surface.ahead
  for (const k of UNDER_WAY) surface[k] = []
  const open = (x, y) => map[y]?.[x]?.tile === TILE.FLOOR
  const inside = buildCaveState(surface, { ...(landing(cove, player.x, player.y, open)), label: cove.label, caveDepth: state.level }, { map: land.map, entities: [], playerSpawn: startOf(land), exit: doorOf(land), theme: state.theme })
  Object.assign(inside.cave, { land, X0, Y0 })
  inside.cave.had = outsideNow(inside)
  // (his track from the last time, as far as it is to be seen out here: crossBack)
  if (land.track) for (const [key, t] of state.trodden ?? []) land.track.set(key, { ...t })
  const dx = X0 - land.ox, dy = Y0 - land.oy
  // (and what he remembers of the ground on his screen, though some of it is other ground in here)
  const wide = Math.ceil(view.w) + 1, high = Math.ceil(view.h) + 1
  for (let y = player.y - high; y <= player.y + high; y++) for (let x = player.x - wide; x <= player.x + wide; x++) if (map[y]?.[x]?.explored) land.map[y + dy][x + dx].explored = true
  const over = carry(state, inside, [], dx, dy)
  bringOutside(over, land.door)
  // (of the land's own only those off his screen: nobody comes up before his eyes)
  over.entities.push(...people(land, over, buildEntities).filter(e => !onScreen(player, view, e.x, e.y)))
  return { state: over, was: map, dx, dy }
}
const onScreen = (hero, view, x, y) => Math.abs(x - hero.x) <= view.w + 1 && Math.abs(y - hero.y) <= view.h + 1

// The same the other way: the state outside again, or null if where he stands
// leads nowhere, or to a door like a cave's.
export function crossBack(state, { view }) {
  const { land, surface, X0, Y0 } = state.cave, { player } = state, to = leadsTo(land, player.x, player.y)
  if (!to) return null
  // whoever stands on ground that is out there as well comes along, the land's own too
  const door = land.doors.find(d => standsAt(land, d, player)), along = state.entities.filter(e => standsAt(land, door, e))
  const dx = to.X - X0 - player.x, dy = to.Y - Y0 - player.y
  sendHome(state, state.entities.filter(e => !along.includes(e)), { dx, dy, view })
  for (const e of along) delete e._outside
  const strays = followerKeys(state).filter(k => !standsAt(land, door, state.party.members[k])), back = carry(state, surface, along, dx, dy)
  // his track lies on that ground as well: world cell -> what land.js has of it
  if (land.track) {
    const { X, Y, form: { home } } = door
    back.trodden = new Map([...land.track.values()].filter(t => copyAt(land, door, t.X - land.ox, t.Y - land.oy))
      .map(t => ({ ...t, X: t.X - X + home.X, Y: t.Y - Y + home.Y })).map(t => [keyOf(t.X, t.Y), t]))
  }
  // (his felling may have opened ground outside: systems/nav.js keeps what can be walked, and may
  // be at work on it still, if the window had just moved when he went over)
  dropNav(back.map)
  const keys = followerKeys(back)
  for (const k of strays) seatFollower(back, k, keys.indexOf(k), keys.length)
  return { state: back, was: state.map, dx, dy }
}

// ---- who stands outside -----------------------------------------------------------
// A door that is a copy of the world outside has whoever stands there about it,
// himself and no likeness: he is taken from the surface that was set aside while
// the door is near, and put back when it is not, or when the hero is out. What is
// slain at the door is so slain outside, and nobody is lost by being left behind.
// (The people of a tale or a town keep to the world's own places: they stay there.)
const isNear = (hero, x, y, most = FORGET_THINGS) => Math.max(Math.abs(x - hero.x), Math.abs(y - hero.y)) <= most
const goesAlong = e => e.taleKey === undefined && e.cityKey === undefined && e.type !== 'echo'
const copyAt = (land, door, x, y) => { const key = keyOf(x + land.ox, y + land.oy); return door.keys.has(key) && !!land.laid.get(key)?.cell }
const standsAt = (land, door, e) => copyAt(land, door, e.x, e.y)
// how far a cell of the world outside lies from its copy at `door`, on the maps
const apart = ({ land, X0, Y0 }, door) => ({ dx: door.X - door.form.home.X + X0 - land.ox, dy: door.Y - door.form.home.Y + Y0 - land.oy })

function bringOutside(state, door) {
  if (!door.form.home) return
  const { cave } = state, { land, surface } = cave, { dx, dy } = apart(cave, door)
  const come = surface.entities.filter(e => goesAlong(e) && isNear(state.player, e.x + dx, e.y + dy) && copyAt(land, door, e.x + dx, e.y + dy))
  if (!come.length) return
  surface.entities = surface.entities.filter(e => !come.includes(e))
  for (const e of come) e._outside = { at: [e.x, e.y, e.px, e.py], door }
  shiftState({ entities: come }, dx, dy)
  state.entities.push(...come)
}
// Puts those of `list` who belong outside back where they stood there; the land's
// own are dropped. (All of them, with no list given: he leaves by a door like a
// cave's, or wakes somewhere else.) `over`: he steps out just now, { dx, dy } cells over,
// with half his screen in `view`. Whoever ran after him and would come up on that
// is behind him still, as near to where it was as there is open ground off it.
export function sendHome(state, list = state.entities, over = null) {
  const { cave, player } = state, going = list.filter(e => e._outside)
  state.entities = state.entities.filter(e => !list.includes(e))
  for (const e of going) {
    const { at: [x, y, px, py], door } = e._outside, { dx, dy } = apart(cave, door), hero = over && { x: player.x + over.dx, y: player.y + over.dy }
    const aside = hero && e.maxHp !== undefined && onScreen(hero, over.view, x, y) && offScreen(cave.surface.map, hero, over.view, e.x + over.dx, e.y + over.dy)
    shiftState({ entities: [e] }, -dx, -dy)
    Object.assign(e, aside || { x, y, px, py })
    delete e._outside
    cave.surface.entities.push(e)
  }
}
// The middle of the open cell off his screen that is nearest to (x, y), within WIDE cells of him.
const WIDE = 48
function offScreen(map, hero, view, x, y) {
  let best = null, least = Infinity
  for (let cy = hero.y - WIDE; cy <= hero.y + WIDE; cy++) for (let cx = hero.x - WIDE; cx <= hero.x + WIDE; cx++) {
    const c = map[cy]?.[cx], far = Math.hypot(cx - x, cy - y)
    if (c && far < least && !onScreen(hero, view, cx, cy) && isWalkable(c.tile, c)) { least = far; best = { x: cx, y: cy, px: (cx + 0.5) * CELL, py: (cy + 0.5) * CELL } }
  }
  return best
}

// Whether the world outside is another than when this was last asked: somebody of it
// was slain in here, something of it taken, or a tree of it felled. (To save it is a
// look at all of it: game.js persistRun.)
const outsideNow = ({ entities, cave: { land, surface } }) => `${surface.entities.length + entities.filter(e => e._outside).length}:${land.cuts}`
export function outsideChanged(state) {
  const now = outsideNow(state), changed = now !== state.cave.had
  state.cave.had = now
  return changed
}

// ---- once a frame -----------------------------------------------------------------
// When all else is done. Null, or, when the land was laid anew round the hero,
// how everything on it moved, { dx, dy } in cells, and the map it moved from
// (`was`), for the caller's tile cache. `fog`: whether there is any fog of war
// (land.js step).
export function tickLand(state, { buildEntities, fog = true }) {
  const { land } = state.cave, { player } = state
  const now = `${player.x},${player.y},${tileVersion(state.map)}`
  if (land.tickedAt === now) return null
  const was = state.map
  const moved = step(land, player.x, player.y, { fog })
  if (moved) {
    state.map = land.map
    shiftState(state, moved.dx, moved.dy)
    // What stood on forgotten land went with it, and so did whatever is far off. And
    // whoever came in by a door that is gone now goes home, once he is out of sight.
    const stays = e => isNear(player, e.x, e.y) && isWalkable(land.map[e.y]?.[e.x]?.tile, land.map[e.y]?.[e.x])
      && (!e._outside || land.doors.includes(e._outside.door) || isNear(player, e.x, e.y, REACH))
    sendHome(state, state.entities.filter(e => !stays(e)))
    for (const door of new Set([land.door, ...land.doors])) bringOutside(state, door)
    state.entities.push(...people(land, state, buildEntities))
  }
  state.cave.stairs = doorOf(land)
  land.tickedAt = `${player.x},${player.y},${tileVersion(state.map)}`
  return moved && { ...moved, was }
}

// Here a tree falls every second and a log is picked up with it, and a save
// at each cost a phone a frame or more: what he carries is saved once every
// SAVE_EVERY seconds there is something new, and on the way out (game.js).
const SAVE_EVERY = 5
export function noteUnsaved(state) { state.cave.unsaved = true }
export function saveDue(state, delta) {
  const { cave } = state
  cave.sinceSave = (cave.sinceSave ?? SAVE_EVERY) + delta
  if (!cave.unsaved || cave.sinceSave < SAVE_EVERY) return false
  cave.unsaved = false
  cave.sinceSave = 0
  return true
}

// What is said when he comes out: how far he had gone, and how far it was home.
// Of a plain that never was anything but what he saw, nothing (null).
const PACES = 30
export function leaveLine(state) {
  const { farthest, back, folds, track } = state.cave.land
  if (track) return folds ? `You walked ${Math.round(farthest)} paces out onto the plain, and ${Math.round(back)} home.` : null
  if (farthest < PACES) return 'You step back out of the trees.'
  return `You walked ${Math.round(farthest)} paces into the wood. It let you out in ${back}.`
}
