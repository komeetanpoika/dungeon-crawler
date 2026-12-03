// A live check of the party in the real game: Electron on this display with a
// throwaway profile, Adventure, the `party` cheat, following, switching, a cave
// and back (the purse must survive), and a reload that brings the party back.
// One ok/FAIL line per check, non-zero exit on any failure. One to two
// minutes on this machine (56 s idle, about 2 min under load: the Wilds start
// twice, and each wait for them gives up after 60 s); it stops at once with
// a FAIL if they never start.
//
//   node tools/party/live-check.mjs [shots-dir]
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? os.tmpdir())
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-party-live-'))
fs.mkdirSync(SHOTS, { recursive: true })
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
  const shot = name => page.screenshot({ path: path.join(SHOTS, `party-${name}.png`) })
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
  // the lead and each follower, in tiles, as numbers: the distances are read in the page
  const spread = () => ev(() => {
    const s = window.__dc.state, p = s.player, m = s.party?.members
    if (!m) return null
    const d = o => Math.hypot(o.px - p.px, o.py - p.py) / 32
    return { n: Object.keys(m).length, ds: Object.keys(m).filter(k => m[k] !== p).map(k => d(m[k])) }
  })
  const near = (sp, max) => !!sp && sp.n === 3 && sp.ds.length === 2 && sp.ds.every(d => d <= max)
  const fmt = sp => sp ? `members ${sp.n}, distances ${sp.ds.map(d => d.toFixed(1)).join('/')}` : 'no party'

  const started = await startAdventure()
  check(started, 'the Wilds started', started ? '' : 'no run after 60 s: nothing else is checked')
  if (!started) throw STOP
  await page.bringToFront()
  await sleep(500)

  // 1. type party
  await page.keyboard.type('party', { delay: 60 })
  await sleep(800)
  let sp = await spread()
  check(near(sp, 2), 'party: three members, both followers within 2 tiles', fmt(sp))
  await shot('1-party')

  // 2. hold D for 2 s
  await page.keyboard.down('d')
  await sleep(2000)
  await page.keyboard.up('d')
  sp = await spread()
  // 3.5, not 3: the follow walk aims at the slot, not the lead, so the trail at the moment the lead stops reads about 3 tiles (it settles on the slot after)
  check(near(sp, 3.5), 'hold D 2 s: both followers within 3.5 tiles', fmt(sp))
  await shot('2-walked')

  // 3. Shift
  await page.keyboard.press('Shift')
  await sleep(300)
  const sw = await ev(() => { const s = window.__dc.state; return { archer: s.player === s.party.members.ranged, oldLeadFollows: s.party.members.melee !== s.player && !!s.party.members.melee } })
  check(sw.archer && sw.oldLeadFollows, 'Shift: the Archer drives, the Warrior follows', JSON.stringify(sw))
  await sleep(1200)
  await shot('3-archer')

  // 4. Shift twice more
  await page.keyboard.press('Shift'); await sleep(300)
  await page.keyboard.press('Shift'); await sleep(300)
  const home = await ev(() => { const s = window.__dc.state; return s.player === s.party.members.melee })
  check(home, 'Shift twice more: back on the Warrior')
  await sleep(800)

  // 5. a cave and back
  const arch = await ev(() => {
    const s = window.__dc.state, p = s.player, o = window.__dc.wilds.origin
    const c = [...s.caveEntrances].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]
    return c ? { x: c.x, y: c.y, label: c.label, X: c.x + o.wx * 80, Y: c.y + o.wy * 80 } : null
  })
  check(!!arch, 'a cave mouth is in the window')
  if (arch) {
    const placeWorld = (X, Y) => ev(([X, Y]) => {
      const o = window.__dc.wilds.origin, p = window.__dc.state.player
      p.x = X - o.wx * 80; p.y = Y - o.wy * 80; p.px = p.x * 32 + 16; p.py = p.y * 32 + 16
    }, [X, Y])
    const walkable = (X, Y) => ev(([X, Y]) => {
      const o = window.__dc.wilds.origin, s = window.__dc.state
      const c = s.map[Y - o.wy * 80]?.[X - o.wx * 80]
      return !!c && c.tile === 1
    }, [X, Y])
    // the tile beside the arch: try south, north, east, west; step in by a key
    const sides = [['s', 0, 1, 'w'], ['n', 0, -1, 's'], ['e', 1, 0, 'a'], ['w', -1, 0, 'd']]
    let how = 'placed beside the arch and stepped on with a key'
    let entered = false
    for (const [, dx, dy, key] of sides) {
      if (!(await walkable(arch.X + dx, arch.Y + dy))) continue
      await placeWorld(arch.X + dx, arch.Y + dy)
      await sleep(1800)   // the followers catch up (or are set down beside)
      await page.keyboard.down(key)
      for (let i = 0; i < 12 && !entered; i++) { await sleep(100); entered = await ev(() => !!window.__dc.state.cave) }
      await page.keyboard.up(key)
      if (entered) break
    }
    if (!entered) {
      how = 'placed straight onto the arch (no key step worked)'
      await placeWorld(arch.X, arch.Y)
      await sleep(700)
      entered = await ev(() => !!window.__dc.state.cave)
    }
    console.log(`     cave entry: ${how}`)
    await sleep(900)
    // 2.5, not 2: a follower's slot is 1.5 tiles behind the lead's facing, which
    // measures up to 2.2 in a straight line facing north or west (party.md, stage 5 tuning)
    sp = await spread()
    check(entered && near(sp, 2.5), 'the cave: entered, both followers within 2.5 tiles', fmt(sp))
    await shot('4-cave')
    await ev(() => { window.__dc.state.player.coins = 7 })
    // step off the stairs and back on: the game's own rule, with the lead put on the stairs
    await ev(() => { const s = window.__dc.state; s.cave.offStairs = true; const p = s.player, st = s.cave.stairs; p.x = st.x; p.y = st.y; p.px = st.x * 32 + 16; p.py = st.y * 32 + 16 })
    await sleep(900)
    const out = await ev(() => { const s = window.__dc.state; return { cave: !!s.cave, coins: s.player.coins, big: s.map.length === 240 } })
    sp = await spread()
    check(!out.cave && out.big && out.coins === 7 && near(sp, 2.5), 'back on the surface: coins 7, both followers within 2.5 tiles', JSON.stringify(out) + ', ' + fmt(sp))
    await shot('5-surface')
  }

  // 6. reload, start the Wilds again
  await sleep(500)
  await page.reload()
  await sleep(3000)
  const ok2 = await startAdventure()
  await sleep(800)
  sp = ok2 ? await spread() : null
  check(ok2 && !!sp && sp.n === 3, 'reload and start again: the party has three members', fmt(sp))
  await shot('6-reloaded')

  // 7. the fight: two wolves four tiles from the party, no key held
  if (ok2 && sp && sp.n === 3) {
    const wolfCount = () => ev(() => window.__dc.state.entities.filter(e => e.species === 'wolf' && e.id?.startsWith('dbg') && e.hp > 0).length)
    const placeWolves = (who = null, r0 = 4) => ev(([who, r0]) => {
      const s = window.__dc.state, p = who ? s.party.members[who] : s.player
      const ok = (x, y) => s.map[y]?.[x]?.tile === 1
      const spots = []
      for (let r = r0; r <= r0 + 2 && spots.length < 2; r++)
        for (let a = 0; a < 16 && spots.length < 2; a++) {
          const x = Math.round(p.x + r * Math.cos(a * Math.PI / 8)), y = Math.round(p.y + r * Math.sin(a * Math.PI / 8))
          if (ok(x, y) && !spots.some(q => q.x === x && q.y === y)) spots.push({ x, y })
        }
      return spots.map(q => !!window.__dc.spawn('wolf', q.x, q.y)).length
    }, [who, r0])
    const clearWolves = () => ev(() => {
      const es = window.__dc.state.entities
      for (let i = es.length - 1; i >= 0; i--) if (es[i].species === 'wolf' && es[i].id?.startsWith('dbg')) es.splice(i, 1)
    })
    const members = () => ev(() => { const m = window.__dc.state.party.members; return { ranged: { hp: m.ranged.hp, fainted: !!m.ranged.fainted }, lead: window.__dc.state.player === m.melee ? 'melee' : window.__dc.state.player === m.ranged ? 'ranged' : 'magic' } })
    const placed = await placeWolves()
    check(placed === 2, 'two wolves placed four or more tiles from the party', `placed ${placed}`)
    // 7a. a follower damages a wolf within 5 s, nothing pressed (the lead can only be hurt, not swing)
    let hurt = false
    // the 5 s run from the moment a wolf has noticed the party (it takes a few seconds to: the wolf's own sight)
    const noticedAt = { t: 0 }
    for (const until = Date.now() + 15_000; Date.now() < until && !hurt && !(noticedAt.t && Date.now() - noticedAt.t > 5000); await sleep(150)) {
      if (!noticedAt.t && await ev(() => window.__dc.state.entities.some(e => e.id?.startsWith('dbg') && e.ai?.mode === 'chase'))) noticedAt.t = Date.now()
      hurt = await ev(() => window.__dc.state.entities.some(e => e.id?.startsWith('dbg') && e.species === 'wolf' && (e.hp < e.maxHp || e.hp <= 0)))
    }
    const dbgW = await ev(() => { const s = window.__dc.state; return window.__dc.state.entities.filter(e => e.id?.startsWith('dbg')).map(e => ({ hp: e.hp, mode: e.ai?.mode, d: +Math.hypot(e.x - s.player.x, e.y - s.player.y).toFixed(1), hostile: e.hostile, inCombat: e.inCombat })) })
    check(hurt, 'with no key held, a follower damages a wolf within 5 s of its noticing', JSON.stringify(dbgW))
    await shot('7-fight')
    // 7b. a follower on 1 hp faints when struck: fresh wolves, the Archer on 1 hp
    await clearWolves(); await sleep(300)
    await ev(() => { const m = window.__dc.state.party.members; m.melee.hp = m.melee.maxHp; m.magic.hp = m.magic.maxHp; m.ranged.hp = 1; m.ranged.fainted = false })
    await placeWolves('ranged', 2)   // by the Archer himself, so he is the nearest to strike
    let fell = false
    for (const until = Date.now() + 20_000; Date.now() < until && !fell; await sleep(100)) {
      fell = (await members()).ranged.fainted
      await ev(() => { const m = window.__dc.state.party.members; m.melee.hp = m.melee.maxHp; m.magic.hp = m.magic.maxHp })   // only the Archer may go down
      if (!fell && (await wolfCount()) === 0) await placeWolves('ranged', 2)   // the others killed them first: two more
    }
    const mm = await members()
    check(fell, 'a follower on 1 hp faints when struck', `hp ${mm.ranged.hp}, fainted ${mm.ranged.fainted}`)
    await shot('8-fainted')
    // 7c. Shift skips it (the lead is the Warrior; the Archer is next)
    const before = (await members()).lead
    await page.keyboard.press('Shift'); await sleep(400)
    const after = (await members()).lead
    check(fell && before === 'melee' && after === 'magic', 'Shift skips the fainted member', `${before} -> ${after}`)
    // 7d. wolves removed: back up with 1 hp within 4 s
    await clearWolves()
    // a blow dealt or taken keeps the party in the fight for PARTY.blowMemory (3 s): the 4 s start when that has run out
    for (const until = Date.now() + 4000; Date.now() < until && await ev(() => window.__dc.state.party.blowT > 0); await sleep(100));
    let up = false
    for (const until = Date.now() + 4000; Date.now() < until && !up; await sleep(100)) {
      const m = await members(); up = !m.ranged.fainted && m.ranged.hp >= 1
    }
    const m2 = await members()
    check(up && m2.ranged.hp === 1, 'with the wolves gone, the fainted member is up with 1 hp within 4 s', `hp ${m2.ranged.hp}, fainted ${m2.ranged.fainted}`)
    await shot('9-woke')
  }

  // 8. errors
  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) {
  if (e !== STOP) check(false, 'the run finished', String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))
} finally {
  try { await app?.close() } catch {}
  fs.rmSync(PROFILE, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
