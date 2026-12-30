// Does the world come back when the browser loses its graphics process? A
// phone does that when memory runs short or a tab is come back to. The Wilds
// are entered on the web build in a Chromium that draws through its graphics process,
// that process is ended on purpose, and the picture after is held to
// the one before.
//
//   PORT=5291 node tools/web-server.mjs --bundled
//   node tools/perf/gpu-loss.mjs http://localhost:5291/ [--shots <dir>]
//
// Drawn in software (SwiftShader), which still runs in a graphics process with
// the canvases kept in it. Never on the card under WSL: ending the process
// there was the last thing logged before WSL itself went down (2026-12-26).
// Hold it to an older build too: one that keeps nothing safe must FAIL. ~40 s.
import * as path from 'node:path'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2), at = args.indexOf('--shots')
const shots = at >= 0 ? args.splice(at, 2)[1] : null
const url = args[0] ?? 'http://localhost:8080/'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] })
const page = await browser.newPage({ viewport: { width: 917, height: 413 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
await page.goto(`${url}?dcdebug&fog=off`)
const card = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), x = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'none' })
if (!/SwiftShader/.test(card)) { console.log(`not drawn in software (${card}): stopped`); await browser.close(); process.exit(2) }
const cdp = await browser.newBrowserCDPSession()
console.log('canvas:', (await cdp.send('SystemInfo.getInfo')).gpu.featureStatus?.['2d_canvas'])
await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 20_000 })
await sleep(500)
await page.keyboard.type('wilds', { delay: 60 })
await page.waitForFunction(() => window.__dc?.state?.player && window.__dc.wilds?.origin, null, { timeout: 40_000, polling: 200 })
await sleep(4000)
// how much of the picture is not black, and how many colours it holds
const look = async name => {
  const png = await page.screenshot(shots ? { path: path.join(shots, `${name}.png`) } : {})
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set()
    let lit = 0
    for (let i = 0; i < d.length; i += 4) { if (d[i] + d[i + 1] + d[i + 2] > 60) lit++; seen.add((d[i] >> 4 << 8) | (d[i + 1] >> 4 << 4) | d[i + 2] >> 4) }
    return { litPct: Math.round(lit / (d.length / 4) * 100), colours: seen.size }
  }, png.toString('base64'))
}
const before = await look('before')
await page.evaluate(() => { window.__came = []; for (const what of ['contextlost', 'contextrestored']) document.getElementById('game-canvas').addEventListener(what, () => window.__came.push(what)) })
const t0 = Date.now()
await cdp.send('Browser.crashGpuProcess').catch(() => {})
// (the browser takes some seconds to start the process again and to tell the
// page; until then there may be no picture to take at all)
let after = null, ok = false
while (!ok && Date.now() - t0 < 20_000) {
  await sleep(1000)
  after = await look('after').catch(() => null) ?? after
  ok = !!after && after.litPct > before.litPct * 0.8 && after.colours > before.colours * 0.6
}
const took = ((Date.now() - t0) / 1000).toFixed(1), came = await page.evaluate(() => window.__came.join(', '))
await browser.close()
console.log('before', JSON.stringify(before), 'after', JSON.stringify(after), `the canvas was told: ${came || 'nothing'}`)
if (errors.length) { ok = false; console.log(`page errors: ${errors.join('; ')}`) }
console.log(ok ? `PASS the world is drawn again, ${took} s after` : `FAIL the world did not come back in ${took} s`)
process.exit(ok ? 0 : 1)
