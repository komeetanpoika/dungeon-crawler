// What moves and what sounds on the strand (renderer/pocket/kaleva-shore.js): the gulls, that fly up before
// whoever comes and settle again behind him; the seals, that slip into the water; the whirl off the pier; the
// fire, the windows and the lamp. Where each of them is, is stored with the land; and a wave is heard that breaks near him. And as they are drawn (renderer/render/shore.js): where he sees them, and nowhere else.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { tickShore } from '../renderer/pocket/kaleva-shore.js'
import { drawShore, drawShoreAir } from '../renderer/render/shore.js'
import { makeKaleva } from '../renderer/pocket/kaleva-session.js'
import { sortWaves, pictureAt, EVERY } from '../renderer/render/waves.js'
import { STRAND } from '../renderer/pocket/plan-strand.js'
import { THINGS, thingSquare } from '../renderer/data/strand-things.js'
import { MONUMENTS } from '../renderer/data/monuments.js'
import { TILE } from '../renderer/systems/entities.js'
import { makeParty, joinMember, leadOf, partyBodies } from '../renderer/systems/party.js'
import { lightSources } from '../renderer/systems/weather.js'
import { RECIPES, falloffGain } from '../renderer/render/audio.js'
import { mkHero, mkState } from './helpers/hero-state.js'
import { recordingCtx } from './helpers/recording-ctx.js'
import { storedLand } from '../tools/pocket/lay-land.mjs'
import { readPng } from '../tools/png-read.mjs'

const S = 32, FRAME = 1 / 60, ART = 16
const ALOFT = 0.6 + 4                         // seconds a flock is up (wilds/city/scene-things.js)
let strand, place
before(() => {
  strand = makeKaleva(storedLand()).regions.strand
  place = strand.place
})

const put = (b, x, y) => { b.x = Math.floor(x + 0.5); b.y = Math.floor(y + 0.5); b.px = (x + 0.5) * S; b.py = (y + 0.5) * S }
const on = (x, y) => { const s = mkState(mkHero()); s.map = strand.map; put(s.player, x, y); return s }
function run(s, seconds, each = () => {}) { for (let i = Math.round(seconds / FRAME); i > 0; i--) { tickShore(s, strand, FRAME); each(s) } }
const cell = (x, y) => strand.map[y]?.[x]
const dry = (x, y) => { const c = cell(x, y); return c?.tile === TILE.FLOOR && !['sea', 'shoal'].includes(c.bed) && !c.over }
const cheb = (a, b, c, d) => Math.max(Math.abs(a - c), Math.abs(b - d))
const heard = (s, name) => s.sfx.cues.filter(c => c.name === name)
const flocksOf = s => s.shore.gulls.fx.flocks
const FAR = [240, 100]                        // in the wood: nothing of the shore is near
const see = (map, x0, y0, x1, y1, seen = true) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (map[y]?.[x]) { map[y][x].visible = seen; map[y][x].explored ||= seen } }

test('gulls stand on open dry ground, all along the strand', () => {
  assert.ok(place.gulls.length >= 12 && place.gulls.length <= 24, `${place.gulls.length} flocks`)
  for (const [x, y] of place.gulls) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) assert.ok(dry(x + u, y + v), `${x},${y}: ${u},${v}`)
  for (const [i, [x, y]] of place.gulls.entries()) for (const [a, b] of place.gulls.slice(i + 1)) assert.ok(Math.hypot(x - a, y - b) >= 18, `${x},${y} and ${a},${b}`)
})

test('gulls stand four together, fly up at 2 tiles and settle 8 tiles off, behind him', () => {
  const far = on(...FAR)
  run(far, FRAME)
  assert.deepEqual(flocksOf(far).map(f => [f.X, f.Y, f.birds, f.state, f.kind]), place.gulls.map(([x, y]) => [x, y, 4, 'settled', 'gull']))
  for (const [n, [x, y]] of place.gulls.entries()) for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const s = on(x + 3 * u, y + 3 * v), me = [x + 2 * u, y + 2 * v], what = `${x},${y} from ${u},${v}`
    run(s, 0.5)
    const f = flocksOf(s)[n]
    assert.equal(f.state, 'settled', `${what}: three tiles off`)
    put(s.player, ...me)
    run(s, 2 * FRAME)
    assert.equal(f.state, 'lifting', what)
    assert.ok(heard(s, 'wings').length === 1 && heard(s, 'gull').length === 1, what)
    run(s, ALOFT + 0.1)
    assert.equal(f.state, 'settled', what)
    assert.ok(dry(f.X, f.Y), `${what}: down on ${f.X},${f.Y}`)
    assert.ok(cheb(f.X, f.Y, ...me) >= 7, `${what}: ${f.X},${f.Y} is by him`)
    const off = Math.hypot(f.X - me[0], f.Y - me[1]), behind = (f.X - me[0]) * u + (f.Y - me[1]) * v
    if (dry(me[0] + 8 * u, me[1] + 8 * v)) assert.ok(off <= 12 && behind > 0, `${what}: ${f.X},${f.Y} is not behind him`)
  }
})

test('two flocks do not come down on one spot, and a helper lifts them too', () => {
  const [[x, y]] = place.gulls, s = on(0, ...FAR)
  s.party = makeParty(s.player); joinMember(s, 'ranged')
  run(s, FRAME)
  const [f, g] = flocksOf(s)
  put(partyBodies(s).find(b => b !== leadOf(s)), x + 1, y)
  run(s, 2 * FRAME)
  assert.equal(f.state, 'lifting')
  // the other sent up from where it would come down beside the first
  put(partyBodies(s).find(b => b !== leadOf(s)), ...FAR)
  g.X = x; g.Y = y
  put(s.player, x - 2, y)
  run(s, ALOFT + 0.2)
  assert.ok(f.state === 'settled' && g.state === 'settled' && Math.hypot(f.X - g.X, f.Y - g.Y) >= 3, `${f.X},${f.Y} and ${g.X},${g.Y}`)
})

test('a seal slips in when he comes within 5 tiles, and is back when he has been 14 away', () => {
  assert.ok(place.seals.length >= 12 && place.seals.length <= 30, `${place.seals.length} seals`)
  // each on a rock, by the deep; none of them is in the land itself
  for (const [id, x, y, wx, wy] of place.seals) {
    const { w, h } = THINGS[id]
    for (let u = 0; u < w; u++) assert.equal(cell(x + u, y + h - 1).bed, 'rock', `${id} on ${x},${y}`)
    for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(['sea', 'shoal'].includes(cell(wx + u, wy + v).bed), `${wx},${wy}`)
    assert.ok(Math.hypot(x + w / 2 - 0.5 - wx, y + h - 1 - wy) <= 9, `${id} on ${x},${y} to ${wx},${wy}`)
  }
  const drawn = new Set(['seal1', 'seal2', 'seal1m', 'seal2m'].flatMap(id => { const { at: [c, r], w, h } = THINGS[id]; return Array.from({ length: w * h }, (_, i) => thingSquare(c + i % w, r + Math.floor(i / w))) }))
  for (const row of strand.map) for (const c of row) assert.ok(!drawn.has(c.overlay) && !drawn.has(c.lies))

  for (const [n, [id, x, y]] of place.seals.entries()) {
    const mx = x + THINGS[id].w / 2 - 0.5, my = y + THINGS[id].h - 1, s = on(mx + 5.5, my)
    run(s, 1)
    const seal = s.shore.seals[n]
    assert.ok(seal.out === 0, 'it lies there')
    put(s.player, mx + 4.9, my)
    run(s, 0.2)
    assert.ok(seal.out > 0 && seal.out < 1, 'on its way')
    run(s, 2.5)
    assert.equal(seal.out, 1)
    put(s.player, mx + 13, my)
    run(s, 4)
    assert.equal(seal.out, 1, 'still under')
    put(s.player, mx + 14.1, my)
    run(s, 4)
    assert.equal(seal.out, 0, 'back')
  }
})

test('the whirl turns, and murmurs within 10 tiles', () => {
  const [x, y] = place.whirl, end = place.points.find(p => p.label === 'pier end')
  const off = Math.hypot(x - end.x, y - end.y)
  assert.ok(off >= 7 && off < 10, `${off} tiles from the end of the pier`)
  // seen from there on every screen: half of it at least on a phone held upright (412 x 915) and on its side
  for (const [w, h] of [[412, 915], [915, 412], [1280, 704]]) {
    let n = 0, all = 0
    for (let v = -3; v <= 3; v += 0.25) for (let u = -5; u <= 5; u += 0.25) if ((u / 4.9) ** 2 + (v / 2.9) ** 2 <= 1) { all++; if (Math.abs(x + u - end.x) <= w / S / 2 && Math.abs(y + v - end.y) <= h / S / 2) n++ }
    assert.ok(n >= all / 2, `${w}x${h}: ${n} of ${all}`)
  }
  // open water under all of it, and a tile round it
  for (let v = -5; v <= 5; v++) for (let u = -7; u <= 7; u++) if ((u / 5.9) ** 2 + (v / 3.9) ** 2 <= 1) assert.ok(cell(x + u, y + v).bed === 'sea' && !cell(x + u, y + v).overlay, `${u},${v}`)
  const s = on(x - 9.9, y)
  run(s, FRAME)
  const a = s.shore.whirl.a
  run(s, 6)
  assert.ok(s.shore.whirl.a > a + 1, 'it turns')
  const near = heard(s, 'whirl-murmur')
  assert.ok(near.length >= 2 && near.length <= 5, `${near.length} in 6 s`)
  assert.ok(near.every(c => Math.floor(c.px / S) === x && Math.floor(c.py / S) === y))
  const t = on(x - 10.2, y)
  run(t, 6)
  assert.equal(heard(t, 'whirl-murmur').length, 0)
  // heard from the end of the pier, louder nearer, and not cut short where it ends
  const { far, dur } = RECIPES['whirl-murmur'], gain = tiles => falloffGain(tiles * S, far)
  assert.ok(gain(off) > 0.15 && gain(6) > gain(8) && gain(8) > gain(10) && gain(10) < 0.2 && gain(12) === 0)
  assert.ok(dur >= 1.5)
})

test('fire, windows and lamp give light at night, as a campfire does', () => {
  const kinds = place.lights.map(l => l[0])
  assert.ok(kinds.includes('fire') && kinds.includes('lamp') && kinds.includes('window'), `${kinds}`)
  const s = on(...FAR)
  run(s, FRAME)
  assert.equal(lightSources(s).length, 0, 'nothing he has not seen shines')
  for (const [, X, Y] of place.lights) see(s.map, X >> 4, Y >> 4, X >> 4, Y >> 4)
  const of = s => lightSources(s).filter(l => !l.grey)
  let least = 1, most = 0
  run(s, 3, () => { const fire = of(s)[kinds.indexOf('fire')].strength; least = Math.min(least, fire); most = Math.max(most, fire) })
  assert.ok(least >= 0.7 && most <= 1 && most - least > 0.05, `the fire flickers, ${least} to ${most}`)
  const lights = of(s)
  assert.equal(lights.length, place.lights.length)
  for (const [i, l] of lights.entries()) {
    const [kind, X, Y] = place.lights[i]
    assert.ok(Math.abs(l.px - X * S / ART) < 2 && Math.abs(l.py - Y * S / ART) < 2, kind)
    assert.ok(l.r >= 2 && l.r <= 7 && l.strength > 0.5, `${kind}: ${l.r} tiles, ${l.strength}`)
  }
  assert.ok(lights[kinds.indexOf('fire')].r > lights[kinds.indexOf('window')].r)
  see(strand.map, 0, 0, strand.w - 1, strand.h - 1, false)
})

test('each light is where its picture has it: a lit pane, the lamp, the basket of the fire', () => {
  const at = { tower: STRAND.places.tower.at, pier: STRAND.pier.at }, over = (id, X, Y) => X >= at[id][0] * ART && Y >= at[id][1] * ART && X < (at[id][0] + MONUMENTS[id].w) * ART && Y < (at[id][1] + MONUMENTS[id].h) * ART
  assert.deepEqual(place.lights.map(([kind, X, Y]) => [kind, Object.keys(at).find(id => over(id, X, Y))]), STRAND.lights.map(([kind, id]) => [kind, id]))
  for (const [kind, X, Y] of place.lights) {
    const id = Object.keys(at).find(id => over(id, X, Y)), stands = readPng(new URL(`../renderer/assets/kaleva/${id}-stands.png`, import.meta.url).pathname), x = X - at[id][0] * ART, y = Y - at[id][1] * ART
    const dot = (x, y) => [...stands.pixels.subarray((y * stands.width + x) * 4, (y * stands.width + x) * 4 + 4)]
    if (kind === 'fire') {
      // (its flame is drawn as it burns: the picture has the basket, and air over it)
      for (let v = 8; v < 30; v++) assert.equal(dot(x, y - v)[3], 0, `the picture has no flame of its own at ${x},${y - v}`)
      assert.ok(Array.from({ length: 12 }, (_, v) => dot(x, y + v)[3]).some(a => a === 255), 'over the basket')
    } else { const [r, g, b, a] = dot(x, y); assert.ok(a === 255 && r > 200 && g > 150 && b < 170, `${kind} at ${x},${y}: ${[r, g, b, a]}`) }
  }
})

test('a wave is heard as it breaks, near a shore that takes waves, one at a time; and none in the wood', () => {
  const [, u, v] = place.waves, x = u / 2, y = v / 2, s = on(x, y)
  let last = -9, n = 0
  run(s, 3 * EVERY, () => {
    const now = heard(s, 'surf')
    if (now.length === n) return
    assert.equal(now.length, ++n)
    const { px, py } = now.at(-1)
    assert.ok(Math.hypot(px / S - 0.5 - x, py / S - 0.5 - y) < 9 && s.shore.t - last > EVERY / 2, `${s.shore.t - last} s after the last`)
    last = s.shore.t
    const all = [], waves = sortWaves(place.waves); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) all.push(...waves.at((x >> 4) + a, (y >> 4) + b) ?? [])
    assert.ok(all.some(([, a, b, late]) => a * S + S / 2 === px && b * S + S / 2 === py && pictureAt(s.shore.t, late) >= 0), 'where one breaks')
  })
  assert.ok(n >= 3 && n <= 4, `${n} in three times ${EVERY} s`)
  const wood = on(...FAR)
  run(wood, 2 * EVERY)
  assert.equal(heard(wood, 'surf').length, 0)
})

test('he leaves the strand: nothing of it is drawn or heard, and a new run begins afresh', () => {
  const [x, y] = place.gulls[0], s = on(x - 2, y)
  run(s, 1)
  assert.notEqual(flocksOf(s)[0].state, 'settled')
  s.sfx.cues.length = 0
  for (let n = 0; n < 180; n++) tickShore(s, null, FRAME)
  assert.ok(s.shore === null && s.sfx.cues.length === 0 && lightSources(s).length === 0)
  put(s.player, ...FAR)
  run(s, FRAME)
  assert.deepEqual(flocksOf(s).map(f => [f.X, f.Y, f.state]), place.gulls.map(([a, b]) => [a, b, 'settled']))
  assert.ok(s.shore.seals.every(b => b.out === 0))
  // and another strand (a new game on the same state) is another shore
  const shore = s.shore
  tickShore(s, { ...strand }, FRAME)
  assert.ok(s.shore !== shore)
})

// ---- drawn ----
const names = ['tf_gull_a', 'tf_gull_b', 'fx_city_gull_fly_0', 'fx_city_gull_fly_1']
const sprites = Object.fromEntries(names.map(n => [n, { name: n, width: 16, height: 16 }]))
for (let r = 0; r < 28; r++) for (let c = 0; c < 32; c++) sprites[thingSquare(c, r)] = { sheet: { name: 'things' }, sx: c * 16, sy: r * 16 }
const camOn = (x, y, more) => ({ camX: x * S - 640, camY: y * S - 352, w: 1280, h: 704, map: strand.map, sprites, ...more })
const ink = (s, x, y, more) => [drawShore, drawShoreAir].map(draw => { const ctx = recordingCtx(); draw(ctx, s.shore, camOn(x, y, more), S); return ctx.ops.filter(o => o.name === 'drawImage' || o.name === 'fillRect') })

test('drawn: birds and seals and the whirl on ground he sees, and on no other', () => {
  const [gx, gy] = place.gulls[0], s = on(gx - 6, gy), { map } = strand
  see(map, 0, 0, strand.w - 1, strand.h - 1, false)
  run(s, FRAME)
  assert.deepEqual(ink(s, gx, gy).map(o => o.length), [0, 0], 'unseen')
  see(map, gx - 5, gy - 5, gx + 5, gy + 5)
  const [low, high] = ink(s, gx, gy)
  assert.equal(low.filter(o => names.includes(o.img?.name)).length, 4, 'four on the ground, under the people')
  assert.equal(high.length, 0)
  put(s.player, gx - 2, gy)
  run(s, 0.5)
  const [none, up] = ink(s, gx, gy)
  assert.ok(!none.some(o => o.img) && up.filter(o => names.includes(o.img?.name)).length === 4, 'in the air, over them')
  see(map, 0, 0, strand.w - 1, strand.h - 1, false)

  const [wx, wy] = place.whirl, w = on(wx - 9, wy)
  run(w, FRAME)
  assert.equal(ink(w, wx, wy)[0].length, 0)
  see(map, wx - 8, wy - 6, wx - 1, wy + 6)
  const half = ink(w, wx, wy)[0]
  assert.ok(half.length > 20 && half.every(o => o.a[0] + o.a[2] <= 640), 'no farther than he sees')
  see(map, wx - 8, wy - 6, wx + 8, wy + 6)
  const whole = ink(w, wx, wy)[0]
  assert.ok(whole.length > half.length && whole.length < 700, `${whole.length} strokes`)
  assert.ok(whole.every(o => o.a[0] >= 640 - 6.5 * S && o.a[0] + o.a[2] <= 640 + 7.5 * S && o.a[1] >= 352 - 4.5 * S && o.a[1] + o.a[3] <= 352 + 5.5 * S))
  see(map, 0, 0, strand.w - 1, strand.h - 1, false)
})

test('drawn: a seal whole where it lies, less of it as it goes under, nothing once it is gone; and the flame in turns', () => {
  const [id, x, y] = place.seals[0], { w, h } = THINGS[id], s = on(...FAR)
  see(strand.map, 0, 0, strand.w - 1, strand.h - 1)
  run(s, FRAME)
  const seal = s.shore.seals[0], area = () => ink(s, x, y)[0].filter(o => o.img?.name === 'things').reduce((sum, o) => sum + o.a.at(-2) * o.a.at(-1), 0)
  s.shore.seals = [seal]
  assert.equal(area(), w * h * S * S)
  seal.out = 0.95
  const late = area()
  assert.ok(late > 0 && late < w * h * S * S * 0.6)
  seal.out = 1
  assert.equal(area(), 0)

  const [, X, Y] = place.lights.find(l => l[0] === 'fire'), frames = new Set()
  run(s, 2, () => { const [, high] = ink(s, X >> 4, Y >> 4); const f = high.filter(o => o.img?.name === 'things'); assert.ok(f.length >= 1); frames.add(f.map(o => o.a.slice(0, 2).join()).join(' ')) })
  assert.ok(frames.size >= 3, `${frames.size} pictures of the flame`)
})
