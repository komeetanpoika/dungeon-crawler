// The router of the bridges round (renderer/wilds/ways.js): a way goes round
// water by land, and crosses only at a narrow place, by one straight span.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { route, reachOver, COST } from '../renderer/wilds/ways.js'

const KIND = { '.': 'land', '~': 'water', '#': 'mass', '=': 'deck', x: 'out' }
// a grid w x h from a function (x, y) -> one of the characters above
const make = (w, h, ch) => {
  const rows = []
  for (let y = 0; y < h; y++) { let r = ''; for (let x = 0; x < w; x++) r += ch(x, y); rows.push(r) }
  return { w, h, rows, at: (x, y) => KIND[rows[y]?.[x]] ?? 'out' }
}
const charAt = (g, c) => g.rows[c.y][c.x]
const waterCells = (g, r) => r.cells.filter(c => charAt(g, c) === '~')
// a river down the grid, `wide` cells from x = 12
const river = (wide, extra = () => null) => make(30 + wide, 20, (x, y) => extra(x, y) ?? (x >= 12 && x < 12 + wide ? '~' : '.'))
const key = r => r.cells.map(c => `${c.x},${c.y}`).join(' ')

test('on dry land a way is found and never touches water', () => {
  const g = make(30, 20, (x, y) => (x > 20 && y < 5 ? '~' : '.'))
  for (const width of [1, 2]) {
    const r = route(g, { x: 2, y: 10 }, { x: 26, y: 12 }, { width })
    assert.ok(r, `width ${width}`)
    assert.equal(r.spans.length, 0)
    assert.equal(waterCells(g, r).length, 0)
    assert.ok(r.cells.some(c => c.x === 2 && c.y === 10) && r.cells.some(c => c.x === 26 && c.y === 12))
    // every node is a step from the one before
    for (let i = 1; i < r.nodes.length; i++) assert.equal(Math.abs(r.nodes[i].x - r.nodes[i - 1].x) + Math.abs(r.nodes[i].y - r.nodes[i - 1].y), 1)
  }
})

test('a pond in the way is walked round when the detour is shorter than the toll', () => {
  const g = make(30, 20, (x, y) => (x >= 12 && x < 18 && y >= 7 && y < 13 ? '~' : '.'))
  const r = route(g, { x: 2, y: 10 }, { x: 27, y: 10 })
  assert.ok(r)
  assert.equal(r.spans.length, 0)
  assert.equal(waterCells(g, r).length, 0)
})

test('a river with no way round is crossed once, straight, square on', () => {
  const g = river(5)
  const r = route(g, { x: 2, y: 10 }, { x: 30, y: 6 })
  assert.ok(r)
  assert.equal(r.spans.length, 1)
  const s = r.spans[0], wet = waterCells(g, r)
  assert.equal(s.dir, 'h')
  assert.equal(s.len, 5)
  assert.equal(wet.length, 5)
  assert.ok(wet.every(c => c.y === wet[0].y), 'the span lies in one row')
  const has = (x, y) => r.cells.some(c => c.x === x && c.y === y)
  const y = wet[0].y
  // it is come to and left in line: two cells of land on its row at either end
  assert.ok(has(11, y) && has(10, y) && has(17, y) && has(18, y), 'square on at both ends')
  assert.ok(wet.every(c => c.dir === 'h'), 'its cells know which way it runs')
})

test('a river wider than the cap stops a footpath', () => {
  const g = river(COST.CAP + 1)
  assert.equal(route(g, { x: 2, y: 10 }, { x: 30, y: 10 }), null)
  const reach = reachOver(g, { x: 2, y: 10 })
  assert.equal(reach[10 * g.w + 2], 1)
  assert.equal(reach[10 * g.w + 30], 0)
  // and one of exactly the cap is crossed
  const g8 = river(COST.CAP)
  assert.equal(route(g8, { x: 2, y: 10 }, { x: 30, y: 10 }).spans.length, 1)
  assert.equal(reachOver(g8, { x: 2, y: 10 })[10 * g8.w + 30], 1)
})

test('a two-wide way\'s span has land at both ends in both lanes', () => {
  // a wide water with one narrow place two rows deep: row 10 is `a` cells of water, row 11 `b`
  const narrows = (a, b) => make(40, 20, (x, y) => {
    if (x < 8 || x > 30) return '.'
    if (y === 10) return x >= 12 && x < 12 + a ? '~' : '.'
    if (y === 11) return x >= 12 && x < 12 + b ? '~' : '.'
    return '~'
  })
  const g = narrows(4, 6)
  const r = route(g, { x: 2, y: 10 }, { x: 36, y: 10 }, { width: 2 })
  assert.ok(r, 'lanes of 4 and 6 are bridged')
  assert.equal(r.spans.length, 1)
  assert.equal(waterCells(g, r).length, 10)
  assert.equal(r.spans[0].len, 6)
  assert.equal(route(narrows(4, 9), { x: 2, y: 10 }, { x: 36, y: 10 }, { width: 2 }), null, 'a lane of 9 is not')
})

test('a way walks an existing deck instead of building beside it', () => {
  const g = river(5, (x, y) => (y === 14 && x >= 12 && x < 17 ? '=' : null))
  const r = route(g, { x: 2, y: 10 }, { x: 30, y: 10 })
  assert.ok(r)
  assert.equal(r.spans.length, 0)
  assert.equal(waterCells(g, r).length, 0)
  assert.ok(r.cells.some(c => c.x === 14 && c.y === 14), 'over the deck')
})

test('two spans never touch', () => {
  // a one-wide deck lies on the straight line; a two-wide way cannot walk it
  const g = river(5, (x, y) => (y === 10 && x >= 12 && x < 17 ? '=' : null))
  const r = route(g, { x: 2, y: 10 }, { x: 30, y: 10 }, { width: 2 })
  assert.ok(r)
  assert.equal(r.spans.length, 1)
  const wet = waterCells(g, r)
  assert.equal(wet.length, 10)
  assert.ok(wet.every(c => Math.abs(c.y - 10) >= 2), `a clear row between: rows ${[...new Set(wet.map(c => c.y))]}`)
  assert.ok(r.cells.every(c => charAt(g, c) !== '='), 'and never onto the narrow deck')
})

test('a way takes at most two spans', () => {
  const rivers = n => make(60, 20, (x, y) => (x >= 10 && x < 10 + n * 12 && (x - 10) % 12 < 4 ? '~' : '.'))
  assert.equal(route(rivers(2), { x: 2, y: 10 }, { x: 56, y: 10 }).spans.length, 2)
  assert.equal(route(rivers(3), { x: 2, y: 10 }, { x: 56, y: 10 }), null)
  assert.equal(reachOver(rivers(3), { x: 2, y: 10 })[10 * 60 + 56], 1, 'the land is there to be reached, by a way of its own')
})

test('mountain rock is passed through, at a price', () => {
  const g = make(30, 20, (x, y) => (x >= 12 && x < 15 ? '#' : '.'))
  const r = route(g, { x: 2, y: 10 }, { x: 27, y: 10 })
  assert.ok(r)
  assert.ok(r.cells.some(c => charAt(g, c) === '#'))
  // and walked round where that is near
  const g2 = make(30, 20, (x, y) => (x >= 12 && x < 15 && y >= 8 && y < 12 ? '#' : '.'))
  assert.ok(route(g2, { x: 2, y: 10 }, { x: 27, y: 10 }).cells.every(c => charAt(g2, c) !== '#'))
})

test('nothing leaves the grid, and ground that is out is never walked', () => {
  const g = make(30, 20, (x, y) => (x === 15 && y !== 3 ? 'x' : '.'))
  const r = route(g, { x: 2, y: 10 }, { x: 27, y: 10 })
  assert.ok(r)
  assert.ok(r.cells.every(c => charAt(g, c) === '.'))
  assert.ok(r.cells.some(c => c.x === 15 && c.y === 3))
  assert.equal(route(g, { x: 2, y: 10 }, { x: 27, y: 10 }, { width: 2 }), null, 'a two-wide way does not fit the gap')
})

// the turns of a route, as indices into its nodes
const turns = r => {
  const out = []
  for (let i = 1; i < r.nodes.length - 1; i++) {
    const a = r.nodes[i - 1], b = r.nodes[i], c = r.nodes[i + 1]
    if (b.x - a.x !== c.x - b.x || b.y - a.y !== c.y - b.y) out.push(i)
  }
  return out
}
const footWet = (g, n, width) => {
  for (let a = 0; a < width; a++) for (let b = 0; b < width; b++) if (g.rows[n.y + b][n.x + a] === '~') return true
  return false
}

test('a road crosses open sea in straight legs', () => {
  const width = 3
  // two corners of land, not in line
  const g = make(40, 40, (x, y) => ((x < 6 && y < 6) || (x >= 34 && y >= 34) ? '.' : '~'))
  const r = route(g, { x: 2, y: 2 }, { x: 36, y: 36 }, { width, road: true })
  assert.ok(r, 'a road always arrives')
  const wetTurns = turns(r).filter(i => footWet(g, r.nodes[i], width))
  assert.equal(wetTurns.length, 1, 'one corner on the water')
  assert.ok(waterCells(g, r).length > 60)

  // gates out of line on open water, in by one and out by the other: two corners, a leg between them
  const sea = make(40, 40, () => '~')
  const r2 = route(sea, { x: 0, y: 10 }, { x: 37, y: 12 }, { width, road: true, leave: 'E', arrive: 'E' })
  assert.ok(r2)
  const t2 = turns(r2)
  assert.equal(t2.length, 2)
  assert.equal(t2[1] - t2[0], 2, 'the leg between is the two cells the gates are apart: no stair, no zigzag')
  assert.ok(t2[0] >= width, 'it leaves its gate straight')
  assert.ok(r2.nodes.length - 1 - t2[1] >= width, 'and comes to the other straight')
})

test('a footpath in by a gate may span the water straight ahead of it', () => {
  // the gate's corridor is the land in line behind the first cell
  const g = make(30, 10, (x, y) => (x >= 1 && x < 6 ? '~' : '.'))
  assert.equal(route(g, { x: 0, y: 4 }, { x: 20, y: 4 }), null)
  const r = route(g, { x: 0, y: 4 }, { x: 20, y: 4 }, { leave: 'E' })
  assert.ok(r)
  assert.equal(r.spans.length, 1)
  assert.equal(reachOver(g, { x: 0, y: 4 })[4 * 30 + 20], 0)
  assert.equal(reachOver(g, { x: 0, y: 4 }, { leave: 'E' })[4 * 30 + 20], 1)
})

test('a road goes by land where land is', () => {
  const g = make(40, 30, (x, y) => (x >= 15 && x < 25 && y < 22 ? '~' : '.'))
  const r = route(g, { x: 2, y: 5 }, { x: 35, y: 5 }, { width: 3, road: true })
  assert.ok(r)
  // 10 cells of water three wide: dearer than the walk round it
  assert.equal(waterCells(g, r).length, 0)
  // a river with no way round is crossed square on, with no turn on the water
  const rv = river(12)
  const r2 = route(rv, { x: 2, y: 5 }, { x: 38, y: 12 }, { width: 3, road: true })
  assert.ok(r2)
  assert.equal(turns(r2).filter(i => footWet(rv, r2.nodes[i], 3)).length, 0)
  assert.equal(waterCells(rv, r2).length, 36)
})

test('deterministic', () => {
  const g = river(5, (x, y) => (x > 20 && y > 12 ? '#' : null))
  const wiggle = (x, y) => ((x * 7 + y * 13) % 10) / 10
  const a = route({ ...g, wiggle }, { x: 2, y: 10 }, { x: 30, y: 15 }, { width: 2 })
  const b = route({ ...g, wiggle }, { x: 2, y: 10 }, { x: 30, y: 15 }, { width: 2 })
  assert.equal(key(a), key(b))
  assert.ok(key(a).length > 0)
})

test('fast enough: 50 routes on an 80x80 grid with a river', () => {
  const g = make(80, 80, (x, y) => { const d = x - (36 + Math.round(6 * Math.sin(y / 9))); return d >= 0 && d < 5 ? '~' : '.' })
  const t0 = performance.now()
  let found = 0
  for (let i = 0; i < 50; i++) if (route(g, { x: 3 + (i % 7), y: 4 + i }, { x: 70 - (i % 5), y: 74 - i }, { width: 2 })) found++
  const ms = performance.now() - t0
  assert.equal(found, 50)
  assert.ok(ms < 500, `${ms.toFixed(0)} ms`)
})

test('with no cap a reach keeps to its own land, whatever was reached before on the same grid', () => {
  // a river 5 wide: a bridge's worth for a footpath, nothing for a reach by land alone
  const g = river(5)
  for (const width of [1, 2]) {
    const far = y => 20 + y * g.w, near = y => 5 + y * g.w
    const over = reachOver(g, { x: 5, y: 10 }, { width })
    assert.equal(over[far(10)], 1, `width ${width}: a reach with bridges crosses`)
    const own = reachOver(g, { x: 5, y: 10 }, { width, cap: 0 })
    assert.equal(own[near(10)], 1)
    assert.equal(own[far(10)], 0, `width ${width}: a reach by land alone crossed the river`)
    // and the survey kept for the grid still knows its bridges afterwards
    assert.equal(reachOver(g, { x: 5, y: 10 }, { width })[far(10)], 1)
  }
})
