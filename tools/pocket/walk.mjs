// A short live check of the pocket test map in the real game: launch
// Electron on this display with a throwaway profile, type "pocket" on the
// title, then:
//   1. the seam shot: the hero on the west gap's cell, the game canvas read
//      on the frame before the switch and after it; the share of pixels that
//      differ and the switch frame's time are printed (pass: under 1 % and
//      under 200 ms)
//   2. a walk into the deep along the gate's row, a shot every 30 tiles with
//      the readout on
//   3. out through the south gate
// Prints one line per step, exits non-zero on the first thing wrong, and
// stops itself after 120 s. Screenshots land in the directory given.
//
//   node tools/pocket/walk.mjs [shots-dir] [WIDTHxHEIGHT]
//
// The window's size matters: a window wider than a gate's copy shows ground
// past it (run it at 1920x1080 too). The approach is walked, so the ground
// he remembers behind him is on screen at the switch.
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? os.tmpdir())
const SIZE = /^(\d+)x(\d+)$/.exec(process.argv[3] ?? '')?.slice(1).map(Number) ?? null
const PROFILE = path.join(os.tmpdir(), 'dc-pocket-walk')
fs.rmSync(PROFILE, { recursive: true, force: true })
fs.mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let failed = false
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' — ' + extra : ''}`); if (!ok) failed = true }
const watchdog = setTimeout(() => { console.log('FAIL time-box: 120 s'); process.exit(2) }, 120_000)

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
  const shot = name => page.screenshot({ path: path.join(SHOTS, `pocket-${name}.png`) })
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const frames = n => ev(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }), n)
  // put the party's lead on tile (x, y); `from` is where the switch should
  // think he stepped from (default: the same tile, so nothing switches)
  const place = (x, y, from = null) => ev(([x, y, from]) => {
    const p = window.__dc.state.player, pk = window.__dc.pocket
    p.x = x; p.y = y; p.px = x * 32 + 16; p.py = y * 32 + 16; p._fovMap = null
    pk.last = from ?? { x, y }
  }, [x, y, from])
  const noErrors = what => { check(errors.length === 0, `no errors ${what}`, errors.slice(0, 3).join(' | ')); errors.length = 0 }

  // ---- enter ---------------------------------------------------------------
  if (SIZE) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), SIZE)
    await sleep(600)
  }
  console.log('     window: ' + await ev(() => `${innerWidth}x${innerHeight}`))
  await page.bringToFront()
  // the title is up once its menu's first line is (its scene is a canvas over it)
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await sleep(800)
  await page.keyboard.type('pocket', { delay: 60 })
  for (const until = Date.now() + 20_000; Date.now() < until; await sleep(250))
    if (await ev(() => !!(window.__dc.state?.pocket && window.__dc.pocket))) break
  const start = await ev(() => {
    const s = window.__dc.state
    return s?.pocket ? { level: s.level, mode: s.mode, w: s.map[0].length, cave: s.cave ?? null, weather: !!s.weather, party: !!s.party } : null
  })
  check(!!start, 'the pocket started from the title cheat', start ? '' : JSON.stringify(await ev(() => ({ state: !!window.__dc?.state, level: window.__dc?.state?.level, mode: window.__dc?.state?.mode, pocket: !!window.__dc?.state?.pocket, run: !!window.__dc?.pocket }))) + ' ' + errors.slice(0, 3).join(' | '))
  if (!start) throw new Error('no state')
  check(start.level === 21 && start.mode === 'pocket' && start.w === 240, 'depth 21, mode pocket, a 240-wide outside', JSON.stringify(start))
  check(start.cave === null && start.weather && start.party, 'outdoors, with a day cycle and the party')
  const bare = await ev(() => {
    const s = window.__dc.state, have = window.__dc.sprites, miss = new Set()
    for (const row of s.map) for (const c of row) { if (!have[c.skin]) miss.add(c.skin); if (c.overlay && !have[c.overlay]) miss.add(c.overlay) }
    return [...miss]
  })
  check(bare.length === 0, 'every outside tile has its picture', bare.slice(0, 5).join(' '))
  await shot('1-spawn')
  noErrors('on arrival')

  // ---- 1. the seam shot ------------------------------------------------------
  const G = await ev(() => window.__dc.pocket.topology.gates.map(g => ({ id: g.id, outside: g.outside, inside: g.inside })))
  const west = G.find(g => g.id === 'west'), south = G.find(g => g.id === 'south')
  // read the game canvas now; `diff` is the share of its pixels that differ from the last read
  const grab = () => ev(() => {
    const c = window.__dc.renderer.ctx.canvas
    window.__before = c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice()
  })
  const diff = () => ev(() => {
    const c = window.__dc.renderer.ctx.canvas, a = window.__before
    const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    // (which 32 px tiles of the canvas hold the pixels that differ: said when a check fails)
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
  // walk a row two tiles at a time, seeing as he goes
  const stroll = async (x0, x1, y) => { for (let x = x0; x0 <= x1 ? x <= x1 : x >= x1; x += x0 <= x1 ? 2 : -2) { await place(x, y); await frames(2) } }
  await stroll(west.outside.X - 44, west.outside.X - 2, west.outside.Y)   // the path to the gate, walked
  await place(west.outside.X, west.outside.Y)          // on the gap, no switch yet
  await sleep(1200)                                      // the chunks round him baked
  await settle()
  await shot('2-before')                                // before the frame clock: a screenshot stalls frames itself
  await frames(3)
  await grab()
  await ev(() => {
    window.__ft = []
    let last = performance.now()
    const f = t => { window.__ft.push(t - last); last = t; if (window.__ft.length < 400) requestAnimationFrame(f) }
    requestAnimationFrame(f)
  })
  await frames(4)
  await place(west.outside.X, west.outside.Y, { x: west.outside.X - 1, y: west.outside.Y })   // he stepped in from outside
  for (let i = 0; i < 40 && (await ev(() => window.__dc.pocket.where)) !== 'inside'; i++) await frames(1)
  const where = await ev(() => window.__dc.pocket.where)
  check(where === 'inside', 'the switch happened')
  await frames(3)
  const seam = { share: await diff(), ...await ev(() => {
    const ft = window.__ft.slice(2)
    return { worst: Math.round(Math.max(...ft)), frames: ft.map(Math.round).filter(t => t > 40).join(' '), at: window.__dc.state.player.x + ',' + window.__dc.state.player.y }
  }) }
  await shot('3-after')
  console.log('     where (canvas tile:pixels): ' + await ev(() => window.__diffTiles))
  console.log(`     seam: ${(seam.share * 100).toFixed(2)} % of pixels differ; worst frame ${seam.worst} ms (frames over 40 ms: ${seam.frames || 'none'}); hero at ${seam.at}`)
  check(seam.share < 0.01, 'nothing on screen changes at the switch', `${(seam.share * 100).toFixed(2)} %`)
  check(seam.worst < 200, 'the switch frame is short', `${seam.worst} ms`)
  check(seam.at === `${west.inside.x},${west.inside.y}`, 'the hero stands on the copy of the gap', seam.at)
  noErrors('at the switch')

  // ---- 1b. and back out, after a walk inside: the sand he remembers under the copy stays on screen
  await stroll(west.inside.x, west.inside.x + 36, west.inside.y)
  await stroll(west.inside.x + 36, west.inside.x, west.inside.y)
  await place(west.inside.x - 1, west.inside.y)        // on the cell that leads out, no switch yet
  await sleep(800)
  await settle()
  await shot('3b-before-out')
  await frames(3)
  await grab()
  await place(west.inside.x - 1, west.inside.y, { x: west.inside.x, y: west.inside.y })
  for (let i = 0; i < 40 && (await ev(() => window.__dc.pocket.where)) !== 'outside'; i++) await frames(1)
  check(await ev(() => window.__dc.pocket.where) === 'outside', 'he is outside again')
  await frames(3)
  const outShare = await diff()
  await shot('3c-after-out')
  console.log('     where on the way out (canvas tile:pixels): ' + await ev(() => window.__diffTiles))
  check(outShare < 0.01, 'nothing on screen changes on the way out', `${(outShare * 100).toFixed(2)} %`)
  // and in again
  await place(west.outside.X, west.outside.Y)
  await sleep(500)
  await settle()
  await frames(3)
  await grab()
  await place(west.outside.X, west.outside.Y, { x: west.outside.X - 1, y: west.outside.Y })
  for (let i = 0; i < 40 && (await ev(() => window.__dc.pocket.where)) !== 'inside'; i++) await frames(1)
  await frames(3)
  const againShare = await diff()
  check(await ev(() => window.__dc.pocket.where) === 'inside' && againShare < 0.01, 'nor on the way in again', `${(againShare * 100).toFixed(2)} %`)
  noErrors('leaving and coming back')

  // ---- 2. into the deep --------------------------------------------------------
  await page.keyboard.type('pocket', { delay: 40 })          // the readout on
  const trail = []
  for (let step = 30; step <= 150; step += 30) {
    await place(west.inside.x + step, west.inside.y)
    await sleep(500)
    const w = await ev(() => { const p = window.__dc.pocket, s = window.__dc.state, o = p.topology.outsideOf(s.player.x, s.player.y); return { X: +o.X.toFixed(1), depth: +p.topology.depthOf(s.player.x, s.player.y).toFixed(2), where: p.where } })
    trail.push(w)
    await shot(`4-deep-${step}`)
  }
  console.log('     walking east (every 30 steps): outside X ' + trail.map(t => t.X).join(' → ') + '; depth ' + trail.map(t => t.depth).join(' → '))
  const gains = trail.slice(1).map((t, i) => t.X - trail[i].X)
  check(trail.every(t => t.where === 'inside'), 'still inside all the way')
  check(gains.every((g, i) => i === 0 || g <= gains[i - 1] + 0.01), 'each 30 steps cover less outside ground the deeper he goes', gains.map(g => g.toFixed(1)).join(', '))
  noErrors('in the deep')

  // ---- 3. out through the south gate --------------------------------------------
  await place(south.inside.x, south.inside.y)
  await sleep(300)
  await place(south.inside.x, south.inside.y + 1, { x: south.inside.x, y: south.inside.y })
  for (let i = 0; i < 40 && (await ev(() => window.__dc.pocket.where)) !== 'outside'; i++) await frames(1)
  const out = await ev(() => ({ where: window.__dc.pocket.where, x: window.__dc.state.player.x, y: window.__dc.state.player.y }))
  check(out.where === 'outside' && out.x === south.outside.X && out.y === south.outside.Y + 1, 'out through the south gate onto its path', JSON.stringify(out))
  await sleep(500)
  await shot('5-out-south')
  noErrors('leaving')
} catch (err) {
  check(false, 'the run finished', err.message)
} finally {
  clearTimeout(watchdog)
  await app.close()
  console.log(failed ? 'FAILED' : 'all ok')
  process.exit(failed ? 1 : 0)
}
