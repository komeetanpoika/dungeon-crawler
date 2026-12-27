// What the live checks of the endless lands share (walk.mjs, cove.mjs): the web
// build, served and open on a phone's screen, the keys a phone's controls send,
// pictures, and a line to a step.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import * as path from 'node:path'
import { chromium } from 'playwright-core'

// Runs `check(tools)` on a server of its own at `port`, and ends the process:
// with 1 if anything was wrong. `shots`: where to put the pictures, or null.
export async function live({ port, shots = null, prefix }, checks) {
  const url = `http://localhost:${port}/?dcdebug`
  if (shots) mkdirSync(shots, { recursive: true })
  let failed = false
  const check = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); if (!ok) failed = true }
  const server = spawn('node', ['tools/web-server.mjs'], { cwd: path.resolve(import.meta.dirname, '..', '..'), env: { ...process.env, PORT: String(port) }, stdio: 'ignore' })
  // (until it answers, which takes a while on a busy computer)
  for (let i = 0; i < 100 && !(await fetch(url).then(r => r.ok, () => false)); i++) await new Promise(r => setTimeout(r, 200))
  const browser = await chromium.launch({ args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
  try {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await context.newPage(), errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    const ev = (fn, arg) => page.evaluate(fn, arg), sleep = ms => page.waitForTimeout(ms)
    const down = k => page.keyboard.down(k), up = k => page.keyboard.up(k)
    const tap = async (k, ms) => { await down(k); await sleep(ms); await up(k) }
    let held = new Set()
    const hold = async keys => { for (const k of held) if (!keys.has(k)) await up(k); for (const k of keys) if (!held.has(k)) await down(k); held = keys }
    // (a picture taken loses the page its focus, and the keys with it)
    const shot = async name => { if (shots) { await page.screenshot({ path: path.join(shots, `${prefix}-${name}.png`) }); await page.bringToFront(); await ev(() => window.focus()) } }
    const started = async () => { await page.waitForFunction(() => window.__dc?.state && window.__dc.wilds, null, { timeout: 30_000 }); await sleep(500) }
    // into Adventure: by the title, or as `query` has it (`cove`: at the foot of its gap)
    const adventure = async (query = null) => {
      await page.goto(query ? `${url}&${query}` : url)
      if (!query) {
        await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
        await sleep(800)
        await page.keyboard.press('Enter')
      }
      await started()
    }
    const followers = () => ev(() => { const { party, player, map } = window.__dc.state; return Object.values(party?.members ?? {}).filter(m => m !== player).map(m => ({ far: Math.round(Math.hypot(m.x - player.x, m.y - player.y)), stands: map[m.y]?.[m.x]?.tile === 1 })) })
    // The hero walked by the keys to where `next` (run in the page) says, { dx, dy } px
    // off, a step at a time; until it says null, or `enough` of what it said.
    // Returns the last thing it said.
    const walk = async (next, enough = () => false) => {
      for (let i = 0; i < 3000; i++) {
        const n = await ev(next)
        if (!n || n.lost || enough(n)) { await hold(new Set()); return n }
        await hold(new Set([...(Math.abs(n.dx) > 5 ? [n.dx > 0 ? 'd' : 'a'] : []), ...(Math.abs(n.dy) > 5 ? [n.dy > 0 ? 's' : 'w'] : [])]))
        await sleep(40)
      }
      await hold(new Set())
      return { lost: true }
    }
    await checks({ page, ev, sleep, down, up, tap, hold, shot, adventure, followers, walk, check })
    check(errors.length === 0, 'no errors', errors.slice(0, 3).join(' | '))
  } catch (e) {
    check(false, 'the check ran to its end', e.message)
  } finally {
    await browser.close()
    server.kill()
  }
  process.exit(failed ? 1 : 0)
}
