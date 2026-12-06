// Drawing scenery items (scenery/place.js) with their pictures
// (scenery/pictures.js).

// Draw each item with its picture's foot on the item's point. `k` is screen
// pixels per art pixel (2 in the game), (ox, oy) the screen offset of map
// pixel (0, 0). Items must come back to front (itemsIn sorts them). An item
// whose picture is not built is skipped. Returns how many were drawn.
export function drawItems(ctx, items, pictures, k, ox = 0, oy = 0) {
  let n = 0
  for (const it of items) {
    const p = pictures[it.flip ? `${it.pic}#flip` : it.pic]
    if (!p) continue
    ctx.drawImage(p.canvas, (it.x - p.fx) * k - ox, (it.y - p.fy) * k - oy, p.w * k, p.h * k)
    n++
  }
  return n
}

// The art-pixel box an item's picture covers: { x0, y0, x1, y1 }, half-open.
export function itemBox(it, pictures) {
  const p = pictures[it.flip ? `${it.pic}#flip` : it.pic]
  if (!p) return null
  const x0 = it.x - p.fx, y0 = it.y - p.fy
  return { x0, y0, x1: x0 + p.w, y1: y0 + p.h }
}

// The items that stand in front of someone: their foot lies south of the
// person's (`footY`, art pixels) and their picture reaches into the person's
// box ({ x0, y0, x1, y1 } in art pixels). What lies on the ground covers no one.
export function coverItems(items, pictures, box, footY) {
  const out = []
  for (const it of items) {
    if (it.under || it.y <= footY) continue
    const b = itemBox(it, pictures)
    if (b && b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0) out.push(it)
  }
  return out
}
