// Real worlds with their cove in them, and what is on screen there: for the
// tests that cross into the lands behind it (renderer/endless/crossing.js).
import assert from 'node:assert/strict'
import { sideOf, PLACES } from '../../renderer/endless/cove.js'
import { landBehind } from '../../renderer/endless/crossing.js'
import { makeWorld, getPiece } from '../../renderer/wilds/world.js'
import { assemble } from '../../renderer/wilds/window.js'
import { PIECE } from '../../renderer/wilds/layout.js'
import { harvest, resolveHarvest } from '../../renderer/systems/lumber.js'
import { sceneryOf, artOf, tileOf, backToFront, CELL, BOX } from '../../renderer/scenery/place.js'
import { LOOKS, PICTURES } from '../../renderer/data/scenery.js'
import { pictureBox } from '../../renderer/scenery/pictures.js'
import { isOpen } from './woodcutter.js'

export const PHONE = { w: 844 / 64, h: 390 / 64 }   // half a phone's screen, in cells
export const WIDE = { w: 956 / 64, h: 440 / 64 }    // and half the widest one's
export const TABLET = { w: 1180 / 64, h: 820 / 64 }, DESK = { w: 24, h: 17 }
export const EDGES = [[1, 0], [-1, 0], [0, 1], [0, -1]]

// The window of a world with its cove in it, as the game has it: { map, cove, X0, Y0 };
// or, `places` being THICKET, with the thicket (mouth.js), which is a cove that is all trees.
// (Each is made once; whoever asks has cells of their own to fell trees on.)
export const THICKET = [[-1, 0]]
const made = new Map()
export function worldOf(seed, places = PLACES) {
  const key = `${seed} ${places === THICKET}`
  if (!made.has(key)) made.set(key, makeOne(seed, places))
  const { map, ...rest } = made.get(key)
  return { ...rest, map: map.map(row => row.map(c => ({ ...c }))) }
}
function makeOne(seed, places) {
  const warn = console.warn
  console.warn = () => {}
  try {
    const world = makeWorld(null, { seed })
    for (const [wx, wy] of places) {
      const { cove } = getPiece(world, wx, wy)
      if (!cove) continue
      const rows = [-1, 0, 1].map(dy => [-1, 0, 1].map(dx => getPiece(world, wx + dx, wy + dy)))
      return { map: assemble(rows), cove: { ...cove, x: cove.x + PIECE, y: cove.y + PIECE }, X0: (wx - 1) * PIECE, Y0: (wy - 1) * PIECE }
    }
  } finally { console.warn = warn }
  return assert.fail(`seed ${seed}: no cove`)
}
export const into = (out, endless, x, y, { view = PHONE, seed = 3 } = {}) => landBehind({ ...out, endless, at: { x, y }, view, seed, scenery: 1 })

export const looks = c => c && `${c.tile}|${c.skin}|${c.overlay ?? ''}|${c.deco ?? ''}|${!!c.over}`
// The world cells on screen with him in the middle of it at (px, py), in cells;
// not those of which less than a quarter shows.
export function onScreen({ w, h }, px, py) {
  const out = []
  for (let y = Math.floor(py - h + 0.25); y <= Math.floor(py + h - 0.25); y++) for (let x = Math.floor(px - w + 0.25); x <= Math.floor(px + w - 0.25); x++) out.push([x, y])
  return out
}
export const cellOut = (out, X, Y) => out.map[Y - out.Y0]?.[X - out.X0]
export const cellIn = (land, X, Y) => land.map[Y - land.oy]?.[X - land.ox]
// What the look puts on map cell (x, y), counted from the cell's corner.
export const pictures = (map, x, y, ox, oy) => {
  const { X, Y } = tileOf(map, x, y, ox, oy)
  return sceneryOf(LOOKS.townstone, artOf(map), x, y, X, Y, 1).map(it => `${it.pic} ${it.x - x * 16},${it.y - y * 16} ${it.flip} ${it.under}`)
}

// Every picture any of which is on his screen when he is at (X, Y), in world cells, on a
// map whose cell (0, 0) is world cell (ox, oy); and where on the screen it is. (As
// render/tile-layer.js puts them together: a copied cell is dressed as the one it stands for.)
export function drawn(map, ox, oy, X, Y, { w, h }) {
  const x0 = Math.floor(X - w) - BOX.side, y0 = Math.floor(Y - h) - BOX.down, x1 = Math.ceil(X + w) + BOX.side, y1 = Math.ceil(Y + h) + BOX.up
  const art = artOf(map), items = []
  for (let y = y0 - oy; y < y1 - oy; y++) for (let x = x0 - ox; x < x1 - ox; x++) { const at = tileOf(map, x, y, ox, oy); items.push(...sceneryOf(LOOKS.townstone, art, x, y, at.X, at.Y, 1)) }
  return items.sort(backToFront).map(p => ({ ...p, x: p.x + (ox - X) * CELL, y: p.y + (oy - Y) * CELL })).filter(p => {
    const b = pictureBox(PICTURES[p.pic]), px = p.x - b.fx, py = p.y - b.fy
    return px + b.w > -w * CELL && px < w * CELL && py + b.h > -h * CELL && py < h * CELL
  }).map(p => `${p.pic} ${p.x},${p.y} ${p.flip}`)
}

// Every cell of the ring that open ground outside lies against, its tree felled as he would.
export function* breaches(out) {
  const { map, cove } = out
  for (let dy = -cove.high; dy <= cove.high; dy++) for (let dx = -cove.outer; dx <= cove.outer; dx++) {
    const x = cove.x + dx, y = cove.y + dy
    // (no axe fells a bush)
    if (sideOf(cove, dx, dy) !== 'ring' || !resolveHarvest(map, x, y)) continue
    if (EDGES.some(([ex, ey]) => sideOf(cove, dx + ex, dy + ey) === 'out' && isOpen(map, x + ex, y + ey))) yield { dx, dy, x, y }
  }
}
export const fell = (map, x, y) => { const t = resolveHarvest(map, x, y); while (!isOpen(map, x, y)) assert.ok(!harvest(map, t.x, t.y, { chop: 2 }).keeps, 'a tree that stands') }
// Is what lies at (cx, cy) from the middle of the C on its far side from (dx, dy)?
export const isBehind = (dx, dy, cx, cy) => cx * dx + cy * dy < -0.3 * Math.hypot(cx, cy) * Math.hypot(dx, dy)
