// The strand's land on the grid (renderer/pocket/strand-land.js, strand-cliffs.js), as its plan's numbers lay it
// (plan-strand.js): its shore, its water, its cliffs and its ways, before anything stands on it but the tall rocks.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { STRAND, ORDER, W, H, zoneOf, deckOf } from '../renderer/pocket/plan-strand.js'
import { DEEP, SHALLOW, LAND } from '../renderer/pocket/strand-land.js'
import { TALL, RUN, PIECES } from '../renderer/pocket/strand-cliffs.js'
import { layStrandParts } from '../renderer/pocket/strand-dress.js'
import { band } from '../renderer/pocket/maze.js'
import { RANKS } from '../renderer/data/strand-beds.js'
import { landFaults, cliffFaults, wayFaults, seconds } from '../tools/pocket/strand-checks.mjs'
import { longestLevel } from '../tools/pocket/longest-level.mjs'
import { given } from '../tools/pocket/lay-land.mjs'

const strand = layStrandParts(given()), { shore, face, cliffs, open } = strand, at = (x, y) => y * W + x, rank = name => RANKS.indexOf(name)
const count = is => { let n = 0; for (let i = at(0, 146); i < W * H; i++) if (is(i)) n++; return n }
// the strand with something about it changed: `change(shore, face)` works on copies
const but = change => { const s = { ...shore, kind: shore.kind.slice(), bed: shore.bed.slice() }, f = face.slice(); change(s, f); return { ...strand, shore: s, face: f } }

describe('the strand: its land and its water', () => {
  it('a band is as wide as its points say, and in between as wide as in between', () => {
    const f = band([0, 0, 4], [10, 0, 2], [10, 10, 2])
    assert.deepEqual([f(0, 3) > 0, f(0, 5) > 0, f(5, 2.9) > 0, f(5, 3.1) > 0, f(11.9, 5) > 0, f(12.1, 5) > 0, f(-3.9, 0) > 0, f(-4.1, 0) > 0], [true, false, true, false, true, false, true, false])
  })
  it('nothing is wrong with them', () => assert.deepEqual(landFaults(strand), []))
  it('there is a good deal of each: land, shallows to wade in, deep water that stops him', () => {
    const [land, shoal, deep] = [LAND, SHALLOW, DEEP].map(k => count(i => shore.kind[i] === k))
    assert.ok(land > 14000 && shoal > 8000 && deep > 40000, `${land} ${shoal} ${deep}`)
    // and every ground of the strand's own, none of them a scrap
    for (const name of ['wet', 'dry', 'salt', 'grass', 'heath', 'rock']) { const n = count(i => shore.bed[i] === rank(name)); assert.ok(n > 700, `${n} tiles of ${name}`) }
  })
  it('a shore wanders: it is not one long line', () => {
    const map = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => ({ bed: shore.kind[at(x, y)] === LAND ? 'dry' : 'sea' })))
    const { tiles, x, y } = longestLevel(map, { x0: 0, y0: 146, x1: W - 1, y1: H - 1 })
    assert.ok(tiles <= 20, `${tiles} tiles from ${x},${y}`)
  })
  it('what is wrong is found', () => {
    const says = (s, re) => { const f = landFaults(s); assert.match(f.join('; '), re) }
    let i = at(0, 180); while (!(shore.bed[i] === rank('wet') && shore.kind[i + 1] === SHALLOW && !face[i] && ![1, 2].some(d => face[i + d * W]))) i++
    says(but(s => { s.bed[i] = rank('dry') }), /dry by the water/)
    says(but(s => { s.bed[i] = rank('heath') }), /heath by the water/)
    let j = at(0, 200); while (!([-W, 0, W].every(d => [-1, 0, 1].every(e => shore.kind[j + d + e] === SHALLOW)))) j++
    says(but(s => { s.kind[j] = LAND; s.bed[j] = rank('wet') }), /land one tile wide/)
    says(but(s => { s.kind[j] = LAND }), /shoal where the water is 2/)
  })
})

describe('the strand: its steep coast', () => {
  it('nothing is wrong with the cliffs', () => assert.deepEqual(cliffFaults(strand), []))
  it('there are cliffs all along it, and beaches between them', () => {
    const runs = cliffs.flat(), south = []
    for (let i = at(0, 170); i < at(0, H - 2); i++) if (shore.kind[i] === LAND && shore.kind[i + W] !== LAND) south.push(i)
    const steep = south.filter(i => face[i]).length / south.length
    assert.ok(cliffs.length >= 10 && runs.length >= 60, `${cliffs.length} cliffs, ${runs.length} runs`)
    assert.ok(steep > 0.3 && steep < 0.75, `${Math.round(100 * steep)} in 100 of the shore that looks south is steep`)
    // on each headland of the plan there is one
    for (const h of STRAND.headlands) assert.ok(runs.some(r => Math.abs(r.x - h.x) <= h.rx + 3 && Math.abs(r.y - h.y) <= h.ry + 8), `none by ${h.x},${h.y}`)
    // turf, heather, bare rock and salt go to an edge somewhere
    assert.deepEqual([...new Set(runs.map(r => RANKS[r.top]))].sort(), ['grass', 'heath', 'rock', 'salt'])
  })
  it('it steps in and out from run to run, and never stands level for more than two but where an end goes down', () => {
    const inner = cliffs.map(c => c.filter(r => !/^(west|east)2$/.test(r.piece))), pairs = inner.flatMap(c => c.slice(1).map((r, n) => Math.abs(r.y - c[n].y)))
    assert.ok(pairs.filter(d => d > 0).length > pairs.length / 2 && Math.max(...pairs) <= 2, `${pairs}`)
    for (const c of inner) c.slice(2).forEach((r, n) => assert.ok(r.y !== c[n].y || r.y !== c[n + 1].y, `${r.x},${r.y}`))
  })
  it('it goes down to the beach at both ends, by a tile at most from column to column, a short one by two', () => {
    const high = piece => Array.from({ length: RUN }, (_, k) => PIECES[piece].side.filter(row => row[k] === '#').length)
    for (const ends of [['west2', 'west1', 'whole'], ['wests', 'whole'], ['whole', 'east1', 'east2'], ['whole', 'easts']]) {
      const heights = [...(ends[0] === 'whole' ? [] : [0]), ...ends.flatMap(high), ...(ends[0] === 'whole' ? [0] : [])], steps = heights.slice(1).map((v, n) => v - heights[n])
      assert.ok(steps.every(d => Math.abs(d) <= (ends.length > 2 ? 1 : 2)) && Math.max(...heights) === TALL, `${ends}: ${heights}`)
      assert.ok(steps.every(d => d >= 0) || steps.every(d => d <= 0), `${ends}: ${heights}`)
    }
    // it is walked round there: the tile beside it, and what it leaves of its last run
    let beside = 0
    for (const c of cliffs) for (const [r, d] of [[c[0], -1], [c.at(-1), RUN]]) if (open[at(r.x + d, r.y)]) beside++
    assert.ok(beside > 1.6 * cliffs.length, `${beside} ends of ${cliffs.length} cliffs`)
  })
  it('what is wrong is found', () => {
    const { x, y } = cliffs.flat().find(r => r.piece === 'whole'), end = cliffs.find(c => c.at(-1).piece === 'east2').at(-1), says = (s, re) => assert.match(cliffFaults(s).join('; '), re)
    says(but((s, f) => { f[at(x, y)] = 0 }), new RegExp(`no side where a whole has one, ${x},${y}`))
    says(but((s, f) => { f[at(end.x + 2, end.y)] = TALL }), new RegExp(`a side where a east2 has none, ${end.x + 2},${end.y}`))
    says(but((s, f) => { f[at(x, y - TALL)] = 1 }), /a side of no cliff/)
    says({ ...strand, open: open.map((v, i) => (i === at(x + RUN - 1, y - 1) ? 1 : v)) }, /a side walked on/)
    says(but(s => { s.bed[at(x, y - TALL)] = rank('dry') }), /dry on the edge of a cliff/)
    says(but(s => { s.bed[at(end.x + 2, end.y)] = rank('shoal') }), /shoal at a cliff's end/)
    const other = change => ({ ...strand, cliffs: cliffs.map(c => (c.at(-1) === end ? change(c.map(r => ({ ...r }))) : c)) })
    says(other(c => { c.at(-1).y += 1; return c }), /an end that jumps 1 rows/)
    says(other(c => { c.at(-1).piece = 'whole'; return c }), /does not go down at its ends/)
  })
})

describe('the strand: its ways', () => {
  it('nothing is wrong with them', () => assert.deepEqual(wayFaults(strand), []))
  it('from landmark to landmark each takes a while, all together about four minutes; home through the shallows is shorter', () => {
    const { out, home } = seconds(strand), all = out.reduce((a, b) => a + b, 0)
    assert.equal(out.length, ORDER.length)
    // (the boats stand where the trail comes out of the wood)
    assert.ok(out.every((s, i) => s > (i ? 20 : 5) && s < 80), out.map(Math.round).join(' '))
    assert.ok(all > 200 && all < 280 && home < all / 2, `${Math.round(all)} s, home ${Math.round(home)} s`)
  })
  it('the pier ends in deep water, and is walked on', () => {
    for (const [x, y] of deckOf(STRAND)) assert.ok(open[at(x, y)], `${x},${y}`)
    for (let d = 1; d <= 3; d++) for (let v = -1; v <= 1; v++) for (const [x, y] of [[207 + d, 352 + v], [206 + v, 350 - d], [206 + v, 354 + d]]) assert.equal(shore.kind[at(x, y)], DEEP, `${x},${y}`)
  })
  it('he has come to a landmark three tiles beside it, three and a half above and below it, and to the pier at its end', () => {
    assert.deepEqual(zoneOf('boats'), { x0: 242.5, y0: 161.5, x1: 265.5, y1: 178.5 })
    assert.deepEqual(zoneOf('pier'), { x0: 205.2, y0: 350.2, x1: 208.8, y1: 353.8 })
  })
})
