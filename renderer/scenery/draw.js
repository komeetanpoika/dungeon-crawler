// Drawing scenery items (scenery/place.js) with their pictures
// (scenery/pictures.js).

const CELL_PX = 16   // art pixels to a cell (scenery/place.js CELL)

// Draw each item with its picture's foot on the item's point. `k` is screen
// pixels per art pixel (2 in the game), (ox, oy) the screen offset of map
// pixel (0, 0). Items must come back to front (itemsIn sorts them). An item
// whose picture is not built is skipped. Returns how many were drawn.
// An item with `clip` ([[cellX, cellY], ...]: the tile layer's, for a picture
// on ground not all seen yet) is drawn on those cells only.
export function drawItems(ctx, items, pictures, k, ox = 0, oy = 0) {
  let n = 0
  for (const it of items) {
    const p = pictures[it.flip ? `${it.pic}#flip` : it.pic]
    if (!p) continue
    if (it.clip) {
      ctx.save()
      ctx.beginPath()
      for (const [cx, cy] of it.clip) ctx.rect(cx * CELL_PX * k - ox, cy * CELL_PX * k - oy, CELL_PX * k, CELL_PX * k)
      ctx.clip()
    }
    const x = (it.x - p.fx) * k - ox, y = (it.y - p.fy) * k - oy
    // (a picture that shares its canvas with others has its own part of it)
    if (p.sw) ctx.drawImage(p.canvas, p.sx, p.sy, p.sw, p.sh, x, y, p.w * k, p.h * k)
    else ctx.drawImage(p.canvas, x, y, p.w * k, p.h * k)
    if (it.clip) ctx.restore()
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
// A rail (`rail`: a bridge's south handrail, its parapet, the bridge's side
// below them) stands at the south edge of a cell people walk: it is in front
// of whoever's middle is north of its foot, though their foot be on its row
// or some pixels past it (a body is wider than what stops it).
const RAIL_GRACE = CELL_PX / 2
export function coverItems(items, pictures, box, footY) {
  const out = []
  for (const it of items) {
    if (it.under || it.y <= (it.rail ? footY - RAIL_GRACE : footY)) continue
    const b = itemBox(it, pictures)
    if (b && b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0) out.push(it)
  }
  return out
}
