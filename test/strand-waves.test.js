// The waves of the strand: where they come ashore (pocket/strand-waves.js) and when (render/waves.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wavesOf, facesOf, windy } from '../renderer/pocket/strand-waves.js'
import { sortWaves, pictureAt, lateAt, drawWaves, EVERY, PICTURES, CRASH } from '../renderer/render/waves.js'
import { readPng } from '../tools/png-read.mjs'

const cell = bed => ({ bed, skin: bed === 'sea' ? 'ow_water_0' : 'ow_sand_flat', visible: true })
const none = () => false
// the waves of a land as its tiles' faces: a corner's faces are half a tile long each
const faces = (list, is) => { let n = 0; for (let i = 0; i < list.length; i += 3) if (list[i] < CRASH) n += facesOf(list[i]).filter(is).length / 2; return n }
const allFaces = map => { let n = 0; for (let y = 1; y < map.length; y++) for (let x = 1; x < map[0].length; x++) { n += (map[y][x].bed === 'wet') !== (map[y][x - 1].bed === 'wet') ? 1 : 0; n += (map[y][x].bed === 'wet') !== (map[y - 1][x].bed === 'wet') ? 1 : 0 } return n }

test('round a round lagoon one half of the shore takes waves: what looks south and west', () => {
  const N = 41, map = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => cell(Math.hypot(x - 20, y - 20) < 14 ? 'shoal' : 'wet')))
  const list = wavesOf(map, none), whole = allFaces(map)
  assert.equal(faces(list, f => f === 's' || f === 'w'), whole / 2)
  // (it is the lagoon's north and east shores that look into that wind)
  for (let i = 0; i < list.length; i += 3) if (facesOf(list[i]).every(f => f === 's' || f === 'w')) assert.ok(list[i + 1] / 2 - 20 - (list[i + 2] / 2 - 20) > 0, `${list[i + 1] / 2},${list[i + 2] / 2}`)
})
test('and round an island its south and west', () => {
  const N = 41, map = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => cell(Math.hypot(x - 20, y - 20) < 12 ? 'wet' : 'shoal')))
  assert.equal(faces(wavesOf(map, none), f => f === 's' || f === 'w'), allFaces(map) / 2)
})
test('a shore that looks north or east alone has none', () => {
  assert.deepEqual([windy(1 | 2), windy(2 | 8), windy(4 | 8), windy(1 | 4)], [true, true, false, false])
})

test('at the foot of what stands in the water a crash, its ends their own', () => {
  const rows = ['.....', '.###.', '~~~~~', '~~~~~'], map = rows.map(r => [...r].map(c => cell(c === '~' ? 'shoal' : 'wet')))
  const list = wavesOf(map, (x, y) => rows[y][x] === '#'), out = []
  for (let i = 0; i < list.length; i += 3) if (list[i] >= CRASH) out.push([list[i] - CRASH, list[i + 1] / 2, list[i + 2] / 2])
  assert.deepEqual(out, [[1, 1, 1.5], [0, 2, 1.5], [2, 3, 1.5]])
})
test('a beach\'s wave comes up to the rock beside it, a half of it from either side; none where the beach goes on before the rock', () => {
  const rows = ['.......', '.##.##.', '~~~~.~~', '~~~~~~~'], map = rows.map(r => [...r].map(c => cell(c === '~' ? 'shoal' : 'wet'))), list = wavesOf(map, (x, y) => rows[y][x] === '#', { beside: west => (west ? 'west' : 'east') }), out = []
  for (let i = 0; i < list.length; i += 3) if (typeof list[i] === 'string') out.push(list.slice(i, i + 3))
  // (round the corner between the last tile of sand and the first of rock)
  assert.deepEqual(out, [['west', 1, 3], ['east', 5, 3], ['east', 11, 3]])
  // and the crash goes on into it: it has an end only where the beach lies before it
  const ends = []
  for (let i = 0; i < list.length; i += 3) if (list[i] >= CRASH) ends.push([list[i] - CRASH, list[i + 1] / 2])
  assert.deepEqual(ends, [[0, 1], [0, 2], [1, 5]])
})
test('none on the city\'s own water, which has banks', () => {
  const map = ['..', '~~'].map(r => [...r].map(c => (c === '~' ? { skin: 'ow_water_0' } : { skin: 'ow_grass_0' })))
  assert.equal(wavesOf(map, none).length, 0)
})

test('one after another along the shore, each with its rest; and one picture stands where less motion is asked for', () => {
  const seen = new Set()
  for (let t = 0; t < EVERY; t += 0.05) seen.add(pictureAt(t, 1.3))
  assert.deepEqual([...seen].sort((a, b) => a - b), [-1, ...Array.from({ length: PICTURES }, (_, i) => i)])
  assert.equal(pictureAt(7.7, 1.3), pictureAt(7.7 + EVERY, 1.3))
  assert.notEqual(lateAt(100, 200), lateAt(112, 200))
  assert.ok(Math.abs(lateAt(100, 200) - lateAt(101, 200)) < 0.4, 'the next tile is hardly later')
  assert.equal(new Set([0, 1, 2, 3].map(t => pictureAt(t, 0.4, true))).size, 1)
})

test('only those in view and seen are drawn, on the ground\'s own dots', () => {
  const N = 40, map = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => ({ ...cell(y < 20 ? 'wet' : 'shoal'), visible: x < 12 })))
  const calls = [], ctx = { drawImage: (...a) => calls.push(a), getTransform: () => ({ a: 1 }) }, sheet = {}
  drawWaves(ctx, { sheet, waves: sortWaves(wavesOf(map, none)), t: 0, still: true }, { camX: 160, camY: 480, w: 640, h: 320, map }, 32)
  assert.ok(calls.length >= 6 && calls.length <= 8, `${calls.length}`)
  for (const [img, , , , , x, y, w] of calls) { assert.ok(img === sheet); assert.equal(w, 32); assert.equal(y, 19.5 * 32 - 480); assert.equal(((x % 32) + 32) % 32, 16) }
})
test('a crash is drawn from the other sheet, two tiles high and half a tile higher, as soon as any of it is in view', () => {
  const N = 40, map = Array.from({ length: N }, () => Array.from({ length: N }, () => ({ visible: true }))), sheet = {}, spray = {}, calls = []
  const ctx = { drawImage: (...a) => calls.push(a), getTransform: () => ({ a: 1 }) }, waves = sortWaves([CRASH + 131, 2 * 20, 2 * 20 - 1])
  const draw = (camY, more) => { calls.length = 0; drawWaves(ctx, { sheet, spray, waves, t: 0, still: true, ...more }, { camX: 0, camY, w: 1280, h: 320, map }, 32); return calls }
  assert.deepEqual(draw(480).map(([img, ...rest]) => [img === spray, ...rest]), [[true, 3 * 16, (PICTURES + pictureAt(0, 0, true)) * 32, 16, 32, 640, 19 * 32 - 480, 32, 64]])
  // (it lies on the rows 19 and 20)
  assert.deepEqual([21.1, 20.9, 9.1, 8.9].map(row => draw(row * 32).length), [0, 1, 1, 0])
  // without that sheet it is left out
  assert.equal(draw(480, { spray: null }).length, 0)
})
test('the outside map has those of the tiles it shares, where they lie on it', () => {
  const list = [3, 21, 31, 3, 201, 31], on = sortWaves(list, -5, 7, x => x < 20)
  assert.deepEqual(on.at(0, 1).map(w => w.slice(0, 3)), [[3, 10.5 - 5, 15.5 + 7]])
  assert.equal(on.at(5, 1), null)
})

test('the sheet has a picture wherever a wave may be, and none on the calm sides', () => {
  const sheet = readPng(new URL('../renderer/assets/kaleva/strand-waves.png', import.meta.url).pathname)
  assert.deepEqual([sheet.width, sheet.height], [20 * 16, PICTURES * 16])
  const any = (c, r) => { for (let y = r * 16; y < r * 16 + 16; y++) for (let x = c * 16; x < c * 16 + 16; x++) if (sheet.pixels[(y * sheet.width + x) * 4 + 3]) return true; return false }
  for (let bits = 1; bits < 15; bits++) {
    const some = Array.from({ length: PICTURES }, (_, r) => any(bits, r)).some(Boolean)
    if (!windy(bits)) assert.equal(some, false, `${bits}`)
  }
  for (const c of [3, 10, ...[0, 1, 2, 3].map(n => CRASH + n)]) assert.ok(any(c, 3), `${c}`)
})
