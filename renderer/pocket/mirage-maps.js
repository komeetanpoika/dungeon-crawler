// The mirage's two maps (mirage.js): the outside, a wood with one path and
// a desert whose edge is open all round; and the deep, a desert many times
// the size, level sand for a band in from its rim and dunes rising beyond,
// with landmarks to steer by and an oasis at its middle. Pure in the
// layout; laid with the tile library and turned into the Wilds' game cells.
import { MapBuilder, mulberry32, makeNoise, plantTree, shoreline } from '../terrain/lib.js'
import { GRASS, PINES, DIRT, forestEdge } from '../terrain/kit.js'
import { stampSandEdge } from '../terrain/beach.js'
import { hash } from '../terrain/edges.js'
import { sandSkinAt, layDunes } from '../wilds/desert-art.js'
import { withDeep, SPIRE, CAIRN } from '../wilds/desert.js'
import { cellsOf } from './outside.js'
import { layOasis, OASIS } from './inside.js'
import { MIRAGE_SEED, OUTSIDE, SPAWN, BAND, VIRTUAL, desertAt } from './mirage.js'

const smooth = t => t * t * (3 - 2 * t)
// the dunes reach their full height this far past the band
const RISE = 200
const LANDMARKS = 14, LANDMARK_APART = 90

export function buildMirageOutside() {
  const b = new MapBuilder('mirage', 'pocket', 'pocket', OUTSIDE, OUTSIDE)
  const rng = mulberry32(MIRAGE_SEED)
  const noise = makeNoise(mulberry32(MIRAGE_SEED + 1))
  // the path: east from the spawn until it meets the sand
  let pathEnd = SPAWN.x
  while (pathEnd < OUTSIDE - 1 && !desertAt(pathEnd + 1, SPAWN.y)) pathEnd++
  const onPath = (x, y) => Math.abs(y - SPAWN.y) <= 1 && x >= SPAWN.x - 1 && x <= pathEnd && !desertAt(x, y)
  const nearPath = (x, y, r) => Math.abs(y - SPAWN.y) <= 1 + r && x >= SPAWN.x - 1 - r && x <= pathEnd + r
  const nearSand = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (desertAt(x + dx, y + dy)) return true; return false }

  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (desertAt(x, y)) b.g(x, y, sandSkinAt(MIRAGE_SEED, x, y))
    else if (onPath(x, y)) b.g(x, y, DIRT[hash(x, y, 31) % DIRT.length])
    else b.g(x, y, GRASS[hash(x, y, 32) % GRASS.length])
  }
  forestEdge(b, rng, PINES)
  // the wood: pines where the noise is high, none on or near the path, none
  // whose top would stand over the sand
  for (let y = 1; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (b.prop[y][x] !== -1 || !b.walkable(x, y) || nearSand(x, y, 2) || nearPath(x, y, 3)) continue
    if (noise(x, y, { freq: 0.07, octaves: 3 }) > 0.52 && rng() < 0.55) plantTree(b, rng, x, y, PINES)
  }
  stampSandEdge(b)
  return { map: cellsOf(b), spawn: { ...SPAWN } }
}

export function buildDeep(topology) {
  const T = topology, { w, h } = T
  const b = new MapBuilder('mirage-deep', 'pocket', 'pocket', w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.g(x, y, sandSkinAt(MIRAGE_SEED, x + VIRTUAL, y + VIRTUAL))

  const mid = T.square.x0 + Math.floor(T.square.size / 2)
  const oasis = { x: mid, y: mid }
  layOasis(b, oasis)

  // landmarks to steer by: past the band, well apart, not by the oasis
  const landmarks = [], span = T.square.size - 2 * (BAND + 24)
  for (let i = 0; i < 6000 && landmarks.length < LANDMARKS && span > 0; i++) {
    const x = T.square.x0 + BAND + 24 + Math.floor((hash(i, 1, 46) / 4294967296) * span)
    const y = T.square.y0 + BAND + 24 + Math.floor((hash(i, 2, 46) / 4294967296) * span)
    if (Math.hypot(x - oasis.x, y - oasis.y) < 30) continue
    if (!landmarks.every(l => Math.hypot(l.x - x, l.y - y) >= LANDMARK_APART)) continue
    if (landmarks.length % 2 === 0) { b.p(x, y - 1, SPIRE[0]); b.p(x, y, SPIRE[1]) }
    else b.p(x, y, CAIRN)
    landmarks.push({ x, y })
  }

  // dunes past the band only, rising over RISE tiles; never by the
  // landmarks or the oasis
  const kept = (x, y) => Math.hypot(x - oasis.x, y - oasis.y) <= OASIS.r + 3 || landmarks.some(l => Math.abs(l.x - x) <= 3 && Math.abs(l.y - y) <= 4)
  const open = (x, y) => b.in(x, y) && T.rimDepth(x, y) >= BAND && !kept(x, y) && b.prop[y][x] === -1
  const ripple = b.palette.map(n => /^ow_sand_ripple_/.test(n))
  const flat = (x, y) => !b.in(x, y) || T.rimDepth(x, y) < BAND || kept(x, y) || !ripple[b.ground[y][x]]
  const rise = (x, y) => smooth(Math.max(0, Math.min(1, (T.rimDepth(x, y) - BAND) / RISE)))
  withDeep((X, Y) => rise(X - VIRTUAL, Y - VIRTUAL),
    () => layDunes(b, { X0: VIRTUAL, Y0: VIRTUAL, seed: MIRAGE_SEED, open, flat, country: () => 'desert' }))

  stampSandEdge(b)
  shoreline(b)
  return { map: cellsOf(b), landmarks, oasis }
}
