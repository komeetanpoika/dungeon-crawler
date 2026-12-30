// Tiles in other colours (data/kaleva-tones.js), made from the loaded ones when
// the map that has them opens.
import { splitTone, coloursOf } from '../data/kaleva-tones.js'
import { SQUARE, drawSprite } from './sheet.js'

const COLS = 32

// Each of `names` ('ow_dirt_2~p') not yet among `sprites` made there: a square of
// one new sheet, its plain tile with the tone's colours in the place of its own.
// A name whose plain tile is not loaded is left out, and made when next asked
// for. Returns how many it made. `makeCanvas(w, h)` an empty canvas.
// A browser that will not let pixels be read, or makes them up (Tor,
// resistFingerprinting), draws the plain tiles.
export function addTones(sprites, names, makeCanvas) {
  const todo = [...new Set(names)].filter(n => !sprites[n] && sprites[splitTone(n).skin])
  if (!todo.length) return 0
  const plain = n => sprites[splitTone(n).skin], at = i => [i % COLS * SQUARE, Math.floor(i / COLS) * SQUARE]
  try {
    // (its last square is for a colour that is known, to see whether it comes back)
    const sheet = makeCanvas(COLS * SQUARE, (Math.floor(todo.length / COLS) + 1) * SQUARE), g = sheet.getContext('2d', { willReadFrequently: true })
    g.imageSmoothingEnabled = false
    todo.forEach((n, i) => drawSprite(g, plain(n), ...at(i), SQUARE, SQUARE))
    const img = g.getImageData(0, 0, sheet.width, sheet.height), [px, py] = at(todo.length)
    if (!honest(g, px, py)) throw new Error('canvas readback does not return what was drawn')
    todo.forEach((n, i) => recolour(img, ...at(i), coloursOf(splitTone(n).tone)))
    g.putImageData(img, 0, 0)
    todo.forEach((n, i) => { const [sx, sy] = at(i); sprites[n] = { sheet, sx, sy } })
  } catch (e) {
    console.warn(`Ground in other colours skipped: ${e.message}`)
    for (const n of todo) sprites[n] = plain(n)
  }
  return todo.length
}

// Does a pixel written come back as it was? (the square is wiped by the caller's putImageData)
export function honest(g, x, y) {
  const one = g.getImageData(x, y, 1, 1), known = [12, 200, 77, 255]
  one.data.set(known)
  g.putImageData(one, x, y)
  const back = g.getImageData(x, y, 1, 1).data
  return known.every((v, i) => back[i] === v)
}

function recolour({ data, width }, x0, y0, colours) {
  for (let y = y0; y < y0 + SQUARE; y++) for (let x = x0; x < x0 + SQUARE; x++) {
    const i = (y * width + x) * 4, to = data[i + 3] ? colours.get(data[i] << 16 | data[i + 1] << 8 | data[i + 2]) : null
    if (to) { data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2] }
  }
}
