// The view on a phone: does the canvas's pixel buffer follow its box on the
// page? A phone is emulated in Chromium, the game is loaded upright, and the
// device is turned on its side at the two moments a player does it:
//
//   loading   while the game is still loading (the page says "Rotate your
//             device" from its first moment, so this is the usual one)
//   playing   after the title is up and the first tap has gone fullscreen
//
// A buffer that does not match the box is drawn stretched over it; before
// ui/view-fit.js the first case left a portrait buffer in a landscape box.
//
//   npm run web                      (or PORT=8090 node tools/web-server.mjs)
//   node tools/view-fit/check.mjs [url] [--shots <dir>]
//
// Run from the repo root (playwright-core resolves from there). Exits 1 when a
// case ends with a stretched view. --shots saves a picture of a running game
// after each case.
import * as path from 'node:path'
import { chromium } from 'playwright-core'
import { PHONE_BACKING_RATIO } from '../../renderer/render/frame-budget.js'

const args = process.argv.slice(2)
const shotsAt = args.indexOf('--shots')
const shots = shotsAt >= 0 ? args.splice(shotsAt, 2)[1] : null
const url = args[0] ?? 'http://localhost:8080/'

const DPR = 2.625
const PORTRAIT = { width: 412, height: 915 }
const LANDSCAPE = { width: 915, height: 412 }

// (the buffer is at the screen's ratio up to the game's cap for a phone: render/frame-budget.js)
const view = cap => {
  const ratio = Math.min(devicePixelRatio, cap)
  const c = document.getElementById('game-canvas')
  const r = c.getBoundingClientRect()
  return {
    box: [Math.round(r.width), Math.round(r.height)],
    buffer: [c.width, c.height],
    want: [Math.round(r.width * ratio), Math.round(r.height * ratio)],
    fullscreen: document.fullscreenElement != null,
  }
}
const fits = v => v.buffer[0] === v.want[0] && v.buffer[1] === v.want[1]

async function run(name, steps) {
  const browser = await chromium.launch({ headless: true })
  try {
    const ctx = await browser.newContext({ viewport: PORTRAIT, deviceScaleFactor: DPR, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    const t = {
      page,
      // A rotation as the device reports it; it works in fullscreen too, where
      // the window itself cannot be resized.
      turn: () => cdp.send('Emulation.setDeviceMetricsOverride', {
        ...LANDSCAPE, deviceScaleFactor: DPR, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 },
      }),
      title: () => page.waitForSelector('#menu-overlay .menu-btn', { timeout: 60000 }),
    }
    await steps(t)
    await page.waitForTimeout(300)
    const v = await page.evaluate(view, PHONE_BACKING_RATIO)
    console.log(`${fits(v) ? 'ok  ' : 'FAIL'} ${name}: box ${v.box.join('x')}, buffer ${v.buffer.join('x')}, wanted ${v.want.join('x')}${v.fullscreen ? ', fullscreen' : ''}`)
    if (shots) {
      // Into a game, so the canvas has a world on it. Page.captureScreenshot,
      // because page.screenshot() would put the emulated size back first.
      await page.locator('#menu-overlay .menu-btn').first().dispatchEvent('click')
      await page.waitForFunction(() => !document.querySelector('#menu-overlay .menu-btn'), null, { timeout: 60000 }).catch(() => {})
      await page.waitForTimeout(1500)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      const { writeFileSync, mkdirSync } = await import('node:fs')
      mkdirSync(shots, { recursive: true })
      writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64'))
    }
    return fits(v)
  } finally { await browser.close() }
}

const results = [
  await run('loading', async t => {
    await t.page.goto(url, { waitUntil: 'commit' })
    // the renderer has sized itself, and nothing is loaded yet
    await t.page.waitForFunction(() => document.getElementById('game-canvas')?.width > 300)
    await t.turn()
    await t.title()
  }),
  await run('playing', async t => {
    await t.page.goto(url)
    await t.title()
    await t.page.touchscreen.tap(206, 60)   // the first tap anywhere: fullscreen (ui/fullscreen.js)
    await t.page.waitForTimeout(400)
    await t.turn()
  }),
]
process.exit(results.every(Boolean) ? 0 : 1)
