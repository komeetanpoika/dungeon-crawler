// How a block of Wilds pieces is laid, as one hash a piece and deal, to tell
// later whether a change to the generator moved anything it should not have.
//
//   node tools/wilds/piece-hashes.mjs <seed> <wx0> <wy0> <cols> <rows> [--deals N] [--out f.json]
//
// Each entry, keyed "<seed>:<wx>,<wy>:<deal>": `hash`, a sha1 of every cell's
// skin, overlay, deco and tile in row order (names, so palette order does not
// matter); `deck`, how many cells carry bridge or pier planks; `dryGates`,
// whether the gate corridor of every side (lanes g-1..g+2, across the six
// frame cells of both pieces) lies on land, with the gates as gateAt gives
// them. Kalevanlinna's pieces are left out.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { generatePiece } from '../../renderer/wilds/piece.js'
import { makeTerrain } from '../../renderer/wilds/terrain.js'
import { isCityPiece } from '../../renderer/wilds/city/geometry.js'
import * as layout from '../../renderer/wilds/layout.js'

const { PIECE, FRAME } = layout
const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const deals = Number(flag('--deals', 1)), out = flag('--out', null)
const [seed, wx0, wy0, cols, rows] = args.map(Number)
if (![seed, wx0, wy0, cols, rows].every(Number.isFinite)) {
  console.error('usage: piece-hashes.mjs <seed> <wx0> <wy0> <cols> <rows> [--deals N] [--out f.json]')
  process.exit(1)
}
// gateAt moves to gates.js in the bridges round; read it from wherever it is
const gateAt = layout.gateAt ?? (await import('../../renderer/wilds/gates.js')).gateAt

// the twelve cells of lane o across side's edge, in local cells of the piece
function band(side, o) {
  const cells = []
  for (let k = -FRAME; k < FRAME; k++) {
    if (side === 'W') cells.push([k, o]); else if (side === 'E') cells.push([PIECE - 1 - k, o])
    else if (side === 'N') cells.push([o, k]); else cells.push([o, PIECE - 1 - k])
  }
  return cells
}
function dryGates(wx, wy) {
  const t = makeTerrain(seed, wx, wy, 0)
  return ['N', 'E', 'S', 'W'].every(side => {
    const g = gateAt(seed, wx, wy, side)
    return [g - 1, g, g + 1, g + 2].every(o => band(side, o).every(([x, y]) => t.rawKind(x, y) !== 'water'))
  })
}

const result = {}
console.warn = () => {}
for (let wy = wy0; wy < wy0 + rows; wy++) for (let wx = wx0; wx < wx0 + cols; wx++) {
  if (isCityPiece(wx, wy)) continue
  const dry = dryGates(wx, wy)
  for (let deal = 0; deal < deals; deal++) {
    const p = generatePiece(seed, wx, wy, deal)
    const h = createHash('sha1')
    let deck = 0
    for (const row of p.cells) for (const c of row) {
      h.update(`${c.skin}|${c.overlay ?? ''}|${c.deco ?? ''}|${c.tile};`)
      if (typeof c.overlay === 'string' && (c.overlay.startsWith('ow_pier') || c.overlay.startsWith('ow_prop_fillet'))) deck++
    }
    result[`${seed}:${wx},${wy}:${deal}`] = { hash: h.digest('hex'), deck, dryGates: dry }
  }
}
const json = JSON.stringify(result, null, 1) + '\n'
if (out) { writeFileSync(out, json); console.log(`wrote ${Object.keys(result).length} entries to ${out}`) }
else process.stdout.write(json)
