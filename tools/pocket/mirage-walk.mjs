// A short live check of the mirage (the pocket's second test map) in the
// real game: launch Electron on this display with a throwaway profile, type
// "mirage" on the title, then:
//   1. walk east from the spawn onto the sand; at the step that swaps the
//      maps the game canvas is read on the frame before and the frame after:
//      the share of pixels that differ and the switch frame's time are
//      printed (pass: under 1 %, and no frame over twice the usual one)
//   2. a walk on into the deep and back, out again (the same reading), and in
//   3. into the dunes, to a landmark and the oasis, with the readout on, and
//      the frame time out there
//   4. across to the east rim and out (the same reading), on to the grass,
//      and in again from the east
// Prints one line per step, exits non-zero on the first thing wrong, and
// stops itself after 150 s. Screenshots land in the directory given.
//
//   node tools/pocket/mirage-walk.mjs [shots-dir] [WIDTHxHEIGHT]
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? os.tmpdir())
const SIZE = /^(\d+)x(\d+)$/.exec(process.argv[3] ?? '')?.slice(1).map(Number) ?? null
const PROFILE = path.join(os.tmpdir(), 'dc-mirage-walk')
fs.rmSync(PROFILE, { recursive: true, force: true })
fs.mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let failed = false
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' — ' + extra : ''}`); if (!ok) failed = true }
const watchdog = setTimeout(() => { console.log('FAIL time-box: 150 s'); process.exit(2) }, 150_000)

const app = await electron.launch({
  executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
  args: ['--no-sandbox', `--user-data-dir=${PROFILE}`, '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP_DIR, '--dcdebug'],
  env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
})
try {
  await sleep(4000)
  const page = app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  const shot = name => page.screenshot({ path: path.join(SHOTS, `mirage-${name}.png`) })
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const frames = n => ev(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  const place = (x, y) => ev(([x, y]) => {
    const p = window.__dc.state.player
    p.x = x; p.y = y; p.px = x * 32 + 16; p.py = y * 32 + 16; p._fovMap = null
  }, [x, y])
  const hero = () => ev(() => { const p = window.__dc.state.player, k = window.__dc.pocket; return { x: p.x, y: p.y, where: k.where, rim: k.topology.rimDepth(p.x, p.y) } })
  const noErrors = what => { check(errors.length === 0, `no errors ${what}`, errors.slice(0, 3).join(' | ')); errors.length = 0 }
  const grab = () => ev(() => {
    const c = window.__dc.renderer.ctx.canvas
    window.__before = c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice()
  })
  const diff = () => ev(() => {
    const c = window.__dc.renderer.ctx.canvas, a = window.__before
    const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    const tiles = new Map()
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) {
      n++
      const k = `${Math.floor((i / 4 % c.width) / 32)},${Math.floor(i / 4 / c.width / 32)}`
      tiles.set(k, (tiles.get(k) ?? 0) + 1)
    }
    window.__diffTiles = [...tiles].sort((p, q) => q[1] - p[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(' ')
    return n / (a.length / 4)
  })
  // wait until the party stands still (the followers catch up after a placed step), 6 s at most
  const settle = async () => {
    const spots = () => ev(() => { const s = window.__dc.state; return JSON.stringify(Object.values(s.party?.members ?? { p: s.player }).map(b => [Math.round(b.px), Math.round(b.py)])) })
    let last = await spots(), still = 0
    for (const until = Date.now() + 6000; Date.now() < until && still < 4;) { await sleep(150); const now = await spots(); still = now === last ? still + 1 : 0; last = now }
  }
  // walk a row or a column two tiles at a time, seeing as he goes; stops when the maps switch
  const stroll = async (x1, y1) => {
    const from = await hero()
    const n = Math.max(Math.abs(x1 - from.x), Math.abs(y1 - from.y)), sx = Math.sign(x1 - from.x), sy = Math.sign(y1 - from.y)
    for (let k = 2; k <= n + 1; k += 2) {
      const t = Math.min(k, n)
      await place(from.x + sx * t, from.y + sy * t); await frames(2)
      if ((await hero()).where !== from.where) return true
    }
    return false
  }
  // the step that switches, read before and after. He is put on the tile
  // that switches with the switch held back (the topology's questions
  // answered "no" for a moment), so the frame before is drawn from where he
  // stands; then it is let go, and the next frame is the other map.
  const hold = on => ev(on => {
    const T = window.__dc.pocket.topology
    if (on) { T.__core = T.core; T.__near = T.exitNear; T.__far = T.exitFar; T.core = () => false; T.exitNear = () => ({ p: null, out: false }); T.exitFar = () => null }
    else { T.core = T.__core; T.exitNear = T.__near; T.exitFar = T.__far }
  }, on)
  const seam = async (name, to, want) => {
    await hold(true)
    await place(to.x, to.y)
    await sleep(900)
    await settle()
    await shot(`${name}-before`)
    await frames(3)
    await grab()
    await ev(() => {
      window.__ft = []
      let last = performance.now()
      const f = t => { window.__ft.push(t - last); last = t; if (window.__ft.length < 300) requestAnimationFrame(f) }
      requestAnimationFrame(f)
    })
    await frames(4)
    await hold(false)
    for (let i = 0; i < 40 && (await hero()).where !== want; i++) await frames(1)
    await frames(3)
    const share = await diff()
    const t = await ev(() => { const ft = window.__ft.slice(2); return { worst: Math.round(Math.max(...ft)), over: ft.map(Math.round).filter(t => t > 40).join(' ') } })
    const h = await hero()
    await shot(`${name}-after`)
    console.log(`     ${name}: ${(share * 100).toFixed(2)} % of pixels differ; worst frame ${t.worst} ms (frames over 40 ms: ${t.over || 'none'}); hero at ${h.x},${h.y} ${h.where}` + (share > 0 ? '; where (canvas tile:pixels): ' + await ev(() => window.__diffTiles) : ''))
    check(h.where === want, `${name}: the maps switched (${want})`)
    check(share < 0.01, `${name}: nothing on screen changes at the switch`, `${(share * 100).toFixed(2)} %`)
    const usual = await ev(() => { const a = window.__ft.slice(2).sort((p, q) => p - q); return Math.round(a[a.length >> 1]) })
    check(t.worst <= Math.max(50, usual * 2 + 2), `${name}: no stutter at the switch (a usual frame here: ${usual} ms)`, `${t.worst} ms`)
    return h
  }

  // ---- start ---------------------------------------------------------------
  if (SIZE) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), SIZE)
    await sleep(600)
  }
  console.log('     window: ' + await ev(() => `${innerWidth}x${innerHeight}`))
  await page.bringToFront()
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await sleep(800)
  const t0 = Date.now()
  await page.keyboard.type('mirage', { delay: 60 })
  for (const until = Date.now() + 25_000; Date.now() < until; await sleep(100))
    if (await ev(() => !!(window.__dc.state?.pocket && window.__dc.pocket))) break
  const start = await ev(() => {
    const s = window.__dc.state, k = window.__dc.pocket
    return s?.pocket ? { level: s.level, mode: s.mode, kind: k.kind, w: s.map[0].length, deep: k.inside.map.length, party: !!s.party, weather: !!s.weather } : null
  })
  check(!!start, 'the mirage started from the title cheat', start ? `${Date.now() - t0} ms after typing` : errors.slice(0, 3).join(' | '))
  if (!start) throw new Error('no state')
  check(start.level === 22 && start.mode === 'pocket' && start.kind === 'mirage' && start.w === 240, 'depth 22, mode pocket, a 240-wide outside', JSON.stringify(start))
  const bare = await ev(() => {
    const k = window.__dc.pocket, have = window.__dc.sprites, miss = new Set()
    for (const m of [k.outside.map, k.inside.map]) for (const row of m) for (const c of row) { if (!have[c.skin]) miss.add(c.skin); if (c.overlay && !have[c.overlay]) miss.add(c.overlay) }
    return [...miss]
  })
  check(bare.length === 0, 'every tile of both maps has its picture', bare.slice(0, 5).join(' '))
  await sleep(600)
  await shot('1-spawn')
  noErrors('on arrival')
  const L = await ev(() => {
    const k = window.__dc.pocket, T = k.topology, p = window.__dc.state.player, box = k._box
    let x = p.x; while (x < 239 && !T.core(x, p.y, box)) x++
    let edge = p.x; while (edge < 239 && !/^ow_sand/.test(k.outside.map[p.y][edge].skin)) edge++
    return { coreX: x, edge, y: p.y, box, x0: T.square.x0, deep: T.square.size, landmarks: k.inside.landmarks, oasis: k.inside.oasis }
  })
  console.log(`     the sand begins at x ${L.edge}; with this window the deep opens at x ${L.coreX} (${L.coreX - L.edge} tiles onto the sand); box ${JSON.stringify(L.box)}`)

  // ---- 1. onto the sand and in ------------------------------------------------
  await stroll(L.edge + 4, L.y)
  await sleep(500)
  await shot('2-on-the-sand')
  check(await stroll(L.coreX - 1, L.y) === false, 'no switch while the edge is still in view')
  const inAt = await seam('3-in', { x: L.coreX, y: L.y }, 'inside')
  check(inAt.rim >= 0 && inAt.rim < 16 && inAt.x < L.x0 + 16, 'he stands just inside the deep\'s west rim', JSON.stringify(inAt))
  noErrors('at the switch')

  // ---- 2. on, back, out, and in again -----------------------------------------
  await stroll(inAt.x + 40, inAt.y)
  // straight back west: out once he is HYST + 1 tiles out of the core (a few more where its edge slants)
  const backK = await ev(([x, y]) => { const k = window.__dc.pocket, T = k.topology; for (let n = 1; n < 12; n++) if (T.exitNear({ x: x - n, y }, k._box, k.anchor)?.out) return n; return -1 }, [inAt.x, inAt.y])
  await stroll(inAt.x - backK + 1, inAt.y)
  check((await hero()).where === 'inside' && backK >= 3, `${backK - 1} tiles back from where he came in: still the deep`)
  const outAt = await seam('4-out', { x: inAt.x - backK, y: inAt.y }, 'outside')
  check(outAt.x === L.coreX - backK && outAt.y === L.y, `he is ${backK} tiles back from where he went in`, JSON.stringify(outAt))
  await stroll(L.coreX - 1, L.y)
  const again = await seam('5-in-again', { x: L.coreX, y: L.y }, 'inside')
  check(again.x === inAt.x && again.y === inAt.y, 'and in again on the same tile of the deep', JSON.stringify(again))
  noErrors('leaving and coming back')

  // ---- 3. the dunes, a landmark, the oasis -------------------------------------
  await page.keyboard.type('pocket', { delay: 40 })          // the readout on
  await stroll(inAt.x + 120, inAt.y)
  await sleep(600)
  await shot('6-dunes')
  await ev(() => { window.__ft = []; let last = performance.now(); const f = t => { window.__ft.push(t - last); last = t; if (window.__ft.length < 90) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await stroll(inAt.x + 180, inAt.y)
  const ft = await ev(() => { const a = window.__ft.slice(2).sort((p, q) => p - q); return { mid: Math.round(a[a.length >> 1]), worst: Math.round(a[a.length - 1]) } })
  console.log(`     walking the dunes: a frame takes ${ft.mid} ms (worst ${ft.worst} ms)`)
  check(ft.mid < 40, 'the deep draws at speed', `${ft.mid} ms`)
  const mark = L.landmarks[0]
  await place(mark.x - 3, mark.y + 2); await sleep(700); await shot('7-landmark')
  await place(L.oasis.x - 10, L.oasis.y + 3); await sleep(700); await shot('8-oasis')
  check((await hero()).where === 'inside', 'still the deep at its middle')
  await page.keyboard.type('pocket', { delay: 40 })          // the readout off again: its words change at a switch
  noErrors('in the deep')

  // ---- 4. across, out east, on to the grass, and in from the east --------------
  const east = L.x0 + L.deep - 1
  await place(east - 30, inAt.y); await frames(3)
  // past the east rim he walks on until a step fits the tile cache's chunks (16 steps at most)
  const eastK = await ev(([x, y]) => { const k = window.__dc.pocket, T = k.topology; for (let n = 1; n < 24; n++) if (T.exitFar({ x: x + n, y }, k._box)) return n; return -1 }, [east, inAt.y])
  await stroll(east + eastK - 1, inAt.y)
  check((await hero()).where === 'inside' && eastK >= 3 && eastK <= 19, `${eastK - 1} tiles past the east rim: still the deep`)
  const eastOut = await seam('9-out-east', { x: east + eastK, y: inAt.y }, 'outside')
  check(eastOut.x > 140, 'he is east of the desert\'s middle', JSON.stringify(eastOut))
  let x = eastOut.x
  for (; x < 230; x += 2) { await place(x, eastOut.y); await frames(2); if (await ev(([x, y]) => /^ow_grass/.test(window.__dc.state.map[y][x].skin), [x, eastOut.y])) break }
  await sleep(500)
  await shot('10-east-grass')
  check((await hero()).where === 'outside' && x < 230, 'he walks off the sand onto the grass east of it', `x ${x} (${x - eastOut.x} tiles from where he came out)`)
  const back = await ev(() => { const k = window.__dc.pocket, T = k.topology, p = window.__dc.state.player; let x = p.x; while (x > 0 && !T.core(x, p.y, k._box)) x--; return x })
  await stroll(back + 1, eastOut.y)
  const eastIn = await seam('11-in-east', { x: back, y: eastOut.y }, 'inside')
  check(eastIn.x > east - 16 && eastIn.x <= east + 19, 'from the east he stands by the deep\'s east rim', JSON.stringify(eastIn))
  noErrors('on the east side')
} catch (err) {
  check(false, 'the run finished', err.message)
} finally {
  clearTimeout(watchdog)
  await app.close()
  console.log(failed ? 'FAILED' : 'all ok')
  process.exit(failed ? 1 : 0)
}
