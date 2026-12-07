import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateLevel } from '../renderer/systems/map.js'
import { TILE, isWalkable, computePlayerFOV } from '../renderer/systems/entities.js'
import { LEVEL_CONFIG } from '../renderer/data/levels.js'
import { dressDungeon, wallsOf, seeable, canon, N, E, S, W, NE, SE, SW, NW } from '../renderer/dungeon/dress.js'
import { KITS, kitTiles } from '../renderer/data/dungeon-kits.js'
import { shutBy } from '../renderer/dungeon/dressed.js'
import { clearOfTops } from '../renderer/wilds/over.js'
import { LOOKS, DEFAULT_LOOK } from '../renderer/data/scenery.js'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const has = name => fs.existsSync(path.join(TILES, `${name}.png`))
const mulberry = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// a level of the game's generator from a seed (it rolls Math.random)
function level(depth, seed) {
  const real = Math.random, cfg = LEVEL_CONFIG.find(c => c.depth === depth)
  Math.random = mulberry(seed)
  try { return generateLevel(depth, cfg.mapW, cfg.mapH, {}) } finally { Math.random = real }
}
const LEVELS = [[1, 11], [2, 23], [3, 5], [4, 8], [5, 3]].map(([depth, seed]) => ({ depth, seed, ...level(depth, seed) }))
const copy = map => map.map(row => row.map(c => ({ ...c })))
const takenOf = l => new Set(l.entitySpawns.map(e => `${e.x},${e.y}`))

test('the masks: 47 can be, an inner corner only where both its sides are closed', () => {
  const all = new Set(Array.from({ length: 256 }, (_, m) => canon(m)))
  assert.equal(all.size, 47)
  assert.equal(canon(N | NE | NW | SE), N | SE)
  assert.equal(canon(NE | SE | SW | NW), NE | SE | SW | NW)
  assert.equal(canon(N | E | S | W | NE), N | E | S | W)
})

test('every tile a kit can name is listed by it and is on disk', () => {
  const masks = [...new Set(Array.from({ length: 256 }, (_, m) => canon(m)))]
  for (const kit of Object.values(KITS)) {
    const listed = new Set(kit.tiles), named = new Set()
    for (const m of masks) named.add(kit.top(m))
    for (const ends of ['m', 'l', 'r', 'lr']) { named.add(kit.faceCap(ends)); for (let depth = 0; depth <= 5; depth++) for (let r = 0; r < 1; r += 0.004) named.add(kit.face(ends, r, depth)) }
    for (let depth = 0; depth <= 5; depth++) {
      for (const [name] of kit.floors(depth)) named.add(name)
      for (let r = 0; r < 1; r += 0.002) {
        named.add(kit.hung?.(depth, r))
        for (const at of [{ byWall: false }, { byWall: true }, { byWall: true, corner: true, cornerNW: true }, { byWall: true, corner: true, cornerNE: true }, { byWall: true, underFace: true }]) named.add(kit.litter?.(depth, at, r))
      }
    }
    for (const name of [kit.shade, kit.pillar]) named.add(name)
    named.delete(null)
    named.delete(undefined)
    for (const name of named) {
      assert.ok(listed.has(name), `${kit.name} names ${name} without listing it`)
      assert.ok(has(name), `${kit.name}: no file for ${name}`)
    }
    assert.match(kit.bg, /^#[0-9a-f]{6}$/)
  }
  for (const name of kitTiles()) assert.ok(has(name), name)
})

test('a look that names a kit names one that is there (or none: the dungeons as they were); the game\'s look leaves each depth its own', () => {
  for (const [name, look] of Object.entries(LOOKS)) if (look.dungeon) assert.ok(look.dungeon === 'none' || KITS[look.dungeon], `${name}: ${look.dungeon}`)
  assert.equal(LOOKS[DEFAULT_LOOK].dungeon, undefined)
  assert.equal(LOOKS.today.dungeon, 'none')
})

test('dressing changes what a cell is drawn with, never what it is (the backs of walls apart)', () => {
  for (const l of LEVELS) for (const kit of Object.values(KITS)) {
    const map = copy(l.map)
    dressDungeon(map, kit, { depth: l.depth, rng: mulberry(l.seed), taken: takenOf(l), behind: false })
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
      const was = l.map[y][x], now = map[y][x]
      assert.equal(now.tile, was.tile)
      assert.equal(now.roomId, was.roomId)
      assert.equal(isWalkable(now.tile, now), isWalkable(was.tile, was))
      for (const key of Object.keys(now)) assert.ok(['skin', 'overlay', 'deco', 'seeUp', 'core'].includes(key) || now[key] === was[key], `${kit.name}: ${key} changed at ${x},${y}`)
      if (now.core) assert.equal(now.tile, TILE.WALL)
      for (const name of [now.skin, now.overlay, now.deco]) if (name) assert.ok(has(name), `${kit.name} depth ${l.depth}: no file for ${name}`)
    }
  }
})

test('every wall is a face or a top: a face where floor lies south, its rim seen with it', () => {
  for (const l of LEVELS) for (const kit of Object.values(KITS)) {
    const map = copy(l.map), { solid, isFace, mask } = wallsOf(map)
    dressDungeon(map, kit, { depth: l.depth, rng: mulberry(l.seed), taken: takenOf(l), behind: false })
    let faces = 0, tops = 0
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
      const c = map[y][x]
      if (c.tile !== TILE.WALL) { assert.equal(c.seeUp, undefined); continue }
      assert.ok(c.skin, `${kit.name} depth ${l.depth}: a wall without a skin at ${x},${y}`)
      if (isFace(x, y)) {
        faces++
        const backed = y > 0 && solid(x, y - 1)
        assert.equal(c.seeUp, backed ? 1 : undefined, `face at ${x},${y}`)
        // the cell over a backed face is a top whose south is open: it carries the rim
        if (backed && !isFace(x, y - 1)) assert.ok(mask(x, y - 1) & S)
      } else {
        tops++
        assert.equal(c.skin, kit.top(mask(x, y)))
        assert.ok(!c.overlay, 'nothing hangs on a top')
      }
    }
    assert.ok(faces > 20 && tops > faces, `${faces} faces, ${tops} tops`)
  }
})

test('what lies about keeps off whatever the level holds, off corridors and off what blocks', () => {
  for (const l of LEVELS) for (const kit of Object.values(KITS)) {
    const map = copy(l.map), taken = takenOf(l)
    dressDungeon(map, kit, { depth: l.depth, rng: mulberry(l.seed + 1), taken, behind: false })
    let lying = 0, hung = 0
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
      const c = map[y][x]
      if (!c.overlay || l.map[y][x].overlay) continue
      assert.ok(!taken.has(`${x},${y}`), `${kit.name}: ${c.overlay} where something stands, ${x},${y}`)
      if (c.tile === TILE.WALL) hung++
      else if (c.tile === TILE.COLUMN) assert.equal(c.overlay, kit.pillar)
      else { lying++; assert.ok(c.roomId != null && [TILE.FLOOR, TILE.SAND].includes(c.tile), `${kit.name}: ${c.overlay} at ${x},${y}`) }
    }
    assert.ok(lying > 0, `${kit.name} depth ${l.depth}: nothing lies about`)
    assert.ok(hung >= 0)
  }
})

test('a painted structure keeps its painting; no kit, no change', () => {
  const l = LEVELS[0], map = copy(l.map)
  const mine = map[10].slice(4, 12)
  for (const c of mine) { c.locked = true; c.skin = 'tile_0000' }
  dressDungeon(map, KITS.keep, { depth: 1, rng: mulberry(1) })
  for (const c of mine) { assert.equal(c.skin, 'tile_0000'); assert.equal(c.overlay, undefined); assert.equal(c.seeUp, undefined) }
  const plain = copy(l.map)
  assert.deepEqual(dressDungeon(plain, null), l.map)
})

test('the same rolls dress a level the same way', () => {
  const l = LEVELS[1], a = copy(l.map), b = copy(l.map)
  dressDungeon(a, KITS.keep, { depth: 2, rng: mulberry(9) })
  dressDungeon(b, KITS.keep, { depth: 2, rng: mulberry(9) })
  assert.deepEqual(a.map(r => r.map(c => `${c.skin}|${c.overlay}|${c.deco}`)), b.map(r => r.map(c => `${c.skin}|${c.overlay}|${c.deco}`)))
})

test('what can be seen of a level: the open cells, the walls round them, the rims over the faces', () => {
  const l = LEVELS[0], map = copy(l.map)
  dressDungeon(map, KITS.keep, { depth: 1, rng: mulberry(2) })
  const seen = new Set(seeable(map)), { solid, isFace } = wallsOf(map)
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    if (!solid(x, y)) assert.ok(seen.has(map[y][x]))
    if (isFace(x, y) && map[y][x].seeUp) assert.ok(seen.has(map[y - 1][x]), `the rim over the face at ${x},${y}`)
  }
  assert.ok(seen.size < map.length * map[0].length, 'the inside of the mass is never seen')
})

test('underground, whoever sees a floor sees the wall it ends at, past the light\'s rim too', () => {
  // a corridor twelve cells long, one wide, the hero at its west end with a light of three
  const map = Array.from({ length: 5 }, (_, y) => Array.from({ length: 14 }, (_, x) => ({ tile: y === 2 && x >= 1 && x <= 12 ? TILE.FLOOR : TILE.WALL, visible: false, explored: false })))
  const hero = { x: 1, y: 2 }
  computePlayerFOV(map, hero, 3, { los: true })
  for (let x = 1; x <= 4; x++) {
    assert.ok(map[2][x].visible, `the floor at ${x}`)
    assert.ok(map[1][x].visible && map[3][x].visible, `the walls beside the floor at ${x}`)
  }
  // the last lit floor cell is three off; the walls at its corners, four off, are lit with it
  assert.ok(map[1][5].visible && map[3][5].visible)
  assert.ok(!map[2][5].visible, 'floor past the light')
  assert.ok(!map[1][7].visible)
  assert.ok(!map[0][2].visible, 'rock behind the wall')
  // out of doors the rule does not hold: there a wall is lit only by the light itself
  const open = map.map(row => row.map(c => ({ ...c, visible: false, explored: false })))
  computePlayerFOV(open, { x: 1, y: 2 }, 3, { los: false })
  assert.ok(!open[1][5].visible)
})

test('the middle of a small rock is marked to be seen with the rock; the inside of a great mass is not', () => {
  // a room with a 3x3 rock standing in it, in a great mass of wall
  const map = Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => ({ tile: x >= 4 && x <= 11 && y >= 4 && y <= 11 && !(x >= 7 && x <= 9 && y >= 6 && y <= 8) ? TILE.FLOOR : TILE.WALL, roomId: null, visible: false, explored: false })))
  dressDungeon(map, KITS.cavern, { depth: 5, rng: mulberry(1) })
  // (its bottom row are faces, the row over them their rim: the rock's top row has no middle to hide)
  const cores = []
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (map[y][x].core) cores.push(`${x},${y}`)
  assert.deepEqual(cores, [], 'a rock three deep has no hidden middle')
  const big = Array.from({ length: 18 }, (_, y) => Array.from({ length: 18 }, (_, x) => ({ tile: x >= 3 && x <= 14 && y >= 3 && y <= 14 && !(x >= 6 && x <= 10 && y >= 6 && y <= 10) ? TILE.FLOOR : TILE.WALL, roomId: null, visible: false, explored: false })))
  dressDungeon(big, KITS.cavern, { depth: 5, rng: mulberry(1) })
  const mid = []
  for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) if (big[y][x].core) mid.push(`${x},${y}`)
  assert.ok(mid.length >= 3 && mid.every(k => { const [x, y] = k.split(',').map(Number); return x >= 7 && x <= 9 && y >= 7 && y <= 8 }), `the middle of a rock five wide: ${mid}`)
  assert.equal(big[0][0].core, undefined)
  // standing by the rock, its middle is seen with its walls
  computePlayerFOV(big, { x: 4, y: 8 }, 3, { los: true })
  for (const k of mid) { const [x, y] = k.split(',').map(Number); assert.ok(big[y][x].visible, `the middle at ${k}`) }
  assert.ok(!big[1][1].visible)
})

// ── the back of a wall is walked under ──────────────────────────────────────
const walk = c => !!c && isWalkable(c.tile, c)
function regions(map) {
  const seen = new Set()
  let n = 0
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
    if (!walk(map[y][x]) || seen.has(map[y][x])) continue
    n++
    const queue = [[x, y]]
    seen.add(map[y][x])
    while (queue.length) {
      const [cx, cy] = queue.pop()
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = map[cy + dy]?.[cx + dx]
        if (walk(c) && !seen.has(c)) { seen.add(c); queue.push([cx + dx, cy + dy]) }
      }
    }
  }
  return n
}

test('the northmost row of a mass of wall is walked under: one row, its top kept as the picture over it', () => {
  for (const l of LEVELS) for (const kit of Object.values(KITS)) {
    const map = copy(l.map), plain = copy(l.map), { mask } = wallsOf(l.map)
    dressDungeon(map, kit, { depth: l.depth, rng: mulberry(l.seed), taken: takenOf(l), shut: shutBy(l.entitySpawns) })
    dressDungeon(plain, kit, { depth: l.depth, rng: mulberry(l.seed), taken: takenOf(l), behind: false })
    let backs = 0
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++) {
      const was = l.map[y][x], now = map[y][x]
      if (!now.over) { assert.equal(now.tile, was.tile, `${kit.name}: ${x},${y}`); continue }
      backs++
      assert.equal(was.tile, TILE.WALL)
      assert.ok(!was.locked)
      assert.ok(walk(now), 'one walks there')
      assert.equal(now.overlay, kit.top(mask(x, y)), 'the top it was, drawn over')
      assert.equal(now.overlay, plain[y][x].skin, 'the same picture as with the pass off')
      assert.ok(now.skin && now.skin !== now.overlay && has(now.skin), `ground under it: ${now.skin}`)
      const north = map[y - 1][x], south = map[y + 1][x]
      assert.ok(walk(north) && !north.over, 'open ground north of it')
      assert.equal(now.tile, north.tile)
      assert.ok(south.tile === TILE.WALL && !south.over, 'wall south of it: one row, never two')
      assert.equal(now.seeUp, undefined)
    }
    assert.ok(backs > 40, `${kit.name} depth ${l.depth}: ${backs} backs`)
    assert.equal(regions(map), regions(l.map), `${kit.name} depth ${l.depth}: opening joined or made a place`)
  }
})

test('a band of spike plates still spans its corridor: the wall at its end stays shut', () => {
  // a corridor two cells tall running east, thick wall south of it, a band of plates at x = 6
  const map = Array.from({ length: 9 }, (_, y) => Array.from({ length: 13 }, (_, x) => ({ tile: (y === 3 || y === 4) && x >= 1 && x <= 11 ? TILE.FLOOR : TILE.WALL, roomId: null })))
  const spikes = [{ kind: 'spikes', x: 6, y: 3 }, { kind: 'spikes', x: 6, y: 4 }]
  dressDungeon(map, KITS.keep, { depth: 1, rng: mulberry(4), shut: shutBy(spikes) })
  assert.ok(map[5][5].over && map[5][7].over, 'the backs beside it open')
  assert.equal(map[5][6].tile, TILE.WALL, 'the wall south of the band stays')
  assert.equal(map[4][6].footBehind, 1, 'and whoever stands on the plate north of it has his feet behind it')
  assert.equal(map[4][5].footBehind, undefined)
  assert.ok(!map[6][5].over && map[6][5].tile === TILE.WALL)
  // west to east without stepping on a plate: no way
  const seen = new Set(['1,3']), queue = [[1, 3]]
  while (queue.length) {
    const [cx, cy] = queue.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cx + dx, y = cy + dy, k = `${x},${y}`
      if (seen.has(k) || !walk(map[y]?.[x]) || spikes.some(s => s.x === x && s.y === y)) continue
      seen.add(k)
      queue.push([x, y])
    }
  }
  assert.ok(seen.has('5,5') && !seen.has('7,4') && !seen.has('7,5'))
})

test('a back that would join two places meeting only at a corner stays shut; what falls behind a wall lands in sight', () => {
  // two rooms that touch at a corner: (4,3) is floor north of the wall cell (4,4), (5,4) is floor east of it
  const map = Array.from({ length: 9 }, (_, y) => Array.from({ length: 10 }, (_, x) => ({ tile: (x >= 1 && x <= 4 && y >= 1 && y <= 3) || (x >= 5 && x <= 8 && y >= 4 && y <= 6) ? TILE.SAND : TILE.WALL, roomId: null })))
  dressDungeon(map, KITS.keep, { depth: 3, rng: mulberry(4) })
  assert.equal(map[4][4].tile, TILE.WALL)
  assert.ok(map[4][2].over && map[4][2].tile === TILE.SAND)
  assert.equal(regions(map), 2)
  assert.deepEqual(clearOfTops(map, 2, 4), { x: 2, y: 3 })
  assert.deepEqual(clearOfTops(map, 2, 3), { x: 2, y: 3 })
})
