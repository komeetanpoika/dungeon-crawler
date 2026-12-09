// The bridges (round 7, stage 2 of the scenery programme): how a bridge is
// drawn. The user's pick of 2026-12-09, from three makes shown side by side:
// "I like the stone bridge and the timber one. I feel that some bridges
// should have rails."
//
//   a road crosses on stone: a paved way between two parapets, on arches
//     over open water and solid masonry by the bank, a capped pillar where a
//     parapet ends;
//   a trail crosses on tarred timber: planks on dark stringers, on piles;
//   and a timber bridge has a handrail on posts along each side where it is
//     two lanes wide for four cells or more. A shorter one, and a trail's
//     single lane, has none.
//
// Like the water (data/scenery-water.js) this changes no cell: a deck cell
// is drawn with another tile (`art`), and what the bridge stands on, its
// rails and its parapets are pictures laid by what the cell and its
// neighbours are (`ground`). The sc_br_* tiles are drawn by
// tools/make-bridge-tiles.mjs.
//
// A bridge is read from its cells: three cells or more across is a road's,
// anything narrower a footbridge or a jetty; the way it runs is the longer
// run of deck through the cell. A deck cell with a corner cut away (the
// slanted edges of wilds/bridge-art.js) is drawn as the whole cell it is to
// walk on, and the fillet beside it, which is water, not at all.

const is = re => n => typeof n === 'string' && re.test(n)
const isDeck = is(/^ow_pier_deck_/)
const isFillet = is(/^ow_prop_fillet_/)
const isWet = is(/^ow_(water|pond_|shore_|mud_)/)
const isPlain = g => g === 'ow_water_0' || g === 'ow_water_1'

// `near` as seen from a neighbour (what is read from there reaches less far)
function from(near, ox, oy) {
  const f = (dx, dy) => near(ox + dx, oy + dy)
  f.ground = (dx, dy) => near.ground(ox + dx, oy + dy)
  return f
}

// Is the deck this cell belongs to a road's: three cells of way across or
// more, here or at any deck cell joined to it within three cells (a road's
// lanes end one after another where it meets a slanted bank). The road's own
// ground is way too: of a road along a bank one lane may be deck and two
// earth, and a short crossing is no longer than it is wide.
const isRoadGround = is(/^ow_road_/)
function isRoad(near) {
  const way = (x, y) => isDeck(near(x, y)) || isRoadGround(near.ground(x, y))
  const wide = (x, y) => {
    const run = (dx, dy) => { let k = 0; while (k < 2 && way(x + dx * (k + 1), y + dy * (k + 1))) k++; return k }
    return run(-1, 0) + run(1, 0) >= 2 && run(0, -1) + run(0, 1) >= 2
  }
  const seen = new Set(['0,0']), queue = [[0, 0]]
  while (queue.length) {
    const [x, y] = queue.shift()
    if (wide(x, y)) return true
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy, k = `${X},${Y}`
      if (Math.abs(X) > 3 || Math.abs(Y) > 3 || seen.has(k) || !isDeck(near(X, Y))) continue
      seen.add(k); queue.push([X, Y])
    }
  }
  return false
}

// How a deck cell lies: which way its bridge runs (`b`: v east-west, h
// north-south; where the runs through the cell are alike, the way its planks
// were laid), whether it is a road's, and what is on each side: 0 more deck,
// or the bank beside the bridge; 1 open water; 2 the land the bridge comes
// ashore on (at its two ends only).
export function lieOf(near) {
  const here = near(0, 0)
  if (!isDeck(here)) return null
  const run = (dx, dy) => { let k = 0; while (k < 3 && isDeck(near(dx * (k + 1), dy * (k + 1)))) k++; return k }
  const h = run(-1, 0) + run(1, 0), v = run(0, -1) + run(0, 1)
  const b = h > v ? 'v' : v > h ? 'h' : here[13]
  const at = (dx, dy) => {
    if (isDeck(near(dx, dy))) return 0
    const g = near.ground(dx, dy)
    return g === null ? 0 : isWet(g) ? 1 : 2
  }
  let n = at(0, -1), e = at(1, 0), s = at(0, 1), w = at(-1, 0)
  if (b === 'v') { if (n === 2) n = 0; if (s === 2) s = 0 } else { if (w === 2) w = 0; if (e === 2) e = 0 }
  return { b, road: isRoad(near), n, e, s, w }
}
const lieAt = (near, dx, dy) => (isDeck(near(dx, dy)) ? lieOf(from(near, dx, dy)) : null)

// Does a timber bridge have a handrail here: where it is two lanes wide for
// four cells or more along its way. (A lane that runs on alone past the
// other is bare there, and so is a short landing two lanes wide. Four is as
// far as every cell of a span can count within the scenery's reach.)
const RAIL_FROM = 4
function railed(near, L) {
  if (L.road) return false
  const [ax, ay] = L.b === 'v' ? [1, 0] : [0, 1]
  // the two lanes side by side, `k` cells along the way from here
  const pair = (px, py, k) => isDeck(near(ax * k, ay * k)) && isDeck(near(ax * k + px, ay * k + py))
  const run = (px, py, d) => { let k = 0; while (k < 3 && pair(px, py, d * (k + 1))) k++; return k }
  return [[ay, ax], [-ay, -ax]].some(([px, py]) => pair(px, py, 0) && run(px, py, -1) + 1 + run(px, py, 1) >= RAIL_FROM)
}

// A fixed place for a picture: its foot `dx` from the middle of the cell and
// `dy` from the cell's bottom row. RAIL marks what stands in front of
// whoever walks the bridge's south side (scenery/place.js): its south rail
// or parapet, and the stone bridge's side below (a foot can pass the deck's
// edge by a few pixels).
const RAIL = { rail: true }
const put = (name, dx, dy, more) => ({ pics: [name], dx: [dx, dx], dy: [dy, dy], ...more })

// ---- timber --------------------------------------------------------------------
// The handrail of a bridge that runs east-west is seen from the side: the
// north one stands over the water behind it, the south one in front of
// whoever walks the deck (RAIL: drawn over them again, solid). Along a bridge that runs north-south it is seen
// from above. A post where the rail begins and ends, and every other cell
// between (never one hard by an end post).
// (The south rail hangs outside the deck's edge, RAIL_SOUTH pixels down: its bar is
// below the feet of whoever stands at the edge, and at the body, never the
// face, of whoever is pressed against it.)
const RAIL_SOUTH = 11
function timberOn(near, L, X, Y, out) {
  if (!railed(near, L)) return
  const goes = (dx, dy, side) => { const o = lieAt(near, dx, dy); return !!o && o.b === L.b && o[side] === 1 && railed(from(near, dx, dy), o) }
  if (L.b === 'v') {
    for (const [side, rail, post, dy, salt, more] of [['n', 'br_t_rail', 'br_t_post', -13, 100], ['s', 'br_t_rail_s', 'br_t_post_s', RAIL_SOUTH, 104, RAIL]]) {
      if (L[side] !== 1) continue
      out.push(put(rail, 0, dy, { salt, ...more }))
      if (!goes(-1, 0, side) || (!(X & 1) && goes(-2, 0, side) && goes(1, 0, side))) out.push(put(post, -8, dy, { salt: salt + 1, ...more }))
      if (!goes(1, 0, side)) out.push(put(post, 7, dy, { salt: salt + 2, ...more }))
    }
    return
  }
  for (const [side, rail, dx, salt] of [['w', 'br_t_rail_w', -6, 110], ['e', 'br_t_rail_e', 6, 114]]) {
    if (L[side] !== 1) continue
    out.push(put(rail, 0, 0, { salt }))
    if (!goes(0, -1, side) || (!(Y & 1) && goes(0, -2, side) && goes(0, 1, side))) out.push(put('br_t_post_v', dx, -11, { salt: salt + 1 }))
    if (!goes(0, 1, side)) out.push(put('br_t_post_v', dx, 1, { salt: salt + 2 }))
  }
}
const TIMBER_PICS = ['br_t_rail', 'br_t_rail_s', 'br_t_rail_w', 'br_t_rail_e', 'br_t_post', 'br_t_post_s', 'br_t_post_v', 'br_t_pile']

// ---- stone ---------------------------------------------------------------------
// The parapets of a road's bridge that runs east-west stand out over the
// water on either side of the paved way: the north one's top behind it, the
// south one (SOUTH pixels below the deck: whoever walks to the deck's edge
// stands against it, and it is in front of a foot that passes the edge),
// and a capped pillar wherever one of them ends: ashore, at a step of the
// bank, and where the bridge turns. (Along a bridge that runs
// north-south they are seen from above and drawn in the deck's own tile.)
function stoneOn(near, L, out) {
  if (L.b !== 'v') return
  const goes = (dx, side) => { const o = lieAt(near, dx, 0); return !!o && o.road && o.b === 'v' && o[side] === 1 }
  for (const [side, wall, dy, post, salt, more] of [['n', 'br_s_wall_n', -16, -12, 120], ['s', 'br_s_wall_s', SOUTH, SOUTH, 124, RAIL]]) {
    if (L[side] !== 1) continue
    out.push(put(wall, 0, dy, { salt, ...more }))
    if (!goes(-1, side)) out.push(put('br_s_pillar', -6, post, { salt: salt + 1, ...more }))
    if (!goes(1, side)) out.push(put('br_s_pillar', 6, post, { salt: salt + 2, ...more }))
  }
}
const SOUTH = 8
const STONE_PICS = ['br_s_wall_n', 'br_s_wall_s', 'br_s_pillar', 'br_s_arch_a', 'br_s_arch_b', 'br_s_abut']

// What is seen under a bridge's south side, on the water cell there: a
// timber bridge's pile every other cell; below a road's south parapet its
// arches, where the water is open for two cells, or else solid masonry; and
// masonry under a quay's end.
function underOn(near, skin, X, out) {
  const L = lieAt(near, 0, -1)
  if (!L || L.s !== 1) return
  if (!L.road) { if (L.b === 'v' && !(X & 1)) out.push(put('br_t_pile', -8, 0, { under: true, salt: 130 })) }
  else if (L.b !== 'v') out.push(put('br_s_abut', 0, 0, { salt: 131, ...RAIL }))
  else out.push(put(isPlain(skin) && isPlain(near.ground(0, 1)) ? (X & 1 ? 'br_s_arch_b' : 'br_s_arch_a') : 'br_s_abut', 0, SOUTH, { salt: 131, ...RAIL }))
}

const tileOf = L => `sc_br_${L.road ? 'sr' : 'tf'}_${L.b}_${L.n}${L.e}${L.s}${L.w}`
const NONE = 'sc_br_none', NO = []

// every deck tile of the two makes: the two sides beside the way are deck or
// water (0, 1), its two ends deck, water or land (0, 1, 2)
const STATES = b => {
  const list = []
  for (const n of b === 'v' ? [0, 1] : [0, 1, 2]) for (const e of b === 'v' ? [0, 1, 2] : [0, 1]) for (const s of b === 'v' ? [0, 1] : [0, 1, 2]) for (const w of b === 'v' ? [0, 1, 2] : [0, 1]) list.push(`${n}${e}${s}${w}`)
  return list
}
const pic = tile => tile.slice(3)
export const BRIDGE_TILES = [...['tf', 'sr'].flatMap(lk => ['v', 'h'].flatMap(b => STATES(b).map(st => `sc_br_${lk}_${b}_${st}`))), NONE]
const one = name => ({ tiles: [[name]], foot: [8, 15] })
export const BRIDGE_PICTURES = Object.fromEntries([...BRIDGE_TILES.map(pic), ...TIMBER_PICS, ...STONE_PICS].map(p => [p, one(`sc_${p}`)]))

function crossings() {
  const art = (near, name) => {
    if (isFillet(name)) return NONE
    return isDeck(name) ? tileOf(lieOf(near)) : undefined
  }
  // what stands on a deck cell: a road's parapets, a trail's handrail
  const onDeck = (near, X, Y) => {
    const out = [], L = lieOf(near)
    if (L.road) stoneOn(near, L, out)
    else timberOn(near, L, X, Y, out)
    return out
  }
  const ground = (near, skin, X, Y) => {
    const here = near(0, 0)
    if (isDeck(here)) return onDeck(near, X, Y)
    const out = []
    if ((!here || isFillet(here)) && isWet(skin)) underOn(near, skin, X, out)
    return out
  }
  // of those, what is drawn again over whoever walks the cell
  const rails = (near, X, Y) => (isDeck(near(0, 0)) || isDeck(near(0, -1)) ? ground(near, near.ground(0, 0), X, Y).filter(s => s.rail) : NO)
  return { art, ground, rails, pictures: [...BRIDGE_TILES.map(pic), ...TIMBER_PICS, ...STONE_PICS] }
}

// The shade the water lays south and east of a deck (data/scenery-water.js
// deckShade, salts 80 and 81): not for a fillet, which this look does not draw.
export const keepsShade = (near, spec) => !((spec.salt === 80 && isFillet(near(0, -1))) || (spec.salt === 81 && isFillet(near(-1, 0))))

// What a look may do with the bridges: { art, ground, rails, pictures }.
export const BRIDGES = { crossings: crossings() }
