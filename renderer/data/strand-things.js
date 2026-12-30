// What stands and lies about on the strand (the Kalevanlinna map's third region): boulders and crystals,
// bushes, beach grass, seaweed, driftwood, mussels, worm casts, seals. All of them are on one sheet,
// assets/kaleva/strand-things.png, each in a box of whole tiles beside its mirror image, which goes by
// its name with an `m`. pocket/strand-dress.js says where they are.
//   at     the tile of the sheet its box begins on
//   w, h   how large that is, in tiles
//   foot   a letter a tile: `#` stops him, a `.` does not
//   flat   it lies on the ground: he walks over it; all else stands, and covers whoever is behind it
const OWN = {
  boulder1: { at: [20,7], w: 2, h: 2, foot: ['..', '##'] },
  boulder2: { at: [24,7], w: 3, h: 2, foot: ['...', '###'] },
  boulder3: { at: [24,0], w: 4, h: 3, foot: ['....', '####', '####'] },
  boulder4: { at: [0,4], w: 5, h: 3, foot: ['.....', '###..', '#####'] },
  boulder5: { at: [10,4], w: 3, h: 3, foot: ['...', '...', '###'] },
  boulder6: { at: [0,0], w: 5, h: 4, foot: ['.....', '.....', '#####', '#####'] },
  boulder7: { at: [16,4], w: 4, h: 3, foot: ['....', '.###', '####'] },
  boulder8: { at: [0,10], w: 3, h: 2, foot: ['...', '###'] },
  crystal1: { at: [6,10], w: 2, h: 2, foot: ['..', '##'] },
  crystal2: { at: [24,4], w: 2, h: 3, foot: ['..', '..', '##'] },
  crystal3: { at: [0,7], w: 3, h: 3, foot: ['...', '...', '###'] },
  crystal4: { at: [10,0], w: 3, h: 4, foot: ['...', '...', '...', '###'] },
  crystal5: { at: [16,0], w: 4, h: 4, foot: ['....', '....', '....', '####'] },
  crystal6: { at: [10,10], w: 3, h: 2, foot: ['...', '###'] },
  crystal7: { at: [28,14], w: 2, h: 1, foot: ['..'], flat: true },
  crystal8: { at: [0,16], w: 3, h: 1, foot: ['...'], flat: true },
  juniper1: { at: [6,7], w: 2, h: 3, foot: ['..', '..', '##'] },
  juniper2: { at: [10,7], w: 2, h: 3, foot: ['..', '..', '##'] },
  juniper3: { at: [14,7], w: 3, h: 3, foot: ['...', '...', '###'] },
  juniper4: { at: [16,10], w: 3, h: 2, foot: ['...', '###'] },
  juniper5: { at: [22,10], w: 2, h: 2, foot: ['..', '##'] },
  grass1: { at: [6,16], w: 2, h: 1, foot: ['..'] },
  grass2: { at: [10,16], w: 2, h: 1, foot: ['..'] },
  grass3: { at: [26,10], w: 2, h: 2, foot: ['..', '..'] },
  grass4: { at: [0,12], w: 2, h: 2, foot: ['..', '..'] },
  grass5: { at: [14,16], w: 2, h: 1, foot: ['..'] },
  weed1: { at: [4,12], w: 2, h: 2, foot: ['..', '..'], flat: true },
  weed2: { at: [18,16], w: 2, h: 1, foot: ['..'], flat: true },
  weed3: { at: [22,16], w: 2, h: 1, foot: ['..'], flat: true },
  weed4: { at: [26,16], w: 3, h: 1, foot: ['...'], flat: true },
  weed5: { at: [0,17], w: 2, h: 1, foot: ['..'], flat: true },
  weed6: { at: [4,17], w: 2, h: 1, foot: ['..'], flat: true },
  log1: { at: [8,12], w: 3, h: 2, foot: ['...', '...'], flat: true },
  log2: { at: [14,12], w: 3, h: 2, foot: ['...', '...'], flat: true },
  log3: { at: [20,12], w: 3, h: 2, foot: ['...', '...'], flat: true },
  log4: { at: [0,14], w: 4, h: 2, foot: ['....', '....'], flat: true },
  log5: { at: [8,14], w: 2, h: 2, foot: ['..', '..'], flat: true },
  mussels1: { at: [8,17], w: 2, h: 1, foot: ['..'], flat: true },
  mussels2: { at: [12,17], w: 3, h: 1, foot: ['...'], flat: true },
  mussels3: { at: [18,17], w: 2, h: 1, foot: ['..'], flat: true },
  casts1: { at: [12,14], w: 2, h: 2, foot: ['..', '..'], flat: true },
  casts2: { at: [22,17], w: 3, h: 1, foot: ['...'], flat: true },
  seal1: { at: [16,14], w: 3, h: 2, foot: ['...', '...'] },
  seal2: { at: [22,14], w: 3, h: 2, foot: ['...', '...'] },
}
const mirrored = ({ at: [c, r], w, h, foot, flat }) => ({ at: [c + w, r], w, h, foot: foot.map(row => [...row].reverse().join('')), ...(flat && { flat }) })
export const THINGS = Object.fromEntries(Object.entries(OWN).flatMap(([id, t]) => [[id, t], [`${id}m`, mirrored(t)]]))

// The shade on the lowest row of what stops him, by how many tiles wide it is; the tile of the sheet it begins on.
export const SHADES = { 2: [28,17], 3: [0,18], 4: [3,18], 5: [7,18] }
// The beacon's flame as it burns: `n` pictures side by side, each of them w x h tiles, the middle of its lowest row on the basket's rim.
export const FIRE = { at: [0,19], n: 4, w: 2, h: 2 }

// what the sheet's square on a tile is called among the sprites; and one of the squares the rules paint themselves,
// 128 to a row (assets/kaleva/strand-squares.png)
export const thingSquare = (col, row) => `shore_${col}_${row}`
export const tideSquare = (col, row) => `tide_${row * 128 + col}`
