// The live walk of the strand (kaleva-walk.mjs --strand): by the keys the party of three goes from
// the city's road to each of the five landmarks in their order, out to the end of the pier, and
// home straight through the shallows of the bay. Then he is set down behind the rocks and what
// stands at the landmarks, where it hides most of him, and goes up to a flock of gulls and to a seal.
// --night by night, --slow <n> with the processor slowed n times.
//
// The way is worked out here, on the stored map. It fails
//   - if one pixel changes when the maps are changed, in or out;
//   - if he moves less than 4 px in a second with a key held towards the next point;
//   - at a stop (every STOP tiles, and at the end of each leg) if a helper is not within 4
//     tiles of him in 6 s; at any frame if one of the three stands where nobody can;
//   - if he is not slower in the shallows by what wade.js says, or none of the three is seen to
//     wade, or no wave comes ashore in five seconds where some should;
//   - if a thing he stands behind does not open as a whole; if a tile has no picture;
//   - if the gulls do not fly up before him and settle, or the seal does not slip into the water.
//
// Between the stops the game's clock runs HASTE times as fast (marsh-walk.mjs).
import { canMoveTo, TILE_SIZE as S } from '../../renderer/systems/movement.js'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { WADE } from '../../renderer/systems/wade.js'
import { STRAND } from '../../renderer/pocket/plan-strand.js'
import { storedLand } from './lay-land.mjs'
import { onPage } from './bowl-walk.mjs'
import { shortest, watchOnPage } from './marsh-walk.mjs'

const HASTE = 3, STOP = 60, GRID = 8
const KEYS = { slack: 7, close: 14, there: 14 }
// a spot by each landmark, in their order
const BY = { boats: [254, 176], whale: [350, 214], wreck: [302, 325], tower: [122, 237], pier: [207, 352] }
const NIGHT = 0, DAY = 180       // the day's clock, s
const middle = ([x, y]) => [(x + 0.5) * S, (y + 0.5) * S]

export async function walkStrand({ page, ev, put, hero, seam, pinClock, settle, sleep, look, shot, check, noErrors, stamp, night, slow }) {
  const world = makeKaleva(storedLand()), strand = world.regions.strand, { map, topology: T, place: { waves } } = strand, { in: IN, out: OUT } = T.lines
  const post = world.outside.posts.strand, mid = (T.mouth.a0 + T.mouth.a1) >> 1
  const outside = (a, d) => { const c = T.cell(a, d), o = T.toOutside(c.x, c.y); return [o.X, o.Y] }, deep = (a, d) => { const { x, y } = T.cell(a, d); return [x, y] }
  // the road: the column nearest the middle of the mouth that is walked on both maps, by both lines
  const road = Array.from({ length: 120 }, (_, i) => mid + (i & 1 ? -(i + 1 >> 1) : i >> 1)).find(a => [IN - 1, IN, IN + 1, OUT, OUT + 1].every(d => { const [x, y] = deep(a, d), [X, Y] = outside(a, d); return map[y]?.[x]?.tile === 1 && world.outside.map[Y]?.[X]?.tile === 1 }))
  const trail = shortest(world.outside.map, [post.x, post.y], outside(road, IN - 1))
  if (road === undefined || !trail) throw new Error('no way from the city\'s road to the strand')

  await ev(onPage, { runs: [], corner: { x: 0, y: 0 } }); await ev(watchOnPage)
  await ev(([clock]) => { window.__dc.save.clock = clock }, [night ? NIGHT : DAY]); await pinClock(true)
  if (slow > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }) }

  let longest = 0
  // Along `way` by the keys, a stop every STOP tiles and at its end.
  const walk = async (what, way) => {
    let from = 0, gone = 0, worst = 0, stops = 0, ok = true
    while (from < way.length - 1) {
      const to = from + STOP > way.length - 20 ? way.length - 1 : from + STOP
      const r = await ev(async ([route, how, haste]) => { window.__haste = haste; try { return await window.__kw.byKeys(route, how) } finally { window.__haste = 1 } }, [way.slice(from, to + 1).map(middle), KEYS, HASTE])
      if (r.stuck.length) { ok = false; check(false, `${what}: he is not stuck`, JSON.stringify(r.stuck.slice(0, 2))) }
      gone += r.gone; longest = Math.max(longest, r.longest); from = to; stops++
      let far = 99
      for (const until = Date.now() + 6000; ;) { far = await ev(() => window.__kw.farthest()); if (far <= 4 || Date.now() > until) break; await sleep(100) }
      worst = Math.max(worst, far)
      if (far > 4) { ok = false; check(false, `${what}: both helpers within 4 tiles of him in 6 s`, `${far.toFixed(1)} tiles, he at ${way[to]}`) }
    }
    const { wet, frames } = await ev(() => window.__kw.watched)
    check(ok && !wet.length, `${what}: by the keys, the three together and nobody where nobody can stand`, `${(gone / S).toFixed(0)} tiles, ${stops} stops, ${frames} frames looked at, a helper ${worst.toFixed(1)} tiles off at the most${wet.length ? `; ${JSON.stringify(wet)}` : ''}`)
    await ev(() => { window.__kw.watched.wet.length = window.__kw.watched.frames = 0 })
  }
  const missing = () => ev(() => { const have = window.__dc.sprites, miss = new Set(); for (const row of window.__dc.pocket.regions.strand.map) for (const c of row) for (const n of [c.skin, c.overlay, c.deco, c.lies]) if (n && !have[n]) miss.add(n); return [...miss] })

  stamp('trail'); await put(post.x, post.y); await sleep(400); await settle(3000)
  await ev(() => window.__kw.watch())
  await shot('strand-entrance-outside')
  await walk('from the post to the line', trail)
  check((await hero()).where === 'outside', 'no switch before the line')
  await seam('strand-in', 'strand', road, IN, 'strand'); await pinClock(true)
  const miss = await missing()
  check(!miss.length, 'every tile has its picture', miss.slice(0, 8).join(' '))
  for (const [name, at] of Object.entries(BY)) {
    stamp(name)
    const { x, y } = await hero(), way = shortest(map, [x, y], at)
    if (!way) throw new Error(`no way from ${x},${y} to the ${name}`)
    await walk(`to the ${name}`, way)
    await settle(2500); await shot(`strand-${name}${night ? '-night' : ''}`)
  }
  noErrors('on the way out')

  // behind what stands there: of the squares painted over people, the ones of a number that hide most of him
  stamp('behind')
  const from = await hero(), reached = new Set([[from.x, from.y].join()]), queue = [[from.x, from.y]]
  for (const [x, y] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const at = [x + dx, y + dy]; if (map[at[1]]?.[at[0]]?.tile === 1 && !reached.has(at.join())) { reached.add(at.join()); queue.push(at) } }
  const best = new Map(), near = (x, y) => Object.keys(BY).find(n => Math.hypot(x - BY[n][0], y - BY[n][1]) < 40) ?? 'elsewhere'
  for (const [x, y] of queue) for (let j = 0; j < S; j += GRID) for (let i = 0; i < S; i += GRID) {
    if (![-1, 0, 1].some(a => [-1, 0, 1].some(b => map[y + b]?.[x + a]?.over))) break
    const px = x * S + i, py = y * S + j, n = new Map()
    for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
      const sx = px - 16 + u * 8, sy = py - 16 + v * 8, c = map[Math.floor(sy / S)]?.[Math.floor(sx / S)]
      if (c?.over && c.thing && (c.hides === undefined || c.hides >> (Math.floor(sy % S / 8) * 4 + Math.floor(sx % S / 8)) & 1)) n.set(c.thing, (n.get(c.thing) ?? 0) + 1)
    }
    for (const [thing, v] of n) {
      const by = near(x, y), key = thing > 100 ? thing : `${by} ${thing}`
      if (v > (best.get(key)?.v ?? 8) && canMoveTo(map, px, py)) best.set(key, { thing, v, at: [px, py], kind: thing > 100 ? 'rock' : by })
    }
  }
  const kinds = new Map()
  for (const b of [...best.values()].sort((a, b) => b.v - a.v)) { const l = kinds.get(b.kind) ?? kinds.set(b.kind, []).get(b.kind); if (l.length < 4) l.push(b) }
  for (const { thing, v, at, kind } of [...kinds.values()].flat()) {
    await ev(([x, y]) => { const p = window.__dc.state.player; window.__kw.put(Math.floor(x / 32), Math.floor(y / 32)); p.px = x; p.py = y }, at)
    // (it opens a little a frame: asked again until it has, for three seconds at most)
    const look = () => ev(([thing, x, y]) => {
      // (its squares: those of its number that hang together with the one over him)
      const { renderer: r, state: { map } } = window.__dc, seen = new Set(), line = []
      const add = (x, y) => { const k = y * 65536 + x; if (map[y]?.[x]?.over && map[y][x].thing === thing && !seen.has(k)) { seen.add(k); line.push([x, y]) } }
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) add(x + a, y + b)
      for (const [x, y] of line) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) add(x + a, y + b)
      return { squares: seen.size, open: [...seen].filter(k => (r._see?.get(k) ?? 1) < 0.41).length }
    }, [thing, ...at.map(v => Math.floor(v / S))])
    await sleep(500)
    let c = await look()
    for (const end = Date.now() + 3000; c.open < c.squares && Date.now() < end; c = await look()) await sleep(100)
    await shot(`strand-behind-${kind}-${thing}`)
    check(c.squares > 0 && c.open === c.squares, `behind ${kind} ${thing}: all of it opens`, `${c.open} of ${c.squares} squares; it hides ${(v / 0.16).toFixed(0)} % of him`)
  }
  for (const kind of ['rock', 'boats', 'whale']) check(kinds.has(kind), `he can stand behind the ${kind}`, [...kinds].map(([k, l]) => `${k} ${l.length}`).join(', '))
  noErrors('behind what stands there')

  // what moves: he goes up to a flock and to a seal by the keys, over open ground
  stamp('shore')
  const shore = () => ev(() => { const { gulls, seals, whirl, fires, lights } = window.__dc.state.shore; return { flocks: gulls.fx.flocks.map(({ X, Y, state }) => ({ X, Y, state })), seals: seals.map(({ x, y, out }) => ({ x, y, out })), a: whirl.a, fires: fires.length, lights: lights.length } })
  const clear = (x, y, near, far) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => Array.from({ length: far - near + 1 }, (_, i) => [x + (far - i) * u, y + (far - i) * v])).find(line => line.every(([a, b]) => map[b]?.[a]?.tile === 1 && [-1, 0, 1].every(d => map[b + d]?.[a]?.tile === 1 && map[b]?.[a + d]?.tile === 1)))
  const byKeys = line => ev(async ([route, how]) => window.__kw.byKeys(route, how), [line.map(middle), KEYS]), was = await shore()
  const gulls = was.flocks.findIndex(f => f.state === 'settled' && clear(f.X, f.Y, 1, 6)), up = was.flocks[gulls]
  await put(...clear(up.X, up.Y, 1, 6)[0]); await settle(1500); await shot('strand-gulls')
  await byKeys(clear(up.X, up.Y, 1, 6)); await sleep(300)
  const flies = (await shore()).flocks[gulls].state; await shot('strand-gulls-up'); await sleep(5000)
  const down = (await shore()).flocks[gulls], at = await hero()
  check(flies !== 'settled' && down.state === 'settled' && Math.hypot(down.X - at.x, down.Y - at.y) >= 5, 'the gulls fly up before him and settle again', `from ${up.X},${up.Y} to ${down.X},${down.Y}, he at ${at.x},${at.y}`)
  const n = was.seals.findIndex(b => b.out === 0 && clear(b.x + 1, b.y + 2, 4, 9)), seal = was.seals[n], to = clear(seal.x + 1, seal.y + 2, 4, 9)
  await put(...to[0]); await settle(1500); await shot('strand-seal'); const lies = (await shore()).seals[n].out
  await byKeys(to); await sleep(300); await shot('strand-seal-slips'); await sleep(2500)
  check(lies === 0 && (await shore()).seals[n].out === 1, 'a seal lies there until he comes near, and slips into the water', `${seal.x},${seal.y}`)
  const names = await ev(async () => { const { FIRE, thingSquare } = await import(new URL('./data/strand-things.js', location.href)), have = window.__dc.sprites, c = FIRE.at; return ['tf_gull_a', 'tf_gull_b', 'fx_city_gull_fly_0', 'fx_city_gull_fly_1', ...Array.from({ length: FIRE.n }, (_, i) => thingSquare(c[0] + i * FIRE.w, c[1]))].filter(k => !have[k]) }).catch(() => null)
  const now = await shore()
  check(now.a > was.a && now.fires === 1 && now.lights === STRAND.lights.length && !names?.length, 'the whirl turns, the fire burns, every light of the plan is lit, and all of it has its pictures', `${now.lights} lights, without a picture: ${JSON.stringify(names)}`)
  noErrors('by the gulls and the seals')

  // the shallows: along a straight line of them, and as long a one of dry ground
  stamp('wading')
  const LONG = 9, along = ok => { for (const [x, y] of queue) if (Array.from({ length: LONG }, (_, i) => [-1, 0, 1].every(d => map[y + d]?.[x + i]?.tile === 1 && ok(map[y + d][x + i].bed))).every(Boolean)) return Array.from({ length: LONG }, (_, i) => [x + i, y]); return null }
  const pace = async way => { await put(...way[0]); await settle(1500); return ev(async ([route, how]) => {
    const { player } = window.__dc.state, px = player.px, from = performance.now()
    let drops = 0
    const eye = setInterval(() => { drops = Math.max(drops, window.__dc.state.water?.drops.length ?? 0) }, 30)
    await window.__kw.byKeys(route, how); clearInterval(eye)
    return { speed: Math.round((player.px - px) / (performance.now() - from) * 1000), drops }
  }, [way.map(middle), KEYS]) }
  const sand = await pace(along(bed => bed !== 'shoal' && bed !== 'sea')), water = await pace(along(bed => bed === 'shoal'))
  await shot(`strand-wading${night ? '-night' : ''}`)
  check(Math.abs(water.speed / sand.speed - WADE) < 0.08, `he goes ${WADE} times as fast in the shallows`, `${water.speed} px a second against ${sand.speed}`)
  check(water.drops > 0 && sand.drops === 0, 'the water splashes round their feet, dry ground does not', `${water.drops} drops at once at the most`)
  // the waves: how many pieces of them are drawn in five seconds by the one nearest to the wreck
  const apart = ([x, y], [u, v]) => Math.hypot(x - u, y - v), nearest = (list, at) => list.reduce((a, b) => (apart(b, at) < apart(a, at) ? b : a))
  const beside = nearest(queue, nearest(Array.from({ length: waves.length / 3 }, (_, i) => [waves[3 * i + 1] >> 1, waves[3 * i + 2] >> 1]), BY.wreck))
  await put(...beside); await settle(1500)
  const drawn = await ev(async () => {
    const P = CanvasRenderingContext2D.prototype, { drawImage } = P, { sheet, spray } = window.__dc.renderer.waves ?? {}
    let n = 0
    P.drawImage = function (img, ...rest) { if (img && (img === sheet || img === spray)) n++; return drawImage.call(this, img, ...rest) }
    await new Promise(done => setTimeout(done, 5000)); P.drawImage = drawImage
    return n
  })
  await shot(`strand-waves${night ? '-night' : ''}`)
  check(drawn > 100, 'waves come ashore', `${drawn} pieces of them drawn in five seconds, he at ${beside}`)
  noErrors('in the shallows')

  stamp('home'); await put(...BY.pier); await settle(2500)
  const home = shortest(map, BY.pier, deep(road, OUT + 1))
  await walk('home from the end of the pier, through the shallows', home)
  await seam('strand-out', 'strand', road, OUT, 'outside'); await pinClock(true)
  await walk('from the line to the post', shortest(world.outside.map, outside(road, OUT), [post.x, post.y]))
  noErrors('on the way home')
  console.log(`     the way home: ${home.length} tiles; the longest frame of the walk ${longest} ms`)
}
