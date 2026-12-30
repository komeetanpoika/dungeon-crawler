// What the Kalevanlinna map's three countries (kaleva-strand.js,
// kaleva-mountain.js, kaleva-marsh.js) lay their land with alike, so a fix
// is made once:
//   plainGround          a region's plain ground for a cell, by its tile on
//                        the outside (what a field's land is laid on);
//                        isPlainGround whether a skin is of its family
//   flankKind, layFlank  the land the outside closes each field with (peaks,
//                        open water, the sea), asked and laid alike by the
//                        outside and by a deep beside its mouth, so the two
//                        meet with no line
//   copyCell             one builder's cell laid on another's, by skin name
//   setKind, kindAt      what a cell's ground is more than its skin says: PEAT or
//                        MOSS (data/kaleva-tones.js), or one of the strand's own
//                        (`kindFor` its name, data/strand-beds.js), 0 for none; `b.kinds`
//   setShade, shadeAt    how dark its water is, 0 to 8; `b.shades`
//   groundName, kindOf   a cell's ground in one word, its kind in it ('ow_dirt_2~p',
//   layNamed             'ow_sand_0~dry': a stored field's, a strip's), that word
//                        read, and laid
//   bedded, keepBeds     whether a cell is one of the strand's own grounds or beside
//                        one; and the passes that draw banks and edges, kept off them
//   toneCells            the colours a finished map's ground is drawn in, by both,
//                        and which of the strand's grounds it is
//   u01, pickH, wob      a cell's hash as a number, a pick and a wobble
//   setWater, wetAt      open water laid on a cell, and whether one is water
//   layPlank             a plank over it
//   pondDisc, pierInto   sites.js's pierWater (the bay's, the pond's) laid
//                        anew in the deep's own axes
// Pure; DOM-free.
import { WATER_SKINS, isWaterSkin, makeNoise, mulberry32 } from '../terrain/lib.js'
import { hash } from '../terrain/edges.js'
import { DIRT } from '../terrain/kit.js'
import { MTN, stampMass } from '../terrain/mountain.js'
import { sandSkinAt } from '../wilds/desert-art.js'
import { named, splitTone } from '../data/kaleva-tones.js'
import { BEDS } from '../data/strand-beds.js'
import { KALEVA_SEED, FIELDS, CITY_AT, CITY_SIZE } from './kaleva.js'

// A region's plain ground for a cell: one ground family, a variant by a hash
// of the cell (its tile on the outside: a deep asks it at T.toOutside), nothing
// two cells wide.
export function plainGround(name, x, y) {
  if (name === 'strand') return sandSkinAt(KALEVA_SEED, x, y)
  if (name === 'mountain') return MTN.ground[hash(x, y, 3) % 7]
  return DIRT[hash(x, y, 31) % DIRT.length]
}

// Whether a ground skin is of a region's plain ground family (what
// plainGround lays, in any variant): growth's grass is laid only on it, so a
// stamp's or a place's ground of its own is left as it is.
const PLAIN = {
  strand: n => n.startsWith('ow_sand_ripple_'),
  mountain: n => { const i = MTN.ground.indexOf(n); return i >= 0 && i < 7 },
  marsh: n => DIRT.includes(n),
}
export const isPlainGround = (name, skin) => !!skin && PLAIN[name](skin)

// ---- the land round the fields ----
// The country the outside closes each field with, behind and at its ends
// (kaleva-outside.js lays it): the mountain's mass, open water, the sea. Where
// it meets a field its edge is the field's; away from the fields it wanders
// (`rag`, by the outside's own noise). A deep's mouth is flanked by this land:
// past what a deep takes from the outside it lays its own by the same rule, so
// the two are one land. Pure in the outside's cell (x, y): 'mass', 'water' or
// null (no barrier: the outside's other land).
const fm = FIELDS.mountain, fw = FIELDS.marsh, fs = FIELDS.strand
const CX0 = CITY_AT.x, CY1 = CITY_AT.y + CITY_SIZE - 1
const outsideNoise = makeNoise(mulberry32(KALEVA_SEED + 1))
const rag = (x, y, salt, n) => Math.round((outsideNoise(x + salt, y + salt, { freq: 0.1, octaves: 2 }) - 0.5) * n)
export function flankKind(x, y) {
  const foot = x >= fm.x0 - 3 && x <= fm.x1 + 3 ? 0 : rag(x, y, 500, 10)
  if (y <= fm.y1 + foot && x > fw.x1 + 2 + rag(x, y, 600, 4) && (x < fm.x0 || x > fm.x1 || y < fm.y0)) return 'mass'
  if (x <= fw.x1 && (x < fw.x0 || y > fw.y1)) return 'water'
  if (x <= fw.x1 + 4 && y < fw.y0) return 'water'
  if (x < CX0 && y > fw.y1 + 2 + rag(x, y, 700, 4)) return 'water'
  if (y > fs.y1 || (y >= fs.y0 && (x < fs.x0 || x > fs.x1))) return 'water'
  // the shore's ends: slanting from the city's corner to the field's west end, ragged east of it
  if (x < fs.x0 && y > CY1 && (x - CX0) * (fs.y0 - CY1) < (y - CY1) * (fs.x0 - CX0) + rag(x, y, 800, 120)) return 'water'
  if (x > fs.x1 && y >= fs.y0 - 2 + rag(x, y, 900, 6)) return 'water'
  return null
}
// One cell of that land on builder cell (x, y), whose tile on the outside is
// (X, Y): every pick by (X, Y), so both maps lay the same cell.
export function layFlank(b, kind, x, y, X, Y) {
  if (kind === 'water') { b.g(x, y, WATER_SKINS[(X + Y) & 1]); b.block(x, y) }
  else if (kind === 'mass') { b.g(x, y, MTN.ground[hash(X, Y, 3) % 7]); stampMass(b, null, x, y) }
}

// Builder `from`'s cell (fx, fy) laid on builder `to`'s (tx, ty) by skin name
// (the two palettes differ): ground, prop, kind, shade and whether it is walked
// on (`walk` to say otherwise; a builder's border stays shut).
export function copyCell(from, fx, fy, to, tx, ty, walk = from.walkG[fy][fx]) {
  to.g(tx, ty, from.palette[from.ground[fy][fx]])
  const p = from.prop[fy][fx]
  to.prop[ty][tx] = p < 0 ? -1 : to.skin(from.palette[p])
  to.walkG[ty][tx] = walk && !to.isBorder(tx, ty)
  if (from.kinds || to.kinds) setKind(to, tx, ty, kindAt(from, fx, fy))
  if (from.shades || to.shades) setShade(to, tx, ty, shadeAt(from, fx, fy))
}

// Two masks of bytes beside a builder's ground, rows as its own, each made when
// first written to: a land without peat, moss, dark water and the strand's own
// grounds has neither.
export const PEAT = 1, MOSS = 2
const mask = key => ({
  set(b, x, y, v) { (b[key] ??= b.ground.map(row => new Uint8Array(row.length)))[y][x] = v },
  at: (b, x, y) => b[key]?.[y]?.[x] ?? 0,
})
export const { set: setKind, at: kindAt } = mask('kinds'), { set: setShade, at: shadeAt } = mask('shades')
const TONES = [null, 'p', 'm', ...BEDS]   // of no kind, PEAT, MOSS, and from there on the strand's
export const kindFor = bed => TONES.indexOf(bed)
export const groundName = (b, x, y) => named(b.palette[b.ground[y][x]], TONES[kindAt(b, x, y)])
export const kindOf = name => { const { skin, tone } = splitTone(name); return { skin, kind: Math.max(0, TONES.indexOf(tone)) } }
export function layNamed(b, x, y, name) {
  const { skin, kind } = kindOf(name)
  b.g(x, y, skin)
  if (kind || b.kinds) setKind(b, x, y, kind)
}

// Whether a cell of a builder is one of the strand's own grounds or beside one.
export function bedded(b, x, y) {
  if (!b.kinds) return false
  for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (kindAt(b, x + u, y + v) > MOSS) return true
  return false
}
// `draw()`: the passes that draw banks, sand edges, ground edges and mountain rims.
// The strand's own grounds are painted, edges and all (render/beds.js), so every
// such cell is put back after them as it was.
export function keepBeds(b, draw) {
  const kept = []
  if (b.kinds) for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (bedded(b, x, y)) kept.push([x, y, b.ground[y][x], b.prop[y][x], b.walkG[y][x]])
  draw()
  for (const [x, y, ground, prop, walk] of kept) { b.ground[y][x] = ground; b.prop[y][x] = prop; b.walkG[y][x] = walk }
}

// Each cell of a finished map its `tone` (data/kaleva-tones.js), from its
// builder's `kinds` and `shades`; one of the strand's own grounds has its `bed`
// instead (data/strand-beds.js). To be done after every pass that draws an edge, for a bank's goes by what lies round it: the shade is its
// own or the darkest beside it, its earth peat if any beside it is, its grass moss
// if more of what is beside it is moss than is lawn. (With neither beside it, as
// where paving runs down to the water, what lies two tiles off.) Bare stone has a
// rim of what there is most of beside it, a side counting more than a corner.
// (Asked of every cell while the map opens: each name of a ground is read once.)
const grounds = new Map()
function groundOf(skin) {
  let is = grounds.get(skin)
  if (is === undefined) {
    is = !skin ? null : skin.startsWith('ow_dirt') ? 'earth' : skin.startsWith('ow_grass') ? 'grass' : skin === 'ow_water_0' || skin === 'ow_water_1' ? 'open' : isWaterSkin(skin) ? 'wet' : skin.startsWith('ow_bank_') ? 'bank' : skin.startsWith('ow_mtn_edge') ? 'stone' : null
    grounds.set(skin, is)
  }
  return is
}
export function toneCells(map, b) {
  if (!b.kinds && !b.shades) return
  for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++) {
    const c = map[y][x], own = kindAt(b, x, y)
    if (own > MOSS) { c.bed = TONES[own]; continue }
    const is = groundOf(c.skin)
    if (!is) continue
    const wet = is === 'wet'
    let tone = ''
    if (is === 'earth') tone = own === PEAT ? 'p' : ''
    else if (is === 'grass') tone = own === MOSS ? 'm' : ''
    else if (is === 'open') { const n = shadeAt(b, x, y); tone = n ? `w${n}` : '' }
    else if (is === 'stone') {
      const beside = [0, 0, 0]   // lawn, PEAT, MOSS
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const n = kindAt(b, x + u, y + v), k = n > MOSS ? 0 : n
        if (k || groundOf(map[y + v]?.[x + u]?.skin) === 'grass') beside[k] += u && v ? 1 : 3
      }
      tone = beside[PEAT] > Math.max(beside[0], beside[MOSS]) ? 'G' : beside[MOSS] > beside[0] ? 'm' : ''
    }
    else {
      let peat = false, moss = 0, lawn = 0, dark = 0
      for (let r = 1; r <= 2 && !peat && !moss && !lawn; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
        const k = kindAt(b, x + u, y + v)
        if (k === PEAT) peat = true
        else if (k === MOSS) moss++
        else if (groundOf(map[y + v]?.[x + u]?.skin) === 'grass') lawn++
        if (r === 1) dark = Math.max(dark, shadeAt(b, x + u, y + v))
      }
      const n = (wet && shadeAt(b, x, y)) || dark
      tone = (n ? `w${n}` : '') + (peat ? 'p' : '') + (moss > lawn ? 'm' : '')
    }
    if (tone) c.tone = tone
  }
}

export const u01 = (x, y, salt) => hash(x, y, salt) / 4294967296
export const pickH = (a, x, y, salt) => a[hash(x, y, salt) % a.length]
export const wob = (x, y, salt) => (u01(x, y, salt) - 0.5) * 1.6
export const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
export function setWater(b, x, y) { b.clearProp(x, y); b.g(x, y, WATER_SKINS[(x + y) & 1]); b.block(x, y) }
export const wetAt = (b, x, y) => !b.in(x, y) || isWaterSkin(b.palette[b.ground[y][x]])
// a plank over open water, walked on
export function layPlank(b, x, y, skin) { setWater(b, x, y); b.p(x, y, skin, { walkable: true }); b.unblock(x, y) }
// a log plank along a run: the pier's picture for a run along x, the upright one along y
export const plankSkin = (p, q) => p.y === q.y ? 'ow_pier_log' : 'ow_pier_log_v'

// sites.js's pierWater, in the deep's own axes: `cell(u, v)` is the map cell
// u on from the pier's bank towards the water and v across. pondDisc lays
// the water of radius r round (c, 0) with sites.js's wobble (by `salt`), on the
// cells it `may`, and clears what stood out to r + 2.6; pierInto lays the log pier from the bank
// (0, 0) to its end at c - 2 and keeps open water at the lairs round it, and
// returns the labelled points. What the bank and the water carry besides is
// the country's.
export function pondDisc(b, cell, c, r, salt, may = () => true) {
  for (let dv = -r - 3; dv <= r + 3; dv++) for (let du = -r - 3; du <= r + 3; du++) {
    const { x, y } = cell(c + du, dv), e = Math.hypot(du, dv)
    if (!may(x, y)) continue
    if (e + wob(x, y, salt) <= r) setWater(b, x, y)
    else if (e <= r + 2.6) b.clearProp(x, y)
  }
}
export function pierInto(b, cell, c) {
  const skin = plankSkin(cell(1, 0), cell(2, 0))
  for (let u = 1; u <= c - 2; u++) { const { x, y } = cell(u, 0); layPlank(b, x, y, skin) }
  const bank = cell(0, 0), end = cell(c - 2, 0)
  // open water round the planks, whatever the shore's wobble did
  const lairs = [[1, 0], [-1, -1], [-1, 1], [-4, -1], [-4, 1]].filter(([du]) => c - 2 + du > 2).map(([du, dv]) => cell(c - 2 + du, dv))
  for (const l of lairs) setWater(b, l.x, l.y)
  return [{ label: 'pier end', ...end }, { label: 'pier bank', ...bank }, ...lairs.map((l, i) => ({ label: `lair ${i + 1}`, ...l }))]
}
