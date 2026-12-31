// The strand's ground painted from its small sheet of tiles (render/beds.js): borders laid by the corner, on the grid.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readPng } from '../tools/png-read.mjs'
import { RANKS, BEDS, rankOf, plainFor } from '../renderer/data/strand-beds.js'
import { rnd, noise, askew } from '../renderer/pocket/strand-noise.js'
import { readGrounds, makePainter, wholeAt, LAYERS, COLUMNS, T } from '../renderer/render/beds.js'
import { paperOf } from './helpers/paper.js'

const sheet = readPng(new URL('../renderer/assets/kaleva/strand-grounds.png', import.meta.url).pathname)
let paint, dots
before(() => { const grounds = readGrounds(sheet, paperOf()); ({ dots } = grounds); paint = makePainter(grounds) })

// a field for the painter: `at(x, y)` a rank's name, `~name` for the game's own ground of that rank, null for none of them
const fieldOf = (at, { dx = 0, dy = 0 } = {}) => {
  const name = (x, y) => at(x + dx, y + dy), own = n => n === null || n[0] === '~' || !BEDS.includes(n)
  return { rank: (x, y) => { const n = name(x, y); return n === null ? -1 : RANKS.indexOf(n.replace('~', '')) }, bed: (x, y) => { const n = name(x, y); return own(n) ? null : n }, dx, dy }
}
const painted = (field, x, y, w, h) => { const out = new Uint32Array(w * h * 256).fill(7); return paint(field, x, y, w, h, out) ? out : null }
const sheetDot = (name, column, u, v) => dots[(LAYERS.indexOf(name) * T + v) * COLUMNS * T + column * T + u] >>> 0
const colours = name => { const out = new Set(); for (const c of [15, 0, 16, 17, 18, 19]) for (let v = 0; v < T; v++) for (let u = 0; u < T; u++) out.add(sheetDot(name, c, u, v)); return out }

test('the noise is the one the land was bent by', () => {
  assert.equal(rnd(3, -7, 11), 0.9857207199092954)
  assert.equal(noise(12.25, -3.5, 6), 0.3611431327663013)
  assert.equal(askew(9, 31, 240, 330, 1 / 19), 0.362613087498702)
})

test('a cell\'s rank is its bed\'s, else that of the ground its tile is of', () => {
  assert.deepEqual(BEDS, ['sea', 'shoal', 'wet', 'dry', 'salt', 'heath', 'rock'])
  const of = (skin, bed) => RANKS[rankOf({ skin, bed })] ?? null
  assert.equal(of('ow_sand_0', 'shoal'), 'shoal')
  assert.deepEqual(['ow_water_1', 'ow_dirt_2', 'ow_grass_1', 'ow_sand_0', 'ow_mtn_ground_3'].map(s => of(s)), ['sea', 'earth', 'grass', 'dry', 'rock'])
  assert.deepEqual([of('ow_floor_wood'), of(null), rankOf(undefined)], [null, null, -1])
  for (const bed of BEDS) for (let i = 0; i < 40; i++) assert.match(plainFor(bed, i * 7, i * 3), { sea: /^ow_water_[01]$/, shoal: /^ow_sand_flat$/, wet: /^ow_sand_flat$/, dry: /^ow_sand_0$/, salt: /^ow_hardpan_0$/, heath: /^ow_grass_[0-2]$/, rock: /^ow_mtn_ground_[0-6]$/ }[bed])
})

test('the sheet has a row for each ground, of twenty tiles; the whole ones have no hole, and few colours', () => {
  assert.deepEqual([sheet.width, sheet.height], [COLUMNS * T, LAYERS.length * T])
  for (const name of LAYERS) {
    for (const c of [15, 0, 16, 17, 18, 19]) for (let v = 0; v < T; v++) for (let u = 0; u < T; u++) if (!sheetDot(name, c, u, v)) assert.fail(`${name}, column ${c}: a hole at ${u},${v}`)
    assert.ok(colours(name).size <= 6, `${name}: ${colours(name).size} colours`)
  }
})

test('a ground beside another ends on the line between the tiles, give or take three dots', () => {
  for (const [low, high] of [['shoal', 'wet'], ['wet', 'dry'], ['dry', 'heath'], ['dry', 'salt'], ['dry', 'rock'], ['sea', 'shoal']]) for (const upright of [true, false]) {
    const field = fieldOf((x, y) => ((upright ? x : y) < 8 ? low : high)), out = painted(field, 0, 0, 16, 16), mine = colours(high)
    const dot = (along, across) => (upright ? out[along * 256 + across] : out[across * 256 + along])
    for (let i = 0; i < 256; i++) {
      for (let a = 0; a < 128 - 4; a++) if (a < 100 && mine.has(dot(i, a)) && !colours(low).has(dot(i, a))) assert.fail(`${high} ${128 - a} dots into ${low}, ${upright ? 'west' : 'north'}`)
      for (let a = 128 + 4; a < 256; a++) if (!mine.has(dot(i, a))) assert.fail(`${low} ${a - 128} dots into ${high}`)
    }
  }
})

test('every border tile is drawn on the grid: the same corner is the same dots wherever it lies', () => {
  const at = (x, y) => (x >= 4 && y >= 4 ? 'dry' : 'wet'), one = painted(fieldOf(at), 0, 0, 8, 8), two = painted(fieldOf((x, y) => at(x - 160, y - 96)), 160, 96, 8, 8)
  // (whole tiles differ here and there; those by the border do not)
  for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4], [5, 3], [3, 6]]) for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) {
    const i = (y * 16 + v) * 128 + x * 16 + u
    if (one[i] !== two[i]) assert.fail(`${x},${y} dot ${u},${v}`)
  }
})

test('between the shallows and the deep lies a tile of middling water, beside the city\'s own sea none', () => {
  const mid = colours('mid'), deep = colours('sea'), only = [...mid].filter(c => !deep.has(c))
  const has = (out, x, w) => { for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) if (only.includes(out[v * w * 16 + x * 16 + u])) return true; return false }
  const out = painted(fieldOf(x => (x < 8 ? 'sea' : 'shoal')), 0, 0, 16, 1)
  assert.ok(has(out, 7, 16) && !has(out, 4, 16) && !has(out, 12, 16))
  assert.equal(painted(fieldOf(x => (x < 8 ? '~sea' : '~dry')), 0, 0, 16, 1), null, 'nothing of the strand\'s, nothing painted')
})

test('a plain tile beside a bed keeps its own dots but for the rim, and two tiles off nothing is painted', () => {
  for (const bed of BEDS) for (const own of ['~sea', '~dry', '~earth', '~grass', '~rock']) {
    const field = fieldOf(x => (x < 8 ? own : bed)), out = painted(field, 0, 0, 16, 16)
    for (let y = 0; y < 256; y++) for (let x = 0; x < 112; x++) if (out[y * 256 + x]) assert.fail(`${own} beside ${bed}: ${x},${y}`)
    assert.equal(paint(field, 0, 0, 6, 16, new Uint32Array(6 * 16 * 256)), false)
  }
})

test('no hole anywhere, whatever lies beside whatever', () => {
  const names = [...BEDS, '~sea', '~dry', '~earth', '~grass', '~rock', null], at = (x, y) => names[Math.floor(rnd(x, y, 21) * names.length)], known = new Set([0])
  for (let v = 0; v < sheet.height; v++) for (let u = 0; u < sheet.width; u++) known.add(dots[v * sheet.width + u] >>> 0)
  const n = 60, out = painted(fieldOf(at), 100, 100, n, n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const here = at(100 + x, 100 + y)
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const c = out[(y * 16 + j) * n * 16 + x * 16 + i]
      if (here === null && c) assert.fail(`painted where no ground of theirs is: ${x},${y}`)
      if (BEDS.includes(here) && !c) assert.fail(`a hole in ${here} at ${x},${y}`)
      if (!known.has(c)) assert.fail(`a colour that is not on the sheet at ${x},${y}`)
    }
  }
})

test('the same dots on both maps, and however the box is cut', () => {
  const kinds = ['sea', 'shoal', 'wet', 'dry', '~grass', 'salt', 'heath', 'rock', '~earth', null], at = (x, y) => kinds[Math.floor(rnd(x >> 1, y >> 1, 5) * kinds.length)]
  const here = painted(fieldOf(at), 176, 192, 16, 16), there = painted(fieldOf(at, { dx: 48, dy: -176 }), 176 - 48, 192 + 176, 16, 16)
  assert.ok(here.every((v, i) => v === there[i]))
  for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
    const part = painted(fieldOf(at), 176 + x, 192 + y, 8, 8)
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) if (part[j * 128 + i] !== here[(y * 16 + j) * 256 + x * 16 + i]) assert.fail(`${x + i / 16},${y + j / 16}`)
  }
})

test('most tiles of a ground are its plain one, the others lie here and there', () => {
  for (const name of LAYERS) {
    const l = LAYERS.indexOf(name), n = {}
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) { const c = wholeAt(l, x, y); n[c] = (n[c] ?? 0) + 1 }
    assert.ok(n[15] / 14400 > (name === 'shoal' ? 0.3 : 0.5), `${name}: ${n[15]}`)
  }
})

test('no true pixels back, or a sheet of another size: no painter, and the plain tiles are drawn', t => {
  t.mock.method(console, 'warn', () => {})
  assert.equal(readGrounds(sheet, paperOf({ off: 1 })), null)
  assert.equal(readGrounds(sheet, () => { throw new Error('no canvas') }), null)
  assert.equal(readGrounds({ ...sheet, width: 16 }, paperOf()), null)
  assert.ok(readGrounds(sheet, paperOf()))
})
