// Hand a ready case to the tile editor: the cells round one of the gallery's
// fixed spots (spots.mjs), cut into a small map the Build tab opens on, so
// whoever takes over starts drawing and not setting up.
//
//   node tools/scenery-lab/handover.mjs <spotId> [--size 24x16] [--note "..."] [--look <name>] [--name <case>]
//
// The case goes into renderer/data/scenery-cases.json, never into
// painter-maps.json (that file holds the user's own maps). It prints the
// line that opens the editor on it:
//
//   npx electron . --editor --case <name>
//
// and what is arranged there is read back with read-patch.mjs <name>.
// A case of that name already there is left alone (it may hold work): the
// new one gets the next free name.
import { SPOTS, SEED, spotById } from './spots.mjs'
import { generatePiece } from '../../renderer/wilds/piece.js'
import { PIECE } from '../../renderer/wilds/layout.js'
import { LOOKS } from '../../renderer/data/scenery.js'
import { caseFromPiece } from '../tile-editor/painter-maps.js'

// the sizes the Build tab's own resize takes
const MIN = 2, MAX_W = 60, MAX_H = 40
export const DEFAULT_SIZE = { w: 24, h: 16 }

// '24x16' -> { w, h } in cells, or null when it is not a size the Build tab holds.
export function parseSize(text) {
  const m = /^(\d+)x(\d+)$/.exec(String(text))
  if (!m) return null
  const w = Number(m[1]), h = Number(m[2])
  return w >= MIN && h >= MIN && w <= MAX_W && h <= MAX_H ? { w, h } : null
}

// The case for a spot: w x h cells with the spot in the middle (moved to
// stay inside the spot's piece), as a painter map with what the editor
// needs beside the cells: the note, the look to show it under, and where
// the cut lies in the world, so the Build tab's preview scatters the very
// trees the gallery shows there.
export function makeCase(spot, { w = DEFAULT_SIZE.w, h = DEFAULT_SIZE.h, note = '', look = '' } = {}) {
  const piece = generatePiece(SEED, spot.wx, spot.wy)
  const within = (v, size) => Math.max(0, Math.min(PIECE - size, v))
  const x = within(spot.x - (w >> 1), w), y = within(spot.y - (h >> 1), h)
  return {
    ...caseFromPiece(piece.cells, x, y, w, h),
    ...(note ? { note } : {}),
    ...(look ? { look } : {}),
    spot: spot.id,
    world: { offX: spot.wx * PIECE + x, offY: spot.wy * PIECE + y, seed: SEED },
  }
}

// `want`, or want-2, want-3 ... : the first name no case has.
export function freeName(cases, want) {
  if (!cases[want]) return want
  let n = 2
  while (cases[`${want}-${n}`]) n++
  return `${want}-${n}`
}

// node tools/scenery-lab/handover.mjs <spotId> [--size 24x16] [--note "..."] [--look <name>] [--name <case>]
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('handover.mjs')) {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../renderer/data/scenery-cases.json')
  const args = process.argv.slice(2)
  const flag = name => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v }
  const sizeText = flag('--size'), note = flag('--note') ?? '', look = flag('--look') ?? '', asked = flag('--name')
  const spot = spotById(args[0])
  const size = sizeText === undefined ? DEFAULT_SIZE : parseSize(sizeText)
  const fail = why => {
    console.error(`${why}\nusage: node tools/scenery-lab/handover.mjs <spotId> [--size 24x16] [--note "..."] [--look <name>] [--name <case>]\nspots: ${SPOTS.map(s => s.id).join(', ')}\nlooks: ${Object.keys(LOOKS).join(', ')}`)
    process.exit(2)
  }
  if (!spot) fail(args[0] ? `no spot "${args[0]}"` : 'which spot?')
  if (!size) fail(`--size is <cells wide>x<cells tall>, from ${MIN}x${MIN} to ${MAX_W}x${MAX_H}`)
  if (look && !LOOKS[look]) fail(`no look "${look}"`)
  if (asked !== undefined && !/^[a-z0-9_-]+$/.test(asked)) fail('--name is lower-case letters, digits, - and _')
  let cases = {}
  if (fs.existsSync(FILE)) {
    // a file that does not read is not written over: it may hold work
    try { cases = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch (e) { console.error(`${FILE} is not JSON (${e.message}): fix or remove it first`); process.exit(1) }
  }
  const name = freeName(cases, asked ?? spot.id)
  cases[name] = makeCase(spot, { ...size, note, look })
  fs.writeFileSync(FILE, JSON.stringify(cases, null, 2))
  const { offX, offY } = cases[name].world
  console.log(`case "${name}": ${spot.title}, ${size.w}x${size.h} cells from world tile ${offX},${offY} (seed ${SEED})${look ? `, shown under "${look}"` : ''}`)
  console.log(`written to ${path.relative(process.cwd(), FILE)} (painter-maps.json is not touched)`)
  console.log(`\nopen it:   npx electron . --editor --case ${name}`)
  console.log(`read it:   node tools/scenery-lab/read-patch.mjs ${name}`)
}
