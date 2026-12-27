// Ground for something to be set into a finished piece of the Wilds, as the
// world takes the piece in (wilds/world.js keep): the thicket (mouth.js) and
// the cove (cove.js). Neither is any part of the Wilds' generator. They take
// no draw of it, so every other thing of a piece is what and where it was, and
// a save from before there was one keeps all of its records (no new GEN).
import { PIECE, FRAME } from '../wilds/layout.js'
import { cellOf } from '../wilds/piece.js'
import { hash } from '../wilds/rand.js'
import { TILE } from '../systems/entities.js'

const SMALL = 'ow_tree_small', TOP = 'ow_tree_pine_top', TRUNK = 'ow_tree_pine_trunk'
const TALL = 0.75        // the share of a wood's pairs of cells that hold one tall tree
const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const index = (x, y) => y * PIECE + x

// The cells walked to from `from`, as `open(x, y)` has them.
function reach(open, from) {
  const seen = new Uint8Array(PIECE * PIECE), stack = [index(from.x, from.y)]
  seen[stack[0]] = 1
  while (stack.length) {
    const i = stack.pop(), x = i % PIECE, y = (i - x) / PIECE
    for (const [dx, dy] of EDGES) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= PIECE || ny >= PIECE || seen[index(nx, ny)] || !open(nx, ny)) continue
      seen[index(nx, ny)] = 1
      stack.push(index(nx, ny))
    }
  }
  return seen
}

// Grass and what grows on it, a cell or more from everything the piece holds;
// `rocks`: and a lone rock that lies there. (Rocks near one another are a place dealt.)
function freeGround(piece, rocks) {
  const { cells } = piece, free = new Uint8Array(PIECE * PIECE)
  const isRock = (x, y) => /^ow_rock/.test(cells[y]?.[x]?.overlay ?? '')
  const lone = (x, y) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if ((dx || dy) && isRock(x + dx, y + dy)) return false; return true }
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    const c = cells[y][x]
    if (/^ow_grass/.test(c.skin) && !c.deco && !c.over && (!c.overlay || /^ow_(tree|bush|deadtree)/.test(c.overlay) || (rocks && isRock(x, y) && lone(x, y)))) free[index(x, y)] = 1
  }
  const held = [...piece.spawns, ...piece.doors, ...piece.caves, ...piece.signs, ...piece.points, piece.spawnPoint, ...(piece.coach ? [piece.coach] : [])]
  for (const h of held) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cells[h.y + dy]?.[h.x + dx]) free[index(h.x + dx, h.y + dy)] = 0
  return free
}

// Where in the piece `shape` can stand, or null: { solid, opened, foot }, all
// [dx, dy] about its own (0, 0): the cells it blocks, those it opens, and the
// cell one comes to it by, which must be walked to already. As near the gate
// on home's side as may be, and by a way if it can; only on free ground (`rocks`:
// freeGround), and nowhere it would cut any other cell off.
export function plotFor(piece, { solid, opened, foot }, { rocks = false } = {}) {
  const { cells, gates } = piece, ground = [...solid, ...opened]
  const open = (x, y) => cells[y][x].tile === TILE.FLOOR
  const free = freeGround(piece, rocks), walked = reach(open, piece.spawnPoint)
  const span = k => [Math.min(...ground.map(c => c[k]), foot[k]), Math.max(...ground.map(c => c[k]), foot[k])]
  const [x0, x1] = span(0), [y0, y1] = span(1)
  const ways = [], spots = []
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (/^ow_(dirt|path|road)/.test(cells[y][x].skin)) ways.push([x, y])
  // (a cell inside the frame at least: a tree beside the shape may have to be mended)
  const lo = FRAME + 1, hi = PIECE - FRAME - 1
  for (let y = lo - y0; y < hi - y1; y++) for (let x = lo - x0; x < hi - x1; x++) {
    if (!walked[index(x + foot[0], y + foot[1])] || !ground.every(([dx, dy]) => free[index(x + dx, y + dy)])) continue
    let way = 30
    for (const [wx, wy] of ways) way = Math.min(way, Math.hypot(wx - x - foot[0], wy - y - foot[1]))
    spots.push({ x, y, far: Math.hypot(gates.E.x - x, gates.E.y - y) + 3 * Math.max(0, way - 2) })
  }
  spots.sort((a, b) => a.far - b.far)
  for (const { x, y } of spots) {
    const here = list => new Set(list.map(([dx, dy]) => index(x + dx, y + dy)))
    const shut = here(solid), cleared = here(opened)
    const after = reach((cx, cy) => cleared.has(index(cx, cy)) || (open(cx, cy) && !shut.has(index(cx, cy))), piece.spawnPoint)
    if (opened.every(([dx, dy]) => after[index(x + dx, y + dy)]) && !walked.some((v, i) => v && !after[i] && !shut.has(i))) return { x, y }
  }
  return null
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
