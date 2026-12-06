// Screenshots and timings of the light lab, headless, on a software canvas
// (the GPU off, as in the Electron build).
//   node tools/light-lab/shoot.mjs <out-dir> [--bench] [--gpu]
import { chromium } from 'playwright-core'
import * as fs from 'node:fs'
import * as path from 'node:path'
const out = path.resolve(process.argv[2] ?? '.')
const BENCH = process.argv.includes('--bench'), GPU = process.argv.includes('--gpu')
const PORT = process.env.PORT ?? 5197
const ONLY = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',').map(Number) ?? null
const QUERY = process.argv.find(a => a.startsWith('--q='))?.slice(4) ?? ''
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: GPU ? ['--enable-unsafe-swiftshader'] : ['--disable-gpu', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1500 } })
const errors = []
page.on('pageerror', e => errors.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
const shots = process.argv.includes('--shots') || !BENCH
for (const sc of ['dungeon', 'wilds']) {
  await page.goto(`http://127.0.0.1:${PORT}/?scene=${sc}&${QUERY}`)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
  if (shots) {
    // hold the clock at chosen instants: mid-flight, the burst, the fire burning
    for (const [name, t] of [['flight', 0.62], ['burst', null], ['fire', null]]) {
      await page.evaluate(async ([name, t]) => {
        const { sim, opts } = window.lab, scene = window.lab.scene
        opts.speed = 0
        const mod = await import('/lab/sim.js')
        if (name === 'flight') { mod.resetSim(sim, scene); for (let i = 0; i < Math.round(t * 120); i++) mod.step(sim, scene, 1 / 120, {}) }
        if (name === 'burst') { for (let i = 0; i < 600 && !sim.bursts.length; i++) mod.step(sim, scene, 1 / 120, {}); for (let i = 0; i < 6; i++) mod.step(sim, scene, 1 / 120, {}) }
        if (name === 'fire') for (let i = 0; i < 110; i++) mod.step(sim, scene, 1 / 120, {})
      }, [name, t])
      await page.waitForTimeout(250)
      if (ONLY) for (const i of ONLY) await page.locator('.view').nth(i).screenshot({ path: path.join(out, `${sc}-${name}-${i}.png`) })
      else await page.screenshot({ path: path.join(out, `${sc}-${name}.png`), clip: { x: 0, y: 48, width: 1920, height: 930 } })
    }
  }
  if (BENCH) {
    const res = await page.evaluate(skip => window.lab.measure({ skip }), process.argv.includes('--gl') ? [] : ['gl'])
    console.log(JSON.stringify(res))
  }
}
if (errors.length) console.log('ERRORS\n' + [...new Set(errors)].slice(0, 12).join('\n'))
await browser.close()
