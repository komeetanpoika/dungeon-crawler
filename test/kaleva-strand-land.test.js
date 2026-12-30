// The strand's shore at the six levels of the sea (renderer/pocket/strand-land.js), as its
// plan's numbers lay it (plan-strand.js): bare land, before anything stands on it.
import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import { STRAND, ORDER, zoneOf } from '../renderer/pocket/plan-strand.js'
import { layShore, NEVER } from '../renderer/pocket/strand-land.js'
import { band } from '../renderer/pocket/maze.js'
import { RANKS } from '../renderer/data/strand-beds.js'
import { shoreFaults, groundMap } from '../tools/pocket/strand-checks.mjs'
import { longestLevel } from '../tools/pocket/longest-level.mjs'

const LEVELS = [0, 1, 2, 3, 4, 5]
let shore
before(() => { shore = layShore(STRAND) })
// the tiles [x, y] from the strand's first row on for which `is(step, bed)`
const tiles = is => { const out = []; for (let y = 82; y < shore.h; y++) for (let x = 0; x < shore.w; x++) if (is(shore.step[y * shore.w + x], shore.bed[y * shore.w + x])) out.push([x, y]); return out }

describe('the strand: its shore at six levels of the sea', () => {
  it('a band is as wide as its points say, and in between as wide as in between', () => {
    const f = band([0, 0, 4], [10, 0, 2], [10, 10, 2])
    assert.deepEqual([f(0, 3) > 0, f(0, 5) > 0, f(5, 2.9) > 0, f(5, 3.1) > 0, f(11.9, 5) > 0, f(12.1, 5) > 0, f(-3.9, 0) > 0, f(-4.1, 0) > 0], [true, false, true, false, true, false, true, false])
  })
  it('a tile has a ground once it lies dry, and only then', () => {
    assert.equal(tiles((step, bed) => (step === NEVER) !== (bed === RANKS.indexOf('sea'))).length, 0)
    assert.ok(shore.step.every(v => v <= 5 || v === NEVER))
  })
  it('each ebb bares what it bared on the page', () => {
    // (what was walked there, before the headlands stood on it; a tile here and there breaks a straight line)
    LEVELS.map(k => tiles(step => step === k).length).forEach((n, k) => { const page = [10619, 3823, 5191, 5812, 5968, 12526][k]; assert.ok(Math.abs(n - page) <= 25, `ebb ${k}: ${n} tiles, ${page} on the page`) })
    assert.equal(Math.min(...tiles(step => step > 0 && step !== NEVER).map(([, y]) => y)), 163)
  })
  it('nothing is wrong with the ways', () => assert.deepEqual(shoreFaults(STRAND, shore), []))
  it('no ebb touches the entrance', () => {
    const entrance = tiles(() => true).filter(([x, y]) => x >= 170 && x <= 309 && y <= 145), dry = entrance.filter(([x, y]) => shore.step[y * shore.w + x] === 0)
    assert.ok(entrance.every(([x, y]) => [0, NEVER].includes(shore.step[y * shore.w + x])))
    assert.ok(Math.abs(dry.length - 7143) <= 25, `${dry.length} tiles of it are land`)
  })
  it('no two grounds meet in a straight line, at any level', () => {
    for (const k of LEVELS) { const { tiles: n, x, y, grounds } = longestLevel(groundMap(shore, k), { x0: 0, y0: 82, x1: shore.w - 1, y1: shore.h - 1 }); assert.ok(n <= 7, `ebb ${k}: ${grounds} meet in a line of ${n} tiles from ${x},${y}`) }
  })
  it('grass and heather grow only where the sea never was', () => {
    assert.deepEqual(tiles((step, bed) => step > 0 && (RANKS[bed] === 'grass' || RANKS[bed] === 'heath')), [])
  })
  it('an ebb is set off three tiles beside a landmark, three and a half above and below it, and at the end of the pier', () => {
    assert.deepEqual(zoneOf('boats'), { x0: 242.5, y0: 161.5, x1: 265.5, y1: 178.5 })
    assert.deepEqual(zoneOf('pier'), { x0: 205.2, y0: 350.2, x1: 208.8, y1: 353.8 })
    assert.deepEqual(ORDER.slice(0, 4).map(n => zoneOf(n)).filter(z => !(z.x1 > z.x0 && z.y1 > z.y0)), [])
  })
  it('a third ebb with a strip that reaches the pier is found out', () => {
    const plan = { ...STRAND, shore: { ...STRAND.shore, steps: [...STRAND.shore.steps, [3, band([170, 254, 8], [192, 350, 8])]] } }
    assert.match(shoreFaults(plan, layShore(plan)).join('; '), /ebb 3: the pier is in reach .* before its turn/)
  })
})
