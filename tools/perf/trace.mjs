// Frame-cost tracer for the Electron game on this WSLg machine (software
// canvas: `app.disableHardwareAcceleration()` in main.cjs). Launches the
// game, enters a depth with the `level<N>` cheat (or opens the monster
// bench on one monster with `bench:<name>`, or starts Adventure, the Wilds,
// from the title with `wilds`), walks in a square for a few seconds under a
// Chromium trace, and prints the per-frame main-thread cost split into JS
// (FunctionCall), canvas rasterisation (Canvas2DLayerBridge::flushRecording
// — the software replay of every drawImage/fillRect the frame recorded) and
// DOM style/layout.
//
//   node tools/perf/trace.mjs [depth=12|wilds|wilds:forest|wilds:water|pvp|bench:<name>] [seconds=5] [--party] [--fight] [--look <name>] [--light=off|plain|full] [--torches]
//
// (`wilds:water` is `wilds:forest` with water counted in place of trees: the
// hero is set down where the most water is in view.)
// `wilds:forest` is `wilds` with the hero set down in the thickest wood of
// the starting window, all of it seen (the scenery's worst case: every
// chunk in view full of trees). With --fresh the wood is left unseen and
// the hero walks on east and south instead of round a square, so the frames
// carry the bakes of ground seen for the first time (a chunk is baked again
// whenever more of it is seen). --look <name> runs the game under that
// scenery look (renderer/scenery/look.js); the run prints how many scenery
// pictures the view holds.
//
// Every run has a throwaway profile of its own, so nothing one run saves (a
// party, a hero's health) reaches the next. `wilds` starts from one saved
// world, the same for every run (made once in /tmp/dc-perf-wilds-base by a
// run of its own, then copied in), so the solo and party arms walk the same
// ground.
//
// --party types the `party` cheat once the run has started and traces with
// the Archer and the Mage following. It stops with a FAIL if the cheat
// brought no party of three there.
//
// --fight places a pack of wolves round the hero once the run has started
// (and the party formed), at the same offsets in every run: with a party
// some stand nearer a follower than the driven member, so foes go for
// followers too. The wolves get a large health and every body is healed
// whole twice a step (its maximum is left alone: the HUD draws a heart per
// two), so the fight lasts the trace and nobody dies or faints; who the
// wolves go for, and whether they are after the party, is sampled as it
// runs and printed. Nothing is pressed but the walk: the driven member never
// strikes back, so alone the wolves only bite, and with a party every blow,
// shot and cast struck back is the helpers'.
//
// --light=off|plain types the `lux` cheat once the run has started, as often
// as it takes from full (full, plain, off), so the light pass's "before"
// (`--light=off`, the game as it was without it) and its plain path can be
// traced beside a run with it on (no --light, or --light=full: it types
// nothing, but launches as the other two do). It stops with a FAIL if the
// cheat did not say that mode. The cheat turns the pass's cost readout on:
// it is turned off again, so its text is not in the trace. In a dungeon a
// run with --light prints the light-givers and stair runs on screen whose
// cells are seen (systems/torches.js), when the trace starts.
//
// --torches (in a depth, with --light) sets the hero down before the trace
// on the room floor with the most light-givers within a screen of it (16
// cells either side, 10 above and below: what the dressing hung and laid
// that gives light, and the cavern's glow crystals), all of that seen as a
// walk round it would have it: the trace then walks among them (the start,
// by the entrance's stairs, has none on screen). A boss's room is passed
// over. With --fresh that screen is left unseen and the hero walks on east
// and south instead of round a square, so the frames carry the bakes of a
// chunk of fixed light baked again as more of it is seen; the run then
// prints what the light pass baked while the trace ran (render/light.js
// stats: the frames, the chunks baked, their time, the longest frame's).
//
// --party, --fight and --light (and `wilds`) launch with --dcdebug, for
// window.__dc.
//
// Main-thread busy near 100% means dropped frames; the 2026-09-05 tile
// cache work took the Mountain Pass from ~22 ms to ~8 ms per frame.
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const party = process.argv.includes('--party')
const fight = process.argv.includes('--fight')
const lookAt = process.argv.indexOf('--look')
const look = lookAt >= 0 ? process.argv[lookAt + 1] : null
const [level = '12', secsArg = '5'] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--look')
const secs = Number(secsArg)
const bench = level.startsWith('bench:') ? level.slice('bench:'.length) : null
const water = level === 'wilds:water'
const forest = level === 'wilds:forest' || water
const fresh = process.argv.includes('--fresh')
const wilds = level === 'wilds' || forest
// how many times `lux` is typed for each --light mode
const LUX_TIMES = { full: 0, plain: 1, off: 2 }
const light = process.argv.find(a => a.startsWith('--light='))?.slice('--light='.length) ?? null
if (light !== null && !(light in LUX_TIMES)) { console.log(`FAIL --light=${light}: it takes full, plain or off`); process.exit(1) }
const toTorches = process.argv.includes('--torches')
if (toTorches && light === null) { console.log('FAIL --torches goes with --light=off|plain|full'); process.exit(1) }
const debug = party || fight || wilds || light !== null
const sleep = ms => new Promise(r => setTimeout(r, ms))
const WILDS_BASE = '/tmp/dc-perf-wilds-base'
// the pack: tile offsets from the hero, tried in order until FIGHT_WOLVES stand
const FIGHT_WOLVES = 4
const FIGHT_HP = 99999
const FIGHT_SPOTS = [[4, 0], [-4, 0], [0, 4], [0, -4], [4, 2], [-4, -2], [2, -4], [-2, 4], [5, 0], [-5, 0], [0, 5], [0, -5], [5, 3], [-5, -3], [3, 5], [-3, -5]]

const launch = profile => electron.launch({
  executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
  args: ['--no-sandbox', `--user-data-dir=${profile}`, '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP_DIR,
    ...(bench ? ['--bench', bench] : debug ? ['--dcdebug'] : []), ...(look ? ['--look', look] : [])],
  env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
})
const gameWindow = async app => app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
// Adventure from the title, waiting for the Wilds to be up (window.__dc)
async function startWilds(page) {
  // (the title's picture lies over its buttons: the sign is chosen with the keys, Adventure being the first)
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await sleep(500)
  await page.keyboard.press('Enter')
  for (const until = Date.now() + 60_000; Date.now() < until; await sleep(250))
    if (await page.evaluate(() => !!(window.__dc?.state && window.__dc.wilds))) return true
  return false
}
const fail = async (app, why) => { console.log(`FAIL ${why}`); await app?.close(); process.exit(1) }

// The saved world every `wilds` run starts from, made once by a run of its own.
const SAVE_DIR = 'dungeon-crawler'
if (wilds && !fs.existsSync(path.join(WILDS_BASE, SAVE_DIR, 'wilds.json'))) {
  fs.rmSync(WILDS_BASE, { recursive: true, force: true })
  const app = await launch(WILDS_BASE)
  await sleep(4000)
  const page = await gameWindow(app)
  if (!(await startWilds(page))) await fail(app, 'the Wilds did not start for the base save')
  await sleep(2000)
  await app.close()
  if (!fs.existsSync(path.join(WILDS_BASE, SAVE_DIR, 'wilds.json'))) await fail(null, 'the base save was not written')
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-perf-profile-'))
if (wilds) fs.cpSync(path.join(WILDS_BASE, SAVE_DIR), path.join(profile, SAVE_DIR), { recursive: true })
const app = await launch(profile)
await sleep(4000)
const page = await gameWindow(app)
if (wilds) {
  if (!(await startWilds(page))) await fail(app, 'the Wilds did not start')
  await page.bringToFront()
} else {
  // the bench skips the title on its own
  const cheat = bench ? [] : level === 'pvp' ? ['p', 'v', 'p', 'Enter'] : ['l', 'e', 'v', 'e', 'l', ...level.split('')]
  for (const k of cheat) { await page.keyboard.press(k); await sleep(120) }
}
await sleep(2500)
// (with window.__dc, the run is waited for, not guessed at)
if (debug) {
  let up = false
  for (const until = Date.now() + 20_000; Date.now() < until && !up; await sleep(250)) up = await page.evaluate(() => !!window.__dc?.state?.player)
  if (!up) await fail(app, `no run started at ${level}`)
}
// the light pass stepped to the mode asked for; the cheat says which in its banner
let torches = null
if (light) {
  if (LUX_TIMES[light] > 0) {
    for (let i = 0; i < LUX_TIMES[light]; i++) { await page.keyboard.type('lux', { delay: 60 }); await sleep(300) }
    const said = await page.evaluate(() => window.__dc.state.feedback?.banner?.text ?? null)
    if (said !== `The light pass: ${light}.`) await fail(app, `the lux cheat said ${JSON.stringify(said)}, not the light pass ${light}`)
    await page.evaluate(() => { window.__dc.renderer.lightCostOn = false })
  }
  await sleep(2700)   // and its banner (2.5 s) gone before the trace
  const inDepth = !wilds && !bench && level !== 'pvp'
  if (toTorches && inDepth) {
    const room = await page.evaluate(async seen => {
      const { lightGiversOf } = await import('./systems/torches.js')
      const { canMoveTo } = await import('./systems/nav.js')
      const { TILE } = await import('./systems/entities.js')
      const s = window.__dc.state, m = s.map, SX = 16, SY = 10
      // each light-giver by the floor cell its light is on (a hung one's, the cell south of its face)
      const ts = [...lightGiversOf(m).map(f => ({ x: f.x, y: f.hung ? f.y + 1 : f.y })),
        ...s.entities.filter(e => e.type === 'crystal' && !e.broken).map(e => ({ x: e.x, y: e.y }))]
      const boss = new Set(s.entities.filter(e => e.isBoss).map(e => m[e.y]?.[e.x]?.roomId))
      // room floor with room to walk the square (three free cells east and south)
      const free = (x, y) => canMoveTo(m, x * 32 + 16, y * 32 + 16, 8)
      let best = null
      for (let y = 1; y < m.length - 4; y++) for (let x = 1; x < m[0].length - 4; x++) {
        const id = m[y][x].roomId
        if (id == null || boss.has(id) || !free(x, y)) continue
        if (![1, 2, 3].every(d => free(x + d, y) && free(x + 3, y + d))) continue
        const n = ts.filter(t => Math.abs(t.x - x) <= SX - 2 && Math.abs(t.y - y) <= SY - 2).length
        if (!best || n > best.n) best = { x, y, n }
      }
      if (!best) return null
      if (seen) for (let y = best.y - SY; y <= best.y + SY; y++) for (let x = best.x - SX; x <= best.x + SX; x++) {
        if (!m[y]?.[x]) continue
        let near = false
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const c = m[y + dy]?.[x + dx]; if (c && c.tile !== TILE.WALL) { near = true; break } }
        if (near) m[y][x].explored = true
      }
      for (const b of [s.player, ...Object.values(s.party?.members ?? {})]) { b.x = best.x; b.y = best.y; b.px = best.x * 32 + 16; b.py = best.y * 32 + 16 }
      return { at: [best.x, best.y], giversNear: best.n }
    }, !fresh)
    if (!room) await fail(app, `no room with a light-giver to stand in at ${level}`)
    console.log('light-giver room', JSON.stringify(room))
    await sleep(1500)
  }
  // in a depth: the light-givers (torches, candles, crystals: the dressing's and the cavern's) and
  // glowing stair runs on screen whose cells are seen, and all the map has
  if (inDepth) torches = await page.evaluate(async () => {
    const { lightGiversOf, stairRunsOf } = await import('./systems/torches.js')
    const r = window.__dc.renderer, s = window.__dc.state, m = s.map, W = r.viewW, H = r.viewH
    const seen = t => m[t.y][t.x].explored && (t.x + 1) * 32 > r.camX && t.x * 32 < r.camX + W && (t.y + 1) * 32 > r.camY && t.y * 32 < r.camY + H
    const all = [...lightGiversOf(m), ...s.entities.filter(e => e.type === 'crystal' && !e.broken)], runs = stairRunsOf(m)
    return { onScreen: all.filter(seen).length, onMap: all.length, stairRunsOnScreen: runs.filter(run => run.cells.some(seen)).length }
  })
}
// into the thickest wood of the window, all of it seen
let wood = null
if (forest) {
  wood = await page.evaluate(async ([seen, water]) => {
    const { canMoveTo } = await import('./systems/nav.js')
    const s = window.__dc.state, map = s.map
    // (`wilds:water`: the same, where the most water is in view)
    const isTree = water ? c => /^ow_(water|pond_|shore_|mud_)/.test(c?.skin ?? '') : c => /^ow_tree_(pine_trunk|small|autumn_trunk)/.test(c?.overlay ?? '')
    let best = null
    for (let y = 14; y < map.length - 14; y += 2) for (let x = 22; x < map[0].length - 22; x += 2) {
      if (!canMoveTo(map, x * 32 + 16, y * 32 + 16, 8)) continue
      // room to walk the square: three free cells east and south
      if (![1, 2, 3].every(d => canMoveTo(map, (x + d) * 32 + 16, y * 32 + 16, 8) && canMoveTo(map, (x + 3) * 32 + 16, (y + d) * 32 + 16, 8))) continue
      let n = 0
      for (let dy = -11; dy <= 11; dy++) for (let dx = -20; dx <= 20; dx++) if (isTree(map[y + dy]?.[x + dx])) n++
      if (!best || n > best.n) best = { x, y, n }
    }
    if (!best) return null
    if (seen) for (const row of map) for (const c of row) c.explored = true
    const p = s.player
    p.x = best.x; p.y = best.y; p.px = best.x * 32 + 16; p.py = best.y * 32 + 16
    return best
  }, [!fresh, water])
  if (!wood) await fail(app, 'no wood with room to walk in the starting window')
  await sleep(1500)
}
// the party joins once the run has started (window.__dc says who came)
let members = null
if (party) {
  await page.keyboard.type('party', { delay: 60 })
  await sleep(2000)
  members = await page.evaluate(() => Object.keys(window.__dc?.state?.party?.members ?? {}).length)
  if (members !== 3) await fail(app, `the party cheat brought no party of three at ${level} (members: ${members})`)
}
// the pack, at the same offsets from the hero in every run; every body and wolf made to last
let placed = 0
if (fight) {
  placed = await page.evaluate(async ([spots, n, hp]) => {
    const { canMoveTo } = await import('./systems/nav.js')
    const s = window.__dc.state, p = s.player
    let got = 0
    for (const [dx, dy] of spots) {
      if (got >= n) break
      const x = p.x + dx, y = p.y + dy
      if (!canMoveTo(s.map, x * 32 + 16, y * 32 + 16, 8)) continue
      const e = window.__dc.spawn('wolf', x, y)
      if (!e) continue
      e.maxHp = hp; e.hp = hp
      got++
    }
    return got
  }, [FIGHT_SPOTS, FIGHT_WOLVES, FIGHT_HP])
  if (placed < FIGHT_WOLVES) await fail(app, `only ${placed} of ${FIGHT_WOLVES} wolves found room at ${level}`)
  await sleep(1500)   // they notice and close in before the trace begins
}
// every body healed whole; who the wolves go for, and whether they have
// noticed the party (brain.js noticed, as the party's fight test asks)
const aims = { melee: 0, ranged: 0, magic: 0, none: 0 }
let noticing = 0, samples = 0, downs = 0
const heal = () => page.evaluate(() => {
  const s = window.__dc.state
  let down = 0
  for (const b of s.party ? Object.values(s.party.members) : [s.player]) { if (b.fainted || !(b.hp > 0)) down++; else b.hp = b.maxHp }
  return down
})
const sampleFight = async () => {
  const got = await page.evaluate(async () => {
    const { noticed } = await import('./systems/brain.js')
    return window.__dc.state.entities.filter(e => e.id?.startsWith?.('dbg') && e.hp > 0).map(e => ({ aim: e.aimKey ?? 'none', noticed: noticed(e) }))
  })
  samples++
  for (const w of got) { aims[w.aim] = (aims[w.aim] ?? 0) + 1; if (w.noticed) noticing++ }
}
if (fight) await heal()

// with --torches --fresh: the light pass's bakes tallied while the trace runs
const tallyBakes = toTorches && fresh
if (tallyBakes) await page.evaluate(() => {
  const layer = window.__dc.renderer.lightLayer, draw = layer.draw
  const t = window.__bakeTally = { frames: 0, baked: 0, bakeMs: 0, longestBakeMs: 0, passMs: 0, on: false }
  layer.draw = (...a) => {
    draw(...a)
    if (!t.on) return
    t.frames++; t.baked += layer.stats.baked; t.bakeMs += layer.stats.bakeMs; t.passMs += layer.stats.ms
    if (layer.stats.bakeMs > t.longestBakeMs) t.longestBakeMs = layer.stats.bakeMs
  }
})
const cdp = await app.context().newCDPSession(page)
const events = []
cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value))
await cdp.send('Tracing.start', {
  categories: 'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,cc,blink',
  transferMode: 'ReportEvents',
})
const keys = fresh ? ['ArrowRight', 'ArrowDown'] : ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']
if (tallyBakes) await page.evaluate(() => { window.__bakeTally.on = true })
const t0 = Date.now()
for (let i = 0; Date.now() - t0 < secs * 1000; i++) {
  await page.keyboard.down(keys[i % keys.length])
  if (fight) { await sleep(350); downs += await heal(); await sleep(350) } else await sleep(700)
  await page.keyboard.up(keys[i % keys.length])
  if (fight) { downs += await heal(); await sampleFight() }
}
const done = new Promise(r => cdp.on('Tracing.tracingComplete', r))
await cdp.send('Tracing.end'); await done
const bakes = tallyBakes ? await page.evaluate(() => {
  const t = window.__bakeTally
  t.on = false
  return { frames: t.frames, baked: t.baked, bakeMs: +t.bakeMs.toFixed(1), longestBakeMs: +t.longestBakeMs.toFixed(2), passMsAFrame: +(t.passMs / Math.max(1, t.frames)).toFixed(2) }
}) : null
const alive = fight ? await page.evaluate(() => window.__dc.state.entities.filter(e => e.id?.startsWith?.('dbg') && e.hp > 0).length) : 0
// what the scenery holds in view, and what the layer has baked
const scenery = wilds ? await page.evaluate(async () => {
  const r = window.__dc.renderer, sc = r.sceneryNow?.()
  if (!sc) return { look: 'today', pictures: 0 }
  const { itemsIn, artOf } = await import('./scenery/place.js')
  const S = 32, c0 = Math.floor(r.camX / S), r0 = Math.floor(r.camY / S), c1 = c0 + Math.ceil(r.canvas.width / S) + 1, r1 = r0 + Math.ceil(r.canvas.height / S) + 1
  return { look: Object.entries((await import('./data/scenery.js')).LOOKS).find(([, l]) => l === sc.look)?.[0], pictures: itemsIn(sc.look, artOf(window.__dc.state.map), c0, r0, c1, r1, sc.offX, sc.offY, sc.seed).length }
}) : null
await app.close()
fs.rmSync(profile, { recursive: true, force: true })

const threads = {}
for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads[`${e.pid}:${e.tid}`] = e.args.name
const main = events.filter(e => e.ph === 'X' && threads[`${e.pid}:${e.tid}`] === 'CrRendererMain')
let ts0 = Infinity, ts1 = -Infinity
for (const e of main) { if (e.ts < ts0) ts0 = e.ts; if (e.ts + e.dur > ts1) ts1 = e.ts + e.dur }
const wall = (ts1 - ts0) / 1000
const frames = main.filter(e => e.name === 'FireAnimationFrame').length
const sum = n => main.filter(e => e.name === n).reduce((a, e) => a + e.dur, 0) / 1000
// Busy time is the union of top-level task intervals, so nesting is not double counted.
const tasks = main.filter(e => e.name === 'RunTask').map(e => [e.ts, e.ts + e.dur]).sort((a, b) => a[0] - b[0])
let busy = 0, cur = null
for (const [s, t] of tasks) {
  if (!cur || s > cur[1]) { if (cur) busy += cur[1] - cur[0]; cur = [s, t] } else cur[1] = Math.max(cur[1], t)
}
if (cur) busy += cur[1] - cur[0]
console.log(JSON.stringify({ level, ...(light ? { light } : {}), ...(torches ? { torches } : {}), ...(fresh ? { fresh } : {}), ...(bakes ? { bakes } : {}), ...(wood ? { wood } : {}), ...(scenery ? { scenery } : {}), ...(party ? { party: members } : {}),
  ...(fight ? { fight: { wolves: placed, alive, samples, noticing, aims, downs } } : {}),
  wallMs: Math.round(wall), frames, fps: +(frames / wall * 1000).toFixed(1), mainBusyPct: Math.round(busy / 1000 / wall * 100) }))
// the long frames: a chunk baked in a frame shows here, not in the mean
const whole = main.filter(e => e.name === 'ProxyMain::BeginMainFrame').map(e => e.dur / 1000).sort((x, y) => x - y)
if (whole.length) console.log(`whole main frame: median ${whole[whole.length >> 1].toFixed(2)} ms, 95th ${whole[Math.floor(whole.length * 0.95)].toFixed(2)} ms, longest ${whole.at(-1).toFixed(2)} ms`)
console.log('per frame on the main thread (ms):')
for (const [label, n] of [['JS', 'FunctionCall'], ['canvas raster', 'Canvas2DLayerBridge::flushRecording'],
  ['style+layout', 'LocalFrameView::RunStyleAndLayoutLifecyclePhases'], ['innerHTML parse', 'HTMLDocumentParser::append'],
  ['whole main frame', 'ProxyMain::BeginMainFrame']]) {
  console.log(`${(sum(n) / frames).toFixed(2).padStart(7)}  ${label}`)
}
