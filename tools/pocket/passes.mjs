// The ten passes of the mountain region (PASSES), and how wide each is: the
// widest square body that gets through it from the middle of one country to the
// middle of the next (passWidths; test/kaleva-planned.test.js holds each to
// five). The live walk goes through all of them (kaleva-walk.mjs --passes).
// Rock and water are in its way; trees are not (they are taken up one by one
// where they shut anything), nor is what somebody built. Each pass is measured
// alone, the rest of its range walled off, so a wide pass does not lend its
// width to a narrow one beside it. Places are [across, depth].
// Pure; Node only.
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { isRock } from '../../renderer/pocket/stones.js'
import { isWaterSkin } from '../../renderer/terrain/lib.js'
import { TILE } from '../../renderer/systems/entities.js'

// `line`: how deep in the middle of its range lies; between which columns he
// crosses that; from where he comes and to where he goes. (The pass at 440 is
// come to from the golden valley and from the grove south of it: the narrower
// way counts.) Read off the finished land: a pass comes out up to twenty tiles
// from the plan's numbers.
export const PASSES = [
  { name: 'the pass at 118', line: 150, x0: 40, x1: 156, from: [[120, 104]], to: [120, 184] },
  { name: 'the boulder\'s pass', line: 150, x0: 200, x1: 330, from: [[234, 92]], to: [250, 176] },
  { name: 'the pass at 406', line: 150, x0: 340, x1: 460, from: [[420, 112]], to: [420, 180] },
  { name: 'the pass at 66', line: 217, x0: 30, x1: 84, from: [[66, 190]], to: [66, 244] },
  { name: 'the bowl\'s pass', line: 217, x0: 150, x1: 262, from: [[212, 196]], to: [214, 242] },
  { name: 'the pass at 326', line: 217, x0: 296, x1: 356, from: [[326, 182]], to: [340, 244] },
  { name: 'the pass at 440', line: 217, x0: 420, x1: 470, from: [[396, 168], [434, 174]], to: [434, 236] },
  { name: 'the pass at 112', line: 296, x0: 60, x1: 190, from: [[112, 262]], to: [112, 322] },
  { name: 'the pass at 300', line: 296, x0: 240, x1: 356, from: [[312, 262]], to: [304, 326] },
  { name: 'the pass at 402', line: 296, x0: 370, x1: 460, from: [[392, 262]], to: [408, 318] },
]
export const WALL = 2   // the rest of a range is walled off this far to either side of its line
const MOST = 21   // no wider body is tried
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]

export function passWidths(map) {
  const T = kalevaMouth('mountain'), h = map.length, w = map[0].length
  const at = (x, d) => T.cell(x, d)
  const hard = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = map[y][x]
    if (isRock(c.overlay) || (isWaterSkin(c.skin) && c.tile !== TILE.FLOOR)) hard[y * w + x] = 1
  }
  const roomFor = bodies(hard, w, h), out = []
  for (const { name, line, x0, x1, from, to } of PASSES) {
    const walled = hard.slice()
    for (let x = 0; x < w; x++) if (x < x0 || x > x1) for (let k = -WALL; k <= WALL; k++) walled[at(x, line + k).y * w + x] = 1
    const body = bodies(walled, w, h), end = roomiest(roomFor, at(...to), w)
    out.push({ name, wide: Math.min(...from.map(p => widest(body, roomiest(roomFor, at(...p), w), end, w, h))) })
  }
  return out
}

// for each cell the widest square round it that nothing hard stands in
function bodies(hard, w, h) {
  const sum = new Int32Array((w + 1) * (h + 1)), out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = hard[y * w + x] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 1; k <= MOST; k++) {
    const ax = x - ((k - 1) >> 1), ay = y - ((k - 1) >> 1), bx = x + (k >> 1) + 1, by = y + (k >> 1) + 1
    if (ax < 0 || ay < 0 || bx > w || by > h || sum[by * (w + 1) + bx] - sum[ay * (w + 1) + bx] - sum[by * (w + 1) + ax] + sum[ay * (w + 1) + ax]) break
    out[y * w + x] = k
  }
  return out
}
// the roomiest cell within 6 of a spot, the nearer of two alike
function roomiest(body, c, w) {
  let best = -Infinity, cell = null
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    const i = (c.y + dy) * w + c.x + dx, v = body[i] - 0.05 * Math.hypot(dx, dy)
    if (v > best) { best = v; cell = i }
  }
  return cell
}
// the widest body that gets from one cell to another (0: none does)
function widest(body, from, to, w, h) {
  const best = new Uint8Array(w * h), done = new Uint8Array(w * h), queue = Array.from({ length: MOST + 1 }, () => [])
  best[from] = body[from]; queue[body[from]].push(from)
  for (let k = MOST; k > 0; k--) while (queue[k].length) {
    const i = queue[k].pop()
    if (done[i]) continue
    if (i === to) return k
    done[i] = 1
    const x = i % w, y = (i - x) / w
    for (const [dx, dy] of N4) {
      const X = x + dx, Y = y + dy, j = Y * w + X
      if (X < 0 || Y < 0 || X >= w || Y >= h || done[j]) continue
      const v = Math.min(k, body[j])
      if (v > best[j]) { best[j] = v; queue[v].push(j) }
    }
  }
  return 0
}
