// The strand's own ground, painted from one small sheet of tiles (assets/kaleva/strand-grounds.png), that may be
// repainted. Its rows are the grounds of LAYERS, the lower ones first. A border is laid by the corner: a tile of 16 dots lies
// round the corner between four cells, and which of the four are of a ground (or of one that lies over it) says which tile of its row it
// is: 1 for the north-west one, 2 north-east, 4 south-west, 8 south-east. Column 15 is a whole tile of the ground, as are
// columns 0 and 16 to 19, which are a little different and laid here and there. A tile reaches a few dots past its own ground (a
// waterline, a fringe of grass), over whatever lies there.
//
// A dot is a sixteenth of a tile, a colour a number as an image's data has it, 0 clear. The painter fills a list of dots, some
// rows of cells at a time: render/tile-layer.js `setBeds`.
import { RANKS } from '../data/strand-beds.js'
import { noise, rnd } from '../pocket/strand-noise.js'
import { honest } from './tones.js'

export const COLUMNS = 20, T = 16
// between the shallows and the deep lies a tile of middling water: it is no ground of a cell, but worked out here
export const LAYERS = ['sea', 'mid', 'shoal', 'wet', 'dry', 'earth', 'salt', 'grass', 'heath', 'rock']
const MID = 1, SHOAL = 2, WHOLE = 15, OTHER = [0, 16, 17, 18, 19]
const LAYER = RANKS.map(n => LAYERS.indexOf(n))
// how many in a hundred of a ground's whole tiles are each of the five others
const SOME = { sea: [9, 9, 9, 7, 7], mid: [8, 8], shoal: [26, 26, 5, 5, 3], wet: [5, 1, 5], dry: [4, 4, 1], salt: [5, 5, 4], heath: [11, 11, 8, 8, 5], rock: [8, 8, 7, 3] }

// The sheet's dots, or null where the browser gives no true ones back (or the sheet is
// not what it should be): then the plain tiles are drawn. `makeCanvas(w, h)` an empty canvas.
export function readGrounds(img, makeCanvas) {
  const w = COLUMNS * T, h = LAYERS.length * T
  try {
    if (img.width !== w || img.height !== h) throw new Error(`strand-grounds.png is ${img.width} x ${img.height}, not ${w} x ${h}`)
    const g = makeCanvas(w, h).getContext('2d', { willReadFrequently: true })
    if (!honest(g, 0, 0)) throw new Error('canvas readback does not return what was drawn')
    g.imageSmoothingEnabled = false
    g.drawImage(img, 0, 0)
    return { dots: new Int32Array(g.getImageData(0, 0, w, h).data.buffer) }
  } catch (e) {
    console.warn(`The strand's ground is drawn with plain tiles: ${e.message}`)
    return null
  }
}

// which whole tile of a ground lies at a tile of the strand: heather and the marks in rock lie together in places, with none between
const GATHERED = { heath: 1 / 5, rock: 1 / 6 }
export function wholeAt(layer, x, y) {
  const name = LAYERS[layer], some = SOME[name] ?? [], freq = GATHERED[name]
  let n = 100 * rnd(x, y, 7100 + layer)
  if (freq) { const thick = noise(x * freq + 40, y * freq + 40, 7200 + layer); if (thick < 0.52) return WHOLE; n /= 1 + 2.4 * (thick - 0.52) }
  for (let k = 0; k < some.length; k++) if ((n -= some[k]) < 0) return OTHER[k]
  return WHOLE
}

// paint(field, x0, y0, w, h, out): the w x h tiles from (x0, y0) of a map into `out`, a Uint32Array
// of their dots, row by row; false, and `out` left alone, where there is nothing to paint.
// field: { rank(x, y), bed(x, y) } of a tile of the map (strand-beds.js), and (dx, dy), what a tile's
// place is moved by to be the strand's own tile, which the whole tiles lie by.
export function makePainter({ dots }) {
  const WIDE = COLUMNS * T, EDGE = 2      // (two tiles round the box: the middling water goes by its neighbours)
  let ranks = new Int8Array(400), layers = new Int8Array(400), beds = new Uint8Array(400)
  // n x n dots of a tile of the sheet, from its dot (u, v), to the dot (ox, oy) of the box
  function copy(layer, column, u, v, n, out, stride, ox, oy, all) {
    for (let j = 0; j < n; j++) {
      let from = (layer * T + v + j) * WIDE + column * T + u, to = (oy + j) * stride + ox
      for (let i = 0; i < n; i++, from++, to++) { const c = dots[from]; if (c || all) out[to] = c }
    }
  }
  return function paint(field, x0, y0, w, h, out) {
    const sw = w + 2 * EDGE, sh = h + 2 * EDGE, stride = w * T
    if (ranks.length < sw * sh) { ranks = new Int8Array(sw * sh); layers = new Int8Array(sw * sh); beds = new Uint8Array(sw * sh) }
    let any = false
    for (let y = 0, k = 0; y < sh; y++) for (let x = 0; x < sw; x++, k++) {
      const X = x0 + x - EDGE, Y = y0 + y - EDGE, r = ranks[k] = field.rank(X, Y)
      beds[k] = r >= 0 && field.bed(X, Y) ? 1 : 0
      layers[k] = r < 0 ? -1 : LAYER[r]
      if (beds[k] && x >= EDGE - 1 && y >= EDGE - 1 && x <= w + EDGE && y <= h + EDGE) any = true
    }
    if (!any) return false
    // (deep water beside the strand's shallows or land; the city's own water has its look's)
    for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
      const k = y * sw + x
      if (layers[k] !== 0) continue
      for (let v = -1; v <= 1 && layers[k] === 0; v++) for (let u = -1; u <= 1; u++) if (beds[k + v * sw + u] && ranks[k + v * sw + u] > 0) { layers[k] = MID; break }
    }
    out.fill(0, 0, stride * h * T)
    let did = false
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y + EDGE) * sw + x + EDGE, own = layers[k], bed = beds[k]
      if (own < 0) continue
      // what lies round it; one that is none of the grounds is taken for this one, and beside a plain tile another plain one
      // (where those two meet the game has its own edge)
      const at = j => (layers[j] < 0 || !(bed || beds[j]) ? own : layers[j])
      const n = at(k - sw), s = at(k + sw), e = at(k + 1), we = at(k - 1), X = x0 + x + field.dx, Y = y0 + y + field.dy
      const nw = at(k - sw - 1), ne = at(k - sw + 1), sw_ = at(k + sw - 1), se = at(k + sw + 1), ox = x * T, oy = y * T
      if (n === own && s === own && e === own && we === own && nw === own && ne === own && sw_ === own && se === own) {
        if (!bed) continue
        copy(own, wholeAt(own, X, Y), 0, 0, T, out, stride, ox, oy, true)
        did = true
        continue
      }
      for (let q = 0; q < 4; q++) {
        // the four round this quarter's corner: north-west, north-east, south-west, south-east
        const [a, b, c, d] = q === 0 ? [nw, n, we, own] : q === 1 ? [n, ne, own, e] : q === 2 ? [we, own, sw_, s] : [own, e, s, se]
        const low = Math.min(a, b, c, d), high = Math.max(a, b, c, d), qx = ox + (q & 1) * 8, qy = oy + (q >> 1) * 8
        if (low === high && !bed) continue
        // (in the corner's tile this quarter lies across from where it lies in the cell)
        const u = q & 1 ? 0 : 8, v = q >> 1 ? 0 : 8
        copy(low, WHOLE, u ^ 8, v ^ 8, 8, out, stride, qx, qy, true)
        for (let l = low + 1; l <= high; l++) if (a === l || b === l || c === l || d === l) copy(l, (a >= l ? 1 : 0) | (b >= l ? 2 : 0) | (c >= l ? 4 : 0) | (d >= l ? 8 : 0), u, v, 8, out, stride, qx, qy, false)
        did = true
      }
    }
    return did
  }
}
