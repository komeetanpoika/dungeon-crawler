// A big picture used as tiles. A landmark is kept as one picture (assets/
// kaleva/), and every map cell it stands on names its own square of it: the
// name leads to { sheet, sx, sy } in the loaded sprites, where a plain tile's
// name leads to a picture. Whoever draws a cell's art draws it through
// drawSprite, which knows both.
export const SQUARE = 16   // art pixels a side, one cell

export function drawSprite(ctx, spr, x, y, w, h) {
  if (spr.sheet) ctx.drawImage(spr.sheet, spr.sx, spr.sy, SQUARE, SQUARE, x, y, w, h)
  else ctx.drawImage(spr, x, y, w, h)
}

// Every square of `img` into `sprites` as name(col, row). Returns how many.
export function addSquares(sprites, img, name) {
  const cols = Math.floor(img.width / SQUARE), rows = Math.floor(img.height / SQUARE)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) sprites[name(col, row)] = { sheet: img, sx: col * SQUARE, sy: row * SQUARE }
  }
  return cols * rows
}

// The picture at `url`, ready to draw: decode() has it unpacked before the
// first frame that needs it, and refuses one that is missing or that a broken
// connection cut short. Asked for a second time after a short wait; then it
// rejects, and the caller may ask again.
export async function loadPicture(url, makeImage = () => new Image()) {
  for (let left = 2; ;) {
    const img = makeImage()
    img.src = url
    try {
      await img.decode()
      return img
    } catch {
      if (!--left) throw new Error(`no picture: ${url}`)
      await new Promise(done => setTimeout(done, 100))
    }
  }
}
