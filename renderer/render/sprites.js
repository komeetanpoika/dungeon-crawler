import { WORN_TYPES } from '../systems/entities.js'
import { HERO_PART_TILES } from '../data/hero-parts.js'

export const SPRITES = {
  // tiles
  floor:        'tile_0000',
  floor_wood:   'custom_floor_wood',  // painted plank tile (tools/npc-placeholders.mjs) — no plank tile in the tileset
  wall:         'tile_0040',
  door:         'tile_0021',
  stairs_dn:    'tile_0056',
  stairs_up:    'tile_0057',
  treasure:     'tile_0063',
  shrine:       'tile_0064',
  column:       'tile_0075',  // crate — no pillar exists in tileset
  // characters
  dragon:       'creature_dragon',
  dragon_parts: 'dragon_boss_parts',
  player:       'tile_0084',           // legacy alias (menu art); stances use the four below
  player_base:        'tile_0088',     // bare adventurer — melee without the plate
  player_melee_heavy: 'tile_0097',     // plumed knight — melee in the Plated Armor
  player_ranged:      'tile_0112',     // hooded ranger
  player_magic:       'tile_0084',     // the purple wizard
  // Garb icons: the Archer's and the Mage's own figures stand in for the
  // coat and the robe; the Knight's Tabard has an icon of its own.
  garb_ranger:  'tile_0112',
  garb_robe:    'tile_0084',
  garb_plate:   'outfit_tabard',
  // Worn pieces (entities.js WORN_TYPES): an icon each, and the head, body
  // and feet overlays the hero is dressed in (render/hero-look.js). All of
  // them are built by tools/gear-art/build.mjs.
  ...Object.fromEntries(Object.keys(WORN_TYPES).map(key => [`gear_${key}`, `gear_${key}`])),
  ...Object.fromEntries(HERO_PART_TILES.map(name => [name, name])),
  guard:        'tile_0085',
  guard_alert:  'tile_0087',
  monster_weak:   'tile_0120',
  monster_medium: 'tile_0121',
  monster_strong: 'tile_0122',
  monster_boss:   'tile_0123',
  monster_mimic:  'tile_0092',
  cyclops:      'tile_0109',
  wizard:       'tile_0111',
  crab:         'tile_0110',
  // npcs — villagers rotate through three faces by spawn index (npc.js)
  npc_villager:   'tile_0098',
  npc_villager_2: 'tile_0086',
  npc_villager_3: 'tile_0099',
  npc_elder:      'tile_0100',
  npc_mouse:      'tile_0124',
  // animals from the CC0 Tiny Creatures pack (tools/extract-npc-sprites.mjs)
  npc_chicken:    'npc_chicken',
  npc_deer:       'npc_deer',
  npc_sheep:      'npc_sheep',
  npc_goat:       'npc_goat',
  npc_boar:       'npc_boar',
  npc_bear:       'npc_bear',
  item_meat:      'item_meat',     // drawn by tools/npc-placeholders.mjs
  item_lumber:      'item_lumber',       // placeholders drawn by tools/npc-placeholders.mjs
  item_deadwood:    'item_deadwood',     // placeholders drawn by tools/npc-placeholders.mjs
  item_meat_cooked: 'item_meat_cooked',
  item_clapper:     'item_clapper',      // placeholders drawn by tools/npc-placeholders.mjs
  item_fleece:      'item_fleece',       // placeholders drawn by tools/npc-placeholders.mjs
  // the Lalli tale (tools/make-lalli-tiles.mjs); its people's pictures load with the Wilds' tiles
  item_beer:        'item_beer',
  // the Sampo story's things (tools/make-sampo-tiles.mjs)
  item_sampo_sea: 'item_sampo_sea', item_sampo_mountain: 'item_sampo_mountain', item_sampo_marsh: 'item_sampo_marsh',
  item_pike_jaw: 'item_pike_jaw', item_sampo: 'item_sampo', item_herring: 'item_herring',
  item_sausage:     'item_sausage',
  // coin and what it buys (tools/make-coin-tiles.mjs)
  item_coin: 'item_coin', item_bread: 'item_bread', item_turnip: 'item_turnip',
  ow_stump:         'ow_stump',          // felled-tree cell overlay (systems/lumber.js)
  prop_campfire:    'prop_campfire',     // campfire entity (systems/campfire.js)
  prop_hearth_cold: 'prop_hearth_cold',  // placeholders drawn by tools/npc-placeholders.mjs
  prop_hearth_lit:  'prop_hearth_lit',
  // the copper mountain's braziers (tools/make-sampo-tiles.mjs): a fire on one is drawn as the lit bowl
  prop_brazier_cold: 'prop_brazier_cold', prop_brazier_lit: 'prop_brazier_lit',
  // a wall torch (the dungeons' dressing hangs it; render/canvas.js drawFixtures draws it again over the dark): the houses' own, loaded
  // from the start under its file name, as the interiors' tiles look it up later
  in_torch: 'in_torch',
  // floor variants
  sand:                'tile_0048',
  // props — civilisation gradient
  prop_table:          'tile_0072',
  prop_chair:          'tile_0073',
  prop_anvil:          'tile_0074',
  prop_barrel:         'tile_0082',
  prop_pipe_dry:       'tile_0007',
  prop_pipe_flow:      'tile_0008',
  prop_gargoyle_dry:   'tile_0019',
  prop_gargoyle_flow:  'tile_0020',
  // Cleaned copies of tile_0031/0032 (tan floor strip erased) so basins sit
  // on grass at overworld gates; identical on the tan dungeon floors.
  prop_fountain_empty: 'ow_fountain_basin_empty',
  prop_fountain_full:  'ow_fountain_basin_full',
  prop_gravestone:     'tile_0065',
  prop_grave:          'tile_0066',
  prop_drain_empty:    'tile_0043',
  prop_drain_liquid:   'tile_0044',
  // staircase passages
  stair:       'tile_0039',
  stair_left:  'tile_0036',
  stair_mid:   'tile_0037',
  stair_right: 'tile_0038',
  trap:         'tile_0073',
  puzzle:       'tile_0072',
  // items
  weapon_dagger:    'tile_0103',
  weapon_hatchet:   'tile_0119',   // single-bit axe; the chopping starter
  weapon_sword:     'tile_0104',
  weapon_longsword: 'tile_0106',
  weapon_axe:       'tile_0118',
  weapon_club:      'tile_0107',
  weapon_pick:      'tile_0117',
  weapon_flute:     'weapon_flute',       // the piper's flute (tools/make-lalli-tiles.mjs)
  weapon_lalli_axe: 'weapon_lalli_axe',
  weapon_maunonmiekka: 'weapon_maunonmiekka',   // 24px custom art (from the miekka drawing)
  weapon_ukonvasara: 'weapon_ukonvasara',   // Ukko's hammer — its own tile (tools/make-ukonvasara-tile.mjs)
  weapon_shortbow:  'weapon_shortbow',    // custom art — tileset has no bow
  weapon_longbow:   'weapon_longbow',     // custom art — tileset has no bow
  // The rest of the ranged roster and the ammo icons (tools/make-ranged-tiles.mjs):
  // the two extra bows recolour the shortbow/longbow art, the crossbow, sling
  // and pouches are drawn from pixel maps.
  weapon_hunterbow: 'weapon_hunterbow',
  weapon_splitbow:  'weapon_splitbow',
  weapon_tervajousi: 'weapon_tervajousi',   // Tervahauta's reward — longbow shape recoloured tar-brown
  weapon_crossbow:  'weapon_crossbow',
  weapon_sling:     'weapon_sling',
  weapon_sparkwand: 'tile_0130',
  weapon_stormwand: 'tile_0129',
  weapon_firewand:  'weapon_firewand',    // tile_0129 recoloured with an orange tip (tools/make-firewand-tile.mjs)
  // One wand shape per silhouette, told apart by the tip colour, like the firewand.
  weapon_frostwand:   'weapon_frostwand',
  weapon_bramblewand: 'weapon_bramblewand',
  weapon_blinkwand:   'weapon_blinkwand',
  // Shields (offhand only): the round buckler and the tall kite shield.
  weapon_buckler: 'tile_0102',
  weapon_kite:    'tile_0101',
  // The wider armoury (tools/gear-art/arms.mjs draws all but the spear,
  // which is the pack's own): blades, bows, wands, shields.
  weapon_spear:      'tile_0131',
  weapon_rapier:     'weapon_rapier',
  weapon_maul:       'weapon_maul',
  weapon_whip:       'weapon_whip',
  weapon_fang:       'weapon_fang',
  weapon_rimeblade:  'weapon_rimeblade',
  weapon_scythe:     'weapon_scythe',
  weapon_leechblade: 'weapon_leechblade',
  weapon_blowpipe:   'weapon_blowpipe',
  weapon_ricochet:   'weapon_ricochet',
  weapon_hawkbow:    'weapon_hawkbow',
  weapon_repeater:   'weapon_repeater',
  weapon_bolas:      'weapon_bolas',
  weapon_siphonwand:   'weapon_siphonwand',
  weapon_swapwand:     'weapon_swapwand',
  weapon_undertowwand: 'weapon_undertowwand',
  weapon_wardwand:     'weapon_wardwand',
  weapon_sleepwand:    'weapon_sleepwand',
  weapon_spiked: 'weapon_spiked',
  weapon_mirror: 'weapon_mirror',
  weapon_tower:  'weapon_tower',
  weapon_targe:  'weapon_targe',
  item_arrows:      'item_arrows',        // ammo icons — the pool floats and the HUD tool slot
  item_bolts:       'item_bolts',
  item_stones:      'item_stones',
  potion:           'tile_0116',
  // PvP 2b buff icons (the spots and the HUD row): Haste a pale draught,
  // Might a war axe, Ward a kite shield, Ember the fire wand, Venom a green one.
  buff_haste:       'tile_0113',
  buff_might:       'tile_0118',
  buff_ward:        'tile_0101',
  buff_ember:       'weapon_firewand',
  buff_venom:       'tile_0114',
  // door animation frames (0 = closed … 3 = open)
  door_0: 'tile_0009',
  door_1: 'tile_0021',
  door_2: 'tile_0033',
  door_3: 'tile_0045',
  // chest animation frames (0 = closed, 1 = half-open, 2 = fully open)
  chest_0: 'tile_0089',
  chest_1: 'tile_0090',
  chest_2: 'tile_0091',
}

export async function loadSprites(extraNames = []) {
  // Ruleset-referenced tiles are loaded under their own file name so
  // cell.skin (a file name) resolves directly in the sprites map.
  const entries = { ...SPRITES }
  for (const name of extraNames) if (!(name in entries)) entries[name] = name
  const loaded = {}
  await loadAll(loaded, Object.entries(entries))
  return loaded
}

// The tile sheet the web server packs (server/tile-sheet.js): one request for
// every 16×16 tile, where a file each cost the browser seconds. Null under
// Electron (file://), from a static host that builds none, or when it fails to
// load; every tile is then fetched as its own file. Asked for once a session.
let sheetPromise = null
export const tileSheet = () => sheetPromise ??= fetchTileSheet().catch(() => null)

async function fetchTileSheet() {
  if (typeof document === 'undefined' || typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return null
  const r = await fetch('./assets/tile-sheet.json')
  if (!r.ok) return null
  const { version, size, columns, names } = await r.json()
  const image = new Image()
  await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = `./assets/tile-sheet.png?v=${version}` })
  return { image, size, columns, at: new Map(names.map((name, i) => [name, i])), makeCanvas: cpuCanvas }
}

// A canvas kept in the page's own memory, not on the graphics card
// (willReadFrequently). For small pictures made once and drawn many times: a
// tile each on the card is thousands of textures, seconds of its time when
// the Wilds are entered, and all of them blank for good when a phone's
// browser loses its graphics process.
export function cpuCanvas(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  canvas.getContext('2d', { willReadFrequently: true })   // (whoever asks for its context later gets this one)
  return canvas
}

// Give `key` its own canvas cut from the tile's cell of the sheet; false when the sheet lacks it.
function cutFromSheet(loaded, key, name, sheet) {
  const i = sheet.at.get(name)
  if (i === undefined) return false
  const s = sheet.size, canvas = sheet.makeCanvas(s, s)
  canvas.getContext('2d').drawImage(sheet.image, (i % sheet.columns) * s, Math.floor(i / sheet.columns) * s, s, s, 0, 0, s, s)
  loaded[key] = canvas
  return true
}

// Pictures asked for at once. Electron over file:// refuses some of a burst of
// thousands, so the loads go through a small pool instead.
export const LOAD_AT_ONCE = 64
// `sheet` is a tile sheet, a promise of one, or null for none (tests).
export async function loadAll(loaded, pairs, makeImage, sheet = tileSheet()) {
  const cut = await sheet
  if (cut) pairs = pairs.filter(([key, name]) => !cutFromSheet(loaded, key, name, cut))
  let next = 0
  const worker = async () => {
    while (next < pairs.length) { const [key, name] = pairs[next++]; await loadOne(loaded, key, name, makeImage) }
  }
  await Promise.all(Array.from({ length: Math.min(LOAD_AT_ONCE, pairs.length) }, worker))
}

// A failed load is tried at once, then again after a short wait (outside the
// burst), before the tile is given up for the session.
export const loadOne = (loaded, key, name, makeImage = () => new Image()) => new Promise(resolve => {
  let tries = 0
  const attempt = () => {
    const img = makeImage()
    img.onload = () => { loaded[key] = img; resolve() }
    img.onerror = () => {
      tries++
      if (tries === 1) return attempt()
      if (tries === 2) { setTimeout(attempt, 100 * tries); return }
      console.warn(`Missing sprite: ${name}`); resolve()
    }
    img.src = `./assets/tiles/${name}.png`
  }
  attempt()
})

// The file names in `names` that `loaded` has no picture for yet.
export const missingSprites = (loaded, names) => [...new Set(names)].filter(name => !(name in loaded))

// Add tiles, by file name, to a set already loaded: a mode's own tiles when
// that mode is first entered (the Wilds), so the title does not wait for them.
export async function loadMoreSprites(loaded, names, makeImage, sheet) {
  await loadAll(loaded, missingSprites(loaded, names).map(name => [name, name]), makeImage, sheet)
  return loaded
}
