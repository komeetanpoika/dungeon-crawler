// The mountains' ground in the grey of their peaks.
//
// The mountain tiles were cut from a brown concept sheet
// (tools/extract-mountain-tiles.mjs, tools/synth-ground-edges.mjs); the peaks
// of the scenery layer (tools/make-mountain-pictures.mjs) are the tree pack's
// grey rock, and the user found the brown floor not to match them
// (2026-12-06). This turns every warm pixel of the mountain tiles into the
// peaks' grey at the same lightness, in place: the ground, its shade and its
// edges onto grass, the boulders, the mountain road and its verges, and the
// old cones and ridges (which only the look `today` still draws).
//
// Run it after either of the tools above has rewritten the tiles; a second
// run changes nothing (grey is not warm). test/mountain-grey.test.js fails
// when a brown tile is back.
//
//   node tools/grey-mountain-tiles.mjs [--check]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPng } from './png-read.mjs'
import { writePng } from './png-write.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
export const isMountainTile = name => /^ow_(mtn_|road_mtn|deco_road_mtn)/.test(name)
// warm: redder than blue, and not grass
export const isWarm = (r, g, b) => r > b + 6 && g <= r + 10
// the peaks' grey (a8b6b7: a little short of red) at a pixel's lightness, lifted a little
export function grey(r, g, b) {
  const l = Math.min(235, (0.299 * r + 0.587 * g + 0.114 * b) * 1.1 + 4)
  return [Math.round(l * 0.94), Math.round(l * 1.01), Math.round(Math.min(255, l * 1.02))]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  let files = 0, pixels = 0
  for (const file of fs.readdirSync(TILES).filter(f => f.endsWith('.png') && isMountainTile(f)).sort()) {
    const src = readPng(path.join(TILES, file)), n = src.width * src.height, ch = src.pixels.length / n
    const out = new Uint8Array(n * 4)
    let changed = 0
    for (let i = 0; i < n; i++) {
      const r = src.pixels[i * ch], g = src.pixels[i * ch + 1], b = src.pixels[i * ch + 2], a = ch === 4 ? src.pixels[i * ch + 3] : 255
      const to = a && isWarm(r, g, b) ? (changed++, grey(r, g, b)) : [r, g, b]
      out.set([...to, a], i * 4)
    }
    if (!changed) continue
    files++
    pixels += changed
    if (!check) writePng(path.join(TILES, file), src.width, src.height, out)
  }
  console.log(`${check ? 'would grey' : 'greyed'} ${pixels} pixels in ${files} tiles`)
  if (check && files) process.exit(1)
}
