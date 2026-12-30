// Scenery pictures, composed from 16x16 tiles once the tiles are loaded
// (data/scenery.js PICTURES; pictures drawn in the editor come as defs of
// the same shape from data/scenery-pictures.json).
import { PICTURES } from '../data/scenery.js'
import { picturesOf, CELL, fitsBox } from './place.js'
import { drawSprite } from '../render/sheet.js'

// A picture drawn in the editor is kept as 16x16 pieces, one tile each.
export const pieceTile = (name, col, row) => `sc_${name}_${col}_${row}`

// data/scenery-pictures.json as defs. An entry is { w, h, foot: [x, y],
// empty?: [[col, row], ...] }: the size in art pixels (whole tiles), the
// pixel that stands on the ground, and the pieces nothing is drawn on
// (those have no file). An entry that is not that is left out.
export function pictureDefsFromFile(json) {
  const defs = {}
  if (!json || typeof json !== 'object' || Array.isArray(json)) return defs
  for (const [name, e] of Object.entries(json)) {
    if (!/^[a-z0-9_]+$/.test(name) || !e || typeof e !== 'object') continue
    const { w, h, foot } = e
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < CELL || h < CELL || w % CELL || h % CELL) continue
    if (!Array.isArray(foot) || !Number.isInteger(foot[0]) || !Number.isInteger(foot[1]) || foot[0] < 0 || foot[0] >= w || foot[1] < 0 || foot[1] >= h) continue
    // (a picture too large for the room the tile layer bakes would be cut at a chunk's edge)
    if (!fitsBox({ w, h, fx: foot[0], fy: foot[1] })) continue
    const empty = new Set((Array.isArray(e.empty) ? e.empty : []).map(p => `${p?.[0]},${p?.[1]}`))
    defs[name] = {
      tiles: Array.from({ length: h / CELL }, (_, r) => Array.from({ length: w / CELL }, (_, c) => (empty.has(`${c},${r}`) ? null : pieceTile(name, c, r)))),
      foot: [foot[0], foot[1]],
    }
  }
  return defs
}

// The built-in pictures with the file's: a picture of the same name takes
// the built-in one's place (that is how one is redrawn). With nothing in the
// file it is PICTURES itself.
export function withFilePictures(json) {
  const defs = pictureDefsFromFile(json)
  for (const _ in defs) return { ...PICTURES, ...defs }
  return PICTURES
}

// The defs whose tiles are all among `sprites`. A picture from the file is
// taken in only whole, so a half-saved redrawing (a piece missing on disk)
// never takes a whole built-in picture away.
export const wholeDefs = (defs, sprites) =>
  Object.fromEntries(Object.entries(defs).filter(([, def]) => def.tiles.every(row => row.every(t => !t || sprites[t]))))

// A picture's size and foot, in art pixels. Pure.
export function pictureBox(def) {
  const cols = Math.max(...def.tiles.map(row => row.length))
  return { w: cols * CELL, h: def.tiles.length * CELL, fx: def.foot[0], fy: def.foot[1] }
}

// { name: { canvas, w, h, fx, fy } } for every def whose tiles are all in
// `sprites`, and its mirror image under name + '#flip' (drawn once here, so
// no draw needs a transform). A def with a tile missing is left out: the
// look that needs it is then not ready and the game draws as today.
// `scale` is the size the canvases are made at, in screen pixels to the art
// pixel (w, h and the foot stay in art pixels): made at the size they are
// drawn, a bake copies them pixel for pixel, which on a software canvas
// costs far less than stretching each one every time. `oneSheet`: all of them,
// mirrors too, on one canvas, { canvas, sx, sy, sw, sh, ... } the part of it that
// is theirs: for a map with hundreds (a canvas each is dear on a phone).
export function buildPictures(sprites, createCanvas, defs = PICTURES, scale = 1, { oneSheet = false } = {}) {
  if (oneSheet) return onOneSheet(sprites, createCanvas, defs, scale)
  const out = {}
  for (const [name, def] of Object.entries(defs)) {
    if (def.tiles.some(row => row.some(t => t && !sprites[t]))) continue
    const box = pictureBox(def)
    const canvas = createCanvas(), q = CELL * scale
    canvas.width = box.w * scale
    canvas.height = box.h * scale
    const g = canvas.getContext('2d')
    g.imageSmoothingEnabled = false
    def.tiles.forEach((row, r) => row.forEach((t, c) => { if (t) drawSprite(g, sprites[t], c * q, r * q, q, q) }))
    const mirror = createCanvas()
    mirror.width = box.w * scale
    mirror.height = box.h * scale
    const m = mirror.getContext('2d')
    m.imageSmoothingEnabled = false
    m.translate(box.w * scale, 0)
    m.scale(-1, 1)
    m.drawImage(canvas, 0, 0)
    // (`cut`: a picture that lies on the ground and may be drawn in part, on the cells seen so far)
    const cut = def.cut ? { cut: true } : null
    out[name] = { canvas, ...box, ...cut }
    out[`${name}#flip`] = { canvas: mirror, ...box, fx: box.w - 1 - box.fx, ...cut }
  }
  return out
}

// Side by side in rows, the tallest first: a picture, then its mirror image.
const SHEET_COLS = 64
function onOneSheet(sprites, createCanvas, defs, scale) {
  const whole = Object.entries(defs).filter(([, def]) => def.tiles.every(row => row.every(t => !t || sprites[t])))
    .map(([name, def]) => ({ name, def, box: pictureBox(def), cols: Math.max(...def.tiles.map(row => row.length)), rows: def.tiles.length }))
    .sort((a, b) => b.rows - a.rows)
  let col = 0, row = 0, tall = 0
  for (const p of whole) {
    if (col + 2 * p.cols > SHEET_COLS) { col = 0; row += tall; tall = 0 }
    p.at = [col, row]
    col += 2 * p.cols; tall = Math.max(tall, p.rows)
  }
  const out = {}, q = CELL * scale
  if (!whole.length) return out
  const canvas = createCanvas(), g = canvas.getContext('2d')
  canvas.width = SHEET_COLS * q
  canvas.height = (row + tall) * q
  g.imageSmoothingEnabled = false
  for (const { name, def, box, cols, at: [c0, r0] } of whole) {
    const w = box.w * scale, part = { sx: c0 * q, sy: r0 * q, sw: w, sh: box.h * scale }, cut = def.cut ? { cut: true } : null
    const draw = (x, y) => def.tiles.forEach((line, r) => line.forEach((t, c) => { if (t) drawSprite(g, sprites[t], x + c * q, y + r * q, q, q) }))
    draw(part.sx, part.sy)
    g.save()
    g.translate((c0 + 2 * cols) * q, part.sy)
    g.scale(-1, 1)
    draw(0, 0)
    g.restore()
    out[name] = { canvas, ...part, ...box, ...cut }
    out[`${name}#flip`] = { canvas, ...part, sx: part.sx + w, ...box, fx: box.w - 1 - box.fx, ...cut }
  }
  return out
}

// Is every picture the look draws built?
export const ready = (look, pictures) => !!pictures && picturesOf(look).every(p => pictures[p])

// The same for whoever asks every frame: a set of pictures that has all the
// look draws has them for good (buildPictures makes a new set, never adds).
const readySets = new WeakMap()   // pictures -> the look they were ready for
export function readyOnce(look, pictures) {
  if (!pictures) return false
  if (readySets.get(pictures) === look) return true
  if (!ready(look, pictures)) return false
  readySets.set(pictures, look)
  return true
}
