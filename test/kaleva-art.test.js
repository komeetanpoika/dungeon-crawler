// The Kalevanlinna map's big pictures, got when the map is opened
// (renderer/pocket/kaleva-art.js): all of them or none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadKalevaArt } from '../renderer/pocket/kaleva-art.js'
import { SORRY } from '../renderer/pocket/land-store.js'
import { SHEET_PICTURES, MARSH_PICTURES } from '../renderer/data/scenery-kaleva.js'
import { pictureTiles } from '../renderer/data/scenery.js'
import { loadMonuments } from '../tools/pocket/monuments.mjs'
import { readPng } from '../tools/png-read.mjs'
import { storedLand } from '../tools/pocket/lay-land.mjs'
import { readGrounds, LAYERS, COLUMNS } from '../renderer/render/beds.js'
import { CRASH, PICTURES } from '../renderer/render/waves.js'
import { paperOf } from './helpers/paper.js'

const SIZES = new Map(), sizeOf = url => { if (!SIZES.has(url)) { const { width, height } = readPng(fileURLToPath(url)); SIZES.set(url, { width, height }) } return SIZES.get(url) }
// a loader whose pictures are as big as their files, and what it was asked for;
// `answer(file)` in a picture's place
function loader(answer = () => null) {
  const asked = []
  const load = url => {
    asked.push(url)
    return answer(url.split('/').at(-1)) ?? Promise.resolve({ url, ...sizeOf(url) })
  }
  return { asked, load }
}
const failingOnce = missing => { let failed = false; return loader(file => { if (file !== missing || failed) return null; failed = true; return Promise.reject(new Error(`no picture: ${file}`)) }).load }

test('every square a place names is there to draw, and the three pictures of the light', async () => {
  const sprites = {}, { asked, load } = loader(), art = await loadKalevaArt(sprites, load)
  for (const url of asked) assert.ok(existsSync(fileURLToPath(url)), url)
  assert.equal(new Set(asked).size, asked.length, 'each asked for once')
  for (const [id, m] of Object.entries(loadMonuments())) for (const c of m.cells) for (const n of [c.lies, c.stands]) if (n) {
    const { sheet, sx, sy } = sprites[n] ?? {}
    assert.ok(sheet?.url.endsWith(`/${id}-${n === c.lies ? 'ground' : 'stands'}.png`) && sx === c.dx * 16 && sy === c.dy * 16, n)
  }
  assert.deepEqual(Object.entries(art.lock).map(([k, img]) => [k, img.url.split('/').at(-1)]), [['shine', 'lock-shine.png'], ['bloom', 'lock-bloom.png'], ['fire', 'lock-fire.png']])
})

test('a picture that cannot be had: said in words, nothing half loaded, and the next try works', async () => {
  const sprites = {}, load = failingOnce('church-stands.png')
  await assert.rejects(loadKalevaArt(sprites, load), { message: SORRY })
  assert.deepEqual(Object.keys(sprites), [])
  assert.ok((await loadKalevaArt(sprites, load)).lock.fire)
  assert.ok(sprites.mn_church_s_3_3)
})

// (a second of theirs is 10 ms here)
test('a connection that goes quiet is a picture that cannot be had', async () => {
  const sprites = {}, { load } = loader(file => file === 'mine-ground.png' ? new Promise(() => {}) : null)
  await assert.rejects(loadKalevaArt(sprites, load, { second: 10 }), { message: SORRY })
  assert.deepEqual(Object.keys(sprites), [])
})

test('the map\'s own scenery: every square its pictures are made of', async () => {
  const sprites = {}, { load } = loader()
  await loadKalevaArt(sprites, load)
  for (const [file, pics] of [['scenery', SHEET_PICTURES], ['marsh', MARSH_PICTURES]]) for (const t of pictureTiles(pics)) assert.ok(sprites[t]?.sheet.url.endsWith(`/${file}.png`) && sprites[t].sx + 16 <= sprites[t].sheet.width && sprites[t].sy + 16 <= sprites[t].sheet.height, t)
})

// (a look that draws no scenery draws every cell's own tile, and copper rock has none)
test('copper rock has the plain rock\'s tile', async () => {
  const lat = { lat: 1 }, ridge = { ridge: 1 }, sprites = { ow_mtn_lat_3_7: lat, ow_mtn_ridge_dl_12: ridge, ow_mtn_rock_2: {} }, { load } = loader()
  await loadKalevaArt(sprites, load)
  assert.ok(sprites.ow_mtn_lat_3_7_cu === lat && sprites.ow_mtn_ridge_dl_12_cu === ridge)
  assert.deepEqual(Object.keys(sprites).filter(n => n.endsWith('_cu')).sort(), ['ow_mtn_lat_3_7_cu', 'ow_mtn_ridge_dl_12_cu'])
})

// ('tide_<n>': what the rules painted themselves, a square of strand-squares.png; 'shore_<c>_<r>': one of strand-things.png)
test('the strand: every square its cells name, the sheet its grounds are painted from and the two of its waves', async () => {
  const sprites = {}, { asked, load } = loader(), art = await loadKalevaArt(sprites, load), names = new Set()
  for (const c of cellsOf(storedLand().strand)) for (const n of [c.overlay, c.lies, c.deco, c.skin]) if (/^(tide|shore|mn)_/.test(n ?? '')) names.add(n)
  assert.ok([...names].filter(n => n.startsWith('tide_')).length > 100 && [...names].filter(n => n.startsWith('shore_')).length > 100, `${names.size}`)
  for (const n of names) {
    const s = sprites[n], file = s?.sheet.url.split('/').at(-1), [, c, r] = n.split('_').map(Number)
    assert.ok(s && s.sx + 16 <= s.sheet.width && s.sy + 16 <= s.sheet.height, n)
    if (n.startsWith('tide_')) assert.deepEqual([file, s.sx, s.sy], ['strand-squares.png', c % 128 * 16, Math.floor(c / 128) * 16], n)
    if (n.startsWith('shore_')) assert.deepEqual([file, s.sx, s.sy], ['strand-things.png', c * 16, r * 16], n)
  }
  assert.ok(art.grounds.url.endsWith('/strand-grounds.png') && art.grounds.width === COLUMNS * 16 && art.grounds.height === LAYERS.length * 16)
  assert.ok(readGrounds(readPng(fileURLToPath(art.grounds.url)), paperOf()))
  assert.ok(art.waves.url.endsWith('/strand-waves.png') && art.spray.url.endsWith('/strand-spray.png'))
  const { waves } = placeOf(storedLand().strand), last = Math.max(...waves.filter((_, i) => i % 3 === 0)) - CRASH
  assert.ok(last > 0 && art.spray.width === 128 * 16 && art.spray.height === (Math.floor(last / 128) + 1) * PICTURES * 32, `${last + 1} columns on ${art.spray.width} x ${art.spray.height}`)
  // (what only the laying of the land needs is not asked of a player)
  assert.ok(!asked.some(url => /strand-(rocks|cliffs)\.png$/.test(url)))
})
// every distinct cell of a stored region
const headOf = bytes => { const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true); return JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))) }
const cellsOf = bytes => headOf(bytes).cells, placeOf = bytes => headOf(bytes).deep.place
