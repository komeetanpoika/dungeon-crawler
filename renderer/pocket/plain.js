// A region's plain ground on an outside map, and the tests a switch asks of
// it (docs: pocket.md, "The mirage"). Shared by the mirage's desert
// (mirage.js) and the Kalevanlinna map's fields (field.js).
//   - plain: a cell of the region with the region all round it (the outside
//     frays the region's last cell into its own land; that cell stays the
//     outside's own and is never carried)
//   - clear: a rectangle holds nothing but plain ground (a summed table)
//   - clearBox: a window's box round a cell is all plain
//   - core: that box and HYST + 1 more each way: standing there he is
//     switched, and has room to turn round before the box shows anything else
//   - fit: a window too big for the region gets the largest box that still
//     has a core at `centre` (the region's far edge then shows at the switch)
// Pure and DOM-free. Coordinates are tiles.

// He is switched out HYST + 1 tiles out of the core (turning round) or at
// least that far past the rim (elsewhere): turning round at a crossing does
// not swap the maps at each step. (Declared here, where the core is, and
// re-exported by mirage.js, so the two do not import each other.)
export const HYST = 2

// `at(X, Y)`: whether a cell is the region's ground. W by H is the map.
export function plainTable(W, H, at, centre) {
  const plainAt = new Uint8Array(W * H)
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    let all = true
    for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!at(x + dx, y + dy)) { all = false; break }
    plainAt[y * W + x] = all ? 1 : 0
  }
  const plain = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && plainAt[Y * W + X] === 1
  // how many cells of a rectangle are not plain ground, from a summed table
  const sum = new Int32Array((W + 1) * (H + 1))
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    sum[(y + 1) * (W + 1) + x + 1] = (plainAt[y * W + x] ? 0 : 1) + sum[y * (W + 1) + x + 1] + sum[(y + 1) * (W + 1) + x] - sum[y * (W + 1) + x]
  const clear = (x0, y0, x1, y1) => x0 >= 0 && y0 >= 0 && x1 < W && y1 < H &&
    sum[(y1 + 1) * (W + 1) + x1 + 1] - sum[y0 * (W + 1) + x1 + 1] - sum[(y1 + 1) * (W + 1) + x0] + sum[y0 * (W + 1) + x0] === 0
  const G = HYST + 1
  const clearBox = (X, Y, box) => clear(X - box.l, Y - box.u, X + box.r, Y + box.d)
  const core = (X, Y, box) => clear(X - box.l - G, Y - box.u - G, X + box.r + G, Y + box.d + G)
  const fits = new Map()
  function fit(box) {
    const key = `${box.l},${box.r},${box.u},${box.d}`
    if (!fits.has(key)) {
      let b = box
      while (!core(centre.x, centre.y, b) && Math.max(b.l, b.r, b.u, b.d) > 2)
        b = { l: Math.max(2, b.l - 1), r: Math.max(2, b.r - 1), u: Math.max(2, b.u - 1), d: Math.max(2, b.d - 1) }
      fits.set(key, b)
    }
    return fits.get(key)
  }
  return { plain, clear, clearBox, core, fit }
}
