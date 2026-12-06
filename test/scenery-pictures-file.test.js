import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pictureDefsFromFile, withFilePictures, pictureBox, buildPictures, pieceTile } from '../renderer/scenery/pictures.js'
import { PICTURES, LOOKS, DEFAULT_LOOK, pictureTiles } from '../renderer/data/scenery.js'
import { bakedData } from '../tools/web-bundle.mjs'
import { Renderer } from '../renderer/render/canvas.js'
import { makeDirectTileLayer } from '../renderer/render/tile-layer.js'
import { activeLook, setLook } from '../renderer/scenery/look.js'

// a canvas that writes down what is drawn on it
function fakeCanvas() {
  const calls = []
  const ctx = { imageSmoothingEnabled: true, drawImage: (...a) => calls.push(['drawImage', ...a]), translate() {}, scale() {} }
  return { width: 0, height: 0, calls, getContext: () => ctx }
}

const FILE = new URL('../renderer/data/scenery-pictures.json', import.meta.url)

test('an entry becomes a def of its pieces, top row first, with its foot', () => {
  const defs = pictureDefsFromFile({ old_oak: { w: 32, h: 48, foot: [15, 46] } })
  assert.deepEqual(Object.keys(defs), ['old_oak'])
  assert.deepEqual(defs.old_oak.tiles, [
    ['sc_old_oak_0_0', 'sc_old_oak_1_0'],
    ['sc_old_oak_0_1', 'sc_old_oak_1_1'],
    ['sc_old_oak_0_2', 'sc_old_oak_1_2'],
  ])
  assert.deepEqual(defs.old_oak.foot, [15, 46])
  assert.deepEqual(pictureBox(defs.old_oak), { w: 32, h: 48, fx: 15, fy: 46 })
  assert.equal(pieceTile('old_oak', 1, 2), defs.old_oak.tiles[2][1])
})

test('a piece listed as empty is no tile at all', () => {
  const defs = pictureDefsFromFile({ bush: { w: 32, h: 16, foot: [16, 15], empty: [[1, 0]] } })
  assert.deepEqual(defs.bush.tiles, [['sc_bush_0_0', null]])
})

test('an entry that is not a picture is left out, the others kept', () => {
  const defs = pictureDefsFromFile({
    good: { w: 16, h: 16, foot: [8, 15] },
    odd: { w: 24, h: 16, foot: [8, 15] },      // not whole tiles
    nofoot: { w: 16, h: 16 },
    outside: { w: 16, h: 16, foot: [16, 3] },  // the foot is not in the picture
    'Bad Name': { w: 16, h: 16, foot: [8, 15] },
    junk: 7,
  })
  assert.deepEqual(Object.keys(defs), ['good'])
  assert.deepEqual(pictureDefsFromFile(null), {})
  assert.deepEqual(pictureDefsFromFile([]), {})
})

test('the file\'s pictures join the built-in ones, a same name taking the place', () => {
  const merged = withFilePictures({ pine_a: { w: 16, h: 32, foot: [7, 30] }, old_oak: { w: 16, h: 16, foot: [8, 15] } })
  assert.deepEqual(merged.pine_a.tiles, [['sc_pine_a_0_0'], ['sc_pine_a_0_1']])
  assert.deepEqual(merged.old_oak.foot, [8, 15])
  assert.equal(merged.small_a, PICTURES.small_a)
  // nothing in the file: the built-in pictures themselves
  assert.equal(withFilePictures({}), PICTURES)
  assert.equal(withFilePictures(null), PICTURES)
})

test('the tiles of given defs are listed once each', () => {
  const defs = pictureDefsFromFile({ bush: { w: 32, h: 16, foot: [16, 15], empty: [[1, 0]] }, oak: { w: 16, h: 32, foot: [8, 31] } })
  assert.deepEqual(pictureTiles(defs).sort(), ['sc_bush_0_0', 'sc_oak_0_0', 'sc_oak_0_1'])
  // without defs it is the built-in pictures', as before
  assert.ok(pictureTiles().includes('ow_tree_pine_top'))
  assert.ok(!pictureTiles().includes('sc_oak_0_0'))
})

test('a picture from the file is built from its pieces like any other', () => {
  const defs = pictureDefsFromFile({ bush: { w: 32, h: 16, foot: [20, 15], empty: [[1, 0]] } })
  const sprites = { sc_bush_0_0: { n: 'left' } }
  const pics = buildPictures(sprites, fakeCanvas, defs)
  assert.equal(pics.bush.w, 32)
  assert.equal(pics.bush.h, 16)
  assert.deepEqual(pics.bush.canvas.calls, [['drawImage', sprites.sc_bush_0_0, 0, 0, 16, 16]])
  assert.equal(pics['bush#flip'].fx, 11)
  // with its piece not loaded it is left out, and nothing throws
  assert.deepEqual(buildPictures({}, fakeCanvas, defs), {})
})

test('an empty file gains the game nothing, and the repository\'s file reads as pictures or as nothing', () => {
  assert.equal(withFilePictures({}), PICTURES)
  assert.deepEqual(pictureTiles(pictureDefsFromFile({})), [])
  // (the file is the user's to fill from the editor: whatever it holds must read)
  const json = JSON.parse(fs.readFileSync(FILE, 'utf8'))
  assert.equal(Object.keys(pictureDefsFromFile(json)).length, Object.keys(json).length, 'an entry in the file is not a picture')
})

test('the web bundle carries the file, so the web build asks for nothing more', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scenery-pictures-'))
  try {
    fs.mkdirSync(path.join(dir, 'data'))
    const file = { old_oak: { w: 16, h: 32, foot: [8, 31] } }
    fs.writeFileSync(path.join(dir, 'data', 'scenery-pictures.json'), JSON.stringify(file, null, 2))
    const { data, warnings } = bakedData(dir)
    assert.deepEqual(warnings, [])
    assert.deepEqual(JSON.parse(data['scenery-pictures']), file)
    assert.ok(!data['scenery-pictures'].includes('\n'), 'compact')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// --- the game's side: the renderer asks for the file once a look draws scenery ---

function gameRenderer(file, onDisk) {
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true })
  const renderer = new Renderer({ width: 640, height: 480, getContext: () => ctx }, { tileLayer: makeDirectTileLayer(), weatherLayer: null })
  renderer.sprites = {}
  const asked = []
  // (the tiles folder: a name not on disk loads nothing, as in the game)
  renderer.addSprites = async names => { asked.push(...names); for (const n of names) if (onDisk.includes(n)) renderer.sprites[n] = { n } }
  globalThis.saveAPI = { loadSceneryPictures: async () => file }
  return { renderer, asked }
}

test('the game takes the file\'s pictures in, and loads their pieces', async () => {
  const file = { old_oak: { w: 16, h: 32, foot: [8, 31] }, pine_a: { w: 16, h: 16, foot: [8, 15] } }
  const { renderer, asked } = gameRenderer(file, ['sc_old_oak_0_0', 'sc_old_oak_0_1', 'sc_pine_a_0_0'])
  try {
    await renderer.loadFilePictures()
    assert.deepEqual(asked.sort(), ['sc_old_oak_0_0', 'sc_old_oak_0_1', 'sc_pine_a_0_0'])
    assert.deepEqual(renderer.pictureDefs.old_oak.tiles, [['sc_old_oak_0_0'], ['sc_old_oak_0_1']])
    // a picture of a built-in name takes its place; the others stay
    assert.deepEqual(renderer.pictureDefs.pine_a.tiles, [['sc_pine_a_0_0']])
    assert.equal(renderer.pictureDefs.small_a, PICTURES.small_a)
  } finally { delete globalThis.saveAPI }
})

test('a picture with a piece that does not load is left out, the built-in one kept', async () => {
  const file = { pine_a: { w: 16, h: 32, foot: [8, 31] }, old_oak: { w: 16, h: 16, foot: [8, 15] } }
  const { renderer } = gameRenderer(file, ['sc_pine_a_0_0', 'sc_old_oak_0_0'])   // sc_pine_a_0_1 is missing
  try {
    await renderer.loadFilePictures()
    assert.equal(renderer.pictureDefs.pine_a, PICTURES.pine_a)
    assert.ok(renderer.pictureDefs.old_oak)
  } finally { delete globalThis.saveAPI }
})

test('an empty file leaves the game\'s pictures alone and loads nothing', async () => {
  const { renderer, asked } = gameRenderer({}, [])
  try {
    await renderer.loadFilePictures()
    assert.deepEqual(asked, [])
    assert.equal(renderer.pictureDefs, undefined)
  } finally { delete globalThis.saveAPI }
})

test('a look that draws no scenery never asks for the file; the game\'s own look asks once', () => {
  let n = 0
  const { renderer } = gameRenderer({}, [])
  globalThis.saveAPI = { loadSceneryPictures: async () => { n++; return {} } }
  globalThis.document = { createElement: () => fakeCanvas() }
  try {
    setLook('today')
    assert.equal(renderer.sceneryNow(), null)
    assert.equal(n, 0)
    // the game's own look draws scenery: it asks once, however many frames follow
    setLook(null)
    assert.equal(activeLook(), DEFAULT_LOOK)
    assert.ok(Object.keys(LOOKS[DEFAULT_LOOK].recipes).length > 0)
    renderer.sceneryNow(); renderer.sceneryNow()
    assert.equal(n, 1)
  } finally { setLook(null); delete globalThis.saveAPI; delete globalThis.document }
})
