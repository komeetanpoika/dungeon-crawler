// A place kept as two pictures and a text plan (pocket/monuments.js): read, laid
// on the builder, and its squares put on the finished tiles. All of it on a
// made-up one of 4 x 4 tiles.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MONUMENTS, squareName } from '../renderer/data/monuments.js'
import { readMonument, layMonument, floorMonument, dressMonument, builtBy } from '../renderer/pocket/monuments.js'
import { makeHeld } from '../renderer/pocket/deep-parts.js'
import { cellsOf } from '../renderer/pocket/outside.js'
import { MapBuilder, isWaterSkin } from '../renderer/terrain/lib.js'
import { TILE } from '../renderer/systems/entities.js'
import { onOpenGround } from './helpers/monument-ground.js'

const SIZE = { w: 4, h: 4, reach: 1 }
const TOY = ['floor grass', '####', '#..#', '#..+', '....', ''].join('\n')
// a picture painted where `on(x, y)` says (everywhere, unless told)
function sheet(width, height, on = () => true) {
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (on(x, y)) pixels.set([120, 110, 100, 255], (y * width + x) * 4)
  return { width, height, pixels }
}
const inTile = (c, r, x, y) => x >> 4 === c && y >> 4 === r
const unpainted = (c, r) => sheet(64, 64, (x, y) => !inTile(c, r, x, y))
const read = ({ text = TOY, ground = sheet(64, 64), stands = sheet(64, 64, () => false) } = {}) => readMonument('keep', text, { ground, stands }, SIZE)
const cellAt = (m, dx, dy) => m.cells.find(c => c.dx === dx && c.dy === dy)

test('the mountain\'s seven, the marsh\'s five and the strand\'s seven, and what a square of one is called', () => {
  assert.deepEqual(Object.keys(MONUMENTS), ['keep', 'hall', 'mine', 'smelter', 'stones', 'church', 'lock', 'birch', 'peat', 'sunken', 'faces', 'landing', 'boats', 'whale', 'wreck', 'tower', 'pier', 'gate', 'rings'])
  assert.deepEqual(MONUMENTS.lock, { w: 40, h: 44, reach: 2 })
  assert.deepEqual(MONUMENTS.landing, { w: 18, h: 16, reach: 1 })
  assert.deepEqual(MONUMENTS.pier, { w: 29, h: 17, reach: 1 })
  assert.equal(squareName('lock', 's', 12, 3), 'mn_lock_s_12_3')
})

test('a text plan and two pictures make one monument', () => {
  const stands = sheet(64, 64, (x, y) => (inTile(0, 0, x, y) && y >= 8) || inTile(1, 1, x, y) || (x === 40 && y === 40))
  const things = `${TOY}[things]\n1...\n.0..\n..a.\n....\n`
  const m = read({ text: `; a note\n${things}`, stands })
  assert.deepEqual([m.id, m.w, m.h, m.reach, m.floor, m.way], ['keep', 4, 4, 1, 'grass', { dx: 3, dy: 2 }])
  assert.equal(m.cells.length, 16)
  assert.deepEqual(cellAt(m, 0, 0), { dx: 0, dy: 0, kind: 'stop', lies: 'mn_keep_g_0_0', stands: 'mn_keep_s_0_0', hides: 0xff00, thing: 1, edge: undefined })
  assert.deepEqual(cellAt(m, 1, 1), { dx: 1, dy: 1, kind: 'open', lies: 'mn_keep_g_1_1', stands: 'mn_keep_s_1_1', hides: undefined, thing: 0, edge: undefined }, 'all of it painted: no `hides`')
  assert.deepEqual([cellAt(m, 2, 2).hides, cellAt(m, 2, 2).thing], [0, 10], 'one pixel on it hides nobody')
  assert.deepEqual([cellAt(m, 3, 2).stands, cellAt(m, 3, 2).thing], [null, undefined], 'nothing painted: nothing stands there')
  assert.equal(cellAt(m, 3, 2).kind, 'open', 'where the trails meet is walked on')
})

test('things told in small squares: a tile is the one most of it belongs to, and each keeps its own dots', () => {
  // a post on the first tile, and beside it a stone that reaches onto the next
  const stands = sheet(64, 64, (x, y) => (x < 4 && y < 8) || (x >= 8 && x < 24 && y >= 8 && y < 16))
  const rows = Array.from({ length: 16 }, (_, r) => (r < 2 ? '1' : r < 4 ? '  2222' : ''))
  const m = read({ text: `${TOY}[things]\n${rows.join('\n')}\n`, stands })
  assert.deepEqual([[0, 0], [1, 0], [2, 0]].map(([x, y]) => cellAt(m, x, y).thing), [2, 2, undefined])
  assert.ok(m.parts.picture === stands)
  assert.equal(m.parts.of.length, 16 * 16)
  assert.deepEqual([0, 1, 16, 2 * 16 + 1, 2 * 16 + 2, 3 * 16 + 5, 3 * 16 + 6].map(i => m.parts.of[i]), [1, 255, 1, 255, 2, 2, 255])
  assert.equal(read({ text: `${TOY}[things]\n1...\n.0..\n..a.\n....\n` }).parts, null, 'told tile by tile they are not kept')
  assert.equal(read().parts, null)
})

test('what is painted beyond the letters is the place\'s too, on the land as it is; the rest is the land\'s', () => {
  const text = ['floor land', '    ', ' ## ', ' ##', '', ''].join('\n')   // (an editor may take the spaces at a line's end away)
  const m = read({ text, ground: sheet(64, 64, (x, y) => y >= 16 && y < 48 && x < 48) })
  assert.deepEqual(m.cells.map(c => [c.dx, c.dy, c.kind]), [[0, 1, 'land'], [1, 1, 'stop'], [2, 1, 'stop'], [0, 2, 'land'], [1, 2, 'stop'], [2, 2, 'stop']])
  assert.equal(m.way, null)
})

test('four rows to a tile are small squares', () => {
  const rows = Array.from({ length: 16 }, (_, r) => Array.from({ length: 16 }, (_, c) => {
    if (c < 4 && r < 4) return c === 0 && r === 0 ? '#' : '.'
    if (c >= 4 && c < 8 && r < 4) return '#'
    return r < 4 ? '.' : ' '
  }).join(''))
  const m = read({ text: ['floor land', ...rows, ''].join('\n'), ground: sheet(64, 64, (x, y) => y < 32) })
  assert.deepEqual([cellAt(m, 0, 0).kind, cellAt(m, 0, 0).edge], ['part', 1])
  assert.deepEqual([cellAt(m, 1, 0).kind, cellAt(m, 1, 0).edge], ['part', 65535])
  assert.deepEqual([cellAt(m, 2, 0).kind, cellAt(m, 2, 0).edge], ['open', undefined])
  assert.equal(m.cells.length, 8, 'the lettered row and the painted one below it')
})

test('a slip is named by file and tile', () => {
  const fine = rows => ['floor land', ...rows, ''].join('\n')
  const many = Array.from({ length: 16 }, () => '................')
  for (const [slip, says] of [
    [{ stands: sheet(48, 64) }, /keep-stands\.png is 48 x 64, not 64 x 64/],
    [{ ground: sheet(64, 80) }, /keep-ground\.png is 64 x 80, not 64 x 64/],
    [{ text: TOY.replace('#..#', '#x.#') }, /keep\.txt 1,1: 'x'/],
    [{ text: TOY.replace('#..#', '#..#.') }, /keep\.txt 4,1: '\.' past the last tile/],
    [{ text: TOY.replace('grass', 'gras') }, /keep\.txt: floor 'gras'/],
    [{ text: TOY.replace('floor grass\n', '') }, /keep\.txt: floor '####'/],
    [{ text: `${TOY}....\n` }, /keep\.txt: 5 rows, not 4 or 16/],
    [{ text: TOY.replace('#..#', '#.+#') }, /keep\.txt: two '\+'/],
    [{ text: `${TOY}[things]\n1...\n` }, /keep\.txt \[things\]: 1 row, not 4 or 16/],
    [{ text: `${TOY}[things]\n${'1\n'.repeat(16)}`, stands: sheet(64, 64, (x, y) => x < 4 || (x === 21 && y === 38)) }, /keep\.txt \[things\] 1,2: painted, and no thing's/],
    [{ text: `${TOY}[things]\n....\n..#.\n....\n....\n` }, /keep\.txt \[things\] 2,1: '#'/],
    [{ text: fine([...many.slice(0, 5), '......+.........', ...many.slice(6)]) }, /keep\.txt 1,1: '\+'/],
    [{ ground: unpainted(0, 0), stands: unpainted(0, 0) }, /keep\.txt 0,0: stops him with nothing to see there/],
    [{ text: fine(['#...............', ...many.slice(1)]), ground: unpainted(0, 0) }, /keep\.txt 0,0: stops him with nothing to see there/],
  ]) assert.throws(() => read(slip), says)
  // his feet are 8 below his middle: what is painted there is what stops him
  assert.doesNotThrow(() => read({ text: fine(['#...............', ...many.slice(1)]), ground: sheet(64, 64, (x, y) => !inTile(0, 0, x, y) || y >= 8) }))
})

const WET = ['floor stone', '~###', '~..#', '#..+', '    ', ''].join('\n')

test('on the builder: what stops is shut, what is walked on is clear and open, water is water, all of it held', () => {
  const b = new MapBuilder('toy', 'pocket', 'pocket', 24, 24)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) b.g(x, y, 'ow_grass_0')
  b.p(11, 11, 'ow_mtn_rock_0'); b.p(12, 10, 'ow_tree_small_0')
  const stands = sheet(64, 64, (x, y) => inTile(2, 1, x, y))
  const m = read({ text: WET, stands, ground: sheet(64, 64, (x, y) => y < 48) }), held = makeHeld(b)
  layMonument(b, m, 10, 10, held)
  for (const c of m.cells) {
    const x = 10 + c.dx, y = 10 + c.dy
    assert.equal(b.prop[y][x], -1, `nothing left standing on ${x},${y}`)
    assert.equal(b.walkable(x, y), c.kind === 'open', `${x},${y}: ${c.kind}`)
    assert.equal(isWaterSkin(b.palette[b.ground[y][x]]), c.kind === 'water')
    assert.ok(held.kept(x, y) && held.nearStamp[y * 24 + x], `${x},${y} is held`)
  }
  // one tile round its own is kept, none round its water
  assert.deepEqual([[14, 9], [15, 9], [9, 10], [9, 12]].map(([x, y]) => held.kept(x, y)), [true, false, false, true])
  // two columns to either side of what stands and four rows below it nothing may stand, whose crown would be drawn under it
  assert.deepEqual([[12, 15], [10, 15], [14, 15], [12, 16], [15, 14]].map(([x, y]) => held.kept(x, y)), [true, true, true, false, false])
})

// (the shadow of a tower, the top of one with the lake behind it)
test('a tile only painted on is cleared, held, and the land\'s still: its ground, and water, as they come', () => {
  const b = new MapBuilder('toy', 'pocket', 'pocket', 24, 24), held = makeHeld(b)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) b.g(x, y, 'ow_mtn_ground_9')
  b.p(11, 13, 'ow_mtn_rock_0')
  const m = read({ text: WET.replace('stone', 'grass') })   // (all of it painted, its last row without a letter)
  held.hold(16, 13, 1)                                      // something else that is held, a tile round it too
  layMonument(b, m, 10, 10, held)
  held.hold(8, 13, 1)
  floorMonument(b, m, 10, 10, 7, () => true)
  for (let x = 10; x < 14; x++) {
    assert.deepEqual([cellAt(m, x - 10, 3).kind, b.prop[13][x], b.walkable(x, 13)], ['land', -1, true])
    assert.equal(b.palette[b.ground[13][x]], 'ow_mtn_ground_9', 'no floor of the place\'s')
    assert.deepEqual([held.kept(x, 13), held.bare(x, 13)], [true, true], `${x},13`)
  }
  assert.match(b.palette[b.ground[12][11]], /^ow_dirt/)
  // `bare`: kept clear and no more, as round what stops him. The tiles with a letter are not, nor what else is held, whichever came first
  assert.deepEqual([[13, 12], [11, 12], [14, 11], [14, 12], [15, 13], [9, 13], [8, 13], [20, 20], [14, 14]].map(([x, y]) => [held.kept(x, y), held.bare(x, y)]),
    [[true, false], [true, false], [true, true], [true, true], [true, false], [true, false], [true, false], [false, false], [false, false]])
})

test('beside and behind what towers up the land comes close; before its foot nothing tall may stand', () => {
  const b = new MapBuilder('toy', 'pocket', 'pocket', 24, 24), held = makeHeld(b)
  // a pillar four tiles high, its foot at 11,13
  const m = read({ text: ['floor land', '    ', '    ', '    ', ' #  ', ''].join('\n'), ground: sheet(64, 64, () => false), stands: sheet(64, 64, (x, y) => inTile(1, y >> 4, x, y)) })
  assert.deepEqual(m.cells.map(c => c.kind), ['land', 'land', 'land', 'stop'])
  layMonument(b, m, 10, 10, held)
  const kept = Array.from({ length: 11 }, (_, r) => Array.from({ length: 7 }, (_, c) => (held.kept(8 + c, 9 + r) ? '#' : '.')).join(''))
  assert.deepEqual(kept, ['.......', '...#...', '...#...', '..###..', '..###..', '.#####.', '.#####.', '.#####.', '.#####.', '.......', '.......'])
})

test('on the finished map each tile has its squares', () => {
  const stands = sheet(64, 64, (x, y) => inTile(0, 0, x, y) || (inTile(1, 1, x, y) && y < 24))
  const many = Array.from({ length: 16 }, (_, r) => (r < 4 ? '#...............' : '................'))
  const { map, x, y } = onOpenGround(read({ stands, text: `${['floor grass', ...many].join('\n')}\n[things]\n2...\n....\n....\n....\n` }))
  const at = (dx, dy) => map[y + dy][x + dx]
  assert.match(at(1, 1).skin, /^ow_grass_/)
  assert.equal(at(1, 1).lies, 'mn_keep_g_1_1')
  assert.deepEqual([at(1, 1).overlay, at(1, 1).over, at(1, 1).hides, at(1, 1).thing, at(1, 1).tile], ['mn_keep_s_1_1', true, 0x00ff, undefined, TILE.FLOOR])
  assert.deepEqual([at(0, 0).overlay, at(0, 0).over, at(0, 0).hides, at(0, 0).thing], ['mn_keep_s_0_0', true, undefined, 2])
  assert.deepEqual([at(0, 0).tile, at(0, 0).edge], [TILE.WALL, 0x1111])
  assert.deepEqual([at(2, 2).overlay, at(2, 2).over, at(2, 2).edge, 'hides' in at(2, 2), 'thing' in at(2, 2)], [undefined, undefined, undefined, false, false])
  assert.equal(at(-1, 0).lies, undefined, 'the land beside it is as it was')
})

test('the floor: stone also over a trail, grass with the trail on it where one runs, land not at all', () => {
  // (a trail runs at 13, over bare stone, where none is seen; what lies at 12 is none)
  const lay = floor => {
    const b = new MapBuilder('toy', 'pocket', 'pocket', 24, 24)
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) b.g(x, y, x === 12 ? 'ow_dirt_0' : 'ow_mtn_ground_9')
    const m = read({ text: WET.replace('stone', floor), ground: sheet(64, 64, (x, y) => y < 48) })
    layMonument(b, m, 10, 10, makeHeld(b))
    floorMonument(b, m, 10, 10, 7, x => x === 13)
    return (x, y) => b.palette[b.ground[y][x]]
  }
  const stone = lay('stone'), grass = lay('grass'), land = lay('land')
  for (let y = 10; y < 13; y++) for (let x = 11; x < 14; x++) {
    assert.match(stone(x, y), /^ow_mtn_ground_[0-6]$/, `stone at ${x},${y}`)
    assert.match(grass(x, y), x === 13 ? /^ow_dirt_\d$/ : /^ow_grass_[0-2]$/, `grass at ${x},${y}`)
    assert.equal(land(x, y), x === 12 ? 'ow_dirt_0' : 'ow_mtn_ground_9')
  }
  assert.ok(isWaterSkin(stone(10, 10)) && isWaterSkin(grass(10, 11)), 'its water stays')
  assert.equal(stone(14, 11), 'ow_mtn_ground_9', 'and so does the land beside it')
})

test('asked of a place: nothing, a tile he walks on, one he does not, the land behind what towers up', () => {
  const m = read({ text: WET, ground: sheet(64, 64, (x, y) => y < 48 || x < 32), stands: sheet(64, 64, (x, y) => inTile(1, 3, x, y) || inTile(1, 1, x, y)) })
  const built = builtBy([{ m, x: 10, y: 10 }, { m, x: 30, y: 10 }])
  assert.deepEqual([[11, 11], [13, 12], [11, 10], [10, 10], [31, 11], [9, 10], [12, 13], [10, 13], [11, 13]].map(([x, y]) => built(x, y)), [1, 1, 2, 2, 1, 0, 0, 1, 3])
  assert.equal(builtBy([])(3, 3), 0)
})

test('the finished land carries what stands on it', () => {
  // (the finish of a region is walked in the map's own tests; here only that a dressed cell is a cell of the builder's)
  const b = new MapBuilder('toy', 'pocket', 'pocket', 12, 12), m = read()
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) b.g(x, y, 'ow_grass_0')
  layMonument(b, m, 4, 4, makeHeld(b))
  const map = cellsOf(b)
  dressMonument(map, m, 4, 4)
  assert.equal(map[4][4].tile, TILE.WALL)
  assert.equal(map[7][7].lies, 'mn_keep_g_3_3')
})
