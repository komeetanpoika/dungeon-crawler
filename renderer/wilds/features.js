// What a Wilds piece holds: one main thing, two to four small things, the
// paths that lead to them, and the packs that roam the land between. Stamped onto a piece's terrain (terrain.js)
// before its art passes run.
//
// Order matters and is always the same: open the main pad, run a path from
// each gate to it, pick the small things' spots clear of those paths, run a
// trail from each to the main thing, then stamp the structures and set the
// signpost and the milestones by the roads. A structure stands on a path only on its own
// site's ground (the opened pad, a tale's circles: terrain.js refuses it
// anywhere else), where there is room to walk round it; then the dressing
// that still blocks a way is taken up, and the packs are posted; last of all,
// in the desert, its spires and cairns stand on what open ground is left, and
// its places put on what they wear there that would block or free a cell (a
// village's palms, a ruin's rubble, a landmark's look).
//
// A piece with a road edge (roads.js roadSides) is laid round its roads. A
// village's and a tale's place's roads run to its hub. Anywhere else the
// roads come first, from each road gate to a junction, and the main thing
// stands beside them: a wayside place of the roadside (a rest, a shrine, an
// inn, a watchtower) right by the junction, anything else set back as near
// as they leave it room; trails one wide join the junction to the main
// thing, to the gates without a road and to the small things. A piece with
// no road edge is laid as it always was.
import { PIECE, FRAME, tierAt, pieceBiome, fixedMain, villageAt, caveDepthFor, pieceKey, BIOME_NAMES } from './layout.js'
import { hash, hashInt, mulberry32 } from './rand.js'
import { makeSites, layoutTale, wayCells, TALE_PAD, isVillageStreet } from './sites.js'
import { INN_PAD } from './inn.js'
import { roadSides, pieceClass, townsAlong, roadsFrom, roadLine, SIDE_WORDS } from './roads.js'
import { ROAD_WIDTH, roadLane0 } from './terrain.js'
import { inGentleRing, isDesert, SPIRE, CAIRN, PALM, PILLAR, LONE_PILLAR, ARCH, BONES, REEDS } from './desert.js'
import { desertDress, isHardpanSkin } from './desert-art.js'
import { desertCast, DESERT_PACKS, DESERT_RARE, DESERT_CAMPS, isGentle, isBound, hasWorm, hasPit, WORM_KEEP, WORM_ROAD, PIT_ROOM } from './desert-cast.js'
import { CHAMPION } from '../data/champion.js'
import { eligible } from '../systems/champion.js'
import { tribeAt, tribeOfKind, TRIBE_KINDS, TRIBE_PACKS, TRIBE_CAMPS, TRIBE_SEATS, COPIES, PACK_ODDS, pickWares, wareSpawn } from './tribes-cast.js'

// How many spires and cairns a desert piece holds, at least how far apart,
// and the share of them that are spires (the rest are cairns).
const LANDMARKS = { least: 1, most: 3, apart: 16, spires: 0.65 }
const PAD = { village: 12, ring: 6, cave: 5, camp: 6, boss: 7, ruin: 8, landmark: 7,
  farmstead: 10, orchard: 8, mill: 7, peat: 7, fisher: 8, fold: 7, quarry: 7, well: 6, field: 6,
  rest: 5, shrine: 5, inn: INN_PAD, tower: 8 }
// The main things of the roadside (every road piece that is not farmland:
// roads.js pieceClass), with the weights they are dealt by: a wayside place
// more often than a camp or a cave, and never a boss. Where three or more
// roads meet, the inn is dealt by INN_AT_CROSSROADS. A piece holds a camp or
// a cave by the checkerboard (dealOffTheBoard), as wild land does.
const ROADSIDE = [['rest', 18], ['shrine', 12], ['inn', 10], ['tower', 12], ['cave', 16], ['camp', 16], ['ruin', 8], ['landmark', 8]]
const INN_AT_CROSSROADS = 30
// The wayside places stand by the junction, their hub within BY_THE_JUNCTION
// of it; the rest of the roadside's things are set back on their trail.
const WAYSIDE = new Set(['rest', 'shrine', 'inn', 'tower'])
const BY_THE_JUNCTION = 3
// What the innkeeper says (inside, behind the bar: interior/versions.js) and
// the stable hand outside; what the inn's guests tell of the next towns along
// its roads (one line a town, the road picked by a hash); and the traveller at
// a rest: a line naming the next town along one of the roads (picked by a
// hash), and one about the road.
const INN_LINES = ['Beds upstairs, stew by the fire. Pay what you can.', 'The carters stop here on the long road. Mind the horse: she bites.']
// The smaller inn has a yard and a cart but no stalls.
const YARD_LINES = ['The road is long. Sit a while, the beer is cold.', 'Mind the cart, it has a way of rolling.']
const STABLE_LINES = ['Water, hay and a brush down. The horses eat before the guests do.', 'Leave yours with me if you have one. Not the end stall: that one kicks.']
const GUEST_TOWN = [
  (town, far, side) => `I am for ${town} in the morning. ${far[0].toUpperCase()}${far.slice(1)} down the ${side} road, they tell me.`,
  (town, far, side) => `I came up the ${side} road from ${town}. ${far[0].toUpperCase()}${far.slice(1)}, and the stew here was worth every one.`,
  (town, far, side) => `${town} is ${far} along the ${side} road. Go by day. The road gets quiet after dark.`,
]
const SIDE_NAMES = { N: 'north', E: 'east', S: 'south', W: 'west' }
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const leagues = n => `${NUMBERS[n] ?? n} league${n === 1 ? '' : 's'}`
const TRAVELLER_TOWN = [
  (town, far, side) => `${town} is ${far} down the ${side} road, if your feet hold.`,
  (town, far, side) => `Keep to the ${side} road. ${town} is ${far} on, and they have beds there.`,
  (town, far, side) => `I came up the ${side} road from ${town}. ${far[0].toUpperCase()}${far.slice(1)}, and every one of them uphill.`,
]
const TRAVELLER_ROAD = [
  'Keep to the road. What lives off it is not fond of travellers.',
  'Sit by the fire a while. This one never goes out.',
  'Somebody laid every stone of this road. Nobody remembers who.',
]
const TRAVELLER_LOST = 'I have walked this road three days and not found the end of it.'
// A milestone beside the road every MILE tiles along it, counted from the junction, the first MILE / 2 out.
const MILE = 20
// how far from the middle of the junction's square its signpost may stand
const SIGN_REACH = 5
// what may be cleared for a signpost where nothing open stands beside the road
const GROWTH = /^ow_(tree|bush|deadtree|shrub|cactus)/
// The farms of farmland (the first road piece out of a town: roads.js
// pieceClass), by country, with the weights they are dealt by. A farm that
// finds no room beside the roads gives way to the next of its country's list,
// and last of all to a fenced field with a hut (sites.js farms).
const FARMS = {
  forest: [['farmstead', 50], ['orchard', 25], ['mill', 25]],
  autumn: [['farmstead', 50], ['orchard', 25], ['mill', 25]],
  marsh: [['farmstead', 50], ['peat', 50]],
  sea: [['fisher', 100]],
  mountain: [['fold', 60], ['quarry', 40]],
  desert: [['well', 100]],
}
const FARM_KINDS = new Set([...Object.values(FARMS).flat().map(([kind]) => kind), 'field'])
// What the people of a farm say (nothing that names a town).
const FARM_LINES = {
  farmstead: ['The rye wants cutting before the rain.', 'Shut the gate behind you. The goat knows how to open it.'],
  orchard: ['Take one off the ground, not the tree.', 'The bees do the work. I carry the honey.'],
  mill: ['If the sails stop, so do I.', 'Flour in the bread, flour in the bed.'],
  peat: ['Cut in spring, stacked by summer, burnt by winter.', 'The bog lends you dry ground. It never gives it.'],
  fisher: ['Nothing in the nets this morning. Nothing yesterday either.', 'The boat leaks, but it floats.'],
  fold: ['Count them for me. I keep getting one fewer.', 'Thin grass up here, and stubborn sheep.'],
  quarry: ['Every stone of the houses down the road came out of this hill.', 'Take a pick to it if you like. The hill has plenty.'],
  well: ['Drink. Nobody is turned away from the well.', 'The dates are sweet this year. The water is sweeter.'],
  field: ['Not much of a farm. Enough for us.', 'The crows take their share. We take the rest.'],
}
const SIDES = ['N', 'E', 'S', 'W']
const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
const STEP4 = Object.values(STEP)
const RING8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
// How many runs the walkable cells round (x, y) fall into, going round its
// eight neighbours by shared edges: one or none, and a thing standing there
// leaves the walkable cells round it joined to each other.
function partsOf(t, x, y) {
  const open = RING8.map(([dx, dy]) => t.walkable(x + dx, y + dy))
  let runs = 0
  for (let k = 0; k < 8; k += 2) {
    // an edge neighbour starts a run unless the edge neighbour before it is joined to it through their corner
    if (!open[k]) continue
    if (!(open[(k + 6) % 8] && open[(k + 7) % 8])) runs++
  }
  return runs
}
const TAU = Math.PI * 2
// where a road piece's junction may lie, on both axes
const JUNCTION_LO = FRAME + 8, JUNCTION_HI = PIECE - FRAME - 9
// how far a junction that falls in water or rock may move to find dry land
const JUNCTION_SHIFT = 10
// how far the main thing's builders reach past its pad (a den heaps its rock 8.6 tiles out)
const BUILT_PAST_PAD = 3
// a village's roads come round a ring this far out from the middle of the
// square (a road three wide on it stays outside the village's pad of 12), and
// its streets stop where they meet the square
const RING = 15, STREET_TO = 5
// the sheep fold of a village built for the fold tale (sites.js villageTrouble)
// stands south-east of the square out to the ring: no road goes round there
const FOLD_ARC = [Math.PI / 9, Math.PI * 7 / 18]   // 20° to 70°, y down
// at toughness 1 and 2, no foe of a pack is posted within this many tiles of a road
const ROAD_CALM = 10
// A village's coach stop (wilds/coach.js) stands within COACH_REACH of where
// its road reaches the ring; a cell a tree or a bush must be cleared from for
// it costs as much as COACH_CLEAR tiles farther off. Where no road of the
// village has such room, it may stand COACH_FARTHER farther off, and the cart
// with its horse away from the road (the art has the horse west only), at a
// cost of COACH_TURNED tiles.
const COACH_REACH = 8, COACH_CLEAR = 4, COACH_FARTHER = 4, COACH_TURNED = 3
// The boarding cell keeps COACH_ROOM (a squared distance) from every road
// cell: no road cell, and so none of the road's verge, touches it, and
// nobody walking the road or stepping off it boards by mistake; they walk
// round the cart to board. Only where no road of the village leaves such a
// cell does it come nearer, off the road but touching it.
const COACH_ROOM = 4
// A cart in a bend of the road, with road on more than one side of it, looks
// as if it stood on the road (the verge wears the cells between): a cell of
// the cart costs COACH_BEND tiles for each step it is into a bend.
const COACH_BEND = 1
// How far round the cart the way to the stop is looked for.
const COACH_BOX = 7
// What the coachman says (a ride costs nothing).
const COACH_LINES = ['Step up beside the cart when you want to ride. She knows every road from here.', 'No fare. The horse wants the work, and I want the company.']
const VILLAGERS = ['villager', 'villager', 'villager', 'elder', 'chicken', 'chicken', 'sheep', 'goat']
const ROCKS = {
  forest: ['ow_rock_gray_moss_0', 'ow_rock_gray_moss_1', 'ow_rock_gray_moss_2'],
  desert: ['ow_rock_brown_0', 'ow_rock_brown_1', 'ow_rock_brown_2'],
  mountain: ['ow_mtn_rock_0', 'ow_mtn_rock_1', 'ow_mtn_rock_2', 'ow_mtn_rock_3', 'ow_mtn_rock_4', 'ow_mtn_rock_5'],
  other: ['ow_rock_gray_0', 'ow_rock_gray_1', 'ow_rock_gray_2'],
}
const rocksFor = biome => ROCKS[biome] ?? (biome === 'autumn' || biome === 'marsh' ? ROCKS.forest : ROCKS.other)

// Camp rosters by the lowest toughness they appear at. Each entry is a list
// of spawn makers; a camp draws its three to five foes from one roster.
// `champ`: the index in `foes` of its biggest foe that may be crowned
// (systems/champion.js eligible); a camp with none (small scorpions) has no `champ`.
const wolf = { npc: 'wolf' }, bear = { npc: 'bear' }
const spider = v => ({ kind: 'monster', variant: v })
export const CAMPS = [
  { from: 1, name: 'wolves', look: 'den', foes: [wolf, wolf, wolf], champ: 0 },
  { from: 1, name: 'spiders', look: 'nest', foes: [spider('weak'), spider('weak'), spider('medium')], champ: 2 },
  { from: 1, name: 'pete', look: 'bandits', foes: [{ kind: 'pullopete' }, spider('weak'), spider('weak'), spider('medium')], lead: 1, champ: 0 },
  { from: 2, name: 'bandits', look: 'bandits', foes: [{ kind: 'guard' }], champ: 0 },
  { from: 2, name: 'bones', look: 'graves', foes: [{ kind: 'rappeluu' }, { kind: 'rappeluu' }, spider('medium')], champ: 0 },
  { from: 2, name: 'bears', look: 'den', foes: [wolf, wolf, bear], lead: 1, champ: 2 },
  { from: 3, name: 'hounds', look: 'den', foes: [{ kind: 'boarhound' }, { kind: 'boarhound' }, spider('strong')], champ: 0 },
  { from: 3, name: 'podeboo', look: 'graves', foes: [{ kind: 'podeboo' }, { kind: 'rappeluu' }, { kind: 'rappeluu' }], lead: 1, champ: 0 },
  // (the ogre took the manticore's place, look and all: the camp's ground is unchanged)
  { from: 4, name: 'ogres', look: 'nest', foes: [{ kind: 'ogre' }, { kind: 'boarhound' }, { kind: 'boarhound' }], lead: 1, champ: 0 },
]

// Roaming packs by toughness; row 0 is the ring round home. Every row has an
// all-spider pack, which is what a village piece draws from: nothing that
// hunts on its own initiative within a walk of the villagers.
const bones = { kind: 'rappeluu' }, hound = { kind: 'boarhound' }
// A rare pack is dealt only one time in five that the pick lands on it
// (RARE_ODDS); the other times the pick is made again among the common packs
// of its row. The clown: about one wild piece in eight to twelve has one.
const RARE_ODDS = 0.2
const CLOWN = [{ kind: 'klovni' }]
export const RARE = new Set([CLOWN])
export const PACKS = [
  [[spider('weak'), spider('weak')], [wolf], [spider('weak'), spider('weak'), spider('weak')]],
  [[spider('weak'), spider('weak')], [wolf, wolf], [spider('weak'), spider('medium')], [spider('weak'), spider('weak'), spider('weak')], CLOWN],
  [[spider('medium'), spider('medium')], [bones, bones], [wolf, wolf, wolf], [bear], [spider('weak'), spider('medium'), spider('medium')], CLOWN],
  [[hound, hound], [spider('strong'), spider('medium')], [bones, bones, bones], [bear, wolf, wolf], CLOWN],
  [[{ kind: 'ogre' }], [hound, hound, hound], [{ kind: 'podeboo' }, bones], [spider('strong'), spider('strong')]],
]
const SAND_KINDS = new Set(['skorpioni', 'keisariskorpioni', 'hiekkamato'])
const SUNROOM_ODDS = 0.25   // a village beyond home with Päivölä in it
const VILLAGE_CALM = 24   // tiles round a village centre no pack is dealt into

export const ANIMALS = {
  forest: ['deer', 'deer', 'boar', 'mouse'], autumn: ['deer', 'deer', 'boar', 'mouse'],
  marsh: ['boar', 'mouse', 'mouse'], mountain: ['deer', 'mouse'], sea: ['chicken', 'mouse'],
}

// The squared distance from every cell of a piece to the nearest cell `on`
// marks: Felzenszwalb and Huttenlocher's exact transform, along each row and
// then down each column of the row pass's result.
function squaredDistances(on) {
  const N = PIECE, FAR = 1e9
  const d2 = new Float64Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d2[y * N + x] = on(x, y) ? 0 : FAR
  const f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1)
  const line = (start, stride) => {
    for (let q = 0; q < N; q++) f[q] = d2[start + q * stride]
    // the lower envelope of the parabolas rooted at each cell
    let k = 0
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity
    for (let q = 1; q < N; q++) {
      let s
      for (;;) {
        const p = v[k]
        s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p))
        if (s > z[k]) break
        k--
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity
    }
    k = 0
    for (let q = 0; q < N; q++) {
      while (z[k + 1] < q) k++
      d2[start + q * stride] = (q - v[k]) * (q - v[k]) + f[v[k]]
    }
  }
  for (let y = 0; y < N; y++) line(y * N, 1)
  for (let x = 0; x < N; x++) line(x, N)
  return d2
}

// The one main thing of a piece: fixed for the home trio and for villages,
// a farm of its country on farmland, otherwise dealt from the roadside's
// table or the wild one.
export function mainKind(seed, wx, wy, deal = 0) {
  const cls = pieceClass(seed, wx, wy)
  const fixed = fixedMain(wx, wy)
  if (fixed) return fixed
  if (cls === 'village') return 'village'
  if (cls === 'farmland') {
    let r = hash(seed, wx, wy, 400 + deal) * 100
    const farms = FARMS[pieceBiome(seed, wx, wy)]
    for (const [kind, weight] of farms) { if (r < weight) return kind; r -= weight }
    return farms[0][0]
  }
  if (cls === 'roadside') {
    const sides = roadSides(seed, wx, wy)
    const crossroads = SIDES.filter(side => sides[side]).length >= 3
    const table = ROADSIDE.map(([kind, weight]) => [kind, kind === 'inn' && crossroads ? INN_AT_CROSSROADS : weight])
    return dealOffTheBoard(table, hash(seed, wx, wy, 400 + deal) * table.reduce((sum, [, weight]) => sum + weight, 0), wx, wy)
  }
  // An open-world boss is common far out, rare in the first country and
  // never beside home; what it gives up goes to the camps.
  const boss = tierAt(wx, wy) >= 2 ? 15 : inGentleRing(wx, wy) ? 0 : 8
  const table = [['cave', 30], ['camp', 45 - boss], ['boss', boss], ['ruin', 12], ['landmark', 13]]
  return dealOffTheBoard(table, hash(seed, wx, wy, 400 + deal) * 100, wx, wy)
}
// The kind a draw `r` (out of the table's total) deals on the roadside or in
// wild land, where a camp never borders a camp, nor a cave a cave, whatever
// either is dealt: a piece with even wx + wy deals no cave, the others no
// camp. A draw that falls in the share of the kind a piece may not hold deals
// a ruin in the first half of that share and a landmark in the second, so
// every other draw deals what it always did.
function dealOffTheBoard(table, r, wx, wy) {
  const banned = ((wx + wy) & 1) === 0 ? 'cave' : 'camp'
  for (const [kind, weight] of table) {
    if (r < weight) return kind !== banned ? kind : r < weight / 2 ? 'ruin' : 'landmark'
    r -= weight
  }
  return 'landmark'
}

export function placeFeatures(t, piece) {
  const { seed, wx, wy, deal } = t
  const rng = mulberry32(hashInt(seed, wx, wy, 500 + deal))
  // Every champion roll and the wanderer's spot come from this generator and
  // no other, so adding champions moves no other roll on the piece.
  const champRng = mulberry32(hashInt(seed, wx, wy, 900 + deal))
  const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1))
  const pick = a => a[Math.floor(rng() * a.length)]
  const key = pieceKey(wx, wy)
  const tier = piece.tier

  const taken = new Set()
  // (and no dune lies on what is held, nor right beside it: terrain.js keepOpen)
  const hold = (x, y) => { taken.add(`${x},${y}`); t.keepOpen(x, y, 1) }
  const spawn = s => { piece.spawns.push(s); hold(s.x, s.y); return s }
  let npcIx = 0
  const npc = (species, x, y, extra = {}) => spawn({ kind: 'npc', species, id: `npc:wilds:${key}:${npcIx++}`, x, y, ...extra })
  // A free, untaken cell between rMin and rMax tiles of (cx, cy) that `ok`
  // (if given) allows, or null.
  const freeSpot = (cx, cy, rMin, rMax, ok = null) => {
    const fits = (x, y) => t.free(x, y) && !taken.has(`${x},${y}`) && (!ok || ok(x, y))
    for (let tries = 0; tries < 80; tries++) {
      const a = rng() * Math.PI * 2, r = rMin + rng() * (rMax - rMin)
      const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r)
      if (fits(x, y)) return { x, y }
    }
    for (let r = rMin; r <= rMax + 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
      if (fits(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy }
    }
    return null
  }
  const offPaths = (x, y) => !t.onPath(x, y)
  const place = (maker, cx, cy, rMin, rMax, ok = null) => {
    const at = freeSpot(cx, cy, rMin, rMax, ok)
    if (!at) return null
    return maker.npc ? npc(maker.npc, at.x, at.y) : spawn({ ...maker, x: at.x, y: at.y })
  }
  // `extra`: what the house looks like outside ({ look: { w, storeys, wall } })
  // and what it is (kind: 'sunroom'), for the interior built behind it
  const door = (x, y, doorTier, story = null, extra = {}) => {
    const rec = { x, y, label: `house:wilds:${wx * PIECE + x},${wy * PIECE + y}`, tier: doorTier, story, toughness: tier, ...extra }
    piece.doors.push(rec)
    hold(x, y)
    return rec
  }
  // (`laid`, if given, collects the cells laid)
  const ring = (cx, cy, r, n, skinOf, laid = null) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2
      const x = cx + Math.round(Math.cos(a) * r), y = cy + Math.round(Math.sin(a) * r)
      t.setProp(x, y, skinOf(i))
      hold(x, y)
      laid?.push({ x, y })
    }
  }
  const pond = (cx, cy, r, laid = null) => {
    for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
      const wob = (hash(seed, wx * PIECE + cx + dx, wy * PIECE + cy + dy, 510 + deal) - 0.5) * 1.2
      if (Math.hypot(dx, dy) + wob <= r) { t.setWater(cx + dx, cy + dy); hold(cx + dx, cy + dy); laid?.push({ x: cx + dx, y: cy + dy }) }
    }
  }
  // a desert landmark to be dressed last of all (dressDesertLandmark)
  let landmark = null

  // ---- the roads ----------------------------------------------------------------
  // Which sides carry a road is the edges' and never the deal's.
  const sides = roadSides(seed, wx, wy)
  const roadGates = SIDES.filter(side => sides[side])
  const roadPiece = roadGates.length > 0
  // How near each cell is to a road laid inside the piece: its squared
  // distance to the nearest road cell. Asked only once every road is laid.
  let roadD2 = null
  const roadNear = () => roadD2 ??= squaredDistances((x, y) => t.onRoad(x, y))
  // Where a road piece's roads meet: towards the mean of its road gates'
  // inner points, a few tiles off it by the deal; on the nearest dry land
  // within JUNCTION_SHIFT if that falls in water or rock, so that the trails
  // meet the road on the ground and not on a raft of planks.
  const roadJunction = () => {
    const inner = roadGates.map(side => t.gateInner(side))
    const mean = a => Math.round(inner.reduce((sum, g) => sum + g[a], 0) / inner.length)
    const box = v => Math.max(JUNCTION_LO, Math.min(JUNCTION_HI, v))
    const j = { x: box(mean('x') + ri(-4, 4)), y: box(mean('y') + ri(-4, 4)) }
    if (t.rawKind(j.x, j.y) === 'land') return j
    let best = null
    for (let dy = -JUNCTION_SHIFT; dy <= JUNCTION_SHIFT; dy++) for (let dx = -JUNCTION_SHIFT; dx <= JUNCTION_SHIFT; dx++) {
      const x = j.x + dx, y = j.y + dy, d = dx * dx + dy * dy
      if (d > JUNCTION_SHIFT * JUNCTION_SHIFT || box(x) !== x || box(y) !== y || t.rawKind(x, y) !== 'land') continue
      if (!best || d < best.d) best = { x, y, d }
    }
    return best ? { x: best.x, y: best.y } : j
  }
  // The cell within `reach` of (x, y) nearest the junction j, off the roads.
  const hubOf = (x, y, reach, j) => {
    let best = null
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > reach * reach || t.onRoad(x + dx, y + dy)) continue
      const d = Math.hypot(x + dx - j.x, y + dy - j.y)
      if (!best || d < best.d) best = { x: x + dx, y: y + dy, d }
    }
    return best ? { x: best.x, y: best.y } : { x, y }
  }
  // Where the main thing stands beside its roads: as near the junction as they
  // leave room for its pad and what is built round it, never nearer than
  // `back` (what is set back on its trail stands pad + 4 off). Where the roads
  // leave no such room it gives up a tile of that room at a time, down to
  // `least`; null if even that is not to be had (with least 0 it never fails).
  // With `by`, the spot's hub, the cell of its ground (its pad, which stops at
  // the road) nearest the junction, is within `by` of the junction: a wayside
  // place stands by the roads where they meet, anywhere its pad stays inside
  // the frame (a junction may lie 14 tiles from an edge).
  const besideTheRoads = (j, pad, { least = 0, back = pad + 4, by = null } = {}) => {
    const near = roadNear()
    const lo = by === null ? 18 : FRAME + pad, hi = PIECE - 1 - lo
    // (the cells off the road within `by` of the junction, nearest first: a spot's hub is the first in its reach)
    const close = []
    if (by !== null) for (let dy = -by; dy <= by; dy++) for (let dx = -by; dx <= by; dx++)
      if (dx * dx + dy * dy <= by * by && !t.onRoad(j.x + dx, j.y + dy)) close.push({ x: j.x + dx, y: j.y + dy, d: Math.hypot(dx, dy) })
    close.sort((p, q) => p.d - q.d)
    for (let room = pad + BUILT_PAST_PAD; room >= least; room--) {
      const spots = []
      for (let y = lo; y <= hi; y++) for (let x = lo; x <= hi; x++) {
        const d = Math.hypot(x - j.x, y - j.y)
        if (d < back || near[y * PIECE + x] <= room * room || (by !== null && d - pad > by)) continue
        let hub = null
        if (by !== null) {
          const c = close.find(c => (c.x - x) ** 2 + (c.y - y) ** 2 <= pad * pad)
          if (!c) continue
          hub = { x: c.x, y: c.y }
        }
        spots.push({ x, y, d, hub })
      }
      if (!spots.length) continue
      const best = Math.min(...spots.map(s => s.d))
      return pick(spots.filter(s => s.d < best + 2))
    }
    return least > 0 ? null : { x: j.x, y: j.y }
  }
  // A farm stands where the roads leave all its pad clear, the dealt farm
  // first, then the others of its country, then a field and a hut.
  const farmBesideTheRoads = (j, dealt) => {
    const list = FARMS[piece.biome].map(([k]) => k), at = Math.max(0, list.indexOf(dealt))
    for (const kind of [...list.slice(at), ...list.slice(0, at), 'field']) {
      const spot = besideTheRoads(j, PAD[kind], { least: PAD[kind] })
      if (spot) return { kind, spot }
    }
    return { kind: 'field', spot: besideTheRoads(j, PAD.field) }
  }
  // The middle of the road's square at a junction j (t.road lays a road's
  // square from its point).
  const middleOf = j => ({ x: j.x + roadLane0(0) + (ROAD_WIDTH >> 1), y: j.y + roadLane0(0) + (ROAD_WIDTH >> 1) })
  // A wayside place stands by the junction, measured from the middle of the
  // road's square there (mid), giving up room to the roads down to half its
  // pad; where even that does not bring it within BY_THE_JUNCTION, it stands
  // as near as there is room.
  const waysideBesideTheRoads = (mid, pad) => {
    const spot = besideTheRoads(mid, pad, { back: 0, by: BY_THE_JUNCTION, least: Math.ceil(pad / 2) })
    if (spot) return spot
    const near = besideTheRoads(mid, pad, { back: 0 })
    return { ...near, hub: hubOf(near.x, near.y, pad, mid) }
  }
  // A village is entered by its roads (sites.js village cobbles what of them
  // lies in the village; the village's layout assumes ROAD_WIDTH 3). Each
  // comes from its gate straight at the middle of the square as far as a ring
  // RING tiles out, outside the village: that leg's wander only takes it
  // further from the village. It follows the ring to the nearest of the four
  // axes the ring has room on, the shorter way round that stays inside the
  // piece, and goes in along that axis as a straight street to the square,
  // where no house of the village stands. A gate that is itself inside the
  // ring (a village near that edge) is joined along the border to its own
  // axis. Points here are the road's middle line; t.road lays its square from
  // the cell one up and one left of a point. Steps of one tile do not wander.
  const midIn = v => Math.max(FRAME + 1, Math.min(PIECE - FRAME - 2, v))
  const fitsIn = p => p.x === midIn(p.x) && p.y === midIn(p.y)
  const straight = (a, b) => {
    const cells = wayCells(a.x, a.y, b.x, b.y)
    for (let i = 1; i < cells.length; i++) t.road(cells[i - 1].x - 1, cells[i - 1].y - 1, cells[i].x - 1, cells[i].y - 1)
  }
  const street = (side, g, cx, cy) => {
    const gm = { x: midIn(g.x + 1), y: midIn(g.y + 1) }
    const on = (axis, d) => ({ x: cx + axis[0] * d, y: cy + axis[1] * d })
    const ring = a => ({ x: Math.round(cx + RING * Math.cos(a)), y: Math.round(cy + RING * Math.sin(a)) })
    const byFold = p => { const a = Math.atan2(p.y - cy, p.x - cx); return piece.villageTale === 'fold' && a > FOLD_ARC[0] && a < FOLD_ARC[1] }
    const fits = p => fitsIn(p) && !byFold(p)
    const rg = Math.hypot(gm.x - cx, gm.y - cy)
    if (rg >= RING - 0.5) {
      const start = rg >= RING + 2 ? ring(Math.atan2(gm.y - cy, gm.x - cx)) : gm
      const from = Math.atan2(start.y - cy, start.x - cx)
      // each axis there is room for, either way round, the shortest first
      const arcs = []
      for (const axis of Object.values(STEP)) {
        if (!fits(on(axis, RING))) continue
        for (const dir of [1, -1]) arcs.push({ axis, dir, span: ((((Math.atan2(axis[1], axis[0]) - from) * dir) % TAU) + TAU) % TAU })
      }
      arcs.sort((p, q) => p.span - q.span)
      for (const { axis, dir, span } of arcs) {
        const n = Math.ceil(span * RING / 3)
        const way = [start, ...Array.from({ length: n }, (_, i) => ring(from + dir * span * (i + 1) / n)), on(axis, RING)]
        if (!way.every(fits)) continue
        if (start !== gm) t.road(g.x, g.y, start.x - 1, start.y - 1)
        for (let i = 1; i < way.length; i++) straight(way[i - 1], way[i])
        straight(on(axis, RING), on(axis, STREET_TO))
        return
      }
    }
    // along the border to the gate's own axis; or, where that would cross the
    // sheep fold, across to the axis on the gate's side of the square
    const own = STEP[side], across = own[0] ? [0, gm.y > cy ? 1 : -1] : [gm.x > cx ? 1 : -1, 0]
    const ls = [[own, own[0] ? { x: gm.x, y: cy } : { x: cx, y: gm.y }], [across, own[0] ? { x: cx, y: gm.y } : { x: gm.x, y: cy }]]
    const penned = p => piece.villageTale === 'fold' && p.x + 1 >= cx + 6 && p.x - 1 <= cx + 12 && p.y + 1 >= cy + 7 && p.y - 1 <= cy + 12
    const clear = ([axis, corner]) => {
      const end = on(axis, STREET_TO)
      return ![...wayCells(gm.x, gm.y, corner.x, corner.y), ...wayCells(corner.x, corner.y, end.x, end.y)].some(penned)
    }
    const [axis, corner] = ls.find(clear) ?? ls[0]
    straight(gm, corner)
    straight(corner, on(axis, STREET_TO))
  }

  // ---- land and water (the bridges round) --------------------------------------
  // Water nobody has bridged, and whether a cell has none within r cells of it.
  const openWater = (x, y) => t.kind(x, y) === 'water' && !(t.propAt(x, y) ?? '').startsWith('ow_pier')
  const dryRound = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (openWater(x + dx, y + dy)) return false
    return true
  }
  // The mainland as the land lies now (t.reach, one byte a cell), or null
  // where a way two wide can stand nowhere.
  const mainland = () => {
    const cellsOf = r => { let n = 0; for (let i = 0; i < r.length; i++) n += r[i]; return n }
    const meet = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] && b[i]) return true; return false }
    const sets = SIDES.filter(side => t.gateOpen(side)).map(side => { const g = t.gateInner(side); return t.reach(g.x, g.y, 2) })
    let best = null
    for (const r of sets) {
      const held = sets.filter(o => meet(r, o)).length, cells = cellsOf(r)
      if (!best || held > best.held || (held === best.held && cells > best.cells)) best = { r, held, cells }
    }
    if (best?.cells) return best.r
    best = null
    for (let y = 10; y < PIECE; y += 10) for (let x = 10; x < PIECE; x += 10) {
      if (best?.r[y * PIECE + x]) continue
      const r = t.reach(x, y, 2), cells = cellsOf(r)
      if (!best || cells > best.cells) best = { r, cells }
    }
    return best?.cells ? best.r : null
  }

  // ---- the main thing -------------------------------------------------------
  // A tale's place takes the main thing over: its parts are laid out first so
  // roads, small things and packs keep clear of them.
  // (a tale whose place is not built yet is dealt as ordinary land)
  const geo = piece.tale && TALE_PAD[piece.tale] !== undefined ? layoutTale(piece.tale, rng, side => t.gateOpen(side) ? t.gateInner(side) : null) : null
  const dealt = geo ? `tale_${piece.tale}` : mainKind(seed, wx, wy, deal)
  const home = wx === 0 && wy === 0
  // the roads of a road piece that is neither a village nor a tale's place come first
  const besideRoads = roadPiece && !geo && dealt !== 'village'
  let junction = null, mid = null
  if (besideRoads) {
    junction = roadJunction()
    mid = middleOf(junction)
    for (const side of roadGates) { const g = t.gateInner(side); t.road(g.x, g.y, junction.x, junction.y) }
  }
  // farmland: the farm of its country that finds room beside the roads (a
  // place recorded on it by an older save keeps it, as above)
  const farmland = FARM_KINDS.has(dealt)
  const farm = farmland && besideRoads ? farmBesideTheRoads(junction, dealt) : null
  const kind = farm ? farm.kind : dealt
  // (only the roadside deals one, and a roadside piece always has its roads)
  const wayside = WAYSIDE.has(kind) && besideRoads
  const pad = geo ? TALE_PAD[piece.tale] : PAD[kind]
  const spot = farm ? farm.spot : wayside ? waysideBesideTheRoads(mid, pad) : besideRoads ? besideTheRoads(junction, pad) : null
  let mx = geo ? geo.cx : home ? 40 : spot ? spot.x : ri(18, PIECE - 19), my = geo ? geo.cy : home ? 40 : spot ? spot.y : ri(18, PIECE - 19)
  // A main thing free to stand anywhere stands on the mainland (the bridges
  // round, spec rule 8): the land a path from the most open gates comes to,
  // by land and footbridges (of two that many come to, the larger; with no
  // gate open, the largest land there is). It is drawn as it always was, and
  // only one that falls off the mainland (on an islet, in a lake) is moved, to
  // the nearest cell of it three cells from any water: no draw is spent, and a
  // piece without water is laid as before.
  if (!geo && !home && !spot && kind !== 'village') {
    const land = mainland()
    if (land && !land[my * PIECE + mx]) {
      let best = null
      for (let y = 18; y <= PIECE - 19; y++) for (let x = 18; x <= PIECE - 19; x++) {
        const d = (x - mx) ** 2 + (y - my) ** 2
        if (land[y * PIECE + x] && (!best || d < best.d) && dryRound(x, y, 2)) best = { x, y, d }
      }
      if (best) { mx = best.x; my = best.y }
    }
  }
  // where the trail from the junction ends: a wayside place's edge nearest the junction, else its middle
  const hub = geo ? geo.hub : wayside ? spot.hub : { x: mx, y: my }
  // a village's and a tale's place's roads meet at its hub: a tale's place's
  // roads are laid to it, a village's streets aim at it, the middle of its square
  if (roadPiece && !junction) {
    junction = { x: hub.x, y: hub.y }
    mid = geo ? middleOf(junction) : { x: hub.x, y: hub.y }
  }
  piece.road = roadPiece ? { sides, junction, mid } : null
  const keepOut = geo ? geo.keep : []
  const kept = (x, y, margin) => keepOut.some(k => Math.hypot(x - k.x, y - k.y) < k.r + margin) ||
    (geo?.ways ?? []).some(c => Math.abs(c.x - x) <= margin + 1 && Math.abs(c.y - y) <= margin + 1)
  piece.main = { kind, x: mx, y: my, hub: { x: hub.x, y: hub.y } }
  // a wayside place's ground may reach the road (it gives up room to stand by
  // the junction), and leaves the road as it is
  if (wayside) {
    for (let dy = -pad; dy <= pad; dy++) for (let dx = -pad; dx <= pad; dx++)
      if (dx * dx + dy * dy <= pad * pad && !t.onRoad(mx + dx, my + dy)) t.open(mx + dx, my + dy)
    hold(hub.x, hub.y)
  } else t.open(mx, my, pad)
  // no dune lies on the main thing's pad (a village's is PAD.village), nor on
  // or beside a tale's ways to its parts, as none lies by a path
  t.keepOpen(mx, my, pad)
  for (const c of geo?.ways ?? []) t.keepOpen(c.x, c.y, Math.SQRT2)
  // a tale's place is more than its pad: what it builds in its circles may stand on a path
  for (const k of keepOut) for (let dy = -k.r; dy <= k.r; dy++) for (let dx = -k.r; dx <= k.r; dx++)
    if (dx * dx + dy * dy <= k.r * k.r) t.claim(k.x + dx, k.y + dy)
  // The ways in. With no road edge, a path two wide from each gate to the hub.
  // Beside the roads, a trail from the junction to the hub and one from each
  // gate without a road to the junction. A tale's place: a road from each road
  // gate to its hub, a path from the others. A village: a street from each
  // road gate, then a trail from the others (laid after the streets, a trail
  // that meets one corner to corner adds trail and not street).
  //
  // A gate the water shuts has no way at all (the bridges round, spec rule 5).
  // An open gate whose path finds no way, by land or by a footbridge where
  // the water is narrow (t.path says so and lays nothing), is tried once more
  // when the others are laid, whose bridges it may walk; and failing that it
  // gets a shore trail (rule 5a): over its own land to the cell nearest where
  // it was going that lies two cells back from any water, and there it ends,
  // on dry ground. piece.pockets lists these; where a gate's land has no such
  // cell the corridor is all there is, and the pocket ends at the gate.
  piece.pockets = []
  const unjoined = []
  const fromGate = (side, to, width) => {
    if (!t.gateOpen(side)) return
    const g = t.gateInner(side)
    if (!t.path(g.x, g.y, to.x, to.y, width)) unjoined.push({ side, to, width })
  }
  // A place beside the roads is never cut off from them: where its trail
  // finds no way (at sea, a place on its pad off a road bridge: a footbridge
  // does not join a road's on the water), the ground between is made, as a
  // tale's ways make theirs, and the trail laid on it.
  if (besideRoads && !t.path(junction.x, junction.y, hub.x, hub.y, 1)) {
    for (const c of wayCells(hub.x, hub.y, junction.x, junction.y)) if (!t.onRoad(c.x, c.y)) t.clear(c.x, c.y)
    t.path(junction.x, junction.y, hub.x, hub.y, 1)
  }
  for (const side of SIDES) {
    const g = t.gateInner(side)
    if (!roadPiece) fromGate(side, hub, 2)
    else if (besideRoads) { if (!sides[side]) fromGate(side, junction, 1) }
    else if (geo) { if (sides[side]) t.road(g.x, g.y, hub.x, hub.y); else fromGate(side, hub, 2) }
    else if (sides[side]) street(side, g, mx, my)
  }
  if (roadPiece && !besideRoads && !geo) for (const side of SIDES) if (!sides[side]) fromGate(side, hub, 1)
  for (const { side, to, width } of unjoined) {
    const g = t.gateInner(side)
    if (t.path(g.x, g.y, to.x, to.y, width)) continue
    const own = t.reach(g.x, g.y, width, false)
    let end = null
    for (let y = FRAME; y < PIECE - FRAME; y++) for (let x = FRAME; x < PIECE - FRAME; x++) {
      const d = (x - to.x) ** 2 + (y - to.y) ** 2
      if (own[y * PIECE + x] && (!end || d < end.d) && dryRound(x, y, 2)) end = { x, y, d }
    }
    if (end && !t.path(g.x, g.y, end.x, end.y, width)) end = null
    piece.pockets.push({ side, end: end ? { x: end.x, y: end.y } : { x: piece.gates[side].x, y: piece.gates[side].y } })
  }
  // where the small things' trails lead
  const meet = junction ?? hub

  // ---- small things: spots first, then trails -------------------------------
  const here = t.biome(mx, my)
  // a village and farmland draw spider packs only, farmland the gentle ring's.
  // On desert country (judged at the spot) the packs are the desert's
  // (desert-cast.js), a village's and farmland's its small scorpions.
  // `allow` (if given) refuses a pack; another is then picked among the
  // common ones it allows (none: an empty pack).
  const desertAt = (x, y) => desertCast() && t.biome(x, y) === 'desert'
  const packRow = inGentleRing(wx, wy) || farmland ? 0 : tier
  const gentleOnly = kind === 'village' || farmland
  const rosterOf = (table, rare, gentle) => {
    const all = table[packRow].filter(p => !gentleOnly || gentle(p))
    return { all, common: all.filter(p => !rare.has(p)), rare }
  }
  const rosters = [rosterOf(PACKS, RARE, p => p.every(f => f.kind === 'monster')), rosterOf(DESERT_PACKS, DESERT_RARE, isGentle)]
  // On a tribe's country (tribes-cast.js: the mountains, the marsh, the sea;
  // judged at the spot, and never in the ring round home) its packs join the
  // land's own row, its camps the land's camps, and a boss's place may be its
  // seat. A village's and farmland's gentle packs hold none of a tribe. Where
  // no tribe lives not one draw differs.
  const tribeOn = (x, y) => inGentleRing(wx, wy) ? null : tribeAt(t.biome(x, y))
  const tribal = {}
  const rosterAt = (x, y) => {
    if (desertAt(x, y)) return rosters[1]
    const tribe = tribeOn(x, y)
    if (!tribe || gentleOnly || !TRIBE_PACKS[tribe][packRow].length) return rosters[0]
    if (!tribal[tribe]) {
      const all = [...rosters[0].all, ...TRIBE_PACKS[tribe][packRow]]
      tribal[tribe] = { all, common: all.filter(p => !RARE.has(p)), rare: RARE, own: new Set(TRIBE_PACKS[tribe][packRow]), land: rosters[0].common }
    }
    return tribal[tribe]
  }
  // One of a tribe is dealt with its home: the middle of its camp or seat, or
  // where its pack was posted (piece tiles; session.js moves it with the spawn).
  const housed = (foe, x, y) => TRIBE_KINDS.has(foe.kind) ? { ...foe, home: { x, y } } : foe
  const pickPack = (x, y, allow = null) => {
    const r = rosterAt(x, y)
    let p = pick(r.all)
    if (r.rare.has(p) && !(rng() < RARE_ODDS)) p = pick(r.common)
    // a tribe's pack is kept PACK_ODDS of the times it is picked, else one of the land's own is
    if (r.own?.has(p) && !(rng() < PACK_ODDS)) p = pick(r.land)
    if (allow && !allow(p)) { const rest = r.common.filter(allow); p = rest.length ? pick(rest) : [] }
    return p
  }
  const unbound = p => !isBound(p)
  // The camp of a spot: one of the land's for the toughness, or on a tribe's
  // country one of the tribe's, each listed `copies` times beside them (a
  // tribe's camp is never outgrown). `haven`: whether a friendly camp may be
  // dealt (a watchtower is held by somebody who fights).
  const campFor = (x, y, haven = true) => {
    const lands = (desertAt(x, y) ? DESERT_CAMPS : CAMPS).filter(c => c.from <= tier && c.from >= tier - 2)
    const tribe = tribeOn(x, y)
    if (!tribe) return pick(lands)
    const own = TRIBE_CAMPS[tribe].filter(c => c.from <= tier && (haven || !c.friendly))
    return pick([...lands, ...own.flatMap(c => Array(c.copies ?? COPIES).fill(c))])
  }
  const smallKinds = ['chest', 'chest', 'rocks', 'hut']
  if (ANIMALS[piece.biome]) smallKinds.push('animals', 'animals')
  if (['forest', 'autumn', 'marsh'].includes(piece.biome)) smallKinds.push('mushrooms')
  // guarded things: a nest round a chest, old stones with something in them (not by the houses)
  if (kind !== 'village' && !farmland) smallKinds.push('nest', 'nest', 'stones')
  const padOf = k => k === 'hut' ? 5 : k === 'stones' ? 3 : 2
  const mainPad = pad
  // A village's small things are dealt as if its ways in were still the
  // paths it had before roads (two wide, from each gate to the hub): the
  // draws they take come before the village's houses, which so stay the
  // houses they were, door for door. One that then lies across a road is
  // left out.
  const villageRoads = roadPiece && kind === 'village'
  const onWay = villageRoads
    ? t.tracePaths(SIDES.map(side => { const g = t.gateInner(side); return [g.x, g.y, hub.x, hub.y, 2] }))
    : (x, y) => t.onPath(x, y)
  // Nothing is dealt where nobody can walk (the bridges round, spec rule 9):
  // only where its pad, which makes its own ground, comes to ground a trail
  // can reach from where the trails meet, by land and footbridges. (Where
  // they meet on no ground at all, nothing is refused.)
  const walked = t.reach(meet.x, meet.y, 1)
  const anyWalked = walked.some(v => v === 1)
  const walkedTo = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
      if (dx * dx + dy * dy <= r * r && walked[(y + dy) * PIECE + x + dx]) return true
    return false
  }
  const want = 2 + Math.floor(rng() * 3)
  const lo = FRAME + 5, hi = PIECE - FRAME - 6
  for (let i = 0; i < want; i++) {
    const k = pick(smallKinds)
    const pad = padOf(k)
    for (let tries = 0; tries < 60; tries++) {
      const x = ri(lo, hi), y = ri(lo, hi)
      // (a tale's pad may be a lake, a farm's is fenced: nothing small is dealt into either)
      if (Math.hypot(x - mx, y - my) < pad + 8 || ((geo || farmland) && Math.hypot(x - mx, y - my) < mainPad + pad + 1) || kept(x, y, 6)) continue
      if (piece.small.some(s => Math.hypot(x - s.x, y - s.y) < 10)) continue
      let crossed = false
      for (let dy = -pad - 1; dy <= pad + 1 && !crossed; dy++) for (let dx = -pad - 1; dx <= pad + 1; dx++) if (onWay(x + dx, y + dy)) { crossed = true; break }
      if (crossed || (anyWalked && !villageRoads && !walkedTo(x, y, pad))) continue
      piece.small.push({ kind: k, x, y })
      break
    }
  }
  // (nor is one of a village's dealt again where nobody can walk to it: it is left out too)
  if (villageRoads) piece.small = piece.small.filter(s => {
    const r = padOf(s.kind) + 1
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (t.onPath(s.x + dx, s.y + dy)) return false
    return !anyWalked || walkedTo(s.x, s.y, padOf(s.kind))
  })
  for (const s of piece.small) t.open(s.x, s.y, padOf(s.kind))
  // (one whose trail still finds no way, a third bridge off, is left out: its pad is a clearing)
  piece.small = piece.small.filter(s => t.path(s.x, s.y, meet.x, meet.y, 1))

  // ---- stamp the main thing ---------------------------------------------------
  const sandy = here === 'desert' || here === 'sea'
  // in desert country, with the desert's dress on, the main thing wears it
  // (sites.js: a camp's, a ruin's or a watchtower's pad of sand, tan tents,
  // a cave in sandstone; below, the landmark)
  const desert = desertDress() && here === 'desert'
  const sites = makeSites({
    t, rng, pick, ri, hold, spawn, place, freeSpot, door, npc,
    hash: (x, y, salt) => hash(seed, wx * PIECE + x, wy * PIECE + y, salt + deal),
    taken: (x, y) => taken.has(`${x},${y}`), rocks: rocksFor(here), sandy, desert, pad,
  })
  // A camp's foes round (cx, cy): three to five of its roster (five far out), its leaders nearest.
  // A tribe's camp holds its roster whole, each once, at home by (cx, cy).
  const garrison = (camp, cx, cy) => {
    const lead = camp.lead ?? 0
    if (camp.tribe) {
      camp.foes.forEach((foe, i) => place(housed(foe, cx, cy), cx, cy, i < lead ? 1 : 2, i < lead ? 4 : 5))
      return
    }
    const n = tier >= 4 ? 5 : ri(3, 5)
    // From toughness 2 a camp may hold a champion (CHAMPION.campOdds): the
    // first of its `champ` foe that is placed wears the mark, homed on the camp.
    const crowned = camp.champ != null && tier >= 2 && !camp.friendly && champRng() < (CHAMPION.campOdds[Math.min(tier, 4)] ?? 0)
    let marked = false
    const post = (index, rMin, rMax) => {
      const s = place(camp.foes[index], cx, cy, rMin, rMax)
      if (crowned && !marked && index === camp.champ && s && eligible(s)) { Object.assign(s, { champion: true, home: { x: cx, y: cy } }); marked = true }
    }
    for (let i = 0; i < lead; i++) post(i, 1, 4)
    for (let i = lead; i < n; i++) post(lead + ((i - lead) % (camp.foes.length - lead)), 2, 5)
  }
  // The traveller at a rest names the next town along one of the piece's
  // roads (roads.js townsAlong) and how far it is, and says a word about the
  // road; which road and which words, by a hash. `hears`: the town the
  // player hears of from him.
  const traveller = () => {
    const say = (lines, salt) => lines[Math.floor(hash(seed, wx, wy, salt + deal) * lines.length)]
    const road = say(TRAVELLER_ROAD, 660)
    const along = roadGates.map(side => ({ side, next: townsAlong(seed, wx, wy, side)[0] })).filter(a => a.next)
    if (!along.length) return { lines: [TRAVELLER_LOST, road] }
    const { side, next } = along[Math.floor(hash(seed, wx, wy, 640 + deal) * along.length)]
    return { lines: [say(TRAVELLER_TOWN, 650)(next.town.name, leagues(next.leagues), SIDE_NAMES[side]), road], hears: [next.town.key] }
  }
  // What the inn's guests have heard of the road: the next town along up to
  // two of its roads (from a road picked by a hash, two roads to one town
  // counted once), a line naming it and how far, and its key. The inn's house
  // (interior/versions.js innSpec) gives one or two of them to guests, who
  // carry `hears`.
  const innNews = () => {
    const along = roadGates.map(side => ({ side, next: townsAlong(seed, wx, wy, side)[0] })).filter(a => a.next)
    const from = Math.floor(hash(seed, wx, wy, 670 + deal) * along.length)
    const news = []
    for (const { side, next } of [...along.slice(from), ...along.slice(0, from)]) {
      if (news.length === 2 || news.some(n => n.hears[0] === next.town.key)) continue
      const line = GUEST_TOWN[Math.floor(hash(seed, wx, wy, 700 + news.length + deal) * GUEST_TOWN.length)]
      news.push({ line: line(next.town.name, leagues(next.leagues), SIDE_NAMES[side]), hears: [next.town.key] })
    }
    return news
  }
  // A trader of a friendly tribe on his mat, at home by `home`, and three
  // wares in a row before him (tribes-cast.js pickWares: three draws).
  const stall = (tribe, vendor, mat, home) => {
    spawn({ ...vendor, x: mat.x, y: mat.y, home: { x: home.x, y: home.y } })
    pickWares(rng).forEach((ware, i) => spawn(wareSpawn(tribe, ware, mat.x - 1 + i, mat.y + 1)))
  }
  let spawnPoint = null
  // where the packs keep their distance from: the main thing's middle, or the inn's where it was laid
  let heart = { x: mx, y: my }
  // a friendly tribe's camp or seat: no pack is dealt near it, as none is near a village
  let haven = false
  if (geo) {
    piece.points = sites.tales[piece.tale](geo)
    spawnPoint = hub
    hold(hub.x, hub.y)
  } else if (kind === 'village') {
    const v = villageAt(seed, wx, wy) ?? { name: 'Koivula' }
    spawnPoint = { x: mx + 1, y: my + 1 }
    hold(spawnPoint.x, spawnPoint.y)
    // the glassmaker's house: always in the home village, in about one other in four
    // (a hash, not the piece's rng, so nothing else of the piece moves); a
    // village whose middle is desert is built from the desert kit, all of it
    const desert = desertDress() && isDesert(seed, wx * PIECE + mx, wy * PIECE + my)
    sites.village(mx, my, piece.villageTale, key === '0,0' || hash(seed, wx, wy, 777) < SUNROOM_ODDS, desert)
    // what the village's own tale leaves standing in it
    if (piece.villageTale) piece.villagePoints = sites.villageTrouble(piece.villageTale, mx, my)
    // its sign: the towns its roads go to (roads.js roadsFrom, one road a
    // town, two may leave by one side), then the country on the sides no road
    // leaves by; `hears`: the towns the player hears of from it
    const roads = roadsFrom(seed, key)
    const toward = side => BIOME_NAMES[pieceBiome(seed, wx + STEP[side][0] * 3, wy + STEP[side][1] * 3)]
    piece.signs.push({
      x: mx - 2, y: my + 1, title: v.name,
      lines: [...roads.map(r => roadLine(SIDE_WORDS[r.side], r.town, r.leagues)),
        ...SIDES.filter(side => !roads.some(r => r.side === side)).map(side => `${SIDE_WORDS[side]}: ${toward(side)}.`)],
      hears: roads.map(r => r.town.key),
    })
    piece.village = { name: v.name, x: mx, y: my }
    if (home) spawn({ kind: 'weapon', weaponType: 'hatchet', x: mx + 2, y: my + 1 })
    for (const species of VILLAGERS) place({ npc: species }, mx, my, 2, 6)
  } else if (kind === 'ring') {
    ring(mx, my, 4, 8, () => 'ow_mushroom')
    spawn({ kind: 'talent_trigger', x: mx, y: my, garb: 'robe', rite: 'mushroom_circle' })
    for (let i = 0; i < 3; i++) place({ kind: 'wild_mushroom' }, mx, my, 1, 3)
    sites.flowers(mx, my, 5, 7, 7)
    spawnPoint = { x: mx, y: my + 2 }
  } else if (kind === 'cave') {
    sites.cave(mx, my)
    const caveDepth = caveDepthFor(seed, wx, wy)
    piece.caves.push({ x: mx, y: my, caveDepth, label: `cave:${key}` }, { x: mx + 1, y: my, caveDepth, label: `cave:${key}` })
    hold(mx, my); hold(mx + 1, my)
    spawnPoint = { x: mx, y: my + 2 }
  } else if (kind === 'camp') {
    // a tribe's camp (tribes-cast.js) is named on the piece's main thing; a
    // friendly one has a stall where another camp has its chest
    const camp = campFor(mx, my)
    const made = sites.camp(mx, my, camp.look, { lit: !!camp.lit, stall: !!camp.vendor })
    if (camp.tribe) Object.assign(piece.main, { tribe: camp.tribe, site: camp.name })
    if (camp.vendor) stall(camp.tribe, camp.vendor, made.mat, piece.main)
    garrison(camp, mx, my)
    if (camp.friendly) haven = true
    else place({ kind: 'chest' }, mx, my, 1, 2)
  } else if (kind === 'rest') {
    // the eternal fire, a tent, and a traveller who has come from the next town
    for (const p of sites.rest(mx, my).people) npc(p.species, p.x, p.y, traveller())
    spawnPoint = hub
  } else if (kind === 'shrine') {
    const { at } = sites.shrine(mx, my)
    place({ kind: 'chest' }, at.x, at.y, 2, 3, offPaths)
    spawnPoint = hub
  } else if (kind === 'inn') {
    // the big inn with its stable where the roads leave it room, else the
    // smaller one; either way its house is the inn (interior/versions.js:
    // the innkeeper behind the bar, the guests and what they have heard), and
    // the one outside is the stable hand, by the stable or the yard
    // (it keeps off the small things' ground, which is stamped after it)
    const made = sites.inn(mx, my, (x, y) => piece.small.some(s => Math.hypot(x - s.x, y - s.y) <= padOf(s.kind) + 1))
    heart = made.at
    const inn = { keeper: INN_LINES, news: innNews() }
    for (const d of made.doors) Object.assign(d, { kind: 'inn', inn })
    for (const p of made.people) npc(p.species, p.x, p.y, { lines: made.small ? YARD_LINES : STABLE_LINES })
    spawnPoint = hub
  } else if (kind === 'tower') {
    // held from toughness 2 by whoever would camp at this toughness, empty at 1
    const door = sites.tower(mx, my).doors[0] ?? { x: mx, y: my }
    place({ kind: 'chest' }, door.x, door.y + 3, 0, 2, offPaths)
    if (tier >= 2) garrison(campFor(door.x, door.y + 2, false), door.x, door.y + 2)
    spawnPoint = hub
  } else if (kind === 'boss' && tribeOn(mx, my) && rng() < TRIBE_SEATS[tribeOn(mx, my)].odds) {
    // a tribe's seat (tribes-cast.js TRIBE_SEATS, sites.js hall, sabbath,
    // court): its boss on the seat, the gong of a court, a friendly seat's
    // stall, then the retinue round the heart (outside a court's ring, the
    // singer by her tent); a chest where the tribe is no friend
    const tribe = tribeOn(mx, my), seat = TRIBE_SEATS[tribe]
    const made = sites[seat.site](mx, my)
    const at = made.heart
    Object.assign(piece.main, { tribe, site: seat.site })
    spawn({ ...seat.boss, x: made.seat.x, y: made.seat.y, home: { x: at.x, y: at.y }, ...(made.ring ? { ring: made.ring.r } : {}) })
    if (seat.gong) spawn({ ...seat.gong, x: made.gong.x, y: made.gong.y, home: { x: at.x, y: at.y } })
    if (seat.vendor) stall(tribe, seat.vendor, made.mat, at)
    const outside = (x, y) => !made.ring || Math.hypot(x - at.x, y - at.y) > made.ring.r + 0.5
    const [near, far] = made.ring ? [made.ring.r + 1, made.ring.r + 2] : [2, 4]
    const retinue = [...seat.foes, ...(seat.more ?? []).filter(m => m.from <= tier).map(m => m.foe)]
    retinue.forEach((foe, i) => {
      if (i === 0 && made.song) place(housed(foe, at.x, at.y), made.song.x, made.song.y, 0, 1, outside)
      else place(housed(foe, at.x, at.y), at.x, at.y, near, far, outside)
    })
    if (seat.friendly) haven = true
    else place({ kind: 'chest' }, mx, my, 3, 5)
    if (made.ring) {
      // the court's named points (piece tiles), and the packs keep off its ring
      piece.main.court = { ring: made.ring, gong: made.gong, seat: made.seat, mat: made.mat }
      heart = at
    }
  } else if (kind === 'boss') {
    sites.lair(mx, my)
    const guards = []
    // (three placed in the manticores' old ring, so every later draw is the one it was)
    if (tier >= 4 && rng() < 0.5) for (const kind of ['ogre', 'boarhound', 'boarhound']) guards.push(place({ kind }, mx, my, 1, 3))
    else for (let i = 0; i < (tier >= 4 ? 2 : 1); i++) guards.push(place({ kind: 'ogre' }, mx, my, 1, 2))
    // from toughness 2 the lair's first eligible guard (its ogre, if it found room) is a champion, homed on the lair
    const lord = tier >= 2 ? guards.find(g => g && eligible(g)) : null
    if (lord) Object.assign(lord, { champion: true, home: { x: mx, y: my } })
    place({ kind: 'chest' }, mx, my, 3, 5)
    for (let i = 0; i < 5; i++) { const at = freeSpot(mx, my, 5, 7); if (at && !t.onPath(at.x, at.y)) { t.setProp(at.x, at.y, pick(rocksFor(here))); hold(at.x, at.y) } }
  } else if (kind === 'ruin') {
    sites.ruin(mx, my)
    place({ kind: 'chest' }, mx, my + 3, 0, 2)
    spawnPoint = { x: mx, y: my + 2 }
  } else if (farmland) {
    // a farm round a yard whose middle, where the trail ends, is kept clear
    hold(mx, my)
    const made = sites[kind](mx, my)
    for (const p of made.people) npc(p.species, p.x, p.y, { lines: FARM_LINES[kind] })
    spawnPoint = { x: mx, y: my }
  } else {
    // landmark: what the country offers
    if (here === 'desert') {
      // the green oasis; with the dress on it wears its look last of all
      // (dressDesertLandmark), and a look that is no oasis stands on sand,
      // the paths running on over it up to the landmark
      const look = desert ? desertLook(seed, wx, wy) : null
      const sand = look && look !== 'oasis'
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (dx * dx + dy * dy > 16 || (sand && t.onPath(mx + dx, my + dy))) continue
        t.setGround(mx + dx, my + dy, sand ? t.sandSkin(mx + dx, my + dy) : t.grassSkin(mx + dx, my + dy))
      }
      // (what the pond is dug into, given back where the landmark leaves it)
      const under = new Map()
      if (sand) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) under.set((my + dy) * PIECE + mx + dx, t.groundAt(mx + dx, my + dy))
      const water = [], trees = []
      pond(mx, my, 1, water)
      ring(mx, my, 3, 5, i => i % 2 ? 'ow_tree_small' : 'ow_tree_apple', trees)
      place({ kind: 'chest' }, mx, my, 2, 3)
      if (look) landmark = { look, x: mx, y: my, water, trees, under }
    } else if (here === 'mountain') {
      ring(mx, my, 4, 8, i => ROCKS.mountain[i % ROCKS.mountain.length])
      place({ kind: 'chest' }, mx, my, 0, 1)
    } else if (here === 'sea') {
      t.setProp(mx, my, 'ow_boat'); hold(mx, my)
      place({ kind: 'chest' }, mx, my, 1, 2)
      for (let i = 0; i < 2; i++) place({ npc: 'chicken' }, mx, my, 2, 5)
    } else if (rng() < 0.35) {
      // an old statue someone still tends
      sites.statue(mx, my)
      place({ kind: 'chest' }, mx, my, 1, 2)
    } else {
      pond(mx, my, 3)
      sites.lilies(mx, my, 3, 3)
      sites.flowers(mx, my, 4, 7, 6)
      for (let i = 0; i < 2; i++) { const at = freeSpot(mx, my, 4, 6); if (at) { t.setProp(at.x, at.y, 'ow_bush_berry'); hold(at.x, at.y) } }
      for (let i = 0; i < 3; i++) place({ npc: here === 'marsh' ? 'boar' : 'deer' }, mx, my, 4, 6)
    }
  }
  piece.spawnPoint = spawnPoint ?? freeSpot(mx, my, Math.max(1, pad - 3), pad - 1) ?? { x: mx, y: my }

  // ---- stamp the small things -------------------------------------------------
  for (const s of piece.small) {
    if (s.kind === 'chest') place({ kind: 'chest' }, s.x, s.y, 0, 1)
    else if (s.kind === 'animals') {
      const list = ANIMALS[piece.biome]
      if (kind !== 'village' && !farmland && rng() < 0.2) for (let i = 0; i < 2; i++) place({ npc: desertAt(s.x, s.y) ? 'jackal' : 'wolf' }, s.x, s.y, 0, 2)
      else for (let i = ri(2, 3); i > 0; i--) place({ npc: pick(list) }, s.x, s.y, 0, 2)
    } else if (s.kind === 'mushrooms') {
      t.setProp(s.x, s.y, 'ow_mushroom'); hold(s.x, s.y)
      for (let i = ri(2, 4); i > 0; i--) place({ kind: 'wild_mushroom' }, s.x, s.y, 1, 2)
    } else if (s.kind === 'hut') {
      // (one on the desert's country, with the desert's dress on, is a desert hut: sites.js hut)
      sites.hut(s.x, s.y, desertDress() && t.biome(s.x, s.y) === 'desert')
    } else if (s.kind === 'nest') {
      spawn({ kind: 'chest', x: s.x, y: s.y })
      sites.nest(s.x, s.y)
      for (const foe of pickPack(s.x, s.y, unbound).slice(0, 2)) place(housed(foe, s.x, s.y), s.x, s.y, 1, 2)
    } else if (s.kind === 'stones') {
      spawn({ kind: 'chest', x: s.x, y: s.y })
      sites.stones(s.x, s.y)
      const guards = tier >= 2 ? [bones, bones] : pickPack(s.x, s.y, unbound).slice(0, 2)
      for (const foe of guards) place(housed(foe, s.x, s.y), s.x, s.y, 1, 3)
    } else {
      // a knot of rocks to mine, around the end of the trail
      const set = rocksFor(t.biome(s.x, s.y))
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = s.x + dx, y = s.y + dy
        if ((dx === 0 && dy === 0) || dx * dx + dy * dy > 5 || t.onPath(x, y) || !t.free(x, y) || rng() > 0.6) continue
        t.setProp(x, y, pick(set)); hold(x, y)
      }
    }
  }
  // ---- the coach stop -------------------------------------------------------------
  // A village's stop (wilds/coach.js): the city's horse and cart beside the
  // first of its roads by N, E, S, W, near where that road reaches the ring
  // round the village (its first cell within RING + 1 of the square's middle,
  // walking in along it from its gate). The cart stands beside the road with
  // the horse towards it; the boarding cell is beside the cart and COACH_ROOM
  // from the road, on the cart's far side from it where it can be; the
  // coachman stands by the cart. A way from the road must lead round the cart
  // to a cell beside the stop without crossing the stop (there the player
  // arrives: coach.js stopTile), and to the coachman. All of it off every
  // road, path and cobble, off what the village has built and the small
  // things' ground, out of the frame, on open land or on land only a tree or
  // a bush stands on (cleared for it, at COACH_CLEAR a cell): the nearest
  // such place to where the road comes in. A side with none within
  // COACH_REACH gives way to the next; where no side has any, the sides are
  // searched again farther out, the horse as it falls; and last of all with
  // the boarding cell beside the road. No draw of the piece's rng is spent,
  // so the village is everything it was.
  const ringPoint = side => {
    const g = t.gateInner(side)
    const seen = new Uint8Array(PIECE * PIECE), queue = []
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const i = (g.y + dy) * PIECE + g.x + dx
      if (t.onRoad(g.x + dx, g.y + dy) && !seen[i]) { seen[i] = 1; queue.push(i) }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], x = i % PIECE, y = (i / PIECE) | 0
      if (Math.hypot(x - mx, y - my) <= RING + 1) return { x, y }
      for (const [dx, dy] of STEP4) {
        const n = (y + dy) * PIECE + x + dx
        if (t.onRoad(x + dx, y + dy) && !seen[n]) { seen[n] = 1; queue.push(n) }
      }
    }
    return null
  }
  const layCoachStop = () => {
    const near = roadNear()
    const roomAt = (x, y) => near[y * PIECE + x]
    const overgrown = (x, y) => !t.walkable(x, y) && GROWTH.test(t.propAt(x, y) ?? '')
    const usable = (x, y) => Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) >= FRAME + 2 && t.kind(x, y) === 'land' &&
      !t.onPath(x, y) && !taken.has(`${x},${y}`) && !isVillageStreet(t.groundAt(x, y)) && (t.free(x, y) || overgrown(x, y)) &&
      !piece.villagePoints.some(p => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1) &&
      !piece.small.some(s => Math.hypot(x - s.x, y - s.y) <= padOf(s.kind) + 2)
    const cost = (x, y) => t.free(x, y) ? 0 : COACH_CLEAR
    // how far into a bend: road on more than one of its four sides, round more than three of its eight neighbours
    const bend = (x, y) => {
      let n4 = 0, n8 = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && t.onRoad(x + dx, y + dy)) { n8++; if (!dx || !dy) n4++ }
      }
      return COACH_BEND * (2 * Math.max(0, n4 - 1) + Math.max(0, n8 - 3))
    }
    // The cells round the cart reached from the road cells there over the
    // ground walked now, never crossing the cart or the stop: a cell beside
    // the stop must be among them (the player arrives there), and the
    // coachman's cell, or a cell beside it (his is cleared for him), unless
    // he stands next to the stop.
    const W = 2 * COACH_BOX + 2, H = 2 * COACH_BOX + 1
    const seen = new Uint8Array(W * H), queue = []
    const reachedRound = (hx, hy, bx, by) => {
      const x0 = hx - COACH_BOX, y0 = hy - COACH_BOX
      const at = (x, y) => (y - y0) * W + x - x0
      const open = (x, y) => x >= x0 && x < x0 + W && y >= y0 && y < y0 + H && !(y === hy && (x === hx || x === hx + 1)) &&
        !(x === bx && y === by) && t.walkable(x, y)
      seen.fill(0)
      queue.length = 0
      for (let y = y0; y < y0 + H; y++) for (let x = x0; x < x0 + W; x++) if (t.onRoad(x, y) && open(x, y)) { seen[at(x, y)] = 1; queue.push(at(x, y)) }
      for (let q = 0; q < queue.length; q++) {
        const x = x0 + queue[q] % W, y = y0 + Math.floor(queue[q] / W)
        for (const [dx, dy] of STEP4) if (open(x + dx, y + dy) && !seen[at(x + dx, y + dy)]) { seen[at(x + dx, y + dy)] = 1; queue.push(at(x + dx, y + dy)) }
      }
      return (x, y) => open(x, y) && seen[at(x, y)] === 1
    }
    const passes = [
      { reach: COACH_REACH, turned: null, room: COACH_ROOM },
      { reach: COACH_REACH + COACH_FARTHER, turned: COACH_TURNED, room: COACH_ROOM },
      { reach: COACH_REACH + COACH_FARTHER, turned: COACH_TURNED, room: 1 },
    ]
    for (const { reach, turned, room } of passes) for (const side of roadGates) {
      const a = ringPoint(side)
      if (!a) continue
      // every cart and boarding cell that may be, the cheapest first
      const found = []
      // (hx, hy) the horse, the cart east of it
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const hx = a.x + dx, hy = a.y + dy
        if (!usable(hx, hy) || !usable(hx + 1, hy)) continue
        const dh = roomAt(hx, hy), dc = roomAt(hx + 1, hy)
        if (Math.min(dh, dc) !== 1 || (dh > dc && turned === null)) continue
        const base = Math.hypot(hx + 0.5 - a.x, hy - a.y) + cost(hx, hy) + cost(hx + 1, hy) + bend(hx, hy) + bend(hx + 1, hy) + (dh > dc ? turned : 0)
        for (const [bx, by] of [[hx - 1, hy], [hx + 2, hy], [hx, hy + 1], [hx + 1, hy + 1], [hx, hy - 1], [hx + 1, hy - 1]]) {
          if (!usable(bx, by) || roomAt(bx, by) < room) continue
          // (the farther from the road, the better: the cart's far side)
          found.push({ score: base + cost(bx, by) - Math.sqrt(Math.min(roomAt(bx, by), 9)) / 2, hx, hy, bx, by })
        }
      }
      found.sort((p, q) => p.score - q.score)
      for (const { hx, hy, bx, by } of found) {
        const got = reachedRound(hx, hy, bx, by)
        const besides = STEP4.map(([dx, dy]) => ({ x: bx + dx, y: by + dy })).filter(p => got(p.x, p.y))
        if (!besides.length) continue
        // the coachman by the cart, off the road's verge where he can be, never on the only way to the stop
        let man = null
        for (let cy = hy - 1; cy <= hy + 1; cy++) for (let cx = hx - 1; cx <= hx + 2; cx++) {
          if ((cy === hy && (cx === hx || cx === hx + 1)) || (cx === bx && cy === by) || !usable(cx, cy)) continue
          if (besides.every(p => p.x === cx && p.y === cy)) continue
          if (Math.abs(cx - bx) + Math.abs(cy - by) !== 1 && !got(cx, cy) && !STEP4.some(([dx, dy]) => got(cx + dx, cy + dy))) continue
          const score = cost(cx, cy) + (roomAt(cx, cy) <= 2 ? 2 : 0)
          if (!man || score < man.score) man = { score, cx, cy }
        }
        if (!man) continue
        const { cx, cy } = man
        sites.coach(hx, hy)
        for (const [x, y] of [[bx, by], [cx, cy]]) { if (!t.free(x, y)) t.clear(x, y); hold(x, y) }
        npc('villager', cx, cy, { lines: COACH_LINES, coachman: true, roam: 0 })
        return { x: bx, y: by, town: key }
      }
    }
    return null
  }
  if (kind === 'village') piece.coach = layCoachStop()

  // ---- what stands beside a road ------------------------------------------------
  // A signpost or a milestone stands on land inside the frame, off every path
  // and every site's ground, never where it would part the ground round it,
  // and out of a trail's mouth (a signpost, where it must, in one).
  const parts = (x, y) => partsOf(t, x, y)
  const offWays = (x, y) => t.kind(x, y) === 'land' && !t.onPath(x, y) && !t.onSite(x, y) && !taken.has(`${x},${y}`)
  const outOfMouths = (x, y) => RING8.every(([dx, dy]) => !t.onPath(x + dx, y + dy) || t.onRoad(x + dx, y + dy))
  const vacant = (x, y) => t.free(x, y) && offWays(x, y) && parts(x, y) <= 1
  const stands = (x, y) => vacant(x, y) && outOfMouths(x, y)
  // a cell holding only a tree or a bush: cleared for a signpost, it is blocked before and after, so it parts nothing
  const overgrown = (x, y) => t.inside(x, y) && !t.walkable(x, y) && GROWTH.test(t.propAt(x, y) ?? '') && offWays(x, y)
  const besideRoad = (x, y) => !t.onRoad(x, y) && STEP4.some(([dx, dy]) => t.onRoad(x + dx, y + dy))

  // ---- the signpost -------------------------------------------------------------
  // A road piece that is not a village has a signpost by its junction naming
  // the next towns along each of its roads (roads.js townsAlong: the nearer
  // two along a side), nearest first, by N, E, S, W. It stands on a cell
  // beside the road, so it is read from the road, within SIGN_REACH of the
  // junction's middle: the nearest open cell out of a trail's mouth; else the
  // nearest holding a tree or a bush; else the same in a trail's mouth; else,
  // where the road is cut through a mountain, a cell of its rock. What stood
  // there is cleared for it (blocked before and after, it parts nothing).
  // Among the nearest, by a hash, so no draw of the piece's rng is spent.
  // Where the roads meet out on the water there is no such cell, and no
  // signpost. `hears`: the towns the player hears of from it.
  if (roadPiece && kind !== 'village') {
    const rock = (x, y) => t.inside(x, y) && t.kind(x, y) === 'mass' && !t.onPath(x, y) && !t.onSite(x, y) && !taken.has(`${x},${y}`)
    let best = null
    for (const ok of [stands, (x, y) => overgrown(x, y) && outOfMouths(x, y), vacant, overgrown, rock]) {
      for (let dy = -SIGN_REACH; dy <= SIGN_REACH; dy++) for (let dx = -SIGN_REACH; dx <= SIGN_REACH; dx++) {
        const x = mid.x + dx, y = mid.y + dy, d = dx * dx + dy * dy
        if (d > SIGN_REACH * SIGN_REACH || !besideRoad(x, y) || !ok(x, y)) continue
        const h = hash(seed, wx * PIECE + x, wy * PIECE + y, 690 + deal)
        if (!best || d < best.d || (d === best.d && h < best.h)) best = { x, y, d, h }
      }
      if (best) break
    }
    if (best) {
      t.clear(best.x, best.y); t.setProp(best.x, best.y, 'ow_sign'); hold(best.x, best.y)
      const along = roadGates.flatMap(side => townsAlong(seed, wx, wy, side).map(a => ({ side, ...a })))
      piece.signs.push({
        x: best.x, y: best.y, title: 'Signpost',
        lines: along.map(a => roadLine(SIDE_WORDS[a.side], a.town, a.leagues)), hears: along.map(a => a.town.key),
      })
    }
  }

  // ---- milestones ---------------------------------------------------------------
  // Beside the roads of a piece laid round them (not a village's, nor a tale's
  // place's): a stone about every MILE tiles along the road, counted from the
  // junction over road cells, the first MILE / 2 out. Each stands as above, on
  // land a road cell touches; which of the cells that may hold it, by a hash,
  // so no draw of the piece's rng is spent.
  if (besideRoads && t.onRoad(junction.x, junction.y)) {
    const along = new Int32Array(PIECE * PIECE).fill(-1)
    const queue = [junction.y * PIECE + junction.x]
    along[queue[0]] = 0
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], x = i % PIECE, y = (i / PIECE) | 0
      for (const [dx, dy] of STEP4) {
        const n = (y + dy) * PIECE + x + dx
        if (t.onRoad(x + dx, y + dy) && along[n] < 0) { along[n] = along[i] + 1; queue.push(n) }
      }
    }
    const far = along[queue[queue.length - 1]]
    const done = new Uint8Array(PIECE * PIECE)
    for (let mark = MILE / 2; mark <= far; mark += MILE) for (const i of queue) {
      if (along[i] !== mark || done[i]) continue
      const x = i % PIECE, y = (i / PIECE) | 0
      // the cells beside the road thereabouts (within a few tiles along it)
      let best = null
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const r = (y + dy) * PIECE + x + dx
        if (!t.onRoad(x + dx, y + dy) || Math.abs(along[r] - mark) > 2) continue
        for (const [ex, ey] of STEP4) {
          const sx = x + dx + ex, sy = y + dy + ey
          if (t.onRoad(sx, sy) || !stands(sx, sy)) continue
          const h = hash(seed, wx * PIECE + sx, wy * PIECE + sy, 680 + deal)
          if (!best || h < best.h) best = { x: sx, y: sy, h }
        }
      }
      if (best) sites.milestone(best.x, best.y)
      // the rest of the road this far along, here, is done with
      for (const k of queue) if (along[k] === mark && Math.hypot(k % PIECE - x, ((k / PIECE) | 0) - y) < 8) done[k] = 1
    }
  }

  // ---- keep the paths whole ----------------------------------------------------
  // From where the paths meet, every gate and every small thing must still be
  // reached over path and the sites' own ground alone. What a site is (a
  // house, a pond, a heap of rock) leaves such ground to walk round it; its
  // dressing, where it turns out to stand in the one way left, is taken up.
  const ground = (x, y) => t.inside(x, y) && (t.onPath(x, y) || t.onSite(x, y))
  const loose = new Set(sites.dressing.map(d => d.y * PIECE + d.x))
  const clearWay = goal => {
    const prev = new Int32Array(PIECE * PIECE).fill(-2)
    // fewest pieces of dressing first: `now` is walked at no cost, `later` costs one more
    let now = [piece.spawnPoint.y * PIECE + piece.spawnPoint.x], later = []
    prev[now[0]] = -1
    while (now.length) {
      for (let q = 0; q < now.length; q++) {
        const i = now[q], x = i % PIECE, y = (i / PIECE) | 0
        if (goal(x, y)) {
          for (let k = i; k >= 0; k = prev[k]) if (loose.has(k) && !t.walkable(k % PIECE, (k / PIECE) | 0)) t.clear(k % PIECE, (k / PIECE) | 0)
          return
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = (y + dy) * PIECE + x + dx
          if (!ground(x + dx, y + dy) || prev[n] !== -2) continue
          if (t.walkable(x + dx, y + dy)) { prev[n] = i; now.push(n) } else if (loose.has(n)) { prev[n] = i; later.push(n) }
        }
      }
      now = later; later = []
    }
  }
  // (a shut gate and a gate with a shore trail have no way from where the paths meet)
  for (const side of ['N', 'E', 'S', 'W']) {
    if (!t.gateOpen(side) || piece.pockets.some(k => k.side === side)) continue
    const g = t.gateInner(side)
    clearWay((x, y) => x === g.x && y === g.y)
  }
  for (const s of piece.small) clearWay((x, y) => Math.hypot(x - s.x, y - s.y) <= padOf(s.kind))
  // nor does it stand in the corner between two cells of a bridge, which would then only touch
  const deck = (x, y) => t.walkable(x, y) && (t.propAt(x, y) ?? '').startsWith('ow_pier')
  for (const d of sites.dressing) {
    if (t.walkable(d.x, d.y)) continue
    if ([[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => deck(d.x + dx, d.y) && deck(d.x, d.y + dy) && !t.walkable(d.x + dx, d.y + dy))) t.clear(d.x, d.y)
  }

  // ---- the packs that roam between ---------------------------------------------
  // Two or three in wild land (one more far out), one or two round a village
  // or a farm and those well away from it. Half the wild pieces post one on a
  // road. At toughness 1 and 2, and on farmland at any, a road is safe to
  // walk: no foe of a pack is posted on one or within ROAD_CALM tiles of it.
  const village = kind === 'village'
  const calm = roadPiece && (tier <= 2 || farmland)
  const offRoad = (x, y, r) => !calm || roadNear()[y * PIECE + x] > r * r
  const keep = village || farmland || haven ? VILLAGE_CALM : pad + 8
  const rim = FRAME + 4
  const roomy = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!t.free(x + dx, y + dy)) return false; return true }
  const clear = (x, y) => x >= rim && y >= rim && x < PIECE - rim && y < PIECE - rim &&
    Math.hypot(x - heart.x, y - heart.y) >= keep && !kept(x, y, 6) && offRoad(x, y, ROAD_CALM + 2) &&
    piece.small.every(s => Math.hypot(x - s.x, y - s.y) >= 8) &&
    piece.packs.every(p => Math.hypot(x - p.x, y - p.y) >= 14)
  // The desert's two that are bound to their sand (desert-cast.js). An
  // antlion's room: every cell within PIT_ROOM open land of the desert, not
  // hardpan, untaken, no site's and off every path; what grows there is
  // cleared for it, as a chest's pad is. A worm's home: deep in sand, WORM_KEEP from
  // the piece's heart (so its leash keeps it out of every yard) and on a
  // calm road piece WORM_ROAD from the road.
  const looseAt = (x, y) => t.biome(x, y) === 'desert' && !isHardpanSkin(t.groundAt(x, y)) && !t.onPath(x, y) && !t.onRoad(x, y)
  // a scorpion or a worm is posted in loose sand, where the one lies buried by day and the other can swim
  const inSand = foe => SAND_KINDS.has(foe.kind) ? looseAt : null
  const pitRoom = (x, y) => {
    for (let dy = -PIT_ROOM; dy <= PIT_ROOM; dy++) for (let dx = -PIT_ROOM; dx <= PIT_ROOM; dx++)
      if (!t.inside(x + dx, y + dy) || t.kind(x + dx, y + dy) !== 'land' || t.onSite(x + dx, y + dy) || taken.has(`${x + dx},${y + dy}`) || !looseAt(x + dx, y + dy)) return false
    return true
  }
  const wormHome = (x, y) => {
    if (Math.hypot(x - heart.x, y - heart.y) < WORM_KEEP || !offRoad(x, y, WORM_ROAD)) return false
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!looseAt(x + dx, y + dy)) return false
    return true
  }
  // A bound pack that does not fit where it was dealt is moved to the nearest
  // spot within ten tiles that fits it and is clear (no draw is made for
  // that); with none, the pack is picked again among the others.
  const nearestFit = (x, y, fits) => {
    if (fits(x, y)) return { x, y }
    for (let r = 1; r <= 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && clear(x + dx, y + dy) && roomy(x + dx, y + dy) && fits(x + dx, y + dy)) return { x: x + dx, y: y + dy }
    return null
  }
  const pack = (x, y, road) => {
    let dealt = pickPack(x, y, p => !(road && isBound(p)))
    if (isBound(dealt)) {
      const at = nearestFit(x, y, hasPit(dealt) ? pitRoom : wormHome)
      if (at) ({ x, y } = at)
      else dealt = pickPack(x, y, unbound)
    }
    let made
    if (hasPit(dealt)) {
      // the antlion sits in the pack's middle and its funnel is held free
      // (of dunes too: t.keepOpen) for it; it is always alone
      for (let dy = -PIT_ROOM; dy <= PIT_ROOM; dy++) for (let dx = -PIT_ROOM; dx <= PIT_ROOM; dx++) { t.clear(x + dx, y + dy); taken.add(`${x + dx},${y + dy}`) }
      t.keepOpen(x, y, PIT_ROOM + 2)
      made = [spawn({ ...dealt[0], x, y })]
    } else made = dealt.map(foe => place(housed(foe, x, y), x, y, 0, 2, inSand(foe))).filter(Boolean)
    // the road's calm is measured to each foe, not to the middle of its pack; so is a farm's
    const strays = made.filter(s => !offRoad(s.x, s.y, ROAD_CALM) || (farmland && Math.hypot(s.x - mx, s.y - my) < VILLAGE_CALM))
    if (strays.length) {
      piece.spawns = piece.spawns.filter(s => !strays.includes(s))
      made = made.filter(s => !strays.includes(s))
    }
    // a village's calm is measured to each foe, not to the middle of its pack
    // (a tribe's pack says whose it is)
    const tribe = tribeOfKind(dealt[0]?.kind)
    if (made.length) piece.packs.push(tribe ? { x, y, road, tribe } : { x, y, road })
  }
  // (on a calm road piece the draw is still made, and nothing posted on its road)
  if (!village && rng() < 0.5 && !calm) {
    const road = []
    for (let y = rim; y < PIECE - rim; y++) for (let x = rim; x < PIECE - rim; x++) if (t.onPath(x, y) && t.free(x, y) && clear(x, y)) road.push({ x, y })
    if (road.length) { const at = pick(road); pack(at.x, at.y, true) }
  }
  const wantPacks = village || farmland ? ri(1, 2) : ri(2, 3) + (tier >= 3 ? 1 : 0)
  for (let tries = 0; tries < 400 && piece.packs.length < wantPacks; tries++) {
    const x = ri(rim, PIECE - rim - 1), y = ri(rim, PIECE - rim - 1)
    if (clear(x, y) && roomy(x, y)) pack(x, y, false)
  }

  // A piece that could fit no small thing still gets its chest, by the main pad.
  if (!piece.small.length) {
    const at = freeSpot(mx, my, pad - 1, pad + 2) ?? piece.spawnPoint
    piece.small.push({ kind: 'chest', x: at.x, y: at.y })
    if (!taken.has(`${at.x},${at.y}`)) spawn({ kind: 'chest', x: at.x, y: at.y })
  }

  // the desert's spires and cairns, last of all
  if (piece.biome === 'desert' && !inGentleRing(wx, wy)) standLandmarks(t, taken)
  // and then a desert village's palms, kept off the coach's boarding cell
  if (kind === 'village') sites.finishVillage(piece.coach ? [piece.coach] : [])
  // and what the desert's other places wear: a ruin's or a watchtower's
  // rubble and broken pots, and a landmark's look
  sites.finishDesert(piece.spawnPoint)
  if (landmark) dressDesertLandmark(t, landmark, (x, y) => taken.has(`${x},${y}`), piece.spawnPoint)

  // A rare wanderer: from toughness 2, on a piece that is not a village,
  // farmland or a tribe's country, the first foe worth a mark of a pack the
  // land deals, alone on open ground off the paths, well away from the main thing.
  const crownable = f => eligible(f.npc ? { kind: 'npc', species: f.npc } : f)
  if (tier >= 2 && !village && !farmland && !tribeOn(mx, my) && champRng() < CHAMPION.wanderOdds) {
    const packs = rosterAt(mx, my).common.filter(p => !isBound(p) && p.some(crownable))
    if (packs.length) {
      const foe = packs[Math.floor(champRng() * packs.length)].find(crownable)
      const fits = inSand(foe)
      for (let tries = 0; tries < 200; tries++) {
        const x = rim + Math.floor(champRng() * (PIECE - 2 * rim)), y = rim + Math.floor(champRng() * (PIECE - 2 * rim))
        if (Math.hypot(x - mx, y - my) < CHAMPION.wanderApart || tribeOn(x, y) || !t.free(x, y) || taken.has(`${x},${y}`) || t.onPath(x, y) ||
          !clear(x, y) || (fits && !fits(x, y))) continue
        const mark = { champion: true, wander: true }
        if (foe.npc) npc(foe.npc, x, y, mark)
        else spawn({ ...foe, x, y, ...mark })
        break
      }
    }
  }
}

// ---- the desert's landmarks ---------------------------------------------------
// The landmark of a desert piece (the main thing `landmark` where the
// country at its middle is desert, with the desert's dress on) wears one of
// DESERT_LOOKS, by a hash of the piece alone: never of its deal or its rng,
// so a piece dealt again keeps its look (desert.js has their pictures).
export const DESERT_LOOKS = ['oasis', 'pillar', 'arch', 'bones']
export const desertLook = (seed, wx, wy) => DESERT_LOOKS[Math.floor(hash(seed, wx, wy, 760) * DESERT_LOOKS.length)]
const SHAPES = { pillar: PILLAR, arch: ARCH, bones: BONES }
// Where a landmark that is not an oasis may stand, from where the pond's
// middle was: there first, then a cell aside, then two (the first where
// every cell of it is to be had).
const ASIDE = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [0, -2], [2, 0], [-2, 0]]
// How far round the landmark the ground is looked at to see that it cuts
// nothing off (its pad, and more).
const LANDMARK_LOOK = 10
// An oasis's tall palms: its ring of trees, and then more in cells between
// `from` and `to` of the pond's middle until it has `least` plus up to
// `more` of them (by a hash); reeds on `reeds` of the open cells beside its
// water.
const OASIS = { least: 6, more: 3, from: 2.5, to: 6.5, reeds: 0.6 }

// Until the end of placeFeatures the landmark stands as the green oasis
// always stood (a grass disc, a pond, a ring of trees, the chest by the
// water), so everything dealt after it is dealt where it always was. Then
// it wears its look (`at`: { look, x, y, water, trees, under }, the pond's
// middle, its water, its trees and the ground the pond was dug into):
//   oasis   the pond, the disc and the chest stay; each tree of the ring is a
//           palm (the one-cell date palm where its crown has no room), more
//           tall palms stand in the ring until it has OASIS.least and up to
//           OASIS.more more, and reeds grow by the water, by a hash
//   pillar, arch, bones   the pond and the trees go back to sand, and the
//           landmark (the standing stones, the arch, the bones) stands where
//           the pond was, or a cell or two aside (ASIDE) where the chest is in
//           its way; the tall pillar alone (LONE_PILLAR) where none of those
//           is to be had; and where not even that is, the pond and the trees
//           are put back and it is the oasis it was stamped as, on the green
//           oasis's disc
// A palm, a reed or a landmark only takes a cell that nothing holds
// (`held`), off the paths and the spawn point (`spot`), and never where it
// would cut walkable ground off from the rest. No draw of the piece's rng is
// spent. (A function of its own: placeFeatures is too big to be compiled well.)
export function dressDesertLandmark(t, at, held, spot) {
  const { seed, wx, wy, deal } = t
  const open = (x, y) => t.free(x, y) && !held(x, y) && !t.onPath(x, y) && !(x === spot.x && y === spot.y)
  const h = (x, y, salt) => hash(seed, wx * PIECE + x, wy * PIECE + y, salt + deal)
  if (at.look !== 'oasis' && !standLandmark(t, at, held, spot)) {
    // the green oasis's disc again, as it is stamped for an oasis
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 16 && t.kind(at.x + dx, at.y + dy) === 'land') t.setGround(at.x + dx, at.y + dy, t.grassSkin(at.x + dx, at.y + dy))
    at = { ...at, look: 'oasis' }
  }
  if (at.look === 'oasis') {
    const palms = []
    for (const { x, y } of at.trees) {
      if (!TREE_PLACEHOLDER.has(t.propAt(x, y))) continue
      if (open(x, y - 1) && partsOf(t, x, y - 1) <= 1) { t.setProp(x, y, PALM[1]); t.setProp(x, y - 1, PALM[0]); t.keepOpen(x, y - 1, 1); palms.push({ x, y }) }
      else t.setProp(x, y, PALM_SMALL)
    }
    // more palms, the lowest hash first, never beside another
    const spots = []
    const R = Math.ceil(OASIS.to)
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy)
      if (d >= OASIS.from && d <= OASIS.to) spots.push({ x: at.x + dx, y: at.y + dy, h: h(at.x + dx, at.y + dy, 761) })
    }
    spots.sort((p, q) => p.h - q.h)
    const want = OASIS.least + Math.floor(h(at.x, at.y, 762) * (OASIS.more + 1))
    for (const { x, y } of spots) {
      if (palms.length >= want) break
      if (palms.some(p => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 2) || at.trees.some(p => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 2)) continue
      if (!open(x, y) || !open(x, y - 1) || partsOf(t, x, y) > 1) continue
      t.setProp(x, y, PALM[1])
      if (partsOf(t, x, y - 1) > 1) { t.clear(x, y); continue }
      t.setProp(x, y - 1, PALM[0])
      t.keepOpen(x, y, 1); t.keepOpen(x, y - 1, 1)
      palms.push({ x, y })
    }
    // reeds on the open cells round the water (walked over)
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = at.x + dx, y = at.y + dy
      if (!open(x, y) || !RING8.some(([ex, ey]) => t.kind(x + ex, y + ey) === 'water')) continue
      const r = h(x, y, 763)
      if (r < OASIS.reeds) { t.setProp(x, y, REEDS[Math.floor(r / OASIS.reeds * REEDS.length)], { walkable: true }); t.keepOpen(x, y, 1) }
    }
  }
}
// The standing stones, the arch or the bones where the green oasis's pond
// was (dressDesertLandmark): the pond goes back to the sand, or to the path
// it was dug into, the trees are taken up, and the first place of ASIDE
// where every cell of it is to be had takes it. Where none is, the pond and
// the trees are put back as they were and it returns false.
function standLandmark(t, at, held, spot) {
  const ours = new Set(), trees = at.trees.map(({ x, y }) => ({ x, y, was: t.propAt(x, y) }))
  for (const { x, y } of at.water) { t.clear(x, y); t.setGround(x, y, (t.onPath(x, y) && at.under.get(y * PIECE + x)) || t.sandSkin(x, y)); ours.add(y * PIECE + x) }
  for (const { x, y } of at.trees) { t.clear(x, y); ours.add(y * PIECE + x) }
  for (const shape of [SHAPES[at.look], LONE_PILLAR]) for (const [ox, oy] of ASIDE) {
    const x0 = at.x + ox - shape.at[0], y0 = at.y + oy - shape.at[1]
    const cells = []
    for (let r = 0; r < shape.cells.length; r++) for (let c = 0; c < shape.cells[r].length; c++) {
      const name = shape.cells[r][c]
      if (name) cells.push({ x: x0 + c, y: y0 + r, name, walk: !!shape.open && shape.open[0] === c && shape.open[1] === r })
    }
    // every cell to be had (a pond's or a tree's, or open: a path on the pad
    // is, as the pond stood on one), and the way into the arch from the south
    const had = (x, y) => t.inside(x, y) && !t.onRoad(x, y) && !(x === spot.x && y === spot.y) &&
      (ours.has(y * PIECE + x) || (t.free(x, y) && !held(x, y) && (!t.onPath(x, y) || t.onSite(x, y))))
    if (!cells.every(c => had(c.x, c.y))) continue
    // nor does anything held (the chest) stand just north of its top in any
    // column, where it would seem to sit on top of it
    const tops = new Map()
    for (const c of cells) if (!tops.has(c.x) || c.y < tops.get(c.x)) tops.set(c.x, c.y)
    if ([...tops].some(([x, y]) => held(x, y - 1) && !ours.has((y - 1) * PIECE + x))) continue
    const door = cells.find(c => c.walk)
    if (door && !t.walkable(door.x, door.y + 1)) continue
    if (!keepsJoined(t, at, cells.filter(c => !c.walk))) continue
    // (on sand where it stands a cell or two past the disc; a path runs on under it)
    for (const c of cells) { if (!t.onPath(c.x, c.y)) t.setGround(c.x, c.y, t.sandSkin(c.x, c.y)); t.setProp(c.x, c.y, c.name, { walkable: c.walk }); t.keepOpen(c.x, c.y, 1) }
    return true
  }
  for (const { x, y } of at.water) t.setWater(x, y)
  for (const { x, y, was } of trees) if (was) t.setProp(x, y, was)
  return false
}
// The one-cell date palm (sites.js PALM), where a palm's crown has no room;
// the trees the green oasis's ring holds until its look is laid.
const PALM_SMALL = 'ow_tree_palm_small'
const TREE_PLACEHOLDER = new Set(['ow_tree_apple', 'ow_tree_small'])
// Would the cells `solid` blocked cut walkable ground off? Every walkable
// cell beside them must still reach every other, within LANDMARK_LOOK of the
// landmark's middle.
function keepsJoined(t, at, solid) {
  const N = 2 * LANDMARK_LOOK + 1, x0 = at.x - LANDMARK_LOOK, y0 = at.y - LANDMARK_LOOK
  const shut = new Set(solid.map(c => c.y * PIECE + c.x))
  const walk = (x, y) => x >= x0 && y >= y0 && x < x0 + N && y < y0 + N && t.inside(x, y) && t.walkable(x, y) && !shut.has(y * PIECE + x)
  const beside = []
  for (const c of solid) for (const [dx, dy] of STEP4) if (walk(c.x + dx, c.y + dy)) beside.push({ x: c.x + dx, y: c.y + dy })
  if (!beside.length) return true
  const seen = new Uint8Array(N * N), stack = [beside[0]]
  seen[(beside[0].y - y0) * N + beside[0].x - x0] = 1
  while (stack.length) {
    const { x, y } = stack.pop()
    for (const [dx, dy] of STEP4) {
      const nx = x + dx, ny = y + dy
      if (!walk(nx, ny) || seen[(ny - y0) * N + nx - x0]) continue
      seen[(ny - y0) * N + nx - x0] = 1
      stack.push({ x: nx, y: ny })
    }
  }
  return beside.every(b => seen[(b.y - y0) * N + b.x - x0] === 1)
}

// ---- the desert's spires and cairns -------------------------------------------
// LANDMARKS.least to LANDMARKS.most of them in a desert piece out of the
// gentle ring: tall things seen over the dunes and from afar (piece.js
// cellOf flags them losBeacon), to steer by. Each stands on the desert's
// open ground, off a dune's crest, with open ground all round it (off every
// way, site and pad, and nothing held there: `taken`, placeFeatures's
// "x,y" keys), so it shuts nothing in and stands clear of what the piece is
// for; LANDMARKS.apart from the next. A spire's top stands over its foot.
// Where, and spire or cairn, by a hash, so no draw of the piece's rng is
// spent; and last, so nothing else of the piece moves for them. (A function
// of its own: its loops run hot, and placeFeatures is too big to be
// compiled well.)
function standLandmarks(t, taken) {
  const { seed, wx, wy, deal } = t
  const N = PIECE
  const held = new Uint8Array(N * N)
  for (const k of taken) { const [x, y] = k.split(',').map(Number); if (x >= 0 && y >= 0 && x < N && y < N) held[y * N + x] = 1 }
  const open = new Uint8Array(N * N)
  for (let y = FRAME; y < N - FRAME; y++) for (let x = FRAME; x < N - FRAME; x++)
    open[y * N + x] = t.free(x, y) && !held[y * N + x] && !t.onPath(x, y) && !t.onSite(x, y) && !t.keptOpen(x, y) ? 1 : 0
  // each cell that may hold a foot (x, y), its top at (x, y - 1), with its
  // hash: open ground round both, both in the desert and off a crest (every
  // other cell each way is looked at: a landmark has room enough)
  const spots = new Float64Array(N * N).fill(2)
  for (let y = FRAME + 2; y < N - FRAME - 1; y += 2) for (let x = FRAME + 1; x < N - FRAME - 1; x += 2) {
    let clear = true
    for (let dy = -2; dy <= 1 && clear; dy++) for (let dx = -1; dx <= 1; dx++) if (!open[(y + dy) * N + x + dx]) { clear = false; break }
    if (!clear || t.biome(x, y) !== 'desert' || t.biome(x, y - 1) !== 'desert' || t.onCrest(x, y) || t.onCrest(x, y - 1)) continue
    spots[y * N + x] = hash(seed, wx * PIECE + x, wy * PIECE + y, 730 + deal)
  }
  // the lowest hash first, then the lowest far enough from those stood
  const want = LANDMARKS.least + Math.floor(hash(seed, wx, wy, 720 + deal) * (LANDMARKS.most - LANDMARKS.least + 1))
  const stood = []
  const apart = (x, y) => { for (const p of stood) if (Math.hypot(p.x - x, p.y - y) < LANDMARKS.apart) return false; return true }
  while (stood.length < want) {
    let best = -1
    for (let i = 0; i < N * N; i++) {
      if (spots[i] > 1 || (best >= 0 && spots[i] >= spots[best])) continue
      if (apart(i % N, (i / N) | 0)) best = i
    }
    if (best < 0) break
    const x = best % N, y = (best / N) | 0
    stood.push({ x, y })
    if (hash(seed, wx * PIECE + x, wy * PIECE + y, 740 + deal) < LANDMARKS.spires) {
      t.setProp(x, y - 1, SPIRE[0])
      t.setProp(x, y, SPIRE[1])
    } else t.setProp(x, y, CAIRN)
  }
}
