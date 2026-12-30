// What moves and what sounds in the pike's marsh (renderer/pocket/kaleva-pike.js):
// its shadow goes round the pond and sinks while he is out on the pier; the bell of
// the drowned church tolls for whoever comes by. And the shadow as it is drawn
// (renderer/render/pike.js): on open water alone, where he sees it.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { tickMarsh } from '../renderer/pocket/kaleva-pike.js'
import { drawPike } from '../renderer/render/pike.js'
import { layKaleva } from '../renderer/pocket/kaleva-lay.js'
import { isWaterSkin } from '../renderer/terrain/lib.js'
import { TILE } from '../renderer/systems/entities.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { RECIPES, falloffGain } from '../renderer/render/audio.js'
import { given } from '../tools/pocket/lay-land.mjs'
import { recordingCtx } from './helpers/recording-ctx.js'

const S = 32, FRAME = 1 / 60, ART = 2          // px a tile, seconds a frame, px an art pixel
let map, place, places
before(() => {
  const { deeps } = layKaleva(given())
  ;({ map, place } = deeps.marsh)
  places = Object.fromEntries(Object.entries(deeps).map(([name, d]) => [name, d.place]))
})
const at = label => place.points.find(p => p.label === label)
const cellAt = (px, py) => map[Math.floor(py / S)][Math.floor(px / S)]

const start = (x, y) => ({ map, player: { x, y }, sfx: makeSfx(false), pike: null })
const put = (state, x, y) => { state.player.x = x; state.player.y = y }
function run(state, seconds, each = () => {}) {
  for (let i = Math.round(seconds / FRAME); i > 0; i--) { tickMarsh(state, place, FRAME); each(state) }
}
const tolls = state => state.sfx.cues.filter(c => c.name === 'marsh-bell')
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`)

test('its way lies round the pond: water, two tiles off every bank, and under the pier', () => {
  const { swim } = place, n = swim.length, bank = at('pier bank'), end = at('pier end')
  const mean = i => swim.reduce((sum, c) => sum + c[i], 0) / n, mx = mean(0), my = mean(1)
  assert.ok(n >= 8, `${n} cells`)
  for (const [i, [x, y]] of swim.entries()) {
    const [x2, y2] = swim[(i + 1) % n], r = Math.hypot(x - mx, y - my)
    assert.ok(r > 3.4 && r < 5.7, `${x},${y}: ${r.toFixed(1)} tiles from the middle`)
    assert.ok(Math.hypot(x2 - x, y2 - y) <= 3.5, `${x},${y} to ${x2},${y2}: a ring, closed`)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) assert.ok(isWaterSkin(map[y + dy][x + dx].skin), `${x},${y}: a bank at ${x + dx},${y + dy}`)
  }
  const crosses = swim.filter(([x, y], i) => { const [x2, y2] = swim[(i + 1) % n]; return Math.min(y, y2) <= bank.y && Math.max(y, y2) > bank.y && Math.min(x, x2) >= end.x && Math.max(x, x2) < bank.x })
  assert.equal(crosses.length, 1, 'once under the planks each time round')
  assert.deepEqual(Object.keys(places).filter(name => 'swim' in places[name]), ['marsh'])
})

test('it swims round the pond, a tile a second, and never over land', () => {
  const state = start(400, 240), long = [], way = []
  let was = null, round = 0
  const { swim } = place, mx = S * (swim.reduce((s, c) => s + c[0], 0) / swim.length + 0.5), my = S * (swim.reduce((s, c) => s + c[1], 0) / swim.length + 0.5)
  run(state, 36, ({ pike: { spine, a } }) => {
    assert.equal(a, 1)
    for (const [px, py] of spine) if (!isWaterSkin(cellAt(px, py).skin)) assert.fail(`over land at ${px / S},${py / S}`)
    const [x, y] = spine[0]
    if (was) {
      way.push(Math.hypot(x - was[0], y - was[1]))
      const turn = Math.atan2(y - my, x - mx) - Math.atan2(was[1] - my, was[0] - mx)
      round += turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn
    }
    was = [x, y]
    long.push(spine.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - spine[i][0], p[1] - spine[i][1]), 0) / S)
  })
  near(way.reduce((s, d) => s + d, 0) / S / (way.length * FRAME), 1, 0.08)
  assert.ok(Math.max(...way) < 2 * S * FRAME, `it leaps ${Math.max(...way)} px in a frame`)
  assert.ok(Math.abs(round) > 2 * Math.PI, `${round} round in 36 s`)
  near(Math.min(...long), 6, 0.35)
  near(Math.max(...long), 6, 0.35)
})

test('it sinks when he steps out on the pier and comes back when he leaves', () => {
  const bank = at('pier bank'), end = at('pier end'), state = start(bank.x, bank.y)
  run(state, 1)
  assert.equal(state.pike.a, 1, 'on the bank he sees it')
  put(state, bank.x - 1, bank.y)
  run(state, 0.5)
  near(state.pike.a, 0.5, 0.02)
  run(state, 0.5)
  near(state.pike.a, 0, 1e-9)
  // unseen it goes on swimming, as long as he stands on any of the planks
  const nose = state.pike.spine[0]
  for (let x = bank.x - 1; x >= end.x; x--) { put(state, x, bank.y); run(state, 0.5); assert.equal(state.pike.a, 0, `on the plank at ${x}`) }
  assert.ok(Math.hypot(state.pike.spine[0][0] - nose[0], state.pike.spine[0][1] - nose[1]) > 2 * S)
  put(state, bank.x, bank.y)
  run(state, 1)
  near(state.pike.a, 0.5, 0.02)
  run(state, 1)
  near(state.pike.a, 1, 1e-9)
})

test('the bell tolls once, and again only for someone who has been away', () => {
  const jetty = at('jetty'), bell = at('bell'), state = start(jetty.x + 60, jetty.y)
  const go = d => { put(state, jetty.x + d, jetty.y); run(state, 0.5); return tolls(state).length }
  assert.equal(go(60), 0)
  assert.equal(go(13), 0)
  assert.equal(go(12), 1)
  assert.equal(go(12), 1, 'he stands there')
  assert.equal(go(3), 1, 'he goes nearer')
  assert.equal(go(39), 1)
  assert.equal(go(12), 1, 'he was not away')
  assert.equal(go(40), 1)
  assert.equal(go(12), 2)
  assert.deepEqual(tolls(state)[0], { name: 'marsh-bell', px: bell.x * S + S / 2, py: bell.y * S + S / 2 })
})

test('it is heard wherever it tolls, the church out of sight or not', () => {
  // the farthest from the tower of all who are twelve tiles from the jetty
  const jetty = at('jetty'), bell = at('bell'), far = (12 + Math.hypot(jetty.x - bell.x, jetty.y - bell.y)) * S
  assert.equal(falloffGain(far), 0, 'where another sound is lost')
  assert.ok(falloffGain(far, RECIPES['marsh-bell'].far) >= 0.5)
})

test('he leaves the marsh: no shadow, no bell, and it begins afresh for the next', () => {
  const jetty = at('jetty'), state = start(jetty.x + 12, jetty.y)
  run(state, 1)
  assert.ok(state.pike)
  assert.equal(tolls(state).length, 1)
  tickMarsh(state, null, FRAME)
  assert.equal(state.pike, null)
  assert.equal(tolls(state).length, 1)
  // in the marsh again: the shadow is there at once, and the bell tolls for him again
  run(state, FRAME)
  assert.equal(state.pike.a, 1)
  assert.equal(tolls(state).length, 2)
  // another run knows nothing of this one
  const other = start(jetty.x + 12, jetty.y)
  run(other, FRAME)
  assert.equal(tolls(other).length, 1)
})

// ---- drawn ----
const cam = { camX: 6800, camY: 7200, w: 832, h: 600 }
// what a context was told to paint, as art pixels of the land: each its own strength
function painted(ctx, { camX, camY } = cam) {
  const seen = new Map()
  for (const o of ctx.ops) {
    if (o.name !== 'fillRect') continue
    const [x, y, w, h] = o.a.map((v, i) => (v + [camX, camY, 0, 0][i]) / ART)
    assert.ok([x, y, w, h].every(Number.isInteger) && w > 0 && h > 0, `${o.a}: whole art pixels`)
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) {
      assert.ok(!seen.has(`${c},${r}`), `${c},${r}: painted twice, and darker for it`)
      seen.set(`${c},${r}`, [c, r, o.alpha, o.fillStyle])
    }
  }
  return [...seen.values()]
}
// the pond as he sees it: every cell of it in sight but what `hid` says
const pond = (hid = () => false) => { const seen = []; for (let y = 220; y < 256; y++) { seen[y] = []; for (let x = 205; x < 240; x++) seen[y][x] = { ...map[y][x], explored: true, visible: !hid(x, y) } } return seen }

// open water, twenty tiles a side, and a spine that lies straight in it, its nose to the east
const open = () => Array.from({ length: 20 }, () => Array.from({ length: 20 }, () => ({ skin: 'ow_water_0', tile: TILE.WALL, explored: true, visible: true })))
const straight = () => Array.from({ length: 25 }, (_, i) => [440 - i * 8, 320])

test('it is drawn on open water alone, and not where he does not see', () => {
  const all = pond(), west = pond(x => x < 221), state = start(at('pier bank').x, at('pier bank').y)
  let under = 0
  for (let i = 0; i < 36; i++) {
    run(state, 1)
    const ctx = recordingCtx(), half = recordingCtx()
    drawPike(ctx, state.pike, all, cam, S)
    drawPike(half, state.pike, west, cam, S)
    const pixels = painted(ctx), cellOf = ([x, y]) => [Math.floor(x / 16), Math.floor(y / 16)]
    for (const p of pixels) { const [x, y] = cellOf(p), c = map[y][x]; if (!isWaterSkin(c.skin) || c.tile === TILE.FLOOR) assert.fail(`painted on ${c.overlay ?? c.skin} at ${x},${y}`) }
    // (round it all of it is seen, but where it lies under the planks)
    const planks = state.pike.spine.some(([px, py]) => cellAt(px, py).tile === TILE.FLOOR)
    if (planks) under++
    else assert.ok(pixels.length > 900, `${pixels.length} art pixels`)
    assert.deepEqual(painted(half).map(p => p.slice(0, 2)), pixels.filter(p => cellOf(p)[0] >= 221).map(p => p.slice(0, 2)))
  }
  assert.ok(under > 2, `${under} times under the pier`)
  // gone under, or the pond off the screen: nothing at all is drawn
  for (const [pike, view] of [[{ ...state.pike, a: 0 }, cam], [state.pike, { ...cam, camX: 9000 }], [state.pike, { ...cam, camY: 6000 }]]) {
    const ctx = recordingCtx()
    drawPike(ctx, pike, all, view, S)
    assert.equal(ctx.ops.filter(o => o.name === 'fillRect').length, 0)
  }
})

// (the foot of the landing's crane stands in the water beside the pier, and is painted
// with the ground, not over the people)
test('what a picture has lying on the water is laid over it again', () => {
  const sea = open(), spine = straight(), view = { camX: 0, camY: 0, w: 640, h: 640 }, ctx = recordingCtx()
  sea[9][10] = { ...sea[9][10], lies: 'post' }
  sea[4][10] = { ...sea[4][10], lies: 'far' }
  sea[9][11] = { ...sea[9][11], lies: 'not loaded' }
  drawPike(ctx, { spine, a: 0.5 }, sea, view, S, { post: { sheet: 'landing', sx: 48, sy: 64 }, far: { sheet: 'landing', sx: 0, sy: 0 } })
  const drawn = ctx.ops.filter(o => o.name === 'drawImage')
  assert.deepEqual(drawn.map(o => [o.img, ...o.a]), [['landing', 48, 64, 16, 16, 320, 288, 32, 32]])
  assert.equal(drawn[0].alpha, 1)
  assert.ok(ctx.ops.indexOf(drawn[0]) > ctx.ops.findLastIndex(o => o.name === 'fillRect'))
})

test('as in the picked picture: six tiles long, little over one thick, its tail forked, one flat tone', () => {
  const sea = open(), spine = straight(), view = { camX: 0, camY: 0, w: 640, h: 640 }
  const draw = a => { const ctx = recordingCtx(); drawPike(ctx, { spine, a }, sea, view, S); return painted(ctx, view) }
  const whole = draw(1), xs = whole.map(p => p[0]), column = x => whole.filter(p => p[0] === x).map(p => p[1] - 160).sort((a, b) => a - b)
  near(Math.max(...xs) - Math.min(...xs) + 1, 96, 2)
  // behind the head, between its fins: the thickest of the body
  near(column(220 - Math.round(96 * 0.55)).length, 17, 2)
  // the nose comes to a point; the tail is two lobes with water between them
  assert.ok(column(219).length <= 3)
  const tail = column(220 - 95)
  assert.ok(tail.length >= 2 && !tail.includes(0) && !tail.includes(-1) && tail[0] < -5 && tail.at(-1) > 4, `${tail}`)
  // the same on both sides, and one tone, the fainter the deeper it is
  for (const x of new Set(xs)) { const c = column(x); assert.deepEqual(c, c.map(y => -1 - y).reverse(), `column ${x}`) }
  assert.equal(new Set(whole.map(p => `${p[2]} ${p[3]}`)).size, 1)
  const half = draw(0.5)
  assert.equal(half.length, whole.length)
  near(half[0][2], whole[0][2] / 2, 0.01)
})
