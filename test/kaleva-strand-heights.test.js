// The strand's heights (pocket/strand-heights.js), how they look from the south at each of the six levels
// of the sea (strand-sides.js), and its tall rocks (strand-rocks.js). Heights are in dots, sixteen to a tile.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COLOURS } from '../renderer/data/strand-beds.js'
import { STRAND, W, ENTRANCE } from '../renderer/pocket/plan-strand.js'
import { layShore, NEVER, SEA, DRY, HEATH, ROCK } from '../renderer/pocket/strand-land.js'
import { layHeights, heightOf } from '../renderer/pocket/strand-heights.js'
import { paintLevel, stopsAt, makeSheet, heightsAt, WHAT, STOPS } from '../renderer/pocket/strand-sides.js'
import { readRocks, rockAt, cutAt, footOf } from '../renderer/pocket/strand-rocks.js'
import { heightFaults, dryAt } from '../tools/pocket/strand-checks.mjs'
import { loadRocks } from '../tools/pocket/monuments.mjs'
import { readPng } from '../tools/png-read.mjs'
import { flood } from '../tools/pocket/maze-checks.mjs'

const LEVELS = [0, 1, 2, 3, 4, 5], at = (x, y) => y * W + x
const rocks = loadRocks(), bare = layShore(STRAND), heights = layHeights(STRAND, bare, rocks), { shore } = heights
// (processor time: other files are tested at the same time)
const began = process.cpuUsage(), painted = LEVELS.reduce((list, k) => [...list, paintLevel(shore, heights, k, list.at(-1))], []), { user, system } = process.cpuUsage(began), took = (user + system) / 1000
const faults = (k, p = painted[k]) => heightFaults({ plan: STRAND, shore, heights, rocks, k, painted: p })
const dots = (p, which, i) => p[which].get(i) ?? new Uint8Array(256)

describe('the strand: its heights', () => {
  for (const k of LEVELS) test(`nothing wrong with the heights at level ${k}`, () => assert.deepEqual(faults(k), []))

  test('a headland given a side to the north is found', () => {
    // eight dots of side, three tiles wide, over the back edge of the one below the tower
    const { z, wide, X, Y } = heightsAt(shore, heights, 5)(112, 208), p = { ...painted[5], what: new Map(painted[5].what), tall: new Map(painted[5].tall), squares: new Map(painted[5].squares) }
    for (let x = 122 * 16; x < 125 * 16; x++) {
      let y = 212 * 16
      while (!(z[(y + 1 - Y) * wide + x - X] - z[(y - Y) * wide + x - X] > STOPS)) y++
      for (let v = y - 4; v < y + 4; v++) for (const which of ['what', 'tall', 'squares']) {
        const i = at(x >> 4, v >> 4), list = p[which], own = painted[5][which].get(i)
        if (!list.has(i) || list.get(i) === own) list.set(i, own ? own.slice() : new (which === 'squares' ? Uint32Array : Uint8Array)(256))
        list.get(i)[(v & 15) * 16 + (x & 15)] = which === 'what' ? WHAT.side : which === 'tall' ? 8 : 0xff9d9aa9
      }
    }
    const found = faults(5, p)
    assert.ok(found.length >= 3, `${found.length} found`)
    for (const text of found) assert.match(text, /^ebb 5: (a side with no higher ground above it|more than a line at the back of a height), 12\d,2[12]\d$/)
  })

  test('a side that stops at an edge is painted; nothing else stops', () => {
    for (const k of LEVELS) { const stops = stopsAt(painted[k]); stops.forEach((v, i) => { if (v) assert.ok(dots(painted[k], 'what', i).filter(d => d === WHAT.side).length > 90, `${k}: ${i % W},${Math.floor(i / W)}`) }) }
  })

  test('no ebb shuts what was walked on before', () => {
    let was = null
    for (const k of LEVELS) {
      const dry = dryAt(shore, k), stops = stopsAt(painted[k], was), open = dry.map((v, i) => (v && !stops[i] ? 1 : 0)), shut = []
      if (was) for (let i = 0; i < open.length; i++) if (was[i] && !open[i]) shut.push(`${i % W},${Math.floor(i / W)}`)
      assert.deepEqual(shut, [], `ebb ${k}`)
      was = open
    }
  })

  test('what an ebb bares never comes up as a wall over ground he stood on before it: the land slopes there', () => {
    for (const k of LEVELS.slice(1)) for (const [i, tall] of painted[k].tall) {
      const high = tall.filter(d => d >= STOPS).length
      if (shore.step[i] < k && high > 160) assert.ok(dots(painted[k - 1], 'tall', i).filter(d => d >= STOPS).length > 60 || heights.until[i] >= k, `ebb ${k}: ${high} dots of a side at ${i % W},${Math.floor(i / W)}`)
    }
  })

  test('the first headland stands 40 dots high, the others 34, 36, 38 and 40, and their sides at least as high', () => {
    for (const { x, y, rx, ry, high, from } of STRAND.headlands) {
      let most = 0, side = 0
      const last = painted[5]
      for (let v = Math.floor(y - ry); v <= y + ry + 5; v++) for (let u = Math.floor(x - rx); u <= x + rx; u++) {
        if (heights.from[at(u, v)] === from) most = Math.max(most, heights.high[at(u, v)])
        for (const d of dots(last, 'tall', at(u, v))) side = Math.max(side, d)
      }
      assert.ok(Math.abs(most - high) < 0.5, `${x},${y}: ${most}`)
      assert.ok(side >= high, `${x},${y}: a side of ${side}`)
    }
    assert.deepEqual(STRAND.headlands.map(h => h.high), [40, 34, 36, 38, 40])
  })

  test('the tops of the later headlands stand as isles until their turn', () => {
    for (const [x, y, ebb] of [[317, 216, 1], [333, 220, 1], [313, 335, 2], [133, 336, 4]]) {
      const i = at(x, y), full = heightOf(shore, heights, ebb)[i]
      for (let k = 0; k <= ebb; k++) {
        const now = heightOf(shore, heights, k)[i], on = flood(dryAt(shore, k), W, [x, y]), size = on.reduce((n, v) => n + (v ? 1 : 0), 0)
        assert.ok(shore.step[i] <= k, `${x},${y} is dry at level ${k}`)
        if (k < ebb) assert.ok(size >= 30 && size < 600 && !on[at(...STRAND.start)], `${x},${y} at level ${k}: an isle of ${size} tiles`); else assert.ok(on[at(...STRAND.start)], `${x},${y}: joined`)
        assert.ok(Math.abs(now - Math.max(8, full - 6.5 * (ebb - k))) < 0.01, `${x},${y} at level ${k}: ${now} of ${full}`)
      }
    }
  })

  test('heather grows on the eastern half of the headland before the whale', () => {
    let east = 0, west = 0
    for (let y = 208; y < 236; y++) for (let x = 306; x < 344; x++) if (shore.bed[at(x, y)] === HEATH && shore.step[at(x, y)] === 0) { if (x > 322) east++; else west++ }
    assert.ok(east >= 40, `${east} tiles`)
    assert.ok(west < 8, `${west} tiles in the west`)
  })

  test('all of an isle has the same turn, so that no step runs across it', () => {
    const { until } = heights, own = i => shore.step[i] === 0 && bare.step[i] > 0, wrong = []
    for (let i = W; i < until.length - W; i++) if (own(i) !== until[i] > 0 || (until[i] && [i + 1, i + W].some(j => until[j] && until[j] !== until[i]))) wrong.push(`${i % W},${Math.floor(i / W)}`)
    assert.deepEqual(wrong, [])
  })

  test('one comes onto each headland from behind, and not over its edge', () => {
    const k = 5, z = heightOf(shore, heights, k), stops = stopsAt(painted[k]), open = dryAt(shore, k).map((v, i) => (v && !stops[i] ? 1 : 0)), got = flood(open, W, STRAND.start)
    for (const { x, y, rx, ry } of STRAND.headlands) {
      let top = 0, reached = 0
      const over = []
      for (let v = Math.floor(y - ry); v <= y + ry; v++) for (let u = Math.floor(x - rx); u <= x + rx; u++) {
        const i = at(u, v)
        if (!heights.top[i] || stops[i] || rocks.some(r => r.cells.some(c => c.kind === 'stop' && at(r.x + c.dx, r.y + c.dy) === i))) continue
        top++; if (got[i]) reached++
        // (where a way goes up, as at the tower, the land slopes)
        if (open[i] && open[i + W] && (z[i] - z[i + W]) * Math.min(heights.steep[i], heights.steep[i + W]) > 20) over.push(`${u},${v}`)
      }
      assert.ok(top > 60 && reached > 0.95 * top, `${x},${y}: ${reached} of ${top} tiles of its top`)
      assert.deepEqual(over, [], `${x},${y}: stepped off to the south`)
    }
  })

  test('with the headlands on it each ebb bares what it bared on the page', () => {
    const bared = [0, 0, 0, 0, 0, 0]
    for (let i = 82 * W; i < shore.step.length; i++) if (shore.step[i] <= 5) bared[shore.step[i]]++
    bared.forEach((n, k) => assert.ok(Math.abs(n - [11121, 3743, 5090, 5812, 5647, 12526][k]) <= 25, `ebb ${k}: ${n}`))
  })

  test('the entrance lies level: its ground is tiles set by hand', () => {
    const { x0, y0, x1, y1 } = ENTRANCE
    for (const k of LEVELS) {
      const stops = stopsAt(painted[k]), found = []
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (painted[k].squares.has(at(x, y)) || stops[at(x, y)]) found.push(`${x},${y}`)
      assert.deepEqual(found, [], `level ${k}`)
    }
    // (and what stands high right behind it comes up by and by)
    const next = Array.from({ length: x1 - x0 + 1 }, (_, i) => heights.steep[at(x0 + i, y1 + 1)])
    assert.ok(Math.max(...next) < 0.1, `${Math.max(...next)}`)
  })

  test('grass, heath and rock have their edges, sand is never the top of a cliff', () => {
    // (what is told of a side in heightFaults, asked of the tiles)
    const { high, from, ledge } = heights, bad = []
    for (let i = W; i < W * 418 - W; i++) if (shore.step[i] < NEVER && shore.bed[i] <= DRY && shore.bed[i] !== SEA && high[i] > 9 && shore.step[i] <= from[i] && (shore.step[i + W] > from[i] || high[i + W] < high[i] - 9)) bad.push(`${i % W},${Math.floor(i / W)}`)
    assert.deepEqual(bad, [])
    assert.ok(ledge.every((v, i) => v <= 3 && (!v || shore.bed[i] === ROCK || shore.bed[i] === ROCK - 3)))
  })

  // (some 8 s by itself on the computer this was made on, twice that with other files tested at the same time)
  test('all six levels are painted in reasonable time', t => { t.diagnostic(`${Math.round(took)} ms`); assert.ok(took < 30000, `${Math.round(took)} ms`) })

  test('the squares: each different one once', () => {
    const sheet = makeSheet(), names = new Map()
    for (const p of painted) for (const [, d] of p.squares) { const name = sheet.add(d), was = names.get(name); if (was) assert.ok(was.every((v, n) => v === d[n]), name); else names.set(name, d) }
    const { width, height, pixels } = sheet.picture(), [name, d] = [...names][300], n = Number(name.slice(5)), px = new Uint32Array(pixels.buffer)
    assert.equal(width, 2048); assert.equal(pixels.length, width * height * 4); assert.ok(names.size <= width * height / 256 && names.size > width * (height - 16) / 256)
    assert.ok(d.every((v, q) => px[((n >> 7) * 16 + (q >> 4)) * width + (n & 127) * 16 + (q & 15)] === v), `${name} lies where its number says`)
  })
})

describe('the strand: its tall rocks', () => {
  const dir = new URL('../renderer/assets/kaleva/', import.meta.url).pathname, text = readFileSync(`${dir}strand-rocks.txt`, 'utf8'), sheet = readPng(`${dir}strand-rocks.png`)
  const painting = (pic, x, y) => pic.pixels[(y * pic.width + x) * 4 + 3] > 0
  const middle = list => list.sort((a, b) => a - b)[list.length >> 1]

  test('24 rocks, each at least 40 dots high, the sea 7 dots lower on them with every ebb', () => {
    assert.equal(rocks.length, 24)
    for (const { n, w, cells, picture, foot, sea } of rocks) {
      // how high it stands: what is painted of a column, less the depth of its foot
      const tall = []
      for (let x = 0; x < w * 16; x++) { const feet = cells.filter(c => c.kind === 'stop' && c.dx === x >> 4).length; if (!feet) continue; let y = 0; while (!painting(picture, x, y)) y++; tall.push(foot[x] - y + 1 - feet * 16) }
      assert.ok(middle(tall) >= 40 - 4, `rock ${n}: ${middle(tall)} dots`)   // (a ragged foot is a few dots off its tiles)
      sea.slice(1).forEach((v, k) => assert.ok(sea[k] - v === 7 || (v === 0 && sea[k] === 0), `rock ${n}: ${sea}`))
      assert.ok(cells.every(c => !c.stands || c.thing === 100 + n))
    }
    // (five stand in the sea to the end)
    assert.deepEqual(rocks.filter(r => r.sea[5]).map(r => [r.n, r.sea[5]]), [[11, 14], [15, 14], [20, 14], [22, 14], [23, 14]])
  })
  test('none stands in another, or on a tile of the entrance', () => {
    const feet = new Map()
    for (const r of rocks) for (const c of r.cells) if (c.kind === 'stop') { const i = at(r.x + c.dx, r.y + c.dy); assert.ok(!feet.has(i), `${r.n} and ${feet.get(i)}`); feet.set(i, r.n); assert.ok(r.y + c.dy > 145) }
  })
  test('the sea cuts a rock at its own height, with foam where there is water before it and its outline where there is sand', () => {
    const pic = { width: 16, height: 40, pixels: new Uint8Array(16 * 40 * 4) }, lit = [200, 100, 50, 255], line = [10, 20, 30, 255], px = (p, x, y) => [...p.pixels.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)]
    for (let y = 0; y < 30; y++) for (let x = 2; x < 14; x++) pic.pixels.set(y > 27 ? line : lit, (y * 16 + x) * 4)
    const foot = footOf(pic), wet = cutAt(pic, foot, 7), dry = cutAt(pic, foot, 7, () => false), foam = new Set(COLOURS.foam.map(s => [...[1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), 255].join()))
    assert.deepEqual([...foot.subarray(0, 4)], [-1, -1, 29, 29])
    for (let x = 0; x < 16; x++) for (let y = 0; y < 40; y++) {
      const was = px(pic, x, y), a = px(wet, x, y), b = px(dry, x, y)
      if (y < 20) { assert.deepEqual(a, was); assert.deepEqual(b, was) } else if (y > 24) assert.equal(a[3] + b[3], 0)
      if (y >= 22 && a[3]) assert.ok(foam.has(String(a)) , String(a))
      if (y >= 22) assert.equal(b[3], 0); else if (y >= 20 && was[3]) assert.deepEqual(b, line)
    }
    assert.ok(cutAt(pic, foot, 0).pixels.every((v, i) => v === pic.pixels[i]))
    // one of them stands half on sand from the second ebb on
    const r = rocks.find(q => q.n === 15), now = rockAt(r, shore, 3)
    assert.ok(now.pixels.length === r.picture.pixels.length && !now.pixels.every((v, i) => v === r.picture.pixels[i]))
  })
  test('a rock painted past its text plan is told by its number and tile', () => {
    const with_ = change => { const pic = { ...sheet, pixels: sheet.pixels.slice() }; change((x, y) => pic.pixels.set([169, 154, 157, 255], (y * pic.width + x) * 4)); return () => readRocks(text, pic) }
    const [, sx, sy, w, h] = /^rock 7 sheet (\d+),(\d+) strand \S+ size (\d+)x(\d+)/m.exec(text).map(Number)
    // under its foot, further than that may reach
    const r = rocks.find(q => q.n === 7), x = 12, y = r.foot[x * 16 + 8]
    assert.throws(with_(dot => { for (let v = y; v < h * 16; v++) for (let u = 0; u < 16; u++) dot((sx + x) * 16 + u, sy * 16 + v) }), new RegExp(`strand-rocks\\.txt rock 7 ${x},${h - 1}: its foot is painted past what stops him`))
    // on a tile of the sheet that is nobody's
    const free = []; for (let ty = 0; ty < sheet.height / 16; ty++) for (let tx = 0; tx < sheet.width / 16; tx++) if (!rocks.some(q => tx >= q.sx && ty >= q.sy && tx < q.sx + q.w && ty < q.sy + q.h)) free.push([tx, ty])
    const [fx, fy] = free[0]
    assert.throws(with_(dot => dot(fx * 16 + 3, fy * 16 + 3)), /strand-rocks\.txt rock \d+ \d+,\d+: painted past its size, \d+x\d+/)
    assert.ok(w * h > 0)
  })
  test('slips in the text are told', () => {
    const said = (a, b) => () => readRocks(text.replace(a, b), sheet)
    assert.throws(said('rock 3 ', 'rock 2 '), /strand-rocks\.txt rock 2: there are two/)
    assert.throws(said(/^(rock 5 .* sea )\S+/m, '$1 35,28,21'), /strand-rocks\.txt/)
    assert.throws(said(/^(rock 5 .* sea )\S+/m, '$135,28,30,14,7,0'), /rock 5: sea 35,28,30,14,7,0/)
    assert.throws(said(/^(rock 6 .*\n)/m, '$1########################\n'), /strand-rocks\.txt rock 6/)
    assert.throws(said(/^(rock 6 .*\n).*\n/m, '$1#\n'), /strand-rocks\.txt rock 6 0,0: stops him with nothing to see there/)
    assert.throws(said('rock 1 sheet ', 'rock 1 sheet 6'), /rock 1: past the edge of the sheet/)
  })
})
