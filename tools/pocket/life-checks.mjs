// What the list of who lives on the Kalevanlinna map (renderer/data/kaleva-life.js) is held against: where a
// region's safe path runs, how many steps off it each tile lies, and whether one standing on a tile sees it.
// Used by the tests; run by hand it prints, place by place, how near the path its people's rounds and their
// ground come, and the best tiles to stand on before it (the list's `stand`):
//   node tools/pocket/life-checks.mjs [region]
import { fileURLToPath } from 'node:url'
import { TILE, isWalkable, hasLineOfSight } from '../../renderer/systems/entities.js'
import { LIFE } from '../../renderer/data/kaleva-life.js'
import { STRAND } from '../../renderer/pocket/plan-strand.js'
import { buildNavGrid, findPath } from '../../renderer/systems/nav.js'
import { STEPS, canStep, stepsFrom } from '../../renderer/systems/ground.js'

const open = (map, x, y) => { const c = map[y]?.[x]; return !!c && isWalkable(c.tile, c) }

const CLEAR = 7
// The map with no way within CLEAR steps of the ground of anybody hostile who has a place there. (Not the captain's: he goes about.)
function clearOf(map, region) {
  const w = map[0].length, out = map.map(row => row.slice())
  for (const { kind, who, ground = 14 } of LIFE[region].places) if (['camp', 'seat'].includes(kind)) {
    for (const i of stepsFrom(map, who[0][1], who[0][2], ground + CLEAR - 1).keys()) out[Math.floor(i / w)][i % w] = { tile: TILE.WALL }
  }
  return out
}

// The way one takes who wants nothing but the region's end: from the mouth by the landmarks to its last place.
// `way` its tiles in order, `off` for every tile its steps from that way, -1 where nobody gets to.
// The strand is open ground, so what is safe there is a way that keeps CLEAR steps off the ground of every camp: from where
// one looks at each landmark to the next, to the pier, and home again, for that way is another: through the shallows.
export function pathOf(pocket, region) {
  const { map, topology: T, laid, place } = pocket.regions[region], { w, h } = T
  const near = (x, y) => {
    for (let r = 0; r < 30; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) === r && open(map, x + a, y + b)) return { x: x + a, y: y + b }
    }
    throw new Error(`${region}: no open ground near ${x},${y}`)
  }
  const first = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, 10)   // (a few tiles past the line where he comes in)
  const start = near(first.x, first.y), way = [[start.x, start.y]]
  const strand = region === 'strand', nav = buildNavGrid(strand ? clearOf(map, region) : map)
  const go = to => {
    const [x, y] = way.at(-1), leg = findPath(nav, x, y, to.x, to.y, 1)
    if (!leg) throw new Error(`${region}: no way from ${x},${y} to ${to.x},${to.y}`)
    for (const p of leg) way.push([p.x, p.y])
  }
  const marks = strand ? laid.marks.map(({ id }) => STRAND.places[id].at).map(([x, y]) => ({ x, y })) : laid.marks.map(m => T.cell(m.a, m.d))
  for (const to of [...marks.map(c => near(c.x, c.y)), near(place.x, place.y)]) go(to)
  if (strand) go(start)
  const off = new Int32Array(w * h).fill(-1), todo = []
  for (const [x, y] of way) if (off[y * w + x] < 0) { off[y * w + x] = 0; todo.push(y * w + x) }
  for (const i of todo) {
    const x = i % w, y = (i - x) / w
    for (const [a, b] of STEPS) {
      const k = (y + b) * w + x + a
      if (canStep(map, x, y, a, b) && off[k] < 0) { off[k] = off[i] + 1; todo.push(k) }
    }
  }
  return { way, off, w, h }
}

// Whether one standing on (x, y) has open sight, within `far` tiles, of any tile within `band` steps of the path.
export function seesPath(map, { off, w, h }, x, y, { band, far }) {
  for (let v = Math.max(0, y - far); v <= Math.min(h - 1, y + far); v++) for (let u = Math.max(0, x - far); u <= Math.min(w - 1, x + far); u++) {
    const o = off[v * w + u]
    if (o >= 0 && o <= band && Math.hypot(u - x, v - y) <= far && hasLineOfSight(map, y, x, v, u)) return true
  }
  return false
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { readFileSync, existsSync } = await import('node:fs')
  const { storedLand } = await import('./lay-land.mjs')
  const { makeKaleva } = await import('../../renderer/pocket/kaleva-session.js')
  const { behindShare } = await import('../../renderer/render/see-behind.js')
  const { getAIConfig } = await import('../../renderer/data/enemy-ai.js')
  const { entriesOf } = await import('../../renderer/pocket/life-list.js')
  const def = kind => { const f = new URL(`../../renderer/data/monsters/${kind}.json`, import.meta.url); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null }
  // (a thief starts from 8 tiles: systems/monsters/para.js)
  const sight = ({ spawn: s }) => (s.kind === 'wizard' ? 320 : s.kind === 'para' ? 256 : def(s.kind)?.behavior?.sightRange ?? (def(s.kind) ? 200 : getAIConfig({ ...s, type: s.kind }).sightRange)) / 32
  const harmless = ({ spawn: s }) => ['hermit', 'villager'].includes(s.species) || s.kind === 'hauki' || !!def(s.kind)?.behavior?.tribe && ['norpat'].includes(def(s.kind).behavior.tribe)
  const pocket = makeKaleva(storedLand())
  for (const region of process.argv[2] ? [process.argv[2]] : Object.keys(LIFE)) {
    const { map } = pocket.regions[region], path = pathOf(pocket, region), { w, off } = path, all = entriesOf(region)
    console.log(`${region}: the path is ${path.way.length} tiles long`)
    const least = tiles => Math.min(...[...tiles].map(i => (off[i] < 0 ? Infinity : off[i])))
    for (const p of LIFE[region].places) {
      const who = all.filter(e => e.place === p.id && e.what === 'who')
      const rounds = who.map(e => [e, [...stepsFrom(map, e.x, e.y, e.roam).keys()]])
      const watched = (x, y) => rounds.some(([e, tiles]) => !harmless(e) && tiles.some(i => { const u = i % w, v = (i - u) / w; return Math.hypot(u - x, v - y) <= sight(e) && hasLineOfSight(map, v, u, y, x) }))
      const things = all.filter(e => e.place === p.id).map(e => [e.x, e.y]), good = [], [wide, high] = p.kind === 'seat' ? [17, 17] : [15, 9]   // (a great one may see farther than the screen shows)
      for (let y = p.at[1] - high; y <= p.at[1] + high; y++) for (let x = p.at[0] - wide; x <= p.at[0] + wide; x++) {
        if (!open(map, x, y) || off[y * w + x] < 0 || behindShare(map, x * 32 + 16, y * 32 + 16, 32) > 0.12) continue
        if (things.some(([u, v]) => Math.hypot(u - x, v - y) < 3.5) || watched(x, y)) continue
        good.push([off[y * w + x], Math.hypot(x - p.at[0], y - p.at[1]), x, y])
      }
      good.sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const ground = who.length ? least(stepsFrom(map, who[0].x, who[0].y, p.ground ?? 14).keys()) : null
      console.log(' ', p.id.padEnd(8), `off ${String(off[p.at[1] * w + p.at[0]]).padStart(3)}`, rounds.length ? `rounds ${least(rounds.flatMap(r => r[1]))} ground ${ground}` : '', ' stand', good.slice(0, 3).map(g => `${g[2]},${g[3]}`).join(' '), ' nearest', [...good].sort((a, b) => a[1] - b[1]).slice(0, 4).map(g => `${g[2]},${g[3]}`).join(' ') || `NONE (${good.length})`, p.stand ? `(has ${p.stand})` : '')
    }
  }
}
