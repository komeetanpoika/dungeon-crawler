// Photograph the gallery's spots: one PNG per spot, look and size, drawn by
// the lab page (so by the game's own code). Starts the lab's server on a
// port of its own and stops it by its handle when done.
//
//   node tools/scenery-lab/shoot.mjs <outDir> [--looks today,menu] [--spots deep,edge] [--sizes desktop,phone] [--no-cast]
//
// Files: <outDir>/<spot>-<look>-<size>.png
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SPOTS, DUNGEON_SPOTS, SIZES, spotsOf } from './spots.mjs'
import { LOOKS } from '../../renderer/data/scenery.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const has = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true }
const looks = flag('--looks', Object.keys(LOOKS).join(',')).split(',').filter(n => LOOKS[n])
// (--spots takes ids, or a round's name: woods, mountains)
const spots = flag('--spots', SPOTS.map(s => s.id).join(',')).split(',').flatMap(id => (spotsOf(id).length ? spotsOf(id).map(s => s.id) : [id])).filter(id => [...SPOTS, ...DUNGEON_SPOTS].some(s => s.id === id))
const sizes = flag('--sizes', 'desktop,phone').split(',').filter(n => SIZES[n])
const cast = !has('--no-cast')
const castKind = flag('--cast', null)   // deck: people on the planks nearest the spot (the bridges)
const outDir = args[0]
if (!outDir) { console.error('usage: shoot.mjs <outDir> [--looks a,b] [--spots a,b] [--sizes desktop,phone] [--no-cast]'); process.exit(1) }
fs.mkdirSync(outDir, { recursive: true })

const PORT = +(process.env.SHOOT_PORT ?? 5198)   // (another playtest may hold the usual one)
const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', () => reject(new Error('the lab server did not start'))) })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 800 } })
  page.on('pageerror', e => console.error('page error:', e.message))
  for (const spot of spots) for (const size of sizes) for (const look of looks) {
    await page.goto(`http://localhost:${PORT}/tools/scenery-lab/?plain=1&spot=${spot}&look=${look}&size=${size}${cast ? (castKind ? `&cast=${castKind}` : '') : '&cast=0'}`)
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 })
    const file = path.join(outDir, `${spot}-${look}-${size}.png`)
    await page.locator('#view').screenshot({ path: file })
    console.log('wrote', file)
  }
} finally {
  await browser.close()
  server.kill()
}
