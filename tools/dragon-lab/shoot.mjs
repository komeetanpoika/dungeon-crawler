// Photographs tools/dragon-lab/index.html (the dragon boss at each moment of its fight,
// drawn by the game's own renderers). Run from the repo root.
//   node tools/dragon-lab/shoot.mjs <out-dir> [query ...]   each query becomes one PNG
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const ROOT = process.cwd()
const [outDir, ...queries] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]))
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' })
  fs.createReadStream(p).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const browser = await chromium.launch()
try {
  for (const [i, query] of queries.entries()) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(`http://127.0.0.1:${port}/tools/dragon-lab/index.html?${query}`)
    await page.waitForFunction('window.__done === true', null, { timeout: 30000 }).catch(() => {})
    if (errors.length) console.log(`[${query}] ERRORS:`, errors.join(' | '))
    const file = path.join(outDir, `lab-${i}.png`)
    await page.locator('#c').screenshot({ path: file })
    console.log('wrote', file)
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
