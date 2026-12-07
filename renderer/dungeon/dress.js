// Dressing a dungeon: every wall drawn by what lies round it.
//
// The generator (systems/map.js) leaves a wall as one kind of cell, and the
// game drew every one of them as the same square of brick. Here a wall cell
// becomes one of two things:
//
//   a FACE  where there is floor south of it: the side of the wall one
//           looks at, one cell tall. With wall behind it, the cell north
//           carries the wall's rim, and is seen whenever the face is
//           (`seeUp`, systems/entities.js: no ray reaches past a face);
//           a wall one cell thick carries its rim on the face itself.
//   a TOP   everywhere else: the dark mass, with a rim wherever it ends.
//           Which rim is the mask of its eight neighbours (a face counts
//           as an end: the mass stops above it).
//
// A kit (data/dungeon-kits.js) names the tile for each; the dressing sets
// `skin`, `deco`, `overlay`, `seeUp` and `core` on cells. Cells a painted
// structure owns (`locked`) keep their painting.
//
// It changes what a cell IS in one case, the back of a wall. A face is a
// wall seen standing one cell tall, so the top drawn over it lies a row north
// of where the wall stands: the northmost row of a mass (floor north of it,
// wall south) is its top's far edge with open ground under it. That row is
// walked under, as the north row of a wall or a roof is in the city
// (wilds/over.js): the cell becomes floor with `over: true`, its top's
// picture kept as its `overlay`, and the renderer draws that over whoever
// stands there (render/tile-layer.js drawOver), and cuts him at the wall
// behind it (render/canvas.js clipBehind). One row, never two; it never
// joins two places, because the row south of it stays wall. `shut` names
// cells that stay closed (the ends of a band of spike plates, or one would
// walk round the band unseen).
import { TILE } from '../systems/entities.js'

export const N = 1, E = 2, S = 4, W = 8, NE = 16, SE = 32, SW = 64, NW = 128
// an inner corner counts only where both its sides are closed
export const canon = m => m & ~((m & (N | E) ? NE : 0) | (m & (S | E) ? SE : 0) | (m & (S | W) ? SW : 0) | (m & (N | W) ? NW : 0))

const FLOORS = new Set([TILE.FLOOR, TILE.SAND])

// what a map's walls are: solid (wall, or off the map), a face, open to a top
export function wallsOf(map) {
  const h = map.length, w = map[0]?.length ?? 0
  const solid = (x, y) => x < 0 || y < 0 || x >= w || y >= h || map[y][x].tile === TILE.WALL
  const isFace = (x, y) => solid(x, y) && y + 1 < h && !solid(x, y + 1)
  const open = (x, y) => !solid(x, y) || isFace(x, y)
  const mask = (x, y) => canon(
    (open(x, y - 1) ? N : 0) | (open(x + 1, y) ? E : 0) | (open(x, y + 1) ? S : 0) | (open(x - 1, y) ? W : 0) |
    (open(x + 1, y - 1) ? NE : 0) | (open(x + 1, y + 1) ? SE : 0) | (open(x - 1, y + 1) ? SW : 0) | (open(x - 1, y - 1) ? NW : 0))
  return { w, h, solid, isFace, open, mask }
}

const pick = (list, r) => {
  let total = 0
  for (const [, wt] of list) total += wt
  let at = r * total
  for (const [name, wt] of list) { at -= wt; if (at < 0) return name }
  return list[list.length - 1][0]
}

// opts: depth (which floors the kit lays), rng, taken (a Set of "x,y" where
// something will stand: no prop is put there), shut (a Set of "x,y" that
// are not opened to walk under), behind (false: no wall is walked behind)
export function dressDungeon(map, kit, { depth = 1, rng = Math.random, taken = null, shut = null, behind = true } = {}) {
  if (!kit) return map
  const { w, h, solid, isFace, mask } = wallsOf(map)
  const floors = kit.floors?.(depth) ?? null
  const free = (x, y) => !taken?.has(`${x},${y}`)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = map[y][x]
    if (c.locked) continue
    if (c.tile === TILE.WALL) {
      if (isFace(x, y)) {
        const l = !solid(x - 1, y), r = !solid(x + 1, y), ends = l && r ? 'lr' : l ? 'l' : r ? 'r' : 'm'
        const backed = solid(x, y - 1) && y > 0
        c.skin = backed ? kit.face(ends, rng(), depth) : kit.faceCap(ends)
        if (backed) c.seeUp = 1
        // something on the wall: only in the middle of a run, and never two side by side
        const hung = backed && ends === 'm' && free(x, y) && !map[y][x - 1]?.overlay ? kit.hung?.(depth, rng()) : null
        if (hung) c.overlay = hung
      } else c.skin = kit.top(mask(x, y))
      continue
    }
    if (c.tile === TILE.COLUMN) {
      if (kit.pillar) { c.skin = pick(floors ?? kit.floors(1), rng()); c.overlay = kit.pillar }
      continue
    }
    if (!FLOORS.has(c.tile)) continue
    if (floors && !(kit.keepSkins && c.skin)) c.skin = pick(floors, rng())
    if (kit.shade && isFace(x, y - 1) && !c.deco) c.deco = kit.shade
    // what lies about: in a room, by a wall, where nothing else is
    if (kit.litter && c.roomId != null && !c.overlay && free(x, y)) {
      const byWall = solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)
      const corner = (solid(x - 1, y) || solid(x + 1, y)) && (solid(x, y - 1) || solid(x, y + 1))
      const lit = kit.litter(depth, { byWall, corner, underFace: isFace(x, y - 1), cornerNW: solid(x - 1, y) && solid(x, y - 1), cornerNE: solid(x + 1, y) && solid(x, y - 1) }, rng())
      if (lit) c.overlay = lit
    }
  }
  // the rim over a run of faces turns a corner at each end of the run: the
  // top beside a face shows the cell above it too, or the rim would end in a notch
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) {
    const c = map[y][x]
    if (c.tile !== TILE.WALL || c.locked || isFace(x, y) || c.seeUp) continue
    if ((isFace(x - 1, y) && map[y][x - 1].seeUp) || (isFace(x + 1, y) && map[y][x + 1].seeUp)) c.seeUp = 1
  }
  // The back of a wall (see the head of this file). Chosen on the walls as
  // they stood, then opened together: opening one row must not make the next
  // row a back.
  if (behind && kit.behind !== false) {
    const backs = []
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const c = map[y][x], north = map[y - 1][x]
      if (c.tile !== TILE.WALL || c.locked || isFace(x, y) || !solid(x, y + 1)) continue
      if (!FLOORS.has(north.tile) || north.locked || shut?.has(`${x},${y}`)) continue
      // (ground beside it must be the ground north of it, round the corner:
      // else opening it would join two places that only met at a corner)
      if ((!solid(x - 1, y) && solid(x - 1, y - 1)) || (!solid(x + 1, y) && solid(x + 1, y - 1))) continue
      backs.push(c, north)
    }
    for (let i = 0; i < backs.length; i += 2) {
      const c = backs[i], north = backs[i + 1]
      c.overlay = c.skin
      c.skin = north.skin ?? (north.tile === TILE.SAND ? 'sand' : 'floor')
      c.tile = north.tile
      c.over = true
      delete c.seeUp
    }
    // A wall that stayed shut (one cell thick, or kept shut) is stood behind
    // all the same: whoever stands north of it has his feet cut at its edge,
    // not drawn on its top (render/canvas.js clipBehind).
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const c = map[y][x]
      if (FLOORS.has(c.tile) && !c.over && !c.locked && map[y + 1][x].tile === TILE.WALL && !map[y + 1][x].locked) c.footBehind = 1
    }
  }
  // The middle of a small rock: mass that no floor touches, shut in by walls
  // one does see. Left unseen it would show as a hole in the rock, so it is
  // marked `core` and seen with the walls round it (systems/entities.js
  // computePlayerFOV). The inside of a great mass stays unseen: it is the dark.
  const seen = new Set(seeable(map)), done = new Set()
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (seen.has(map[y][x]) || done.has(map[y][x]) || map[y][x].locked) continue
    const pocket = [], queue = [[x, y]]
    let small = true
    done.add(map[y][x])
    while (queue.length) {
      const [cx, cy] = queue.pop()
      pocket.push(map[cy][cx])
      if (pocket.length > CORE_MAX) small = false
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = map[cy + dy]?.[cx + dx]
        if (!n) { small = false; continue }                  // (it runs to the map's edge)
        if (seen.has(n) || done.has(n)) continue
        done.add(n)
        queue.push([cx + dx, cy + dy])
      }
    }
    if (small) for (const c of pocket) c.core = 1
  }
  return map
}

const CORE_MAX = 8

// every cell a player can ever have seen: the open cells, the walls round
// them, the rim rows over the faces, and the middles of small rocks once
// dressDungeon has marked them (for a picture of a whole level)
export function seeable(map) {
  const { w, h, solid } = wallsOf(map), out = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let near = false
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (!solid(x + dx, y + dy)) { near = true; break }
    if (near) { out.push(map[y][x]); const up = map[y].length && map[y][x].seeUp ? map[y - 1]?.[x] : null; if (up) out.push(up) }
    else if (map[y][x].core) out.push(map[y][x])
  }
  return out
}
