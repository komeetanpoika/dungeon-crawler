// The Kalevanlinna map's kit: what its regions' chains of landmarks and their
// finds are laid from (docs: the design's "Landmarks (stage 1)"). Data only;
// the regions' builders lay it.
//
// A stamp is a picture of several cells: `{ w, h, rows, solid }`, rows from
// the north. A cell is
//   null                         the ground stays as it is, walkable
//   'skin'                       a prop laid over the ground, unwalkable when the stamp is solid
//   { skin, ground?, on?, solid? }  the exceptions: `ground` lays the skin as
//                                the cell's ground, `on` names the ground a prop
//                                stands on where that is the stamp's too, `solid`
//                                says for this cell what the stamp says for the rest
// One flag per stamp could not say a boulder with a walkable cleft, or a statue
// in the middle of its paving. stampSkins(stamp) lists the names a stamp uses.
//
// The mountain's three landmarks, each unlike the other two, each named as the town
// and the signposts name it: boulder (the split boulder), leaning (the leaning
// stone), slag (the slag heaps). (The marsh's and the strand's are places kept as
// pictures: data/monuments.js.) And the finds no landmark leads to:
//   mountain  hermit (a hut)
//   marsh     camp, graves, shrine, cutter (the peat cutter's hut), statue, each by
//             the end of a wrong turn: the Wilds' own small places (wilds/sites.js)
//             as they were left, no fire lit and nobody there
//
// The art is the Wilds' where it has the piece; tools/make-kaleva-tiles.mjs
// draws what it lacks (every `ow_kaleva_*`). The mountain's cairns lean on its
// lines the way to go (POINTERS, keyed by the way each leans on the screen); a row
// of its marker, the same thing upright, runs from each landmark towards the next.
// The marsh and the strand have neither.

const BOULDER = c => [0, 1, 2].map(r => `ow_kaleva_boulder_${c}${r}`)
const SLAG = cr => `ow_kaleva_slag_${cr}`
const stamp = (rows, solid = true) => ({ w: rows[0].length, h: rows.length, rows, solid })
// a hut of the Wilds' kit (stone walls, a blue roof), no door in it
const HUT = stamp([
  ['ow_roof_blue_l', 'ow_roof_blue_chim', 'ow_roof_blue_r'],
  ['ow_roof_blue_el', 'ow_roof_gable_gray', 'ow_roof_blue_er'],
  ['ow_house_wall_stone_l', 'ow_house_wall_stone', 'ow_house_wall_stone_r'],
])
// a statue in the middle of a round of green cobbles, and what stands at its foot
const GREEN = 'ow_cobble_green', PAVED = { skin: GREEN, ground: true, solid: false }
const statueWith = foot => stamp([
  [null, PAVED, PAVED, PAVED, null],
  [PAVED, PAVED, { skin: 'ow_statue_top', on: GREEN }, PAVED, PAVED],
  [PAVED, foot ? { skin: foot, on: GREEN } : PAVED, { skin: 'ow_statue', on: GREEN }, PAVED, PAVED],
  [PAVED, PAVED, PAVED, PAVED, PAVED],
  [null, PAVED, PAVED, PAVED, null],
])
// the pack's props in short: graves and crosses, the tiles of its two tents, a
// thing that lies there and is walked over
const GRAVE = n => `ow_prop_grave_${n}`, CROSS = n => `ow_prop_cross_${n}`
const GREY = cr => `ow_tent_${cr}`, TAN = cr => `ow_tent_tan_${cr}`, FLAT = skin => ({ skin, solid: false })

export const STAMPS = {
  // ---- the mountain ----
  // the cleft (column 2) is walked through
  boulder: stamp([0, 1, 2].map(r => [BOULDER(0)[r], BOULDER(1)[r], null, BOULDER(3)[r]])),
  // an old standing stone heeled over, its top to the west
  leaning: stamp([0, 1, 2].map(r => [`ow_kaleva_leaning_0${r}`, `ow_kaleva_leaning_1${r}`])),
  slag: stamp([
    [SLAG('00'), SLAG('10'), SLAG('20'), null, null],
    [SLAG('01'), SLAG('11'), SLAG('21'), SLAG('31'), SLAG('41')],
    [SLAG('02'), SLAG('12'), SLAG('22'), SLAG('32'), SLAG('42')],
  ]),
  // ---- the finds ----
  hermit: HUT,
  // ---- the marsh's five ----
  // two tents by a burnt-out fire
  camp: stamp([
    [GREY('00'), GREY('10'), null, null, null, null, TAN('00'), TAN('10'), null],
    [GREY('01'), GREY('11'), null, null, null, null, TAN('01'), TAN('11'), null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, 'ow_prop_barrel_1'],
    ['ow_prop_sack_1', null, null, null, 'ow_prop_campfire_cold', null, null, null, 'ow_prop_crate_2'],
    [null, null, FLAT('ow_prop_bedroll_0'), null, null, null, FLAT('ow_prop_bedroll_1'), null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, 'ow_prop_log', null, null, null, null, null],
  ]),
  graves: stamp([
    [null, null, null, null, CROSS(1), null, null, null, null],
    [CROSS(1), null, null, null, null, null, null, null, GRAVE(2)],
    [null, null, null, null, null, null, null, null, null],
    [GRAVE(0), null, CROSS(0), null, null, null, GRAVE(2), null, CROSS(0)],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, GRAVE(2), null, null, null, GRAVE(3), null, GRAVE(2)],
  ]),
  shrine: statueWith('ow_prop_pot'),
  cutter: HUT,
  statue: statueWith(null),
}

// A pointer by the compass way it leans on the screen: the mountain's lines run
// east-west (the `_l` picture leans west).
export const POINTERS = {
  mountain: { w: 'ow_kaleva_cairn_l', e: 'ow_kaleva_cairn_r' },
}
export const MARKER = { mountain: 'ow_kaleva_cairn' }

export const stampSkins = s => [...new Set(s.rows.flat().filter(c => c !== null).flatMap(c => typeof c === 'string' ? c : c.on ? [c.skin, c.on] : c.skin))]

// The strand's boulders as tiles of their own, for its entrance (strand-wood.js), which is
// painted in the tile editor: [tiles across, tiles down], each tile `stoneSkin`. All of
// one stops him. (tools/make-kaleva-tiles.mjs cuts them from the strand's sheet of things.)
export const STONES = { a: [3, 3], b: [3, 2], c: [3, 2], d: [2, 2] }
export const stoneSkin = (id, c, r) => `ow_kaleva_stone_${id}_${c}${r}`

// Art of the folder the Wilds never lays that a country lays itself, not
// the kit: the plain tiles of the dead wood, the marsh's trees and reeds and its
// walk of logs (data/scenery-kaleva.js), the strand's boulders.
export const DRESSING_SKINS = [...Object.entries(STONES).flatMap(([id, [w, h]]) => Array.from({ length: w * h }, (_, i) => stoneSkin(id, i % w, Math.floor(i / w)))),
  ...['kelo', 'bog', 'char'].flatMap(w => [`ow_deadtree_${w}`, `ow_deco_deadwood_${w}`]),
  'ow_tree_birch', 'ow_tree_bogpine', 'ow_tree_spruce', 'ow_deadtree_mire', 'ow_deadtree_wet', 'ow_deco_tallreed', 'ow_boards']

// What the map loads on top of the Wilds' tiles (wilds/terrain.js WILDS_SKINS):
// the new pictures and the dressing's.
export const KALEVA_SKINS = [
  ...Object.values(POINTERS).flatMap(p => Object.values(p)), ...Object.values(MARKER),
  ...['boulder', 'leaning', 'slag'].flatMap(n => stampSkins(STAMPS[n])),
  ...DRESSING_SKINS,
]
