// A land without end on a short tether. The hero may walk out through it for
// as long as he likes, and the way home is never more than about four phone
// screens. It is not a big map: it is a small one that keeps only what it
// must, and makes up the rest behind his back.
//
//   marks    A mark is made where the hero stands each time he is more than
//            REACH cells from the last one. The square round a mark is what
//            this file calls a patch: about a phone's screen each way from its
//            middle, wherever his trail went and whatever its shape.
//   memory   Of all he has changed, only what lies in the patches of the last
//            two marks (`here`, `before`) and on the way home is kept (`laid`).
//            The rest goes back to what grows there (`ground.grow`).
//   tether   If the way home is longer than TETHER steps when a mark is made,
//            all of it past those two patches is forgotten with the rest, and
//            a new way is laid from where his own trail leaves them, with a
//            new door at its end, so that the whole of it is TETHER again. A
//            door he is still close to stays where it is as well, for he may
//            be looking at it: every door is a way out.
//
// So a step out is a step, and a step home is worth as many as it must be.
// Three things always hold (test/endless-land.test.js): there is a way home
// on open ground from wherever he has walked to; nothing within REACH of him
// ever changes, and what lies farther is off a phone's screen, or dark
// (session.js holdsStill); and what is kept does not grow with how far he
// has gone.
//
// Near the door none of this happens: while the way home is no longer than
// the tether it is the very trail he cut.
//
// What grows there is the ground's (woods.js): grow, cut, trodden, grass,
// settle, natural and clearings, things, and its door. World cells are (X, Y)
// without bound; map cells (x, y) are 0..SIZE-1 of the piece of land that is
// laid out round him, which the game walks on as on any map. Pure but for the
// map it lays: no DOM, no game state.
import { hashInt, mulberry32 } from '../wilds/rand.js'
import { cellOf } from '../wilds/piece.js'
import { isWalkable } from '../systems/entities.js'
import { markTileDirty } from '../systems/tile-dirty.js'
import { wayShapes } from './way.js'

export const SIZE = 224          // cells a side of the map: whole chunks of the tile cache (render/tile-layer.js)
export const REACH = 24          // cells from a mark to the edge of its patch, and the most anybody sees here
export const TETHER = 96         // steps home when a mark is made; REACH + 1 more just before the next
const CHUNK = 16
// Kept a cell past REACH: a tree set right beside one that changed (ground.settle)
// is then still out of sight.
const KEEP = REACH + 1
const LEAST_WAY = 30             // the fewest steps of a new way, however long his own trail winds
const CUT_REACH = 5              // how far round the hero cells are looked over for new cuts
const CLEAR = 2                  // cells of trees left between a way home and any clearing
// Clearings are peopled this far round a mark. He goes REACH + 1 from it before
// the next and sees REACH: nothing turns up where he can see it.
const STOCK = 2 * REACH + 2
const TIER_STEPS = 160           // steps out to each toughness past the first

const HEADINGS = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]
const HALF = 0x2000000           // a world cell as one number: 2^25 cells each way
const keyOf = (X, Y) => (X + HALF) * 2 * HALF + Y + HALF
const cheb = (m, X, Y) => Math.max(Math.abs(X - m.X), Math.abs(Y - m.Y))
const chunkAlign = v => Math.round(v / CHUNK) * CHUNK
const walkable = c => !!c && isWalkable(c.tile, c)

export function makeLand(ground, seed) {
  const { door } = ground
  const start = { X: door.start.dx, Y: door.start.dy }
  const land = {
    ground, seed,
    map: null, ox: 0, oy: 0,                      // map cell (0, 0) is world cell (ox, oy)
    doors: [],                                    // { X, Y }: one, and now and then one more he has not left far behind yet
    door: null,                                   // the one of them the way home leads to
    here: start, before: start,
    laid: new Map(),                              // key -> { X, Y, skin, overlay, walk }: every cell that is not as it grows
    shut: new Map(),                              // id -> clearing: grown over, for a way home runs by it
    stocked: new Set(),                           // ids of the clearings that have been peopled
    home: 0, out: 0,                              // steps home, and steps out as he walked them
    farthest: 0, back: 0,                         // the most `out` has been, and `home` then
    folds: 0,                                     // how many times a new way home was laid
  }
  layDoor(land, { X: 0, Y: 0 })
  shutBeside(land, [], () => false)
  layMap(land, null, [])
  return land
}

const inMap = (land, X, Y) => ({ x: X - land.ox, y: Y - land.oy })
export const doorOf = land => inMap(land, land.door.X, land.door.Y)
export const startOf = land => inMap(land, land.door.X + land.ground.door.start.dx, land.door.Y + land.ground.door.start.dy)
export const tierOf = land => Math.min(4, 1 + Math.floor(land.out / TIER_STEPS))

// ---- what lies where ----------------------------------------------------------
const isShut = (land, X, Y) => land.shut.size > 0 && land.shut.has(land.ground.natural(land.seed, X, Y))
function lay(land, X, Y) {
  const { ground, seed, laid } = land, l = laid.get(keyOf(X, Y))
  return l ? cellOf(l.skin ?? ground.grass(seed, X, Y), l.overlay, l.walk) : ground.grow(seed, X, Y, isShut(land, X, Y))
}
// Is (X, Y) open as things stand, on the map or off it?
const isOpen = (land, X, Y) => land.laid.get(keyOf(X, Y))?.walk ?? (land.ground.natural(land.seed, X, Y) !== null && !isShut(land, X, Y))

// The map laid out round `here`: the cells it already had, but for the
// `changed` ones, and new land where it had none. `kept(X, Y)`: where what he
// has seen stays seen; elsewhere it is dark again (null: leave all as it is).
function layMap(land, kept, changed) {
  const { ground, here, map: old, ox: wasX, oy: wasY } = land
  const ox = chunkAlign(here.X - SIZE / 2), oy = chunkAlign(here.Y - SIZE / 2)
  const map = new Array(SIZE), fresh = [], darkened = new Set()
  land.ox = ox; land.oy = oy
  for (let y = 0; y < SIZE; y++) {
    const row = map[y] = new Array(SIZE), from = old?.[y + oy - wasY]
    for (let x = 0; x < SIZE; x++) {
      const c = from?.[x + ox - wasX]
      if (!c) { row[x] = lay(land, x + ox, y + oy); fresh.push(x, y); continue }
      row[x] = c
      if (kept && c.explored && !kept(x + ox, y + oy)) { c.explored = c.visible = false; darkened.add((y >> 4) * SIZE + (x >> 4)) }
    }
  }
  for (const key of changed) {
    const X = Math.floor(key / (2 * HALF)) - HALF, Y = key % (2 * HALF) - HALF, x = X - ox, y = Y - oy
    if (!(x >= 0 && y >= 0 && x < SIZE && y < SIZE)) continue
    map[y][x] = lay(land, X, Y)
    markTileDirty(map, x, y)
    fresh.push(x, y)
  }
  // a tall tree that lost its other half is set right, on either side of what is new
  for (let i = 0; i < fresh.length; i += 2) for (let y = fresh[i + 1] - 1; y <= fresh[i + 1] + 1; y++)
    if (map[y] && ground.settle(map, fresh[i], y)) markTileDirty(map, fresh[i], y)
  for (const c of darkened) markTileDirty(map, (c % SIZE) << 4, Math.floor(c / SIZE) << 4)
  land.map = map
  return { dx: wasX - ox, dy: wasY - oy }
}

const cellsOf = (land, door) => land.ground.door.cells.map(c => ({ ...c, X: door.X + c.dx, Y: door.Y + c.dy }))
function layDoor(land, at) {
  land.doors.push(land.door = at)
  for (const { X, Y, skin, overlay, walk } of cellsOf(land, at)) land.laid.set(keyOf(X, Y), { X, Y, skin, overlay, walk })
}
// Does any of a door's ground lie within `r` cells of a mark? And of another door's?
const reaches = (land, door, m, r) => {
  const { box } = land.ground.door
  return door.X + box.x0 <= m.X + r && door.X + box.x1 >= m.X - r && door.Y + box.y0 <= m.Y + r && door.Y + box.y1 >= m.Y - r
}
const inBox = (land, door, X, Y) => {
  const { box } = land.ground.door
  return X >= door.X + box.x0 && X <= door.X + box.x1 && Y >= door.Y + box.y0 && Y <= door.Y + box.y1
}
const overlap = (land, a, b) => { const { box } = land.ground.door; return Math.abs(a.X - b.X) <= box.x1 - box.x0 && Math.abs(a.Y - b.Y) <= box.y1 - box.y0 }

// ---- the way home -------------------------------------------------------------
// The map cells from (x, y) to the nearest door, both ends included: the
// shortest way over open ground, or null. With `trees`, through as few closed
// cells as can be, for a hero who has leapt over some; that way there always is.
const scratch = new Int32Array(SIZE * SIZE)
function wayFrom(land, x, y, trees = false) {
  const { map } = land, from = y * SIZE + x
  const goals = new Set(land.doors.map(d => { const { x, y } = inMap(land, d.X, d.Y); return x >= 0 && y >= 0 && x < SIZE && y < SIZE ? y * SIZE + x : -1 }))
  scratch.fill(-1)
  scratch[from] = from
  // (the cells to go on from, those reached through one more tree each time after the rest)
  for (let now = [from], later = []; now.length; now = later, later = []) for (let n = 0; n < now.length; n++) {
    const i = now[n], cx = i % SIZE, cy = (i - cx) / SIZE
    if (goals.has(i)) {
      const path = []
      for (let at = i; ; at = scratch[at]) { path.push({ x: at % SIZE, y: Math.floor(at / SIZE) }); if (at === from) return path.reverse() }
    }
    for (const [, dx, dy] of HEADINGS) {
      const nx = cx + dx, ny = cy + dy, j = ny * SIZE + nx
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || scratch[j] !== -1) continue
      const open = walkable(map[ny][nx])
      if (!open && !trees) continue
      scratch[j] = i
      ;(open ? now : later).push(j)
    }
  }
  return null
}

// Clearings beside the way `cells` or a door grow over, and those that had
// for the last one open again; one he may have seen part of stays as it is
// there. Returns the keys of the cells that changed.
function shutBeside(land, cells, kept) {
  const { ground, seed, doors, laid } = land, { box } = ground.door
  const near = c => doors.some(d => reaches(land, d, c, c.r + 1)) || cells.some(w => cheb(w, c.X, c.Y) <= c.r + CLEAR)
  const xs = [...doors.flatMap(d => [d.X + box.x0, d.X + box.x1]), ...cells.map(c => c.X)], ys = [...doors.flatMap(d => [d.Y + box.y0, d.Y + box.y1]), ...cells.map(c => c.Y)]
  const next = new Map(ground.clearings(seed, Math.min(...xs) - CLEAR, Math.min(...ys) - CLEAR, Math.max(...xs) + CLEAR, Math.max(...ys) + CLEAR).filter(near).map(c => [c.id, c]))
  const floor = function* (c) {
    for (let Y = c.Y - c.r; Y <= c.Y + c.r; Y++) for (let X = c.X - c.r; X <= c.X + c.r; X++) if (ground.natural(seed, X, Y) === c.id) yield [X, Y]
  }
  for (const [id, c] of land.shut) if (!next.has(id) && [...floor(c)].some(([X, Y]) => kept(X, Y))) next.set(id, c)
  const changed = []
  for (const [id, c] of next) if (!land.shut.has(id)) {
    land.stocked.delete(id)
    for (const [X, Y] of floor(c)) {
      const key = keyOf(X, Y)
      if (laid.has(key)) continue
      if (kept(X, Y)) laid.set(key, { X, Y, skin: null, overlay: null, walk: true })
      else changed.push(key)
    }
  }
  for (const [id, c] of land.shut) if (!next.has(id)) for (const [X, Y] of floor(c)) if (!laid.has(keyOf(X, Y))) changed.push(keyOf(X, Y))
  land.shut = next
  return changed
}

// How ragged his trail is where it is still remembered: the cells he has cut
// beside it, to a cell of it. An axe swung wide leaves two or more, one that
// takes only the tree ahead next to none.
function raggedness(land, trail) {
  const { laid } = land, on = new Set(trail.map(c => keyOf(c.X, c.Y))), beside = new Set()
  let cut = 0
  for (const { X, Y } of trail) {
    if (!laid.get(keyOf(X, Y))) continue
    cut++
    for (const [, dx, dy] of HEADINGS) { const key = keyOf(X + dx, Y + dy); if (!on.has(key) && laid.get(key)?.walk) beside.add(key) }
  }
  return cut ? Math.min(2, beside.size / cut) : 0
}

// Widens the way `cells`, `rest` steps from the end of them home, by as many
// cells beside it as his own trail has. None may save him a step: a cell goes
// in only where the ones it joins are no more than two steps apart.
function roughen(land, cells, rest, ragged, rng) {
  const { here, before, laid, doors } = land
  const home = new Map(cells.map((c, i) => [keyOf(c.X, c.Y), rest + cells.length - 1 - i])), more = []
  for (const c of cells) for (const [, dx, dy] of HEADINGS) {
    const X = c.X + dx, Y = c.Y + dy, key = keyOf(X, Y)
    if (home.has(key) || rng() >= ragged / 2) continue
    if (cheb(here, X, Y) <= KEEP + 1 || cheb(before, X, Y) <= KEEP + 1 || doors.some(d => inBox(land, d, X, Y))) continue
    const joins = HEADINGS.map(([, ex, ey]) => home.get(keyOf(X + ex, Y + ey))).filter(n => n !== undefined)
    if (Math.max(...joins) - Math.min(...joins) > 2) continue
    home.set(key, Math.min(...joins) + 1)
    laid.set(key, { X, Y, ...land.ground.cut(land.seed, X, Y) })
    more.push({ X, Y })
  }
  return more
}

// A new way of `steps` steps to a new door, from `b`, the first cell of his
// trail outside the two patches, on from `a`, the last inside. Straight on
// from there it never meets either patch, and it winds to the side away from
// the one that may lie along it, so it is all out of his sight. `ragged`: as
// his own trail is (raggedness). Returns the cells it was laid on.
function layWay(land, a, b, steps, ragged) {
  const { ground, seed, here, before, doors } = land
  const fx = b.X - a.X, fy = b.Y - a.Y
  const [heading] = HEADINGS.find(([, dx, dy]) => dx === fx && dy === fy)
  const gate = ground.door.gates[heading]
  const beside = cheb(here, a.X, a.Y) <= KEEP ? before : here
  const across = fx ? b.Y - beside.Y : b.X - beside.X, turn = across < 0 ? -1 : 1
  const at = (f, s) => ({ X: b.X + fx * f + (fx ? 0 : turn * s), Y: b.Y + fy * f + (fx ? turn * s : 0) })
  const doorAt = shape => { const e = at(shape.cells.at(-1).f, shape.cells.at(-1).s); return { X: e.X - gate.dx, Y: e.Y - gate.dy } }
  // out of both patches, and off the ground of a door that stays
  const unseen = d => ![here, before].some(m => reaches(land, d, m, KEEP))
  const free = s => !doors.some(d => overlap(land, d, doorAt(s)) || s.cells.some(c => { const { X, Y } = at(c.f, c.s); return inBox(land, d, X, Y) }))
  const rng = mulberry32(hashInt(seed, b.X, b.Y, 8200 + land.folds))
  const shapes = wayShapes(steps - gate.steps, rng)
  const aside = shape => shape.cells.at(-1).s
  const shape = shapes.find(s => unseen(doorAt(s)) && free(s)) ?? shapes.find(s => unseen(doorAt(s))) ?? shapes.sort((p, q) => aside(q) - aside(p))[0]
  const cells = shape.cells.map(c => at(c.f, c.s))
  for (const { X, Y } of cells) land.laid.set(keyOf(X, Y), { X, Y, ...ground.cut(seed, X, Y) })
  layDoor(land, doorAt(shape))
  land.folds++
  return [...cells, ...roughen(land, cells, gate.steps, ragged, rng)]
}

// A mark where the hero stands, at map cell (x, y): what is in neither patch
// now is forgotten, all but the way home, and that is laid anew if it is
// longer than the tether.
function mark(land, x, y, way, fog) {
  const { laid } = land
  land.before = land.here
  land.here = { X: land.ox + x, Y: land.oy + y }
  const marks = [land.here, land.before]
  const kept = (X, Y) => marks.some(m => cheb(m, X, Y) <= KEEP)
  const trail = (way ?? wayFrom(land, x, y, true)).map(c => ({ X: land.ox + c.x, Y: land.oy + c.y }))
  const leaves = trail.findIndex(c => !kept(c.X, c.Y)), steps = Math.max(LEAST_WAY, TETHER - leaves)
  // (where his own trail winds so much inside the patches that a new way would be no shorter, the old one stays)
  const fold = leaves > 0 && trail.length - 1 > Math.max(TETHER, leaves + steps)

  // a door goes when none of it is near any more, unless the way home still leads there
  const end = trail.at(-1)
  land.doors = land.doors.filter(d => marks.some(m => reaches(land, d, m, KEEP)) || (!fold && d.X === end.X && d.Y === end.Y))
  const stays = new Set(land.doors.flatMap(d => cellsOf(land, d).map(c => keyOf(c.X, c.Y))))
  // (the way home and what is cut beside it)
  if (!fold) for (const { X, Y } of trail) { stays.add(keyOf(X, Y)); for (const [, dx, dy] of HEADINGS) stays.add(keyOf(X + dx, Y + dy)) }
  const ragged = fold ? raggedness(land, trail.slice(0, leaves)) : 0
  const changed = new Set()
  for (const [key, l] of laid) if (!kept(l.X, l.Y) && !stays.has(key)) { laid.delete(key); changed.add(key) }
  if (fold) {
    const cells = layWay(land, trail[leaves - 1], trail[leaves], steps, ragged)
    for (const c of cells) changed.add(keyOf(c.X, c.Y))
    for (const c of cellsOf(land, land.door)) changed.add(keyOf(c.X, c.Y))
    for (const key of shutBeside(land, cells, kept)) changed.add(key)
  } else {
    // (over trees he leapt, the way home is opened once they are out of sight)
    for (const { X, Y } of trail) if (!kept(X, Y) && !isOpen(land, X, Y)) { laid.set(keyOf(X, Y), { X, Y, ...land.ground.cut(land.seed, X, Y) }); changed.add(keyOf(X, Y)) }
  }
  return layMap(land, fog ? kept : null, changed)
}

// ---- walking it ------------------------------------------------------------------
// Cells opened since he last stood somewhere, by his axe or whatever else: they
// are earth from now on, and kept as long as they are near.
function noteCuts(land, x, y) {
  const { map, laid, ground, seed, ox, oy } = land
  let any = false
  for (let cy = Math.max(0, y - CUT_REACH); cy <= Math.min(SIZE - 1, y + CUT_REACH); cy++) for (let cx = Math.max(0, x - CUT_REACH); cx <= Math.min(SIZE - 1, x + CUT_REACH); cx++) {
    const c = map[cy][cx], X = cx + ox, Y = cy + oy
    if (!walkable(c) || isOpen(land, X, Y)) continue
    c.skin = ground.trodden(seed, X, Y)
    laid.set(keyOf(X, Y), { X, Y, skin: c.skin, overlay: c.overlay ?? null, walk: true })
    markTileDirty(map, cx, cy)
    any = true
  }
  // (nav.js keeps what can be walked on the map: whoever follows him must find the new cut)
  if (any) map._nav = map._navWard = null
}

// The door the way home leads to.
function takeDoor(land, way) {
  const X = way.at(-1).x + land.ox, Y = way.at(-1).y + land.oy
  land.door = land.doors.find(d => d.X === X && d.Y === Y)
}

// The hero stands at map cell (x, y), or a cell by him was opened. Null, or,
// when a mark was made, { dx, dy }: `land.map` is a new map, and everything on
// the old one stands that many cells over on it. `fog`: whether land he has
// left behind goes dark (not where there is no fog of war).
export function step(land, x, y, { fog = true } = {}) {
  noteCuts(land, x, y)
  const way = wayFrom(land, x, y)
  if (way) {
    const home = way.length - 1
    takeDoor(land, way)
    // a step out counts as one; a step home, as many as the way out was longer
    land.out = home >= land.home ? land.out + home - land.home : land.out * home / land.home
    land.home = home
    if (land.out > land.farthest) { land.farthest = land.out; land.back = home }
  }
  if (cheb(land.here, land.ox + x, land.oy + y) <= REACH) return null
  const moved = mark(land, x, y, way, fog)
  const now = wayFrom(land, x + moved.dx, y + moved.dy)
  if (now) {
    takeDoor(land, now)
    if (land.farthest === land.out) land.back = now.length - 1
    land.home = now.length - 1
  }
  return moved
}

// The things of every clearing that has come near enough since the last mark
// to be peopled, at map cells (x, y). A clearing left far behind is forgotten,
// and peopled anew if he ever comes back.
export function stockDue(land) {
  const { ground, seed, here, stocked, shut } = land
  const round = r => ground.clearings(seed, here.X - r, here.Y - r, here.X + r, here.Y + r)
  const near = new Set(round(STOCK + REACH).map(c => c.id))
  for (const id of stocked) if (!near.has(id)) stocked.delete(id)
  const out = []
  for (const c of round(STOCK)) {
    if (stocked.has(c.id) || shut.has(c.id)) continue
    stocked.add(c.id)
    for (const { X, Y, ...thing } of ground.things(seed, c, tierOf(land))) out.push({ ...thing, x: X - land.ox, y: Y - land.oy })
  }
  return out
}
// Past this far from the hero's mark nothing that moves is kept.
export const FORGET_THINGS = STOCK + REACH
