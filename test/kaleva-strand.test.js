// The strand dressed (renderer/pocket/strand-dress.js): what stands and lies on it, and its seven places. The land by
// itself: kaleva-strand-land.test.js; the places' own files: kaleva-monument-files.test.js; who has never been there:
// kaleva-strand-walkers.test.js.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { THINGS, SHADES, FIRE } from '../renderer/data/strand-things.js'
import { RANKS } from '../renderer/data/strand-beds.js'
import { STRAND, W, H, deckOf } from '../renderer/pocket/plan-strand.js'
import { DEEP, LAND, LANDS, WET, ROCK } from '../renderer/pocket/strand-land.js'
import { layStrandParts, openOver } from '../renderer/pocket/strand-dress.js'
import { entriesOf } from '../renderer/pocket/life-list.js'
import { LIFE } from '../renderer/data/kaleva-life.js'
import { distances } from '../renderer/pocket/maze.js'
import { strandFaults, wayFaults, dressFaults } from '../tools/pocket/strand-checks.mjs'
import { given } from '../tools/pocket/lay-land.mjs'
import { flood } from '../tools/pocket/maze-checks.mjs'

const at = (x, y) => y * W + x, tileOf = i => [i % W, Math.floor(i / W)]
const files = given(), strand = layStrandParts(files), { shore: { kind, bed, country }, face, ways, open } = strand
const plain = id => id.replace(/m$/, ''), sort = id => id.replace(/\d+m?$/, ''), painted = ({ width, pixels }, x, y) => pixels[(y * width + x) * 4 + 3] > 127
// the strand with more things on it, each { id, x, y }
const besides = more => { const s = { ...strand, things: [...strand.things, ...more] }; return { ...s, open: openOver(s) } }

describe('the strand dressed', () => {
  test('nothing wrong with the strand', () => {
    assert.deepEqual(strandFaults(strand), [])
    assert.deepEqual(strandFaults(layStrandParts({ ...files, strip: files.strips.strand })), [], 'nor with its entrance as it is painted')
  })

  test('worked out once for the same plan', () => {
    const one = layStrandParts(files)
    assert.ok(one === layStrandParts(files) && one.shore === strand.shore && one.things === strand.things)
  })

  test('a way closed by a row of boulders is found', () => {
    // straight across the way to the wreck where that is shortest, from the deep to the deep
    const way = ways[2].slice(30, -30), end = way.at(-1), across = d => i => { let a = i, b = i; while (open[a - d]) a -= d; while (open[b + d]) b += d; return { a, b, d, n: (b - a) / d + 1 } }
    const { a, b, d, n } = [...way.map(across(1)), ...way.map(across(W))].filter(p => p.n >= 7).sort((p, q) => p.n - q.n)[0], [x, y] = tileOf(a), [u1, v1] = tileOf(b), shut = []
    if (d === 1) for (let u = x; u <= u1; u += 3) shut.push({ id: 'boulder2', x: u, y: y - 1 })
    else for (let v = y; v <= v1; v += 2) shut.push({ id: 'boulder3', x: x - 1, y: v - 1 })
    assert.ok(n >= 7 && n <= 80, `${n} tiles across at ${x},${y}`)
    const o = besides(shut), faults = wayFaults(o)
    assert.ok(faults.some(f => /^the way to the wreck is shut or wet/.test(f)), faults.slice(0, 4).join('; '))
    assert.ok(open[end] && flood(open, W, STRAND.start)[end])
  })

  test('what stands wrong is found', () => {
    assert.deepEqual(dressFaults(strand), [])
    const found = (thing, says) => { const all = dressFaults(besides([thing])).join('; '); assert.match(all, says, `${JSON.stringify(thing)}: ${all.slice(0, 300)}`) }
    const { x, y } = strand.cliffs.at(-1)[1]
    found({ id: 'boulder1', x, y: y - 1 }, new RegExp(`boulder1 stands on a cliff's side, ${x},${y - 1}`))
    found({ id: 'mussels3', x, y }, new RegExp(`mussels3 lies on a cliff's side, ${x},${y}`))
    const [u, v] = tileOf(ways[1][60])
    found({ id: 'boulder2', x: u + 1, y: v }, new RegExp(`boulder2 stands on the way to the whale, ${u + 1},${v}`))
    const block = (is, from) => { for (let i = at(0, from); i < W * H - 2 * W; i++) if ([0, 1, W, W + 1].every(d => is(i + d))) return tileOf(i); assert.fail('no such four tiles') }
    const wet = tileOf(bed.findIndex((b, i) => i > at(0, 150) && b === WET && !face[i])), { h } = THINGS.juniper5
    found({ id: 'juniper5', x: wet[0], y: wet[1] - h + 1 }, new RegExp(`juniper5 grows on wet sand, ${wet[0]},${wet[1] - h + 1}`))
    const [r, s] = block(i => kind[i] === DEEP, 200)
    found({ id: 'boulder1', x: r, y: s }, new RegExp(`boulder1 stands in the water, ${r},${s}`))
    const [m, n] = block(i => kind[i] !== DEEP && kind[i] !== LAND, 200)
    found({ id: 'log1', x: m, y: n }, new RegExp(`log1 (lies|stands) in the water, ${m},${n}`))
    const first = strand.things.find(t => sort(t.id) === 'boulder')
    found({ ...first, id: 'crystal1' }, new RegExp(`(${first.id} and crystal1|crystal1 and ${first.id}) on one tile, \\d+,\\d+`))
    // (where the entrance is, set tiles are laid, and what is by the city is the city's)
    for (const [e, f] of [[200, 110], [305, 145], [240, 80]]) found({ id: 'log1', x: e, y: f }, new RegExp(`log1 is in the entrance, ${e},${f}`))
  })

  test('what stops him and what does not', () => {
    // sort by sort: trees and bushes, boulders, standing crystals; not driftwood, mussels, seaweed, worm casts, beach grass, nor crystals lower than a tile
    for (const [id, t] of Object.entries(THINGS)) {
      const holds = ['boulder', 'crystal', 'juniper'].includes(sort(id)) && !['crystal7', 'crystal8'].includes(plain(id))
      assert.equal(t.foot.some(r => r.includes('#')), holds, id)
      // (two tiles wide or more)
      if (sort(id) === 'boulder') assert.ok(t.foot.at(-1).split('.').some(run => run.length >= 2), id)
    }
    const taken = new Set()
    for (const { id, x, y } of strand.things) THINGS[id].foot.forEach((row, dy) => [...row].forEach((letter, dx) => {
      const i = at(x + dx, y + dy)
      taken.add(i)
      if (letter === '#') assert.ok(!open[i], `${id} is walked through at ${tileOf(i)}`)
      else if (dy === THINGS[id].h - 1 || THINGS[id].flat) assert.ok(open[i], `${id} stops him at ${tileOf(i)}`)
    }))
    // the places by their plans, the rocks by theirs
    for (const { m, x, y } of [...strand.places, ...strand.rocks.map(r => ({ m: r, x: r.x, y: r.y }))]) for (const c of m.cells) { const i = at(x + c.dx, y + c.dy); taken.add(i); if (c.kind === 'stop') assert.ok(!open[i], `walked through at ${tileOf(i)}`) }
    for (const { id, m, x, y } of strand.places) for (const c of m.cells) if (c.kind === 'open' || (c.kind === 'land' && kind[at(x + c.dx, y + c.dy)] === LAND)) assert.ok(open[at(x + c.dx, y + c.dy)], `the ${id} stops him at ${x + c.dx},${y + c.dy}`)
    // deep water, but where the pier is, and a cliff's side; shallow water not, but where nobody gets to it
    const deck = new Set(deckOf(STRAND).map(([x, y]) => at(x, y)))
    let shoal = 0, shut = 0
    for (let i = at(0, 146); i < W * H; i++) {
      if (taken.has(i) && !deck.has(i)) continue
      if (deck.has(i)) assert.ok(open[i], `the pier is shut at ${tileOf(i)}`)
      else if (kind[i] === DEEP || face[i]) assert.ok(!open[i], `over ${face[i] ? 'a side' : 'the deep'} at ${tileOf(i)}`)
      else if (open[i]) shoal++; else shut++
    }
    assert.ok(shoal > 25000 && shut < 150, `${shoal} tiles walked on, ${shut} out of reach`)
  })

  test('few of a kind together, and no two alike side by side', () => {
    // as many of each as the plan asks for, or nearly
    for (const name of ['juniper', 'boulder', 'crystal', 'log']) {
      const asked = STRAND.gathered.filter(g => sort(g.first[0]) === name).reduce((n, g) => n + g.n, 0), here = strand.things.filter(t => sort(t.id) === name).length
      assert.ok(here <= asked && here >= asked * 0.6, `${here} of ${name}, ${asked} asked for`)
    }
    const mid = ({ id, x, y }) => [x + THINGS[id].w / 2, y + THINGS[id].h / 2], off = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1])
    const all = [...strand.things, ...strand.seals]   // (the seals move: they are the game's to draw)
    for (const a of all) {
      const near = all.filter(b => b !== a && off(a, b) < 6)
      assert.deepEqual(near.filter(b => plain(b.id) === plain(a.id)), [], `${a.id} at ${a.x},${a.y} twice`)
      const most = sort(a.id) === 'grass' ? 7 : 4, kin = near.filter(b => sort(b.id) === sort(a.id)).length + 1
      assert.ok(kin <= most, `${kin} of ${sort(a.id)} by ${a.x},${a.y}`)
    }
    // each to its country: crystals on the salt, bushes on the dunes and on rock, seals on rock by the water
    const land = t => LANDS[country[at(...mid(t).map(Math.floor))]], share = (name, ...lands) => { const those = all.filter(t => sort(t.id) === name); return those.filter(t => lands.includes(land(t))).length / those.length }
    assert.ok(share('crystal', 'salt') > 0.95 && share('juniper', 'dunes', 'skerry') === 1 && share('mussels', 'flat') === 1 && share('seal', 'skerry') === 1)
    const sea = distances(Uint8Array.from(kind, v => (v === LAND ? 0 : 1)), W)
    assert.ok(strand.seals.length >= 12 && !strand.things.some(t => sort(t.id) === 'seal'), `${strand.seals.length} seals`)
    for (const t of strand.seals) { const i = at(...mid(t).map(Math.floor)); assert.ok(bed[i] === ROCK && sea[i] <= 8, `a seal at ${t.x},${t.y}: ${RANKS[bed[i]]}, ${sea[i]} tiles from the water`) }
  })

  test('nothing lies or stands about where somebody of its life has a post, goes by, or has laid something', () => {
    const boxes = [...strand.things, ...strand.seals].map(({ id, x, y }) => ({ id, x, y, w: THINGS[id].w, h: THINGS[id].h }))
    const posts = [...entriesOf('strand').map(e => [e.name, e.x, e.y]), ...LIFE.strand.places.flatMap(p => [[p.id, ...p.stand], ...(p.round ?? []).map(([x, y]) => [`${p.id}'s round`, x, y])])]
    assert.ok(posts.length > 80, `${posts.length}`)
    for (const [name, x, y] of posts) for (const b of boxes) assert.ok(x < b.x - 1 || x > b.x + b.w || y < b.y - 1 || y > b.y + b.h, `${b.id} on ${name} at ${x},${y}`)
  })

  test('on their sheet each thing stands in its box with its mirror image beside it, and covers nobody before it', () => {
    const pic = files.things, told = new Uint8Array(pic.width * pic.height)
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
