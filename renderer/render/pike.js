// The pike's shadow in its pond (pocket/kaleva-pike.js says where it lies and how much
// of it is seen): one dark shape in a single tone, bent along its spine, on the art
// pixels of the ground. It goes on right after the ground, on the open water he sees and
// on nothing else, so what stands over the water, the hut on its posts, is over it; and
// what a picture has lying on the water (a tile's `lies`: the foot of the crane's post)
// is laid over it again.
import { SQUARE, drawSprite } from './sheet.js'
import { groundCam } from './frame-budget.js'
import { isWaterSkin } from '../terrain/lib.js'
import { TILE } from '../systems/entities.js'

// Half its width in art pixels, by how far back from its nose, of its whole length (the
// picked picture's, docs of the marsh's landing): the head, two pairs of fins swept
// back, the root of the tail and its two lobes, between them water from FORK on.
const SIDE = [[0, 0], [0.07, 4.4], [0.17, 6.6], [0.27, 7.9], [0.33, 8.2], [0.42, 15], [0.425, 8.4], [0.5, 8.7], [0.6, 8.7], [0.655, 7.9], [0.765, 16], [0.785, 6.1], [0.87, 3.5], [1, 11.4]]
const FORK = 0.955
const REACH = 16 * 2        // px it is wide of its spine at most
const DARK = 0.39           // how much of the water's light it takes

const open = cell => !!cell?.visible && cell.tile !== TILE.FLOOR && isWaterSkin(cell.skin)

// `cam`: { camX, camY, w, h }, the view's corner and size, px. `sprites`: the ground's.
export function drawPike(ctx, { spine, a }, map, { camX, camY, w, h }, S, sprites) {
  if (a <= 0) return
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of spine) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 + REACH < camX || x0 - REACH > camX + w || y1 + REACH < camY || y0 - REACH > camY + h) return
  const p = S / SQUARE, outline = outlineOf(spine, p), gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  const rows = outline.map(q => q[1]), top = Math.floor(Math.min(...rows)), bottom = Math.ceil(Math.max(...rows))
  const lying = new Map()     // each such tile under it, and where that is
  ctx.save()
  ctx.globalAlpha = DARK * a
  ctx.fillStyle = '#000'
  for (let y = top; y < bottom; y++) {
    const row = Math.floor(y / SQUARE), cells = map[row], cuts = crossings(outline, y + 0.5)
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      // the row's run, cell by cell: what lies side by side on open water in one go
      const end = Math.round(cuts[i + 1])
      let from = null
      for (let x = Math.round(cuts[i]); x < end;) {
        const cell = Math.floor(x / SQUARE), next = Math.min(end, (cell + 1) * SQUARE)
        if (open(cells?.[cell])) {
          from ??= x
          if (cells[cell].lies) lying.set(cells[cell], [cell, row])
        } else if (from !== null) { ctx.fillRect(from * p - gx, y * p - gy, (x - from) * p, p); from = null }
        x = next
      }
      if (from !== null && end > from) ctx.fillRect(from * p - gx, y * p - gy, (end - from) * p, p)
    }
  }
  ctx.restore()
  for (const [{ lies }, [x, y]] of lying) if (sprites?.[lies]) drawSprite(ctx, sprites[lies], x * S - gx, y * S - gy, S, S)
}

// Its edge as one closed line, art pixels of the land: down one side from the nose,
// into the fork of the tail and out again, and up the other side.
function outlineOf(spine, p) {
  const last = spine.length - 1, left = [], right = []
  const at = t => {
    const i = Math.min(last - 1, Math.floor(t * last)), f = t * last - i, [ax, ay] = spine[i], [bx, by] = spine[i + 1], d = Math.hypot(bx - ax, by - ay) || 1
    return { x: (ax + (bx - ax) * f) / p, y: (ay + (by - ay) * f) / p, nx: -(by - ay) / d, ny: (bx - ax) / d }
  }
  for (const [t, half] of SIDE) {
    const { x, y, nx, ny } = at(t)
    left.push([x + nx * half, y + ny * half])
    right.unshift([x - nx * half, y - ny * half])
  }
  const { x, y } = at(FORK)
  return [...left, [x, y], ...right]
}

// where a row's middle line crosses a closed line, from the west
function crossings(line, y) {
  const cuts = []
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[(i + 1) % line.length]
    if ((ay <= y) !== (by <= y)) cuts.push(ax + (bx - ax) * (y - ay) / (by - ay))
  }
  return cuts.sort((q, r) => q - r)
}
