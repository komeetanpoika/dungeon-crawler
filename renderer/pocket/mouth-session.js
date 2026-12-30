// The Kalevanlinna map's switch (the fixed-mouth design's "The switch"): one
// outside and a deep for each region, entered through one mouth. Outside cell
// p and deep cell p + offset are the same place (mouth.js), and over the
// region's zone the two maps hold the same cell objects (deep-parts.js), so
// nothing is copied here: the other map goes under the party at a line across
// the mouth, every place the game holds moves by the offset, and the tile
// cache keeps the zone's chunks. Neither map is written to.
// In at d >= lines.in on the outside (in the region's field or beside it in
// the mouth's band: switchesIn), out at d <=
// lines.out in the deep (where the deep's cell is the outside's, the zone):
// between the two lines he stays on the map he is on.
import { shiftDeep, shiftState } from '../wilds/shift.js'
import { leadOf, bodiesOf, reseat, nearestWalkable, walkableAt, clearEffects, FOLLOWER_REACH, S } from './common.js'
import { buildNavGrid, patchNavCell } from '../systems/nav.js'
import { warmPartyFields, takePartyFields, seatFollowers } from '../systems/party.js'
import { releaseHolds } from '../systems/player-bind.js'
import { watchTiles, takeDirtyTiles, markTileDirty, bumpTileVersion } from '../systems/tile-dirty.js'
import { exploreAll } from '../systems/entities.js'
import { tellViews } from './kaleva-tide.js'

// The pocket for an outside `{ map, w, h, spawn, signs? }` and its regions
// `[{ name, topology, inside: { map, … } }]` (topology: mouth.js), all built
// beforehand, each inside's zone already the outside's own cells. What a map
// costs the game the first time it stands on it is paid here, not on a
// switch: the path grids and the followers' fields of every map. Each region
// keeps the set of cells it shares with the outside (its zone), which sight
// needs at a switch (cross).
export function makeMouths({ seed, outside, regions }) {
  buildNavGrid(outside.map); buildNavGrid(outside.map, { ward: true })
  const records = {}, kept = { outside: [] }
  const fields = { outside: warmPartyFields(outside.map, outside.spawn) }
  for (const { name, topology: T, inside: R } of regions) {
    R.topology = T
    R.w = T.w; R.h = T.h
    buildNavGrid(R.map); buildNavGrid(R.map, { ward: true })
    // (warmed in the mouth, between the lines: filled again in place wherever he stands)
    const c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.in)
    fields[name] = warmPartyFields(R.map, nearestWalkable(R.map, c.x, c.y, 16) ?? c)
    R.shared = sharedCells(outside, R, T)
    records[name] = R; kept[name] = []
  }
  const pocket = { kind: 'mouth', seed, outside, regions: records, where: 'outside', kept, fields, lastRegion: null, debug: false }
  // A cell changed (a tree felled, a rock cleared: markTileDirty) is changed on
  // both maps at once, being one object; what each map derives from its cells
  // is not (the path grids, the followers' fields): see tellMaps.
  watchTiles(outside.map, (x, y) => tellMaps(pocket, 'outside', x, y))
  for (const [name, R] of Object.entries(records)) watchTiles(R.map, (x, y) => tellMaps(pocket, name, x, y))
  // For the readers of the one-deep shape (debug.js, game.js, the tools): the
  // region he is in, else the one he was last in, else the first.
  const firstName = Object.keys(records)[0]
  const current = () => pocket.where !== 'outside' ? pocket.where : pocket.lastRegion ?? firstName
  Object.defineProperties(pocket, {
    topology: { get: () => pocket.regions[current()].topology },
    inside: { get: () => pocket.regions[firstName] },
  })
  return pocket
}

// A cell of map `where` was marked: its entries in the path grids are put
// right (nav.js patchNavCell, a cell's worth, no grid rebuilt) on that map and
// on every map that holds the same cell, whose version is told too (what is
// cached by it, the light's grids, is out of date there). The followers' and
// chase fields are filled again where the lead stands whenever he moves a
// tile, so they need nothing.
function tellMaps(pocket, where, x, y) {
  if (pocket.quiet) return
  const map = mapOf(pocket, where).map, cell = map[y]?.[x]
  if (!cell) return
  patchNavCell(map, x, y)
  if (where !== 'outside') showChange(pocket.regions[where], x, y)
  const o = where === 'outside' ? { X: x, Y: y } : pocket.regions[where].topology.toOutside(x, y)
  const tell = (m, tx, ty) => { patchNavCell(m, tx, ty); bumpTileVersion(m) }
  if (where !== 'outside' && pocket.regions[where].shared.has(cell)) tell(pocket.outside.map, o.X, o.Y)
  for (const [n, R] of Object.entries(pocket.regions)) {
    if (n === where || !R.shared.has(cell)) continue
    const p = R.topology.toDeep(o.X, o.Y)
    tell(R.map, p.x, p.y)
    showChange(R, p.x, p.y)
  }
}
// (the strand's next ebb has its pictures made ahead: kaleva-tide.js)
const showChange = ({ tide }, x, y) => { if (tide) tellViews(tide, x, y) }

// The cells of the region's zone that are one object on both maps.
function sharedCells(outside, R, T) {
  const set = new Set(), z = T.zoneBox
  for (let Y = z.Y0; Y <= z.Y1; Y++) for (let X = z.X0; X <= z.X1; X++) {
    const c = outside.map[Y]?.[X], p = T.toDeep(X, Y)
    if (c && R.map[p.y]?.[p.x] === c) set.add(c)
  }
  return set
}

// Entering the map (session.js enterPocket): the outside's followers' fields
// are the game's.
export function enterMouth(state, pocket) {
  takePartyFields(state, pocket.fields.outside)
  pocket.lastRegion = null
}

// Every map of the pocket explored, when the run starts: for sight with no fog
// (a phone: game.js wildsFog), so that the frame of a switch has no whole map
// to go over.
export function exploreMaps(pocket) {
  for (const { map } of [pocket.outside, ...Object.values(pocket.regions)]) exploreAll(map)
}

const mapOf = (pocket, where) => where === 'outside' ? pocket.outside : pocket.regions[where]
// whether a tile of map `where` lies in region T's zone
const zoneOn = (T, where) => where === 'outside' ? (x, y) => T.zone(x, y) : (x, y) => { const o = T.toOutside(x, y); return T.zone(o.X, o.Y) }
const tileOf = e => Number.isFinite(e.x) && Number.isFinite(e.y) ? e : { x: Math.floor(e.px / S), y: Math.floor(e.py / S) }

// The other map under the party: `to` is a region's name or 'outside'.
// Returns what tickMouth hands the game.
function cross(state, pocket, to) {
  const from = pocket.where, name = to === 'outside' ? from : to, R = pocket.regions[name], T = R.topology
  const sign = to === 'outside' ? -1 : 1, dx = sign * T.offset.dx, dy = sign * T.offset.dy
  const left = state.map, arrived = mapOf(pocket, to).map
  const inZone = zoneOn(T, from), atZone = e => { const t = tileOf(e); return inZone(t.x, t.y) }
  // Sight: what is lit on the map he leaves is put out, but a cell of the
  // zone, which is the arrived map's too, stays lit (the frame after the
  // switch shows it as the frame before did) and stays on each body's list,
  // which is now the arrived map's: sight then puts out only those, and need
  // not sweep every cell of a map it does not know (entities.js computePlayerFOV).
  const lit = new Map()
  for (const b of bodiesOf(state)) {
    if (b._fovLitMap !== left) continue
    const mine = []
    for (const c of b._fovLit ?? []) if (R.shared.has(c)) mine.push(c); else c.visible = false
    lit.set(b, mine)
  }
  // Things: a thing in the zone crosses with him; a thing elsewhere stays with
  // its map and is there again on the way back. A shot in flight out of the
  // zone (out of every window) is dropped: the map it flies over stops.
  const stay = [], ride = []
  for (const e of state.entities ?? []) (atZone(e) ? ride : stay).push(e)
  // A change made on the map he leaves that no frame has drawn yet is the
  // arrived map's too, in its own cells: its kept chunks bake it again.
  const marks = takeDirtyTiles(left)
  if (marks) {
    pocket.quiet = true   // (the maps' grids were told when the cell changed)
    try {
      for (let i = 0; i < marks.length; i += 2) {
        const c = left[marks[i + 1]]?.[marks[i]]
        if (c && R.shared.has(c)) markTileDirty(arrived, marks[i] + dx, marks[i + 1] + dy)
      }
    } finally { pocket.quiet = false }
  }
  const waiting = pocket.kept[to] ?? []
  pocket.kept = { ...pocket.kept, [from]: stay, [to]: [] }
  if (Array.isArray(state.projectiles)) state.projectiles = state.projectiles.filter(atZone)
  // (the outside's signs and doors are the outside's: the lists are not moved with the state)
  if (state.signs === pocket.outside.signs) state.signs = []
  if (state.houseDoors === pocket.outside.doors) state.houseDoors = []
  const chase = state._flowFields
  state.entities = ride
  state.map = arrived
  shiftState(state, dx, dy)
  state.entities = [...waiting, ...ride]
  if (to === 'outside' && pocket.outside.signs) state.signs = pocket.outside.signs
  seat(state, arrived, zoneOn(T, to))
  // each map keeps its own followers' and chase fields
  const mine = pocket.fields[to]
  pocket.fields[from] = { ...takePartyFields(state, mine), chase }
  if (mine?.chase) state._flowFields = mine.chase
  for (const b of bodiesOf(state)) { b._fovLitMap = arrived; b._fovLit = lit.get(b) ?? [] }
  pocket.lastRegion = name
  pocket.where = to
  // the zone, in the arrived map's cells: its baked chunks are right on both maps
  const z = T.zoneBox, m = mapOf(pocket, to)
  const keep = to === 'outside' ? { x0: z.X0, y0: z.Y0, x1: z.X1, y1: z.Y1 }
    : { x0: Math.max(0, z.X0 + dx), y0: Math.max(0, z.Y0 + dy), x1: Math.min(m.w - 1, z.X1 + dx), y1: Math.min(m.h - 1, z.Y1 + dy) }
  return { switched: to === 'outside' ? 'out' : 'in', dx, dy, keep }
}

// Whatever stands in a region's zone is on the region's list while he is in that
// region, and on the outside's while he is anywhere else, since it is seen from
// there (cross keeps it so as he walks through a mouth). To be called when
// things were put on their maps, or he was, in any other way.
export function settleZones(state, pocket) {
  const listOf = where => (where === pocket.where ? state.entities : pocket.kept[where] ?? [])
  const give = (where, list) => { if (where === pocket.where) state.entities = list; else pocket.kept[where] = list }
  for (const [name, { topology: T }] of Object.entries(pocket.regions)) {
    const [from, to, sign] = pocket.where === name ? ['outside', name, 1] : [name, 'outside', -1]
    const inZone = zoneOn(T, from), stay = [], go = [], seen = new Set()
    for (const e of listOf(from)) { const t = tileOf(e); (inZone(t.x, t.y) ? go : stay).push(e) }
    if (!go.length) continue
    for (const e of go) shiftDeep(e, sign * T.offset.dx, sign * T.offset.dy, seen)
    give(from, stay)
    give(to, [...listOf(to), ...go])
  }
}

// The party set down on any of the maps, on any tile, with no line crossed:
// waking by a fire, going on with a save, the cheat `next` (life.js). It comes
// alone: what was in flight is gone, things stay with their maps, each map
// keeps its own followers' and chase fields, and what was lit where it stood
// is put out. Returns what tickMouth does.
export function putParty(state, pocket, to, { x, y }) {
  const from = pocket.where, map = mapOf(pocket, to).map, lead = leadOf(state), chase = state._flowFields
  clearEffects(state)
  for (const b of bodiesOf(state)) {
    if (b._fovLitMap === state.map) for (const c of b._fovLit ?? []) c.visible = false
    Object.assign(b, { _fovMap: null, _openMap: null, _fovLitMap: map, _fovLit: [] })
  }
  if (to === from) state._flowFields = chase
  else {
    const waiting = pocket.kept[to] ?? []
    pocket.kept = { ...pocket.kept, [from]: state.entities ?? [], [to]: [] }
    state.entities = waiting
    state.map = map
    const mine = pocket.fields[to]
    pocket.fields[from] = { ...takePartyFields(state, mine), chase }
    if (mine?.chase) state._flowFields = mine.chase
    pocket.lastRegion = to === 'outside' ? from : to
    pocket.where = to
  }
  releaseHolds(lead)
  Object.assign(lead, { x, y, px: x * S + S / 2, py: y * S + S / 2, _wpx: x * S + S / 2, _wpy: y * S + S / 2, knockback: null, charging: null })
  seatFollowers(state)
  settleZones(state, pocket)
  return { switched: to === from ? null : to === 'outside' ? 'out' : 'in', dx: 0, dy: 0, keep: null }
}

// A follower in the zone keeps its place (the same place on both maps, on
// screen); one elsewhere (left by the city, or deep in a region) is set down
// beside the lead on walkable ground. Sight starts afresh for all.
function seat(state, map, inZone) {
  const lead = leadOf(state)
  for (const b of bodiesOf(state)) {
    if (b === lead || (inZone(b.x, b.y) && walkableAt(map, b.x, b.y))) continue
    const at = nearestWalkable(map, lead.x, lead.y, FOLLOWER_REACH, 1) ?? { x: lead.x, y: lead.y }
    b.x = at.x; b.y = at.y; b.px = at.x * S + S / 2; b.py = at.y * S + S / 2
  }
  reseat(state, map)
}

// Once a surface frame, before anything reads the map. Returns what happened,
// the lead's shift in tiles and the zone to keep in the tile cache. The
// window's size changes nothing.
export function tickMouth(state, pocket) {
  const lead = leadOf(state)
  let res = { switched: null, dx: 0, dy: 0, keep: null }
  if (pocket.where === 'outside') {
    const name = switchesIn(pocket, lead.x, lead.y)
    if (name) res = cross(state, pocket, name)
  } else if (switchesOut(pocket, pocket.where, lead.x, lead.y)) res = cross(state, pocket, 'outside')
  return res
}

// The region whose deep he is switched to, standing on outside cell (X, Y),
// or null: at d >= the in line anywhere in the mouth's band, the field and
// the land beside it (mouth.js inBand: nobody who got beside the field may walk
// to its far end, for the outside's field past the zone must never be lit from
// the outside). Beside the field, only where the deep walks too,
// as the deep holds the outside's land there (deep-parts.js takenOf).
export function switchesIn(pocket, X, Y) {
  for (const [name, R] of Object.entries(pocket.regions)) {
    const T = R.topology, p = T.toDeep(X, Y)
    if (T.adOf(p.x, p.y).d < T.lines.in || !T.inBand(p.x, p.y)) continue
    if (T.inField(p.x, p.y) || walkableAt(R.map, p.x, p.y)) return name
  }
  return null
}

// Whether he is switched to the outside, standing on cell (x, y) of region
// `name`'s deep. (A deep cell by the rim off the zone, which no walk reaches,
// keeps him in the deep.)
export function switchesOut(pocket, name, x, y) {
  const T = pocket.regions[name].topology, o = T.toOutside(x, y)
  return T.adOf(x, y).d <= T.lines.out && T.zone(o.X, o.Y)
}

// Where the hero is, for the readout and the sight rule.
export function mouthWhere(state, pocket) {
  const { x, y } = leadOf(state)
  if (pocket.where === 'outside') return { inside: false, ix: x, iy: y, X: x, Y: y, depth: 0, rim: 0 }
  const T = pocket.regions[pocket.where].topology, o = T.outsideOf(x, y)
  return { inside: true, ix: x, iy: y, X: o.X, Y: o.Y, depth: T.depthOf(x, y), rim: T.rimDepth(x, y) }
}

// Where the scenery stands (renderer.sceneryWorld.offAt): the outside at its
// own cells, a deep at minus its offset, so a tree in the zone is the same
// tree on both maps. One function for the run: the tile layer drops its
// bakes when it is given another.
export function mouthSceneryAt(pocket) {
  if (!pocket.offAt) {
    const offs = { outside: Object.freeze({ offX: 0, offY: 0 }) }
    for (const [name, R] of Object.entries(pocket.regions)) offs[name] = Object.freeze({ offX: -R.topology.offset.dx, offY: -R.topology.offset.dy })
    pocket.offAt = () => offs[pocket.where]
  }
  return pocket.offAt
}
