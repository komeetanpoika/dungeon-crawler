// The scenery programme's ledger: every family of drawn tiles, when it was
// first drawn and last added to (from the repository's history), and when
// its round redid it (kept by hand below). The oldest family not yet redone
// is the next round's.
//
//   node tools/scenery-lab/ledger.mjs          a markdown table, oldest first
//
// A family is the tile files whose names match its pattern; a file belongs
// to the first family that claims it, and what no family claims is listed
// last so that a new kind of art is noticed.
import { execFileSync } from 'node:child_process'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// Redone: the date a round's look became the game's default (none has yet).
// `order` is the user's own order for the first three rounds; the rest go by age.
export const FAMILIES = [
  { id: 'forests', title: 'Forests: pines, autumn trees, small trees, bushes, stumps, dead and grey trees', order: 1, redone: '2026-12-06',
    match: /^(ow_tree_(pine|small|autumn|apple)|ow_bush|ow_deadtree|ow_greytree|ow_stump|ow_prop_stump|ow_prop_log|ow_mushroom|sc_(?!gr_|pk_|vl_|wt_))/ },
  { id: 'mountains', title: 'Mountains: rock mass, faces, rims, lone rocks', order: 2, redone: '2026-12-06', match: /^(ow_(mtn|outcrop|rock_|landmark_(spire|cairn))|sc_pk_)/ },
  { id: 'dungeons', title: 'Dungeons: walls, floors, doors, stairs, props', order: 3, redone: '2026-12-07', match: /^(tile_\d+|floor|wall|door|stairs?|dg_)/ },
  { id: 'ground', title: 'Plain ground of the green lands: grass, dirt, flowers', redone: '2026-12-07', match: /^(ow_(grass|dirt|deco_(flower|bloom|sprout)|patch|deco_crop)|sc_gr_)/ },
  { id: 'village', title: 'Village kit: houses, roofs, fences, wells, tents, ruins, props', redone: '2026-12-07', match: /^(ow_(house|roof|fence|well|tent|ruin|stall|prop_(?!fillet)|sign|beehive|brick|castle|cave_arch|statue|kiln|boat|deco_(firepit|skull|peat))|sc_vl_)/ },
  { id: 'water', title: 'Water: ponds, lakes, the sea, shores, mud, banks', redone: '2026-12-07', match: /^(ow_(water|pond|shore|mud|bank|lily|deco_reeds)|sc_wt_(?!shade|pile))/ },
  { id: 'desert', title: 'Desert: sand, dunes, hardpan and dry washes, tall cactus and palms by the washes and the water, trodden trails', redone: '2026-12-09', match: /^(ow_(sand|dune|hardpan|cactus|shrub|tree_palm|landmark_|deco_(drygrass|tumbleweed|bones|ribs|pottery)|pave_sand|path_sand|well_sand|brick_sand)|sc_ds_)/ },
  { id: 'roads', title: 'Roads and ways: gravel roads, paved only by a town (a village\'s setts, the stones thinning out along the road)', redone: '2026-12-09', match: /^(ow_(road|deco_road|cobble|stone_ground)|sc_rd_)/ },
  // The user, picking the water's look (2026-12-07): "the bridges building needs a revamp anyway ... make a
  // note to go through the bridges separately". A round of their own: how bridges are built (where they
  // run and how wide: wilds/features.js, terrain.js) and how they are drawn (wilds/bridge-art.js). The
  // shade and the piles of round 6 (sc_wt_shade_*, sc_wt_pile) are theirs to keep or redo.
  // Stage 2 (2026-12-09), the user's pick of three makes: "I like the stone bridge and the timber one. I feel
  // that some bridges should have rails". The deck tiles of bridge-art.js (ow_pier_*) are still what a cell
  // is named, and are drawn as sc_br_* by the look (data/scenery-bridges.js).
  { id: 'bridges', title: 'Bridges and piers: a road\'s in stone, a trail\'s in timber, rails on the longer ones; their shade', redone: '2026-12-09', match: /^(ow_(pier|prop_fillet)|sc_wt_(shade|pile)|sc_br_)/ },
  { id: 'city', title: 'The city', redone: null, match: /^(ow_city|ow_fountain|fx_city|ow_deco_city|ow_roof_slate2)/ },
  { id: 'interiors', title: 'House interiors', redone: null, match: /^(in_|int_|hi_)/ },
  { id: 'people', title: 'People and animals (not scenery)', redone: null, match: /^(tf_|npc_|ow_lalli)/ },
  { id: 'items', title: 'Items and icons (not scenery)', redone: null, match: /^(item_|icon_|ui_|gear_|wpn_)/ },
]

// every tile file's first commit date
export function tileDates() {
  const log = execFileSync('git', ['log', '--diff-filter=A', '--name-only', '--format=@%ad', '--date=short', '--', 'renderer/assets/tiles'], { cwd: REPO, maxBuffer: 64 << 20 }).toString()
  const dates = new Map()
  let day = null
  for (const line of log.split('\n')) {
    if (line.startsWith('@')) { day = line.slice(1); continue }
    if (!line.endsWith('.png')) continue
    const name = path.basename(line, '.png')
    // (the log runs newest first: the last date seen for a name is its first commit)
    dates.set(name, day)
  }
  return dates
}

export function ledger(dates = tileDates()) {
  const rows = FAMILIES.map(f => ({ ...f, n: 0, first: null, last: null }))
  const other = { id: 'other', title: 'Not in any family', n: 0, first: null, last: null, redone: null, names: [] }
  for (const [name, day] of dates) {
    const row = rows.find(r => r.match.test(name)) ?? other
    row.n++
    if (!row.first || day < row.first) row.first = day
    if (!row.last || day > row.last) row.last = day
    if (row === other && other.names.length < 12) other.names.push(name)
  }
  const live = rows.filter(r => r.n)
  // the user's order first, then the oldest
  live.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.first.localeCompare(b.first))
  return other.n ? [...live, other] : live
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = ledger()
  console.log('| # | Family | Tiles | First drawn | Last added to | Redone |')
  console.log('|---|---|---|---|---|---|')
  rows.forEach((r, i) => console.log(`| ${i + 1} | ${r.title}${r.names?.length ? ` (${r.names.join(', ')}${r.n > r.names.length ? ', …' : ''})` : ''} | ${r.n} | ${r.first} | ${r.last} | ${r.redone ?? 'no'} |`))
  const next = rows.find(r => !r.redone && r.id !== 'other' && r.id !== 'people' && r.id !== 'items')
  console.log(`\nNext: ${next?.title ?? 'nothing left'}`)
}
