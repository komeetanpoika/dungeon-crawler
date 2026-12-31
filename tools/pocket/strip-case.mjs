// A region's entrance (renderer/pocket/strip.js) as a case for the tile editor's
// Build tab, and a painted case as an entrance again. The command that opens and
// takes them back is strip.mjs.
//
// The case shows the entrance as the game will: its scenery is scattered by the
// same cells. It carries the strip it was made from (`from`), so that what was
// painted can be told: the cells that are not as they were. Only those are laid,
// on the strip as it is by then.
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { KALEVA_SEED } from '../../renderer/pocket/kaleva.js'
import { KALEVA_SKINS, STONES, stoneSkin } from '../../renderer/pocket/kaleva-kit.js'
import { WILDS_SKINS } from '../../renderer/wilds/terrain.js'
import { splitTone } from '../../renderer/data/kaleva-tones.js'
import { DEFAULT_LOOK } from '../../renderer/data/scenery.js'
import { JOIN, makeStrip, stripCell } from '../../renderer/pocket/strip.js'
import { STRAND } from '../../renderer/pocket/plan-strand.js'

// The tiles the game has on this map, and of those the ones on offer, kind by
// kind: no edges or banks, which the game draws itself, nothing of the city's,
// nothing that burns. Moss and peat, and the strand's dry sand, wet sand and
// heather, are tiles of their own names (kaleva-land.js groundName), made from the
// plain ones. First a region's `OWN`: at the strand also the city's pale sand, and
// the strand's boulders.
const LOADED = new Set([...WILDS_SKINS, ...KALEVA_SKINS]), MOSS = ['ow_grass_0~m', ...[0, 1, 2, 3].map(i => `ow_dirt_${i}~p`)]
const IN_TONE = { m: /^ow_grass_\d$/, p: /^ow_dirt_\d$/, dry: /^ow_sand_0$/, wet: /^ow_sand_flat$/, shoal: /^ow_sand_flat$/, heath: /^ow_grass_[0-2]$/ }
const OWN = {
  mountain: MOSS, marsh: MOSS,
  strand: ['ow_sand_0~dry', 'ow_sand_flat~wet', 'ow_sand_flat~shoal', 'ow_grass_0~heath', ...[...LOADED].filter(n => /^ow_sand_ripple_/.test(n)).sort(),
    ...Object.entries(STONES).flatMap(([id, [w, h]]) => Array.from({ length: w * h }, (_, i) => stoneSkin(id, i % w, Math.floor(i / w))))],
}
export const loads = name => { const { skin, tone } = splitTone(name); return LOADED.has(skin) && (tone === null || !!IN_TONE[tone]?.test(skin)) }
const OFFER = [
  /^ow_grass_\d$/, /^ow_dirt_\d$/, /^ow_mtn_ground/, /^ow_water_\d$/,
  /^ow_mtn_lat_0_0$/,
  /^ow_tree_(pine|autumn)/, /^ow_tree_(small|apple)/, /^ow_(deadtree|greytree)/, /^ow_bush/,
  /^ow_(mtn_rock_\d|rock_gray)/, /^ow_deco_(flower|bloom|reeds|drygrass|bones|skull|firepit|peat)/, /^ow_(mushroom|stump|lily)/,
  /^ow_pier_log/, /^ow_kaleva_(cairn|pole)/,
  /^ow_tent/, /^ow_prop_(campfire_cold|bedroll|log|woodpile|stump|sack|barrel|crate|bucket|pot$|cart|hay)/,
  /^ow_prop_(grave|cross|mound|milestone)/, /^ow_(ruin|statue|landmark_cairn)/, /^ow_fence/,
]
const onOffer = (region, own) => {
  const offered = OFFER.flatMap(kind => [...LOADED].filter(n => kind.test(n)).sort())
  return [...new Set([...OWN[region], ...offered, ...own.filter(loads)])]
}

// how deep in the editor's view opens: on the way in, past the switch
const START = 24
const WHERE = { N: 'at the top', S: 'at the bottom', W: 'on the left' }
const DRAWN = 'Banks, the mountain\'s edge and the ragged rim of moss and peat the game draws itself. '
const DRAWS = { strand: `Banks, the waterline and the edges of sand and heather the game draws itself. Water from row ${STRAND.entrance.own} on is the strand's deep sea; its shallows, a tile of their own, are waded through. ` }
const NOTE = (region, side) => `the ${region}'s entrance. The last ${JOIN} ${side === 'W' ? 'columns' : 'rows'} (${WHERE[side]}) belong to the land behind and come back as they were. `
  + 'Base is the ground, overlay what stands on it. A tall tree is two tiles, its top and its trunk below it. '
  + (DRAWS[region] ?? DRAWN)
  + `Done: close the editor, then npm run entrance -- take ${region} --play`

export function stripToCase(strip) {
  const T = kalevaMouth(strip.region), { X, Y } = T.toOutside(strip.x, strip.y)
  const mid = T.cell(Math.round((T.mouth.a0 + T.mouth.a1) / 2), START)
  const layer = of => Array.from({ length: strip.h }, (_, y) => Array.from({ length: strip.w }, (_, x) => of(stripCell(strip, x, y))))
  return {
    w: strip.w, h: strip.h,
    base: layer(c => c?.ground ?? null),
    overlay: layer(c => c?.prop ?? null),
    props: layer(c => typeof c?.open === 'boolean' ? { collision: c.open ? 'walkable' : 'wall' } : null),
    note: NOTE(strip.region, T.side), look: DEFAULT_LOOK, world: { offX: X, offY: Y, seed: KALEVA_SEED },
    start: { x: mid.x - strip.x, y: mid.y - strip.y }, fixed: true, palette: onOffer(strip.region, strip.names), from: strip,
  }
}

const caseCell = (kase, x, y) => {
  const ground = kase.base[y][x] ?? null, prop = kase.overlay[y][x] ?? null, { collision } = kase.props[y][x] ?? {}
  return collision === 'wall' || collision === 'walkable' ? { ground, prop, open: collision === 'walkable' } : { ground, prop }
}

// The cells of a case that were painted since it was made, [{ x, y }].
export function paintedCells({ from, ...kase }) {
  const out = [], none = { ground: null, prop: null }
  for (let y = 0; y < from.h; y++) for (let x = 0; x < from.w; x++) {
    const is = caseCell(kase, x, y), was = stripCell(from, x, y) ?? none
    if (is.ground !== was.ground || is.prop !== was.prop || is.open !== was.open) out.push({ x, y })
  }
  return out
}

// `strip` with what was painted laid on it. What lies off the field is nobody's
// and stays empty.
export function caseToStrip(kase, strip) {
  const T = kalevaMouth(strip.region), painted = new Set(paintedCells(kase).map(({ x, y }) => y * strip.w + x))
  return makeStrip(strip.region, (x, y) => !T.inField(strip.x + x, strip.y + y) ? null : painted.has(y * strip.w + x) ? caseCell(kase, x, y) : stripCell(strip, x, y))
}
