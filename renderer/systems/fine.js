// A line finer than a tile. A cell that carries `edge` stops one by small
// squares, sixteen to the tile (8 px a side on the map): 16 bits, one for each
// that stops. To everything but a step and a shot the cell is the wall its
// tile says: path-finding, sight, Blink's reach and the search for a fire's
// place ask no more than that. The ring of the copper bowl is walled so
// (data/monuments.js), or a curve would stop him well clear of itself in one
// place and let him hide behind it a few steps on.
//
// Pure: no DOM. A map without such cells is walked exactly as before.
import { isWalkable } from './entities.js'

const S = 32, Q = S / 4

export const edgeBit = (col, row) => 1 << (row * 4 + col)

// Does the small square (c, r), counted over the whole map, stop him?
function small(map, c, r) {
  const t = map[r >> 2]?.[c >> 2]
  return t?.edge !== undefined && (t.edge >> ((r & 3) * 4 + (c & 3)) & 1) === 1
}

// Does a cell with an edge lie under the square of 2r px about (px, py)?
export function nearEdge(map, px, py, r) {
  for (let y = Math.floor((py - r) / S); y * S < py + r; y++) {
    for (let x = Math.floor((px - r) / S); x * S < px + r; x++) if (map[y]?.[x]?.edge !== undefined) return true
  }
  return false
}

// May a body of half-size `half` stand at (px, py), for the small squares
// about it? Less than half of a square a little wider than the body may lie on
// ones that stop. So the body's middle comes up to the line itself, and a
// curve made of steps is slid along: were no small square to touch the body at
// all, it would stand still at the first step of any curve.
export function edgeFree(map, px, py, half) {
  const R = half + 4, x0 = px - R, y0 = py - R, x1 = px + R, y1 = py + R
  let on = 0
  for (let r = Math.floor(y0 / Q); r * Q < y1; r++) {
    const h = Math.min(y1, (r + 1) * Q) - Math.max(y0, r * Q)
    for (let c = Math.floor(x0 / Q); c * Q < x1; c++) {
      if (small(map, c, r)) on += h * (Math.min(x1, (c + 1) * Q) - Math.max(x0, c * Q))
    }
  }
  return on < 2 * R * R
}

// What a shot asks of the place it has come to: the small square under it, or
// the whole tile where that has none.
export function stopsAt(map, px, py) {
  const t = map?.[Math.floor(py / S)]?.[Math.floor(px / S)]
  if (!t) return true
  return t.edge !== undefined ? small(map, Math.floor(px / Q), Math.floor(py / Q)) : !isWalkable(t.tile, t)
}
