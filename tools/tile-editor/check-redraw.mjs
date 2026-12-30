// The live check of the Build tab on a big map: the tile editor opened in
// Electron on the mountain's entrance (140 x 64; tools/pocket/strip-case.mjs),
// under the game's look.
//
//   DISPLAY=:0 node tools/tile-editor/check-redraw.mjs [shot.png]
//
// It fails unless the page answers within 3 s of the window's load with every
// picture in, twenty cells painted one after another take 50 ms or less each
// (the frame that shows them with it), the canvas after them is byte for byte
// what a full redraw gives, the cell under the pointer is told by the numbers
// a refusal names it by, and a cell painted just before the window is closed
// is in the file. The editor runs in a copy of the game in the
// system's temporary directory, its tiles linked: nothing here is written.
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { storedStrips } from '../pocket/lay-land.mjs'
import { stripToCase } from '../pocket/strip-case.mjs'
import { cellText } from './painter-maps.js'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const NAME = 'strip-mountain', ANSWERS = 3000, PAINTS = 50
const BRUSHES = ['ow_tree_small', 'ow_water_0', 'ow_mtn_ground_0', 'ow_dirt_0', 'ow_road_grass_0', 'ow_city_pave_cobble_0']
let failed = false
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ` — ${extra}` : ''}`); if (!ok) failed = true }

// the case: the entrance as it is stored, with the check's own brushes on offer
function bigCase() {
  const kase = stripToCase(storedStrips().mountain)
  return { ...kase, palette: [...new Set([...kase.palette, ...BRUSHES, 'no_such_tile'])] }
}

// the game, in a directory of its own: the data copied (but for the editor's own maps, which no case session reads), the rest linked
function copyOfTheGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-redraw-')), at = (...p) => path.join(dir, ...p), from = (...p) => path.join(APP_DIR, ...p)
  for (const f of ['main.cjs', 'preload.cjs', 'package.json']) fs.copyFileSync(from(f), at(f))
  for (const f of ['tools', 'server']) fs.symlinkSync(from(f), at(f))
  fs.mkdirSync(at('renderer'))
  for (const f of fs.readdirSync(from('renderer'))) if (f !== 'data') fs.symlinkSync(from('renderer', f), at('renderer', f))
  fs.cpSync(from('renderer', 'data'), at('renderer', 'data'), { recursive: true, filter: f => path.basename(f) !== 'painter-maps.json' })
  return dir
}

const game = copyOfTheGame(), big = bigCase()
fs.writeFileSync(path.join(game, 'renderer/data/strip-cases.generated.json'), JSON.stringify({ [NAME]: big }))
let app = null
const watchdog = setTimeout(() => { console.log('FAIL time-box: 4 minutes'); app?.process().kill(); process.exit(2) }, 240_000)
try {
  app = await electron.launch({
    executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
    args: ['--no-sandbox', `--user-data-dir=${path.join(game, 'profile')}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', game, '--editor', '--case', NAME],
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
  })
  const page = await app.firstWindow(), errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.waitForFunction(() => document.readyState === 'complete')
  // answered: from then on, for a second, no frame is held over a tenth of one
  const start = await page.evaluate(() => new Promise(done => {
    const loaded = performance.getEntriesByType('navigation')[0].loadEventEnd
    let last = performance.now(), held = last, worst = 0
    const f = () => {
      const now = performance.now()
      if (now - last > 100) { held = now; worst = Math.max(worst, now - last) }
      last = now
      if (now - held > 1000) done({ answers: Math.round(held - loaded), worst: Math.round(worst) })
      else requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  }))
  await page.evaluate(CELL => {
    const canvas = document.getElementById('paint-canvas')
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)))
    window.__check = {
      frame,
      size: () => [canvas.width / CELL, canvas.height / CELL],
      // what is on the canvas, as one number
      sum() { const d = new Uint32Array(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.buffer); let h = 0x811C9DC5; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 0x01000193); return h >>> 0 },
      brush(layer, name) { document.getElementById(`layer-${layer}`).click(); name ? document.querySelector(`#paint-palette img[data-name="${name}"]`).click() : document.querySelector('#paint-palette .erase').click() },
      // the ms from the press to the frame that shows it
      async paint(x, y) {
        const t = performance.now(), r = canvas.getBoundingClientRect(), at = { clientX: r.left + (x + 0.5) * CELL, clientY: r.top + (y + 0.5) * CELL, bubbles: true, button: 0 }
        canvas.dispatchEvent(new MouseEvent('mousedown', at)); canvas.dispatchEvent(new MouseEvent('mouseup', at))
        await frame()
        return performance.now() - t
      },
    }
  }, 26)
  const size = await page.evaluate(() => window.__check.size())
  check(size.join() === `${big.w},${big.h}`, `the case is open, ${size.join(' x ')} cells`)
  const first = await page.evaluate(({ x, y }) => { const s = document.getElementById('paint-stage').getBoundingClientRect(), c = document.getElementById('paint-canvas').getBoundingClientRect(); return [c.left + (x + 0.5) * 26 - (s.left + s.width / 2), c.top + (y + 0.5) * 26 - (s.top + s.height / 2)].map(Math.round) }, big.start)
  check(first.every(n => Math.abs(n) <= 26), 'it opens on the cell the case names', `${first.join(', ')} px off the middle of the view`)
  check(start.answers <= ANSWERS, `the page answers within ${ANSWERS} ms of the window's load`, `${start.answers} ms; the longest frame after it answered first ${start.worst} ms`)
  const early = await page.evaluate(() => window.__check.sum())
  await page.waitForTimeout(4000)
  check(early === await page.evaluate(() => window.__check.sum()), 'and every picture is in by then')
  const offered = await page.evaluate(() => [...document.querySelectorAll('#paint-palette img')].map(i => i.dataset.name))
  check(offered.join() === big.palette.filter(n => n !== 'no_such_tile').join(), 'the palette offers the tiles the case names and no others, but for one that is not on disk', `${offered.length} of ${big.palette.length}`)
  check(await page.evaluate(() => document.getElementById('paint-resize').disabled), 'a map of a fixed size cannot be resized')
  const corners = await page.evaluate(() => {
    const stage = document.getElementById('paint-stage'), canvas = document.getElementById('paint-canvas'), out = []
    for (const far of [0, 1e6]) {
      stage.scrollTo(far, far)
      const s = stage.getBoundingClientRect(), c = canvas.getBoundingClientRect()
      out.push(far ? [c.right - s.right, c.bottom - s.bottom] : [s.left - c.left, s.top - c.top])
    }
    stage.scrollTo(0, 0)
    return out.flat().map(Math.round)
  })
  check(Math.max(...corners) <= 0, 'every corner of it can be scrolled to', `px out of reach at the left, top, right and bottom: ${corners.map(n => Math.max(0, n)).join(' ')}`)

  // twenty cells, one after another: trees put up and felled, water, stone, a trail, and a road
  // that a town's stone at its end changes along its whole length
  const took = []
  for (const [layer, name, cells] of [
    ['overlay', 'ow_tree_small', [[60, 30], [62, 31], [61, 33]]], ['overlay', null, [[20, 40], [21, 40], [100, 12]]],
    ['base', 'ow_water_0', [[70, 30], [71, 30]]], ['base', 'ow_mtn_ground_0', [[80, 50]]], ['base', 'ow_dirt_0', [[90, 40], [91, 40]]],
    ['base', 'ow_road_grass_0', [50, 51, 52, 53, 54, 55, 56, 57].map(x => [x, 20])], ['base', 'ow_city_pave_cobble_0', [[49, 20]]],
  ]) {
    await page.evaluate(([l, n]) => window.__check.brush(l, n), [layer, name])
    await page.waitForTimeout(600)   // (the brush's picture, the redraw for the layer)
    for (const [x, y] of cells) took.push(await page.evaluate(([x, y]) => window.__check.paint(x, y), [x, y]))
  }
  const ms = took.map(t => Math.round(t))
  check(ms.length === 20 && Math.max(...ms) <= PAINTS, `twenty cells painted, each on the screen within ${PAINTS} ms`, `${ms.join(' ')} ms`)
  const after = await page.evaluate(() => window.__check.sum())
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] })
  // (another layer and back: everything is drawn again)
  const whole = await page.evaluate(async () => { const c = window.__check; document.getElementById('layer-overlay').click(); await c.frame(); document.getElementById('layer-base').click(); await c.frame(); await c.frame(); return c.sum() })
  check(after === whole, 'the canvas is what a full redraw gives, byte for byte')
  const told = await page.evaluate(([x, y]) => {
    const canvas = document.getElementById('paint-canvas'), r = canvas.getBoundingClientRect(), says = () => document.getElementById('paint-cell').textContent
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + (x + 0.5) * 26, clientY: r.top + (y + 0.5) * 26, bubbles: true }))
    const over = says()
    canvas.dispatchEvent(new MouseEvent('mouseleave'))
    return [over, says()]
  }, [30, 20])
  check(told[0] === cellText(big, 30, 20) && told[0].startsWith('30, 20: ow_') && told[1] === '', 'the cell under the pointer is told', told[0])
  check(!errors.length, 'no error on the page', errors.slice(0, 3).join(' | '))

  // the last cell painted, and the window closed at once
  const [x, y] = [40, 30]
  await page.evaluate(() => { document.getElementById('layer-overlay').click(); return window.__check.brush('overlay', 'ow_tree_small') })
  await page.waitForTimeout(600)
  const gone = app.waitForEvent('close')
  await page.evaluate(([x, y]) => { window.__check.paint(x, y) }, [x, y])
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() })
  await gone
  app = null
  const kept = JSON.parse(fs.readFileSync(path.join(game, 'renderer/data/strip-cases.generated.json'), 'utf8'))[NAME]
  check(kept.overlay[y][x] === 'ow_tree_small' && big.overlay[y][x] !== 'ow_tree_small', 'what is painted last before the window is closed is kept', `${x}, ${y}: ${kept.overlay[y][x]}`)
} catch (e) { check(false, 'the check ran to its end', e.message) } finally {
  clearTimeout(watchdog)
  await app?.close().catch(() => {})
  fs.rmSync(game, { recursive: true, force: true })
}
console.log(failed ? 'FAILED' : 'all ok')
process.exit(failed ? 1 : 0)
