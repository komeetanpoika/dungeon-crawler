// Pictures and timings of the light lab, headless, on a software canvas (the
// GPU off, as in the desktop build). Needs the lab's server (serve.mjs; PORT
// in the environment if it is not on 5197).
//   node tools/light-lab/shoot.mjs <out-dir> --shots   both places, Today beside Light: quiet, flight, burst, fire (and the cap)
//   node tools/light-lab/shoot.mjs <out-dir> --bench   one run of the page's bench, printed and kept as <out-dir>/bench-<time>.json
//   node tools/light-lab/shoot.mjs <out-dir> --keep    the runs kept in <out-dir> into tools/light-lab/bench.json
// Run --bench three times (look at `uptime` first: the figures mean little on
// a busy machine), then --keep: for each mode it keeps the run whose Light
// less Today is least, and marks the lot provisional if any run had a load
// of 1.5 or more.
import { chromium } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const out = path.resolve(process.argv[2] ?? '.')
const has = flag => process.argv.includes(flag)
const PORT = process.env.PORT ?? 5197
const BUSY = 1.5
fs.mkdirSync(out, { recursive: true })

if (has('--keep')) {
  const runs = fs.readdirSync(out).filter(f => /^bench-\d+\.json$/.test(f)).sort().map(f => JSON.parse(fs.readFileSync(path.join(out, f), 'utf8')))
  if (!runs.length) { console.log(`no bench-*.json in ${out}`); process.exit(1) }
  const best = {}
  for (const id of Object.keys(runs[0].modes)) {
    const i = runs.reduce((b, r, k) => (r.modes[id].over < runs[b].modes[id].over ? k : b), 0)
    best[id] = { ...runs[i].modes[id], run: i + 1 }
  }
  const kept = {
    note: 'headless Chromium, GPU off (software canvas, as the desktop build), 1024 x 704 at 1x; ms a frame; ' +
      'over: the Light panel less the Today panel of the same run; best: the run with the least over, a mode at a time',
    date: new Date().toISOString().slice(0, 10),
    provisional: runs.some(r => r.load >= BUSY),
    runs: runs.map(r => ({ load: r.load, at: r.at, modes: r.modes })),
    best,
  }
  const to = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bench.json')
  fs.writeFileSync(to, JSON.stringify(kept, null, 1) + '\n')
  console.log(`${to}: ${runs.length} runs, provisional ${kept.provisional}`)
  for (const [id, m] of Object.entries(best)) console.log(`${id.padEnd(6)} today ${m.today.toFixed(2)}  light ${m.light.toFixed(2)}  over ${m.over.toFixed(2)}  gate ${m.gate ?? '-'}  (run ${m.run})`)
  process.exit(0)
}

const browser = await chromium.launch({ args: ['--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1500 } })
const errors = []
page.on('pageerror', e => errors.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
const open = async place => {
  await page.goto(`http://127.0.0.1:${PORT}/?place=${place}`)
  await page.waitForSelector('body[data-ready]', { timeout: 60_000 })
}

if (has('--shots')) {
  // the clock held at chosen instants of the place's first shot: before it,
  // mid-flight, the burst, the fire burning; then, in the catacombs, the
  // bench's worst case at the cap
  for (const place of ['dungeon', 'night']) {
    await open(place)
    for (const name of ['quiet', 'flight', 'burst', 'fire', ...(place === 'dungeon' ? ['cap'] : [])]) {
      await page.evaluate(async name => {
        const { sim, opts } = window.lab, scene = window.lab.scene
        const { fire, step } = await import('/lab/sim.js')
        opts.speed = 0; opts.auto = false
        const tick = n => { for (let i = 0; i < n; i++) step(sim, scene, 1 / 120, { auto: false }) }
        if (name === 'quiet') window.lab.usePlace(opts.place)   // the page's own shots may have begun while it loaded
        if (name === 'flight') { const s = scene.shots[0]; fire(scene, s.kind, s.to); tick(60) }
        if (name === 'burst') { for (let i = 0; i < 1200 && !scene.state.shockwaves.length; i++) tick(1); tick(6) }
        if (name === 'fire') tick(110)
        if (name === 'cap') { window.lab.usePlace('dungeon'); sim.t = 1; opts.circle = 7 }
      }, name)
      await page.waitForTimeout(300)
      await page.locator('#grid').screenshot({ path: path.join(out, `${place}-${name}.png`) })
    }
  }
}

if (has('--bench')) {
  const load = os.loadavg()[0]
  await open('dungeon')
  const res = await page.evaluate(() => window.lab.measure())
  const run = { at: new Date().toISOString(), load: +load.toFixed(2), loadAfter: +os.loadavg()[0].toFixed(2), ...res }
  fs.writeFileSync(path.join(out, `bench-${Date.now()}.json`), JSON.stringify(run, null, 1) + '\n')
  console.log(JSON.stringify(run))
}

if (errors.length) console.log('ERRORS\n' + [...new Set(errors)].slice(0, 12).join('\n'))
await browser.close()
