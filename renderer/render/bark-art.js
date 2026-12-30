// The birch-bark map's picture (what it knows: pocket/bark.js; where it hangs: render/bark.js): 80 x 80 dots, the
// game's own size of dot. The white side has the city drawn large and the country round it pressed to the edge; the
// brown inside has a region's landmarks on one winding line, and nothing of where they lie. Pure: colours into an array of numbers.
import { AROUND } from '../pocket/bark-places.js'

export const N = 80
// a colour as the four bytes a canvas takes, red first (0: no bark there)
const dot = c => (0xff000000 | parseInt(c.slice(5, 7), 16) << 16 | parseInt(c.slice(3, 5), 16) << 8 | parseInt(c.slice(1, 3), 16)) >>> 0
const INK = dot('#3f2631'), WHITE = dot('#ece3d2'), LENTICEL = dot('#c9b9a2'), PEEL = dot('#a5683a'), BROWN = dot('#cf9259'), GRAIN = dot('#bd7f49')
const BURN = dot('#5b3020'), COAST = dot('#8a5a3c'), HATCH = dot('#c4a98a'), SCORCH = dot('#7a4528')
const EMBER = dot('#e2532a'), GLOW = dot('#ffb83f'), HOT = dot('#ffe28a'), BLUE = dot('#3f8fc9'), PALE = dot('#9fd6ee')

const SIGNS = {
  castle: ['#.#.#', '#####', '#####', '##.##', '##.##'],
  church: ['..#..', '.###.', '..#..', '.###.', '#####', '##.##'],
  smithy: ['####.', '.####', '..##.', '.####'],
  fountain: ['.#.', '#.#', '.#.'],
  gate: ['##.##', '#...#', '#...#', '#...#'],
  // the mountain's
  mountain: ['....#........', '...###...#...', '..##.##.###..', '.##...###.##.', '##.....#...##'],
  boulder: ['..###.##..', '.####.###.', '####.#####', '####.#####', '###.######'],
  leaning: ['.....###', '....####', '...####.', '...###..', '..####..', '.####...', '########'],
  slag: ['...##.......', '..####..#...', '.##.###.##..', '#####.######'],
  // the marsh's
  marsh: ['....###.....', '..#######.##', '##.#########', '..#######.##', '....##......'],
  birch: ['..###..', '.#####.', '#######', '.#####.', '...#...', '...#...', '..#.#..', '..###..'],
  peat: ['...##.##...', '..#######..', '...........', '#.........#', '###########', '.#########.'],
  sunken: ['....#....', '...###...', '....#....', '...###...', '..#####..', '.#######.', '.........', '##.###.##'],
  faces: ['#######', '#######', '#.###.#', '#######', '###.###', '#.....#', '#######'],
  // the strand's
  strand: ['.#...#...#.', '.##.###.##.', '..#######..', '.#.#####.#.', '#..#.#.#..#', '..#..#..#..'],
  boats: ['.....#....', '....##....', '...###....', '.....#....', '##########', '.########.'],
  whale: ['..#.#......', '...#.......', '.######...#', '########.##', '#.########.', '.#######...'],
  wreck: ['#..#..#....', '#..#..#..#.', '##.#..#.##.', '.#########.', '..#######..'],
  tower: ['#.#.#', '#####', '.###.', '.#.#.', '.###.', '.###.', '#####'],
}
const DIRS = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]]

const noise = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }

function sheet(cells = new Uint32Array(N * N)) {
  const s = {
    cells,
    put(x, y, k) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < N && y < N && cells[y * N + x]) cells[y * N + x] = k },   // (never beside the bark)
    sign(name, cx, cy, k) { const g = SIGNS[name], x0 = cx - (g[0].length >> 1), y0 = cy - (g.length >> 1); g.forEach((row, j) => [...row].forEach((q, i) => { if (q === '#') s.put(x0 + i, y0 + j, k) })) },
    line(a, b, k, dash = 0) { const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1); for (let i = 0; i <= n; i++) if (!dash || i % (2 * dash) < dash) s.put(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, k) },
    // a sign burnt in whole: light on a scorched spot
    burnt(name, cx, cy, light) { for (let y = -6; y <= 6; y++) for (let x = -8; x <= 8; x++) if ((x / 8.3) ** 2 + (y / 6.3) ** 2 <= 1) s.put(cx + x, cy + y, BURN); s.sign(name, cx, cy, light) },
  }
  return s
}

// The bark itself, its upper and lower edge rolled over. `turned`: the brown inside.
function skin(turned) {
  const s = sheet(), top = x => 3 + Math.round(noise(Math.floor(x / 5), 1) * 2), low = x => 76 - Math.round(noise(Math.floor(x / 6), 2) * 2)
  for (let y = 0; y < N; y++) for (let x = 2; x < 78; x++) {
    const t = top(x), l = low(x), streak = Math.floor(y / 3), from = Math.floor(noise(streak, 7) * 60) + 4, long = 3 + Math.floor(noise(streak, 8) * 7)
    if (y < t - 1 || y > l + 1) continue
    s.cells[y * N + x] = x === 2 || x === 77 || y === t - 1 || y === l + 1 ? INK
      : y < t + 3 || y > l - 3 ? (turned ? WHITE : y === t + 2 || y === l - 2 ? PEEL : BROWN)
        : turned ? (noise(x, Math.floor(y / 9), 4) < 0.16 ? GRAIN : BROWN)
          : y % 3 === 0 && noise(streak, 9) < 0.5 && x >= from && x < from + long ? LENTICEL : WHITE
  }
  return s
}

// The white side: `sea(x, y)` says whether a tile of the outside map is water.
const { ways, walls, places, regions } = AROUND
const along = (table, k) => { let i = 0; while (i < table.length - 2 && k > table[i + 1][0]) i++; const [a, b] = [table[i], table[i + 1]]; return a[1] + (k - a[0]) * (b[1] - a[1]) / (b[0] - a[0]) }
const turnedOver = table => table.map(([a, b]) => [b, a])
export const dotOf = (x, y) => [Math.round(along(ways.x, x)), Math.round(along(ways.y, y))]
const tileOf = (px, py) => [Math.floor(along(turnedOver(ways.x), px)), Math.floor(along(turnedOver(ways.y), py))]
export function citySide(sea, won) {
  const s = skin(false), [x0, y0] = dotOf(walls.x0, walls.y0), [x1, y1] = dotOf(walls.x1, walls.y1)
  const wet = (x, y) => sea(...tileOf(x, y)), within = (x, y) => x > x0 - 3 && x < x1 + 3 && y > y0 - 3 && y < y1 + 3
  for (let y = 9; y < 71; y++) for (let x = 4; x < 76; x++) {
    if (within(x, y) || !wet(x, y)) continue
    if (!wet(x + 1, y) || !wet(x - 1, y) || !wet(x, y + 1) || !wet(x, y - 1)) s.put(x, y, COAST)
    else if (y % 4 === 1 && (x + y) % 7 < 3) s.put(x, y, HATCH)
  }
  const gates = Object.fromEntries(Object.entries(places).filter(([, p]) => p.gate).map(([id, p]) => [id, dotOf(p.x, p.y)])), open = (x, y) => Object.values(gates).some(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y) < 2)
  const [qx] = dotOf(places.quay.x, places.quay.y)
  for (let x = x0; x <= x1; x++) { if (!open(x, y0)) s.put(x, y0, BURN); if (Math.abs(x - qx) > 7) s.put(x, y1, BURN) }
  for (let y = y0; y <= y1; y++) { if (!open(x0, y)) s.put(x0, y, BURN); if (!open(x1, y)) s.put(x1, y, BURN) }
  for (const id of ['castle', 'church', 'smithy', 'fountain']) s.sign(id, ...dotOf(places[id].x, places[id].y), BURN)
  for (const [region, { sign, from, to }] of Object.entries(regions)) {
    s.line(from, to, BURN, 1)
    for (let y = -4; y <= 4; y++) for (let x = -8; x <= 8; x++) s.put(sign[0] + x, sign[1] + y, WHITE)   // (no water behind it)
    if (won.includes(region)) s.burnt(region, ...sign, WHITE); else s.sign(region, ...sign, SCORCH)
  }
  return s.cells
}

// The brown side: `count` landmarks, the last the guardian's, on a line that winds away from the city's side.
const SIDE = { mountain: [0, -1], marsh: [-1, 0], strand: [0, 1] }   // (which way the region lies from the city)
export function stopsOf(region, count) {
  const [dx, dy] = SIDE[region], gap = 52 / count
  return Array.from({ length: count + 1 }, (_, i) => {
    const on = i * gap - 25, off = i === 0 || i === count ? 0 : i % 2 ? -15 : 15
    return dx ? [Math.round(40 + dx * on), Math.round(40 + off)] : [Math.round(40 + off), Math.round(40 + dy * on)]
  })
}
export function regionSide(chain, { where, seen, next, won, wake }) {
  const s = skin(true), stops = stopsOf(where, chain.length), last = chain.indexOf(seen.at(-1)), to = won ? last : Math.min(last + 1, chain.length - 1)
  const met = [0, ...chain.flatMap((id, i) => (seen.includes(id) ? [i + 1] : []))]
  for (let i = 1; i < met.length; i++) s.line(stops[met[i - 1]], stops[met[i]], SCORCH)
  if (to > last) s.line(stops[last + 1], stops[to + 1], SCORCH, 2)
  const clear = ([cx, cy], rx, ry) => { for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) s.put(cx + x, cy + y, BROWN) }
  clear(stops[0], 4, 3); s.sign('gate', ...stops[0], BURN)
  chain.forEach((id, i) => {
    const at = stops[i + 1], sign = id === 'end' ? where : id
    if (seen.includes(id)) {
      if (id === 'end' && won) s.burnt(sign, ...at, HOT); else { clear(at, 7, 5); s.sign(sign, ...at, BURN) }
    } else if (id === next) {
      clear(at, 5, 5)
      for (let k = 0; k < 20; k++) if (k % 5 < 3) s.put(at[0] + Math.cos(k * Math.PI / 10) * 5, at[1] + Math.sin(k * Math.PI / 10) * 5, SCORCH)
    }
  })
  if (wake !== undefined) { const [x, y] = stops[wake === null ? 0 : chain.indexOf(wake) + 1], c = [x + 8, y - 3]; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, 1], [1, 1], [0, 2]]) s.put(c[0] + a, c[1] + b, BLUE); s.put(c[0], c[1] + 1, PALE); s.put(c[0], c[1], PALE); s.put(c[0], c[1] - 2, BLUE) }
  return s.cells
}

// The party, on a copy of either side: an ember, `t` seconds old.
function ember(s, x, y, t) {
  const f = t * 5 % 2 < 1
  for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, 1], [-1, 1], [1, -1]]) s.put(x + a, y + b, INK)
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) s.put(x + a, y + b, EMBER)
  s.put(x, y, f ? HOT : GLOW)
}
export function onCity(cells, { x, y }, trail, t) {
  const s = sheet(cells.slice())
  trail.forEach(([a, b], i) => s.put(...dotOf(a, b), i % 3 ? PEEL : SCORCH))
  const [px, py] = dotOf(x, y)
  ember(s, px, py, t); s.put(px, py - 3, t * 5 % 2 < 1 ? GLOW : INK)
  return s.cells
}
export function onRegion(cells, chain, { where, seen, won, step, dir }, steps, t) {
  const s = sheet(cells.slice()), stops = stopsOf(where, chain.length), last = chain.indexOf(seen.at(-1)) + 1
  // (between two signs and never on one; won: all the way back down the line)
  const end = chain.length - 0.3, on = won ? end * (1 - step / steps) : Math.min(last + 0.3 + 0.5 * step / steps, end), i = Math.min(Math.floor(on), chain.length - 1), [a, b] = [stops[i], stops[i + 1]]
  const x = Math.round(a[0] + (b[0] - a[0]) * (on - i)), y = Math.round(a[1] + (b[1] - a[1]) * (on - i)), [dx, dy] = dir === null ? [0, -1] : DIRS[dir]
  // its sparks: five of them, blown the way there (straight up, and short, beside it)
  for (let k = 0; k < 5; k++) {
    const u = (t * 0.7 + k / 5) % 1, r = 3 + u * (dir === null ? 5 : 13), w = Math.sin(t * 3 + k * 2.1) * u * 1.6
    s.put(x + dx * r - dy * w, y + dy * r + dx * w, u < 0.35 ? HOT : u < 0.7 ? GLOW : EMBER)
  }
  ember(s, x, y, t)
  return s.cells
}
