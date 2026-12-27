// The road network of the Wilds: which towns are joined by road and which
// pieces the roads run through. Pure in the seed (no deal, no state): a link is
// a chain of edge-adjacent pieces found by a deterministic search, remembered
// per block. One league is one piece.
//
// Brickwork: every block's village is linked to the village of the block east
// of it; in every row one block in three (and others with odds EXTRA_SOUTH) is
// linked to the block south of it. Koivula is an ordinary village of this
// brickwork. Block (0,0) also holds the city, which has three roads: from its N
// door to Koivula, and from its W and E doors to the villages of the blocks
// beside the home block. The home block's own south link starts at Koivula or
// at a city side door, whichever route is fewer pieces.
import { hash, hashInt } from './rand.js'
import { blockVillage, villageAt, pieceBiome, fixedMain, pieceKey } from './layout.js'
import { isCityPiece, CITY } from './city/geometry.js'
import { fact } from './facts.js'

export const EXTRA_SOUTH = 0.1
export const CITY_DOORS = Object.freeze([
  Object.freeze({ gate: 'N', wx: 0, wy: 2, side: 'N' }),
  Object.freeze({ gate: 'W', wx: 0, wy: 2, side: 'W' }),
  Object.freeze({ gate: 'E', wx: 1, wy: 2, side: 'E' }),
])
const CITY_TOWN = Object.freeze({ key: 'city', name: CITY.name, wx: 0, wy: 2 })

// a town carries its name as a getter: working it out costs a lot of villages and almost nobody reads it
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
const OPPOSITE = { N: 'S', E: 'W', S: 'N', W: 'E' }
const mod = (n, m) => ((n % m) + m) % m
const CACHE_MAX = 400
// The search box is the two ends' bounding box grown by up to MAX_GROW pieces.
// A link owned by block B (one end in B, the other in the block east or south
// of it; the city's west road, owned by (0,0), ends in the block to its west,
// which is as near as a link can reach on that side) then lies within blocks
// B-1 .. B+2, so a piece sees every link that can cross it
// by gathering the blocks within GATHER of its own. Raise MAX_GROW and GATHER
// follows; a link not routable within the cap is left out (the connectivity
// and east-link tests would notice).
export const MAX_GROW = 4
export const GATHER = 1 + Math.ceil(MAX_GROW / 4)

export function townOf(seed, key) {
  if (key === 'city') return CITY_TOWN
  const [wx, wy] = String(key).split(',').map(Number)
  if (!Number.isInteger(wx) || !Number.isInteger(wy)) return null
  const v = villageAt(seed, wx, wy)
  return v ? Object.freeze({ key: pieceKey(wx, wy), get name() { return villageAt(seed, wx, wy).name }, wx, wy }) : null
}

const blockTown = (seed, bx, by) => {
  const v = blockVillage(seed, bx, by)
  return v ? townOf(seed, pieceKey(v.wx, v.wy)) : null
}

// A sea piece costs as much as SEA_COST land pieces, so a road goes round a bay
// wherever its search box holds a way over land; the crossings left are piers.
// Measured with tools/wilds/roads.mjs: the share of road pieces over the sea
// stops falling at about 6 to 10 (seeds 1, 7, 42: 7.2/12.8/13.7 % at 3, 5.5/10.0/11.9 %
// at 10, no link more than 4 pieces longer). The box is not widened for cost.
const SEA_COST = 10
const stepCost = (seed, wx, wy) => {
  const b = pieceBiome(seed, wx, wy)
  return b === 'sea' ? SEA_COST : b === 'mountain' ? 2 : 1
}

// Cheapest chain of pieces from `from` to `to` inclusive. City pieces and
// villages other than the two ends are walls. Ties are settled by a hash of
// the pieces, so the answer does not depend on visiting order.
function search(seed, from, to, grow) {
  const x0 = Math.min(from.wx, to.wx) - grow, x1 = Math.max(from.wx, to.wx) + grow
  const y0 = Math.min(from.wy, to.wy) - grow, y1 = Math.max(from.wy, to.wy) + grow
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  const idx = (wx, wy) => (wy - y0) * w + (wx - x0)
  const px = i => x0 + i % w, py = i => y0 + Math.floor(i / w)
  const isEnd = (wx, wy) => (wx === from.wx && wy === from.wy) || (wx === to.wx && wy === to.wy)
  const wall = (wx, wy) => !isEnd(wx, wy) && (isCityPiece(wx, wy) || !!villageAt(seed, wx, wy))
  const cost = new Array(w * h).fill(Infinity), prev = new Array(w * h).fill(-1), done = new Array(w * h).fill(false)
  const tie = (wx, wy) => hashInt(seed, wx, wy, 332)
  cost[idx(from.wx, from.wy)] = 0
  for (;;) {
    let best = -1
    for (let i = 0; i < cost.length; i++) {
      if (done[i] || cost[i] === Infinity) continue
      if (best < 0 || cost[i] < cost[best] || (cost[i] === cost[best] && tie(px(i), py(i)) < tie(px(best), py(best)))) best = i
    }
    if (best < 0) return null
    done[best] = true
    const cx = px(best), cy = py(best)
    if (cx === to.wx && cy === to.wy) break
    for (const side of 'NESW') {
      const nx = cx + DIRS[side][0], ny = cy + DIRS[side][1]
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1 || wall(nx, ny)) continue
      const j = idx(nx, ny)
      if (done[j]) continue
      const c = cost[best] + stepCost(seed, nx, ny)
      if (c < cost[j] || (c === cost[j] && tie(cx, cy) < tie(px(prev[j]), py(prev[j])))) {
        cost[j] = c
        prev[j] = best
      }
    }
  }
  const route = []
  for (let i = idx(to.wx, to.wy); i >= 0; i = prev[i]) route.push({ wx: px(i), wy: py(i) })
  return route.reverse()
}

function findRoute(seed, from, to) {
  for (let grow = 1; grow <= MAX_GROW; grow++) {
    const r = search(seed, from, to, grow)
    if (r) return r
  }
  return null
}

// The route from the village piece v to a city door, ending on the door's
// piece (entered through the door's side); null when the door's outside piece
// is another village or nothing is found.
function routeToDoor(seed, v, d) {
  const out = { wx: d.wx + DIRS[d.side][0], wy: d.wy + DIRS[d.side][1] }
  if (villageAt(seed, out.wx, out.wy) && !(out.wx === v.wx && out.wy === v.wy)) return null
  const r = findRoute(seed, v, out)
  return r ? [...r, { wx: d.wx, wy: d.wy }] : null
}

const frozenRoute = route => Object.freeze(route.map(p => Object.freeze({ wx: p.wx, wy: p.wy })))
const makeLink = (a, b, route) => Object.freeze({ a, b, route: frozenRoute(route) })
const DOOR = Object.fromEntries(CITY_DOORS.map(d => [d.gate, d]))

const linkCache = new Map()
// The links owned by block (bx, by): its east link, its south link if it has
// one, and for block (0,0) Koivula to the city (N door) and the city's own
// roads from its W and E doors to the villages of the blocks beside the home
// block. `a` is the end in the owning block; the route runs a -> b. Koivula is
// an ordinary village for the brickwork.
export function linksOfBlock(seed, bx, by) {
  const key = `${seed}:${bx},${by}`
  let links = linkCache.get(key)
  if (links) return links
  const out = []
  const own = bx === 0 && by === 0
  const ownVillage = blockTown(seed, bx, by)
  const joins = (tx, ty) => {
    const target = blockTown(seed, tx, ty)
    if (!ownVillage || !target) return
    if (own && tx === bx && ty === by + 1) {
      // south of home: Koivula or a city side door, fewest pieces; ties W, E, Koivula
      let best = null
      for (const gate of ['W', 'E']) {
        const route = routeToDoor(seed, target, DOOR[gate])
        if (route && (!best || route.length < best.route.length)) best = { town: CITY_TOWN, route }
      }
      const k = findRoute(seed, target, { wx: 0, wy: 0 })
      if (k && (!best || k.length < best.route.length)) best = { town: ownVillage, route: k }
      if (best) out.push(makeLink(best.town, target, [...best.route].reverse()))
    } else {
      const route = findRoute(seed, ownVillage, target)
      if (route) out.push(makeLink(ownVillage, target, route))
    }
  }
  joins(bx + 1, by)
  if (mod(bx, 3) === hashInt(seed, by, 0, 330) % 3 || hash(seed, bx, by, 331) < EXTRA_SOUTH) joins(bx, by + 1)
  if (own) {
    out.push(makeLink(ownVillage, CITY_TOWN, [{ wx: 0, wy: 0 }, { wx: 0, wy: 1 }, { wx: 0, wy: 2 }]))
    for (const [gate, tx] of [['W', -1], ['E', 1]]) {
      const target = blockTown(seed, tx, 0)
      const route = target && routeToDoor(seed, target, DOOR[gate])
      if (route) out.push(makeLink(CITY_TOWN, target, [...route].reverse()))
    }
  }
  links = Object.freeze(out)
  if (linkCache.size > CACHE_MAX) linkCache.clear()
  linkCache.set(key, links)
  return links
}

const blockOfPiece = (wx, wy) => [Math.floor(wx / 4), Math.floor(wy / 4)]

function sideOfStep(from, to) {
  return to.wx > from.wx ? 'E' : to.wx < from.wx ? 'W' : to.wy > from.wy ? 'S' : 'N'
}

// Per block: every edge its links use and the pieces that are farmland (the
// second piece out of a village or the last before a city gate).
const infoCache = new Map()
function infoOfBlock(seed, bx, by) {
  const key = `${seed}:${bx},${by}`
  let info = infoCache.get(key)
  if (info) return info
  const edges = new Set(), farm = new Set()
  for (const l of linksOfBlock(seed, bx, by)) {
    const r = l.route, n = r.length
    for (let i = 0; i + 1 < n; i++) {
      const s = sideOfStep(r[i], r[i + 1])
      edges.add(`${r[i].wx},${r[i].wy},${s}`)
      edges.add(`${r[i + 1].wx},${r[i + 1].wy},${OPPOSITE[s]}`)
    }
    if (n > 2) {
      farm.add(pieceKey(r[1].wx, r[1].wy))
      farm.add(pieceKey(r[n - 2].wx, r[n - 2].wy))
    }
  }
  info = { edges, farm }
  if (infoCache.size > CACHE_MAX) infoCache.clear()
  infoCache.set(key, info)
  return info
}

function nearbyInfos(seed, wx, wy) {
  const [bx, by] = blockOfPiece(wx, wy)
  const out = []
  for (let y = by - GATHER; y <= by + GATHER; y++) for (let x = bx - GATHER; x <= bx + GATHER; x++) out.push(infoOfBlock(seed, x, y))
  return out
}

export function roadSides(seed, wx, wy) {
  const infos = nearbyInfos(seed, wx, wy)
  const has = s => infos.some(i => i.edges.has(`${wx},${wy},${s}`))
  return { N: has('N'), E: has('E'), S: has('S'), W: has('W') }
}

export function roadsFrom(seed, townKey) {
  const town = townOf(seed, townKey)
  if (!town) return Object.freeze([])
  const bx = Math.floor(town.wx / 4), by = Math.floor(town.wy / 4)
  // owners: this block, the one west and north (their links end here) and the one east (the home block's city road ends in block -1,0)
  const all = []
  for (const [x, y] of [[bx, by], [bx - 1, by], [bx, by - 1], [bx + 1, by]]) {
    for (const l of linksOfBlock(seed, x, y)) {
      const fwd = l.a.key === townKey, back = l.b.key === townKey
      if (!fwd && !back) continue
      const route = fwd ? l.route : frozenRoute([...l.route].reverse())
      all.push(Object.freeze({ town: fwd ? l.b : l.a, side: sideOfStep(route[0], route[1]), leagues: route.length - 1, route }))
    }
  }
  // one road per town: the shorter, ties the first by N, E, S, W
  all.sort((p, q) => 'NESW'.indexOf(p.side) - 'NESW'.indexOf(q.side) || p.leagues - q.leagues)
  const best = new Map()
  for (const r of all) {
    const cur = best.get(r.town.key)
    if (!cur || r.leagues < cur.leagues) best.set(r.town.key, r)
  }
  return Object.freeze(all.filter(r => best.get(r.town.key) === r))
}

// The road a town's people speak of: its first by N, E, S, W, as { side, name
// of the town it goes to }, or null.
export const firstRoad = (seed, townKey) => fact(`road:${seed}:${townKey}`, () => {
  const road = roadsFrom(seed, townKey)[0]
  return road ? { side: road.side, name: road.town.name } : null
})

export function townsAlong(seed, wx, wy, side) {
  const [bx, by] = blockOfPiece(wx, wy)
  const best = new Map()
  const note = (town, leagues) => {
    if (leagues < 1) return
    const cur = best.get(town.key)
    if (!cur || leagues < cur.leagues) best.set(town.key, { town, leagues })
  }
  for (let y = by - GATHER; y <= by + GATHER; y++) for (let x = bx - GATHER; x <= bx + GATHER; x++) {
    for (const l of linksOfBlock(seed, x, y)) {
      const r = l.route, n = r.length
      for (let i = 0; i < n; i++) {
        if (r[i].wx !== wx || r[i].wy !== wy) continue
        if (i + 1 < n && sideOfStep(r[i], r[i + 1]) === side) note(l.b, n - 1 - i)
        if (i > 0 && sideOfStep(r[i], r[i - 1]) === side) note(l.a, i)
      }
    }
  }
  return Object.freeze([...best.values()].sort((p, q) => p.leagues - q.leagues || (p.town.key < q.town.key ? -1 : 1)).slice(0, 2).map(t => Object.freeze(t)))
}

// A signpost's line for the road to `town` (it reads the name) leaving by
// `side`, a word, `leagues` pieces long: "East: Haukiniemi, 3 leagues."
export const SIDE_WORDS = Object.freeze({ N: 'North', E: 'East', S: 'South', W: 'West' })
export const roadLine = (side, town, leagues) => `${side}: ${town.name}, ${leagues} league${leagues === 1 ? '' : 's'}.`

export function pieceClass(seed, wx, wy) {
  if (isCityPiece(wx, wy)) return 'city'
  if (villageAt(seed, wx, wy)) return 'village'
  if (fixedMain(wx, wy)) return 'fixed'
  if (nearbyInfos(seed, wx, wy).some(i => i.farm.has(pieceKey(wx, wy)))) return 'farmland'
  const s = roadSides(seed, wx, wy)
  return s.N || s.E || s.S || s.W ? 'roadside' : 'wild'
}
