// A Wilds world's memory: the pieces generated so far, what the player
// changed in the ones they walked through, and which pieces have been
// forgotten and must come back as a new deal. DOM-free.
//
//   pieces   live cache, key -> Piece (cells and all); bounded
//   records  key -> { gone, felled, lastSeen } for every piece that has been
//            in the window: spawn indices that are gone for good, local
//            "x,y" keys of felled trees and cleared rocks, and the play time
//            the piece was last in the window
//   deals    key -> how many times the piece has been forgotten
import { makeSampo, loadSampo, exportSampo, SAMPO_PLACES, SAMPO_FROM, PLACE_WALK, kindOfPlace } from './city/sampo.js'
import { loadMap, exportMap, forgetMap } from './map.js'
import { generatePiece } from './piece.js'
import { generateCityPiece } from './city/piece.js'
import { PIECE, pieceKey, isPermanent, villageAt } from './layout.js'
import { townOf } from './roads.js'
import { isCityPiece } from './city/geometry.js'
import { kindOf, admit, walkedInto } from './tales.js'
import { TILE } from '../systems/entities.js'
import { TALE_IDS } from '../data/tales.js'
import { hasMouth, openMouth } from '../endless/mouth.js'
import { isPlace, placeOfCove, openCove, PLACES } from '../endless/cove.js'

// Bump when the generator's output changes: spawn indices and the ground
// itself in an older save no longer match, so its records are dropped.
// 14: lairs, some camps and a rare wanderer hold champions (features.js).
// 15: bridges are rare and straight; gates sit on dry land or are shut (gates.js, ways.js).
export const GEN = 16
export const FORGET_PIECES = 5      // Chebyshev pieces from the player
export const FORGET_SECONDS = 1200  // of play since the piece was last in the window
export const CACHE_MAX = 49

const isInt = Number.isInteger
const isPieceRef = v => v && isInt(v.wx) && isInt(v.wy)
const parseKey = key => { const [wx, wy] = key.split(',').map(Number); return { wx, wy } }

export function makeWorld(saved = null, { seed = 1 } = {}) {
  const ok = saved && typeof saved === 'object' && !Array.isArray(saved) && isInt(saved.seed)
  const world = {
    seed: ok ? saved.seed : seed, gen: GEN, playtime: 0, day: 0, origin: null,
    pieces: new Map(), records: new Map(), deals: new Map(),
    // key -> spawn indices alive in the window while their home piece is out
    // of it (session.js); never saved — a load puts everyone back at home
    strays: new Map(),
    // tales (tales.js): villageKey -> { id, flags, place, n, nSide, done, special? };
    // places: pieceKey -> { id, village, done }; paid: kinds whose special reward is spent
    tales: new Map(), places: new Map(), paid: new Set(),
    // Päivölä (renderer/interior/sunroom.js): door labels of puzzle houses
    // solved, and of those whose reward was taken
    solved: new Set(), looted: new Set(),
    // Kalevanlinna (city/law.js seat): the day the player last sat in the
    // stocks, for the crier's news the day after (city/crier.js); null never
    stocksDay: null,
    // the Sampo of Kalevanlinna (city/sampo.js): the city's long story
    sampo: makeSampo(),
    // the map (map.js): a small picture of every piece seen, its version for
    // whoever draws it (never saved), and the tale places the player has found
    map: new Map(), mapVer: new Map(), found: new Set(),
    // the towns the player has heard of, from a sign or someone met on the
    // road (village piece keys, or 'city'): the map pencils them in
    heard: new Set(),
    lastVillage: { wx: 0, wy: 0 }, visited: ['0,0'], pos: null,
    // never saved: piece key -> spawn indices taken off their post for a
    // while (the coachman on the coach's bench, wilds/coach-ride.js), not gone:
    // built again when their piece is next built (session.js)
    away: new Map(),
    // never saved: piece keys kept in the cache whatever its size, and never
    // forgotten, while a coach ride that runs through them is up (coach-ride.js)
    held: null,
    // the piece the cove stands in, by key (endless/cove.js), once any piece it may stand in is made
    cove: null,
    // never saved: where pieces are made ahead of need on another thread
    // (piece-source.js), set by game.js; null makes every piece on the spot
    source: null,
  }
  if (!ok) return world
  if (Number.isFinite(saved.playtime) && saved.playtime >= 0) world.playtime = saved.playtime
  if (isInt(saved.day) && saved.day >= 0) world.day = saved.day
  if (isPieceRef(saved.lastVillage)) {
    world.lastVillage = { wx: saved.lastVillage.wx, wy: saved.lastVillage.wy }
    // the crossroads inn's doorstep, when that was the last place slept at
    if (isInt(saved.lastVillage.X) && isInt(saved.lastVillage.Y)) Object.assign(world.lastVillage, { X: saved.lastVillage.X, Y: saved.lastVillage.Y })
  }
  if (Array.isArray(saved.visited)) world.visited = [...new Set(['0,0', ...saved.visited.filter(k => typeof k === 'string')])]
  for (const [key, n] of Object.entries(saved.deals ?? {})) if (isInt(n) && n > 0) world.deals.set(key, n)
  // Tales, their places and the rewards already had outlive a generator
  // change (records of chests and trees do not): a tale half played stays so.
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
  for (const [key, t] of Object.entries(isObj(saved.tales) ? saved.tales : {})) {
    if (!isObj(t) || !TALE_IDS.includes(t.id) || !isObj(t.flags) || !(t.place === null || typeof t.place === 'string') || !isInt(t.n) || !isInt(t.nSide)) continue
    world.tales.set(key, { id: t.id, flags: { ...t.flags }, place: t.place, n: t.n, nSide: t.nSide, done: t.done === true,
      ...(typeof t.special === 'boolean' && { special: t.special }) })
  }
  for (const [key, p] of Object.entries(isObj(saved.places) ? saved.places : {})) {
    if (!isObj(p) || !(TALE_IDS.includes(p.id) || SAMPO_PLACES.includes(p.id)) || typeof p.village !== 'string') continue
    world.places.set(key, { id: p.id, village: p.village, done: p.done === true })
  }
  // a saved place on a city piece (R2) is released; its tale keeps its flags
  for (const key of [...world.places.keys()]) {
    const { wx, wy } = parseKey(key)
    if (!isCityPiece(wx, wy)) continue
    world.places.delete(key)
    for (const t of world.tales.values()) if (t.place === key) t.place = null
  }
  if (Array.isArray(saved.paid)) for (const id of saved.paid) if (TALE_IDS.includes(id)) world.paid.add(id)
  // a solved house stays solved, as a told tale stays told
  for (const k of ['solved', 'looted']) if (Array.isArray(saved[k])) for (const label of saved[k]) if (typeof label === 'string') world[k].add(label)
  if (isInt(saved.stocksDay) && saved.stocksDay >= 0) world.stocksDay = saved.stocksDay
  // the long story stays told across a generator change, as the tales do
  world.sampo = loadSampo(saved.sampo)
  // a found place stays marked while its place stands; the pictures of the
  // land itself go with the generator that drew it
  if (Array.isArray(saved.found)) for (const key of saved.found) if (world.places.has(key)) world.found.add(key)
  // the towns heard of stay heard of: villages do not move with the generator
  if (Array.isArray(saved.heard)) hear(world, saved.heard)
  if (saved.gen !== GEN) { releaseSealed(world); return world }
  loadMap(world, saved.map)
  if (PLACES.some(at => at.join() === saved.coveAt)) world.cove = saved.coveAt
  for (const [key, rec] of Object.entries(saved.records ?? {})) {
    if (!rec || typeof rec !== 'object') continue
    world.records.set(key, {
      gone: new Set((rec.gone ?? []).filter(isInt)),
      felled: new Set((rec.felled ?? []).filter(k => typeof k === 'string')),
      lastSeen: Number.isFinite(rec.lastSeen) ? rec.lastSeen : world.playtime,
    })
  }
  if (saved.pos && isInt(saved.pos.X) && isInt(saved.pos.Y)) world.pos = { X: saved.pos.X, Y: saved.pos.Y }
  return world
}

// Hear of the towns `keys` names (village piece keys, 'city'); anything that
// is no town of this world is let pass. True if one of them was new.
export function hear(world, keys) {
  let news = false
  for (const key of Array.isArray(keys) ? keys : []) {
    const town = typeof key === 'string' ? townOf(world.seed, key) : null
    if (!town || world.heard.has(town.key)) continue
    world.heard.add(town.key)
    news = true
  }
  return news
}

const inWindow = (world, wx, wy) => !!world.origin &&
  wx >= world.origin.wx && wx <= world.origin.wx + 2 && wy >= world.origin.wy && wy <= world.origin.wy + 2

// What generatePiece is given for (wx, wy) as the world would deal it now:
// a village is built for the tale it carries, a tale's place for its tale.
export function pieceArgs(world, wx, wy) {
  const key = pieceKey(wx, wy)
  const village = (wx === 0 && wy === 0) || villageAt(world.seed, wx, wy)
  return [world.seed, wx, wy, world.deals.get(key) ?? 0, world.places.get(key)?.id ?? null,
    village ? kindOf(world, { wx, wy }) : null]
}

function keep(world, piece) {
  // the thicket and the cove are set into their pieces here: they are none of the generator's
  if (hasMouth(piece.wx, piece.wy)) openMouth(piece, world.seed)
  if (isPlace(piece)) {
    world.cove ??= placeOfCove(piece, (wx, wy) => world.pieces.get(pieceKey(wx, wy)) ?? spare(world, wx, wy), key => world.places.has(key))
    if (piece.key === world.cove) openCove(piece, world.seed)
  }
  world.pieces.set(piece.key, piece)
  if (world.pieces.size > CACHE_MAX) evict(world)
  return piece
}

// The piece at (wx, wy): from the cache, else as the worker made it
// (world.source, wilds/piece-source.js), else generated at its current deal.
export function getPiece(world, wx, wy) {
  const piece = world.pieces.get(pieceKey(wx, wy))
  if (piece) return piece
  // Kalevanlinna's four pieces are cut from the city, built once per world
  if (isCityPiece(wx, wy)) return keep(world, generateCityPiece(world.seed, wx, wy))
  const args = pieceArgs(world, wx, wy)
  return keep(world, spared(world, args) ?? made(world, args))
}
const made = (world, args) => world.source?.take(args) ?? tried(world, args) ?? generatePiece(...args)
// The pieces beside home that were made only to look for the cove's place (endless/cove.js):
// they are all wanted a moment later.
function spare(world, wx, wy) {
  const args = pieceArgs(world, wx, wy), key = JSON.stringify(args), piece = world._spare?.get(key) ?? made(world, args)
  ;(world._spare ??= new Map()).set(key, piece)
  return piece
}
function spared(world, args) {
  const key = world._spare && JSON.stringify(args), piece = key ? world._spare.get(key) : null
  if (piece) world._spare.delete(key)
  return piece ?? null
}
// The piece placeWalkable built last, when it is the one now wanted: a tale
// that takes the land it asked after would have it made twice.
function tried(world, args) {
  const last = world._tried
  world._tried = null
  return last && last.key === JSON.stringify(args) ? last.piece : null
}

// Have the piece at (wx, wy) made ahead of need by the worker: true once it is
// in the cache. Unpacked and taken in here when it has come, a part at each
// call, so call it again until it is.
export function bringPiece(world, wx, wy) {
  if (world.pieces.has(pieceKey(wx, wy))) return true
  if (isCityPiece(wx, wy)) { getPiece(world, wx, wy); return true }
  const args = pieceArgs(world, wx, wy), piece = world.source.open(args)
  if (piece) { keep(world, piece); return true }
  world.source.ask(args)
  return false
}

// Whether the place of tale `id`, built on piece (wx, wy) as the world would
// deal it now, can be walked into from village v: from a side the village
// comes to the piece by (tales.js walkedInto), over the piece's own cells to
// where its ways meet. The gates cannot know this: what lies inside a piece
// is the deal's, and now and then a place stands on an island of its own
// (the bridges round: water too wide to bridge is a barrier, and a tale
// sends nobody across one). It builds the piece, so tales.js asks it only of
// a piece a tale is about to take (admitTales). `also`: labels of the piece's
// points that must be walked to as well (a pier's end: city/sampo.js PLACE_WALK).
// Building a piece is a good part of a tenth of a second, in the frame the
// window moves: the answer is a pure function of what `key` names, so the
// worker, which has gone through the next moves ahead of the hero (scout.js),
// may have it already.
export function placeWalkable(world, v, id, wx, wy, also = []) {
  const deal = world.deals.get(pieceKey(wx, wy)) ?? 0
  const key = JSON.stringify([world.seed, v.wx, v.wy, id, wx, wy, deal, also])
  const known = world.source?.walk?.(key)
  if (known !== undefined) return known
  const args = [world.seed, wx, wy, deal, id, null]
  const ok = walkIn(world, v, wx, wy, also, () => {
    const piece = generatePiece(...args)
    world._tried = { key: JSON.stringify(args), piece }
    return piece
  })
  world.source?.noteWalk?.(key, ok)
  return ok
}
function walkIn(world, v, wx, wy, also, build) {
  const sides = walkedInto(world.seed, v, wx, wy)
  if (!sides.length) return false
  const p = build()
  const floor = (x, y) => p.cells[y]?.[x]?.tile === TILE.FLOOR
  if (!floor(p.spawnPoint.x, p.spawnPoint.y)) return false
  const seen = new Uint8Array(PIECE * PIECE), stack = [p.spawnPoint.y * PIECE + p.spawnPoint.x]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % PIECE, y = (i - x) / PIECE
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * PIECE + x + dx
      if (floor(x + dx, y + dy) && !seen[j]) { seen[j] = 1; stack.push(j) }
    }
  }
  if (!sides.some(side => seen[p.gates[side].y * PIECE + p.gates[side].x] === 1)) return false
  return also.every(label => { const q = p.points?.find(o => o.label === label); return !!q && seen[q.y * PIECE + q.x] === 1 })
}
// The Sampo's place of a kind the same: walked into from the city (city/sampo-places.js admitSampo).
export const sampoWalkable = (world, kind, wx, wy) => placeWalkable(world, SAMPO_FROM, `sampo_${kind}`, wx, wy, PLACE_WALK[kind])
// A generator change may move the water. A place kept from an older world
// that can no longer be walked into is released, as one on a city piece is:
// its tale keeps its flags and finds another place; Seppo's word finds
// another bay. A place that is done stays, and so does one of the Sampo's
// whose guardian is beaten: its piece lies there, or is carried already.
function releaseSealed(world) {
  for (const [key, p] of [...world.places]) {
    if (p.done) continue
    const { wx, wy } = parseKey(key)
    const kind = kindOfPlace(p.id)
    let ok
    if (kind) ok = !!world.sampo.flags[`won_${kind}`] || sampoWalkable(world, kind, wx, wy)
    else {
      const v = parseKey(p.village)
      ok = !Number.isInteger(v.wx) || !Number.isInteger(v.wy) || placeWalkable(world, v, p.id, wx, wy)
    }
    if (ok) continue
    world.places.delete(key)
    for (const t of world.tales.values()) if (t.place === key) t.place = null
  }
}
// tales.js admit, with the world's own answer to whether a place can be walked into
export const admitTales = (world, pieces) => admit(world, pieces, { walkable: placeWalkable })

// Drop the cached pieces farthest from the window's centre. Their records
// stay: a dropped piece is regenerated from its seed and deal and the record
// re-applied, so only its fog of war is lost. Pieces a coach ride holds stay
// (the cache grows past CACHE_MAX for as long as it needs to).
function evict(world) {
  const cx = (world.origin?.wx ?? 0) + 1, cy = (world.origin?.wy ?? 0) + 1
  const far = [...world.pieces.values()]
    .filter(p => !inWindow(world, p.wx, p.wy) && !world.held?.has(p.key))
    .sort((a, b) => Math.max(Math.abs(b.wx - cx), Math.abs(b.wy - cy)) - Math.max(Math.abs(a.wx - cx), Math.abs(a.wy - cy)))
  for (const p of far) {
    if (world.pieces.size <= CACHE_MAX) break
    world.pieces.delete(p.key)
  }
}

export function recordFor(world, key) {
  let rec = world.records.get(key)
  if (!rec) world.records.set(key, rec = { gone: new Set(), felled: new Set(), lastSeen: world.playtime })
  return rec
}

// The forgetting rule: a piece the player has been far from for a long time
// loses its record and comes back as a new deal. Villages and the ring
// around home never do. Returns the keys forgotten.
export function sweep(world, cwx, cwy) {
  const forgotten = []
  for (const [key, rec] of world.records) {
    const { wx, wy } = parseKey(key)
    if (Math.max(Math.abs(wx - cwx), Math.abs(wy - cwy)) <= FORGET_PIECES) continue
    if (world.playtime - rec.lastSeen <= FORGET_SECONDS) continue
    if (inWindow(world, wx, wy) || isPermanent(world.seed, wx, wy) || world.held?.has(key)) continue
    // a tale's place stays until its tale is done; after that it is land like any other
    if (world.places.has(key) && !world.places.get(key).done) continue
    forgotten.push(key)
  }
  for (const key of forgotten) {
    world.records.delete(key)
    world.places.delete(key)
    forgetMap(world, key)   // land that will be dealt anew leaves the map
    world.deals.set(key, (world.deals.get(key) ?? 0) + 1)
    world.pieces.delete(key)
  }
  return forgotten
}

export function exportWorld(world) {
  const records = {}
  for (const [key, rec] of world.records) records[key] = { gone: [...rec.gone], felled: [...rec.felled], lastSeen: rec.lastSeen }
  return {
    seed: world.seed, gen: GEN, playtime: world.playtime, day: world.day,
    pos: world.pos ? { ...world.pos } : null,
    lastVillage: { ...world.lastVillage }, visited: [...world.visited],
    records, deals: Object.fromEntries(world.deals),
    tales: Object.fromEntries([...world.tales].map(([key, t]) => [key, { ...t, flags: { ...t.flags } }])),
    places: Object.fromEntries([...world.places].map(([key, p]) => [key, { ...p }])),
    paid: [...world.paid],
    solved: [...world.solved], looted: [...world.looted],
    stocksDay: world.stocksDay,
    sampo: exportSampo(world.sampo), coveAt: world.cove,
    map: exportMap(world), found: [...world.found], heard: [...world.heard],
  }
}
