// The strand's entrance as its rules lay it: the islet in the lagoon, a pine wood one goes through to the strand's
// own shore, which is then kept as set tiles (strip.js) and may be painted over. All of it is the strand's ground:
//   its sands   the beach all round it, and the neck one comes in by
//   grass       the game's own, inside that
//   heather     in patches
// and through all of it one trail, from the city's road to where the yellow sand begins again. Pines stand thick to
// either side of the way. Past what the outside map has of the lagoon round it (lagoon.js) its two beaches run out
// in points. The numbers are the plan's (plan-strand.js `entrance`). Pure in the plan; DOM-free, and never part of the game.
import { named } from '../data/kaleva-tones.js'
import { RANKS, plainFor } from '../data/strand-beds.js'
import { WATER_SKINS } from '../terrain/lib.js'
import { KALEVA_SEED } from './kaleva.js'
import { kalevaMouth } from './mouth.js'
import { seaAt } from './kaleva-land.js'
import { makeLagoon } from './lagoon.js'
import { distances, patches } from './maze.js'
import { acrossAt } from './plan.js'
import { grassSkin, dirtSkin } from './plan-ground.js'
import { askew, rnd } from './strand-noise.js'
import { ENTRANCE, W } from './plan-strand.js'
import { WET, DRY, EARTH, GRASS, HEATH, SEA, SHOAL, LAND } from './strand-land.js'
import { makeStrip, NOOK } from './strip.js'

const { x0, y0, x1, y1 } = ENTRANCE, WIDE = x1 - x0 + 1, HIGH = y1 - y0 + 1
const OFF = 255                         // no cell of it
const LAST = 12                         // rows at its end that keep clear of the way on
const SPECK = 8                         // tiles: a patch of one ground smaller than this goes over to what lies about it
const beside = i => [i - 1, i + 1, i - WIDE, i + WIDE]

// `shore`, `lane` and `plan` as strand-dress.js has them. Hands back the strip.
export function layWood({ plan, shore: { kind, bed }, lane }) {
  const T = kalevaMouth('strand'), { trail } = plan.entrance
  const nz = (salt, x, y, freq) => askew(plan.seed, 500 + salt, x, y, freq), dice = (x, y, salt) => rnd(x, y, plan.seed + 500 + salt)
  const at = (x, y) => (x < x0 || x > x1 || y < y0 || y > y1 ? -1 : (y - y0) * WIDE + x - x0), field = Uint8Array.from({ length: WIDE * HIGH }, (_, i) => +T.inStrip(x0 + i % WIDE, y0 + Math.floor(i / WIDE)))
  const each = f => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = at(x, y); if (field[i]) f(x, y, i) } }
  const shoreOff = distances(Uint8Array.from(kind, v => (v === LAND ? 0 : 1)), W), sea = (x, y) => shoreOff[y * W + x]

  // ---- the ground ----
  const ground = new Uint8Array(WIDE * HIGH).fill(OFF)
  each((x, y, i) => { const g = bed[y * W + x]; ground[i] = [SEA, SHOAL, WET, DRY, HEATH].includes(g) ? g : GRASS })
  // the ends of the lagoon's two arms, which the outside has whole (lagoon.js)
  const arms = makeLagoon(seaAt, { arms: true })
  each((x, y, i) => { const { X, Y } = T.toOutside(x, y), bed = T.inField(x, y) ? null : arms(X, Y); if (bed && bed !== 'sea') ground[i] = RANKS.indexOf(bed) })
  tidy(ground)

  // ---- the trail: two wide, from the road to the first of the yellow sand ----
  const onTrail = new Uint8Array(WIDE * HIGH)
  let was = null
  for (let y = y0; y <= y1; y++) {
    const a = Math.round(acrossAt(trail, y)), from = Math.min(a, (was ?? a) + 1), to = Math.max(a + 1, was ?? a)
    if ([WET, DRY].includes(ground[at(a, y)])) break
    for (let x = from; x <= to; x++) if (field[at(x, y)]) { onTrail[at(x, y)] = 1; ground[at(x, y)] = EARTH }
    was = a
  }
  const trailOff = distances(onTrail, WIDE)

  // ---- what stands on it ----
  const props = new Array(WIDE * HIGH).fill(null)
  const room = i => i >= 0 && field[i] && !props[i] && (ground[i] === GRASS || ground[i] === HEATH)
  // (a loose grid, finer down than across, each of its trees somewhere in its cell: rows from the back to the front)
  for (let gy = Math.floor(y0 / 1.3); gy * 1.3 <= y1; gy++) for (let gx = Math.floor(x0 / 1.7); gx * 1.7 <= x1; gx++) {
    const x = Math.floor((gx + 0.5 * (gy & 1) + 0.9 * dice(gx, gy, 1)) * 1.7), y = Math.floor((gy + 0.85 * dice(gx, gy, 2)) * 1.3), i = at(x, y), row = y - y0
    if (!room(i) || sea(x, y) < 2.5) continue
    // few by the city, then more, then the wood, with glades in it; and clear of the trail, and of the way on where that ends
    const thick = Math.min(1, (row + 3) / 20), clear = 4 + 4 * nz(6, x, y, 1 / 13)
    if (Math.min(row > HIGH - LAST ? lane[y * W + x] : Infinity, trailOff[i] + 1) < clear || nz(7, x, y, 1 / 15) < 0.37 || dice(gx, gy, 3) > 0.86 * thick) continue
    if (dice(gx, gy, 4) < 0.8 && room(i - WIDE) && row > 0) { props[i - WIDE] = 'ow_tree_pine_top'; props[i] = 'ow_tree_pine_trunk' }
    else props[i] = 'ow_tree_small'
  }
  // where they shut off more than a nook from the way in, past the line where the maps change over, one of them goes
  const fell = i => { const tall = { ow_tree_pine_top: i + WIDE, ow_tree_pine_trunk: i - WIDE }[props[i]]; props[i] = null; if (tall !== undefined) props[tall] = null }
  for (let round = 0; round < 40; round++) {
    const open = Uint8Array.from(ground, (g, i) => (field[i] && i >= (T.lines.out + 1) * WIDE && g !== SEA && g !== SHOAL && !props[i] ? 1 : 0)), all = patches(open, WIDE), out = new Set(all.find(p => p.some(i => onTrail[i])))
    const shut = all.filter(p => p.length >= NOOK && !out.has(p[0]))
    if (!shut.length) break
    for (const p of shut) { const by = [...new Set(p.flatMap(beside))].filter(i => /^ow_tree/.test(props[i] ?? '')); fell(by.find(i => beside(i).some(j => out.has(j))) ?? by[0]) }
  }

  return makeStrip('strand', (cx, cy) => {
    const x = x0 + cx, y = y0 + cy, i = at(x, y), { X, Y } = T.toOutside(x, y), g = ground[i]
    if (!field[i]) return null
    const skin = g === SEA ? WATER_SKINS[(X + Y) & 1] : g === GRASS ? grassSkin(KALEVA_SEED, X, Y) : g === EARTH ? dirtSkin(KALEVA_SEED, X, Y) : named(plainFor(RANKS[g], x, y), RANKS[g])
    return { ground: skin, prop: props[i] }
  })
}

// No spike of one ground a tile wide, and no speck of it: each goes over to what lies most about it. The water stays as it is.
function tidy(ground) {
  const land = i => ground[i] !== undefined && ground[i] !== OFF && ground[i] !== SEA && ground[i] !== SHOAL
  const most = (cells, but) => { const n = new Map(); for (const j of cells) if (land(j) && ground[j] !== but) n.set(ground[j], (n.get(ground[j]) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0] }
  for (let round = 0; round < 3; round++) for (let i = 0; i < ground.length; i++) if (land(i)) { const m = most(beside(i), ground[i]); if (m?.[1] >= 3) ground[i] = m[0] }
  for (let round = 0; round < 2; round++) for (const p of patches(ground, WIDE)) if (land(p[0]) && p.length < SPECK) { const m = most(p.flatMap(beside), ground[p[0]]); if (m) for (const i of p) ground[i] = m[0] }
}
