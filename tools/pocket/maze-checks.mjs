// What a maze of water is measured by (renderer/pocket/maze.js), for the tests
// of the marsh, and of the strand (strand-checks.mjs). Everything is asked of `on`, a byte a cell, `w` to a row: what
// is walked on. So the same questions are put to the maze as it is written down
// and to the finished land, its trees and buildings in the way.
import { distances, spread } from '../../renderer/pocket/maze.js'
import { isWalkable } from '../../renderer/systems/entities.js'

const RAD = Math.PI / 180
const other = v => v ? 0 : 1
const index = (w, [x, y]) => y * w + x
// how far (x, y) lies from a box [x0, y0, x1, y1], its last cells counted in
export const toBox = ([x0, y0, x1, y1], x, y) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1))

// what is reached from a cell, side by side
export function flood(on, w, from) {
  const seen = new Uint8Array(on.length), todo = [index(w, from)]
  seen[todo[0]] = 1
  for (const i of todo) for (const j of [i - 1, i + 1, i - w, i + w]) if (on[j] && !seen[j]) { seen[j] = 1; todo.push(j) }
  return seen
}
// the shortest ways from a cell: `d` in tiles, `from` the cell before
export const ways = (on, w, from) => spread(on, w, [index(w, from)])
// the cells of the shortest way, from the start on
export function path(on, w, { start, goal }) {
  const { from } = ways(on, w, start), out = []
  for (let i = index(w, goal); i >= 0; i = from[i]) out.push(i)
  return out.reverse()
}

// The wrong turns: every spot farthest from the right way in its
// neighbourhood, if it is over 24 tiles' walk off it. What lies behind the
// start or within 32 tiles of it, in the entrance's woods, is no turn.
export function deadEnds(on, w, { start, goal }) {
  const R = 12, h = on.length / w, off = spread(on, w, path(on, w, { start, goal })).d, ends = []
  for (let y = R; y < h - R; y++) for (let x = R; x < start[0]; x++) {
    const long = off[y * w + x]
    if (!(long > 24) || long === Infinity || Math.hypot(x - start[0], y - start[1]) <= 32) continue
    let top = true
    for (let dy = -R; dy <= R && top; dy++) for (let dx = -R; dx <= R; dx++) { const v = off[(y + dy) * w + x + dx]; if (v < Infinity && v > long) { top = false; break } }
    if (top && !ends.some(e => Math.hypot(e.x - x, e.y - y) < 14)) ends.push({ x, y, long })
  }
  return ends
}

// ---- rings and their openings, on the crisp sheet ----
const polar = ({ centre: [cx, cy] }, crisp, x, y) => { const [u, v] = crisp(x, y); return { r: Math.hypot(u - cx, v - cy), deg: Math.atan2(cy - v, u - cx) / RAD, u, v } }
const turn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180)
// `on` with some openings of a ring filled, bank to bank
export function shutRing(on, maze, crisp, ring, opens, w) {
  const out = on.slice()
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue
    const p = polar(maze, crisp, i % w, Math.floor(i / w))
    if (Math.abs(p.r - ring.r) < 2 && opens.some(([deg, wide]) => turn(p.deg, deg) * RAD * ring.r <= wide / 2 + ring.half)) out[i] = 0
  }
  return out
}
// the cells within a ring
export function insideOf(maze, crisp, ring, w, h) {
  const out = new Uint8Array(w * h)
  for (let i = 0; i < out.length; i++) if (polar(maze, crisp, i % w, Math.floor(i / w)).r < ring.r) out[i] = 1
  return out
}
// whether the land on either side of one opening is joined through it, within 14 tiles
export function joins(on, maze, crisp, ring, [deg], w) {
  const [cx, cy] = maze.centre, mid = [cx + ring.r * Math.cos(deg * RAD), cy - ring.r * Math.sin(deg * RAD)]
  const near = new Uint8Array(on.length), todo = [], out = new Set()
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue
    const p = polar(maze, crisp, i % w, Math.floor(i / w))
    if (Math.hypot(p.u - mid[0], p.v - mid[1]) > 14) continue
    near[i] = 1
    if (p.r < ring.r - ring.half) { near[i] = 2; todo.push(i) } else if (p.r > ring.r + ring.half) out.add(i)
  }
  for (const i of todo) {
    if (out.has(i)) return true
    for (const j of [i - 1, i + 1, i - w, i + w]) if (near[j] === 1) { near[j] = 2; todo.push(j) }
  }
  return false
}

// ---- how near, how narrow ----
// the best way from a cell to every other, a way being as good as its worst
// cell; `worth` what each cell is worth. -Infinity where no way leads.
function best(on, w, from, worth) {
  const got = new Float64Array(on.length).fill(-Infinity), heap = []
  const push = i => { let k = heap.push(i) - 1; while (k && got[heap[(k - 1) >> 1]] < got[heap[k]]) { const p = (k - 1) >> 1; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p } }
  const pop = () => {
    const top = heap[0], last = heap.pop()
    if (heap.length) {
      heap[0] = last
      for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && got[heap[c]] > got[heap[m]]) m = c; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m }
    }
    return top
  }
  const s = index(w, from)
  got[s] = worth(s); push(s)
  while (heap.length) {
    const i = pop()
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (!on[j] || got[j] > -Infinity) continue
      got[j] = Math.min(got[i], worth(j)); push(j)
    }
  }
  return got
}
// whoever gets to the goal has been within this many tiles of the box
export const nearest = (on, w, { start, goal, box }) =>
  Math.ceil(best(on, w, start, i => toBox(box, i % w, Math.floor(i / w)))[index(w, goal)])
// For every cell the widest way there: its narrowest spot, in tiles.
export function widths(on, w, start) {
  const inland = distances(on.map(other), w)
  return best(on, w, start, i => inland[i]).map(v => 2 * v - 1)
}
// The same for one goal. The tip of a wrong turn is narrow by itself: he has come
// to its end three tiles off it.
export function narrowest(on, w, { start, goal }) {
  const wide = widths(on, w, start)
  let v = -Infinity
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) v = Math.max(v, wide[index(w, [goal[0] + x, goal[1] + y])])
  return Math.round(v)
}
// The least water straight or slantwise between two shores that lie over
// `apart` tiles from each other on foot; 12 when there is no less than that.
export function leastWater(on, w, { apart }) {
  const least = { l: 12 }
  // whether j is within `apart` of i on foot
  const near = (i, j) => {
    const far = new Map([[i, 0]]), due = [[i]]
    for (let b = 0; b < due.length && b <= apart; b++) for (const k of due[b] ?? []) {
      if (k === j) return true
      if (Math.floor(far.get(k)) !== b) continue
      const x = k % w
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = k + dy * w + dx, v = far.get(k) + Math.hypot(dx, dy)
        if (!on[q] || (dx && dy && !(on[k + dx] && on[k + dy * w])) || v > apart || v >= (far.get(q) ?? Infinity) || Math.abs(x - q % w) > 1) continue
        far.set(q, v); (due[Math.floor(v)] ??= []).push(q)
      }
    }
    return false
  }
  for (let i = 0; i < on.length; i++) if (on[i]) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
    const step = dy * w + dx, len = Math.hypot(dx, dy)
    let k = 1
    while (k * len < least.l && i + step * (k + 1) < on.length && !on[i + step * k]) k++
    const j = i + step * k, l = (k - 1) * len
    if (k > 1 && l < least.l && on[j] && !near(i, j)) { least.l = l; least.at = [i % w, Math.floor(i / w)] }
  }
  leastWater.at = least.at
  return least.l
}

// ---- somebody who has never been there ----
// what a screen shows round him: a round of light on a computer, on a phone held
// sideways all of a low wide picture
export const SCREENS = {
  computer: (dx, dy) => Math.hypot(dx, dy) <= 14 && Math.abs(dy) <= 12,
  phone: (dx, dy) => Math.abs(dx) <= 14 && Math.abs(dy) <= 6,
}
const PACE = 3.75                    // tiles a second, walking
const dice = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

// He sees what the screen shows, remembers it, goes on to the edge of what he
// knows, rather straight ahead than aside, rather near than far, and by whim,
// and turns back at a dead end. He does not go back past the start. `places`:
// boxes [x0, y0, x1, y1], met when something of one is on his screen; the last
// is what he looks for. Hands back how long he took to find it (Infinity: he
// gave up) and the longest he went without meeting a new one, in seconds.
export function walker(on, w, { start, screen, seed, places }) {
  const inland = distances(on.map(other), w), eye = []
  for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) if (screen(dx, dy)) eye.push(dy * w + dx)
  const seen = new Uint8Array(on.length), d = new Float32Array(on.length), from = new Int32Array(on.length), known = new Int32Array(on.length)
  const met = places.map(() => null), last = places.length - 1
  let me = index(w, start), gone = 0, head = [-1, 0], round = 0
  const look = () => {
    for (const e of eye) seen[me + e] = 1
    const x = me % w, y = Math.floor(me / w)
    places.forEach(([x0, y0, x1, y1], k) => { if (met[k] === null && screen(clamp(x, x0, x1) - x, clamp(y, y0, y1) - y)) met[k] = gone })
  }
  look()
  while (met[last] === null && gone < 4000) {
    // everything he knows, by how far it is to walk; the edges of it are where he may go on
    round++
    const due = [[me]], x0 = me % w, y0 = Math.floor(me / w)
    let to = null, edge = null
    d[me] = 0; from[me] = -1; known[me] = round
    for (let b = 0; b < due.length; b++) for (const i of due[b] ?? []) {
      if (Math.floor(d[i]) !== b) continue
      if (to && d[i] > to.v + 30) { b = due.length; break }
      const x = i % w, y = (i - x) / w
      if (i !== me && [i + 1, i - 1, i + w, i - w].some(j => !seen[j])) {
        edge ??= { i }
        if (inland[i] > 1.4) {
          const ahead = ((x - x0) * head[0] + (y - y0) * head[1]) / (Math.hypot(x - x0, y - y0) || 1)
          const v = d[i] - 11 * ahead + 26 * dice(((x >> 4) * 131 + (y >> 4) * 977 + seed * 31) >>> 0)()
          if (!to || v < to.v) to = { v, i }
        }
      }
      for (const [dx, dy, l] of DIRS) {
        const j = i + dy * w + dx, v = d[i] + l
        if (!on[j] || !seen[j] || x + dx >= start[0] || (dx && dy && !(on[i + dx] && on[i + dy * w]))) continue
        if (known[j] !== round || v < d[j] - 1e-4) { known[j] = round; d[j] = v; from[j] = i; (due[Math.floor(v)] ??= []).push(j) }
      }
    }
    if (!(to ??= edge)) break
    const way = []
    for (let i = to.i; i >= 0; i = from[i]) way.push(i)
    way.reverse()
    // (a few steps and he thinks again; a long way back he walks almost to its end)
    const steps = Math.min(way.length - 1, way.length > 40 ? way.length - 8 : 7)
    for (let k = 1; k <= steps && met[last] === null; k++) {
      const dx = way[k] % w - way[k - 1] % w, dy = Math.floor(way[k] / w) - Math.floor(way[k - 1] / w), l = Math.hypot(dx, dy)
      gone += l
      head = head.map((v, q) => 0.8 * v + 0.2 * [dx, dy][q] / l)
      const long = Math.hypot(...head) || 1
      head = head.map(v => v / long)
      me = way[k]
      look()
    }
  }
  const when = met.filter(v => v !== null).sort((a, b) => a - b)
  if (met[last] === null) when.push(gone)
  return { seconds: met[last] === null ? Infinity : met[last] / PACE, longest: Math.max(...when.map((v, k) => v - (when[k - 1] ?? 0))) / PACE }
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)) }

// ---- all of it at once ----
// what is walked on, on a finished map
export const openCells = (map, w, h) => Uint8Array.from({ length: w * h }, (_, i) => { const c = map[Math.floor(i / w)][i % w]; return c && isWalkable(c.tile, c) ? 1 : 0 })
// a box's middle third, every tile it touches
export const middle = ([x0, y0, x1, y1]) => { const w = Math.floor((x1 - x0 + 1) / 3), h = Math.floor((y1 - y0 + 1) / 3); return [x0 + w, y0 + h, x1 - w, y1 - h] }
// whether some of a box is on his screen at (x, y)
const inSight = (screen, [x0, y0, x1, y1], x, y) => screen(clamp(x, x0, x1) - x, clamp(y, y0, y1) - y)

// What is wrong with a maze, in words: nothing, where it is as it should be.
//   maze, crisp   its strokes and lists (plan-marsh.js), and their sheet (layMaze)
//   places        { id, box, near } in the order he comes by them, `near` how many
//                 tiles off everybody passes at most
//   things        the cells of what stands at the end of a wrong turn, [x, y]: he has
//                 come to it, so it makes the turn no narrower
//   dry           all that is no water, a byte a cell: a tree in the way makes a
//                 strait no narrower and two shores no farther apart
export function faultsOf(on, w, { maze, crisp, places, things = [], dry = on }) {
  const { start, goal, rings, ends } = maze, h = on.length / w, faults = [], say = (ok, text) => { if (!ok) faults.push(text) }
  const all = is => { for (let i = 0; i < on.length; i++) if (is(i, i % w, Math.floor(i / w))) return i; return -1 }
  const seen = flood(on, w, start), lost = all((i, x) => on[i] && !seen[i] && x < start[0])
  say(lost < 0, `nobody gets to ${lost % w},${Math.floor(lost / w)}`)
  // the water
  for (const ring of rings) {
    const inside = insideOf(maze, crisp, ring, w, h), kept = flood(shutRing(on, maze, crisp, ring, ring.opens, w), w, start)
    say(all(i => inside[i] && kept[i]) < 0, `ring ${ring.r}: a way in that is not in the list`)
    for (const o of ring.opens) say(joins(on, maze, crisp, ring, o, w), `ring ${ring.r}: shut at ${o[0]}°`)
  }
  // (behind the start lies the entrance, which has water of its own)
  const strait = leastWater(flood(on.map((v, i) => ((v || dry[i]) && i % w <= start[0] ? 1 : 0)), w, start), w, { apart: 30 })
  say(strait >= 6, `${strait.toFixed(1)} tiles of water at ${leastWater.at}`)
  if (!seen[index(w, goal)]) return [...faults, 'no way to the pond']
  // the wrong turns (a tree on the tip of one makes another spot by it the farthest)
  const left = ends.slice()
  for (const e of deadEnds(on, w, maze)) {
    const k = left.findIndex(([x, y]) => Math.hypot(x - e.x, y - e.y) <= 10)
    say(k >= 0, `a wrong turn to ${e.x},${e.y} that is not in the list`)
    if (k >= 0) left.splice(k, 1)
    say(e.long / PACE <= 22, `${Math.round(e.long / PACE)} s to the end of the wrong turn at ${e.x},${e.y}`)
  }
  for (const e of left) faults.push(`no wrong turn to ${e}`)
  // how wide, how long
  const wide = narrowest(on, w, maze)
  say(wide >= 5, `${wide} clear tiles on the right way`)
  const clear = on.slice()
  for (const p of things) clear[index(w, p)] = 1
  for (const end of ends) { const n = narrowest(clear, w, { start, goal: end }); say(n >= 3, `${n} clear tiles on the way to ${end}`) }
  const long = ways(on, w, start).d[index(w, goal)] / PACE, way = path(on, w, maze)
  say(long <= 165, `${Math.round(long)} s to the pond`)
  // the places, in their order
  places.forEach(({ id, box, near }, k) => {
    const n = nearest(on, w, { start, goal, box }), later = places.slice(k + 1)
    say(n <= near, `${id}: one may pass it ${n} tiles off`)
    const without = flood(on.map((v, i) => (v && toBox(box, i % w, Math.floor(i / w)) > near ? 1 : 0)), w, start)
    for (const p of later) say(all((i, x, y) => without[i] && toBox(p.box, x, y) <= 6) < 0, `${p.id}: come to without passing ${id}`)
    for (const [name, screen] of Object.entries(SCREENS)) say(way.some(i => inSight(screen, middle(box), i % w, Math.floor(i / w))), `${id}: not on the screen of a ${name} from the shortest way`)
  })
  return faults
}
