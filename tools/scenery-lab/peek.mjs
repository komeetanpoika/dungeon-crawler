// Peek at the running web build under a look: open the address, press the
// keys (a comma-separated list, each followed by a wait), save a screenshot.
//
//   PORT=5194 node tools/web-server.mjs &        (stop it by its own PID)
//   node tools/scenery-lab/peek.mjs 'http://localhost:5194/?look=menu' out.png [--keys Enter,Enter] [--wait 8000] [--size 1280x720]
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const keys = flag('--keys', 'Enter').split(',').filter(Boolean)
const wait = Number(flag('--wait', 8000))
const [w, h] = flag('--size', '1280x720').split('x').map(Number)
const [url, out] = args
if (!url || !out) { console.error('usage: peek.mjs <url> <out.png> [--keys Enter,Enter] [--wait ms] [--size WxH]'); process.exit(1) }

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', e => console.error('page error:', e.message))
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()) })
  await page.goto(url)
  await page.waitForTimeout(2500)
  for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(1200) }
  await page.waitForTimeout(wait)
  await page.screenshot({ path: out })
  console.log('wrote', out)
} finally {
  await browser.close()
}
