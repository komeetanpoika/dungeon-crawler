// Where things stand on the white side of the birch-bark map (render/bark-art.js). Tiles are the outside map's.
//   ways     how a tile becomes a dot, in x and in y: [tile, dot], straight between two of them. The city is drawn far
//            larger than the country round it, for the story walks about in the city.
//   walls    the city's walls
//   places   what is scratched in (each a few tiles off where it stands, so that no two touch), and the gates in the walls
//   regions  in dots: the sign of each region on its side of the city, and the way there
export const AROUND = {
  ways: { x: [[0, 4], [132, 21], [252, 59], [320, 76]], y: [[0, 4], [100, 23], [212, 58], [336, 76]] },
  walls: { x0: 134, y0: 102, x1: 250, y1: 210 },
  places: {
    castle: { x: 222, y: 134 }, church: { x: 154, y: 143 }, smithy: { x: 214, y: 160 }, fountain: { x: 191, y: 154 }, quay: { x: 192, y: 204 },
    north: { x: 192, y: 102, gate: true }, west: { x: 134, y: 148, gate: true }, east: { x: 250, y: 155, gate: true },
  },
  regions: {
    mountain: { sign: [40, 12], from: [40, 21], to: [40, 17] },
    marsh: { sign: [12, 29], from: [20, 38], to: [15, 34] },
    strand: { sign: [40, 68], from: [40, 60], to: [40, 63] },
  },
}
