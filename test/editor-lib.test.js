import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { SIZE, idx, wrapIndex, sanitizeTileName, floodFill, rgbaToHex, hexToRgba, toneTile }
  from '../tools/tile-editor/lib.js'
import { namesOf } from '../tools/tile-editor/redraw.js'
import { sceneryOf } from '../renderer/scenery/place.js'
import { LOOKS, DEFAULT_LOOK } from '../renderer/data/scenery.js'
import { coloursOf } from '../renderer/data/kaleva-tones.js'
import { readPng } from '../tools/png-read.mjs'
import { pixelCanvas } from './helpers/pixel-canvas.js'

describe('wrapIndex', () => {
  it('wraps negatives', () => assert.equal(wrapIndex(-1), 15))
  it('wraps overflow', () => assert.equal(wrapIndex(16), 0))
  it('passes through in-range values', () => assert.equal(wrapIndex(7), 7))
})

describe('sanitizeTileName', () => {
  it('prefixes custom_ and lowercases', () =>
    assert.equal(sanitizeTileName('Moss Floor!'), 'custom_moss_floor'))
  it('does not double the prefix', () =>
    assert.equal(sanitizeTileName('custom_moss'), 'custom_moss'))
  it('returns null for empty/invalid input', () => {
    assert.equal(sanitizeTileName(''), null)
    assert.equal(sanitizeTileName('!!!'), null)
  })
})

describe('floodFill', () => {
  function grid(fillWith = null) { return new Array(SIZE * SIZE).fill(fillWith) }

  it('fills a contiguous region only', () => {
    const g = grid('#ffffffff')
    g[idx(0, 0)] = null  // isolated transparent pixel
    const out = floodFill(g, 0, 0, '#ff0000ff', false)
    assert.equal(out[idx(0, 0)], '#ff0000ff')
    assert.equal(out[idx(1, 0)], '#ffffffff')
  })
  it('does not cross the edge without wrap', () => {
    const g = grid()
    for (let y = 0; y < SIZE; y++) { g[idx(0, y)] = 'a'; g[idx(15, y)] = 'a' }
    const out = floodFill(g, 0, 0, 'b', false)
    assert.equal(out[idx(0, 8)], 'b')    // same column filled
    assert.equal(out[idx(15, 8)], 'a')   // opposite column untouched
  })
  it('crosses the edge with wrap', () => {
    const g = grid()
    for (let y = 0; y < SIZE; y++) { g[idx(0, y)] = 'a'; g[idx(15, y)] = 'a' }
    const out = floodFill(g, 0, 0, 'b', true)
    assert.equal(out[idx(15, 8)], 'b')   // reached via x: 0 → -1 ≡ 15
  })
  it('no-ops when target equals fill color', () => {
    const g = grid('x')
    assert.deepEqual(floodFill(g, 3, 3, 'x', false), g)
  })
})

describe('hex/rgba conversion', () => {
  it('round-trips', () => {
    assert.equal(rgbaToHex(90, 90, 114, 255), '#5a5a72ff')
    assert.deepEqual(hexToRgba('#5a5a72ff'), [90, 90, 114, 255])
  })
  it('hexToRgba defaults alpha to 255 for 6-digit hex', () =>
    assert.deepEqual(hexToRgba('#5a5a72'), [90, 90, 114, 255]))
})

describe('ground in other colours (moss, peat)', () => {
  const tile = name => { const { width, height, pixels } = readPng(fileURLToPath(new URL(`../renderer/assets/tiles/${name}.png`, import.meta.url))); return { width, height, data: pixels } }
  it('is drawn by a picture of its own: the plain tile in the tone\'s colours', () => {
    for (const [name, skin, tone] of [['ow_dirt_2~p', 'ow_dirt_2', 'p'], ['ow_grass_0~m', 'ow_grass_0', 'm']]) {
      const plain = tile(skin), is = toneTile(plain, name, pixelCanvas), to = coloursOf(tone)
      assert.deepEqual([is.width, is.height], [SIZE, SIZE])
      let changed = 0
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const [r, g, b] = plain.data.subarray(idx(x, y) * 4, idx(x, y) * 4 + 3), want = to.get(r << 16 | g << 8 | b) ?? [r, g, b]
        if (to.has(r << 16 | g << 8 | b)) changed++
        assert.deepEqual(is.pixel(x, y).slice(0, 3), want, `${name} ${x},${y}`)
      }
      assert.ok(changed > 200, `${name}: ${changed} of its pixels`)
    }
  })
  it('has no edge of a trail, nor any lawn, laid on it or against it', () => {
    // a trail between lawn above and `below` it
    const laid = below => {
      const base = Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, () => (y < 10 ? 'ow_grass_0' : y < 12 ? 'ow_dirt_0' : below)))
      const nameAt = namesOf({ base, overlay: base.map(row => row.map(() => null)) }), row = y => Array.from({ length: 8 }, (_, i) => sceneryOf(LOOKS[DEFAULT_LOOK], nameAt, 8 + i, y, 80000 + i, 80000 + y, 7)).flat().map(i => i.pic)
      return { trail: row(11), below: [...row(12), ...row(13), ...row(17)] }
    }
    const edges = pics => pics.filter(p => /^gr_(nw|ne|sw|se)_/.test(p)).length
    assert.ok(edges(laid('ow_grass_0').trail) > 0, 'against lawn it has one')
    for (const ground of ['ow_grass_0~m', 'ow_dirt_1~p']) {
      const { trail, below } = laid(ground)
      assert.equal(edges(trail), 0, `the trail beside ${ground}`)
      assert.deepEqual(below, [], `on ${ground}`)
    }
  })
})
