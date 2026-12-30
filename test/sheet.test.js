import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawSprite, addSquares, loadPicture } from '../renderer/render/sheet.js'
import { recordingCtx } from './helpers/recording-ctx.js'

test('a square is drawn from its place in the sheet, a picture whole', () => {
  const ctx = recordingCtx(), sprites = {}, sheet = { width: 48, height: 32 }
  assert.equal(addSquares(sprites, sheet, (c, r) => `q_${c}_${r}`), 6)
  drawSprite(ctx, sprites.q_2_1, 100, 50, 32, 32)
  drawSprite(ctx, sheet, 0, 0, 32, 32)
  assert.deepEqual(ctx.ops.map(o => o.a), [[32, 16, 16, 16, 100, 50, 32, 32], [0, 0, 32, 32]])
  assert.ok(ctx.ops.every(o => o.img === sheet))
})

// Images whose decode() answers as told, one answer for each picture asked for.
function images(...answers) {
  const made = []
  const make = () => {
    const ok = answers[made.length]
    const img = { src: '', decode: () => (ok ? Promise.resolve() : Promise.reject(new Error('EncodingError'))) }
    made.push(img)
    return img
  }
  return { make, made }
}

test('a picture that does not come, or not whole, is refused, and can be asked for again', async () => {
  const { make, made } = images(false, false, true)
  await assert.rejects(loadPicture('x.png', make), /no picture: x\.png/)
  assert.equal(made.length, 2, 'asked for twice before it is given up')
  const img = await loadPicture('x.png', make)
  assert.ok(img === made[2])
  assert.deepEqual(made.map(i => i.src), ['x.png', 'x.png', 'x.png'])
})

test('one refusal is not the end of it', async () => {
  const { make, made } = images(false, true)
  assert.ok(await loadPicture('x.png', make) === made[1])
})
