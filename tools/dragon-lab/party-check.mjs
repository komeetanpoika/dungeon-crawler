// The dragon with the party, on the web build: `level0` from the title brings
// the Archer and the Mage, the dragon is the overhauled one, and in a fight it
// can only watch one of them: the helpers hurt its neck while it is busy with
// another member, it turns on whoever hurt it most, and they step out of its way.
// Hands off: the driven Warrior opens the fight with one swing, then stands
// beside its head as the one it goes for and does nothing (given 500 hp, and
// put back there every two seconds); the helpers answer.
//   node tools/dragon-lab/party-check.mjs [url] [shots-dir] [secs]
// (url default http://localhost:5193; a web server must be running there)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const url = process.argv[2] ?? 'http://localhost:5193'
const shots = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null
const secs = Number(process.argv[4] ?? 45)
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
  check('the dragon is the overhauled one', start.lunge !== undefined, `hp ${start.hp}/${start.maxHp}, state ${start.state}`)

  // the bare arena lays its weapons in chests round the walls: the Warrior
  // takes the first one's blade (as if he had opened it)
  const armed = await page.evaluate(() => {
    const s = window.__dc.state, m = s.party.members.melee
    const c = s.entities.find(e => e.contents?.type === 'weapon')
    if (!c) return null
    const { type, ...w } = c.contents
    m.weapon = w
    m.hp = m.maxHp = 500
    return m.weapon?.weaponType ?? null
  })
  check('the ring has a blade for the Warrior', !!armed, armed ?? 'none')

  const place = async (who, dx, dy) => page.evaluate(([who, dx, dy]) => {
    const s = window.__dc.state, d = s.entities.find(e => e.type === 'dragon_boss'), m = s.party.members[who]
    m.px = d.px + dx * 32; m.py = d.py + dy * 32; m.x = Math.floor(m.px / 32); m.y = Math.floor(m.py / 32); m._wpx = m.px; m._wpy = m.py
  }, [who, dx, dy])
  await place('ranged', -3, 6); await place('magic', 3, 6)
  // the player's opening: the Warrior at the dragon's side swings once (the
  // scales turn it, which still opens the fight), then steps off six tiles
  await place('melee', 0, 2)
  await page.evaluate(() => { window.__dc.state.party.members.melee.facing = 'north' })
  await page.keyboard.down(' '); await page.waitForTimeout(120); await page.keyboard.up(' ')
  await page.waitForTimeout(300)
  const opened = await page.evaluate(() => !!window.__dc.state.entities.find(e => e.type === 'dragon_boss')?.opened)
  check('the Warrior\'s first blow opens the dragon', opened)
  // then he stands in front of it, beside its head, as the one it goes for
  // (put back there every two seconds, since its blows throw him), so the
  // helpers get the moments it is busy with him
  const tank = () => page.evaluate(() => {
    const s = window.__dc.state, d = s.entities.find(e => e.type === 'dragon_boss'), m = s.party.members.melee
    const f = d.facing, ox = Math.cos(f) * 5.2 * 32 - Math.sin(f) * 1.6 * 32, oy = Math.sin(f) * 5.2 * 32 + Math.cos(f) * 1.6 * 32
    m.px = d.px + ox; m.py = d.py + oy; m.x = Math.floor(m.px / 32); m.y = Math.floor(m.py / 32); m._wpx = m.px; m._wpy = m.py
    d.aimKey = 'melee'
  })
  await tank()
  const keep = setInterval(() => { tank().catch(() => {}) }, 2000)
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/start.png` }) }

  const seen = await page.evaluate(secs => new Promise(res => {
    const out = { dealt: {}, targets: {}, turns: 0, states: {}, fainted: [], helperHpLost: {}, gameOver: false, hpEnd: null, maxHp: null }
    const s0 = window.__dc.state
    const hp0 = {}
    for (const [k, m] of Object.entries(s0.party.members)) hp0[k] = m.hp
    let lastHp = null, lastAim, frames = 0
    const t0 = performance.now()
    const tick = () => {
      const s = window.__dc.state
      const d = s.entities.find(e => e.type === 'dragon_boss')
      frames++
      if (d) {
        if (lastHp !== null && d.hp < lastHp) out.dealt[d.struckBy ?? '?'] = (out.dealt[d.struckBy ?? '?'] ?? 0) + (lastHp - d.hp)
        lastHp = d.hp
        out.hpEnd = d.hp; out.maxHp = d.maxHp
        out.states[d.state] = (out.states[d.state] ?? 0) + 1
        if (d.aimKey !== undefined) out.targets[d.aimKey] = (out.targets[d.aimKey] ?? 0) + 1
        if (lastAim !== undefined && d.aimKey !== lastAim) out.turns++
        lastAim = d.aimKey
      } else out.hpEnd = 0
      for (const [k, m] of Object.entries(s.party?.members ?? {})) {
        if ((m.fainted || m.hp <= 0) && !out.fainted.includes(k)) out.fainted.push(k)
        if (k !== 'melee') out.helperHpLost[k] = Math.max(out.helperHpLost[k] ?? 0, hp0[k] - m.hp)
      }
      if (performance.now() - t0 < secs * 1000 && !s.gameOver && d) setTimeout(tick, 50)
      else res({ ...out, gameOver: !!s.gameOver, secs: Math.round((performance.now() - t0) / 1000) })
    }
    tick()
  }), secs)
  clearInterval(keep)
  if (shots) await page.screenshot({ path: `${shots}/after.png` })
  console.log(JSON.stringify(seen))
  const helpers = (seen.dealt.ranged ?? 0) + (seen.dealt.magic ?? 0)
  check('the helpers hurt it', helpers > 0, `dealt ${JSON.stringify(seen.dealt)}, hp ${seen.hpEnd}/${seen.maxHp}`)
  console.log(`info: targets (frames) ${JSON.stringify(seen.targets)}, turns ${seen.turns}`)
  console.log(`info: helper hp lost ${JSON.stringify(seen.helperHpLost)}, fainted ${seen.fainted.join(',') || 'nobody'}, ${seen.secs} s`)
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
process.exit(results.every(Boolean) ? 0 : 1)
