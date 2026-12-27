// The endless plain: what lies at each world cell of it. Open ground, with a
// copse here and there, a lone tree, a rock. One walks where one likes, so what
// is kept of where the hero went is not what he cut but the track he trod
// (`tracks`: land.js), and that is what leads him home.
//
// Pure in (seed, X, Y), as the wood is (woods.js), and a ground of the same shape.
import { hash, hashInt } from '../wilds/rand.js'
import { cellOf } from '../wilds/piece.js'
import { woods } from './woods.js'
import { thingsAt } from './things.js'

const TREE = 'ow_tree_small'
const ROCKS = ['ow_rock_gray_moss_0', 'ow_rock_gray_moss_1', 'ow_rock_gray_moss_2']
const LONE_TREE = 0.004, LONE_ROCK = 0.0015   // the share of open cells with one
const { grass } = woods

// One copse at most in each square of LATTICE cells, never over its sides: its
// middle MARGIN off them. Trees stand in it at THICK of its cells, so one can
// see into it and walk through.
const LATTICE = 18, MARGIN = 5, ODDS = 0.4, THICK = 0.6
const SMALLEST = 1.6, WIDEST = 4.2

let kept = { seed: null, squares: new Map() }
function copseIn(seed, i, j) {
  if (kept.seed !== seed || kept.squares.size > 4096) kept = { seed, squares: new Map() }
  const key = (i + 0x100000) * 0x200000 + j + 0x100000
  let c = kept.squares.get(key)
  if (c === undefined) {
    const at = salt => MARGIN + hashInt(seed, i, j, salt) % (LATTICE - 2 * MARGIN)
    c = hash(seed, i, j, 8401) < ODDS ? { X: i * LATTICE + at(8402), Y: j * LATTICE + at(8403), r: SMALLEST + (WIDEST - SMALLEST) * hash(seed, i, j, 8404) } : null
    kept.squares.set(key, c)
  }
  return c
}

// What stands on (X, Y), or null.
function growth(seed, X, Y) {
  const c = copseIn(seed, Math.floor(X / LATTICE), Math.floor(Y / LATTICE)), r = hash(seed, X, Y, 8405)
  if (c && Math.hypot(X - c.X, (Y - c.Y) * 1.3) <= c.r) return r < THICK ? TREE : null
  return r < LONE_TREE ? TREE : r < LONE_TREE + LONE_ROCK ? ROCKS[hashInt(seed, X, Y, 8406) % ROCKS.length] : null
}

const natural = (seed, X, Y) => growth(seed, X, Y) === null ? 'plain' : null
function grow(seed, X, Y) {
  const on = growth(seed, X, Y)
  return cellOf(grass(seed, X, Y), on, on === null)
}

// ---- what is met with on it ------------------------------------------------------
// A spot to a square of SPOTS cells, more or less; mostly beasts, and further
// out what hunts them. A chest stands in the open, under guard.
const SPOTS = 26, SPOT_ODDS = 0.6, REACH = 3
const HOLDS = [['animals', 44], ['pack', 20], ['hoard', 14], ['mushrooms', 14], ['fire', 8]]
function clearings(seed, X0, Y0, X1, Y1) {
  const out = []
  for (let j = Math.floor(Y0 / SPOTS); j <= Math.floor(Y1 / SPOTS); j++) for (let i = Math.floor(X0 / SPOTS); i <= Math.floor(X1 / SPOTS); i++) {
    if (hash(seed, i, j, 8411) >= SPOT_ODDS) continue
    const at = salt => REACH + hashInt(seed, i, j, salt) % (SPOTS - 2 * REACH)
    const X = i * SPOTS + at(8412), Y = j * SPOTS + at(8413)
    if (X + REACH >= X0 && X - REACH <= X1 && Y + REACH >= Y0 && Y - REACH <= Y1) out.push({ id: `p${i},${j}`, X, Y, r: REACH })
  }
  return out
}
function things(seed, c, tier) {
  const floor = []
  for (let Y = c.Y - c.r; Y <= c.Y + c.r; Y++) for (let X = c.X - c.r; X <= c.X + c.r; X++) if (natural(seed, X, Y)) floor.push({ X, Y })
  return thingsAt(seed, c, tier, floor, HOLDS)
}

export const plains = {
  tracks: true,
  natural, clearings, grow, grass, things,
  // (a felled tree leaves its stump in the grass, and nothing grows across a track)
  trodden: grass,
  cut: () => ({ skin: null, overlay: null, walk: true }),
  settle: woods.settle,
}
