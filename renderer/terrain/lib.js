// Shared toolkit for the static overworld map generators.
//
// Map format (JSON): {
//   name, biome, technique, notes, w, h,
//   palette: [skinName...],            // index into renderer/assets/tiles
//   ground:  h rows of w palette indices,
//   prop:    h rows of w palette indices, -1 = none (drawn over ground),
//   walk:    h strings of w chars, '1' walkable,
//   pois:    [{kind, x, y, label}],
//   playerSpawn: {x, y},
// }

export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Value noise with fBm — hash-gridded lattice, bilinear-smoothstep blend.
export function makeNoise(rng) {
  const perm = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]] }
  const hash = (x, y) => perm[(perm[x & 255] + y) & 255] / 255
  const fade = t => t * t * (3 - 2 * t)
  const at = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const xf = x - xi, yf = y - yi
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1)
    const u = fade(xf), v = fade(yf)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
  return (x, y, { freq = 0.08, octaves = 3 } = {}) => {
    let sum = 0, amp = 1, tot = 0, f = freq
    for (let o = 0; o < octaves; o++) { sum += at(x * f, y * f) * amp; tot += amp; amp *= 0.5; f *= 2 }
    return sum / tot
  }
}

// 2-tall tree pairs: [top, trunk]. Kenney draws these as one tree across two
// cells; either half alone is the half-tree bug the asset review flagged.
export const TREE_PAIRS = [
  ['ow_tree_pine_top', 'ow_tree_pine_trunk'],
  ['ow_tree_autumn_top', 'ow_tree_autumn_trunk'],
]

// The approved house assembly (asset review round 2): 3-wide, 3-tall — roof
// top row, eaves/slate row, edged wall row with the door in the middle. No
// gables and no window tiles, both rejected in review. (x, y) is the top-left.
export function stampHouse3(b, rng, x, y, kind = 'red') {
  const K = {
    red: {
      roof: ['ow_roof_red_l', 'ow_roof_red_m', 'ow_roof_red_r'],
      eaves: ['ow_roof_red_el', 'ow_roof_red_em', 'ow_roof_red_er'],
      walls: ['ow_house_wall_l', 'ow_house_wall_r'],
      doors: ['ow_house_door_gray', 'ow_house_door'],
    },
    brown: {
      roof: ['ow_roof_gray_l', 'ow_roof_gray_m', 'ow_roof_gray_r'],
      eaves: ['ow_roof_slate_l', 'ow_roof_slate_m', 'ow_roof_slate_r'],
      walls: ['ow_house_wall_brown_l', 'ow_house_wall_brown_r'],
      doors: ['ow_house_door_brown'],
    },
    stone: {
      roof: ['ow_roof_gray_l', 'ow_roof_gray_m', 'ow_roof_gray_r'],
      eaves: ['ow_roof_slate_l', 'ow_roof_slate_m', 'ow_roof_slate_r'],
      walls: ['ow_house_wall_stone_l', 'ow_house_wall_stone_r'],
      doors: ['ow_house_arch_stone'],
    },
  }[kind]
  const door = K.doors[Math.floor(rng() * K.doors.length)]
  for (let i = 0; i < 3; i++) { b.p(x + i, y, K.roof[i]); b.p(x + i, y + 1, K.eaves[i]) }
  b.p(x, y + 2, K.walls[0]); b.p(x + 1, y + 2, door); b.p(x + 2, y + 2, K.walls[1])
}

// Plant a tree at (x, y). A kit lists 2-tall [top, trunk] pairs and complete
// 1-tile trees; the pair needs the cell above free, otherwise a 1-tile tree
// goes in instead.
export function plantTree(b, rng, x, y, kit) {
  const pick = a => a[Math.floor(rng() * a.length)]
  const above = b.in(x, y - 1) && b.walkable(x, y - 1) && b.prop[y - 1][x] === -1
  if (kit.tall?.length && above && rng() < (kit.tallChance ?? 0.6)) {
    const [top, trunk] = pick(kit.tall)
    b.p(x, y - 1, top)
    b.p(x, y, trunk)
  } else b.p(x, y, pick(kit.small))
}

// Dress the map edge as terrain so the boundary is visible, never an
// invisible wall: the outer two rings always get the biome's blocker, ring 3
// thins out for an organic falloff. plant(x, y) stamps one blocker and may
// decline (e.g. skip water, which already reads as impassable).
// Call after base terrain but before POIs, healing and reachability.
export function stampEdgeBand(b, rng, plant) {
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const dist = Math.min(x, y, b.w - 1 - x, b.h - 1 - y)
    if (dist > 2 || b.prop[y][x] !== -1) continue
    if (dist <= 1 || rng() < 0.5) plant(x, y)
  }
}

// Clearings, paths, healing bridges and reachability carves all clearProp one
// cell at a time, which can sever a 2-tall tree. Sweep out orphan TRUNKS only:
// a lone trunk is the broken half-tree look, while a lone canopy reads as the
// review-approved 1-tile tree (tops are also planted alone on purpose).
// Run this after the last prop-clearing step.
export function pruneBrokenTrees(b) {
  const topOf = new Map(TREE_PAIRS.map(([top, trunk]) => [trunk, top]))
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const n = b.palette[b.prop[y][x]]
    if (topOf.has(n) && b.palette[b.prop[y - 1]?.[x]] !== topOf.get(n)) b.clearProp(x, y)
  }
}

// Open water is only ever these two skins. ow_water_2/3 in the atlas are
// Kenney's shore-corner tiles (a sand wedge in one corner) — painting them
// at random put beaches in the middle of every lake.
export const WATER_SKINS = ['ow_water_0', 'ow_water_1']
export const isWaterSkin = n => !!n && (n.startsWith('ow_water') || n.startsWith('ow_pond_') || n.startsWith('ow_shore_') || n.startsWith('ow_mud_'))
// Sand and what sits on the beach with it: stone ground (a lighthouse islet)
// fringes in sand, not grass. shoreline() keys its rim colour on this.
export const isSandySkin = n => !!n && (n.startsWith('ow_sand') || n.startsWith('ow_stone_ground'))
// A marsh pool's mud band takes the mud-coloured rim (ow_mud_*).
export const isMuddySkin = n => !!n && n.startsWith('ow_dirt')

// Dress every water cell that touches land with the 3x3 pond autotile's
// rim, so lakes, rivers and coasts read as shores: land to the N/S/E/W
// picks the matching edge tile, land on two adjacent sides the corner.
// Open water keeps its plain skin. Piers and the map edge count as water
// (logs sit over it; the sea runs off the map). The set has no inner-corner
// or channel tiles, so a one-wide channel or pocket takes its top/left bank.
// Run LAST: every generator's own isWater check keys on the ow_water prefix
// this pass repaints.
// Strip a finished map's water back to plain open water so shoreline() can
// lay one consistent rim: shore-corner skins (ow_water_2/3) and any pond rim
// on the ground become plain water, and water/pond painted on the overlay
// layer (the editor's hand-painted banks) is folded into the ground and the
// overlay cleared. Collision is untouched. Returns how many cells changed.
export function reshore(b) {
  let n = 0
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const over = b.palette[b.prop[y][x]]
    const ground = b.palette[b.ground[y][x]]
    const plain = WATER_SKINS[(x + y) & 1]
    if (isWaterSkin(over)) { b.prop[y][x] = -1; b.g(x, y, plain); n++ }
    else if (isWaterSkin(ground) && !WATER_SKINS.includes(ground)) { b.g(x, y, plain); n++ }
  }
  return n
}

// A beach takes the sand-coloured rim (ow_shore_*, beach.mjs) where every
// land side is sandy, a marsh pool's mud band the mud-coloured one
// (ow_mud_*); anywhere grass touches the water the bank is green.
const RIM_KEYS = { N: '10', S: '12', W: '01', E: '21', NW: '00', NE: '20', SW: '02', SE: '22' }
const rimSet = prefix => Object.fromEntries(Object.entries(RIM_KEYS).map(([k, v]) => [k, `${prefix}_${v}`]))
const RIM = rimSet('ow_pond'), SHORE_RIM = rimSet('ow_shore'), MUD_RIM = rimSet('ow_mud')
export const RIM_TILES = { pond: Object.values(RIM), shore: Object.values(SHORE_RIM), mud: Object.values(MUD_RIM) }
export function shoreline(b) {
  const wet = (x, y) => {
    if (!b.in(x, y)) return true
    const n = b.palette[b.ground[y][x]]
    return isWaterSkin(n) || isPierSkin(n)
  }
  const repaint = []
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!b.palette[b.ground[y][x]]?.startsWith('ow_water')) continue
    const ns = !wet(x, y - 1) ? 'N' : !wet(x, y + 1) ? 'S' : ''
    const ew = !wet(x - 1, y) ? 'W' : !wet(x + 1, y) ? 'E' : ''
    const key = ns + ew
    if (!key) continue
    const land = [ns === 'N' ? [x, y - 1] : ns === 'S' ? [x, y + 1] : null, ew === 'W' ? [x - 1, y] : ew === 'E' ? [x + 1, y] : null].filter(Boolean)
    const skins = land.map(([lx, ly]) => b.palette[b.ground[ly][lx]])
    const set = skins.every(isSandySkin) ? SHORE_RIM : skins.every(isMuddySkin) ? MUD_RIM : RIM
    repaint.push([x, y, set[key]])
  }
  for (const [x, y, skin] of repaint) b.g(x, y, skin)
}

// A log bridge is a pier OVERLAY: the logs on the prop layer, the river
// still flowing beneath them (the ferry pier, lake-1-ferry, is the model).
// Painted as GROUND the log tile — two rails, transparent between — shows
// the void, which is how River Split's north bridge and every sea-map
// causeway shipped. Every ground pier cell (log or post) becomes water under
// the same tile as a prop where it lies in the water (a water skin on any
// side), and the neighbouring land's own ground under it on the banks (sand
// stays sand, grass stays grass; the commonest land skin around it). A run
// of logs that only continues north and south — or a lone cell bridging a
// strait between a bank to its north and south — takes the upright tile
// (ow_pier_log_v) so a causeway reads as planks along its length, not as
// ladder rungs; corners, junctions and posts keep the rails. A pier
// component with no water beside any of its cells was a puddle a carve
// filled: it becomes plain land with no logs at all. Collision is untouched.
// Run before shoreline() so the bank cells under the logs take their rim.
// Returns how many cells changed.
// (The Wilds lays its bridges as plank deck, ow_pier_deck_*, cut by
// wilds/bridge-art.js: a pier too, though no hand-made map has one.)
const PIER_SKINS = ['ow_pier_log', 'ow_pier_log_v', 'ow_pier_post']
export const isPierSkin = n => PIER_SKINS.includes(n) || (typeof n === 'string' && n.startsWith('ow_pier_deck_'))
export function layPiersOverWater(b, { grass = 'ow_grass_0' } = {}) {
  const at = (x, y) => b.in(x, y) ? b.palette[b.ground[y][x]] : null
  const pierAt = (x, y) => isPierSkin(at(x, y))
  const key = (x, y) => y * b.w + x
  const cells = []
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (pierAt(x, y)) cells.push([x, y])
  // puddles: 4-connected pier components without a drop of water beside them
  const puddle = new Set()
  const seen = new Set()
  for (const [x0, y0] of cells) {
    if (seen.has(key(x0, y0))) continue
    const comp = [], stack = [[x0, y0]]
    seen.add(key(x0, y0))
    let wet = false
    while (stack.length) {
      const [x, y] = stack.pop()
      comp.push([x, y])
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = at(x + dx, y + dy)
        if (isWaterSkin(n)) wet = true
        if (isPierSkin(n) && !seen.has(key(x + dx, y + dy))) { seen.add(key(x + dx, y + dy)); stack.push([x + dx, y + dy]) }
      }
    }
    if (!wet) for (const [x, y] of comp) puddle.add(key(x, y))
  }
  const plan = cells.map(([x, y]) => {
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(x + dx, y + dy))
    const tile = at(x, y)
    const ground = near.some(isWaterSkin) ? WATER_SKINS[(x + y) & 1] : commonest(near.filter(n => n && !isPierSkin(n))) ?? grass
    if (puddle.has(key(x, y))) return { ground, prop: null }
    // a bollard is not part of the run
    const logAt = (x, y) => pierAt(x, y) && at(x, y) !== 'ow_pier_post'
    const landAt = (x, y) => b.in(x, y) && !isWaterSkin(at(x, y)) && !pierAt(x, y)
    const runNS = logAt(x, y - 1) || logAt(x, y + 1), runEW = logAt(x - 1, y) || logAt(x + 1, y)
    const alongY = runNS ? !runEW : !runEW && (landAt(x, y - 1) || landAt(x, y + 1)) && !landAt(x - 1, y) && !landAt(x + 1, y)
    return { ground, prop: tile === 'ow_pier_post' ? tile : alongY ? 'ow_pier_log_v' : 'ow_pier_log' }
  })
  cells.forEach(([x, y], i) => { b.g(x, y, plan[i].ground); if (plan[i].prop) b.p(x, y, plan[i].prop, { walkable: true }) })
  return cells.length
}
const commonest = a => {
  let best = null, n = 0
  for (const v of a) { const c = a.filter(w => w === v).length; if (c > n) { best = v; n = c } }
  return best
}

// A stamp laid over a pool — a village plot, a cave mouth, a runestone's
// clearing — clears the props and opens the cells but leaves the water skin,
// so the player walks on water. Every walkable water cell that carries
// neither a pier nor a stepping stone (a cave arch over a pool included)
// becomes the land beside it — the commonest land skin among its eight
// neighbours, so a marsh pool dries to mud and a lawn to grass; run before
// shoreline() so the pool's rim moves with it. Returns how many cells
// changed.
export function dryWalkableWater(b, { grass = 'ow_grass_0' } = {}) {
  const at = (x, y) => b.in(x, y) ? b.palette[b.ground[y][x]] : null
  const cells = []
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!b.walkG[y][x] || !isWaterSkin(at(x, y))) continue
    const prop = b.palette[b.prop[y][x]] ?? ''
    if (isPierSkin(prop) || prop.startsWith('ow_rock_water')) continue
    const land = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => at(x + dx, y + dy)).filter(n => n && !isWaterSkin(n) && !isPierSkin(n))
    cells.push([x, y, commonest(land) ?? grass])
  }
  for (const [x, y, skin] of cells) b.g(x, y, skin)
  return cells.length
}

// A reachability carve straight across a river leaves a dirt causeway that
// cuts the water in two (River Split's row 30). A dirt cell with water on
// both opposite sides is such a crossing: it goes back to water with a
// walkable stone on it, so the river runs on and the player crosses a ford
// of stepping stones. Collision is untouched (the cell stays open). Returns
// how many cells changed.
export function fordToStones(b) {
  const wet = (x, y) => b.in(x, y) && isWaterSkin(b.palette[b.ground[y][x]])
  const cells = []
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!b.palette[b.ground[y][x]]?.startsWith('ow_dirt') || b.prop[y][x] !== -1 || !b.walkG[y][x]) continue
    if ((wet(x, y - 1) && wet(x, y + 1)) || (wet(x - 1, y) && wet(x + 1, y))) cells.push([x, y])
  }
  for (const [x, y] of cells) {
    b.g(x, y, WATER_SKINS[(x + y) & 1])
    b.p(x, y, `ow_rock_water_gray_${(x + y) & 1}`, { walkable: true })
  }
  return cells.length
}

// The reachability passes (healFragmentation, ensureReachable) stamp the
// cells they open with a dirt skin. Where a generator lays real dirt trails
// (forest-1's winding paths) those stamps merge into them; everywhere else
// they are lone peach squares in the grass — one felled tree, one carve.
// Any dirt patch smaller than a trail goes back to grass; the props and
// collision the carve set are untouched. A trail may step diagonally, so
// patches are 8-connected unless `diagonal` is off (a marsh's mud specks
// touching at the corners are still specks). Returns how many cells changed.
export function carveDirtToGrass(b, { maxSize = 7, grass = 'ow_grass_0', diagonal = true } = {}) {
  const steps = diagonal ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const isDirt = (x, y) => b.in(x, y) && !!b.palette[b.ground[y][x]]?.startsWith('ow_dirt')
  const seen = new Set()
  let n = 0
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!isDirt(x, y) || seen.has(y * b.w + x)) continue
    const comp = [], stack = [[x, y]]
    seen.add(y * b.w + x)
    while (stack.length) {
      const [cx, cy] = stack.pop()
      comp.push([cx, cy])
      for (const [dx, dy] of steps) {
        const nx = cx + dx, ny = cy + dy
        if (!isDirt(nx, ny) || seen.has(ny * b.w + nx)) continue
        seen.add(ny * b.w + nx); stack.push([nx, ny])
      }
    }
    if (comp.length > maxSize) continue
    for (const [cx, cy] of comp) b.g(cx, cy, grass)
    n += comp.length
  }
  return n
}

// A builder's origin is the common tile of its cell (0, 0): the edge passes
// pick a variant or a lattice phase by origin + cell, so one land laid in two
// builders placed differently is drawn alike where they overlap. A builder
// left at NO_ORIGIN draws as it always has (the Wilds, the static maps), and
// its rim pass keeps drawing its ridge pieces from its generator; one given
// an origin, (0, 0) included, picks them by tile.
export const NO_ORIGIN = Object.freeze({ x: 0, y: 0 })

export class MapBuilder {
  constructor(name, biome, technique, w, h) {
    Object.assign(this, { name, biome, technique, w, h, notes: '' })
    this.origin = NO_ORIGIN
    this.palette = []
    this.pidx = new Map()
    this.ground = Array.from({ length: h }, () => new Array(w).fill(0))
    this.prop = Array.from({ length: h }, () => new Array(w).fill(-1))
    this.walkG = Array.from({ length: h }, () => new Array(w).fill(true))
    this.pois = []
    this.playerSpawn = { x: 1, y: 1 }
    // The game force-blocks the border ring (openmap.js), so the builder does
    // too — otherwise reachability passes route paths along an edge the game
    // then severs, which is exactly how two caves shipped unreachable.
    for (let x = 0; x < w; x++) { this.walkG[0][x] = false; this.walkG[h - 1][x] = false }
    for (let y = 0; y < h; y++) { this.walkG[y][0] = false; this.walkG[y][w - 1] = false }
  }
  // Hydrate a builder from a map JSON (toJSON's shape), so passes like
  // shoreline() can run over a finished, hand-edited map without regenerating
  // it — regeneration would discard every editor edit.
  static fromJSON(m) {
    const b = new MapBuilder(m.name, m.biome, m.technique, m.w, m.h)
    b.notes = m.notes ?? ''
    b.pois = m.pois.map(p => ({ ...p }))
    b.playerSpawn = { ...m.playerSpawn }
    b.palette = [...m.palette]
    b.pidx = new Map(b.palette.map((n, i) => [n, i]))
    b.ground = m.ground.map(r => [...r])
    b.prop = m.prop.map(r => [...r])
    b.walkG = m.walk.map(row => [...row].map(ch => ch === '1'))
    return b
  }
  // Drop palette names no cell uses any more (after repaints), keeping the
  // surviving names in their familiar order.
  compactPalette() {
    const used = new Set()
    for (const row of this.ground) for (const i of row) used.add(i)
    for (const row of this.prop) for (const i of row) if (i >= 0) used.add(i)
    const remap = new Map()
    const palette = []
    this.palette.forEach((n, i) => { if (used.has(i)) { remap.set(i, palette.length); palette.push(n) } })
    this.palette = palette
    this.pidx = new Map(palette.map((n, i) => [n, i]))
    this.ground = this.ground.map(r => r.map(i => remap.get(i)))
    this.prop = this.prop.map(r => r.map(i => (i >= 0 ? remap.get(i) : -1)))
  }
  isBorder(x, y) { return x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1 }
  skin(name) {
    if (!this.pidx.has(name)) { this.pidx.set(name, this.palette.length); this.palette.push(name) }
    return this.pidx.get(name)
  }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h }
  g(x, y, skin) { if (this.in(x, y)) this.ground[y][x] = this.skin(skin) }
  // prop implies blocking unless walkable: true (e.g. flowers, path props)
  p(x, y, skin, { walkable = false } = {}) {
    if (!this.in(x, y)) return
    this.prop[y][x] = this.skin(skin)
    if (!walkable) this.walkG[y][x] = false
  }
  clearProp(x, y) { if (this.in(x, y)) { this.prop[y][x] = -1; if (!this.isBorder(x, y)) this.walkG[y][x] = true } }
  block(x, y) { if (this.in(x, y)) this.walkG[y][x] = false }
  unblock(x, y) { if (this.in(x, y) && !this.isBorder(x, y)) this.walkG[y][x] = true }
  walkable(x, y) { return this.in(x, y) && this.walkG[y][x] }
  poi(kind, x, y, label) { this.pois.push({ kind, x, y, label }) }

  // Nearest walkable open cell by expanding square search — for snapping
  // hand-guessed coordinates onto actual land.
  nearestOpen(x, y) {
    for (let r = 0; r < Math.max(this.w, this.h); r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const nx = x + dx, ny = y + dy
        if (this.in(nx, ny) && this.walkG[ny][nx] && this.prop[ny][nx] === -1) return { x: nx, y: ny }
      }
    }
    return { x, y }
  }

  // Scatter n points, min separation sep, on cells passing `ok`.
  scatter(rng, n, sep, ok, tries = 4000) {
    const out = []
    for (let t = 0; t < tries && out.length < n; t++) {
      const x = 2 + Math.floor(rng() * (this.w - 4)), y = 2 + Math.floor(rng() * (this.h - 4))
      if (!ok(x, y)) continue
      if (out.every(q => Math.abs(q.x - x) + Math.abs(q.y - y) >= sep)) out.push({ x, y })
    }
    return out
  }

  // All connected walkable components, largest first.
  components() {
    const seen = Array.from({ length: this.h }, () => new Array(this.w).fill(false))
    const out = []
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (seen[y][x] || !this.walkG[y][x]) continue
      const cells = []
      const stack = [[x, y]]
      seen[y][x] = true
      while (stack.length) {
        const [cx, cy] = stack.pop()
        cells.push([cx, cy])
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy
          if (this.in(nx, ny) && !seen[ny][nx] && this.walkG[ny][nx]) { seen[ny][nx] = true; stack.push([nx, ny]) }
        }
      }
      out.push(cells)
    }
    return out.sort((a, b) => b.length - a.length)
  }

  // Reconnect the map: pockets below minKeep are filled solid (fill(x, y)
  // plants the biome's blocker), larger ones get a corridor carved to the
  // NEAREST other component — not the largest, which could sit across the
  // whole map and turn "shortest crossing" into a wall-to-wall causeway.
  // Pairwise nearest joins repeat until one component remains.
  // `avoid(x, y)` names blocked cells a bridge should not cut through (the
  // woods beside a mountain: carve the mountain, keep the trees); it is only
  // overridden when no other crossing exists.
  healFragmentation({ minKeep = 30, fill = null, groundSkin = null, avoid = null } = {}) {
    for (let guard = 0; guard < 500; guard++) {
      const comps = this.components()
      if (comps.length <= 1) return
      const pocket = comps[1]
      if (pocket.length < minKeep && fill) {
        for (const [cx, cy] of pocket) { fill(cx, cy); this.block(cx, cy) }
      } else {
        const other = Array.from({ length: this.h }, () => new Array(this.w).fill(false))
        for (const comp of comps) if (comp !== pocket) for (const [cx, cy] of comp) other[cy][cx] = true
        if (!avoid || !this.bridgeToMain(other, pocket, groundSkin, avoid)) this.bridgeToMain(other, pocket, groundSkin)
      }
    }
  }

  // Shortest crossing from a pocket to the target grid: multi-source BFS
  // out of the pocket, first target cell reached wins, blocked cells along the
  // backtracked path are opened (skinned as causeway/bridge). groundSkin may
  // be a string (always repaint) or (x, y) => skin|null (e.g. pier over water
  // only, so a bridge through a tree pocket doesn't pave the forest floor).
  // Returns whether a crossing was found (false only when `avoid` walls off
  // every route).
  bridgeToMain(main, pocketCells, groundSkin, avoid = null) {
    const key = (x, y) => y * this.w + x
    const prev = new Map()
    let queue = []
    for (const [cx, cy] of pocketCells) { prev.set(key(cx, cy), null); queue.push([cx, cy]) }
    while (queue.length) {
      const next = []
      for (const [cx, cy] of queue) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy
          // never bridge through the border: those cells cannot be opened
          if (!this.in(nx, ny) || this.isBorder(nx, ny) || prev.has(key(nx, ny))) continue
          if (avoid && !this.walkG[ny][nx] && avoid(nx, ny)) continue
          prev.set(key(nx, ny), [cx, cy])
          if (main[ny][nx]) {
            let at = [cx, cy]
            while (at) {
              const [ax, ay] = at
              if (!this.walkG[ay][ax]) {
                const skin = typeof groundSkin === 'function' ? groundSkin(ax, ay) : groundSkin
                this.clearProp(ax, ay)
                if (skin) this.g(ax, ay, skin)
                this.unblock(ax, ay)
              }
              at = prev.get(key(ax, ay))
            }
            return true
          }
          next.push([nx, ny])
        }
      }
      queue = next
    }
    return false
  }

  // Largest connected walkable component; returns a same-shape boolean grid.
  largestComponent() {
    const seen = Array.from({ length: this.h }, () => new Array(this.w).fill(false))
    let best = null
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (seen[y][x] || !this.walkG[y][x]) continue
      const cells = []
      const stack = [[x, y]]
      seen[y][x] = true
      while (stack.length) {
        const [cx, cy] = stack.pop()
        cells.push([cx, cy])
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy
          if (this.in(nx, ny) && !seen[ny][nx] && this.walkG[ny][nx]) { seen[ny][nx] = true; stack.push([nx, ny]) }
        }
      }
      if (!best || cells.length > best.length) best = cells
    }
    const grid = Array.from({ length: this.h }, () => new Array(this.w).fill(false))
    for (const [cx, cy] of best ?? []) grid[cy][cx] = true
    return grid
  }

  // Nearest cell of the largest component to (x, y).
  nearestReachable(main, x, y) {
    let best = null, bd = Infinity
    for (let cy = 0; cy < this.h; cy++) for (let cx = 0; cx < this.w; cx++) {
      if (!main[cy][cx]) continue
      const d = Math.abs(cx - x) + Math.abs(cy - y)
      if (d < bd) { bd = d; best = { x: cx, y: cy } }
    }
    return best
  }

  // Carve an L-shaped walkable path (x first, then y), clearing props and
  // repainting ground. Used both for roads and as the reachability fixer.
  carveL(x0, y0, x1, y1, groundSkin, width = 1) {
    const paint = (x, y) => {
      for (let dy = -(width >> 1); dy <= (width >> 1); dy++)
        for (let dx = -(width >> 1); dx <= (width >> 1); dx++) {
          if (!this.in(x + dx, y + dy)) continue
          const skin = typeof groundSkin === 'function' ? groundSkin(x + dx, y + dy) : groundSkin
          this.clearProp(x + dx, y + dy)
          if (skin) this.g(x + dx, y + dy, skin)
          this.unblock(x + dx, y + dy)
        }
    }
    let x = x0, y = y0
    while (x !== x1) { paint(x, y); x += x < x1 ? 1 : -1 }
    while (y !== y1) { paint(x, y); y += y < y1 ? 1 : -1 }
    paint(x, y)
  }

  // Make every POI and the spawn reach the largest component by carving.
  ensureReachable(groundSkin) {
    for (const p of [...this.pois, this.playerSpawn]) {
      const main = this.largestComponent()
      // POIs may sit on a blocking prop (a cave mouth in rocks) — adjacency is
      // enough. The spawn must itself be standable.
      const strict = p === this.playerSpawn
      const onMain = main[p.y]?.[p.x] ||
        (!strict && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => main[p.y + dy]?.[p.x + dx]))
      if (onMain) continue
      const near = this.nearestReachable(main, p.x, p.y)
      if (near) this.carveL(near.x, near.y, p.x, p.y, groundSkin)
    }
  }

  toJSON() {
    return {
      name: this.name, biome: this.biome, technique: this.technique, notes: this.notes,
      w: this.w, h: this.h, palette: this.palette,
      ground: this.ground, prop: this.prop,
      walk: this.walkG.map(row => row.map(v => v ? '1' : '0').join('')),
      pois: this.pois, playerSpawn: this.playerSpawn,
    }
  }
}

// Sanity: spawn + every POI must sit in (or adjacent to) one connected
// walkable region. Returns a list of problems; generators fix or fail loudly.
export function validate(b) {
  const main = b.largestComponent()
  const okAt = (x, y) => main[y]?.[x] ||
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => main[y + dy]?.[x + dx])
  const problems = []
  if (!main[b.playerSpawn.y]?.[b.playerSpawn.x]) problems.push('spawn not in main component')
  for (const p of b.pois) if (!okAt(p.x, p.y)) problems.push(`poi ${p.label} unreachable`)
  const total = b.walkG.flat().filter(Boolean).length
  const inMain = main.flat().filter(Boolean).length
  if (inMain / total < 0.9) problems.push(`main component only ${(inMain / total * 100).toFixed(0)}% of walkable`)
  return problems
}
