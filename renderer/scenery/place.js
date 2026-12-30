// Where scenery stands: worked out from the cells, never stored.
//
// Scenery is what a look draws in place of a cell's own overlay tile:
// pictures larger than a cell, standing off the grid, overlapping
// (data/scenery.js holds the looks and their recipes). What stands at a
// cell is a pure function of the art names of the cells within REACH of it
// (and of two things read from farther off, near.corner and near.steps),
// its world tile (X, Y) and the world's seed, so cells, saves and the
// generators stay as they are, two chunks or two Wilds pieces agree on what
// stands at their border without asking each other, and felling a tree
// (the name leaves the cell) takes its scenery with it.
//
// A look may also dress the ground itself (`look.ground`): what lies or
// grows on a cell for what it is made of (its skin), whatever stands on it.
// That never replaces a tile; it only adds items.
//
// Units: a map cell is 16 art pixels. An item is { pic, x, y, flip, under }
// with (x, y) the art pixel, in map space, on which the picture's foot
// stands. DOM-free.

// How far a recipe may look at its neighbours (cells), and how far a
// picture may stand out of its root cell: BOX.up cells up, BOX.side to
// either side, BOX.down down (the floor of a wood spreads round its tree).
// The tile layer bakes that margin round every chunk.
export const REACH = 3   // (3 since the water, round 6: how far out open water lies is read three cells round)
export const BOX = { up: 4, side: 2, down: 1 }
// How far a recipe may set a foot from the middle of its cell's bottom row,
// art pixels either way, with any picture that fits (fitsBox).
export const JITTER = 8

// Does a picture ({ w, h, fx, fy }, art pixels) stay inside the room the
// tile layer bakes for it, wherever a recipe may stand it? One that does not
// would be cut where two chunks meet.
export function fitsBox(b, jitter = JITTER) {
  const side = CELL / 2 + BOX.side * CELL
  return b.fx + jitter <= side && b.w - b.fx + jitter <= side
    && b.fy + jitter <= CELL - 1 + BOX.up * CELL && b.h - 1 - b.fy + jitter <= BOX.down * CELL
}
export const CELL = 16

// a number in 0..1 for a world tile: the same whoever asks
export const roll = (X, Y, seed, salt) => rnd(X, Y, seed, salt)
function rnd(X, Y, seed, salt) {
  let h = (Math.imul(X | 0, 0x9E3779B1) ^ Math.imul(Y | 0, 0x85EBCA77) ^ Math.imul(seed | 0, 0xC2B2AE3D) ^ Math.imul(salt | 0, 0x27D4EB2F)) | 0
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D)
  h ^= h >>> 12; h = Math.imul(h, 0x297A2D39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}
const between = (r, [lo, hi]) => lo + Math.floor(r * (hi - lo + 1))
const listOf = v => (Array.isArray(v) ? v : [v])

// The world tile map cell (x, y) is dressed as: where it lies, (offX, offY) being the
// world tile of cell (0, 0); or, on a cell that is a copy of another, where that one
// does (`place`: endless/land.js), so that the two look the same to the last flower.
export const tileOf = (map, x, y, offX, offY) => map[y]?.[x]?.place ?? { X: x + offX, Y: y + offY }

// What a map's cells are called, for the recipes: f(x, y) is what stands on
// the cell (its overlay), f.ground(x, y) what it is made of (its skin),
// f.deco(x, y) what is drawn on that ground (a road's verge, a rug),
// f.lies(x, y) the square of a big picture that lies on it (render/sheet.js);
// f.tone(x, y) the colours that ground is drawn in, null for its own (data/kaleva-tones.js).
// f.bed(x, y) which ground it is painted as (data/strand-beds.js), null for none; f.bed itself
// is null unless the map's ground is `painted` (else such a cell is what its skin says).
export function artOf(map, painted = false) {
  const f = (x, y) => map[y]?.[x]?.overlay ?? null
  f.ground = (x, y) => map[y]?.[x]?.skin ?? null
  f.deco = (x, y) => map[y]?.[x]?.deco ?? null
  f.lies = (x, y) => map[y]?.[x]?.lies ?? null
  f.tone = (x, y) => map[y]?.[x]?.tone ?? null
  f.bed = painted ? (x, y) => map[y]?.[x]?.bed ?? null : null
  return f
}

// what a recipe may read: the names within REACH of its cell
export function nearOf(nameAt, x, y) {
  const near = (dx, dy) => (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH ? nameAt(x + dx, y + dy) ?? null : null)
  near.ground = (dx, dy) => (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH ? nameAt.ground?.(x + dx, y + dy) ?? null : null)
  near.deco = (dx, dy) => (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH ? nameAt.deco?.(x + dx, y + dy) ?? null : null)
  near.tone = (dx, dy) => (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH ? nameAt.tone?.(x + dx, y + dy) ?? null : null)
  near.bed = nameAt.bed ? (dx, dy) => (Math.abs(dx) <= REACH && Math.abs(dy) <= REACH ? nameAt.bed(x + dx, y + dy) ?? null : null) : null
  // The one thing read from farther off: the north-west corner of the block
  // of cells passing `is` that the cell at (dx, dy) is part of (a house, so
  // that all of it is dressed alike), as [dx, dy]: west along its row, then
  // north up that column, at most `far` cells each way.
  near.corner = (is, dx = 0, dy = 0, far = 8) => {
    const x0 = x + dx, y0 = y + dy
    let i = 0, j = 0
    while (i > -far && is(nameAt(x0 + i - 1, y0) ?? null)) i--
    while (j > -far && is(nameAt(x0 + i, y0 + j - 1) ?? null)) j--
    return [dx + i, dy + j]
  }
  // And how near something lies along a way: the number of steps, from cell
  // to neighbouring cell (corners too) over ground passing `over` only, from
  // this cell to the nearest one whose ground passes `is`; 0 when none lies
  // within `far` steps. (How far along its road a cell lies from a town's
  // paving. Read from ground that play never changes: the tile layer rebakes
  // only what lies within REACH of a changed cell.)
  near.steps = (is, over, far) => {
    const ground = nameAt.ground
    if (!ground) return 0
    const w = 2 * far + 1, seen = new Uint8Array(w * w)
    seen[far * w + far] = 1
    let edge = [0, 0]
    for (let n = 1; n <= far && edge.length; n++) {
      const next = []
      for (let i = 0; i < edge.length; i += 2) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const dx = edge[i] + ox, dy = edge[i + 1] + oy, k = (dy + far) * w + dx + far
        if (seen[k]) continue
        seen[k] = 1
        const name = ground(x + dx, y + dy) ?? null
        if (is(name)) return n
        if (over(name)) next.push(dx, dy)
      }
      edge = next
    }
    return 0
  }
  return near
}

// A number in 0..1 that changes slowly over the land: the same for a world
// tile whoever asks, and smooth over `scale` cells, so what a ground recipe
// scatters by it gathers into drifts. (Value noise: a number at every
// `scale`-th tile, eased between.)
export function drift(X, Y, seed, salt, scale) {
  const gx = Math.floor(X / scale), gy = Math.floor(Y / scale)
  const fx = X / scale - gx, fy = Y / scale - gy
  const ex = fx * fx * (3 - 2 * fx), ey = fy * fy * (3 - 2 * fy)
  const a = rnd(gx, gy, seed, salt), b = rnd(gx + 1, gy, seed, salt), c = rnd(gx, gy + 1, seed, salt), d = rnd(gx + 1, gy + 1, seed, salt)
  return (a + (b - a) * ex) * (1 - ey) + (c + (d - c) * ex) * ey
}

// The item specs that apply at (x, y): null when the cell draws as today,
// [] when the cell is drawn by another cell's recipe.
function specsAt(look, nameAt, x, y) {
  const name = nameAt(x, y)
  let e = name ? look.recipes[name] : null
  if (!e) return null
  if (e.partOf) {
    // a part of the thing rooted in the cell below (a pine's top over its
    // trunk): that cell draws it, this one draws nothing; standing alone it
    // is a thing in its own right, or today's tile
    if (nameAt(x, y + 1) === e.partOf && specsAt(look, nameAt, x, y + 1)) return []
    if (!e.alone) return null
    e = e.alone
  }
  const near = nearOf(nameAt, x, y)
  // (a recipe that puts nothing there leaves the cell its tile: never a
  // tree that stands in the way and is not drawn)
  if (typeof e === 'function') { const got = e(near, name); return got?.length ? got : null }
  for (const v of listOf(e)) if (!v.when || v.when(near, name)) return v.items
  return null
}

// Does scenery stand in for this cell's overlay tile?
export function hidesOverlay(look, nameAt, x, y) {
  return specsAt(look, nameAt, x, y) !== null
}

// The cell whose recipe draws what stands on (x, y): the cell itself, the
// cell below for a part (a pine's top), or null when the cell draws its own
// tile as it always did. A part is hidden only once its root is drawn (seen).
export function rootOf(look, nameAt, x, y) {
  const specs = specsAt(look, nameAt, x, y)
  if (specs === null) return null
  return specs.length ? { x, y } : { x, y: y + 1 }
}

// The ground's own run of random numbers, apart from that of what stands on it.
const GROUND_SEED = 0x6A09E667

// The scenery rooted at map cell (x, y), which is world tile (X, Y): what
// stands in for the cell's overlay tile, and (`ground`: unless told not to)
// what the look lays on the ground the cell is made of; where a square of a big
// picture lies on that ground (a landmark's paving, the foot of its wall) only
// what lies under it, for nothing grows up through a floor. Told not to, the
// look's rails are laid still (`look.rails(near, X, Y, seed)`: those of the
// ground's specs that are `rail: true`, a low thing at the south edge of a
// cell people walk that stands in front of them, and is drawn over them
// again by the cover: scenery/draw.js coverItems), as the ground lays them.
export function sceneryOf(look, nameAt, x, y, X, Y, seed = 0, ground = true) {
  const out = []
  const specs = specsAt(look, nameAt, x, y)
  if (specs?.length) lay(out, specs, x, y, X, Y, seed)
  if (ground && look.ground) {
    const skin = nameAt.ground?.(x, y)
    const on = skin ? look.ground(nearOf(nameAt, x, y), skin, X, Y, seed) : null
    if (on?.length) lay(out, on, x, y, X, Y, seed ^ GROUND_SEED, !!nameAt.lies?.(x, y))
  } else if (!ground && look.rails) {
    const on = look.rails(nearOf(nameAt, x, y), X, Y, seed)
    if (on?.length) lay(out, on, x, y, X, Y, seed ^ GROUND_SEED)
  }
  return out
}

// (`flat`: only the specs of what lies on the ground)
function lay(out, specs, x, y, X, Y, seed, flat = false) {
  let base = 1
  for (const s of specs) {
    // Each spec its own run of numbers, however many it draws: by its place
    // in the list, or by the `salt` it names. A recipe whose list changes
    // length with the neighbours (a floor that comes and goes) names them,
    // so felling one tree never moves the ones beside it.
    let salt = s.salt !== undefined ? 1 + s.salt * 256 : base
    base += 256
    if (flat && !s.under) continue
    if (s.chance !== undefined && rnd(X, Y, seed, salt++) >= s.chance) continue
    const n = between(rnd(X, Y, seed, salt++), s.n ?? [1, 1])
    for (let i = 0; i < n; i++) {
      const pic = s.pics[Math.floor(rnd(X, Y, seed, salt++) * s.pics.length)]
      const dx = between(rnd(X, Y, seed, salt++), s.dx ?? [0, 0])
      const dy = between(rnd(X, Y, seed, salt++), s.dy ?? [0, 0])
      const flip = s.flip ? rnd(X, Y, seed, salt++) < 0.5 : false
      const item = { pic, x: x * CELL + 8 + dx, y: y * CELL + 15 + dy, flip, under: s.under || false }
      if (s.rail) item.rail = true
      out.push(item)
    }
  }
}

// back to front: what lies on the ground first (`under`: true, or a number
// for what lies deeper still, the deepest first), then by foot
export const backToFront = (a, b) => (b.under - a.under) || a.y - b.y || a.x - b.x || (a.pic < b.pic ? -1 : a.pic > b.pic ? 1 : 0)

// Every item rooted in the cells x0..x1-1, y0..y1-1, back to front.
// (offX, offY) is the world tile of map cell (0, 0). `rooted(x, y)`, when
// given, says whether a cell's scenery is to be drawn (explored or not).
// `ground: false` leaves out what lies on the ground (the cover of people
// asks only for what stands, and for the look's rails). `offAt(x, y)`, when
// given, answers { offX, offY } for a cell in place of the one offset: a
// map whose parts lie in different places of the world (the pocket's inside).
export function itemsIn(look, nameAt, x0, y0, x1, y1, offX = 0, offY = 0, seed = 0, rooted = null, ground = true, offAt = null) {
  const out = []
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (rooted && !rooted(x, y)) continue
    const o = offAt ? offAt(x, y) : null
    const items = sceneryOf(look, nameAt, x, y, x + (o ? o.offX : offX), y + (o ? o.offY : offY), seed, ground)
    for (const it of items) out.push(it)
  }
  return out.sort(backToFront)
}

// Every picture a look's recipes name. A look whose recipes are functions
// lists its pictures itself (`look.pictures`).
export function picturesOf(look) {
  if (look.pictures) return look.pictures
  const names = new Set()
  const take = v => { for (const s of v.items ?? []) for (const p of s.pics) names.add(p) }
  for (const e of Object.values(look.recipes)) {
    if (typeof e === 'function') continue
    if (e.partOf) { if (e.alone) listOf(e.alone).forEach(take) }
    else listOf(e).forEach(take)
  }
  return [...names]
}
