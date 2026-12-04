// A short live check that the helpers wait for the player's opening: a strong
// spider pinned four tiles east of the driven Warrior, awake but opened by
// nobody, is left alone by both helpers; the Warrior's one blow opens it and
// the helpers join. One ok/FAIL line per check, non-zero exit on any failure,
// under 90 s (the Wilds start can take up to 60 s; it stops at once with a
// FAIL if they never start).
//
//   node tools/party/balance-check.mjs [shots-dir]
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? os.tmpdir())
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-party-balance-'))
fs.mkdirSync(SHOTS, { recursive: true })
const T0 = Date.now()
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let failed = false
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' - ' + extra : ''}`); if (!ok) failed = true }
const STOP = new Error('stop')   // thrown past the rest when there is nothing to check (the FAIL already said why)

let app
try {
  app = await electron.launch({
    executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
    args: ['--no-sandbox', `--user-data-dir=${PROFILE}`, '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP_DIR, '--dcdebug'],
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
  })
  // the game's one window (main.cjs), heard from before it has booted
  const page = await app.firstWindow()
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await sleep(4000)
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const shot = name => page.screenshot({ path: path.join(SHOTS, `balance-${name}.png`) })
  const startAdventure = async () => {
    // the title by the keyboard: its signpost canvas lies over the buttons and
    // takes a click; Enter confirms the entry selected first, Adventure
    for (const until = Date.now() + 30_000; Date.now() < until; await sleep(200))
      if (await ev(() => document.querySelector('#menu-overlay .menu-btn.selected')?.textContent === 'Adventure')) break
    await page.keyboard.press('Enter')
    for (const until = Date.now() + 60_000; Date.now() < until; await sleep(250))
      if (await ev(() => !!(window.__dc?.state && window.__dc.wilds))) return true
    return false
  }

  const started = await startAdventure()
  check(started, 'the Wilds started', started ? '' : 'no run after 60 s: nothing else is checked')
  if (!started) throw STOP
  await page.bringToFront()
  await sleep(500)
  const t0 = Date.now()

  await page.keyboard.type('party', { delay: 60 })
  await sleep(800)

  // the spider: found by its mark, since a struck monster is replaced by a copy
  const foe = () => ev(() => { const e = window.__dc.state.entities.find(e => e.dbgFoe); return e ? { hp: e.hp, opened: !!e.opened, x: e.x, y: e.y } : null })
  // rooted again each call: the timer runs down by itself
  const pin = () => ev(() => { const e = window.__dc.state.entities.find(e => e.dbgFoe); if (e) { e.rootTimer = 999; e.inCombat = true } })
  const placed = await ev(() => {
    const s = window.__dc.state, p = s.player
    const ok = (x, y) => s.map[y]?.[x]?.tile === 1
    const spots = [[4, 0], [-4, 0], [0, 4], [0, -4]]
    for (const [dx, dy] of spots) {
      const x = p.x + dx, y = p.y + dy
      if (!ok(x, y)) continue
      const e = window.__dc.spawnFoe({ kind: 'monster', variant: 'strong' }, x, y)
      if (!e) continue
      e.hp = e.maxHp = 40; e.inCombat = true; e.rootTimer = 999; e.dbgFoe = true
      return { dx, dy, x, y }
    }
    return null
  })
  check(!!placed, 'a strong spider placed four tiles from the driven member', JSON.stringify(placed))
  if (!placed) throw STOP
  await shot('1-spider')

  // 1. three seconds with no key: its hp stays 40
  for (const until = Date.now() + 3000; Date.now() < until; await sleep(150)) await pin()
  let f = await foe()
  check(!!f && f.hp === 40 && !f.opened, 'helpers leave an awake foe nobody opened alone', JSON.stringify(f))
  await shot('2-left-alone')

  // 2. the Warrior beside it, facing it, one blow
  const dmg = await ev(([placed]) => {
    const s = window.__dc.state, p = s.player, e = s.entities.find(e => e.dbgFoe)
    const face = placed.dx > 0 ? 'east' : placed.dx < 0 ? 'west' : placed.dy > 0 ? 'south' : 'north'
    p.x = e.x - Math.sign(placed.dx); p.y = e.y - Math.sign(placed.dy)
    p.px = p.x * 32 + 16; p.py = p.y * 32 + 16; p.facing = face
    // the Warrior starts unarmed and cannot swing: a plain sword (the 'mauno' cheat's letters would toggle the map and mute)
    p.weapon = { weaponType: 'sword', name: 'Sword', damage: 8 }
    return p.weapon.damage
  }, [placed])
  await sleep(200)
  await pin()
  // a helper has attacked when one of its attack timers is running or the
  // spider's last striker (struckBy) is not the driven member
  const helperActs = () => ev(() => {
    const s = window.__dc.state, m = s.party.members, e = s.entities.find(e => e.dbgFoe)
    const acts = Object.keys(m).filter(k => m[k] !== s.player && ['attackTimer', 'meleeCooldown', 'rangedCooldown', 'magicCooldown', 'offCooldown'].some(t => (m[k][t] ?? 0) > 0))
    const by = e?.struckBy
    return { acts, by, byHelper: by !== undefined && m[by] !== s.player }
  })
  const base = await helperActs()   // helpers idle before the blow: nothing running yet
  await page.keyboard.down('Space'); await sleep(120); await page.keyboard.up('Space')   // held a few frames: a keypress between two frames is not seen
  let helped = false, h = base
  for (const until = Date.now() + 4000; Date.now() < until && !helped; await sleep(100)) {
    await pin()
    f = await foe()
    h = await helperActs()
    helped = !!f && f.opened && (h.acts.length > 0 || h.byHelper)
  }
  const diag = () => ev(() => { const s = window.__dc.state, p = s.player, e = s.entities.find(e => e.dbgFoe); return JSON.stringify({ wpn: p.weapon?.name ?? null, cd: p.meleeCooldown, d: e ? +Math.hypot(e.px - p.px, e.py - p.py).toFixed(1) : null, facing: p.facing }) })
  check(helped, "the driven member's blow opens it and the helpers join",
    `hp ${f ? f.hp : 'spider missing'} of 40, weapon damage ${dmg}, opened ${f?.opened}, idle before ${JSON.stringify(base.acts)}, then ${JSON.stringify(h.acts)}, struckBy ${h.by}` + (helped ? '' : ', ' + await diag()))
  await shot('3-opened')
  console.log(`     checks took ${((Date.now() - t0) / 1000).toFixed(1)} s`)

  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) {
  if (e !== STOP) check(false, 'the run finished', String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))
} finally {
  try { await app?.close() } catch {}
  fs.rmSync(PROFILE, { recursive: true, force: true })
  console.log(`     total ${((Date.now() - T0) / 1000).toFixed(1)} s`)
}
process.exit(failed ? 1 : 0)
