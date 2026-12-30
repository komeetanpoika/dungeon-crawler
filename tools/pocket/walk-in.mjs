// A walk to a region's place by someone who knows only what the signpost says
// ("North through the gap in the rocks. The split boulder stands in the first
// pass."), to see whether the landmarks and the cairns bring him there.
//
//   node tools/pocket/walk-in.mjs [--from 64] [--at 214,238,262]
//
// prints a walk into the mountain from each start: `--from` tiles in, at each
// column of `--at`. The tests call walkIn (test/kaleva-way.test.js).
//
// He sees what lies within `sight` tiles of him and inside his window, whole
// tiles only (rocks and trees hide nothing out of doors: systems/entities.js).
// He plans over what he has seen, and past the edge of that knows nothing: he
// walks to the edge that lies nearest where he wants to be, half the steps
// there counted, and thinks again every four steps. What he wants, in turn:
//   - inwards, until he sees a cairn, or the first landmark whole
//   - from a cairn that leans, the next on the side it leans to; from an upright
//     one, the next further in; none in sight: on the way he was going
//   - once the first landmark is whole in sight, to it; from a landmark along
//     its row of upright cairns until the next is whole in sight
//   - from the last until the place's middle is in sight, and to it
// Everything is read off the map's cells; `laid` (the region's landmarks in
// their order, and its place) tells him only what he looks for next, and
// where to look at the map for it.
import { pathToFileURL } from 'node:url'
import { POINTERS, MARKER, STAMPS } from '../../renderer/pocket/kaleva-kit.js'
import { stampCells } from '../../renderer/pocket/kaleva-chain.js'
import { TILE } from '../../renderer/systems/entities.js'

const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
const AHEAD = 14      // how far on he looks when he goes by a bearing
const ROW = 10        // a landmark's row of cairns stands within this of it
const BY = 4, THERE = 6   // he is at a landmark this near its middle, at the place this near

// `startA` across, `startD` in; `most` steps in all. Hands back whether he
// stands at the place, his steps, where he ended ([across, depth]) and what he
// was looking for then (null at the place).
export function walkIn(map, T, laid, { startA, startD = 8, sight = 14, view = { w: 1024, h: 693 }, most = 600 }) {
  const h = map.length, w = map[0].length
  const reachX = Math.floor(view.w / 64 - 0.5), reachY = Math.floor(view.h / 64 - 0.5)
  // (back over the line that switches him out he does not go)
  const open = new Uint8Array(w * h), depth = new Int32Array(w * h), seen = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const { d } = T.adOf(x, y), i = y * w + x
    depth[i] = d
    open[i] = map[y][x].tile === TILE.FLOOR && d >= T.lines.out ? 1 : 0
  }
  const cellAt = (a, d) => T.cell(Math.round(a), Math.round(d))

  let { x, y } = cellAt(startA, startD), steps = 0
  for (let r = 1; !open[y * w + x]; r++) for (const a of [startA + r, startA - r]) { const c = cellAt(a, startD); if (open[c.y * w + c.x]) { x = c.x; y = c.y; break } }

  const sees = (X, Y) => Math.abs(X - x) <= reachX && Math.abs(Y - y) <= reachY && Math.hypot(X - x, Y - y) <= sight
  const look = () => { for (let Y = Math.max(0, y - reachY); Y <= Math.min(h - 1, y + reachY); Y++) for (let X = Math.max(0, x - reachX); X <= Math.min(w - 1, x + reachX); X++) if (sees(X, Y)) seen[Y * w + X] = 1 }

  // His way over what he has seen to where `want(x, y)` (how far a cell is from
  // where he wants to be, never less than 0) and half the steps there come to
  // least: a cell at the edge of what he has seen, or the very spot. Null if
  // there is none.
  function plan(want) {
    const from = new Int32Array(w * h).fill(-1), len = new Int32Array(w * h), me = y * w + x, reached = [me]
    let best = -1, least = Infinity
    from[me] = me
    for (const i of reached) {
      const cx = i % w, cy = (i - cx) / w
      let edge = false
      for (const [dx, dy] of WAYS) {
        const X = cx + dx, Y = cy + dy, j = Y * w + X
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue
        if (!seen[j]) { edge = true; continue }
        if (!open[j] || from[j] >= 0 || (dx && dy && !(open[cy * w + X] && open[Y * w + cx]))) continue
        from[j] = i; len[j] = len[i] + 1; reached.push(j)
      }
      const far = want(cx, cy), cost = far + len[i] / 2
      if (i !== me && (edge || far < 1) && cost < least) { least = cost; best = i }
    }
    if (best < 0) return null
    const way = []
    for (let i = best; i !== me; i = from[i]) way.push(i)
    return way.reverse()
  }
  // walks by `want()` until `found()` holds; false if it does not within `within` steps
  function go(want, found, within) {
    const end = Math.min(most, steps + within)
    let way = []
    for (let n = 0; ; n++) {
      look()
      if (found()) return true
      if (steps >= end) return false
      if (!way.length || n % 4 === 0) way = plan(want())
      if (!way?.length) return false
      const i = way.shift()
      x = i % w; y = (i - x) / w; steps++
    }
  }
  const to = (tx, ty) => () => (X, Y) => Math.hypot(X - tx, Y - ty)
  const by = (tx, ty, r) => () => Math.hypot(tx - x, ty - y) <= r

  // ---- what he can tell from the ground ----
  const LEAN = new Map([[POINTERS[T.name].e, 1], [POINTERS[T.name].w, -1], [MARKER[T.name], 0]]), been = new Set()
  // the cairns in sight he has not been at, the nearest first
  const cairns = () => {
    const out = []
    for (let Y = Math.max(0, y - reachY); Y <= Math.min(h - 1, y + reachY); Y++) for (let X = Math.max(0, x - reachX); X <= Math.min(w - 1, x + reachX); X++) {
      const lean = LEAN.get(map[Y][X].overlay)
      if (lean !== undefined && sees(X, Y) && !been.has(Y * w + X)) out.push({ x: X, y: Y, lean, off: Math.hypot(X - x, Y - y) })
    }
    return out.sort((p, q) => p.off - q.off)
  }
  const whole = mark => { const c = T.cell(mark.a, mark.d); return stampCells(STAMPS[mark.id], c.x, c.y).every(s => sees(s.x, s.y) && map[s.y][s.x].overlay === s.spec) }
  const end = during => { const { a, d } = T.adOf(x, y); return { ok: during === null, steps, at: [a, d], during } }

  // ---- in, and along the cairns, until the first landmark is in sight ----
  const [first] = laid.marks
  if (!go(() => (X, Y) => T.deep.depth - depth[Y * w + X], () => whole(first) || cairns().length > 0, 220)) return end('the first cairn')
  let last = null, dir = null
  while (!whole(first)) {
    const next = () => cairns().find(c => !last || (last.lean ? (c.x - last.x) * last.lean > -3 : depth[c.y * w + c.x] > depth[last.y * w + last.x]))
    const c = next()
    if (c) {
      const at = by(c.x, c.y, 1.5)
      if (!go(to(c.x, c.y), () => whole(first) || at(), 80)) return end('a cairn he saw')
      been.add(c.y * w + c.x)
      if (c.lean) dir = [c.lean, 0]
      else if (last) { const L = Math.hypot(c.x - last.x, c.y - last.y); dir = [(c.x - last.x) / L, (c.y - last.y) / L] }
      last = c
    } else if (!dir || !go(() => to(x + AHEAD * dir[0], y + AHEAD * dir[1])(), () => whole(first) || !!next(), 40)) return end('the next cairn')
  }

  // ---- from landmark to landmark, and to the place ----
  const place = T.cell(laid.place.a, laid.place.d)
  for (const [i, mark] of laid.marks.entries()) {
    const c = T.cell(mark.a, mark.d), next = laid.marks[i + 1]
    if (!go(to(c.x, c.y), by(c.x, c.y, BY), 60)) return end(mark.name)
    // the row: the upright cairns by it that stand further in than it does
    let sx = 0, sy = 0
    for (let Y = c.y - ROW; Y <= c.y + ROW; Y++) for (let X = c.x - ROW; X <= c.x + ROW; X++)
      if (map[Y][X].overlay === MARKER[T.name] && Math.hypot(X - c.x, Y - c.y) <= ROW && depth[Y * w + X] > mark.d) { sx += X - c.x; sy += Y - c.y }
    const L = Math.hypot(sx, sy), what = next ? next.name : 'the place'
    if (!L) return end(what)
    const along = () => { const t = Math.max(0, ((x - c.x) * sx + (y - c.y) * sy) / L) + AHEAD; return to(c.x + t * sx / L, c.y + t * sy / L)() }
    if (!go(along, () => next ? whole(next) : sees(place.x, place.y), 120)) return end(what)
  }
  return end(go(to(place.x, place.y), by(place.x, place.y, THERE), 60) ? null : 'the place')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { layKaleva } = await import('../../renderer/pocket/kaleva-lay.js'), { given } = await import('./lay-land.mjs')
  const flag = (name, dflt) => { const i = process.argv.indexOf(name); return i < 0 ? dflt : process.argv[i + 1] }
  const startD = Number(flag('--from', 64)), { lands, deeps } = layKaleva(given()), { map, laid } = deeps.mountain, topology = lands.mountain.T
  for (const startA of flag('--at', '214,238,262').split(',').map(Number)) {
    const r = walkIn(map, topology, laid, { startA, startD })
    console.log(`from ${startA}, ${startD}: ${r.ok ? 'at the place' : `lost by ${r.at.join(', ')}, looking for ${r.during},`} after ${r.steps} steps (${(r.steps / 3.75).toFixed(0)} s)`)
  }
}
