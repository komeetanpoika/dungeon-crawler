// The live check of the Kalevanlinna map (the pocket's third map) in the
// real game, on the fixed mouth (renderer/pocket/mouth.js, mouth-session.js):
// launch Electron on this display with a throwaway profile, type "kaleva" on
// the title, and measure the load (from the last key to the first frame of
// the map, and the JS heap then). Then, for each region:
//   1. placed at its signpost's post, walk up the trail to the `in` line (no
//      switch before it), and over it: at the step that swaps the maps the
//      canvas is read on the frame before and the frame after (the switch held
//      back a frame, as tools/pocket/mirage-walk.mjs does: every region's lines
//      moved out of reach for a moment): the pixels that differ (and again
//      after the tile cache is baked afresh), and the switch frame's time
//      against the median of the game's own frames in the 1.5 s before it
//   2. 20 tiles on, and back to the `out` line (no switch between the lines)
//      and over it (the same reading), and in again (he lands on the same tile)
//   3. each side of the way in: along it in the deep (shots by the line, in the
//      middle and where the deep opens), out over the line beside it (read),
//      shots of it on the outside, in again (read)
//   4. (the mountain) a tree felled in the mouth from the outside and the way
//      through it walked in the deep, and one felled from the deep and walked
//      on the outside: the cell's path grids on every map holding it, and
//      whether a helper took the way
//   5. a shot at each landmark, at the place and at each find, the readout on
//   6. 60 tiles through the region's thickest wood off the chain at walking
//      pace, and the helpers' distance from the lead at its end (more than 12
//      tiles behind is reported, not failed: followers in woods are a named
//      risk). Not in the marsh: its woods stand across the water, where nobody
//      walks, and --marsh watches the helpers all the way through it; nor on
//      the strand, which has none past its entrance
// and at the end the window resized and the mountain's mouth crossed in and
// out once more (both read). Every cell of the four maps must have its
// picture and no "Missing sprite" may be logged. Each read is made with the
// day clock held still (pinClock). It fails if a switch changes
// a single pixel (any difference at all, printed beside the count of those
// over 24 in RGB sum), if no frame of the game's was measured before it, or
// if its frame takes over twice the median and one vsync more, twice running
// (frame times are whole vsyncs; the vsync is the shortest frame measured
// before, held to 14..20 ms; a frame over twice the median but within that
// vsync is printed "at the edge" and counted, not failed), on a missing shot
// or a throw. The chain
// itself is walked in Node (test/kaleva-*.test.js).
//
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --round [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --passes [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --bowl [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --marsh [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --strand [--night] [--slow <n>] [shots-dir] [WIDTHxHEIGHT]
//   DISPLAY=:0 node tools/pocket/kaleva-walk.mjs --load [WIDTHxHEIGHT]
//   node tools/pocket/kaleva-walk.mjs --web http://localhost:5198/ [--load|--round|--passes|--bowl|--marsh|--strand] [shots-dir] [WIDTHxHEIGHT]
//
// --round: only the way round each region on the outside map, once about, close
// by its edge, with a shot at each eighth of it: the map must not change under
// him, and the helpers' distance is told.
// --passes: only the mountain's ten passes (passes.mjs), each walked from the
// middle of the country on one side to the middle of the next: a shot as the
// country ahead comes into sight and one in it, the helpers' distance at the
// end, and the longest frame on the way.
// --bowl: only the copper bowl (bowl-walk.mjs): the party walked by the keys
// along the whole ring, inside and outside, to its three fires, and a frame
// there timed against one in a Wilds night by three campfires.
// --marsh: only the marsh (marsh-walk.mjs): the party walked by the keys from the
// city's road to the pike's pond and back, and set down behind all that stands there.
// --strand: only the strand (strand-walk.mjs): the party walked by the keys from the city's
// road by its five landmarks to the end of the pier, and home through the shallows.
// --load: only the load, three times, each in a fresh Electron (or browser);
// with --web then once more with the regions' stored land refused, and cut
// short, and the same of a picture of one of its places: the title says so and
// stays, and the next try opens the map.
// --web <url>: the same walk on the game served there (tools/web-server.mjs,
// `--bundled` as deployed), as a phone draws it: Chromium drawing by the
// graphics card, 1.5 device pixels a CSS px, no fog of war. A frame is then
// read off the screen, not off the canvas (reading a canvas back takes it off
// the card), and at every read the 16-tile seams of the ground are looked at:
// a chunk laid half-way into a pixel shows there as a dark line
// (render/frame-budget.js groundCam). The stored land must be asked for when
// the map is opened and not before. The felled trees of step 4 are left to
// Electron: the bundle has the game's own lumber.js inside. The card is reached
// through Mesa's d3d12 driver under WSL, elsewhere by the machine's own;
// KALEVA_CARD=none uses Chromium's software stand-in, which draws the same but
// falls behind (five seconds a picture here).
//
// Prints one line per step, exits non-zero if anything was wrong, and stops
// itself (four minutes, five at 1920 wide and over, eight at 2560 and over;
// three for --load, six for --round, --passes, --bowl, --marsh and --strand; twice that with --web). Screenshots land
// in the directory given.
import { _electron as electron, chromium } from 'playwright-core'
import { decodePng } from '../png-read.mjs'
import { encodePng } from '../png-write.mjs'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { kalevaMouth } from '../../renderer/pocket/mouth.js'
import { makePlan } from '../../renderer/pocket/plan.js'
import { MOUNTAIN_PLAN } from '../../renderer/pocket/plan-mountain.js'
import { PASSES, WALL } from './passes.mjs'
import { loadMonuments } from './monuments.mjs'
import { walkBowl } from './bowl-walk.mjs'
import { walkMarsh } from './marsh-walk.mjs'
import { walkStrand } from './strand-walk.mjs'
import { waysRound } from './round.mjs'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const take = (name, n) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, n) }
const WEB = take('--web', 2)?.[1] ?? null
const LOAD_ONLY = !!take('--load', 1), ROUND_ONLY = !!take('--round', 1), PASSES_ONLY = !!take('--passes', 1), BOWL_ONLY = !!take('--bowl', 1), MARSH_ONLY = !!take('--marsh', 1)
const STRAND_ONLY = !!take('--strand', 1), NIGHT = !!take('--night', 1), SLOW = Number(take('--slow', 2)?.[1] ?? 1)
const ONE_THING = ROUND_ONLY || PASSES_ONLY || BOWL_ONLY || MARSH_ONLY || STRAND_ONLY   // not the whole walk
const sized = args.findIndex(a => /^\d+x\d+$/.test(a))
const SIZE = sized < 0 ? null : args.splice(sized, 1)[0].split('x').map(Number)
const SHOTS = path.resolve(args[0] ?? os.tmpdir())
// --web: device pixels a CSS px, what the game draws a phone's canvas at, and a
// phone's window. (Odd both ways: the camera then stands on half a device
// pixel, where a seam goes dark if the ground is laid wrong; at 915 wide it
// happens to stand on a whole one.)
const RATIO = 1.5, PHONE = [917, 413]
const PROFILE = path.join(os.tmpdir(), 'dc-kaleva-walk')
fs.mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = [], warnings = []
let failed = false, app = null
const loads = [], phases = []
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' — ' + extra : ''}`); if (!ok) failed = true }
const T0 = Date.now()
const BOX_S = (WEB ? 2 : 1) * (SLOW > 1 ? 1.5 : 1) * (LOAD_ONLY ? 180 : ONE_THING ? 360 : (SIZE?.[0] ?? 0) >= 2560 ? 480 : (SIZE?.[0] ?? 0) >= 1920 ? 300 : 240)
const watchdog = setTimeout(async () => { console.log(`FAIL time-box: ${BOX_S} s (phases, s from the start: ${phases.join(', ')})`); await app?.close().catch(() => {}); process.exit(2) }, BOX_S * 1000)
// (KALEVA_REGIONS=mountain,marsh: only those, in that order: for chasing one region's failure)
const REGIONS = ONE_THING ? [] : process.env.KALEVA_REGIONS?.split(',') ?? ['strand', 'mountain', 'marsh']

// The game's page in a fresh Electron, or with --web in a fresh Chromium.
async function openPage() {
  if (WEB) {
    const wsl = fs.existsSync('/dev/dxg') ? { GALLIUM_DRIVER: 'd3d12', MESA_LOADER_DRIVER_OVERRIDE: 'd3d12' } : {}
    app = await chromium.launch({ headless: true, env: { ...process.env, ...wsl },
      args: [`--use-angle=${process.env.KALEVA_CARD === 'none' ? 'swiftshader' : 'gl-egl'}`, '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
    const [width, height] = SIZE ?? PHONE
    const ctx = await app.newContext({ viewport: { width, height }, deviceScaleFactor: RATIO })
    return ctx.newPage()
  }
  fs.rmSync(PROFILE, { recursive: true, force: true })
  app = await electron.launch({
    executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
    args: ['--no-sandbox', `--user-data-dir=${PROFILE}`, '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP_DIR, '--dcdebug', '--life=off'],
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
  })
  console.log(`     electron pid ${app.process().pid}`)
  await sleep(3000)
  return app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
}
const setSize = (page, w, h) => WEB ? page.setViewportSize({ width: w, height: h })
  : app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])

// The title, the map entered by its cheat; the load measured.
async function enter() {
  const page = await openPage()
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('crash', () => errors.push('the page crashed'))
  if (WEB) await page.goto(new URL('?dcdebug&fog=off&life=off', WEB).href)
  page.on('framenavigated', f => { if (f === page.mainFrame()) errors.push('navigated: ' + f.url()) })
  page.on('console', m => {
    if (m.type() === 'error') errors.push('console: ' + m.text())
    else if (m.type() === 'warning') (/Missing sprite/.test(m.text()) ? errors : warnings).push('console: ' + m.text())
  })
  if (SIZE && !WEB) { await setSize(page, ...SIZE); await sleep(600) }
  await page.bringToFront()
  const lands = []
  page.on('response', r => { if (/\.land$/.test(new URL(r.url()).pathname)) lands.push(`${r.url().split('/').pop()} ${r.status()}`) })
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await sleep(600)
  if (WEB) check(lands.length === 0, 'the title asks for no stored land', lands.join(', '))
  // the JS heap from the devtools protocol (performance.memory is coarse)
  const cdp = await page.context().newCDPSession(page).catch(() => null)
  const heapNow = async collect => {
    if (!cdp) return 0
    if (collect) await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Runtime.getHeapUsage')).usedSize
  }
  const title = await heapNow(true)
  // the last key's time, and the first frame drawn once the map is up. The
  // map is built in steps while the pictures load (game.js beginRun), so the
  // frames between the key and the map are read one by one: each interval
  // with whether the loading line was on the screen when it began (the frame
  // then painted is what stays up while the next one is held).
  await page.evaluate(() => {
    window.__keyAt = 0; window.__firstFrame = 0; window.__last = performance.now(); window.__frames = []
    addEventListener('keydown', () => { window.__keyAt = performance.now() }, true)
    const lineUp = () => {
      const el = document.getElementById('menu-overlay'), sub = el?.querySelector('.menu-subtitle')
      return !!sub && el.style.display !== 'none' && /Loading/.test(sub.textContent)
    }
    let line = lineUp()
    const f = () => {
      const s = window.__dc.state, now = performance.now()
      if (window.__keyAt) window.__frames.push({ dt: now - window.__last, line })
      line = lineUp()
      // __gap: the last interval, the one that ends on the map; __pre: the time before it
      if (s?.pocket && s.level === 23 && window.__dc.pocket?.regions) { window.__gap = now - window.__last; window.__pre = window.__last - window.__keyAt; requestAnimationFrame(() => { window.__firstFrame = performance.now() }) }
      else { window.__last = now; requestAnimationFrame(f) }
    }
    requestAnimationFrame(f)
  })
  await page.keyboard.type('kaleva', { delay: 50 })
  for (const until = Date.now() + 30_000; Date.now() < until; await sleep(50)) if (await page.evaluate(() => window.__firstFrame > 0)) break
  const L = await page.evaluate(() => {
    const fr = window.__frames, worst = xs => Math.round(Math.max(0, ...xs.map(x => x.dt)))
    return { ms: window.__firstFrame ? Math.round(window.__firstFrame - window.__keyAt) : -1, gap: Math.round(window.__gap ?? -1), pre: Math.round(window.__pre ?? -1),
      worst: worst(fr), bare: worst(fr.filter(x => !x.line)), held: fr.filter(x => x.dt > 250).map(x => `${Math.round(x.dt)}${x.line ? '' : '!'}`).join(' ') }
  })
  const then = await heapNow(false), after = await heapNow(true)
  const mb = v => v ? `${(v / 2 ** 20).toFixed(0)} MB` : '?'
  loads.push({ ...L, then, after })
  console.log(`     load: ${L.ms} ms from the last key to the map's first frame; the longest frame ${L.worst} ms, the longest without the loading line on the screen ${L.bare} ms ` +
    `(frames held over 250 ms: ${L.held || 'none'}; ! = no line); the last frame before the map ${L.gap} ms; ` +
    `JS heap ${mb(then)} then, ${mb(after)} after a collection (${mb(title)} on the title, collected)`)
  check(L.ms > 0, 'the Kalevanlinna map started from the title cheat', errors.slice(0, 3).join(' | '))
  check(L.bare < Math.max(500, L.worst), 'the loading line is on the screen while the longest frame is held', `${L.worst} ms; the longest without it ${L.bare} ms`)
  if (WEB) check(lands.sort().join() === 'marsh.land 200,mountain.land 200,strand.land 200', 'its three regions fetched, once each, when it was opened', lands.join(', '))
  return page
}

// --web --load: the regions' files refused, then one of them cut short; and so
// with a picture of a place kept as pictures (assets/kaleva/), at both tries it
// is given. The title says so and stays, and the next try opens the map. (Cut
// short is a line that breaks off half way, so a server that does it answers: a
// browser takes half a picture for a whole one when it is told that is all.)
// The pictures on a page of their own: they come in while the map is built, and are kept when it is the land that could not be had.
async function refused() {
  const refuse = r => r.abort()
  await refusals([['the stored land refused', '**/*.land', refuse], ['the stored land cut short', '**/marsh.land', 'cut']])
  await refusals([['a picture refused', '**/kaleva/lock-stands.png*', refuse], ['a picture cut short', '**/kaleva/church-ground.png*', 'cut']])
}
async function refusals(cases) {
  const page = await openPage()
  await page.goto(new URL('?dcdebug&fog=off&life=off', WEB).href)
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  const until = async (what, arg) => { for (const end = Date.now() + 30_000; Date.now() < end; await sleep(50)) if (await page.evaluate(what, arg)) return true; return false }
  const line = () => document.querySelector('#menu-overlay .menu-subtitle')?.textContent ?? ''
  let body
  const breaksOff = http.createServer((_, res) => { res.writeHead(200, { 'content-length': body.length }); res.write(body.subarray(0, body.length >> 1), () => res.destroy()) })
  await new Promise(done => breaksOff.listen(0, '127.0.0.1', done))
  const cut = async r => { body = await (await r.fetch()).body(); await r.continue({ url: `http://127.0.0.1:${breaksOff.address().port}/` }) }
  for (const [how, files, answer] of cases) {
    let asked = 0
    await page.route(files, r => { asked++; return answer === 'cut' ? cut(r) : answer(r) })
    await page.keyboard.type('kaleva', { delay: 50 })
    for (const end = Date.now() + 30_000; Date.now() < end && !asked;) await sleep(50)
    await until(() => !/Loading/.test(document.querySelector('#menu-overlay .menu-subtitle')?.textContent ?? ''))
    const said = await page.evaluate(line), up = await page.evaluate(() => document.getElementById('menu-overlay').style.display !== 'none' && !window.__dc.pocket)
    check(asked && up && said === 'The map could not be loaded. Check the connection and try again.', `${how}: the title says so and stays`, said)
    await page.screenshot({ path: path.join(SHOTS, `kaleva-${how.replaceAll(' ', '-')}.png`) })
    await page.unroute(files)
  }
  await page.keyboard.type('kaleva', { delay: 50 })
  check(await until(() => window.__dc.state?.level === 23 && !!window.__dc.pocket?.regions), 'and the next try opens the map')
  breaksOff.close()
}

// --web: whether the page draws as a graphics card does: a picture laid half-way
// into a device pixel is blended at its edge there (what darkened the seams on
// phones), and not in the plain software canvas. Two white pictures side by
// side on black, meeting half-way into a pixel: a dark line between them.
async function gpuPath(page) {
  await page.evaluate(ratio => {
    const c = document.createElement('canvas')
    c.id = '__gpu'; c.width = 512 * ratio; c.height = 256 * ratio
    c.style.cssText = 'position:fixed;left:0;top:0;width:512px;height:256px;z-index:99999'
    document.body.append(c)
    const pic = document.createElement('canvas'); pic.width = pic.height = 256
    const p = pic.getContext('2d'); p.fillStyle = '#fff'; p.fillRect(0, 0, 256, 256)
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.scale(ratio, ratio)
    x.drawImage(pic, -1, 0); x.drawImage(pic, 255, 0)   // (they meet at CSS px 255: device px 382.5)
  }, RATIO)
  await page.waitForTimeout(200)
  const { width, pixels: data } = decodePng(await page.screenshot({ type: 'png' }))
  const at = x => data[(30 * width + x) * 4]
  const row = [380, 381, 382, 383, 384].map(at)
  await page.evaluate(() => document.getElementById('__gpu').remove())
  const card = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'none' })
  check(Math.min(...row) < 250, 'the page draws as a graphics card does (a picture laid half-way into a pixel blends at its edge)', `${row.join(' ')}; ${card}`)
}

// --web: the ground's 16-tile seams on the screen now: the rows where the
// column (and the columns where the row) of device pixels on either side of a
// seam is darker than both its neighbours by a tenth or more. An art pixel is
// three device pixels wide, so the ground itself has no such line one pixel
// wide; what stands on half pixels (people) makes a few.
const seamCounts = []
async function seamLines(page, name) {
  const cam = await page.evaluate(() => { const r = window.__dc.renderer, k = r.viewDpr; return { x: -Math.round(-r.camX * k) / k, y: -Math.round(-r.camY * k) / k, w: r.viewW, h: r.viewH } })
  const { width, height, pixels: data } = decodePng(await page.screenshot({ type: 'png' }))
  const lum = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 }
  const dip = (v, a, b) => v < 0.9 * Math.min(a, b) && Math.min(a, b) - v > 4
  let dark = 0, looked = 0, worst = 0, control = 0, controls = 0
  const column = X => { let n = 0; for (let y = 0; y < height; y++) if (dip(lum(X, y), lum(X - 1, y), lum(X + 1, y))) n++; return n }
  const line = Y => { let n = 0; for (let x = 0; x < width; x++) if (dip(lum(x, Y), lum(x, Y - 1), lum(x, Y + 1))) n++; return n }
  const seams = (cam, size, len, count) => {
    for (let c = Math.ceil(cam / 512); c * 512 - cam < size; c++) {
      const X = Math.round((c * 512 - cam) * RATIO)
      for (const at of [X - 1, X]) if (at > 1 && at < size * RATIO - 2) { const n = count(at); dark += n; looked += len; worst = Math.max(worst, n / len) }
      const off = X + 200   // (a column well inside a chunk, to compare with)
      if (off > 1 && off < size * RATIO - 2) { control += count(off); controls += len }
    }
  }
  seams(cam.x, cam.w, height, column); seams(cam.y, cam.h, width, line)
  seamCounts.push({ name, dark, looked, worst, control, controls })
  check(worst < 0.02, `${name}: no dark line at the ground's 16-tile seams`, `${dark} of ${looked} pixels along them, ${(worst * 100).toFixed(1)} % of the worst one; inside the chunks ${control} of ${controls}`)
}

if (LOAD_ONLY) {
  try {
    for (let i = 0; i < 3; i++) { await enter(); await app.close(); app = null }
    if (WEB) await refused()
    // reported against the budget (3 s, 400 MB), not failed on: a ruling, not a check
    const mb = v => (v / 2 ** 20).toFixed(0)
    console.log(`     three cold loads: ${loads.map(l => l.ms).join(', ')} ms (the longest frame ${loads.map(l => l.worst).join(', ')} ms; without the loading line ${loads.map(l => l.bare).join(', ')} ms; the last before the map ${loads.map(l => l.gap).join(', ')} ms); heap ${loads.map(l => mb(l.then)).join(', ')} MB (collected ${loads.map(l => mb(l.after)).join(', ')} MB); budget 3000 ms, 400 MB`)
  } catch (err) { check(false, 'the runs finished', err.message) }
  finally { clearTimeout(watchdog); await app?.close(); console.log(failed ? 'FAILED' : 'all ok'); process.exit(failed ? 1 : 0) }
}

try {
  const page = await enter()
  if (WEB) await gpuPath(page)
  // KALEVA_PROFILE=1: a CPU profile of the page round each switch, beside the shots
  const PROF = process.env.KALEVA_PROFILE ? await page.context().newCDPSession(page) : null
  if (PROF) { await PROF.send('Profiler.enable'); await PROF.send('Profiler.setSamplingInterval', { interval: 100 }) }
  const spent = { shots: 0, n: 0, settle: 0 }
  const shotNames = []
  const shot = async name => { const t = Date.now(); const f = path.join(SHOTS, `kaleva-${name}.png`); await page.screenshot({ path: f }); shotNames.push(f); spent.shots += Date.now() - t; spent.n++ }
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const frames = n => ev(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  const noErrors = what => { check(errors.length === 0, `no errors ${what}`, errors.slice(0, 3).join(' | ')); errors.length = 0 }

  // The page's side: a region's (a, d) (along the open side, in from it:
  // mouth.js) as a tile of the outside or of its deep, and back; walkable
  // ground; and a walker that moves the lead along a list of (a, d) at the
  // hero's walking pace, frame by frame, whichever map he is on (a switch
  // on the way changes only which map's tiles the list is read in).
  await ev(() => {
    const k = window.__dc.pocket
    const T = n => k.regions[n].topology
    const mapOf = where => where === 'outside' ? k.outside.map : k.regions[where].map
    const tileOf = (n, a, d, where) => {
      const c = T(n).cell(a, d)
      if (where !== 'outside') return c
      const o = T(n).toOutside(c.x, c.y)
      return { x: o.X, y: o.Y }
    }
    const adOf = (n, x, y, where) => {
      if (where !== 'outside') return T(n).adOf(x, y)
      const p = T(n).toDeep(x, y)
      return T(n).adOf(p.x, p.y)
    }
    const walkable = (where, x, y) => mapOf(where)[y]?.[x]?.tile === 1
    // the region's own ground, or the city's before it: not what one walks on beside it
    const own = (n, c, where) => { const p = where === 'outside' ? T(n).toDeep(c.x, c.y) : c; return T(n).adOf(p.x, p.y).d < 0 || !T(n).taken(p.x, p.y) }
    // the nearest walkable tile of it at depth d, from `a` (both ways, or only
    // towards `dir`: off a wall, into the mouth, as far as the wall bulges)
    const onRow = (n, a, d, where, dir = 0, r = dir ? 60 : 14) => {
      for (let i = 0; i <= r; i++) for (const s of dir ? [dir * i] : i ? [i, -i] : [0]) {
        const t = tileOf(n, a + s, d, where)
        if (walkable(where, t.x, t.y) && own(n, t, where)) return { a: a + s, d, x: t.x, y: t.y }
      }
      return null
    }
    const followers = () => { const s = window.__dc.state; return Object.values(s.party?.members ?? {}).filter(b => b !== s.player) }
    const put = (x, y) => {
      const p = window.__dc.state.player
      p.x = x; p.y = y; p.px = x * 32 + 16; p.py = y * 32 + 16; p._fovMap = null
    }
    // walk the lead along path [{a, d}] of region n at `speed` px a second;
    // records each follower's tiles as (a, d), its largest distance from the
    // lead, and its jumps (set down beside the lead: party.js seatFollower)
    const walk = (n, path, speed = 120) => new Promise(done => {
      const s = window.__dc.state, p = s.player
      const rec = { tiles: followers().map(() => new Set()), far: followers().map(() => 0), seats: followers().map(() => 0), last: followers().map(() => null), frames: 0, longest: 0, slow: 0 }
      let t = 0, prev = null
      const where = () => k.where === 'outside' ? 'outside' : n
      const note = () => {
        const w = where()
        followers().forEach((b, i) => {
          const ad = adOf(n, b.x, b.y, w)
          rec.tiles[i].add(`${ad.a},${ad.d}`)
          rec.far[i] = Math.max(rec.far[i], Math.hypot(b.px - p.px, b.py - p.py) / 32)
          const L = rec.last[i]
          if (L && Math.max(Math.abs(L.a - ad.a), Math.abs(L.d - ad.d)) > 2) rec.seats[i]++
          rec.last[i] = ad
        })
        rec.frames++
      }
      const step = now => {
        // (a frame's time stamp is its start, which can come before the call that asked for it)
        const dt = Math.max(0, now - (prev ?? now))
        t += dt / 1000 * speed / 32; prev = now
        rec.longest = Math.max(rec.longest, dt); if (dt > 50) rec.slow++
        const i = Math.min(path.length - 1, Math.floor(t)), f = i < path.length - 1 ? t - i : 0
        const w = where(), A = tileOf(n, path[i].a, path[i].d, w), B = tileOf(n, path[Math.min(i + 1, path.length - 1)].a, path[Math.min(i + 1, path.length - 1)].d, w)
        const px = (A.x + (B.x - A.x) * f) * 32 + 16, py = (A.y + (B.y - A.y) * f) * 32 + 16
        const dx = B.x - A.x, dy = B.y - A.y
        if (dx || dy) p.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north')
        p.px = px; p.py = py; p.x = Math.floor(px / 32); p.y = Math.floor(py / 32)
        note()
        if (i >= path.length - 1) { done({ tiles: rec.tiles.map(s => [...s]), far: rec.far, seats: rec.seats, frames: rec.frames, longest: Math.round(rec.longest), slow: rec.slow }); return }
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    // the shortest way (4 ways) from a tile of map `where` to another, or to
    // the nearest one walked to at depth `to.d`, as (a, d) of region n; not
    // through what `shut(a, d)` says yes to
    const way = (n, where, from, to, cap = 400, shut = null) => {
      const m = mapOf(where), seen = new Map([[`${from.x},${from.y}`, null]]), q = [from]
      for (let h = 0; h < q.length && seen.size < 200000; h++) {
        const c = q[h]
        if (to.d !== undefined ? adOf(n, c.x, c.y, where).d === to.d : c.x === to.x && c.y === to.y) {
          const out = []
          for (let key = `${c.x},${c.y}`; key; key = seen.get(key)) { const [x, y] = key.split(',').map(Number); out.push(adOf(n, x, y, where)) }
          return out.reverse()
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = c.x + dx, y = c.y + dy, key = `${x},${y}`
          if (seen.has(key) || !walkable(where, x, y) || Math.abs(x - from.x) + Math.abs(y - from.y) > cap) continue
          if (shut) { const c = adOf(n, x, y, where); if (shut(c.a, c.d)) continue }
          seen.set(key, `${c.x},${c.y}`); q.push({ x, y })
        }
      }
      return null
    }
    window.__kw = { T, mapOf, tileOf, adOf, walkable, onRow, followers, put, walk, way }
    // The game's own frames (game.js gameLoop, which asks for the next frame
    // each frame): when each began, the time since the one before, how long
    // its update and drawing took, and the map he was on after it. While
    // window.__haste is set (marsh-walk.mjs) the clock it is handed runs so
    // many times as fast.
    if (!window.__loop) {
      const raf = window.requestAnimationFrame.bind(window), L = window.__loop = []
      let last = 0, clock = 0, ahead = 0
      // (in the bundle the names are shortened: there it is known by the pacer it asks)
      let loop = null
      const isLoop = cb => cb === loop || (!loop && (cb.name === 'gameLoop' || /\.due\(/.test(String(cb))) && !!(loop = cb))
      window.requestAnimationFrame = cb => !isLoop(cb) ? raf(cb) : raf(t => {
        const s = performance.now()
        ahead += (t - (clock || t)) * ((window.__haste ?? 1) - 1); clock = t
        try { cb(t + ahead) } finally {
          L.push({ s, dt: last ? s - last : 0, work: performance.now() - s, where: window.__dc.pocket?.where })
          last = s
          if (L.length > 900) L.splice(0, 300)
        }
      })
    }
  })

  const hero = () => ev(() => { const p = window.__dc.state.player; return { x: p.x, y: p.y, where: window.__dc.pocket.where } })
  const heroAD = n => ev(n => { const k = window.__dc.pocket, p = window.__dc.state.player, w = k.where === 'outside' ? 'outside' : n; return { ...window.__kw.adOf(n, p.x, p.y, w), where: k.where } }, n)
  const put = (x, y) => ev(([x, y]) => window.__kw.put(x, y), [x, y])
  // the lead set down on the walkable tile nearest (a, d) on the map he is on
  const putAD = (n, a, d, dir = 0) => ev(([n, a, d, dir]) => {
    const k = window.__dc.pocket, w = k.where === 'outside' ? 'outside' : n, t = window.__kw.onRow(n, a, d, w, dir)
    if (t) window.__kw.put(t.x, t.y)
    return t
  }, [n, a, d, dir])
  // --web: the frame as the screen shows it, compared here
  let before = null
  const onScreen = async () => decodePng(await page.screenshot({ type: 'png' }))
  const diffScreens = async () => {
    const a = before, p = a.pixels, q = (await onScreen()).pixels
    let n = 0, raw = 0
    const tiles = new Map(), out = new Uint8Array(p.length)
    for (let i = 0; i < p.length; i += 4) {
      const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]), hit = d > 24
      out[i] = hit ? 255 : d ? 0 : p[i] >> 2; out[i + 1] = hit ? 0 : d ? 255 : p[i + 1] >> 2; out[i + 2] = hit ? 255 : d ? 0 : p[i + 2] >> 2; out[i + 3] = 255
      if (!d) continue
      raw++
      if (hit) n++
      const k = `${Math.floor((i / 4 % a.width) / (32 * RATIO))},${Math.floor(i / 4 / a.width / (32 * RATIO))}`
      tiles.set(k, (tiles.get(k) ?? 0) + 1)
    }
    const url = (w, h, px) => 'data:image/png;base64,' + encodePng(w, h, px).toString('base64')
    await ev(([where, pics]) => { window.__diffTiles = where; window.__diffPics = pics }, [
      [...tiles].sort((p, q) => q[1] - p[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(' '),
      raw ? { diff: url(a.width, a.height, out), before: url(a.width, a.height, p) } : null])
    return { n, raw, share: n / (p.length / 4) }
  }
  const grab = async () => { if (WEB) { before = await onScreen(); return } await ev(() => {
    const c = window.__dc.renderer.ctx.canvas
    window.__before = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  }) }
  const diff = () => WEB ? diffScreens() : ev(() => {
    const c = window.__dc.renderer.ctx.canvas, a = window.__before
    const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    // n: pixels whose RGB differ by over 24 in sum; raw: pixels with any
    // difference at all, alpha too (the spec's number: 0)
    let n = 0, raw = 0
    const tiles = new Map()
    const any = i => a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]
    const big = i => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24
    for (let i = 0; i < a.length; i += 4) if (any(i)) {
      raw++
      if (big(i)) n++
      const k = `${Math.floor((i / 4 % c.width) / 32)},${Math.floor(i / 4 / c.width / 32)}`
      tiles.set(k, (tiles.get(k) ?? 0) + 1)
    }
    window.__diffTiles = [...tiles].sort((p, q) => q[1] - p[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(' ')
    if (raw) {
      // the two frames and the changed pixels, for the report (magenta: over
      // 24; green: any smaller difference)
      const out = document.createElement('canvas'); out.width = c.width; out.height = c.height
      const o = out.getContext('2d'), img = o.createImageData(c.width, c.height)
      for (let i = 0; i < a.length; i += 4) {
        const hit = big(i), low = !hit && any(i)
        img.data[i] = hit ? 255 : low ? 0 : a[i] >> 2; img.data[i + 1] = hit ? 0 : low ? 255 : a[i + 1] >> 2; img.data[i + 2] = hit ? 255 : low ? 0 : a[i + 2] >> 2; img.data[i + 3] = 255
      }
      o.putImageData(img, 0, 0)
      const before = document.createElement('canvas'); before.width = c.width; before.height = c.height
      before.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a), c.width, c.height), 0, 0)
      window.__diffPics = { diff: out.toDataURL('image/png'), before: before.toDataURL('image/png') }
    } else window.__diffPics = null
    return { n, raw, share: n / (a.length / 4) }
  })
  // wait until the party stands still (the followers catch up after a placed
  // step, ten tiles and more where a wall's foot springs aside), 8 s at most:
  // one still moving at the switch shows in the share of pixels that differ
  const settle = async (most = 8000) => {
    const t0 = Date.now()
    const spots = () => ev(() => { const s = window.__dc.state; return JSON.stringify(Object.values(s.party?.members ?? { p: s.player }).map(b => [Math.round(b.px), Math.round(b.py), b.swayAmp ? 1 : 0])) })
    let last = await spots(), still = 0
    for (const until = Date.now() + most; Date.now() < until && still < 4;) { await sleep(100); const now = await spots(); still = now === last ? still + 1 : 0; last = now }
    spent.settle += Date.now() - t0
  }
  // step the lead four tiles at a time along depth (a kept, the nearest
  // walkable tile at each depth) from where he stands to depth d1, seeing as
  // he goes; true if the maps switched on the way (and he stops there)
  const stroll = async (n, a, d1, dir = 0) => {
    const from = await heroAD(n)
    const len = Math.abs(d1 - from.d), s = Math.sign(d1 - from.d)
    for (let k = 4; k <= len + 3; k += 4) {
      const d = from.d + s * Math.min(k, len)
      const where = await ev(([n, a, d, dir]) => new Promise(r => {
        const k = window.__dc.pocket, w = k.where === 'outside' ? 'outside' : n, t = window.__kw.onRow(n, a, d, w, dir)
        if (t) window.__kw.put(t.x, t.y)
        requestAnimationFrame(() => requestAnimationFrame(() => r(k.where)))
      }), [n, a, d, dir])
      if (where !== from.where) return true
    }
    return false
  }
  // The switch held back: every region's lines moved out of reach for a
  // moment (tickMouth reads them), so the frame before is drawn from the tile
  // that switches; then they are let go.
  const hold = on => ev(on => {
    for (const R of Object.values(window.__dc.pocket.regions)) {
      const T = R.topology
      if (on) { T.__lines = T.lines; T.lines = { out: -1e9, in: 1e9 } }
      else T.lines = T.__lines
    }
  }, on)
  const seams = []
  // The party's pose, each body against the lead (the same across a switch,
  // which moves every place by the offset), its facing and its walk's tilt
  // (walk.js: a body that has just stopped settles upright over a few frames).
  // One read of a switch. A body still walking when the frame before is
  // grabbed changes pixels that are not the switch's: the read is then made
  // again (twice at most), the party walked back over the lines first. A body
  // that stood still up to the switch and moves after it is the switch's.
  // A switch frame over the limit is read again too: the machine's own
  // hiccups (about one frame in a thousand here) do not come twice at the
  // same switch, a stutter of the switch's does; the second one fails.
  const seam = async (name, n, a, d, want, dir = 0, picture = true) => {
    const slow = []
    for (let attempt = 1; ; attempt++) {
      const r = await seamOnce(name, n, a, d, want, dir, attempt)
      const moved = r && r.raw !== 0 && r.movedBefore, late = r && r.t.n > 0 && r.t.sw > r.t.usual * 2 + r.t.vsync
      if (late) slow.push(r.t.sw)
      if (!r || attempt === 3 || (!moved && (!late || slow.length === 2))) return finish(r, name, n, want, attempt, picture, slow)
      console.log(moved ? `     ${name}: ${r.raw} px (${r.px} over 24), but a body was still moving before the switch (poses ${r.poses}): read again`
        : `     ${name}: the switch frame took ${r.t.sw} ms (usual ${r.t.usual}; the game's own work ${r.t.work} ms; around it ${r.t.all}): read again`)
      const L = await ev(n => window.__kw.T(n).lines, n)
      if (want === 'outside') { await stroll(n, a, L.in + 1, dir); await stroll(n, a, L.out + 1, dir) }
      else { await stroll(n, a, L.out - 1, dir); await stroll(n, a, L.in - 1, dir) }
    }
  }
  // The day clock held still for a read (the save's clock made a fixed
  // value: game.js advanceClock's write is dropped): at dusk and dawn the
  // night wash moves a level every few frames, which changes most pixels of
  // the view by one or two without any switch, so a raw count must be read
  // at one time of day. Let go at the end of the read; the day goes on from there.
  const pinClock = on => ev(on => {
    const sv = window.__dc.save
    if (!sv) return null
    if (on) { const c = sv.clock; Object.defineProperty(sv, 'clock', { get: () => c, set: () => {}, configurable: true, enumerable: true }); return c }
    const c = sv.clock; delete sv.clock; sv.clock = c; return c
  }, on)
  // And the water's (systems/wade.js), for the read alone: the strand's surf comes in within sight of its line, and
  // whoever stands in the shallows has a ring round them now and then (none is drawn meanwhile).
  const pinSea = on => ev(on => {
    const sea = window.__dc.state.water
    if (!sea) return
    const { t } = sea, fix = (key, get) => Object.defineProperty(sea, key, { get, set: () => {}, configurable: true, enumerable: true })
    if (on) { fix('t', () => t); fix('rings', () => []); fix('drops', () => []) }
    else { for (const key of ['t', 'rings', 'drops']) delete sea[key]; Object.assign(sea, { t, rings: [], drops: [] }) }
  }, on)
  const seamOnce = async (name, n, a, d, want, dir, attempt) => {
    await pinClock(true); await pinSea(true)
    try { return await readSeam(name, n, a, d, want, dir, attempt) } finally { await pinSea(false); await pinClock(false) }
  }
  const readSeam = async (name, n, a, d, want, dir, attempt) => {
    await hold(true)
    const to = await putAD(n, a, d, dir)
    if (!to) { await hold(false); check(false, `${name}: a walkable tile at depth ${d} by ${a}`); return null }
    await sleep(150)
    await settle()
    await frames(3)
    await grab()
    await ev(() => {
      window.__grabAt = performance.now()
      // (each seam's loop writes only its own list, and stops when another starts)
      const pose = () => { const s = window.__dc.state, p = s.player; return JSON.stringify(Object.values(s.party?.members ?? { p }).map(b => [+(b.px - p.px).toFixed(1), +(b.py - p.py).toFixed(1), b.facing, +(Math.sin(b.walkPhase ?? 0) * (b.swayAmp ?? 0)).toFixed(2)])) }
      const ft = window.__ft = []
      window.__pose0 = pose()
      let last = performance.now()
      const f = t => { ft.push([t - last, window.__dc.pocket.where, pose()]); last = t; if (ft.length < 300 && window.__ft === ft) requestAnimationFrame(f) }
      requestAnimationFrame(f)
    })
    await frames(4)
    if (PROF) await PROF.send('Profiler.start')
    await hold(false)
    for (let i = 0; i < 40 && (await hero()).where !== want; i++) await frames(1)
    await frames(3)
    if (PROF) fs.writeFileSync(path.join(SHOTS, `kaleva-${name}-read${attempt}.cpuprofile`), JSON.stringify((await PROF.send('Profiler.stop')).profile))
    const { n: px, raw, share } = await diff()
    if (WEB) await seamLines(page, name)
    const save = async tag => {
      const pics = await ev(() => window.__diffPics)
      for (const [k, url] of Object.entries(pics ?? {})) fs.writeFileSync(path.join(SHOTS, `kaleva-${name}-read${attempt}-${tag}${k}.png`), Buffer.from(url.split(',')[1], 'base64'))
    }
    if (raw > 0) await save('')
    // The switch frame, from the game's own frames: the frame that swapped
    // the maps (the first on the other map) is followed by the two intervals
    // its work and the arrived map's first drawing lengthen: the longer of
    // them against the usual frame, the median interval of the game's frames
    // in the 1.5 s before the frame before was grabbed (the party standing
    // there, held short of the switch). And the work itself (update and
    // drawing), the switch frame's and the next one's against the median.
    // And whether a body moved before the switch, or only from it on.
    const t = await ev(want => {
      const all = window.__ft, i0 = all.findIndex(f => f[1] === want), p0 = window.__pose0
      const before = (i0 < 0 ? all : all.slice(0, i0)).map(f => f[2]), after = i0 < 0 ? [] : all.slice(i0).map(f => f[2])
      const L = window.__loop, g = window.__grabAt, med = xs => { const s = [...xs].sort((p, q) => p - q); return s[s.length >> 1] ?? -1 }
      const base = L.filter(f => f.s >= g - 1500 && f.s < g), i = L.findIndex(f => f.s > g && f.where === want)
      const sw = i < 0 ? -1 : Math.max(L[i + 1]?.dt ?? 0, L[i + 2]?.dt ?? 0), work = i < 0 ? -1 : Math.max(L[i].work, L[i + 1]?.work ?? 0)
      const r = v => Math.round(v)
      const around = i < 0 ? '' : L.slice(Math.max(0, i - 3), i + 6).map((f, k, a) => { const j = Math.max(0, i - 3) + k; return (j === i + 1 ? '[' : '') + r(f.dt) + (j === i + 2 ? ']' : '') }).join(' ')
      const usual = med(base.map(f => f.dt))
      // one vsync: the shortest of the game's frames before, held to 14..20 ms
      // (1000 / 60 when there were none to measure)
      const vsync = base.length ? Math.min(20, Math.max(14, Math.min(...base.map(f => f.dt)))) : 1000 / 60
      return { sw: r(sw), usual: r(usual), vsync: +vsync.toFixed(1), longest: r(Math.max(...base.map(f => f.dt))), n: base.length, over: base.filter(f => Math.round(f.dt) > Math.round(usual) * 2 + 2).length, work: +work.toFixed(1), usualWork: +med(base.map(f => f.work)).toFixed(1),
        all: around, movedBefore: before.some(q => q !== p0), movedAfter: after.some(q => q !== p0), poses: [p0, ...new Set([...before, ...after])].join(' ') }
    }, want)
    const where = raw > 0 ? await ev(() => window.__diffTiles) : ''
    // and baked afresh from the arrived map: every chunk dropped, the view
    // baked again from its cells and its scenery offset (mouthSceneryAt), the
    // frame before against it (the kept chunks above were baked on the map
    // left: this is what a later bake draws, the tufts and flowers too)
    await ev(() => window.__dc.renderer.tileLayer.chunks.clear())
    await frames(6)
    const fresh = await diff()
    if (fresh.raw > 0) await save('rebaked-')
    const rebakedWhere = fresh.raw > 0 ? await ev(() => window.__diffTiles) : ''
    return { to, px, raw, share, t, where, fresh, rebakedWhere, movedBefore: t.movedBefore, movedAfter: t.movedAfter, poses: t.poses }
  }
  const finish = async (r, name, n, want, attempt, picture, slow) => {
    if (!r) return null
    const { to, px, raw, share, t, where, fresh, rebakedWhere } = r
    const h = await hero(), ad = await heroAD(n)
    if (picture) await shot(name)
    const pct = (share * 100).toFixed(2)
    const measured = t.n > 0 && t.usual > 0
    seams.push({ name, region: n, way: want === 'outside' ? 'out' : 'in', px, raw, rebaked: fresh.n, rebakedRaw: fresh.raw, pct, sw: t.sw, usual: t.usual, vsync: t.vsync, edge: measured && t.sw > t.usual * 2 && t.sw <= t.usual * 2 + t.vsync, longest: t.longest, over: t.over, n: t.n, work: t.work, usualWork: t.usualWork, attempt, slow })
    console.log(`     ${name}: ${raw} pixels differ at all, ${px} by over 24 (${pct} %); baked afresh ${fresh.raw} at all, ${fresh.n} over 24; the game's frames ${t.all} ms (the switch's two in brackets; usual ${t.usual}, longest ${t.longest} of ${t.n} before, ${t.over} of them over twice the usual); work ${t.work} ms (usual ${t.usualWork}); hero at ${h.x},${h.y} ${h.where} (a ${ad.a}, d ${ad.d})` +
      (attempt > 1 ? `; read ${attempt} times` : '') + (raw > 0 ? `; where (canvas tile:pixels): ${where}; a body moved ${r.movedBefore ? 'before the switch' : r.movedAfter ? 'only from the switch on' : 'never'} (poses ${r.poses})` : '') + (fresh.n > 0 ? '; rebaked: ' + rebakedWhere : ''))
    check(h.where === want, `${name}: the maps switched (${want})`)
    check(ad.a === to.a && ad.d === to.d, `${name}: he stands where he stood, at a ${to.a}, d ${to.d}`, `a ${ad.a}, d ${ad.d}`)
    check(px === 0, `${name}: nothing on screen changes at the switch (over 24)`, `${px} px, ${pct} %`)
    check(raw === 0, `${name}: not a pixel differs at all at the switch`, `${raw} px`)
    check(fresh.n === 0, `${name}: nor once the view is baked afresh on the map arrived at`, `${fresh.n} px (${fresh.raw} at all)`)
    check(measured, `${name}: the game's frames before the switch were measured`, `${t.n} frames, usual ${t.usual} ms`)
    if (measured) check(t.sw >= 0 && t.sw <= t.usual * 2 + t.vsync, `${name}: no stutter at the switch (a usual frame here: ${t.usual} ms, a vsync ${t.vsync})`, `${t.sw} ms`)
    if (measured && t.sw > t.usual * 2 && t.sw <= t.usual * 2 + t.vsync) console.log(`     ${name}: at the edge: the switch frame ${t.sw} ms is over twice the usual ${t.usual} ms, within one vsync (${t.vsync} ms) of it`)
    return h
  }
  // a shot after a placed step, the party given a moment to come up
  const look = async (name, ms = 300) => { await sleep(ms); await frames(2); await shot(name) }

  console.log('     window: ' + await ev(() => `${innerWidth}x${innerHeight}`))
  const bare = await ev(() => {
    const k = window.__dc.pocket, have = window.__dc.sprites, miss = new Set()
    for (const m of [k.outside, ...Object.values(k.regions)]) for (const row of m.map) for (const c of row)
      for (const n of [c.skin, c.overlay, c.deco, c.lies]) if (n && !have[n]) miss.add(n)
    return [...miss]
  })
  check(bare.length === 0, 'every tile of the four maps has its picture', bare.slice(0, 8).join(' '))
  await sleep(500)
  await shot('0-spawn')
  noErrors('on arrival')

  // A tree in region n's mouth, felled from the map he stands on (by the
  // game's own lumber.js harvest, as a swing that fells it calls it): the
  // tree at depths [d0, d1] whose cells, once open, save the longest way
  // round; he is set down at depth `stand` beside it first. Returns its cells
  // as (a, d) and the path grids' answer on every map holding them.
  const fellIn = (n, d0, d1, stand) => ev(async ([n, d0, d1, stand]) => {
    const L = await import(new URL('systems/lumber.js', location.href).href)
    const { passable } = await import(new URL('systems/nav.js', location.href).href)
    const k = window.__dc.pocket, W = window.__kw, T = W.T(n), where = k.where === 'outside' ? 'outside' : n, m = W.mapOf(where)
    const mid = (T.mouth.a0 + T.mouth.a1) >> 1
    const found = []
    for (let d = d0; d <= d1; d++) for (let a = T.body.a0 + 3; a <= T.body.a1 - 3; a++) {
      const t = W.tileOf(n, a, d, where), tr = L.resolveTree(m, t.x, t.y), deep = T.cell(a, d)
      if (T.taken(deep.x, deep.y)) continue
      if (!tr || tr.x !== t.x || tr.y !== t.y) continue
      const cells = [{ x: t.x, y: t.y }]
      if (tr.def.cells === 2 && /_top$/.test(m[t.y - 1]?.[t.x]?.overlay ?? '')) cells.push({ x: t.x, y: t.y - 1 })
      const ads = cells.map(c => W.adOf(n, c.x, c.y, where)), lo = Math.min(...ads.map(c => c.d)), hi = Math.max(...ads.map(c => c.d))
      const A = W.tileOf(n, a, lo - 1, where), B = W.tileOf(n, a, hi + 1, where)
      if (!W.walkable(where, A.x, A.y) || !W.walkable(where, B.x, B.y)) continue
      const round = W.way(n, where, A, B, 40)
      const save = (round ? round.length - 1 : 99) - (hi - lo + 2)
      const score = save * 1000 - Math.abs(a - mid)
      found.push({ score, save, a, lo, hi, cells, ads, A, B })
    }
    // (the best of those whose two sides both lead on, or nobody walks through it)
    const best = found.sort((p, q) => q.score - p.score).find(f => W.way(n, where, f.A, { d: f.lo - 8 }, 80) && W.way(n, where, f.B, { d: f.hi + 10 }, 80))
    if (!best) return null
    const t = best.cells[0], at = W.onRow(n, best.a, stand, where)
    if (at) W.put(at.x, at.y)
    for (let i = 0; i < 9; i++) if (L.harvest(m, t.x, t.y, { chop: 1 }).felled) break
    const maps = [['outside', k.outside.map, null], ...Object.entries(k.regions).map(([name, R]) => [name, R.map, R])]
    const grids = []
    for (const c of best.cells) {
      const cell = m[c.y][c.x], o = where === 'outside' ? { X: c.x, Y: c.y } : T.toOutside(c.x, c.y)
      for (const [name, mm, R] of maps) {
        const p = R ? R.topology.toDeep(o.X, o.Y) : { x: o.X, y: o.Y }
        if (mm[p.y]?.[p.x] !== cell) continue
        grids.push(`${name} ${passable(mm._nav, p.x, p.y) ? 'open' : 'SHUT'}${mm._navWard && mm._navWard !== mm._nav ? '/' + (passable(mm._navWard, p.x, p.y) ? 'open' : 'SHUT') : ''}`)
      }
    }
    return { a: best.a, lo: best.lo, hi: best.hi, save: best.save, ads: best.ads, stump: m[t.y][t.x].overlay, open: best.cells.every(c => m[c.y][c.x].tile === 1), grids, map: where }
  }, [n, d0, d1, stand])

  // The lead walks from depth `from` through the felled cells to depth `to`
  // (crossing a line on the way), and on for 3 s while the helpers catch up;
  // whether a helper stood on a felled cell.
  const walkThrough = async (n, F, from, to) => {
    const path = await ev(([n, F, from, to]) => {
      const W = window.__kw, k = window.__dc.pocket, where = 'outside'
      // (the way is laid on the outside's cells: all of it lies in the zone, one object on both maps)
      const first = from < to ? F.ads.reduce((p, q) => q.d < p.d ? q : p) : F.ads.reduce((p, q) => q.d > p.d ? q : p)
      const c = W.tileOf(n, first.a, first.d, where)
      const p1 = W.way(n, where, c, { d: from }, 80), p2 = W.way(n, where, c, { d: to }, 80)
      return p1 && p2 ? [...p1.reverse(), ...p2.slice(1)] : null
    }, [n, F, from, to])
    if (!path) return null
    const start = path[0]
    await putAD(n, start.a, start.d); await settle(1200)
    const r = await ev(([n, path]) => window.__kw.walk(n, path), [n, path])
    // on, standing 2 s, while they come up
    const tail = await ev(([n, path]) => window.__kw.walk(n, Array(Math.round(2 * 120 / 32)).fill(path[path.length - 1])), [n, path])
    const keys = new Set(F.ads.map(c => `${c.a},${c.d}`))
    const took = r.tiles.map((ts, i) => ts.some(t => keys.has(t)) || tail.tiles[i].some(t => keys.has(t)))
    return { steps: path.length, took, seats: r.seats, far: r.far.map(v => v.toFixed(1)) }
  }

  // The thickest wood of region n's deep off the chain (a 24-tile square
  // whose middle is 20 or more from every leg of the chain, the place and the
  // finds, the mouth's too past d 24), and the 60-tile way through it with the
  // most growth beside it, kept 2 past the in line (no switch on the way).
  const woodsWay = n => ev(n => {
    const k = window.__dc.pocket, R = k.regions[n], T = R.topology, m = R.map, W = R.w, H = R.h
    const grows = c => c.tile !== 1 && /tree|bush/.test(c.overlay ?? '')
    const S = new Int32Array((W + 1) * (H + 1))
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) S[(y + 1) * (W + 1) + x + 1] = (grows(m[y][x]) ? 1 : 0) + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x]
    const sum = (x0, y0, x1, y1) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]
    const xy = p => T.cell(p.a, p.d), laid = R.laid
    const pts = [...laid.marks, laid.place].map(p => p.a != null ? xy(p) : p)
    const legs = pts.slice(1).map((q, i) => [pts[i], q])
    legs.push([T.cell((T.mouth.a0 + T.mouth.a1) >> 1, 0), pts[0]])
    for (const f of [...R.finds, { x: R.place.x, y: R.place.y }]) legs.push([f, f])
    const off = (x, y) => {
      let best = Infinity
      for (const [p, q] of legs) {
        const vx = q.x - p.x, vy = q.y - p.y, L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((x - p.x) * vx + (y - p.y) * vy) / L2)) : 0
        best = Math.min(best, Math.hypot(x - p.x - t * vx, y - p.y - t * vy))
      }
      return best
    }
    let best = null
    for (let y = 16; y + 24 < H - 16; y += 6) for (let x = 16; x + 24 < W - 16; x += 6) {
      const cx = x + 12, cy = y + 12
      if (T.adOf(cx, cy).d < T.lines.in + 14 || off(cx, cy) < 20) continue
      const g = sum(x, y, x + 24, y + 24)
      if (!best || g > best.g) best = { g, cx, cy }
    }
    if (!best) return null
    // from the walkable tile nearest the middle, every tile 60 steps away; the way with the most growth beside it
    let s0 = null
    for (let r = 0; r < 12 && !s0; r++) for (let j = -r; j <= r && !s0; j++) for (let i = -r; i <= r && !s0; i++)
      if (Math.max(Math.abs(i), Math.abs(j)) === r && m[best.cy + j]?.[best.cx + i]?.tile === 1) s0 = { x: best.cx + i, y: best.cy + j }
    if (!s0) return null
    const prev = new Map([[s0.y * W + s0.x, -1]]), dist = new Map([[s0.y * W + s0.x, 0]]), q = [s0.y * W + s0.x], ends = []
    for (let h = 0; h < q.length; h++) {
      const c = q[h], dc = dist.get(c)
      if (dc === 60) { ends.push(c); continue }
      const x = c % W, y = (c - x) / W
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, nk = ny * W + nx
        if (dist.has(nk) || m[ny]?.[nx]?.tile !== 1 || T.adOf(nx, ny).d < T.lines.in + 2) continue
        dist.set(nk, dc + 1); prev.set(nk, c); q.push(nk)
      }
    }
    let pick = null
    for (const e of ends) {
      const p = []
      for (let c = e; c !== -1; c = prev.get(c)) p.push(c)
      let g = 0
      for (const c of p) { const x = c % W, y = (c - x) / W; g += sum(Math.max(0, x - 1), Math.max(0, y - 1), Math.min(W, x + 2), Math.min(H, y + 2)) }
      if (!pick || g > pick.g) pick = { g, p }
    }
    if (!pick) return { share: best.g / 576, reach: Math.max(...dist.values()) }
    const path = pick.p.reverse().map(c => T.adOf(c % W, Math.floor(c / W)))
    return { share: best.g / 576, at: { x: best.cx, y: best.cy, ...T.adOf(best.cx, best.cy) }, path, beside: pick.g / pick.p.length }
  }, n)

  // --passes. Whether he sees the country ahead yet is the plan's to say
  // (plan.js): a dozen tiles of its open ground among those he lights
  // (14 off, 10 up and down at 1024 x 693).
  const walkPasses = async () => {
    const n = 'mountain', T = kalevaMouth(n), plan = makePlan(MOUNTAIN_PLAN, T, loadMonuments())
    const tile = ({ a, d }) => { const c = T.cell(a, d); return plan.tileOf(c.x, c.y) }
    const country = p => plan.at(...tile(p)).kind, open = p => plan.kind(...tile(p), null, 0, 0, 0) !== 'mass'
    const sees = (p, kind) => {
      let k = 0
      for (let j = -10; j <= 10; j++) for (let i = -14; i <= 14; i++) { const q = { a: p.a + i, d: p.d + j }; if (Math.hypot(i, j) <= 14 && country(q) === kind && open(q)) k++ }
      return k >= 12
    }
    const post = await ev(n => window.__dc.pocket.outside.posts[n], n), mid = (T.mouth.a0 + T.mouth.a1) >> 1
    await put(post.x, post.y); await frames(3); await stroll(n, mid, T.lines.in + 4)
    check((await hero()).where === n, 'in the mountain')
    for (const [i, { name, line, x0, x1, from, to }] of PASSES.entries()) {
      const at = [from[0], to].map(([a, d]) => T.cell(a, d))
      const way = await ev(([n, at, line, x0, x1, wall]) => {
        const W = window.__kw, m = W.mapOf(n)
        const near = c => { for (let r = 0; r < 9; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && m[c.y + j]?.[c.x + i]?.tile === 1) return { x: c.x + i, y: c.y + j }; return null }
        const [A, B] = at.map(near)
        return A && B && W.way(n, n, A, B, 400, (a, d) => Math.abs(d - line) <= wall && (a < x0 || a > x1))
      }, [n, at, line, x0, x1, WALL])
      if (!way) { check(false, `${name}: a way through it`); continue }
      // (stone lies on both sides of the last range: there the shot is taken on its line)
      const behind = country({ a: from[0][0], d: from[0][1] }), ahead = country({ a: to[0], d: to[1] })
      const k = Math.max(1, way.findIndex(p => ahead === behind ? p.d >= line : sees(p, ahead))), file = `pass-${i + 1}-${name.replace(/^the |'s|pass( at)?/g, '').trim()}`
      const on = path => ev(([n, path]) => window.__kw.walk(n, path), [n, path])
      await putAD(n, way[0].a, way[0].d); await sleep(300); await settle(3000)
      const r1 = await on(way.slice(0, k + 1))
      await shot(`${file}-ahead`)
      const r2 = await on(way.slice(k))
      const end = await ev(() => { const s = window.__dc.state, p = s.player; return window.__kw.followers().map(b => +(Math.hypot(b.px - p.px, b.py - p.py) / 32).toFixed(1)) })
      await shot(`${file}-through`)
      const ad = await heroAD(n), last = way.at(-1), r = { frames: r1.frames + r2.frames, longest: Math.max(r1.longest, r2.longest), slow: r1.slow + r2.slow, seats: r1.seats.map((v, j) => v + r2.seats[j]) }
      check(ad.a === last.a && ad.d === last.d && ad.where === n, `${name}: walked, ${behind} to ${ahead}`, `${way.length - 1} steps, the country ahead ${ahead === behind ? 'the same' : `in sight after ${k}`}; helpers ${end.join(', ')} tiles behind at the end, set down ${r.seats.join(', ')} times; longest frame ${r.longest} ms, ${r.slow} of ${r.frames} over 50${end.some(v => v > 12) ? ' — REPORTED: a helper more than 12 tiles behind' : ''}`)
      noErrors(`in ${name}`)
    }
  }

  // --round (round.mjs: the ways, found in Node on the same stored land)
  const walkRound = async () => {
    for (const { n, legs } of waysRound()) {
      let changed = null, steps = 0, far = 0, seats = 0
      await put(...Object.values(await ev(([n, p]) => { const t = window.__kw.tileOf(n, p.a, p.d, 'outside'); return { x: t.x, y: t.y } }, [n, legs[0].path[0]]))); await sleep(300); await settle(3000)
      for (const { side, path } of legs) {
        const r = await ev(([n, path]) => window.__kw.walk(n, path, 320), [n, path]), h = await hero()
        steps += path.length - 1; far = Math.max(far, ...r.far); seats += r.seats.reduce((a, b) => a + b, 0)
        if (h.where !== 'outside') { changed = `${h.where}, ${side}`; break }
        await shot(`round-${n}-${side}`)
      }
      check(!changed, `${n}: once round it on the outside map, and never on the other`, changed ?? `${steps} steps; a helper ${far.toFixed(1)} tiles off at the most, set down ${seats} times`)
      noErrors(`round the ${n}`)
    }
  }

  const fells = [], woods = []
  const stamp = what => phases.push(`${what} ${((Date.now() - T0) / 1000).toFixed(0)}`)
  if (ROUND_ONLY) await walkRound()
  if (PASSES_ONLY) await walkPasses()
  if (MARSH_ONLY) await walkMarsh({ page, ev, put, hero, seam, pinClock, settle, sleep, look, shot, check, noErrors, stamp })
  if (STRAND_ONLY) await walkStrand({ page, ev, put, hero, seam, pinClock, settle, sleep, look, shot, check, noErrors, stamp, night: NIGHT, slow: SLOW })
  if (BOWL_ONLY) await walkBowl({ page, ev, put, stroll, hero, settle, sleep, shot, check, noErrors, stamp })
  for (const n of REGIONS) {
    const S = await ev(n => {
      const k = window.__dc.pocket, R = k.regions[n], T = R.topology
      return { post: k.outside.posts[n], mouth: T.mouth, body: T.body, lines: T.lines, laid: R.laid, place: R.place, finds: R.finds, offset: T.offset }
    }, n)
    stamp(n)
    const { length } = S.mouth, { a0, a1 } = S.body, mid = (S.mouth.a0 + S.mouth.a1) >> 1, { in: IN, out: OUT } = S.lines
    console.log(`     ${n} (at ${((Date.now() - T0) / 1000).toFixed(0)} s): post ${S.post.x},${S.post.y}; on the outside a ${a0}..${a1}; its entrance ${length} deep; lines out ${OUT}, in ${IN}; offset ${S.offset.dx},${S.offset.dy}`)
    if ((await hero()).where !== 'outside') check(false, `${n}: he starts on the outside`)
    await put(S.post.x, S.post.y); await sleep(500)
    await look(`${n}-0-post`)
    // up the trail to the line: no switch before it
    const postAD = await heroAD(n)
    check(await stroll(n, postAD.a, IN - 1) === false && (await hero()).where === 'outside', `${n}: no switch before the in line (from d ${postAD.d} to ${IN - 1})`)
    await seam(`${n}-1-in`, n, mid, IN, n)
    // 20 tiles on, and back to the out line: no switch between the lines
    check(await stroll(n, mid, IN + 20) === false, `${n}: 20 tiles on, still the deep`)
    check(await stroll(n, mid, OUT + 1) === false && (await hero()).where === n, `${n}: back to d ${OUT + 1}, still the deep`)
    await seam(`${n}-2-out`, n, mid, OUT, 'outside')
    check(await stroll(n, mid, IN - 1) === false && (await hero()).where === 'outside', `${n}: back up to d ${IN - 1}, still the outside`)
    await seam(`${n}-3-in-again`, n, mid, IN, n, 0, false)
    noErrors(`at the ${n}'s switches`)

    stamp(`${n} walls`)
    // each side of the way in: along it in the deep, out beside it and in again
    for (const [w, a, dir] of [['w', a0, 1], ['e', a1, -1]]) {
      await putAD(n, a, IN + 3, dir); await look(`${n}-wall-${w}-1-deep-by-line`)
      await stroll(n, a, length >> 1, dir); await look(`${n}-wall-${w}-2-deep-middle`)
      await stroll(n, a, length + 4, dir); await look(`${n}-wall-${w}-3-deep-opens`)
      check(await stroll(n, a, OUT + 1, dir) === false && (await hero()).where === n, `${n}: along the ${w} wall back to d ${OUT + 1}, still the deep`)
      await seam(`${n}-wall-${w}-out`, n, a, OUT, 'outside', dir, false)
      await putAD(n, a, 3, dir); await look(`${n}-wall-${w}-4-outside`)
      check(await stroll(n, a, IN - 1, dir) === false && (await hero()).where === 'outside', `${n}: along the ${w} wall on the outside to d ${IN - 1}, no switch`)
      await seam(`${n}-wall-${w}-in`, n, a, IN, n, dir, false)
    }
    noErrors(`along the ${n}'s walls`)

    stamp(`${n} felling`)
    if (n === 'mountain' && !WEB) {
      // felled from the outside (he stands short of the in line), walked in the deep
      await stroll(n, mid, OUT - 3); await stroll(n, mid, IN - 1)
      check((await hero()).where === 'outside', `${n}: on the outside to fell`)
      const F1 = await fellIn(n, IN, IN + 20, IN - 1)
      if (!F1) check(false, `${n}: a tree at d ${IN}..${IN + 20} in the mouth`)
      else {
        console.log(`     felled from the ${F1.map}: ${F1.stump} at a ${F1.a}, d ${F1.lo}..${F1.hi} (opens a way ${F1.save} steps shorter); path grids: ${F1.grids.join(', ')}`)
        check(F1.open && F1.grids.length >= 2 && F1.grids.every(g => !/SHUT/.test(g)), `${n}: the felled tree's cells open on every map holding them`, F1.grids.join(', '))
        await look(`${n}-fell-1-from-outside`, 800)
        const from = Math.min(F1.lo - 8, OUT), W1 = await walkThrough(n, F1, from, F1.hi + 10)
        const where = (await hero()).where
        await look(`${n}-fell-2-walked-in-deep`, 800)
        console.log(`     walked through it from d ${from} to ${F1.hi + 10}: ${W1?.steps} steps, now ${where}; a helper on its cells: ${JSON.stringify(W1?.took)}; set down ${JSON.stringify(W1?.seats)}; farthest ${JSON.stringify(W1?.far)} tiles`)
        check(where === n, `${n}: walked through the felled tree into the deep`)
        fells.push({ from: F1.map, walked: where, ...F1, walk: W1 })
      }
      // felled from the deep (he stands between the lines), walked on the outside
      await putAD(n, mid, IN + 4); await stroll(n, mid, OUT + 1)
      check((await hero()).where === n, `${n}: in the deep to fell`)
      const F2 = await fellIn(n, 1, OUT, OUT + 1)
      if (!F2) check(false, `${n}: a tree at d 1..${OUT} in the mouth`)
      else {
        console.log(`     felled from the ${F2.map}: ${F2.stump} at a ${F2.a}, d ${F2.lo}..${F2.hi} (opens a way ${F2.save} steps shorter); path grids: ${F2.grids.join(', ')}`)
        check(F2.open && F2.grids.length >= 2 && F2.grids.every(g => !/SHUT/.test(g)), `${n}: the felled tree's cells open on every map holding them`, F2.grids.join(', '))
        await look(`${n}-fell-3-from-deep`, 800)
        const W2 = await walkThrough(n, F2, F2.hi + 8, F2.lo - 8)
        const where = (await hero()).where
        await look(`${n}-fell-4-walked-on-outside`, 800)
        console.log(`     walked through it from d ${F2.hi + 8} to ${F2.lo - 8}: ${W2?.steps} steps, now ${where}; a helper on its cells: ${JSON.stringify(W2?.took)}; set down ${JSON.stringify(W2?.seats)}; farthest ${JSON.stringify(W2?.far)} tiles`)
        check(where === 'outside', `${n}: walked through the felled tree onto the outside`)
        fells.push({ from: F2.map, walked: where, ...F2, walk: W2 })
      }
      // back into the deep
      await putAD(n, mid, IN - 3); await stroll(n, mid, IN + 3)
      check((await hero()).where === n, `${n}: in the deep again`)
      noErrors(`at the felled trees`)
    }

    stamp(`${n} places`)
    // each landmark, from a little towards the rim, the place and the finds, the readout on
    await ev(() => { window.__dc.pocket.debug = true })
    const near = (x, y) => ev(([x, y]) => {
      const m = window.__dc.state.map
      for (let r = 0; r < 8; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r && m[y + j]?.[x + i]?.tile === 1) return { x: x + i, y: y + j }
      return { x, y }
    }, [x, y])
    const inward = await ev(n => { const T = window.__kw.T(n), a = T.cell(0, 0), b = T.cell(0, 1); return { dx: b.x - a.x, dy: b.y - a.y } }, n)
    for (const [i, m] of S.laid.marks.entries()) {
      const c = await ev(([n, a, d]) => window.__kw.T(n).cell(a, d), [n, m.a, m.d - 5])
      const p = await near(c.x, c.y)
      await put(p.x, p.y); await look(`${n}-${5 + i}-${m.id}`)
    }
    // the place from the middle of its points, 4 towards the rim (off its middle)
    const pts = [{ x: S.place.x, y: S.place.y }, ...(S.place.points ?? [])]
    const mp = await near(Math.round(pts.reduce((s, p) => s + p.x, 0) / pts.length) - 4 * inward.dx, Math.round(pts.reduce((s, p) => s + p.y, 0) / pts.length) - 4 * inward.dy)
    await put(mp.x, mp.y); await look(`${n}-8-place`)
    for (const f of S.finds) {
      const p = await near(f.x - 4 * inward.dx, f.y - 4 * inward.dy)
      await put(p.x, p.y); await look(`${n}-9-find-${f.id}`)
    }
    check((await hero()).where === n, `${n}: still the deep at the place`)
    await ev(() => { window.__dc.pocket.debug = false })
    noErrors(`in the ${n}`)

    stamp(`${n} wood`)
    // 60 tiles through the thickest wood off the chain
    const Wd = n === 'mountain' ? await woodsWay(n) : null
    if (n !== 'mountain') console.log(`     ${n}: no wood to walk through${n === 'marsh' ? ' (its way: --marsh)' : ''}`)
    else if (!Wd?.path) check(false, `${n}: a 60-tile way through its thickest wood`, JSON.stringify(Wd))
    else {
      await putAD(n, Wd.path[0].a, Wd.path[0].d); await settle(1200)
      await look(`${n}-10-wood-start`, 500)
      const r = await ev(([n, path]) => window.__kw.walk(n, path), [n, Wd.path])
      const end = await ev(() => { const s = window.__dc.state, p = s.player; return window.__kw.followers().map(b => +(Math.hypot(b.px - p.px, b.py - p.py) / 32).toFixed(1)) })
      await shot(`${n}-11-wood-end`)
      await sleep(1000)
      const later = await ev(() => { const s = window.__dc.state, p = s.player; return window.__kw.followers().map(b => +(Math.hypot(b.px - p.px, b.py - p.py) / 32).toFixed(1)) })
      woods.push({ n, share: Wd.share, at: Wd.at, beside: Wd.beside, end, later, far: r.far.map(v => +v.toFixed(1)), seats: r.seats })
      console.log(`     ${n}: the wood at a ${Wd.at.a}, d ${Wd.at.d} (${(Wd.share * 100).toFixed(0)} % growth in its 24-tile square; ${Wd.beside.toFixed(1)} growing cells beside each step); 60 tiles walked: helpers ${end.join(', ')} tiles from the lead at its end, ${later.join(', ')} 1 s later; farthest ${r.far.map(v => v.toFixed(1)).join(', ')}; set down ${r.seats.join(', ')} times`)
      check(true, `${n}: the woods walk` + (end.some(v => v > 12) ? ' — REPORTED: a helper more than 12 tiles behind' : ''))
    }
    noErrors(`in the ${n}'s wood`)

    stamp(`${n} out`)
    // back out by the mouth (not read: it was above)
    await putAD(n, mid, IN + 4); await frames(3)
    await stroll(n, mid, -4)
    check((await hero()).where === 'outside', `${n}: out again by the mouth`)
  }

  if (!ONE_THING) {
    stamp('resize')
    // the window resized mid-run, and the mountain's mouth crossed again
    const size = await ev(() => [innerWidth, innerHeight])
    const to = size[0] < 2560 ? [Math.round(size[0] * 1.25), Math.round(size[1] * 1.25)] : [Math.round(size[0] * 0.8), Math.round(size[1] * 0.8)]
    await setSize(page, ...to)
    await sleep(1000)
    const now = await ev(() => [innerWidth, innerHeight, window.__dc.renderer.viewW, window.__dc.renderer.viewH])
    console.log(`     resized: ${size.join('x')} → ${now[0]}x${now[1]} (the renderer's view ${now[2]}x${now[3]})`)
    check(now[0] !== size[0], 'the window was resized')
    {
      const n = 'mountain', S = await ev(n => { const T = window.__kw.T(n); return { mouth: T.mouth, lines: T.lines, post: window.__dc.pocket.outside.posts[n] } }, n)
      const mid = (S.mouth.a0 + S.mouth.a1) >> 1
      await put(S.post.x, S.post.y); await frames(3)
      await stroll(n, mid, S.lines.in - 1)
      await seam('resized-in', n, mid + 5, S.lines.in, n)
      await stroll(n, mid + 5, S.lines.in + 6)
      await stroll(n, mid + 5, S.lines.out + 1)
      await seam('resized-out', n, mid + 5, S.lines.out, 'outside')
    }
    noErrors('after the resize')
  }

  const missing = shotNames.filter(f => !fs.existsSync(f) || fs.statSync(f).size === 0)
  check(missing.length === 0, `every shot written (${shotNames.length})`, missing.join(' '))
  console.log('     switches (name, pixels changed at all and over 24, switch frame ms / usual ms):\n       ' + seams.map(s => `${s.name}: ${s.raw} px at all, ${s.px} over 24 (baked afresh ${s.rebakedRaw} / ${s.rebaked}), ${s.sw} / ${s.usual} ms${s.edge ? ' AT THE EDGE' : ''} (vsync ${s.vsync}; longest before ${s.longest}, ${s.over} of ${s.n} over twice the usual; work ${s.work} / ${s.usualWork} ms)${s.attempt > 1 ? ` (read ${s.attempt} times${s.slow.length ? `; over the limit once: ${s.slow.join(', ')} ms` : ''})` : ''}`).join('\n       '))
  { const edge = seams.filter(x => x.edge); console.log(`     at the edge (over twice the usual, within one vsync of it): ${edge.length} of ${seams.length}${edge.length ? ' (' + edge.map(x => `${x.name} ${x.sw}/${x.usual}`).join(', ') + ')' : ''}`) }
  if (WEB) console.log(`     the ground's seams, read ${seamCounts.length} times: ${seamCounts.reduce((n, s) => n + s.dark, 0)} dark pixels of ${seamCounts.reduce((n, s) => n + s.looked, 0)} along them (inside the chunks ${seamCounts.reduce((n, s) => n + s.control, 0)} of ${seamCounts.reduce((n, s) => n + s.controls, 0)})`)
  console.log('     felled: ' + JSON.stringify(fells.map(f => ({ from: f.from, walked: f.walked, a: f.a, d: [f.lo, f.hi], grids: f.grids, took: f.walk?.took, seats: f.walk?.seats }))))
  console.log('     woods: ' + JSON.stringify(woods))
  stamp('end')
  console.log(`     phases (s from the start): ${phases.join(', ')}`)
  console.log(`     time: ${spent.n} shots ${(spent.shots / 1000).toFixed(1)} s, waiting for the party to stand ${(spent.settle / 1000).toFixed(1)} s`)
  if (warnings.length) console.log('     warnings:\n       ' + [...new Set(warnings)].slice(0, 20).join('\n       '))
} catch (err) {
  check(false, 'the run finished', (err.stack ?? err.message) + (errors.length ? '\n     errors: ' + errors.slice(0, 6).join(' | ') : ''))
} finally {
  clearTimeout(watchdog)
  await app?.close()
  console.log(`${failed ? 'FAILED' : 'all ok'} (${((Date.now() - T0) / 1000).toFixed(0)} s)`)
  process.exit(failed ? 1 : 0)
}
