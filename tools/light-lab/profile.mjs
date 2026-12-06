// Where the light's time goes, mode by mode: what the Light panel's frame
// costs over the Today panel's, split into the pass's own JS (the time spent
// in the layer's draw) and the rest, which is the canvas laying the pass's
// fill and blits on (rasterised in software here, as in the desktop build).
// One round of the page's bench, headless; needs the lab's server.
//   node tools/light-lab/profile.mjs
import { chromium } from 'playwright-core'
const browser = await chromium.launch({ args: ['--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1500 } })
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5197}/?place=dungeon`)
await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
const res = await page.evaluate(() => window.lab.measure({ rounds: 1 }))
const f = v => v.toFixed(2).padStart(6)
console.log('mode      today  light   over     js  canvas  lights (full / plain)')
for (const [id, m] of Object.entries(res.modes)) {
  console.log(`${id.padEnd(6)} ${f(m.today)} ${f(m.light)} ${f(m.over)} ${f(m.js)} ${f(m.over - m.js)}  ${m.full} / ${m.plain}` +
    (m.phases ? `   over by phase: flight ${m.phases.flight.toFixed(2)}, burst ${m.phases.burst.toFixed(2)}, fire ${m.phases.fire.toFixed(2)}` : ''))
}
await browser.close()
