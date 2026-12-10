import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isBuilding } from '../renderer/data/scenery-village.js'
import { LOOKS, PICTURES, DEFAULT_LOOK, LEFT_AS_TODAY, KEEP_SEEN, pictureTiles, isSoft, isKeptClear, isMass } from '../renderer/data/scenery.js'
import { itemsIn, picturesOf, hidesOverlay, sceneryOf, fitsBox, artOf, BOX, CELL, REACH, JITTER } from '../renderer/scenery/place.js'
import { pictureBox } from '../renderer/scenery/pictures.js'
import { generatePiece } from '../renderer/wilds/piece.js'
import { PIECE } from '../renderer/wilds/layout.js'
import { SPOTS, SEED } from '../tools/scenery-lab/spots.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
// (the looks that dress dungeons draw the open land as the game's look does: not walked twice)
const NEW = Object.keys(LOOKS).filter(n => n !== 'today' && !LOOKS[n].dungeon)
const isWay = g => typeof g === 'string' && /^ow_(dirt|road|path|cobble)/.test(g)
const isTree = n => typeof n === 'string' && /^ow_(tree|deadtree|greytree)_/.test(n)

// every spot's piece once, and what each look puts on it
const pieces = SPOTS.map(s => ({ spot: s, cells: generatePiece(SEED, s.wx, s.wy).cells }))
const placed = (look, p) => itemsIn(LOOKS[look], artOf(p.cells), 0, 0, PIECE, PIECE, p.spot.wx * PIECE, p.spot.wy * PIECE, SEED)

test('three looks besides today; the game draws the deep wood, and today is still there to compare with', () => {
  assert.equal(DEFAULT_LOOK, 'townstone')
  assert.deepEqual(LOOKS.today.recipes, {})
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
      // (a mountain's cell may be drawn by a tile of its own laid on the ground)
      if (hidesOverlay(look, nameAt, x, y) && !items.some(it => !it.under) && !(isMass(nameAt(x, y)) && items.length)) {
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

test('no crown lies half over something that is to stay in sight: a sign, a fence, a house', () => {
  let hard = 0
  for (const name of NEW) for (const p of pieces) {
    const nameAt = artOf(p.cells)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      for (const it of sceneryOf(LOOKS[name], nameAt, x, y, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y, SEED)) {
        if (it.under) continue
        const b = pictureBox(PICTURES[it.pic]), x0 = it.x - b.fx, x1 = x0 + b.w, y0 = it.y - b.fy, y1 = it.y + 1
        for (let cy = Math.floor(y0 / CELL); cy <= y; cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor((x1 - 1) / CELL); cx++) {
          if (cx === x && cy === y) continue
          const on = nameAt(cx, cy)
          // (rock lies on rock: a mountain's pictures overlap on its own cells; and what grows on a
          // house lies on that house: moss rooted on an eave may reach the roof cell above it; and a
          // bridge's own rail, post or parapet stands on that bridge's deck)
          if (isSoft(on) || KEEP_SEEN.has(on) || (isMass(on) && isMass(nameAt(x, y))) || (isBuilding(on) && isBuilding(nameAt(x, y)))) continue
          if (it.pic.startsWith('br_') && typeof on === 'string' && on.startsWith('ow_pier_deck_')) continue
          hard++
          const w = Math.min(x1, (cx + 1) * CELL) - Math.max(x0, cx * CELL), h = Math.min(y1, (cy + 1) * CELL) - Math.max(y0, cy * CELL)
          if (w * h >= CELL * CELL / 2) assert.fail(`${name} at ${p.spot.id}: ${it.pic} rooted at ${x},${y} lies over ${on} at ${cx},${cy}`)
        }
      }
    }
  }
  assert.ok(hard > 0, 'the spots hold nothing a crown could have lain on')
})

test('a mountain keeps to its own cells: the ground beside a range is never under rock', () => {
  // every picture rooted on a mountain's cell: no cell that is not mountain is half under it
  let rock = 0
  for (const name of NEW) for (const p of pieces) {
    const nameAt = artOf(p.cells)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      if (!isMass(nameAt(x, y))) continue
      for (const it of sceneryOf(LOOKS[name], nameAt, x, y, p.spot.wx * PIECE + x, p.spot.wy * PIECE + y, SEED)) {
        if (it.under) continue   // (the dark foot under a range is ground, and lies only well inside it)
        rock++
        const b = pictureBox(PICTURES[it.pic]), x0 = it.x - b.fx, x1 = x0 + b.w, y0 = it.y - b.fy, y1 = y0 + b.h
        for (let cy = Math.floor(y0 / CELL); cy <= Math.floor((y1 - 1) / CELL); cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor((x1 - 1) / CELL); cx++) {
          if (isMass(nameAt(cx, cy)) || cy < 0 || cx < 0 || cy >= PIECE || cx >= PIECE) continue
          const w = Math.min(x1, (cx + 1) * CELL) - Math.max(x0, cx * CELL), h = Math.min(y1, (cy + 1) * CELL) - Math.max(y0, cy * CELL)
          if (w * h >= CELL * CELL / 2) assert.fail(`${name} at ${p.spot.id}: ${it.pic} rooted at ${x},${y} lies over open ground at ${cx},${cy}`)
        }
      }
    }
  }
  assert.ok(rock > 1000, `${rock} mountain pictures`)
})

test('the floor of a wood keeps off a road\'s verge and off whatever is to stay in sight', () => {
  let floors = 0, verges = 0
  for (const p of pieces) {
    const nameAt = artOf(p.cells)
    for (let y = 0; y < PIECE; y++) for (let x = 0; x < PIECE; x++) {
      if (nameAt.deco(x, y)) verges++
      if (!sceneryOf(LOOKS[DEFAULT_LOOK], nameAt, x, y, x, y, SEED).some(it => it.under && it.pic.startsWith('floor'))) continue
      floors++
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        assert.equal(nameAt.deco(x + dx, y + dy), null, `${p.spot.id} ${x},${y}: a floor by a verge`)
        assert.ok(isSoft(nameAt(x + dx, y + dy)), `${p.spot.id} ${x},${y}: a floor under ${nameAt(x + dx, y + dy)}`)
      }
    }
  }
  assert.ok(floors > 200 && verges > 0, `${floors} floors, ${verges} verges`)
})

test('felling a tree moves no tree beside it', () => {
  // the game's look: what stands on the cells round a felled tree is, tree
  // for tree, what stood there before (lumber.js leaves a stump, and takes
  // a tall tree's top away). One case apart: a tree felled on a bank or a
  // trail leaves that ground open, and the crown south of it draws back.
  const deep = pieces.find(p => p.spot.id === 'deep'), nameAt = artOf(deep.cells), look = LOOKS[DEFAULT_LOOK]
  const standing = (at, x, y) => sceneryOf(look, at, x, y, x, y, SEED).filter(it => !it.under)
  let felled = 0
  for (let y = 12; y < PIECE - 12 && felled < 60; y += 3) for (let x = 12; x < PIECE - 12 && felled < 60; x += 5) {
    const on = nameAt(x, y)
    if ((on !== 'ow_tree_pine_trunk' && on !== 'ow_tree_small') || isKeptClear(nameAt.ground(x, y))) continue
    felled++
    const tall = on === 'ow_tree_pine_trunk'
    const after = (qx, qy) => (qx === x && qy === y ? 'ow_stump' : tall && qx === x && qy === y - 1 ? null : nameAt(qx, qy))
    after.ground = nameAt.ground
    after.deco = nameAt.deco
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && (dy === 0 || (tall && dy === -1))) continue
      assert.deepEqual(standing(after, x + dx, y + dy), standing(nameAt, x + dx, y + dy), `felled ${x},${y}: the tree at ${x + dx},${y + dy} moved`)
    }
    assert.deepEqual(standing(after, x, y), [], 'the felled tree is gone')
  }
  assert.ok(felled >= 30, `felled ${felled}`)
})

test('a look reads no further than REACH, so a change redraws only its neighbourhood', () => {
  const deep = pieces.find(p => p.spot.id === 'deep')
  const nameAt = artOf(deep.cells)
  // (but for a house's corner, near.corner: along the house's own cells and one past them; no play changes a house)
  const alongHouse = (qx, qy) => isBuilding(nameAt(qx, qy)) || isBuilding(nameAt(qx + 1, qy)) || isBuilding(nameAt(qx, qy + 1))
  for (const name of NEW) {
    let asked = 0
    const spy = (x, y) => nameAt(x, y)
    spy.ground = nameAt.ground
    for (let y = 30; y < 40; y++) for (let x = 20; x < 30; x++) {
      const far = (qx, qy) => { if ((Math.abs(qx - x) > REACH || Math.abs(qy - y) > REACH + 1) && !alongHouse(qx, qy)) asked++; return nameAt(qx, qy) }
      far.ground = (qx, qy) => { if (Math.abs(qx - x) > REACH || Math.abs(qy - y) > REACH + 1) asked++; return nameAt.ground(qx, qy) }
      far.deco = (qx, qy) => { if (Math.abs(qx - x) > REACH || Math.abs(qy - y) > REACH + 1) asked++; return nameAt.deco(qx, qy) }
      hidesOverlay(LOOKS[name], far, x, y)
      itemsIn(LOOKS[name], far, x, y, x + 1, y + 1, 0, 0, SEED)
    }
    assert.equal(asked, 0, `${name} read beyond its reach`)
  }
})
