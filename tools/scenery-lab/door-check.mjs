// Checks the playtest's door (playtest.mjs) the way a visitor uses it: put
// the hero in the deep wood, open the game under a look, start the Wilds,
// press F6 once; a screenshot before and after the key.
//
//   node tools/scenery-lab/door-check.mjs <outDir> [--port 5194] [--look deepwood] [--spot deep] [--size 1280x720]
//
// `--look play` opens the game by the door's Play link, with no look named
// (F6 then does nothing: the two screenshots are of one look).
import { chromium } from 'playwright-core'
import * as path from 'node:path'

const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const out = args[0], port = opt('--port', '5194'), look = opt('--look', 'deepwood'), spot = opt('--spot', 'deep')
const [w, h] = opt('--size', '1280x720').split('x').map(Number)
if (!out || out.startsWith('--')) { console.error('usage: door-check.mjs <outDir> [--port 5194] [--look deepwood]'); process.exit(1) }

const browser = await chromium.launch()
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message) })
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()) })
  await page.goto(`http://localhost:${port}/scenery.html`)
  await page.click(`button.put[data-id="${spot}"]`)
  await page.waitForFunction(() => document.getElementById('said').textContent.startsWith('Done'), null, { timeout: 15_000 })
  const pos = await page.evaluate(() => JSON.parse(localStorage.getItem('dungeon-crawler-wilds')).wilds.pos)
  console.log('saved at world tile', JSON.stringify(pos))
  await page.click(look === 'play' ? 'a[href="index.html"]' : `a[href="index.html?look=${look}"]`)
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(800)
  await page.keyboard.type('wilds', { delay: 60 })
  await page.waitForTimeout(7000)
  await page.screenshot({ path: path.join(out, `door-${spot}-${look}.png`) })
  await page.keyboard.press('F6')
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(out, `door-${spot}-${look}-f6.png`) })
  console.log('wrote', path.join(out, `door-${spot}-${look}.png`), 'and its -f6')
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
