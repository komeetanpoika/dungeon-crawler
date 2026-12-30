// A region of the Kalevanlinna map written one letter a tile, to read its
// layout without pictures and to hold it beside an earlier one.
//
//   node tools/pocket/letters.mjs <region> [--out file] [--against file]
//
// The letters (rows from the north, as the map has them):
//   #  mountain rock    ~  water    =  planks over water
//   T  tree, bush or dead tree      B  something built, or a landmark
//   +  trail, its boards or road    ,  bare stone    :  black peat
//   .  grass, moss, sand and other open ground (the stone's ragged edge too)
//   x  shut, with nothing on it
// With --against: how much of each kind lies where the file has it, both ways,
// leaving out what the two never share: the mouth (d < 72), 45 round the
// region's place, and 10 round anything built or marked in either.
import fs from 'node:fs'
import { layRegion } from '../../renderer/pocket/kaleva-lay.js'
import { given } from './lay-land.mjs'
import { layKalevaOutside, finishKalevaOutside } from '../../renderer/pocket/kaleva-outside.js'
import { joinLand, finishKalevaDeep } from '../../renderer/pocket/deep-parts.js'
import { isRock } from '../../renderer/pocket/stones.js'
import { isWaterSkin } from '../../renderer/terrain/lib.js'
import { TILE } from '../../renderer/systems/entities.js'

const MOUTH = 72, PLACE = 45, BUILT = 10
const KINDS = { '#': 'rock', '~': 'water', T: 'trees', '+': 'trail', ',': 'bare stone', ':': 'peat', '.': 'open ground', '=': 'planks' }

const [region, ...args] = process.argv.slice(2)
const flag = name => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] }

const { strips, monuments } = given(), land = layRegion(region, strips[region], monuments), o = layKalevaOutside({ [region]: land })
joinLand(land, o)
const deep = finishKalevaDeep(land, finishKalevaOutside(o)), { T } = land

const letterOf = c => {
  const open = c.tile === TILE.FLOOR, on = c.overlay ?? '', ground = c.skin ?? ''
  if (isRock(on)) return '#'
  if (/^ow_pier_/.test(on)) return '='
  if (isWaterSkin(ground) && !open) return '~'
  if (/^ow_(tree|deadtree|bush)_/.test(on)) return 'T'
  if (on && (!open || c.over)) return 'B'
  if (!open) return 'x'
  if (on === 'ow_boards') return '+'
  if (/^ow_(dirt|road)/.test(ground)) return c.tone === 'p' ? ':' : '+'
  return /^ow_mtn_ground/.test(ground) ? ',' : '.'
}
const rows = deep.map.map(row => row.map(letterOf).join(''))

const count = {}
for (const row of rows) for (const k of row) count[k] = (count[k] ?? 0) + 1
console.log(`${region}: ${deep.w} x ${deep.h}`, Object.entries(count).sort((p, q) => q[1] - p[1]).map(([k, n]) => `${k} ${n}`).join('  '))

const out = flag('--out')
if (out) {
  fs.writeFileSync(out, [
    `The ${region} region (tools/pocket/letters.mjs), one letter a tile, ${deep.w} across, the rows from the north.`,
    '#  mountain rock    ~  water    =  planks over water    T  tree, bush or dead tree    B  something built',
    '+  trail or road    ,  bare stone    :  peat    .  other open ground    x  shut with nothing on it',
    ...rows, '',
  ].join('\n'))
  console.log('wrote', out)
}

const against = flag('--against')
if (against) {
  const other = fs.readFileSync(against, 'utf8').trimEnd().split('\n').slice(-deep.h)
  if (other.length !== deep.h || other.some(row => row.length !== deep.w)) throw new Error(`${against} is not a land of ${deep.w} x ${deep.h}`)
  // what is left out: by the mouth and the place, and in boxes round what is built or marked
  const skip = new Uint8Array(deep.w * deep.h)
  const box = (x, y) => { for (let yy = Math.max(0, y - BUILT); yy <= Math.min(deep.h - 1, y + BUILT); yy++) skip.fill(1, yy * deep.w + Math.max(0, x - BUILT), yy * deep.w + Math.min(deep.w - 1, x + BUILT) + 1) }
  for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
    if (T.adOf(x, y).d < MOUTH || Math.hypot(x - deep.place.x, y - deep.place.y) <= PLACE) skip[y * deep.w + x] = 1
    if (rows[y][x] === 'B' || other[y][x] === 'B') box(x, y)
  }
  for (const m of deep.laid.marks) { const c = T.cell(m.a, m.d); box(c.x, c.y) }
  const both = {}, here = {}, there = {}
  let n = 0
  for (let y = 0; y < deep.h; y++) for (let x = 0; x < deep.w; x++) {
    if (skip[y * deep.w + x]) continue
    const p = rows[y][x], q = other[y][x]
    n++; here[p] = (here[p] ?? 0) + 1; there[q] = (there[q] ?? 0) + 1
    if (p === q) both[p] = (both[p] ?? 0) + 1
  }
  console.log(`held beside ${against}: ${n} tiles`)
  const share = (a, b) => b ? `${(100 * (a ?? 0) / b).toFixed(1)} %` : '-'
  for (const [k, name] of Object.entries(KINDS)) if (here[k] || there[k]) console.log(`  ${name.padEnd(12)} ${share(both[k], there[k]).padStart(7)} of the file's ${String(there[k] ?? 0).padStart(6)} is so here, ${share(both[k], here[k]).padStart(7)} of the ${String(here[k] ?? 0).padStart(6)} here is so in the file`)
}
