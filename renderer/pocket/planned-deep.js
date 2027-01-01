// A Kalevanlinna deep whose country has a plan (plan-mountain.js): its land laid
// by the Wilds' generator following it (plan.js, plan-land.js), in the frame
// every deep has (deep-parts.js: round the mouth the land the outside map shows
// there; the outside's cells taken; the same finish). What the plan names comes
// first, the quest's landmarks with their rows of cairns (one that is a place kept
// as pictures has neither stamp nor cairns), the finds, the places kept as pictures
// (monuments.js) and the region's place, and the land is laid round it; last the
// plan's lines of cairns, on whatever ground is open there.
// The entrance may be set tiles (strip.js): then it is laid as it is and the land
// behind is laid to it.
// Pure in the topology and the country; DOM-free.
import { STAMPS, POINTERS, MARKER } from './kaleva-kit.js'
import { CHAINS } from './kaleva-chain.js'
import { joinPockets } from './kaleva-growth.js'
import { deepBuilder, layBeside, makeHeld, layStamp, markerCells, layPlace, wholeAcross } from './deep-parts.js'
import { makePlan } from './plan.js'
import { layMonument, cellBy } from './monuments.js'
import { layPlannedLand, isGrowth } from './plan-land.js'
import { deadOn } from './few.js'
import { layStrip } from './strip.js'
import { isWaterSkin } from '../terrain/lib.js'

// a line has a cairn to every so many tiles, each within so many of its spot
const EVERY = 8, NEAR = 4

// The deep's land, its edges not yet drawn (finishKalevaDeep, deep-parts.js),
// `planned`, with the pieces it was laid in; `laid` has the landmarks, the place
// and the plan's cairns, [{ x, y, lean }] (`lean` 'e', 'w', or null for one that
// stands upright). `strip`: the region's entrance as set tiles, or null for the
// generator's own; `monuments`: the places kept as pictures, by id (plan.js
// makePlan).
export function layPlannedDeep(T, country, { strip = null, monuments = {} } = {}) {
  const { w, h } = T, data = country.plan, plan = makePlan(data, T, monuments), { marks: names, placeId } = CHAINS[T.name]
  const { b, rng } = deepBuilder(T, T.name)
  const { ours, entrance } = layBeside(b, T, country)
  if (strip) layStrip(b, strip)
  const { hold, holdStamp, holdPlace, keep, nearStamp, kept, bare } = makeHeld(b)

  // ---- what the plan names ----
  const place0 = { a: data.place.x, d: data.place.d }, pictured = id => plan.monuments.some(({ m }) => m.id === id)
  const marks = data.landmarks.map(({ id, x, d }, i) => {
    const next = data.landmarks[i + 1]
    return { id, name: names.find(([n]) => n === id)[1], ...(!pictured(id) && { stamp: STAMPS[id] }), a: x, d, to: next ? { a: next.x, d: next.d } : { ...place0 } }
  })
  for (const m of marks) if (m.stamp) {
    const c = T.cell(m.a, m.d)
    layStamp(b, m.stamp, c.x, c.y, holdStamp)
    for (const p of markerCells(m.stamp, c, T.cell(m.to.a, m.to.d))) { b.p(p.x, p.y, MARKER[T.name], { walkable: true }); hold(p.x, p.y) }
  }
  // (none of them has a shore in its picture, as a landmark may: the banks by them are slanted like all others)
  const finds = data.finds.map(({ id, x, d }) => { const c = T.cell(x, d); layStamp(b, STAMPS[id], c.x, c.y, hold); return { id, ...c } })
  for (const { m, x, y } of plan.monuments) layMonument(b, m, x, y, { holdPlace, keep })
  const place = layPlace(b, T, country, placeId, place0, (x, y) => hold(x, y, 1), cellBy(plan.monuments), plan)

  // ---- the land round it: the entrance and all that lies past it ----
  const own = new Uint8Array(w * h), set = strip ? entrance : () => false
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((entrance(x, y) && !strip) || (ours(x, y) && T.adOf(x, y).d >= T.mouth.length)) own[y * w + x] = 1
  const start = strip ? wayOut(b, T, data.strip.gate) : T.cell(Math.round((T.mouth.a0 + T.mouth.a1) / 2), T.lines.in)
  const pieces = layPlannedLand(b, { plan, ours: (x, y) => b.in(x, y) && own[y * w + x] === 1, kept, bare, set, start, dress: country.dress })
  wholeAcross(b, T)
  // (only what grows is taken up to open a way: never a wall or a grave)
  const stays = (x, y) => set(x, y) || kept(x, y) || (b.prop[y][x] >= 0 && !isGrowth(b.palette[b.prop[y][x]]))
  const { blocked } = joinPockets(b, { T, kept: stays, set, start, dead: deadOn(plan) })
  if (!strip) openBeside(b, T, { entrance, ours })
  const cairns = data.cairns.flatMap(line => layCairns(b, plan, line))
  return { T, b, rng, nearStamp, planned: true, laid: { marks, place: place0, cairns }, place, finds, places: [], pieces, blocked, monuments: plan.monuments }
}

// A nook of the entrance by the land the outside has beside it (still held shut:
// deep-parts.js layBeside) is not shut in: bare ground there is open again.
function openBeside(b, T, { entrance, ours }) {
  const nook = (x, y) => entrance(x, y) && !T.inField(x, y) && !b.walkG[y][x] && b.prop[y][x] < 0 && !isWaterSkin(b.palette[b.ground[y][x]])
  const round = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]], todo = []
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (nook(x, y) && round(x, y).some(([u, v]) => b.in(u, v) && !ours(u, v))) todo.push([x, y])
  for (const [x, y] of todo) if (nook(x, y)) { b.unblock(x, y); for (const [u, v] of round(x, y)) if (nook(u, v)) todo.push([u, v]) }
}

// Where a set entrance is left for the land behind: the open cell of its last
// row nearest to `gate` across.
function wayOut(b, T, gate) {
  const { a0, a1, length } = T.mouth, row = Array.from({ length: a1 - a0 + 1 }, (_, i) => ({ off: Math.abs(a0 + i - gate), ...T.cell(a0 + i, length - 1) }))
  const out = row.filter(c => b.walkable(c.x, c.y)).sort((p, q) => p.off - q.off)[0]
  if (!out) throw new Error(`planned-deep: the ${T.name}'s entrance is shut at its far end`)
  return out
}

// One of the plan's lines of cairns: one to every EVERY tiles of it from its
// start, and one at its end; each on the nearest open cell to its spot with
// nothing on it, beside the trail and not on it (so no lane is cleared for them
// through the wood), and off the places kept as pictures. Hands back the cairns.
function layCairns(b, plan, { lean, pts }) {
  const { T } = plan, spots = [], end = pts.at(-1)
  let s = 0
  pts.slice(1).forEach(([x1, d1], i) => {
    const [x0, d0] = pts[i], L = Math.hypot(x1 - x0, d1 - d0)
    for (; s < L; s += EVERY) spots.push([x0 + (x1 - x0) * s / L, d0 + (d1 - d0) * s / L])
    s -= L
  })
  if (Math.hypot(end[0] - spots.at(-1)[0], end[1] - spots.at(-1)[1]) < EVERY / 2) spots.pop()
  const bare = (x, y) => b.in(x, y) && b.prop[y][x] < 0 && b.walkable(x, y) && !/^ow_(road|dirt)_/.test(b.palette[b.ground[y][x]]) && !plan.built(...plan.tileOf(x, y))
  return [...spots, end].map(([a, d]) => {
    const c = T.cell(Math.round(a), Math.round(d))
    let at = null, off = NEAR
    for (let y = c.y - NEAR; y <= c.y + NEAR; y++) for (let x = c.x - NEAR; x <= c.x + NEAR; x++) {
      const r = Math.hypot(x - c.x, y - c.y)
      if (bare(x, y) && (at ? r < off : r <= off)) { at = { x, y, lean }; off = r }
    }
    if (!at) throw new Error(`planned-deep: no room for a cairn of the ${T.name}'s by ${a.toFixed(0)}, ${d.toFixed(0)}`)
    b.p(at.x, at.y, lean ? POINTERS[T.name][lean] : MARKER[T.name], { walkable: true })
    return at
  })
}
