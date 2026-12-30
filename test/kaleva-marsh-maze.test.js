// The marsh's maze (kaleva-maze.test.js asks its strokes) asked on the finished
// land, its trees, places and things in the way; that the questions find a fault
// where there is one; and that neither axe nor hop opens a way over the water.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { layMaze } from '../renderer/pocket/maze.js'
import { MARSH_MAZE } from '../renderer/pocket/plan-marsh.js'
import { noiseOf } from '../renderer/pocket/plan.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { harvest } from '../renderer/systems/lumber.js'
import { hopTiles } from '../renderer/systems/spells.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { SCREENS, openCells, faultsOf, flood, path, shutRing } from '../tools/pocket/maze-checks.mjs'
import { MARSH_PLACES as places, smallCells } from './helpers/marsh-places.js'

const { w: W, h: H } = kalevaMouth('marsh'), S = 32
const { start, rings, centre: [cx, cy] } = MARSH_MAZE
let map, on, crisp, faults
const wet = (x, y) => isWaterSkin(map[y]?.[x]?.skin)
before(() => {
  map = layKaleva(given(), ['marsh']).deeps.marsh.map
  on = openCells(map, W, H)
  // (the sheet is asked for every tile many times over: written down once)
  const bent = layMaze(MARSH_MAZE, { w: W, h: H, noise: noiseOf(80808) }).crisp, sheet = Array.from({ length: W * H }, (_, i) => bent(i % W, Math.floor(i / W)))
  crisp = (x, y) => sheet[y * W + x]
  const dry = Uint8Array.from({ length: W * H }, (_, i) => (wet(i % W, Math.floor(i / W)) ? 0 : 1))
  faults = is => faultsOf(is, W, { maze: MARSH_MAZE, crisp, places, things: smallCells(), dry })
})

test('nothing wrong with the maze on the finished land', () => assert.deepEqual(faults(on), []))

// (a picture has an empty rim: that he comes near it says little of what he sees)
test('from the shortest way half of each place itself is on the screen at some moment, not only the rim of its picture', () => {
  const way = path(on, W, MARSH_MAZE).map(i => [i % W, Math.floor(i / W)])
  const seen = (drawn, screen, [x, y]) => drawn.filter(([u, v]) => screen(u - x, v - y)).length / drawn.length
  for (const { id, box: [x0, y0, x1, y1] } of places) {
    const drawn = []
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (map[y][x].over) drawn.push([x, y])
    for (const [name, screen] of Object.entries(SCREENS)) {
      const most = Math.max(...way.map(at => seen(drawn, screen, at)))
      assert.ok(most >= 1 / 2, `${id}: ${(most * 100).toFixed(0)} % of it on the screen of a ${name}`)
    }
  }
})

test('a second opening cut in a ring is found', () => {
  // ten tiles wide through the second ring, west of the stone faces
  const cut = on.slice(), RAD = Math.PI / 180
  for (let i = 0; i < cut.length; i++) {
    const [u, v] = crisp(i % W, Math.floor(i / W)), r = Math.hypot(u - cx, v - cy), off = Math.atan2(cy - v, u - cx) / RAD + 360 - 240
    if (Math.abs(r - 53) < 9 && Math.abs(off % 360) * RAD * 53 <= 5) cut[i] = 1
  }
  const found = faults(cut)
  assert.ok(found.includes('ring 53: a way in that is not in the list'), found.join('; '))
  assert.ok(found.includes('landing: come to without passing faces'), found.join('; '))
})

test('an opening closed is found, each of the seven', () => {
  for (const ring of rings) for (const o of ring.opens) {
    const found = faults(shutRing(on, MARSH_MAZE, crisp, ring, [o], W))
    assert.ok(found.includes(`ring ${ring.r}: shut at ${o[0]}°`), `${ring.r} at ${o[0]}: ${found.join('; ')}`)
    assert.ok(found.length > 1, 'and what comes of it')
  }
})

test('a grove across the neck north of the faces is found', () => {
  // (as it stood in the first maze they walked: all of the neck but a path one tile wide)
  const grown = on.slice()
  for (let y = 281; y <= 293; y++) for (let x = 237; x <= 249; x++) if (Math.hypot(x - 243, y - 287) <= 6 && x !== 243) grown[y * W + x] = 0
  assert.ok(faults(grown).some(f => /^[1-4] clear tiles on the right way$/.test(f)), faults(grown).join('; '))
})

test('Blink and the boots stop at the bank', () => {
  const DIRS = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] }
  let hops = 0, short = 0
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < start[0]; x++) {
    if (!on[y * W + x] || !Object.values(DIRS).some(([dx, dy]) => wet(x + dx, y + dy) && !on[(y + dy) * W + x + dx])) continue
    // what is his own ground: twelve steps round him on foot
    const own = new Map([[y * W + x, 0]])
    for (const [i, n] of own) if (n < 12) for (const j of [i - 1, i + 1, i - W, i + W]) if (on[j] && !own.has(j)) own.set(j, n + 1)
    for (const facing of Object.keys(DIRS)) for (const tiles of [4, 3]) {
      const p = { px: x * S + S / 2, py: y * S + S / 2, facing }, { tiles: n } = hopTiles({ map }, p, tiles)
      hops++
      if (n < tiles) short++
      assert.ok(own.has(p.y * W + p.x), `from ${x},${y} ${facing} to ${p.x},${p.y}`)
    }
  }
  assert.ok(hops > 10000 && short > hops / 4, `${hops} hops, ${short} cut short`)
})

// (the last of them: it fells the wood)
test('with every tree felled that can be it is the same maze, and nobody walks on water', () => {
  let felled = 0
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < start[0]; x++) if (harvest(map, x, y, { chop: 99, mine: 99 }).felled) felled++
  assert.ok(felled > 30000, `${felled} felled`)
  // (what is opened on the far bank nobody gets to)
  const after = openCells(map, W, H), all = flood(after, W, start)
  assert.deepEqual(faults(all), [])
  for (let i = 0; i < all.length; i++) if (all[i] && i % W < start[0]) { const c = map[Math.floor(i / W)][i % W]; assert.ok(!isWaterSkin(c.skin) || /^ow_pier_/.test(c.overlay ?? ''), `${i % W},${Math.floor(i / W)}: ${c.skin} ${c.overlay}`) }
})
