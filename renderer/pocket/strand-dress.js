// The strand dressed (the Kalevanlinna map's third region): its land with the headlands on it (strand-heights.js),
// how that looks at each level of the sea (strand-sides.js), the tall rocks (strand-rocks.js), its seven places where
// the plan has them, and what is gathered about them, country by country: few things together, no two alike side by
// side, off the ways. And of all that together what is walked on at each level, and what stands out of the sea before
// its ebb. Pure. DOM-free, and never part of the game.
import { distances, patches } from './maze.js'
import { rnd } from './strand-noise.js'
import { RANKS } from '../data/strand-beds.js'
import { THINGS } from '../data/strand-things.js'
import { STRAND, W, H, ENTRANCE, deckOf } from './plan-strand.js'
import { layShore, NEVER, LANDS } from './strand-land.js'
import { layHeights } from './strand-heights.js'
import { paintLevel, stopsAt } from './strand-sides.js'
import { cutAt } from './strand-rocks.js'
import { layWood } from './strand-wood.js'
import { stripCell, walkOf } from './strip.js'

const N = W * H, LAST = 5, PX = 16
const LEFT_OVER = 12                    // tiles
const index = (x, y) => y * W + x
export const plain = id => id.replace(/m$/, '')          // a thing's name, whichever way round it is
export const sortOf = id => id.replace(/\d+m?$/, '')

// ---- all of it together ----
// `monuments` (monuments.js, by name), `rocks` (strand-rocks.js), `things` the sheet of data/strand-things.js, a picture;
// `strip` the entrance as set tiles (strip.js), or null for its rules' own (strand-wood.js). Hands back
//   { plan, shore, heights, painted, rocks, places, sheet, things, seals, gulls, entrance, openAt }
// `shore` and `heights` as layHeights has them, `painted` one for each level (paintLevel); `places` { id, m, x, y }, the tile of a
// picture's north-west corner; `things` { id, x, y, from }: that of its box, and the ebb that bares its ground; `seals` the same of
// those that move, each with the water it slips into (`to`), and `gulls` [x, y, from], where flocks stand: the game draws both
// (kaleva-shore.js), the land has neither; openAt(k): what is walked on at level k, a byte a tile. It is worked out once for the same plan, but for what hangs on the entrance.
const laid = new WeakMap()
export function layStrandParts({ monuments, rocks, things: sheet, strip = null }, plan = STRAND) {
  let was = laid.get(plan)
  if (!was || was.rocks !== rocks || was.sheet !== sheet || was.places.some(p => p.m !== monuments[p.id])) laid.set(plan, was = layAll({ monuments, rocks, sheet }, plan))
  if (was.strip === strip) return was
  const strand = { ...was, strip, entrance: strip ?? layWood(was) }
  strand.openAt = openOver(strand)
  laid.set(plan, strand)
  return strand
}
function layAll({ monuments, rocks, sheet }, plan) {
  const heights = layHeights(plan, layShore(plan), rocks), { shore } = heights, painted = []
  for (let k = 0; k <= LAST; k++) painted.push(paintLevel(shore, heights, k, painted.at(-1)))
  const spots = [...Object.entries(plan.places), ['pier', plan.pier]]
  const strand = { plan, shore, heights, painted, rocks, sheet, places: spots.map(([id, { at: [x, y] }]) => ({ id, m: monuments[id], x, y })), things: [] }
  const all = gather(strand), isSeal = t => sortOf(t.id) === 'seal'
  strand.things = all.filter(t => !isSeal(t))
  strand.seals = all.filter(isSeal).map(t => ({ ...t, to: waterBy(shore, t) }))
  strand.gulls = flocks(strand, all)
  return strand
}

// the tiles that stop him of a thing, and of a place or a tall rock
const holds = ({ id, x, y }) => THINGS[id].foot.flatMap((row, dy) => [...row].flatMap((letter, dx) => (letter === '#' ? [index(x + dx, y + dy)] : [])))
const holdsOf = (cells, x, y) => cells.filter(c => c.kind === 'stop').map(c => index(x + c.dx, y + c.dy))

// What is walked on at each level, everything counted: water, sides, rocks, places, things, the pier over the sea, and what the
// entrance's own tiles say. (k) → a byte a tile. No ebb shuts what was walked on before it.
export function openOver({ plan, shore: { step }, painted, rocks, places, things, entrance }) {
  const wood = []
  for (let y = 0; y < entrance.h; y++) for (let x = 0; x < entrance.w; x++) { const c = stripCell(entrance, x, y); if (c) wood.push([index(entrance.x + x, entrance.y + y), walkOf(c.ground, c.prop, c.open) ? 1 : 0]) }
  const shut = new Uint8Array(N), deck = deckOf(plan).map(([x, y]) => index(x, y)), levels = []
  for (const i of [...rocks.flatMap(r => holdsOf(r.cells, r.x, r.y)), ...places.flatMap(p => holdsOf(p.m.cells, p.x, p.y)), ...things.flatMap(holds)]) shut[i] = 1
  return k => {
    for (let n = levels.length; n <= k; n++) {
      const sides = stopsAt(painted[n], levels.at(-1)), on = Uint8Array.from(step, (v, i) => (v <= n && !shut[i] && !sides[i] ? 1 : 0))
      for (const i of deck) on[i] = 1
      for (const [i, open] of wood) on[i] = open
      // (what is left over between sides, rocks and the sea, where nobody can get to)
      for (const p of patches(on, W)) if (p.length < LEFT_OVER) for (const i of p) on[i] = 0
      for (const [i, open] of wood) on[i] = open   // (a nook between the trees stays as it is painted)
      levels.push(on)
    }
    return levels[k]
  }
}

// ---- what is gathered about ----
const CELL = [8, 6.5], TRIES = 8        // tiles: one gathering at most to a cell of this grid, which is laid loosely; how often it is tried there
const APART = 6, KIN = { grass: 7 }     // no two alike nearer than this; and within it no more than four of a sort, or so many
const FROM_A_WAY = 4                    // tiles from the middle of a way for what stops him; half of that for all else
const middleOf = ({ id, x, y }) => [x + THINGS[id].w / 2, y + THINGS[id].h / 2]
const together = (s, t) => { const [a, b] = middleOf(s), [c, d] = middleOf(t); return Math.hypot(a - c, b - d) < APART + 0.5 }

function gather({ plan, shore: { step, bed, country }, heights: { lane }, painted, rocks, places }) {
  const { seed } = plan, out = []
  const sea = distances(Uint8Array.from(step, v => (v === NEVER ? 1 : 0)), W), taken = takenBy(plan, rocks, places)
  // from which level on nothing of a height is painted on a tile
  const bare = new Uint8Array(N)
  painted.forEach(({ squares }, k) => { for (const i of squares.keys()) bare[i] = k + 1 })
  const cells = []
  for (let gy = 0; gy < H / CELL[1]; gy++) for (let gx = 0; gx < W / CELL[0]; gx++) cells.push({ gx, gy, used: false })

  // the ebb that bares its ground, if a thing can stand there, or -1
  function fits(id, x, y, { land, on: grounds }) {
    const { w, h, foot, flat } = THINGS[id], sort = sortOf(id)
    if (x < 1 || y < 1 || x + w >= W || y + h >= H) return -1
    let from = -1
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const i = index(x + u, y + v)
      if (taken[i]) return -1
      if (!flat && v < h - 1 && !foot[v].includes('#')) continue
      if (step[i] === NEVER || (from >= 0 && step[i] !== from) || LANDS[country[i]] !== land || !grounds.includes(RANKS[bed[i]])) return -1
      from = step[i]
      if (bare[i] > from || lane[i] < (foot[v][u] === '#' ? FROM_A_WAY + 0.5 : FROM_A_WAY / 2)) return -1
    }
    const mid = index(x + (w >> 1), y + h - 1)
    if (['juniper', 'grass'].includes(sort) && from > 0) return -1
    if (sort === 'juniper' && sea[mid] < 4) return -1
    if (sort === 'seal' && sea[mid] > 6) return -1
    const own = { id, x, y }, near = out.filter(t => together(t, own)), kin = near.filter(t => sortOf(t.id) === sort)
    if (near.some(t => plain(t.id) === plain(id)) || [own, ...kin].some(a => out.filter(t => sortOf(t.id) === sort && together(t, a)).length >= (KIN[sort] ?? 4))) return -1
    return from
  }
  function put(id, x, y, from) {
    const { w, h } = THINGS[id]
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) taken[index(x + u, y + v)] = 1
    out.push({ id, x, y, from })
  }
  // one of `list` with its foot about (x, y), if there is room for any of them
  function place(list, x, y, salt, rule) {
    const first = Math.floor(list.length * rnd(x * 8, y * 8, seed + salt)), turned = rnd(x * 8, y * 8, seed + salt + 1) > 0.5
    for (let n = 0; n < list.length; n++) {
      const id = list[(first + n) % list.length] + (turned ? 'm' : ''), X = Math.round(x - THINGS[id].w / 2), Y = Math.round(y) - THINGS[id].h + 1, from = fits(id, X, Y, rule)
      if (from >= 0) { put(id, X, Y, from); return true }
    }
    return false
  }

  plan.gathered.forEach((rule, q) => {
    const { together: [least, most], about } = rule, spots = [], salt = 100 + 40 * q, order = cells.filter(c => !c.used).sort((a, b) => rnd(a.gx, a.gy, seed + salt) - rnd(b.gx, b.gy, seed + salt))
    let left = rule.n
    // (where there is no room for all of them so far apart, the rest come closer)
    for (let apart = rule.apart, round = 0; left > 0 && round < 6; apart *= 0.8, round++) for (const cell of order) {
      if (left < 1) break
      if (cell.used) continue
      const { gx, gy } = cell, spot = n => [(gx + rnd(gx + 100 * n, gy, seed + salt + 7)) * CELL[0], (gy + rnd(gx, gy + 100 * n, seed + salt + 8)) * CELL[1]], alone = ([x, y]) => spots.every(([u, v]) => Math.hypot(x - u, y - v) >= apart)
      let n = 0
      while (n < TRIES && !(alone(spot(n)) && place(rule.first, ...spot(n), salt + 1, rule))) n++
      if (n === TRIES) continue
      const [x, y] = spot(n)
      cell.used = true
      spots.push([x, y])
      let more = Math.min(--left, least - 1 + Math.floor((most - least + 1) * rnd(gx, gy, seed + salt + 3)))
      for (let j = 0; j < 60 && more > 0; j++) {
        const a = 2 * Math.PI * rnd(gx + 100 * j, gy, seed + salt + 4), r = about * Math.sqrt(0.2 + 0.8 * rnd(gx, gy + 100 * j, seed + salt + 5))
        if (place(rule.more, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.75, salt + 6, rule)) { more--; left-- }
      }
    }
  })
  return out.sort((a, b) => a.y + THINGS[a.id].h - b.y - THINGS[b.id].h || a.x - b.x)
}

// The water a seal slips into: the nearest that stays to the last, a tile of it on every side.
function waterBy({ step }, { id, x, y }) {
  const mx = x + THINGS[id].w / 2 - 0.5, my = y + THINGS[id].h - 1, stays = (u, v) => step[index(u, v)] === NEVER
  let best = null, least = Infinity
  for (let v = Math.max(1, my - 9); v <= Math.min(H - 2, my + 9); v++) for (let u = Math.max(1, Math.ceil(mx - 9)); u <= Math.min(W - 2, mx + 9); u++) {
    const d = Math.hypot(u - mx, v - my)
    if (d < least && stays(u, v) && stays(u - 1, v) && stays(u + 1, v) && stays(u, v - 1) && stays(u, v + 1)) { best = [u, v]; least = d }
  }
  if (!best) throw new Error(`strand-dress: no water by the seal on ${x},${y}`)
  return best
}

// Where flocks of gulls stand, [x, y, from]: some on the ground each ebb bares, open all round, near the way but not on it.
function flocks({ plan, shore: { step, bed, country }, heights: { lane }, painted, rocks, places }, things) {
  const { each, apart, off: [least, most], on: grounds } = plan.gulls, taken = takenBy(plan, rocks, places), out = []
  for (const { id, x, y } of things) for (let v = -1; v <= THINGS[id].h; v++) for (let u = -1; u <= THINGS[id].w; u++) taken[index(x + u, y + v)] = 1
  for (let k = 0; k <= LAST; k++) {
    const { squares } = painted[k], free = [], fits = i => step[i] <= k && !taken[i] && !squares.has(i) && grounds.includes(RANKS[bed[i]])
    for (let y = ENTRANCE.y1 + 3; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = index(x, y)
      if (step[i] !== k || LANDS[country[i]] === 'pines' || lane[i] < least || lane[i] > most) continue
      if ([-W - 1, -W, 1 - W, -1, 0, 1, W - 1, W, W + 1].every(d => fits(i + d))) free.push([rnd(x, y, plan.seed + 900 + k), x, y])
    }
    let left = each
    for (const [, x, y] of free.sort((a, b) => a[0] - b[0])) if (left && out.every(([u, v]) => Math.hypot(x - u, y - v) >= apart)) { out.push([x, y, k]); left-- }
  }
  return out
}

// Where nothing is gathered: in the entrance, on and by the places, the pier and the rocks with what they hide.
function takenBy(plan, rocks, places) {
  const taken = new Uint8Array(N), box = (x0, y0, x1, y1) => { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) taken[index(x, y)] = 1 }
  box(0, 0, W - 1, ENTRANCE.y0 - 1); box(ENTRANCE.x0 - 1, ENTRANCE.y0, ENTRANCE.x1 + 1, ENTRANCE.y1 + 1)
  for (const { x, y, w, h } of Object.values(plan.places)) box(x - w / 2 - 1, y - h / 2 - 1, x + w / 2 + 1, y + h / 2 + 1)
  for (const { m, x, y } of places) for (const c of m.cells) box(x + c.dx - 1, y + c.dy - 1, x + c.dx + 1, y + c.dy + 1)
  for (const { cells, x, y } of rocks) for (const c of cells) box(x + c.dx - 1, y + c.dy, x + c.dx + 1, y + c.dy + 1)
  for (const [x, y] of deckOf(plan)) box(x - 2, y - 2, x + 2, y + 2)
  return taken
}

// ---- out of the sea ----
const UNDER = 22, AN_EBB = 40           // dots: how deep a thing stands before the ebb that bares its ground, and for every one before that
const CRUMB = 12, LOW = 14              // dots: of what the sea cuts, fewer in one piece, or less than this left in height, are not seen
// From how many dots over its foot a thing is seen at level k that stands `foot` dots high on ground bared by the ebb `from`:
// 0 where all of it is, Infinity where nothing is.
export function shownAt(foot, from, k) {
  const line = from > k ? UNDER + AN_EBB * (from - k - 1) : 0
  return line >= foot ? Infinity : line
}

const painted = ({ width, pixels }, x, y) => pixels[(y * width + x) * 4 + 3] > 0
// a picture with only what `is(x, y)` says of it, cut to that: { x, y, picture, foot, high }: where it lay, its lowest row, how many it is high
function part(whole, is) {
  let x0 = whole.width, y0 = whole.height, x1 = -1, y1 = -1
  for (let y = 0; y < whole.height; y++) for (let x = 0; x < whole.width; x++) if (is(x, y) && painted(whole, x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const picture = { width: x1 - x0 + 1, height: y1 - y0 + 1, pixels: new Uint8Array((x1 - x0 + 1) * (y1 - y0 + 1) * 4) }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (is(x, y)) { const i = (y * whole.width + x) * 4; picture.pixels.set(whole.pixels.subarray(i, i + 4), ((y - y0) * picture.width + x - x0) * 4) }
  return { x: x0, y: y0, picture, foot: y1 - y0, high: y1 - y0 + 1 }
}
const parts = new WeakMap()
// Everything there that stands or lies, each by itself: { id, n, x, y, picture, foot, high, from, flat, box }: `n` its number in a place,
// (x, y) the dot of the map its picture begins at, `from` the ebb that bares the ground under its foot (0 where that is the sea for good),
// `box` the tile a thing's box begins on.
export function standing(strand) {
  const { shore: { step }, places, sheet } = strand
  if (!parts.has(sheet)) parts.set(sheet, new Map())
  const known = parts.get(sheet), own = strand.things.map(({ id, x, y, from }) => {
    const { at: [c, r], w, h, flat = false } = THINGS[id]
    if (!known.has(id)) known.set(id, part(sheet, (u, v) => u >= c * PX && v >= r * PX && u < (c + w) * PX && v < (r + h) * PX))
    const p = known.get(id)
    return { ...p, id, n: 0, x: (x - c) * PX + p.x, y: (y - r) * PX + p.y, from, flat, box: [x, y] }
  })
  return [...own, ...places.flatMap(({ id, m, x, y }) => {
    if (!parts.has(m)) parts.set(m, [...new Set(m.parts.of)].filter(n => n !== 255).sort((a, b) => a - b).map(n => ({ n, ...part(m.parts.picture, (u, v) => m.parts.of[(v >> 2) * m.w * 4 + (u >> 2)] === n) })))
    return parts.get(m).map(p => {
      let from = 0
      for (let v = p.foot - 3; v <= p.foot; v++) for (let u = 0; u < p.picture.width; u++) if (painted(p.picture, u, v)) { const s = step[index((x * PX + p.x + u) >> 4, (y * PX + p.y + v) >> 4)]; if (s <= LAST) from = Math.max(from, s) }
      return { ...p, id, x: x * PX + p.x, y: y * PX + p.y, from, flat: false }
    })
  })]
}

// What stands there as it is seen at level k, from the back to the front: { id, x, y, w, h, from, picture, whole }, in tiles;
// a place is one of them. `whole`: nothing of it is under water, so that it is what its own picture shows.
export function standsAt(strand, k) {
  const out = [], boxes = new Map(strand.places.map(({ id, m, x, y }) => [id, { id, x, y, w: m.w, h: m.h }]))
  const things = strand.things.map(({ id, x, y }) => ({ id, x, y, w: THINGS[id].w, h: THINGS[id].h }))
  standing(strand).forEach((p, q) => {
    if (p.flat) return
    const line = shownAt(p.high, p.from, k)
    let box = q < things.length ? things[q] : boxes.get(p.id)
    if (!box.picture) { box.picture = { width: box.w * PX, height: box.h * PX, pixels: new Uint8Array(box.w * box.h * PX * PX * 4) }; box.whole = true; box.from = p.from; box.parts = [] }
    if (line > 0) box.whole = false
    box.from = Math.max(box.from, p.from)
    if (!line || p.high - line >= LOW) box.parts.push({ ...p, seen: line ? whatIsLeft(p, line) : p.picture })
  })
  for (const box of [...things, ...boxes.values()]) {
    if (!box.parts?.length) continue
    const { picture, parts: list, ...rest } = box
    for (const { seen, x, y } of list.sort((a, b) => a.y + a.foot - b.y - b.foot)) for (let v = 0; v < seen.height; v++) for (let u = 0; u < seen.width; u++) if (painted(seen, u, v)) {
      const i = (v * seen.width + u) * 4
      picture.pixels.set(seen.pixels.subarray(i, i + 4), ((y - box.y * PX + v) * picture.width + x - box.x * PX + u) * 4)
    }
    out.push({ ...rest, picture })
  }
  return out.sort((a, b) => a.y + a.h - b.y - b.h || a.x - b.x)
}
// cut level at `line` dots over its foot, foam along the cut, no crumb of it left by itself
function whatIsLeft({ picture, foot }, line) {
  const cut = cutAt(picture, new Int32Array(picture.width).fill(foot), line), { width, height, pixels } = cut
  for (const p of patches(Uint8Array.from({ length: width * height }, (_, i) => (pixels[i * 4 + 3] ? 1 : 0)), width)) if (p.length < CRUMB) for (const i of p) pixels.fill(0, i * 4, i * 4 + 4)
  return cut
}
