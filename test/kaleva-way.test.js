// The way to the copper bowl (renderer/pocket/planned-deep.js): the landmarks
// at the passes, the rows and lines of small cairns between them, and the
// signpost's words; walked by someone who knows nothing else
// (tools/pocket/walk-in.mjs). Places are [across, depth], as in the plan.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { layRegion } from '../renderer/pocket/kaleva-lay.js'
import { layKalevaOutside, finishKalevaOutside } from '../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep, markerCells } from '../renderer/pocket/deep-parts.js'
import { MOUNTAIN_PLAN as P } from '../renderer/pocket/plan-mountain.js'
import { kalevaMouth } from '../renderer/pocket/mouth.js'
import { STAMPS, POINTERS, MARKER } from '../renderer/pocket/kaleva-kit.js'
import { signLines, stampCells } from '../renderer/pocket/kaleva-chain.js'
import { TILE } from '../renderer/systems/entities.js'
import { readPng } from '../tools/png-read.mjs'
import { walkIn } from '../tools/pocket/walk-in.mjs'
import { given } from '../tools/pocket/lay-land.mjs'

const T = kalevaMouth('mountain')

let deep
before(() => {
  const { strips, monuments } = given(), land = layRegion('mountain', strips.mountain, monuments), o = layKalevaOutside({ mountain: land })
  joinLand(land, o)
  deep = finishKalevaDeep(land, finishKalevaOutside(o))
})
const cell = (x, y) => deep.map[y]?.[x]
const walked = r => `lost by ${r.at.join(', ')} after ${r.steps} steps, looking for ${r.during}`

// (3.75 tiles a second: 450 steps are two minutes)
for (const a of [214, 238, 262]) test(`from the gap at ${a} he stands at the bowl within two minutes`, () => {
  const r = walkIn(deep.map, T, deep.laid, { startA: a, startD: 64 })
  assert.ok(r.ok, walked(r))
  assert.ok(r.steps <= 450, `${r.steps} steps`)
})

for (const a of [100, 140, 180, 220, 260, 300, 340]) test(`strayed into the pines at ${a}, the cairns bring him`, () => {
  const r = walkIn(deep.map, T, deep.laid, { startA: a, startD: 90 })
  assert.ok(r.ok, walked(r))
  assert.ok(r.steps <= 500, `${r.steps} steps`)
})

test('with the cairns taken away he is lost', () => {
  const cairns = new Set([...Object.values(POINTERS.mountain), MARKER.mountain])
  const bare = deep.map.map(row => row.map(c => cairns.has(c.overlay) ? { ...c, overlay: undefined } : c))
  const r = walkIn(bare, T, deep.laid, { startA: 140, startD: 90 })
  assert.equal(r.ok, false, `he arrives in ${r.steps} steps`)
})

test('the landmarks stand where the design puts them', () => {
  // whether the whole picture stands within 3 of [x, d], cell for cell
  const stands = (id, x, d) => {
    const c = T.cell(x, d)
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++)
      if (stampCells(STAMPS[id], c.x + dx, c.y + dy).every(s => cell(s.x, s.y).overlay === s.spec)) return true
    return false
  }
  for (const [id, x, d] of [['boulder', 262, 143], ['leaning', 242, 186], ['slag', 207, 217]]) assert.ok(stands(id, x, d), `the ${id} by ${x}, ${d}`)
  const { a, d } = T.adOf(deep.place.x, deep.place.y)
  assert.ok(Math.hypot(a - 224, d - 251) <= 3, `the bowl at ${a}, ${d}`)
})

test('three upright cairns run from each landmark towards the next', () => {
  for (const m of deep.laid.marks) {
    const c = T.cell(m.a, m.d), to = T.cell(m.to.a, m.to.d), row = markerCells(m.stamp, c, to)
    for (const p of row) assert.ok(cell(p.x, p.y).overlay === MARKER.mountain && cell(p.x, p.y).tile === TILE.FLOOR, `${m.id}: ${p.x},${p.y}: ${cell(p.x, p.y).overlay}`)
  }
})

// the points of a line where a cairn is due: one to every 8 tiles from its
// start, and its end (none of the others within 4 of that)
function due(pts) {
  const legs = pts.slice(1).map((q, i) => ({ p: pts[i], q, L: Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) }))
  const long = legs.reduce((sum, l) => sum + l.L, 0), out = []
  for (let s = 0; s <= long - 4; s += 8) {
    let left = s, i = 0
    while (left > legs[i].L) left -= legs[i++].L
    const { p, q, L } = legs[i]
    out.push([p[0] + (q[0] - p[0]) * left / L, p[1] + (q[1] - p[1]) * left / L])
  }
  return [...out, pts.at(-1)]
}
test('one cairn to every 8 tiles of each line, and one at its end', () => {
  const left = [...deep.laid.cairns]
  assert.equal(P.cairns.length, 3)
  for (const { lean, pts } of P.cairns) for (const [x, d] of due(pts)) {
    const c = T.cell(Math.round(x), Math.round(d)), off = k => Math.hypot(k.x - c.x, k.y - c.y)
    const k = left.filter(q => q.lean === lean && off(q) <= 4).sort((p, q) => off(p) - off(q))[0]
    assert.ok(k, `none by ${x.toFixed(0)}, ${d.toFixed(0)}`)
    left.splice(left.indexOf(k), 1)
    assert.equal(cell(k.x, k.y).overlay, lean ? POINTERS.mountain[lean] : MARKER.mountain)
    assert.equal(cell(k.x, k.y).tile, TILE.FLOOR, `${k.x},${k.y}: walked over`)
    assert.doesNotMatch(cell(k.x, k.y).skin, /^ow_(road|dirt)_/, `${k.x},${k.y}: beside the trail`)
  }
  assert.deepEqual(left, [], 'and no others')
})

test('the leaning stone leans west, towards the slag heaps, and is lit from the west', () => {
  const at = (x, y) => {
    const { width, pixels } = parts[`${x >> 4}${y >> 4}`], i = ((y & 15) * width + (x & 15)) * 4
    return pixels[i + 3] ? pixels[i] + pixels[i + 1] + pixels[i + 2] : null
  }
  const parts = {}
  for (const c of [0, 1]) for (const r of [0, 1, 2]) parts[`${c}${r}`] = readPng(new URL(`../renderer/assets/tiles/ow_kaleva_leaning_${c}${r}.png`, import.meta.url).pathname)
  const xs = (y0, y1) => { const out = []; for (let y = y0; y < y1; y++) for (let x = 0; x < 32; x++) if (at(x, y) !== null) out.push(x); return out }
  const middle = a => a.reduce((sum, x) => sum + x, 0) / a.length
  assert.ok(middle(xs(0, 16)) < middle(xs(32, 48)) - 4, `its top's middle at ${middle(xs(0, 16)).toFixed(1)}, its foot's at ${middle(xs(32, 48)).toFixed(1)}`)
  // (inside its outline, row by row)
  let west = 0, east = 0
  for (let y = 12; y < 40; y++) { const row = xs(y, y + 1); west += at(row[0] + 2, y); east += at(row.at(-1) - 2, y) }
  assert.ok(west > east * 1.2, `its west edge ${west}, its east edge ${east}`)
  // where the slag heaps lie from it
  assert.ok(P.landmarks[2].x < P.landmarks[1].x)
})

test('the mountain\'s sign', () => assert.deepEqual(signLines('mountain'),
  ['The copper mountain.', 'North through the gap in the rocks. The split boulder stands in the first pass.']))
