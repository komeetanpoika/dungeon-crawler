// The strand dressed (renderer/pocket/strand-dress.js): what stands and lies on it, its seven places, and all of
// it together at the six levels of the sea. The land by itself: kaleva-strand-land.test.js, kaleva-strand-heights.test.js;
// the places' own files: kaleva-monument-files.test.js; who has never been there: kaleva-strand-walkers.test.js.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { THINGS, SHADES, FIRE } from '../renderer/data/strand-things.js'
import { RANKS } from '../renderer/data/strand-beds.js'
import { STRAND, W, H, deckOf } from '../renderer/pocket/plan-strand.js'
import { NEVER, LANDS, SHEET, WET, DRY, ROCK } from '../renderer/pocket/strand-land.js'
import { WHAT, STOPS } from '../renderer/pocket/strand-sides.js'
import { layStrandParts, openOver, shownAt, standsAt } from '../renderer/pocket/strand-dress.js'
import { distances } from '../renderer/pocket/maze.js'
import { strandFaults, shoreFaults, straightFaults, dressFaults } from '../tools/pocket/strand-checks.mjs'
import { loadMonuments, loadRocks, loadThings } from '../tools/pocket/monuments.mjs'
import { flood } from '../tools/pocket/maze-checks.mjs'

const LEVELS = [0, 1, 2, 3, 4, 5], PLACES = ['boats', 'whale', 'wreck', 'tower', 'gate', 'rings', 'pier'], at = (x, y) => y * W + x, tileOf = i => [i % W, Math.floor(i / W)]
const given = { monuments: loadMonuments(PLACES), rocks: loadRocks(), things: loadThings() }, strand = layStrandParts(given), { shore, heights } = strand
const plain = id => id.replace(/m$/, ''), sort = id => id.replace(/\d+m?$/, ''), painted = ({ width, pixels }, x, y) => pixels[(y * width + x) * 4 + 3] > 127
// the strand with more things on it, each { id, x, y, from }
const besides = more => { const more1 = { ...strand, things: [...strand.things, ...more] }; return { ...more1, openAt: openOver(more1) } }

describe('the strand dressed', () => {
  test('nothing wrong with the strand', () => assert.deepEqual(strandFaults(strand), []))

  test('worked out once for the same plan', () => {
    assert.ok(layStrandParts(given) === strand)
    assert.ok(strand.openAt(3) === strand.openAt(3))
  })

  test('a way closed by a row of boulders is found', () => {
    // straight across the way to the wreck where that is shortest, from shore to shore (it has no neck a few of them would close)
    const on = strand.openAt(2), way = heights.ways[2], end = way.at(-1), across = d => i => { let a = i, b = i; while (on[a - d]) a -= d; while (on[b + d]) b += d; return { a, b, d, n: (b - a) / d + 1 } }
    const shuts = ({ a, b, d }) => { const o = on.slice(); for (let i = a; i <= b; i += d) o[i] = 0; return !flood(o, W, STRAND.start)[end] }
    const { a, b, d, n } = [...way.map(across(1)), ...way.map(across(W))].sort((p, q) => p.n - q.n).find(shuts), [x, y] = tileOf(a), [u1, v1] = tileOf(b), shut = []
    if (d === 1) for (let u = x; u <= u1; u += 3) shut.push({ id: 'boulder2', x: u, y: y - 1, from: 2 })
    else for (let v = y; v <= v1; v += 2) shut.push({ id: 'boulder3', x: x - 1, y: v - 1, from: 2 })
    assert.ok(n >= 7 && n <= 60, `${n} tiles across at ${x},${y}`)
    const faults = shoreFaults(STRAND, shore, besides(shut).openAt)
    assert.ok(faults.includes('ebb 2: no way to the wreck'), faults.slice(0, 4).join('; '))
  })

  test('a straight border put back is found', () => {
    // twenty tiles of row between dry and wet, on open wet sand
    const bed = shore.bed.slice(), wet = (x, y) => shore.bed[at(x, y)] === WET && shore.step[at(x, y)] <= 5
    let spot = null
    for (let y = 150; y < H - 4 && !spot; y++) for (let x = 0; x < W - 20 && !spot; x++) if (Array.from({ length: 20 }, (_, u) => wet(x + u, y) && wet(x + u, y + 1)).every(Boolean)) spot = [x, y]
    const [x, y] = spot
    for (let u = 0; u < 20; u++) bed[at(x + u, y)] = DRY
    assert.deepEqual(straightFaults(shore), [])
    const faults = straightFaults({ ...shore, bed })
    assert.ok(faults.length >= 1 && faults.every(f => /^ebb \d: (dry and wet|wet and dry) meet in a line of (19|2\d) tiles from \d+,\d+$/.test(f)), faults.join('; '))
  })

  test('what stands wrong is found', () => {
    assert.deepEqual(dressFaults(strand), [])
    const found = (thing, says) => { const faults = dressFaults(besides([thing])), all = faults.join('; '); assert.match(all, says, `${JSON.stringify(thing)}: ${all.slice(0, 300)}`) }
    // before the first headland, where its side comes down
    const [x, y] = tileOf([...strand.painted[5].what].find(([i, dots]) => i > 188 * W && i % W > 200 && i % W < 226 && dots.every(d => d === WHAT.side))[0])
    found({ id: 'boulder1', x, y: y - 1, from: 0 }, new RegExp(`ebb \\d: boulder1 stands on a side, ${x},${y - 1}`))
    found({ id: 'mussels3', x, y, from: 0 }, new RegExp(`ebb \\d: mussels3 lies on a side, ${x},${y}`))
    const [u, v] = tileOf(heights.ways[1][60])
    found({ id: 'boulder2', x: u + 1, y: v, from: shore.step[at(u + 1, v)] }, new RegExp(`boulder2 stands on the way to the whale, ${u + 1},${v}`))
    const bared = shore.step.findIndex((s, i) => s === 3 && [0, 1, 2, W, W + 1, 2 * W, 2 * W + 1].every(d => shore.step[i + d] === 3)), [p, q] = tileOf(bared)
    found({ id: 'juniper5', x: p, y: q, from: 3 }, new RegExp(`juniper5 grows where the sea was, ${p},${q}`))
    const first = strand.things.find(t => sort(t.id) === 'boulder')
    found({ ...first, id: 'crystal1' }, new RegExp(`(${first.id} and crystal1|crystal1 and ${first.id}) on one tile, \\d+,\\d+`))
    found({ id: 'log1', x: p, y: q, from: 1 }, new RegExp(`log1 is there before its ground, ${p},${q}`))
    const water = shore.step.findIndex((s, i) => i > 200 * W && s === NEVER && shore.step[i + 1] === NEVER && shore.step[i + W] === NEVER && shore.step[i + W + 1] === NEVER), [r, s] = tileOf(water)
    found({ id: 'boulder1', x: r, y: s, from: 5 }, new RegExp(`boulder1 stands in the sea, ${r},${s}`))
    // (where the entrance is, set tiles are laid, and what is by the city is the city's)
    for (const [e, f] of [[200, 110], [305, 145], [240, 80]]) found({ id: 'log1', x: e, y: f, from: 0 }, new RegExp(`log1 is in the entrance, ${e},${f}`))
  })

  test('what stops him and what does not', () => {
    // sort by sort: trees and bushes, boulders, standing crystals; not driftwood, mussels, seaweed, worm casts, beach grass, nor crystals lower than a tile
    for (const [id, t] of Object.entries(THINGS)) {
      const holds = ['boulder', 'crystal', 'juniper'].includes(sort(id)) && !['crystal7', 'crystal8'].includes(plain(id))
      assert.equal(t.foot.some(r => r.includes('#')), holds, id)
      // (two tiles wide or more)
      if (sort(id) === 'boulder') assert.ok(t.foot.at(-1).split('.').some(run => run.length >= 2), id)
    }
    const on = LEVELS.map(k => strand.openAt(k)), taken = new Set()
    for (const { id, x, y } of strand.things) THINGS[id].foot.forEach((row, dy) => [...row].forEach((letter, dx) => {
      const i = at(x + dx, y + dy)
      taken.add(i)
      if (letter === '#') assert.ok(on.every(o => !o[i]), `${id} is walked through at ${tileOf(i)}`)
      else if (dy === THINGS[id].h - 1 || THINGS[id].flat) assert.ok(on[5][i], `${id} stops him at ${tileOf(i)}`)
    }))
    // the places by their plans, the rocks by theirs
    for (const { m, x, y } of [...strand.places, ...strand.rocks.map(r => ({ m: r, x: r.x, y: r.y }))]) for (const c of m.cells) { const i = at(x + c.dx, y + c.dy); taken.add(i); if (c.kind === 'stop') assert.ok(on.every(o => !o[i]), `walked through at ${tileOf(i)}`) }
    for (const { id, m, x, y } of strand.places) for (const c of m.cells) if (c.kind === 'open' || (c.kind === 'land' && shore.step[at(x + c.dx, y + c.dy)] <= 5)) assert.ok(on[5][at(x + c.dx, y + c.dy)], `the ${id} stops him at ${x + c.dx},${y + c.dy}`)
    // deep water, but where the pier is; shallow water not
    const deck = new Set(deckOf(STRAND).map(([x, y]) => at(x, y)))
    let banks = 0, sides = 0, shallow = 0
    for (let i = 0; i < W * H; i++) {
      for (const k of LEVELS) assert.ok(!on[k][i] || shore.step[i] <= k || deck.has(i), `over deep water at ${tileOf(i)}`)
      if (deck.has(i)) assert.ok(on.every(o => o[i]), `the pier is shut at ${tileOf(i)}`)
      if (taken.has(i) || shore.step[i] > 5) continue
      // edges and feet of what stands a tile high; low banks not
      const tall = strand.painted[5].tall.get(i), high = tall ? tall.filter(d => d >= STOPS).length : 0
      if (high > 160) { sides++; assert.ok(!on[5][i], `over a side at ${tileOf(i)}`) }
      if (high === 0 && tall?.some(d => d > 0)) { banks++; if (!on[5][i]) assert.fail(`stopped by a low bank at ${tileOf(i)}`) }
      if (shore.bed[i] === SHEET && high === 0) { shallow++; assert.ok(on[5][i], `stopped by shallow water at ${tileOf(i)}`) }
    }
    assert.ok(banks > 500 && sides > 150 && shallow > 1000, `${banks} ${sides} ${shallow}`)
  })

  test('what is tall stands out of the sea before its turn', () => {
    assert.deepEqual([shownAt(50, 1, 1), shownAt(50, 0, 5), shownAt(50, 1, 0), shownAt(90, 2, 0), shownAt(50, 2, 0), shownAt(22, 3, 2)], [0, 0, 22, 62, Infinity, Infinity])
    // how much of one of a place's things is seen at level k, and how high over its foot the lowest of it
    const seen = (id, n, k) => {
      const p = standsAt(strand, k).find(q => q.id === id), { parts: { of, picture }, w } = given.monuments[id]
      let dots = 0, low = 0, foot = 0
      for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) if (of[(y >> 2) * w * 4 + (x >> 2)] === n) { if (painted(picture, x, y)) foot = y; if (p && painted(p.picture, x, y)) { dots++; low = y } }
      return { dots, over: foot - low }
    }
    const ribs = Array.from({ length: 14 }, (_, i) => seen('whale', i + 3, 0))
    assert.ok(ribs.filter(r => r.dots > 0).length >= 10, `${ribs.map(r => r.dots)}`)
    // (a dot or two of foam lies under the cut)
    assert.ok(ribs.every(r => !r.dots || r.over >= 19), `${ribs.map(r => r.over)}`)
    const mast = LEVELS.map(k => seen('wreck', 1, k))
    assert.ok(mast[0].dots > 100 && mast[1].dots > mast[0].dots + 100 && mast[2].dots > mast[1].dots, `${mast.map(m => m.dots)}`)
    assert.ok(mast[0].over >= 59 && mast[1].over >= 19 && mast[2].over === 0)
    // the chest and the barrels are lower than the sea is deep, until their own
    for (const n of [6, 7, 8, 9, 10]) assert.deepEqual([0, 1, 2].map(k => seen('wreck', n, k).dots > 0), [false, false, true], `chest or barrel ${n}`)
    // the pier with its posts stands at every level, the huts' feet do not
    for (const n of [4, 5, 6]) assert.equal(seen('pier', n, 0).dots, seen('pier', n, 5).dots)
    assert.ok(seen('pier', 1, 3).over >= 19 && seen('pier', 1, 4).over === 0)
    // of what lies about: nothing low before its ground is there, and nothing flat
    for (const k of LEVELS) for (const p of standsAt(strand, k)) if (THINGS[p.id]) { assert.ok(!THINGS[p.id].flat); if (p.from > k) assert.ok(THINGS[p.id].h >= 3, `${p.id} at ebb ${k}`) }
    assert.equal(standsAt(strand, 5).filter(p => THINGS[p.id]).length, strand.things.filter(t => !THINGS[t.id].flat).length)
  })

  test('the pier ends in deep water at every level', () => {
    for (let d = 1; d <= 3; d++) for (let v = -1; v <= 1; v++) for (const [x, y] of [[207 + d, 352 + v], [206 + v, 350 - d], [206 + v, 354 + d]]) assert.equal(shore.step[at(x, y)], NEVER, `${x},${y}`)
  })

  test('few of a kind together, and no two alike side by side', () => {
    // as many of each as on the page, within a tenth
    const page = { juniper: 25, boulder: 47, crystal: 107, log: 37 }
    for (const [name, n] of Object.entries(page)) { const here = strand.things.filter(t => sort(t.id) === name).length; assert.ok(Math.abs(here - n) <= n / 10, `${here} of ${name}, ${n} on the page`) }
    const mid = ({ id, x, y }) => [x + THINGS[id].w / 2, y + THINGS[id].h / 2], off = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1])
    const all = [...strand.things, ...strand.seals]   // (the seals move: they are the game's to draw)
    for (const a of all) {
      const near = all.filter(b => b !== a && off(a, b) < 6)
      assert.deepEqual(near.filter(b => plain(b.id) === plain(a.id)), [], `${a.id} at ${a.x},${a.y} twice`)
      const most = sort(a.id) === 'grass' ? 7 : 4, kin = near.filter(b => sort(b.id) === sort(a.id)).length + 1
      assert.ok(kin <= most, `${kin} of ${sort(a.id)} by ${a.x},${a.y}`)
    }
    // each to its country: crystals on the salt, bushes on the dunes and on tops, seals on rock by the water
    const land = t => LANDS[shore.country[at(...mid(t).map(Math.floor))]], share = (name, ...lands) => { const those = all.filter(t => sort(t.id) === name); return those.filter(t => lands.includes(land(t))).length / those.length }
    assert.ok(share('crystal', 'salt') > 0.95 && share('juniper', 'dunes', 'skerry') === 1 && share('mussels', 'flat') === 1 && share('seal', 'skerry') === 1)
    const sea = distances(Uint8Array.from(shore.step, s => (s === NEVER ? 1 : 0)), W)
    assert.ok(strand.seals.length >= 20 && !strand.things.some(t => sort(t.id) === 'seal'))
    for (const t of strand.seals) { const i = at(...mid(t).map(Math.floor)); assert.ok(shore.bed[i] === ROCK && sea[i] <= 8, `a seal at ${t.x},${t.y}: ${RANKS[shore.bed[i]]}, ${sea[i]} tiles from the sea`) }
  })

  test('on their sheet each thing stands in its box with its mirror image beside it, and covers nobody before it', () => {
    const pic = given.things, told = new Uint8Array(pic.width * pic.height)
    const claim = ([c, r], w, h) => { for (let y = r * 16; y < (r + h) * 16; y++) told.fill(1, y * pic.width + c * 16, y * pic.width + (c + w) * 16) }
    for (const [id, { at: [c, r], w, h, foot, flat }] of Object.entries(THINGS)) {
      const dot = (x, y) => painted(pic, c * 16 + x, r * 16 + y)
      claim([c, r], w, h)
      assert.deepEqual([foot.length, ...new Set(foot.map(row => row.length))], [h, w], id)
      if (id.endsWith('m')) {
        const its = THINGS[plain(id)]
        for (let y = 0; y < h * 16; y++) for (let x = 0; x < w * 16; x++) assert.equal(dot(x, y), painted(pic, its.at[0] * 16 + w * 16 - 1 - x, its.at[1] * 16 + y), `${id} ${x},${y}`)
        assert.deepEqual(foot, its.foot.map(row => [...row].reverse().join('')))
      }
      for (let dx = 0; dx < w; dx++) {
        let last = -1, n = 0
        for (let dy = 0; dy < h; dy++) if (foot[dy][dx] === '#') last = dy
        for (let dy = 0; dy < h; dy++) { n = 0; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (dot(dx * 16 + x, dy * 16 + y)) n++; if (foot[dy][dx] === '#') assert.ok(n >= 64, `${id} ${dx},${dy}: stops him with nothing to see there`); if (last >= 0 && dy > last) assert.equal(n, 0, `${id}: painted over whoever stands before it at ${dx},${dy}`) }
        // (he comes up to a tile's lower edge, and his head is 5 dots over that)
        if (last >= 0) for (let y = last * 16 + 11; y < h * 16; y++) for (let x = 0; x < 16; x++) assert.ok(!dot(dx * 16 + x, y), `${id}: over the head of whoever stands before it at ${dx * 16 + x},${y}`)
      }
      if (!flat && foot.some(row => row.includes('#'))) assert.ok(SHADES[w], `${id}: no shade as wide as it`)
    }
    for (const [w, spot] of Object.entries(SHADES)) claim(spot, +w, 1)
    claim(FIRE.at, FIRE.w * FIRE.n, FIRE.h)
    for (let i = 0; i < told.length; i++) if (!told[i]) assert.equal(pic.pixels[i * 4 + 3], 0, `something nobody knows at ${i % pic.width},${Math.floor(i / pic.width)}`)
    assert.deepEqual(Object.keys(THINGS).filter(id => !id.endsWith('m')).reduce((n, id) => ({ ...n, [sort(id)]: (n[sort(id)] ?? 0) + 1 }), {}), { boulder: 8, crystal: 8, juniper: 5, grass: 5, weed: 6, log: 5, mussels: 3, casts: 2, seal: 2 })
  })
})
