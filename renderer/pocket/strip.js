// A region's entrance as set tiles (docs: the design "Pocket regions by plan",
// section 3). Its first T.mouth.length tiles in from the city, the field both
// maps hold (mouth.js), are plain land kept in
// renderer/data/pocket/strip-<region>.json: painted in the tile editor and taken
// back by a command (tools/pocket/strip.mjs), and laid as they are. The land
// behind is laid round them (planned-deep.js), and no rule changes a cell.
//
// A strip is { region, x, y, w, h, names, ground, prop, marks }: the mouth's box
// on the region's map, (x, y) its north-west cell there. `ground` and `prop` are
// rows of numbers into `names`, -1 for none (a cell of the box that is not the
// field's has neither); peat and moss go by the ground's name and a letter
// (kaleva-land.js groundName), and so do the strand's own grounds; no edge or bank is
// drawn in them, those are drawn over the whole map later. Its water is one ground:
// from a certain row in from the city on it is laid as the strand's sea. `marks`, [{ x, y, open }] in the strip's own cells, are
// the cells whose way was set by hand. The same picture is always written the
// same: `names` are the ones used, sorted.
//
// Its last JOIN rows are the generator's own, so the painting never meets the
// land behind at a seam.
//   makeStrip, stripCell   a strip from its cells, and one cell of it
//   stripFrom              the strip of a region that is laid, its edges not yet drawn
//   withJoin               a strip with another's last JOIN rows
//   layStrip               it laid on the region's builder
//   walkOf                 whether a cell is walked on, by what it shows
//   checkStrip             what is wrong with it, by cell
// Pure; DOM-free.
import { TREE_PAIRS, isWaterSkin } from '../terrain/lib.js'
import { kalevaMouth } from './mouth.js'
import { MARKER, POINTERS } from './kaleva-kit.js'
import { PAIRS, SMALL_OF } from './kaleva-growth.js'
import { pickH, groundName, layNamed, setKind, kindFor } from './kaleva-land.js'
import { STRAND } from './plan-strand.js'
import { isLoose, isRock, noBody } from './stones.js'

export const JOIN = 8
// a stretch between trees under this many tiles is a nook, not a way
export const NOOK = 6
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// signs and small things he walks over, as he does over flowers and bones
const FLAT = new Set([...Object.values(MARKER), ...Object.values(POINTERS).flatMap(p => Object.values(p)), 'ow_mushroom'])

// The mouth's box on the region's map, and how deep in a strip's cell lies.
function boxOf(T) {
  const p = T.cell(T.mouth.a0, 0), q = T.cell(T.mouth.a1, T.mouth.length - 1)
  return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x) + 1, h: Math.abs(p.y - q.y) + 1 }
}
const depthIn = (T, strip, x, y) => T.adOf(strip.x + x, strip.y + y).d
export const inJoin = (T, strip, x, y) => depthIn(T, strip, x, y) >= T.mouth.length - JOIN

// `at(x, y)`: what the cell holds, { ground, prop, open }, skins by name or
// null; `open` true or false where its way is set by hand, else left out. Null
// for a cell with nothing in it.
export function makeStrip(region, at) {
  const { x, y, w, h } = boxOf(kalevaMouth(region)), cells = [], marks = []
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const c = at(cx, cy)
    cells.push(c ?? {})
    if (typeof c?.open === 'boolean') marks.push({ x: cx, y: cy, open: c.open })
  }
  const names = [...new Set(cells.flatMap(c => [c.ground, c.prop]).filter(Boolean))].sort(), number = new Map(names.map((n, i) => [n, i]))
  const rows = key => Array.from({ length: h }, (_, cy) => cells.slice(cy * w, (cy + 1) * w).map(c => number.get(c[key]) ?? -1))
  return { region, x, y, w, h, names, ground: rows('ground'), prop: rows('prop'), marks }
}

export function stripCell(strip, x, y) {
  const name = grid => strip.names[strip[grid][y]?.[x]] ?? null, ground = name('ground'), prop = name('prop')
  if (!ground && !prop) return null
  const mark = strip.marks.find(m => m.x === x && m.y === y)
  return mark ? { ground, prop, open: mark.open } : { ground, prop }
}

// What stands for a thing of two cells whose cells lie on either side of a line
// (deep-parts.js wholeAcross has the same rule for the field's edge): a tree its
// small kind, on its trunk's cell; anything else nothing.
function wholeOver(T, strip, side) {
  const over = new Map(), key = (x, y) => y * strip.w + x
  for (let y = 0; y < strip.h; y++) for (let x = 0; x < strip.w; x++) for (const [first, second, dx, dy] of PAIRS) {
    if (stripCell(strip, x, y)?.prop !== first || stripCell(strip, x + dx, y + dy)?.prop !== second || side(x, y) === side(x + dx, y + dy)) continue
    over.set(key(x, y), null)
    over.set(key(x + dx, y + dy), SMALL_OF[second] ? pickH(SMALL_OF[second], strip.x + x + dx, strip.y + y + dy, 1040) : null)
  }
  if (!over.size) return strip
  return makeStrip(strip.region, (x, y) => { const c = stripCell(strip, x, y); return over.has(key(x, y)) ? { ...c, prop: over.get(key(x, y)) } : c })
}

// The strip of a region's land (deep-parts.js: { T, b }) before its edges are
// drawn. No tree stands across the line of its last JOIN rows: whatever is
// painted on this side of it, theirs stay whole.
export function stripFrom({ T, b }) {
  const box = boxOf(T), name = i => i < 0 ? null : b.palette[i]
  const strip = makeStrip(T.name, (x, y) => {
    const X = box.x + x, Y = box.y + y
    if (!T.inField(X, Y)) return null
    const ground = groundName(b, X, Y).replace(/~sea$/, ''), prop = name(b.prop[Y][X]), open = b.walkG[Y][X]
    return open === walkOf(ground, prop) ? { ground, prop } : { ground, prop, open }
  })
  return wholeOver(T, strip, (x, y) => inJoin(T, strip, x, y))
}

export function withJoin(strip, from) {
  const T = kalevaMouth(strip.region)
  return makeStrip(strip.region, (x, y) => stripCell(inJoin(T, strip, x, y) ? from : strip, x, y))
}

export function layStrip(b, strip) {
  const T = kalevaMouth(strip.region)
  for (let y = 0; y < strip.h; y++) for (let x = 0; x < strip.w; x++) {
    const c = stripCell(strip, x, y), X = strip.x + x, Y = strip.y + y
    if (!c) continue
    b.clearProp(X, Y)
    if (c.ground) layNamed(b, X, Y, c.ground)
    if (c.ground && isWaterSkin(c.ground) && strip.region === 'strand' && depthIn(T, strip, x, y) >= STRAND.entrance.own) setKind(b, X, Y, kindFor('sea'))
    if (c.prop) b.p(X, Y, c.prop)
    if (walkOf(c.ground, c.prop, c.open)) b.unblock(X, Y); else b.block(X, Y)
  }
}

// A small stone on land never shuts a cell; then what was set by hand; then a
// plank is walked, water is not, and of what stands on land only the flat
// things are.
export function walkOf(ground, prop, mark) {
  const wet = isWaterSkin(ground ?? '')
  if (!wet && isLoose(prop)) return true
  if (typeof mark === 'boolean') return mark
  if (/^ow_pier_(log|deck)/.test(prop ?? '')) return true
  return !wet && (!prop || prop.startsWith('ow_deco_') || FLAT.has(prop))
}

// What is wrong with a strip, [{ a, d, why, name }] (`name`: the tile, where one
// is to blame); an empty list is a sound one. `loads(name)`: whether the game
// has that tile here.
export function checkStrip(strip, { T, loads }) {
  const { w, h } = strip, faults = [], cells = [], key = (x, y) => y * w + x
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(T.inField(strip.x + x, strip.y + y) ? stripCell(strip, x, y) ?? { ground: null, prop: null } : null)
  const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? null : cells[key(x, y)]
  const say = (i, why, name) => { const { a, d } = T.adOf(strip.x + i % w, strip.y + Math.floor(i / w)); faults.push({ a, d, why, ...(name ? { name } : {}) }) }
  const each = f => cells.forEach((c, i) => { if (c) f(c, i % w, Math.floor(i / w), i) })

  each((c, x, y, i) => { for (const n of [c.ground, c.prop]) if (n && !loads(n)) say(i, 'the game does not load this tile here', n) })
  each((c, x, y, i) => { if (!c.ground) say(i, 'there is no ground here') })
  // (an autumn tree's top is a small tree by itself)
  each((c, x, y, i) => {
    for (const [top, trunk] of TREE_PAIRS) {
      if (c.prop === top && top !== 'ow_tree_autumn_top' && at(x, y + 1)?.prop !== trunk) say(i, 'half a tree')
      if (c.prop === trunk && at(x, y - 1)?.prop !== top) say(i, 'half a tree')
    }
  })
  // rock with no body (stones.js); what lies beside the strip counts as rock.
  // One word for each patch of it
  const rock = Uint8Array.from(cells, c => !c || isRock(c.prop) ? 1 : 0)
  for (const patch of patches(new Set(noBody(w, h, rock, (x, y) => !!at(x, y)).go), w)) say(Math.min(...patch), 'mountain has to stand two tiles thick, twelve or more together')

  // The switch out lies at T.lines.out: whoever is deeper has to get to the
  // far end without going back past it. Each stretch he gets into from the city
  // that has no such way, nooks aside, is named at its deepest cell; so is the
  // farthest he gets if nothing leads that far in (or its first cell, midway).
  const open = cells.map(c => !!c && walkOf(c.ground, c.prop, c.open)), deep = i => depthIn(T, strip, i % w, Math.floor(i / w))
  const flood = (from, may) => {
    const seen = new Set(from)
    for (const i of seen) for (const j of beside(i, w, h)) if (may(j)) seen.add(j)
    return seen
  }
  const near = new Map()   // the open cell nearest the city in each column of the field
  each((c, x, y, i) => { const { a, d } = T.adOf(strip.x + x, strip.y + y); if (!near.has(a) || d < near.get(a).d) near.set(a, { d, i }) })
  const into = flood([...near.values()].map(n => n.i).filter(i => open[i]), i => open[i])
  const past = i => open[i] && deep(i) > T.lines.out
  const on = flood(cells.map((_, i) => i).filter(i => past(i) && deep(i) === T.mouth.length - 1), past)
  const lost = patches(new Set([...into].filter(i => past(i) && !on.has(i))), w).filter(stretch => stretch.length >= NOOK)
  if (!lost.length && ![...into].some(i => on.has(i))) lost.push(into.size ? [...into] : [near.get(Math.round((T.mouth.a0 + T.mouth.a1) / 2)).i])
  for (const stretch of lost) say(stretch.reduce((p, q) => deep(q) > deep(p) ? q : p), 'nobody can get past here')
  return faults
}
const beside = (i, w, h) => N4.map(([dx, dy]) => [i % w + dx, Math.floor(i / w) + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h).map(([x, y]) => y * w + x)
// a set of cells (y * w + x) in its connected patches
function patches(set, w) {
  const out = []
  for (const s of set) {
    const patch = [s]
    set.delete(s)
    for (const i of patch) for (const j of [i - w, i + w, ...(i % w ? [i - 1] : []), ...((i + 1) % w ? [i + 1] : [])]) if (set.delete(j)) patch.push(j)
    out.push(patch)
  }
  return out
}
