// The pike's marsh's plan, in two parts (docs: the design "The pike's marsh: a
// maze of water in rings", its numbers at the end).
//
// MARSH_MAZE, where it is land and where water (maze.js): rings of water round the
// pike's pond, each open in a few places only, so that whoever comes to the pond
// has passed the five places in their order, east, north, west and south. In the
// region's cells: x = 485 less the tiles in from the city, y across, north at the
// top; angles 0 east, 90 north.
//
// MARSH_PLAN, all the rest (plan.js says what each is): what country lies where, the
// entrance, the one trail, the places and the small things. In the plan's
// own places, [across, tiles in from the city]: [y, 485 - x] of the maze's.
import { at, disc, oval, line, arc, ring } from './maze.js'

const C = [223, 238]                 // the end of the pier: what the rings lie round
const p = (r, deg) => at(C, r, deg)
// a wall of water across a ring of land
const across = (deg, r0, r1, half) => ['-', line(half, p(r0, deg), p(r1, deg))]

// Water at 97, 75, 53 and 31 tiles from C, land between at 108, 86, 64 and 42.
// An opening is [the angle of its middle, how many tiles wide].
const RINGS = [
  { r: 97, half: 4.9, opens: [[48, 10], [91, 10], [153, 11]] },
  { r: 75, half: 4.9, opens: [[124, 10], [199, 11]] },
  { r: 53, half: 4.9, opens: [[292, 10]] },
  { r: 31, half: 4.9, opens: [[8, 9]] },
]

export const MARSH_MAZE = {
  centre: C, rings: RINGS, far: 12,
  strokes: [
    ['+', disc(C, 115)],
    // what is no land at all: the outer band from the boat by the west to the
    // south-east, the long lake in the south, the waters round the pond's island
    ['-', arc(C, 111, 13, 101, 326)], ['-', arc(C, 88, 14, 232, 396)], ['-', arc(C, 64, 9, 330, 456)], ['-', arc(C, 42, 9, 62, 214)],
    ...RINGS.flatMap(r => ring(C, r)),
    // what joins two arms of a ring, and what shuts one across
    ['+', arc(C, 86, 6.5, 26, 66)], across(71, 80, 92, 4), across(147, 58, 70, 5),
    // out of the entrance's woods and on to the birch
    ['+', line(25.5, [392, 247.5], [420, 247.5])], ['+', line(11.5, [342, 245.5], [392, 245.5])],
    // the ground of the boat, and the pool it was thrown out of
    ['+', oval([221, 122], 19, 13)], ['-', oval([198, 121], 9, 7)],
    // a spit in the north-west; the church's southern shore
    ['+', disc(p(108, 153), 10.5)], ['+', line(5.5, [138, 250], [108, 251])],
    // narrow by the boat and by the church, so that nobody walks past them unseen;
    // and water up to the stacks' feet, or he cut the corner and saw nothing of them
    ['-', arc(C, 103, 5, 66, 86)], ['-', oval([229.5, 133], 6.5, 6.5)], ['-', arc(C, 103, 4.5, 96, 106)],
    ['-', line(3.6, [147, 224], [147, 245])], ['-', oval([142, 249], 6, 4.5)], ['-', oval([118, 233], 20, 12.5)],
    // the faces' ground, out into the long lake
    ['+', oval([244, 302], 14.5, 11.5)],
    // a little more water where two shores came nearer than six tiles
    ['-', arc(C, 31, 5.9, 312, 336)], ['-', arc(C, 53, 7.4, 304, 342)], ['-', arc(C, 75, 6, 218, 248)],
  ],
  // the pond, the birch, the boat, the church and the faces stand where they are drawn
  still: [[...C, 26], [344, 248, 17], [217, 122, 20], [124, 240, 25], [243, 301, 11]],
  // the church's lake, the long lake, the boat's pool
  open: [oval([104, 226], 26, 26), arc(C, 96, 17, 236, 320), oval([190, 112], 22, 16)],
  // where the wrong turns end
  ends: [
    [313, 305], [175, 262], [220, 171], [115, 177], [170, 305], [244, 194], [199, 228],
    [165, 218], [295, 203], [274, 265], [103, 249], [255, 152], [257, 307],
  ],
  // (and the corner behind the peat stacks)
  tips: [[263, 165], [209, 112]],
  start: [389, 245], goal: [243, 238],
}

export const MARSH_PLAN = {
  // the noise all of it is drawn from, and the world tile the region's cell (0, 0)
  // is: a piece's edge then falls 96 tiles in from the city, where the entrance ends
  seed: 80808, world: { X: 80010, Y: 80040 },
  // open water closes it, this deep in at the latest
  end: 402, wet: true,

  // countries: [kind, across, d]. Meadow and pines by the city, then the rings from
  // the birch round by the north, the west and the south, and the pond among them
  lands: [
    ['wetmeadow', 245, 26], ['wetmeadow', 245, 66], ['drypines', 245, 104],
    ['mire', 245, 145], ['birch', 190, 167], ['birch', 150, 195], ['mire', 125, 250], ['mire', 135, 305],
    ['peatbog', 170, 343], ['birch', 205, 357], ['mire', 246, 357], ['mire', 300, 335], ['carr', 292, 300],
    ['carr', 300, 270], ['peatbog', 300, 240], ['carr', 278, 223], ['mire', 246, 219], ['mire', 238, 262],
    ['birch', 165, 215], ['peatbog', 180, 285], ['mire', 235, 325], ['carr', 300, 175],
  ],
  maze: MARSH_MAZE,
  // (no rock, no lake and no way of its own: the maze has them all; no cairns)
  ridges: [], gaps: [], ways: [], waters: [], small: [], cairns: [],

  // the entrance: its two walls of wood by depth, groves, a pond, the trail from the
  // city's road to a burnt-out fire, and where it leaves westward
  strip: {
    walls: {
      left: [[235, 0], [234, 10], [236, 22], [233, 34], [236, 46], [236, 60], [222, 75], [222, 80], [219, 92], [216, 106]],
      right: [[256, 0], [257, 10], [259, 22], [256, 34], [258, 46], [257, 60], [270, 75], [270, 78], [274, 92], [288, 106]],
    },
    crags: [],
    groves: [[241, 9, 3, 0.22], [252, 23, 4, 0.24], [239, 35, 4, 0.24], [250, 48, 4, 0.22], [226, 84, 8, 0.24], [264, 84, 9, 0.24]],
    pond: { r: 3.4, pts: [[259, 80]] },
    trail: [[245, 0], [245, 6], [244, 14], [247, 24], [244, 34], [246, 44], [246, 60], [240, 73]],
    fire: [239, 74], gate: 245,
  },
  // the trail goes on through the wood to the bog's edge, boards from there to the
  // birch; past it he finds his own way
  course: { pts: [[245, 96], [245, 106], [246, 116], [245, 123], [245, 147]], boards: 124 },
  mains: [['rest', 239, 74]],

  // the five places kept as pictures (data/monuments.js), each by its north-west tile
  monuments: [['birch', 244, 153], ['peat', 115, 282], ['sunken', 233, 366], ['faces', 295, 250], ['landing', 230, 263]],
  // the four he passes in their order, where the town's words point, and the pond,
  // which is the fifth's: the foot of its pier
  landmarks: [{ id: 'birch', x: 248, d: 141 }, { id: 'peat', x: 122, d: 268 }, { id: 'sunken', x: 240, d: 361 }, { id: 'faces', x: 301, d: 242 }],
  place: { x: 238, d: 254 },

  // five small things of the kit (kaleva-kit.js STAMPS), each by the end of a wrong turn
  finds: [{ id: 'camp', x: 296, d: 170 }, { id: 'graves', x: 263, d: 300 }, { id: 'shrine', x: 180, d: 358 }, { id: 'cutter', x: 299, d: 318 }, { id: 'statue', x: 274, d: 222 }],
}
