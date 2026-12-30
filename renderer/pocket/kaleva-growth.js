// What a Kalevanlinna deep's growth has to keep to, whatever laid it:
//   PAIRS, SMALL_OF  the things that stand on two cells, and what a tall tree is
//                    where its top cannot stand
//   joinPockets      every walkable cell joined to the mouth
// Pure in what it is handed; DOM-free.
import { KITS } from '../wilds/growth.js'
import { isMassSkin } from '../terrain/mountain.js'
import { isWaterSkin } from '../terrain/lib.js'
import { isLoose } from './stones.js'
import { pickH } from './kaleva-land.js'

// a walkable pocket under POCKET cells is filled instead of joined
const POCKET = 6
const { PINES, DEAD, BUSHES } = KITS

// the two cells of a thing that stands on two: [first, second, dx, dy] (second at first + (dx, dy))
export const PAIRS = [['ow_tree_pine_top', 'ow_tree_pine_trunk', 0, 1], ['ow_tree_autumn_top', 'ow_tree_autumn_trunk', 0, 1], ['ow_prop_nets_l', 'ow_prop_nets_r', 1, 0]]
// what a tall tree stands as where its top cannot, by its trunk
export const SMALL_OF = { ow_tree_pine_trunk: PINES.small, ow_tree_autumn_trunk: ['ow_tree_small_autumn'] }

// What stands on a builder and may be taken up: everything that shuts its cell
// but the mass, what stands in water and what is kept. `takeUp` clears a cell,
// and hands back the cell of the other half it cleared with it, or -1.
function standing(b, kept) {
  const { w } = b, skinOf = (x, y) => b.palette[b.prop[y][x]]
  // (each asked once a palette entry; of a cell with a prop)
  const massOf = [], wetOf = []
  const isMassAt = (x, y) => { const p = b.prop[y][x]; return massOf[p] ??= isMassSkin(b.palette[p]) }
  const isWetAt = (x, y) => { const g = b.ground[y][x]; return wetOf[g] ??= isWaterSkin(b.palette[g]) }
  const stands = (x, y) => b.in(x, y) && b.prop[y][x] >= 0 && !b.walkG[y][x] && !isMassAt(x, y) && !isWetAt(x, y) && !kept(x, y)
  const takeUp = (x, y) => {
    const n = skinOf(x, y)
    b.clearProp(x, y)
    for (const [p, q, dx, dy] of PAIRS) {
      const [X, Y, other] = n === p ? [x + dx, y + dy, q] : n === q ? [x - dx, y - dy, p] : []
      if (other && b.in(X, Y) && b.prop[Y][X] >= 0 && skinOf(X, Y) === other) { b.clearProp(X, Y); return Y * w + X }
    }
    return -1
  }
  return { stands, takeUp }
}

// Every walkable cell joined to the mouth: what stands in the way (never the
// mass, the water or what is `kept`) is taken up along the cheapest way until
// every walkable cell is reached from the mouth's middle at the switch line in
// (T.lines.in), a walkable pocket of under POCKET cells filled with growth
// instead. A pocket nothing can be taken up to reach (shut by the mass, the
// water or a stamp) is nobody's to walk: it is blocked, its pictures as they are. Hands back `blocked`, the size of each
// pocket blocked so.
//   `set(x, y)`: cells that are what they are (a painted entrance, strip.js;
// `kept` has to say so of them too). A pocket all of whose cells are set is left
// alone, and of any other they are never blocked. The ways then start from
// `start`, a walkable cell.
//   `dead(x, y)`: the dead tree a pocket on bare stone or sand is filled with.
export function joinPockets(b, { T, kept, set = () => false, start = T.cell(Math.round((T.mouth.a0 + T.mouth.a1) / 2), T.lines.in), dead = (x, y) => pickH(DEAD, x, y, 1031) }) {
  const { w, h } = b, { stands, takeUp } = standing(b, kept)
  // (on flat arrays, the map's border never walked or taken up: a step to
  // i +- 1 or i +- w from an inner cell stays on the map)
  const n = w * h, walk = new Uint8Array(n), take = new Uint8Array(n)
  if (stands(start.x, start.y)) takeUp(start.x, start.y)
  for (let y = 1; y < h - 1; y++) { const row = b.walkG[y]; for (let x = 1; x < w - 1; x++) if (row[x]) walk[y * w + x] = 1 }
  // whether a cell may be taken up, asked the first time a search meets it (0: not yet, 1: yes, 2: no)
  const takes = j => {
    let t = take[j]
    if (!t) { const x = j % w, y = (j - x) / w; t = take[j] = x > 0 && y > 0 && x < w - 1 && y < h - 1 && stands(x, y) ? 1 : 2 }
    return t === 1
  }
  // (a cell nobody can get to; a small stone on it goes, for none shuts a cell)
  const shut = i => {
    const x = i % w, y = (i - x) / w
    if (b.prop[y][x] >= 0 && isLoose(b.palette[b.prop[y][x]])) b.clearProp(x, y)
    b.block(x, y); walk[i] = 0
  }
  // (a bush where one grows, a dead tree on bare stone or sand: he may come to
  // stand before it, and what stops him has to be seen. A way made later to a
  // pocket further in takes it up again)
  const fill = i => {
    const x = i % w, y = (i - x) / w, g = b.palette[b.ground[y][x]]
    b.p(x, y, /^ow_(grass|dirt)/.test(g) ? pickH(BUSHES, x, y, 1031) : dead(x, y)); walk[i] = 0
  }
  const nb = (i, e) => e === 0 ? i - 1 : e === 1 ? i + 1 : e === 2 ? i - w : i + w
  // the main: what is walked to from the mouth as it is
  const main = new Uint8Array(n), stack = new Int32Array(n)
  let sp = 0
  main[start.y * w + start.x] = 1; stack[sp++] = start.y * w + start.x
  while (sp) {
    const i = stack[--sp]
    for (let e = 0; e < 4; e++) { const j = nb(i, e); if (walk[j] && !main[j]) { main[j] = 1; stack[sp++] = j } }
  }
  // each pocket the main does not reach: filled if small; else joined to
  // the main by the fewest things taken up (a search out from it, by how
  // many it has taken up so far, to the first cell of the main); else, if no
  // way reaches the main, blocked
  const inPocket = new Uint8Array(n), pocket = new Int32Array(n)
  const mark = new Int32Array(n), cost = new Int32Array(n), via = new Int32Array(n)
  let cur = new Int32Array(n), next = new Int32Array(n), id = 0
  const blocked = []
  for (let i0 = 0; i0 < n; i0++) {
    if (!walk[i0] || main[i0] || inPocket[i0]) continue
    let pn = 0, isKept = false, isSet = true
    sp = 0; stack[sp++] = i0; inPocket[i0] = 1
    while (sp) {
      const i = stack[--sp]
      pocket[pn++] = i
      if (kept(i % w, (i / w) | 0)) isKept = true
      if (!set(i % w, (i / w) | 0)) isSet = false
      for (let e = 0; e < 4; e++) { const j = nb(i, e); if (walk[j] && !main[j] && !inPocket[j]) { inPocket[j] = 1; stack[sp++] = j } }
    }
    if (isSet) continue
    if (pn < POCKET && !isKept) { for (let k = 0; k < pn; k++) fill(pocket[k]); continue }
    id++
    let cn = 0, nn = 0, c = 0, found = -1
    for (let k = 0; k < pn; k++) { const i = pocket[k]; mark[i] = id; cost[i] = 0; via[i] = -1; cur[cn++] = i }
    search: while (cn) {
      for (let k = 0; k < cn; k++) {
        const i = cur[k]
        if (cost[i] !== c) continue
        if (main[i]) { found = i; break search }
        for (let e = 0; e < 4; e++) {
          const j = nb(i, e), step = walk[j] ? 0 : takes(j) ? 1 : -1
          if (step < 0 || (mark[j] === id && cost[j] <= c + step)) continue
          mark[j] = id; cost[j] = c + step; via[j] = i
          if (step) next[nn++] = j
          else cur[cn++] = j
        }
      }
      const t = cur; cur = next; next = t; cn = nn; nn = 0; c++
    }
    if (found < 0) { for (let k = 0; k < pn; k++) if (!set(pocket[k] % w, (pocket[k] / w) | 0)) shut(pocket[k]); blocked.push(pn); continue }
    for (let i = found; i >= 0; i = via[i]) {
      if (take[i] === 1 && b.prop[(i / w) | 0][i % w] >= 0) {
        // (the other half of a pair goes with it: walkable now, and beside the main)
        const o = takeUp(i % w, (i / w) | 0)
        if (o >= 0) { walk[o] = 1; main[o] = 1 }
      }
      walk[i] = 1; main[i] = 1
    }
    for (let k = 0; k < pn; k++) main[pocket[k]] = 1
  }
  return { blocked }
}
