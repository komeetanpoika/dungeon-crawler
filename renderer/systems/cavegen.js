// A level of natural caves, for generateLevel (systems/map.js) where a
// depth's config says `caves`: chambers whose rims wander, joined by tunnels
// that are each of a kind (a crawl, a passage, a gallery, a fork round a
// rock), with dead-end nooks off them. It rolls Math.random like the rest of
// the generator, carves only rock (a WALL cell becomes FLOOR, nothing else
// is touched) and answers the rooms list the room-and-corridor path gives.
import { TILE } from './entities.js'

const roll = () => Math.random()
const between = (a, b) => a + roll() * (b - a)
const pick = list => list[Math.floor(roll() * list.length)]

// The way in is a hewn stair down the map's second column (carveEntrancePassage):
// nothing natural opens beside it.
const byTheStair = (x, y) => x <= 5 && y <= 9

// An ellipse whose rim wanders: three waves round it, `rough` their size.
function blob(cx, cy, rx, ry, rough = 1) {
  const waves = [[2, 0.16], [3, 0.12], [5, 0.07]].map(([k, a]) => ({ k, a: between(0.4, 1) * a * rough, p: between(0, Math.PI * 2) }))
  return (x, y) => {
    const dx = (x - cx) / rx, dy = (y - cy) / ry
    if (dx * dx + dy * dy > 1.9) return false
    const t = Math.atan2(dy, dx)
    let rim = 1
    for (const { k, a, p } of waves) rim += a * Math.cos(k * t + p)
    return Math.hypot(dx, dy) < rim
  }
}

// The cells of a chamber: a main blob and up to `lobes` smaller ones on its rim.
function chamberCells(cx, cy, rx, ry, lobes, rough) {
  const parts = [blob(cx, cy, rx, ry, rough)]
  for (let i = 0; i < lobes; i++) {
    const t = between(0, Math.PI * 2), k = between(0.45, 0.7)
    parts.push(blob(cx + Math.cos(t) * rx * 0.85, cy + Math.sin(t) * ry * 0.85, rx * k, ry * k, rough))
  }
  const cells = [], reach = Math.ceil(Math.max(rx, ry) * 2.3)
  for (let y = Math.floor(cy) - reach; y <= cy + reach; y++) for (let x = Math.floor(cx) - reach; x <= cx + reach; x++)
    if (parts.some(has => has(x, y))) cells.push({ x, y })
  return cells
}

const BRUSH = {
  1: [[0, 0]],
  2: [[0, 0], [1, 0], [0, 1], [1, 1]],
  3: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]],
  4: [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]],
}
const disc = r => { const out = []; for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) if (Math.hypot(x, y) <= r) out.push([x, y]); return out }

// The kinds of tunnel: how wide it runs (brushes it changes between), how
// much it winds (radians off the straight line), how often it opens into a pocket.
export const TUNNELS = {
  crawl:   { brushes: [1, 1, 1, 2], bend: 1.15, pocket: 0 },
  passage: { brushes: [2, 2, 3, 1], bend: 0.85, pocket: 0.02 },
  gallery: { brushes: [3, 4, 4, 2], bend: 0.45, pocket: 0.035 },
}

export function carveCaves(map, { hall = null } = {}) {
  const h = map.length, w = map[0].length
  const inside = (x, y) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && !byTheStair(x, y)
  const dig = (x, y, roomId) => {
    if (!inside(x, y)) return
    const c = map[y][x]
    if (c.tile === TILE.WALL) { c.tile = TILE.FLOOR; if (roomId != null) c.roomId = roomId }
  }
  const stamp = (x, y, cells, roomId) => { for (const [dx, dy] of cells) dig(x + dx, y + dy, roomId) }

  // ── chambers ────────────────────────────────────────────────────────────
  const claimed = new Uint8Array(w * h)          // a chamber's cells and three cells round them
  const rooms = []
  const fits = cells => cells.every(c => c.x >= 2 && c.y >= 2 && c.x < w - 2 && c.y < h - 2 && !byTheStair(c.x - 1, c.y - 1) && !claimed[c.y * w + c.x])
  function settle(cells, cx, cy, extra = {}) {
    const id = rooms.length
    let x0 = w, y0 = h, x1 = 0, y1 = 0
    for (const c of cells) {
      dig(c.x, c.y, id)
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y)
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const nx = c.x + dx, ny = c.y + dy
        if (nx >= 0 && ny >= 0 && nx < w && ny < h) claimed[ny * w + nx] = 1
      }
    }
    // (the box as the room-and-corridor rooms have it: its first row and column are rock)
    const room = { id, shape: 'cave', x: x0 - 1, y: y0 - 1, w: x1 - x0 + 3, h: y1 - y0 + 3, center: { x: Math.round(cx), y: Math.round(cy) }, size: cells.length, ...extra }
    rooms.push(room)
    return room
  }

  // the great hall first, far from the way in: a blob with the lair's box inside it
  let hallAt = null
  if (hall) {
    const rx = hall.w / 2 + 5, ry = hall.h / 2 + 4
    for (let i = 0; i < 40 && !hallAt; i++) {
      const cx = Math.round(w - rx * 1.25 - 2 - between(0, 3)), cy = Math.round(between(ry * 1.25 + 2, h - ry * 1.25 - 3))
      const cells = chamberCells(cx, cy, rx, ry, 2, 0.6)
      const ox = cx - Math.floor(hall.w / 2), oy = cy - Math.floor(hall.h / 2)
      for (let y = oy + 1; y < oy + hall.h - 1; y++) for (let x = ox + 1; x < ox + hall.w - 1; x++) cells.push({ x, y })
      if (fits(cells)) hallAt = { ox, oy, room: settle(cells, cx, cy, { hall: true }) }
    }
  }
  // the landing by the way in, then as many chambers as find room
  for (let i = 0; i < 40 && rooms.length < (hallAt ? 2 : 1); i++) {
    const cx = between(11, 15), cy = between(14, 19)
    const cells = chamberCells(cx, cy, between(4.5, 6), between(3.5, 5), 1, 1)
    if (fits(cells)) settle(cells, cx, cy)
  }
  const want = Math.round(w * h / 520)
  for (let i = 0; i < 400 && rooms.length < want; i++) {
    const big = roll() < 0.3, shrink = i > 200 ? 0.75 : 1
    const rx = (big ? between(8, 11) : between(5, 8)) * shrink, ry = (big ? between(6, 8) : between(4, 6)) * shrink
    const cx = between(rx + 3, w - rx - 3), cy = between(ry + 3, h - ry - 3)
    const cells = chamberCells(cx, cy, rx, ry, Math.floor(roll() * 3), 1)
    if (fits(cells)) settle(cells, cx, cy)
  }
  // a chamber's centre is ground whatever its rim did
  for (const r of rooms) stamp(r.center.x, r.center.y, BRUSH[3], r.id)

  // ── tunnels ─────────────────────────────────────────────────────────────
  // From a to b: a line that winds, cut cell by cell (each step shares a side
  // with the last, so what it joins is joined for the game's four-way walk).
  function tunnel(ax, ay, bx, by, kind = 'passage', side = 0) {
    const style = TUNNELS[kind] ?? TUNNELS.passage
    const clampX = x => Math.max(2, Math.min(w - 3, x)), clampY = (x, y) => Math.max(x <= 6 ? 10 : 2, Math.min(h - 3, y))
    let x = ax, y = ay, cx = Math.round(ax), cy = Math.round(ay)
    const far = Math.hypot(bx - ax, by - ay) || 1
    const phase = between(0, 6.28), pace = between(0.1, 0.22)
    let brush = BRUSH[pick(style.brushes)], hold = 0
    const cut = () => {
      stamp(cx, cy, brush)
      if (style.pocket && roll() < style.pocket) stamp(cx, cy, disc(between(1.8, 2.8)))
    }
    const walkTo = (tx, ty) => {
      while (cx !== tx || cy !== ty) {
        if (cx !== tx && (cy === ty || roll() < 0.5)) cx += tx > cx ? 1 : -1
        else cy += ty > cy ? 1 : -1
        cut()
      }
    }
    cut()
    for (let n = 0; n < 3000; n++) {
      const dx = bx - x, dy = by - y, d = Math.hypot(dx, dy)
      if (d < 1) break
      const near = Math.min(1, d / 6), done = 1 - d / far
      const turn = (style.bend * Math.sin(n * pace + phase) + side * Math.sin(Math.PI * Math.max(0, Math.min(1, done)))) * near
      const a = Math.atan2(dy, dx) + Math.max(-1.3, Math.min(1.3, turn))
      x = clampX(x + Math.cos(a) * 0.5)
      y = clampY(x, y + Math.sin(a) * 0.5)
      if (--hold < 0) { brush = BRUSH[pick(style.brushes)]; hold = 4 + Math.floor(roll() * 10) }
      walkTo(Math.round(x), Math.round(y))
    }
    brush = BRUSH[1]
    walkTo(Math.round(bx), Math.round(by))
  }
  const kinds = ['crawl', 'passage', 'passage', 'gallery', 'fork']
  function join(a, b) {
    const kind = pick(kinds)
    if (kind === 'fork') {
      // two ways round a rock that meet again
      const each = pick(['crawl', 'passage'])
      tunnel(a.center.x, a.center.y, b.center.x, b.center.y, each, 0.9)
      tunnel(a.center.x, a.center.y, b.center.x, b.center.y, each, -0.9)
    } else tunnel(a.center.x, a.center.y, b.center.x, b.center.y, kind)
    links.add(`${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`)
  }
  const links = new Set()
  const apart = (a, b) => Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y)
  // every chamber reached (the nearest unreached one, from whichever reached one is nearest it)
  const reached = new Set([rooms[0]])
  while (reached.size < rooms.length) {
    let best = null
    for (const a of reached) for (const b of rooms) {
      if (reached.has(b)) continue
      const d = apart(a, b)
      if (!best || d < best.d) best = { d, a, b }
    }
    join(best.a, best.b)
    reached.add(best.b)
  }
  // and some ways round: a chamber to a near one it is not yet joined to
  for (const a of rooms) {
    if (roll() > 0.35) continue
    const near = rooms.filter(b => b !== a && !links.has(`${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`)).sort((p, q) => apart(a, p) - apart(a, q))[0]
    if (near && apart(a, near) < Math.max(w, h) * 0.45) join(a, near)
  }

  // ── nooks: dead ends off a chamber, each ending in a pocket ─────────────
  const nooks = []
  const rock = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!inside(x + dx, y + dy) || map[y + dy][x + dx].tile !== TILE.WALL) return false; return true }
  for (let i = 0; i < 60 && nooks.length < Math.max(2, Math.round(rooms.length / 3)); i++) {
    const from = pick(rooms), t = between(0, Math.PI * 2), far = between(8, 14) + Math.max(from.w, from.h) / 2
    const nx = Math.round(from.center.x + Math.cos(t) * far), ny = Math.round(from.center.y + Math.sin(t) * far)
    if (nx < 4 || ny < 4 || nx > w - 5 || ny > h - 5 || !rock(nx, ny, 3)) continue
    tunnel(from.center.x, from.center.y, nx, ny, 'crawl')
    stamp(nx, ny, disc(between(1.5, 2.2)))
    nooks.push({ x: nx, y: ny })
  }

  // ── the rock worn smooth: a point of rock with ground on most sides goes ─
  for (let pass = 0; pass < 2; pass++) {
    const go = []
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (map[y][x].tile !== TILE.WALL || !inside(x, y)) continue
      let open = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && map[y + dy][x + dx].tile !== TILE.WALL) open++
      if (open >= 5) go.push(map[y][x])
    }
    for (const c of go) c.tile = TILE.FLOOR
  }
  // (a cell worn open inside a chamber's box is that chamber's ground)
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const c = map[y]?.[x]
    if (c && c.tile === TILE.FLOOR && c.roomId == null && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => map[y + dy]?.[x + dx]?.roomId === r.id)) c.roomId = r.id
  }

  // ── rocks standing in the larger chambers (never the hall: the lair's own) ─
  for (const r of rooms) {
    if (r.hall || r.size < 110) continue
    const count = 1 + Math.floor(roll() * 3)
    for (let i = 0, tries = 0; i < count && tries < 30; tries++) {
      const x = Math.round(between(r.x + 3, r.x + r.w - 4)), y = Math.round(between(r.y + 3, r.y + r.h - 4))
      const shape = pick([[[0, 0]], [[0, 0]], [[0, 0], [1, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]]])
      if (Math.hypot(x - r.center.x, y - r.center.y) < 3.5) continue
      // ground all round it, two cells deep: it never closes a way
      let clear = true
      for (let dy = -2; dy <= 3 && clear; dy++) for (let dx = -2; dx <= 4 && clear; dx++) if (map[y + dy]?.[x + dx]?.tile !== TILE.FLOOR || map[y + dy][x + dx].roomId !== r.id) clear = false
      if (!clear) continue
      if (shape.length === 1) map[y][x].tile = TILE.COLUMN
      else for (const [dx, dy] of shape) { map[y + dy][x + dx].tile = TILE.WALL; map[y + dy][x + dx].roomId = null }
      i++
    }
  }

  return { rooms, hall: hallAt, nooks, tunnel }
}
