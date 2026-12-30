// The strand of the Kalevanlinna map, written down as numbers: what lies dry at
// first and what each of five ebbs bares, the countries, the landmarks. Tiles of
// the strand's own map, 480 x 418, x eastwards and y southwards; its first row by the
// city is that of the entrance. DOM-free, and never part of the game: the land is laid
// ahead of time (tools/pocket/lay-land.mjs).
//
// The way goes from landmark to landmark, and the sea with it: at each one it draws back a step
// and bares the way to the next.
import { oval, band } from './maze.js'

export const W = 480, H = 418
export const ENTRANCE = { x0: 170, y0: 82, x1: 309, y1: 145 }   // set tiles (strip.js)
// the landmarks in the order he comes to them; at each the next ebb is set off
export const ORDER = ['boats', 'whale', 'wreck', 'tower', 'pier']

export const STRAND = {
  seed: 7373,
  shore: {
    // [which ebb bares it (0: dry from the first), shape]: of all that lie over a tile the first ebb counts
    steps: [
      [0, band([240, 60, 74], [240, 84, 66], [240, 104, 52], [240, 124, 40], [240, 146, 33])],   // the cape with the wood on it
      [0, oval([242, 160], 48, 22)],
      [1, band([262, 172, 12], [292, 184, 12], [322, 190, 13], [352, 204, 17])], [1, oval([356, 208], 29, 20)], [1, oval([316, 212], 17, 11)],
      [2, band([370, 222, 12], [382, 246, 13], [374, 274, 13], [346, 300, 15], [308, 318, 18])], [2, oval([304, 320], 28, 18)],
      [2, oval([408, 282], 21, 15)], [2, band([384, 276, 7], [402, 282, 9])],
      [3, band([282, 312, 12], [250, 294, 13], [212, 278, 13], [170, 254, 13], [128, 234, 14])], [3, oval([122, 232], 24, 18)], [3, oval([216, 310], 19, 13)],
      [4, band([112, 246, 12], [100, 278, 13], [116, 312, 14], [152, 340, 17], [186, 350, 20])], [4, oval([182, 350], 33, 21)], [4, oval([78, 300], 17, 14)],
      [5, oval([246, 226], 56, 40)], [5, band([240, 170, 22], [230, 230, 26], [204, 280, 24], [186, 336, 22])], [5, band([290, 226, 16], [330, 216, 12])],
      [5, oval([300, 262], 30, 22)], [5, oval([150, 292], 30, 24)],
    ],
    // what stands out of the sea from the first: under the tower, the stone maze, and three more
    isles: [oval([122, 230], 13, 9), oval([410, 282], 11, 7), oval([318, 246], 9, 6), oval([214, 232], 8, 5.5), oval([74, 302], 10, 7)],
    // round the pier's end, and what keeps its water to the last: channels and lagoons
    minus: [oval([206, 352], 12, 9.5)],
    keep: [
      band([270, 214, 3.2], [284, 232, 4.2], [276, 256, 4], [292, 276, 3]), band([196, 226, 3], [206, 244, 4], [196, 260, 3]),
      oval([150, 296], 9, 6), oval([334, 262], 8, 6),
    ],
    // [x, y, r]: shapes are not bent within r, and all of it 22 tiles further out
    still: [[240, 164, 14], [356, 206, 14], [304, 318, 14], [122, 230, 14], [186, 350, 32]],
    ink: [[206, 354, 40]],   // where the water is dark, [x, y, r]
  },
  // a tile is of the country whose middle is nearest
  lands: [
    ['pines', 240, 96], ['pines', 240, 122], ['dunes', 240, 158],
    ['flat', 296, 184], ['flat', 356, 208], ['flat', 384, 250], ['skerry', 410, 282], ['flat', 340, 304], ['flat', 300, 320], ['flat', 246, 296],
    ['skerry', 196, 268], ['skerry', 122, 230], ['flat', 100, 280], ['salt', 78, 302], ['salt', 122, 318], ['salt', 186, 350],
    ['flat', 246, 226], ['skerry', 214, 232], ['skerry', 318, 246],
  ],
  // the landmarks and two smaller places: the middle, how wide and high; `on` what ground lies about each,
  // out to rx and ry from the middle (`but`: these stay); `at` the north-west tile of its picture (data/monuments.js), which is larger
  places: {
    boats: { x: 254, y: 170, w: 17, h: 10, at: [244, 161], on: { bed: 'dry', rx: 14, ry: 9.5 } },
    whale: { x: 356, y: 206, w: 19, h: 10, at: [345, 200], on: { bed: 'wet', but: ['sheet', 'dry'], rx: 15, ry: 7 } },
    wreck: { x: 302, y: 318, w: 18, h: 9, at: [292, 309], on: { bed: 'wet', but: ['sheet', 'dry'], rx: 15, ry: 7.5 } },
    tower: { x: 122, y: 230, w: 18, h: 10, at: [116, 220], on: { bed: 'rock', rx: 12, ry: 8 } },
    gate: { x: 112, y: 312, w: 20, h: 9, at: [102, 306] },
    rings: { x: 409, y: 282, w: 16, h: 12, at: [401, 276] },
  },
  pier: { from: [192, 352], to: [207, 352], at: [183, 344] },   // its middle row; it is three tiles wide; the huts by it are on its picture
  // what is gathered about them (data/strand-things.js), country by country: `n` of a sort in all, `together` how many at least and at
  // most in one place, within `about` tiles, such places `apart` tiles from each other; the first is one of `first`, the others are of
  // `more`. `on` the ground they are on
  gathered: [
    { land: 'dunes', n: 23, together: [1, 3], about: 3.4, apart: 7, on: ['dry', 'grass', 'heath'], first: ['juniper1', 'juniper2', 'juniper3'], more: ['juniper4', 'juniper5', 'juniper1'] },
    { land: 'dunes', n: 30, together: [2, 5], about: 4.6, apart: 9, on: ['dry', 'heath'], first: ['grass3', 'grass4'], more: ['grass1', 'grass2', 'grass5'] },
    { land: 'skerry', n: 2, together: [1, 1], about: 0, apart: 30, on: ['rock'], first: ['juniper2', 'juniper4'], more: [] },
    { land: 'skerry', n: 16, together: [1, 2], about: 4.5, apart: 13, on: ['rock'], first: ['boulder6', 'boulder7', 'boulder5'], more: ['boulder8', 'boulder5'] },
    { land: 'skerry', n: 24, together: [2, 3], about: 5, apart: 14, on: ['rock'], first: ['seal1', 'seal2'], more: ['seal2', 'seal1'] },
    { land: 'flat', n: 31, together: [1, 3], about: 4.5, apart: 13, on: ['wet', 'sheet'], first: ['boulder4', 'boulder3'], more: ['boulder1', 'boulder2'] },
    { land: 'flat', n: 32, together: [1, 1], about: 0, apart: 13, on: ['wet', 'dry'], first: ['log1', 'log2', 'log3', 'log4', 'log5'], more: [] },
    { land: 'flat', n: 40, together: [1, 2], about: 4, apart: 13, on: ['wet'], first: ['mussels2', 'mussels1'], more: ['mussels3'] },
    { land: 'flat', n: 32, together: [1, 1], about: 0, apart: 13, on: ['wet'], first: ['casts1', 'casts2'], more: [] },
    { land: 'flat', n: 34, together: [1, 2], about: 4, apart: 13, on: ['wet'], first: ['weed1', 'weed2', 'weed4'], more: ['weed3', 'weed5', 'weed6'] },
    { land: 'salt', n: 107, together: [3, 4], about: 4, apart: 12, on: ['salt', 'wet', 'dry'], first: ['crystal5', 'crystal4', 'crystal3'], more: ['crystal1', 'crystal2', 'crystal6', 'crystal7', 'crystal8', 'crystal3'] },
    { land: 'salt', n: 5, together: [1, 1], about: 0, apart: 20, on: ['salt', 'wet', 'dry'], first: ['log1', 'log2', 'log3', 'log4', 'log5'], more: [] },
  ],
  // where the shore stands up as rock: the middle, half as wide and half as deep, in tiles; how high its edge stands over the
  // ground before it, in dots (sixteenths of a tile); the ebb that joins it to the land; `white`: of white rock; `heath` where heather grows on it
  headlands: [
    { x: 213, y: 180, rx: 26, ry: 11, high: 40, from: 0 }, { x: 123, y: 230, rx: 21, ry: 15, high: 34, from: 0 },
    { x: 322, y: 224, rx: 19, ry: 9, high: 36, from: 1, heath: oval([332, 220], 10, 6) }, { x: 313, y: 336, rx: 17, ry: 8, high: 38, from: 2 },
    { x: 130, y: 341, rx: 18, ry: 10, high: 40, from: 4, white: true },
  ],
  // what moves (kaleva-shore.js): how many flocks of gulls are there from each level of the sea on, how many tiles from each other at least, how
  // far from the way through, on what ground; the middle of the whirl off the pier; and what gives light, on whose picture, at which dot of it
  gulls: { each: 3, apart: 18, off: [3, 15], on: ['dry', 'wet', 'sheet', 'salt', 'rock'] },
  whirl: [213, 356],
  lights: [['fire', 'tower', 104, 67], ['window', 'tower', 109, 119], ['window', 'pier', 94, 71], ['window', 'pier', 62, 167], ['lamp', 'pier', 399, 87]],
  level: [[124, 249, 128, 249]],   // [x0, y0, x1, y1]: no ledge of the rock there, where one would be a mere spur
  // the entrance as strand-wood.js lays it: the last row of the city's pale sand and the first of the strand's own ground by the
  // water, counted from the city; the tongues that sand runs out in, [x, how many rows, half as wide]; the trail's line; and
  // where the two shores change into one another a group of boulders on each side, [which (kaleva-kit.js STONES), x, y]
  entrance: {
    pale: 18, own: 30,
    tongues: [[173, 18, 9], [196, 11, 7], [217, 17, 8], [240, 12, 9], [263, 18, 7], [282, 9, 8], [304, 17, 9]],
    trail: [[239, 82], [239, 87], [243, 97], [246, 107], [244, 116], [247, 125], [250, 134], [249, 145]],
    boulders: [['a', 179, 109], ['c', 176, 112], ['d', 182, 112], ['b', 299, 110], ['d', 302, 112], ['c', 297, 113]],
  },
  start: [240, 100],   // where the way through the wood begins
  home: [232, 258],    // the way home goes over this, right across the bay
}

// Where a landmark's ebb is set off: { x0, y0, x1, y1 }, in tiles and parts of them, both ends in.
export function zoneOf(name, plan = STRAND) {
  if (name === 'pier') { const [x, y] = plan.pier.to; return { x0: x - 1.8, y0: y - 1.8, x1: x + 1.8, y1: y + 1.8 } }
  const { x, y, w, h } = plan.places[name]
  return { x0: x - w / 2 - 3, y0: y - h / 2 - 3.5, x1: x + w / 2 + 3, y1: y + h / 2 + 3.5 }
}
// the tiles of the pier, [x, y]: it stands at every level of the sea
export function deckOf({ pier: { from, to } } = STRAND) {
  const out = []
  for (let y = from[1] - 1; y <= from[1] + 1; y++) for (let x = from[0]; x <= to[0]; x++) out.push([x, y])
  return out
}
