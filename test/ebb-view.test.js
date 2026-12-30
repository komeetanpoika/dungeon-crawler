// The ebb as it is drawn (renderer/render/ebb.js), dot by dot, on a small shore made up here:
// the land before and after it, the edge that travels between them, the foam on it, the
// fog that thins, and the pictures it is made of. (When the edge passes: kaleva-ebb.test.js.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEbbView, readyEbb, FOAM } from '../renderer/render/ebb.js'
import { makeTileLayer } from '../renderer/render/tile-layer.js'
import { Renderer } from '../renderer/render/canvas.js'
import { seeKey } from '../renderer/render/see-behind.js'
import { makeTide, workTide, turnTiles, tellViews, seaViews } from '../renderer/pocket/kaleva-tide.js'
import { startEbb, tickEbb, whenOf, fallen } from '../renderer/pocket/kaleva-ebb.js'
import { readGrounds, makePainter } from '../renderer/render/beds.js'
import { takeDirtyTiles } from '../renderer/systems/tile-dirty.js'
import { TILE } from '../renderer/systems/entities.js'
import { rankOf } from '../renderer/data/strand-beds.js'
import { readPng } from '../tools/png-read.mjs'
import { pixelCanvas } from './helpers/pixel-canvas.js'
import { fakeCanvas } from './helpers/recording-ctx.js'
import { paperOf } from './helpers/paper.js'
import { mkHero, mkState } from './helpers/hero-state.js'

const W = 64, H = 48, S = 32, VIEW = { W: 420, H: 300 }, BG = '#0a1208', FOG = 0.65
const canvas = () => pixelCanvas(1, 1)
// a picture a name, every dot of it its own colour; those of what stands up have holes
const SPRITES = new Proxy({}, { get(all, name) {
  if (typeof name !== 'string' || /#|undefined|null/.test(name)) return undefined
  if (all[name]) return all[name]
  let h = 7; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const p = pixelCanvas(16, 16)
  for (let i = 0; i < 256; i++) { const v = Math.imul(h ^ i * 2654435761, 1540483477); p.data.set([v >>> 24, v >>> 16 & 255, (v >>> 8 & 255) % 200, /^(rock|tree|stump)/.test(name) && (i % 16 < 3 || i % 7 === 0) ? 0 : 255], i * 4) }
  return all[name] = p
}, has: () => true })
// The shore: dry down to row 19, the first ebb bares rows 20 to 33, the second the rest. A rock three tiles high
// stands at (20..21, 24..26) in the sea, one more row of it dry after the first. A tree by where he stands.
const ground = (y, k) => (y < 20 ? { skin: 'ow_sand_0', bed: 'dry' } : y < (k ? k > 1 ? 99 : 34 : 20) ? { skin: 'ow_sand_flat', bed: 'wet' } : { skin: `ow_water_${y & 1}`, bed: 'sea' })
function cellAt(x, y, k) {
  const c = { tile: TILE.FLOOR, ...ground(y, k) }
  if (x >= 20 && x < 22 && y >= 24 && y < 27 + Math.min(1, k)) Object.assign(c, { tile: TILE.WALL, thing: 100, overlay: `rock_${x}_${y}` }, y < 26 ? { over: true } : {})
  if (x === 13 && y === 15) Object.assign(c, { tile: TILE.WALL, overlay: 'tree' })
  return c
}
const across = (a, b) => { const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])), l = []; for (let i = 0; i <= n; i++) l.push(Math.round(a[1] + (b[1] - a[1]) * i / n) * W + Math.round(a[0] + (b[0] - a[0]) * i / n)); return l }
function shore({ seen = () => 'lit' } = {}) {
  const map = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => { const s = seen(x, y); return { ...cellAt(x, y, 0), explored: s !== 'unseen', visible: s === 'lit' } }))
  const tides = [1, 2].map(k => {
    const at = [], cells = []
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (JSON.stringify(cellAt(x, y, k)) !== JSON.stringify(cellAt(x, y, k - 1))) { at.push(y * W + x); cells.push(cellAt(x, y, k)) }
    return { at, cell: i => cells[i], *[Symbol.iterator]() { for (let i = 0; i < at.length; i++) yield [at[i], cells[i]] } }
  })
  const zones = [{ x0: 8, y0: 14, x1: 12, y1: 18 }, { x0: 40, y0: 28, x1: 44, y1: 32 }]
  const tide = makeTide({ map, w: W, h: H, tides, place: { ways: [across([10, 17], [40, 30]), across([40, 30], [12, 40])], zones } })
  workTide(tide, Infinity)
  const s = mkState(mkHero({ x: 10, y: 16, px: 10.5 * S, py: 16.5 * S }))
  s.map = map
  return { tide, map, state: s }
}
const sheet = readPng(new URL('../renderer/assets/kaleva/strand-grounds.png', import.meta.url).pathname)
let painter = null
const paint = () => painter ??= makePainter(readGrounds(sheet, paperOf()))
const scene = (over = {}) => ({ sprites: SPRITES, scenery: null, beds: null, w: VIEW.W, h: VIEW.H, ...over })
const camOn = ({ px, py }, v = VIEW) => ({ camX: px - v.W / 2, camY: py - v.H / 2, W: v.W, H: v.H, S, fogAlpha: FOG, bg: BG })
const screen = v => { const c = pixelCanvas(v.W, v.H), g = c.getContext('2d'); g.fillStyle = BG; g.fillRect(0, 0, v.W, v.H); return { c, g } }
// what the usual layer shows of a map, the tops with it
function usual(map, sea, cam, { beds = null, see = null } = {}) {
  const layer = makeTileLayer(canvas), { c, g } = screen(cam)
  layer.setBeds(beds && { paint: beds, field: m => ({ rank: (x, y) => rankOf(m[y]?.[x]), bed: (x, y) => m[y]?.[x]?.bed ?? null, sea, dx: 0, dy: 0 }), key: 0 })
  layer.draw(g, map, SPRITES, S, cam.camX, cam.camY, cam.W, cam.H, FOG)
  layer.drawOver(g, map, SPRITES, S, cam.camX, cam.camY, cam.W, cam.H, FOG, 0, 1, see)
  return c.data
}
function drawn(view, ebb, cam, see = null) { const { c, g } = screen(cam); view.ground(g, ebb, cam); view.tops(g, ebb, cam, see); return c.data }
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 1 || Math.abs(a[i + 1] - b[i + 1]) > 1 || Math.abs(a[i + 2] - b[i + 2]) > 1) n++; return n }
const same = (a, b, what) => { assert.equal(a.length, b.length); assert.equal(differ(a, b), 0, what) }
const isFoam = (d, i) => FOAM.every((v, k) => d[i + k] === v)
const whole = e => e.go + e.rest + e.back
function ready(land, over = {}) { const view = makeEbbView(canvas); view.begin(land.tide, 1, scene(over)); let n = 0; while (!view.work(50)) assert.ok(++n < 4000); return view }
const later = land => { const map = land.map.map(r => r.map(c => ({ ...c }))); for (const [i, cell] of land.tide.tides[0]) Object.assign(map[Math.floor(i / W)][i % W], cell); return map }

test('before the edge moves it draws what the usual picture shows, dot for dot, and so when it is over', () => {
  for (const beds of [null, paint()]) {
    const land = shore({ seen: (x, y) => (x + y < 9 ? 'unseen' : x < 8 ? 'known' : 'lit') }), { tide, map, state } = land
    const view = ready(land, { beds }), ebb = startEbb(state, tide), after = later(land), next = tide.next
    // (he stands off the middle of a dot, and of a pixel)
    for (const [px, py] of [[336, 528], [301, 471.4], [700.5, 850]]) {
      const cam = camOn({ px, py })
      same(drawn(view, { ...ebb, t: 0 }, cam), usual(map, tide.sea, cam, { beds }), `before, from ${px},${py}`)
      same(drawn(view, { ...ebb, t: whole(ebb) }, cam), usual(after, next, cam, { beds }), `after, from ${px},${py}`)
    }
    assert.ok(differ(usual(map, tide.sea, camOn({ px: 700, py: 850 }), { beds }), usual(after, next, camOn({ px: 700, py: 850 }), { beds })) > 20000, 'the two are not the same')
  }
})

test('half way: the old picture on one side of the edge, the new on the other, and only foam between', () => {
  const land = shore(), { tide, map, state } = land, view = ready(land), ebb = startEbb(state, tide), when = whenOf(ebb, tide), cam = camOn({ px: 700, py: 840 })
  const old = usual(map, null, cam), now = usual(later(land), null, cam)
  let edges = 0
  for (const t of [0.8, 1.4, 2, 2.6]) {
    const e = { ...ebb, t }, p = fallen(e), is = drawn(view, e, cam)
    const n = { old: 0, now: 0, foam: 0 }
    for (let y = 1; y < cam.H; y += 2) for (let x = 1; x < cam.W; x += 2) {
      const i = (y * cam.W + x) * 4, tx = Math.floor((x + cam.camX) / S), ty = Math.floor((y + cam.camY) / S), w = when[ty * W + tx]
      const like = d => d[i] === is[i] && d[i + 1] === is[i + 1] && d[i + 2] === is[i + 2]
      if (isFoam(is, i)) { n.foam++; assert.ok(Math.abs(p - w) < 0.2, `foam at ${tx},${ty}, ${t} s`); assert.ok(ty >= 19 && ty <= 34, 'no foam where nothing is bared') ; continue }
      if (like(old) && like(now)) continue
      assert.ok(like(old) || like(now), `${tx},${ty} at ${t} s is neither`)
      if (like(old)) { n.old++; assert.ok(p < w + 0.2, `${tx},${ty} is old yet at ${t} s`) } else { n.now++; assert.ok(p > w - 0.2, `${tx},${ty} is new already at ${t} s`) }
    }
    if (n.old && n.now) { edges++; assert.ok(n.foam > 20 && n.foam < (n.old + n.now) / 8, JSON.stringify(n)) }
  }
  assert.ok(edges >= 2)
})

test('a tall rock is not crossed by the foam behind it', () => {
  const land = shore(), { tide, state } = land, view = ready(land), ebb = startEbb(state, tide), cam = camOn({ px: 21 * S, py: 26 * S })
  let foam = 0
  for (let t = 0; t < ebb.go + 1; t += 0.05) {
    const d = drawn(view, { ...ebb, t }, cam)
    for (let y = 0; y < cam.H; y++) for (let x = 0; x < cam.W; x++) {
      if (!isFoam(d, (y * cam.W + x) * 4)) continue
      foam++
      const X = x + cam.camX, Y = y + cam.camY, tx = Math.floor(X / S), ty = Math.floor(Y / S)
      if (tx < 20 || tx > 21 || ty < 24 || ty > 27) continue
      assert.ok(ty < 26, `foam on the rock's foot at ${t.toFixed(2)} s`)
      assert.equal(SPRITES[`rock_${tx}_${ty}`].pixel(Math.floor(X % S / 2), Math.floor(Y % S / 2))[3], 0, `foam over the rock at ${t.toFixed(2)} s`)
    }
  }
  assert.ok(foam > 500)
})

test('a tree felled after its pictures were begun is felled in both', () => {
  const land = shore(), { tide, map, state } = land, view = ready(land)
  Object.assign(map[15][13], { overlay: 'stump', tile: TILE.FLOOR })
  tellViews(tide, 13, 15)
  let n = 0; while (!view.work(50)) assert.ok(++n < 4000)
  const ebb = startEbb(state, tide), cam = camOn({ px: 13 * S, py: 15 * S })
  same(drawn(view, { ...ebb, t: 0 }, cam), usual(map, null, cam)); same(drawn(view, { ...ebb, t: whole(ebb) }, cam), usual(later(land), null, cam))
  // a cell marked on the strand's map is told to the maps of the ebb (pocket/mouth-session.js), and to them alone
  takeDirtyTiles(seaViews(tide, 1).was)
  tellViews(tide, 3, 4)
  assert.deepEqual([takeDirtyTiles(tide.views.was), takeDirtyTiles(tide.views.will)], [[3, 4], [3, 4]])
})

test('not ready when he comes: it draws what it lacks at once, with no hole', () => {
  const land = shore(), { tide, state } = land, whole = ready(land), bare = makeEbbView(canvas), ebb = startEbb(state, tide)
  bare.begin(tide, 1, scene(), ebb)
  for (const [t, at] of [[0, [336, 528]], [1.5, [700, 800]], [2.9, [1300, 960]]]) same(drawn(bare, { ...ebb, t }, camOn({ px: at[0], py: at[1] })), drawn(whole, { ...ebb, t }, camOn({ px: at[0], py: at[1] })), `at ${t} s`)
  // the pieces come a few ms a call, in the order they will be seen
  const slow = makeEbbView(canvas, () => clock++); let clock = 0, calls = 1, held = 0
  slow.begin(tide, 1, scene({ beds: paint() }), ebb)
  while (!slow.work(3)) { calls++; assert.ok(slow.held() >= held); held = slow.held(); assert.ok(calls < 9000) }
  assert.ok(calls > 20, `${calls} calls`)
})

test('pictures lost, another size of window, a minute away: whole again, and over in its time', () => {
  const land = shore(), { tide, state } = land, view = ready(land), ebb = startEbb(state, tide), at = { ...ebb, t: 1.8 }, cam = camOn({ px: 700, py: 800 })
  const want = drawn(view, at, cam)
  view.lost()
  assert.equal(view.held(), 0)
  same(drawn(view, at, cam), want, 'lost')
  const wide = { W: 700, H: 380 }, big = camOn({ px: 700, py: 800 }, wide)
  view.begin(tide, 1, scene({ w: wide.W, h: wide.H }), ebb)
  const had = view.held()
  assert.ok(had > 0, 'what it has it keeps')
  assert.equal(view.work(0), false)
  let n = 0; while (!view.work(50)) assert.ok(++n < 4000)
  same(drawn(view, at, big), drawn(ready(land, { w: wide.W, h: wide.H }), at, big), 'another size')
  // other tiles, or another look: nothing of the old pictures stays
  view.begin(tide, 1, scene({ sprites: { ...SPRITES } }), ebb)
  assert.equal(view.held(), 0)
})

test('no painter: the plain tiles, the same edge', () => {
  const land = shore(), { tide, state } = land, ebb = startEbb(state, tide), cam = camOn({ px: 700, py: 840 }), e = { ...ebb, t: 1.6 }
  const plain = drawn(ready(land), e, cam), painted = drawn(ready(land, { beds: paint() }), e, cam)
  let foam = 0
  for (let i = 0; i < plain.length; i += 4) { assert.equal(isFoam(plain, i), isFoam(painted, i) && true); if (isFoam(plain, i)) foam++ }
  assert.ok(foam > 100)
})

test('the fog thins out in the first half second and closes in the last', () => {
  const land = shore({ seen: (x, y) => (y > 18 ? 'unseen' : x < 8 ? 'known' : 'lit') }), { tide, map, state } = land, view = ready(land), ebb = startEbb(state, tide), cam = camOn({ px: 336, py: 560 }), end = whole(ebb)
  const clear = shore(), free = ready(clear), other = startEbb(clear.state, clear.tide)
  const off = t => differ(drawn(view, { ...ebb, t }, cam), drawn(free, { ...other, t }, cam))
  assert.ok(off(0) > 40000)
  assert.ok(off(0.25) > 40000)
  for (const t of [0.5, 2, end - 0.5]) assert.equal(off(t), 0, `fog at ${t} s`)
  assert.ok(off(end - 0.25) > 40000)
  same(drawn(view, { ...ebb, t: end }, cam), usual(later(land), null, cam), 'and it is as it was')
  // it closes on what he has seen by then
  for (const row of map) for (const c of row) c.explored = true
  assert.ok(differ(drawn(view, { ...ebb, t: end }, cam), usual(later(land), null, cam)) === 0)
})

test('a top that hides somebody is seen through', () => {
  const land = shore(), { tide, map, state } = land, view = ready(land), ebb = startEbb(state, tide), cam = camOn({ px: 21 * S, py: 26 * S })
  const see = new Map([20, 21].flatMap(x => [24, 25].map(y => [seeKey(x, y), 0.4])))
  same(drawn(view, { ...ebb, t: 0 }, cam, see), usual(map, null, cam, { see }))
  assert.ok(differ(usual(map, null, cam, { see }), usual(map, null, cam)) > 500)
})

test('afterwards its pictures are given back', () => {
  const land = shore(), { tide } = land, view = ready(land)
  assert.ok(view.held() > 6 && view.on(1) && !view.on(2))
  // what the ebb changes nothing of is one picture, not two
  assert.ok(view.held() < 2 * Math.ceil(W / 16) * Math.ceil(H / 16))
  turnTiles(tide, 1); workTide(tide, Infinity)
  view.begin(tide, 2, scene())
  assert.equal(view.held(), 0); assert.ok(view.on(2) && !view.on(1))
  let n = 0; while (!view.work(50)) assert.ok(++n < 4000)
  view.drop()
  assert.ok(view.held() === 0 && !view.on(2) && tide.views === null)
  // begun when its tiles have turned already, there is nothing to show it by
  assert.equal(view.begin(tide, 1, scene()), false)
  assert.equal(view.work(5), false)
})

test('its pictures are begun when the depths of the next sea are known, and there is one', () => {
  const { tide, state } = shore(), view = makeEbbView(canvas), s = scene()
  tide.next = null
  assert.equal(readyEbb(view, tide, null, s), false); assert.ok(!view.on(1), 'the depths first')
  workTide(tide, Infinity)
  let n = 1; while (!readyEbb(view, tide, null, s)) assert.ok(++n < 9000)
  assert.ok(view.on(1) && view.held() > 6 && n > 3, `${n} frames`)
  // it runs, and is over: they are given back, and the next one's begun when its depths are known
  startEbb(state, tide)
  while (state.ebb) { readyEbb(view, tide, state.ebb, s); assert.ok(view.on(1)); tickEbb(state, tide, 1 / 20) }
  assert.equal(readyEbb(view, tide, null, s), false); assert.equal(view.held(), 0)
  workTide(tide, Infinity); readyEbb(view, tide, null, s); assert.ok(view.on(2))
  turnTiles(tide, 2)
  assert.ok(readyEbb(view, tide, null, s), 'after the last there is nothing to wait for'); assert.equal(view.held(), 0)
})

test('pictures begun for one shore are none of another\'s: a new start lets them go, before it has any of its own', () => {
  const old = shore(), { tide } = shore(), view = ready(old)
  assert.ok(view.on(1) && view.on(1, old.tide) && !view.on(1, tide))
  tide.next = null
  assert.equal(readyEbb(view, tide, null, scene()), false)
  assert.equal(view.held(), 0)
})

test('called before anything is ready: when it goes, it goes with its pictures', () => {
  const { tide, state } = shore(), view = makeEbbView(canvas), s = scene()
  tide.next = tide.edge = null
  startEbb(state, tide)
  let frames = 0
  while (!state.ebb.t) { const ready = readyEbb(view, tide, state.ebb, s); assert.ok(tickEbb(state, tide, 0.1, { ready })); assert.ok(++frames < 9) }
  assert.ok(view.on(1))
  drawn(view, state.ebb, camOn({ px: 336, py: 528 }))
  // (and one whose tiles turned with nobody looking is let go by)
  assert.equal(readyEbb(makeEbbView(canvas), tide, state.ebb, s), true)
})

test('in a whole frame its own pictures are drawn in the usual layer\'s place while it runs, and neither before nor after', () => {
  const land = shore(), { tide, map, state: s } = land, view = ready(land), told = []
  for (const k of ['ground', 'tops']) view[k] = () => told.push(k)
  const canvas = Object.assign(fakeCanvas(), { width: 640, height: 480, offsetWidth: 640, offsetHeight: 480 })
  const r = new Renderer(canvas, { tileLayer: { setScenery() {}, setBeds() {}, draw: () => told.push('draw'), drawOver: () => told.push('drawOver') } })
  r.viewW = 640; r.viewH = 480; r.ebbView = view
  const player = { x: 10, y: 16, px: 336, py: 528, facing: 'south', invulnTimer: 0, hp: 5, maxHp: 5, inventory: [] }
  const state = { map, player, entities: [], projectiles: [], shockwaves: [], hitEffects: [], fireZones: [], feedback: { floats: [], bubble: null, banner: null, toasts: [] } }
  const frame = ebb => { told.length = 0; state.ebb = ebb; r.render(state, null); return String(told) }
  assert.equal(frame(null), 'draw,drawOver')
  const ebb = startEbb(s, tide)
  assert.equal(frame(ebb), 'draw,drawOver', 'it does not go yet')
  assert.equal(frame({ ...ebb, t: 1 }), 'ground,tops')
  assert.equal(frame({ ...ebb, t: 1, to: 2 }), 'draw,drawOver', 'it has no pictures of that one')
  assert.equal(frame(null), 'draw,drawOver')
})

// A canvas that gives other pixels back than were drawn, as some browsers' privacy settings have it: all white here.
const liar = () => {
  const c = pixelCanvas(1, 1), g = c.getContext('2d'), lying = Object.create(g)
  lying.getImageData = (...a) => { const d = g.getImageData(...a); d.data.fill(255); return d }
  return { __proto__: c, set width(v) { c.width = v }, get width() { return c.width }, set height(v) { c.height = v }, get height() { return c.height }, getContext: () => lying }
}
test('a browser that gives no true pixels back: the usual picture shows the sea going, every ebb comes, nothing is white', () => {
  const { tide, map, state } = shore(), view = makeEbbView(liar), cam = camOn({ px: 700, py: 840 })
  tide.next = tide.edge = null
  // the Renderer as canvas.js has it, with that view: its pictures are never waited for, and never drawn
  const renderer = { ebbView: view, scenery: null, sprites: SPRITES, viewW: VIEW.W, viewH: VIEW.H }, readyNow = () => Renderer.prototype.readyEbb.call(renderer, tide, state.ebb)
  for (const to of [1, 2]) {
    startEbb(state, tide)
    for (let n = 0; state.ebb; n++) {
      assert.ok(tickEbb(state, tide, 0.1, { ready: readyNow() })); assert.ok(n < 200)
      if (!state.ebb || n % 20 !== 12) continue
      const shown = view?.on(to) ? drawn(view, state.ebb, cam) : usual(map, tide.sea, cam)
      let white = 0
      for (let i = 0; i < shown.length; i += 4) if (shown[i] === 255 && shown[i + 1] === 255 && shown[i + 2] === 255) white++
      assert.ok(white < shown.length / 4 / 20, `ebb ${to}, ${state.ebb.t.toFixed(1)} s: ${white} dots of ${shown.length / 4} are white`)
    }
    assert.equal(tide.level, to)
  }
})

test('its pieces are the usual picture\'s when it is over: handed over one a frame, the same dot for dot, and nothing laid', () => {
  for (const beds of [null, paint()]) {
    const land = shore({ seen: (x, y) => (x < 7 || (x + y) % 23 === 0 ? 'unseen' : 'lit') }), { tide, map, state } = land, view = ready(land, { beds }), ebb = startEbb(state, tide), cam = camOn({ px: 21 * S, py: 26 * S })
    const layer = makeTileLayer(canvas), on = { paint: beds, field: () => null, key: 0 }, box = { x0: 3, y0: 11, x1: 28, y1: 31 }
    layer.setBeds(on)
    turnTiles(tide, 1)
    let n = 1; while (!view.hand(layer, map, S, box)) { n++; assert.ok(n < 40) }
    assert.equal(n, 2 * 2 + 1, 'one a call')
    assert.ok(view.hand(layer, map, S, box))
    const { c, g } = screen(cam), laid = layer.chunks.size
    // (what is laid now would be laid of these)
    const none = new Proxy({}, { get: () => undefined })
    layer.draw(g, map, none, S, cam.camX, cam.camY, cam.W, cam.H, FOG); layer.drawOver(g, map, none, S, cam.camX, cam.camY, cam.W, cam.H, FOG)
    assert.equal(layer.chunks.size, laid)
    same(c.data, usual(map, tide.sea, cam, { beds }))
  }
})
