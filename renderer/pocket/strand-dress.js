// The strand dressed (the Kalevanlinna map's third region): its land with its cliffs (strand-land.js, strand-cliffs.js), the
// tall rocks (strand-rocks.js), its seven places where the plan has them, and what is gathered about them, country by
// country: few things together, no two alike side by side, off the ways. And of all that together what is walked on.
// Pure. DOM-free, and never part of the game.
import { distances, spread } from './maze.js'
import { rnd } from './strand-noise.js'
import { RANKS } from '../data/strand-beds.js'
import { THINGS } from '../data/strand-things.js'
import { LIFE } from '../data/kaleva-life.js'
import { STRAND, W, H, ENTRANCE, deckOf } from './plan-strand.js'
import { layShore, LANDS, LAND, DEEP } from './strand-land.js'
import { layCliffs } from './strand-cliffs.js'
import { layWood } from './strand-wood.js'
import { entriesOf } from './life-list.js'
import { stripCell, walkOf } from './strip.js'

const N = W * H
const index = (x, y) => y * W + x
export const plain = id => id.replace(/m$/, '')          // a thing's name, whichever way round it is
export const sortOf = id => id.replace(/\d+m?$/, '')

// ---- all of it together ----
// `monuments` (monuments.js, by name), `rocks` (strand-rocks.js), `things` the sheet of data/strand-things.js and `cliffs` that of the cliffs' sides, pictures;
// `strip` the entrance as set tiles (strip.js), or null for its rules' own (strand-wood.js). Hands back
//   { plan, shore, face, cliffs, ways, lane, rocks, places, sheet, cliffSheet, things, seals, gulls, entrance, open }
// `shore` as layShore has it and the rest as layCliffs; `places` { id, m, x, y }, the tile of a picture's north-west corner;
// `things` { id, x, y }: that of its box; `seals` the same of those that move, each with the water it slips into (`to`), and
// `gulls` [x, y], where flocks stand: the game draws both (kaleva-shore.js), the land has neither; `open`: what is walked on, a byte
// a tile. It is worked out once for the same plan, but for what hangs on the entrance.
const laid = new WeakMap()
export function layStrandParts({ monuments, rocks, things: sheet, cliffs: cliffSheet, strip = null }, plan = STRAND) {
  let was = laid.get(plan)
  if (!was || was.rocks !== rocks || was.sheet !== sheet || was.cliffSheet !== cliffSheet || was.places.some(p => p.m !== monuments[p.id])) laid.set(plan, was = layAll({ monuments, rocks, sheet, cliffSheet }, plan))
  if (was.strip === strip) return was
  const strand = { ...was, strip, entrance: strip ?? layWood(was) }
  strand.open = openOver(strand)
  laid.set(plan, strand)
  return strand
}
function layAll({ monuments, rocks, sheet, cliffSheet }, plan) {
  const shore = layShore(plan), spots = [...Object.entries(plan.places), ['pier', plan.pier]]
  const strand = { plan, shore, ...layCliffs(plan, shore, rocks), rocks, sheet, cliffSheet, places: spots.map(([id, { at: [x, y] }]) => ({ id, m: monuments[id], x, y })), things: [] }
  const all = gather(strand), isSeal = t => sortOf(t.id) === 'seal'
  strand.things = all.filter(t => !isSeal(t))
  strand.seals = all.filter(isSeal).map(t => ({ ...t, to: waterBy(shore, t) }))
  strand.gulls = flocks(strand, all)
  return strand
}

// the tiles that stop him of a thing, and of a place or a tall rock
const holds = ({ id, x, y }) => THINGS[id].foot.flatMap((row, dy) => [...row].flatMap((letter, dx) => (letter === '#' ? [index(x + dx, y + dy)] : [])))
const holdsOf = (cells, x, y) => cells.filter(c => c.kind === 'stop').map(c => index(x + c.dx, y + c.dy))

// What is walked on, everything counted: deep water, cliffs, rocks, places, things, the pier over the sea, and what the
// entrance's own tiles say. A byte a tile.
export function openOver({ plan, shore: { kind }, face, rocks, places, things, entrance }) {
  const wood = [], shut = new Uint8Array(N)
  for (let y = 0; y < entrance.h; y++) for (let x = 0; x < entrance.w; x++) { const c = stripCell(entrance, x, y); if (c) wood.push([index(entrance.x + x, entrance.y + y), walkOf(c.ground, c.prop, c.open) ? 1 : 0]) }
  for (const i of [...rocks.flatMap(r => holdsOf(r.cells, r.x, r.y)), ...places.flatMap(p => holdsOf(p.m.cells, p.x, p.y)), ...things.flatMap(holds)]) shut[i] = 1
  const on = Uint8Array.from(kind, (v, i) => (v !== DEEP && !shut[i] && !face[i] ? 1 : 0))
  for (const [x, y] of deckOf(plan)) on[index(x, y)] = 1
  for (const [i, open] of wood) on[i] = open
  // (what is left over between cliffs, rocks and the sea, where nobody can get to; a nook between the trees stays as it is painted)
  const got = spread(on, W, [index(...plan.start)]).d
  for (let i = 0; i < N; i++) if (got[i] === Infinity) on[i] = 0
  for (const [i, open] of wood) on[i] = open
  return on
}

// ---- what is gathered about ----
const CELL = [8, 6.5], TRIES = 8        // tiles: one gathering at most to a cell of this grid, which is laid loosely; how often it is tried there
const APART = 6, KIN = { grass: 7 }     // no two alike nearer than this; and within it no more than four of a sort, or so many
const FROM_A_WAY = 4                    // tiles from the middle of a way for what stops him; half of that for all else
const middleOf = ({ id, x, y }) => [x + THINGS[id].w / 2, y + THINGS[id].h / 2]
const together = (s, t) => { const [a, b] = middleOf(s), [c, d] = middleOf(t); return Math.hypot(a - c, b - d) < APART + 0.5 }

function gather({ plan, shore: { kind, bed, country }, lane, face, rocks, places }) {
  const { seed } = plan, out = []
  const sea = distances(Uint8Array.from(kind, v => (v === LAND ? 0 : 1)), W), taken = takenBy(plan, rocks, places)
  const cells = []
  for (let gy = 0; gy < H / CELL[1]; gy++) for (let gx = 0; gx < W / CELL[0]; gx++) cells.push({ gx, gy, used: false })

  // can a thing stand there?
  function fits(id, x, y, { land, on: grounds }) {
    const { w, h, foot, flat } = THINGS[id], sort = sortOf(id)
    if (x < 1 || y < 1 || x + w >= W || y + h >= H) return false
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const i = index(x + u, y + v)
      if (taken[i]) return false
      if (!flat && v < h - 1 && !foot[v].includes('#')) continue
      if (LANDS[country[i]] !== land || !grounds.includes(RANKS[bed[i]]) || face[i] || face[i + W]) return false
      if (lane[i] < (foot[v][u] === '#' ? FROM_A_WAY + 0.5 : FROM_A_WAY / 2)) return false
    }
    const mid = index(x + (w >> 1), y + h - 1)
    if (sort === 'juniper' && sea[mid] < 4) return false
    if (sort === 'seal' && sea[mid] > 6) return false
    const own = { id, x, y }, near = out.filter(t => together(t, own)), kin = near.filter(t => sortOf(t.id) === sort)
    return !near.some(t => plain(t.id) === plain(id)) && ![own, ...kin].some(a => out.filter(t => sortOf(t.id) === sort && together(t, a)).length >= (KIN[sort] ?? 4))
  }
  function put(id, x, y) {
    const { w, h } = THINGS[id]
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) taken[index(x + u, y + v)] = 1
    out.push({ id, x, y })
  }
  // one of `list` with its foot about (x, y), if there is room for any of them
  function place(list, x, y, salt, rule) {
    const first = Math.floor(list.length * rnd(x * 8, y * 8, seed + salt)), turned = rnd(x * 8, y * 8, seed + salt + 1) > 0.5
    for (let n = 0; n < list.length; n++) {
      const id = list[(first + n) % list.length] + (turned ? 'm' : ''), X = Math.round(x - THINGS[id].w / 2), Y = Math.round(y) - THINGS[id].h + 1
      if (fits(id, X, Y, rule)) { put(id, X, Y); return true }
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

// The water a seal slips into: the nearest, a tile of it on every side.
function waterBy({ kind }, { id, x, y }) {
  const mx = x + THINGS[id].w / 2 - 0.5, my = y + THINGS[id].h - 1, stays = (u, v) => kind[index(u, v)] !== LAND
  let best = null, least = Infinity
  for (let v = Math.max(1, my - 9); v <= Math.min(H - 2, my + 9); v++) for (let u = Math.max(1, Math.ceil(mx - 9)); u <= Math.min(W - 2, mx + 9); u++) {
    const d = Math.hypot(u - mx, v - my)
    if (d < least && stays(u, v) && stays(u - 1, v) && stays(u + 1, v) && stays(u, v - 1) && stays(u, v + 1)) { best = [u, v]; least = d }
  }
  if (!best) throw new Error(`strand-dress: no water by the seal on ${x},${y}`)
  return best
}

// Where flocks of gulls stand, [x, y]: on land, open all round, near the way but not on it.
function flocks({ plan, shore: { bed, country }, lane, face, rocks, places }, things) {
  const { n, apart, off: [least, most], on: grounds } = plan.gulls, taken = takenBy(plan, rocks, places), out = [], free = []
  for (const { id, x, y } of things) for (let v = -1; v <= THINGS[id].h; v++) for (let u = -1; u <= THINGS[id].w; u++) taken[index(x + u, y + v)] = 1
  const fits = i => !taken[i] && !face[i] && grounds.includes(RANKS[bed[i]])
  for (let y = ENTRANCE.y1 + 3; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = index(x, y)
    if (LANDS[country[i]] === 'pines' || lane[i] < least || lane[i] > most) continue
    if ([-W - 1, -W, 1 - W, -1, 0, 1, W - 1, W, W + 1].every(d => fits(i + d))) free.push([rnd(x, y, plan.seed + 900), x, y])
  }
  for (const [, x, y] of free.sort((a, b) => a[0] - b[0])) if (out.length < n && out.every(([u, v]) => Math.hypot(x - u, y - v) >= apart)) out.push([x, y])
  return out
}

// Where nothing is gathered: in the entrance, on and by the places, the pier, the rocks with what they hide, and wherever somebody of
// the strand's life (data/kaleva-life.js) has a post or goes by, or something of theirs lies.
function takenBy(plan, rocks, places) {
  const taken = new Uint8Array(N), box = (x0, y0, x1, y1) => { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) taken[index(x, y)] = 1 }
  box(0, 0, W - 1, ENTRANCE.y0 - 1); box(ENTRANCE.x0 - 1, ENTRANCE.y0, ENTRANCE.x1 + 1, ENTRANCE.y1 + 1)
  for (const { x, y, w, h } of Object.values(plan.places)) box(x - w / 2 - 1, y - h / 2 - 1, x + w / 2 + 1, y + h / 2 + 1)
  for (const { m, x, y } of places) for (const c of m.cells) box(x + c.dx - 1, y + c.dy - 1, x + c.dx + 1, y + c.dy + 1)
  for (const { cells, x, y } of rocks) for (const c of cells) box(x + c.dx - 1, y + c.dy, x + c.dx + 1, y + c.dy + 1)
  for (const [x, y] of deckOf(plan)) box(x - 2, y - 2, x + 2, y + 2)
  for (const [x, y] of [...entriesOf('strand').map(e => [e.x, e.y]), ...LIFE.strand.places.flatMap(p => [p.stand, ...(p.round ?? [])])]) box(x - 1, y - 1, x + 1, y + 1)
  return taken
}
