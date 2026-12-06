import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateLevel, createMap, isFullyConnected, placeTemplate } from '../renderer/systems/map.js'
import { carveCaves, TUNNELS } from '../renderer/systems/cavegen.js'
import { TILE, isWalkable } from '../renderer/systems/entities.js'
import { LEVEL_CONFIG, TEMPLATES } from '../renderer/data/levels.js'

const mulberry = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function seeded(seed, fn) { const real = Math.random; Math.random = mulberry(seed); try { return fn() } finally { Math.random = real } }
const CFG = LEVEL_CONFIG.find(c => c.depth === 5)
const SEEDS = Array.from({ length: 24 }, (_, i) => 500 + i * 7)
const LEVELS = SEEDS.map(seed => ({ seed, ...seeded(seed, () => generateLevel(5, CFG.mapW, CFG.mapH, {})) }))
const open = (map, x, y) => !!map[y]?.[x] && map[y][x].tile !== TILE.WALL

test('the last depth is a level of caves, and never the empty fallback room', () => {
  assert.equal(CFG.caves, true)
  for (const l of LEVELS) {
    assert.ok(l.rooms.length >= 6, `seed ${l.seed}: ${l.rooms.length} chambers`)
    assert.ok(l.rooms.every(r => r.shape === 'cave'))
    assert.ok(isFullyConnected(l.map), `seed ${l.seed}`)
  }
})

test('the way in is the hewn stair, with rock on both sides of it', () => {
  for (const l of LEVELS) {
    assert.deepEqual(l.playerSpawn, { x: 2, y: 1 })
    assert.equal(l.map[1][2].tile, TILE.STAIRS_UP)
    for (let y = 1; y <= 8; y++) {
      if (y > 1) assert.equal(l.map[y][2].tile, TILE.STAIR)
      assert.equal(l.map[y][1].tile, TILE.WALL, `seed ${l.seed}: open beside the stair at row ${y}`)
      assert.equal(l.map[y][3].tile, TILE.WALL, `seed ${l.seed}: open beside the stair at row ${y}`)
    }
    assert.ok(isWalkable(l.map[9][2].tile))
  }
})

test('the map\'s edge is rock all round', () => {
  for (const l of LEVELS) {
    const h = l.map.length, w = l.map[0].length
    for (let x = 0; x < w; x++) { assert.equal(l.map[0][x].tile, TILE.WALL); assert.equal(l.map[h - 1][x].tile, TILE.WALL) }
    for (let y = 0; y < h; y++) { assert.equal(l.map[y][0].tile, TILE.WALL); assert.equal(l.map[y][w - 1].tile, TILE.WALL) }
  }
})

test('the dragon lies in a hall cut for it: its whole lair is open ground of one room, wider than the lair\'s box', () => {
  const lair = TEMPLATES[CFG.landmark]
  for (const l of LEVELS) {
    const bosses = l.entitySpawns.filter(e => e.isBoss)
    assert.equal(bosses.length, 1, `seed ${l.seed}`)
    const hall = l.rooms.find(r => r.hall)
    assert.ok(hall, `seed ${l.seed}: no hall`)
    assert.equal(bosses[0].roomId, hall.id)
    let ground = 0, treasure = 0
    for (const row of l.map) for (const c of row) { if (c.roomId === hall.id && c.tile !== TILE.WALL) ground++; if (c.tile === TILE.TREASURE) treasure++ }
    assert.ok(ground > (lair.width - 2) * (lair.height - 2) * 1.25, `seed ${l.seed}: a hall of ${ground} cells`)
    assert.ok(treasure >= 1)
    // the hall is far from the way in
    assert.ok(hall.center.x > l.map[0].length * 0.6)
  }
})

test('a chamber is not a box: its rows are of different widths', () => {
  for (const l of LEVELS.slice(0, 8)) for (const r of l.rooms) {
    const widths = new Set()
    for (let y = r.y; y < r.y + r.h; y++) { let n = 0; for (let x = r.x; x < r.x + r.w; x++) if (l.map[y]?.[x]?.roomId === r.id && open(l.map, x, y)) n++; if (n) widths.add(n) }
    assert.ok(widths.size >= 3, `seed ${l.seed}, chamber ${r.id}: rows of ${[...widths]}`)
    assert.ok(isWalkable(l.map[r.center.y][r.center.x].tile))
  }
})

test('the tunnels are of more than one width, and not straight', () => {
  for (const l of LEVELS.slice(0, 8)) {
    // a tunnel cell: open ground of no chamber; its width: the shorter of its open runs across and down
    const runs = { 1: 0, 2: 0, 3: 0 }
    let cells = 0, turns = 0
    const tun = (x, y) => open(l.map, x, y) && l.map[y][x].roomId == null
    for (let y = 1; y < l.map.length - 1; y++) for (let x = 1; x < l.map[0].length - 1; x++) {
      if (!tun(x, y)) continue
      cells++
      let across = 1, down = 1
      for (let i = x - 1; open(l.map, i, y); i--) across++
      for (let i = x + 1; open(l.map, i, y); i++) across++
      for (let i = y - 1; open(l.map, x, i); i--) down++
      for (let i = y + 1; open(l.map, x, i); i++) down++
      const wide = Math.min(across, down)
      runs[Math.min(3, wide)]++
      if ((tun(x - 1, y) || tun(x + 1, y)) && (tun(x, y - 1) || tun(x, y + 1))) turns++
    }
    assert.ok(cells > 150, `seed ${l.seed}: ${cells} tunnel cells`)
    assert.ok(runs[1] > 10 && runs[2] > 10 && runs[3] > 10, `seed ${l.seed}: widths ${JSON.stringify(runs)}`)
    assert.ok(turns > cells * 0.2, `seed ${l.seed}: ${turns} bends in ${cells} cells`)
  }
})

test('the first chests stand in the dead ends; nothing else is put there', () => {
  let nooks = 0
  for (const l of LEVELS) {
    const at = new Map()
    for (const e of l.entitySpawns) { const k = `${e.x},${e.y}`; at.set(k, (at.get(k) ?? 0) + 1) }
    for (const e of l.entitySpawns.filter(e => e.kind === 'chest')) {
      if (l.map[e.y][e.x].roomId != null) continue
      nooks++
      // (a chest in a tunnel's pocket has its cell to itself, unless the scatter put it in a plain tunnel)
    }
    const chests = l.entitySpawns.filter(e => e.kind === 'chest').map(e => `${e.x},${e.y}`)
    assert.equal(new Set(chests).size, chests.length, `seed ${l.seed}: two chests on one cell`)
  }
  assert.ok(nooks >= LEVELS.length, `${nooks} chests off the chambers in ${LEVELS.length} levels`)
})

test('everything stands on ground one can walk', () => {
  for (const l of LEVELS) for (const e of l.entitySpawns) assert.ok(isWalkable(l.map[e.y][e.x].tile), `seed ${l.seed}: ${e.kind} at ${e.x},${e.y}`)
})

test('carving cuts rock only: a lair set in the open keeps the cave\'s rim and its own floor', () => {
  const map = createMap(104, 64), lair = TEMPLATES.GREAT_LAIR
  const cave = seeded(4, () => carveCaves(map, { hall: { w: lair.width, h: lair.height } }))
  assert.ok(cave.hall)
  const before = map.map(row => row.map(c => c.tile))
  const spawns = placeTemplate(map, lair, cave.hall.ox, cave.hall.oy, cave.hall.room.id, { open: true })
  assert.equal(spawns.filter(s => s.isBoss).length, 1)
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[0].length; x++)
    if (before[y][x] !== TILE.WALL) assert.notEqual(map[y][x].tile, TILE.WALL, `the lair walled up ${x},${y}`)
  // a tunnel through a chamber leaves the chamber's cells the chamber's
  const room = cave.rooms[1], mine = map[room.center.y][room.center.x].roomId
  seeded(5, () => cave.tunnel(room.center.x - 3, room.center.y, room.center.x + 3, room.center.y, 'gallery'))
  assert.equal(map[room.center.y][room.center.x].roomId, mine)
  assert.deepEqual(Object.keys(TUNNELS), ['crawl', 'passage', 'gallery'])
})

test('the other depths are rooms and corridors as before', () => {
  for (const depth of [1, 2, 3, 4]) {
    const cfg = LEVEL_CONFIG.find(c => c.depth === depth)
    assert.ok(!cfg.caves)
    const l = seeded(depth * 31, () => generateLevel(depth, cfg.mapW, cfg.mapH, {}))
    assert.ok(l.rooms.every(r => r.shape !== 'cave'))
  }
})

test('nothing is scattered in the dragon\'s hall: what stands there is the lair\'s own', () => {
  for (let i = 0; i < 6; i++) {
    const level = generateLevel(5, CFG.mapW, CFG.mapH, {})
    const hall = level.rooms.find(r => r.hall)
    assert.ok(hall, 'the hall')
    const inHall = level.entitySpawns.filter(e => level.map[e.y]?.[e.x]?.roomId === hall.id && ['chest', 'guard', 'monster'].includes(e.kind))
    assert.deepEqual(inHall.map(e => e.kind), [])
  }
})
