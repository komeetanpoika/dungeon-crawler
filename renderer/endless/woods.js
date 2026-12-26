// The endless wood: what grows at each world cell of it. Nobody walks through
// it but where he has cut his way: every cell is a tree an axe can fell, all
// but small clearings, and each of those is walled in by trees. What the hero
// cuts, and how he gets home, is land.js's.
//
// Pure in (seed, X, Y), like the Wilds: a trail that is forgotten grows over
// with the very trees that stood there, so nothing beside it moves.
import { hash, hashInt, mulberry32 } from '../wilds/rand.js'
import { cellOf } from '../wilds/piece.js'
import { PACKS, RARE, ANIMALS } from '../wilds/features.js'
import { STUMP } from '../systems/lumber.js'
import { TILE } from '../systems/entities.js'

const TOP = 'ow_tree_pine_top', TRUNK = 'ow_tree_pine_trunk', SMALL = 'ow_tree_small'
// Trodden earth, not grass: the look (data/scenery.js) lets no crown lie over
// a way, and on grass the crowns to the south of it hide a trail altogether.
const TRODDEN = ['ow_dirt_0', 'ow_dirt_1', 'ow_dirt_2', 'ow_dirt_3']
const TALL = 0.6         // the share of a column's pairs of cells that hold one tall tree
const STUMPS = 0.75      // the share of a trail's cells with a stump on them

// ---- clearings ----------------------------------------------------------------
// One at most in each square of LATTICE cells, its middle MARGIN off the
// square's sides: a clearing reaches no further than that, so two never touch.
// About one to a phone's screen: there is mostly one in sight to cut towards.
const LATTICE = 20, MARGIN = 6, ODDS = 0.85
const SMALLEST = 2.4, WIDEST = 4.3
const BULGE = 1.26       // how far past its radius a clearing's bent outline comes

let kept = { seed: null, squares: new Map() }
function clearingIn(seed, i, j) {
  if (kept.seed !== seed || kept.squares.size > 4096) kept = { seed, squares: new Map() }
  const key = (i + 0x100000) * 0x200000 + j + 0x100000
  let c = kept.squares.get(key)
  if (c !== undefined) return c
  c = null
  if (hash(seed, i, j, 8101) < ODDS) {
    const at = salt => MARGIN + hashInt(seed, i, j, salt) % (LATTICE - 2 * MARGIN)
    const radius = SMALLEST + (WIDEST - SMALLEST) * hash(seed, i, j, 8104)
    c = { id: `${i},${j}`, X: i * LATTICE + at(8102), Y: j * LATTICE + at(8103), r: Math.floor(radius * BULGE), radius,
      bend2: hash(seed, i, j, 8105) * Math.PI * 2, bend3: hash(seed, i, j, 8106) * Math.PI * 2 }
  }
  kept.squares.set(key, c)
  return c
}
const covers = (c, X, Y) => {
  const dx = X - c.X, dy = Y - c.Y
  if (Math.abs(dx) > c.r || Math.abs(dy) > c.r) return false
  const a = Math.atan2(dy, dx)
  return Math.hypot(dx, dy) <= c.radius * (1 + 0.16 * Math.sin(2 * a + c.bend2) + 0.1 * Math.sin(3 * a + c.bend3))
}

// The id of the clearing whose floor (X, Y) is, or null among the trees.
function natural(seed, X, Y) {
  const c = clearingIn(seed, Math.floor(X / LATTICE), Math.floor(Y / LATTICE))
  return c && covers(c, X, Y) ? c.id : null
}

// The clearings that reach into a rectangle of world cells (inclusive): its
// id, its middle and how far from there its floor reaches, { id, X, Y, r }.
function clearings(seed, X0, Y0, X1, Y1) {
  const out = []
  for (let j = Math.floor(Y0 / LATTICE); j <= Math.floor(Y1 / LATTICE); j++) for (let i = Math.floor(X0 / LATTICE); i <= Math.floor(X1 / LATTICE); i++) {
    const c = clearingIn(seed, i, j)
    if (c && c.X + c.r >= X0 && c.X - c.r <= X1 && c.Y + c.r >= Y0 && c.Y - c.r <= Y1) out.push({ id: c.id, X: c.X, Y: c.Y, r: c.r })
  }
  return out
}

// ---- cells ----------------------------------------------------------------------
const grass = (seed, X, Y) => { const h = hash(seed, X, Y, 40); return h < 0.95 ? 'ow_grass_0' : h < 0.975 ? 'ow_grass_1' : 'ow_grass_2' }
const trodden = (seed, X, Y) => TRODDEN[hashInt(seed, X, Y, 42) % TRODDEN.length]

// The tree at (X, Y). A column's cells go two and two, each pair one tall tree
// or two small ones, and one column's pairs start a cell off the next one's.
function treeAt(seed, X, Y) {
  const off = hashInt(seed, X, 0, 8111) & 1, pair = Math.floor((Y - off) / 2)
  const top = pair * 2 + off === Y
  if (hash(seed, X, pair, 8112) >= TALL || natural(seed, X, top ? Y + 1 : Y - 1) !== null) return SMALL
  return top ? TOP : TRUNK
}

// The cell as it grows, of the shape every map's are (wilds/piece.js cellOf);
// `shut`: with a tree on it even where a clearing is.
function grow(seed, X, Y, shut = false) {
  const open = !shut && natural(seed, X, Y) !== null
  return cellOf(grass(seed, X, Y), open ? null : treeAt(seed, X, Y), open)
}

// What a cell of a trail somebody cut is laid with: earth, and most often a stump.
const cut = (seed, X, Y) => ({ skin: trodden(seed, X, Y), overlay: hash(seed, X, Y, 8113) < STUMPS ? STUMP : null, walk: true })

// Half a tall tree is none (its top alone no axe can fell: systems/lumber.js):
// where one has lost its other half, a small tree stands instead. True if it
// changed the cell. The map's own rim is let be: the other half lies beyond it.
function settle(map, x, y) {
  const c = map[y][x]
  if (c.tile !== TILE.WALL) return false
  const mate = c.overlay === TOP ? map[y + 1]?.[x] : c.overlay === TRUNK ? map[y - 1]?.[x] : null
  if (!mate || mate.overlay === (c.overlay === TOP ? TRUNK : TOP)) return false
  c.overlay = SMALL
  return true
}

// ---- the door -------------------------------------------------------------------
// A gap in the trees between two lamps, and the clearing north of it: every
// door of the wood is this one. Cells about the door's own, (0, 0); laid
// stone keeps the crowns off it.
const LAMP = 'ow_prop_city_lamp_lit', STONE = 'ow_cobble_green'
const DOOR_CELLS = []
for (let dy = -6; dy <= 0; dy++) for (let dx = -3; dx <= 3; dx++) {
  if (Math.hypot(dx, dy + 3) > 3.4) continue
  const lamp = dy === 0 && dx !== 0, axe = dx === 2 && dy === -2, wood = dx === -2 && dy === -2
  DOOR_CELLS.push({ dx, dy, skin: dx === 0 && dy >= -2 ? STONE : null, overlay: lamp ? LAMP : axe ? 'ow_prop_stump_axe' : wood ? 'ow_prop_woodpile' : null, walk: !(lamp || axe || wood) })
}
const door = {
  cells: DOOR_CELLS,
  // the box all of it lies in, a tree round it
  box: { x0: -4, y0: -7, x1: 4, y1: 1 },
  start: { dx: 0, dy: -1 },
  // where a way comes in, by the side it is heading for, and how many steps are left from there
  gates: { south: { dx: 0, dy: -6, steps: 6 }, east: { dx: -3, dy: -3, steps: 6 }, west: { dx: 3, dy: -3, steps: 6 }, north: { dx: 0, dy: 0, steps: 0 } },
}

// ---- what a clearing holds -------------------------------------------------------
// By weight: mushrooms, the wood's animals, a chest under guard, a pack on its
// own, a fire somebody left, and now and then nothing but the quiet. The foes
// are the packs of the Wilds at that toughness (wilds/features.js), their rare
// ones left out.
const HOLDS = [['mushrooms', 22], ['animals', 20], ['hoard', 26], ['pack', 16], ['fire', 8], ['quiet', 8]]
const WEIGHTS = HOLDS.reduce((sum, [, w]) => sum + w, 0)

// The spawns of clearing `c` at a toughness of 1 to 4, each at a world cell
// (X, Y) of its floor, as game.js buildEntities takes them but for that.
function things(seed, c, tier) {
  const rng = mulberry32(hashInt(seed, c.X, c.Y, 8120 + tier))
  const pick = a => a[Math.floor(rng() * a.length)]
  // its floor, from the middle out, each cell given out once
  const floor = []
  for (let Y = c.Y - c.r; Y <= c.Y + c.r; Y++) for (let X = c.X - c.r; X <= c.X + c.r; X++)
    if (natural(seed, X, Y) === c.id) floor.push({ X, Y, d: Math.hypot(X - c.X, Y - c.Y) + rng() })
  floor.sort((a, b) => a.d - b.d)
  const out = []
  const put = s => { const at = floor.shift(); if (at) out.push({ ...s, X: at.X, Y: at.Y }) }
  const animal = species => put({ kind: 'npc', species, id: `npc:wood:${c.id}:${out.length}` })
  const foes = () => { for (const f of pick(PACKS[tier].filter(p => !RARE.has(p)))) f.npc ? animal(f.npc) : put(f) }

  let r = rng() * WEIGHTS
  const [kind] = HOLDS.find(([, w]) => (r -= w) < 0) ?? HOLDS.at(-1)
  if (kind === 'mushrooms') for (let n = 2 + Math.floor(rng() * 3); n > 0; n--) put({ kind: 'wild_mushroom' })
  else if (kind === 'animals') for (let n = 1 + Math.floor(rng() * 3); n > 0; n--) animal(pick(ANIMALS.forest))
  else if (kind === 'hoard') { put({ kind: 'chest' }); foes() }
  else if (kind === 'pack') foes()
  else if (kind === 'fire') put({ kind: 'campfire' })
  return out
}

export const woods = { natural, clearings, grow, grass, cut, trodden, settle, things, door }
