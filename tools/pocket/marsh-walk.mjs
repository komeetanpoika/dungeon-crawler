// The live walk of the marsh (kaleva-walk.mjs --marsh): by the keys the party of
// three goes from the city's road along the shortest way to the pike's pond, out on
// the jetty by the drowned church on the way and out to the pier's end, and back to
// the city. At the pond he is set down behind every crown, stack, head and roof
// there is, where it hides most of him, and for a picture by each small thing and
// each of the two lakes.
//
// The way is worked out here, on the stored map. It fails
//   - if one pixel changes when the maps are changed, in or out;
//   - if he moves less than 4 px in a second with a key held towards the next point;
//   - at a stop (every STOP tiles, and at the jetty's and the pier's end) if a helper
//     is not within 4 tiles of him in 6 s; at any frame if one of the three stands
//     where nobody can: in the water;
//   - if a thing he stands behind does not open as a whole, or he is drawn over it;
//   - if the bell does not toll once on the way in and once on the way back; if the
//     shadow in the pond is not down while he is at the pier's end, and up again after.
//
// Between the stops the game's clock runs HASTE times as fast: he comes no farther
// for it than in the same time of play, and its frames are as long as a slow phone's.
import { canMoveTo, TILE_SIZE as S } from '../../renderer/systems/movement.js'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { MONUMENTS } from '../../renderer/data/monuments.js'
import { storedLand } from './lay-land.mjs'
import { hidingPlaces, onPage, standing } from './bowl-walk.mjs'

const HASTE = 3, STOP = 60, GRID = 4
const KEYS = { slack: 7, close: 14, there: 14 }   // px: a hasty step is up to 12 long
// where a picture of a lake is taken from (the nearest tile he can stand on)
const LAKES = { 'church-lake': [118, 214], 'long-lake': [222, 306] }
const middle = ([x, y]) => [(x + 0.5) * S, (y + 0.5) * S]

// The shortest way on `map` from tile `from` to tile `to` by the eight ways the
// keys go, never across a corner: every tile of it, as [x, y]; null if there is none.
export function shortest(map, from, to) {
  const w = map[0].length, free = (x, y) => map[y]?.[x]?.tile === 1, key = ([x, y]) => y * w + x
  const cost = new Map([[key(from), 0]]), back = new Map(), line = [[key(from)]]
  for (let c = 0; c < line.length; c++) for (const k of line[c] ?? []) {
    if (cost.get(k) !== c) continue
    if (k === key(to)) { const way = []; for (let j = k; j !== undefined; j = back.get(j)) way.push([j % w, Math.floor(j / w)]); return way.reverse() }
    const x = k % w, y = Math.floor(k / w)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!free(x + dx, y + dy) || !free(x + dx, y) || !free(x, y + dy)) continue
      const j = k + dy * w + dx, next = c + (dx && dy ? 14 : 10)
      if (next < (cost.get(j) ?? Infinity)) { cost.set(j, next); back.set(j, k); (line[next] ??= []).push(j) }
    }
  }
  return null
}

// The page's side of it, added to window.__kw beside the bowl's (bowl-walk.mjs).
export function watchOnPage() {
  const W = window.__kw
  // from now on: how often the bell tolls, and who stands where nobody can
  W.watch = () => {
    const seen = W.watched = { tolls: 0, wet: [], frames: 0 }, { sfx } = window.__dc.state
    let { cues } = sfx
    Object.defineProperty(sfx, 'cues', { configurable: true, enumerable: true, get: () => cues, set: next => { seen.tolls += cues.filter(c => c.name === 'marsh-bell').length; cues = next } })
    const frame = () => {
      seen.frames++
      const { map } = window.__dc.state
      for (const [i, b] of W.party().entries()) if (map[b.y]?.[b.x]?.tile !== 1 && seen.wet.length < 9) seen.wet.push([['he', 'the first helper', 'the second helper'][i], b.x, b.y])
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }
  // Thing `thing` of the place in `box` with him behind it: how many of its squares
  // there are, and how many are opened; of his pixels that it covers (`runs`: where
  // it is painted), how many are drawn as if it was not there. (Where it has his own
  // colour, an outline on an outline, that cannot be told: those are left out.)
  W.squares = ({ thing, box: [x0, y0, w, h] }) => {
    const { renderer: r, state: { map } } = window.__dc
    let squares = 0, open = 0
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (map[y][x].over && map[y][x].thing === thing) { squares++; if ((r._see?.get(y * 65536 + x) ?? 1) < 0.41) open++ }
    return { squares, open }
  }
  W.covered = ({ thing, box, runs }) => {
    const { renderer: r, state: { player: p } } = window.__dc, k = r.viewDpr ?? 1, cam = v => -Math.round(-v * k)   // (as the ground is laid: frame-budget.js groundCam)
    const { squares, open } = W.squares({ thing, box }), [x0, y0] = box
    const all = W.drawn(), bare = W.drawn([], true), none = W.drawn([p], true), away = W.drawn([p]), rgb = [0, 1, 2]
    const differ = (a, b, i) => rgb.some(c => a.data[i + c] !== b.data[i + c])
    const him = [p.px - r.camX - 16, p.py - r.camY - 16, p.px - r.camX + 16, p.py - r.camY + 16].map(cam)
    let under = 0, over = 0
    for (const [ry, a, b] of runs) for (let j = 0; j < 2 * k; j++) {
      const y = cam(y0 * 32 + ry * 2) - cam(r.camY) + j
      if (y < Math.max(0, him[1]) || y >= Math.min(all.height, him[3])) continue
      for (let x = Math.max(0, him[0], cam(x0 * 32 + a * 2) - cam(r.camX)); x < Math.min(all.width, him[2], cam(x0 * 32 + b * 2) - cam(r.camX)); x++) {
        const i = (y * all.width + x) * 4
        if (!differ(bare, none, i) || rgb.every(c => Math.abs((away.data[i + c] - 0.6 * none.data[i + c]) / 0.4 - bare.data[i + c]) < 12)) continue
        under++
        if (!differ(all, bare, i)) over++
      }
    }
    return { squares, open, under, over }
  }
}

// The whole of it; `t` holds the walk's own helpers (kaleva-walk.mjs).
export async function walkMarsh({ page, ev, put, hero, seam, pinClock, settle, sleep, look, shot, check, noErrors, stamp }) {
  const world = makeKaleva(storedLand()), marsh = world.regions.marsh, { map, topology: T, place, finds, monuments } = marsh, { in: IN, out: OUT } = T.lines
  const point = label => { const { x, y } = place.points.find(p => p.label === label); return [x, y] }
  const post = world.outside.posts.marsh, road = 245
  const outside = d => { const c = T.cell(road, d), o = T.toOutside(c.x, c.y); return [o.X, o.Y] }, deep = d => { const { x, y } = T.cell(road, d); return [x, y] }
  const trail = shortest(world.outside.map, [post.x, post.y], outside(IN - 1))
  const toJetty = shortest(map, deep(IN), point('jetty')), toPier = shortest(map, point('jetty'), point('pier end')), home = shortest(map, point('pier end'), deep(OUT + 1))
  if (!trail || !toJetty || !toPier || !home) throw new Error('no way from the road to the pier and back')

  await ev(onPage, { runs: [], corner: { x: 0, y: 0 } }); await ev(watchOnPage)
  let longest = 0
  // Along `way` by the keys, a stop every STOP tiles and at its end; `views`: { name:
  // tile } of what is passed on it, a picture taken where he is nearest to each.
  const walk = async (what, way, views = {}) => {
    const stops = new Map([[way.length - 1, null]])
    for (let i = STOP; i < way.length - 20; i += STOP) stops.set(i, null)
    for (const [name, [x, y]] of Object.entries(views)) { let best = 0; for (const [i, p] of way.entries()) if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(way[best][0] - x, way[best][1] - y)) best = i; stops.set(best, name) }
    let from = 0, gone = 0, worst = 0, ok = true
    for (const [i, view] of [...stops].sort((a, b) => a[0] - b[0])) {
      const r = await ev(async ([route, how, haste]) => { window.__haste = haste; try { return await window.__kw.byKeys(route, how) } finally { window.__haste = 1 } }, [way.slice(from, i + 1).map(middle), KEYS, HASTE])
      if (r.stuck.length) { ok = false; check(false, `${what}: he is not stuck`, JSON.stringify(r.stuck.slice(0, 2))) }
      gone += r.gone; longest = Math.max(longest, r.longest); from = i
      let far = 99
      const until = Date.now() + 6000
      for (;;) { far = await ev(() => window.__kw.farthest()); if (far <= 4 || Date.now() > until) break; await sleep(100) }
      worst = Math.max(worst, far)
      if (far > 4) { ok = false; check(false, `${what}: both helpers within 4 tiles of him in 6 s`, `${far.toFixed(1)} tiles, he at ${way[i]}`) }
      if (view) { await settle(1500); await shot(`marsh-${view}`) }
    }
    const { wet, frames } = await ev(() => window.__kw.watched)
    check(ok && !wet.length, `${what}: by the keys, the three together and nobody in the water`, `${(gone / S).toFixed(0)} tiles, ${stops.size} stops, ${frames} frames looked at, a helper ${worst.toFixed(1)} tiles off at the most${wet.length ? `; in the water: ${JSON.stringify(wet)}` : ''}`)
    await ev(() => { window.__kw.watched.wet.length = window.__kw.watched.frames = 0 })
  }
  const pike = () => ev(() => window.__dc.state.pike?.a ?? null), tolls = () => ev(() => window.__kw.watched.tolls)

  stamp('trail'); await put(post.x, post.y); await sleep(400); await settle(3000)
  await ev(() => window.__kw.watch()); await pinClock(true)
  await shot('marsh-entrance-outside')
  await walk('from the post to the line', trail)
  check((await hero()).where === 'outside', 'no switch before the line')
  await seam('marsh-in', 'marsh', road, IN, 'marsh'); await pinClock(true)

  stamp('in')
  const views = Object.fromEntries(monuments.map(({ id, x, y }) => [id, [x + MONUMENTS[id].w / 2, y + MONUMENTS[id].h / 2]]))
  const { birch, peat, sunken, faces, landing } = views
  await walk('to the jetty', toJetty, { entrance: deep(40), birch, peat, sunken })
  const first = await tolls()
  await walk('from the jetty to the pier\'s end', toPier, { faces, landing })
  check(await tolls() === 1 && first === 1, 'the bell tolled once on the way in', `${await tolls()} times`)
  check(await pike() === 0, 'the shadow is down while he is at the pier\'s end', `${await pike()}`)
  noErrors('on the way in')

  // behind each thing
  stamp('behind')
  const reached = new Set(), queue = [point('pier bank')]
  for (const [x, y] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const at = [x + dx, y + dy]; if (map[at[1]]?.[at[0]]?.tile === 1 && !reached.has(at.join())) { reached.add(at.join()); queue.push(at) } }
  const behind = []
  for (const { id, x, y } of monuments) {
    const { w, h } = MONUMENTS[id], stones = standing(id), places = []
    for (let py = y * S; py < (y + h) * S; py += GRID) for (let px = x * S; px < (x + w) * S; px += GRID) if (reached.has([px, py].map(v => Math.floor(v / S)).join()) && canMoveTo(map, px, py)) places.push([px, py])
    // (under two fifths of him behind it nothing opens: see-behind.js)
    for (const { thing, hides, at } of hidingPlaces(places, stones, { x, y })) if (hides > 0.5 * 256) behind.push({ id, thing, hides, at, box: [x, y, w, h], runs: stones.runs(thing) })
  }
  for (const { id, thing, hides, at, box, runs } of behind) {
    await ev(([x, y]) => { const p = window.__dc.state.player; window.__kw.put(Math.floor(x / 32), Math.floor(y / 32)); p.px = x; p.py = y }, at)
    // (it opens a little a frame, and about a second after a picture was taken the browser often holds the page's frames, for up to 0.9 s: asked again until it has opened, for three seconds at most)
    const since = Date.now()
    await sleep(500)
    for (;;) { const c = await ev(q => window.__kw.squares(q), { thing, box }); if (c.open === c.squares || Date.now() > since + 3000) break; await sleep(50) }
    const waited = Date.now() - since, c = await ev(q => window.__kw.covered(q), { thing, box, runs })
    await shot(`marsh-behind-${id}-${thing}`)
    check(c.open === c.squares && c.over < 0.05 * c.under, `behind ${id} ${thing}: all of it opens, and he is under it`, `${c.open} of ${c.squares} squares; it hides ${(hides / 2.56).toFixed(0)} % of him, ${c.over} of ${c.under} of his pixels over it; asked for ${waited} ms`)
  }
  for (const [id, n] of [['birch', 1], ['peat', 3], ['faces', 3], ['landing', 1]]) check(behind.filter(b => b.id === id).length >= n, `he can stand behind ${id}'s things`, behind.filter(b => b.id === id).map(b => b.thing).join(' '))
  noErrors('behind the places\' things')

  // the small things and the lakes, for their pictures
  stamp('pictures')
  const near = ([x, y]) => queue.reduce((best, p) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best)
  for (const [name, at] of [...finds.map(f => [f.id, [f.x + 3, f.y + 2]]), ...Object.entries(LAKES)]) { await put(...near(at)); await settle(1500); await look(`marsh-${name}`) }
  noErrors('by the small things')

  stamp('back'); await put(...point('pier end')); await settle(2500)
  await ev(() => { window.__kw.watched.tolls = 0; window.__dc.state.tolled = false })
  await walk('back to the line', home)
  check(await tolls() === 1, 'the bell tolled once on the way back', `${await tolls()} times`)
  check(await pike() === 1, 'the shadow has come up again', `${await pike()}`)
  await seam('marsh-out', 'marsh', road, OUT, 'outside'); await pinClock(true)
  check(await pike() === null, 'and there is none on the outside')
  await walk('from the line to the post', shortest(world.outside.map, outside(OUT), [post.x, post.y]))
  noErrors('on the way back')
  console.log(`     the way: ${toJetty.length + toPier.length} tiles in, ${home.length} back; the longest frame ${longest} ms (the browser's own: it often holds one about a second after a picture)`)
}
