// The tile sheet: every 16×16 tile of renderer/assets/tiles packed into one
// picture, which the web server (tools/web-server.mjs) builds in memory when it
// starts and serves as /assets/tile-sheet.png with its index at
// /assets/tile-sheet.json. A browser pays a fixed cost for every request, so
// hundreds of tiny tile files took seconds where one sheet takes a blink; the
// sprite loader (renderer/render/sprites.js) cuts its tiles out of the sheet
// and fetches only what the sheet lacks. Built from the files on disk at
// start, it is never stale and nothing generated is kept in the repo.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { decodePng } from '../tools/png-read.mjs'
import { encodePng } from '../tools/png-write.mjs'

export const SHEET_TILE = 16

// { png, json } as Buffers. Tiles sit in name order, `columns` to a row; the
// index lists their names, so tile i is at column i % columns, row i / columns.
// A picture of another size, or one that will not decode, is left out (and
// loads as its own file).
export function buildTileSheet(dir, { columns = 64 } = {}) {
  const s = SHEET_TILE
  const tiles = []
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort()) {
    let img
    try { img = decodePng(fs.readFileSync(path.join(dir, file)), file) }
    catch (e) { console.warn(`tile sheet: left out ${file}: ${e.message}`); continue }
    if (img.width === s && img.height === s) tiles.push({ name: file.slice(0, -4), pixels: img.pixels })
  }
  const width = columns * s, height = Math.max(1, Math.ceil(tiles.length / columns)) * s
  const rgba = new Uint8Array(width * height * 4)
  tiles.forEach(({ pixels }, i) => {
    const x = (i % columns) * s, y = Math.floor(i / columns) * s
    for (let row = 0; row < s; row++) rgba.set(pixels.subarray(row * s * 4, (row + 1) * s * 4), ((y + row) * width + x) * 4)
  })
  const png = encodePng(width, height, rgba)
  const version = createHash('sha1').update(png).digest('hex').slice(0, 10)
  const json = Buffer.from(JSON.stringify({ version, size: s, columns, names: tiles.map(t => t.name) }))
  return { png, json }
}

// The sheet of `dir`, kept fresh: a change in the folder marks it stale and the
// next ask for the index rebuilds it, so a tile redrawn while `npm run web`
// runs shows on a reload. The picture is always the one the last index
// described. A rebuild that fails keeps the last sheet (a tile half written by
// a tool is simply left out, and the next change tries again).
export function watchTileSheet(dir, { build = () => buildTileSheet(dir) } = {}) {
  let sheet = build(), stale = false
  let watcher = null
  try { watcher = fs.watch(dir, () => { stale = true }); watcher.unref() } catch {}
  return {
    json() {
      if (stale) {
        stale = false
        try { sheet = build() } catch (e) { console.warn(`tile sheet: kept the last one (${e.message})`) }
      }
      return sheet.json
    },
    png: () => sheet.png,
    close: () => watcher?.close(),
  }
}

// Pack the sheet ahead into `outDir` (the Dockerfile does, on the build
// machine): packing at every start took 18 s on a Cloud Run cold start, and
// the server does not listen until it has a sheet.
export function writeTileSheet(dir, outDir) {
  const { png, json } = buildTileSheet(dir)
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'tile-sheet.png'), png)
  fs.writeFileSync(path.join(outDir, 'tile-sheet.json'), json)
}

// A sheet packed ahead by writeTileSheet, in the shape watchTileSheet gives.
export function readTileSheet(outDir) {
  const png = fs.readFileSync(path.join(outDir, 'tile-sheet.png'))
  const json = fs.readFileSync(path.join(outDir, 'tile-sheet.json'))
  return { png: () => png, json: () => json, close: () => {} }
}
