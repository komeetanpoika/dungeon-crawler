// A pocket region's inside: each gate's 1:1 copy of the outside, blending
// past an invisible line into a deep desert whose dunes rise towards the
// middle, a few landmarks to steer by, and an oasis at the centre. Built
// once, with the run (session.js), from the topology and the finished
// outside map; the copies are brought in step again at every switch.
import { MapBuilder, shoreline } from '../terrain/lib.js'
import { GRASS } from '../terrain/kit.js'
import { stampSandEdge } from '../terrain/beach.js'
import { hash } from '../terrain/edges.js'
import { sandSkinAt, layDunes } from '../wilds/desert-art.js'
import { withDeep, SPIRE, CAIRN, PALM, REEDS } from '../wilds/desert.js'
import { POCKET_SEED, RIDGE } from './layout.js'
import { COPY, BLEND, VIRTUAL } from './topology.js'
import { cellsOf, ridgeSkin, isRidge } from './outside.js'

const smooth = t => t * t * (3 - 2 * t)
const LANDMARKS = 6, LANDMARK_APART = 40
export const OASIS = { r: 6, pond: [3, 2], palms: 5 }

// An oasis round (oasis.x, oasis.y): green ground, a pond, palms round it
// and reeds at its edge.
export function layOasis(b, oasis) {
  for (let dy = -OASIS.r; dy <= OASIS.r; dy++) for (let dx = -OASIS.r; dx <= OASIS.r; dx++) {
    if (dx * dx + dy * dy > OASIS.r * OASIS.r) continue
    const x = oasis.x + dx, y = oasis.y + dy
    const [rx, ry] = OASIS.pond
    if ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1) { b.g(x, y, (x + y) & 1 ? 'ow_water_1' : 'ow_water_0'); b.block(x, y) }
    else b.g(x, y, GRASS[hash(x, y, 44) % GRASS.length])
  }
  for (let i = 0; i < OASIS.palms; i++) {
    const a = (i / OASIS.palms) * Math.PI * 2 + 0.4
    const x = oasis.x + Math.round(Math.cos(a) * 5), y = oasis.y + Math.round(Math.sin(a) * 4)
    b.p(x, y - 1, PALM[0]); b.p(x, y, PALM[1])
  }
  for (const [dx, dy] of [[-4, 0], [4, 1], [0, 3], [-2, -3]]) b.p(oasis.x + dx, oasis.y + dy, REEDS[hash(dx, dy, 45) % REEDS.length], { walkable: true })
}

export function buildInside(topology, outsideMap) {
  const T = topology, { w, h } = T, sq = T.square
  const b = new MapBuilder('pocket-inside', 'pocket', 'pocket', w, h)
  const mid = { x: sq.x0 + sq.size / 2, y: sq.y0 + sq.size / 2 }
  const inSquare = (x, y) => x >= sq.x0 && y >= sq.y0 && x < sq.x0 + sq.size && y < sq.y0 + sq.size
  const rimDist = (x, y) => Math.min(x - sq.x0, y - sq.y0, sq.x0 + sq.size - 1 - x, sq.y0 + sq.size - 1 - y)
  // the copy's outside tile for (x, y) by the nearest gate's offset, and how far that gate is
  const near = (x, y) => T.patchOf(x, y)
  const copyCell = (x, y, n) => outsideMap[y + n.gate.offset.dy]?.[x + n.gate.offset.dx]
  // the outside cell a tile is a copy of (a gate's copy, and the land outside the gate past it), or null
  const copied = (x, y) => { const l = T.lookAt(x, y); return l.copy ? { X: l.X, Y: l.Y, cell: outsideMap[l.Y]?.[l.X] } : null }
  // ridge anywhere inside: the copy's own ridge in a patch, else the square's outer rings
  const rock = (x, y) => {
    const c = copied(x, y)
    if (c) return isRidge(c.X, c.Y)
    return inSquare(x, y) && rimDist(x, y) < RIDGE
  }

  // ground and the shut country round the square
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = near(x, y), c = copied(x, y)
    if (c) { b.g(x, y, c.cell?.skin ?? 'ow_grass_0'); continue }
    if (!inSquare(x, y)) { b.g(x, y, GRASS[hash(x, y, 41) % GRASS.length]); b.p(x, y, 'ow_tree_small'); continue }
    const deepSand = sandSkinAt(POCKET_SEED, x + VIRTUAL, y + VIRTUAL)
    // the invisible line: the copy's ground thins into the deep's over BLEND tiles
    if (n && n.d <= COPY + BLEND && hash(x, y, 43) / 4294967296 >= smooth((n.d - COPY) / BLEND)) b.g(x, y, copyCell(x, y, n)?.skin ?? deepSand)
    else b.g(x, y, deepSand)
    if (rock(x, y)) b.p(x, y, ridgeSkin(rock, x, y))
  }

  // the oasis: green ground, a pond, palms round it and reeds at its edge
  const oasis = { x: Math.floor(mid.x), y: Math.floor(mid.y) }
  layOasis(b, oasis)

  // landmarks to steer by, deep enough to matter and well apart
  const landmarks = []
  for (let i = 0; i < 4000 && landmarks.length < LANDMARKS; i++) {
    const x = sq.x0 + 8 + Math.floor((hash(i, 1, 46) / 4294967296) * (sq.size - 16))
    const y = sq.y0 + 8 + Math.floor((hash(i, 2, 46) / 4294967296) * (sq.size - 16))
    if (T.depthOf(x, y) < 0.3 || Math.hypot(x - oasis.x, y - oasis.y) < 20) continue
    if (!landmarks.every(l => Math.hypot(l.x - x, l.y - y) >= LANDMARK_APART)) continue
    if (landmarks.length % 2 === 0) { b.p(x, y - 1, SPIRE[0]); b.p(x, y, SPIRE[1]) }
    else b.p(x, y, CAIRN)
    landmarks.push({ x, y })
  }

  // dunes in the deep only: never in a patch or its band, by the ridge, the
  // landmarks or the oasis
  const kept = (x, y) => Math.hypot(x - oasis.x, y - oasis.y) <= OASIS.r + 3 || landmarks.some(l => Math.abs(l.x - x) <= 3 && Math.abs(l.y - y) <= 4)
  const open = (x, y) => b.in(x, y) && inSquare(x, y) && rimDist(x, y) >= RIDGE + 3 && !near(x, y) && !kept(x, y) && b.prop[y][x] === -1
  const ripple = b.palette.map(n => /^ow_sand_ripple_/.test(n))
  const flat = (x, y) => !b.in(x, y) || !inSquare(x, y) || !!near(x, y) || kept(x, y) || !ripple[b.ground[y][x]]
  withDeep((X, Y) => T.depthOf(X - VIRTUAL, Y - VIRTUAL),
    () => layDunes(b, { X0: VIRTUAL, Y0: VIRTUAL, seed: POCKET_SEED, open, flat, country: () => 'desert' }))

  stampSandEdge(b)
  shoreline(b)
  const map = cellsOf(b)
  // the copies are the outside's own cells, in fresh objects
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const src = copied(x, y)?.cell
    if (src) map[y][x] = { ...src, visible: false }
  }
  return { map, landmarks, oasis }
}
