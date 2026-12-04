// Read a patch arranged by hand in the tile editor's Build tab (the scenery
// layer: pictures placed at free positions) and say what a recipe that
// draws like it would hold: how many pictures to a cell, how far their feet
// stand from the cell, which pictures and how often mirrored.
//
//   node tools/scenery-lab/read-patch.mjs <case>                 a handover case (renderer/data/scenery-cases.json)
//   node tools/scenery-lab/read-patch.mjs --map <ruleset>/<map>  a painted map (renderer/data/painter-maps.json, only read)
//
// A map record is { w, h, base, overlay, props, scenery: [{ pic, x, y, flip }] }
// with (x, y) the art pixel a picture's foot stands on, 16 to a cell.
// readPatch is pure; only the command at the bottom touches node.

const CELL = 16
// where a recipe's picture stands with no offset: the middle of the cell's bottom row
const anchor = (cx, cy) => [cx * CELL + 8, cy * CELL + 15]

// The cell a placed picture belongs to: the nearest cell that holds
// something (a tree, a bush: what a recipe is keyed on) among the cell its
// foot is in and that cell's neighbours, no further than a cell away; with
// none, the bare cell under its foot.
function rootOf(map, it) {
  const cx = Math.floor(it.x / CELL), cy = Math.floor(it.y / CELL)
  let best = null
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const name = map.overlay?.[cy + dy]?.[cx + dx]
    if (!name) continue
    const [ax, ay] = anchor(cx + dx, cy + dy)
    const ox = it.x - ax, oy = it.y - ay
    if (Math.abs(ox) > CELL || Math.abs(oy) > CELL) continue
    const d = ox * ox + oy * oy
    if (!best || d < best.d) best = { d, x: cx + dx, y: cy + dy, name, dx: ox, dy: oy }
  }
  if (best) return best
  const [ax, ay] = anchor(cx, cy)
  return { x: cx, y: cy, name: '', dx: it.x - ax, dy: it.y - ay }
}

// What a set of rooted pictures comes to.
function sum(rooted) {
  const perRoot = new Map(), counts = {}
  let flips = 0
  const dx = [Infinity, -Infinity], dy = [Infinity, -Infinity]
  for (const r of rooted) {
    const key = `${r.x},${r.y}`
    perRoot.set(key, (perRoot.get(key) ?? 0) + 1)
    counts[r.pic] = (counts[r.pic] ?? 0) + 1
    if (r.flip) flips++
    dx[0] = Math.min(dx[0], r.dx); dx[1] = Math.max(dx[1], r.dx)
    dy[0] = Math.min(dy[0], r.dy); dy[1] = Math.max(dy[1], r.dy)
  }
  const items = rooted.length, cells = perRoot.size
  if (!items) return { perCell: 0, spread: { dx: [0, 0], dy: [0, 0] }, mix: {}, flipShare: 0, n: [0, 0], items: 0, cells: 0 }
  return {
    perCell: items / cells,
    spread: { dx, dy },
    mix: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([pic, n]) => [pic, n / items])),
    flipShare: flips / items,
    n: [Math.min(...perRoot.values()), Math.max(...perRoot.values())],
    items,
    cells,
  }
}

// { perCell, spread: { dx: [lo, hi], dy: [lo, hi] }, mix: { [pic]: share }, flipShare }
// over every placed picture, with n: [fewest, most] to a cell, the counts
// `items` and `cells`, and `by`: the same for each kind of cell the pictures
// belong to (its overlay tile's name; '' for bare ground). perCell counts
// only cells that carry a picture: a corner of the map left untouched does
// not thin the reading.
export function readPatch(map) {
  const placed = (Array.isArray(map?.scenery) ? map.scenery : [])
    .filter(s => s && typeof s.pic === 'string' && Number.isFinite(s.x) && Number.isFinite(s.y))
  const rooted = placed.map(s => ({ ...rootOf(map, s), pic: s.pic, flip: !!s.flip }))
  const kinds = [...new Set(rooted.map(r => r.name))].sort()
  return { ...sum(rooted), by: Object.fromEntries(kinds.map(name => [name, sum(rooted.filter(r => r.name === name))])) }
}

// The reading as lines of a recipe sketch (renderer/data/scenery.js): one
// recipe for each kind of cell, as far as plain numbers can say it.
export function recipeSketch(patch) {
  const lines = []
  for (const [name, p] of Object.entries(patch.by)) {
    if (!name) { lines.push(`// ${p.items} on bare ground (${p.cells} cell${p.cells === 1 ? '' : 's'}): no recipe is keyed on an empty cell`); continue }
    const pics = Object.keys(p.mix).sort().map(n => `'${n}'`).join(', ')
    const spec = `pics: [${pics}], n: [${p.n.join(', ')}], dx: [${p.spread.dx.join(', ')}], dy: [${p.spread.dy.join(', ')}]${p.flipShare > 0 ? ', flip: true' : ''}`
    lines.push(`${name}: { items: [{ ${spec} }] },`)
  }
  return lines
}

const pct = v => `${Math.round(v * 100)} %`

// node tools/scenery-lab/read-patch.mjs <case> | --map <ruleset>/<map>
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('read-patch.mjs')) {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../renderer/data')
  const args = process.argv.slice(2)
  const read = file => { try { return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')) } catch { return {} } }
  let map = null, title = ''
  if (args[0] === '--map' && args[1]) {
    const [ruleset, name] = args[1].split('/')
    map = read('painter-maps.json')[ruleset]?.maps?.[name] ?? null
    title = `map ${args[1]}`
  } else if (args[0] && !args[0].startsWith('-')) {
    map = read('scenery-cases.json')[args[0]] ?? null
    title = `case ${args[0]}`
  } else {
    console.error('usage: node tools/scenery-lab/read-patch.mjs <case>\n       node tools/scenery-lab/read-patch.mjs --map <ruleset>/<map>')
    process.exit(2)
  }
  if (!map) { console.error(`${title}: not found`); process.exit(1) }
  const p = readPatch(map)
  console.log(`${title} (${map.w}x${map.h} cells)${map.note ? `: ${map.note}` : ''}`)
  if (!p.items) { console.log('no picture is placed by hand on it (Build tab, layer "scenery")'); process.exit(0) }
  console.log(`${p.items} pictures on ${p.cells} cells: ${p.perCell.toFixed(2)} to a cell (${p.n[0]} to ${p.n[1]}), ${pct(p.flipShare)} mirrored`)
  console.log(`feet from the cell's bottom middle: dx ${p.spread.dx.join(' to ')}, dy ${p.spread.dy.join(' to ')} (art pixels)`)
  console.log(`mix: ${Object.entries(p.mix).map(([pic, share]) => `${pic} ${pct(share)}`).join(', ')}`)
  console.log('\nrecipe sketch (renderer/data/scenery.js), by what stands on the cell:')
  for (const line of recipeSketch(p)) console.log(`  ${line}`)
}
