// The strand's ground painted from its seven pictures (render/beds.js), dot by dot.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readPng } from '../tools/png-read.mjs'
import { RANKS, BEDS, COLOURS, rankOf, plainFor } from '../renderer/data/strand-beds.js'
import { rnd, noise, askew } from '../renderer/pocket/strand-noise.js'
import { readGrounds, makePainter, SIDE } from '../renderer/render/beds.js'
import { paperOf } from './helpers/paper.js'

const sheet = readPng(new URL('../renderer/assets/kaleva/strand-grounds.png', import.meta.url).pathname)
const hex = v => '#' + [v & 255, v >> 8 & 255, v >> 16 & 255].map(n => n.toString(16).padStart(2, '0')).join('')
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))
const dot = s => { const [r, g, b] = rgb(s); return (255 << 24 | b << 16 | g << 8 | r) >>> 0 }
let paint
before(() => { paint = makePainter(readGrounds(sheet, paperOf())) })

// a field for the painter: `at(x, y)` a rank's name, `~name` for the game's own ground of that rank, null for none of them
const W = 480, H = 500, still = { w: W, h: H, depth: new Float32Array(W * H).fill(3.5), ink: new Float32Array(W * H), calm: new Float32Array(W * H).fill(0.9) }
const fieldOf = (at, { sea = still, dx = 0, dy = 0 } = {}) => {
  const name = (x, y) => at(x + dx, y + dy), own = n => n === null || n[0] === '~' || !BEDS.includes(n)
  return { rank: (x, y) => { const n = name(x, y); return n === null ? -1 : RANKS.indexOf(n.replace('~', '')) }, bed: (x, y) => { const n = name(x, y); return own(n) ? null : n }, sea, dx, dy }
}
const painted = (field, x, y, w, h) => { const out = new Uint32Array(w * h * 256).fill(7); return paint(field, x, y, w, h, out) ? out : null }

test('the noise is the one the walked shapes were bent by', () => {
  assert.equal(rnd(3, -7, 11), 0.9857207199092954)
  assert.equal(noise(12.25, -3.5, 6), 0.3611431327663013)
  assert.equal(askew(9, 31, 240, 330, 1 / 19), 0.362613087498702)
})

test('its tables are made a few ms at a time, and paint the same; or at once when there is something to paint', async () => {
  const fresh = await import('../renderer/render/beds.js?made-a-little-at-a-time'), other = await import('../renderer/render/beds.js?made-at-once')
  let clock = 0, frames = 1
  while (!fresh.warmTables(2, () => clock++)) { frames++; assert.ok(frames < 2000) }
  assert.ok(frames > 30, `${frames} frames`)
  assert.ok(fresh.warmTables(2, () => clock++))
  const field = fieldOf((x, y) => (x + y < 9 ? 'sea' : x > 6 ? 'rock' : 'wet')), want = painted(field, 0, 0, 12, 9)
  for (const m of [fresh, other]) { const out = new Uint32Array(want.length).fill(7); assert.ok(m.makePainter(m.readGrounds(sheet, paperOf()))(field, 0, 0, 12, 9, out)); assert.ok(out.every((v, i) => v === want[i])) }
})

test('a cell\'s rank is its bed\'s, else that of the ground its tile is of', () => {
  assert.deepEqual(BEDS, ['sea', 'sheet', 'wet', 'dry', 'salt', 'heath', 'rock'])
  const of = (skin, bed) => RANKS[rankOf({ skin, bed })] ?? null
  assert.equal(of('ow_sand_0', 'sheet'), 'sheet')
  assert.deepEqual(['ow_water_1', 'ow_dirt_2', 'ow_grass_1', 'ow_sand_0', 'ow_mtn_ground_3'].map(s => of(s)), ['sea', 'earth', 'grass', 'dry', 'rock'])
  assert.deepEqual([of('ow_floor_wood'), of(null), rankOf(undefined)], [null, null, -1])
  for (const bed of BEDS) for (let i = 0; i < 40; i++) assert.match(plainFor(bed, i * 7, i * 3), { sea: /^ow_water_[01]$/, sheet: /^ow_sand_flat$/, wet: /^ow_sand_flat$/, dry: /^ow_sand_0$/, salt: /^ow_hardpan_[01]$/, heath: /^ow_grass_[0-2]$/, rock: /^ow_mtn_ground_[0-6]$/ }[bed])
  assert.equal(plainFor('sea', 4, 7), 'ow_water_1')
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => plainFor('rock', i, 3 * i))).size, 7)
})

// the pictures side by side, four to a row
const dotOf = (n, x, y) => { const i = (((n >> 2) * SIDE + y) * sheet.width + (n & 3) * SIDE + x) * 4; return sheet.pixels[i] << 16 | sheet.pixels[i + 1] << 8 | sheet.pixels[i + 2] }
test('each picture repeats every 32 tiles without a seam', () => {
  assert.equal(SIDE, 512)
  BEDS.forEach((bed, n) => {
    const across = Array(SIDE).fill(0), down = Array(SIDE).fill(0), last = SIDE - 1
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      if (dotOf(n, x, y) !== dotOf(n, x === last ? 0 : x + 1, y)) across[x]++
      if (dotOf(n, x, y) !== dotOf(n, x, y === last ? 0 : y + 1)) down[y]++
    }
    assert.ok(across[last] <= Math.max(...across.slice(0, last)), `${bed}, west to east: ${across[last]}`)
    assert.ok(down[last] <= Math.max(...down.slice(0, last)), `${bed}, north to south: ${down[last]}`)
  })
})

test('a border runs through the middle between two tiles, ragged', () => {
  // rock beside salt, neither of which has the other's colours: every line between two tiles there is in
  // the 32 by 32 after which the pictures repeat, once from west to east and once from north to south
  const salt = new Set(COLOURS.salt.map(dot))
  for (const upright of [false, true]) {
    let level = 0, was = null, longest = 0, long = 0, all = 0
    for (let r = 0; r < 32; r++) {
      const out = painted(fieldOf((x, y) => ((upright ? x : y) < r ? 'salt' : 'rock')), upright ? r - 1 : 0, upright ? 0 : r - 1, upright ? 2 : 32, upright ? 32 : 2)
      for (let i = 0; i < 512; i++, all++) {
        let edge = 0
        for (let o = 0; o < 32; o++) if (salt.has(out[upright ? i * 32 + o : o * 512 + i])) edge = o + 1
        assert.ok(Math.abs(edge - 16) <= 8, `${edge - 16} dots off the middle`)
        level = edge === was ? level + 1 : 1
        was = edge
        longest = Math.max(longest, level)
        if (level === 14) long += 14; else if (level > 14) long++
      }
    }
    // level for two tiles nowhere, and for most of one in a tenth of its length at most
    assert.ok(longest < 32 && long < all / 10, `${longest} dots, ${long} of ${all}`)
  }
})

test('a plain tile beside a bed keeps its own dots but for the rim, and two tiles off nothing is painted', () => {
  for (const bed of BEDS) for (const own of ['~sea', '~dry', '~earth', '~grass', '~rock']) {
    const field = fieldOf((x, y) => (x < 8 ? own : bed)), out = painted(field, 0, 0, 16, 16)
    let clear = 0
    for (let y = 0; y < 256; y++) for (let x = 112; x < 128; x++) if (!out[y * 256 + x]) clear++
    assert.ok(clear >= 0.6 * 256 * 16, `${own} beside ${bed}: ${Math.round(clear / 40.96)} in 100`)
    for (let y = 0; y < 256; y++) for (let x = 0; x < 112; x++) if (out[y * 256 + x]) assert.fail(`${own} beside ${bed}: ${x},${y}`)
    assert.equal(paint(field, 0, 0, 6, 16, new Uint32Array(6 * 16 * 256)), false)
  }
})

test('the same dots on both maps, and however the box is cut', () => {
  const kinds = ['sea', 'sheet', 'wet', 'dry', '~grass', 'salt', 'heath', 'rock', '~earth', null], at = (x, y) => kinds[Math.floor(rnd(x >> 1, y >> 1, 5) * kinds.length)]
  const sea = { ...still, depth: Float32Array.from({ length: W * H }, (_, i) => 6 * rnd(i, 0, 3)), ink: Float32Array.from({ length: W * H }, (_, i) => rnd(i, 0, 4)), calm: Float32Array.from({ length: W * H }, (_, i) => rnd(i, 0, 6)) }
  const here = painted(fieldOf(at, { sea }), 176, 192, 16, 16), there = painted(fieldOf(at, { sea, dx: 48, dy: -176 }), 176 - 48, 192 + 176, 16, 16)
  assert.ok(here.every((v, i) => v === there[i]))
  for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
    const part = painted(fieldOf(at, { sea }), 176 + x, 192 + y, 8, 8)
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) if (part[j * 128 + i] !== here[(y * 16 + j) * 256 + x * 16 + i]) assert.fail(`${x + i / 16},${y + j / 16}`)
  }
})

test('every ground beside every other, on all sides and corners', () => {
  const blend = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')
  const table = new Set([...Object.values(COLOURS).flat(), ...COLOURS.sea.flatMap(c => [0.3, 0.35, 0.42].map(t => blend(c, COLOURS.foam[0], t)))])
  const names = [...BEDS, '~sea', '~dry', '~earth', '~grass', '~rock', null], at = (x, y) => names[Math.floor(rnd(x, y, 21) * names.length)], met = new Set()
  const n = 80, out = painted(fieldOf(at), 100, 100, n, n), odd = new Map(), known = new Set([...table].map(dot))
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const here = at(100 + x, 100 + y)
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) met.add(`${here} ${at(100 + x + dx, 100 + y + dy)} ${dx},${dy}`)
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const v = out[(y * 16 + j) * n * 16 + x * 16 + i]
      if (here === null) { if (v) assert.fail(`painted where no ground of theirs is: ${x},${y}`) } else if (!v) { if (BEDS.includes(here)) assert.fail(`a hole in ${here} at ${x},${y}`) } else if (!known.has(v)) odd.set(hex(v), here)
    }
  }
  assert.deepEqual([...odd], [])
  // (each beside each other, a bed or the game's own, the four ways round)
  assert.ok(met.size > 0.95 * 4 * names.length ** 2, `${met.size}`)
})

test('the city\'s water is the strand\'s fifth shade, and still beside it', () => {
  const sea = { ...still, depth: new Float32Array(W * H).fill(4), calm: new Float32Array(W * H).fill(1) }, out = painted(fieldOf((x, y) => (y < 8 ? '~sea' : 'sea'), { sea }), 320, 144, 16, 16)
  assert.deepEqual([...new Set(out)].filter(Boolean).map(hex), ['#42a2c0'])
  // and where it is not still there are strokes on it
  const open = painted(fieldOf(() => 'sea', { sea: { ...still, calm: new Float32Array(W * H) } }), 320, 144, 32, 32)
  assert.ok(new Set(open).size > 3)
})

test('high ground ends in one thin line to the north, the east and the west', () => {
  const rock = new Set([...COLOURS.rock, ...COLOURS.lichen].map(dot)), line = dot(COLOURS.line[0]), foam = COLOURS.foam.map(dot), sides = { north: (x, y) => y >= 8, west: (x, y) => x >= 8, east: (x, y) => x < 8 }
  for (const [side, high] of Object.entries(sides)) for (const low of ['sea', 'wet', 'salt', 'heath']) {
    const out = painted(fieldOf((x, y) => (high(x, y) ? 'rock' : low)), 0, 0, 16, 16), at = (x, y) => out[y * 256 + x]
    let lines = 0, thick = 0, bare = 0
    for (let y = 20; y < 236; y++) for (let x = 20; x < 236; x++) {
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => rock.has(at(x + dx, y + dy))).length
      if (at(x, y) === line) { lines++; if (!beside) thick++ } else if (beside && !rock.has(at(x, y))) bare++
      // (nothing white at its foot: that is its back)
      if (low === 'sea' && foam.includes(at(x, y))) assert.fail(`${side}: foam at ${x},${y}`)
    }
    assert.ok(lines > 200 && thick <= lines * 0.02 && bare <= lines * 0.02, `${side} of rock on ${low}: ${lines} dots of line, ${thick} beside it, ${bare} without`)
  }
})

test('a repainted picture is used as it is', () => {
  // one dot in seven of every picture in a colour the table does not have
  const again = { width: sheet.width, height: sheet.height, pixels: Uint8Array.from(sheet.pixels) }
  for (let i = 0; i < sheet.width * sheet.height; i += 7) again.pixels.set([1, 2, 3 + (i & 63), 255], i * 4)
  const other = makePainter(readGrounds(again, paperOf()))
  for (const bed of BEDS) {
    const field = fieldOf(() => bed), a = new Uint32Array(256 * 256), b = new Uint32Array(256 * 256)
    paint(field, 32, 64, 16, 16, a); other(field, 32, 64, 16, 16, b)
    let mine = 0
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { mine++; if ((b[i] & 0xffff) !== 0x0201) assert.fail(`${bed}: ${hex(b[i])}`) }
    assert.ok(mine > a.length / 8, `${bed}: ${mine}`)
  }
})

test('large patches of a second tone lie over sand, water a hand deep and heath, and the sea goes by its depth', () => {
  const count = (out, colour) => { const v = dot(colour); let n = 0; for (const w of out) if (w === v) n++; return n / out.length }
  const share = (bed, colour, x, y) => count(painted(fieldOf(() => bed), x, y, 32, 32), colour)
  for (const [bed, first, second] of [['sheet', 0, 1], ['wet', 1, 0], ['heath', 1, 0]]) {
    const of = [0, 1, 2, 3, 4, 5, 6, 7].map(i => share(bed, COLOURS[bed][second], 40 * i, 24 * i))
    assert.ok(Math.max(...of) > 0.12 && Math.min(...of) < 0.6 * Math.max(...of), `${bed}: ${of.map(v => v.toFixed(2))}`)
    assert.ok(share(bed, COLOURS[bed][first], 64, 64) > 0.3)
  }
  COLOURS.sea.forEach((colour, k) => {
    const out = painted(fieldOf(() => 'sea', { sea: { ...still, depth: new Float32Array(W * H).fill(k + 0.5) } }), 64, 64, 16, 16)
    assert.ok(count(out, colour) > 0.6, `${colour} at depth ${k}`)
  })
})

test('no true pixels back: no painter, and the plain tiles are drawn', () => {
  assert.equal(readGrounds(sheet, paperOf({ off: 1 })), null)
  assert.equal(readGrounds(sheet, () => { throw new Error('no canvas') }), null)
  assert.ok(readGrounds(sheet, paperOf()))
})
