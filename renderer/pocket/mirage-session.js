// The mirage in the running game (mirage.js has the layout and the maths):
// the outside map and a deep, swapped under the hero where his window's
// box holds nothing but plain sand. The sand in the box is carried across
// cell for cell (what it looks like, what he has seen of it, where its
// scenery stands), so the frame after the switch is the frame before it.
// The outside's land and the desert's frayed edge are never written to;
// the sand is: after a way out, the outside's sand in view is the deep's.
//
// One outside may open onto several deeps (the Kalevanlinna map: a field
// for each, field.js), each a region keyed by name; the mirage is the case
// of one, named `inside`. Each region keeps its own map, things, followers'
// fields, last crossing and window box.
import { shiftDeep, shiftState } from '../wilds/shift.js'
import { takeOver, leadOf, bodiesOf, reseat } from './common.js'
import { buildNavGrid } from '../systems/nav.js'
import { warmPartyFields, takePartyFields } from '../systems/party.js'
import { mirageTopology, boxFor, MIRAGE_SEED, OUTSIDE, HYST, STEP, VIRTUAL } from './mirage.js'
import { buildMirageOutside, buildDeep } from './mirage-maps.js'

const DEFAULT_VIEW = { w: 1920, h: 1080 }
// the box that is carried is the window's box and the hysteresis round it
const G = HYST + 1

// The pocket for an outside `{ map, w, h, spawn, signs? }` and its regions
// `[{ name, topology, inside: { map, … }, carry? }]`, all built beforehand.
// Each map keeps, for every cell, where its scenery stands (`off`: the
// world tile less the cell, two numbers a cell): a cell carried from the
// other map stands where it stood there. Regions are asked in the order
// given (`pocket.regions` keeps it: names are words, never array indices).
export function makeRegions({ seed, outside, regions }) {
  outside.off ??= new Int32Array(outside.w * outside.h * 2)
  // What a map costs the game the first time it stands on it is paid here,
  // not on the frame of the first switch: the path grids (a tenth of a
  // second for a deep) and the followers' fields (megabytes each).
  buildNavGrid(outside.map); buildNavGrid(outside.map, { ward: true })
  const records = {}, kept = { outside: [] }, fields = { outside: null }, anchors = {}
  for (const { name, topology: T, inside, carry } of regions) {
    const r = inside
    r.topology = T
    r.w = T.w; r.h = T.h
    r.off = new Int32Array(T.w * T.h * 2).fill(T.virtual ?? VIRTUAL)
    if (carry) r.carry = carry
    buildNavGrid(r.map); buildNavGrid(r.map, { ward: true })
    // the followers' fields are warmed on the open rim: a field's middle, the mirage's west side
    const rim = T.cell ? T.cell(Math.floor((T.stretch.a0 + T.stretch.a1) / 2), 0) : { x: T.square.x0, y: T.square.y0 + (T.deep >> 1) }
    records[name] = r; kept[name] = []; fields[name] = warmPartyFields(r.map, rim); anchors[name] = null
  }
  const pocket = { kind: 'mirage', seed, outside, regions: records, where: 'outside', kept, fields, anchors,
    lastRegion: null, last: null, gate: null, debug: false }
  // For the readers of the one-deep shape (session.js, debug.js, game.js,
  // the tools): the region he is in, else the one he was last in, else the
  // first. `anchor` set to null (session.js enterPocket) forgets every
  // region's last crossing.
  const firstName = Object.keys(records)[0]
  const current = () => pocket.where !== 'outside' ? pocket.where : pocket.lastRegion ?? firstName
  Object.defineProperties(pocket, {
    topology: { get: () => pocket.regions[current()].topology },
    inside: { get: () => pocket.regions[firstName] },
    _box: { get: () => pocket.regions[current()]._box },
    anchor: {
      get: () => pocket.anchors[current()],
      set: v => { if (v == null) for (const k of Object.keys(pocket.anchors)) pocket.anchors[k] = null; else pocket.anchors[current()] = v },
    },
  })
  return pocket
}

// The mirage: its outside and one deep, built here with the run (the deep
// takes over a second).
export function makeMirage({ topology = mirageTopology() } = {}) {
  const outside = buildMirageOutside()
  outside.w = OUTSIDE; outside.h = OUTSIDE
  return makeRegions({ seed: MIRAGE_SEED, outside, regions: [{ name: 'inside', topology, inside: buildDeep(topology) }] })
}

// The region's window box for this window (its fit: a window too big for
// the region gets the largest box that still has a core).
function boxOf(R, view) {
  if (R._view?.w !== view.w || R._view?.h !== view.h) { R._view = { w: view.w, h: view.h }; R._box = R.topology.fit(boxFor(view)) }
  return R._box
}

// Carry the box round outside cell p / deep cell q from one map to the
// other. Only plain ground is carried, either way, and only where the
// region's `carry` allows the deep cell: a deep's barrier by the open rim
// is never written onto the outside's field (the outside's own cell
// stays), nor opened by the field's ground on the way in (an old
// crossing's offset can lead there; the deep's own cell stays).
// Returns whether a cell was refused.
function copyBox(pocket, R, toInside, p, q, box) {
  const T = R.topology, out = pocket.outside, ins = R, carry = R.carry
  let refused = false
  for (let ry = -box.u - G; ry <= box.d + G; ry++) for (let rx = -box.l - G; rx <= box.r + G; rx++) {
    const X = p.x + rx, Y = p.y + ry, x = q.x + rx, y = q.y + ry
    if (!T.plain(X, Y)) continue
    const o = out.map[Y][X], i = ins.map[y]?.[x]
    if (!i) continue
    if (carry && !carry(x, y)) { refused = true; continue }
    const ko = (Y * out.w + X) * 2, ki = (y * ins.w + x) * 2
    if (toInside) { takeOver(i, o); i.visible = false; ins.off[ki] = out.off[ko] + X - x; ins.off[ki + 1] = out.off[ko + 1] + Y - y }
    else { takeOver(o, i); o.visible = false; out.off[ko] = ins.off[ki] + x - X; out.off[ko + 1] = ins.off[ki + 1] + y - Y }
  }
  return refused
}

const inBoxOf = (lead, box) => e => e.x >= lead.x - box.l - G && e.x <= lead.x + box.r + G && e.y >= lead.y - box.u - G && e.y <= lead.y + box.d + G
const mapOf = (pocket, where) => where === 'outside' ? pocket.outside : pocket.regions[where]

// The other map under the party, and every place the game holds moved by
// (dx, dy) (wilds/shift.js), so nothing notices. A thing in the box comes
// across; a thing elsewhere stays with its map and is there again on the
// way back. What came into a region from the outside remembers which and
// by how much (`_mirage`). Each map keeps its own followers' and chase
// fields (filled again in place; a fresh one of a deep's size on every
// switch is a stutter).
function swapMaps(state, pocket, to, dx, dy, box) {
  const from = pocket.where, inBox = inBoxOf(leadOf(state), box)
  const chase = state._flowFields
  const stay = [], ride = []
  for (const e of state.entities ?? []) (inBox(e) ? ride : stay).push(e)
  const waiting = pocket.kept[to] ?? []
  pocket.kept = { ...pocket.kept, [from]: stay, [to]: [] }
  state.entities = ride
  state.map = mapOf(pocket, to).map
  shiftState(state, dx, dy)
  for (const e of ride) { if (to !== 'outside') e._mirage = { region: to, dx, dy }; else delete e._mirage }
  state.entities = [...waiting, ...ride]
  reseat(state, state.map)
  const mine = pocket.fields[to]
  pocket.fields[from] = { ...takePartyFields(state, mine), chase }
  if (mine?.chase) state._flowFields = mine.chase
  // (the map arrived at holds no lit cell: see cross)
  for (const b of bodiesOf(state)) { b._fovLitMap = state.map; b._fovLit = [] }
}

// `keep`: the cells of the map arrived at that are the same on both maps
// (the window's box round him), when the shift is whole chunks and the box
// held nothing but plain ground, all of it carried: the game moves the tile
// cache's chunks along by it (renderer.rekeyTiles), so the switch frame
// draws nothing again. Null: the cache starts over on the new map.
// `to` is a region's name or 'outside'.
function cross(state, pocket, to, p, q, box) {
  const toInside = to !== 'outside', name = toInside ? to : pocket.where, R = pocket.regions[name]
  // Nothing stays lit on the map he leaves, and nothing lit is carried
  // (copyBox): sight then need not sweep every cell of the map he arrives
  // on, as it does for a map it does not know (entities.js computePlayerFOV).
  for (const b of bodiesOf(state)) if (b._fovLitMap === state.map) for (const c of b._fovLit ?? []) c.visible = false
  const refused = copyBox(pocket, R, toInside, p, q, box)
  const dx = toInside ? q.x - p.x : p.x - q.x, dy = toInside ? q.y - p.y : p.y - q.y
  swapMaps(state, pocket, to, dx, dy, box)
  pocket.anchors[name] = { p, q }
  pocket.lastRegion = name
  pocket.where = to
  const h = toInside ? q : p
  const carried = !refused && dx % STEP === 0 && dy % STEP === 0 && R.topology.clearBox(p.x, p.y, box)
  return { switched: toInside ? 'in' : 'out', dx, dy,
    keep: carried ? { x0: h.x - box.l, y0: h.y - box.u, x1: h.x + box.r, y1: h.y + box.d } : null }
}

// A thing that came into region R with him and lies where the outside is
// not yet the deep (the cell it came from is no core cell) lies, in truth,
// on the outside's ground. Once it is out of the box it goes back there:
// he may leave the deep by another way and look for it.
function sendHome(state, pocket, R, box) {
  const T = R.topology, inBox = inBoxOf(leadOf(state), box)
  const away = e => e._mirage && !inBox(e) && !T.core(e.x - e._mirage.dx, e.y - e._mirage.dy, box)
  if (!(state.entities ?? []).some(away)) return
  const keep = []
  for (const e of state.entities) {
    if (!away(e)) { keep.push(e); continue }
    shiftDeep(e, -e._mirage.dx, -e._mirage.dy)
    delete e._mirage
    pocket.kept.outside.push(e)
  }
  state.entities = keep
}

// Once a surface frame, before anything reads the map. `view` is the
// window in pixels. Returns what happened and the lead's shift in tiles.
export function tickMirage(state, pocket, view = DEFAULT_VIEW) {
  const lead = leadOf(state)
  const now = { x: lead.x, y: lead.y }, last = pocket.last ?? now
  let res = { switched: null, dx: 0, dy: 0, keep: null }
  if (pocket.where === 'outside') {
    // each region's core with its own box, in the order the regions were given
    for (const [name, R] of Object.entries(pocket.regions)) {
      const T = R.topology, box = boxOf(R, view)
      if (!T.core(now.x, now.y, box)) continue
      res = cross(state, pocket, name, now, T.enterAt(now, last, pocket.anchors[name]), box)
      break
    }
  } else {
    // near the last crossing the way out is that crossing's, walked back;
    // elsewhere it is past the rim, at a step that fits (mirage.js)
    const name = pocket.where, R = pocket.regions[name], T = R.topology, box = boxOf(R, view)
    const near = T.exitNear(now, box, pocket.anchors[name])
    const out = near ? (near.out ? near.p : null) : T.exitFar(now, box)?.p
    if (out) res = cross(state, pocket, 'outside', out, now, box)
    else sendHome(state, pocket, R, box)
  }
  pocket.last = { x: lead.x, y: lead.y }
  return res
}

// Where the hero is, for the readout and the sight rule.
export function mirageWhere(state, pocket) {
  const { x, y } = leadOf(state)
  if (pocket.where === 'outside') return { inside: false, ix: x, iy: y, X: x, Y: y, depth: 0, rim: 0 }
  const T = pocket.regions[pocket.where].topology, o = T.outsideOf(x, y)
  return { inside: true, ix: x, iy: y, X: o.X, Y: o.Y, depth: T.depthOf(x, y), rim: T.rimDepth(x, y) }
}

// Where the scenery stands on the map he is on (renderer.sceneryWorld.offAt):
// a cell's own place, or the place of the cell it was carried from. One
// function for the run, on every map: the tile layer drops its bakes when
// it is given another, and the chunks on screen are to be carried across a
// switch. The answer is one object, read at once by its caller.
export function mirageSceneryAt(pocket) {
  if (!pocket.offAt) {
    const o = { offX: 0, offY: 0 }
    pocket.offAt = (x, y) => {
      const m = mapOf(pocket, pocket.where)
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) { o.offX = 0; o.offY = 0; return o }
      const k = (y * m.w + x) * 2
      o.offX = m.off[k]; o.offY = m.off[k + 1]
      return o
    }
  }
  return pocket.offAt
}
