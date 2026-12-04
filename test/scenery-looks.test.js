import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS, PICTURES, DEFAULT_LOOK, LEFT_AS_TODAY, KEEP_SEEN, pictureTiles } from '../renderer/data/scenery.js'
import { itemsIn, picturesOf, hidesOverlay, sceneryOf, fitsBox, artOf, BOX, CELL, REACH, JITTER } from '../renderer/scenery/place.js'
import { pictureBox } from '../renderer/scenery/pictures.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { SPOTS, SEED } from '../tools/scenery-lab/spots.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const NEW = Object.keys(LOOKS).filter(n => n !== DEFAULT_LOOK)
const isWay = g => typeof g === 'string' && /^ow_(dirt|road|path|cobble)/.test(g)
const isTree = n => typeof n === 'string' && /^ow_(tree|deadtree|greytree)_/.test(n)

// every spot's piece once, and what each look puts on it
const pieces = SPOTS.map(s => ({ spot: s, cells: generatePiece(SEED, s.wx, s.wy).cells }))
const placed = (look, p) => itemsIn(LOOKS[look], artOf(p.cells), 0, 0, PIECE, PIECE, p.spot.wx * PIECE, p.spot.wy * PIECE, SEED)

test('three looks besides today, and today stays the default', () => {
  assert.equal(DEFAULT_LOOK, 'today')
  assert.ok(NEW.length >= 3, `looks: ${NEW}`)
  for (const name of NEW) assert.ok(['front', 'ghost'].includes(LOOKS[name].cover))
})

test('every picture a look names exists, and every tile of every picture is on disk, 16 by 16', () => {
  for (const name of NEW) for (const pic of picturesOf(LOOKS[name])) assert.ok(PICTURES[pic], `${name} names ${pic}`)
  for (const tile of pictureTiles()) {
    const file = path.join(TILES, `${tile}.png`)
    assert.ok(fs.existsSync(file), `${tile}.png`)
    const head = fs.readFileSync(file).subarray(16, 24)
    assert.deepEqual([head.readUInt32BE(0), head.readUInt32BE(4)], [16, 16], tile)
  }
})

test('no picture is larger than the room the tile layer bakes for it, wherever a recipe may stand it', () => {
  for (const [name, def] of Object.entries(PICTURES)) assert.ok(fitsBox(pictureBox(def)), `${name} does not fit`)
  // the largest the editor draws, on its default foot, fits too; a foot in a corner does not
  assert.ok(fitsBox({ w: 48, h: 64, fx: 24, fy: 63 }))
  assert.ok(!fitsBox({ w: 48, h: 64, fx: 0, fy: 0 }))
  assert.ok(JITTER >= 8)
})

test('on real land every picture stays in that room, and no hidden tree is left undrawn', () => {
  for (const name of NEW) for (const p of pieces) {
    const nameAt = artOf(p.cells), look = LOOKS[name]
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      const items = sceneryOf(look, nameAt, x, y, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y, SEED)
      for (const it of items) {
        const b = pictureBox(PICTURES[it.pic]), x0 = it.x - b.fx, y0 = it.y - b.fy
        const ok = x0 >= (x - BOX.side) * CELL && x0 + b.w <= (x + 1 + BOX.side) * CELL && y0 >= (y - BOX.up) * CELL && y0 + b.h <= (y + 1 + BOX.down) * CELL
        if (!ok) assert.fail(`${name} at ${p.spot.id} ${x},${y}: ${it.pic} reaches out of the room`)
      }
      // a cell whose tile a look takes away shows something in its place:
      // the cell's own pictures, or (a tall tree's top) those of the cell below
      if (hidesOverlay(look, nameAt, x, y) && !items.some(it => !it.under)) {
        const below = sceneryOf(look, nameAt, x, y + 1, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y + 1, SEED)
        if (!below.some(it => !it.under)) assert.fail(`${name} at ${p.spot.id} ${x},${y}: ${nameAt(x, y)} hidden and nothing drawn`)
      }
    }
  }
})

test('every tree of the forests, autumn woods and marshes has a recipe in every look, or is left as today on purpose', () => {
  const seen = new Set()
  for (const p of pieces) for (const row of p.cells) for (const c of row) if (isTree(c.overlay) || c.overlay === 'ow_bush_round') seen.add(c.overlay)
  assert.ok(seen.has('ow_tree_pine_trunk') && seen.has('ow_tree_autumn_trunk'), [...seen].join(' '))
  for (const name of NEW) for (const tile of seen) {
    assert.ok(LOOKS[name].recipes[tile] || LEFT_AS_TODAY.includes(tile), `${name} has no recipe for ${tile}`)
  }
  // and nothing kept in sight is ever replaced
  for (const name of NEW) for (const tile of KEEP_SEEN) assert.equal(LOOKS[name].recipes[tile], undefined)
})

test('a look makes the wood thicker, and places the same things twice', () => {
  const deep = pieces.find(p => p.spot.id === 'deep')
  let roots = 0
  for (const row of deep.cells) for (const c of row) if (c.overlay === 'ow_tree_pine_trunk' || c.overlay === 'ow_tree_small') roots++
  for (const name of NEW) {
    const items = placed(name, deep).filter(it => !it.under)
    assert.ok(items.length >= roots, `${name}: ${items.length} trees for ${roots} tree cells`)
    assert.deepEqual(placed(name, deep), placed(name, deep))
  }
  assert.ok(placed('menu', deep).filter(it => !it.under).length >= roots * 1.6, 'the title look stands two or three to a cell')
})

test('no crown lies on a way: the cells of a trail or a road stay in sight', () => {
  // A picture covers a way's cell when its box reaches over the cell and its
  // foot stands south of it. Trees that stand beside a way hide a sliver of
  // it today too (a top tile over the cell north): what a look may not do is
  // put a crown over a way from a root that is not straight south of it.
  for (const name of NEW) for (const p of pieces) {
    const nameAt = artOf(p.cells)
    let over = 0, ways = 0
    const items = placed(name, p).filter(it => !it.under)
    const cover = new Map()
    for (const it of items) {
      const b = pictureBox(PICTURES[it.pic]), rootX = Math.floor(it.x / CELL)
      const x0 = it.x - b.fx, x1 = x0 + b.w, y0 = it.y - b.fy
      for (let cy = Math.floor(y0 / CELL); cy < Math.floor(it.y / CELL); cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor((x1 - 1) / CELL); cx++) {
        // how much of the cell the picture's box lies on
        const w = Math.min(x1, (cx + 1) * CELL) - Math.max(x0, cx * CELL), h = Math.min(it.y + 1, (cy + 1) * CELL) - Math.max(y0, cy * CELL)
        if (w * h >= CELL * CELL / 2 && cx !== rootX) cover.set(`${cx},${cy}`, true)
      }
    }
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      if (!isWay(nameAt.ground(x, y)) || nameAt(x, y)) continue
      ways++
      if (cover.get(`${x},${y}`)) over++
    }
    if (ways) assert.ok(over / ways <= 0.02, `${name} at ${p.spot.id}: ${over} of ${ways} way cells half under a crown from the side`)
  }
})

test('a look reads no further than REACH, so a change redraws only its neighbourhood', () => {
  const deep = pieces.find(p => p.spot.id === 'deep')
  const nameAt = artOf(deep.cells)
  for (const name of NEW) {
    let asked = 0
    const spy = (x, y) => nameAt(x, y)
    spy.ground = nameAt.ground
    for (let y = 30; y < 40; y++) for (let x = 20; x < 30; x++) {
      const far = (qx, qy) => { if (Math.abs(qx - x) > REACH || Math.abs(qy - y) > REACH + 1) asked++; return nameAt(qx, qy) }
      far.ground = (qx, qy) => { if (Math.abs(qx - x) > REACH || Math.abs(qy - y) > REACH + 1) asked++; return nameAt.ground(qx, qy) }
      hidesOverlay(LOOKS[name], far, x, y)
      itemsIn(LOOKS[name], far, x, y, x + 1, y + 1, 0, 0, SEED)
    }
    assert.equal(asked, 0, `${name} read beyond its reach`)
  }
})
