// The bridges (round 7, stage 2 of the scenery programme): three ways to
// draw a bridge, for the user's pick. Like the water (data/scenery-water.js)
// a bridge look changes no cell: a deck cell is drawn with another tile
// (`art`), and what the bridge stands on, its rails and its landings are
// pictures laid by what the cell and its neighbours are (`ground`). The
// sc_br_* tiles are drawn by tools/make-bridge-tiles.mjs.
//
// Until a look is picked and the generator names a bridge's kind on its
// cells, the kind is read from the deck's shape: three cells or more across
// is a road's bridge, anything narrower a footbridge or a jetty.

const is = re => n => typeof n === 'string' && re.test(n)
const isDeck = is(/^ow_pier_deck_/)
// a deck cell planked from side to side (a slanted one stays as it is drawn today)
const isWhole = is(/^ow_pier_deck_[hv]_\d+p?$/)
const isJoined = is(/^ow_(pier_deck_|prop_fillet_)/)
const isWet = is(/^ow_(water|pond_|shore_|mud_)/)
const isPlain = g => g === 'ow_water_0' || g === 'ow_water_1'
const mod = (n, m) => ((n % m) + m) % m

// `near` as seen from a neighbour (what is read from there reaches less far)
function from(near, ox, oy) {
  const f = (dx, dy) => near(ox + dx, oy + dy)
  f.ground = (dx, dy) => near.ground(ox + dx, oy + dy)
  return f
}

// How a deck cell lies: which way its bridge runs (`b`: v east-west, h
// north-south: the longer run of deck through the cell, its planking where
// the two are alike), whether it is a road's (three cells or more across),
// and what is on each side: 0 more deck, or the bank beside the bridge;
// 1 open water; 2 the land the bridge comes ashore on.
export function lieOf(near) {
  const here = near(0, 0)
  if (!isDeck(here)) return null
  const run = (dx, dy) => { let k = 0; while (k < 3 && isDeck(near(dx * (k + 1), dy * (k + 1)))) k++; return k }
  const h = run(-1, 0) + run(1, 0), v = run(0, -1) + run(0, 1)
  const b = h > v ? 'v' : v > h ? 'h' : here[13]
  const at = (dx, dy) => {
    if (isJoined(near(dx, dy))) return 0
    const g = near.ground(dx, dy)
    return g === null ? 0 : isWet(g) ? 1 : 2
  }
  let n = at(0, -1), e = at(1, 0), s = at(0, 1), w = at(-1, 0)
  if (b === 'v') { if (n === 2) n = 0; if (s === 2) s = 0 } else { if (w === 2) w = 0; if (e === 2) e = 0 }
  return { b, road: isRoad(near), n, e, s, w }
}
// Is the deck this cell belongs to a road's: three cells across or more, here
// or at any deck cell joined to it within two cells (a road's lanes end one
// after another where it meets a slanted bank).
function isRoad(near) {
  const wide = (x, y) => {
    const run = (dx, dy) => { let k = 0; while (k < 2 && isDeck(near(x + dx * (k + 1), y + dy * (k + 1)))) k++; return k }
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
const tileOf = (code, L) => `sc_br_${code}${L.road ? 'r' : 'f'}_${L.b}_${L.n}${L.e}${L.s}${L.w}`

// every deck tile of a look's two kinds
const STATES = b => {
  const list = []
  for (const n of b === 'v' ? [0, 1] : [0, 1, 2]) for (const e of b === 'v' ? [0, 1, 2] : [0, 1]) for (const s of b === 'v' ? [0, 1] : [0, 1, 2]) for (const w of b === 'v' ? [0, 1, 2] : [0, 1]) list.push(`${n}${e}${s}${w}`)
  return list
}
const deckTiles = lk => ['v', 'h'].flatMap(b => STATES(b).map(st => `sc_br_${lk}_${b}_${st}`))
const pic = tile => tile.slice(3)

// A fixed place for a picture: its foot `dx` from the middle of the cell and
// `dy` from the cell's bottom row.
const put = (name, dx = 0, dy = 0, more) => ({ pics: [name], dx: [dx, dx], dy: [dy, dy], ...more })

// ---- tarred timber ----------------------------------------------------------
// Planks on dark stringers. A bridge that runs east-west has a handrail on
// each side, the north one standing over the water behind it, the south one
// in front of whoever walks the deck; a post every other cell and at each
// end. It stands on piles, a road's on braced pairs.
function timberOn(near, skin, X, Y, out) {
  const here = near(0, 0)
  if (isWhole(here)) {
    const L = lieOf(near)
    if (L.b !== 'v') {
      // seen from above: a post on the rail at every other cell's top, and where the rail starts
      const side = (dy, k) => { const o = isWhole(near(0, dy)) ? lieOf(from(near, 0, dy)) : null; return !!o && o.b === 'h' && o[k] === 1 }
      if (L.w === 1 && (!(Y & 1) || !side(-1, 'w'))) out.push(put('br_t_post_v', -6, -11, { salt: 96 }))
      if (L.e === 1 && (!(Y & 1) || !side(-1, 'e'))) out.push(put('br_t_post_v', 6, -11, { salt: 97 }))
      return
    }
    const edge = (dx, side) => { const o = lieOf(from(near, dx, 0)); return !!o && o.b === 'v' && o[side] === 1 }
    for (const [side, rail, post, dy, salt] of [['n', 'br_t_rail', 'br_t_post', -13, 100], ['s', 'br_t_rail_s', 'br_t_post_s', 0, 104]]) {
      if (L[side] !== 1) continue
      out.push(put(rail, 0, dy, { salt }))
      if (!(X & 1) || !edge(-1, side)) out.push(put(post, -8, dy, { salt: salt + 1 }))
      if (!edge(1, side)) out.push(put(post, 7, dy, { salt: salt + 2 }))
    }
    return
  }
  if (here || !isWet(skin) || !isWhole(near(0, -1))) return
  const L = lieOf(from(near, 0, -1))
  if (L.b !== 'v' || L.s !== 1) return
  if (!(X & 1)) out.push(put('br_t_pile', -8, 0, { under: true, salt: 108 }))
}
const TIMBER_PICS = ['br_t_rail', 'br_t_rail_s', 'br_t_post', 'br_t_post_s', 'br_t_post_v', 'br_t_pile']

// ---- stone -------------------------------------------------------------------
// A road's bridge of dressed stone: a paved way between two parapets, on
// arches over open water and solid masonry by the bank, a capped pillar at
// each parapet's end.
function stoneRoadOn(near, skin, X, Y, out) {
  const here = near(0, 0)
  if (isWhole(here)) {
    const L = lieOf(near)
    if (!L.road || L.b !== 'v') return
    const edge = (dx, side) => { const o = lieOf(from(near, dx, 0)); return !!o && o.b === 'v' && o[side] === 1 }
    if (L.n === 1) {
      out.push(put('br_s_wall_n', 0, -16, { salt: 110 }))
      if (!edge(-1, 'n')) out.push(put('br_s_pillar', -6, -12, { salt: 111 }))
      if (!edge(1, 'n')) out.push(put('br_s_pillar', 6, -12, { salt: 112 }))
    }
    if (L.s === 1) {
      out.push(put('br_s_wall_s', 0, 0, { salt: 113 }))
      if (!edge(-1, 's')) out.push(put('br_s_pillar', -6, 0, { salt: 114 }))
      if (!edge(1, 's')) out.push(put('br_s_pillar', 6, 0, { salt: 115 }))
    }
    return true
  }
  if (here || !isWet(skin) || !isWhole(near(0, -1))) return
  const L = lieOf(from(near, 0, -1))
  if (!L.road || L.b !== 'v' || L.s !== 1) return
  out.push(put(isPlain(skin) ? (X & 1 ? 'br_s_arch_b' : 'br_s_arch_a') : 'br_s_abut', 0, 0, { salt: 116 }))
  return true
}
// A footbridge of great slabs on piers of stacked stone (a clapper bridge).
function slabsOn(near, skin, X, Y, out) {
  const here = near(0, 0)
  if (here || !isWet(skin)) return
  const lie = (dx, dy) => { const o = isWhole(near(dx, dy)) ? lieOf(from(near, dx, dy)) : null; return o && !o.road ? o : null }
  const N = lie(0, -1), S = lie(0, 1), W = lie(-1, 0), E = lie(1, 0)
  if (N && N.b === 'v' && N.s === 1 && !(X & 1)) out.push(put('br_s_pier', -8, 0, { under: true, salt: 120 }))
  if (S && S.b === 'v' && S.n === 1 && !(X & 1)) out.push(put('br_s_pier_n', -8, 0, { under: true, salt: 121 }))
  if (E && E.b === 'h' && E.w === 1 && !(Y & 1)) out.push(put('br_s_pier_w', 0, 8, { under: true, salt: 122 }))
  if (W && W.b === 'h' && W.e === 1 && !(Y & 1)) out.push(put('br_s_pier_e', 0, 8, { under: true, salt: 123 }))
}
const STONE_ROAD_PICS = ['br_s_wall_n', 'br_s_wall_s', 'br_s_pillar', 'br_s_arch_a', 'br_s_arch_b', 'br_s_abut']
const SLAB_PICS = ['br_s_pier', 'br_s_pier_n', 'br_s_pier_w', 'br_s_pier_e']

// ---- logs --------------------------------------------------------------------
// Round logs laid side by side and lashed with rope, their ends ragged, on
// cribs of crossed logs filled with stones; a flat stone to step onto them
// from the bank. A road's has a kerb log along each edge.
function logsOn(near, skin, X, Y, out) {
  const here = near(0, 0)
  if (here) return
  const lie = (dx, dy) => (isWhole(near(dx, dy)) ? lieOf(from(near, dx, dy)) : null)
  const N = lie(0, -1), S = lie(0, 1), W = lie(-1, 0), E = lie(1, 0)
  if (isWet(skin)) {
    if (N && N.b === 'v' && N.s === 1 && mod(X, 3) === 0) out.push(put('br_l_crib', 0, 0, { under: true, salt: 130 }))
    if (S && S.b === 'v' && S.n === 1 && mod(X, 3) === 0) out.push(put('br_l_crib_n', 0, 0, { under: true, salt: 131 }))
    if (E && E.b === 'h' && E.w === 1 && mod(Y, 3) === 0) out.push(put('br_l_crib_w', 0, 0, { under: true, salt: 132 }))
    if (W && W.b === 'h' && W.e === 1 && mod(Y, 3) === 0) out.push(put('br_l_crib_e', 0, 0, { under: true, salt: 133 }))
    return
  }
  // on the bank where a footbridge comes ashore
  if ((E && !E.road && E.b === 'v' && E.w === 2) || (W && !W.road && W.b === 'v' && W.e === 2)) out.push(put('br_l_step', E ? 4 : -4, -2 - (Y & 1) * 3, { under: true, salt: 134 }))
  else if ((S && !S.road && S.b === 'h' && S.n === 2) || (N && !N.road && N.b === 'h' && N.s === 2)) out.push(put('br_l_step', -3 + (X & 1) * 6, S ? 1 : -8, { under: true, salt: 134 }))
}
const LOG_PICS = ['br_l_crib', 'br_l_crib_n', 'br_l_crib_w', 'br_l_crib_e', 'br_l_step']

// A look of the bridges: `foot` and `road` name the make of each kind
// (t timber, s stone, l logs).
function bridges(foot, road) {
  const makes = new Set([foot, road])
  const art = (near, name) => {
    if (!isWhole(name)) return undefined
    const L = lieOf(near)
    return tileOf(L.road ? road : foot, L)
  }
  const ground = (near, skin, X, Y) => {
    const out = []
    const here = near(0, 0)
    // which make dresses this cell: the deck's own, or that of the deck beside a water or bank cell
    const kinds = new Set()
    if (isWhole(here)) kinds.add(lieOf(near).road ? road : foot)
    else if (!here) for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) if (isWhole(near(dx, dy))) kinds.add(lieOf(from(near, dx, dy)).road ? road : foot)
    if (kinds.has('t')) timberOn(near, skin, X, Y, out)
    if (kinds.has('s')) { if (road === 's') stoneRoadOn(near, skin, X, Y, out); if (foot === 's') slabsOn(near, skin, X, Y, out) }
    if (kinds.has('l')) logsOn(near, skin, X, Y, out)
    return out
  }
  const pictures = [
    ...deckTiles(`${foot}f`), ...deckTiles(`${road}r`),
    ...(makes.has('t') ? TIMBER_PICS : []), ...(road === 's' ? STONE_ROAD_PICS : []), ...(foot === 's' ? SLAB_PICS : []), ...(makes.has('l') ? LOG_PICS : []),
  ].map(p => (p.startsWith('sc_') ? pic(p) : p))
  return { art, ground, pictures }
}

const ALL_PICS = [...TIMBER_PICS, ...STONE_ROAD_PICS, ...SLAB_PICS, ...LOG_PICS]
const one = name => ({ tiles: [[name]], foot: [8, 15] })
export const BRIDGE_PICTURES = Object.fromEntries([
  ...['tf', 'tr', 'sf', 'sr', 'lf', 'lr'].flatMap(deckTiles).map(pic),
  ...ALL_PICS,
].map(p => [p, one(`sc_${p}`)]))

// What a look may do with the bridges: { art, ground, pictures }.
export const BRIDGES = {
  timber: bridges('t', 't'),
  stone: bridges('s', 's'),
  logs: bridges('l', 'l'),
  // the wilds' own make on a trail, a town's on its road
  mixed: bridges('l', 's'),
}
