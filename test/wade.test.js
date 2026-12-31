// Wading through the strand's shallows (systems/wade.js): who wades, how much slower, and what is seen of it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WADE, wades, wadeMul, tickWade, wadeOf } from '../renderer/systems/wade.js'
import { heroMove } from '../renderer/systems/hero-step.js'
import { act } from '../renderer/systems/act.js'
import { makeSfx } from '../renderer/systems/sfx.js'
import { mkHero, mkState } from './helpers/hero-state.js'
import { TILE, makeMonster } from '../renderer/systems/entities.js'
import { drawWading, drawRings, drawDrops } from '../renderer/render/wade.js'
import { recordingCtx } from './helpers/recording-ctx.js'

const S = 32
// a row a string: `.` sand, `~` shallows, `#` deep water
const land = rows => rows.map(row => [...row].map(c => (c === '#' ? { tile: TILE.WALL, bed: 'sea', skin: 'ow_water_0', visible: true } : { tile: TILE.FLOOR, bed: c === '~' ? 'shoal' : 'dry', skin: 'ow_sand_flat', visible: true })))
const body = (type, x, y, more) => ({ type, hp: 5, maxHp: 5, x, y, px: x * S + S / 2, py: y * S + S / 2, ...more })
const strand = (rows, player, entities = []) => ({ map: land(rows), player, entities, pocket: {}, sfx: makeSfx() })

test('whoever stands with the feet in shallow water wades', () => {
  const map = land(['....', '~~~~', '~~~~', '####'])
  assert.equal(wades(map, body('player', 1, 1)), true)
  assert.equal(wades(map, body('player', 1, 0)), false, 'on the sand')
  assert.equal(wades(map, { ...body('player', 1, 0), py: 28 }), true, 'the body on the sand, its feet in the water')
  assert.equal(wades(map, { ...body('player', 1, 2), py: 2 * S + 26 }), true, 'at the edge of the deep')
  assert.equal(wades(land(['..', '..']), body('player', 0, 0)), false)
  assert.equal(wades([[{ tile: TILE.FLOOR }]], body('player', 0, 0)), false, 'a floor that has no ground of its own')
})

test('it slows the party and people, not who lives in the sea nor what flies', () => {
  const map = land(['~~~', '~~~'])
  // (the drowned and the bats as the game makes them: one kind, told apart by the variant)
  const made = variant => { const e = makeMonster(1, 0, variant); return { ...e, px: 48, py: 16 } }
  for (const variant of ['weak', 'medium']) assert.equal(wadeMul(map, made(variant)), 1, `monster, ${variant}`)
  assert.equal(wadeMul(map, made('strong')), WADE, 'a spider')
  for (const type of ['player', 'guard', 'wolf']) assert.equal(wadeMul(map, body(type, 1, 0)), WADE, type)
  for (const type of ['rantarapu', 'mursu', 'norppavahti', 'ikuturso']) assert.equal(wadeMul(map, body(type, 1, 0)), 1, type)
  assert.equal(wadeMul(land(['...']), body('player', 1, 0)), 1)
  assert.ok(WADE >= 0.5 && WADE <= 0.7)
})

test('a sinking in, not a jump: and up again on the sand', () => {
  const hero = body('player', 1, 0), state = strand(['....', '~~~~', '~~~~'], hero)
  tickWade(state, 1 / 60)
  assert.equal(wadeOf(hero), 0)
  Object.assign(hero, body('player', 1, 1))
  tickWade(state, 1 / 60)
  assert.ok(wadeOf(hero) > 0 && wadeOf(hero) < 0.5)
  for (let n = 0; n < 30; n++) tickWade(state, 1 / 60)
  assert.equal(wadeOf(hero), 1)
  Object.assign(hero, body('player', 1, 0))
  for (let n = 0; n < 30; n++) tickWade(state, 1 / 60)
  assert.equal(wadeOf(hero), 0)
})

test('he who comes to the map in the water is in it at once', () => {
  const hero = body('player', 1, 1), state = strand(['~~~~', '~~~~', '~~~~'], hero)
  tickWade(state, 0)
  assert.equal(wadeOf(hero), 1)
})

test('each step throws up drops and a ring, and splashes; one who stands has a ring now and then', () => {
  const hero = body('player', 1, 1, { walkPhase: 0, swayAmp: 1 }), state = strand(['~~~~~~~~', '~~~~~~~~', '~~~~~~~~'], hero)
  tickWade(state, 1 / 60)
  for (let n = 0; n < 40; n++) { hero.px += 1.2; hero.x = Math.floor(hero.px / S); hero.walkPhase += 1.2 / 30 * 2 * Math.PI; tickWade(state, 1 / 60) }
  assert.ok(state.water.drops.length >= 2 && state.water.rings.length >= 1)
  const steps = state.sfx.cues.filter(s => s.name === 'wade').length
  assert.ok(steps >= 2 && steps <= 4, `${steps} splashes for 48 px`)
  for (let n = 0; n < 90; n++) tickWade(state, 1 / 60)
  assert.equal(state.water.drops.length, 0, 'the drops have fallen')
  assert.ok(state.water.rings.length >= 1, 'a ring round who stands')
})

test('less motion asked for: he wades, and nothing flies or spreads', () => {
  const hero = body('player', 1, 1, { walkPhase: 0, swayAmp: 1 }), state = strand(['~~~~~~~~', '~~~~~~~~', '~~~~~~~~'], hero)
  for (let n = 0; n < 60; n++) { hero.px += 1.2; hero.x = Math.floor(hero.px / S); hero.walkPhase += 1.2 / 30 * 2 * Math.PI; tickWade(state, 1 / 60, { still: true }) }
  assert.equal(wadeOf(hero), 1)
  assert.equal(state.water.drops.length + state.water.rings.length, 0)
})

test('off the pocket maps and in a house nobody wades', () => {
  const hero = body('player', 1, 1), state = strand(['~~~~', '~~~~', '~~~~'], hero)
  tickWade(state, 0)
  state.cave = {}
  tickWade(state, 1 / 60)
  assert.equal(state.water, null)
  assert.equal(wadeOf(hero), 0)
})

// how far something goes in half a second, on that ground
const walked = (go, ground) => { const map = land(Array.from({ length: 5 }, () => ground.repeat(9))); return go(map) }
test('the hero walks at six tenths of his speed there', () => {
  const go = map => {
    const hero = mkHero({ x: 1, px: 48 }), state = { ...mkState(hero), map }, input = { move: { x: 1, y: 0 }, facing: 'east' }
    for (let n = 0; n < 30; n++) heroMove(state, hero, input, 1 / 60, { strides: () => 1, darkNow: () => false })
    return hero.px - 48
  }
  const dry = walked(go, '.'), wet = walked(go, '~')
  assert.ok(dry > 50, `${dry} px on the sand`)
  assert.ok(Math.abs(wet / dry - WADE) < 0.02, `${wet} px of ${dry}`)
})
test('and so does a foe, but no crab', () => {
  const go = type => map => {
    const e = { ...body(type, 1, 2), ai: {} }, state = { map, entities: [e], player: body('player', 8, 2) }
    for (let n = 0; n < 30; n++) act(e, state, 1 / 60, { mode: 'patrol', target: { x: 8, y: 2 }, speed: 90 })
    return e.px - 48
  }
  const ratio = type => walked(go(type), '~') / walked(go(type), '.')
  assert.ok(Math.abs(ratio('guard') - WADE) < 0.05, `${ratio('guard')}`)
  assert.equal(ratio('rantarapu'), 1)
})

// ---- the review's findings ----
const WATER = ['~~~~~~~~', '~~~~~~~~', '~~~~~~~~']
test('a blow puts a copy in a foe\'s place, and that one stands as deep', () => {
  const foe = body('guard', 3, 1), state = strand(WATER, body('player', 1, 1), [foe])
  for (let n = 0; n < 30; n++) tickWade(state, 1 / 60)
  assert.equal(wadeOf(foe), 1)
  state.entities = [{ ...foe, hp: 3 }]
  tickWade(state, 1 / 60)
  assert.equal(wadeOf(state.entities[0]), 1)
})
test('a crab under the sand of the shallows stirs nothing up, and does once it is out', () => {
  const crab = body('rantarapu', 3, 1, { sink: 1 }), state = strand(WATER, body('player', 1, 0), [crab])
  const by = e => state.water.rings.filter(r => Math.abs(r.px - e.px) < 8).length
  for (let n = 0; n < 150; n++) { tickWade(state, 1 / 60); assert.equal(by(crab), 0, `frame ${n}`) }
  crab.sink = 0
  let seen = 0
  for (let n = 0; n < 150; n++) { tickWade(state, 1 / 60); seen = Math.max(seen, by(crab)) }
  assert.ok(seen > 0)
})
test('nor does anybody who lies there dying or in a faint', () => {
  for (const more of [{ dying: 0.5 }, { fainted: true, hp: 0 }]) {
    const e = body('guard', 3, 1, more), state = strand(WATER, body('player', 1, 0), [e])
    for (let n = 0; n < 150; n++) { tickWade(state, 1 / 60); assert.equal(state.water.rings.filter(r => Math.abs(r.px - e.px) < 8).length, 0, JSON.stringify(more)) }
  }
})

// somebody whose tile has its corner at (100, 200), drawn as one rect
const drawn = e => { const ctx = recordingCtx(); drawWading(ctx, e, 100, 200, S, () => ctx.fillRect('him')); return ctx.ops }
const deepIn = more => { const e = body('guard', 1, 1, more), state = strand(WATER, body('player', 6, 1), [e]); tickWade(state, 0); return e }
test('who wades is drawn a dot lower and cut off two dots above the feet, with foam where the water is', () => {
  const ops = drawn(deepIn()), at = name => ops.findIndex(o => o.name === name), him = ops.findIndex(o => o.a?.[0] === 'him')
  const [x, y, w, h] = ops[at('rect')].args
  assert.ok(at('clip') > at('rect') && him > at('clip') && ops[at('translate')].args.join() === '0,2', ops.map(o => o.name).join(' '))
  assert.equal(y + h, 200 + 28, 'the cut')
  assert.ok(x <= 100 - 2 * S && x + w >= 100 + 3 * S && h >= 3 * S, 'room for a blade and a hat')
  const foam = ops.slice(him + 1).filter(o => o.name === 'fillRect')
  assert.ok(foam.length >= 2 && foam.every(o => o.a[1] >= 228 && o.a[1] <= 230), JSON.stringify(foam.map(o => o.a)))
})
test('on dry land, under the sand and dying he is drawn as he is', () => {
  for (const e of [body('guard', 1, 1), deepIn({ type: 'rantarapu', sink: 1 }), deepIn({ dying: 0.4 })]) assert.deepEqual(drawn(e).map(o => o.name), ['fillRect'], e.type)
})
test('rings and drops show only where he sees', () => {
  const view = { camX: 0, camY: 0, w: 320, h: 320 }, water = { rings: [{ px: 48, py: 60, t: 0.1, wide: 4 }], drops: [{ px: 48, py: 60, h: 4 }] }
  const dots = map => { const ctx = recordingCtx(); drawRings(ctx, water, view, S, map); const n = ctx.ops.filter(o => o.name === 'fillRect').length; drawDrops(ctx, water, view, S, map); return [n > 0, ctx.ops.filter(o => o.name === 'fillRect').length > n] }
  const map = land(WATER)
  assert.deepEqual(dots(map), [true, true])
  map[1][1].visible = false
  assert.deepEqual(dots(map), [false, false])
})
