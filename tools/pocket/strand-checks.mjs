// What the strand is measured by, for its tests: at each of the six levels of the sea what is in
// reach, how long the ways are and how wide. Everything is asked of `on`, a byte a tile:
// what is walked on. So the same questions are put to the bare land and to the finished one,
// whatever stands on it in the way. Lists of what is wrong, in words.
import { flood, ways, widths } from './maze-checks.mjs'
import { longestLevel } from './longest-level.mjs'
import { distances } from '../../renderer/pocket/maze.js'
import { ORDER, ENTRANCE, zoneOf, deckOf } from '../../renderer/pocket/plan-strand.js'
import { RANKS } from '../../renderer/data/strand-beds.js'
import { THINGS } from '../../renderer/data/strand-things.js'
import { DRY, GREEN, NEVER } from '../../renderer/pocket/strand-land.js'
import { WHAT, ROCK_SIDE, heightsAt, stopsAt } from '../../renderer/pocket/strand-sides.js'
import { standing, sortOf } from '../../renderer/pocket/strand-dress.js'

const LEVELS = [0, 1, 2, 3, 4, 5]
const PACE = 3.75                    // tiles a second, walking
// when he comes to each, from the start, in seconds; and how long the way home may take
const SECONDS = { boats: 21, whale: 52, wreck: 93, tower: 151, pier: 202 }, HOME = 85
const WIDE = 7, BY_THE_PIER = 5      // tiles

// what lies dry at level k, a byte a tile
export const dryAt = (shore, k) => shore.step.map(v => (v <= k ? 1 : 0))
// that and the pier
const bare = (plan, shore) => k => { const on = dryAt(shore, k); for (const [x, y] of deckOf(plan)) on[y * shore.w + x] = 1; return on }
// every tile's ground at level k as a cell of a map has it: `skin` for grass and earth, `bed` for all else
export const groundMap = ({ w, h, step, bed }, k) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
  const name = RANKS[step[y * w + x] <= k ? bed[y * w + x] : 0]
  return name === 'grass' ? { skin: 'ow_grass_0' } : name === 'earth' ? { skin: 'ow_dirt_0' } : { bed: name }
}))
const within = ({ x0, y0, x1, y1 }, w) => i => { const x = i % w, y = (i - x) / w; return x >= x0 && x <= x1 && y >= y0 && y <= y1 }
const named = (i, w) => `${i % w},${Math.floor(i / w)}`

// What is wrong with the ways, over what `openAt(k)` says is walked on at level k.
export function shoreFaults(plan, shore, openAt = bare(plan, shore)) {
  const { w, step } = shore, faults = [], say = (ok, text) => { if (!ok) faults.push(text) }
  const on = Array.from({ length: 6 }, (_, k) => openAt(k)), seen = on.map(o => flood(o, w, plan.start)), zones = ORDER.map(n => within(zoneOf(n, plan), w))
  for (let k = 0; k <= 5; k++) {
    // (an isle stands in the sea till its turn comes, and so does the pier; nooks between the trees of the entrance: strip.js checkStrip)
    const lost = on[k].findIndex((v, i) => v && !seen[k][i] && i >= (ENTRANCE.y1 + 1) * w && (k === 5 || (step[i] > 0 && step[i] <= k)))
    say(lost < 0, `ebb ${k}: nobody gets to ${named(lost, w)}`)
    const shut = k ? seen[k - 1].findIndex((v, i) => v && !seen[k][i]) : -1
    say(shut < 0, `ebb ${k}: ${named(shut, w)} is cut off`)
    ORDER.forEach((name, n) => {
      const got = seen[k].findIndex((v, i) => v && zones[n](i))
      if (n <= k) say(got >= 0, `ebb ${k}: no way to the ${name}`); else say(got < 0, `ebb ${k}: the ${name} is in reach at ${named(got, w)} before its turn`)
    })
  }
  // the ways, one after the other, by the shortest: each to the tile before the landmark, below its middle
  let from = plan.start, gone = 0
  ORDER.forEach((name, n) => {
    const { d } = ways(on[n], w, from), p = plan.places[name], [gx, gy] = p ? [p.x, Math.round(p.y + p.h / 2 + 1)] : plan.pier.to
    let to = -1, near = 14
    for (let i = 0; i < d.length; i++) if (d[i] < Infinity) { const off = Math.hypot(i % w - gx, Math.floor(i / w) - gy); if (off < near) { near = off; to = i } }
    if (to < 0) return
    gone += d[to]; from = [to % w, Math.floor(to / w)]
    const at = gone / PACE, wide = widths(on[n], w, plan.start), [px, py] = plan.pier.from
    say(Math.abs(at - SECONDS[name]) <= SECONDS[name] / 10, `${name}: come to after ${Math.round(at)} s, not ${SECONDS[name]}`)
    // (the pier itself is three tiles wide: what counts is the land before it)
    const before = name === 'pier' ? i => step[i] <= n && within({ x0: px - 3, y0: py - 3, x1: px + 3, y1: py + 3 }, w)(i) : zones[n], least = name === 'pier' ? BY_THE_PIER : WIDE
    let most = 0
    for (let i = 0; i < wide.length; i++) if (wide[i] > most && before(i)) most = wide[i]
    say(Math.round(most) >= least, `${name}: a way ${Math.round(most)} tiles wide`)
  })
  const back = ways(on[5], w, plan.pier.to).d[plan.start[1] * w + plan.start[0]] / PACE
  say(back <= HOME, `${Math.round(back)} s home`)
  return faults
}

const NOTCH = 6, HIGH = 13, FEW = 6   // dots: a notch a side runs across; what counts as high ground; what is wrong with fewer of a tile is no fault
// What is wrong with the heights at level k as they are painted (strand-sides.js paintLevel), told once for each tile. A
// ragged edge has notches of a few dots that a side runs across, so a side is asked together with what is next to it.
export function heightFaults({ plan, shore, heights, rocks, k, painted }) {
  const { w, h, step } = shore, told = new Map(), say = (what, i, dots = 1) => { const at = `ebb ${k}: ${what}`; if (!told.has(at)) told.set(at, new Map()); told.get(at).set(i, (told.get(at).get(i) ?? 0) + dots) }
  const pieces = heightsAt(shore, heights, k)
  for (const id of painted.pieces.keys()) {
    const x0 = id % w, y0 = (id - x0) / w, { z, on, left, wide, X, Y } = pieces(x0, y0), rows = z.length / wide, what = new Uint8Array(z.length), colour = new Uint32Array(z.length)
    for (let ty = y0 - 8; ty < y0 + 20; ty++) for (let tx = x0 - 1; tx < x0 + 17; tx++) {
      const dots = tx >= 0 && tx < w ? painted.what.get(ty * w + tx) : null, squares = painted.squares.get(ty * w + tx)
      if (dots) for (let y = Math.max(0, Y - ty * 16); y < 16 && ty * 16 + y - Y < rows; y++) { const t = (ty * 16 + y - Y) * wide + tx * 16 - X; what.set(dots.subarray(y * 16, y * 16 + 16), t); colour.set(squares.subarray(y * 16, y * 16 + 16), t) }
    }
    const side = t => what[t] === WHAT.side, tile = t => { const y = Math.floor(t / wide); return ((Y + y) >> 4) * w + ((X + t - y * wide) >> 4) }
    // does the ground above stand higher here, and (`rock`) is it no sand?
    const lips = (t, rock) => z[t - wide] - z[t] > 2 && (!rock || on[t - wide] > DRY || what[t - wide] === WHAT.lip)
    const near = (t, rock) => { let high = -Infinity; for (let y = -8; y <= 2; y++) for (let x = -NOTCH; x <= NOTCH; x++) { const q = t + y * wide + x; if (z[q - wide] > high && lips(q, rock)) high = z[q - wide] } return high }
    for (let y = y0 * 16 - Y; y < Math.min(y0 + 16, h) * 16 - Y; y++) for (let x = x0 * 16 - X; x < Math.min(x0 + 16, w) * 16 - X; x++) {
      const t = y * wide + x
      // (what goes on after a few rows is the same side)
      if (side(t) && ![1, 2, 3, 4, 5].some(j => side(t - j * wide))) {
        let end = t, rock = false, low = Infinity
        for (; side(end) && end + wide < z.length; end += wide) { rock ||= ROCK_SIDE.includes(colour[end]); low = Math.min(low, z[end]) }
        const high = lips(t, false) ? z[t - wide] : near(t, false)
        if (!(high > low + 2)) say('a side with no higher ground above it', tile(t)); else if (rock && !lips(t, true) && near(t, true) === -Infinity) say('a side of rock hangs from sand', tile(t))
      }
      // a slit down it
      if (!side(t) && side(t - 1)) { let gap = 1; while (gap < NOTCH && !side(t + gap)) gap++; if (gap < NOTCH) say('a slit in a side', tile(t), FEW / 14) }
      // the back of what stands high, and its edges to the east and west, where they run on for a tile: there is a line and nothing of a side
      // (unless the side of something higher still comes down over them, or to the water before them)
      const over = (t, high) => { for (let j = 0; j < 4 && !side(t); j++) t -= wide; while (side(t) && t > wide) t -= wide; return z[t] >= high }
      const ends = (a, b, step, across) => { for (let j = -8; j <= 8; j++) if (!(z[a + j * step] - z[b + j * step] > HIGH) || left[a + j * step] < 0.95) return false; for (let j = 0; j < 4; j++) { const v = what[b + j * across]; if (v === WHAT.lip || ((v === WHAT.foam || v === WHAT.side) && !over(b + j * across, z[a]))) return true } return false }
      if (z[t + wide] - z[t] > HIGH && ends(t + 5 * wide, t - 4 * wide, 1, wide)) say('more than a line at the back of a height', tile(t))
      if (z[t - 1] - z[t] > HIGH && ends(t - 1, t, wide, 1)) say('more than a line to the east of a height', tile(t))
      if (z[t + 1] - z[t] > HIGH && ends(t + 1, t, wide, -1)) say('more than a line to the west of a height', tile(t))
    }
  }
  // what stops him at an edge is seen, there or on the next tile
  const seen = i => { const dots = painted.what.get(i); return !!dots && dots.some(v => v === WHAT.side || v === WHAT.line) }
  stopsAt(painted).forEach((v, i) => { if (v && ![0, -1, 1, -w, w].some(d => seen(i + d))) say('nothing to see of what stops him', i, FEW) })
  // no tall rock hides a landmark or the middle of a way
  const kept = new Map()
  for (const [name, p] of Object.entries(plan.places)) for (let y = Math.ceil(p.y - p.h / 2); y < p.y + p.h / 2; y++) for (let x = Math.ceil(p.x - p.w / 2); x < p.x + p.w / 2; x++) kept.set(y * w + x, `the ${name}`)
  for (const [x, y] of deckOf(plan)) kept.set(y * w + x, 'the pier')
  heights.ways.slice(0, k + 1).forEach((way, n) => { for (const i of way) kept.set(i, `the way to the ${ORDER[n]}`) })
  for (const r of rocks) for (const c of r.cells) { const i = (r.y + c.dy) * w + r.x + c.dx; if (kept.has(i)) say(`rock ${r.n} covers ${kept.get(i)}`, i, FEW) }
  return [...told].flatMap(([text, tiles]) => [...tiles].filter(([, dots]) => dots > FEW - 0.01).map(([i]) => `${text}, ${named(i, w)}`))
}

// Where two grounds meet in a straight line for more than STRAIGHT tiles, the longest at each level.
const STRAIGHT = 7
export function straightFaults(shore) {
  return LEVELS.flatMap(k => {
    const { tiles, x, y, grounds } = longestLevel(groundMap(shore, k), { x0: 0, y0: 82, x1: shore.w - 1, y1: shore.h - 1 })
    return tiles > STRAIGHT ? [`ebb ${k}: ${grounds} meet in a line of ${tiles} tiles from ${x},${y}`] : []
  })
}

const NEAR_A_WAY = 3, NEAR_THE_PIER = 2, BY_IT = 14   // tiles: how far what stops him keeps from the middle of a way; how far within so many tiles of the pier
const FOOT = 8                       // dots: the lowest of a thing that count as its foot
// What is wrong with what stands and lies there, things and places (strand-dress.js), told once for each.
export function dressFaults(strand) {
  const { plan, shore: { w, step, bed }, heights, painted, rocks, places, things } = strand, faults = new Set(), say = (ok, text) => { if (!ok) faults.add(text) }
  const tilesOf = ({ id, x, y }, is) => THINGS[id].foot.flatMap((row, dy) => [...row].flatMap((letter, dx) => (is(letter, dy) ? [(y + dy) * w + x + dx] : [])))
  // no two on one tile
  const whose = new Map(), claim = (who, name, i) => { const was = whose.get(i); say(!was || was.who === who, `${was?.name} and ${name} on one tile, ${named(i, w)}`); whose.set(i, { who, name }) }
  for (const { id, m, x, y } of places) for (const c of m.cells) claim(m, `the ${id}`, (y + c.dy) * w + x + c.dx)
  for (const r of rocks) for (const c of r.cells) claim(rocks, `rock ${r.n}`, (r.y + c.dy) * w + r.x + c.dx)
  for (const t of things) for (const i of tilesOf(t, () => true)) claim(t, t.id, i)
  // on ground of its own, bared by its own ebb, past the entrance; nothing green where the sea was
  for (const t of things) {
    const { flat, w: wide, h, foot } = THINGS[t.id], first = foot.findIndex(row => row.includes('#')), feet = tilesOf(t, (_, dy) => flat || dy >= (first < 0 ? h - 1 : first)), at = `${t.x},${t.y}`
    say(t.y > ENTRANCE.y1 || (t.y >= ENTRANCE.y0 && (t.x > ENTRANCE.x1 || t.x + wide <= ENTRANCE.x0)), `${t.id} is in the entrance, ${at}`)
    say(feet.every(i => step[i] !== NEVER), `${t.id} ${flat ? 'lies' : 'stands'} in the sea, ${at}`)
    say(feet.every(i => step[i] === NEVER || step[i] <= t.from), `${t.id} is there before its ground, ${at}`)
    say(!['juniper', 'grass'].includes(sortOf(t.id)) || feet.every(i => step[i] === 0), `${t.id} grows where the sea was, ${at}`)
  }
  for (const { id, m, x, y } of places) for (const c of m.cells) if (c.kind === 'stop') {
    const i = (y + c.dy) * w + x + c.dx, turn = ORDER.indexOf(id)
    // (the pier's posts stand in the water)
    say(step[i] <= (turn < 0 ? 5 : turn) || (id === 'pier' && step[i] === NEVER && deckOf(plan).some(([a, b]) => Math.abs(b * w + a - i) === w)), `the ${id}: ${named(i, w)} is under water when he comes`)
  }
  for (let i = 0; i < step.length; i++) say(!GREEN(bed[i]) || step[i] === 0, `grass or heather where the sea was, ${named(i, w)}`)
  // off the ways (the places are what these lead to: how wide they are there is asked with the ways)
  const near = heights.ways.map(way => { const on = new Uint8Array(step.length); for (const i of way) on[i] = 1; return distances(on, w) }), [px, py] = plan.pier.from
  for (const t of things) for (const i of tilesOf(t, letter => letter === '#')) {
    const least = Math.hypot(i % w - px, Math.floor(i / w) - py) <= BY_IT ? NEAR_THE_PIER : NEAR_A_WAY, n = near.findIndex(d => d[i] <= least)
    say(n < 0 && heights.lane[i] > least, `${t.id} stands on the way ${n < 0 ? 'home' : `to the ${ORDER[n]}`}, ${t.x},${t.y}`)
  }
  // nothing on a side, nor with its foot half over one, at any level at which it is there
  for (const p of standing(strand)) {
    const { picture: { width, height, pixels }, foot } = p, name = p.n ? `the ${p.id}'s ${p.n}` : p.id
    for (const k of LEVELS) if (k >= p.from) {
      let n = 0
      for (let v = p.flat ? 0 : Math.max(0, foot - FOOT + 1); v < height; v++) for (let u = 0; u < width; u++) if (pixels[(v * width + u) * 4 + 3] > 127) {
        const X = p.x + u, Y = p.y + v
        if (painted[k].what.get((Y >> 4) * w + (X >> 4))?.[(Y & 15) * 16 + (X & 15)] === WHAT.side) n++
      }
      say(n <= FEW, `ebb ${k}: ${name} ${p.flat ? 'lies' : 'stands'} on a side, ${p.n ? `${p.x >> 4},${(p.y + foot) >> 4}` : `${p.box}`}`)
    }
  }
  return [...faults]
}

// All of it: the ways over what is walked on, the heights at every level, the borders, what stands there.
export const strandFaults = strand => [
  ...shoreFaults(strand.plan, strand.shore, strand.openAt), ...straightFaults(strand.shore), ...dressFaults(strand),
  ...LEVELS.flatMap(k => heightFaults({ ...strand, k, painted: strand.painted[k] })),
]

// ---- somebody who has never been there ----
// what a screen shows round him: a round of light on a computer, larger on the strand than in the wood; on a phone held
// sideways all of a low wide picture
const WOOD = 146                     // the first row that is no wood
const SIGHT = {
  computer: (dx, dy, y) => dx * dx + dy * dy <= (y < WOOD ? 203 : 407) && Math.abs(dy) <= 12 && Math.abs(dx) <= 20,
  phone: (dx, dy) => Math.abs(dx) <= 14 && Math.abs(dy) <= 6,
}
const dice = s => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]
const ROUND = Array.from({ length: 16 }, (_, k) => [Math.round(6 * Math.cos(k * Math.PI / 8)), Math.round(6 * Math.sin(k * Math.PI / 8))])
const TALL = { boats: 7, whale: 6, wreck: 11, tower: 12, gate: 6, rings: 0, pier: 5 }   // tiles a landmark stands up from its middle
const SHOWN = 11, GIVES_UP = 6000    // tiles: so far to either side of its way an ebb shows him the land; and he has walked enough

// `many` of them, each a little different: how long each took to the end of the pier, in seconds, Infinity for one that gave up.
// Each sees what the screen shows and remembers it; goes to a landmark that is on it; else on to the edge of what he knows,
// rather near than far, straight ahead than aside, where much is new and where he was lately, and never back into the wood.
// At each landmark in its turn the sea draws back, and he is shown the way it bares and the next one.
export function explorers(strand, { screen, many }) {
  const { plan, shore: { w, h, step }, heights } = strand, N = w * h, sees = SIGHT[screen], [ex, ey] = plan.pier.to, goal = ey * w + ex
  const open = LEVELS.map(k => strand.openAt(k)), marks = [...Object.entries(plan.places).map(([id, p]) => ({ id, ...p })), { id: 'pier', x: plan.pier.from[0], y: plan.pier.from[1], w: 8, h: 8 }]
  // (a landmark is there to be seen from the ebb on that bares it)
  for (const m of marks) { m.from = m.id === 'pier' ? 4 : Math.max(...strand.places.find(p => p.id === m.id).m.cells.filter(c => c.kind === 'stop').map(c => step[(m.at[1] + c.dy) * w + m.at[0] + c.dx])); m.turn = ORDER.indexOf(m.id) }
  const eye = []; for (let dy = -12; dy <= 12; dy++) for (let dx = -20; dx <= 20; dx++) eye.push([dx, dy])
  const known = new Int32Array(N), far = new Float32Array(N), back = new Int32Array(N), due = []
  let round = 0
  return Array.from({ length: many }, (_, who) => {
    const seen = new Uint8Array(N), when = new Float32Array(N), met = new Set(), been = new Set()
    let me = plan.start[1] * w + plan.start[0], level = 0, gone = 0, head = [0, 1], over = false
    const learn = i => { if (!seen[i]) { seen[i] = 1; when[i] = gone } }
    const light = (cx, cy, r) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r + 7 && cx + u >= 0 && cy + v >= 0 && cx + u < w && cy + v < h) learn((cy + v) * w + cx + u) }
    const at = ({ x, y, w: mw, h: mh }, X, Y) => Math.abs(x - X) < mw / 2 + 3 && Math.abs(y - Y) < mh / 2 + 3.5
    const look = () => {
      const X = me % w, Y = Math.floor(me / w)
      for (const [dx, dy] of eye) if (sees(dx, dy, Y) && X + dx >= 0 && X + dx < w && Y + dy >= 0 && Y + dy < h) learn((Y + dy) * w + X + dx)
      for (const m of marks) {
        const { id, x, y, w: mw, h: mh } = m
        if (!met.has(m) && level >= m.from && sees(Math.max(Math.abs(x - X) - mw * 0.18, 0), y > Y ? Math.max(y - Y - TALL[id], 0) : Math.max(Y - y - mh * 0.17, 0), Y)) met.add(m)
        if (met.has(m) && !been.has(m) && at(m, X, Y)) { been.add(m); if (id === 'pier') for (let u = x; u <= ex; u++) light(u, ey, 4) }
      }
      if (Math.hypot(X - ex, Y - ey) < 1.8) over = true
      const next = marks.find(m => m.turn === level)
      if (level < 4 && at(next, X, Y)) {
        level++
        for (const i of heights.ways[level]) light(i % w, Math.floor(i / w), SHOWN)
        met.add(marks.find(m => m.turn === level))
      }
    }
    look()
    while (!over && gone < GIVES_UP) {
      // everything he knows, by how far it is to walk
      const on = open[level], x0 = me % w, y0 = Math.floor(me / w), wants = [...met].filter(m => !been.has(m))
      round++; due.length = 0; due.push([me]); far[me] = 0; back[me] = -1; known[me] = round
      let to = null, edge = null
      for (let b = 0; b < due.length; b++) for (const i of due[b] ?? []) {
        if (Math.floor(far[i]) !== b) continue
        const x = i % w, y = (i - x) / w
        if (i === goal || wants.some(m => Math.abs(x - m.x) < m.w / 2 + 2.5 && Math.abs(y - m.y) < m.h / 2 + 3)) { to = { i }; b = due.length; break }
        if (to && 0.7 * far[i] > to.v) { b = due.length; break }
        if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue
        let fresh = 0, wide = 0
        for (const j of [i + 1, i - 1, i + w, i - w]) { if (!seen[j]) fresh++; if (on[j]) wide++ }
        if (fresh && i !== me) edge ??= { i }
        if (fresh && wide > 2) {
          const long = Math.hypot(x - x0, y - y0) || 1, ahead = ((x - x0) * head[0] + (y - y0) * head[1]) / long
          let dark = 0
          for (const [dx, dy] of ROUND) if (x + dx > 0 && y + dy > 0 && x + dx < w && y + dy < h && !seen[(y + dy) * w + x + dx]) dark++
          const v = 0.7 * far[i] + 26 * (1 - ahead) + 18 * dice(((x >> 4) * 131 + ((y - 64) >> 4) * 977 + who * 31) >>> 0) + (dark < 5 ? 70 : 0) + Math.min(120, 0.8 * Math.max(0, gone - when[i] - 30))
            + (y < WOOD ? (WOOD - y) * 1.6 + (y0 > WOOD + 2 ? 400 : 0) : 0)
          if (!to || v < to.v) to = { v, i }
        }
        for (const [dx, dy, l] of DIRS) {
          const j = i + dy * w + dx
          if (!on[j] || !seen[j] || (dx && dy && !(on[i + dx] && on[i + dy * w]))) continue
          const v = far[i] + l
          if (known[j] !== round || v < far[j] - 1e-4) { known[j] = round; far[j] = v; back[j] = i; (due[Math.floor(v)] ??= []).push(j) }
        }
      }
      if (!(to ??= edge)) return Infinity
      const way = []
      for (let i = to.i; i >= 0; i = back[i]) way.push(i)
      way.reverse()
      // (a few steps and he thinks again; a long way he walks almost to its end)
      const steps = Math.min(way.length - 1, way.length > 46 ? way.length - 10 : 8), was = level
      for (let k = 1; k <= steps && !over && level === was; k++) {
        const dx = way[k] % w - way[k - 1] % w, dy = Math.floor(way[k] / w) - Math.floor(way[k - 1] / w), l = Math.hypot(dx, dy)
        gone += l
        head = [head[0] * 0.8 + 0.2 * dx / l, head[1] * 0.8 + 0.2 * dy / l]
        const long = Math.hypot(...head) || 1
        head = head.map(v => v / long)
        me = way[k]
        look()
      }
    }
    return over ? gone / PACE : Infinity
  })
}
