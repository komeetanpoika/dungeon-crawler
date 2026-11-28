// Builds the art of the worn pieces (entities.js WORN_TYPES) into
// renderer/assets/tiles/:
//
//   hero_head_<key>.png   rows 0-9 of a 16x16 figure: the bare head, the
//                         outfits' hood and hat, and each headwear
//   hero_body_<key>.png   rows 10-13 (the robe: 10-15): bare, the outfits'
//                         coat, robe and tabard, and each armor
//   hero_feet_<key>.png   rows 14-15: bare feet and each pair of boots
//   gear_<gearType>.png   a 16x16 icon for the bag, the floor and the shops
//   outfit_tabard.png     the Knight's Tabard's icon
//
// The hero is dressed by drawing one feet, one body and one head overlay on
// top of each other (render/hero-look.js; data/hero-parts.js says which).
// The pack's figures share a layout, which is what makes that work: the bare
// adventurer (tile_0088), the knight (0097), the ranger (0112) and the
// horned warrior (0087) line up pixel for pixel, and the wizard (0084) sits
// one column to the left with a robe and beard down to row 15 and no feet.
//
// Overlays are cut from those figures where the pack has the thing (helm,
// horned helm, hood, hat, plate, coat, robe) and are small pixel maps in the
// pack's palette where it does not. A ring's icon takes its stone's colour
// from the piece's `tint` in WORN_TYPES, so a new ring needs no line here.
//
// The palette and the helpers (paint, rim, recolour, ...) are shared with
// tools/gear-art/arms.mjs, which draws the weapons; tools/gear-art/sheet.mjs
// lays everything out for a look.
//
//   node tools/gear-art/build.mjs
import { fileURLToPath } from 'node:url'
import { readPng } from '../png-read.mjs'
import { writePng } from '../png-write.mjs'
import { WORN_TYPES } from '../../renderer/systems/entities.js'

export const TILES = fileURLToPath(new URL('../../renderer/assets/tiles/', import.meta.url))
export const S = 16
export const blank = () => new Uint8Array(S * S * 4)
export const tile = n => readPng(`${TILES}tile_${n}.png`).pixels

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
// The pack's colours, and a few of the same family for what it has no piece of.
export const PAL = {
  a: '#3f2631',                                  // outline
  s: '#f7c282', t: '#e19a65',                    // skin, skin shade
  h: '#bd6c4a', j: '#763b36',                    // brown, dark brown
  L: '#c0cbdc', M: '#8b9bb4', D: '#52607c',      // steel: light, mid, dark
  e: '#262b44',                                  // eye, deep blue
  r: '#e43b44', R: '#a22633', y: '#feae34', o: '#f77622',   // red, dark red, gold, orange
  w: '#f4f1e6', c: '#d9d0b4',                    // pale hide / cloth, its shade
  g: '#3e8948', G: '#265c42',                    // green, dark green
  x: '#ffffff',
  k: '#75e3ff', l: '#0099db',                    // the pack's cyan and blue (the wands' tips)
  T: '#43e1b3', K: '#25956a',                    // the pack's teal and its shade (the ranger's band)
  n: '#eaa56c',                                  // tan (the horns, a wand's shaft)
  q: '#a8a29e', Q: '#d6d3d1',                    // warm grey and its light (feathers, stones)
  u: '#5a5f68', U: '#3d4148',                    // cloth grey and its shade
  B: '#2a5caa', b: '#1c3d7a',                    // deep blue and its shade
  N: '#2a2136', P: '#4b3566',                    // near-black, dark purple
  Z: '#e84a9f', z: '#b0307a',                    // magenta silk and its shade
  W: '#e8b84b', V: '#c58b4a',                    // pale wood and its shade
  F: '#5c3a1e',                                  // dark fur (the bows' dark wood)
}

const at = (px, x, y) => (y * S + x) * 4
export function set(px, x, y, colour) {
  const i = at(px, x, y), [r, g, b] = hex(colour)
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255
}
export const get = (px, x, y) => { const i = at(px, x, y); return px[i + 3] ? '#' + [px[i], px[i + 1], px[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('') : null }

// rows y0..y1 of a figure, the rest clear
export function rows(src, y0, y1) {
  const out = blank()
  out.set(src.subarray(y0 * S * 4, (y1 + 1) * S * 4), y0 * S * 4)
  return out
}
// every pixel of colour `from` becomes `to` ({ '#from': '#to' }), in rows y0..y1
export function recolour(px, map, y0 = 0, y1 = S - 1) {
  const out = px.slice()
  for (let y = y0; y <= y1; y++) for (let x = 0; x < S; x++) { const c = get(out, x, y); if (c && map[c]) set(out, x, y, map[c]) }
  return out
}
// a pixel map: lines of PAL letters ('.' clear), drawn from row `y0`, over `base` if given
export function paint(lines, y0 = 0, base = null, pal = PAL) {
  const out = base ? base.slice() : blank()
  lines.forEach((line, dy) => {
    if (line.length !== S) throw new Error(`a pixel map's line is ${line.length} wide, not ${S}: '${line}'`)
    ;[...line].forEach((ch, x) => {
      if (ch === '.' || ch === ' ') return
      if (!pal[ch]) throw new Error(`no colour '${ch}' for the line '${line}'`)
      set(out, x, y0 + dy, pal[ch])
    })
  })
  return out
}
// The pack's dark rim, drawn round whatever is painted: every clear pixel
// within `r` of a coloured one (the rim's own colour does not count), the
// corners left off. The pack's own figures and weapons are rimmed two deep.
// Only rows y0..y1 are looked at or drawn in.
export function rim(px, r = 2, y0 = 0, y1 = S - 1) {
  const out = px.slice()
  const coloured = (x, y) => x >= 0 && x < S && y >= y0 && y <= y1 && (get(px, x, y) ?? PAL.a) !== PAL.a
  for (let y = y0; y <= y1; y++) for (let x = 0; x < S; x++) {
    if (get(px, x, y)) continue
    let near = false
    for (let dy = -r; dy <= r && !near; dy++) for (let dx = -r; dx <= r && !near; dx++) {
      if (Math.abs(dx) === r && Math.abs(dy) === r) continue
      near = coloured(x + dx, y + dy)
    }
    if (near) set(out, x, y, PAL.a)
  }
  return out
}

const BARE = tile('0088'), KNIGHT = tile('0097'), WIZARD = tile('0084'), RANGER = tile('0112'), HORNED = tile('0087')

// ---- heads (rows 0-9) --------------------------------------------------------
// A leather cap: the bare head's hair under dark leather, with a pale brim.
const CAP = paint([
  '....aaaaaaaa....',
  '...aaaajjjaaa...',
  '..aaajjhjjjaaa..',
  '..aajjjjjjjjaa..',
  '..aayyyyyyyyaa..',
], 1, rows(BARE, 0, 9))
// A desert headcloth: pale cloth bound with a dark cord, hanging by the cheeks.
const CLOTH = paint([
  '....aaaaaaaa....',
  '...aaaawwwaaa...',
  '..aaawwwwwwaaa..',
  '..aaeeeeeeeeaa..',
  '..aawwwwwwwwaa..',
  '..aaw......waa..',
  '..aac......caa..',
  '..aac......caa..',
  '..aaac....caaa..',
], 1, rows(BARE, 0, 9))

// The wider wardrobe's headwear is painted without its rim, over the bare
// head, and rimmed after: `head(lines)` keeps what is drawn inside rows 0-9.
const head = (lines, pal = PAL) => rim(paint(lines, 0, rows(BARE, 0, 9), pal), 2, 0, 9)
// An owl-feather hood: mottled brown and grey, two ear tufts, a pale brow.
const OWL = head([
  '................',
  '....j......j....',
  '....qjhqqhjq....',
  '....hqqjhqqh....',
  '....qhjqqjhq....',
  '....jccjjccj....',
  '....h......h....',
  '....q......j....',
  '....h......q....',
  '....aj....ha....',
])
// A crown of thorns: the bare head, a dark band round the brow, thorns out of it.
const THORNS = paint([
  '................',
  '................',
  '................',
  'a....a..a.a....a',
  '.aaaajaajaaaaaa.',
  '......a..a......',
], 0, rows(BARE, 0, 9))
// A fool's cap: two points, red and green, a bell on each.
const FOOL = head([
  '................',
  '..y..........y..',
  '..rr..rrgg..gg..',
  '...rRrrrgggGg...',
  '....rrrrgggg....',
  '....RyRRGGyG....',
])
// A wolf's head worn as a hood: pricked ears, yellow eyes, the pale muzzle
// and its teeth over the brow.
const WOLF = head([
  '................',
  '....q......q....',
  '....quqqqquq....',
  '....qyqQQqyq....',
  '....uqQwwQqu....',
  '....quwaawuq....',
  '....q.w..w.q....',
  '....u......u....',
  '....q......q....',
  '....au....ua....',
])
// A beaked mask under a dark hood: round dark glasses, a long pale beak.
const MASK = head([
  '................',
  '................',
  '.....uuuuuu.....',
  '....uuUuuuuu....',
  '....uUuuuuuU....',
  '....uwwwwwwu....',
  '....uwkewkeu....',
  '....uweeweewww..',
  '....Uuwwwwwwccw.',
  '....aUuucccc....',
])
// A seer's circlet: the bare head, a thin gold band, one blue gem at the brow.
const CIRCLET = paint([
  '....oyykkyyo....',
  '.......ll.......',
], 4, rows(BARE, 0, 9))

const HEADS = {
  bare: rows(BARE, 0, 9), hood: rows(RANGER, 0, 9), hat: rows(WIZARD, 0, 9),
  cap: CAP, helm: rows(KNIGHT, 0, 9), horned: rows(HORNED, 0, 9), cloth: CLOTH,
  owl: OWL, thorncrown: THORNS, fool: FOOL, wolf: WOLF, mask: MASK, circlet: CIRCLET,
}

// ---- bodies (rows 10-13; the robe to 15) ---------------------------------------
// The knight's body is the shape of all the made ones: shoulders, chest, the
// two hands at the sides, the belt. Hands are skin unless the piece gloves them.
const BODIES = {
  bare: rows(BARE, 10, 13), coat: rows(RANGER, 10, 13), robe: rows(WIZARD, 10, 15), plate: rows(KNIGHT, 10, 13),
  // the Knight's Tabard: red cloth with a gold charge, bare hands
  tabard: paint([
    '.aarraaaaaarraa.',
    'aaarrRrrrrRrraaa',
    'aassRRryyrRRssaa',
    'aassarrrrrrassaa',
  ], 10),
  leather: paint([
    '.aahhaaaaaahhaa.',
    'aaahhjhhhhjhhaaa',
    'aassjjhjjhjjssaa',
    'aassajjjjjjassaa',
  ], 10),
  // mail: darker than plate, a broken pattern across the chest, bare hands
  chain: paint([
    '.aaMMaaaaaaMMaa.',
    'aaaMDMDMDMDMDaaa',
    'aassDMDMDMDMssaa',
    'aassahhhhhhassaa',
  ], 10),
  // a quilted gambeson: cream cloth, the stitching a lattice of diamonds
  gambeson: paint([
    '.aawwaaccaawwaa.',
    'aaawcwcwwcwcwaaa',
    'aasswcwccwcwssaa',
    'aassahhhhhhassaa',
  ], 10),
  // a trophy harness: straps over a bare chest, teeth hung on them
  trophy: paint([
    '.aasjaaaaaajsaa.',
    'aaassjjssjjssaaa',
    'aasstwsjjswtssaa',
    'aassajwjjwjassaa',
  ], 10),
  // a rune-sewn cloak: deep blue, a gold clasp, bright marks
  runecloak: paint([
    '.aaBBaayyaaBBaa.',
    'aaaBbkBBBBkBBaaa',
    'aassBkBkBbkBssaa',
    'aassabBkBBbassaa',
  ], 10),
  // a bearskin: shaggy, and heavy on one shoulder
  bearskin: paint([
    'aaFFFaaaaaaFFaa.',
    'aaFjFFjFFhFFFaaa',
    'aaFFhFFjFFFjssaa',
    'aasFaFjFaFFassaa',
  ], 10),
  // a shadow cloak: near black, gloved hands
  shadow: paint([
    '.aaNNaaaaaaNNaa.',
    'aaaNNPNNNNPNNaaa',
    'aaPPNNPNNPNNPPaa',
    'aaPPaNNNNNNaPPaa',
  ], 10),
  // a dancer's silks: bare shoulders, bright silk, a teal sash
  silks: paint([
    '.aassaaaaaassaa.',
    'aaasZZzZZzZZsaaa',
    'aasstZZzzZZtssaa',
    'aassaTTKTTTassaa',
  ], 10),
}

// ---- feet (rows 14-15) -----------------------------------------------------------
const feet = (top, sole) => paint([
  'aaaaa' + top + top + 'aa' + top + top + 'aaaaa',
  '.aaaa' + sole + sole + 'aa' + sole + sole + 'aaaa.',
], 14)
const FEET = {
  bare: rows(BARE, 14, 15),
  elk: feet('w', 'c'),           // pale hide, fur side out
  ironshod: rows(KNIGHT, 14, 15),
  wayfarer: feet('g', 'G'),      // a traveller's green
  ember: paint([                 // dark boots on glowing soles
    'aaaaajjaajjaaaaa',
    '.aaaoyyaayyoaaa.',
  ], 14),
  hare: paint([                  // tan fur, a white tuft at the ankle
    'aaaaawnaanwaaaaa',
    '.aaaannaannaaaa.',
  ], 14),
  bog: paint([                   // wide shoes woven of birch bark
    'aaaacwcaacwcaaaa',
    '.aaawcwaawcwaaa.',
  ], 14),
  softsole: feet('u', 'U'),      // dark cloth
  clogs: paint([                 // a giant's wooden clogs
    'aaaaWWWaaWWWaaaa',
    '.aaVWWWaaWWWVaa.',
  ], 14),
}

// ---- icons ---------------------------------------------------------------------
// Headwear: the head overlay with the face blacked out (an empty helm, not a
// head), set a little lower so it sits in the middle of its tile.
const FACE = new Set([PAL.s, PAL.t, PAL.e, '#eaa56c'])
function headIcon(head, keep = []) {
  const out = blank()
  for (let y = 0; y < 10; y++) for (let x = 0; x < S; x++) {
    const c = get(head, x, y)
    if (c) set(out, x, y + 3, FACE.has(c) && !keep.includes(c) ? PAL.a : c)
  }
  return out
}
// One shape for each of the other three slots, coloured per piece:
// 1 main, 2 shade, 3 light, 4 a second colour (a ring's stone, a tabard's charge).
const TORSO = [
  '................',
  '..aaa......aaa..',
  '.a111a.aa.a111a.',
  '.a1111a33a1111a.',
  '.a121111111121a.',
  '..a1211111121a..',
  '..aa12111121aa..',
  '...a12144121a...',
  '...a11144111a...',
  '...a12111121a...',
  '...a11222211a...',
  '...a11111111a...',
  '...a12222221a...',
  '....aaaaaaaa....',
]
const BOOTS = [
  '................',
  '................',
  '..aaaa....aaaa..',
  '..a33a....a33a..',
  '..a11a....a11a..',
  '..a11a....a11a..',
  '..a11a....a11a..',
  '..a12a....a12a..',
  '..a11aa...a11aa.',
  '..a111aa..a111aa',
  '..a1111a..a1111a',
  '..a2222a..a2222a',
  '..aaaaaa..aaaaaa',
]
const RING = [
  '................',
  '................',
  '......aaaa......',
  '.....a3443a.....',
  '.....a4444a.....',
  '......a44a......',
  '.....aa11aa.....',
  '....a11aa11a....',
  '...a11a..a11a...',
  '...a1a....a1a...',
  '...a1a....a1a...',
  '...a12a..a11a...',
  '....a12aa11a....',
  '.....a2211a.....',
  '......aaaa......',
]
const shaped = (shape, c1, c2, c3, c4 = c1) => paint(shape, 0, null, { ...PAL, 1: c1, 2: c2, 3: c3, 4: c4 })
// what tells one piece from the next of its slot, drawn over the slot's shape
const over = (base, lines, y0 = 0) => paint(lines, y0, base)
// a lattice of diamonds in `thread`, over everything of colour `cloth`
function quilted(px, cloth, thread) {
  const out = px.slice()
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++)
    if (get(px, x, y) === cloth && ((x + y) % 4 === 0 || (x - y + S) % 4 === 0)) set(out, x, y, thread)
  return out
}

// The two that are a band round a bare head have an icon of their own (the
// head's would be a wig): the band alone, seen from a little above.
const CIRCLET_ICON = paint([
  '.....aaaaaa.....',
  '...aaooooooaa...',
  '..aooaaaaaaooa..',
  '.ayoa......aoya.',
  '.ayya..aa..ayya.',
  '.aayyaakkaayyaa.',
  '..aayyyllyyyaa..',
  '....aaaaaaaa....',
], 4)
const THORNS_ICON = rim(paint([
  '.....h..h.h.....',
  '.....jjjjjj.....',
  '..hjjj....jjjh..',
  '...jj......jj...',
  '.hjjj......jj...',
  '...jjj....jjjh..',
  '..h..jjjjjj.....',
  '......h..h......',
], 4), 1)

const ARMOR_ICONS = {
  gambeson: quilted(shaped(TORSO, PAL.w, PAL.w, PAL.h), PAL.w, PAL.c),
  trophy: over(shaped(TORSO, PAL.s, PAL.t, PAL.t), [
    '....j......j....',
    '.....j....j.....',
    '.....jj..jj.....',
    '.....wjjjjw.....',
    '......wjjw......',
    '......jjjj......',
    '.....jjwwjj.....',
    '....jj....jj....',
    '....j......j....',
  ], 3),
  runecloak: over(shaped(TORSO, PAL.B, PAL.b, PAL.y), [
    '.......kk.......',
    '......k..k......',
    '.......kk.......',
    '......k..k......',
  ], 5),
  bearskin: over(shaped(TORSO, PAL.F, PAL.F, PAL.F), [
    '.aaaa...........',
    'aFFjFaa.........',
    'aFFFFjFa........',
    'aFjFFFF.........',
    'aFFFhFF..j......',
    '.aFFFF......j...',
    '..aa.j...h......',
    '........j.......',
    '....j.....j.....',
    '......h.........',
    '.........j.j....',
    '.....j..........',
    '.......j..h.....',
  ]),
  // (the icon is the cloak's purple with its black for shade: the bag is dark)
  shadow: shaped(TORSO, PAL.P, PAL.N, '#7a5aa6'),
  silks: over(shaped(TORSO, PAL.Z, PAL.z, PAL.x), [
    '....TTTTTTTT....',
    '....KTTKKTTK....',
    '.........TK.....',
    '.........TK.....',
  ], 9),
}

// Low shoes have shapes of their own: 1 main, 2 shade, 3 light, 4 the dark inside.
const SHOES = {
  bog: [
    '.aaaa....aaaa...',
    'a1441aa.a1441aa.',
    'a121212aa121212a',
    'a212121aa212121a',
    'a121212aa121212a',
    '.aaaaaa..aaaaaa.',
  ],
  softsole: [
    '..aaaa....aaaa..',
    '.a1441aa.a1441aa',
    '.a11131a.a11131a',
    '.a22222a.a22222a',
    '..aaaaa...aaaaa.',
  ],
  clogs: [
    '..aaa.....aaa...',
    '.a141a...a141a..',
    '.a111aa..a111aa.',
    '.a11113a.a11113a',
    '.a11111a.a11111a',
    '.a22222a.a22222a',
    '..aaaaa...aaaaa.',
  ],
}
const shoes = (key, c1, c2, c3, c4) => paint(SHOES[key], 11 - SHOES[key].length, null, { ...PAL, 1: c1, 2: c2, 3: c3, 4: c4 })
const BOOT_ICONS = {
  ember: over(shaped(BOOTS, PAL.j, PAL.o, PAL.h), [
    '...yoyy....yoyy.',
    '..aoaaoa..aoaaoa',
  ], 11),
  hare: over(shaped(BOOTS, PAL.n, PAL.h, PAL.w), [
    '.aaaaaa..aaaaaa.',
    '.awwwwa..awwwwa.',
  ], 2),
  bog: shoes('bog', PAL.w, PAL.c, PAL.w, PAL.j),
  softsole: shoes('softsole', PAL.u, PAL.U, PAL.M, PAL.N),
  clogs: shoes('clogs', PAL.W, PAL.V, PAL.x, PAL.j),
}

// A ring's stone is its tint (entities.js WORN_TYPES `tint`), lit a little, on
// a gold band; these have a band of their own metal, so that two pale stones
// are still two rings: [band, its shade].
const SILVER = [PAL.L, PAL.M]
const RING_BANDS = {
  embers: [PAL.u, PAL.U], rime: SILVER, jackdaw: SILVER, dawn: SILVER,
  glass: ['#ecfeff', '#a5d8e6'], moon: [PAL.B, PAL.b],
}
const ring = (tint, [band, shade] = [PAL.y, PAL.o]) => shaped(RING, band, shade, '#ffffff', tint)
const RING_ICONS = Object.fromEntries(Object.entries(WORN_TYPES)
  .filter(([, def]) => def.slot === 'ring')
  .map(([key, def]) => [key, ring(def.tint, RING_BANDS[key])]))

const ALL = [...FACE]
const ICONS = {
  cap: headIcon(HEADS.cap), helm: headIcon(HEADS.helm), horned: headIcon(HEADS.horned, ['#eaa56c']), cloth: headIcon(HEADS.cloth),
  owl: headIcon(HEADS.owl), fool: headIcon(HEADS.fool), wolf: headIcon(HEADS.wolf), mask: headIcon(HEADS.mask, ALL),
  thorncrown: THORNS_ICON, circlet: CIRCLET_ICON,
  leather: shaped(TORSO, PAL.h, PAL.j, PAL.y),
  chain: shaped(TORSO, PAL.M, PAL.D, PAL.L),
  plate: shaped(TORSO, PAL.L, PAL.M, '#ffffff'),
  ...ARMOR_ICONS,
  elk: shaped(BOOTS, PAL.w, PAL.c, PAL.h),
  ironshod: shaped(BOOTS, PAL.h, PAL.D, PAL.L),
  wayfarer: shaped(BOOTS, PAL.g, PAL.G, PAL.y),
  ...BOOT_ICONS,
  ...RING_ICONS,
}
const TABARD_ICON = shaped(TORSO, PAL.r, PAL.R, PAL.y, PAL.y)

// ---- write -----------------------------------------------------------------------
export const PARTS = { head: HEADS, body: BODIES, feet: FEET }
export function buildAll() {
  const files = {}
  for (const [zone, set] of Object.entries(PARTS)) for (const [key, px] of Object.entries(set)) files[`hero_${zone}_${key}`] = px
  for (const [key, px] of Object.entries(ICONS)) files[`gear_${key}`] = px
  files.outfit_tabard = TABARD_ICON
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = buildAll()
  for (const [name, px] of Object.entries(files)) writePng(`${TILES}${name}.png`, S, S, px)
  console.log(`wrote ${Object.keys(files).length} tiles to ${TILES}`)
}
