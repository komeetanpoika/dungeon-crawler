// Scenery: the pictures and the looks (renderer/scenery/place.js works out
// where things stand, render/tile-layer.js bakes them).
//
// A picture is rows of 16x16 tiles, top row first (null for an empty
// square), and the art pixel of it that stands on the ground. Composing
// pictures from tiles keeps every file on disk one size, so the web build's
// tile sheet carries them all.
//
// A look is { cover, recipes }. recipes[tileName] is
//   { items: [spec, ...], when?: (near, name) => bool }   or an array of
//     those, the first whose `when` holds being used (none: today's tile);
//   { partOf: tileName, alone?: recipe }   a tile drawn by the recipe of the
//     cell below it when that cell holds `partOf` (a tall tree's top), and
//     standing alone drawn by `alone`, or as today.
// A spec is { pics, n: [min, max], dx: [lo, hi], dy: [lo, hi], flip?,
// chance?, under? }: how many pictures, which, and how far (art pixels) the
// foot may stand from the middle of the cell's bottom row. `under` lays the
// picture on the ground, below everything else.
// cover: 'front' draws people over all scenery; 'ghost' lets whoever stands
// behind a crown show through it.
export const PICTURES = {
  pine: { tiles: [['ow_tree_pine_top'], ['ow_tree_pine_trunk']], foot: [8, 31] },
}

export const LOOKS = {
  // the game as it was: no recipe, every cell its own tile
  today: { cover: 'front', recipes: {} },
  // the title screen's wood: the same pine, two or three to a tree cell, off the grid
  menu: {
    cover: 'front',
    recipes: {
      ow_tree_pine_trunk: { items: [{ pics: ['pine'], n: [2, 3], dx: [-6, 6], dy: [-5, 0] }] },
      ow_tree_pine_top: { partOf: 'ow_tree_pine_trunk' },
    },
  },
}

// Things picked up or bumped into for what they give: whatever look is on,
// they are drawn after the scenery, so no crown ever hides one.
export const KEEP_SEEN = new Set(['ow_mushroom', 'ow_bush_berry'])

export const DEFAULT_LOOK = 'today'
