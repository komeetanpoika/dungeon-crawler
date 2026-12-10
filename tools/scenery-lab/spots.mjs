// The fixed spots every scenery round is photographed at: the same seed and
// the same places each time, so a before and an after are of one view.
// A spot is the middle of the view, in a piece's own cells. Each lies at
// least SPOT_MARGIN cells inside its piece, so a desktop view never leaves it.
//
//   node tools/scenery-lab/spots.mjs --find [seed=7]   list candidates (how these were chosen)
//
// Imported by the gallery page too (a browser module): nothing here but the
// finder at the bottom touches node.
import { PIECE } from '../../renderer/wilds/layout.js'

export const SEED = 7
export const SPOT_MARGIN = 21   // half a desktop view (40 cells) and one over

export const SPOTS = [
  { id: 'deep', title: 'Deep wood', land: 'forest', wx: -1, wy: 1, x: 27, y: 36 },
  { id: 'edge', title: 'The edge of a wood', land: 'forest', wx: -1, wy: 0, x: 57, y: 30 },
  { id: 'trail', title: 'A trail through wood', land: 'forest', wx: -2, wy: 2, x: 33, y: 45 },
  { id: 'village', title: 'A village by the trees', land: 'forest', wx: 0, wy: 0, x: 30, y: 42 },
  { id: 'autumn', title: 'Autumn wood', land: 'autumn', wx: -3, wy: -1, x: 24, y: 24 },
  { id: 'marsh', title: 'Marsh', land: 'marsh', wx: -2, wy: 3, x: 54, y: 42 },
  // (added once the deep wood was picked: the lands its trees also grow in)
  { id: 'foothill', title: 'Wood at a mountain\'s foot', land: 'forest', wx: 2, wy: 1, x: 48, y: 21 },
  { id: 'coast', title: 'Wood by the sea', land: 'sea', wx: 1, wy: 3, x: 54, y: 27 },
  { id: 'oasis', title: 'Palms in the desert', land: 'desert', wx: 2, wy: -1, x: 45, y: 51, sparse: true },
  // round 2, the mountains (`set`: the round a spot was chosen for; none: the woods)
  { id: 'range', set: 'mountains', title: 'Deep in a range', land: 'mountain', wx: 3, wy: -5, x: 48, y: 57 },
  { id: 'mrim', set: 'mountains', title: 'A range\'s rim by a wood', land: 'mountain', wx: -3, wy: -5, x: 45, y: 21 },
  { id: 'pass', set: 'mountains', title: 'A road through the mountains', land: 'mountain', wx: -3, wy: -4, x: 54, y: 45 },
  { id: 'cave', set: 'mountains', title: 'A cave mouth', land: 'forest', wx: 2, wy: 1, x: 57, y: 45 },
  { id: 'lake', set: 'mountains', title: 'Mountains by a lake', land: 'mountain', wx: -3, wy: -4, x: 36, y: 24 },
  { id: 'mdesert', set: 'mountains', title: 'Mountains at the desert\'s edge', land: 'desert', wx: 2, wy: -1, x: 27, y: 21 },
  // round 4, the plain ground of the green lands (with the village, the wood's edge and the marsh above)
  { id: 'meadow', set: 'ground', title: 'Open meadow', land: 'forest', wx: -2, wy: 2, x: 33, y: 21 },
  { id: 'dirt', set: 'ground', title: 'Bare earth among grass', land: 'forest', wx: -1, wy: 3, x: 32, y: 58 },
  { id: 'farm', set: 'ground', title: 'A farmstead\'s fields', land: 'forest', wx: 0, wy: 1, x: 21, y: 21 },
  { id: 'ameadow', set: 'ground', title: 'Meadow in the autumn land', land: 'autumn', wx: -3, wy: 0, x: 30, y: 30 },
  // round 5, the village kit (with the village by the trees above)
  { id: 'vmountain', set: 'village', title: 'A mountain village', land: 'mountain', wx: -3, wy: -4, x: 21, y: 46 },
  { id: 'vsea', set: 'village', title: 'A village by the sea', land: 'sea', wx: 4, wy: 2, x: 51, y: 55 },
  { id: 'vautumn', set: 'village', title: 'A village in the autumn land', land: 'autumn', wx: -4, wy: 3, x: 40, y: 25 },
  { id: 'farmyard', set: 'village', title: 'A farmstead\'s yard', land: 'forest', wx: 0, wy: 1, x: 34, y: 38 },
  { id: 'inn', set: 'village', title: 'The crossroads inn', land: 'forest', wx: -1, wy: 1, x: 40, y: 53 },
  { id: 'mill', set: 'village', title: 'A mill', land: 'autumn', wx: -3, wy: -3, x: 41, y: 37 },
  { id: 'fisher', set: 'village', title: 'A fisher\'s hut', land: 'sea', wx: 3, wy: 2, x: 47, y: 21 },
  { id: 'ruin', set: 'village', title: 'A ruin', land: 'forest', wx: 0, wy: -2, x: 29, y: 29 },
  // round 6, the water (with the marsh, the wood by the sea, the lake under the mountains and the fisher's hut above)
  { id: 'pond', set: 'water', title: 'A pond in the wood', land: 'forest', wx: -1, wy: 0, x: 33, y: 36 },
  // (river, opensea, wadi and harbour stood on plank fields the bridges round took away: river is now a
  // footbridge of the full eight cells, opensea a road's straight bridge, the other two moved to the shore)
  { id: 'river', set: 'water', title: 'A footbridge over a sound', land: 'sea', wx: 4, wy: 3, x: 53, y: 53 },
  { id: 'woodlake', set: 'water', title: 'A lake in the wood', land: 'forest', wx: 1, wy: 1, x: 48, y: 30 },
  { id: 'beach', set: 'water', title: 'A sand shore', land: 'sea', wx: 2, wy: 3, x: 24, y: 30 },
  { id: 'opensea', set: 'water', title: 'A road bridge over open sea', land: 'sea', wx: 2, wy: 3, x: 21, y: 55 },
  { id: 'boat', set: 'water', title: 'A boat on the shore', land: 'sea', wx: -1, wy: -2, x: 44, y: 50 },
  { id: 'pools', set: 'water', title: 'Marsh pools and lilies', land: 'marsh', wx: -4, wy: -2, x: 42, y: 46 },
  { id: 'alake', set: 'water', title: 'A lake in the autumn land', land: 'autumn', wx: -3, wy: -1, x: 51, y: 42 },
  { id: 'wadi', set: 'water', title: 'Water in the desert', land: 'desert', wx: 3, wy: -1, x: 54, y: 43 },
  { id: 'harbour', set: 'water', title: 'The city\'s waterside', land: 'forest', wx: 0, wy: 2, x: 45, y: 41 },
  // round 7, the bridges (with the footbridge over a sound and the road bridge at sea above)
  { id: 'footew', set: 'bridges', title: 'A footbridge over marsh water, east to west', land: 'marsh', wx: -4, wy: -2, x: 55, y: 39 },
  { id: 'railew', set: 'bridges', title: 'A footbridge with handrails, east to west', land: 'sea', wx: 4, wy: 1, x: 58, y: 52 },
  { id: 'roadew', set: 'bridges', title: 'A road bridge, east to west', land: 'sea', wx: 0, wy: 4, x: 44, y: 24 },
  { id: 'roadsea', set: 'bridges', title: 'A sea village\'s road bridge', land: 'sea', wx: 4, wy: 2, x: 37, y: 49 },
  { id: 'roadns', set: 'bridges', title: 'A marsh village\'s bridge, north to south', land: 'marsh', wx: -3, wy: 4, x: 33, y: 30 },
  { id: 'tarn', set: 'bridges', title: 'A short bridge in the mountains', land: 'mountain', wx: 3, wy: -3, x: 41, y: 40 },
  // round 8, the desert (with the palms in the desert, the mountains at the desert's edge and the water in the desert above)
  { id: 'wash', set: 'desert', title: 'A dry wash: palms and tall cactus on its banks', land: 'desert', wx: 6, wy: -2, x: 23, y: 24 },
  { id: 'wash2', set: 'desert', title: 'Where two washes meet, south of a village', land: 'desert', wx: 8, wy: -2, x: 56, y: 58 },
  { id: 'dclay', set: 'desert', title: 'A trail over clay', land: 'desert', wx: 9, wy: -3, x: 48, y: 48 },
  { id: 'dearth', set: 'desert', title: 'Where a trail leaves the sand', land: 'desert', wx: 8, wy: 0, x: 30, y: 52 },
  { id: 'dgrass', set: 'desert', title: 'A trail into an oasis', land: 'desert', wx: 8, wy: -3, x: 40, y: 40 },
  { id: 'dunes', set: 'desert', title: 'Dunes, deep in the desert', land: 'desert', wx: 11, wy: -6, x: 59, y: 59 },
  { id: 'scrub', set: 'desert', title: 'Open desert: cactus, dry scrub, bones', land: 'desert', wx: 6, wy: -3, x: 41, y: 27 },
  { id: 'hardpan', set: 'desert', title: 'A road over cracked hardpan', land: 'desert', wx: 5, wy: 0, x: 49, y: 57 },
  { id: 'dedge', set: 'desert', title: 'Where the sand meets the grass', land: 'desert', wx: 4, wy: 0, x: 21, y: 59 },
  { id: 'dvillage', set: 'desert', title: 'A mud-brick village', land: 'desert', wx: 8, wy: -2, x: 51, y: 23 },
  { id: 'stones', set: 'desert', title: 'Standing stones', land: 'desert', wx: 5, wy: 0, x: 24, y: 29 },
  { id: 'arch', set: 'desert', title: 'A rock arch', land: 'desert', wx: 6, wy: -2, x: 32, y: 22 },
  { id: 'bones', set: 'desert', title: 'Great bones', land: 'desert', wx: 4, wy: 0, x: 31, y: 31 },
  { id: 'druin', set: 'desert', title: 'A sandstone ruin', land: 'desert', wx: 10, wy: -1, x: 43, y: 47 },
  { id: 'dcamp', set: 'desert', title: 'A camp of striped tents', land: 'desert', wx: 5, wy: -1, x: 30, y: 44 },
  { id: 'dcave', set: 'desert', title: 'A cave mouth in a sandstone outcrop', land: 'desert', wx: 8, wy: -1, x: 29, y: 43 },
  { id: 'dwell', set: 'desert', title: 'A walled well and its fields', land: 'desert', wx: 9, wy: 0, x: 28, y: 37 },
  // round 9, the roads and ways (with the road through the mountains, the road over hardpan and the crossroads inn)
  { id: 'rwood', set: 'roads', title: 'A road through the wood', land: 'forest', wx: 2, wy: 0, x: 41, y: 40 },
  { id: 'rfarm', set: 'roads', title: 'Three roads meet among farmland', land: 'forest', wx: 0, wy: 1, x: 35, y: 46 },
  { id: 'rautumn', set: 'roads', title: 'A road in the autumn land', land: 'autumn', wx: 8, wy: 1, x: 47, y: 44 },
  { id: 'rmarsh', set: 'roads', title: 'A road over the marsh', land: 'marsh', wx: -4, wy: -3, x: 33, y: 46 },
  { id: 'rmtn', set: 'roads', title: 'A road in the mountains', land: 'mountain', wx: -1, wy: -4, x: 38, y: 32 },
  { id: 'rsea', set: 'roads', title: 'A road by the sea', land: 'sea', wx: 3, wy: 2, x: 40, y: 26 },
  { id: 'rdesert', set: 'roads', title: 'A road through the desert', land: 'desert', wx: 7, wy: -4, x: 43, y: 37 },
  { id: 'rcobble', set: 'roads', title: 'A village\'s cobbled street', land: 'forest', wx: 0, wy: 0, x: 37, y: 40 },
  { id: 'rdvillage', set: 'roads', title: 'Four roads meet in a desert village', land: 'desert', wx: 5, wy: -4, x: 39, y: 39 },
  { id: 'rcross', set: 'roads', title: 'A crossroads in the desert', land: 'desert', wx: 5, wy: 0, x: 29, y: 43 },
  { id: 'rmvillage', set: 'roads', title: 'A marsh village\'s street', land: 'marsh', wx: -3, wy: 4, x: 45, y: 32 },
  { id: 'rout', set: 'roads', title: 'The road out of a village', land: 'forest', wx: 0, wy: 0, x: 54, y: 47 },
  { id: 'rgate', set: 'roads', title: 'The road at the city\'s harbour wall', land: 'sea', wx: 0, wy: 3, x: 50, y: 44, city: true },
]

// The dungeon spots (round 3): a level of the room-and-corridor generator
// (systems/map.js) made from a seed, and where in it the view is centred:
// `start` (the way in and the first rooms), `big` (the largest room), `far`
// (the room farthest from the way in: the one with the door down), `lair`
// (the boss's hall). tools/scenery-lab/dungeon-view.js makes and draws them.
export const DUNGEON_SPOTS = [
  { id: 'd1start', set: 'dungeons', title: 'The keep (depth 1): the way in', dungeon: { depth: 1, seed: 11, at: 'start' } },
  { id: 'd1room', set: 'dungeons', title: 'The keep (depth 1): the largest room', dungeon: { depth: 1, seed: 11, at: 'big' } },
  { id: 'd2far', set: 'dungeons', title: 'The crypt (depth 2): rooms and corridors', dungeon: { depth: 2, seed: 23, at: 'far' } },
  { id: 'd3sand', set: 'dungeons', title: 'The sand halls (depth 3): the largest room', dungeon: { depth: 3, seed: 5, at: 'big' } },
  { id: 'd4lair', set: 'dungeons', title: 'The drowned crypt (depth 4): the lair', dungeon: { depth: 4, seed: 8, at: 'lair' } },
  { id: 'd5start', set: 'dungeons', title: 'The dragon\'s cave (depth 5): the way in', dungeon: { depth: 5, seed: 3, at: 'start' } },
  { id: 'd5mid', set: 'dungeons', title: 'The dragon\'s cave (depth 5): chambers and tunnels', dungeon: { depth: 5, seed: 3, at: 'mid' } },
  { id: 'd5lair', set: 'dungeons', title: 'The dragon\'s cave (depth 5): the hall', dungeon: { depth: 5, seed: 3, at: 'lair' } },
]

export const spotById = id => SPOTS.find(s => s.id === id) ?? DUNGEON_SPOTS.find(s => s.id === id) ?? null
// The spots of a round: 'woods' (round 1), 'mountains' (round 2, with the
// wood at a mountain's foot), 'dungeons' (round 3), 'ground' (round 4), 'village' (round 5), 'water' (round 6), 'bridges' (round 7), 'desert' (round 8), or 'all' (the open land).
export const SETS = ['woods', 'mountains', 'dungeons', 'ground', 'village', 'water', 'bridges', 'desert', 'roads']
export const spotsOf = set => (set === 'all' ? SPOTS : set === 'dungeons' ? DUNGEON_SPOTS : set === 'mountains' ? SPOTS.filter(s => s.set === 'mountains' || s.id === 'foothill') : set === 'woods' ? SPOTS.filter(s => !s.set) : set === 'ground' ? SPOTS.filter(s => s.set === 'ground' || GROUND_TOO.includes(s.id)) : set === 'village' ? SPOTS.filter(s => s.set === 'village' || s.id === 'village') : set === 'water' ? SPOTS.filter(s => s.set === 'water' || WATER_TOO.includes(s.id)) : set === 'bridges' ? SPOTS.filter(s => s.set === 'bridges' || BRIDGES_TOO.includes(s.id)) : set === 'desert' ? SPOTS.filter(s => s.set === 'desert' || DESERT_TOO.includes(s.id)) : set === 'roads' ? SPOTS.filter(s => s.set === 'roads' || ROADS_TOO.includes(s.id)) : [])
const ROADS_TOO = ['pass', 'hardpan', 'inn']
const GROUND_TOO = ['village', 'edge', 'marsh']
const WATER_TOO = ['marsh', 'coast', 'lake', 'fisher']
const BRIDGES_TOO = ['river', 'opensea']
const DESERT_TOO = ['oasis', 'mdesert', 'wadi']

// The gallery's two view sizes, in game pixels (a cell is 32).
export const SIZES = { desktop: { w: 1280, h: 720 }, phone: { w: 390, h: 700 } }

const isTree = n => typeof n === 'string' && (n.startsWith('ow_tree_') || n.startsWith('ow_deadtree_') || n.startsWith('ow_greytree_'))
const isPath = c => typeof c.skin === 'string' && (c.skin.startsWith('ow_dirt') || c.skin.startsWith('ow_path') || c.skin.startsWith('ow_road'))

// What a 40x22 view centred on (x, y) of a piece's cells holds.
export function viewStats(cells, x, y, w = 40, h = 22) {
  let trees = 0, paths = 0, open = 0, n = 0, left = 0, right = 0
  for (let j = y - (h >> 1); j < y + (h >> 1); j++) for (let i = x - (w >> 1); i < x + (w >> 1); i++) {
    const c = cells[j]?.[i]
    if (!c) continue
    n++
    if (isTree(c.overlay)) { trees++; if (i < x) left++; else right++ }
    else if (isPath(c)) paths++
    else if (!c.overlay) open++
  }
  return { trees: trees / n, paths: paths / n, open: open / n, lean: Math.abs(left - right) / Math.max(1, trees) }
}

// node tools/scenery-lab/spots.mjs --find [seed]
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('spots.mjs') && process.argv.includes('--find')) {
  const { generatePiece } = await import('../../renderer/wilds/piece.js')
  const { pieceBiome } = await import('../../renderer/wilds/layout.js')
  const seed = Number(process.argv[3] ?? SEED)
  const rows = []
  for (let wy = -3; wy <= 3; wy++) for (let wx = -4; wx <= 3; wx++) {
    const piece = generatePiece(seed, wx, wy)
    const land = pieceBiome(seed, wx, wy)
    let best = {}
    for (let y = SPOT_MARGIN; y < PIECE - SPOT_MARGIN; y += 3) for (let x = SPOT_MARGIN; x < PIECE - SPOT_MARGIN; x += 3) {
      const s = viewStats(piece.cells, x, y)
      const walk = piece.cells[y][x].tile === 1 || !piece.cells[y][x].overlay
      if (!walk) continue
      const score = { deep: s.trees, edge: s.trees > 0.25 && s.trees < 0.45 ? s.lean : 0, trail: s.paths > 0.03 ? s.trees + s.paths : 0 }
      for (const k of Object.keys(score)) if (!best[k] || score[k] > best[k].v) best[k] = { v: score[k], x, y, ...s }
    }
    rows.push({ wx, wy, land, cls: piece.cls, main: piece.main?.kind, ...Object.fromEntries(Object.entries(best).map(([k, b]) => [k, `${b.x},${b.y} t${b.trees.toFixed(2)} p${b.paths.toFixed(2)}`])) })
  }
  console.table(rows)
}
