// The live walk of the copper bowl (kaleva-walk.mjs --bowl): by the keys the
// party of three goes down the steps, along the whole ring inside, out again and
// along the whole of it outside; he is set down where each stone, the eagle and
// each fire's stand hide most of him; then they go down once more and to the
// three fires, and what a frame costs there is held against a night in the Wilds
// in the same window.
//
// The way is worked out here, on the stored map, by the game's own rule of where
// a body may stand: as near the ring as he gets, all round. On the way it fails
//   - if he moves less than 4 px in a second with a key held towards the next
//     point: stuck on the curve;
//   - at a stop (every STOPth of the bearings), if a helper is not within 4
//     tiles of him in 6 s; if one pixel of the ring's standing picture is not
//     the same as in the same frame without the party: somebody drawn over its
//     near side; or if less than a third of somebody is seen, past what stands
//     before them or through it: somebody gone behind it.
// (test/kaleva-monument-files.test.js has the same of every place there is, by
// the files alone; this is the running game's word for it.)
//
// The keys are pressed as the touch stick presses them (game.js): a real key let
// go and pressed again would start a sprint.
import { canMoveTo, TILE_SIZE as S } from '../../renderer/systems/movement.js'
import { SQUARE } from '../../renderer/render/sheet.js'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { storedLand } from './lay-land.mjs'
import { loadMonuments } from './monuments.mjs'
import { readPng } from '../png-read.mjs'

const GRID = 4                     // px between the places a way is made of
const FLAT = 0.84                  // the bowl is seen aslant: a circle's height to its width
const BEARINGS = 64, STOP = 4      // round the ring, from the south by the west; how many to a stop
const NORTH_WEST = { dx: -20, dy: -22 }, SIZE = { w: 40, h: 44 }   // the lock's picture round the door's tile, tiles
const STEPS = 8, FOOT = 11         // tiles south of the door: a row of the steps; the foot of them, outside

// The two ways round the ring of the bowl whose door is at tile `door`, and the
// one by the steps, on `map`: lists of [px, py], window px.
export function ringWays(map, door) {
  const x0 = (door.x + NORTH_WEST.dx) * S, y0 = (door.y + NORTH_WEST.dy) * S, w = SIZE.w * S / GRID, h = SIZE.h * S / GRID
  const at = k => [x0 + k % w * GRID, y0 + Math.floor(k / w) * GRID]
  const key = (px, py) => { const c = Math.round((px - x0) / GRID), r = Math.round((py - y0) / GRID); return c < 0 || r < 0 || c >= w || r >= h ? -1 : r * w + c }
  const free = Uint8Array.from({ length: w * h }, (_, k) => canMoveTo(map, ...at(k)) ? 1 : 0)
  const middle = (dx, dy) => key((door.x + dx + 0.5) * S, (door.y + dy + 0.5) * S)
  // from `from` to every place, or to `to`, through those of `ok`: where each was come to from
  const flood = (from, ok, to = -1) => {
    const back = new Int32Array(w * h).fill(-1), queue = [from]
    back[from] = from
    for (const k of queue) {
      if (k === to) break
      const c = k % w
      for (const [dc, dr] of [[0, 1], [-1, 0], [0, -1], [1, 0], [-1, 1], [-1, -1], [1, -1], [1, 1]]) {
        const j = k + dr * w + dc
        if (c + dc < 0 || c + dc >= w || j < 0 || j >= w * h || back[j] >= 0 || !ok(j)) continue
        back[j] = k; queue.push(j)
      }
    }
    return back
  }
  const way = (from, to, ok) => { const back = flood(from, ok, to), out = []; if (back[to] < 0) return null; for (let k = to; k !== from; k = back[k]) out.push(k); return out.reverse() }
  // (the bowl shut at its steps, each side is a land of its own)
  const shut = k => { const [px, py] = at(k), y = Math.floor(py / S) - door.y; return y === STEPS && Math.abs(px / S - door.x - 0.5) < 3 }
  const inner = flood(middle(0, 0), k => free[k] && !shut(k)), outer = flood(middle(0, FOOT), k => free[k] && !shut(k))
  const [mx, my] = at(middle(0, 0)), round = { inside: [], outside: [] }
  for (let b = 0; b < BEARINGS; b++) {
    const turn = b / BEARINGS * 2 * Math.PI, place = r => key(mx - Math.sin(turn) * r, my + Math.cos(turn) * r * FLAT)
    let far = 0
    for (let r = 0; r < 20 * S; r += GRID) { const k = place(r); if (k >= 0 && inner[k] >= 0) far = r }
    round.inside.push(place(far))
    for (let r = far; r < 24 * S; r += GRID) { const k = place(r); if (k >= 0 && outer[k] >= 0) { round.outside.push(k); break } }
  }
  const join = (places, land) => {
    const legs = []
    for (let i = 1; i < places.length; i++) { const leg = way(places[i - 1], places[i], k => land[k] >= 0); if (!leg) throw new Error(`no way along the ring to ${at(places[i]).map(v => (v / S).toFixed(1))}`); legs.push(leg.map(at)) }
    return legs
  }
  const steps = way(middle(0, FOOT), middle(0, 4), k => free[k]).map(at)
  return {
    places: Array.from(free.keys()).filter(k => inner[k] >= 0 || outer[k] >= 0).map(at),
    down: steps, up: [...steps].reverse(),
    inside: join([middle(0, 4), ...round.inside.slice(1), middle(0, 4)], inner),
    outside: join([middle(0, FOOT), ...round.outside.slice(1), middle(0, FOOT)], outer),
    // from the door to beside each fire, by the side the door is on, and back
    to: ({ x, y }) => way(middle(0, 0), middle(x - door.x - Math.sign(x - door.x), y - door.y + (x === door.x ? 1 : 0)), k => inner[k] >= 0)?.map(at),
  }
}

// What of a place kept as pictures (pocket/monuments.js) stands over people, by
// pixel of its picture: the number of the thing it is part of (0: the lock's
// ring, say), or -1. `runs` says where the pixels of one of them lie: [y, from, to).
export function standing(id) {
  const place = loadMonuments([id])[id], { width, height, pixels } = readPng(new URL(`../../renderer/assets/kaleva/${id}-stands.png`, import.meta.url).pathname)
  const thing = new Int16Array(width * height).fill(-1)
  for (const c of place.cells) if (c.thing !== undefined) for (let y = c.dy * SQUARE; y < (c.dy + 1) * SQUARE; y++) for (let x = c.dx * SQUARE; x < (c.dx + 1) * SQUARE; x++) if (pixels[(y * width + x) * 4 + 3] > 127) thing[y * width + x] = c.thing
  const runs = of => {
    const out = []
    for (let y = 0; y < height; y++) for (let x = 0, from = -1; x <= width; x++) {
      const on = x < width && thing[y * width + x] === of
      if (on && from < 0) from = x
      if (!on && from >= 0) { out.push([y, from, x]); from = -1 }
    }
    return out
  }
  return { runs, at: (x, y) => x >= 0 && y >= 0 && x < width && y < height ? thing[y * width + x] : -1 }
}

// Where each of those things but 0 hides most of him, of all the `places` he gets
// to; `corner`: the tile of the picture's north-west.
export function hidingPlaces(places, { at }, corner) {
  const best = new Map(), x0 = corner.x * SQUARE, y0 = corner.y * SQUARE, p = S / SQUARE
  for (const [px, py] of places) {
    const n = new Map(), X = px / p - x0 - 8, Y = py / p - y0 - 8
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const t = at(X + x, Y + y); if (t > 0) n.set(t, (n.get(t) ?? 0) + 1) }
    for (const [t, v] of n) if (v > (best.get(t)?.hides ?? 40)) best.set(t, { thing: t, hides: v, at: [px, py] })
  }
  return [...best.values()].sort((a, b) => a.thing - b.thing)
}

// The page's side of it, added to window.__kw (kaleva-walk.mjs); `runs`: of what
// nobody may be drawn over, wherever he stands (none: []).
export function onPage({ runs, corner }) {
  const W = window.__kw, party = () => [window.__dc.state.player, ...W.followers()]
  // along `route` ([[px, py], …]) by the keys; how it went. A key is held while he is
  // over `slack` px off, a point is passed `close` px before it, the last one within `there`.
  // When the sea draws back before him (the strand) that is the end of it: `ebb`.
  W.byKeys = (route, { slack = 2.5, close = 10, there: end = 6 } = {}) => new Promise(done => {
    const p = window.__dc.state.player, held = new Set(), stuck = []
    const press = (key, on) => { if (held.has(key) === on) return; if (on) held.add(key); else held.delete(key); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key })) }
    let i = 0, mark = null, last = null, longest = 0, gone = 0, was = [p.px, p.py]
    const step = now => {
      longest = Math.max(longest, now - (last ?? now)); last = now
      gone += Math.hypot(p.px - was[0], p.py - was[1]); was = [p.px, p.py]
      while (i < route.length - 1 && Math.hypot(route[i][0] - p.px, route[i][1] - p.py) < close) i++
      if (window.__dc.state.ebb) { for (const key of [...held]) press(key, false); done({ stuck, longest: Math.round(longest), gone: Math.round(gone), ebb: true }); return }
      const [x, y] = route[i], dx = x - p.px, dy = y - p.py, there = i === route.length - 1 && Math.hypot(dx, dy) < end
      for (const [key, on] of [['d', dx > slack], ['a', dx < -slack], ['s', dy > slack], ['w', dy < -slack]]) press(key, on && !there && stuck.length < 5)
      mark ??= { now, px: p.px, py: p.py }
      if (now - mark.now >= 1000 / (window.__haste ?? 1)) {
        if (Math.hypot(p.px - mark.px, p.py - mark.py) < 4) {
          stuck.push({ at: [p.px / 32, p.py / 32].map(v => +v.toFixed(2)), to: [x / 32, y / 32].map(v => +v.toFixed(2)), keys: [...held].join('') })
          i = Math.min(route.length - 1, i + 8); W.put(Math.floor(route[i][0] / 32), Math.floor(route[i][1] / 32)); p.px = route[i][0]; p.py = route[i][1]
        }
        mark = { now, px: p.px, py: p.py }
      }
      if (there || stuck.length >= 5) { done({ stuck, longest: Math.round(longest), gone: Math.round(gone) }); return }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  W.farthest = () => { const [p, ...rest] = party(); return Math.max(0, ...rest.map(b => Math.hypot(b.px - p.px, b.py - p.py) / 32)) }

  // The world drawn once more as it is now, by day (the light is another test's
  // matter), with those of `away` taken off it; `bare`: with nothing over people.
  const copy = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const drawn = (away = [], bare = false) => {
    const { renderer: r, state: s } = window.__dc, look = s.weather.look, { dark } = look, { seeBehind, lockArt } = r, over = r.tileLayer.drawOver, see = r._see?.size ? new Map(r._see) : null
    const kept = away.map(b => [b, b.px, b.py, b.x, b.y])
    for (const b of away) { b.px = b.py = -4000; b.x = b.y = 0 }
    look.dark = 0; r.seeBehind = () => see
    if (bare) { r.tileLayer.drawOver = () => {}; r.lockArt = null }
    try { r.render(s, null) } finally {
      look.dark = dark; r.tileLayer.drawOver = over; r.lockArt = lockArt; r.seeBehind = seeBehind
      for (const [b, px, py, x, y] of kept) Object.assign(b, { px, py, x, y })
    }
    const c = r.ctx.canvas
    if (copy.canvas.width !== c.width || copy.canvas.height !== c.height) { copy.canvas.width = c.width; copy.canvas.height = c.height }
    copy.drawImage(c, 0, 0)
    return copy.getImageData(0, 0, c.width, c.height)
  }
  const differ = (a, b, x0, y0, x1, y1) => {
    let n = 0
    for (let y = Math.max(0, y0); y < Math.min(a.height, y1); y++) for (let x = Math.max(0, x0), i = (y * a.width + x) * 4; x < Math.min(a.width, x1); x++, i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) n++
    return n
  }
  Object.assign(W, { party, drawn, differ })
  W.behind = () => {
    const { renderer: r, state: s } = window.__dc, k = r.viewDpr ?? 1, cam = v => Math.round(v * k), all = drawn(), none = drawn(party())
    let over = 0
    for (const [y, a, b] of runs) for (let j = 0; j < 2 * k; j++) {
      const X = (corner.x * 32 + a * 2) * k - cam(r.camX), Y = (corner.y * 32 + y * 2) * k - cam(r.camY) + j
      over += differ(all, none, X, Y, X + (b - a) * 2 * k, Y + 1)
    }
    // (each by himself: the helpers stand in each other's place where there is no room for two)
    const bare = drawn(party(), true)
    const seen = party().map((b, i) => {
      const others = party().filter(o => o !== b)
      const box = [b.px - r.camX - 22, b.py - r.camY - 26, b.px - r.camX + 22, b.py - r.camY + 22].map(v => Math.round(v * k))
      let open = false
      for (let y = Math.floor((b.py - 16) / 32); y * 32 < b.py + 16; y++) for (let x = Math.floor((b.px - 16) / 32); x * 32 < b.px + 16; x++) if ((r._see?.get(y * 65536 + x) ?? 1) < 0.99) open = true
      const whole = differ(bare, drawn(others, true), ...box)
      return { who: ['he', 'the first helper', 'the second helper'][i], at: [b.px / 32, b.py / 32].map(v => +v.toFixed(2)), open, share: whole ? differ(none, drawn(others), ...box) / whole : null }
    })
    return { over, seen, at: [s.player.px / 32, s.player.py / 32].map(v => +v.toFixed(1)) }
  }

  // ms a frame: the game's own, `s` seconds of them as they come, twice over and
  // the better taken (the machine has hiccups of its own); and one drawn
  // for this, `n` times over, until it is on the canvas (a pixel of it read back
  // by way of another canvas: read itself, it would be taken off a graphics card)
  const spread = ts => { const v = [...ts].sort((a, b) => a - b); return { mid: +v[v.length >> 1].toFixed(2), most: +v[Math.floor(v.length * 0.95)].toFixed(2) } }
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  probe.canvas.width = probe.canvas.height = 1
  W.frames = async (s = 3, n = 160) => {
    const own = [], { renderer: r, state } = window.__dc, ts = []
    for (let k = 0; k < 2; k++) {
      const from = performance.now()
      await new Promise(r => setTimeout(r, s * 1000))
      own.push(spread(window.__loop.filter(f => f.s >= from).map(f => f.dt)))
    }
    for (let i = 0; i < n + 12; i++) { const t = performance.now(); r.render(state, null); probe.drawImage(r.ctx.canvas, 0, 0, 1, 1, 0, 0, 1, 1); probe.getImageData(0, 0, 1, 1); if (i >= 12) ts.push(performance.now() - t) }
    return { own: own.sort((a, b) => a.most - b.most)[0], drawn: spread(ts) }
  }
}

const pct = v => `${(v * 100).toFixed(0)} %`

// The whole of it; `t` holds the walk's own helpers (kaleva-walk.mjs).
export async function walkBowl({ page, ev, put, stroll, hero, settle, sleep, shot, check, noErrors, stamp }) {
  const mountain = makeKaleva(storedLand()).regions.mountain, door = { x: mountain.place.x, y: mountain.place.y }
  const corner = { x: door.x + NORTH_WEST.dx, y: door.y + NORTH_WEST.dy }
  const ways = ringWays(mountain.map, door), stones = standing('lock'), fires = mountain.place.points.filter(p => p.label.startsWith('brazier '))
  await ev(onPage, { runs: stones.runs(0), corner })
  const post = await ev(() => { const k = window.__dc.pocket, T = k.regions.mountain.topology; return { ...k.outside.posts.mountain, mid: (T.mouth.a0 + T.mouth.a1) >> 1, in: T.lines.in } })
  await put(post.x, post.y); await sleep(300); await stroll('mountain', post.mid, post.in + 4)
  check((await hero()).where === 'mountain', 'in the mountain')
  await put(door.x, door.y + FOOT); await sleep(500); await settle(4000)

  // what is seen of them all, standing where they do; how often somebody was partly behind something, and the least seen of anyone
  let hidden = 0, least = { share: 1 }
  const judge = async (what, tag) => {
    const b = await ev(() => window.__kw.behind())
    await shot(`bowl-${tag}`)
    if (b.over) check(false, `${what}: nobody drawn over the ring`, `${b.over} pixels of it; he at ${b.at}`)
    for (const v of b.seen) {
      // (a helper left behind when he was set down is out of the picture)
      if (v.share === null) { if (Math.hypot(v.at[0] - b.at[0], v.at[1] - b.at[1]) <= 4) check(false, `${what}: ${v.who} is there at all`, `at ${v.at}`); continue }
      if (v.share < 0.97 || v.open) hidden++
      if (v.share < least.share) least = { ...v, tag }
      if (v.share < 1 / 3) check(false, `${what}: a third at least of everyone is seen`, `${v.who} ${pct(v.share)} at ${v.at}; he at ${b.at}`)
    }
    return b
  }
  const tell = () => { const say = `${hidden} times somebody was behind something, the least seen of anyone ${pct(least.share)}${least.tag ? ` (${least.who}, ${least.tag})` : ''}`; hidden = 0; least = { share: 1 }; return say }
  const go = async (route, what) => { const r = await ev(route => window.__kw.byKeys(route), route); if (r.stuck.length) check(false, `${what}: he is not stuck`, JSON.stringify(r.stuck.slice(0, 2))); return r }
  const round = async (name, legs) => {
    let gone = 0, stops = 0, longest = 0
    for (let i = 0; i < legs.length; i++) {
      const what = `${name} the ring, bearing ${i + 1} of ${BEARINGS}`, r = await go(legs[i], what)
      gone += r.gone; longest = Math.max(longest, r.longest)
      if ((i + 1) % STOP) continue
      stops++
      let far = 99
      for (const until = Date.now() + 6000; Date.now() < until && far > 4;) { far = await ev(() => window.__kw.farthest()); if (far > 4) await sleep(100) }
      if (far > 4) check(false, `${what}: both helpers within 4 tiles of him in 6 s`, `${far.toFixed(1)} tiles`)
      await settle(2500)
      await judge(what, `${name}-${String(i + 1).padStart(2, '0')}`)
    }
    check(gone > 60 * S, `${name} the ring, all round by the keys`, `${(gone / S).toFixed(0)} tiles, ${stops} stops; ${tell()}; the longest frame ${longest} ms`)
    noErrors(`${name} the ring`)
  }
  const behindEach = async () => {
    const all = hidingPlaces(ways.places, stones, corner)
    for (const h of all) {
      await ev(([x, y]) => { const p = window.__dc.state.player; window.__kw.put(Math.floor(x / 32), Math.floor(y / 32)); p.px = x; p.py = y }, h.at)
      await sleep(400)
      const { seen: [he] } = await judge(`behind thing ${h.thing}`, `behind-${String(h.thing).padStart(2, '0')}`)
      // (over two fifths of him behind it: see-behind.js opens it)
      if (h.hides > 0.5 * 256) check(he.open, `behind thing ${h.thing} he is seen through it`, `it hides ${pct(h.hides / 256)} of him`)
    }
    check(all.length > 10, 'behind every stone, the eagle and the fires\' stands', `${all.length} of them; ${tell()}`)
    noErrors('behind the stones')
  }
  stamp('bowl'); await go(ways.down, 'down the steps')
  await round('inside', ways.inside)
  stamp('up the steps'); await go(ways.up, 'up the steps')
  await round('outside', ways.outside)
  stamp('behind'); await behindEach()
  await put(door.x, door.y + FOOT); await sleep(300); await settle(3000)
  stamp('fires'); await go(ways.down, 'down the steps again')
  await go([...ways.down.slice(-1), [(door.x + 0.5) * S, (door.y + 0.5) * S]], 'to the door')
  await shot('bowl-dark')
  for (const [i, f] of fires.entries()) {
    const to = ways.to(f)
    await go(to, `to fire ${i + 1}`); await sleep(700)
    check(await ev(i => window.__dc.state.lock?.fires[i].a > 0.9, i), `fire ${i + 1} burns`)
    if (i < 2) await go([...to].reverse(), `back from fire ${i + 1}`)
  }
  await sleep(400)
  check(await ev(() => window.__dc.state.lock?.eagle > 0.9 && window.__dc.state.weather.look.dark > 0.8), 'with three fires the eagle is lit, in the dark')
  await go([...ways.to(fires[2])].reverse(), 'back to the door'); await settle(2500)
  await shot('bowl-three-fires')
  const here = await ev(() => window.__kw.frames())
  noErrors('at the fires')

  // the same window by three campfires in a Wilds night
  stamp('wilds')
  await page.keyboard.press('Escape'); await sleep(400)
  await page.getByText('Quit to Title', { exact: true }).first().click(); await sleep(1200)
  await page.keyboard.press('Enter')
  for (const until = Date.now() + 40_000; Date.now() < until && !(await ev(() => !!window.__dc.wilds));) await sleep(100)
  await sleep(1500)
  await ev(() => {
    const { state: s, save } = window.__dc, p = s.player
    Object.defineProperty(save, 'clock', { get: () => 0, set: () => {}, configurable: true, enumerable: true })
    for (const [dx, dy] of [[0, -3], [-4, 2], [4, 2]]) s.entities.push({ type: 'campfire', x: p.x + dx, y: p.y + dy, px: (p.x + dx) * 32 + 16, py: (p.y + dy) * 32 + 16, t: 0, eternal: true })
  })
  await sleep(1500)
  check(await ev(() => window.__dc.state.weather.look.dark > 0.8 && window.__dc.state.weather.look.lights.length >= 3), 'a night in the Wilds by three campfires')
  await shot('bowl-wilds-night')
  const there = await ev(() => window.__kw.frames()), say = v => `${v.mid} ms, one in twenty over ${v.most}`
  console.log(`     a frame drawn: at the bowl ${say(here.drawn)}; in the Wilds ${say(there.drawn)}. As they come: at the bowl ${say(here.own)}; in the Wilds ${say(there.own)}`)
  // (the light on the lock and all that stands over people there: 5 ms against 3.5 without a graphics card, 7.7 against
  // 6.8 with one, when it was built; a frame has 16.7)
  check(here.own.mid <= there.own.mid * 1.1 + 0.5 && here.own.most <= there.own.most * 1.1 + 1, 'at the bowl frames come as often as in that night')
  check(here.drawn.mid <= there.drawn.mid * 1.6, 'and one is drawn in less than 1.6 times its time')
  noErrors('in the Wilds')
}
