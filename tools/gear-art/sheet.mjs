// A contact sheet of the hero in what he can wear, for looking over the art
// (tools/gear-art/build.mjs, tools/gear-art/arms.mjs) before it ships.
//
//   node tools/gear-art/sheet.mjs <out.png> [scale] [warrior|archer|mage]
//
// One character a sheet (the Warrior in his tabard unless told otherwise).
// The columns are headwear (none, then every head piece of WORN_TYPES in the
// table's order) and the rows are armor (none, then every armor); under them
// a row of the boots (none, then every pair) with a ring on, then every worn
// piece's icon and the tabard's, then the tiles of the wider armoury (blades,
// bows, wands, shields). Composed with the game's own rule
// (render/hero-look.js lookParts), from the tools' pixels and not from the
// files on disk, so it shows what a build would write.
import { buildAll } from './build.mjs'
import { buildArms } from './arms.mjs'
import { writePng } from '../png-write.mjs'
import { lookParts } from '../../renderer/render/hero-look.js'
import { makePlayer, makeWornContents, makeOutfitContents, WORN_TYPES } from '../../renderer/systems/entities.js'

const S = 16
const [out, scaleArg, who = 'warrior'] = process.argv.slice(2)
const CHARS = { warrior: ['melee', 'plate'], archer: ['ranged', 'ranger'], mage: ['magic', 'robe'] }
if (!out || !CHARS[who]) { console.error('usage: node tools/gear-art/sheet.mjs <out.png> [scale] [warrior|archer|mage]'); process.exit(1) }
const K = Number(scaleArg) || 6
const files = buildAll(), arms = buildArms()
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const payload = c => { const { type, ...p } = c; return p }

function compose(look) {
  const px = new Uint8Array(S * S * 4)
  for (const name of [look.feet, look.body, look.head].filter(Boolean)) {
    const src = files[name]
    for (let i = 0; i < S * S * 4; i += 4) if (src[i + 3]) px.set(src.subarray(i, i + 4), i)
  }
  const dot = (colour, [x, y]) => px.set([...hex(colour), 255], (y * S + x) * 4)
  for (const at of look.toes?.at ?? []) dot(look.toes.colour, at)
  if (look.ring) dot(look.ring.colour, look.ring.at)
  return px
}

const [stance, outfit] = CHARS[who]
const worn = slot => Object.keys(WORN_TYPES).filter(key => WORN_TYPES[key].slot === slot)
const HEADS = [null, ...worn('head')], ARMORS = [null, ...worn('armor')], BOOTS = [null, ...worn('boots')]
function dressed({ head = null, armor = null, boots = null, ring = null } = {}) {
  const p = makePlayer(1, 1)
  p.gear[stance].outfit = payload(makeOutfitContents(outfit))
  for (const key of [head, armor, boots, ring]) if (key) p.gear[stance][WORN_TYPES[key].slot] = payload(makeWornContents(key))
  return compose(lookParts(p, stance))
}

const COLS = Math.max(HEADS.length, BOOTS.length)
const cells = []   // { col, row, px }
ARMORS.forEach((armor, r) => HEADS.forEach((head, c) => cells.push({ col: c, row: r, px: dressed({ head, armor }) })))
let row = ARMORS.length
BOOTS.forEach((boots, c) => cells.push({ col: c, row, px: dressed({ boots, ring: 'miser' }) }))
row++
// a run of tiles, wrapped at the sheet's width, starting on a new row
function run(list) {
  list.forEach(([, px], i) => cells.push({ col: i % COLS, row: row + Math.floor(i / COLS), px }))
  row += Math.ceil(list.length / COLS)
}
const icons = [...Object.keys(WORN_TYPES).map(k => `gear_${k}`), 'outfit_tabard']
run(icons.map(name => [name, files[name]]))
run(Object.entries(arms))

const PAD = 2, CELL = S + PAD, ROWS = row
const W = COLS * CELL * K, H = ROWS * CELL * K
const sheet = new Uint8Array(W * H * 4)
for (let i = 0; i < W * H; i++) sheet.set([0x4a, 0x6e, 0x46, 255], i * 4)   // grass
for (const { col, row: r, px } of cells)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4
    if (!px[i + 3]) continue
    for (let dy = 0; dy < K; dy++) for (let dx = 0; dx < K; dx++)
      sheet.set(px.subarray(i, i + 4), (((r * CELL + y + 1) * K + dy) * W + (col * CELL + x + 1) * K + dx) * 4)
  }
writePng(out, W, H, sheet)
const named = list => list.map(k => k ?? 'none').join(', ')
console.log(`${out}: ${W}x${H}, the ${who}, ${COLS} to a row.
Columns (headwear): ${named(HEADS)}
Rows (armor): ${named(ARMORS)}
Then the boots, with the Miser's Ring on: ${named(BOOTS)}
Then the icons: ${icons.join(' ')}
Then the armoury: ${Object.keys(arms).join(' ')}`)
