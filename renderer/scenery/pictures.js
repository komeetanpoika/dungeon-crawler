// Scenery pictures, composed from 16x16 tiles once the tiles are loaded
// (data/scenery.js PICTURES; pictures drawn in the editor come as defs of
// the same shape from data/scenery-pictures.json).
import { PICTURES } from '../data/scenery.js'
import { picturesOf, CELL } from './place.js'

// A picture's size and foot, in art pixels. Pure.
export function pictureBox(def) {
  const cols = Math.max(...def.tiles.map(row => row.length))
  return { w: cols * CELL, h: def.tiles.length * CELL, fx: def.foot[0], fy: def.foot[1] }
}

// { name: { canvas, w, h, fx, fy } } for every def whose tiles are all in
// `sprites`, and its mirror image under name + '#flip' (drawn once here, so
// no draw needs a transform). A def with a tile missing is left out: the
// look that needs it is then not ready and the game draws as today.
export function buildPictures(sprites, createCanvas, defs = PICTURES) {
  const out = {}
  for (const [name, def] of Object.entries(defs)) {
    if (def.tiles.some(row => row.some(t => t && !sprites[t]))) continue
    const box = pictureBox(def)
    const canvas = createCanvas()
    canvas.width = box.w
    canvas.height = box.h
    const g = canvas.getContext('2d')
    g.imageSmoothingEnabled = false
    def.tiles.forEach((row, r) => row.forEach((t, c) => { if (t) g.drawImage(sprites[t], c * CELL, r * CELL, CELL, CELL) }))
    const mirror = createCanvas()
    mirror.width = box.w
    mirror.height = box.h
    const m = mirror.getContext('2d')
    m.imageSmoothingEnabled = false
    m.translate(box.w, 0)
    m.scale(-1, 1)
    m.drawImage(canvas, 0, 0)
    out[name] = { canvas, ...box }
    out[`${name}#flip`] = { canvas: mirror, ...box, fx: box.w - 1 - box.fx }
  }
  return out
}

// Is every picture the look draws built?
export const ready = (look, pictures) => !!pictures && picturesOf(look).every(p => pictures[p])
