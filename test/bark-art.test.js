// The birch-bark map's picture (renderer/render/bark-art.js) and where it hangs (renderer/render/bark.js,
// renderer/ui/bark-panel.js), on a page made of plain objects.
import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { N, dotOf, stopsOf, citySide, regionSide, onCity, onRegion } from '../renderer/render/bark-art.js'
import { updateBark } from '../renderer/render/bark.js'
import { showBark, hideBark, sideOf } from '../renderer/ui/bark-panel.js'
import { CHAINS } from '../renderer/pocket/kaleva-chain.js'
import { AROUND } from '../renderer/pocket/bark-places.js'
import { REGIONS } from '../renderer/pocket/kaleva.js'
import { STEPS } from '../renderer/pocket/bark.js'

const chainOf = region => [...CHAINS[region].marks.map(([id]) => id), 'end']
const view = (where, seen = [], more = {}) => { const c = chainOf(where), at = c.indexOf(seen.at(-1)); return { where, seen, next: c[Math.min(at + 1, c.length - 1)], won: false, step: 0, dir: 0, wake: undefined, ...more } }
const differ = (a, b) => [...a].flatMap((k, i) => (k === b[i] ? [] : [i]))
const near = (i, [x, y], rx, ry) => Math.abs(i % N - x) <= rx && Math.abs(Math.floor(i / N) - y) <= ry
const dry = () => false

describe('the brown side: a region', () => {
  for (const region of REGIONS) it(`has a sign for each landmark of the ${region}, burnt in where the line has it, clear of the next and of the edge`, () => {
    const c = chainOf(region), stops = stopsOf(region, c.length), bare = regionSide(c, view(region))
    for (const [i, id] of c.entries()) {
      const one = regionSide(c, view(region, [id])), at = stops[i + 1], sign = differ(one, bare).filter(k => near(k, at, 6, 5))
      assert.ok(sign.length > 12, `${id}: ${sign.length} dots`)
      for (const [j, other] of stops.entries()) if (j !== i + 1) assert.ok(Math.abs(at[0] - other[0]) >= 13 || Math.abs(at[1] - other[1]) >= 9, `${id} and stop ${j}`)
      assert.ok(at[0] >= 11 && at[0] <= 68 && at[1] >= 12 && at[1] <= 67, `${id} at ${at}`)
    }
  })

  it('says nothing of what comes after the next: a longer way looks the same but for where its stops are', () => {
    const c = chainOf('marsh'), seen = ['birch'], stops = stopsOf('marsh', c.length), blank = regionSide(c, view('marsh', seen, { next: null }))
    const drawn = differ(regionSide(c, view('marsh', seen)), blank)
    assert.ok(drawn.length > 5)
    assert.ok(drawn.every(k => near(k, stops[2], 5, 5)), 'a ring round the next, and no more')
  })

  it('has the ember on the line between the last and the next, further along with each step, and going home when it is won', () => {
    const c = chainOf('strand'), ground = regionSide(c, view('strand', ['boats'])), stops = stopsOf('strand', c.length)
    const middle = v => { const on = differ(onRegion(ground, c, { ...v, dir: null }, STEPS, 0), ground).map(k => [k % N, Math.floor(k / N)]), low = Math.max(...on.map(p => p[1])); return low - 2 }
    const ys = Array.from({ length: STEPS }, (_, step) => middle(view('strand', ['boats'], { step })))
    assert.ok(ys[0] >= stops[1][1] + 3, `clear of the sign it has left: ${ys[0]}`)
    assert.ok(ys.every((y, i) => !i || y >= ys[i - 1]) && ys.at(-1) > ys[0] && ys.at(-1) < stops[2][1], String(ys))
    const back = Array.from({ length: STEPS }, (_, step) => middle(view('strand', c, { won: true, next: 'home', step })))
    assert.ok(back[0] <= stops.at(-1)[1] - 2, String(back))
    assert.ok(back.every((y, i) => !i || y < back[i - 1]), String(back))
  })

  it('has sparks that blow the way they are told', () => {
    const c = chainOf('mountain'), ground = regionSide(c, view('mountain', ['boulder', 'leaning'])), v = view('mountain', ['boulder', 'leaning'])
    const mean = dir => { const on = [0, 0.3, 0.6, 0.9, 1.2].flatMap(t => differ(onRegion(ground, c, { ...v, dir }, STEPS, t), ground)); return [on.reduce((s, k) => s + k % N, 0) / on.length, on.reduce((s, k) => s + Math.floor(k / N), 0) / on.length] }
    const [from, to] = stopsOf('mountain', c.length).slice(2), at = [0, 1].map(i => from[i] + 0.3 * (to[i] - from[i]))   // (where the ember is)
    for (let dir = 0; dir < 8; dir++) {
      const [x, y] = mean(dir), turn = Math.round(Math.atan2(y - at[1], x - at[0]) / (Math.PI / 4)) & 7
      assert.equal(turn, dir)
    }
  })

  it('has a blue fire by the landmark they would wake at, where the way begins if by none, and none if it burns elsewhere', () => {
    const c = chainOf('mountain'), seen = ['boulder', 'leaning'], stops = stopsOf('mountain', c.length), none = regionSide(c, view('mountain', seen))
    for (const [wake, i] of [['leaning', 2], ['boulder', 1], [null, 0]]) {
      const on = differ(regionSide(c, view('mountain', seen, { wake })), none)
      assert.ok(on.length > 5 && on.every(k => near(k, stops[i], 10, 6)), String(wake))
    }
  })
})

describe('the white side: the city and the country round it', () => {
  it('draws the city larger than the country, north up, and a gate\'s dot in the wall', () => {
    const { walls: w, places: p } = AROUND, [x0, y0] = dotOf(w.x0, w.y0), [x1, y1] = dotOf(w.x1, w.y1)
    assert.ok(x1 - x0 > 30 && y1 - y0 > 28)
    for (const id of ['castle', 'church', 'smithy', 'fountain']) { const [x, y] = dotOf(p[id].x, p[id].y); assert.ok(x > x0 + 3 && x < x1 - 3 && y > y0 + 3 && y < y1 - 3, id) }
    const side = citySide(dry, []), wall = side[y0 * N + x0]
    assert.ok(side[dotOf(p.north.x, p.north.y)[1] * N + dotOf(p.north.x, p.north.y)[0]] !== wall, 'the north gate is open')
    assert.ok(dotOf(191, 60)[1] < dotOf(191, 154)[1])
  })

  it('has a region\'s sign burnt in whole when its guardian is dead, and nothing else changed', () => {
    const before = citySide(dry, [])
    for (const region of REGIONS) {
      const on = differ(citySide(dry, [region]), before)
      assert.ok(on.length > 60 && on.every(k => near(k, AROUND.regions[region].sign, 8, 6)), region)
    }
  })

  it('has the ember where they stand, and their way scorched behind it', () => {
    const side = citySide(dry, []), trail = Array.from({ length: 30 }, (_, i) => [191, 157 + i]), at = { x: 191, y: 186 }
    const bare = differ(onCity(side, at, [], 1), side), with_ = differ(onCity(side, at, trail, 1), side), dot = dotOf(at.x, at.y)
    assert.ok(bare.length && bare.every(k => near(k, dot, 3, 3)))
    assert.ok(with_.length > bare.length + 4)
  })

  it('draws nothing beside the bark', () => {
    const side = citySide(() => true, REGIONS), whole = onCity(side, { x: 0, y: 0 }, [[319, 335]], 0)
    assert.equal(whole.filter(Boolean).length, citySide(dry, []).filter(Boolean).length)
    assert.ok(whole.every(k => k === 0 || k >>> 24 === 255), 'and every dot is a whole colour')
  })
})

describe('where it hangs', () => {
  const canvas = () => ({ hidden: true, width: 300, height: 150, style: {}, puts: 0, addEventListener() {}, getContext() { return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: im => { this.puts++; this.image = im } } } })
  let bark, classes, was
  beforeEach(() => {
    was = { document: globalThis.document, window: globalThis.window, w: globalThis.innerWidth, h: globalThis.innerHeight }
    bark = canvas(); classes = new Set()
    globalThis.document = { getElementById: id => (id === 'bark' ? bark : null), body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } }
  })
  afterEach(() => { hideBark(); updateBark(null, null, null, false); globalThis.document = was.document; globalThis.window = was.window; globalThis.innerWidth = was.w; globalThis.innerHeight = was.h })

  const pocket = { where: 'outside', regions: {}, outside: { map: [] } }, life = { record: { gone: {}, fire: null }, by: new Map(), count: 0 }

  it('shows while there is somebody to show, and is drawn anew only when they step or the ember stirs', () => {
    updateBark(pocket, life, { x: 191, y: 158 }, true, 1)
    assert.deepEqual([bark.hidden, classes.has('has-bark'), bark.width, bark.puts], [false, true, N, 1])
    const [x, y] = dotOf(191, 158), at = (y * N + x) * 4
    assert.deepEqual([...bark.image.data.slice(at, at + 4)], [0xff, 0xb8, 0x3f, 255], 'the ember, red first')
    for (let i = 0; i < 10; i++) updateBark(pocket, life, { x: 191, y: 158 }, true, 1.01 + i / 100)
    assert.equal(bark.puts, 1)
    updateBark(pocket, life, { x: 192, y: 158 }, true, 1.12)
    assert.equal(bark.puts, 2)
    updateBark(pocket, life, { x: 192, y: 158 }, true, 1.3)
    assert.equal(bark.puts, 3)
    updateBark(pocket, life, null, true, 1.4)
    assert.deepEqual([bark.hidden, classes.has('has-bark')], [true, false])
    updateBark(pocket, life, { x: 192, y: 158 }, false, 1.5)
    assert.equal(bark.hidden, true, 'put away by its key')
  })

  it('does not stir on a device set to less motion', () => {
    updateBark(pocket, life, { x: 10, y: 10 }, true, 1, { still: true })
    updateBark(pocket, life, { x: 10, y: 10 }, true, 9, { still: true })
    assert.equal(bark.puts, 1)
  })

  it('is held up in whole dots, however small the screen, and a tap puts it down', () => {
    assert.deepEqual([sideOf(1280, 720), sideOf(844, 390), sideOf(390, 844), sideOf(60, 60)], [640, 240, 320, 80])
    const big = canvas(), line = {}, root = { style: {}, set innerHTML(v) { this.html = v }, querySelector: q => (q === 'canvas' ? big : line) }
    globalThis.document.getElementById = id => (id === 'bark-overlay' ? root : null)
    globalThis.window = { addEventListener() {}, removeEventListener() {} }
    globalThis.innerWidth = 844; globalThis.innerHeight = 390
    let shut = 0
    showBark(() => ({ cells: citySide(dry, []), line: 'Kalevanlinna.' }), { onClose: () => { shut++; hideBark() } })
    assert.deepEqual([root.style.display, big.style.width, line.textContent, big.puts], ['flex', '240px', 'Kalevanlinna.', 1])
    assert.equal(root.onclick ?? null, null, 'the click that ends the tap which lifted it does not put it down')
    root.onpointerdown()
    assert.deepEqual([shut, root.style.display, root.html], [1, 'none', ''])
  })
})
