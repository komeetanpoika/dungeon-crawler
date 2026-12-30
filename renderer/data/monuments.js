// The places of the Kalevanlinna map that are kept as pictures of their own
// (assets/kaleva/): on the mountain six ruins and the bowl that is Louhi's lock,
// in the marsh the five one passes on the way in to the pike's pond, on the strand
// five at each of which the sea draws back, and two smaller ones.
// Each is `<id>-ground.png`, what lies under people, `<id>-stands.png`, what
// stands over them, and `<id>.txt`, where its walls are; pocket/monuments.js
// reads them. Sizes in tiles; `reach` is how many tiles round its walls stay open
// and bare (the bowl's two are the way round its ring).
export const MONUMENTS = {
  keep:    { w: 22, h: 21, reach: 1 },   // the old keep: a broken tower, a wall with its gate
  hall:    { w: 22, h: 21, reach: 1 },   // the hall with the great window
  mine:    { w: 29, h: 21, reach: 1 },   // the mine, fallen in
  smelter: { w: 22, h: 21, reach: 1 },   // the smelter, its water wheel in the lake
  stones:  { w: 22, h: 21, reach: 1 },   // the standing stones
  church:  { w: 22, h: 23, reach: 1 },   // the giants' church and its maze
  lock:    { w: 40, h: 44, reach: 2 },   // Louhi's lock in the copper bowl
  birch:   { w: 17, h: 14, reach: 1 },   // the bitten birch
  peat:    { w: 24, h: 13, reach: 1 },   // the boat by the peat stacks
  sunken:  { w: 19, h: 16, reach: 1 },   // the drowned church
  faces:   { w: 15, h: 10, reach: 1 },   // the stone faces
  landing: { w: 18, h: 16, reach: 1 },   // the fishers' landing at the pond
  boats:   { w: 19, h: 15, reach: 1 },   // the boats drawn up on the sand
  whale:   { w: 21, h: 11, reach: 1 },   // the whale one walks through
  wreck:   { w: 19, h: 14, reach: 1 },   // the ship that broke in two
  tower:   { w: 13, h: 15, reach: 1 },   // the beacon
  pier:    { w: 29, h: 17, reach: 1 },   // the long pier and the fishers' huts
  gate:    { w: 20, h: 11, reach: 1 },   // the white gate, where the salt begins
  rings:   { w: 16, h: 12, reach: 1 },   // the fishers' stone maze
}

// What the square of tile (col, row) of a place's picture is called among the
// sprites: `layer` 'g' for the ground's, 's' for what stands.
export const squareName = (id, layer, col, row) => `mn_${id}_${layer}_${col}_${row}`
