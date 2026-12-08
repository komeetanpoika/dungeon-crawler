// The dragon boss in the real game: a scripted minute in the level-0 arena.
//
//   node tools/dragon-lab/live-check.mjs [shots-dir]      (from the repo root; needs a display, DISPLAY=:0 on WSLg)
//
// It writes arena-config.json (gitignored) with the vector boss and a sturdy
// hero, starts Electron with --dcdebug, types the level0 cheat and then puts
// the hero where each check needs him through window.__dc.state. Checked: a
// blade at the flank glances, a blade at the head bites, the wings throw off a
// hero who hugs the body, a phase opens with a roar and the second with a
// charge, the third takes off, burns a line, lands and is winded, and the
// dragon can be killed. Any page error fails it. Screenshots go to shots-dir.
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const ROOT = process.cwd()
const SHOTS = process.argv[2] ?? path.join(os.tmpdir(), 'dragon-live')
fs.mkdirSync(SHOTS, { recursive: true })
const CONFIG = path.join(ROOT, 'arena-config.json')
const hadConfig = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : null
fs.writeFileSync(CONFIG, JSON.stringify({
  size: { w: 30, h: 22 },
  enemies: [{ kind: 'dragon_boss', x: 15, y: 9 }],
  chests: [],
  player: { x: 15, y: 19, weaponType: 'sword', hp: 400 },
}, null, 2))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

const app = await electron.launch({
  executablePath: path.join(ROOT, 'node_modules/electron/dist/electron'),
  args: ['--no-sandbox', ROOT, '--dcdebug'],
  env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' },
  timeout: 30_000,
})
const errors = []
try {
  await sleep(5000)
  const page = app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  for (const k of ['l', 'e', 'v', 'e', 'l', '0']) { await page.keyboard.press(k); await sleep(150) }
  await sleep(2000)
  const shot = name => page.screenshot({ path: path.join(SHOTS, name + '.png') })

  // helpers that live in the page
  await page.evaluate(() => {
    const T = 32
    const st = () => window.__dc.state
    const boss = () => st().entities.find(e => e.type === 'dragon_boss')
    const put = (px, py) => { const p = st().player; p.px = px; p.py = py; p.x = Math.floor(px / T); p.y = Math.floor(py / T); p.knockback = null }
    const face = (tx, ty) => { const p = st().player, dx = tx - p.px, dy = ty - p.py; p.facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'east' : 'west') : (dy >= 0 ? 'south' : 'north') }
    const key = (type, k) => window.dispatchEvent(new KeyboardEvent(type, { key: k }))
    window.__lab = {
      boss, put, face, key,
      snap: () => { const b = boss(), p = st().player; return b ? { state: b.state, hp: b.hp, phase: b.phase, lift: b.lift, glances: b.glances ?? 0, px: b.px, py: b.py, facing: b.facing, php: p.hp, ppx: p.px, ppy: p.py, fire: st().fireZones.length } : { dead: true, php: p.hp } },
      // hold the dragon still and harmless, or let it go
      hold: on => { window.__hold = on },
      log: [],
    }
    setInterval(() => {
      const b = boss(); if (!b) return
      if (window.__hold) { b.attackCooldown = 99; b.crowd = 0 }
      window.__lab.log.push([performance.now() | 0, b.state, b.hp, +(b.lift ?? 0).toFixed(2), st().fireZones.length])
    }, 40)
  })
  const snap = () => page.evaluate(() => window.__lab.snap())
  const states = async () => [...new Set(await page.evaluate(() => window.__lab.log.splice(0).map(r => r[1])))]
  const swing = async ms => { await page.evaluate(() => window.__lab.key('keydown', ' ')); await sleep(ms); await page.evaluate(() => window.__lab.key('keyup', ' ')) }

  const start = await snap()
  check('the arena holds the dragon, awake or asleep', !!start.state, JSON.stringify(start))
  await shot('00-start')

  // 1. a blade at the flank glances
  await page.evaluate(() => {
    const L = window.__lab, b = L.boss(); L.hold(true); b.inCombat = true
    const side = b.facing + Math.PI / 2
    L.put(b.px + Math.cos(side) * (1.5 * 32 + 16), b.py + Math.sin(side) * (1.5 * 32 + 16)); L.face(b.px, b.py)
  })
  const before = await snap()
  await swing(900)
  const flank = await snap()
  check('a blade at the flank glances: no damage, the glance is counted', flank.hp === before.hp && flank.glances > before.glances, `hp ${before.hp} -> ${flank.hp}, glances ${flank.glances}`)
  await shot('01-flank-glance')

  // 2. a blade at the head bites
  const headHit = async () => {
    await page.evaluate(async () => {
      const L = window.__lab, b = L.boss()
      const { headWorld } = await import('./systems/dragon-rig.js')
      const { mouth, ang } = headWorld(b)
      L.put(mouth.x + Math.cos(ang) * 14, mouth.y + Math.sin(ang) * 14); L.face(mouth.x - Math.cos(ang) * 20, mouth.y - Math.sin(ang) * 20)
    })
    await swing(500)
  }
  // 2. on guard the head turns a blade too; spent, it takes it double
  const open = secs => page.evaluate(s => { const b = window.__lab.boss(); b.state = 'spent'; b.stateTimer = s; b.stateDur = s; b.lunge = 1; b.neckRear = 0 }, secs)
  // (it may still be finishing the attack it met the hero with: wait for it to be back on guard)
  for (let i = 0; i < 40 && (await snap()).state !== 'idle'; i++) await sleep(150)
  const h0 = await snap()
  await headHit()
  const hGuard = await snap()
  check('on guard a blade at the head glances too', hGuard.hp === h0.hp && hGuard.glances > h0.glances, `hp ${h0.hp} -> ${hGuard.hp}, glances ${hGuard.glances}`)
  await open(6)
  for (let i = 0; i < 4 && (await snap()).hp === h0.hp; i++) await headHit()
  const h1 = await snap()
  check('a blade at the head of a spent dragon bites', h1.hp < h0.hp, `hp ${h0.hp} -> ${h1.hp}`)
  await shot('02-head-hit')
  await page.evaluate(() => { const b = window.__lab.boss(); b.state = 'idle'; b.stateTimer = 0; b.lunge = 0 })

  // 3. the wings throw off a hero who hugs the body
  await page.evaluate(() => {
    const L = window.__lab, b = L.boss(); L.hold(false); b.attackCooldown = 99
    const side = b.facing + Math.PI / 2
    L.put(b.px + Math.cos(side) * (1.5 * 32 + 16), b.py + Math.sin(side) * (1.5 * 32 + 16)); L.log.length = 0
  })
  await sleep(1400); await shot('03-buffet-warning')
  await sleep(1400)
  const seen3 = await states(), after3 = await snap()
  const thrown = Math.hypot(after3.ppx - after3.px, after3.ppy - after3.py) / 32
  check('the wings throw off a hero who hugs the body', seen3.includes('buffet') && thrown > 3.5, `states ${seen3.join(',')}; hero now ${thrown.toFixed(1)} tiles off`)

  // 4. the second phase: a roar, then a charge
  await page.evaluate(() => { const L = window.__lab, b = L.boss(); L.hold(false); b.hp = Math.floor(b.maxHp * 0.6); L.put(b.px + Math.cos(b.facing) * 8 * 32, b.py + Math.sin(b.facing) * 8 * 32); L.log.length = 0 })
  await sleep(700); await shot('04-roar')
  let seen4 = []
  for (let i = 0; i < 30 && !seen4.includes('charge_wind'); i++) { await sleep(150); seen4 = seen4.concat(await states()) }
  await sleep(450); await shot('05-charge-warning')
  await sleep(2500)
  seen4 = [...new Set(seen4.concat(await states()))]
  check('the second phase opens with a roar and a charge', seen4.includes('roar') && seen4.includes('charge_wind') && seen4.includes('charge'), seen4.join(','))
  check('the charge ends in a stun at the wall, or a skid', seen4.includes('stunned') || seen4.includes('spent'), seen4.join(','))
  await shot('06-after-charge')

  // 5. the third phase: takeoff, a burning line, the landing, winded
  await page.evaluate(() => { const L = window.__lab, b = L.boss(); b.hp = Math.floor(b.maxHp * 0.25); L.log.length = 0 })
  let seen5 = [], fire = 0, air = false
  for (let i = 0; i < 80 && !seen5.includes('winded'); i++) {
    await sleep(150)
    const s = await snap(); fire = Math.max(fire, s.fire); air ||= s.lift > 0.9
    if (s.state === 'strafe' && !seen5.includes('shot-strafe')) { await shot('07-strafe'); seen5.push('shot-strafe') }
    if (s.state === 'hover' && !seen5.includes('shot-hover')) { await sleep(900); await shot('08-landing-warning'); seen5.push('shot-hover') }
    seen5 = seen5.concat(await states())
  }
  seen5 = [...new Set(seen5)]
  check('the third phase takes off, burns a line, lands and is winded',
    ['roar', 'takeoff', 'strafe', 'hover', 'dive', 'winded'].every(s => seen5.includes(s)) && air && fire > 0, `${seen5.join(',')}; fire zones ${fire}`)
  await shot('09-winded')

  // 6. it can be killed
  await page.evaluate(() => { const L = window.__lab; L.hold(true); L.boss().hp = 1 })
  await open(8)
  for (let i = 0; i < 6 && !(await snap()).dead; i++) await headHit()
  await sleep(600)
  const end = await snap()
  check('the dragon dies to a blow on the head', !!end.dead)
  await shot('10-dead')
  check('the hero lived through the script', end.php > 0, `hp ${end.php}`)
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
} finally {
  await app.close().catch(() => {})
  if (hadConfig === null) fs.rmSync(CONFIG, { force: true }); else fs.writeFileSync(CONFIG, hadConfig)
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed; screenshots in ${SHOTS}`)
process.exit(failed.length ? 1 : 0)
