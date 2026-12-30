// A live check of the two who join, in the real game: Electron on this display
// with a throwaway profile, the Wilds on a fresh profile (no party), a Wilds
// cave whose boss room holds a bound captive, the captive refusing to go while
// the boss lives, the Archer joining in the coat once the boss is dead, the
// Mage joining in the robe at a rite's end on the surface, a reload that brings
// the party of three back, and the title's Dungeon Rush starting with three.
// One ok/FAIL line per check, non-zero exit on any failure. About a minute on
// this machine (the Wilds start twice and Dungeon Rush once; each wait for a
// run gives up after 60 s and stops the check with a FAIL). The boss's fall
// and each join open a pausing toast; the check closes each with Enter.
//
//   node tools/party/join-check.mjs [shots-dir]
//
// The title is driven by the keyboard (Enter confirms the focused entry):
// the title's signpost canvas lies over the buttons and takes a click.
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PARTY } from '../../renderer/data/party.js'
import { RITE_DURATION } from '../../renderer/systems/rites.js'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? os.tmpdir())
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-party-join-'))
fs.mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let failed = false
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' - ' + extra : ''}`); if (!ok) failed = true }
const note = text => console.log(`     ${text}`)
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
  const ev = (fn, arg) => page.evaluate(fn, arg)
  // the whole window, and a crop of its middle (the camera keeps the driven member there)
  const shot = async name => {
    await page.screenshot({ path: path.join(SHOTS, `join-${name}.png`) })
    const { w, h } = await ev(() => ({ w: window.innerWidth, h: window.innerHeight }))
    const cw = Math.min(w, 360), ch = Math.min(h, 270)
    await page.screenshot({ path: path.join(SHOTS, `join-${name}-near.png`), clip: { x: Math.round((w - cw) / 2), y: Math.round((h - ch) / 2), width: cw, height: ch } })
  }
  // polls `fn` every `step` ms until it gives something truthy or `ms` run out (then null)
  const waitFor = async (fn, ms, step = 100) => {
    for (const until = Date.now() + ms; Date.now() < until; await sleep(step)) { const v = await fn(); if (v) return v }
    return null
  }

  // The title, by the keyboard: wait for its buttons, walk down to `label`, Enter.
  const titleUp = () => ev(() => {
    const el = document.getElementById('menu-overlay')
    const btns = [...(el?.querySelectorAll('.menu-btn') ?? [])]
    return !!el && el.style.display !== 'none' && btns.some(b => b.textContent === 'Adventure')
  })
  const selectedLabel = () => ev(() => document.querySelector('#menu-overlay .menu-btn.selected')?.textContent ?? null)
  // (The Wilds have no button: `label` null types their cheat.)
  const startFromTitle = async (label, ready) => {
    if (!(await waitFor(titleUp, 30_000, 200))) return 'no title after 30 s'
    await page.bringToFront()
    await sleep(300)
    if (!label) {
      await page.keyboard.type('wilds', { delay: 60 })
      return (await waitFor(ready, 60_000, 250)) ? null : 'the Wilds: no run after 60 s'
    }
    for (let i = 0; i < 6 && (await selectedLabel()) !== label; i++) { await page.keyboard.press('ArrowDown'); await sleep(120) }
    const sel = await selectedLabel()
    if (sel !== label) return `the title would not select ${label} (selected: ${sel})`
    await page.keyboard.press('Enter')
    return (await waitFor(ready, 60_000, 250)) ? null : `${label}: no run after 60 s`
  }
  const wildsReady = () => ev(() => !!(window.__dc?.state?.wilds && window.__dc.wilds))
  const rushReady = () => ev(() => { const s = window.__dc?.state; return !!s && !s.wilds && s.level === 1 })

  // Who has joined, and what the joiners wear (the party's shared gear, read through any member).
  const roster = () => ev(() => {
    const s = window.__dc.state, m = s.party?.members
    if (!m) return { keys: [], lead: null }
    return {
      keys: Object.keys(m),
      lead: Object.keys(m).find(k => m[k] === s.player) ?? null,
      coat: m.ranged?.gear?.ranged?.garb?.garbType ?? null,
      robe: m.magic?.gear?.magic?.garb?.garbType ?? null,
      at: Object.keys(m).map(k => `${k} ${m[k].x},${m[k].y}`).join(' '),
    }
  })
  const fmtRoster = r => `members [${r.keys.join(', ')}], lead ${r.lead}, ranged garb ${r.coat}, magic garb ${r.robe}${r.at ? `; tiles ${r.at}` : ''}`
  // The pausing toast's title while it is up, else null.
  const toastTitle = () => ev(() => {
    const r = document.getElementById('toast-overlay')
    return r && r.style.display === 'flex' ? (r.querySelector('.sign-title')?.textContent ?? '') : null
  })
  // Enter closes the toast (ui/toast.js); true once it is gone.
  const dismissToast = async () => {
    if ((await toastTitle()) === null) return true
    await page.keyboard.press('Enter')
    return !!(await waitFor(async () => (await toastTitle()) === null, 2000))
  }
  // Any other toasts that came up (a queued one opens a frame after the last
  // closes) are closed too and named, so the game runs on.
  const clearToasts = async () => {
    for (let i = 0; i < 5; i++) {
      await sleep(250)
      const t = await toastTitle()
      if (t === null) return
      note(`another toast closed: ${JSON.stringify(t)}`)
      await dismissToast()
    }
  }
  // The driven member set down on tile (x, y) of the map in hand.
  const place = (x, y) => ev(([x, y]) => {
    const p = window.__dc.state.player
    p.x = x; p.y = y; p.px = x * 32 + 16; p.py = y * 32 + 16; p._wpx = p.px; p._wpy = p.py
  }, [x, y])
  const topUp = () => ev(() => { const p = window.__dc.state.player; p.hp = p.maxHp })

  await sleep(3000)

  // 1. the Wilds on a fresh profile, and no party
  let why = await startFromTitle(null, wildsReady)
  check(!why, 'the Wilds started on a fresh profile', why ?? '')
  if (why) throw STOP
  await sleep(800)
  let r = await roster()
  const alone = await ev(() => { const s = window.__dc.state; return !s.party || (Object.keys(s.party.members).length === 1 && !!s.party.members.melee) })
  check(alone, 'the Wilds start with no party (the Warrior alone)', fmtRoster(r))
  await shot('1-start')

  // 2. Into a cave: the nearest arch first; a cave with no captive (no boss) is left by its stairs for the next
  const arches = await ev(() => {
    const s = window.__dc.state, p = s.player, seen = new Set(), out = []
    for (const c of [...s.caveEntrances].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))) {
      if (seen.has(c.label)) continue
      seen.add(c.label)
      const o = window.__dc.wilds.origin
      out.push({ X: c.x + o.wx * 80, Y: c.y + o.wy * 80, label: c.label, d: Math.round(Math.hypot(c.x - p.x, c.y - p.y)) })
    }
    return out
  })
  check(arches.length > 0, 'a cave mouth is in the Wilds window', `${arches.length} caves`)
  if (!arches.length) throw STOP
  const placeWorld = (X, Y) => ev(([X, Y]) => {
    const o = window.__dc.wilds.origin, p = window.__dc.state.player
    p.x = X - o.wx * 80; p.y = Y - o.wy * 80; p.px = p.x * 32 + 16; p.py = p.y * 32 + 16; p._wpx = p.px; p._wpy = p.py
  }, [X, Y])
  const inCave = () => ev(() => !!window.__dc.state.cave)
  const leaveCave = async () => {
    await ev(() => { const s = window.__dc.state; s.cave.offStairs = true; const p = s.player, st = s.cave.stairs; p.x = st.x; p.y = st.y; p.px = st.x * 32 + 16; p.py = st.y * 32 + 16; p._wpx = p.px; p._wpy = p.py })
    return !!(await waitFor(async () => !(await inCave()), 3000))
  }
  const captiveNow = () => ev(() => {
    const s = window.__dc.state, c = s.entities.find(e => e.type === 'captive')
    const boss = s.entities.find(e => e.isBoss)
    return c ? { x: c.x, y: c.y, boss: boss ? { x: boss.x, y: boss.y, hp: boss.hp, kind: boss.species ?? boss.type } : null } : null
  })
  let cap = null, entered = false, tried = []
  for (const a of arches.slice(0, 3)) {
    await placeWorld(a.X, a.Y)
    entered = !!(await waitFor(inCave, 10_000))
    tried.push(`${a.label} at ${a.d} tiles: ${entered ? 'entered' : 'not entered'}`)
    if (!entered) break
    await clearToasts()
    cap = await captiveNow()
    if (cap) break
    tried[tried.length - 1] += ', no captive'
    if (!(await leaveCave())) { tried[tried.length - 1] += ', could not leave'; break }
    await sleep(600)
  }
  note(`caves tried: ${tried.join('; ')}`)
  check(entered, 'into a cave: in a cave within 10 s of standing on its arch')
  if (!entered) throw STOP
  check(!!cap, 'a bound captive is in the cave\'s entities', cap ? `captive at ${cap.x},${cap.y}; boss ${cap.boss?.kind} at ${cap.boss?.x},${cap.boss?.y} hp ${cap.boss?.hp}` : 'none in the caves tried')
  if (!cap) throw STOP

  // the free floor tiles beside the captive, each with the key that walks from it onto the captive
  const freeSides = () => ev(([cx, cy]) => {
    const s = window.__dc.state, boss = s.entities.find(e => e.isBoss && e.hp > 0)
    const out = []
    for (const [dx, dy, key] of [[0, 1, 'w'], [0, -1, 's'], [1, 0, 'a'], [-1, 0, 'd']]) {
      const x = cx + dx, y = cy + dy
      if (s.map[y]?.[x]?.tile !== 1 || s.entities.some(e => e.x === x && e.y === y)) continue
      out.push({ x, y, key, dBoss: boss ? Math.hypot(x - boss.x, y - boss.y) : 0 })
    }
    return out.sort((a, b) => b.dBoss - a.dBoss)   // the side away from a live boss first
  }, [cap.x, cap.y])
  const besides = await freeSides()
  if (besides.length) {
    await topUp()
    await place(besides[0].x, besides[0].y)
    await sleep(400)
    await shot('2-captive')
    // what else stands in the boss room (for reading the screenshots)
    note(`near the captive: ${await ev(([cx, cy]) => window.__dc.state.entities
      .filter(e => e.type !== 'captive' && Math.max(Math.abs(e.x - cx), Math.abs(e.y - cy)) <= 6)
      .map(e => `${e.species ?? e.kind ?? e.type}${e.isBoss ? ' (boss)' : ''} at ${e.x},${e.y}${e.hp != null ? ` hp ${e.hp}` : ''}`).join(', '), [cap.x, cap.y])}`)
  }

  // 3. The lead on the captive's tile, the boss alive: no Archer after 1 s (and the bound thought)
  await topUp()
  await place(cap.x, cap.y)
  let thought = null
  for (const until = Date.now() + 1000; Date.now() < until; await sleep(100)) {
    const b = await ev(() => { const f = window.__dc.state.feedback?.bubble; return f && f.kind === 'thought' ? f.text : null })
    if (b === PARTY.captiveBound) thought = b
  }
  r = await roster()
  const still = await captiveNow()
  check(!r.keys.includes('ranged') && !!still, 'on the captive with the boss alive: no Archer after 1 s, the captive stays',
    `${fmtRoster(r)}; thought ${JSON.stringify(thought)}; boss hp ${still?.boss?.hp}`)
  check(thought === PARTY.captiveBound, 'the lead thinks the bound line at the captive', JSON.stringify(thought))
  await shot('3-bound')

  // 4. The boss's hp set to 0; the lead beside the captive walks onto it with a key: the Archer within 2 s, in the coat.
  // The lead steps off the captive first: standing on it when the boss dies frees it with no step.
  const offAt = (await freeSides())[0]
  if (offAt) await place(offAt.x, offAt.y)
  else await place(cap.x + 2, cap.y)   // (no free side: anywhere off it)
  await sleep(200)
  await ev(() => { for (const e of window.__dc.state.entities) if (e.isBoss) e.hp = 0 })
  // its fall settles first: the body goes, the key drops, and the first boss of
  // its kind on a profile says so in a pausing toast (closed here, or the game
  // stands paused through the walk)
  const fell = await waitFor(() => ev(() => !!window.__dc.state.dropSpawned), 4000)
  note(`the boss ${fell ? 'fell and dropped its key' : 'had dropped no key after 4 s'}`)
  // a fresh profile has seen no boss of its kind: the boss-falls toast, with a
  // line that points at the captive bound in its cave (PARTY.captiveCue)
  const fallTitle = await waitFor(toastTitle, 1500)
  const fallLines = fallTitle === null ? [] : await ev(() => [...document.querySelectorAll('#toast-overlay .sign-line')].map(l => l.textContent))
  check(fallLines.includes(PARTY.captiveCue), 'the boss-falls toast points at the captive', `${JSON.stringify(fallTitle)}: ${JSON.stringify(fallLines)}`)
  await shot('4-boss-falls')
  await clearToasts()
  await topUp()
  const side = (await freeSides())[0]   // again: whoever stood beside the captive has moved
  if (!side) note('no free floor beside the captive: the lead is set down on it instead of walking')
  if (side) await place(side.x, side.y)
  await sleep(500)
  const early = (await roster()).keys.includes('ranged')   // joined before any step onto the captive: wrong
  const t0 = Date.now()
  if (side) await page.keyboard.down(side.key)
  if (!side) await place(cap.x, cap.y)
  let joined = null
  for (const until = Date.now() + 2000; Date.now() < until && !joined; await sleep(50)) {
    const t = await toastTitle()
    if (t !== null && t !== PARTY.join.ranged.title) { note(`a toast came up during the walk and was closed: ${JSON.stringify(t)}`); await dismissToast() }
    joined = await ev(() => {
      const s = window.__dc.state, m = s.party?.members?.ranged
      return m ? { x: m.x, y: m.y, coat: m.gear?.ranged?.garb?.garbType ?? null, captiveGone: !s.entities.some(e => e.type === 'captive'), bow: m.ranged?.weaponType ?? null, arrows: m.ammo?.arrow ?? 0 } : null
    })
  }
  if (side) await page.keyboard.up(side.key)
  const tJoin = Date.now() - t0
  check(!early && !!joined && joined.coat === 'ranger', 'boss dead, walked onto the captive: the Archer joins within 2 s, in the coat',
    early ? 'the Archer had joined before the lead stepped onto the captive'
      : joined ? `after ${tJoin} ms at ${joined.x},${joined.y} (captive sat at ${cap.x},${cap.y}); garb ${joined.coat}; bow ${joined.bow}, arrows ${joined.arrows}` : 'no Archer after 2 s')
  check(!!joined?.captiveGone, 'the freed captive has left the cave\'s entities')
  let tt = await waitFor(toastTitle, 1500)
  check(tt === PARTY.join.ranged.title, 'the ranger\'s join toast is up', JSON.stringify(tt))
  await shot('4-archer-toast')
  check(await dismissToast(), 'Enter closes the toast and the game runs on')
  await clearToasts()
  await sleep(1200)
  r = await roster()
  check(r.keys.length === 2 && r.lead === 'melee', 'a party of two, the Warrior still driven', fmtRoster(r))
  await shot('5-archer')

  // back out by the stairs: the rite's end saves only on the surface
  await clearToasts()
  const out = await leaveCave()
  const where = await ev(() => { const s = window.__dc.state, p = s.player; return `lead at ${p.x},${p.y}${s.cave ? `, stairs ${s.cave.stairs.x},${s.cave.stairs.y}, offStairs ${s.cave.offStairs}` : ''}, toast ${document.getElementById('toast-overlay')?.style.display}` })
  check(out, 'out of the cave by its stairs, the Archer with the party', `${fmtRoster(await roster())}; ${where}`)
  if (!out) throw STOP
  await sleep(1000)
  await clearToasts()

  // 5. The rite's end on the surface: the Mage within 2 s, in the robe
  await ev(dur => { const s = window.__dc.state, p = s.player; s.rite = { t: dur - 0.05, dur, garb: 'robe', cx: p.px, cy: p.py } }, RITE_DURATION)
  let mage = null
  for (const until = Date.now() + 2000; Date.now() < until && !mage; await sleep(50)) {
    mage = await ev(() => {
      const s = window.__dc.state, m = s.party?.members?.magic, p = s.player
      if (!m) return null
      const robes = s.player.inventory.filter(i => i.kind === 'garb' && i.payload?.garbType === 'robe').length
      const floating = s.entities.filter(e => e.type === 'floating_item' && e.contents?.garbType === 'robe').length
      return { robe: m.gear?.magic?.garb?.garbType ?? null, d: +Math.hypot(m.px - p.px, m.py - p.py).toFixed(0), rite: !!s.rite, robes, floating }
    })
  }
  check(!!mage && mage.robe === 'robe', 'the rite\'s end: the Mage joins within 2 s, in the robe',
    mage ? `garb ${mage.robe}, ${mage.d} px from the lead, rite over ${!mage.rite}, robes in the bag ${mage.robes}, robes on the ground ${mage.floating}` : 'no Mage after 2 s')
  check(!!mage && mage.robes === 0 && mage.floating === 0, 'no second robe in the bag or on the ground')
  tt = await waitFor(toastTitle, 1500)
  check(tt === PARTY.join.magic.title, 'the wizard\'s join toast is up', JSON.stringify(tt))
  await shot('6-mage-toast')
  check(await dismissToast(), 'Enter closes the toast and the game runs on')
  await clearToasts()
  await sleep(1500)
  r = await roster()
  check(r.keys.length === 3, 'a party of three', fmtRoster(r))
  await shot('7-mage')

  // 6. A reload: the party of three comes back from the save
  await sleep(800)
  await page.reload()
  why = await startFromTitle(null, wildsReady)
  if (!why) await sleep(800)
  r = why ? { keys: [] } : await roster()
  check(!why && r.keys.length === 3 && r.coat === 'ranger' && r.robe === 'robe', 'a reload and the Wilds again: the party of three is back, the coat and the robe on',
    why ?? fmtRoster(r))
  await shot('8-reloaded')

  // 7. The title's Dungeon Rush: three members
  await page.reload()
  why = await startFromTitle('Dungeon Rush', rushReady)
  if (!why) await sleep(800)
  r = why ? { keys: [] } : await roster()
  check(!why && r.keys.length === 3, 'Dungeon Rush from the title: three members', why ?? fmtRoster(r))
  await shot('9-rush')

  // 8. errors
  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) {
  if (e !== STOP) check(false, 'the run finished', String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '))
  if (errors.length) check(false, 'no page errors', errors.slice(0, 3).join(' | '))
} finally {
  try { await app?.close() } catch {}
  fs.rmSync(PROFILE, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
