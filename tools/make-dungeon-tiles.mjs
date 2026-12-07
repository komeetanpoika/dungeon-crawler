// The dungeon kits' tiles (renderer/data/dungeon-kits.js, renderer/dungeon/dress.js).
//
// A dungeon wall is drawn by what lies round it: a wall TOP (the dark mass,
// with a rim of stone wherever it ends), and a FACE one cell tall where there
// is floor south of it. The Tiny Dungeon pack (tile_0000..0059) was drawn for
// exactly this, but holds only the simplest pieces: a rim on one side, the
// four outer corners, the four inner ones. This tool puts every other piece
// together from those, pixel for pixel:
//
//   dg_keep_t_<mask>   a wall top; mask: 1 N, 2 E, 4 S, 8 W open, and the
//                      inner corners 16 NE, 32 SE, 64 SW, 128 NW (set only
//                      where both sides of the corner are closed)
//   dg_keep_fc_<ends>  a face under its own rim, for a wall one cell thick
//                      (ends: m, l, r, lr: where the face ends in the open)
//   dg_keep_pillar     a pillar that stands free (the pack's stands in a wall)
//   dg_shade_n         the shadow a face throws on the floor south of it
//   dg_floor_<name>_N  floors the pack has no colour for (its only floor is sand)
//
// and draws the cavern's rock (dg_cave_*), which no pack holds.
//
//   node tools/make-dungeon-tiles.mjs [--sheet out.png]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPng } from './png-read.mjs'
import { writePng } from './png-write.mjs'

const TILES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../renderer/assets/tiles')
const T = 16
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const written = []
function write(name, rgba) { writePng(path.join(TILES, `${name}.png`), T, T, rgba); written.push([name, rgba]) }
function load(name) {
  const src = readPng(path.join(TILES, `${name}.png`)), n = src.width * src.height, ch = src.pixels.length / n
  const out = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) out.set([src.pixels[i * ch], src.pixels[i * ch + 1], src.pixels[i * ch + 2], ch === 4 ? src.pixels[i * ch + 3] : 255], i * 4)
  return out
}
const pack = n => load(`tile_${String(n).padStart(4, '0')}`)
// copy the pixels of a rectangle (inclusive) from one tile to the same place in another
function blit(dst, src, x0, y0, x1, y1, dx = 0, dy = 0) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dst.set(src.subarray((y * T + x) * 4, (y * T + x) * 4 + 4), ((y + dy) * T + x + dx) * 4)
}
const same = (p, i, c) => p[i] === c[0] && p[i + 1] === c[1] && p[i + 2] === c[2]
// swap whole colours (a list of [from, to]; to null = clear)
function recolour(rgba, pairs) {
  const out = new Uint8Array(rgba)
  for (let i = 0; i < out.length; i += 4) for (const [from, to] of pairs) if (out[i + 3] && same(out, i, from)) { if (to) out.set(to, i); else out.set([0, 0, 0, 0], i); break }
  return out
}
const dice = seed => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// the pack's palette
const FILL = hex('#763b36'), SAND = hex('#eaa56c'), SAND_SHADE = hex('#cf8254'), INK = hex('#3f2631')
const LIGHT = hex('#c0cbdc'), MID = hex('#8b9bb4'), DARK = hex('#52607c'), BRICK = hex('#bd6c4a')

export const N = 1, E = 2, S = 4, W = 8, NE = 16, SE = 32, SW = 64, NW = 128
// the masks that can be: an inner corner only where both its sides are closed
export const canon = m => m & ~((m & (N | E) ? NE : 0) | (m & (S | E) ? SE : 0) | (m & (S | W) ? SW : 0) | (m & (N | W) ? NW : 0))
export const MASKS = [...new Set(Array.from({ length: 256 }, (_, m) => canon(m)))].sort((a, b) => a - b)

// ---- the keep: the pack's own walls -----------------------------------------
// the mass a little darker than the pack's, so no floor is taken for it
const KEEP_FILL = hex('#5e3038')
function keepTop(m) {
  const P = n => pack(n), out = P(0)
  if (m & N) { blit(out, P(m & W ? 4 : 26), 0, 0, 7, 8); blit(out, P(m & E ? 5 : 26), 8, 0, 15, 8) }
  if (m & S) { blit(out, P(m & W ? 16 : 2), 0, 8, 7, 15); blit(out, P(m & E ? 17 : 2), 8, 8, 15, 15) }
  const y0 = m & N ? 9 : 0, y1 = m & S ? 7 : 15
  if (m & W) blit(out, P(15), 0, y0, 5, y1)
  if (m & E) blit(out, P(13), 10, y0, 15, y1)
  if (m & NW) blit(out, P(27), 0, 0, 5, 8)
  if (m & NE) blit(out, P(25), 10, 0, 15, 8)
  if (m & SE) blit(out, P(1), 10, 9, 15, 15)
  if (m & SW) blit(out, P(3), 0, 9, 5, 15)
  // (the pack rounds a rim's end with a notch of its sand: here the notch is ink, whatever the floor)
  return recolour(out, [[SAND, INK], [FILL, KEEP_FILL]])
}
for (const m of MASKS) write(`dg_keep_t_${m}`, keepTop(m))
// a face under its own rim: the rim's eight rows, then the upper half of the face
for (const [ends, face, l, r] of [['m', 40, 2, 2], ['l', 57, 16, 2], ['r', 59, 2, 17], ['lr', 58, 16, 17]]) {
  const out = new Uint8Array(T * T * 4)
  blit(out, pack(l), 0, 8, 7, 15, 0, -8)
  blit(out, pack(r), 8, 8, 15, 15, 0, -8)
  blit(out, pack(face), 0, 0, 15, 7, 0, 8)
  write(`dg_keep_fc_${ends}`, recolour(out, [[SAND, INK], [FILL, KEEP_FILL]]))
}
// the pillar: the pack's capital (tile_0006, cut out of its wall) on a short shaft
{
  const out = new Uint8Array(T * T * 4)
  blit(out, recolour(pack(6), [[FILL, null]]), 0, 4, 15, 15, 0, -4)
  const row = (y, cols) => { for (let i = 0; i < cols.length; i++) if (cols[i]) out.set([...cols[i], 255], (y * T + 2 + i) * 4) }
  const shaft = [INK, INK, DARK, MID, MID, MID, MID, MID, MID, DARK, INK, INK]
  for (const y of [12, 13]) row(y, shaft)
  row(14, [INK, INK, DARK, DARK, DARK, DARK, DARK, DARK, DARK, DARK, INK, INK])
  row(15, [null, INK, INK, INK, INK, INK, INK, INK, INK, INK, INK, null])
  write('dg_keep_pillar', out)
}
// the shadow under a face (the pack's own shape, tile_0050, as a shade for any floor)
{
  const out = new Uint8Array(T * T * 4), from = pack(50)
  for (let i = 0; i < T * T; i++) if (same(from, i * 4, SAND_SHADE)) out.set([30, 12, 24, 62], i * 4)
  write('dg_shade_n', out)
}
// floors in other colours: the pack's sand (plain, specked, with stones), its two tones swapped
function floors(name, base, shade, light) {
  const SPECK = hex('#f4cca1')
  ;[48, 49, 42].forEach((n, v) => write(`dg_floor_${name}_${v}`, recolour(pack(n), [[SAND, base], [SAND_SHADE, shade], [SPECK, light]])))
  // a cracked one of its own: a few dark pixels in two short runs
  const out = recolour(pack(48), [[SAND, base]]), roll = dice(name.length * 977)
  for (let k = 0; k < 2; k++) { let x = 2 + Math.floor(roll() * 10), y = 2 + Math.floor(roll() * 10); for (let i = 0; i < 4; i++) { out.set([...shade, 255], (y * T + x) * 4); x += roll() < 0.6 ? 1 : 0; y += roll() < 0.7 ? 1 : 0; if (x > 15 || y > 15) break } }
  write(`dg_floor_${name}_3`, out)
}
floors('earth', hex('#a8785a'), hex('#8f6249'), hex('#c29574'))   // the catacombs: trodden earth
floors('slate', hex('#5f7385'), hex('#4c5d70'), hex('#7b90a0'))   // the deep: wet stone
floors('ash', hex('#7d6f72'), hex('#66595f'), hex('#9a8b8a'))     // the lairs: ash

// ---- the cavern: rock nobody built ------------------------------------------
// The same pieces, drawn: a mass of dark rock, a lit lip of stone wherever it
// ends (uneven, no two the same), a rough face with cracks and drips.
const CAVE = { fill: hex('#2f2a3a'), fill2: hex('#383247'), ink: hex('#1c1826'), lip: hex('#8e8aa3'), lipLit: hex('#b3b0c6'), lipDark: hex('#5f5b77'), face: hex('#575470'), faceDark: hex('#474360'), faceDeep: hex('#373350') }
// A lip is a row of boulders: each a few pixels wide, rounded, lit from the
// top left, with ink between it and the next.
function caveTop(m, seed = 0) {
  const roll = dice(1000 + m * 31 + seed), out = new Uint8Array(T * T * 4)
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < T && y < T) out.set([...c, 255], (y * T + x) * 4) }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) set(x, y, roll() < 0.05 ? CAVE.fill2 : CAVE.fill)
  // the boulders along one side: for each pixel along it, how far its boulder reaches in, and where in the boulder it lies (0..1)
  const boulders = () => {
    const reach = [], part = []
    for (let i = 0; i < T;) {
      const wide = Math.min(T - i, 4 + Math.floor(roll() * 4)), tall = 4 + Math.floor(roll() * 3)
      for (let k = 0; k < wide; k++) { const t = wide === 1 ? 0.5 : k / (wide - 1), u = (t - 0.5) * 2; reach.push(Math.max(2, Math.round(tall * Math.sqrt(1 - u * u * 0.8)))); part.push(t) }
      i += wide
    }
    return { reach, part }
  }
  const bn = boulders(), be = boulders(), bs = boulders(), bw = boulders()
  const lip = new Int8Array(T * T).fill(-1)   // -1 mass, else the tone 0 lit, 1 mid, 2 dark
  const lay = (x, y, dist, reach, part, lit) => {
    if (dist >= reach) return
    const tone = lit ? (dist <= 1 && part < 0.7 ? 0 : part > 0.8 ? 2 : 1) : (part < 0.25 ? 1 : dist <= 1 ? 2 : part > 0.6 ? 2 : 1)
    const at = y * T + x
    if (lip[at] < 0 || tone < lip[at]) lip[at] = tone
  }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (m & N) lay(x, y, y, bn.reach[x], bn.part[x], true)
    if (m & W) lay(x, y, x, bw.reach[y], bw.part[y], true)
    if (m & S) lay(x, y, 15 - y, bs.reach[x], bs.part[x], false)
    if (m & E) lay(x, y, 15 - x, be.reach[y], be.part[y], false)
    // an inner corner: one round boulder in it
    const corner = (cx, cy, lit) => { const d = Math.hypot(x - cx, y - cy); if (d < 5.2) lay(x, y, 0, 1, d / 5.2, lit) }
    if (m & NW) corner(0, 0, true)
    if (m & NE) corner(15, 0, false)
    if (m & SE) corner(15, 15, false)
    if (m & SW) corner(0, 15, false)
  }
  const tones = [CAVE.lipLit, CAVE.lip, CAVE.lipDark]
  const isLip = (x, y) => x >= 0 && y >= 0 && x < T && y < T && lip[y * T + x] >= 0
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (!isLip(x, y)) {
      // ink where the mass meets a boulder
      if (isLip(x - 1, y) || isLip(x + 1, y) || isLip(x, y - 1) || isLip(x, y + 1)) set(x, y, CAVE.ink)
      continue
    }
    set(x, y, tones[lip[y * T + x]])
  }
  // ink along the open sides and between boulders (where one ends and the next begins)
  for (let i = 0; i < T; i++) {
    if (m & N) { set(i, 0, CAVE.ink); if (bn.part[i] === 0 && i) for (let d = 0; d < bn.reach[i]; d++) set(i, d, CAVE.ink) }
    if (m & S) { set(i, 15, CAVE.ink); if (bs.part[i] === 0 && i) for (let d = 0; d < bs.reach[i]; d++) set(i, 15 - d, CAVE.ink) }
    if (m & W) { set(0, i, CAVE.ink); if (bw.part[i] === 0 && i) for (let d = 0; d < bw.reach[i]; d++) set(d, i, CAVE.ink) }
    if (m & E) { set(15, i, CAVE.ink); if (be.part[i] === 0 && i) for (let d = 0; d < be.reach[i]; d++) set(15 - d, i, CAVE.ink) }
  }
  return out
}
for (const m of MASKS) write(`dg_cave_t_${m}`, caveTop(m))
// A face is flowstone: ribs of rock side by side, each lit on its left, ending at its own height.
function caveFace(l, r, seed, cap) {
  const roll = dice(5000 + seed * 53 + (l ? 7 : 0) + (r ? 13 : 0) + (cap ? 29 : 0)), out = new Uint8Array(T * T * 4)
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < T && y < T) out.set([...c, 255], (y * T + x) * 4) }
  const top = cap ? 5 : 0
  for (let y = top; y < T; y++) for (let x = 0; x < T; x++) set(x, y, CAVE.faceDeep)
  for (let x = 0; x < T;) {
    const wide = Math.min(T - x, 2 + Math.floor(roll() * 4)), foot = 12 + Math.floor(roll() * 4)
    for (let k = 0; k < wide; k++) for (let y = top; y <= foot; y++) {
      const round = y === foot && (k === 0 || k === wide - 1) && wide > 2
      if (round) continue
      set(x + k, y, k === 0 ? CAVE.lip : k === wide - 1 ? CAVE.faceDark : y > foot - 2 ? CAVE.faceDark : CAVE.face)
    }
    x += wide
  }
  if (cap) for (let x = 0; x < T; x++) { set(x, 0, CAVE.ink); set(x, 1, CAVE.lipLit); set(x, 2, CAVE.lip); set(x, 3, roll() < 0.3 ? CAVE.lipDark : CAVE.lip); set(x, 4, CAVE.ink) }
  else for (let x = 0; x < T; x++) set(x, 0, CAVE.ink)
  if (l) for (let y = top; y < T; y++) { set(0, y, CAVE.ink); set(1, y, CAVE.lip) }
  if (r) for (let y = top; y < T; y++) { set(15, y, CAVE.ink); set(14, y, CAVE.faceDark) }
  return out
}
for (const [ends, l, r] of [['m', 0, 0], ['l', 1, 0], ['r', 0, 1], ['lr', 1, 1]]) {
  for (let v = 0; v < (ends === 'm' ? 3 : 1); v++) write(`dg_cave_f_${ends}${ends === 'm' ? `_${v}` : ''}`, caveFace(l, r, v, false))
  write(`dg_cave_fc_${ends}`, caveFace(l, r, 9, true))
}
// crystals, to hang on a face or stand by a wall: the cavern's own light
{
  const C = { lit: hex('#b8fff2'), mid: hex('#5fd6cf'), dark: hex('#2a8ea0') }
  const shard = (out, x, y0, y1, wide) => { for (let y = y0; y <= y1; y++) { const half = y - y0 < 2 ? 0 : wide; for (let dx = -half; dx <= half; dx++) out.set([...(dx < 0 ? C.lit : dx === 0 ? C.mid : C.dark), 255], (y * T + x + dx) * 4) } }
  const ink = out => { const copy = new Uint8Array(out); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { if (copy[(y * T + x) * 4 + 3]) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < T && ny < T && copy[(ny * T + nx) * 4 + 3]) { out.set([...CAVE.ink, 255], (y * T + x) * 4); break } } } return out }
  const a = new Uint8Array(T * T * 4); shard(a, 5, 6, 14, 1); shard(a, 9, 3, 14, 1); shard(a, 12, 8, 14, 1)
  write('dg_cave_crystal_0', ink(a))
  const b = new Uint8Array(T * T * 4); shard(b, 6, 8, 14, 1); shard(b, 10, 5, 14, 1)
  write('dg_cave_crystal_1', ink(b))
}
// its floor: packed earth with pebbles, and a stalagmite to stand where a pillar would
function caveFloor(v) {
  const roll = dice(7000 + v * 17), base = hex('#6b5548'), dark = hex('#5b473d'), lite = hex('#806a5b'), out = new Uint8Array(T * T * 4)
  for (let i = 0; i < T * T; i++) out.set([...base, 255], i * 4)
  const n = [3, 6, 2, 9][v]
  for (let k = 0; k < n; k++) { const x = Math.floor(roll() * 15), y = Math.floor(roll() * 15), c = roll() < 0.5 ? dark : lite; out.set([...c, 255], (y * T + x) * 4); if (roll() < 0.5) out.set([...c, 255], (y * T + x + 1) * 4) }
  if (v === 3) for (const [x, y] of [[4, 5], [5, 5], [4, 6], [10, 10], [11, 10], [11, 11], [10, 11]]) out.set([...CAVE.lipDark, 255], (y * T + x) * 4)
  return out
}
for (let v = 0; v < 4; v++) write(`dg_cave_floor_${v}`, caveFloor(v))
{
  const out = new Uint8Array(T * T * 4), set = (x, y, c) => out.set([...c, 255], (y * T + x) * 4)
  // a cone: narrow at the top, lit on the left
  for (let y = 1; y < 15; y++) {
    const half = Math.max(1, Math.round((y - 1) * 0.36) + 1), x0 = 8 - half, x1 = 7 + half
    for (let x = x0; x <= x1; x++) set(x, y, x === x0 || x === x1 ? CAVE.ink : x < 8 - half / 3 ? CAVE.lipLit : x < 8 + half / 3 ? CAVE.lip : CAVE.lipDark)
  }
  for (let x = 2; x <= 13; x++) set(x, 15, CAVE.ink)
  set(7, 0, CAVE.ink); set(8, 0, CAVE.ink)
  write('dg_cave_pillar', out)
}

// ---- what the kinds of dungeon hold (systems/dungeon-features.js) -------------
// drawn from a map of letters: '.' is clear, each other letter a colour
function fromMap(rows, colours) {
  const out = new Uint8Array(T * T * 4)
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colours[ch]) out.set([...colours[ch], 255], (y * T + x) * 4) }))
  return out
}
{
  // a keep's spike plate: the pack's own (tile_0041) off its sand, up; then
  // with only its points showing; then down, the holes they stand in
  const NAVY = hex('#262b44')
  const up = recolour(pack(41), [[SAND, null]])
  const isSpike = (x, y) => (x === 5 || x === 10 || x === 4 || x === 9) && ((y >= 2 && y <= 5) || (y >= 7 && y <= 10))
  const down = new Uint8Array(up), warn = new Uint8Array(up)
  for (let y = 2; y <= 10; y++) for (let x = 3; x <= 12; x++) {
    const i = (y * T + x) * 4
    if (!same(up, i, LIGHT) || !isSpike(x, y)) continue
    // (a point's top pixel stays for the warning; the rest is the plate's own stone; down: the hole)
    const tip = y === 2 || y === 7
    warn.set(tip ? LIGHT : MID, i)
    down.set(tip || y === 3 || y === 8 ? NAVY : DARK, i)
  }
  write('dg_spikes_0', down)
  write('dg_spikes_1', warn)
  write('dg_spikes_2', up)
}
{
  // a crypt's tomb, opened: the house kit's standing tomb with its lid gone
  // and the dark inside it (closed, it is in_tomb_t over in_tomb_b)
  const HOLLOW = hex('#1d1a22'), HOLLOW_LIP = hex('#35313c'), BONE = hex('#cfc9b8')
  const t = load('in_tomb_t'), b = load('in_tomb_b')
  for (let y = 3; y < T; y++) for (let x = 3; x <= 12; x++) t.set([...(y === 3 || x === 3 ? HOLLOW_LIP : HOLLOW), 255], (y * T + x) * 4)
  for (let y = 0; y <= 9; y++) for (let x = 3; x <= 12; x++) b.set([...(x === 3 ? HOLLOW_LIP : HOLLOW), 255], (y * T + x) * 4)
  for (const [x, y] of [[6, 6], [7, 6], [8, 7], [9, 7], [6, 8], [10, 5]]) b.set([...BONE, 255], (y * T + x) * 4)
  write('dg_tomb_open_t', t)
  write('dg_tomb_open_b', b)
  // what the dead leave: a skull on crossed bones
  const pile = load('in_bones'), skull = load('in_skull')
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const i = (y * T + x) * 4; if (skull[i + 3] && y >= 2) pile.set(skull.subarray(i, i + 4), ((y - 2) * T + x) * 4) }
  write('dg_bones', pile)
}
{
  // a cavern's loose roof, on the floor under it: grit and a few fallen
  // pebbles, for whoever looks; the rock that comes down; what is left of it
  const c = { i: CAVE.ink, l: CAVE.lipLit, m: CAVE.lip, d: CAVE.lipDark }
  write('dg_roof_loose', fromMap([
    '................',
    '................',
    '.....d..........',
    '..........ml....',
    '...lm.....dd....',
    '...dd...........',
    '................',
    '.......d........',
    '............d...',
    '..m.............',
    '..d.....lm......',
    '........dd...m..',
    '.............d..',
    '....d...........',
    '................',
    '................',
  ], c))
  write('dg_rock', fromMap([
    '................',
    '.....iiiiii.....',
    '...iillllmmii...',
    '..illllmmmmmdi..',
    '..illlmmmmmddi..',
    '.illlmmmmmmdddi.',
    '.illmmmmmmdddi..',
    '.ilmmmmmmmdddi..',
    '.immmmmmmddddi..',
    '.immmmmmdddddi..',
    '..immmmddddddi..',
    '..iimdddddddi...',
    '....iiddddii....',
    '......iiii......',
    '................',
    '................',
  ], c))
  write('dg_roof_fallen', fromMap([
    '................',
    '................',
    '................',
    '................',
    '......iiii......',
    '....iilllmii....',
    '...illlmmmmdi...',
    '..illmmmmmddi.ii',
    '.iiimmmmdddi.ilm',
    '.ilmiiiddii.imdi',
    'illmmdiiiilliidi',
    'ilmmddilllmmdii.',
    'immdddilmmmddi..',
    '.iiddiimmdddi...',
    '...ii..iiiii....',
    '................',
  ], c))
  // a glow crystal broken: the stumps it leaves
  const C = { i: CAVE.ink, l: hex('#b8fff2'), m: hex('#5fd6cf'), d: hex('#2a8ea0') }
  write('dg_crystal_stub', fromMap([
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '..........i.....',
    '....i....imi..i.',
    '...ili...imdi.m.',
    '...imdi.ilmdi...',
    '..ilmdiiilmdi.d.',
    '..iiiiiiiiiii...',
  ], C))
}

{
  // the key a level's boss drops (it was an emoji)
  const K = { i: hex('#3f2631'), l: hex('#ffe9a3'), m: hex('#f2c14e'), d: hex('#b8832f') }
  write('dg_key', fromMap([
    '................',
    '................',
    '....iiii........',
    '...illlli.......',
    '..ilmiimmi......',
    '..ilmi.imi......',
    '..ilmiimdi......',
    '...immmdiii.....',
    '....iiiimmdi....',
    '.......immdi....',
    '........immdi...',
    '.........immdii.',
    '.........imdimi.',
    '.........iiimdi.',
    '...........iii..',
    '................',
  ], K))
}

console.log(`wrote ${written.length} tiles into ${TILES}`)
const at = process.argv.indexOf('--sheet')
if (at > 0) {
  // every tile at four times its size, 24 to a row, on a floor colour
  const K = 4, per = 24, rows = Math.ceil(written.length / per), w = per * (T * K + 4), h = rows * (T * K + 4)
  const sheet = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) sheet.set([...SAND, 255], i * 4)
  written.forEach(([, rgba], n) => {
    const ox = (n % per) * (T * K + 4) + 2, oy = Math.floor(n / per) * (T * K + 4) + 2
    for (let y = 0; y < T * K; y++) for (let x = 0; x < T * K; x++) { const i = ((y / K | 0) * T + (x / K | 0)) * 4; if (rgba[i + 3] === 255) sheet.set(rgba.subarray(i, i + 4), ((oy + y) * w + ox + x) * 4) }
  })
  writePng(process.argv[at + 1], w, h, sheet)
  console.log('sheet:', process.argv[at + 1])
}
