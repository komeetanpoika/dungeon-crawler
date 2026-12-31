// The nineteen places' own files (renderer/assets/kaleva/): two pictures and a text
// plan each, which one may open in any editor. Each is laid on open grass here,
// so what fails is the place and not the land round it. Lengths are art pixels
// (16 to a tile) unless told; his feet are 8 below his middle.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { MONUMENTS } from '../renderer/data/monuments.js'
import { isWalkable, TILE } from '../renderer/systems/entities.js'
import { seeTargets, seeKey, BEHIND } from '../renderer/render/see-behind.js'
import { loadMonuments } from '../tools/pocket/monuments.mjs'
import { readPng } from '../tools/png-read.mjs'
import { onOpenGround } from './helpers/monument-ground.js'
import { smallWalk } from './helpers/small-steps.js'

const DIR = new URL('../renderer/assets/kaleva/', import.meta.url).pathname
const PX = 16, S = 32
const DOOR = { dx: 20, dy: 22 }                        // the lock's, on its own tiles
let all = null, laid = {}
const place = id => (all ??= loadMonuments())[id]
const ground = id => laid[id] ??= onOpenGround(place(id))
// what stands of a place: (x, y) → is that pixel of it painted
const standing = id => { const { width, height, pixels } = readPng(`${DIR}/${id}-stands.png`); return (x, y) => x >= 0 && y >= 0 && x < width && y < height && pixels[(y * width + x) * 4 + 3] > 127 }
const cellMap = m => { const at = new Map(m.cells.map(c => [c.dy * 100 + c.dx, c])); return (dx, dy) => at.get(dy * 100 + dx) }
const stops = c => c?.kind === 'stop'

// Where no feet come in the column of pixels x of a place: [from, to) pairs,
// going down. Round whole tiles that is from 5 below their top edge to 11 below
// their bottom edge, for his body ends 3 short of them.
function shut(m, x) {
  const at = cellMap(m), out = [], add = (a, b) => { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]) }
  for (let dy = 0; dy < m.h; dy++) {
    const c = at(x >> 4, dy)
    if (c?.kind === 'stop' || c?.kind === 'water') add(dy * PX + 5, dy * PX + PX + 11)
    if (c?.kind === 'part') for (let r = 0; r < 4; r++) if (c.edge >> (r * 4 + ((x & 15) >> 2)) & 1) add(dy * PX + r * 4 + 8, dy * PX + r * 4 + 12)
  }
  return out
}

const MOUNTAIN = ['keep', 'hall', 'mine', 'smelter', 'stones', 'church', 'lock'], MARSH = ['birch', 'peat', 'sunken', 'faces', 'landing'], STRAND = ['boats', 'whale', 'wreck', 'tower', 'pier', 'gate', 'rings']
const kB = (id, layers = ['ground', 'stands']) => layers.reduce((n, l) => n + statSync(`${DIR}/${id}-${l}.png`).size, 0) / 1000
const together = ids => ids.reduce((n, id) => n + kB(id), 0)

test('the nineteen are read without a slip; the mountain\'s weigh under 200 kB together, the marsh\'s and the strand\'s under 50', () => {
  assert.deepEqual(Object.keys(MONUMENTS), [...MOUNTAIN, ...MARSH, ...STRAND])
  assert.deepEqual(Object.keys(MONUMENTS).filter(id => !place(id)), [])
  // (what else lies there: three pictures of the light at the bowl, the two sheets of what grows, the strand's grounds, its waves, its cliffs, its tall rocks, what lies about there, and what its rules put together: the squares and the foam at its feet)
  const light = ['shine', 'bloom', 'fire'], more = [...light.map(l => `lock-${l}.png`), 'scenery.png', 'marsh.png', ...['cliffs', 'grounds', 'rocks', 'spray', 'squares', 'things', 'waves'].map(n => `strand-${n}.png`)]
  assert.deepEqual(readdirSync(DIR).filter(f => f.endsWith('.png')).sort(), [...Object.keys(MONUMENTS).flatMap(id => [`${id}-ground.png`, `${id}-stands.png`]), ...more].sort())
  const mountain = together(MOUNTAIN) + kB('lock', light), marsh = together(MARSH), strand = together(STRAND)
  assert.ok(mountain < 200, `${mountain.toFixed(1)} kB`)
  assert.ok(marsh < 50, `${marsh.toFixed(1)} kB`)
  assert.ok(strand < 50, `${strand.toFixed(1)} kB`)
})

// Does the paint at (x, y) belong to something that stands further south than
// `to`? Followed down to where it ends, on the top of the next stretch no feet
// come to; and up to 24 to either side, for a capital is wider than its pillar
// and a beam leans. (The bowl's ring is followed straight down alone.)
function standsFurther(m, up, lists, x, y, to) {
  const at = cellMap(m), side = at(x >> 4, y >> 4)?.thing === 0 ? 0 : 24, seen = new Set([y * 4096 + x]), queue = [[x, y]]
  for (const [a, b] of queue) {
    if (!up(a, b + 1) && lists[a].some(([from, end]) => end > to + (side ? 4 : 0) && b + 1 >= Math.min(from, to + 1))) return true
    // (a net's threads run aslant)
    for (const [p, q] of [[a, b + 1], [a + 1, b], [a - 1, b], [a, b - 1], [a + 1, b + 1], [a - 1, b + 1], [a + 1, b - 1], [a - 1, b - 1]]) {
      if (Math.abs(p - x) > side || q < to - PX || !up(p, q) || seen.has(q * 4096 + p)) continue
      seen.add(q * 4096 + p); queue.push([p, q])
    }
  }
  return false
}

test('nobody in front of a thing is covered by it', () => {
  // (he comes up to a stretch's lower edge, and his picture is 16 high)
  for (const id of Object.keys(MONUMENTS)) {
    const m = place(id), up = standing(id), lists = Array.from({ length: m.w * PX }, (_, x) => shut(m, x)), wrong = []
    lists.forEach((list, x) => { for (const [, to] of list) for (let y = to - PX; y < to; y++) if (up(x, y) && !standsFurther(m, up, lists, x, y, to)) { wrong.push(`${x},${y}`); break } })
    assert.deepEqual(wrong.slice(0, 12), [], `${id}: ${wrong.length} columns of pixels`)
  }
})

// ---- the marsh's five
// [place, what, tiles ...]: a tile it meets the ground on, here and there along it
const STOPS = [
  ['birch', 'the crown', [1, 3], [2, 5], [4, 4], [5, 5]], ['birch', 'the trunk', [7, 5], [8, 5], [9, 5], [10, 5], [12, 5]], ['birch', 'the stump', [13, 6], [14, 6], [15, 6]],
  ['peat', 'the stack by itself', [12, 3], [14, 3]], ['peat', 'the stack in the east', [20, 6], [22, 6]], ['peat', 'the broken stack', [16, 9], [18, 9]], ['peat', 'the boat', [11, 9], [13, 9], [14, 9], [15, 8]],
  ['sunken', 'a slab on the shore', [4, 13]], ['sunken', 'the slab by the water', [7, 12]], ['sunken', 'the cross on the shore', [9, 13]],
  ['landing', 'the hut', [7, 5], [8, 6], [9, 6]], ['landing', 'the barrel', [10, 6]], ['landing', 'the board', [11, 6], [12, 5], [13, 6]],
  ['landing', 'a net', [14, 4], [15, 3], [16, 4]], ['landing', 'the other net', [13, 13], [14, 12], [15, 13]], ['landing', 'the boat', [7, 12], [10, 12]],
]
// and what he walks over: [place, what, [c0, r0, c1, r1] ...]
const WALKED = [
  ['birch', 'the mud', [8, 7, 10, 10], [9, 11, 11, 12]], ['birch', 'the bite', [9, 4, 9, 4]], ['birch', 'the splinters', [7, 6, 7, 6], [11, 6, 12, 6]],
  ['peat', 'the furrow', [1, 7, 8, 8], [4, 9, 10, 9]], ['peat', 'the mud before the boat', [9, 10, 14, 10]], ['peat', 'the bricks', [15, 10, 18, 10], [14, 11, 18, 11]],
  ['sunken', 'the shore', [5, 13, 8, 13], [4, 14, 14, 15]],
  ['landing', 'before the hut', [8, 7, 13, 7]], ['landing', 'under the nets', [15, 4, 15, 4], [14, 13, 14, 13]],
]
const every = ([c0, r0, c1, r1]) => Array.from({ length: (c1 - c0 + 1) * (r1 - r0 + 1) }, (_, i) => [c0 + i % (c1 - c0 + 1), r0 + Math.floor(i / (c1 - c0 + 1))])

test('what stops him at the five places, and what does not', () => {
  for (const [id, what, ...tiles] of STOPS) for (const t of tiles) assert.ok(stops(cellMap(place(id))(...t)), `${id}, ${what}: walked through at ${t}`)
  for (const [id, what, ...boxes] of WALKED) for (const t of boxes.flatMap(every)) assert.ok(['open', 'land', undefined].includes(cellMap(place(id))(...t)?.kind), `${id}, ${what}: stops him at ${t}`)
  // and nothing else does: whatever stops him hangs together with one of those
  for (const id of MARSH) {
    const left = new Set(place(id).cells.filter(stops).map(c => `${c.dx},${c.dy}`)), queue = STOPS.filter(o => o[0] === id).flatMap(o => o.slice(2))
    for (const [x, y] of queue) if (left.delete(`${x},${y}`)) queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    assert.deepEqual([...left], [], id)
    assert.ok(place(id).cells.every(c => c.kind !== 'part'), `${id}: whole tiles alone`)
    if (id !== 'faces') assert.ok(!place(id).cells.some(c => c.kind === 'water'), `${id}: its water is the land's`)
  }
  // the heads stand in a pool of their own, its shore dry
  const pool = place('faces').cells.filter(c => c.kind === 'water')
  assert.ok(pool.length > 55 && pool.every(c => c.dx > 0 && c.dy > 0 && c.dx < 14 && c.dy < 9), `${pool.length} tiles of water`)
})

test('pond, pier and jetty are left to the land', () => {
  // (the pond's middle is a tile west of the picture)
  const pier = every([1, 8, 9, 8]), jetty = every([14, 4, 15, 12]), pond = every([0, 0, 17, 15]).filter(([x, y]) => Math.hypot(x + 1, y - 8) <= 8)
  for (const [id, tiles] of [['landing', pond], ['landing', pier], ['sunken', jetty]]) for (const t of tiles) assert.ok(['land', undefined].includes(cellMap(place(id))(...t)?.kind), `${id} ${t}`)
  // nothing is over him out there, and no shadow is painted on the water: the pike's own swims there
  for (const [id, tiles] of [['landing', pier], ['sunken', jetty]]) for (const t of tiles) assert.ok(!cellMap(place(id))(...t)?.stands, `${id} ${t}: something over him`)
  for (const [x, y] of pond) if (y > 8) assert.equal(cellMap(place('landing'))(x, y), undefined, `painted on the pond at ${x},${y}`)
})

// [place, what, a tile it is painted on, its number (0 is never seen through),
// the first tile from the north that stops one behind it; none where nobody
// can stand close enough to be hidden]
const WHOLE = [
  ['birch', 'the crown', [4, 3], 1, [4, 4]], ['birch', 'the trunk', [7, 4], 1], ['birch', 'the stump', [14, 5], 2, [14, 6]],
  ['peat', 'the stack by itself', [13, 2], 1, [13, 3]], ['peat', 'the stack in the east', [21, 4], 2, [21, 6]], ['peat', 'the broken stack', [17, 8], 3, [17, 9]], ['peat', 'the boat', [13, 8], 4, [14, 9]],
  ['sunken', 'the tower', [10, 4], 0], ['sunken', 'the roof', [5, 6], 0], ['sunken', 'the slab by the water', [7, 12], 0], ['sunken', 'the rowing boat', [17, 4], 0],
  ['faces', 'the tall one', [7, 2], 1, [7, 3]], ['faces', 'the one asleep', [5, 2], 2, [5, 3]], ['faces', 'the one with its mouth open', [9, 2], 3, [9, 3]],
  ['faces', 'the leaning one', [11, 4], 4], ['faces', 'the one in the west', [3, 4], 5], ['faces', 'a low one', [8, 5], 6], ['faces', 'the other low one', [5, 5], 7],
  ['landing', 'the hut', [8, 4], 1, [8, 5]], ['landing', 'the crane', [4, 5], 2], ['landing', 'the board', [12, 4], 3, [12, 5]], ['landing', 'the barrel', [10, 6], 7],
  ['landing', 'a net', [14, 3], 4, [14, 4]], ['landing', 'the other net', [13, 12], 5, [13, 13]], ['landing', 'the boat', [9, 11], 6, [9, 12]],
]

test('hut, stacks, crown and heads each open as a whole', () => {
  for (const [id, what, [dx, dy], n, foot] of WHOLE) {
    const { map, x, y } = ground(id), its = []
    assert.equal(map[y + dy][x + dx].thing, n, `${id}, ${what}`)
    if (!foot) continue
    // somebody right up against it from behind (his middle 3 above that tile): all of it is opened
    const open = seeTargets(map, [{ px: (x + foot[0] + 0.5) * S, py: (y + foot[1]) * S - 6 }], S)
    map.forEach((row, r) => row.forEach((c, k) => { if (c.over && c.thing === n) its.push(seeKey(k, r)) }))
    assert.ok(its.length > 0 && its.every(k => open.get(k) === BEHIND.opacity), `${id}, ${what}: ${its.filter(k => open.has(k)).length} of ${its.length}`)
  }
  for (const id of MARSH) {
    const up = place(id).cells.filter(c => c.stands), numbers = new Set(WHOLE.filter(o => o[0] === id).map(o => o[3]))
    assert.deepEqual([...new Set(up.map(c => c.thing))].sort(), [...numbers].sort(), `${id}: each square is one of theirs`)
    // each lies together: no square of one far off among another's
    for (const n of numbers) if (n) {
      const left = new Set(up.filter(c => c.thing === n).map(c => c.dy * 100 + c.dx)), queue = [[...left][0]]
      for (const k of queue) if (left.delete(k)) for (const j of [-101, -100, -99, -1, 1, 99, 100, 101]) queue.push(k + j)
      assert.deepEqual([...left], [], `${id}, thing ${n}: in two pieces`)
    }
  }
})

// ---- the strand's seven
// [place, what, its things by their numbers]: these stop him
const HOLD = [
  ['boats', 'the ship, the small boat and the one turned over', 1, 2, 3], ['boats', 'the nets and the fish', 4, 5],
  ['whale', 'the jaws and the skull', 1, 17, 2], ['whale', 'its ribs', ...Array.from({ length: 14 }, (_, i) => i + 3)], ['whale', 'the first of its tail', 18, 19, 20],
  ['wreck', 'her two halves', 1, 2], ['wreck', 'her ribs', 3, 4, 5], ['wreck', 'the chest and the barrels', 6, 7, 8, 9, 10],
  ['tower', 'the tower and the logs', 1, 2], ['tower', 'two boulders and a bush', 3, 4, 5],
  ['pier', 'the huts', 1, 2], ['pier', 'the nets', 3], ['pier', 'the posts, one with the lamp', 4, 5, 6],
  ['gate', 'the crystals', 1, 2, 3, 4, 5], ['rings', 'the boulder and the post', 1, 2],
]
const LIE = [['whale', 'the end of its tail', 21, 22, 23]]

test('on the strand boats, nets, bones, barrels, huts and posts stop him; boards, ropes and small stones do not', () => {
  // the tiles its lowest four rows of pixels stand on (above them it may be behind something else)
  const feet = (id, n) => {
    const { w, h, parts: { of } } = place(id), up = standing(id), its = (x, y) => of[(y >> 2) * w * 4 + (x >> 2)] === n && up(x, y), out = new Set()
    let low = h * PX - 1
    while (low >= 0 && !Array.from({ length: w * PX }, (_, x) => its(x, low)).some(Boolean)) low--
    assert.ok(low >= 0, `${id} has no thing ${n}`)
    for (let y = low - 3; y <= low; y++) for (let x = 0; x < w * PX; x++) if (its(x, y)) out.add((y >> 4) * 100 + (x >> 4))
    return [...out].map(k => cellMap(place(id))(k % 100, Math.floor(k / 100)))
  }
  for (const [id, what, ...list] of HOLD) for (const n of list) assert.ok(feet(id, n).some(stops), `${id}, ${what}: ${n} is walked through`)
  for (const [id, what, ...list] of LIE) for (const n of list) assert.ok(!feet(id, n).some(stops), `${id}, ${what}: ${n}`)
  for (const id of STRAND) {
    // nothing else stands there, and nothing else stops him
    const all = [...HOLD, ...LIE].filter(o => o[0] === id).flatMap(o => o.slice(2)).sort((a, b) => a - b)
    assert.deepEqual([...new Set(place(id).parts.of)].filter(n => n !== 255).sort((a, b) => a - b), all, id)
    assert.ok(place(id).cells.filter(stops).every(c => c.stands), `${id}: stopped by what lies`)
    assert.ok(place(id).cells.every(c => !['part', 'water'].includes(c.kind)), `${id}: whole tiles, and the land's own water`)
  }
  // the pier's own tiles are walked on; the posts stand in the water beside it, and no more than one of them before it
  const deck = every([9, 7, 24, 9]).map(t => cellMap(place('pier'))(...t))
  assert.ok(deck.every(c => c.kind === 'open' && c.lies))
  assert.deepEqual([...new Set(deck.filter(c => c.stands).map(c => c.dx))].length, 1)
  // the rings of small stones lie, on more than half of its tiles
  assert.ok(place('rings').cells.filter(c => c.lies && !stops(c)).length > 16 * 12 / 2)
})

// ---- the mountain's seven
// [place, what, dx, dy, how many tiles, 'down' for one that runs north to south]
const OPENINGS = [
  ['keep', 'the gate', 12, 6, 2],
  ['hall', 'the gap in the west wall', 6, 12, 3, 'down'],
  ['hall', 'the gap in the east wall', 15, 12, 3, 'down'],
  ['hall', 'the open front', 7, 17, 6],
  ['mine', 'the hut\'s door', 22, 11, 2],
  ['smelter', 'the workshop\'s door', 19, 8, 4, 'down'],
  ['stones', 'the west pair, bridged', 6, 7, 2],
  ['stones', 'the east pair, bridged', 13, 6, 2],
  ['church', 'the way in from the north', 10, 5, 2],
  ['church', 'the way in from the south', 10, 17, 2],
  ['church', 'the way in from the west', 3, 11, 2, 'down'],
  ['church', 'the way in from the east', 18, 12, 2, 'down'],
]
const tilesOf = ([, , dx, dy, n, down]) => Array.from({ length: n + 2 }, (_, i) => (down ? [dx, dy + i - 1] : [dx + i - 1, dy]))

test('gates, doors and bridged stones are two tiles wide', () => {
  for (const o of OPENINGS) {
    const at = cellMap(place(o[0])), tiles = tilesOf(o), name = `${o[0]}, ${o[1]}`
    assert.ok(o[4] >= 2, name)
    assert.ok(stops(at(...tiles[0])) && stops(at(...tiles.at(-1))), `${name}: a wall, a stone or a boulder at either end`)
    for (const t of tiles.slice(1, -1)) assert.equal(at(...t)?.kind, 'open', `${name}: ${t}`)
  }
})

test('two abreast one walks from every way in to the middle', () => {
  // the middle of each, and the church by each way with the other three shut
  const middle = { keep: [11, 13], hall: [10, 11], mine: [11, 15], smelter: [11, 11], stones: [11, 12], church: [11, 13] }
  for (const o of OPENINGS) {
    const [id, what, dx, dy, , down] = o, m = place(id), at = cellMap(m)
    const others = OPENINGS.filter(q => id === 'church' && q !== o && q[0] === id).flatMap(q => tilesOf(q).map(([x, y]) => y * 100 + x))
    const free = (x, y) => at(x, y)?.kind === 'open' && !others.includes(y * 100 + x)
    const body = (x, y) => free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)
    // (it stands in the opening itself, in its first two tiles, on either side of the row or column)
    const starts = (down ? [[dx - 1, dy], [dx, dy]] : [[dx, dy - 1], [dx, dy]]).filter(([x, y]) => body(x, y))
    assert.ok(starts.length, `${id}, ${what}: room for two in it`)
    const seen = new Set(starts.map(([x, y]) => y * 100 + x)), queue = [...starts]
    for (const [x, y] of queue) for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (!seen.has(b * 100 + a) && body(a, b)) { seen.add(b * 100 + a); queue.push([a, b]) }
    const [mx, my] = middle[id]
    assert.ok([0, 1].some(u => [0, 1].some(v => seen.has((my - v) * 100 + mx - u))), `${id}, ${what}: to the middle`)
  }
})

test('the church is entered by its four ways alone', () => {
  const at = cellMap(place('church')), ways = OPENINGS.filter(o => o[0] === 'church').flatMap(o => tilesOf(o).map(([x, y]) => y * 100 + x))
  const seen = new Set([1311]), queue = [[11, 13]]
  for (const [x, y] of queue) for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (!seen.has(b * 100 + a) && !stops(at(a, b)) && !ways.includes(b * 100 + a)) {
    assert.ok(a > 0 && b > 0 && a < 21 && b < 22, `out of the ring at ${a},${b}`)
    seen.add(b * 100 + a); queue.push([a, b])
  }
})

test('under the bridged stones and the keep\'s gate there is something overhead, and it touches nobody in front', () => {
  for (const o of OPENINGS.filter(q => q[0] === 'stones' || q[1] === 'the gate')) {
    const [id, what, dx, dy, n] = o, at = cellMap(place(id)), up = standing(id)
    for (let i = 0; i < n; i++) assert.ok([1, 2, 3].some(v => at(dx + i, dy - v)?.stands), `${id}, ${what}: ${dx + i}`)
    // (but for the edge of what it stands between, three pixels at either end)
    for (let x = dx * PX + 3; x < (dx + n) * PX - 3; x++) for (let y = dy * PX; y < (dy + 1) * PX; y++) assert.ok(!up(x, y), `${id}, ${what}: painted at ${x},${y}`)
  }
})

// ---- the bowl
const middleOf = (at, dx, dy) => [(at.x + DOOR.dx + dx + 0.5) * S, (at.y + DOOR.dy + dy + 0.5) * S]
const walkBowl = (map, at, box = undefined, from = [0, 0]) => { const to = smallWalk(map, ...middleOf(at, ...from), { box }); return (dx, dy) => to(...middleOf(at, dx, dy)) }

test('the bowl is entered by its steps alone', () => {
  const at = ground('lock'), out = [[0, 12], [-17, 0], [17, 0], [0, -19], [12, 12], [-12, -13]]
  const open = walkBowl(at.map, at)
  for (const p of out) assert.ok(open(...p), `out to ${p}`)
  const m = cellMap(place('lock'))
  for (let dy = 5; dy <= 9; dy++) for (let dx = -1; dx <= 1; dx++) assert.equal(m(DOOR.dx + dx, DOOR.dy + dy)?.kind, 'open', `the steps at ${dx},${dy}`)
  // the steps shut
  const map = structuredClone(at.map)
  for (let dx = -2; dx <= 2; dx++) { const c = map[at.y + DOOR.dy + 8][at.x + DOOR.dx + dx]; c.tile = TILE.WALL; delete c.edge }
  const held = walkBowl(map, at)
  for (const p of out) assert.ok(!held(...p), `over the ring to ${p}`)
  for (const p of [[-9, 0], [9, 0], [0, 5], [-6, -7], [6, -7]]) assert.ok(held(...p), `in the bowl to ${p}`)
})

test('the ring hides at most half of him wherever he stands', () => {
  const at = ground('lock'), m = cellMap(place('lock')), up = standing('lock'), to = smallWalk(at.map, ...middleOf(at, 0, 0))
  let most = 0, where = null
  for (let py = at.y * S; py < (at.y + 44) * S; py += 4) for (let px = at.x * S; px < (at.x + 40) * S; px += 4) {
    if (!to(px, py)) continue
    const X = px / 2 - at.x * PX, Y = py / 2 - at.y * PX
    let n = 0
    for (let y = Y - 8; y < Y + 8; y++) for (let x = X - 8; x < X + 8; x++) if (up(x, y) && m(x >> 4, y >> 4).thing === 0) n++
    if (n > most) { most = n; where = [X - DOOR.dx * PX - 8, Y - DOOR.dy * PX - 8] }
  }
  assert.ok(most > 40, `one does go behind it: ${most}`)
  assert.ok(most <= 128, `${most} of 256 at ${where}`)
})

test('one can walk round the ring outside', () => {
  const at = ground('lock'), x = at.x + DOOR.dx, y = at.y + DOOR.dy, far = { y0: y - 20, y1: y + 14 }
  for (const [side, box] of [['west', { x0: x - 19, x1: x + 2, ...far }], ['east', { x0: x - 1, x1: x + 19, ...far }]]) {
    // (the bowl itself shut, or he would come through it)
    const map = structuredClone(at.map)
    for (let dx = -2; dx <= 2; dx++) { const c = map[y + 7][x + dx]; c.tile = TILE.WALL; delete c.edge }
    assert.ok(isWalkable(map[y + 11][x].tile, map[y + 11][x]), 'the foot of the steps')
    assert.ok(walkBowl(map, at, box, [0, 11])(0, -19), `by the ${side}`)
  }
})
