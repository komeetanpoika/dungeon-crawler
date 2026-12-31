// What shows along the edges of the strand's standing rock (the Kalevanlinna map's third region), its cliffs and its tall rocks,
// worked out dot by dot once these lie on their tiles: the bushes on a cliff's upper edge; the pale line the water draws round a
// foot; and the foam of the waves that break there, which follows that foot, however it is painted.
// `under`: a Map by tile of { dots }, what lies under people (kaleva-strand.js). Pure; DOM-free, and never part of the game.
import { RANKS, isWater } from '../data/strand-beds.js'
import { CRASH, PICTURES } from '../render/waves.js'
import { W } from './plan-strand.js'
import { PIECES, TALL } from './strand-cliffs.js'
import { rnd } from './strand-noise.js'
import { PX } from './strand-squares.js'

const dotAt = (under, X, Y) => under.get((Y >> 4) * W + (X >> 4))?.dots[(Y & 15) * PX + (X & 15)] ?? 0

// ---- the bushes ----
// Each on the sheet of the cliffs (assets/kaleva/strand-cliffs.png), in the row under their pieces, in dots: its first column there, how wide and
// how high it is, and which of its rows lies on the rock's edge (what is under that hangs over it)
export const BUSHES = {
  scrub1: [0, 30, 18, 14], scrub2: [32, 18, 15, 11], scrub3: [52, 44, 21, 16], scrub4: [98, 27, 17, 10], scrub5: [127, 35, 16, 11],
  tyrni1: [164, 27, 19, 14], tyrni2: [193, 20, 14, 10], tyrni3: [215, 39, 19, 12],
  ling1: [256, 26, 12, 8], ling2: [284, 16, 11, 7], ling3: [302, 34, 12, 8],
}
// what grows on which ground: green scrub, heather among it on the heath, sea buckthorn on bare rock and on the salt
const GROWS = {
  grass: ['scrub1', 'scrub3', 'scrub2', 'scrub5', 'scrub4'],
  heath: ['scrub1', 'ling1', 'scrub3', 'scrub4', 'ling3', 'scrub2', 'scrub5', 'ling2'],
  rock: ['tyrni1', 'scrub4', 'tyrni3', 'scrub2', 'tyrni2'],
  salt: ['tyrni3', 'tyrni2', 'tyrni1'],
}
const TOGETHER = 3, BARE = [18, 74]     // so many of them at most, then so many dots of bare edge
const LEVEL = 11                        // dots: a bush grows where the edge under it goes up and down no more than that
const SEEK = 12, ON = 3                 // dots: how far on room is looked for, before another is tried, and in what steps

// Those of all the cliffs, each { X, Y, x, y, w, h, square }: the dot of its corner; the tiles it lies on; and its dots on one of these.
export function bushesOn({ plan, cliffs }, under, { width, height, pixels }) {
  const top = height - Math.max(...Object.values(BUSHES).map(b => b[2])), dice = (a, b, salt) => rnd(a, b, plan.seed + 720 + salt), out = []
  // a tile's worth of a bush that lies with its corner on (X, Y)
  const cut = ([from, w, h], X, Y, x, y) => {
    const dots = new Uint32Array(PX * PX), to = new Uint8Array(dots.buffer)
    for (let v = 0; v < PX; v++) for (let u = 0; u < PX; u++) {
      const a = x * PX + u - X, b = y * PX + v - Y, i = ((top + b) * width + from + a) * 4
      if (a >= 0 && b >= 0 && a < w && b < h) to.set(pixels.subarray(i, i + 4), (v * PX + u) * 4)
    }
    return dots
  }
  for (const cliff of cliffs) {
    // its edge, a row to each column of dots where something grows
    const edge = new Map(), ids = GROWS[RANKS[cliff[0].top]], here = []
    for (const { x, y, piece } of cliff) [...PIECES[piece].turf].forEach((is, k) => { if (is === '#') for (let X = (x + k) * PX; X < (x + k + 1) * PX; X++) edge.set(X, edgeAt(under, X, y)) })
    const first = Math.min(...edge.keys()), end = first + edge.size
    const lies = (id, X) => {
      const [, w, , root] = BUSHES[id], rows = Array.from({ length: w - 4 }, (_, k) => edge.get(X + 2 + k)).sort((a, b) => a - b)
      return X + w <= end && !rows.includes(undefined) && rows.at(-1) - rows[0] <= LEVEL ? rows[rows.length >> 1] - root : null
    }
    const put = (id, X) => {
      const [, w, h] = BUSHES[id], Y = lies(id, X), x = X >> 4, y = Y >> 4
      here.push(id)
      out.push({ id, X, Y, x, y, w: ((X + w - 1) >> 4) - x + 1, h: ((Y + h - 1) >> 4) - y + 1, square: (u, v) => [cut(BUSHES[id], X, Y, x + u, y + v), null] })
    }
    // the next of them at X or a little further on, never the one before it, nor the one before that where there are more than three: [id, its X], or nothing
    const next = X => {
      const from = Math.floor(ids.length * dice(X, 2, 3))
      for (let n = 0; n < ids.length; n++) {
        const id = ids[(from + n) % ids.length]
        if (!here.slice(ids.length > 3 ? -2 : -1).includes(id)) for (let at = X; at <= X + SEEK; at += ON) if (lies(id, at) !== null) return [id, at]
      }
    }
    for (let X = first + Math.floor(24 * dice(first, cliff[0].y, 0)); X < end; X += BARE[0] + Math.floor((BARE[1] - BARE[0]) * dice(X, 5, 1))) {
      for (let n = 1 + Math.floor(TOGETHER * dice(X, 1, 2)); n > 0 && X < end; n--) {
        const found = next(X)
        if (!found) { X += SEEK; continue }
        put(...found)
        X = found[1] + BUSHES[found[0]][1] - 3 + Math.floor(9 * dice(X, 3, 4))
      }
    }
    for (let X = first; X < end && !here.length; X++) { const found = next(X); if (found) put(...found) }
  }
  return out
}
// The row of dots a cliff's edge is on: down from its top the first that is neither clear nor the ground on it.
function edgeAt(under, X, y) {
  let turf = 0
  for (let Y = (y - TALL + 1) * PX; Y < (y + 1) * PX; Y++) {
    const dot = dotAt(under, X, Y)
    if (!dot) continue
    if (!turf) { turf = dot; if (!(Y & 15)) continue; return Y }
    if (dot !== turf) return Y
  }
}

// ---- its foot ----
const PALE = 0xffe8eebd                 // #bdeee8, the line where the water ends on a beach too (strand-grounds.png)
const REACH = 8                         // dots: how far up or down of its tile's edge a foot may go
// Where rock ends on the tile (x, y) of its foot, by columns: how many dots beyond the lower edge of that tile its last one lies, -99 where there is none.
export const footOf = (under, x, y) => Int8Array.from({ length: PX }, (_, u) => {
  for (let v = 2 * PX - 1; v >= 0; v--) if (dotAt(under, x * PX + u, y * PX + v)) return Math.max(-REACH, Math.min(REACH, v + 1 - PX))
  return -99
})
// What of a beach's wave comes up to rock that stands there: the half of it on the west of that, or the one on the east.
export const half = west => Int8Array.from({ length: PX }, (_, u) => ((u < PX / 2) === west ? 0 : -99))
// A line of one dot round it wherever it stands in water. `feet`: the tiles of foot; `bed`: the ground of the land; `put(x, y, dots)` lays them.
export function waterline(under, feet, bed, put) {
  const lines = new Map()
  for (const i of feet) {
    const X0 = (i % W) * PX, Y0 = Math.floor(i / W) * PX
    for (let Y = Y0; Y < Y0 + 2 * PX; Y++) for (let X = X0 - 1; X <= X0 + PX; X++) {
      const at = (Y >> 4) * W + (X >> 4)
      if (dotAt(under, X, Y) || !isWater(bed[at]) || !(dotAt(under, X, Y - 1) || dotAt(under, X - 1, Y) || dotAt(under, X + 1, Y))) continue
      if (!lines.has(at)) lines.set(at, new Uint32Array(PX * PX))
      lines.get(at)[(Y & 15) * PX + (X & 15)] = PALE
    }
  }
  for (const [at, dots] of lines) put(at % W, Math.floor(at / W), dots)
}

// ---- the foam there ----
// The sheet it is on (assets/kaleva/strand-spray.png), painted from the sheet of waves, on which the four columns from CRASH on show one
// breaking on a foot as straight as a ruler: every different foot once, 128 to a row, two tiles high, in each of a wave's pictures one
// under another. add(foot, column) -> the column such a wave is told by (render/waves.js), painted from that one; picture() the sheet.
export function makeSpray({ width, pixels }) {
  const names = new Map(), list = [], from = new Uint32Array(pixels.buffer.slice(pixels.byteOffset, pixels.byteOffset + pixels.byteLength))
  return {
    add(foot, column) {
      const key = `${column}:${foot}`
      if (!names.has(key)) { names.set(key, CRASH + list.length); list.push([foot, column]) }
      return names.get(key)
    },
    picture() {
      const wide = 128 * PX, high = Math.max(1, Math.ceil(list.length / 128)) * PICTURES * 2 * PX, out = new Uint32Array(wide * high)
      list.forEach(([foot, column], n) => {
        for (let p = 0; p < PICTURES; p++) for (let u = 0; u < PX; u++) if (foot[u] >= -REACH) for (let v = 0; v < PX; v++) {
          const dot = from[(p * PX + v) * width + column * PX + u]
          if (dot) out[(((n >> 7) * PICTURES + p) * 2 * PX + PX / 2 + v + foot[u]) * wide + (n & 127) * PX + u] = dot
        }
      })
      return { width: wide, height: high, pixels: new Uint8Array(out.buffer) }
    },
  }
}
