// What the live checks of the endless lands share (walk.mjs, cove.mjs): the web
// build, served and open on a phone's screen, the keys a phone's controls send,
// pictures, and a line to a step.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import * as path from 'node:path'
import { chromium } from 'playwright-core'

// Runs `check(tools)` on a server of its own at `port`, and ends the process:
// with 1 if anything was wrong. `shots`: where to put the pictures, or null.
// SEED=<n> in the environment has it all in that world (each names its own as it
// starts), and PORT=<n> on another port, for more of them side by side.
const { SEED, PORT } = process.env
export async function live({ port, shots = null, prefix }, checks) {
  if (PORT) port = Number(PORT)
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
    if (SEED) await context.addInitScript(seed => { const real = Math.random; Math.random = () => /randomSeed/.test(new Error().stack) ? seed / 2 ** 32 : real() }, Number(SEED))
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
    // into the Wilds: by their cheat on the title, or as `query` has it (`cove`: at the foot of its gap)
    const adventure = async (query = null) => {
      await page.goto(query ? `${url}&${query}` : url)
      if (!query) {
        await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
        await sleep(800)
        await page.keyboard.type('wilds', { delay: 60 })
      }
      await started()
      console.log(`     (world ${await ev(() => window.__dc.wilds.seed)})`)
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
    // ---- the frames round a crossing --------------------------------------------------
    // The canvas of the last frames, as the game drew them; and how many of its pixels
    // differ between the last frame on one side and the first on the other, the camera's
    // own step taken out, and the hero, whoever else is about and what is said left out.
    const film = () => ev(() => {
      if (window.__film) { window.__film.length = 0; return }
      const film = window.__film = [], canvas = document.getElementById('game-canvas'), g = canvas.getContext('2d'), real = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = f => real(t => {
        f(t)
        const s = window.__dc.state, r = window.__dc.renderer
        film.push({ land: s.cave?.land ?? null, x: r.camX, y: r.camY, px: s.player.px, py: s.player.py, img: g.getImageData(0, 0, canvas.width, canvas.height),
          others: [s.player, ...s.entities, ...Object.values(s.party?.members ?? {})].map(e => [e.px - r.camX, e.py - r.camY]) })
        if (film.length > 40) film.shift()
      })
    })
    // (`ring`: but for the wood itself, 'cove' or 'thicket', where the trail he cut in there is trees again outside.)
    const changed = ({ ring = null } = {}) => ev(ring => {
      const film = window.__film, at = film.findIndex((f, i) => i && f.land !== film[i - 1].land)
      if (at < 1) return null
      const { width: W, height: H } = film[at].img, k = W / window.__dc.renderer.viewW
      const between = (a, b) => {
        // (between the maps he moved by whole cells, and a step; and the ground lies on whole pixels under either camera: frame-budget.js groundCam)
        const cells = v => Math.round(v / 32) * 32 * k, at = v => Math.round(v * k), dx = at(b.x) - at(a.x) - cells(b.px - a.px), dy = at(b.y) - at(a.y) - cells(b.py - a.py)
        const near = (l, x, y) => l.some(([ex, ey]) => Math.abs(x / k - ex) < 60 && Math.abs(y / k - ey) < 70)
        const c = window.__dc.state.coves?.find(c => !!c.solid === (ring === 'thicket')), inRing = (x, y) => ring && Math.abs((b.x + x / k) / 32 - c.x - 0.5) < c.outer + 3 && Math.abs((b.y + y / k) / 32 - c.y - 0.5) < c.high + 3
        let differ = 0, all = 0
        const box = [W, H, 0, 0]
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const ax = x + dx, ay = y + dy
          if (ax < 0 || ay < 0 || ax >= W || ay >= H || near(a.others, ax, ay) || near(b.others, x, y) || inRing(x, y)) continue
          const i = (y * W + x) * 4, j = (ay * W + ax) * 4
          all++
          if ([0, 1, 2].every(c => Math.abs(a.img.data[j + c] - b.img.data[i + c]) <= 4)) continue
          differ++
          box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
        }
        return { differ, all, box }
      }
      const { differ, all, box } = between(film[at - 1], film[at])
      // (`usual`: as many as differ between any two of the frames before that, a step apart. By night the lamps' glow
      // is laid on in pixels of its own, and a few of the ground's go a shade up or down with every step.)
      const usual = differ ? Math.max(0, ...film.slice(1, at).map((f, i) => between(film[i], f).differ)) : 0
      return { differ, usual, says: `${differ} of ${all} pixels${differ ? `, from ${box[0]},${box[1]} to ${box[2]},${box[3]}; up to ${usual} at any step before` : ''}` }
    }, ring)
    // The next cell of his track home, or of the shortest way over open ground in the wood.
    const homeward = () => {
      const s = window.__dc.state, l = s.cave?.land
      if (!l) return null
      const { map, ox, oy, track, laid } = l, HALF = 0x2000000, key = (x, y) => (x + ox + HALF) * 2 * HALF + y + oy + HALF, p = s.player
      const on = (x, y) => map[y]?.[x]?.tile === 1 && (!track || track.has(key(x, y)) || laid.get(key(x, y))?.walk)
      const came = new Map([[key(p.x, p.y), null]]), queue = [{ x: p.x, y: p.y }]
      for (const c of queue) {
        if (map[c.y][c.x].wayOut) {
          let to = c
          while (came.get(key(to.x, to.y)) && came.get(key(to.x, to.y)) !== queue[0]) to = came.get(key(to.x, to.y))
          let left = 0
          for (let at = c; came.get(key(at.x, at.y)); at = came.get(key(at.x, at.y))) left++
          return { left, dx: to.x * 32 + 16 - p.px, dy: to.y * 32 + 16 - p.py }
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = { x: c.x + dx, y: c.y + dy }; if (on(n.x, n.y) && !came.has(key(n.x, n.y))) { came.set(key(n.x, n.y), c); queue.push(n) } }
      }
      return { lost: true }
    }
    // (this is about the lands, not about who falls in them)
    const spare = () => ev(() => { const st = window.__dc.state; for (const m of [st.player, ...Object.values(st.party?.members ?? {})]) m.hp = m.maxHp = 300 })
    await checks({ page, ev, sleep, down, up, tap, hold, shot, adventure, followers, walk, check, film, changed, homeward, spare })
    check(errors.length === 0, 'no errors', errors.slice(0, 3).join(' | '))
  } catch (e) {
    check(false, 'the check ran to its end', e.message)
  } finally {
    await browser.close()
    server.kill()
  }
  process.exit(failed ? 1 : 0)
}
