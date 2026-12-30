// How the lock of the copper bowl is drawn when it is dark
// (renderer/render/lock.js): its three fires, and what glows of itself. When
// each burns and what the night is told: kaleva-bowl.test.js; how a picture
// shines through the night: render-weather.test.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawLockFires, drawLockGlow, lockFlames, lockShine } from '../renderer/render/lock.js'
import { drawEntity, Renderer } from '../renderer/render/canvas.js'
import { BEHIND, seeKey, seeTargets } from '../renderer/render/see-behind.js'
import { makeCampfire } from '../renderer/systems/campfire.js'
import { makeWeatherLayer } from '../renderer/render/weather.js'
import { recordingCtx, fakeCanvas } from './helpers/recording-ctx.js'
import { readPng } from '../tools/png-read.mjs'
import { lightOff, lockPictures } from '../tools/pocket/monuments.mjs'

const S = 32, X = 30, Y = 40   // the door's tile
const ART = { shine: { name: 'shine' }, bloom: { name: 'bloom' }, fire: { name: 'fire' } }
const cam = { camX: 100, camY: 200 }
const lockWith = (a = [0, 0, 0], more = {}) => ({ x: X, y: Y, fires: [[0, -5], [-5, 3], [5, 3]].map(([dx, dy], i) => ({ x: X + dx, y: Y + dy, a: a[i], seen: true })), eagle: Math.min(...a), lights: [], ...more })
const seenMap = () => Array.from({ length: 80 }, () => Array.from({ length: 80 }, () => ({ tile: 1, explored: true, visible: true })))
const pictures = ctx => ctx.ops.filter(o => o.name === 'drawImage')
const night = (over = {}) => ({ dark: 0.85, ambient: [40, 60, 120], t: 0, lights: [], ...over })

test('a fire on a stand is drawn once, over who stands behind it, and fades with the stand', () => {
  // as an entity it is not drawn: a campfire he built is, beside it
  const ground = recordingCtx(), sprites = { prop_campfire: 'LOGS', prop_brazier_lit: 'BRAZIER' }
  drawEntity(ground, { ...makeCampfire(2, 2), brazier: true, stand: 'lock' }, 0, 0, S, sprites)
  assert.deepEqual(ground.ops, [])
  drawEntity(ground, makeCampfire(3, 2), 0, 0, S, sprites)
  assert.equal(pictures(ground).length, 1)
  // two burn, and behind the second somebody stands
  const ctx = recordingCtx(), see = new Map([[seeKey(X + 5, Y + 2), 0.4]])
  drawLockFires(ctx, lockWith([1, 0, 1]), ART, cam, S, see, 0)
  const drawn = pictures(ctx)
  assert.ok(drawn.every(o => o.img === ART.fire))
  assert.deepEqual(drawn.map(o => o.alpha), [1, 1, 0.4, 0.4])
  // the embers of the lit bowl, where the cold one lies: its foot (18, 37) at the stand's tile, 7 art px under the middle
  const foot = (x, y) => [x * S + 16 - 100, y * S + 16 + 14 - 200], [fx, fy] = foot(X, Y - 5)
  assert.deepEqual(drawn[0].a, [0, 11, 36, 9, fx - 36, fy - 52, 72, 18])
  // and the flame out of it, whole, 20 art px over the foot
  assert.deepEqual(drawn[1].a, [36, 0, 26, 34, fx - 26, fy - 40 - 68, 52, 68])
  assert.equal(ctx.globalAlpha, 1)
  // with the clock it flickers, and as it dies it sinks
  const frames = new Set()
  for (let t = 0; t < 1; t += 1 / 60) { const c = recordingCtx(); drawLockFires(c, lockWith([1, 0, 0]), ART, cam, S, null, t); frames.add(pictures(c)[1].a[0]) }
  assert.deepEqual([...frames].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5].map(i => 36 + 26 * i))
  const low = recordingCtx()
  drawLockFires(low, lockWith([0.5, 0, 0]), ART, cam, S, null, 0)
  assert.deepEqual(pictures(low)[1].a.slice(4), [fx - 20, fy - 40 - 34, 40, 34], 'half as high, on the same foot')
  // what he has not seen is not drawn, nor one that has only just caught
  const none = recordingCtx(), unseen = lockWith([1, 1, 1])
  for (const f of unseen.fires) f.seen = false
  drawLockFires(none, unseen, ART, cam, S, null, 0)
  drawLockFires(none, lockWith([0.01, 0, 0]), ART, cam, S, null, 0)
  assert.deepEqual(pictures(none), [])
})

test('whoever stands behind a flame is seen through it and its stand', () => {
  const map = seenMap(), stand = [X, Y - 5], mine = seeKey(X, Y - 6)
  Object.assign(map[Y - 6][X], { over: true, thing: 17, hides: 0xfff0 })
  Object.assign(map[Y + 2][X - 5], { over: true, thing: 18, hides: 0xfff0 })
  const open = (a, dy, dx = 0) => seeTargets(map, [{ px: (stand[0] + dx) * S + 16, py: (stand[1] + dy) * S + 16 }], S, new Map(), lockFlames(lockWith(a), map, S))
  // two tiles north of it the flame is over him, the cold bowl is not
  assert.equal(open([0, 0, 0], -2).size, 0)
  assert.deepEqual([...open([1, 0, 0], -2)], [[mine, BEHIND.opacity]])
  assert.equal(open([0, 1, 1], -2).size, 0, 'another\'s flame')
  assert.equal(open([1, 0, 0], -3.2).size, 0, 'over its tip')
  assert.equal(open([1, 0, 0], -2, 0.8).size, 0, 'beside it')
  assert.equal(open([1, 0, 0], 1).size, 0, 'before it')
  assert.equal(open([0.3, 0, 0], -2).size, 0, 'burnt low it is lower than he')
  const unseen = lockWith([1, 1, 1])
  for (const f of unseen.fires) f.seen = false
  assert.equal(lockFlames(unseen, map, S).length, 0)
})

test('in a whole frame: the fires over the people and under the night, the glow over it', () => {
  const canvas = fakeCanvas()
  Object.assign(canvas, { width: 640, height: 480, offsetWidth: 640, offsetHeight: 480 })
  const { ctx } = canvas, layer = makeWeatherLayer(fakeCanvas)
  const tileLayer = { setScenery() {}, draw() {}, drawOver() { ctx.ops.push({ name: 'tops' }) } }
  const r = new Renderer(canvas, { weatherLayer: layer, tileLayer })
  r.viewW = 640; r.viewH = 480; layer.resize(640, 480)
  const player = { x: X, y: Y, px: X * S + 16, py: Y * S + 16, facing: 'south', invulnTimer: 0, hp: 5, maxHp: 5, inventory: [] }
  const lock = lockWith([1, 0, 0], { lights: [{ px: X * S + 16, py: Y * S + 16, r: 7.4, strength: 0.92, glow: 0, shine: 'lock' }] })
  const state = { map: seenMap(), player, entities: [], projectiles: [], shockwaves: [], hitEffects: [], fireZones: [],
    feedback: { floats: [], bubble: null, banner: null, toasts: [] }, weather: { t: 0, look: night({ lights: lock.lights }) }, lock }
  const frame = () => { ctx.ops.length = 0; r.updateCamera(player, 0); r.render(state, null); return ctx.ops }
  // without the lock's pictures (any other map) nothing of it is drawn
  assert.ok(!frame().some(o => Object.values(ART).includes(o.img)))
  r.lockArt = ART
  const ops = frame(), at = f => ops.findIndex(f)
  const tops = at(o => o.name === 'tops'), fire = at(o => o.img === ART.fire), wash = at(o => o.gco === 'multiply'), light = at(o => o.img === layer.lockLight?.canvas)
  assert.ok(tops >= 0 && tops < fire && fire < wash && wash < light, `${[tops, fire, wash, light]}`)
  assert.ok([layer, layer.night.q].some(l => l.ctx.ops.some(o => o.img === ART.shine && o.gco === 'destination-out')))
  state.lock = null
  assert.ok(!frame().some(o => Object.values(ART).includes(o.img)))
})

// the lock's glow drawn once; `kept`: what is painted of the light it keeps
const glowOf = (look = {}, lock = lockWith(), { map = seenMap(), see = null, layer = makeWeatherLayer(fakeCanvas), at = cam } = {}) => {
  const ctx = recordingCtx()
  drawLockGlow(ctx, lock, ART, at, S, night(look), map, see, layer)
  return { ctx, layer, kept: layer.lockLight?.canvas.ctx.ops ?? [], light: ctx.ops.filter(o => o.name === 'drawImage' && o.img === layer.lockLight?.canvas) }
}
const rounds = ops => ops.filter(o => o.name === 'fillRect' && o.gco === 'lighter')

test('the light of the door and its fires is one picture, kept, and breathes', () => {
  const { light: [light], layer, kept } = glowOf({}, lockWith([1, 0, 0]))
  assert.deepEqual([light.gco, light.alpha], ['lighter', 0.9])
  // where a window px lies on it: it is laid a px to a px
  const { canvas } = layer.lockLight, [x, y] = light.a, on = (px, py) => [px - 100 - x, py - 200 - y]
  assert.equal(light.a.length, 2)
  // the seam's own glow, the picture's pixel (328, 360) on the middle of the door's tile, four art pixels a pixel
  const [bloom] = pictures({ ops: kept }), [sx, sy, sw, sh, ...to] = bloom.a, door = on(X * S + 16, Y * S + 16)
  assert.deepEqual([bloom.img, bloom.gco, bloom.alpha, bloom.smooth], [ART.bloom, 'lighter', 1, true])
  assert.deepEqual(to, [door[0] - 656 + sx * 8, door[1] - 720 + sy * 8, sw * 8, sh * 8])
  // a wide warm light on the door, and one on the fire that burns, at its flame
  const [a, b, ...more] = rounds(kept), flame = on(X * S + 16, (Y - 5) * S + 16 - 30)
  assert.equal(more.length, 0)
  assert.deepEqual(a.a, [door[0] - 192, door[1] - 192, 384, 384])
  assert.deepEqual(b.a, [flame[0] - 5.3 * S, flame[1] - 5.3 * S, 10.6 * S, 10.6 * S])
  assert.deepEqual([a, b].map(o => o.fillStyle.stops), [
    [[0, 'rgba(255,190,90,0.12)'], [1, 'rgba(255,190,90,0)']],
    [[0, 'rgba(255,160,60,0.24)'], [1, 'rgba(255,160,60,0)']],
  ])
  // all of it on the canvas, which is no larger than it has to be
  for (const [x0, y0, w, h] of [to, a.a, b.a]) assert.ok(x0 >= 0 && y0 >= 0 && x0 + w <= canvas.width && y0 + h <= canvas.height, `${[x0, y0, w, h]} on ${[canvas.width, canvas.height]}`)
  assert.ok(canvas.width <= 17 * S && canvas.height <= 18 * S, `${[canvas.width, canvas.height]}`)
  // its strength goes up and down, and with the dark
  const strengths = Array.from({ length: 100 }, (_, i) => glowOf({ t: i / 10 }).light[0].alpha)
  assert.ok(Math.min(...strengths) < 0.81 && Math.max(...strengths) > 0.99 && strengths.every(v => v >= 0.8 && v <= 1))
  assert.equal(glowOf({ dark: 0.425 }).light[0].alpha, 0.45, 'half dark: half as strong')
})

test('the kept light is painted anew when a fire changes or he sees more, and else not', () => {
  const layer = makeWeatherLayer(fakeCanvas), map = seenMap(), paints = () => layer.lockLight.canvas.ctx.ops.filter(o => o.img === ART.bloom).length
  for (const c of map[Y - 9]) c.explored = false
  for (let i = 0; i < 30; i++) glowOf({ t: i / 60 }, lockWith([1, 0, 0]), { map, layer, at: { camX: 100 + i, camY: 200 - i } })
  assert.equal(paints(), 1, 'he walks, it breathes')
  glowOf({}, lockWith([1, 1, 0]), { map, layer })
  assert.equal(paints(), 2, 'another fire')
  // burning down: a step at a time, not every frame
  for (let i = 0; i <= 600; i++) glowOf({}, lockWith([1, 1 - 0.7 * i / 600, 0]), { map, layer })
  assert.ok(paints() > 12 && paints() < 40, `${paints()} times`)
  const n = paints()
  for (const c of map[Y - 9]) c.explored = true
  glowOf({}, lockWith([1, 0.3, 0]), { map, layer })
  assert.equal(paints(), n + 1, 'more seen')
  glowOf({}, lockWith([1, 0.3, 0]), { map: seenMap(), layer })
  assert.equal(paints(), n + 2, 'another map')
})

test('sparks rise out of the seam, the eagle\'s eyes are seen in the dark, a small light plays round each fire', () => {
  const glow = (look, lock) => glowOf(look, lock).ctx
  // the corner of the lock's picture on the screen, its pixel (328, 360) on the middle of the door's tile
  const x0 = X * S + 16 - 656 - 100, y0 = Y * S + 16 - 720 - 200
  // the sparks, an art pixel each, in two colours, and never the same two frames running
  const sparks = ctx => ctx.ops.filter(o => o.name === 'fillRect' && ['#fff6cf', '#ffc04d'].includes(o.fillStyle))
  const now = sparks(glow({ t: 3 }))
  assert.equal(now.length, 34)
  assert.equal(new Set(now.map(o => o.fillStyle)).size, 2)
  for (const o of now) {
    assert.deepEqual(o.a.slice(2), [2, 2])
    assert.ok(Number.isInteger((o.a[0] - x0) / 2) && Number.isInteger((o.a[1] - y0) / 2), 'on the art\'s pixels')
    const dx = (o.a[0] - x0) / 2 - 328, dy = (o.a[1] - y0) / 2 - 360
    assert.ok(Math.abs(dx) <= 66 && dy >= -101 && dy <= 54, `${dx} ${dy}`)
    assert.ok(o.alpha >= 0 && o.alpha <= 0.9)
  }
  assert.notDeepEqual(sparks(glow({ t: 3.1 })).map(o => o.a), now.map(o => o.a))
  // the eyes, on the two halves of its face, and through whoever stands behind it as the stone is
  const eyes = ctx => ctx.ops.filter(o => o.name === 'fillRect' && o.fillStyle === '#ffd46b')
  const e = eyes(glow())
  assert.equal(e.reduce((n, o) => n + o.a[2] * o.a[3] / 4, 0), 10)
  assert.ok(e.every(o => o.alpha === 1 && o.gco === 'source-over'))
  const xs = e.map(o => (o.a[0] - x0) / 2), ys = e.map(o => (o.a[1] - y0) / 2)
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [320, 335, 99, 101])
  const open = glowOf({}, lockWith(), { see: new Map([[seeKey(X, Y - 16), 0.4]]) }).ctx
  assert.ok(eyes(open).every(o => Math.abs(o.alpha - 0.4) < 1e-9))
  // round each fire a small warm halo that flickers
  const halos = ctx => rounds(ctx.ops), at = (t, a = 1) => { const [h] = halos(glow({ t }, lockWith([a, 0, 0]))); return +/,([\d.]+)\)$/.exec(h.fillStyle.stops[0][1])[1] }
  assert.equal(halos(glow()).length, 0)
  const [h] = halos(glow({}, lockWith([1, 0, 0])))
  assert.deepEqual(h.a, [X * S + 16 - 100 - 51.2, (Y - 5) * S + 30 - 200 - 56 - 51.2, 102.4, 102.4])
  const played = Array.from({ length: 120 }, (_, i) => at(i / 60))
  assert.ok(Math.min(...played) > 0.11 && Math.min(...played) < 0.13 && Math.max(...played) > 0.19 && Math.max(...played) < 0.21, `${Math.min(...played)} ${Math.max(...played)}`)
  assert.ok(Math.abs(at(0, 0.5) - at(0) / 2) < 1e-9)
  // by a bolt's light, or by day, no more of it than sparks
  const day = glow({ dark: 0 }, lockWith([1, 1, 1]))
  assert.ok(!pictures(day).length && !eyes(day).length && !halos(day).length && sparks(day).length === 34)
  for (const ctx of [glow({}, lockWith([1, 1, 1])), open, day]) assert.deepEqual([ctx.globalAlpha, ctx.globalCompositeOperation, ctx.imageSmoothingEnabled], [1, 'source-over', false])
})

test('nothing glows where he has not been', () => {
  const map = seenMap(), lock = lockWith([1, 1, 1])
  const draw = () => glowOf({ t: 3 }, lock, { map })
  // the squares of the kept light that are wiped after it is painted, as tiles of the map
  const wiped = ({ kept, light: [l] }) => {
    const last = kept.findLastIndex(o => o.name === 'drawImage' || o.name === 'fillRect'), x0 = (l.a[0] + 100) / S, y0 = (l.a[1] + 200) / S
    return kept.slice(last + 1).filter(o => o.name === 'clearRect').map(({ a: [x, y, w, h] }) => { assert.deepEqual([w, h], [S, S]); return [x0 + x / S, y0 + y / S] })
  }
  assert.deepEqual(wiped(draw()), [], 'all seen')
  // the northern half of the door is still black
  for (let y = 0; y < Y; y++) for (const c of map[y]) c.explored = false
  const got = draw(), out = wiped(got), { width, height } = got.layer.lockLight.canvas, top = Y * S - 200
  const rows = Math.round(Y - (got.light[0].a[1] + 200) / S)
  assert.ok(rows > 0 && rows < height / S)
  assert.equal(out.length, rows * width / S, 'every square north of it')
  assert.ok(out.every(([, y]) => y < Y))
  for (const o of got.ctx.ops) if (o.name === 'fillRect' && ['#fff6cf', '#ffc04d'].includes(o.fillStyle)) assert.ok(o.a[1] >= top, 'no spark over the black')
  assert.ok(!got.ctx.ops.some(o => o.fillStyle === '#ffd46b'), 'nor the eyes')
  // the fire up there is unseen, as the bowl's own rules say: no light of its own, wide or small
  lock.fires[0].seen = false
  const two = draw()
  assert.equal(rounds(two.ctx.ops).length, 2)
  assert.equal(rounds(two.kept).length, 3, 'the door and two fires')
  // none of it seen: nothing at all
  for (const row of map) for (const c of row) c.explored = false
  for (const f of lock.fires) f.seen = false
  assert.equal(draw().ctx.ops.filter(o => o.name === 'drawImage' || o.name === 'fillRect').length, 0)
})

// The three pictures as they are drawn from: whoever draws them anew
// (their maker) hears it here if what they show no longer lies in what is drawn.
test('all that its pictures show lies in the parts of them that are drawn', () => {
  const pic = n => readPng(new URL(`../renderer/assets/kaleva/lock-${n}.png`, import.meta.url).pathname)
  const outside = (p, [sx, sy, sw, sh], shows) => { let n = 0; for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (!(x >= sx && y >= sy && x < sx + sw && y < sy + sh) && shows(p.pixels, (y * p.width + x) * 4)) n++; return n }
  const shine = lockShine(ART), whole = pic('shine'), stage = pic('ground')
  assert.deepEqual([whole.width, whole.height], [stage.width, stage.height])
  assert.equal(outside(whole, [shine.sx, shine.sy, shine.sw, shine.sh], (d, i) => d[i + 3] > 4), 0)
  // and reaches no further from the door's middle than it says
  for (let y = 0; y < whole.height; y++) for (let x = 0; x < whole.width; x++) if (whole.pixels[(y * whole.width + x) * 4 + 3] > 4) assert.ok(Math.hypot(x + 0.5 - shine.x, y + 0.5 - shine.y) <= shine.r * 16)
  const bloom = pic('bloom')
  assert.deepEqual([bloom.width * 4, bloom.height * 4], [stage.width, stage.height])
  assert.equal(outside(bloom, pictures({ ops: glowOf().kept })[0].a.slice(0, 4), (d, i) => d[i] + d[i + 1] + d[i + 2] > 6), 0)
  // the lit bowl differs from the cold stand in its embers alone
  const fire = pic('fire'), stands = pic('stands')
  assert.deepEqual([fire.width, fire.height], [36 + 6 * 26, 40])
  for (const [dx, dy] of [[0, -5], [-5, 3], [5, 3]]) for (let y = 0; y < 40; y++) for (let x = 0; x < 36; x++) {
    const a = (y * fire.width + x) * 4, b = ((360 + 16 * dy + 7 - 37 + y) * stands.width + 328 + 16 * dx - 18 + x) * 4
    if ((y >= 11 && y < 20) || !fire.pixels[a + 3]) continue
    const cold = stands.pixels[b + 3] ? stands : stage
    assert.deepEqual([...fire.pixels.slice(a, a + 4)], [...cold.pixels.slice(b, b + 4)], `${dx},${dy}: ${x} ${y}`)
  }
})

// The light is painted by itself, and some of it is in numbers: whoever paints
// the lock anew hears from `npm run lay-land` what of it was left behind.
test('a lock painted anew and not its light: told, part by part', () => {
  const lock = lockPictures()
  const said = change => lightOff({ ...lock, ...change })
  // a picture with what lies in `box` moved by (dx, dy), and with every pixel there painted over by `paint`
  const box = (cx, cy, r) => ({ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r })
  const redone = (pic, { x0 = 0, y0 = 0, x1 = pic.width, y1 = pic.height } = {}, { dx = 0, dy = 0, paint = c => c } = {}) => {
    const pixels = Uint8Array.from(pic.pixels), at = (x, y) => (y * pic.width + x) * 4
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const [X, Y] = [x - dx, y - dy], from = X >= 0 && Y >= 0 && X < pic.width && Y < pic.height ? at(X, Y) : at(x, y)
      const [r, g, b, a] = pic.pixels.subarray(from, from + 4)
      pixels.set([...paint([r, g, b]), a], at(x, y))
    }
    return { ...pic, pixels }
  }
  const door = /door .*lock-shine\.png.*lock-bloom\.png/, eyes = /eagle's eyes.*render\/lock\.js/, bowl = at => new RegExp(`fire bowl at ${at} .*lock-fire\\.png`)
  const told = (lines, ...want) => {
    assert.equal(lines.length, want.length, lines.join('\n') || 'nothing said')
    want.forEach((w, i) => assert.match(lines[i], w))
  }
  told(said({}))
  // everything a pixel aside
  told(said({ ground: redone(lock.ground, {}, { dx: 1 }), stands: redone(lock.stands, {}, { dx: 1 }) }), door, bowl('20,17'), bowl('15,25'), bowl('25,25'), eyes)
  // the door alone, one bowl alone, the eagle alone
  told(said({ ground: redone(lock.ground, box(328, 360, 60), { dy: 1 }) }), door)
  told(said({ stands: redone(lock.stands, box(328 - 80, 360 + 48, 30), { dy: -2 }) }), bowl('15,25'))
  told(said({ stands: redone(lock.stands, box(328, 100, 30), { dy: 1 }) }), eyes)
  // a bowl in another colour: the embers are drawn with a rim of the old one
  told(said({ stands: redone(lock.stands, box(328 + 80, 360 + 48, 30), { paint: ([r, g, b]) => [b, g, r] }) }), bowl('25,25'))
  // the gold darker or paler, moss on the floor, the ring in another stone: its light fits as before
  told(said({ ground: redone(lock.ground, {}, { paint: c => c.map(v => v * 0.8) }) }))
  told(said({ ground: redone(lock.ground, {}, { paint: c => c.map(v => v * 0.7 + 60) }) }))
  told(said({ ground: redone(lock.ground, { y0: 480 }, { paint: ([r, g, b]) => [r / 2, g, b / 2] }) }))
  told(said({ stands: redone(lock.stands, { y0: 500 }, { paint: ([r, g, b]) => [b, r, g] }) }))
  // a light saved at another size
  told(said({ bloom: { ...lock.bloom, width: 80, height: 352 } }), /lock-bloom\.png is 80 x 352, not 160 x 176/)
})
