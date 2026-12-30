// What three deeps cost to build, for the Kalevanlinna map's DEEPS sizes
// (renderer/pocket/kaleva.js). Builds three deeps the mirage's way (buildDeep,
// the two path grids, the party's followers' fields) and prints the wall time
// of each and the heap before and after.
//   node --expose-gc tools/pocket/budget.mjs [--depth N] [--along N]
// mirageTopology only builds SQUARE deeps, so the stand-ins are squares: two
// at --depth (default 720; the mountain's and the marsh's) and one of 336 (the
// strand's depth). The real deeps are along x depth: the tool also prints the
// figures scaled by cell count (measured per-cell time and heap, times the
// real cell count). Budget: total <= 3000 ms and heap growth <= 400 MB.
import { mirageTopology } from '../../renderer/pocket/mirage.js'
import { buildDeep } from '../../renderer/pocket/mirage-maps.js'
import { buildNavGrid } from '../../renderer/systems/nav.js'
import { warmPartyFields } from '../../renderer/systems/party.js'
import { DEEPS } from '../../renderer/pocket/kaleva.js'

const arg = process.argv.indexOf('--depth')
const depth = arg > 0 ? Number(process.argv[arg + 1]) : 720
const aarg = process.argv.indexOf('--along')
const alongAll = aarg > 0 ? Number(process.argv[aarg + 1]) : 0 // every deep's length along its field, 0 = DEEPS'
const BUDGET = { ms: 3000, mb: 400 }
const gc = () => { if (global.gc) { global.gc(); global.gc() } }
const mb = b => b / 1048576
if (!global.gc) console.log('(run with --expose-gc for heap figures that mean anything)')

// the stand-in square for each deep, and the real cells it stands for
const sizes = [['mountain', depth], ['marsh', depth], ['strand', 336]]
console.log(`stand-ins: squares of ${sizes.map(s => s[1]).join(', ')} (mirageTopology builds only square deeps)`)
const keep = [] // held, so the heap after counts all three
gc()
const heap0 = process.memoryUsage().heapUsed
const rows = []
for (const [name, side] of sizes) {
  const t0 = performance.now()
  const topo = mirageTopology({ deep: side })
  const inside = buildDeep(topo)
  buildNavGrid(inside.map); buildNavGrid(inside.map, { ward: true })
  const rim = { x: topo.square.x0, y: topo.square.y0 + (topo.deep >> 1) }
  const fields = warmPartyFields(inside.map, rim)
  const ms = performance.now() - t0
  keep.push(inside, fields)
  gc()
  const heap = process.memoryUsage().heapUsed
  const cells = topo.w * topo.h
  const d = DEEPS[name]
  // the real deep's cells: along x depth (the depth is --depth for the mountain and the marsh), plus the same pad all round
  const pad = topo.w - side
  const realCells = ((alongAll || d.along) + pad) * ((name === 'strand' ? d.depth : depth) + pad)
  rows.push({ name, side, ms, heap, cells, realCells })
  console.log(`${name.padEnd(9)} square ${side}: ${ms.toFixed(0)} ms, heap ${mb(heap).toFixed(0)} MB, ${cells} cells`)
}
let prev = heap0, totalMs = 0, scaledMs = 0, scaledMb = 0
for (const r of rows) {
  const grow = r.heap - prev; prev = r.heap
  const k = r.realCells / r.cells
  totalMs += r.ms; scaledMs += r.ms * k; scaledMb += mb(grow) * k
  r.grow = grow
}
const growth = mb(prev - heap0)
console.log(`measured: total ${totalMs.toFixed(0)} ms, heap growth ${growth.toFixed(0)} MB (before ${mb(heap0).toFixed(0)} MB, after ${mb(prev).toFixed(0)} MB)`)
console.log(`scaled to the real along x depth: total ${scaledMs.toFixed(0)} ms, heap growth ${scaledMb.toFixed(0)} MB`)
const over = totalMs > BUDGET.ms || growth > BUDGET.mb
console.log(`budget ${BUDGET.ms} ms / ${BUDGET.mb} MB: ${over ? 'OVER (measured stand-ins)' : 'within'}`)
