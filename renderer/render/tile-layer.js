// The cached tile layer. Drawing every on-screen cell through drawTile each
// frame — some 700 scaled sprite blits at 1024x693 — was the single largest
// frame cost with the software canvas Electron falls back to here. Instead
// the map is baked into CHUNK x CHUNK-cell offscreen images on demand and a
// frame blits one image per visible chunk. A chunk is rebaked when its
// `marks` change, the number of explored cells in it plus the number of
// guessed ones (both flags only ever turn on, so the sum moves whenever
// either does), or a system marks one of its cells dirty
// (systems/tile-dirty.js); the whole cache is dropped when the map identity
// changes, so only the current map is held.
//
// Fog of war (explored but out of sight) still draws per frame, since it
// moves with the player — but as one rect per horizontal run of fogged
// cells instead of one per cell. In a dark dungeon the light pass's dark
// says what is out of sight, and the Renderer asks for no such fog
// (`sightFog` false; render/canvas.js).
//
// Land only guessed at (behind a dune crest: `guessed` and not explored,
// systems/entities.js computePlayerFOV) is baked as plain desert ground
// (tiles.js guessSkin, drawTile's 'guess' part) and always fogged, in the
// ground pass, whatever its `over` flag says: nothing of a top is drawn on
// land nobody has seen.
//
// Cells that are walked under (`over`, wilds/over.js: a roof's top row, a
// gate's arch) are baked in two parts: their ground with the rest, and what
// stands on them into a second image of the chunk, its `top`, which
// drawOver blits after the people. A chunk without such a cell has no top.
// Only the strips of the top that hold anything are blitted (`top.rects`, one
// per run of such cells along a row): a roof's first row is a few cells of a
// chunk, and a blit of the whole see-through image cost a street of houses a
// fifth of its frames on the software canvas.
// Their fog is laid in drawOver too, once over ground and top together.
//
// Scenery (setScenery; scenery/place.js) is baked with the ground: a cell
// whose overlay a look's recipe replaces is drawn bare, and after the cells
// come the pictures, back to front, of every explored root cell in the chunk
// and in the margin a picture can reach in from (a column to either side,
// BOX.up rows below). So a crown that crosses a chunk border is in both
// bakes, cut by each canvas, and the marks and the dirty cells that force a
// rebake reach that margin too. With no scenery set, or the look `today`,
// nothing here differs from before.
//
// A square of a big picture that lies on a cell (`lies`, render/sheet.js) goes
// down after all the ground of the bake and what the scenery puts on it, and
// before anything that stands.
//
// Ground may be painted (setBeds; render/beds.js): a cell the painter has a ground
// for (its `bed`) is drawn without its tile. The painter's dots, four rows of cells
// at a time brought to size, go over all the tiles and over what the look lays on the
// ground of those, for they have the borders, which reach some way into the tiles beside
// such a cell. What lies on painted ground, and all that stands, comes after them.
import { groundCam } from './frame-budget.js'
import { seeKey } from './see-behind.js'
import { TILE } from '../systems/entities.js'
import { takeDirtyTiles, markTileDirty } from '../systems/tile-dirty.js'
import { drawTile } from './tiles.js'
import { itemsIn, sceneryOf, backToFront, rootOf, artOf, nearOf, tileOf, BOX, REACH, CELL } from '../scenery/place.js'
import { drawItems, itemBox } from '../scenery/draw.js'
import { readyOnce } from '../scenery/pictures.js'
import { KEEP_SEEN } from '../data/scenery.js'
import { isBuilding } from '../data/scenery-village.js'

// What the layer is given (setScenery) made ready for use: null when there
// is nothing to draw (no look, the look `today`, or pictures not built yet).
function useScenery(sc) {
  if (!sc?.look || !sc.pictures) return null
  let any = false
  for (const _ in sc.look.recipes) { any = true; break }
  if (!any || !readyOnce(sc.look, sc.pictures)) return null
  return { look: sc.look, pictures: sc.pictures, offX: sc.offX ?? 0, offY: sc.offY ?? 0, seed: sc.seed ?? 0, offAt: sc.offAt ?? null }
}
const exploredAt = map => (x, y) => !!map[y]?.[x]?.explored
// The world tile the scenery takes a map cell for: the cell's own `place`, else
// by the offset there (`offAt`, asked cell by cell), else by the map's one.
function worldTile(sc, map, x, y) {
  const o = sc.offAt?.(x, y) ?? sc
  return tileOf(map, x, y, o.offX, o.offY)
}
// A look may draw what stands on a cell as another tile (`look.art`: a roof
// laid with thatch, on one house and not on the next): the cell as that look
// draws it. The cell itself is not changed; where the other tile is not
// loaded the cell's own is drawn.
export function dressed(sc, nameAt, t, col, row, sprites) {
  const art = sc?.look.art
  if (!art || !t.overlay) return t
  const o = sc.offAt ? sc.offAt(col, row) : sc
  const name = art(nearOf(nameAt, col, row), t.overlay, o.offX + col, o.offY + row, sc.seed)
  return name && name !== t.overlay && sprites[name] ? { __proto__: t, overlay: name } : t
}
// What lies on the ground waits until all the ground it lies on is seen:
// the floor of a wood never spreads onto the dark beside it. (A tree stands
// whole once its own cell is seen, its crown over the dark and all.) A
// picture made to be `cut` (the deeper water, data/scenery-water.js) does
// not wait: it is drawn on the cells seen so far (`clip`), so water is no
// paler at the rim of what one has seen. The items come with the ones on the
// ground first; `seen` is exploredAt(map).
function onSeenGround(items, pictures, seen) {
  if (!items.length || !items[0].under) return items
  const out = []
  for (const it of items) {
    if (!it.under) { out.push(it); continue }
    const b = itemBox(it, pictures)
    if (!b) continue
    let all = true, cells = null
    for (let y = Math.floor(b.y0 / CELL); y <= Math.floor((b.y1 - 1) / CELL); y++) {
      for (let x = Math.floor(b.x0 / CELL); x <= Math.floor((b.x1 - 1) / CELL); x++) {
        if (seen(x, y)) (cells ??= []).push([x, y])
        else all = false
      }
    }
    if (all) out.push(it)
    else if (cells && pictures[it.pic]?.cut) out.push({ ...it, clip: cells })
  }
  return out
}
// With scenery the things of a bake go down in this order, over the cells'
// bare ground: what lies on the ground (the floor of a wood), the squares of
// big pictures that lie on it (`lies`), what stands on the cells no recipe
// replaces (a rock, a stump, a house: `stand`), the scenery that stands, back
// to front, and last the things kept in sight (`late`; data/scenery.js
// KEEP_SEEN). The three lists hold [px, py, cell, ...]. `items` come from
// itemsIn, the ones on the ground first.
// (A few items a step: bakeSteps.)
function* drawOverGround(ctx, sc, items, lies, stand, late, S, sprites, ox, oy) {
  let n = 0
  while (n < items.length && items[n].under) n++
  yield* drawUnder(ctx, sc, items.slice(0, n), S, ox, oy)
  drawCells(ctx, lies, 'lies', S, sprites)
  drawCells(ctx, stand, 'overlay', S, sprites)
  for (let i = n; i < items.length; i += DRAWN_A_STEP) { drawItems(ctx, items.slice(i, i + DRAWN_A_STEP), sc.pictures, S / CELL, ox, oy); yield }
  drawCells(ctx, late, 'overlay', S, sprites)
}
function* drawUnder(ctx, sc, items, S, ox, oy) {
  for (let i = 0; i < items.length; i += DRAWN_A_STEP) { drawItems(ctx, items.slice(i, i + DRAWN_A_STEP), sc.pictures, S / CELL, ox, oy); yield }
}
// one part of every cell of a list [px, py, cell, ...]
function drawCells(ctx, list, part, S, sprites) {
  if (list) for (let i = 0; i < list.length; i += 3) drawTile(ctx, list[i + 2].tile, list[i], list[i + 1], S, sprites, list[i + 2], part)
}

// Chunks with scenery baked again in one frame because more of them was
// seen, and the most frames one of them waits its turn (see draw).
const SCENERY_BAKES = 1
const WAIT = 3

// How long a frame may spend on the chunks past the screen's edge, ms.
const AHEAD_MS = 2

// When the map is taken for another that has most of the same cells (rekey
// `another`), a chunk on the screen that is not the same there keeps its old
// picture while the new one is baked, TURN_MS a frame, and that one then fades out
// over it for FADE_MS.
const TURN_MS = 5
export const FADE_MS = 400

// How far off `far(x, y)` the nearest cell is that is not the same on `map`, (dx, dy)
// cells over, of all that the picture of chunk (cx, cy) of `was` is made of: its
// own cells, and those its scenery reads. Infinity if all of them are. (`off`,
// `offNow`: the world tile of either map's cell (0, 0). Two that look the same
// are dressed otherwise where they lie elsewhere in the world.)
function changedBy(was, map, cx, cy, dx, dy, off, offNow, far) {
  const side = BOX.side + REACH, x0 = cx * CHUNK, y0 = cy * CHUNK
  let least = Infinity
  for (let y = y0 - BOX.down - REACH; y < y0 + CHUNK + BOX.up + REACH; y++) {
    const from = was[y], to = map[y + dy]
    if (!from && !to) continue
    for (let x = x0 - side; x < x0 + CHUNK + side; x++) {
      const a = from?.[x], b = to?.[x + dx]
      if (a === b) continue
      let same = a && b && a.tile === b.tile && a.skin === b.skin && (a.overlay ?? null) === (b.overlay ?? null) && (a.deco ?? null) === (b.deco ?? null) && !a.over === !b.over
      if (same) { const p = worldTile(off, was, x, y), q = worldTile(offNow, map, x + dx, y + dy); same = p.X === q.X && p.Y === q.Y }
      if (!same) least = Math.min(least, far(x, y))
    }
  }
  return least
}

// May a chunk be carried to `map` as chunk (nx, ny), where the two maps hold the
// same cells only inside `keep` (rekey)? Not one clear of it. One whose picture is
// drawn from cells past it (its own, and the margin its scenery reads) is `owed` a
// bake if any of those was seen, and its scenery is worked out anew when it is next needed.
function carried(chunk, keep, was, map, nx, ny, dx, dy) {
  const x0 = nx * CHUNK, y0 = ny * CHUNK, x1 = x0 + CHUNK - 1, y1 = y0 + CHUNK - 1
  if (x1 < keep.x0 || x0 > keep.x1 || y1 < keep.y0 || y0 > keep.y1) return false
  const seen = t => !!t && (!!t.explored || !!t.guessed)
  const mx = BOX.side + REACH, mu = BOX.down + REACH, md = BOX.up + REACH
  let past = false, owed = false
  for (let y = y0 - mu; y <= y1 + md && !owed; y++) for (let x = x0 - mx; x <= x1 + mx; x++) {
    if (x >= keep.x0 && x <= keep.x1 && y >= keep.y0 && y <= keep.y1) continue
    past = true
    if (seen(map[y]?.[x]) || seen(was[y - dy]?.[x - dx])) { owed = true; break }
  }
  if (past) chunk.scene = chunk.stale = null
  chunk.owed ||= owed
  return true
}

// Is the cell's overlay left out, scenery standing there instead? Only when
// the cell that draws it (itself, or the trunk under a tree's top) is seen.
function bareAt(sc, map, nameAt, x, y) {
  const root = rootOf(sc.look, nameAt, x, y)
  return !!root && !!map[root.y]?.[root.x]?.explored
}

export const CHUNK = 16   // cells per chunk side; 512 px at S = 32
// A baked chunk is a megabyte of canvas. Every map before the Wilds had at
// most a few dozen chunks; a 240x240 window has 225, so the cache drops the
// ones farthest from the view once it holds more than this (counted in
// canvases: a chunk with a top is two).
export const MAX_CHUNKS = 64
const KEEP_CHUNKS = 48

// A mushroom trip recolours the world itself. The bakes stay in their own
// colours — they outlive the trip — and each chunk keeps a hue-rotated copy
// beside it, rebuilt a couple of chunks a frame so the software canvas never
// stalls on a wall of filtered blits. The whole world turns as one: giving
// chunks their own hues drew a hard 512-px seam across the ground, which reads
// as a broken renderer rather than as a trip. Colour varies across the view
// through the rainbow layer instead, which is smooth.
const HUE_STEPS = 12
const STEP_DEG = 360 / HUE_STEPS
export const HUE_BUDGET = 2   // chunks recoloured per frame

// Stairs render even before they are explored and are never fogged: the
// descent is always something the player can see coming.
const isStair = id => id === TILE.STAIR || id === TILE.STAIRS_UP || id === TILE.STAIRS_DOWN

function viewCells(map, S, camX, camY, W, H) {
  return {
    c0: Math.max(0, Math.floor(camX / S)),
    c1: Math.min(map[0].length, Math.ceil((camX + W) / S)),
    r0: Math.max(0, Math.floor(camY / S)),
    r1: Math.min(map.length, Math.ceil((camY + H) / S)),
  }
}

// `over`: the fog of the cells walked under (drawOver) or of all the others
// (draw), with the land only guessed at. `sightFog` false: no fog over cells
// explored and out of sight (where the light pass draws the dark, render/
// canvas.js); the land only guessed at is fogged all the same.
function drawFogRuns(ctx, map, S, camX, camY, { c0, c1, r0, r1 }, fogAlpha, over = false, sightFog = true) {
  ctx.fillStyle = `rgba(0,0,0,${fogAlpha})`
  // (on the ground's whole device pixels: frame-budget.js groundCam)
  const gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
  for (let row = r0; row < r1; row++) {
    const cells = map[row]
    let run = -1
    for (let col = c0; col < c1; col++) {
      const t = cells[col]
      const fogged = (t.explored ? sightFog && !t.visible && !t.over === !over : !over && !!t.guessed) && !isStair(t.tile)
      if (fogged) { if (run < 0) run = col; continue }
      if (run >= 0) { ctx.fillRect(run * S - gx, row * S - gy, (col - run) * S, S); run = -1 }
    }
    if (run >= 0) ctx.fillRect(run * S - gx, row * S - gy, (c1 - run) * S, S)
  }
}

// What the look puts in and round one chunk, whatever has been seen of it, a
// row of cells at a time: chunk.scene = { items, root, dress }, all counted
// from the chunk's own corner (so it holds when the window moves).
//   items  every item rooted in the chunk and its margin, back to front, each
//          with the cell (col, row) it is rooted in
//   root   a cell each: 0 its own tile is drawn, 1 scenery rooted there
//          stands for it, 2 scenery rooted in the cell below
//   dress  a cell each: the tile the look draws its overlay as (dressed)
// (`painted`: the map has painted ground, for which the look has rules)
function* sceneSteps(chunk, map, cx, cy, sc, painted) {
  const nameAt = artOf(map, painted)
  const scene = { items: [], root: new Uint8Array(CHUNK * CHUNK), dress: new Array(CHUNK * CHUNK).fill(null) }
  for (let r = -BOX.down; r < CHUNK + BOX.up; r++) {
    for (let c = -BOX.side; c < CHUNK + BOX.side; c++) sceneCell(scene, map, nameAt, cx * CHUNK, cy * CHUNK, c, r, sc)
    yield
  }
  scene.items.sort(backToFront)
  chunk.scene = scene
  chunk.stale = null
}
// What cell (c, r) of the chunk at map cell (x0, y0), or of its margin, puts in the scene.
function sceneCell({ items, root, dress }, map, nameAt, x0, y0, c, r, sc) {
  const x = x0 + c, y = y0 + r, at = worldTile(sc, map, x, y)
  for (const it of sceneryOf(sc.look, nameAt, x, y, at.X, at.Y, sc.seed)) {
    it.x -= x0 * CELL; it.y -= y0 * CELL
    it.col = c; it.row = r
    items.push(it)
  }
  if (r < 0 || c < 0 || r >= CHUNK || c >= CHUNK) return
  const i = r * CHUNK + c, t = map[y]?.[x]
  root[i] = 0; dress[i] = null
  if (!t?.overlay) return
  const by = rootOf(sc.look, nameAt, x, y)
  if (by) root[i] = by.y === y ? 1 : 2
  if (sc.look.art) dress[i] = sc.look.art(nearOf(nameAt, x, y), t.overlay, at.X, at.Y, sc.seed)
}
// The scene of a chunk in which a few cells changed (`stale`, counted from its
// corner: [c, r, ...]), set right: only the cells that read those (REACH) are
// worked out again, some fifty for a felled tree in place of four hundred.
function mendScene(chunk, map, cx, cy, sc, painted) {
  const { scene, stale } = chunk, nameAt = artOf(map, painted), again = new Set()
  const keyOf = (c, r) => (r + BOX.down) * 64 + c + BOX.side
  for (let i = 0; i < stale.length; i += 2)
    for (let r = Math.max(-BOX.down, stale[i + 1] - REACH); r <= Math.min(CHUNK + BOX.up - 1, stale[i + 1] + REACH); r++)
      for (let c = Math.max(-BOX.side, stale[i] - REACH); c <= Math.min(CHUNK + BOX.side - 1, stale[i] + REACH); c++) again.add(keyOf(c, r))
  scene.items = scene.items.filter(it => !again.has(keyOf(it.col, it.row)))
  for (const key of again) sceneCell(scene, map, nameAt, cx * CHUNK, cy * CHUNK, key % 64 - BOX.side, Math.floor(key / 64) - BOX.down, sc)
  // (two that stand on one spot keep the order of their cells, as when it is worked out whole)
  scene.items.sort((a, b) => backToFront(a, b) || a.row - b.row || a.col - b.col)
  chunk.stale = null
}
// More changed cells than this in a chunk, and its scene is worked out whole.
const MEND_MOST = 24
// A cell of a building, or beside one: a house is dressed alike by where its
// corner lies (scenery/place.js near.corner), which is read from farther than
// REACH, so a chunk where one changes is worked out whole.
function byBuilding(map, x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isBuilding(map[y + dy]?.[x + dx]?.overlay)) return true
  return false
}
const dressedAs = (t, name, sprites) => (name && name !== t.overlay && sprites[name] ? { __proto__: t, overlay: name } : t)

// Bake one chunk: explored cells (and stairs) drawn at chunk-local
// coordinates over a cleared, transparent canvas so the theme background
// shows through unexplored cells, and the cells only guessed at as plain
// desert. Keeps the marks it was baked at on the chunk.
function bake(...args) { for (const _ of bakeSteps(...args)); }
// The same a step at a time; until the last one the chunk's marks are -1. A
// cell first seen between two steps is not in the marks it is baked at, so
// such a chunk is baked again when it is drawn.
const DRAWN_A_STEP = 24   // items
const ROWS = 4            // rows of cells a step
// (`all`: as if all of it had been seen; its marks are then ALL.)
const ALL = 1
function* bakeSteps(chunk, map, cx, cy, S, sprites, createCanvas, sc = null, beds = null, all = false) {
  chunk.marks = -1
  chunk.owed = false
  const field = beds?.field(map) ?? null
  // (nothing seen in or beside it: nothing of it will be drawn, so it can wait)
  if (sc && !chunk.scene && (all || shows(map, cx, cy))) yield* sceneSteps(chunk, map, cx, cy, sc, !!field)
  else if (sc && chunk.scene && chunk.stale) mendScene(chunk, map, cx, cy, sc, !!field)
  const ctx = chunk.ctx, scene = sc ? chunk.scene : null
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, CHUNK * S, CHUNK * S)
  let marks = 0, tops = null, lies = null, late = null, stand = null
  const x0 = cx * CHUNK, y0 = cy * CHUNK
  for (let r = 0; r < CHUNK; r++) {
    const cells = map[y0 + r] ?? []
    for (let c = 0; c < CHUNK; c++) {
      const t = cells[x0 + c]
      if (!t) break
      if (t.guessed) marks++
      if (t.explored) marks++
      else if (!all && !isStair(t.tile)) {
        if (t.guessed) drawTile(ctx, t.tile, c * S, r * S, S, sprites, t, 'guess')
        continue
      }
      // with scenery or painted ground, what stands on a cell waits for its turn (drawOverGround)
      const waits = (scene || field) && t.overlay && !t.over
      if (!field?.bed(x0 + c, y0 + r)) drawTile(ctx, t.tile, c * S, r * S, S, sprites, t, waits ? 'bare' : 'under')
      if (waits) {
        const root = scene?.root[r * CHUNK + c]
        if (KEEP_SEEN.has(t.overlay)) (late ??= []).push(c * S, r * S, t)
        // (bare only when the cell that draws it, itself or the trunk under a tree's top, is seen)
        else if (!(root && (all || map[y0 + r + root - 1]?.[x0 + c]?.explored))) (stand ??= []).push(c * S, r * S, scene ? dressedAs(t, scene.dress[r * CHUNK + c], sprites) : t)
      }
      if (t.lies) (lies ??= []).push(c * S, r * S, t)
      if (t.over) (tops ??= []).push(c, r, scene ? dressedAs(t, scene.dress[r * CHUNK + c], sprites) : t)
    }
    if ((scene || field) && r % ROWS === ROWS - 1) yield
  }
  let items = []
  if (scene) {
    const seen = (x, y) => all || !!map[y0 + y]?.[x0 + x]?.explored
    items = onSeenGround(scene.items.filter(it => seen(it.col, it.row)), sc.pictures, seen)
    marks += marginMarks(map, cx, cy)
    yield
  }
  if (field) {
    // (what the look lays on the tiles, then the painted ground)
    const first = it => it.under && !field.bed(x0 + it.col, y0 + it.row)
    if (scene) yield* drawUnder(ctx, sc, items.filter(first), S, 0, 0)
    items = items.filter(it => !first(it))
    for (let r = 0; r < CHUNK; r += ROWS) { paintRows(ctx, beds, field, map, x0, y0, r, S, createCanvas, all); yield }
  }
  yield* drawOverGround(ctx, sc, items, lies, stand, late, S, sprites, 0, 0)
  chunk.marks = all ? ALL : marks
  chunk.huedAt = -1   // any trip colour over this bake is now stale
  bakeTop(chunk, tops, S, sprites, createCanvas)
}

// The painter's dots of ROWS rows of a chunk's cells, from row `r` of it, over what is drawn
// there: painted, put on a small canvas and drawn from it at once, so that all chunks
// (one may be baked ahead between two others) share the one canvas.
function paintRows(ctx, beds, field, map, x0, y0, r, S, createCanvas, all) {
  if (!beds.strip) {
    const canvas = createCanvas(), w = canvas.width = CHUNK * CELL, h = canvas.height = ROWS * CELL
    const g = canvas.getContext('2d'), img = g.createImageData(w, h)
    beds.strip = { canvas, g, img, dots: new Uint32Array(img.data.buffer) }
  }
  const { canvas, g, img, dots } = beds.strip
  if (!beds.paint(field, x0, y0 + r, CHUNK, ROWS, dots)) return
  // (nothing of a cell that is not seen yet)
  if (!all) for (let j = 0; j < ROWS; j++) for (let c = 0; c < CHUNK; c++) {
    if (map[y0 + r + j]?.[x0 + c]?.explored) continue
    for (let y = j * CELL, x = c * CELL; y < (j + 1) * CELL; y++) dots.fill(0, y * CHUNK * CELL + x, y * CHUNK * CELL + x + CELL)
  }
  g.putImageData(img, 0, 0)
  ctx.drawImage(canvas, 0, r * S, CHUNK * S, ROWS * S)
}

// The chunk's second image: what stands on its walked-under cells. Kept only
// while the chunk has such a cell in view of memory.
// (`from`: a picture of them all, a dot of the art a pixel, that they are taken from.)
function bakeTop(chunk, tops, S, sprites, createCanvas, from = null) {
  if (!tops) { chunk.top = null; return }
  let top = chunk.top
  if (!top) {
    const canvas = createCanvas()
    canvas.width = CHUNK * S
    canvas.height = CHUNK * S
    top = chunk.top = { canvas, ctx: canvas.getContext('2d') }
  }
  top.ctx.imageSmoothingEnabled = false
  top.ctx.clearRect(0, 0, CHUNK * S, CHUNK * S)
  // (the cells come row by row, west to east: a run is cells side by side)
  const rects = top.rects = []
  for (let i = 0; i < tops.length; i += 3) {
    const c = tops[i], r = tops[i + 1], last = rects.at(-1)
    if (from) top.ctx.drawImage(from, c * CELL, r * CELL, CELL, CELL, c * S, r * S, S, S)
    else drawTile(top.ctx, tops[i + 2].tile, c * S, r * S, S, sprites, tops[i + 2], 'over')
    if (last && last.y === r * S && last.x + last.w === c * S) last.w += S
    else rects.push({ x: c * S, y: r * S, w: S, h: S })
  }
  top.marks = chunk.marks   // (what its trip colour is checked against)
  top.huedAt = -1
}

// The explored cells of the margin a chunk's scenery is drawn from: BOX.side
// columns to either side, BOX.up rows below (a root cell seen there puts its
// crown into this chunk) and BOX.down rows above.
function marginMarks(map, cx, cy) {
  let n = 0
  const x0 = cx * CHUNK - BOX.side, x1 = (cx + 1) * CHUNK + BOX.side, top = cy * CHUNK, bottom = (cy + 1) * CHUNK
  for (let y = top - BOX.down; y < bottom + BOX.up; y++) {
    const cells = map[y]
    if (!cells) continue
    if (y < top || y >= bottom) { for (let x = x0; x < x1; x++) if (cells[x]?.explored) n++ }
    else for (let i = 0; i < BOX.side; i++) { if (cells[x0 + i]?.explored) n++; if (cells[x1 - 1 - i]?.explored) n++ }
  }
  return n
}

// explored cells plus guessed cells: a cell guessed and then seen counts twice
function countMarks(map, cx, cy) {
  let n = 0
  for (let r = 0; r < CHUNK; r++) {
    const cells = map[cy * CHUNK + r]
    if (!cells) break
    for (let c = 0; c < CHUNK; c++) {
      const t = cells[cx * CHUNK + c]
      if (!t) break
      if (t.explored) n++
      if (t.guessed) n++
    }
  }
  return n
}

// Is there anything of the chunk to draw: a cell seen or guessed in it or in
// its margin, or stairs?
function shows(map, cx, cy) {
  if (countMarks(map, cx, cy) || marginMarks(map, cx, cy)) return true
  for (let r = 0; r < CHUNK; r++) for (let c = 0; c < CHUNK; c++) {
    const t = map[cy * CHUNK + r]?.[cx * CHUNK + c]
    if (t && isStair(t.tile)) return true
  }
  return false
}

// The recoloured copy of one chunk, rebuilt only when its own hue step moves
// or the bake underneath it changed. Over budget, the copy it already has is
// blitted at its slightly stale colour — far better than a pop back to green.
function tripColour(chunk, hue, sat, CS, createCanvas, budget) {
  const step = Math.round(hue / STEP_DEG) % HUE_STEPS
  if (chunk.hued && chunk.hueStep === step && chunk.huedAt === chunk.marks) return chunk.hued
  if (budget.left <= 0) return chunk.hued ?? chunk.canvas
  budget.left--
  if (!chunk.hued) {
    const c = createCanvas()
    c.width = CS
    c.height = CS
    chunk.hued = c
    chunk.huedCtx = c.getContext('2d')
  }
  const hx = chunk.huedCtx
  hx.setTransform(1, 0, 0, 1, 0, 0)
  hx.clearRect(0, 0, CS, CS)
  hx.imageSmoothingEnabled = false
  hx.filter = `hue-rotate(${step * STEP_DEG}deg) saturate(${sat.toFixed(2)})`
  hx.drawImage(chunk.canvas, 0, 0)
  hx.filter = 'none'
  chunk.hueStep = step
  chunk.huedAt = chunk.marks
  return chunk.hued
}

function dropColour(chunk) {
  if (chunk.hued) { chunk.hued = null; chunk.huedCtx = null; chunk.hueStep = -1 }
  return chunk.canvas
}

// `all`: a layer that lays what he has not seen too (the ebb's pictures: render/ebb.js).
export function makeTileLayer(createCanvas, { all = false } = {}) {
  function blankChunk(CS) {
    const canvas = createCanvas()
    canvas.width = CS
    canvas.height = CS
    return { canvas, ctx: canvas.getContext('2d'), marks: -1, scene: null, stale: null, owed: false }
  }
  function newChunk(key, CS) {
    const chunk = blankChunk(CS)
    layer.chunks.set(key, chunk)
    return chunk
  }
  // Bakes the chunks that are other ground now (rekey `another`) beside their old
  // pictures, one after the other, TURN_MS a frame, the one first whose change is
  // nearest the middle of the screen. Whether there was any.
  function turnOver(map, S, sprites, sc) {
    const t0 = layer.clock()
    if (!layer.chunks.has(layer.turning?.key)) {
      layer.turning = null
      let key = null, least = Infinity
      for (const [k, { turns }] of layer.chunks) if (turns < least) { least = turns; key = k }
      if (key === null) return false
      const next = blankChunk(CHUNK * S), [cx, cy] = key.split(',').map(Number)
      layer.turning = { key, next, steps: bakeSteps(next, map, cx, cy, S, sprites, createCanvas, sc, layer.beds) }
    }
    const { key, next, steps } = layer.turning
    while (!steps.next().done) if (layer.clock() - t0 >= TURN_MS) return true
    next.was = { canvas: layer.chunks.get(key).canvas, at: layer.clock() }
    layer.chunks.set(key, next)
    layer.turning = null
    return true
  }
  // Work ahead for AHEAD_MS: at the chunks one past those on screen
  // (cx0..cx1-1, cy0..cy1-1), and at what stands in those on screen of which
  // nothing is seen yet. A chunk with something seen in it and no image is
  // baked; for the rest only the scenery is worked out. One that has an image
  // and shows more is baked again when it is on screen.
  function ahead(map, S, sprites, sc, cx0, cy0, cx1, cy1) {
    const cw = Math.ceil(map[0].length / CHUNK), ch = Math.ceil(map.length / CHUNK), t0 = layer.clock()
    do {
      if (!layer.job) {
        const todo = nextAhead(map, cx0, cy0, cx1, cy1, cw, ch)
        if (!todo || !(todo.chunk || makeRoom(cx0, cy0, cx1, cy1))) return
        const { key, cx, cy, bakes } = todo, chunk = todo.chunk ?? newChunk(key, CHUNK * S)
        layer.job = { key, steps: bakes ? bakeSteps(chunk, map, cx, cy, S, sprites, createCanvas, sc, layer.beds) : sceneSteps(chunk, map, cx, cy, sc, !!layer.beds?.field(map)) }
      }
      if (layer.job.steps.next().done) layer.job = null
    } while (layer.clock() - t0 < AHEAD_MS)
  }
  function nextAhead(map, cx0, cy0, cx1, cy1, cw, ch) {
    for (let cy = Math.max(0, cy0 - 1); cy < Math.min(ch, cy1 + 1); cy++) for (let cx = Math.max(0, cx0 - 1); cx < Math.min(cw, cx1 + 1); cx++) {
      const key = `${cx},${cy}`, chunk = layer.chunks.get(key)
      const shown = cx >= cx0 && cx < cx1 && cy >= cy0 && cy < cy1
      const bakes = !shown && (!(chunk?.marks >= 0) || chunk.owed) && shows(map, cx, cy)
      if (bakes || !chunk?.scene) return { key, cx, cy, chunk, bakes }
    }
    return null
  }
  // Room for one more chunk (it may turn out to have a top) without going over
  // MAX_CHUNKS: the farthest that is not beside the view goes. False when all
  // that are held are near it (a large screen in the city), or a chunk baked
  // ahead would push out another baked ahead, and so on for ever.
  function makeRoom(cx0, cy0, cx1, cy1) {
    while (layer.canvases() > MAX_CHUNKS - 2) {
      let far = null, most = 1
      for (const key of layer.chunks.keys()) {
        const [x, y] = key.split(',').map(Number), d = Math.max(cx0 - x, x - cx1 + 1, cy0 - y, y - cy1 + 1)
        if (d > most) { most = d; far = key }
      }
      if (far === null) return false
      layer.chunks.delete(far)
    }
    return true
  }
  const layer = {
    map: null,
    chunks: new Map(),   // "cx,cy" -> { canvas, ctx, marks, scene }
    scenery: null,
    beds: null,
    job: null,           // the chunk being baked ahead: { key, steps }
    turning: null,       // the one being baked anew beside its old picture: { key, next, steps }
    clock: () => performance.now(),
    cover: new Map(),    // cell -> what stands there (standing)
    shown: null,         // what was last on the screen: the chunks [cx0, cy0, cx1, cy1), and far(x, y) (rekey)
    // What scenery to bake: null, or { look, pictures, offX, offY, seed }
    // ((offX, offY) the world tile of map cell (0, 0)). Another look, seed
    // or set of pictures drops every bake; another offset alone does not:
    // the Wilds window re-centring moves the chunks along (rekey) and their
    // pictures, worked out from world tiles, are still right. `offAt`, a
    // function that answers the offset cell by cell (place.js itemsIn),
    // drops every bake when it is another function.
    setScenery(given) {
      const sc = useScenery(given), was = layer.scenery
      if (sc?.look !== was?.look || sc?.pictures !== was?.pictures || sc?.seed !== was?.seed || (sc?.offAt ?? null) !== (was?.offAt ?? null)) layer.drop()
      layer.scenery = sc
    },
    // What ground to paint: null, or { paint, field, key }: beds.js's painter (null: the plain tiles
    // stay), field(map) what it is to paint on that map, null for nothing, and a `key` that is another
    // when the same map's ground is (every bake is dropped then, as with another painter).
    setBeds(given) {
      const was = layer.beds, key = given?.key
      if ((given?.paint ?? null) === (was?.paint ?? null) && key === layer.bedsKey) { if (was) was.field = given.field; return }
      // (the same painter: the canvases stay, and all that is on them is laid anew)
      if (given && (given.paint ?? null) === (was?.paint ?? null) && layer.bedsKey !== undefined) {
        layer.job = layer.turning = null; layer.cover.clear()
        for (const chunk of layer.chunks.values()) Object.assign(chunk, { marks: -1, scene: null, stale: null, owed: false, was: null, turns: undefined, waited: 0 })
      } else layer.drop()
      layer.bedsKey = key
      layer.beds = given?.paint ? { paint: given.paint, field: given.field, strip: was?.strip ?? null } : null
    },
    drop() { layer.chunks.clear(); layer.cover.clear(); layer.job = layer.turning = null },
    // What the look stands on the cells x0..x1-1, y0..y1-1 (itemsIn with no
    // ground, the seen ones), for the cover of people: asked every frame for
    // whoever is on screen, so each cell's answer is kept.
    standing(map, x0, y0, x1, y1) {
      const sc = layer.scenery, out = []
      if (!sc || map !== layer.map) return out
      let nameAt = null
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (!map[y]?.[x]?.explored) continue
        const key = y * map[0].length + x
        if (layer.cover.size > 8000) layer.cover.clear()
        let items = layer.cover.get(key)
        if (!items) {
          const at = worldTile(sc, map, x, y)
          layer.cover.set(key, items = sceneryOf(sc.look, nameAt ??= artOf(map), x, y, at.X, at.Y, sc.seed, false))
        }
        for (const it of items) out.push(it)
      }
      return out.sort(backToFront)
    },
    // The Wilds window re-centred: `map` holds the same cells as `oldMap`,
    // moved by (dxChunks, dyChunks). Baked chunks move with them instead of
    // being baked again; the ones that fell off are dropped. If the layer
    // last drew some other map (a cave just left, say) there is nothing of
    // oldMap's to move and the cache simply starts over.
    // `another`: `map` is not the same land moved but another that has most of
    // its cells, all he sees of it but a few (endless/session.js crossOver);
    // { offX, offY }, the world tile of its cell (0, 0), as setScenery has it. A
    // chunk that is not the same there is baked anew: before it comes onto the
    // screen, or on it beside its old picture, which then fades out (turnOver).
    // `keep`, if given ({ x0, y0, x1, y1 }, cells of `map`, both ends in):
    // the two maps hold the same cells only inside that rectangle (the
    // pocket's mirage, where only the ground in view is carried from one
    // map to the other). A chunk clear of it is dropped. A chunk that
    // reaches past it, or draws its scenery from past it, stays as it is if
    // nothing was seen out there on either map (unseen ground is not
    // drawn); else it keeps its picture, whose wrong part is out of view,
    // and is `owed` another: draw() bakes one such chunk a frame at most.
    rekey(oldMap, map, dxChunks, dyChunks, { another = null, keep = null } = {}) {
      const whole = Number.isInteger(dxChunks) && Number.isInteger(dyChunks)
      // (what changed on the old map since it was last drawn, a tree felled in this very frame, is news on the new one)
      const news = whole && layer.map === oldMap ? takeDirtyTiles(oldMap) ?? [] : []
      for (let i = 0; i < news.length; i += 2) {
        const x = news[i] + dxChunks * CHUNK, y = news[i + 1] + dyChunks * CHUNK
        if (map[y]?.[x]) markTileDirty(map, x, y)
      }
      const next = new Map()
      layer.job = layer.turning = null
      layer.cover.clear()
      if (whole && layer.map === oldMap) {
        const cw = Math.ceil(map[0].length / CHUNK), ch = Math.ceil(map.length / CHUNK)
        const lx = Math.ceil(oldMap[0].length / CHUNK) - 1, ly = Math.ceil(oldMap.length / CHUNK) - 1
        for (const [key, chunk] of layer.chunks) {
          const [cx, cy] = key.split(',').map(Number)
          const nx = cx + dxChunks, ny = cy + dyChunks
          // (worked out with no land beyond the edge: now there may be)
          if (cx === 0 || cy === 0 || cx === lx || cy === ly) chunk.scene = chunk.stale = null
          if (another) {
            const { chunks: [x0, y0, x1, y1], far } = layer.shown, changed = changedBy(oldMap, map, cx, cy, dxChunks * CHUNK, dyChunks * CHUNK, layer.scenery ?? another, another, far)
            if (changed < Infinity) {
              chunk.scene = chunk.stale = null
              if (layer.scenery && chunk.marks >= 0 && cx >= x0 && cx < x1 && cy >= y0 && cy < y1) chunk.turns = changed
              else chunk.marks = -1
            }
          }
          if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && (!keep || carried(chunk, keep, oldMap, map, nx, ny, dxChunks * CHUNK, dyChunks * CHUNK))) next.set(`${nx},${ny}`, chunk)
        }
      }
      layer.chunks = next
      layer.map = map
    },
    // sightFog: false where the light pass draws the dark (drawFogRuns).
    // lying(layer): draws what lies on the ground and is no part of it (the hero's
    // track: render/track.js), over it and under the fog.
    draw(ctx, map, sprites, S, camX, camY, W, H, fogAlpha, hue = 0, sat = 1, sightFog = true, lying = null) {
      if (map !== layer.map) { layer.map = map; layer.drop() }
      const sc = layer.scenery
      const dirty = takeDirtyTiles(map)
      if (dirty) {
        // keep the canvas, force a rebake of the chunk at (x, y): its scene is
        // mended where the changed cell (atX, atY) is read, or worked out anew
        const mark = (x, y, atX, atY, whole) => {
          const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), chunk = layer.chunks.get(`${cx},${cy}`)
          if (!chunk) return
          chunk.marks = -1
          if (!chunk.scene) return
          if (whole || chunk.stale?.length >= 2 * MEND_MOST) { chunk.scene = null; chunk.stale = null } else (chunk.stale ??= []).push(atX - cx * CHUNK, atY - cy * CHUNK)
        }
        layer.job = null
        layer.cover.clear()
        for (let i = 0; i < dirty.length; i += 2) {
          const x = dirty[i], y = dirty[i + 1], whole = !!sc && byBuilding(map, x, y)
          mark(x, y, x, y, whole)
          if (sc) {
            // a changed cell changes the scenery of the cells that read it
            // (REACH), whose pictures stand out of their own cells (BOX)
            const l = x - REACH - BOX.side, r = x + REACH + BOX.side, u = y - REACH - BOX.up, d = y + REACH + BOX.down
            const own = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`
            for (const [mx, my] of [[l, u], [r, u], [l, d], [r, d]]) if (`${Math.floor(mx / CHUNK)},${Math.floor(my / CHUNK)}` !== own) mark(mx, my, x, y, whole)
          }
        }
      }
      const budget = { left: HUE_BUDGET }
      const CS = CHUNK * S
      const cx0 = Math.max(0, Math.floor(camX / CS))
      const cx1 = Math.min(Math.ceil(map[0].length / CHUNK), Math.ceil((camX + W) / CS))
      const cy0 = Math.max(0, Math.floor(camY / CS))
      const cy1 = Math.min(Math.ceil(map.length / CHUNK), Math.ceil((camY + H) / CS))
      // (far: how far a cell lies from the middle of the screen, 1 at its edge)
      layer.shown = { chunks: [cx0, cy0, cx1, cy1], far: (x, y) => Math.max(Math.abs(((x + 0.5) * S - camX) / W - 0.5), Math.abs(((y + 0.5) * S - camY) / H - 0.5)) * 2 }
      let baked = 0   // chunks with scenery baked again this frame for showing more
      let shown = 0   // chunks baked this frame at all
      let mend = null // the first chunk in view that is owed a bake (rekey with `keep`)
      // where the chunks are laid: on whole device pixels (frame-budget.js groundCam)
      const gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
      for (let cy = cy0; cy < cy1; cy++) {
        for (let cx = cx0; cx < cx1; cx++) {
          const key = `${cx},${cy}`
          const chunk = layer.chunks.get(key) ?? newChunk(key, CS)
          const now = countMarks(map, cx, cy) + (sc ? marginMarks(map, cx, cy) : 0)
          // on screen before its bake ahead was done: the rest of it now
          if (chunk.marks !== now && layer.job?.key === key) {
            const { steps } = layer.job
            layer.job = null
            for (const _ of steps);
          }
          if (chunk.owed && chunk.marks >= 0) {
            // carried from the other map with a part that is wrong and out
            // of view: it keeps its picture until its turn (below)
            mend ??= { chunk, cx, cy }
          } else if (chunk.marks !== now) {
            // With scenery a bake costs several times one without, and a step
            // into unseen ground shows more of every chunk round the hero in
            // the same frame. A chunk that has an image and only shows more
            // (not one a cell changed in: that is marked -1) is baked one a
            // frame, the others keeping their image for at most WAIT frames.
            const wait = sc && chunk.marks >= 0 && baked >= SCENERY_BAKES && (chunk.waited ?? 0) < WAIT
            if (wait) chunk.waited = (chunk.waited ?? 0) + 1
            else {
              if (sc && chunk.marks >= 0) baked++
              shown++
              chunk.waited = 0
              chunk.turns = undefined
              if (layer.turning?.key === key) layer.turning = null
              bake(chunk, map, cx, cy, S, sprites, createCanvas, sc, layer.beds)
            }
          }
          const img = hue > 0
            ? tripColour(chunk, hue, sat, CS, createCanvas, budget)
            : dropColour(chunk)
          ctx.drawImage(img, cx * CS - gx, cy * CS - gy)
          if (chunk.was) {
            const left = 1 - (layer.clock() - chunk.was.at) / FADE_MS
            // (in a trip the ground is another colour than it was baked in)
            if (left <= 0 || hue > 0) chunk.was = null
            else {
              ctx.globalAlpha = Math.min(1, left)
              ctx.drawImage(chunk.was.canvas, cx * CS - gx, cy * CS - gy)
              ctx.globalAlpha = 1
            }
          }
        }
      }
      // One chunk that is owed a bake gets it each frame, for the frames to come (it
      // is drawn already, and what is wrong in it is out of view). A frame that
      // baked another chunk leaves it, but not two frames running: a switch
      // is then no heavier than a step into unseen ground.
      if (mend && (!shown || layer.mendLeft)) {
        layer.mendLeft = false
        mend.chunk.waited = 0
        bake(mend.chunk, map, mend.cx, mend.cy, S, sprites, createCanvas, sc, layer.beds)
      } else {
        layer.mendLeft = !!mend
        if (!mend && sc && !baked && !turnOver(map, S, sprites, sc)) ahead(map, S, sprites, sc, cx0, cy0, cx1, cy1)
      }
      let held = layer.canvases()
      if (held > MAX_CHUNKS) {
        // keep what is nearest the view
        const mx = (cx0 + cx1 - 1) / 2, my = (cy0 + cy1 - 1) / 2
        const far = [...layer.chunks.keys()].map(key => {
          const [x, y] = key.split(',').map(Number)
          return { key, d: Math.max(Math.abs(x - mx), Math.abs(y - my)) }
        }).sort((a, b) => b.d - a.d)
        for (const { key } of far) {
          if (held <= KEEP_CHUNKS) break
          held -= layer.chunks.get(key).top ? 2 : 1
          if (layer.job?.key === key) layer.job = null
          layer.chunks.delete(key)
        }
      }
      lying?.(layer)
      drawFogRuns(ctx, map, S, camX, camY, viewCells(map, S, camX, camY, W, H), fogAlpha, false, sightFog)
    },
    // The chunks of a box of cells ({ x0, y0, x1, y1 }, both ends in) laid ahead, `ms` or so a call: true when
    // they are all there. A call that has any time at all gets on by a step. (draw lays what it lacks at once.)
    warm(map, S, sprites, { x0, y0, x1, y1 }, ms) {
      if (map !== layer.map) { layer.map = map; layer.drop() }
      const sc = layer.scenery, t0 = layer.clock()
      const cw = Math.ceil(map[0].length / CHUNK), ch = Math.ceil(map.length / CHUNK)
      let left = ms > 0
      for (let cy = Math.max(0, Math.floor(y0 / CHUNK)); cy < Math.min(ch, Math.floor(y1 / CHUNK) + 1); cy++) for (let cx = Math.max(0, Math.floor(x0 / CHUNK)); cx < Math.min(cw, Math.floor(x1 / CHUNK) + 1); cx++) {
        const key = `${cx},${cy}`, chunk = layer.chunks.get(key)
        if (chunk && !chunk.owed && chunk.marks === (all ? ALL : countMarks(map, cx, cy) + (sc ? marginMarks(map, cx, cy) : 0))) continue
        if (layer.job?.key !== key) layer.job = { key, steps: bakeSteps(chunk ?? newChunk(key, CHUNK * S), map, cx, cy, S, sprites, createCanvas, sc, layer.beds, all) }
        for (let done = false; !done; left = layer.clock() - t0 < ms) {
          if (!left) return false
          done = layer.job.steps.next().done
        }
        layer.job = null
      }
      return true
    },
    // Chunk (cx, cy) as somebody else has laid it, all of it, a dot of the art a pixel (render/ebb.js): `ground`, and `top`
    // for what is walked under (null: nothing). What is not seen of it is left out.
    give(map, cx, cy, S, { ground, top }) {
      if (map !== layer.map) { layer.map = map; layer.drop() }
      const key = `${cx},${cy}`, CS = CHUNK * S, chunk = layer.chunks.get(key) ?? newChunk(key, CS), tops = []
      if (layer.job?.key === key) layer.job = null
      chunk.ctx.imageSmoothingEnabled = false
      chunk.ctx.clearRect(0, 0, CS, CS)
      chunk.ctx.drawImage(ground, 0, 0, CHUNK * CELL, CHUNK * CELL, 0, 0, CS, CS)
      for (let r = 0; r < CHUNK; r++) for (let c = 0; c < CHUNK; c++) {
        const t = map[cy * CHUNK + r]?.[cx * CHUNK + c]
        if (!t?.explored) chunk.ctx.clearRect(c * S, r * S, S, S)
        else if (t.over && top) tops.push(c, r, t)
      }
      chunk.marks = countMarks(map, cx, cy) + (layer.scenery ? marginMarks(map, cx, cy) : 0)
      chunk.scene = chunk.stale = null
      chunk.huedAt = -1
      bakeTop(chunk, tops.length ? tops : null, S, null, createCanvas, top)
    },
    // how many chunk images are held
    canvases() {
      let n = 0
      for (const chunk of layer.chunks.values()) n += chunk.top ? 2 : 1
      return n
    },
    // What is walked under, over the people: the tops of the chunks draw()
    // just baked (call it after draw, in the same frame), then their fog.
    // `see`: a Map of seeKey(col, row) → opacity for the tops somebody of the
    // party stands behind (render/see-behind.js); the rest are drawn solid.
    // `sightFog`: false where the light pass's dark stands in for the fog of
    // explored cells out of sight (a dark dungeon).
    drawOver(ctx, map, sprites, S, camX, camY, W, H, fogAlpha, hue = 0, sat = 1, see = null, sightFog = true) {
      if (map !== layer.map) return
      const CS = CHUNK * S
      // in a trip a top turns colour in the frame its chunk's ground does (so
      // a roof is never two colours), and waits with it otherwise
      const step = Math.round(hue / STEP_DEG) % HUE_STEPS
      const cx0 = Math.max(0, Math.floor(camX / CS))
      const cx1 = Math.min(Math.ceil(map[0].length / CHUNK), Math.ceil((camX + W) / CS))
      const cy0 = Math.max(0, Math.floor(camY / CS))
      const cy1 = Math.min(Math.ceil(map.length / CHUNK), Math.ceil((camY + H) / CS))
      let any = false
      const gx = groundCam(ctx, camX), gy = groundCam(ctx, camY)
      for (let cy = cy0; cy < cy1; cy++) {
        for (let cx = cx0; cx < cx1; cx++) {
          const chunk = layer.chunks.get(`${cx},${cy}`), top = chunk?.top
          if (!top) continue
          any = true
          const img = hue > 0
            ? tripColour(top, hue, sat, CS, createCanvas, { left: chunk.hued && chunk.hueStep === step && chunk.huedAt === chunk.marks ? 1 : 0 })
            : dropColour(top)
          const ox = cx * CS - gx, oy = cy * CS - gy
          if (!see?.size) { for (const r of top.rects) ctx.drawImage(img, r.x, r.y, r.w, r.h, ox + r.x, oy + r.y, r.w, r.h); continue }
          // a strip with a top that is seen through goes in pieces, each at its own opacity
          for (const r of top.rects) {
            const row = cy * CHUNK + r.y / S, col0 = cx * CHUNK + r.x / S, n = r.w / S
            for (let i = 0; i < n;) {
              const a = see.get(seeKey(col0 + i, row)) ?? 1
              let j = i + 1
              while (j < n && (see.get(seeKey(col0 + j, row)) ?? 1) === a) j++
              ctx.globalAlpha = a
              ctx.drawImage(img, r.x + i * S, r.y, (j - i) * S, r.h, ox + r.x + i * S, oy + r.y, (j - i) * S, r.h)
              i = j
            }
          }
          ctx.globalAlpha = 1
        }
      }
      if (any && sightFog) drawFogRuns(ctx, map, S, camX, camY, viewCells(map, S, camX, camY, W, H), fogAlpha, true)
    },
  }
  return layer
}

// The uncached path: every visible cell through drawTile each frame. Used
// where offscreen canvases are unavailable (tests without a document) and
// kept as the reference the cached layer must match.
export function makeDirectTileLayer() {
  const layer = {
    scenery: null,
    standing(map, x0, y0, x1, y1) {
      const sc = layer.scenery
      return sc ? itemsIn(sc.look, artOf(map), x0, y0, x1, y1, sc.offX, sc.offY, sc.seed, exploredAt(map), false, sc.offAt) : []
    },
    rekey() {},
    setScenery(given) { layer.scenery = useScenery(given) },
    setBeds() {},   // (painted ground is drawn as the plain tiles its cells have)
    draw(ctx, map, sprites, S, camX, camY, W, H, fogAlpha, hue = 0, sat = 1, sightFog = true) {
      const cells = viewCells(map, S, camX, camY, W, H)
      const sc = layer.scenery, nameAt = sc ? artOf(map) : null
      let lies = null, late = null, stand = null
      for (let row = cells.r0; row < cells.r1; row++) {
        for (let col = cells.c0; col < cells.c1; col++) {
          const t = map[row][col]
          let part = t.explored || isStair(t.tile) ? 'under' : t.guessed ? 'guess' : null
          const px = Math.round(col * S - camX), py = Math.round(row * S - camY)
          if (part === 'under' && sc && t.explored && t.overlay && !t.over) {
            part = 'bare'
            if (KEEP_SEEN.has(t.overlay)) (late ??= []).push(px, py, t)
            else if (!bareAt(sc, map, nameAt, col, row)) (stand ??= []).push(px, py, dressed(sc, nameAt, t, col, row, sprites))
          }
          if (part) drawTile(ctx, t.tile, px, py, S, sprites, t, part)
          if (t.lies && t.explored) (lies ??= []).push(px, py, t)
        }
      }
      if (sc) {
        const seen = exploredAt(map)
        const items = onSeenGround(itemsIn(sc.look, nameAt, cells.c0 - BOX.side, cells.r0 - BOX.down, cells.c1 + BOX.side, cells.r1 + BOX.up, sc.offX, sc.offY, sc.seed, seen, true, sc.offAt), sc.pictures, seen)
        for (const _ of drawOverGround(ctx, sc, items, lies, stand, late, S, sprites, Math.round(camX), Math.round(camY)));
      } else drawCells(ctx, lies, 'lies', S, sprites)
      drawFogRuns(ctx, map, S, camX, camY, cells, fogAlpha, false, sightFog)
    },
    drawOver(ctx, map, sprites, S, camX, camY, W, H, fogAlpha, hue = 0, sat = 1, see = null, sightFog = true) {
      const cells = viewCells(map, S, camX, camY, W, H)
      const sc = layer.scenery, nameAt = sc?.look.art ? artOf(map) : null
      let any = false
      for (let row = cells.r0; row < cells.r1; row++) {
        for (let col = cells.c0; col < cells.c1; col++) {
          const t = map[row][col]
          if (!t.over || !t.explored) continue
          any = true
          const a = see?.get(seeKey(col, row)) ?? 1
          if (a < 1) ctx.globalAlpha = a
          drawTile(ctx, t.tile, Math.round(col * S - camX), Math.round(row * S - camY), S, sprites, nameAt ? dressed(sc, nameAt, t, col, row, sprites) : t, 'over')
          if (a < 1) ctx.globalAlpha = 1
        }
      }
      if (any && sightFog) drawFogRuns(ctx, map, S, camX, camY, cells, fogAlpha, true)
    },
  }
  return layer
}
