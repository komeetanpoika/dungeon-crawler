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
// Three things always hold (test/endless-land.test.js, endless-plains.test.js):
// there is a way home on open ground from wherever he has walked to; nothing
// within REACH of him ever changes, and what lies farther is off a phone's
// screen, or dark (session.js holdsStill); and what is kept does not grow with
// how far he has gone.
//
// Near the door none of this happens: while the way home is no longer than
// the tether it is the very trail he made.
//
// There are two kinds of ground. In the wood (woods.js) one goes only where one
// has cut, and the way home is over what is open. On the plain (plains.js) one
// goes anywhere (`tracks`): there his trail is the track he trod (`track`), and
// the way home is along it. But he need not keep to it, so there may be other doors
// than the one it leads to (`others`). One he could walk to across the plain
// within the tether stays where it is. And whoever turns back and makes for where
// he came in, with no eye for any track, would walk for ever: so for as long as he
// heads that way there is a door before him.
//
// A door is a place { X, Y } and a form: its cells about that place, those that
// lead out of the land among them (`out`). The first may be of another form than
// the ground's own (`ground.door`), which every later one is of. A form may be
// made of the cells of another map, the world he came from (crossing.js): each
// such cell is laid as a copy of the one it stands for (`cell`), and where it
// leads out it leads to that one (form.home: leadsTo).
//
// World cells are (X, Y) without bound; map cells (x, y) are 0..SIZE-1 of the
// piece of land that is laid out round him, which the game walks on as on any
// map. Pure but for the map it lays: no DOM, no game state.
import { hash, hashInt, mulberry32 } from '../wilds/rand.js'
import { cellOf } from '../wilds/piece.js'
import { isWalkable } from '../systems/entities.js'
import { markTileDirty } from '../systems/tile-dirty.js'
import { countFelling } from '../systems/lumber.js'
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
export const keyOf = (X, Y) => (X + HALF) * 2 * HALF + Y + HALF
const cheb = (m, X, Y) => Math.max(Math.abs(X - m.X), Math.abs(Y - m.Y))
const chunkAlign = v => Math.round(v / CHUNK) * CHUNK
const walkable = c => !!c && isWalkable(c.tile, c)

// `door`: the first one, { X, Y, form }, if not the ground's own at (0, 0).
// `start`: the world cell he comes in at, if not where that door says.
// `scenery`: the seed its pictures are drawn by, if not its own (where he sees the
// land he came from go on into this one: scenery/place.js).
export const makeLand = (...args) => runThrough(landSteps(...args))
// The same a step at a time, for a land made ahead of need: some thirty of them.
export function runThrough(steps) { for (;;) { const { done, value } = steps.next(); if (done) return value } }
export function* landSteps(ground, seed, { door = { X: 0, Y: 0, form: ground.door }, start = null, scenery = seed } = {}) {
  const at = start ?? { X: door.X + door.form.start.dx, Y: door.Y + door.form.start.dy }
  const land = {
    ground, seed, scenery,
    map: null, ox: 0, oy: 0,                      // map cell (0, 0) is world cell (ox, oy)
    doors: [],                                    // { X, Y, form, keys }: one, and now and then one more he has not left far behind yet
    door: null, exit: null,                       // the one the way home leads to, and the cell of it that is the way out
    start: at, here: at, before: at,
    laid: new Map(),                              // key -> { X, Y, skin, overlay, walk, ... }: every cell that is not as it grows
    track: ground.tracks ? new Map() : null,      // key -> { X, Y, fx, fy, to }: every cell he trod, which way he was going, and the sides he went over (treadFrom)
    trod: null,                                   // the last of them
    asked: null,                                  // where he stood when it was last worked out how far it is home (step)
    shut: new Map(),                              // id -> clearing: grown over, for a way home runs by it
    stocked: new Set(),                           // ids of the clearings that have been peopled
    home: 0, out: 0,                              // steps home, and steps out as he walked them
    farthest: 0, back: 0,                         // the most `out` has been, and `home` then (on the plain: how far he has walked since)
    others: [],                                   // on the plain, the doors that stay besides the one his track leads to, { door, cells: a way to it }
    folds: 0,                                     // how many times a new way home was laid
    cuts: 0,                                      // how many trees of the world outside he has felled from in here
  }
  layDoor(land, door, true)
  openStart(land)
  land.exit = cellsOf(door).filter(c => c.out).reduce((a, b) => cheb(b, at.X, at.Y) < cheb(a, at.X, at.Y) ? b : a)
  if (!land.track) shutBeside(land, [], () => false)
  yield
  yield* layMapSteps(land, null, [])
  return land
}
// (he may come in where a tree stands: by a leap over the trees of the cove)
function openStart(land) {
  const { ground, seed, start: { X, Y } } = land
  if (!isOpen(land, X, Y)) land.laid.set(keyOf(X, Y), { X, Y, ...ground.cut(seed, X, Y) })
}
// A land made ahead: now he comes in, at world cell (X, Y). What its first door is
// a copy of may have changed since.
export function comeIn(land, X, Y) {
  land.start = land.here = land.before = { X, Y }
  const copies = [...land.laid.values()].filter(l => l.cell)
  for (const l of copies) l.walk = walkable(l.cell)
  openStart(land)
  for (const c of [...copies, land.start]) land.map[c.Y - land.oy][c.X - land.ox] = lay(land, c.X, c.Y)
  return land
}

const inMap = (land, X, Y) => ({ x: X - land.ox, y: Y - land.oy })
export const doorOf = land => inMap(land, land.exit.X, land.exit.Y)
export const startOf = land => inMap(land, land.start.X, land.start.Y)
export const tierOf = land => Math.min(4, 1 + Math.floor(land.out / TIER_STEPS))

// ---- what lies where ----------------------------------------------------------
const isShut = (land, X, Y) => land.shut.size > 0 && land.shut.has(land.ground.natural(land.seed, X, Y))
function lay(land, X, Y) {
  const { ground, seed, laid } = land, l = laid.get(keyOf(X, Y))
  if (!l) return ground.grow(seed, X, Y, isShut(land, X, Y))
  const c = l.cell ? { ...l.cell, copied: true } : cellOf(l.skin ?? ground.grass(seed, X, Y), l.overlay, l.walk)
  // (a copy of what he sees now is as seen as that is, and lies where it does; one
  // laid out of his sight is not seen yet, and is dressed as the place it stands for)
  if (l.cell && !l.seen) Object.assign(c, { explored: false, visible: false, place: l.place })
  if (l.out) c.wayOut = true
  if (l.keeps) c.keeps = true
  return c
}
// Is (X, Y) open as things stand, on the map or off it?
const isOpen = (land, X, Y) => land.laid.get(keyOf(X, Y))?.walk ?? (land.ground.natural(land.seed, X, Y) !== null && !isShut(land, X, Y))

// The map laid out round `here`: the cells it already had, but for the
// `changed` ones, and new land where it had none. `kept(X, Y)`: where what he
// has seen stays seen; elsewhere it is dark again (null: leave all as it is).
// Returns how far all of it moved, { dx, dy } in cells.
const layMap = (...args) => runThrough(layMapSteps(...args))
const ROWS_A_STEP = 8
function* layMapSteps(land, kept, changed) {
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
    if (y % ROWS_A_STEP === ROWS_A_STEP - 1) yield
  }
  for (const key of changed) {
    const X = Math.floor(key / (2 * HALF)) - HALF, Y = key % (2 * HALF) - HALF, x = X - ox, y = Y - oy
    if (!(x >= 0 && y >= 0 && x < SIZE && y < SIZE)) continue
    map[y][x] = lay(land, X, Y)
    markTileDirty(map, x, y)
    fresh.push(x, y)
  }
  // a tall tree that lost its other half is set right, on either side of what is new (a copy stays as it is)
  for (let i = 0; i < fresh.length; i += 2) {
    for (let y = fresh[i + 1] - 1; y <= fresh[i + 1] + 1; y++)
      if (map[y] && !map[y][fresh[i]].copied && ground.settle(map, fresh[i], y) && old) markTileDirty(map, fresh[i], y)
    if (i % (2 * ROWS_A_STEP * SIZE) === 0) yield
  }
  for (const c of darkened) markTileDirty(map, (c % SIZE) << 4, Math.floor(c / SIZE) << 4)
  land.map = map
  return { dx: wasX - ox, dy: wasY - oy }
}

// ---- doors ----------------------------------------------------------------------
// (a copy is open if the cell it stands for is now)
const cellsOf = door => door.form.cells.map(({ dx, dy, ...c }) => ({ ...c, ...(c.cell && { walk: walkable(c.cell) }), X: door.X + dx, Y: door.Y + dy }))
function layDoor(land, { X, Y, form }, seen = false) {
  const door = { X, Y, form, keys: new Set() }
  const { home } = form
  for (const c of cellsOf(door)) {
    const key = keyOf(c.X, c.Y)
    land.laid.set(key, { ...c, seen, ...(c.cell && { place: { X: c.X - X + home.X, Y: c.Y - Y + home.Y } }) })
    door.keys.add(key)
  }
  land.doors.push(land.door = door)
}
// The world cell of the map a door was copied from that map cell (x, y) leads out
// to; null for one that does not lead out, or by a door that is no copy.
export function leadsTo(land, x, y) {
  const X = x + land.ox, Y = y + land.oy, key = keyOf(X, Y)
  if (!land.laid.get(key)?.out) return null
  const door = land.doors.find(d => d.keys.has(key)), home = door?.form.home
  return home ? { X: X - door.X + home.X, Y: Y - door.Y + home.Y } : null
}
// Does any of a door's ground lie within `r` cells of a mark? And over another door's?
const reaches = ({ X, Y, form: { box } }, m, r) => X + box.x0 <= m.X + r && X + box.x1 >= m.X - r && Y + box.y0 <= m.Y + r && Y + box.y1 >= m.Y - r
const inBox = ({ X, Y, form: { box } }, x, y) => x >= X + box.x0 && x <= X + box.x1 && y >= Y + box.y0 && y <= Y + box.y1
const overlap = (a, b) => a.X + a.form.box.x0 <= b.X + b.form.box.x1 && a.X + a.form.box.x1 >= b.X + b.form.box.x0
  && a.Y + a.form.box.y0 <= b.Y + b.form.box.y1 && a.Y + a.form.box.y1 >= b.Y + b.form.box.y0

// ---- the way home -------------------------------------------------------------
// Is map cell (x, y) one a way home may go by? What is open; on the plain, what
// is trodden, and a door's own floor.
function passes(land, x, y) {
  if (!walkable(land.map[y][x])) return false
  if (!land.track) return true
  const key = keyOf(x + land.ox, y + land.oy)
  return land.track.has(key) || !!land.laid.get(key)?.walk
}

// How far it is to walk a trail (cells side by side): a pace to a cell, and on
// the plain, where he goes slantwise over a corner, the slant and not both its sides.
const slants = (a, b, c) => (b.X - a.X) * (c.X - b.X) + (b.Y - a.Y) * (c.Y - b.Y) === 0
function paces(land, trail) {
  if (!land.track) return trail.length - 1
  let n = 0
  for (let i = 1; i < trail.length; i++) if (trail[i + 1] && slants(trail[i - 1], trail[i], trail[i + 1])) { n += Math.SQRT2; i++ } else n++
  return n
}
const inWorld = (land, way) => way.map(({ x, y }) => ({ X: x + land.ox, Y: y + land.oy }))

// The map cells from (x, y) to the nearest way out, both ends included: the
// shortest way, or null. With `leaps`, through as few cells that are no way as
// can be, for a hero who has leapt over some.
const scratch = new Int32Array(SIZE * SIZE)
const pathTo = (i, from) => { const path = []; for (let at = i; ; at = scratch[at]) { path.push({ x: at % SIZE, y: Math.floor(at / SIZE) }); if (at === from) return path.reverse() } }
function wayFrom(land, x, y, leaps = false) {
  const { map } = land, from = y * SIZE + x
  scratch.fill(-1)
  scratch[from] = from
  // (the cells to go on from, those reached through one more leap each time after the rest)
  for (let now = [from], later = []; now.length; now = later, later = []) for (let n = 0; n < now.length; n++) {
    const i = now[n], cx = i % SIZE, cy = (i - cx) / SIZE
    if (map[cy][cx].wayOut) return pathTo(i, from)
    for (const [, dx, dy] of HEADINGS) {
      const nx = cx + dx, ny = cy + dy, j = ny * SIZE + nx
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || scratch[j] !== -1) continue
      const way = passes(land, nx, ny)
      if (!way && !leaps) continue
      scratch[j] = i
      ;(way ? now : later).push(j)
    }
  }
  return null
}

// The same on the plain for one who walks across it as he likes: by his track
// rather than beside it (a cell he has not trodden counts for UNTRODDEN).
const UNTRODDEN = 3, FEW = 4
function acrossFrom(land, x, y) {
  const { map } = land, from = y * SIZE + x, rings = [[from, from]]
  scratch.fill(-1)
  for (let w = 0; w < rings.length; w++) for (let n = 0, ring = rings[w] ?? []; n < ring.length; n += 2) {
    const i = ring[n], cx = i % SIZE, cy = (i - cx) / SIZE
    if (scratch[i] !== -1) continue
    scratch[i] = ring[n + 1]
    if (map[cy][cx].wayOut) return pathTo(i, from)
    for (const [, dx, dy] of HEADINGS) {
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || scratch[ny * SIZE + nx] !== -1 || !walkable(map[ny][nx])) continue
      ;(rings[w + (passes(land, nx, ny) ? 1 : UNTRODDEN)] ??= []).push(ny * SIZE + nx, i)
    }
  }
  return null
}
const homeFrom = (land, x, y) => (land.track ? acrossFrom : wayFrom)(land, x, y)

// Clearings beside the way `cells` or a door grow over, and those that had
// for the last one open again; one he may have seen part of stays as it is
// there. Returns the keys of the cells that changed.
function shutBeside(land, cells, kept) {
  const { ground, seed, doors, laid } = land
  const near = c => doors.some(d => reaches(d, c, c.r + 1)) || cells.some(w => cheb(w, c.X, c.Y) <= c.r + CLEAR)
  const xs = [...doors.flatMap(({ X, form: { box } }) => [X + box.x0, X + box.x1]), ...cells.map(c => c.X)], ys = [...doors.flatMap(({ Y, form: { box } }) => [Y + box.y0, Y + box.y1]), ...cells.map(c => c.Y)]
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
    if (cheb(here, X, Y) <= KEEP + 1 || cheb(before, X, Y) <= KEEP + 1 || doors.some(d => inBox(d, X, Y))) continue
    const joins = HEADINGS.map(([, ex, ey]) => home.get(keyOf(X + ex, Y + ey))).filter(n => n !== undefined)
    if (Math.max(...joins) - Math.min(...joins) > 2) continue
    home.set(key, Math.min(...joins) + 1)
    laid.set(key, { X, Y, ...land.ground.cut(land.seed, X, Y) })
    more.push({ X, Y })
  }
  return more
}

// Through the wood, to a door that may stand anywhere: a new way of `steps` steps to it, from `b`, the
// first cell of his trail outside the two patches, on from `a`, the last
// inside. Straight on from there it never meets either patch, and it winds to
// the side away from the one that may lie along it, so it is all out of his
// sight. `ragged`: as his own trail is (raggedness). Returns the cells it was
// laid on.
function layWay(land, a, b, steps, ragged) {
  const { ground, seed, here, before, doors } = land, form = ground.door
  const fx = b.X - a.X, fy = b.Y - a.Y
  const [heading] = HEADINGS.find(([, dx, dy]) => dx === fx && dy === fy)
  const gate = form.gates[heading]
  const beside = cheb(here, a.X, a.Y) <= KEEP ? before : here
  const across = fx ? b.Y - beside.Y : b.X - beside.X, turn = across < 0 ? -1 : 1
  const at = (f, s) => ({ X: b.X + fx * f + (fx ? 0 : turn * s), Y: b.Y + fy * f + (fx ? turn * s : 0) })
  const doorAt = shape => { const e = at(shape.cells.at(-1).f, shape.cells.at(-1).s); return { X: e.X - gate.dx, Y: e.Y - gate.dy, form } }
  // out of both patches, and off the ground of a door that stays
  const unseen = d => ![here, before].some(m => reaches(d, m, KEEP))
  const free = s => !doors.some(d => overlap(d, doorAt(s)) || s.cells.some(c => { const { X, Y } = at(c.f, c.s); return inBox(d, X, Y) }))
  const rng = mulberry32(hashInt(seed, b.X, b.Y, 8200 + land.folds))
  const shapes = wayShapes(steps - gate.steps, rng)
  const aside = shape => shape.cells.at(-1).s
  const shape = shapes.find(s => unseen(doorAt(s)) && free(s)) ?? shapes.find(s => unseen(doorAt(s))) ?? shapes.sort((p, q) => aside(q) - aside(p))[0]
  const cells = shape.cells.map(c => at(c.f, c.s))
  for (const { X, Y } of cells) land.laid.set(keyOf(X, Y), { X, Y, ...ground.cut(seed, X, Y) })
  layDoor(land, doorAt(shape))
  return [...cells, ...roughen(land, cells, gate.steps, ragged, rng)]
}

// ---- a track over the plain -----------------------------------------------------
// A new track may run over any ground out to MOST cells from `here`, which surely
// lies on the map laid round it: AREA cells a side, one number to a cell.
const MOST = SIZE / 2 - CHUNK / 2 - 1, AREA = 2 * MOST + 1
const cameBy = new Int32Array(AREA * AREA), far = new Float32Array(AREA * AREA), slant = new Uint8Array(AREA * AREA)
const LUMP = 4, heft = new Uint8Array((AREA / LUMP + 2) ** 2 | 0)   // (the ground is easy or hard a lump of cells at a time)

// The easiest ways from `b` over the cells `clear` allows, out to `most` paces.
// Ground is a little easier here and a little harder there, so a way over it
// wanders. The cells reached (far[i] paces off, as paces has it), where each lies,
// and the way there; good until the next call.
function easiest(land, b, most, clear) {
  const { seed, folds, here } = land, X0 = here.X - MOST, Y0 = here.Y - MOST
  const side = Math.floor(AREA / LUMP) + 2, lumpX = Math.floor(X0 / LUMP), lumpY = Math.floor(Y0 / LUMP)
  const heavy = (X, Y) => {
    const lx = Math.floor(X / LUMP), ly = Math.floor(Y / LUMP), i = (ly - lumpY) * side + lx - lumpX
    return heft[i] ||= 2 + Math.floor(3 * hash(seed, lx, ly, 8500 + folds))
  }
  const start = (b.Y - Y0) * AREA + b.X - X0, reached = [], rings = [[start, start]]
  const cellAt = i => ({ X: X0 + i % AREA, Y: Y0 + Math.floor(i / AREA) })
  cameBy.fill(-1)
  heft.fill(0)
  for (let w = 0; w < rings.length; w++) for (let n = 0, ring = rings[w] ?? []; n < ring.length; n += 2) {
    const i = ring[n], from = ring[n + 1]
    if (cameBy[i] >= 0) continue
    cameBy[i] = from
    slant[i] = i !== from && from !== cameBy[from] && !slant[from] && Math.abs(i - from) !== Math.abs(from - cameBy[from]) ? 1 : 0
    far[i] = i === from ? 0 : far[from] + (slant[i] ? Math.SQRT2 - 1 : 1)
    reached.push(i)
    if (far[i] >= most) continue
    const X = X0 + i % AREA, Y = Y0 + Math.floor(i / AREA)
    for (const [, dx, dy] of HEADINGS) if (cameBy[i + dy * AREA + dx] < 0 && clear(X + dx, Y + dy)) (rings[w + heavy(X + dx, Y + dy)] ??= []).push(i + dy * AREA + dx, i)
  }
  const wayTo = i => { const way = [cellAt(i)]; for (let at = i; at !== start;) { at = cameBy[at]; way.push(cellAt(at)) } return way.reverse() }
  return { reached, cellAt, wayTo }
}

// From where a way comes to a door (form.approach) to the way out of it, cell by cell,
// about the door: its own `way`, or else straight on to the east.
const wayIn = ({ dx, dy, steps, way }) => way ?? Array.from({ length: steps }, (_, i) => ({ dx: dx + 1 + i, dy }))

// Of the ways `flood` has found (easiest), one that a new track takes, and the door at
// its end: { door, path, steps }, the path to the cell before the door's own ground, or
// null if there is no room at all. The door is come to by its open side (form.approach:
// that cell, about the door, and the steps from it to the way out), and lies out of both
// patches and off the ground of the doors `near` and the ways to `others`. It lies whole
// chunks from the place it is a copy of, if it is one: so the pictures of the ground go
// along when he goes out by it. (The track may run by a door that stays, over its open
// ground too, for his own may leave the patches there; but through none of its trees.)
// `rank(paces, door)`: how ill a door does that many paces off; the least is taken, and
// none for which that is Infinity. `round(free)`: the ways there are over the cells `free`
// allows as well, for where every one found leads over the ground of its own door.
const ROUND = 8
const onChunk = v => v % CHUNK === 0
const barred = (land, near, X, Y) => near.some(d => inBox(d, X, Y) && d.keys.has(keyOf(X, Y))) && !land.laid.get(keyOf(X, Y)).walk
function planTrack(land, { reached, cellAt, wayTo }, near, rank, round = null) {
  const { ground: { door: form }, here, before, others } = land, { approach } = form, end = wayIn(approach).at(-1), spots = []
  // (the way out of it lies on the map; what stands round it may go on past the edge)
  const fits = d => !reaches(d, here, KEEP) && !reaches(d, before, KEEP) && !near.some(o => overlap(o, d)) && !others.some(o => o.cells.some(c => inBox(d, c.X, c.Y)))
    && cheb(here, d.X + end.dx, d.Y + end.dy) < MOST
  for (const i of reached) {
    const c = cellAt(i), door = { X: c.X - approach.dx, Y: c.Y - approach.dy, form }
    if (onChunk(door.X - form.home.X) && onChunk(door.Y - form.home.Y) && fits(door)) spots.push({ i, door, ill: rank(far[i], door) })
  }
  for (const { i, door, ill } of spots.sort((p, q) => p.ill - q.ill)) {
    const path = wayTo(i)
    if (ill < Infinity && !path.some(c => inBox(door, c.X, c.Y))) return { door, path, steps: far[i] + approach.steps }
  }
  if (round) for (const { door } of spots.slice(0, ROUND)) {
    const ways = round((X, Y) => !inBox(door, X, Y)), i = ways.reached.find(i => { const { X, Y } = ways.cellAt(i); return X === door.X + approach.dx && Y === door.Y + approach.dy })
    if (i !== undefined) return { door, path: ways.wayTo(i), steps: far[i] + approach.steps }
  }
  return null
}

// For a way home of `steps` paces from `b`, all of it out of both patches: the door that
// comes nearest to that (rather a few less than a few more), and not always the same of
// two as near.
const FAR_WAY = 160
function planHome(land, b, steps, near) {
  const { seed, folds, ground, here, before } = land, want = Math.max(1, steps - ground.door.approach.steps)
  const clear = (X, Y) => cheb(here, X, Y) > KEEP && cheb(before, X, Y) > KEEP && cheb(here, X, Y) < MOST && !barred(land, near, X, Y)
  const rank = (paces, door) => (paces > want ? 2 * (paces - want) : want - paces) + 6 * hash(seed, door.X, door.Y + folds, 8600)
  return planTrack(land, easiest(land, b, want + 24, clear), near, rank)
    ?? planTrack(land, easiest(land, b, FAR_WAY, clear), near, rank, free => easiest(land, b, FAR_WAY, (X, Y) => clear(X, Y) && free(X, Y)))
}

// ---- a door before him ------------------------------------------------------------
// Whether he makes for where he came in, or near enough, by the way he has gone since the last mark.
const HOMEWARD = Math.cos(Math.PI / 4)
function headsHome({ here, before, start }) {
  const gx = here.X - before.X, gy = here.Y - before.Y, dx = start.X - here.X, dy = start.Y - here.Y
  return gx * dx + gy * dy > HOMEWARD * Math.hypot(gx, gy) * Math.hypot(dx, dy)
}

// Whoever heads for home comes upon a door, with no eye for any track: if the open side of
// none will be on his screen in the next SOON paces, as he goes on round what stands
// there, one is laid where he will see it soonest, with a track up to it that begins
// where he can see no more now. Returns the keys of the cells that changed, or null (if
// there is no room for one, he will have gone on by the next mark).
const SOON = 64, LOOK = 100, SEEN = { w: 10, h: 5 }
function layBefore(land) {
  const { here, before, start, doors, ground: { door: { approach } } } = land
  const inPatch = ({ X, Y }) => cheb(here, X, Y) <= KEEP || cheb(before, X, Y) <= KEEP
  const flood = easiest(land, here, LOOK, (X, Y) => inPatch({ X, Y }) ? isOpen(land, X, Y) : !barred(land, doors, X, Y)), { reached, cellAt, wayTo } = flood
  // the way he will take: for where he came in, and on past it
  const wide = Math.hypot(start.X - here.X, start.Y - here.Y), on = Math.max(1, LOOK / wide), goal = { X: here.X + (start.X - here.X) * on, Y: here.Y + (start.Y - here.Y) * on }
  const left = i => { const { X, Y } = cellAt(i); return far[i] / 2 + Math.hypot(goal.X - X, goal.Y - Y) }
  const way = wayTo(reached.reduce((a, b) => left(b) < left(a) ? b : a))
  const seen = door => way.findIndex(c => Math.abs(door.X + approach.dx - c.X) <= SEEN.w && Math.abs(door.Y + approach.dy - c.Y) <= SEEN.h)
  if (doors.some(d => seen(d) >= 0 && seen(d) < SOON)) return null
  const plan = planTrack(land, flood, doors, (paces, door) => { const n = seen(door); return n < 0 ? Infinity : n + Math.abs(door.Y + approach.dy - way[n].Y) })
  if (!plan) return null
  const path = plan.path.slice(plan.path.findLastIndex(inPatch) + 1), changed = layTrack(land, { ...plan, path }, null)
  land.others.push({ door: land.door, cells: path })
  return changed
}

// He trod `b` coming from `a`, the cell beside it: both are of his track now, and
// know the side he went over, a bit for each in the order of HEADINGS.
function treadFrom(land, a, b) {
  const { track } = land, fx = b.X - a.X, fy = b.Y - a.Y, side = HEADINGS.findIndex(([, dx, dy]) => dx === fx && dy === fy)
  for (const [{ X, Y }, over] of [[a, side], [b, (side + 2) % 4]]) {
    const key = keyOf(X, Y), t = track.get(key)
    if (t) t.to |= 1 << over
    else track.set(key, { X, Y, fx, fy, to: 1 << over })
  }
}

// Lays a planned track and its door, on from `a`, the last cell of his own that is
// kept, if it is to join that: his own footsteps, to look at, from the door out.
// Returns the keys of the cells that changed.
function layTrack(land, { door, path }, a) {
  const { ground, seed, laid } = land, { approach } = ground.door, changed = []
  layDoor(land, door)
  changed.push(...land.door.keys)
  for (const { dx, dy } of wayIn(approach)) path.push({ X: door.X + dx, Y: door.Y + dy })
  path.forEach((c, i) => {
    if (path[i - 1] ?? a) treadFrom(land, c, path[i - 1] ?? a)
    const { X, Y } = c, key = keyOf(X, Y)
    if (laid.has(key) || ground.natural(seed, X, Y) !== null) return
    laid.set(key, { X, Y, ...ground.cut(seed, X, Y) })
    changed.push(key)
  })
  return changed
}

// The same through a wood: a way cut to the door, as ragged as his own trail is. Returns
// the cells it was laid on. (The door's own ground has its trail already.)
function cutTo(land, { door, path }, ragged) {
  const { ground, seed, laid } = land
  for (const { X, Y } of path) laid.set(keyOf(X, Y), { X, Y, ...ground.cut(seed, X, Y) })
  layDoor(land, door)
  return [...path, ...roughen(land, path, ground.door.approach.steps, ragged, mulberry32(hashInt(seed, path[0].X, path[0].Y, 8200 + land.folds)))]
}

// With no way out left on the map at all, which ought never to be: the cells from
// `here` straight out of the patches to one side, off any door. A new way is laid
// on from there, and he finds it when he goes on.
function straightOut({ here, doors }, kept) {
  const lines = HEADINGS.map(([, dx, dy]) => Array.from({ length: KEEP + 2 }, (_, i) => ({ X: here.X + dx * i, Y: here.Y + dy * i })))
  return lines.find(l => { const { X, Y } = l.at(-1); return !kept(X, Y) && !doors.some(d => inBox(d, X, Y)) }) ?? lines[0]
}

// ---- marks ------------------------------------------------------------------------
// A mark where the hero stands, at map cell (x, y): what is in neither patch
// now is forgotten, all but the way home, and that is laid anew if it is
// longer than the tether.
function mark(land, x, y, way, fog) {
  const { laid, track, ground, seed } = land, seeks = !!ground.door.approach   // (its doors stand only where there is room for them)
  land.before = land.here
  land.here = { X: land.ox + x, Y: land.oy + y }
  const marks = [land.here, land.before]
  const kept = (X, Y) => marks.some(m => cheb(m, X, Y) <= KEEP)
  // (on the plain the way he would take across it, `way`, need not be by his track: that it leads home as well is seen to here)
  const known = (track ? wayFrom(land, x, y) : way) ?? wayFrom(land, x, y, true), trail = known ? inWorld(land, known) : straightOut(land, kept), long = paces(land, trail)
  const leaves = trail.findIndex(c => !kept(c.X, c.Y)), own = paces(land, trail.slice(0, leaves + 1)), steps = Math.max(LEAST_WAY, Math.ceil(TETHER - own))
  // (where his own trail winds so much inside the patches that a new way would be no shorter,
  // the old one stays, unless some of it would lie off the map that is laid out now)
  const off = !known || trail.some(c => cheb(land.here, c.X, c.Y) >= MOST)
  let fold = leaves > 0 && (off || long > Math.max(TETHER, own + steps))
  // the doors that stay besides: the one he would come to soonest across the plain, if that is within the
  // tether; and any that was, for as long as he may see some of the way there
  const endOf = l => keyOf(l.at(-1).X, l.at(-1).Y), others = new Map()
  if (track && way) {
    const cells = inWorld(land, way)
    if (paces(land, cells) <= TETHER) others.set(land.doors.find(d => d.keys.has(endOf(cells))), cells)
  }
  for (const { door, cells } of land.others) if (!others.has(door) && cells.some(c => kept(c.X, c.Y))) others.set(door, cells)
  land.others = [...others].map(([door, cells]) => ({ door, cells }))
  const near = land.doors.filter(d => others.has(d) || marks.some(m => reaches(d, m, KEEP)))
  const plan = fold && seeks ? planHome(land, trail[leaves], steps, near) : null
  if (seeks) fold = !!plan && (off || own + plan.steps < long)

  // a door goes when none of it is near any more, unless a way home still leads there
  const end = endOf(trail), stays = new Set()
  land.doors = fold ? near : land.doors.filter(d => near.includes(d) || d.keys.has(end))
  // (the way home and what is cut beside it)
  for (const { X, Y } of [...(fold ? [] : trail), ...[...others.values()].flat()]) { stays.add(keyOf(X, Y)); for (const [, dx, dy] of HEADINGS) stays.add(keyOf(X + dx, Y + dy)) }
  const lost = ({ X, Y }, key) => !kept(X, Y) && !stays.has(key) && !land.doors.some(d => d.keys.has(key))
  const ragged = fold && !track ? raggedness(land, trail.slice(0, leaves)) : 0
  const changed = new Set()
  for (const [key, l] of laid) if (lost(l, key)) { laid.delete(key); changed.add(key) }
  if (track) for (const [key, t] of track) if (lost(t, key)) track.delete(key)
  if (fold) {
    if (track) for (const key of layTrack(land, plan, trail[leaves - 1])) changed.add(key)
    else {
      const cells = plan ? cutTo(land, plan, ragged) : layWay(land, trail[leaves - 1], trail[leaves], steps, ragged)
      for (const c of cells) changed.add(keyOf(c.X, c.Y))
      for (const key of shutBeside(land, cells, kept)) changed.add(key)
      for (const key of land.door.keys) changed.add(key)
    }
    land.folds++
  } else {
    // (over what he leapt, the way home is opened once it is out of sight)
    trail.forEach(({ X, Y }, i) => {
      const key = keyOf(X, Y)
      if (kept(X, Y)) return
      if (!isOpen(land, X, Y)) { laid.set(key, { X, Y, ...ground.cut(seed, X, Y) }); changed.add(key) }
      if (track && !track.has(key)) treadFrom(land, { X, Y }, trail[i - 1])
    })
  }
  // (and a door before him, if he heads for home and there is none)
  const more = track && headsHome(land) && layBefore(land)
  if (more) {
    for (const key of more) changed.add(key)
    land.folds++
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
    const key = keyOf(X, Y), was = laid.get(key)
    any = true
    // (what stands outside is the world's own, seen from here: felled, it is felled there)
    if (was?.out) { cutOutside(was.cell, c); was.walk = true; land.cuts++; continue }
    c.skin = ground.trodden(seed, X, Y)
    laid.set(key, { X, Y, skin: c.skin, overlay: c.overlay ?? null, walk: true })
    markTileDirty(map, cx, cy)
  }
  // (nav.js keeps what can be walked on the map: whoever follows him must find the new cut)
  if (any) map._nav = map._navWard = null
}

function cutOutside(cell, { tile, overlay, cleared }) {
  Object.assign(cell, { tile, overlay }, cleared && { cleared })
  countFelling()
  delete cell.losSoft
  delete cell.chopHp
}

// On the plain he treads the cell he stands on, and whatever he went over since
// the last one: a cell to a step, side by side, so a track never breaks at a
// corner. He leaves none where he leapt over what stands there.
function noteTread(land, x, y) {
  const { track, map, ox, oy } = land, to = { X: x + ox, Y: y + oy }
  const open = c => walkable(map[c.Y - oy]?.[c.X - ox]), trodden = c => track.has(keyOf(c.X, c.Y))
  let at = land.trod
  if (!at) { at = to; if (!trodden(to)) track.set(keyOf(to.X, to.Y), { ...to, fx: 0, fy: 0, to: 0 }) }
  while (at.X !== to.X || at.Y !== to.Y) {
    const wide = Math.abs(to.X - at.X), high = Math.abs(to.Y - at.Y)
    const across = { X: at.X + Math.sign(to.X - at.X), Y: at.Y }, down = { X: at.X, Y: at.Y + Math.sign(to.Y - at.Y) }
    // the longer way first; at a corner over the cell he has trodden before, or by the side that is open
    const next = wide !== high ? (wide > high ? across : down) : trodden(down) && !trodden(across) ? down : open(across) ? across : down
    if (open(at) && open(next)) treadFrom(land, at, next)
    at = next
  }
  land.back += Math.hypot(to.X - (land.trod ?? to).X, to.Y - (land.trod ?? to).Y)
  land.trod = to
}

// The door the way home leads to, and the cell of it that is the way out.
function takeDoor(land, way) {
  const { x, y } = way.at(-1), X = x + land.ox, Y = y + land.oy, key = keyOf(X, Y)
  land.exit = { X, Y }
  land.door = land.doors.find(d => d.keys.has(key)) ?? land.door
}

// The hero stands at map cell (x, y), or a cell by him was opened. Null, or,
// when a mark was made, { dx, dy }: `land.map` is a new map, and everything on
// the old one stands that many cells over on it. `fog`: whether land he has
// left behind goes dark (not where there is no fog of war).
export function step(land, x, y, { fog = true } = {}) {
  noteCuts(land, x, y)
  if (land.track) noteTread(land, x, y)
  const X = land.ox + x, Y = land.oy + y, due = cheb(land.here, X, Y) > REACH
  // (how far it is home across the plain is worked out every few cells only: it is a longer look than along a trail)
  if (land.track && !due && land.asked && cheb(land.asked, X, Y) < FEW) return null
  land.asked = { X, Y }
  const way = homeFrom(land, x, y)
  if (way) {
    const home = Math.round(paces(land, inWorld(land, way)))
    takeDoor(land, way)
    // a step out counts as one; a step home, as many as the way out was longer
    land.out = home >= land.home ? land.out + home - land.home : land.out * home / land.home
    land.home = home
    if (land.out > land.farthest) { land.farthest = land.out; land.back = land.track ? 0 : home }
  }
  if (!due) return null
  const moved = mark(land, x, y, way, fog)
  const now = homeFrom(land, x + moved.dx, y + moved.dy)
  if (now) {
    takeDoor(land, now)
    land.home = Math.round(paces(land, inWorld(land, now)))
    if (!land.track && land.farthest === land.out) land.back = land.home
  }
  return moved
}

// The things of every clearing that has come near enough since the last mark
// to be peopled, at map cells (x, y), on its own open ground and not on a door's.
// A clearing left far behind is forgotten, and peopled anew if he ever comes back.
export function stockDue(land) {
  const { ground, seed, here, stocked, shut, laid } = land
  const round = r => ground.clearings(seed, here.X - r, here.Y - r, here.X + r, here.Y + r)
  const near = new Set(round(STOCK + REACH).map(c => c.id))
  for (const id of stocked) if (!near.has(id)) stocked.delete(id)
  const out = []
  for (const c of round(STOCK)) {
    if (stocked.has(c.id) || shut.has(c.id)) continue
    stocked.add(c.id)
    for (const { X, Y, ...thing } of ground.things(seed, c, tierOf(land)))
      if (isOpen(land, X, Y) && !laid.has(keyOf(X, Y))) out.push({ ...thing, x: X - land.ox, y: Y - land.oy })
  }
  return out
}
// Past this far from the hero's mark nothing that moves is kept.
export const FORGET_THINGS = STOCK + REACH
