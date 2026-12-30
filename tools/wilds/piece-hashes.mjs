// How a block of Wilds pieces is laid, as one hash a piece and deal, to tell
// later whether a change to the generator moved anything it should not have.
//
//   node tools/wilds/piece-hashes.mjs <seed> <wx0> <wy0> <cols> <rows> [--deals N] [--out f.json]
//                                     [--full] [--tales] [--time] [--cover]
//
// Each entry, keyed "<seed>:<wx>,<wy>:<deal>": `hash`, a sha1 of every cell's
// skin, overlay, deco and tile in row order (names, so palette order does not
// matter); `deck`, how many cells carry bridge or pier planks; `dryGates`,
// whether the gate corridor of every side (lanes g-1..g+2, across the six
// frame cells of both pieces) lies on land, with the gates as gateAt gives
// them. Kalevanlinna's pieces are left out.
//
// --full   adds `record`, the hash of the whole piece (record-hash.mjs): every
//          field of its cells, its spawns, caves, doors, signs, village, gates
//          and points
// --tales  lays each piece with each tale's place on it too (key + ":elk"), and
//          a village with each tale its people may have (key + ":village-fold")
// --time   says how long a piece took to lay: the mean and the 95th percentile
// --cover  says how many of the pieces hold a village, a road, sea country,
//          desert country and a tale's place
// (what these two say goes to stderr where the entries go to stdout)
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { generatePiece } from '../../renderer/wilds/piece.js'
import { makeTerrain } from '../../renderer/wilds/terrain.js'
import { isCityPiece } from '../../renderer/wilds/city/geometry.js'
import { TALE_PAD } from '../../renderer/wilds/sites.js'
import { TALE_IDS } from '../../renderer/data/tales.js'
import * as layout from '../../renderer/wilds/layout.js'
import { hashRecord } from './record-hash.mjs'

const { PIECE, FRAME } = layout
const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const has = name => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0 }
const deals = Number(flag('--deals', 1)), out = flag('--out', null)
const full = has('--full'), tales = has('--tales'), time = has('--time'), cover = has('--cover')
const [seed, wx0, wy0, cols, rows] = args.map(Number)
if (![seed, wx0, wy0, cols, rows].every(Number.isFinite)) {
  console.error('usage: piece-hashes.mjs <seed> <wx0> <wy0> <cols> <rows> [--deals N] [--out f.json] [--full] [--tales] [--time] [--cover]')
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

// whether a cell of the piece lies in that country
const holds = (wx, wy, biome) => {
  for (let y = 0; y < PIECE; y += 2) for (let x = 0; x < PIECE; x += 2) if (layout.biomeAt(seed, wx * PIECE + x, wy * PIECE + y) === biome) return true
  return false
}
// what is laid on a piece: [what its key ends in, its tale's place, its village's tale]
const ways = (wx, wy) => !tales ? [['', null, null]]
  : layout.villageAt(seed, wx, wy) ? [['', null, null], ...TALE_IDS.map(id => [`:village-${id}`, null, id])]
  : [['', null, null], ...Object.keys(TALE_PAD).map(id => [`:${id}`, id, null])]

const result = {}, took = [], found = { village: new Set(), road: new Set(), sea: new Set(), desert: new Set(), 'tale place': new Set() }
console.warn = () => {}
for (let wy = wy0; wy < wy0 + rows; wy++) for (let wx = wx0; wx < wx0 + cols; wx++) {
  if (isCityPiece(wx, wy)) continue
  const dry = dryGates(wx, wy), at = `${wx},${wy}`
  if (cover) for (const biome of ['sea', 'desert']) if (holds(wx, wy, biome)) found[biome].add(at)
  for (let deal = 0; deal < deals; deal++) for (const [end, tale, villageTale] of ways(wx, wy)) {
    const from = performance.now()
    const p = generatePiece(seed, wx, wy, deal, tale, villageTale)
    took.push(performance.now() - from)
    if (p.village) found.village.add(at)
    if (p.road) found.road.add(at)
    if (p.main.kind.startsWith('tale_')) found['tale place'].add(at)
    const h = createHash('sha1')
    let deck = 0
    for (const row of p.cells) for (const c of row) {
      h.update(`${c.skin}|${c.overlay ?? ''}|${c.deco ?? ''}|${c.tile};`)
      if (typeof c.overlay === 'string' && (c.overlay.startsWith('ow_pier') || c.overlay.startsWith('ow_prop_fillet'))) deck++
    }
    result[`${seed}:${at}:${deal}${end}`] = { hash: h.digest('hex'), deck, dryGates: dry, ...(full ? { record: hashRecord(p) } : {}) }
  }
}
const say = out ? console.log : console.error
if (time) {
  const by = took.toSorted((a, b) => a - b)
  say(`${took.length} pieces laid: ${(took.reduce((a, b) => a + b, 0) / took.length).toFixed(1)} ms a piece, 95 in a hundred within ${by[Math.floor(by.length * 0.95)].toFixed(1)} ms`)
}
if (cover) say(`pieces that hold ${Object.entries(found).map(([what, at]) => `a ${what}: ${at.size}`).join(', ').replace('a sea', 'sea').replace('a desert', 'desert')}`)
const json = JSON.stringify(result, null, 1) + '\n'
if (out) { writeFileSync(out, json); console.log(`wrote ${Object.keys(result).length} entries to ${out}`) }
else process.stdout.write(json)
