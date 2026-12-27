// The track the hero treads over an endless plain (renderer/endless/land.js
// `track`), as it lies on the ground: trodden grass with his footprints in it, one
// strip from cell to cell. It is what leads him home, so it must be seen from
// afar; and it grows a cell at every step, so it is not baked with the ground
// (render/tile-layer.js: a chunk each step would be too much for a phone). It
// has pictures of its own, one to each chunk of the world it runs through, which
// the tile layer lays over the ground and under the fog of war.
//
// The shape is in art pixels, 16 to a cell. A cell joins those beside it that he
// went to or came from. One that joins two round a corner goes straight from the
// one to the other: he walked slantwise there, and a stair would not look it.
import { BOX, CELL, tileOf } from '../scenery/place.js'
import { drawItems, itemBox } from '../scenery/draw.js'
import { keyOf } from '../endless/land.js'
import { tileVersion } from '../systems/tile-dirty.js'
import { hash } from '../wilds/rand.js'
import { groundCam } from './frame-budget.js'

const CHUNK = 16, SIDE = CHUNK * CELL    // cells a side of a picture, and its art pixels
const HALF = 3                           // half the strip's width
const STRAW = 'rgba(206,196,120,0.45)', DARK = 'rgba(150,140,70,0.5)', LIGHT = 'rgba(232,224,160,0.6)'
const PRINT = 'rgba(38,66,30,0.5)', HEEL = 'rgba(38,66,30,0.25)'
const VARIANTS = 4

// What a cell joins, as bits: the sides he went over, and the four corners round
// which he went from cell to cell, all four sides of the square: there all of it is
// trodden. `to(dx, dy)`: the sides gone over of the cell there (land.js), 0 for none.
const NORTH = 1, EAST = 2, SOUTH = 4, WEST = 8
const SIDES = [[NORTH, 0, -1], [EAST, 1, 0], [SOUTH, 0, 1], [WEST, -1, 0]]
const CORNERS = [[16, NORTH, EAST, 1, -1], [32, SOUTH, EAST, 1, 1], [64, SOUTH, WEST, -1, 1], [128, NORTH, WEST, -1, -1]]
export function jointsOf(to) {
  let joints = to(0, 0)
  for (const [bit, up, along, dx, dy] of CORNERS) if (joints & up && joints & along && to(0, dy) & along && to(dx, 0) & up) joints |= bit
  return joints
}

const MID = CELL / 2, middleOf = ([, dx, dy]) => [MID + dx * MID, MID + dy * MID]
// The two sides a cell joins round a corner, or null if it is no such cell.
function bendOf(joints) {
  const to = SIDES.filter(([bit]) => joints & bit)
  return joints < 16 && to.length === 2 && to[0][1] !== -to[1][1] ? to : null
}
function toLine(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}
// Which art pixels of a cell that joins those are trodden: 1 each, row by row.
export function shapeOf(joints) {
  const bend = bendOf(joints), to = SIDES.filter(([bit]) => joints & bit).map(middleOf), centre = [MID, MID]
  const lines = bend ? [to] : to.length ? to.map(end => [end, centre]) : [[centre, centre]]
  const shape = new Uint8Array(CELL * CELL)
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const px = x + 0.5, py = y + 0.5
    const inSquare = CORNERS.some(([bit, , , dx, dy]) => joints & bit && (px - MID) * dx > 0 && (py - MID) * dy > 0)
    if (inSquare || lines.some(([a, b]) => toLine(px, py, a, b) <= HALF)) shape[y * CELL + x] = 1
  }
  return shape
}

// Draws a cell of it: `v` one of VARIANTS, (fx, fy) the way he was going. On earth
// (`bare`) there is no grass to tread, only his prints.
function drawCell(ctx, joints, v, fx, fy, bare) {
  const px = (x, y, w, h, colour) => { ctx.fillStyle = colour; ctx.fillRect(Math.round(x), Math.round(y), w, h) }
  if (!bare) shapeOf(joints).forEach((on, i) => {
    if (!on) return
    const x = i % CELL, y = (i - x) / CELL, r = hash(v, x >> 1, y, 8801)
    px(x, y, 1, 1, STRAW)
    if (r < 0.2) px(x, y, 1, 1, r < 0.1 ? DARK : LIGHT)
  })
  // two prints to a cell, a foot to each side of the line he took
  const bend = bendOf(joints)?.map(middleOf), from = [MID - fx * MID, MID - fy * MID]
  let cx = MID, cy = MID, dx = fx, dy = fy, reach = 4
  if (bend) {
    const [a, b] = bend[1][0] === from[0] && bend[1][1] === from[1] ? [bend[1], bend[0]] : bend
    cx = (a[0] + b[0]) / 2; cy = (a[1] + b[1]) / 2; dx = Math.sign(b[0] - a[0]); dy = Math.sign(b[1] - a[1]); reach = 2
  }
  for (const foot of [-1, 1]) {
    const x = cx + dx * reach * foot - dy * 2 * foot, y = cy + dy * reach * foot + dx * 2 * foot
    if (dx && dy) { px(x - 1, y - 1, 2, 2, PRINT); px(x - 0.5 - dx * 1.5, y - 0.5 - dy * 1.5, 1, 1, HEEL) }
    else if (dx) { px(x - 1.5, y - 1, 3, 2, PRINT); px(x - 0.5 - dx * 2, y - 1, 1, 2, HEEL) }
    else { px(x - 1, y - 1.5, 2, 3, PRINT); px(x - 1, y - 0.5 - dy * 2, 2, 1, HEEL) }
  }
}

export function makeTrackLayer(createCanvas) {
  const cells = new Map()    // the picture of a cell, by all that drawCell is given
  const chunks = new Map()   // "cx,cy" of the world -> { canvas, ctx, n }, n: a sum over all it is made of, which grows with every step
  let made = null            // the map and its version they were made for
  function cellPicture(joints, v, fx, fy, bare) {
    const key = `${joints},${v},${fx},${fy},${bare}`
    let c = cells.get(key)
    if (!c) {
      cells.set(key, c = createCanvas())
      c.width = c.height = CELL
      drawCell(c.getContext('2d'), joints, v, fx, fy, bare)
    }
    return c
  }
  // the chunk at world chunk (cx, cy), whose trodden cells in sight are `shown`
  function paint({ ctx }, { map, ox, oy }, cx, cy, shown, sidesOf, tiles) {
    const x0 = cx * CHUNK - ox, y0 = cy * CHUNK - oy
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, SIDE, SIDE)
    for (const { X, Y, fx, fy } of shown) {
      const joints = jointsOf((dx, dy) => sidesOf(X + dx, Y + dy)), bare = /^ow_(dirt|path|road)/.test(map[Y - oy][X - ox].skin)
      const at = tileOf(map, X - ox, Y - oy, ox, oy)
      ctx.drawImage(cellPicture(joints, Math.floor(hash(1, at.X, at.Y, 8802) * VARIANTS), fx, fy, bare), (X - cx * CHUNK) * CELL, (Y - cy * CHUNK) * CELL)
    }
    // what stands south of it stands in front of it: a crown is cut out, and shows on the ground below
    if (!tiles.scenery) return
    const { pictures } = tiles.scenery
    const hangsOver = it => {
      const b = itemBox(it, pictures)
      if (!b) return false
      for (let y = Math.floor(b.y0 / CELL); y * CELL < b.y1; y++) for (let x = Math.floor(b.x0 / CELL); x * CELL < b.x1; x++) if (sidesOf(x + ox, y + oy)) return true
      return false
    }
    ctx.globalCompositeOperation = 'destination-out'
    drawItems(ctx, tiles.standing(map, x0 - BOX.side, y0, x0 + CHUNK + BOX.side, y0 + CHUNK + BOX.up).filter(hangsOver), pictures, 1, x0 * CELL, y0 * CELL)
    ctx.globalCompositeOperation = 'source-over'
  }
  return {
    // What of a track is on the screen, over the ground the tile layer `tiles` has
    // just drawn (S px to a cell, the camera at (camX, camY)). `land`: the map, the
    // world cell of its cell (0, 0) and the track, { map, ox, oy, track }.
    draw(ctx, land, tiles, S, camX, camY, W, H) {
      const { map, ox, oy, track } = land, version = tileVersion(map)
      if (made?.map !== map || made.version !== version) { made = { map, version }; chunks.clear() }
      const sidesOf = (X, Y) => track.get(keyOf(X, Y))?.to ?? 0
      const at = (cam, off) => Math.floor((cam / S + off) / CHUNK)
      const cx0 = at(camX, ox), cx1 = at(camX + W, ox), cy0 = at(camY, oy), cy1 = at(camY + H, oy)
      // the cells of each chunk on the screen, and the sum over those it reads (its own, and those just beside it)
      const shown = new Map()
      const chunkAt = (cx, cy) => { const key = `${cx},${cy}`; let c = shown.get(key); if (!c) shown.set(key, c = { cx, cy, cells: [], n: 0 }); return c }
      for (const t of track.values()) {
        const x = t.X - cx0 * CHUNK, y = t.Y - cy0 * CHUNK
        if (x < -1 || y < -1 || x > (cx1 - cx0 + 1) * CHUNK || y > (cy1 - cy0 + 1) * CHUNK || !map[t.Y - oy]?.[t.X - ox]?.explored) continue
        const cx = Math.floor(t.X / CHUNK), cy = Math.floor(t.Y / CHUNK)
        const own = chunkAt(cx, cy)
        own.cells.push(t)
        own.n += 16 + t.to
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.floor((t.X + dx) / CHUNK), ny = Math.floor((t.Y + dy) / CHUNK)
          if (nx !== cx || ny !== cy) chunkAt(nx, ny).n += 16 + t.to
        }
      }
      const gx = groundCam(ctx, camX), gy = groundCam(ctx, camY), size = CHUNK * S
      for (const [key, { cx, cy, cells: own, n }] of shown) {
        if (!own.length || cx < cx0 || cx > cx1 || cy < cy0 || cy > cy1) continue
        let chunk = chunks.get(key)
        if (!chunk) {
          const canvas = createCanvas()
          canvas.width = canvas.height = SIDE
          chunks.set(key, chunk = { canvas, ctx: canvas.getContext('2d'), n: -1 })
        }
        if (chunk.n !== n) { paint(chunk, land, cx, cy, own, sidesOf, tiles); chunk.n = n }
        ctx.drawImage(chunk.canvas, (cx * CHUNK - ox) * S - gx, (cy * CHUNK - oy) * S - gy, size, size)
      }
    },
  }
}
