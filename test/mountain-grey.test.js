import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPng } from '../tools/png-read.mjs'
import { isMountainTile, isWarm, grey } from '../tools/grey-mountain-tiles.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')

// The mountains' ground is the grey of their peaks (the user, 2026-12-06: the
// brown floor did not match them). The tools that cut the mountain tiles
// write them brown; tools/grey-mountain-tiles.mjs is to be run after them.
test('no mountain tile is brown: run tools/grey-mountain-tiles.mjs after cutting the tiles anew', () => {
  const files = fs.readdirSync(TILES).filter(f => f.endsWith('.png') && isMountainTile(f))
  assert.ok(files.length > 500, `${files.length} mountain tiles`)
  for (const file of files) {
    const src = readPng(path.join(TILES, file)), n = src.width * src.height, ch = src.pixels.length / n
    let warm = 0
    for (let i = 0; i < n; i++) if ((ch < 4 || src.pixels[i * ch + 3]) && isWarm(src.pixels[i * ch], src.pixels[i * ch + 1], src.pixels[i * ch + 2])) warm++
    assert.equal(warm, 0, `${file} has ${warm} brown pixels`)
  }
})

test('greying keeps a pixel\'s lightness in order and leaves grass and grey alone', () => {
  assert.ok(isWarm(118, 103, 93), 'the old ground')
  assert.ok(!isWarm(132, 198, 105), 'grass')
  assert.ok(!isWarm(...grey(118, 103, 93)), 'a second pass changes nothing')
  const sum = c => c[0] + c[1] + c[2]
  assert.ok(sum(grey(80, 69, 63)) < sum(grey(118, 103, 93)) && sum(grey(118, 103, 93)) < sum(grey(190, 170, 140)))
})
