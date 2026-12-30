// The glue between a pocket region and the running game: the outside map
// and the inside map, swapped where the hero crosses a gate's gap line,
// with the party carried across by the gate's offset. No fade, no message:
// the inside starts as a copy of what the hero sees, so nothing on screen
// changes at the switch. The inside is outdoors: state.cave stays null.
//
// A topology's seam (topology.js) is asked on every step inside: a step
// that lands somewhere else moves the party there, on the same map. The
// funnel has none; a topology that lies about direction will.
import { shiftDeep, shiftState } from '../wilds/shift.js'
import { S, takeOver, bodiesOf, leadOf, forgetSight, clearEffects, reseat } from './common.js'
import { makeMirage, tickMirage, mirageWhere, mirageSceneryAt } from './mirage-session.js'
import { enterMouth, tickMouth, mouthWhere, mouthSceneryAt } from './mouth-session.js'
import { inRegion, inGap, RIDGE } from './layout.js'
import { funnelTopology, VIEW } from './topology.js'
import { buildOutside, isRidge } from './outside.js'
import { buildInside } from './inside.js'

// Both maps are built here, with the run: building the inside takes about
// half a second, which at a gate would be a stall on the very frame that
// must show nothing.
// (A mirage topology, or variant 'mirage', makes the second test map: the
// open edge, mirage-session.js. The calls below pass a mirage on to it. The
// third is built elsewhere, kaleva-session.js: three deeps, each entered
// through a fixed mouth, mouth-session.js, `kind` 'mouth'.)
export function makePocket({ variant = null, topology = null } = {}) {
  if (variant === 'mirage' || topology?.kind === 'mirage') return makeMirage(topology ? { topology } : {})
  topology ??= funnelTopology()
  const pocket = { topology, outside: buildOutside(), inside: null, kept: { outside: [], inside: [] }, where: 'outside', last: null, gate: null, debug: false }
  ready(pocket)
  return pocket
}

// The inside, built and joined to the outside.
function ready(pocket) {
  pocket.inside ??= buildInside(pocket.topology, pocket.outside.map)
  pocket.inside.pairs ??= joinMaps(pocket)
  return pocket.inside
}

const sameLook = (a, b) => a.skin === b.skin && a.overlay === b.overlay && a.tile === b.tile

// The cells the two maps hold in common: every gate's box (topology.js), as
// pairs [outside cell, inside cell]. A gate's copy, and the land outside the
// gate past it, the inside took from the outside when it was built. Under
// the copy the inside's own land begins, and there the outside's ground,
// which nobody ever walks (he is switched inside at the gate), is made a
// picture of it here: so a window that shows more than a copy shows the
// same on both maps. Ridge stays as each map laid it, and is joined only
// where the two agree (they do not past a corner of the region).
function joinMaps(pocket) {
  const T = pocket.topology, out = pocket.outside.map, ins = pocket.inside.map, sq = T.square
  const rim = (x, y) => Math.min(x - sq.x0, y - sq.y0, sq.x0 + sq.size - 1 - x, sq.y0 + sq.size - 1 - y)
  const pairs = []
  for (const g of T.gates) for (let ry = -VIEW.h; ry <= VIEW.h; ry++) for (let rx = -VIEW.w; rx <= VIEW.w; rx++) {
    const ix = g.inside.x + rx, iy = g.inside.y + ry
    if (T.boxOf(ix, iy) !== g) continue
    const X = g.outside.X + rx, Y = g.outside.Y + ry, o = out[Y]?.[X], i = ins[iy]?.[ix]
    if (!o || !i) continue
    if (!T.lookAt(ix, iy).copy) {
      if (isRidge(X, Y) || rim(ix, iy) < RIDGE) { if (!sameLook(o, i)) continue }
      else { takeOver(o, i); o.explored = false }
    }
    pairs.push([o, i])
  }
  return pairs
}

// Bring the two maps in step over every gate's box, at a switch, from the
// map being left: what he has seen there, and what he felled or cleared.
// The cells stay each map's own; sight starts afresh on the map arrived at.
function syncBoxes(pocket, toInside) {
  for (const [o, i] of pocket.inside.pairs ?? []) takeOver(toInside ? i : o, toInside ? o : i)
}

export function enterPocket(state, pocket) {
  state.map = pocket.outside.map
  state.entities = []
  clearEffects(state)
  // (a pocket of several deeps, mirage-session.js makeRegions or
  // mouth-session.js makeMouths, keeps a list for each by its name, and
  // forgets which it was last in: the mirage's one is named `inside`, so it
  // keeps the same two lists as the first map)
  pocket.kept = pocket.regions ? Object.fromEntries(['outside', ...Object.keys(pocket.regions)].map(k => [k, []])) : { outside: [], inside: [] }
  if (pocket.regions) pocket.lastRegion = null
  state.blinkTrail = null
  state.lastBossTile = null
  state.pocket = true
  state.cave = null
  const p = leadOf(state), { x, y } = pocket.outside.spawn
  p.x = x; p.y = y; p.px = x * S + S / 2; p.py = y * S + S / 2
  forgetSight(p)
  pocket.where = 'outside'
  pocket.last = null
  if (pocket.kind === 'mouth') return enterMouth(state, pocket)
  pocket.gate = null
  pocket.anchor = null
}

// A seam: the party moved (dx, dy) tiles on the same map. Effects in
// flight are dropped (carrying what is near across a seam, and making the
// art meet, belongs to the lying-map project).
function carry(state, map, dx, dy) {
  clearEffects(state)
  for (const b of bodiesOf(state)) { b.x += dx; b.y += dy; b.px += dx * S; b.py += dy * S }
  reseat(state, map)
}

// The switch at a gate: the other map under the party, and every place the
// game holds moved by the gate's offset (wilds/shift.js: the party, shots
// in flight, effects, the camera's glide, the walk's sway), so nothing
// notices. A thing lying in a gate's box comes across, by that gate's
// offset; a thing lying elsewhere stays with its map and is there again on
// the way back.
function swap(state, pocket, gate, to, dx, dy) {
  const T = pocket.topology, from = pocket.where
  const gateOf = from === 'inside' ? e => T.boxOf(e.x, e.y) : e => T.boxOfOutside(e.x, e.y)
  const sign = to === 'inside' ? -1 : 1
  const stay = [], ride = [], cross = []
  for (const e of state.entities ?? []) {
    const g = gateOf(e)
    if (!g) stay.push(e)
    else if (g.id === gate.id) ride.push(e)
    else { shiftDeep(e, sign * g.offset.dx, sign * g.offset.dy); cross.push(e) }
  }
  const waiting = pocket.kept?.[to] ?? []
  pocket.kept = { ...pocket.kept, [from]: stay, [to]: [] }
  state.entities = ride
  state.map = to === 'inside' ? pocket.inside.map : pocket.outside.map
  shiftState(state, dx, dy)
  state.entities = [...waiting, ...ride, ...cross]
  reseat(state, state.map)
}

// Once a surface frame, before anything reads the map. Returns what
// happened and the lead's shift in tiles. (`view`, the window in pixels, is
// the mirage's: where it switches depends on what the window shows.)
export function tickPocket(state, pocket, view) {
  if (pocket.kind === 'mirage') return tickMirage(state, pocket, view)
  if (pocket.kind === 'mouth') return tickMouth(state, pocket)
  const lead = leadOf(state), T = pocket.topology
  const now = { x: lead.x, y: lead.y }, last = pocket.last
  const moved = !!last && (last.x !== now.x || last.y !== now.y)
  let res = { switched: null, dx: 0, dy: 0 }
  if (pocket.where === 'outside') {
    if (moved && !inRegion(last.x, last.y) && inRegion(now.x, now.y)) {
      const g = inGap(now.x, now.y)
      const gate = g ? T.gates.find(t => t.id === g.id) : nearestGate(T, now)
      ready(pocket)
      syncBoxes(pocket, true)
      const dx = -gate.offset.dx, dy = -gate.offset.dy
      swap(state, pocket, gate, 'inside', dx, dy)
      pocket.where = 'inside'
      pocket.gate = gate.id
      res = { switched: 'in', dx, dy }
    }
  } else {
    const exit = moved ? T.exitAt(now.x, now.y) : null
    if (exit) {
      const dx = exit.X - now.x, dy = exit.Y - now.y
      syncBoxes(pocket, false)
      swap(state, pocket, T.gates.find(g => g.id === exit.gate), 'outside', dx, dy)
      pocket.where = 'outside'
      res = { switched: 'out', dx, dy }
    } else if (moved) {
      const to = T.seam(last.x, last.y, now.x, now.y)
      if (to) {
        const dx = to.x - now.x, dy = to.y - now.y
        carry(state, state.map, dx, dy)
        res = { switched: null, dx, dy }
      }
      // the patch the hero last stood in
      const p = T.patchOf(lead.x, lead.y)
      if (p) pocket.gate = p.gate.id
    }
  }
  pocket.last = { x: lead.x, y: lead.y }
  return res
}

function nearestGate(T, at) {
  let best = null, bd = Infinity
  for (const g of T.gates) {
    const d = Math.max(Math.abs(at.x - g.outside.X), Math.abs(at.y - g.outside.Y))
    if (d < bd) { bd = d; best = g }
  }
  return best
}

// Where the hero is, for the readout and the sight rule.
export function pocketWhere(state, pocket) {
  if (pocket.kind === 'mirage') return mirageWhere(state, pocket)
  if (pocket.kind === 'mouth') return mouthWhere(state, pocket)
  const { x, y } = leadOf(state)
  if (pocket.where !== 'inside') return { inside: false, ix: x, iy: y, X: x, Y: y, depth: 0 }
  const o = pocket.topology.outsideOf(x, y)
  return { inside: true, ix: x, iy: y, X: o.X, Y: o.Y, depth: pocket.topology.depthOf(x, y) }
}

// Where the scenery stands (renderer.sceneryWorld.offAt), so a tree or a
// tuft in a gate's box is the same one on both maps: null on the outside
// (the map's own cells); inside, a function of the cell: the gate's offset
// in a gate's box, the cell itself in the deep. One function for a run: the
// tile layer keeps its bakes for as long as it is given the same one.
const NO_OFFSET = { offX: 0, offY: 0 }
export function sceneryAt(pocket) {
  if (pocket.kind === 'mirage') return mirageSceneryAt(pocket)
  if (pocket.kind === 'mouth') return mouthSceneryAt(pocket)
  if (pocket.where !== 'inside') return null
  const T = pocket.topology
  if (pocket.offAt?.of !== T) {
    const offs = new Map(T.gates.map(g => [g, { offX: g.offset.dx, offY: g.offset.dy }]))
    pocket.offAt = Object.assign((x, y) => offs.get(T.boxOf?.(x, y)) ?? NO_OFFSET, { of: T })
  }
  return pocket.offAt
}
