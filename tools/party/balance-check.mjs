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

  // champions: the cheat calls an ogre champion; hurt, drawn out past its leash while it
  // chases, it must walk home and heal. Found each poll by its mark (a struck monster is replaced).
  await ev(() => { window.__dc.state.entities = window.__dc.state.entities.filter(e => !e.dbgFoe) })
  await page.keyboard.type('crown', { delay: 60 })
  await sleep(800)
  const champ = () => ev(() => {
    const e = window.__dc.state.entities.find(e => e.champion === true && /ogre/i.test(e.kind ?? e.type ?? e.name ?? ''))
      ?? window.__dc.state.entities.find(e => e.champion === true)
    if (!e) return null
    const h = e.home
    return { kind: e.kind ?? e.type ?? e.name, hp: e.hp, maxHp: e.maxHp, mode: e.ai?.mode ?? null, home: h, leash: e.leash,
      tiles: h ? +(Math.hypot(h.x * 32 + 16 - e.px, h.y * 32 + 16 - e.py) / 32).toFixed(1) : null, x: e.x, y: e.y }
  })
  const ogreHp = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'renderer/data/monsters/ogre.json'), 'utf8')).stats.hp
  let c = await champ()
  check(!!c && c.maxHp === 4 * ogreHp && c.hp === c.maxHp && c.leash === 10, "the cheat calls a champion ogre with four times an ogre's health",
    JSON.stringify(c) + `, ogre def hp ${ogreHp}`)
  if (!c) throw STOP
  await shot('champion')

  // hurt it, then put it 12 tiles from home on a clear line with the driven member three tiles from it,
  // so it notices the party and chases past its leash
  const moved = await ev(() => {
    let hpBefore = null
    const s = window.__dc.state, p = s.player
    const e = s.entities.find(e => e.champion === true)
    const ok = (x, y) => s.map[y]?.[x]?.tile === 1 && !s.map[y][x].over
    const line = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) if (!ok(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n))) return false; return true }
    const h = e.home
    const dirs = []
    for (const r of [12, 13, 11.5]) for (let a = 0; a < 360; a += 15) dirs.push([Math.round(r * Math.cos(a * Math.PI / 180)), Math.round(r * Math.sin(a * Math.PI / 180))])
    for (const [dx, dy] of dirs) {
      const x = h.x + dx, y = h.y + dy
      if (!ok(x, y) || !line(h.x, h.y, x, y)) continue
      for (const [qx, qy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
        if (!ok(x + qx, y + qy)) continue
        e.hp = Math.round(e.maxHp / 2)
        hpBefore = e.hp
        e.x = x; e.y = y; e.px = x * 32 + 16; e.py = y * 32 + 16
        if (e.ai) { e.ai.path = undefined; e.ai.pathTarget = null; e.ai.repath = 0 }   // a set-down body has no path from where it stood
        p.x = x + qx; p.y = y + qy; p.px = p.x * 32 + 16; p.py = p.y * 32 + 16
        return { x, y, dx, dy, hpBefore, maxHp: e.maxHp, home: { x: h.x, y: h.y } }
      }
    }
    return null
  })
  check(!!moved && moved.hpBefore < moved.maxHp, 'the champion is hurt and set down 12 tiles from home with the party beside it', JSON.stringify(moved))
  if (!moved) throw STOP
  const seen = []
  let sawReturn = false, healed = false, homeKept = true
  const tw = Date.now()
  for (const until = Date.now() + 10_000; Date.now() < until && !healed; await sleep(50)) {
    c = await champ()
    if (!c) continue
    if (seen[seen.length - 1] !== c.mode) seen.push(c.mode)
    if (c.mode === 'return') sawReturn = true
    // a home moved to where the body stands (a give-up) would also read as healed within 3 tiles: it must be the home it was set down from
    homeKept = c.home?.x === moved.home.x && c.home?.y === moved.home.y
    healed = sawReturn && homeKept && c.tiles <= 3 && c.hp === c.maxHp
  }
  check(healed, 'past its leash it walks home (home unchanged) and heals', `home kept ${homeKept}, modes ${JSON.stringify(seen)}, last ${JSON.stringify(c)}, ${((Date.now() - tw) / 1000).toFixed(1)} s` + (healed ? '' : ', ' + await ev(() => { const e = window.__dc.state.entities.find(e => e.champion); return e ? JSON.stringify({ px: Math.round(e.px), py: Math.round(e.py), path: e.ai?.path === undefined ? 'undef' : e.ai.path === null ? 'null' : e.ai.path.length, giveUp: e.ai?.giveUp, inCombat: e.inCombat }) : 'gone' })))

  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) {
  if (e !== STOP) check(false, 'the run finished', String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))
} finally {
  try { await app?.close() } catch {}
  fs.rmSync(PROFILE, { recursive: true, force: true })
  console.log(`     total ${((Date.now() - T0) / 1000).toFixed(1)} s`)
}
process.exit(failed ? 1 : 0)
