// The tile sheet: the web server packs every 16×16 tile into one picture, so the
// browser makes one request for them instead of one per tile (server/tile-sheet.js),
// and the sprite loader cuts its tiles out of it (render/sprites.js).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { encodePng } from '../tools/png-write.mjs'
import { decodePng } from '../tools/png-read.mjs'
import { buildTileSheet, watchTileSheet, writeTileSheet, readTileSheet } from '../server/tile-sheet.js'
import { makeStaticHandler } from '../server/static.js'
import { loadAll, loadMoreSprites } from '../renderer/render/sprites.js'

// A w×h tile filled with one colour, its first pixel marked with `mark`.
const tile = (w, h, rgb, mark = 0) => {
  const px = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) px.set([...rgb, 255], i * 4)
  px[0] = mark
  return encodePng(w, h, px)
}

const tileDir = files => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tile-sheet-'))
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body)
  return dir
}

// The same PNG with a chunk put in after IHDR (CRC computed, so the file stays valid).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const withChunk = (png, type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([png.subarray(0, 33), len, body, crc, png.subarray(33)])
}
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }

const pixel = (img, x, y) => [...img.pixels.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)]

describe('buildTileSheet', () => {
  it('packs the 16×16 tiles in name order on a grid, and leaves every other file out', () => {
    const warn = console.warn, warned = []
    console.warn = m => warned.push(m)
    let dir
    try {
      dir = tileDir({
        'b_tile.png': tile(16, 16, [0, 200, 0], 7),
        'a_tile.png': tile(16, 16, [200, 0, 0], 9),
        'big.png': tile(24, 24, [0, 0, 200]),
        'notes.txt': 'not a picture',
        'broken.png': Buffer.from('\x89PNG\r\n\x1a\n not really'),
      })
      const sheet = buildTileSheet(dir, { columns: 2 })
      const index = JSON.parse(sheet.json)
      assert.deepEqual(index.names, ['a_tile', 'b_tile'])
      assert.equal(index.size, 16)
      assert.equal(index.columns, 2)
      const img = decodePng(sheet.png)
      assert.equal(img.width, 32)
      assert.equal(img.height, 16)
      assert.deepEqual(pixel(img, 0, 0), [9, 0, 0, 255], 'a_tile is first, at 0,0')
      assert.deepEqual(pixel(img, 1, 1), [200, 0, 0, 255])
      assert.deepEqual(pixel(img, 16, 0), [7, 200, 0, 255], 'b_tile is second, at 16,0')
      assert.deepEqual(pixel(img, 31, 15), [0, 200, 0, 255])
      assert.equal(warned.length, 1, 'the broken picture is named once and left out')
      assert.match(warned[0], /broken\.png/)
    } finally { console.warn = warn; fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('leaves out a tile whose colours a browser would change (it loads as its own file)', () => {
    const dir = tileDir({
      'plain.png': tile(16, 16, [1, 2, 3]),
      'srgb_gamma.png': withChunk(tile(16, 16, [1, 2, 3]), 'gAMA', u32(45455)),
      'odd_gamma.png': withChunk(tile(16, 16, [1, 2, 3]), 'gAMA', u32(100000)),
      'profile.png': withChunk(tile(16, 16, [1, 2, 3]), 'iCCP', Buffer.from('p\0\0')),
    })
    try {
      assert.deepEqual(JSON.parse(buildTileSheet(dir).json).names, ['plain', 'srgb_gamma'])
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('carries a version that changes when a tile changes', () => {
    const dir = tileDir({ 'a.png': tile(16, 16, [1, 2, 3]) })
    try {
      const v1 = JSON.parse(buildTileSheet(dir).json).version
      assert.equal(JSON.parse(buildTileSheet(dir).json).version, v1)
      fs.writeFileSync(path.join(dir, 'a.png'), tile(16, 16, [4, 5, 6]))
      assert.notEqual(JSON.parse(buildTileSheet(dir).json).version, v1)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('watchTileSheet', () => {
  it('rebuilds on the next ask for the index after a tile changes, and keeps the picture in step with it', async () => {
    const dir = tileDir({ 'a.png': tile(16, 16, [1, 2, 3]) })
    const sheet = watchTileSheet(dir)
    try {
      const v1 = JSON.parse(sheet.json()).version
      const png1 = sheet.png()
      assert.equal(JSON.parse(sheet.json()).version, v1, 'nothing changed, nothing rebuilt')
      fs.writeFileSync(path.join(dir, 'a.png'), tile(16, 16, [4, 5, 6]))
      let v2 = v1
      for (let i = 0; i < 100 && v2 === v1; i++) { await new Promise(r => setTimeout(r, 20)); v2 = JSON.parse(sheet.json()).version }
      assert.notEqual(v2, v1, 'the redrawn tile is in the new sheet')
      assert.ok(sheet.png() !== png1)
      assert.deepEqual(pixel(decodePng(sheet.png()), 1, 1), [4, 5, 6, 255])
    } finally { sheet.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('keeps the last sheet when a rebuild fails', async () => {
    let calls = 0
    const warn = console.warn
    console.warn = () => {}
    const dir = tileDir({ 'a.png': tile(16, 16, [1, 2, 3]) })
    const sheet = watchTileSheet(dir, { build: () => { if (calls++) throw new Error('boom'); return { png: Buffer.from('p'), json: Buffer.from('j') } } })
    try {
      fs.writeFileSync(path.join(dir, 'b.png'), 'x')
      for (let i = 0; i < 100 && calls < 2; i++) { await new Promise(r => setTimeout(r, 20)); sheet.json() }
      assert.equal(calls, 2, 'a rebuild was tried')
      assert.equal(String(sheet.json()), 'j')
      assert.equal(String(sheet.png()), 'p')
    } finally { console.warn = warn; sheet.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('a sheet packed ahead (the Docker build)', () => {
  it('is written to a folder and read back unchanged', () => {
    const dir = tileDir({ 'a.png': tile(16, 16, [1, 2, 3]), 'b.png': tile(16, 16, [4, 5, 6]) })
    const out = path.join(dir, 'packed')
    try {
      writeTileSheet(dir, out)
      const built = buildTileSheet(dir)
      const read = readTileSheet(out)
      assert.ok(read.png().equals(built.png))
      assert.ok(read.json().equals(built.json))
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('the static handler serves files held in memory', () => {
  const fakeRes = () => {
    const res = { ended: false }
    res.writeHead = (code, headers) => { res.statusCode = code; res.headers = headers }
    res.end = body => { res.body = body; res.ended = true }
    return res
  }
  it('answers a held path from memory, query string and all, and the rest from disk', async () => {
    const root = tileDir({ 'index.html': '<!doctype html>' })
    try {
      const handler = makeStaticHandler(root, { files: { 'assets/tile-sheet.json': () => Buffer.from('{"names":[]}') } })
      const res = fakeRes()
      handler({ url: '/assets/tile-sheet.json?v=abc' }, res)
      assert.equal(res.statusCode, 200)
      assert.equal(res.headers['content-type'], 'application/json')
      assert.equal(String(res.body), '{"names":[]}')
      const disk = fakeRes()
      handler({ url: '/index.html' }, disk)
      for (let i = 0; i < 200 && !disk.ended; i++) await new Promise(r => setTimeout(r, 5))
      assert.equal(disk.statusCode, 200)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  })
})

describe('the sprite loader cuts tiles out of the sheet', () => {
  // A fake canvas that records what was drawn into it.
  const makeCanvas = (width, height) => {
    const c = { width, height, drawn: [] }
    c.getContext = () => ({ drawImage: (...args) => c.drawn.push(args) })
    return c
  }
  const image = { width: 64, height: 32, id: 'the sheet' }
  const sheet = { image, size: 16, columns: 4, at: new Map(['t0', 't1', 't2', 't3', 't4'].map((n, i) => [n, i])), makeCanvas }
  const fileImages = asked => () => {
    const img = {}
    Object.defineProperty(img, 'src', { set(v) { asked.push(v); queueMicrotask(() => img.onload()) } })
    return img
  }

  it('gives each tile in the sheet its own canvas, cut from its cell, and fetches only the rest', async () => {
    const asked = []
    const loaded = {}
    await loadAll(loaded, [['floor', 't1'], ['door', 't4'], ['hero', 'not_in_sheet']], fileImages(asked), sheet)
    assert.deepEqual(asked, ['./assets/tiles/not_in_sheet.png'], 'one request, for the tile the sheet lacks')
    assert.equal(loaded.floor.width, 16)
    assert.deepEqual(loaded.floor.drawn, [[image, 16, 0, 16, 16, 0, 0, 16, 16]])
    assert.deepEqual(loaded.door.drawn, [[image, 0, 16, 16, 16, 0, 0, 16, 16]], 'cell 4 is the second row with 4 columns')
    assert.ok('hero' in loaded)
  })

  it('loads every tile as its own file when there is no sheet', async () => {
    const asked = []
    const loaded = {}
    await loadMoreSprites(loaded, ['t1', 't2'], fileImages(asked), null)
    assert.deepEqual(asked, ['./assets/tiles/t1.png', './assets/tiles/t2.png'])
  })
})
