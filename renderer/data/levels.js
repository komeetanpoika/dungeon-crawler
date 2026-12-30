import { TILE } from '../systems/entities.js'

// Single source of truth for template character → meaning. Consumed by
// placeTemplate (game) and the editor's Build-tab palette. Adding a new symbol
// here is all that's needed for both sides to pick it up.
//   kind 'tile'  → sets map cell tile (walls get no roomId; everything else does)
//   kind 'spawn' → cell becomes FLOOR + roomId; pushes a spawn.
//     roomScoped: include roomId on the spawn (monsters yes; items/doors no)
//     single:     at most one spawn total across ALL `single` entries combined
//                 (placeTemplate tracks one shared flag, not one per symbol) —
//                 e.g. a 'B'/'Q' block scans 'B' before 'Q' and drops 'Q'
// color/icon drive the editor palette + canvas; the game ignores them.
export const TEMPLATE_LEGEND = {
  '#': { label: 'Wall',     kind: 'tile',  tile: TILE.WALL,     color: '#3a3a44' },
  '.': { label: 'Floor',    kind: 'tile',  tile: TILE.FLOOR,    color: '#23232f' },
  'C': { label: 'Column',   kind: 'tile',  tile: TILE.COLUMN,   color: '#5a5a6a' },
  'T': { label: 'Treasure', kind: 'tile',  tile: TILE.TREASURE, color: '#b89030', icon: '◆' },
  'S': { label: 'Shrine',   kind: 'tile',  tile: TILE.SHRINE,   color: '#3a6a8a', icon: '⛨' },
  'X': { label: 'Snare',    kind: 'tile',  tile: TILE.SNARE,    color: '#7a3a3a', icon: '※' },
  'L': { label: 'Door',     kind: 'spawn', spawn: 'door',        roomScoped: false, color: '#8a6a3a', icon: '⌷' },
  'W': { label: 'Weapon',   kind: 'spawn', spawn: 'weapon',      roomScoped: false, color: '#3a8a6a', icon: '⚔' },
  'P': { label: 'Potion',   kind: 'spawn', spawn: 'potion',      roomScoped: false, color: '#8a3a8a', icon: '⚗' },
  'D': { label: 'Dragon',   kind: 'spawn', spawn: 'dragon',      roomScoped: true,  isBoss: true, color: '#a33333', icon: '🐉' },
  // Monsteri (a registry monster, data/monsters/monsteri.json) took the plain
  // dragon's place in DRAGON_LAIR; 'D' stays so a template can still ask for one.
  'M': { label: 'Monsteri', kind: 'spawn', spawn: 'monsteri',    roomScoped: true,  isBoss: true, color: '#cd8476', icon: '👹' },
  'B': { label: 'Boss',     kind: 'spawn', spawn: 'dragon_boss', roomScoped: true, single: true, isBoss: true, color: '#cc2222', icon: '🐲' },
  'Q': { label: 'Boss (pixel)', kind: 'spawn', spawn: 'dragon_boss_pixel', roomScoped: true, single: true, isBoss: true, color: '#cc7722', icon: '🟧' },
  'R': { label: 'Crab',     kind: 'spawn', spawn: 'crab',        roomScoped: false, isBoss: true, color: '#c87a3a', icon: '🦀' },
  'Z': { label: 'Wizard',   kind: 'spawn', spawn: 'wizard',      roomScoped: false, isBoss: true, color: '#6a3a8a', icon: '🧙' },
}

export const TEMPLATES = {
  DRAGON_LAIR: {
    tiles: [
      '########################',
      '##.....##########.....##',
      '#.......########.......#',
      '##.....##########.....##',
      '###...####.....####...##',
      '######.####...####.#####',
      '#######.##.....##.######',
      '########.........#######',
      '#########.......########',
      '##########.#############',
      '######................##',
      '####..................##',
      '###...................##',
      '##.....M...............#',
      '##...C...X...C.........#',
      '##.....................#',
      '###...................##',
      '####................####',
      '#########......#########',
      '########################',
    ],
    width: 24, height: 20,
  },
  SHRINE: {
    tiles: [
      '#######',
      '#.....#',
      '#..S..#',
      '#.....#',
      '#######',
    ],
    width: 7, height: 5,
  },
  VAULT: {
    tiles: [
      '#########',
      '#.......#',
      '#.W.W.W.#',
      '#.......#',
      '#########',
    ],
    width: 9, height: 5,
  },
  ARMORY: {
    tiles: [
      '##########',
      '#..W..W..#',
      '#........#',
      '#..####..#',
      '#..W..W..#',
      '##########',
    ],
    width: 10, height: 6,
  },
  GATEHOUSE: {
    tiles: [
      '###########',
      '#.W.W...W.#',
      '#.........#',
      '#####L#####',
      '#.........#',
      '#.........#',
      '#.........#',
      '###########',
    ],
    width: 11, height: 8,
  },
  INFIRMARY: {
    tiles: [
      '#########',
      '#.......#',
      '#.P...P.#',
      '#.......#',
      '#.P...P.#',
      '#.......#',
      '#########',
    ],
    width: 9, height: 7,
  },
  GREAT_LAIR: {
    tiles: [
      '##########################',
      '##......................##',
      '#........................#',
      '#..........TT............#',
      '#..........BB............#',
      '#..........BB............#',
      '#........................#',
      '#........................#',
      '#........................#',
      '#........................#',
      '#........................#',
      '#........................#',
      '#........................#',
      '#........................#',
      '##......................##',
      '##########################',
    ],
    width: 26, height: 16,
  },
  CRAB_LAIR: {
    tiles: [
      '###########',
      '#.........#',
      '#.........#',
      '#....R....#',
      '#.........#',
      '#.........#',
      '###########',
    ],
    width: 11, height: 7,
  },
  WIZARD_SANCTUM: {
    tiles: [
      '#############',
      '#...........#',
      '#.C.......C.#',
      '#.....Z.....#',
      '#.C.......C.#',
      '#...........#',
      '#############',
    ],
    width: 13, height: 7,
  },
}

// Loot tier (1-4) per depth: the difficulty rung systems/loot.js rolls chest
// contents on. Two unrelated depth scales feed that roll — dungeon and cave
// levels 1-5, and the Adventure open maps 7-18 — and a bare depth comparison
// cannot tell them apart, which is how the Clearings (depth 7, the first map
// of a run) came to roll the same pools as the last one. This table is what
// puts both scales on one ladder, chosen so a map's caves land on the same
// rung as its surface: the Clearings' caves are depths 1-2, and all three are
// tier 1. Depths with no row here (19, house interiors) fall back to tier 1.
const LOOT_TIERS = {
  0: 1,                                             // debug arena
  1: 1, 2: 1, 3: 2, 4: 3, 5: 4,                     // Dungeon Rush / the caves
  6: 2,                                             // castle sandbox
  7: 1, 8: 1, 9: 1, 10: 2,                          // Clearings + the leap maps
  11: 1, 12: 2, 13: 2, 14: 3, 15: 3, 16: 3, 17: 4, 18: 4,   // the Adventure chain
  20: 1,                                            // the Wilds surface (each piece rolls on its own toughness)
}

// `kind`: what sort of place a depth is. It names the kit its walls and floors
// are dressed in (data/dungeon-kits.js) and what the place holds and does
// (systems/dungeon-features.js lays it out, systems/dungeon-mechanics.js runs
// it): a keep's spike plates (`spikes`: bands) and mimics (`mimics`: the share
// of its chests), a crypt's tombs (`tombs`; `restless`: the share that hold the
// dead) and its dead that rise, a cavern's loose roof (`rockfalls`), glow
// crystals (`crystals`) and bats (`flocks`). The old trap and puzzle markers
// did nothing and are no longer strewn about these depths (their densities
// are 0); `caves`: cut as natural caves (systems/cavegen.js).
export const LEVEL_CONFIG = [
  { depth: 0, mapW: 26, mapH: 18, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] },
  { depth: 1, kind: 'keep',   spikes: 3, mimics: 0.12, mapW: 50, mapH: 32, staircaseWidth: 1, guardCount: 2, monsterDensity: 0,     trapDensity: 0, puzzleDensity: 0, weaponDensity: 0.012, potionDensity: 0.008, landmark: 'CRAB_LAIR',      weapons: ['dagger'] },
  { depth: 2, kind: 'crypt',  tombs: 6, restless: 0.35, props: ['prop_gravestone', 'prop_grave'], mapW: 64, mapH: 40, staircaseWidth: 1, guardCount: 3, monsterDensity: 0,     trapDensity: 0, puzzleDensity: 0, weaponDensity: 0.012, potionDensity: 0.008, landmark: 'WIZARD_SANCTUM',  weapons: ['dagger', 'sword'] },
  { depth: 3, kind: 'keep',   spikes: 8, mimics: 0.2, props: ['prop_barrel', 'prop_anvil', 'prop_table'], mapW: 80, mapH: 50, staircaseWidth: 1, guardCount: 5, monsterDensity: 0.006, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0.012, potionDensity: 0.008, landmark: null,             weapons: ['sword', 'longsword'], cyclopsArena: true },
  { depth: 4, kind: 'crypt',  tombs: 10, restless: 0.45, variantPool: ['medium', 'medium', 'weak'], mapW: 80, mapH: 50, staircaseWidth: 1, guardCount: 7, monsterDensity: 0.010, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0.012, potionDensity: 0.008, landmark: 'DRAGON_LAIR',    weapons: ['longsword', 'axe'] },
  // (the cave is twice the floor of the level it replaced: its densities are halved to hold as much)
  { depth: 5, kind: 'cavern', rockfalls: 12, crystals: 6, flocks: 4, variantPool: ['strong', 'strong', 'weak'], props: [], mapW: 104, mapH: 64, caves: true, staircaseWidth: 1, guardCount: 4, monsterDensity: 0.004, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0.005, potionDensity: 0.006, landmark: 'GREAT_LAIR',     weapons: ['longsword', 'axe'] },
  // Depth 6 — cheat-only sandbox for the derived 'castle' ruleset (not part of the 1..5 run).
  { depth: 6, mapW: 180, mapH: 116, staircaseWidth: 1, guardCount: 2, monsterDensity: 0, trapDensity: 0.03, puzzleDensity: 0.01, weaponDensity: 0.012, potionDensity: 0.008, landmark: null, weapons: ['dagger'] },
  // Depths 7-18 — the Adventure chain of static open maps (7, 11-18
  // forest/desert/sea; 8-10 the leap maps) (see open-maps.js). Dimensions
  // come from the map data; densities are moot: buildOpenMap spawns only
  // chests. Each depth here also enables the level<N> cheat.
  ...Array.from({ length: 12 }, (_, i) => (
    { depth: 7 + i, mapW: 120, mapH: 80, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] }
  )),
  // Depth 20 — the Wilds (renderer/wilds/): an endless generated surface
  // played through a 240x240 window. Densities are moot (the pieces carry
  // their own spawns); the row enables the level20 cheat.
  { depth: 20, mapW: 240, mapH: 240, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] },
  // Depth 21 — the pocket test map (renderer/pocket/): a small outside whose
  // desert opens into a far bigger inside. The row enables the level21 cheat.
  { depth: 21, mapW: 240, mapH: 240, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] },
  // Depth 22 — the mirage, the pocket's second test map (renderer/pocket/mirage.js):
  // a desert with an open edge and a far bigger deep. The row enables level22.
  { depth: 22, mapW: 240, mapH: 240, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] },
  // Depth 23 — the Kalevanlinna map, the pocket's third test map (renderer/pocket/kaleva.js):
  // the walled city with three regions round it, each opening onto a deep. The row enables level23.
  { depth: 23, mapW: 240, mapH: 240, staircaseWidth: 1, guardCount: 0, monsterDensity: 0, trapDensity: 0, puzzleDensity: 0, weaponDensity: 0, potionDensity: 0, landmark: null, weapons: ['dagger'] },
].map(c => ({ ...c, lootTier: LOOT_TIERS[c.depth] ?? 1 }))

export const DEPTH_THEMES = [
  {
    depths: [1, 2],
    floorTile: 'floor',
    ruleset: 'catacombs',
    bgColor:  '#12121e',
    tint:     null,
    fogAlpha: 0.65,
    props: { room: ['prop_table', 'prop_chair', 'prop_anvil', 'prop_barrel'] },
  },
  {
    depths: [3],
    floorTile: 'sand',
    bgColor:  '#1a1206',
    tint:     'rgba(40,20,0,0.2)',
    fogAlpha: 0.65,
    props: { room: ['prop_gravestone', 'prop_anvil'] },
  },
  {
    depths: [4],
    floorTile: 'floor',
    bgColor:  '#07070f',
    tint:     'rgba(0,0,20,0.35)',
    fogAlpha: 0.80,
    props: { room: ['prop_gravestone', 'prop_grave'] },
  },
  {
    depths: [0, 5],
    floorTile: 'floor',
    bgColor:  '#0a0406',
    tint:     'rgba(60,10,0,0.35)',
    fogAlpha: 0.80,
    props: { room: ['prop_gravestone', 'prop_grave'] },
  },
  {
    depths: [6],
    floorTile: 'floor',
    ruleset: 'castle',
    bgColor:  '#141008',
    tint:     null,
    fogAlpha: 0.65,
    props: { room: [] },   // ruleset has overlays, so scattered props are skipped anyway
  },
  // Adventure maps carry their own art (no ruleset, decorateMap no-ops);
  // backgrounds follow the biome: forest 7-12 (Clearings, the three leap
  // maps, River Split, Mountain Pass), desert 13-15, sea 16-18.
  {
    depths: [7, 8, 9, 10, 11, 12, 20, 21, 22, 23],   // 20: the Wilds, 21 to 23: the pocket test maps
    floorTile: 'floor',
    bgColor:  '#0a1208',
    tint:     null,
    fogAlpha: 0.65,
    props: { room: [] },
  },
  {
    depths: [13, 14, 15],
    floorTile: 'floor',
    bgColor:  '#171006',
    tint:     null,
    fogAlpha: 0.65,
    props: { room: [] },
  },
  {
    depths: [16, 17, 18],
    floorTile: 'floor',
    bgColor:  '#061018',
    tint:     null,
    fogAlpha: 0.65,
    props: { room: [] },
  },
  // House interiors (systems/houses.js, INTERIOR_DEPTH = 19): built by
  // renderer/interior/, which hands each house its own version's theme; this
  // one is the fallback.
  {
    depths: [19],
    floorTile: 'floor_wood',
    bgColor:  '#120c06',
    tint:     null,
    fogAlpha: 0.55,
    props: { room: [] },
  },
]

export const FINAL_DEPTH = 5

// The overworld reuses the depth-6 slot, which already exists as a castle-ruleset
// sandbox and already has a DEPTH_THEMES entry naming `ruleset: 'castle'`.
// Since the mode split it is cheat-only (level6); Adventure is the main game.
export const OVERWORLD_DEPTH = 6

// Adventure — the static open world (Clearings), the game's main mode.
// Dungeon Rush is the classic depth 1-5 descent.
export const ADVENTURE_DEPTH = 7

// The Wilds — the endless generated world (renderer/wilds/). Depth 19 is the
// house interiors.
export const WILDS_DEPTH = 20

// The pocket test map (renderer/pocket/): cheat-only (pocket, level21), never saved.
export const POCKET_DEPTH = 21
// Its second test map, the mirage (renderer/pocket/mirage.js): cheat-only
// (mirage, level22), never saved. Both are run mode 'pocket'.
export const MIRAGE_DEPTH = 22
// Its third, the Kalevanlinna map (renderer/pocket/kaleva.js): cheat-only
// (kaleva, level23), never saved.
export const KALEVA_DEPTH = 23
export const isPocketDepth = depth => depth === POCKET_DEPTH || depth === MIRAGE_DEPTH || depth === KALEVA_DEPTH
