// The page of look.html open in a browser with the Kalevanlinna maps laid in it, for the time `use(page)`
// takes: the scenery lab's server is started for it (PORT=… for another port than 5189) and stopped after.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { given } from './lay-land.mjs'

// `ebb`: how often the sea of the strand has drawn back. `names`: the maps wanted; one that is case:<file> is land that is not in the game yet, which the page
// fetches from here (too much of it to hand over as an argument)
export async function withLook(names, use, { ebb = 0 } = {}) {
  const cases = [...new Set(names)].filter(n => n.startsWith('case:')), lands = names.length > cases.length
  const port = process.env.PORT ?? '5189'
  const server = spawn(process.execPath, [fileURLToPath(new URL('../scenery-lab/serve.mjs', import.meta.url))], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] })
  let browser = null
  try {
    await new Promise((up, down) => { server.stdout.once('data', up); server.once('exit', () => down(new Error('the server did not start (PORT=… for another port)'))) })
    browser = await chromium.launch()
    const page = await browser.newPage()
    page.on('pageerror', e => console.error('page error:', e.message))
    // (the web build's one sheet of all tiles is not here: they are loaded one by one)
    page.on('console', m => { if (/^(warning|error)$/.test(m.type()) && !m.location().url.endsWith('/tile-sheet.json')) console.error('page:', m.text(), m.location().url) })
    await page.goto(`http://localhost:${port}/tools/pocket/look.html`)
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30_000 })
    await page.evaluate(args => window.look.build(...args), [lands ? given() : null, names, ebb])
    for (const [i, name] of cases.entries()) {
      await page.route(`**/case-${i}.json`, route => route.fulfill({ path: name.slice(5) }))
      await page.evaluate(([name, url]) => window.look.add(name, url), [name, `case-${i}.json`])
    }
    return await use(page)
  } finally { await browser?.close(); server.kill() }
}
