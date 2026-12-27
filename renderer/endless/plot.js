// Ground for something to be set into a finished piece of the Wilds, as the
// world takes the piece in (wilds/world.js keep): the thicket (mouth.js) and
// the cove (cove.js). Neither is any part of the Wilds' generator. They take
// no draw of it, so every other thing of a piece is what and where it was, and
// a save from before there was one keeps all of its records (no new GEN).
import { PIECE, FRAME } from '../wilds/layout.js'
import { cellOf } from '../wilds/piece.js'
import { hash, noise2 } from '../wilds/rand.js'
import { TILE } from '../systems/entities.js'

const SMALL = 'ow_tree_small', TOP = 'ow_tree_pine_top', TRUNK = 'ow_tree_pine_trunk'
const TALL = 0.75        // the share of a wood's pairs of cells that hold one tall tree
const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const index = (x, y) => y * PIECE + x

// The cells walked to from `from` over those that are 1 in `open`.
function reach(open, from) {
  const seen = new Uint8Array(PIECE * PIECE), stack = new Int32Array(PIECE * PIECE)
  let n = 1
  seen[stack[0] = index(from.x, from.y)] = 1
  while (n) {
    const i = stack[--n], x = i % PIECE, y = (i - x) / PIECE
    if (x > 0 && open[i - 1] && !seen[i - 1]) seen[stack[n++] = i - 1] = 1
    if (x < PIECE - 1 && open[i + 1] && !seen[i + 1]) seen[stack[n++] = i + 1] = 1
    if (y > 0 && open[i - PIECE] && !seen[i - PIECE]) seen[stack[n++] = i - PIECE] = 1
    if (y < PIECE - 1 && open[i + PIECE] && !seen[i + PIECE]) seen[stack[n++] = i + PIECE] = 1
  }
  return seen
}
const openIn = ({ cells }) => Uint8Array.from({ length: PIECE * PIECE }, (_, i) => cells[Math.floor(i / PIECE)][i % PIECE].tile === TILE.FLOOR ? 1 : 0)

// `free`: grass and what grows on it, a cell or more from everything the piece holds;
// `rocks`: and a lone rock that lies there. (Rocks near one another are a place dealt.)
// `kept`: all that is within a cell of what it holds.
function groundOf(piece, rocks) {
  const { cells } = piece, free = new Uint8Array(PIECE * PIECE), kept = new Uint8Array(PIECE * PIECE)
  const isRock = (x, y) => /^ow_rock/.test(cells[y]?.[x]?.overlay ?? '')
  const lone = (x, y) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if ((dx || dy) && isRock(x + dx, y + dy)) return false; return true }
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    const c = cells[y][x]
    if (/^ow_grass/.test(c.skin) && !c.deco && !c.over && (!c.overlay || /^ow_(tree|bush|deadtree)/.test(c.overlay) || (rocks && isRock(x, y) && lone(x, y)))) free[index(x, y)] = 1
  }
  const held = [...piece.spawns, ...piece.doors, ...piece.caves, ...piece.signs, ...piece.points, piece.spawnPoint, ...(piece.coach ? [piece.coach] : [])]
  for (const h of held) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cells[h.y + dy]?.[h.x + dx]) { free[index(h.x + dx, h.y + dy)] = 0; kept[index(h.x + dx, h.y + dy)] = 1 }
  return { free, kept }
}

// The cells one could walk to (`walked`) and can no more with the cells `shut` blocked and
// `opened` open; or null if one of these is not come to. All by index.
function cutOff(piece, shut, opened, open = openIn(piece), walked = reach(open, piece.spawnPoint)) {
  const now = open.slice(), no = new Uint8Array(PIECE * PIECE), out = []
  for (const i of shut) { now[i] = 0; no[i] = 1 }
  for (const i of opened) now[i] = 1
  const after = reach(now, piece.spawnPoint)
  if (!opened.every(i => after[i])) return null
  for (let i = 0; i < walked.length; i++) if (walked[i] && !after[i] && !no[i]) out.push(i)
  return out
}

// Where in the piece `shape` can stand, or null: { solid, opened, foot, loose }, all
// [dx, dy] about its own (0, 0): the cells it blocks, those it opens, the cell one
// comes to it by, which must be walked to already, and those it blocks only where the
// ground is free. As near the gate on home's side as may be, and by a way if it can;
// only on free ground (`rocks`: groundOf), and nowhere it would cut any other cell
// off. (But for a pocket among its loose cells where there is nothing: `pockets`.)
// `edge`: how near the piece's own edge it may come. `price(x, y, isFree)`: what else
// speaks against a spot, in cells of way. Returns { x, y, isFree, price, pockets }.
const NOWHERE = new Set()
export function plotFor(piece, { solid, opened, foot, loose = [] }, { rocks = false, edge = FRAME + 1, price = () => 0 } = {}) {
  const { cells, gates } = piece, ground = [...solid, ...opened], all = [...ground, ...loose]
  const { free, kept } = groundOf(piece, rocks), open = openIn(piece), walked = reach(open, piece.spawnPoint), isFree = (x, y) => !!free[index(x, y)]
  const span = k => [Math.min(...all.map(c => c[k]), foot[k]), Math.max(...all.map(c => c[k]), foot[k])]
  const [x0, x1] = span(0), [y0, y1] = span(1)
  const ways = [], spots = []
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (/^ow_(dirt|path|road)/.test(cells[y][x].skin)) ways.push([x, y])
  // (a cell inside the piece at least: a tree beside the shape may have to be mended)
  const lo = edge, hi = PIECE - edge
  for (let y = lo - y0; y < hi - y1; y++) for (let x = lo - x0; x < hi - x1; x++) {
    if (!walked[index(x + foot[0], y + foot[1])] || !ground.every(([dx, dy]) => isFree(x + dx, y + dy))) continue
    let near = 30 ** 2
    for (const [wx, wy] of ways) { const dx = wx - x - foot[0], dy = wy - y - foot[1], d = dx * dx + dy * dy; if (d < near) near = d }
    const way = Math.sqrt(near)
    const more = price(x, y, isFree)
    spots.push({ x, y, price: more, far: Math.hypot(gates.E.x - x, gates.E.y - y) + 3 * Math.max(0, way - 2) + more })
  }
  spots.sort((a, b) => a.far - b.far)
  for (const { x, y, price } of spots) {
    const here = list => list.map(([dx, dy]) => index(x + dx, y + dy)), rest = here(loose)
    const lost = cutOff(piece, [...here(solid), ...rest.filter(i => free[i])], here(opened), open, walked), among = lost?.length ? new Set(rest) : NOWHERE
    if (lost?.every(i => among.has(i) && !kept[i])) return { x, y, isFree, price, pockets: lost.map(i => [i % PIECE - x, Math.floor(i / PIECE) - y]) }
  }
  return null
}

// Trees that stand before a wood just planted, up to DEEP cells out and fewer the
// farther, so that its outline is no straight line: [x, y] each. `wood`: its cells,
// [x, y]; only on ground that is free, none within a cell of `clear`, and none at
// all if they would cut anything off.
const DEEP = 3, FRAY = { freq: 0.16, octaves: 2 }
export function frayOf(piece, wood, clear, isFree, seed) {
  const out = new Map(), near = new Set(clear.flatMap(([x, y]) => [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => index(x + dx, y + dy)))))
  const own = new Set(wood.map(([x, y]) => index(x, y)))
  for (const [wx, wy] of wood) for (let dy = -DEEP; dy <= DEEP; dy++) for (let dx = -DEEP; dx <= DEEP; dx++) {
    const x = wx + dx, y = wy + dy, i = index(x, y), far = Math.hypot(dx, dy)
    if (Math.min(x, y, PIECE - 1 - x, PIECE - 1 - y) < 2 || far > DEEP || own.has(i) || near.has(i) || !isFree(x, y)) continue
    if (far < (out.get(i)?.far ?? Infinity)) out.set(i, { x, y, far })
  }
  const trees = [...out.values()].filter(({ x, y, far }) => noise2(seed + 8303, x, y, FRAY) > 0.32 + 0.11 * far).map(({ x, y }) => [x, y]).sort((a, b) => a[1] - b[1] || a[0] - b[0])
  return cutOff(piece, trees.map(([x, y]) => index(x, y)), []).length ? [] : trees
}

// A cell of the piece laid anew: what stands on it, and its ground (as it was, or `skin`).
export function put(cells, x, y, overlay, walk = false, skin = null) { cells[y][x] = cellOf(skin ?? cells[y][x].skin, overlay, walk) }

// Plants the cells `trees` ([dx, dy] about (x, y), row by row) as thick as they
// go: down each column a tall tree where there are two cells for it, or a small one.
export function plant(cells, trees, x, y, seed) {
  const wooded = new Set(trees.map(([dx, dy]) => `${dx},${dy}`))
  for (const [dx, dy] of trees) {
    if (!wooded.has(`${dx},${dy}`)) continue
    const tall = wooded.has(`${dx},${dy + 1}`) && hash(seed, x + dx, y + dy, 8301) < TALL
    put(cells, x + dx, y + dy, tall ? TOP : SMALL)
    if (tall) { put(cells, x + dx, y + dy + 1, TRUNK); wooded.delete(`${dx},${dy + 1}`) }
  }
}

// A tall tree of the land beside `ground` that lost its other half to it is a small one now.
export function mendBeside(cells, ground, x, y) {
  for (const [dx, dy] of ground) for (const [up, half, mate] of [[-1, TOP, TRUNK], [1, TRUNK, TOP]]) {
    const cx = x + dx, cy = y + dy + up
    if (cells[cy][cx].overlay === half && cells[cy - up][cx].overlay !== mate) cells[cy][cx].overlay = SMALL
  }
}
