// The tall rocks of the strand (the Kalevanlinna map's third region), each a picture seen from the south and set by
// its foot, that covers the ground behind it and whoever stands there. All of them lie on one sheet
// with a text plan (assets/kaleva/strand-rocks.png and .txt), and may be repainted: from there on those two are what counts.
//
// In the text a rock is a line,
//   rock 7 sheet 12,0 strand 301,262 size 9x8 sea 35,28,21,14,7,0
// its number; the tile of the sheet and the tile of the strand's map its north-west corner lies on; its size in tiles;
// how many dots of its foot are under water at each of the six levels of the sea. Then its rows, a letter a
// tile: `#` stops him, a space is the land's (monuments.js). Lines that begin with `;` are notes.
// Pure; DOM-free, and never part of the game. Pictures are { width, height, pixels }, four bytes a pixel.
import { readMonument } from './monuments.js'
import { noise } from './strand-noise.js'
import { COLOURS } from '../data/strand-beds.js'

const PX = 16, FILE = 'strand-rocks', LEVELS = 6
const PAST = 8                     // dots: a foot may be painted so far beyond the tiles that stop him
export const THING = 100           // and its number: the thing it opens as (render/see-behind.js), no two of them the same

// The rocks, or an error that names the rock and the tile of the first slip:
//   { n, x, y, w, h, sea, cells, picture, foot }
// `cells` as readMonument has them; `picture` its own part of the sheet; `foot` the lowest painted row of each column of that, -1 for none.
export function readRocks(text, sheet) {
  const lines = text.replaceAll('\r', '').replace(/\n$/, '').split('\n').filter(line => !line.startsWith(';')), rocks = []
  for (let l = 0; l < lines.length;) {
    const said = /^rock (\d+) sheet (\d+),(\d+) strand (\d+),(\d+) size (\d+)x(\d+) sea ([\d,]+)\s*$/.exec(lines[l])
    if (!said) throw new Error(`${FILE}.txt: '${lines[l]}'`)
    const [n, sx, sy, x, y, w, h] = said.slice(1, 8).map(Number), sea = said[8].split(',').map(Number), file = `${FILE}.txt rock ${n}`
    let end = ++l
    while (end < lines.length && !lines[end].startsWith('rock ')) end++
    if (rocks.some(r => r.n === n)) throw new Error(`${file}: there are two`)
    if ((sx + w) * PX > sheet.width || (sy + h) * PX > sheet.height) throw new Error(`${file}: past the edge of the sheet`)
    if (sea.length !== LEVELS || sea.some((v, k) => v > (sea[k - 1] ?? v))) throw new Error(`${file}: sea ${sea}: ${LEVELS} numbers, none higher than the one before`)
    const rock = { n, x, y, w, h, sea, sx, sy, picture: part(sheet, sx * PX, sy * PX, w * PX, h * PX) }
    const bare = { width: w * PX, height: h * PX, pixels: new Uint8Array(w * h * PX * PX * 4) }
    rock.cells = readMonument(FILE, ['floor land', ...lines.slice(l, end)].join('\n') + '\n', { ground: bare, stands: rock.picture }, { w, h, reach: 0 }, file).cells
    for (const c of rock.cells) if (c.stands) c.thing = THING + n
    rock.foot = footOf(rock.picture)
    onItsFoot(rock, file)
    rocks.push(rock); l = end
  }
  allTold(rocks, sheet)
  return rocks
}
const painted = ({ width, pixels }, x, y) => pixels[(y * width + x) * 4 + 3] > 0
function part({ width, pixels }, x, y, w, h) {
  const out = new Uint8Array(w * h * 4)
  for (let v = 0; v < h; v++) out.set(pixels.subarray(((y + v) * width + x) * 4, ((y + v) * width + x + w) * 4), v * w * 4)
  return { width: w, height: h, pixels: out }
}
// The lowest painted row of each column of a picture, -1 where there is none.
export const footOf = picture => Int32Array.from({ length: picture.width }, (_, x) => { let y = picture.height - 1; while (y >= 0 && !painted(picture, x, y)) y--; return y })

// where its foot is painted he is stopped, by that tile or one it reaches a few dots beyond
function onItsFoot({ w, h, cells, foot }, file) {
  const stops = cells.filter(c => c.kind === 'stop')
  foot.forEach((y, x) => {
    if (y < 0) return
    const near = stops.some(({ dx, dy }) => Math.max(dx * PX - x, x - dx * PX - PX + 1, dy * PX - y, y - dy * PX - PX + 1) <= PAST)
    if (!near) throw new Error(`${file} ${x >> 4},${y >> 4}: its foot is painted past what stops him`)
  })
}
// nothing on the sheet lies outside every rock's box
function allTold(rocks, sheet) {
  const off = ({ sx, sy, w, h }, x, y) => Math.max(sx - x, x - sx - w + 1, sy - y, y - sy - h + 1)
  for (let y = 0; y < sheet.height / PX; y++) for (let x = 0; x < sheet.width / PX; x++) {
    if (rocks.some(r => off(r, x, y) <= 0)) continue
    let any = false
    for (let v = 0; v < PX && !any; v++) for (let u = 0; u < PX && !any; u++) any = painted(sheet, x * PX + u, y * PX + v)
    if (!any) continue
    const r = rocks.reduce((a, b) => (off(b, x, y) < off(a, x, y) ? b : a))
    throw new Error(`${FILE}.txt rock ${r.n} ${x - r.sx},${y - r.sy}: painted past its size, ${r.w}x${r.h}`)
  }
}

// What is left of a picture whose foot (footOf) stands `deep` dots under water: cut there, with foam along the cut.
// `wet(x)`: is there water before its foot in that column? Where there is none it stands on sand that lies as
// high, and its outline runs along the cut.
export function cutAt(picture, foot, deep, wet = deep < 1 ? () => false : () => true) {
  const { width, height, pixels } = picture, out = pixels.slice(), foam = COLOURS.foam.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)))
  const put = (x, y, c) => { if (y < height) out.set([c[0], c[1], c[2], 255], (y * width + x) * 4) }
  for (let x = 0; x < width; x++) {
    const low = foot[x], water = wet(x)
    if (low < 0 || (deep < 1 && !water)) continue
    const end = deep < 1 ? low + 1 : low - deep
    for (let y = Math.max(0, end); y <= low; y++) out.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4)
    if (end < 1 || !painted(picture, x, end - 1)) continue
    if (water) [[0, 0, 0.26], [1, 0, 0.5], [2, 1, 0.55]].forEach(([dy, c, much]) => { if (noise(x / 5, dy * 1.7, 401) > much) put(x, end + dy, foam[c]) })
    else for (const dy of [1, 2]) if (end - dy >= 0) put(x, end - dy, pixels.subarray((low * width + x) * 4))
  }
  return { width, height, pixels: out }
}
// A rock as it stands at level k of the sea on the land `shore` (strand-heights.js).
export function rockAt({ x, y, w, cells, picture, foot, sea }, { step, w: wide }, k) {
  const before = new Array(w).fill(false)          // is it sea, tile for tile, before its foot?
  for (let dx = 0; dx < w; dx++) { const low = Math.max(...cells.filter(c => c.dx === dx && c.kind === 'stop').map(c => c.dy)); if (low >= 0) before[dx] = step[(y + low + 1) * wide + x + dx] > k }
  return cutAt(picture, foot, sea[k], c => before[c >> 4])
}
