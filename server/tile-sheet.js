// The tile sheet: every 16×16 tile of renderer/assets/tiles packed into one
// picture, served by the web server (tools/web-server.mjs) from memory as
// /assets/tile-sheet.png with its index at /assets/tile-sheet.json. A browser
// pays a fixed cost for every request, so hundreds of tiny tile files took
// seconds where one sheet takes a blink; the sprite loader
// (renderer/render/sprites.js) cuts its tiles out of the sheet and fetches only
// what the sheet lacks. The Docker image packs it when it is built
// (writeTileSheet); `npm run web` packs it at start and again when a tile
// changes (watchTileSheet). Nothing generated is kept in the repo.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createHash } from 'node:crypto'
import { decodePng } from '../tools/png-read.mjs'
import { encodePng } from '../tools/png-write.mjs'

export const SHEET_TILE = 16

// Colour a browser applies that decodePng does not: a colour-key tRNS on a grey
// or RGB picture, an ICC profile, chromaticities, or a gamma other than sRGB's
// (45455, which 233 of the tiles carry). Such a tile stays out of the sheet and
// loads as its own file, so the web build never shows it in other colours.
function browserRecolours(buf) {
  let colourType = null
  for (let i = 8; i + 12 <= buf.length; i += 12 + buf.readUInt32BE(i)) {
    const type = buf.toString('latin1', i + 4, i + 8)
    if (type === 'IHDR') colourType = buf[i + 17]
    else if (type === 'tRNS' && (colourType === 0 || colourType === 2)) return true
    else if (type === 'iCCP' || type === 'cHRM') return true
    else if (type === 'gAMA' && buf.readUInt32BE(i + 8) !== 45455) return true
    else if (type === 'IDAT') return false   // the colour chunks all come before it
  }
  return false
}

// { png, json } as Buffers. Tiles sit in name order, `columns` to a row; the
// index lists their names, so tile i is at column i % columns, row i / columns.
// A picture of another size, one a browser would recolour, or one that will
// not decode is left out (and loads as its own file).
export function buildTileSheet(dir, { columns = 64 } = {}) {
  const s = SHEET_TILE
  const tiles = []
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort()) {
    let img
    try {
      const buf = fs.readFileSync(path.join(dir, file))
      if (browserRecolours(buf)) continue
      img = decodePng(buf, file)
    } catch (e) { console.warn(`tile sheet: left out ${file}: ${e.message}`); continue }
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
