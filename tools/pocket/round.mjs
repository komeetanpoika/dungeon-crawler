// The way round each region of the Kalevanlinna map on its outside map, once about and close by its edge, found on
// the stored land: for the walk in the real game (kaleva-walk.mjs --round) and for pictures.
//   node tools/pocket/round.mjs     how long each is, in tiles
import { pathToFileURL } from 'node:url'
import { REGIONS, MAP, BODIES, axesOf, bodyAt } from '../../renderer/pocket/kaleva.js'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { storedLand } from './lay-land.mjs'

const SIDES = 8, ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const OFF = 3   // tiles between him and the region, where there is room
const LAND = 3, WADED = 5   // what a step costs, as long as it takes (systems/wade.js); a post in the water counts as so many tiles further off: FAR
const FAR = 9

// [{ n, legs: [{ side, path }] }]: a leg for each eighth of the way, `path` as [{ a, d }] of the region (mouth.js), `side`
// the eighth it ends in, counted from the city's side, clockwise or not as the region lies.
export function waysRound(world = makeKaleva(storedLand())) {
  const { map, spawn } = world.outside, at = (x, y) => y * MAP.w + x
  return REGIONS.map(n => {
    const T = world.regions[n].topology, mid = BODIES[n].deep / 2
    // what he may walk on: off the body, and no nearer to it than OFF but where there is no other way
    const near = new Uint8Array(MAP.w * MAP.h).fill(99), rim = []
    for (let y = 0; y < MAP.h; y++) for (let x = 0; x < MAP.w; x++) if (bodyAt(n, x, y)) { near[at(x, y)] = 0; rim.push(at(x, y)) }
    for (const i of rim) { const x = i % MAP.w, y = (i - x) / MAP.w; for (const [dx, dy] of ORTHO) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < MAP.w && Y < MAP.h && near[at(X, Y)] === 99 && near[i] < 30) { near[at(X, Y)] = near[i] + 1; rim.push(at(X, Y)) } } }
    const wet = i => map[Math.floor(i / MAP.w)][i % MAP.w].bed === 'shoal', far = i => near[i] + (wet(i) ? FAR : 0)
    const open = (x, y) => map[y]?.[x]?.tile === 1 && near[at(x, y)] > 0
    const from = new Map([[at(spawn.x, spawn.y), -1]]), all = [...from.keys()]
    for (const i of all) { const x = i % MAP.w, y = (i - x) / MAP.w; for (const [dx, dy] of ORTHO) { const j = at(x + dx, y + dy); if (open(x + dx, y + dy) && !from.has(j)) { from.set(j, i); all.push(j) } } }
    // a post at each eighth: of what lies in that direction the tile nearest the region, OFF off it
    const turn = i => { const x = i % MAP.w, { v, d } = axesOf(n, x, (i - x) / MAP.w); return Math.atan2(v, mid - d) / (2 * Math.PI) * SIDES }   // (0 at the city's side)
    const posts = Array.from({ length: SIDES }, (_, k) => {
      const off = i => { const t = Math.abs(turn(i) - k) % SIDES; return Math.min(t, SIDES - t) }
      let best = null
      for (const i of all) if (off(i) < 0.12 && near[i] >= OFF && (best === null || far(i) < far(best))) best = i
      if (best === null) throw new Error(`${n}: nobody stands at ${k}/${SIDES} of the way round`)
      return best
    })
    const leg = (a, b, k) => {
      // (only through the two eighths it joins: the short way, not back round the other side)
      const ok = i => { const t = ((turn(i) - k) % SIDES + SIDES) % SIDES; return t < 1.3 || t > SIDES - 0.3 }
      const cost = new Map([[a, 0]]), prev = new Map([[a, -1]]), rows = [[a]]
      for (let c = 0; c < rows.length; c++) for (const i of rows[c] ?? []) {
        if (cost.get(i) !== c) continue
        if (i === b) { const path = []; for (let j = b; j !== -1; j = prev.get(j)) { const x = j % MAP.w, p = T.toDeep(x, (j - x) / MAP.w); path.push(T.adOf(p.x, p.y)) } return path.reverse() }
        const x = i % MAP.w, y = (i - x) / MAP.w
        for (const [dx, dy] of ORTHO) { const j = at(x + dx, y + dy), to = c + (open(x + dx, y + dy) && wet(j) ? WADED : LAND) + 9 * Math.max(0, OFF - near[j]); if (open(x + dx, y + dy) && ok(j) && to < (cost.get(j) ?? Infinity)) { cost.set(j, to); prev.set(j, i); (rows[to] ??= []).push(j) } }
      }
      throw new Error(`${n}: no way on from ${k}/${SIDES} of the way round`)
    }
    return { n, legs: posts.map((p, k) => ({ side: (k + 1) % SIDES, path: leg(p, posts[(k + 1) % SIDES], k) })) }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const { n, legs } of waysRound()) console.log(`${n}: ${legs.reduce((s, l) => s + l.path.length - 1, 0)} tiles (${legs.map(l => l.path.length - 1).join(' ')})`)
