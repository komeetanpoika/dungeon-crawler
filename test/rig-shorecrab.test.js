// The shore crab's drawing (renderer/render/monster-rigs/shorecrab.js): two pictures, the pack's own crab and the
// same one with its claws up, and what shows of it in the sand.
import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { schemaErrors, defaultParams } from '../renderer/render/monster-rigs/schema.js'
import { RIG_ID, PARAM_SCHEMA, drawMonster, hitHalf, hitShape, _setSheetImage } from '../renderer/render/monster-rigs/shorecrab.js'
import { recordingCtx, poseOf, STATES } from './helpers/rig-contract.js'
import { makeSoftCanvas } from '../tools/monster-cutter/soft-canvas.js'
import { readPng } from '../tools/png-read.mjs'

const P = defaultParams(PARAM_SCHEMA), S = 32
const file = readPng('renderer/assets/monsters/rantarapu.png'), sheet = { complete: true, naturalWidth: file.width, naturalHeight: file.height, width: file.width, height: file.height, rgba: file.pixels }
const extremes = which => Object.fromEntries(PARAM_SCHEMA.map(p => [p.key, p.type === 'range' ? p[which] : p.default]))
const drawn = (over, state = 'idle') => { const ctx = recordingCtx(); drawMonster(ctx, P, poseOf(state, over), S); return ctx.ops }
const pictures = ops => ops.filter(o => o[0] === 'drawImage')
// the dots a pose leaves on a canvas of 128 by 128, as [x, y] from its middle
function dots(over, state = 'idle') {
  const { ctx, img } = makeSoftCanvas(128, 128), out = []
  ctx.translate(64, 64)
  drawMonster(ctx, P, poseOf(state, over), S)
  for (let i = 3; i < img.rgba.length; i += 4) if (img.rgba[i] > 0) out.push([(i >> 2) % 128 - 64, Math.floor((i >> 2) / 128) - 64])
  return out
}

describe('the shore crab\'s rig', () => {
  afterEach(() => _setSheetImage(null))

  it('has a valid schema and its name, and a body as big as the pack\'s crab', () => {
    assert.deepEqual(schemaErrors(PARAM_SCHEMA), [])
    assert.equal(RIG_ID, 'shorecrab')
    assert.ok(hitHalf(P) >= 8 && hitHalf(P) <= 14)
    assert.equal(hitShape(P).r, 13)
  })

  it('draws in every state with its picture and without, and leaves the canvas as it was', () => {
    for (const img of [null, sheet]) for (const state of STATES) for (const params of [P, extremes('min'), extremes('max')]) for (const over of [{}, { sink: 1 }, { sink: 0.5 }, { claws: 0.5 }, { claws: 1, at: { x: 20, y: -4 } }]) {
      _setSheetImage(img)
      const ctx = recordingCtx()
      drawMonster(ctx, params, poseOf(state, over), S)
      assert.ok(ctx.ops.some(o => o[0] === 'fillRect' || o[0] === 'drawImage'), `${state} ${JSON.stringify(over)}`)
      assert.equal(ctx.ops.filter(o => o[0] === 'save').length, ctx.ops.filter(o => o[0] === 'restore').length)
    }
  })

  it('lies in the sand as nothing but a few bubbles, which rise and burst', () => {
    _setSheetImage(sheet)
    assert.equal(pictures(drawn({ sink: 1 })).length, 0)
    const at = Array.from({ length: 24 }, (_, i) => dots({ sink: 1, t: i / 6 })), sizes = at.map(d => d.length)
    assert.ok(Math.max(...sizes) <= 90 && Math.max(...sizes) >= 12, `${sizes}`)
    assert.ok(new Set(at.map(d => JSON.stringify(d))).size > 8, 'they move')
    assert.ok(at.flat().every(([x, y]) => Math.abs(x) <= 14 && Math.abs(y) <= 14))
  })

  it('comes up out of the sand from its top down, its foot where it stands', () => {
    _setSheetImage(sheet)
    const whole = pictures(drawn({}))[0], half = pictures(drawn({ sink: 0.5 }))[0]
    const [, , , sy, , sh, , dy, , dh] = whole, [, , , hy, , hh, , ey, , eh] = half
    assert.equal(hy, sy)
    assert.ok(hh > sh * 0.4 && hh < sh * 0.6)
    assert.equal(ey + eh, dy + dh, 'the foot')
  })

  it('shows its claws up, the picture\'s second half, foot on foot with the first, and leans to whom it holds', () => {
    _setSheetImage(sheet)
    const [, , sx, sy, sw, sh, , dy, , dh] = pictures(drawn({}))[0], up = pictures(drawn({ claws: 0.5 }))[0], hold = pictures(drawn({ claws: 1, at: { x: 20, y: 0 } }))[0]
    assert.deepEqual([sx, sy, sw, sh], [0, 2, 16, 16])
    assert.deepEqual(up.slice(2, 6), [16, 0, 16, 18])
    assert.equal(up[7] + up[9], dy + dh)
    assert.ok(hold[6] > up[6] + 4, 'nearer to him')
  })

  it('is the pack\'s crab dot for dot, and its claws-up picture has no other colours', () => {
    const old = readPng('renderer/assets/tiles/tile_0110.png'), at = ({ width, pixels }, x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)].join()
    assert.deepEqual([file.width, file.height], [32, 18])
    const colours = new Set(), solid = c => !c.endsWith(',0')
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = at(old, x, y), d = at(file, x, y + 2)
      if (solid(c)) { colours.add(c); assert.equal(d, c, `${x},${y}`) } else assert.ok(!solid(d), `${x},${y}`)
    }
    assert.equal(colours.size, 6)
    for (let y = 0; y < 18; y++) for (let x = 16; x < 32; x++) { const c = at(file, x, y); assert.ok(!solid(c) || colours.has(c), `${x},${y}: ${c}`) }
    for (let x = 0; x < 16; x++) for (const y of [0, 1]) assert.ok(!solid(at(file, x, y)))
  })
})
