// What shows along the edges of the strand's standing rock (renderer/pocket/strand-edge.js): the bushes on its cliffs, the
// line the water draws round a foot, and the foam that follows it. (On the land itself: kaleva-countries.test.js.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUSHES, bushesOn, footOf, half, waterline, makeSpray } from '../renderer/pocket/strand-edge.js'
import { W } from '../renderer/pocket/plan-strand.js'
import { TALL, RUN } from '../renderer/pocket/strand-cliffs.js'
import { RANKS } from '../renderer/data/strand-beds.js'
import { CRASH, PICTURES } from '../renderer/render/waves.js'
import { loadCliffs, loadWaves } from '../tools/pocket/monuments.mjs'

const TURF = 0xff30a050, ROCK = 0xff807080, rank = name => RANKS.indexOf(name), sheet = loadCliffs()
const dot = (under, X, Y) => under.get((Y >> 4) * W + (X >> 4))?.dots[(Y & 15) * 16 + (X & 15)] ?? 0
// tiles x0 to x1 of rock, in dots: turf from the top of a tile down to the edge, rock from there down to its foot
function rock(x0, x1, y, edge, foot) {
  const under = new Map()
  for (let X = x0 * 16; X < (x1 + 1) * 16; X++) for (let Y = edge(X) & ~15; Y < foot(X); Y++) {
    const i = (Y >> 4) * W + (X >> 4)
    if (!under.has(i)) under.set(i, { dots: new Uint32Array(256) })
    under.get(i).dots[(Y & 15) * 16 + (X & 15)] = Y < edge(X) ? TURF : ROCK
  }
  return under
}
// a cliff of so many whole runs, with one ground or another on it
const cliff = (x, runs, y, top) => Array.from({ length: runs }, (_, n) => ({ x: x + n * RUN, y, w: RUN, top: rank(top), piece: 'whole' }))

test('each bush on the sheet is cut close, with nothing beside it', () => {
  const y0 = sheet.height - Math.max(...Object.values(BUSHES).map(b => b[2])), on = (x, y) => sheet.pixels[(y * sheet.width + x) * 4 + 3], own = new Set()
  assert.equal(y0, 4 * 4 * 16, 'they are in the row under the pieces')
  for (const [id, [x, w, h, root]] of Object.entries(BUSHES)) {
    const row = y => Array.from({ length: w }, (_, k) => on(x + k, y0 + y)).some(Boolean), column = k => Array.from({ length: h }, (_, y) => on(x + k, y0 + y)).some(Boolean)
    assert.ok(row(0) && row(h - 1) && column(0) && column(w - 1), id)
    assert.ok(root > h / 2 && root < h, `${id}: it grows above the edge and hangs a little over it`)
    for (let k = 0; k < w; k++) for (let y = 0; y < h; y++) own.add(`${x + k},${y0 + y}`)
  }
  for (let y = y0; y < sheet.height; y++) for (let x = 0; x < sheet.width; x++) { const a = on(x, y); assert.ok(a === 0 || (a === 255 && own.has(`${x},${y}`)), `${x},${y}`) }
})

test('bushes stand on the edge of a cliff wherever it goes, in groups with bare edge between', () => {
  // (an edge that goes up and down by six dots, and in the middle of it a step it is not level over)
  const x = 30, y = 60, runs = 40, step = (x + 60) * 16, edge = X => (y - TALL + 1) * 16 + 6 + Math.round(3 * Math.sin(X / 9)) + (X < step ? 0 : 16)
  for (const [top, kinds] of [['grass', /^scrub/], ['heath', /^(scrub|ling)/], ['rock', /^(tyrni|scrub)/], ['salt', /^tyrni/]]) {
    const under = rock(x, x + runs * RUN - 1, y, edge, () => (y + 1) * 16), all = bushesOn({ plan: { seed: 7 }, cliffs: [cliff(x, runs, y, top)] }, under, sheet)
    let covered = 0
    all.forEach((b, n) => {
      const [, w, h, root] = BUSHES[b.id], rows = Array.from({ length: w }, (_, k) => edge(b.X + k))
      assert.match(b.id, kinds)
      assert.ok(b.Y + root >= Math.min(...rows) && b.Y + root <= Math.max(...rows), `${top} ${b.id} at ${b.X},${b.Y}: ${Math.min(...rows)} to ${Math.max(...rows)}`)
      assert.ok(b.X >= x * 16 && b.X + w <= (x + runs * RUN) * 16 && (b.X + w - 2 <= step || b.X + 2 >= step), `${top} ${b.id} at ${b.X}`)
      if (n) assert.ok(b.X >= all[n - 1].X + BUSHES[all[n - 1].id][1] - 3, 'one beside the other')
      for (const last of all.slice(Math.max(0, n - (top === 'salt' ? 1 : 2)), n)) assert.notEqual(b.id, last.id, 'no shape twice running')
      covered += w
      // its squares hold all of it, each dot where it is on the sheet
      let dots = 0
      for (let v = 0; v < b.h; v++) for (let u = 0; u < b.w; u++) for (const d of b.square(u, v)[0]) if (d) dots++
      const [from] = BUSHES[b.id]; let is = 0
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (sheet.pixels[((sheet.height - 21 + j) * sheet.width + from + i) * 4 + 3]) is++
      assert.equal(dots, is, b.id)
    })
    const share = covered / (runs * RUN * 16)
    assert.ok(share > 0.3 && share < 0.65, `${top}: ${Math.round(100 * share)} in 100 of its edge`)
    assert.ok(new Set(all.map(b => b.id)).size >= 3, `${top}: ${all.map(b => b.id)}`)
  }
})
test('a short cliff has one too', () => {
  for (let x = 30; x < 90; x += 3) for (const top of ['grass', 'heath', 'rock', 'salt']) {
    const under = rock(x, x + 5, 60, () => 58 * 16 + 5, () => 61 * 16)
    assert.ok(bushesOn({ plan: { seed: 7 }, cliffs: [cliff(x, 2, 60, top)] }, under, sheet).length > 0, `${top} at ${x}`)
  }
})

test('how far a foot goes, by columns: beyond its tile, short of it, eight dots at most, and none', () => {
  const foot = X => 61 * 16 + [3, -4, 12, -99][(X >> 2) & 3], under = rock(30, 30, 60, () => 58 * 16, foot)
  assert.deepEqual([...footOf(under, 30, 60)], [3, 3, 3, 3, -4, -4, -4, -4, 8, 8, 8, 8, -99, -99, -99, -99])
})

test('the water draws a line of one dot round a foot, and only where there is water', () => {
  const x = 30, y = 60, foot = X => (y + 1) * 16 + (X % 16 < 8 ? 2 : -3), under = rock(x, x + 1, y, () => (y - 2) * 16, foot), bed = new Uint8Array(W * 100).fill(rank('shoal')), lines = new Map()
  bed[(y + 1) * W + x] = bed[y * W + x] = rank('dry')   // the first of its two tiles stands on the beach
  waterline(under, [y * W + x, y * W + x + 1], bed, (u, v, dots) => lines.set(v * W + u, { dots }))
  for (let Y = (y - 1) * 16; Y < (y + 3) * 16; Y++) for (let X = (x - 1) * 16; X < (x + 3) * 16; X++) {
    const wet = bed[(Y >> 4) * W + (X >> 4)] === rank('shoal'), by = [[0, -1], [-1, 0], [1, 0]].some(([a, b]) => dot(under, X + a, Y + b)), near = Y >= y * 16 && X >= x * 16 - 1 && X <= (x + 2) * 16
    assert.equal(dot(lines, X, Y) !== 0, wet && near && by && !dot(under, X, Y), `${X},${Y}`)
  }
})

test('foam lies on a foot as that goes: a column for each different one, in all of a wave\'s pictures', () => {
  const waves = loadWaves(), spray = makeSpray(waves), flat = new Int8Array(16), foot = Int8Array.from({ length: 16 }, (_, u) => (u < 5 ? 6 : u < 12 ? -8 : -99))
  assert.deepEqual([spray.add(flat, CRASH), spray.add(foot, CRASH), spray.add(flat.slice(), CRASH), spray.add(foot, CRASH + 1), spray.add(half(true), 3), spray.add(half(false), 3)], [0, 1, 0, 2, 3, 4].map(n => CRASH + n))
  const { width, height, pixels } = spray.picture(), at = (img, X, Y) => (Y < 0 || Y >= img.height ? '' : img.pixels.subarray((Y * img.width + X) * 4, (Y * img.width + X) * 4 + 4).join())
  assert.deepEqual([width, height], [128 * 16, PICTURES * 32])
  const clear = '0,0,0,0'
  for (const [n, profile, column] of [[0, flat, CRASH], [1, foot, CRASH], [2, foot, CRASH + 1], [3, half(true), 3], [4, half(false), 3]]) for (let p = 0; p < PICTURES; p++) for (let u = 0; u < 16; u++) for (let v = -8; v < 24; v++) {
    const from = v - profile[u], dots = profile[u] > -99 && from >= 0 && from < 16 ? at(waves, column * 16 + u, p * 16 + from) : clear
    assert.equal(at({ width, height, pixels }, n * 16 + u, p * 32 + 8 + v), /,0$/.test(dots) ? clear : dots, `${n}, picture ${p}, ${u},${v}`)
  }
  // more than 128 of them go on in the next row
  for (let k = 0; k < 200; k++) spray.add(Int8Array.from({ length: 16 }, (_, u) => (k >> (u % 8) & 1) + (u === 9 ? k % 5 : 0)), CRASH + 3)
  assert.equal(spray.picture().height, 2 * PICTURES * 32)
})
