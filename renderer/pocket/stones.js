// What stops him on the Kalevanlinna map, and what does not (docs: the design
// "Pocket regions by plan", section 4). The user, 2026-12-24: small rocks that
// block him "look more like decorations and don't provide any meaningful
// obstacles". So:
//   - a small stone, one tile big, lies on the ground as flowers and bones do,
//     and he walks over it (loosen)
//   - mountain rock that stands has body: every cell of it in a 2 x 2 of rock,
//     no patch of it under 12 cells. What has none looks like a loose stone
//     and would stop him all the same: it is taken away, a small stone left
//     here and there (bodyOnly)
//   isLoose, isRock     the two by a skin's name
//   loosen, bodyOnly    over a builder, before its edges are drawn
//   noBody              which cells of rock on a grid have none
//   openCell, bodyOnMap the same over finished cells (the city's own, which
//                       the outside map copies)
//   veinRock            which of the rock has copper in it: how it is drawn, no
//                       more (data/scenery-kaleva.js)
// Pure in what it is handed; DOM-free.
import { isWaterSkin } from '../terrain/lib.js'
import { MTN } from '../terrain/mountain.js'
import { hash } from '../terrain/edges.js'
import { hash as chance, noise2 } from '../wilds/rand.js'
import { copperOf } from '../data/scenery-kaleva.js'
import { TILE } from '../systems/entities.js'

export const isLoose = skin => !!skin && /^ow_(mtn_rock_\d|rock_gray(_moss)?_\d)$/.test(skin)
export const isRock = skin => !!skin && /^ow_mtn_(lat|ridge)/.test(skin)

// the least a patch of rock may be
const LEAST = 12

// Every small stone on a builder that shuts a cell opened, but one standing in
// water (nobody walks there) and what lies on the map's border. Hands back how
// many.
export function loosen(b) {
  const loose = b.palette.map(isLoose), wet = b.palette.map(isWaterSkin)
  let n = 0
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const p = b.prop[y][x]
    if (p < 0 || !loose[p] || b.walkG[y][x] || wet[b.ground[y][x]] || b.isBorder(x, y)) continue
    b.unblock(x, y); n++
  }
  return n
}

// The cells of rock that have no body, `go`, on a grid (`rock`: 1 where rock
// stands; `ours(x, y)`: whether a cell is ours to take). Off the grid counts
// as rock, so a range that runs off a map's edge has body there.
export function noBody(w, h, rock, ours, least = LEAST) {
  const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h || rock[y * w + x] === 1
  const block = (x, y) => at(x, y) && at(x + 1, y) && at(x, y + 1) && at(x + 1, y + 1)
  const go = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!rock[y * w + x] || block(x, y) || block(x - 1, y) || block(x, y - 1) || block(x - 1, y - 1)) continue
    if (ours(x, y)) go.push(y * w + x)
  }
  // (what is left keeps its block: one look is enough)
  const thin = go.length, left = Uint8Array.from(rock), seen = new Uint8Array(w * h)
  for (const i of go) left[i] = 0
  let small = 0
  for (let s = 0; s < w * h; s++) {
    if (!left[s] || seen[s]) continue
    const patch = [s]
    let stays = false
    seen[s] = 1
    for (const i of patch) {
      const x = i % w, y = (i - x) / w
      if (!ours(x, y)) stays = true
      for (const [X, Y] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (X < 0 || Y < 0 || X >= w || Y >= h) { stays = true; continue }
        const j = Y * w + X
        if (left[j] && !seen[j]) { seen[j] = 1; patch.push(j) }
      }
    }
    if (patch.length >= least || stays) continue
    small++
    for (const i of patch) go.push(i)
  }
  return { go, thin, small }
}
// what is left lying where rock went: a small stone on one cell in four, by tile
const leftAt = (X, Y) => hash(X, Y, 1101) % 4 === 0 ? MTN.rock[hash(X, Y, 1102) % MTN.rock.length] : null

// Rock with no body taken off a builder, before its rim is drawn. `ours(x, y)`:
// which cells may be taken (rock that is not ours counts for its neighbours; a
// patch under `least` goes only if all of it is ours). `also(x, y)`: a cell that
// is rock and has none to see, a massif going on behind what towers up before
// it; never taken. Hands back the count of thin cells, of patches too small, and
// of cells that went.
export function bodyOnly(b, { least = LEAST, ours = () => true, also = () => false } = {}) {
  const { w, h } = b, is = b.palette.map(isRock), rock = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = b.prop[y][x]; if ((p >= 0 && is[p]) || also(x, y)) rock[y * w + x] = 1 }
  const { go, thin, small } = noBody(w, h, rock, (x, y) => ours(x, y) && !also(x, y), least)
  for (const i of go) {
    const x = i % w, y = (i - x) / w, stone = leftAt(b.origin.x + x, b.origin.y + y)
    b.clearProp(x, y)
    if (stone) b.p(x, y, stone, { walkable: true })
  }
  return { thin, small, cells: go.length }
}

// A finished cell he can walk on from now on, whatever lies on it.
export function openCell(c) { c.tile = TILE.FLOOR; delete c.losClear; delete c.losSoft; delete c.losTall }

// Rock with no body taken off finished cells, their rims drawn already: the
// rock beside what went shows its face to it.
const LATTICE = /^ow_mtn_lat_(\d+)_(\d+)$/
export function bodyOnMap(map) {
  const h = map.length, w = map[0].length, rock = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isRock(map[y][x].overlay)) rock[y * w + x] = 1
  const { go, thin, small } = noBody(w, h, rock, () => true)
  for (const i of go) {
    const x = i % w, y = (i - x) / w, c = map[y][x], stone = leftAt(x, y)
    if (stone) c.overlay = stone; else delete c.overlay
    openCell(c)
    // (a lattice cell's first number: its open sides, 1 N 2 E 4 S 8 W)
    for (const [X, Y, side] of [[x, y + 1, 1], [x - 1, y, 2], [x, y - 1, 4], [x + 1, y, 8]]) {
      const beside = map[Y]?.[X], m = LATTICE.exec(beside?.overlay ?? '')
      if (m) beside.overlay = `ow_mtn_lat_${+m[1] | side}_${m[2]}`
    }
  }
  return { thin, small, cells: go.length }
}

// Copper in the rock round (cx, cy) on finished cells: in patches, and the more
// of it the nearer. The last thing done to a cell, for its name is another's then.
const COPPER_REACH = 58
export function veinRock(map, cx, cy, seed) {
  for (let y = Math.max(0, cy - COPPER_REACH); y <= Math.min(map.length - 1, cy + COPPER_REACH); y++) for (let x = Math.max(0, cx - COPPER_REACH); x <= Math.min(map[0].length - 1, cx + COPPER_REACH); x++) {
    const c = map[y][x]
    if (!isRock(c.overlay)) continue
    const much = Math.min(0.6, (COPPER_REACH - Math.hypot(x - cx, y - cy)) / 60), patch = Math.min(1, (noise2(seed + 132, x, y, { freq: 1 / 6, octaves: 1 }) - 0.3) * 2)
    if (much > 0 && patch > 0 && chance(seed, x, y, 131) < much * patch) c.overlay = copperOf(c.overlay)
  }
}
