// The dragon with the party, on the web build: `level0` from the title brings
// the Archer and the Mage, the dragon is the overhauled one, and in a fight
// the helpers' shots meet its scales (a glance on guard, damage in an opening).
// Hands off: the driven Warrior is set down in front of the dragon and does
// nothing; the dragon picks its targets, the helpers answer.
//   node tools/dragon-lab/party-check.mjs [url] [shots-dir]
// (url default http://localhost:5193; a web server must be running there)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const url = process.argv[2] ?? 'http://localhost:5193'
const shots = process.argv[3] ?? null
const errors = []
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`) }

const browser = await chromium.launch({ args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 693 } })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await page.goto(url + '/?dcdebug')
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await page.keyboard.type('level0', { delay: 60 })
  await page.waitForFunction(() => window.__dc?.state?.level === 0 && window.__dc.state.entities.some(e => e.type === 'dragon_boss'), null, { timeout: 30_000 })
  await page.waitForTimeout(500)

  const start = await page.evaluate(() => {
    const s = window.__dc.state
    const d = s.entities.find(e => e.type === 'dragon_boss')
    return { members: Object.keys(s.party?.members ?? {}), hp: d.hp, maxHp: d.maxHp, lunge: d.lunge, state: d.state }
  })
  check('level0 brings the whole party', ['melee', 'ranged', 'magic'].every(k => start.members.includes(k)), start.members.join(','))
  check('the dragon is the overhauled one', start.lunge !== undefined && start.maxHp === 60, `hp ${start.hp}/${start.maxHp}, state ${start.state}`)

  // the bare arena lays its weapons in chests round the walls: the Warrior
  // takes the first one's blade (as if he had opened it)
  const armed = await page.evaluate(() => {
    const s = window.__dc.state, m = s.party.members.melee
    const c = s.entities.find(e => e.contents?.type === 'weapon')
    if (!c) return null
    const { type, ...w } = c.contents
    m.weapon = w
    return m.weapon?.weaponType ?? null
  })
  check('the ring has a blade for the Warrior', !!armed, armed ?? 'none')

  // the Warrior set down five tiles south of the dragon, the helpers beside him
  await page.evaluate(() => {
    const s = window.__dc.state, d = s.entities.find(e => e.type === 'dragon_boss')
    const T = 32
    const place = (m, dx) => { m.px = d.px + dx * T; m.py = d.py + 5 * T; m.x = Math.floor(m.px / T); m.y = Math.floor(m.py / T); m._wpx = m.px; m._wpy = m.py }
    const ms = s.party.members
    place(ms.melee, 0); place(ms.ranged, -2); place(ms.magic, 2)
  })
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/start.png` }) }

  // the player's opening: the Warrior steps to the dragon's side, swings once
  // (the scales turn it, which still opens the fight), and steps back
  await page.evaluate(() => {
    const s = window.__dc.state, d = s.entities.find(e => e.type === 'dragon_boss'), m = s.party.members.melee
    m.px = d.px; m.py = d.py + 2 * 32; m.x = Math.floor(m.px / 32); m.y = Math.floor(m.py / 32); m._wpx = m.px; m._wpy = m.py
    m.facing = 'north'
  })
  await page.keyboard.down(' '); await page.waitForTimeout(120); await page.keyboard.up(' ')
  await page.waitForTimeout(400)
  const opening = await page.evaluate(() => {
    const d = window.__dc.state.entities.find(e => e.type === 'dragon_boss')
    return { opened: !!d.opened, glances: d.glances ?? 0, hp: d.hp }
  })
  check('the Warrior\'s first blow opens the dragon', opening.opened, `glances ${opening.glances}, hp ${opening.hp}`)

  const seen = await page.evaluate(() => new Promise(res => {
    const s0 = window.__dc.state
    const out = { helpersEngaged: false, glances: 0, struckBy: new Set(), states: new Set(), opened: false, minHp: Infinity, shotsNear: 0, fainted: new Set() }
    const t0 = performance.now()
    const tick = () => {
      const s = window.__dc.state
      const d = s.entities.find(e => e.type === 'dragon_boss')
      if (d) {
        out.minHp = Math.min(out.minHp, d.hp)
        out.states.add(d.state)
        if (d.opened) out.opened = true
        if (d.struckBy) out.struckBy.add(d.struckBy)
        out.glances = Math.max(out.glances, (s.hitEffects ?? []).filter(h => h.glance).length + out.glances * 0)
        for (const p of s.projectiles) if (p.friendly && Math.hypot(p.px - d.px, p.py - d.py) < 3 * 32) out.shotsNear++
      }
      for (const [k, m] of Object.entries(s.party?.members ?? {})) { if (m.fainted || m.hp <= 0) out.fainted.add(k); if (k !== 'melee' && m.fight?.engaged) out.helpersEngaged = true }
      if (performance.now() - t0 < 40_000 && !s.gameOver) setTimeout(tick, 50)
      else res({ ...out, struckBy: [...out.struckBy], states: [...out.states], fainted: [...out.fainted], gameOver: !!s.gameOver, secs: Math.round((performance.now() - t0) / 1000) })
    }
    tick()
  }))
  if (shots) await page.screenshot({ path: `${shots}/after.png` })
  console.log(JSON.stringify(seen))
  check('the dragon was opened (it struck a member)', seen.opened)
  check('it woke and fought', seen.states.some(st => st !== 'idle' && st !== 'sleep'), seen.states.join(','))
  check('the helpers took the dragon on', seen.helpersEngaged, `${seen.shotsNear} shot-frames near it`)
  // (the helpers do not dodge: a bite that lands on one leaves no opening, so
  // their shots mostly glance; this reports what they managed, it does not judge it)
  console.log(`info: glances ${seen.glances}, struck by ${seen.struckBy.join(',') || 'nobody'}, hp low ${seen.minHp}, fainted ${seen.fainted.join(',') || 'nobody'}`)
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
process.exit(results.every(Boolean) ? 0 : 1)
