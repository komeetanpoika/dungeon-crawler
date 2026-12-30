// The pocket test map's fixed layout (docs: pocket.md): a small outside
// map with one desert region, ringed by a ridge you can cross only at its
// gates. Coordinates are outside tiles; north is negative Y.

export const POCKET_SEED = 7
export const OUTSIDE = 240
// The region box: inside it means x0 <= X < x0 + size, y0 <= Y < y0 + size.
export const REGION = { x0: 136, y0: 80, size: 80 }
// The ridge is the box's outer RIDGE rings.
export const RIDGE = 2
// A gate is a 3-cell gap through both ridge rings; `at` is the gap's middle
// cell along its side, counted from the box's top (W/E) or left (N/S). A
// gap stays at least COPY + 2 from the box's corners, so a gate's copy
// (topology.js) never takes in another side of the region; and two gates
// stand far enough apart that their copies share no cell, and that what a
// 1920 by 1080 window shows from one gate (30 tiles across, 17 down) holds
// none of the other's copy: hence the west gate north of the middle.
export const GATES = [{ id: 'west', side: 'W', at: 34 }, { id: 'south', side: 'S', at: 49 }]
// (level with the west gate: the path to it runs straight east)
export const SPAWN = { x: 30, y: REGION.y0 + GATES[0].at }

export const inRegion = (X, Y, r = REGION) => X >= r.x0 && Y >= r.y0 && X < r.x0 + r.size && Y < r.y0 + r.size

// The gap's middle cell on the box's outer ring.
export function gateCell(gate, r = REGION) {
  const last = r.size - 1
  switch (gate.side) {
    case 'W': return { X: r.x0, Y: r.y0 + gate.at }
    case 'E': return { X: r.x0 + last, Y: r.y0 + gate.at }
    case 'N': return { X: r.x0 + gate.at, Y: r.y0 }
    default: return { X: r.x0 + gate.at, Y: r.y0 + last }
  }
}

// Whether outside tile (X, Y) lies in a gate's gap (the 3 cells across both ridge rings).
export function inGap(X, Y, r = REGION, gates = GATES) {
  for (const g of gates) {
    const c = gateCell(g, r)
    const along = g.side === 'W' || g.side === 'E' ? Y - c.Y : X - c.X
    const into = g.side === 'W' ? X - r.x0 : g.side === 'E' ? r.x0 + r.size - 1 - X : g.side === 'N' ? Y - r.y0 : r.y0 + r.size - 1 - Y
    if (Math.abs(along) <= 1 && into >= 0 && into < RIDGE) return g
  }
  return null
}
