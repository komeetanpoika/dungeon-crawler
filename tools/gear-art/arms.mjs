// Builds the tiles of the wider armoury (entities.js WEAPON_TYPES,
// RANGED_WEAPON_TYPES, WAND_TYPES, SHIELD_TYPES) into renderer/assets/tiles/
// as weapon_<key>.png, in the manner of tools/gear-art/build.mjs: pixel maps
// in the pack's palette, and recolours of the pack's own tiles where it has
// the shape.
//
// Every tile stands the way the pack's weapons do, which is the way the hand
// holds them (render/canvas.js drawHeldWeapon grips the bottom centre of the
// tile): blade, head or tip up, grip down the middle. Bows stand like
// weapon_shortbow, string to the right; the blowpipe lies on the slant the
// flute does.
//
// Most maps are drawn without their dark rim and rimmed after (`rim`), two
// deep like the pack's own weapons; the thin things (the rapier, the whip,
// the blowpipe) are rimmed one deep, and the bows, like the bows before them,
// not at all. The Spear is the pack's own tile_0131 and is not built here.
//
//   node tools/gear-art/arms.mjs
import { fileURLToPath } from 'node:url'
import { writePng } from '../png-write.mjs'
import { TILES, S, PAL, blank, tile, set, paint, rim, recolour } from './build.mjs'

const map = (lines, pal = PAL) => {
  if (lines.length !== S) throw new Error(`a tile's map has ${lines.length} lines, not ${S}`)
  return paint(lines, 0, null, pal)
}

// ---- blades ----------------------------------------------------------------------
// A rapier: a needle of a blade, a cup of brass over the hand.
const RAPIER = map([
  '.......aaa......',
  '.......aLa......',
  '.......aLa......',
  '.......aLa......',
  '.......aLa......',
  '.......aMa......',
  '.......aLa......',
  '.......aLa......',
  '....aaaaLaaaa...',
  '....ayyyLyyya...',
  '....aaoyyyoaa...',
  '.....aaoyoaa....',
  '......aahaa.....',
  '.......aha......',
  '.......aya......',
  '.......aaa......',
])
// A maul: a block of dark stone capped with iron, on a two-handed shaft. Wider
// and darker than the pick (tile_0117) and than Ukko's hammer.
const MAUL = rim(map([
  '................',
  '................',
  '..LLuuuuuuuuLL..',
  '..LMuuuuuuuuML..',
  '..LMuuuUuuuuML..',
  '..LMuuuuUuuuML..',
  '..MMuuuuuuuuMM..',
  '..MDUUUUUUUUDM..',
  '.......jj.......',
  '.......hn.......',
  '.......nh.......',
  '.......hn.......',
  '.......nh.......',
  '.......hh.......',
  '................',
  '................',
]))
// A whip: the lash coiled, the short handle under it.
const WHIP = rim(map([
  '................',
  '.....hhhhhh.....',
  '....h......h....',
  '...h..jjjj..h...',
  '...h.j....j.h...',
  '...hj......jh...',
  '...hj......jh...',
  '....hj....jh....',
  '.....hjjjjh.h...',
  '......jjjj..h...',
  '.......yy..h....',
  '.......FF.......',
  '.......FF.......',
  '.......FF.......',
  '.......yy.......',
  '................',
]), 1)
// The Viper Fang: the pack's curved blade (tile_0105), its steel gone green.
const FANG = recolour(tile('0105'), { [PAL.L]: '#d8f3a6', [PAL.M]: '#8fce5a', [PAL.D]: PAL.G }, 0, 8)
// Hallanterä: the longsword's shape in pale ice, a white edge, a blue guard.
const ICE = { ...PAL, I: '#bfdbfe', i: '#93c5fd' }
const RIMEBLADE = map([
  '......aaaa......',
  '.....aaaaaa.....',
  '....aaaxIaaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaxIIiaa....',
  '....aaaIiaaa....',
  '....aalkklaa....',
  '....aaaDDaaa....',
  '.....aaDDaa.....',
  '.....aaaaaa.....',
  '......aaaa......',
], ICE)
// A scythe: a long shaft, the blade curving off its top and down.
const SCYTHE = rim(map([
  '................',
  '................',
  '....LLLLLhh.....',
  '...LLMMMMhn.....',
  '..LLM....nh.....',
  '..LM.....hn.....',
  '..L......nh.....',
  '.........hn.....',
  '.........nh.....',
  '.........hn.....',
  '.........nh.....',
  '.........hn.....',
  '.........nh.....',
  '.........hh.....',
  '................',
  '................',
]))
// Verenjuoja: a dark blade with a fuller of blood down it.
const LEECHBLADE = map([
  '......aaaa......',
  '.....aaaaaa.....',
  '....aaaDraaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaDrRDaa....',
  '....aaarRaaa....',
  '....aaRDDRaa....',
  '....aaajjaaa....',
  '.....aarraa.....',
  '.....aaaaaa.....',
  '......aaaa......',
])

// ---- bows ------------------------------------------------------------------------
// The colours of the bows that were here first (tools/make-ranged-tiles.mjs).
const BOW = { ...PAL, m: '#8a5a2b', n: '#5c3a1e', t: '#e8e0cf', S: '#eaa56c', v: '#e5e7eb' }
// A blowpipe: a reed on the flute's slant, bound in green, the bore at the top.
function blowpipe() {
  const px = blank()
  for (let y = 1; y <= 13; y++) {
    const bound = y === 4 || y === 5 || y === 10
    set(px, 14 - y, y, bound ? PAL.g : y === 13 ? PAL.h : '#e3dc9a')
    set(px, 15 - y, y, bound ? PAL.G : y === 1 ? PAL.j : y === 13 ? PAL.j : '#b3a862')
  }
  return rim(px, 1)
}
// Kimmoke: pale gold, the limbs bent back and forth like the arrow's path.
const RICOCHET = map([
  '................',
  '.....mm.........',
  '....mnnt........',
  '.....mn.t.......',
  '......mn.t......',
  '.....mn..t......',
  '......mn..t.....',
  '.......mn.t.....',
  '......mn..t.....',
  '.....mn..t......',
  '......mn.t......',
  '.....mn.t.......',
  '....mnnt........',
  '.....mm.........',
  '................',
  '................',
], { ...BOW, m: '#fde68a', n: '#a16207' })
// The Hawk Bow: the shortbow with a hawk's feathers bound to its tips.
const HAWKBOW = map([
  '....F...........',
  '...fFmm.........',
  '....fmnnt.......',
  '.....mn.t.......',
  '......mn.t......',
  '......mn.t......',
  '......FF..t.....',
  '.......Ff.t.....',
  '......FF..t.....',
  '......mn.t......',
  '......mn.t......',
  '.....mn.t.......',
  '....fmnnt.......',
  '...fFmm.........',
  '....F...........',
  '................',
], { ...BOW, F: '#fb923c', f: '#9a3412' })
// The repeater: the crossbow with a box of bolts over the stock.
const REPEATER = map([
  '................',
  '.......aa.......',
  '......avva......',
  '......avva......',
  '...aaaaaaaaaa...',
  '..ammmmmmmmmma..',
  '..am.aaaaaa.ma..',
  '...t.anmmna.t...',
  '....tanvvnat....',
  '.....anmmna.....',
  '.....aaaaaa.....',
  '......amSa......',
  '......amSa......',
  '......amSa......',
  '......aaaa......',
  '................',
], BOW)
// Bolas: three stones on three cords knotted together.
const BOLAS = map([
  '................',
  '.......ttt......',
  '......t.t.t.....',
  '.....t..t..t....',
  '.....t..t..t....',
  '....t...t...t...',
  '....t...t...t...',
  '...t....t....t..',
  '...t....t....t..',
  '..aaa...t...aaa.',
  '.aqQqa..t..aqQqa',
  '.aqqqa.aaa.aqqqa',
  '..aaa.aqQqa.aaa.',
  '......aqqqa.....',
  '.......aaa......',
  '................',
], BOW)

// ---- wands -----------------------------------------------------------------------
// The shaft of the wands that were here first, and a head for each of these,
// in its spell's colour (WAND_TYPES `color`): 1 the colour, 2 its light, 3 its dark.
const SHAFT = [
  '.......jj.......',
  '.......hh.......',
  '.......hh.......',
  '.......hh.......',
  '.......nn.......',
  '.......hh.......',
  '.......hh.......',
  '................',
  '................',
]
const wand = (headLines, c1, c2, c3) => rim(map(['................', '................', ...headLines, ...SHAFT], { ...PAL, 1: c1, 2: c2, 3: c3 }))
const WANDS = {
  // a drop of blood
  siphonwand: wand([
    '.......21.......',
    '......2111......',
    '......1113......',
    '......1133......',
    '.......33.......',
  ], '#f43f5e', '#fecdd3', '#9f1239'),
  // a fork: one prong for here, one for there
  swapwand: wand([
    '....22....22....',
    '....11....11....',
    '.....h....h.....',
    '.....hh..hh.....',
    '......hnnh......',
  ], '#fbbf24', '#fef3c7', '#b45309'),
  // a hook, to drag with
  undertowwand: wand([
    '....2222........',
    '...211111.......',
    '...11..11.......',
    '...13..hh.......',
    '.......hh.......',
  ], '#38bdf8', '#bae6fd', '#0369a1'),
  // a pearl of an orb
  wardwand: wand([
    '......2211......',
    '.....221111.....',
    '.....211113.....',
    '.....111133.....',
    '......1133......',
  ], '#e2e8f0', '#ffffff', '#94a3b8'),
  // a crescent moon
  sleepwand: wand([
    '......2221......',
    '.....221........',
    '.....21.........',
    '.....111........',
    '......1113......',
  ], '#818cf8', '#c7d2fe', '#4338ca'),
}

// ---- shields ---------------------------------------------------------------------
// Spiked: a round board, studs round the iron rim, a spike in the middle.
const SPIKED = rim(map([
  '................',
  '................',
  '................',
  '.......LL.......',
  '......LMML......',
  '.....MhhhhM.....',
  '....LhhDDhhL....',
  '...LMhDxLDhML...',
  '...LMhDLMDhML...',
  '....LhhDDhhL....',
  '.....MhhhhM.....',
  '......LMML......',
  '.......LL.......',
  '................',
  '................',
  '................',
]))
// The Mirror Shield: a polished face, the light sliding across it.
const GLASS = { ...PAL, I: '#dbeafe', i: '#93c5fd' }
const MIRROR = rim(map([
  '................',
  '................',
  '................',
  '................',
  '....LLLLLLLL....',
  '....LIIxxIIL....',
  '....LIxxIIiL....',
  '....LxxIIiIL....',
  '....LxIIiIIL....',
  '....LIIiIIxL....',
  '.....LIIIxL.....',
  '......LLLL......',
  '................',
  '................',
  '................',
  '................',
], GLASS))
// The Tower Shield: planks bound in iron, as tall as the tile.
const TOWER = rim(map([
  '................',
  '................',
  '....MLLLLLLM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....LMMyyMML....',
  '....MDDooDDM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....MhhjhhjM....',
  '....MDDDDDDM....',
  '................',
  '................',
]))
// The Duelist's Targe: a small round of dark leather, a brass boss.
const TARGE = rim(map([
  '................',
  '................',
  '................',
  '................',
  '................',
  '......hjjj......',
  '.....hjjjjj.....',
  '.....jjxyjj.....',
  '.....jjyojj.....',
  '.....jjjjjU.....',
  '......jjjU......',
  '................',
  '................',
  '................',
  '................',
  '................',
]))

export function buildArms() {
  return Object.fromEntries(Object.entries({
    rapier: RAPIER, maul: MAUL, whip: WHIP, fang: FANG, rimeblade: RIMEBLADE, scythe: SCYTHE, leechblade: LEECHBLADE,
    blowpipe: blowpipe(), ricochet: RICOCHET, hawkbow: HAWKBOW, repeater: REPEATER, bolas: BOLAS,
    ...WANDS,
    spiked: SPIKED, mirror: MIRROR, tower: TOWER, targe: TARGE,
  }).map(([key, px]) => [`weapon_${key}`, px]))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = buildArms()
  for (const [name, px] of Object.entries(files)) writePng(`${TILES}${name}.png`, S, S, px)
  console.log(`wrote ${Object.keys(files).length} tiles to ${TILES}`)
}
