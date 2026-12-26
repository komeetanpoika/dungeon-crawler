// The one way into the endless wood: a thicket eleven cells across in the
// first piece west of the home village, with a gap in it between two lamps.
// It is far larger inside.
//
// It is set into the finished piece as the world takes it in (wilds/world.js
// keep), and is no part of the Wilds' generator: it takes no draw of it, so
// every other thing of the piece is what and where it was, and a save from
// before there was a thicket keeps all of its records (no new GEN). It stands
// only where nothing but grass and trees was, and where it cuts nothing off.
import { PIECE, FRAME } from '../wilds/layout.js'
import { cellOf } from '../wilds/piece.js'
import { hash } from '../wilds/rand.js'
import { TILE } from '../systems/entities.js'

export const hasMouth = (wx, wy) => wx === -1 && wy === 0

const LAMP = 'ow_prop_city_lamp_lit', STONE = 'ow_cobble_green'
const SMALL = 'ow_tree_small', TOP = 'ow_tree_pine_top', TRUNK = 'ow_tree_pine_trunk'
const SIGN = { title: 'Metsänpeitto', lines: ['Bring an axe. Nobody walks in here but where he cuts.', 'Go as far as you like: it has no other side.', 'The way out is never far behind you.'] }

// Its cells about the mouth, (0, 0): the trees of an oval that lies north of
// it, the lamps, and the stones that lead up to it from the south.
const TREES = [], STONES = [[0, 0], [0, 1], [0, 2]], LAMPS = [[-1, 0], [1, 0]], SIGN_AT = [1, 2]
for (let dy = -7; dy <= 1; dy++) for (let dx = -5; dx <= 5; dx++) {
  if ((dx / 5.4) ** 2 + ((dy + 3) / 4.4) ** 2 > 1) continue
  if (![...STONES, ...LAMPS].some(([x, y]) => x === dx && y === dy)) TREES.push([dx, dy])
}
const SOLID = [...TREES, ...LAMPS, SIGN_AT], GROUND = [...SOLID, ...STONES]
// the cell he comes up from: it was open before, and is let be
const FOOT = [0, 3]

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

// Where the mouth goes: near the gate from home, and by a way if it can be.
function* spots(piece, free, walked) {
  const { cells, gates } = piece, ways = [], out = []
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) if (/^ow_(dirt|path|road)/.test(cells[y][x].skin)) ways.push([x, y])
  for (let y = FRAME + 8; y < PIECE - FRAME - 4; y++) for (let x = FRAME + 6; x < PIECE - FRAME - 6; x++) {
    if (!walked[index(x + FOOT[0], y + FOOT[1])] || !GROUND.every(([dx, dy]) => free[index(x + dx, y + dy)])) continue
    let way = 30
    for (const [wx, wy] of ways) way = Math.min(way, Math.hypot(wx - x, wy - y - FOOT[1]))
    out.push({ x, y, far: Math.hypot(gates.E.x - x, gates.E.y - y) + 3 * Math.max(0, way - 2) })
  }
  yield* out.sort((a, b) => a.far - b.far)
}

// Sets the thicket into the piece. Returns its mouth, now among the piece's
// ways down (`caves`), or null if there was no room for it.
export function openMouth(piece, seed) {
  const { cells } = piece
  const open = (x, y) => cells[y][x].tile === TILE.FLOOR
  // grass and what grows on it, a cell or more from everything the piece holds
  const free = new Uint8Array(PIECE * PIECE)
  for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
    const c = cells[y][x]
    if (/^ow_grass/.test(c.skin) && !c.deco && !c.over && (!c.overlay || /^ow_(tree|bush|deadtree)/.test(c.overlay))) free[index(x, y)] = 1
  }
  const held = [...piece.spawns, ...piece.doors, ...piece.caves, ...piece.signs, ...piece.points, piece.spawnPoint, ...(piece.coach ? [piece.coach] : [])]
  for (const h of held) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cells[h.y + dy]?.[h.x + dx]) free[index(h.x + dx, h.y + dy)] = 0

  const walked = reach(open, piece.spawnPoint)
  for (const { x, y } of spots(piece, free, walked)) {
    const here = list => new Set(list.map(([dx, dy]) => index(x + dx, y + dy)))
    const solid = here(SOLID), stones = here(STONES)
    const after = reach((cx, cy) => stones.has(index(cx, cy)) || (open(cx, cy) && !solid.has(index(cx, cy))), piece.spawnPoint)
    if (!after[index(x, y)] || walked.some((v, i) => v && !after[i] && !solid.has(i))) continue
    return plant(piece, seed, x, y)
  }
  return null
}

function plant(piece, seed, x, y) {
  const { cells } = piece
  const put = (dx, dy, overlay, walk = false, skin = null) => { cells[y + dy][x + dx] = cellOf(skin ?? cells[y + dy][x + dx].skin, overlay, walk) }
  const wooded = new Set(TREES.map(([dx, dy]) => `${dx},${dy}`))
  // column by column from the top: a tall tree where there are two cells for it, or a small one
  for (const [dx, dy] of TREES) {
    if (!wooded.has(`${dx},${dy}`)) continue
    const tall = wooded.has(`${dx},${dy + 1}`) && hash(seed, x + dx, y + dy, 8301) < 0.75
    put(dx, dy, tall ? TOP : SMALL)
    if (tall) { put(dx, dy + 1, TRUNK); wooded.delete(`${dx},${dy + 1}`) }
  }
  for (const [dx, dy] of STONES) put(dx, dy, null, true, STONE)
  for (const [dx, dy] of LAMPS) put(dx, dy, LAMP)
  put(...SIGN_AT, 'ow_sign')
  // a tall tree of the land beside it that lost its other half to it is a small one now
  for (const [dx, dy] of GROUND) for (const [up, half, mate] of [[-1, TOP, TRUNK], [1, TRUNK, TOP]]) {
    const cx = x + dx, cy = y + dy + up
    if (cells[cy][cx].overlay === half && cells[cy - up][cx].overlay !== mate) cells[cy][cx].overlay = SMALL
  }
  const mouth = { x, y, endless: 'woods', label: `wood:${piece.key}` }
  piece.caves.push(mouth)
  piece.signs.push({ x: x + SIGN_AT[0], y: y + SIGN_AT[1], title: SIGN.title, lines: [...SIGN.lines] })
  return mouth
}
