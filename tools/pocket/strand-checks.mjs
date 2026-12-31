// What the strand is measured by, for its tests: its land and its water on the grid, its cliffs, how long the ways are and
// how wide, and what stands there. `strand` as renderer/pocket/strand-dress.js hands it back. Lists of what is wrong, in words.
import { flood, ways, widths } from './maze-checks.mjs'
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { distances } from '../../renderer/pocket/maze.js'
import { ORDER, ENTRANCE, zoneOf, deckOf } from '../../renderer/pocket/plan-strand.js'
import { RANKS } from '../../renderer/data/strand-beds.js'
import { THINGS } from '../../renderer/data/strand-things.js'
import { DEEP, LAND, WET, DRY, ROCK, SALT, GRASS, HEATH } from '../../renderer/pocket/strand-land.js'
import { TALL, RUN, PIECES } from '../../renderer/pocket/strand-cliffs.js'
import { sortOf } from '../../renderer/pocket/strand-dress.js'
import { WADE } from '../../renderer/systems/wade.js'

const PACE = 3.75                    // tiles a second, walking
const WIDE = 7, BY_THE_PIER = 5      // tiles
const AROUND = w => [-w - 1, -w, 1 - w, -1, 1, w - 1, w, w + 1]
const SQUARES = w => [[0, 1, w, w + 1], [-1, 0, w - 1, w], [-w, 1 - w, 0, 1], [-w - 1, -w, -1, 0]]
const within = ({ x0, y0, x1, y1 }, w) => i => { const x = i % w, y = (i - x) / w; return x >= x0 && x <= x1 && y >= y0 && y <= y1 }
const named = (i, w) => `${i % w},${Math.floor(i / w)}`
const gather = () => { const faults = new Set(); return { faults, say: (ok, text) => { if (!ok) faults.add(text) } } }
const ownRows = (shore, rows = ENTRANCE.y1 + 1) => { const out = []; for (let y = rows; y < shore.h - 1; y++) for (let x = 1; x < shore.w - 1; x++) out.push(y * shore.w + x); return out }

// What is wrong with the land and the water: a shore is sand, wet first and then dry, but where a cliff is; nothing is narrower
// than two tiles; before every shore the water is shallow, but where the plan keeps it deep.
export function landFaults({ shore, face }) {
  const { w, kind, bed, water } = shore, { faults, say } = gather(), is = i => RANKS[bed[i]]
  // (up to two rows over a cliff's side its top goes to the edge)
  const held = i => [0, 1, 2].some(d => face[i + d * w])
  for (const i of ownRows(shore)) {
    const at = named(i, w), by = AROUND(w)
    if (!face[i]) say((kind[i] === DEEP) === (is(i) === 'sea') && (kind[i] !== DEEP && kind[i] !== LAND) === (is(i) === 'shoal'), `${is(i)} where the water is ${kind[i]}, ${at}`)
    if (!held(i)) say(SQUARES(w).some(q => q.every(d => (kind[i + d] === LAND) === (kind[i] === LAND))), `${kind[i] === LAND ? 'land' : 'water'} one tile wide, ${at}`)
    if (kind[i] !== LAND || held(i)) continue
    say(bed[i] === WET || !by.some(d => kind[i + d] !== LAND), `${is(i)} by the water, ${at}`)
    say(bed[i] <= DRY || !by.some(d => kind[i + d] === LAND && bed[i + d] === WET && !held(i + d)), `${is(i)} by wet sand, ${at}`)
    say(water[i] === 1 || [1, -1, w, -w].every(d => kind[i + d] !== DEEP || water[i + d]), `deep water right by the shore, ${at}`)
  }
  return [...faults]
}

// What is wrong with the cliffs: each in runs of RUN tiles, a piece to a run, on the south shore alone, and going down in steps at both ends;
// it stops him where a piece has rock and nowhere else; what grows on it goes to its edge, and at its ends the beach comes out before its foot.
export function cliffFaults({ shore, face, cliffs, open }) {
  const { w, kind, bed } = shore, { faults, say } = gather(), told = new Uint8Array(face.length), sand = i => kind[i] === LAND && [WET, DRY].includes(bed[i])
  for (const cliff of cliffs) {
    const pieces = cliff.map(r => r.piece).join(' ')
    say(/^(wests( whole)? easts|west2 west1( whole)* east1 east2)$/.test(pieces), `a cliff that does not go down at its ends (${pieces}), ${cliff[0].x},${cliff[0].y}`)
    cliff.forEach((r, n) => {
      const last = cliff[n - 1], at = `${r.x},${r.y}`, step = last && Math.abs(r.y - last.y), { side, turf, sand: beach } = PIECES[r.piece] ?? PIECES.whole
      say(!last || (r.x === last.x + RUN && step <= 2), `a run that does not follow the one before, ${at}`)
      say(!last || step <= (/[we]\w+2/.test(last.piece + r.piece) ? 0 : /s$/.test(last.piece) || /s$/.test(r.piece) ? 1 : 2), `an end that jumps ${step} rows, ${at}`)
      say([GRASS, HEATH, ROCK, SALT].includes(r.top), `${RANKS[r.top]} on a cliff, ${at}`)
      for (let k = 0; k < RUN; k++) {
        const u = r.x + k, edge = side.findIndex(row => row[k] === '#'), before = (r.y + 1) * w + u
        for (let v = 0; v < TALL; v++) {
          const i = (r.y - TALL + 1 + v) * w + u, stops = side[v][k] === '#'
          told[i] = 1
          say(face[i] === (stops ? v + 1 : 0), `${stops ? 'no side' : 'a side'} where a ${r.piece} has ${stops ? 'one' : 'none'}, ${named(i, w)}`)
          say(!stops || !open[i], `a side walked on, ${named(i, w)}`)
        }
        if (turf[k] === '#') for (const d of [0, 1]) { const i = (r.y - TALL + edge - d) * w + u; say(kind[i] === LAND && bed[i] === r.top, `${RANKS[bed[i]]} on the edge of a cliff of ${RANKS[r.top]}, ${named(i, w)}`) }
        if (beach[k] === '#') say(sand(r.y * w + u), `${RANKS[bed[r.y * w + u]]} at a cliff's end, ${u},${r.y}`)
        else say(kind[before] !== LAND || face[before] || sand(before), `${RANKS[bed[before]]} at the foot of a cliff, ${u},${r.y + 1}`)
      }
    })
    // (and the beach goes on beside it)
    for (const [r, d] of [[cliff[0], -1], [cliff.at(-1), RUN]]) say(kind[r.y * w + r.x + d] === LAND && !face[r.y * w + r.x + d], `no beach beside a cliff's end, ${r.x + d},${r.y}`)
  }
  face.forEach((v, i) => say(!v || told[i], `a side of no cliff, ${named(i, w)}`))
  return [...faults]
}

// What is wrong with the ways, over what is walked on: each dry and whole, everything in reach, wide enough at every landmark.
export function wayFaults(strand) {
  const { plan, shore: { w, kind }, open, places, ways: legs } = strand, { faults, say } = gather(), seen = flood(open, w, plan.start), deck = new Set(deckOf(plan).map(([x, y]) => y * w + x))
  open.forEach((v, i) => say(!v || seen[i] || i < (ENTRANCE.y1 + 1) * w, `nobody gets to ${named(i, w)}`))
  // (the way begins where the trail through the wood ends: that one from the line where the maps change over, whole and as wide)
  const row = (ENTRANCE.y0 + kalevaMouth('strand').lines.in) * w, wood = widths(open, w, plan.start).subarray(row, row + w)
  say(Math.max(...wood) >= WIDE, 'the trail through the wood is shut or narrow')
  // (a way goes on through a landmark as if that were not there)
  const stood = new Set(places.flatMap(({ m, x, y }) => m.cells.map(c => (y + c.dy) * w + x + c.dx)))
  const wide = widths(open, w, plan.start), dry = open.map((v, i) => (v && (kind[i] === LAND || deck.has(i)) ? 1 : 0)), on = flood(dry, w, plan.start)
  ORDER.forEach((name, n) => {
    const leg = legs[n]
    say(leg.every((i, k) => !k || [1, -1, w, -w].includes(i - leg[k - 1])), `the way to the ${name} is broken`)
    say(leg.every(i => dry[i] || stood.has(i)), `the way to the ${name} is shut or wet at ${named(leg.find(i => !dry[i] && !stood.has(i)) ?? 0, w)}`)
    say(leg[0] === (n ? legs[n - 1].at(-1) : plan.start[1] * w + plan.start[0]), `the way to the ${name} does not begin where the last one ended`)
    const at = within(zoneOf(name, plan), w), [px, py] = plan.pier.from, before = name === 'pier' ? i => kind[i] === LAND && within({ x0: px - 3, y0: py - 3, x1: px + 3, y1: py + 3 }, w)(i) : at
    say(on.some((v, i) => v && at(i)), `no dry way to the ${name}`)
    let most = 0
    for (let i = 0; i < wide.length; i++) if (wide[i] > most && before(i)) most = wide[i]
    say(Math.round(most) >= (name === 'pier' ? BY_THE_PIER : WIDE), `${name}: a way ${Math.round(most)} tiles wide`)
  })
  return [...faults]
}
// how long the dry way is to each landmark, and how long the way home from the last, straight through the shallows, in seconds
export function seconds({ plan, shore: { w, kind }, open, ways: legs }) {
  const home = ways(open, w, plan.pier.to), back = [], from = plan.start[1] * w + plan.start[0]
  for (let i = from; i >= 0; i = home.from[i]) back.push(i)
  return { out: legs.map(l => (l.length - 1) / PACE), home: back.reduce((s, i) => s + 1 / PACE / (kind[i] === LAND ? 1 : WADE), 0) }
}

const NEAR_A_WAY = 3, NEAR_THE_PIER = 2, BY_IT = 14   // tiles: how far what stops him keeps from the middle of a way; how far within so many tiles of the pier
// What is wrong with what stands and lies there, things and places (strand-dress.js), told once for each.
export function dressFaults(strand) {
  const { plan, shore: { w, kind, bed }, face, ways: legs, lane, rocks, places, things } = strand, { faults, say } = gather()
  const tilesOf = ({ id, x, y }, is) => THINGS[id].foot.flatMap((row, dy) => [...row].flatMap((letter, dx) => (is(letter, dy) ? [(y + dy) * w + x + dx] : [])))
  // no two on one tile
  const whose = new Map(), claim = (who, name, i) => { const was = whose.get(i); say(!was || was.who === who, `${was?.name} and ${name} on one tile, ${named(i, w)}`); whose.set(i, { who, name }) }
  for (const { id, m, x, y } of places) for (const c of m.cells) claim(m, `the ${id}`, (y + c.dy) * w + x + c.dx)
  for (const r of rocks) for (const c of r.cells) claim(rocks, `rock ${r.n}`, (r.y + c.dy) * w + r.x + c.dx)
  for (const t of things) for (const i of tilesOf(t, () => true)) claim(t, t.id, i)
  // on land past the entrance, on no cliff's side; a boulder in the shallows as well; nothing green on wet sand
  for (const t of things) {
    const { flat, w: wide, h, foot } = THINGS[t.id], first = foot.findIndex(row => row.includes('#')), feet = tilesOf(t, (_, dy) => flat || dy >= (first < 0 ? h - 1 : first)), at = `${t.x},${t.y}`
    say(t.y > ENTRANCE.y1 || (t.y >= ENTRANCE.y0 && (t.x > ENTRANCE.x1 || t.x + wide <= ENTRANCE.x0)), `${t.id} is in the entrance, ${at}`)
    say(feet.every(i => kind[i] === LAND || (sortOf(t.id) === 'boulder' && kind[i] !== DEEP)), `${t.id} ${flat ? 'lies' : 'stands'} in the water, ${at}`)
    say(!feet.some(i => face[i]), `${t.id} ${flat ? 'lies' : 'stands'} on a cliff's side, ${at}`)
    say(!['juniper', 'grass'].includes(sortOf(t.id)) || feet.every(i => bed[i] !== WET), `${t.id} grows on wet sand, ${at}`)
  }
  for (const { id, m, x, y } of places) for (const c of m.cells) if (c.kind === 'stop') {
    const i = (y + c.dy) * w + x + c.dx
    // (the pier's posts stand in the water)
    say(kind[i] === LAND || (id === 'pier' && deckOf(plan).some(([a, b]) => Math.abs(b * w + a - i) === w)), `the ${id} stands in the water, ${named(i, w)}`)
    say(!face[i], `the ${id} stands on a cliff's side, ${named(i, w)}`)
  }
  // off the ways (the places are what these lead to: how wide they are there is asked with the ways)
  const near = legs.map(way => { const on = new Uint8Array(kind.length); for (const i of way) on[i] = 1; return distances(on, w) }), [px, py] = plan.pier.from
  for (const t of things) for (const i of tilesOf(t, letter => letter === '#')) {
    const least = Math.hypot(i % w - px, Math.floor(i / w) - py) <= BY_IT ? NEAR_THE_PIER : NEAR_A_WAY, n = near.findIndex(d => d[i] <= least)
    say(n < 0 && lane[i] > least, `${t.id} stands on the way ${n < 0 ? 'home' : `to the ${ORDER[n]}`}, ${t.x},${t.y}`)
  }
  return [...faults]
}

export const strandFaults = strand => [...landFaults(strand), ...cliffFaults(strand), ...wayFaults(strand), ...dressFaults(strand)]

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
const HIGH = { boats: 7, whale: 6, wreck: 11, tower: 12, gate: 6, rings: 0, pier: 5 }   // tiles a landmark stands up from its middle
const GIVES_UP = 6000                // tiles: he has walked enough
const SPARKS = 60                    // how much he goes by them: twice as much as by his nose

// `many` of them, each a little different: how long each took to the end of the pier, in seconds, Infinity for one that gave up.
// Each sees what the screen shows and remembers it; goes to a landmark that is on it; else on to the edge of what he knows,
// rather near than far, straight ahead than aside, where much is new and where he was lately, and never back into the wood.
// He wades where the water is shallow, but takes a longer way over land for it. The sparks on his map tell him about which way the
// next landmark lies (bark.js).
export function explorers(strand, { screen, many }) {
  const { plan, shore: { w, h, kind }, open: on } = strand, N = w * h, sees = SIGHT[screen], [ex, ey] = plan.pier.to, goal = ey * w + ex
  const slow = Float32Array.from(kind, v => (v === LAND ? 1 : 1 / WADE)), marks = [...Object.entries(plan.places).map(([id, p]) => ({ id, ...p })), { id: 'pier', x: plan.pier.from[0], y: plan.pier.from[1], w: 8, h: 8 }]
  const eye = []; for (let dy = -12; dy <= 12; dy++) for (let dx = -20; dx <= 20; dx++) eye.push([dx, dy])
  const known = new Int32Array(N), far = new Float32Array(N), back = new Int32Array(N), due = []
  let round = 0
  return Array.from({ length: many }, (_, who) => {
    const seen = new Uint8Array(N), when = new Float32Array(N), met = new Set(), been = new Set()
    let me = plan.start[1] * w + plan.start[0], gone = 0, head = [0, 1], over = false
    const learn = i => { if (!seen[i]) { seen[i] = 1; when[i] = gone } }
    const light = (cx, cy, r) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r + 7 && cx + u >= 0 && cy + v >= 0 && cx + u < w && cy + v < h) learn((cy + v) * w + cx + u) }
    const at = ({ x, y, w: mw, h: mh }, X, Y) => Math.abs(x - X) < mw / 2 + 3 && Math.abs(y - Y) < mh / 2 + 3.5
    const look = () => {
      const X = me % w, Y = Math.floor(me / w)
      for (const [dx, dy] of eye) if (sees(dx, dy, Y) && X + dx >= 0 && X + dx < w && Y + dy >= 0 && Y + dy < h) learn((Y + dy) * w + X + dx)
      for (const m of marks) {
        const { id, x, y, w: mw, h: mh } = m
        if (!met.has(m) && sees(Math.max(Math.abs(x - X) - mw * 0.18, 0), y > Y ? Math.max(y - Y - HIGH[id], 0) : Math.max(Y - y - mh * 0.17, 0), Y)) met.add(m)
        if (met.has(m) && !been.has(m) && at(m, X, Y)) { been.add(m); if (id === 'pier') for (let u = x; u <= ex; u++) light(u, ey, 4) }
      }
      if (Math.hypot(X - ex, Y - ey) < 1.8) over = true
    }
    look()
    while (!over && gone < GIVES_UP) {
      // everything he knows, by how far it is to walk
      const x0 = me % w, y0 = Math.floor(me / w), wants = [...met].filter(m => !been.has(m)), next = marks.find(m => m.id === ORDER[Math.min(1 + Math.max(-1, ...[...been].map(m => ORDER.indexOf(m.id))), ORDER.length - 1)])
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
          const long = Math.hypot(x - x0, y - y0) || 1, toward = ((x - x0) * (next.x - x0) + (y - y0) * (next.y - y0)) / long / (Math.hypot(next.x - x0, next.y - y0) || 1), ahead = ((x - x0) * head[0] + (y - y0) * head[1]) / long
          let dark = 0
          for (const [dx, dy] of ROUND) if (x + dx > 0 && y + dy > 0 && x + dx < w && y + dy < h && !seen[(y + dy) * w + x + dx]) dark++
          const v = 0.7 * far[i] + 26 * (1 - ahead) + SPARKS * (1 - toward) + 18 * dice(((x >> 4) * 131 + ((y - 64) >> 4) * 977 + who * 31) >>> 0) + (dark < 5 ? 70 : 0) + Math.min(120, 0.8 * Math.max(0, gone - when[i] - 30))
            + (y < WOOD ? (WOOD - y) * 1.6 + (y0 > WOOD + 2 ? 400 : 0) : 0)
          if (!to || v < to.v) to = { v, i }
        }
        for (const [dx, dy, l] of DIRS) {
          const j = i + dy * w + dx
          if (!on[j] || !seen[j] || (dx && dy && !(on[i + dx] && on[i + dy * w]))) continue
          const v = Math.fround(far[i] + l * slow[j])   // (as `far` keeps it: he would miss his own goal by a hair)
          if (known[j] !== round || v < far[j] - 1e-4) { known[j] = round; far[j] = v; back[j] = i; (due[Math.floor(v)] ??= []).push(j) }
        }
      }
      if (!(to ??= edge)) return Infinity
      const way = []
      for (let i = to.i; i >= 0; i = back[i]) way.push(i)
      way.reverse()
      // (a few steps and he thinks again; a long way he walks almost to its end)
      const steps = Math.min(way.length - 1, way.length > 46 ? way.length - 10 : 8)
      for (let k = 1; k <= steps && !over; k++) {
        const dx = way[k] % w - way[k - 1] % w, dy = Math.floor(way[k] / w) - Math.floor(way[k - 1] / w), l = Math.hypot(dx, dy)
        gone += l * slow[way[k]]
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
