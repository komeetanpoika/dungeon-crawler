// What the look lays on ground in other colours (data/kaleva-tones.js): peat,
// moss and dark water. It goes by the look's own rules, told the ground's plain
// names, and draws the pictures they ask for in the tone that fits the place;
// where two of the new grounds meet it adds patches of its own, for the game's
// rules know no line between two kinds of grass or of water.
//
// Three grounds meet as four would: peat is earth to a lawn, which has the
// game's edge against it, and grass to a trail, so that a trail over peat keeps
// its edge. Moss is grass to all of them; against peat and lawn a patch of it
// hangs over the line, where there is room for one.
import { drift, roll } from '../scenery/place.js'
import { named, SHADES } from './kaleva-tones.js'
import { GROUND_PICTURES } from './scenery-ground.js'
import { WATER_PICTURES } from './scenery-water.js'

const PLAIN = { ...GROUND_PICTURES, ...WATER_PICTURES }
const isEarth = g => /^ow_dirt/.test(g ?? ''), isGrass = g => /^ow_grass/.test(g ?? ''), isOpen = g => g === 'ow_water_0' || g === 'ow_water_1'

// ---- which pictures, in which colours: every one the rules below may ask for ----
const EDGE = /^gr_(nw|ne|sw|se)_/, SWEPT = /^gr_(earth|bit_\d|sprig)$/, TUFT = /^gr_(plain|tuft_\d|tall_\d)$/, LAWN = /^gr_(lite|deep|lush|fl|seed|peb)_/
const DEPTH = /^wt_(mid|deep|glint|stone)_/, FULL_DEEP = /^wt_deep_t\d$/
const LITE = ['gr_lite_0', 'gr_lite_1'], DEEP = ['wt_deep_0', 'wt_deep_1']
const SHADE = Array.from({ length: SHADES }, (_, i) => i + 1)
const DRIFTS = ['r', 'o', 'd']   // red, golden and deep moss
const RULES = [
  [EDGE, ['G', 'm', 'p', 'pm']],
  [SWEPT, ['pm']],
  [TUFT, ['m']],
  [DEPTH, SHADE.map(n => `w${n}`)],
  [/^gr_lite_/, ['M', ...DRIFTS, 'L', 'D', ...SHADE.map(n => `W${n}`)]],
]
export const TONED_PICTURES = Object.fromEntries(RULES.flatMap(([which, tones]) => Object.entries(PLAIN).filter(([p]) => which.test(p)).flatMap(([p, def]) =>
  tones.map(t => [named(p, t), { ...def, tiles: def.tiles.map(row => row.map(tile => named(tile, t))) }]))))
const inTone = (pics, t) => (t ? pics.map(p => named(p, t)) : pics)

// ---- what a rule asks of a cell's neighbours ----
const peatAt = (near, dx, dy) => near.tone(dx, dy) === 'p' && isEarth(near.ground(dx, dy))
const mossAt = (near, dx, dy) => near.tone(dx, dy) === 'm' && isGrass(near.ground(dx, dy))
// how dark open water is there; null for all that is not open water
const shadeAt = (near, dx, dy) => (isOpen(near.ground(dx, dy)) ? +(near.tone(dx, dy)?.[1] ?? 0) : null)
const round = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [dx, dy]))
// what a patch may lie under, or over the foot of; the places kept as pictures
// (data/monuments.js), which are drawn over all of the ground, among them. (A tree
// felled leaves a stump, a rock broken nothing: the patch round it stays.)
const isLow = n => !n || /^(mn_|ow_(tree|deadtree|stump|bush|deco|rock|mushroom|boards))/.test(n)
// may a patch lie round the cell (ox, oy)? It spreads half a cell to every side
const room = (near, ox = 0, oy = 0) => round.every(([dx, dy]) => {
  const x = ox + dx, y = oy + dy
  return (isGrass(near.ground(x, y)) || peatAt(near, x, y)) && !near.deco(x, y) && isLow(near(x, y))
})
// moss that hangs over the line there (its cell carries the patch M)
const hangs = (near, dx, dy) => mossAt(near, dx, dy) && room(near, dx, dy)
// the ground as a trail sees it: peat passes for grass
const fromTrail = near => Object.assign((dx, dy) => near(dx, dy), near, { ground: (dx, dy) => (peatAt(near, dx, dy) ? 'ow_grass_0' : near.ground(dx, dy)) })
const QUARTER = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] }

// ---- what grows on the bog by itself: few of each, and gathered ----
// Drifts of coloured moss lie round scattered middles, each of its own size and colour.
const APART = 13, HUES = ['o', 'o', 'd', 'd', 'r']
function driftAt(X, Y, seed) {
  const gx = Math.floor(X / APART), gy = Math.floor(Y / APART), ragged = 0.75 + 0.5 * drift(X, Y, seed, 32, 3)
  for (const [i, j] of round) {
    const q = k => roll(gx + i, gy + j, seed, 330 + k)
    if (q(0) > 0.62) continue
    const cx = (gx + i + 0.2 + 0.6 * q(1)) * APART, cy = (gy + j + 0.2 + 0.6 * q(2)) * APART, hue = HUES[Math.floor(q(3) * HUES.length)], r = hue === 'r' ? 1.4 + 1.5 * q(4) : 2 + 2.6 * q(4)
    if (Math.hypot((X - cx) / (1.1 + 0.5 * q(5)), Y - cy) < r * ragged) return hue
  }
  return null
}
// the colour of the drift that lies on the cell (dx, dy) from here, null for none:
// not beside peat, nor where there is no room for a patch
function driftOn(near, dx, dy, X, Y, seed) {
  const free = mossAt(near, dx, dy) && room(near, dx, dy) && !round.some(([u, v]) => peatAt(near, dx + u, dy + v))
  return free ? driftAt(X + dx, Y + dy, seed) : null
}
const PLANTS = Object.fromEntries(Object.entries({ cotton: 5, berry: 3, heath: 4, sedge: 4, puddle: 3, cushion: 6 }).map(([kind, n]) => [kind, Array.from({ length: n }, (_, i) => `marsh_${kind}_${i}`)]))
const plant = (kind, salt, chance, more) => ({ pics: PLANTS[kind], chance, dx: [-4, 4], dy: [-6, 0], flip: true, salt, ...more })
function plantsOnMoss(X, Y, seed) {
  const wool = drift(X, Y, seed, 33, 7)
  if (wool > 0.74) return [plant('cotton', 103, Math.min(0.85, (wool - 0.74) * 12), { n: [1, 2], dx: [-6, 6], dy: [-8, 2] })]
  if (drift(X, Y, seed, 34, 6) > 0.72) return [plant('berry', 104, 0.4)]
  if (drift(X, Y, seed, 35, 5) > 0.62) return [plant('heath', 105, 0.16, { dx: [-7, 7], dy: [-8, 3] })]
  return [plant('sedge', 107, 0.06)]
}
function plantsOnPeat(X, Y, seed) {
  const out = []
  if (drift(X, Y, seed, 36, 6) < 0.4) out.push(plant('puddle', 106, 0.22, { dx: [-3, 3], under: 1.5 }))
  out.push(plant('cushion', 111, 0.05 + Math.max(0, drift(X, Y, seed, 37, 3) - 0.5) * 0.7, { dx: [-3, 3], dy: [-5, 0], under: 1.6 }))
  out.push(plant('sedge', 107, 0.05 + Math.max(0, drift(X, Y, seed, 38, 4) - 0.55) * 1.6))
  if (drift(X, Y, seed, 33, 7) > 0.8) out.push(plant('cotton', 103, 0.35, { dx: [-5, 5], dy: [-8, 1] }))
  return out
}

// `ground` (a look's, scenery/place.js) for a map that may have toned cells.
export function groundInTones(ground) {
  return (near, skin, X, Y, seed) => {
    if (!round.some(([dx, dy]) => near.tone(dx, dy))) return ground(near, skin, X, Y, seed)
    const peat = peatAt(near, 0, 0), moss = mossAt(near, 0, 0), trail = isEarth(skin) && !peat
    const shade = shadeAt(near, 0, 0), water = shade ? `w${shade}` : '', open = (peat || moss) && room(near)
    const out = []
    // where the water darkens the darker shade has a ragged edge
    const paler = shade > 0 && round.some(([dx, dy]) => { const s = shadeAt(near, dx, dy); return s !== null && s < shade })
    if (paler && round.every(([dx, dy]) => shadeAt(near, dx, dy) !== null)) out.push({ pics: inTone(LITE, `W${shade}`), under: 5, salt: 110 })
    for (const spec of ground(trail ? fromTrail(near) : near, skin, X, Y, seed)) {
      const pic = spec.pics[0], q = EDGE.exec(pic)
      let tone = ''
      if (q) {
        const [dx, dy] = QUARTER[q[1]], sides = [[0, dy], [dx, 0]], all = [...sides, [dx, dy]]
        if (peat && all.every(([u, v]) => !isGrass(near.ground(u, v)) || hangs(near, u, v))) continue
        if (moss && open && sides.some(([u, v]) => peatAt(near, u, v))) continue
        if (trail) tone = all.some(([u, v]) => peatAt(near, u, v)) ? 'G' : sides.some(([u, v]) => mossAt(near, u, v)) ? 'm' : ''
        else if (peat) tone = all.some(([u, v]) => mossAt(near, u, v)) ? 'pm' : 'p'
        else tone = (sides.some(([u, v]) => peatAt(near, u, v)) ? 'p' : '') + (moss ? 'm' : '')
      } else if (LAWN.test(pic)) { if (moss || peat) continue }
      else if (SWEPT.test(pic)) tone = peat ? 'pm' : ''
      else if (TUFT.test(pic)) tone = moss || peat ? 'm' : ''
      // (a square of the deepest water, in a shade: where a paler one lies beside it a round patch)
      else if (FULL_DEEP.test(pic) && water) { out.push(paler ? { ...spec, pics: inTone(DEEP, water) } : { ...spec, under: 3.5, pics: inTone(spec.pics, water) }); continue }
      else if (DEPTH.test(pic)) tone = water
      out.push(tone ? { ...spec, pics: inTone(spec.pics, tone) } : spec)
    }
    if (near.deco(0, 0)) return out
    // a trail laid in steps runs slanted here too: this cell gives up its corner to it, as grass does
    const trailAt = (dx, dy) => isEarth(near.ground(dx, dy)) && !peatAt(near, dx, dy)
    if (peat && (trailAt(-1, 0) || trailAt(1, 0)) && (trailAt(0, -1) || trailAt(0, 1))) {
      for (const spec of ground(fromTrail(near), 'ow_grass_0', X, Y, seed)) if (/_wedger?\d$/.test(spec.pics[0])) out.push({ ...spec, pics: inTone(spec.pics, 'G') })
    }
    if (moss && open && !round.every(([dx, dy]) => mossAt(near, dx, dy))) out.push({ pics: inTone(LITE, 'M'), under: 2.6, dx: [-2, 2], dy: [-2, 2], salt: 101 })
    // paler and blacker patches in the peat, but where moss hangs over its edge: a patch there would show on both sides of it
    if (peat && open && round.every(([dx, dy]) => peatAt(near, dx, dy) || hangs(near, dx, dy))) {
      const k = 0.6 * drift(X, Y, seed, 36, 6) + 0.4 * drift(X, Y, seed, 37, 3)
      if (k > 0.56) out.push({ pics: inTone(LITE, 'L'), under: 2.9, dx: [-3, 3], dy: [-3, 3], salt: 108 })
      else if (k < 0.45) out.push({ pics: inTone(LITE, 'D'), under: 2.8, dx: [-3, 3], dy: [-3, 3], salt: 109 })
    }
    // (four patches of it side by side, or none: one alone is a round spot)
    const hue = driftOn(near, 0, 0, X, Y, seed)
    if (hue && Object.values(QUARTER).some(([dx, dy]) => [[dx, 0], [0, dy], [dx, dy]].every(([u, v]) => driftOn(near, u, v, X, Y, seed) === hue))) out.push({ pics: inTone(LITE, hue), under: 2.4, dx: [-3, 3], dy: [-3, 3], salt: 102 })
    // nothing grows where something stands or lies
    if ((moss || peat) && !near(0, 0)) out.push(...(moss ? plantsOnMoss : plantsOnPeat)(X, Y, seed))
    return out
  }
}
