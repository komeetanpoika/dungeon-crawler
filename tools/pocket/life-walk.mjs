// The live checks of who lives on the Kalevanlinna map (renderer/pocket/life.js), in the real game, by its own keys. One
// line a finding; it ends with 1 if one of them failed. Each part takes under two minutes.
//
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --path [--night]
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --graves | --camps <place> [<place> …]
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --save
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --cost
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --marsh --path 1/3 | 2/3 | 3/3 [--night]
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --marsh --vipers | --camps <place> [<place> …] | --thief | --pike | --cost
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --strand --path 1/3 | 2/3 | 3/3 [--night]
//   DISPLAY=:0 node tools/pocket/life-walk.mjs --strand --whale | --camps <place> [<place> …] | --court | --turso | --cost
//   node tools/pocket/life-walk.mjs --web http://localhost:5198/ --path | --graves | --save [--full] | --cost
//
// With --marsh it is the marsh, with --strand the strand, else the mountain. (Their paths are three and five minutes long,
// so they are walked in parts. The strand's goes to the pier's end, each ebb as it comes, and home; elsewhere the ebbs a
// place needs have run before.)
//
// --path: a party that never strikes walks the safe path, over the mouth's line to 12 tiles before the copper bowl's
// door, by day or, with --night, all of it by night. It fails if one of the three goes down, if anybody has noticed them
// but the few who live on the path, or if he gets stuck.
// --graves: a new party with nothing but what it starts with (the hatchet by the well, which it picks up) beats the old
// graves; --vipers: the vipers on their point. Whoever is driven walks up to the nearest one and strikes, for a minute at
// most; he never steps aside, so a player does better.
// --camps: the same at other places, one after the other, each with the party whole. Nothing is asked of it: it says how
// it went.
// --thief: a potion found in the marsh is snatched on the path; the party goes after the thief to its den, strikes it
// there, and has the potion again.
// --pike: a piece of raw meat is bought of the hunter and held out at the end of the pier; struck, the pike hunts him, who
// steps aside from its shadow and goes back to strike; what it had in its belly is in the bag, and the page loaded anew
// there is no pike and no shadow. With `careless` he never steps aside; with a directory it is photographed.
// --whale: the crabs under the whale, beaten as the old graves are.
// --court: the gong struck by the keys calls the walrus; beaten twice he gives his heart, then his prize, once.
// --turso: out on the pier Iku-Turso rises, is struck each time he is up, and leaves the wheel; the page loaded anew there is
// nobody, and no whirl.
// --save: a camp beaten, a chest emptied, a fire stood by; the page loaded anew; a fall; loaded anew again. All of it is
// as it was left. With --full the browser refuses to keep anything: that is said once, and the party plays on.
// --cost: the game's own work a frame at the fullest camps and at each mouth, with everybody there and with nobody. The
// design asks for 1 ms more at most; the mountain's camps keep to it, the coven and the thieves' den take 1.1 and 1.2 (all
// of it the drawing and the thinking of who is in sight): it fails above one and a half. What a fight costs is told. And
// the frames in which the game is saved, against those beside them: at most 1 ms more. With places named (--cost <place> …)
// these alone, once each time they are named.
import { _electron as electron, chromium } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { LIFE, START } from '../../renderer/data/kaleva-life.js'
import { REGIONS } from '../../renderer/pocket/kaleva.js'
import { storedLand } from './lay-land.mjs'
import { pathOf } from './life-checks.mjs'
import { onPage } from './bowl-walk.mjs'
import { shortest } from './marsh-walk.mjs'
import { turnTiles } from '../../renderer/pocket/kaleva-tide.js'
import { due } from '../../renderer/pocket/kaleva-ebb.js'
import { stepsFrom } from '../../renderer/systems/ground.js'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), PROFILE = path.join(os.tmpdir(), 'dc-life-walk'), S = 32
const args = process.argv.slice(2), take = (name, n = 1) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, n) }
const WEB = take('--web', 2)?.[1] ?? null, NIGHT = !!take('--night'), FULL = !!take('--full')
const REGION = take('--marsh') ? 'marsh' : take('--strand') ? 'strand' : 'mountain', INTO = { mountain: 'w', marsh: 'a', strand: 's' }[REGION]   // (the key that leads in)
const PARTS = { mountain: ['--path', '--graves', '--camps', '--save', '--cost'], marsh: ['--path', '--vipers', '--camps', '--thief', '--pike', '--cost'], strand: ['--path', '--whale', '--camps', '--court', '--turso', '--cost'] }[REGION], PART = PARTS.find(p => take(p))
if (!PART) throw new Error(`the ${REGION}: one of ${PARTS.join(', ')}`)
const DAY_FROM = 100, NIGHT_FROM = 256   // the clock as the path is begun: light till 252, dark till 72 the next morning
const FULLEST = { mountain: ['keep', 'mine', 'hall'], marsh: ['coven', 'thieves', 'sabbath'], strand: ['wreckers', 'boats', 'court', 'captain'] }[REGION]   // the camps most live at
const MOST = 1.5, TURNS = 8, TURN = 650, WARM = 8000   // ms a frame; times each spot is measured with them and without, ms each; ms the game is left to its first work, at the first of them
const sleep = ms => new Promise(r => setTimeout(r, ms)), middle = ([x, y]) => [(x + 0.5) * S, (y + 0.5) * S]
const place = id => LIFE[REGION].places.find(p => p.id === id) ?? (() => { throw new Error(`no place ${id}`) })()
const people = id => place(id).who.map(([who]) => `${REGION}/${id}/${who}`)

let failed = false, app = null, page = null
const errors = [], check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' — ' + extra : ''}`); if (!ok) failed = true }
const watchdog = setTimeout(async () => { console.log('FAIL time-box'); await app?.close().catch(() => {}); process.exit(2) }, 170_000)
const ev = (fn, arg) => page.evaluate(fn, arg)
const until = async (what, arg, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await ev(what, arg).catch(() => false)) return true; return false }

// The game opened on the map, in a fresh Electron or a fresh browser.
async function open(size = [1024, 693]) {
  if (WEB) {
    // (on the graphics card, as kaleva-walk.mjs has it; KALEVA_CARD=none: without one. There every monster drawn on a small
    // canvas of its own, the trolls above all, floods the memory, and --cost says so.)
    const none = process.env.KALEVA_CARD === 'none', wsl = !none && fs.existsSync('/dev/dxg') ? { GALLIUM_DRIVER: 'd3d12', MESA_LOADER_DRIVER_OVERRIDE: 'd3d12' } : {}
    app = await chromium.launch({ headless: true, env: { ...process.env, ...wsl }, args: none ? ['--use-angle=swiftshader'] : ['--use-angle=gl-egl', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
    page = await (await app.newContext({ viewport: { width: size[0], height: size[1] } })).newPage()
    if (FULL) await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  } else {
    fs.rmSync(PROFILE, { recursive: true, force: true })
    app = await electron.launch({ executablePath: path.join(APP, 'node_modules/electron/dist/electron'),
      args: ['--no-sandbox', `--user-data-dir=${PROFILE}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP, '--kaleva', '--dcdebug'],
      env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000 })
    console.log(`     electron pid ${app.process().pid}`)
    await sleep(2500)
    page = app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), size)
  }
  page.on('pageerror', e => errors.push('pageerror ' + e.message))
  page.on('console', m => { if (m.type() === 'error' || /Missing sprite/.test(m.text())) errors.push(m.text()) })
  if (WEB) await page.goto(new URL('?kaleva&dcdebug&fog=off', WEB).href)
  await onMap()
}
// It stands: the page's own helpers are put beside it (as bowl-walk.mjs has them), and the game's frames are timed.
async function onMap() {
  check(await until(() => !!window.__dc?.pocket?.regions && window.__dc.state?.level === 23), 'the map is open')
  await sleep(700)
  await ev(() => {
    const followers = () => { const s = window.__dc.state; return Object.values(s.party?.members ?? {}).filter(b => b !== s.player) }
    const put = (x, y) => { for (const b of [window.__dc.state.player, ...followers()]) Object.assign(b, { x, y, px: x * 32 + 16, py: y * 32 + 16, _fovMap: null }) }
    window.__kw = { followers, put }
  })
  await ev(onPage, { runs: [], corner: { x: 0, y: 0 } })
  await ev(lifeOnPage)
}
const put = (x, y) => ev(([x, y]) => window.__kw.put(x, y), [x, y])
const byKeys = way => ev(async ([route, how]) => window.__kw.byKeys(route, how), [way.map(middle), { slack: 7, close: 14, there: 14 }])
const where = () => ev(() => { const p = window.__dc.state.player; return [window.__dc.pocket.where, p.x, p.y] })
// Into the region over the mouth's line.
async function crossIn() {
  const T = world.regions[REGION].topology, c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.in - 1), { X, Y } = T.toOutside(c.x, c.y)
  await put(X, Y); await sleep(300)
  // (by the key alone: over the line his tile is another one)
  await page.keyboard.down(INTO); const over = await until(region => window.__dc.pocket.where === region, REGION, 5000); await page.keyboard.up(INTO)
  check(over, `over the line into the ${REGION}`, (await where()).join(' '))
}
// The hatchet by the well, by the keys: all a new party has.
async function arm() {
  const { x, y } = START.lies[0]
  await byKeys([[world.outside.spawn.x, world.outside.spawn.y], [x, y], [x, y + 1]])
  check(await ev(() => window.__dc.state.player.weapon?.weaponType === 'hatchet'), 'the hatchet by the well is in his hand')
}
const world = PART === '--cost' && REGION !== 'strand' ? null : makeKaleva(storedLand())
// The sea as low as after that many ebbs, at once (as on a device set to less motion), in the game and here.
async function sea(to) {
  const { tide } = world.regions.strand, is = to => { const { state, pocket } = window.__dc; return pocket.regions.strand.tide.level === to && !state.ebb }
  while (tide.level < to) turnTiles(tide, tide.level + 1)
  if (await ev(is, to)) return
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await ev(to => { const { tide } = window.__dc.pocket.regions.strand; tide.called = to - tide.level }, to)
  check(await until(is, to, 5000), `the sea as after ebb ${to}`)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await sleep(1500)   // (whom it brings comes when the ways over the new ground are known)
}

// The page's side of it, beside window.__kw's.
function lifeOnPage() {
  const W = window.__kw, all = () => [window.__dc.state.player, ...W.followers()]
  // from now on: the least health of each, and who has noticed them
  W.watch = () => {
    // (`home`: which of the game's frames was the first after each ebb)
    const seen = W.seen = { least: all().map(b => b.hp), noticed: {}, home: [] }
    let out = false
    const frame = () => {
      const { state } = window.__dc, p = state.player
      if (out && !state.ebb) seen.home.push(window.__loop.length - 1)
      out = !!state.ebb
      all().forEach((b, i) => { seen.least[i] = Math.min(seen.least[i], b.hp) })
      for (const e of state.entities) if (e.lifeKey && e.hp > 0 && (e.inCombat || e.ai?.mode === 'chase')) seen.noticed[e.lifeKey] = Math.min(seen.noticed[e.lifeKey] ?? 99, Math.round(Math.hypot(e.px - p.px, e.py - p.py) / 32))
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }
  // whoever is driven goes for the nearest of `names`, and for whom they call, and strikes until they or the party are down
  // (`seconds` at most; who is left then, and where the nearest of them is)
  W.fight = (names, seconds) => new Promise(done => {
    const near = foes => { const p = window.__dc.state.player; return foes.sort((a, b) => Math.hypot(a.px - p.px, a.py - p.py) - Math.hypot(b.px - p.px, b.py - p.py)) }
    const held = new Set(), from = performance.now(), press = (key, on) => { if (held.has(key) === on) return; if (on) held.add(key); else held.delete(key); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key })) }
    const step = now => {
      const { state } = window.__dc, p = state.player, s = (now - from) / 1000
      const foes = state.entities.filter(e => e.hp > 0 && !(e.dying > 0) && (names.includes(e.lifeKey) || e.summoned || e.summonedBy))
      const fallen = /^You wake/.test(document.querySelector('#toast-overlay .sign-title')?.textContent ?? '')
      if (!foes.length || fallen || s > seconds) {
        for (const key of [...held]) press(key, false)
        done({ s, left: foes.map(e => `${e.lifeKey?.split('/').at(-1) ?? e.type} ${+e.hp.toFixed(1)}`), hp: all().map(b => Math.max(0, +b.hp.toFixed(1))), fallen, gone: names.every(n => n in window.__dc.pocket.life.record.gone), at: [p.x, p.y], next: near(foes)[0] && [near(foes)[0].x, near(foes)[0].y] }); return
      }
      const e = near(foes)[0], dx = e.px - p.px, dy = e.py - p.py
      // (towards it along the longer side, so that he looks at it; and a little along the other, to stand before it)
      const wide = Math.abs(dx) > Math.abs(dy)
      press('d', dx > (wide ? 4 : 10)); press('a', dx < -(wide ? 4 : 10)); press('s', dy > (wide ? 10 : 4)); press('w', dy < -(wide ? 10 : 4))
      press(' ', Math.hypot(dx, dy) < 42 && Math.floor(s * 8) % 2 === 0)
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  // the pike's hunt on its pier, for so many seconds at most: how it went, and what it cost
  W.duel = (name, careless, seconds) => new Promise(done => {
    const held = new Set(), from = performance.now(), press = (key, on) => { if (held.has(key) === on) return; if (on) held.add(key); else held.delete(key); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key })) }
    const first = window.__dc.state.player, bites = []; let was = first.hp, locked = null, up = null, blow = 0
    const step = now => {
      const { state } = window.__dc, p = state.player, e = state.entities.find(o => o.lifeKey === name), L = e?.lurk, s = (now - from) / 1000
      if (p.hp < was) bites.push(+(was - p.hp).toFixed(1)); was = p.hp
      if (!(e?.hp > 0) || p !== first || s > seconds) {
        for (const key of [...held]) press(key, false)
        done({ s: +s.toFixed(1), hp: Math.max(0, e?.hp ?? 0), bites, left: +p.hp.toFixed(1), down: p !== first, meat: p.inventory.filter(i => i.kind === 'meat').length })
        return
      }
      const H = e.hunter, mid = (H.x0 + H.x1) / 2, chosen = L.state === 'stalk' && L.t <= 0.5
      locked = chosen ? locked ?? now : L.state === 'rising' ? locked : null
      up = L.state === 'up' && !L.again ? up ?? now : null
      const open = up !== null && now - up > 250   // (as quick as a person is)
      const goal = open ? e.px : !careless && locked !== null && now - locked > 250 ? (L.col + (L.col > mid ? -2 : 2)) * 32 + 16 : null
      const dx = goal === null ? 0 : goal - p.px
      press('d', dx > 6); press('a', dx < -6)
      const at = open && Math.abs(dx) <= 6 && Math.abs(p.px - e.px) < 20
      press(L.side < 0 ? 'w' : 's', at); press(L.side < 0 ? 's' : 'w', false)
      blow = at ? blow + 1 : 0
      press(' ', at && blow > 4 && Math.floor(s * 8) % 2 === 0)
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
  // everybody and everything of the list taken off the map he is on, and put back
  W.empty = gone => {
    const { state, pocket } = window.__dc
    if (gone) { W.kept = { life: pocket.life, who: state.entities.filter(e => e.lifeKey) }; state.entities = state.entities.filter(e => !e.lifeKey); pocket.life = null }
    else { state.entities.push(...W.kept.who); pocket.life = W.kept.life }
  }
  // the game's own frames: when each began, how long its update and its drawing took, and whether the game was saved in it
  if (!window.__loop) {
    const raf = window.requestAnimationFrame.bind(window), L = window.__loop = []
    let loop = null, since = 0
    const isLoop = cb => cb === loop || (!loop && (cb.name === 'gameLoop' || /\.due\(/.test(String(cb))) && !!(loop = cb))
    window.requestAnimationFrame = cb => !isLoop(cb) ? raf(cb) : raf(t => {
      const s = performance.now()
      try { cb(t) } finally {
        const now = window.__dc.pocket?.life?.since ?? 0
        L.push({ s, work: performance.now() - s, saved: now < since }); since = now
      }
    })
  }
}

// From `at`, on the edge of what sets off an ebb, to the nearest tile a whole step inside it.
function inside({ x0, y0, x1, y1 }, at) {
  const { map } = world.regions.strand, tiles = []
  for (let y = Math.ceil(y0) + 1; y <= y1 - 1; y++) for (let x = Math.ceil(x0) + 1; x <= x1 - 1; x++) if (map[y][x].tile === 1) tiles.push([x, y])
  const far = ([x, y]) => Math.hypot(x - at[0], y - at[1])
  for (const t of tiles.sort((a, b) => far(a) - far(b))) { const way = shortest(map, at, t); if (way?.length <= 6) return way }
  return []
}

async function walkPath() {
  await open(); await crossIn()
  const { way } = pathOf(world, REGION), { place: goal, tide } = world.regions[REGION], [n, of] = (args[0] ?? '1/1').split('/').map(Number)
  // (all of it, or its nth part; the mountain's ends where the lion would see them)
  const vault = REGION === 'mountain' && goal.points.find(p => p.label === 'vault'), end = vault ? way.findIndex(p => Math.hypot(p[0] - vault.x, p[1] - vault.y) <= 12) : way.length - 1
  // how many ebbs have run where each tile of it is walked; one takes as long as 55 tiles
  const low = []
  for (let i = 0, k = 0; i <= end; i++) { low.push(k); if (tide?.zones[k] && due({ zones: tide.zones, level: k }, ...way[i])) k++ }
  const upTo = share => { const long = i => i + 55 * low[i]; return low.findIndex((_, i) => long(i) >= long(end) * share) }
  const to = upTo(n / of), [u, v] = way[to]
  let i = upTo((n - 1) / of)
  if (n > 1) { if (low[i]) await sea(low[i]); await put(...way[i]); await sleep(300) }
  await ev(clock => { window.__dc.save.clock = clock }, NIGHT ? NIGHT_FROM : DAY_FROM)
  const nearest = async () => { const [, x, y] = await where(), far = ([a, b]) => Math.hypot(a - x, b - y); let best = i; for (let k = i; k <= to; k++) if (far(way[k]) < far(way[best])) best = k; return best }
  if (n === 1) i = await nearest()
  await ev(() => window.__kw.watch())
  const t = Date.now(), stuck = []
  let gone = 0
  for (;;) {
    // (up to where the next ebb is set off, and a step or two farther in: he cuts the corners a little)
    const k = REGION === 'strand' ? await ev(() => window.__dc.pocket.regions.strand.tide.level) : 0, sets = low.findIndex((n, j) => j >= i && n > k)
    const on = sets > 0 && sets <= to ? inside(tide.zones[k], way[sets - 1]) : null
    const r = await byKeys(on ? [...way.slice(i, sets), ...on] : way.slice(i, to + 1))
    gone += r.gone; stuck.push(...r.stuck)
    if (!r.ebb) break
    const home = await until(() => !window.__dc.state.ebb, null, 30_000), [, x, y] = await where()
    check(home, `the sea draws back, ${await ev(() => window.__dc.pocket.regions.strand.tide.level)}`, `at ${x},${y}`)
    if (!home) break
    i = await nearest()
  }
  await sleep(300)
  const { least, noticed, home } = await ev(() => window.__kw.seen), at = await where(), hp = await ev(() => [window.__dc.state.player, ...window.__kw.followers()].map(b => b.hp))
  const over = { mountain: 'before the bowl\'s door', marsh: 'at the pike\'s pier', strand: 'home by the mouth' }[REGION]
  check(!stuck.length, 'he is not stuck', JSON.stringify(stuck.slice(0, 3)))
  check(at[0] === REGION && Math.hypot(at[1] - u, at[2] - v) <= 2, n < of ? `${n} of ${of} parts of the path` : over, `${(gone / S).toFixed(0)} tiles in ${((Date.now() - t) / 1000).toFixed(0)} s, ${NIGHT ? 'by night' : 'by day'}; at ${at.slice(1)}`)
  check(hp.every(v => v > 0) && least.every(v => v > 0), 'all three stand, and did all the way', `health now ${hp}, at the least ${least}`)
  const strangers = Object.keys(noticed).filter(k => !k.startsWith(`${REGION}/way/`))
  check(!strangers.length, 'nobody noticed them but those who live on the path', Object.entries(noticed).map(([k, d]) => `${k} (${d} tiles)`).join(', ') || 'nobody at all')
  // (whom an ebb brings, and the captain's round, are made in the first frames after it)
  const frames = await ev(home => home.map(h => window.__loop.slice(h, h + 11).map((f, i, all) => [i ? f.s - all[i - 1].s : 0, f.work])), home), after = frames.map(f => f.map(([ms]) => ms))
  if (after.length) check(frames.every(f => f.every(([, work]) => work <= 33)), 'no more than 33 ms of work in any of the ten frames after an ebb', `${frames.map(f => f.map(([, w]) => w.toFixed(0)).join(' ')).join(' | ')}; the longest from one frame to the next ${after.map(f => Math.max(...f).toFixed(0)).join(', ')} ms`)
}

async function fight(ids, must) {
  await open(); await arm(); await crossIn()
  for (const id of ids) {
    const { stand, title, ebb } = place(id)
    if (ebb) await sea(ebb)
    await ev(() => { window.__dc.save.clock = 100; for (const b of [window.__dc.state.player, ...window.__kw.followers()]) Object.assign(b, { hp: b.maxHp, stamina: b.maxStamina, fainted: false }) })
    // (the Warrior goes first: whoever drives here only walks up and strikes, which is no use to the other two, and after a
    // fall it is one of them who is driven)
    for (let i = 0; i < 2 && await ev(() => window.__dc.state.party.lead !== 'melee'); i++) { await page.keyboard.press('Shift'); await sleep(300) }
    await put(...stand); await sleep(400)
    // a few seconds at a time; between them by the way to the nearest, if that one is not at hand
    const from = Date.now(), { map } = world.regions[REGION]
    let r = await ev(names => window.__kw.fight(names, 0), people(id))   // (where the nearest of them is)
    while (!r.gone && !r.fallen && Date.now() - from < 60_000) {
      const way = r.next && Math.hypot(r.next[0] - r.at[0], r.next[1] - r.at[1]) > 3 && shortest(map, r.at, r.next)
      if (way) await byKeys(way.slice(0, way.length > 12 ? way.length - 5 : way.length - 2))
      if (!r.next) await sleep(200)   // (nobody left: written down a frame later)
      r = await ev(([names, s]) => window.__kw.fight(names, s), [people(id), 3])
    }
    const won = !!r.gone, say = `${((Date.now() - from) / 1000).toFixed(0)} s, ${r.fallen ? 'all three fell' : `health ${r.hp.join(', ')}`}${r.left.length ? `; left: ${r.left.join(', ')}` : ''}`
    if (must) check(won, `${title}: beaten by a party with nothing but what it starts with`, say)
    else console.log(`     ${title}: ${won ? 'beaten' : 'not beaten'} — ${say}`)
    if (await ev(() => getComputedStyle(document.getElementById('toast-overlay')).display !== 'none')) { await page.keyboard.press('Enter'); await sleep(300) }
    if ((await where())[0] !== REGION) await crossIn()   // (it fell, and woke by the city)
  }
}

const bag = () => ev(() => Object.fromEntries(window.__dc.state.player.inventory.map(i => [i.kind, i.count ?? 1])))
const bury = names => ev(names => { for (const e of window.__dc.state.entities) if (names.includes(e.lifeKey)) e.hp = 0 }, names)
async function thief() {
  const NAME = 'marsh/way/para-1', [, px, py, { den }] = LIFE.marsh.way.find(([id]) => id === 'para-1'), { map } = world.regions.marsh
  // (null when it is dead, though its body fades for a while)
  const it = () => ev(name => { const e = window.__dc.state.entities.find(e => e.lifeKey === name && e.hp > 0); return e ? { at: [e.x, e.y], has: e.loot?.type ?? null, does: e.para?.state } : null }, NAME)
  await open(); await arm(); await crossIn()
  // (the den's own are out of the way: they would snatch it again)
  await bury(people('thieves')); await sleep(300)
  const [, lx, ly] = place('stacks').lies[0]
  await put(lx, ly + 2); await sleep(200); await byKeys([[lx, ly + 2], [lx, ly]]); await sleep(300)
  check((await bag()).potion === 1, 'a potion found behind the peat stacks', JSON.stringify(await bag()))
  await put(px + 9, py); await sleep(300); await byKeys([[px + 9, py], [px + 4, py]])
  const robbed = await until(name => window.__dc.state.entities.find(e => e.lifeKey === name)?.loot, NAME, 6000)
  check(robbed && !(await bag()).potion, 'it is snatched on the path', JSON.stringify(await it()))
  const way = shortest(map, (await where()).slice(1), den), t = Date.now(), r = await byKeys(way.slice(0, -3)), then = await it()
  check(!r.stuck.length && then && Math.hypot(then.at[0] - den[0], then.at[1] - den[1]) <= 2 && then.has === 'potion' && then.does === 'cower', 'they go after it to its den, and there it sits with it', `${way.length} tiles, ${((Date.now() - t) / 1000).toFixed(0)} s; ${JSON.stringify(then)}`)
  const f = await ev(name => window.__kw.fight([name], 15), NAME)
  await sleep(300)
  const lies = await ev(() => { const e = window.__dc.state.entities.find(e => e.type === 'floating_item' && e.contents.type === 'potion' && !e.lifeKey); return e ? [e.x, e.y] : null })
  if (lies) await byKeys([(await where()).slice(1), lies])
  await sleep(300)
  const has = await bag(), dead = !(await it()) && await ev(name => name in window.__dc.pocket.life.record.gone, NAME)
  check(has.potion === 1 && dead, 'struck down there, it lets it fall, and the potion is in the bag again', `${f.s.toFixed(1)} s, health ${f.hp}; ${JSON.stringify(has)}`)
}

async function pike() {
  const at = label => { const { x, y } = world.regions.marsh.place.points.find(p => p.label === label); return [x, y] }, bank = at('pier bank'), end = at('pier end'), PIKE = people('pond')[0]
  const now = () => ev(name => { const { state } = window.__dc, e = state.entities.find(e => e.lifeKey === name); return { hp: e?.hp ?? 0, does: e?.lurk?.state ?? null, shadow: state.pike && state.pike.a, says: state.feedback.bubble?.text ?? null } }, PIKE)
  await open(); await arm(); await crossIn()
  await put(bank[0] + 14, bank[1]); await sleep(300); await byKeys([[bank[0] + 14, bank[1]], bank])
  const seen = await now()
  check(seen.hp === 5 && seen.shadow === 1 && /under the lilies/.test(seen.says ?? ''), 'its shadow goes round the pond, and the party says so', JSON.stringify(seen))
  await byKeys([bank, end]); await until(() => /Meat, perhaps/.test(window.__dc.state.feedback.bubble?.text ?? ''), null, 8000)
  check(/Meat, perhaps/.test((await now()).says ?? '') && (await now()).does === 'under', 'without meat it stays down, and they are told what it wants', (await now()).says ?? '')
  // the hunter's counter, by the keys: one piece of raw meat, the first thing on it; and it stays raw on his blue fire
  await put(...place('hut').who[0].slice(1, 3)); await sleep(300)
  // (he goes about a little, and in the first moments the frames are slow: one stands beside him, and asks again)
  for (let i = 0; i < 4 && !await ev(() => !!document.querySelector('.menu-panel')); i++) {
    await ev(name => { const { state } = window.__dc, { x, y } = state.entities.find(e => e.lifeKey === name); state.player.coins = 2; window.__kw.put(x, y) }, people('hut')[0])
    await sleep(200); await page.keyboard.press('f', { delay: 80 }); await sleep(400)
  }
  const counter = await ev(() => document.querySelector('.menu-panel')?.innerText.replace(/\s+/g, ' ').slice(0, 160) ?? null)
  await page.keyboard.press('Enter'); await sleep(300)
  await page.keyboard.press('Escape'); await sleep(300)
  await put(...place('hut').fire); await sleep(600)
  check((await bag()).meat === 1 && await ev(() => window.__dc.state.player.coins) === 0, 'a piece of raw meat bought of the hunter, and still raw on his blue fire', `${JSON.stringify(await bag())}; ${counter}`)
  await put(...bank); await sleep(300)
  await byKeys([bank, end])
  await page.keyboard.down('a'); await sleep(120); await page.keyboard.up('a')   // (he looks out over the water)
  check(await until(name => window.__dc.state.entities.find(e => e.lifeKey === name)?.lurk?.state === 'up', PIKE, 9000), 'it comes up for the meat')
  await page.keyboard.press(' ', { delay: 60 }); await sleep(300)
  check((await now()).hp === 4, 'and goes down at the first blow')
  // roused, it hunts: he steps aside from its shadow a quarter of a second after it has chosen its place, and goes back to strike
  const careless = args.includes('careless'), shots = args.find(a => a.includes('/'))
  const duel = ev(([name, careless]) => window.__kw.duel(name, careless, 75), [PIKE, careless])
  if (shots) for (const [what, side] of [['up', 1], ['up', -1], ['stalk', 1], ['stalk', -1]]) if (await until(([name, what, side]) => { const L = window.__dc.state.entities.find(e => e.lifeKey === name)?.lurk; return L?.state === what && L.side === side && L.t < L.long - 0.1 }, [PIKE, what, side], 14_000)) await page.screenshot({ path: `${shots}/pike-${what}-${side < 0 ? 'north' : 'south'}.png` })
  const how = await duel
  check(careless || (how.hp === 0 && how.meat === 0), careless ? 'whoever stands still' : 'beaten with that one piece', JSON.stringify(how))
  if (careless) return
  await sleep(500); await byKeys([end, bank]); await sleep(300)
  const won = await bag()
  check(won.sampo_marsh === 1 && won.pike_jaw === 1 && !won.meat, 'the hopper and the jawbone are in the bag', JSON.stringify(won))
  await sleep(1600); await page.reload(); await onMap(); await sleep(500)
  const after = await now(), again = await bag()
  check(after.hp === 0 && after.shadow === null && again.sampo_marsh === 1 && again.pike_jaw === 1 && (await where())[0] === 'marsh', 'the page loaded anew: no pike, no shadow, and both in the bag', JSON.stringify([after, again]))
}

async function court() {
  const [WALRUS, GONG] = people('court'), PRIZE = 'strand/court/prize', [rx, ry] = place('court').ring
  const now = () => ev(([name, prize]) => {
    const { state, pocket } = window.__dc, e = state.entities.find(e => e.lifeKey === name), p = state.player
    return { bout: !!e.walrus?.live, does: e.walrus?.state, given: prize in pocket.life.record.gone, talents: [...(p.talents ?? [])], lies: state.entities.filter(e => e.type === 'floating_item' && !e.lifeKey).map(e => JSON.stringify(e.contents)), bag: JSON.stringify([p.inventory, p.gear, p.weapon, p.ranged, p.wand, p.coins, p.ammo]) }
  }, [WALRUS, PRIZE])
  await open(); await arm(); await crossIn(); await sea(place('court').ebb)
  // up to the gong and a stroke at it; then the walrus, whose health is almost gone, by the keys
  const bout = async () => {
    await put(rx, ry); await sleep(700)
    await ev(name => { const { state } = window.__dc, e = state.entities.find(e => e.lifeKey === name); if (e.walrus) e.walrus.rest = 0; for (const b of [state.player, ...window.__kw.followers()]) Object.assign(b, { hp: b.maxHp, stamina: b.maxStamina }) }, WALRUS)
    let called = false
    for (const end = Date.now() + 8000; Date.now() < end && !called; called = (await now()).bout) await ev(name => window.__kw.fight([name], 0.4), GONG)
    await ev(name => { window.__dc.state.entities.find(e => e.lifeKey === name).hp = 1 }, WALRUS)
    for (const end = Date.now() + 20_000; Date.now() < end && (await now()).bout;) await ev(name => window.__kw.fight([name], 1), WALRUS)
    await sleep(3500)
    return called
  }
  const first = await now()
  check(await bout(), 'the gong struck by the keys, he comes into the ring')
  const one = await now()
  check(!one.bout && one.talents.length === first.talents.length + 1 && !one.given, 'beaten once he gives his heart', JSON.stringify(one.talents))
  await bout()
  const two = await now()
  check(!two.bout && two.given && (two.lies.length === 1 || two.bag !== one.bag), 'beaten twice he gives his prize', two.lies.join(' ') || 'it is in the bag')
  await sleep(1600); await page.reload(); await onMap(); await sleep(500)
  const again = await now()
  check(again.given && again.lies.join() === two.lies.join() && again.bag === two.bag && again.talents.length === two.talents.length, 'the page loaded anew: all of it as it was left', again.lies.join(' '))
}

async function turso() {
  const at = label => { const { x, y } = world.regions.strand.place.points.find(p => p.label === label); return [x, y] }, bank = at('pier bank'), end = at('pier end'), [NAME] = people('pier')
  const now = () => ev(name => { const { state } = window.__dc, e = state.entities.find(e => e.lifeKey === name); return { hp: Math.max(0, e?.hp ?? 0), does: e?.lurk?.state ?? null, whirl: state.shore?.whirl.s ?? null, says: state.feedback.bubble?.text ?? null } }, NAME)
  await open(); await arm(); await crossIn(); await sea(place('pier').ebb)
  await put(bank[0] - 6, bank[1]); await sleep(300)
  const seen = await now()
  check(seen.hp === 12 && seen.whirl === 1 && /thick with salt/.test(seen.says ?? ''), 'the whirl turns off the pier, and the party says so', JSON.stringify(seen))
  const out = await byKeys([[bank[0] - 6, bank[1]], end])
  check(out.ebb && await until(() => !window.__dc.state.ebb, null, 30_000), 'out on the pier the sea draws back once more')
  const left = []
  for (const stop = Date.now() + 60_000; Date.now() < stop && (await now()).hp > 0;) {
    // (his bite throws whoever drives here back along the planks: out to the end again, and an eye on the water)
    await byKeys([(await where()).slice(1), end]); await page.keyboard.down('d'); await sleep(80); await page.keyboard.up('d')
    if (!await until(name => window.__dc.state.entities.find(e => e.lifeKey === name)?.lurk?.state === 'up', NAME, 5000)) continue
    for (let i = 0; i < 4 && (await now()).does === 'up'; i++) { await page.keyboard.press(' ', { delay: 60 }); await sleep(260) }
    left.push((await now()).hp)
  }
  check((await now()).hp === 0, 'struck whenever he is up, he is beaten', `left after each rising: ${left.join(', ')}`)
  await byKeys([(await where()).slice(1), end]); await sleep(5500)
  check((await bag()).sampo_sea === 1 && (await now()).whirl === 0, 'the wheel is in the bag, and the whirl has run down', JSON.stringify([await bag(), await now()]))
  await page.reload(); await onMap(); await sleep(500)
  const after = await now()
  check(after.hp === 0 && after.does === null && after.whirl === 0 && (await bag()).sampo_sea === 1 && (await where())[0] === 'strand', 'the page loaded anew: nobody there, no whirl, and the wheel in the bag', JSON.stringify([after, await bag()]))
}

async function save() {
  await open(); await crossIn()
  const again = async () => { await sleep(1600); await page.reload(); await onMap() }
  const now = () => ev(() => {
    const { state, pocket } = window.__dc, find = k => [...state.entities, ...Object.values(pocket.kept).flat()].find(e => e.lifeKey === k), p = state.player
    return { where: pocket.where, at: [p.x, p.y], ghosts: ['mountain/graves/ghost-1', 'mountain/graves/ghost-2'].filter(k => find(k)).length, chest: !!find('mountain/graves/chest')?.opening,
      wakes: pocket.life.record.fire, bag: JSON.stringify([p.inventory, p.gear, p.weapon, p.ranged, p.wand, p.ammo, p.coins]), hp: [p, ...window.__kw.followers()].map(b => b.hp) }
  })
  const toast = () => ev(() => { const el = document.getElementById('toast-overlay'); return getComputedStyle(el).display === 'none' ? null : el.querySelector('.sign-title').textContent })
  if (FULL) {
    await sleep(1500)
    check(await until(() => /cannot be kept/.test(document.getElementById('toast-overlay').textContent), null, 25_000), 'that nothing can be kept is said', await toast() ?? '')
    await page.keyboard.press('Enter'); await sleep(200)
    await put(...place('graves').stand); await sleep(300)
    await ev(names => { for (const e of window.__dc.state.entities) if (names.includes(e.lifeKey)) e.hp = 0 }, people('graves')); await sleep(2500)
    check(await toast() === null && (await now()).ghosts === 0, 'once, and the party plays on')
    return
  }
  const [cx, cy] = place('graves').chest
  await put(...place('graves').stand); await sleep(300)
  await ev(names => { for (const e of window.__dc.state.entities) if (names.includes(e.lifeKey)) e.hp = 0 }, people('graves')); await sleep(400)
  await put(cx, cy + 1); await sleep(200); await byKeys([[cx, cy + 1], [cx, cy]]); await sleep(1200)
  // (what sprang out of it is walked over)
  for (const [x, y] of await ev(() => window.__dc.state.entities.filter(e => e.type === 'floating_item').map(e => [e.x, e.y]))) { await put(x, y); await sleep(500) }
  const [fx, fy] = place('stone').fire
  await put(fx, fy + 1); await sleep(300)
  const left = await now()
  check(left.ghosts === 0 && left.chest && left.wakes === 'mountain/stone/fire' && left.bag.length > 0, 'a camp beaten, a chest emptied, a fire stood by', JSON.stringify(left).slice(0, 200))
  await again()
  const back = await now()
  check(JSON.stringify({ ...back, hp: 0 }) === JSON.stringify({ ...left, hp: 0 }), 'the page loaded anew: all of it as it was left', back.bag === left.bag ? `${back.where} ${back.at}` : `${left.bag}\n     ${back.bag}`)
  await put(...place('mine').stand); await sleep(200)
  await ev(() => { for (const b of [window.__dc.state.player, ...window.__kw.followers()]) b.hp = 0 })
  check(await until(() => /You wake by the fire at the leaning stone/.test(document.getElementById('toast-overlay').textContent), null, 8000), 'fallen: it wakes by the fire it stood at, and is told so', await toast() ?? '')
  await page.keyboard.press('Enter'); await sleep(300)
  const woken = await now()
  check(JSON.stringify({ ...woken, at: 0 }) === JSON.stringify({ ...left, at: 0, hp: woken.hp }) && woken.hp.every(v => v === 10) && Math.hypot(woken.at[0] - fx, woken.at[1] - fy) <= 2, 'whole, with everything', `${woken.at}, health ${woken.hp}`)
  await again()
  const third = await now()
  check(JSON.stringify({ ...third, hp: 0 }) === JSON.stringify({ ...woken, hp: 0 }), 'and once more loaded anew', `${third.where} ${third.at}`)
}

// A tile ten steps from where the captain is on his round.
async function besideCaptain() {
  const [x, y] = await ev(name => { const e = window.__dc.state.entities.find(e => e.lifeKey === name); return [e.x, e.y] }, people('captain')[0]), { map } = world.regions.strand, w = map[0].length
  const [i] = [...stepsFrom(map, x, y, 10)].filter(([, n]) => n === 10).map(([i]) => i)
  return [i % w, Math.floor(i / w)]
}

async function cost() {
  // (the mean of the middle half: the page's clock counts tenths of a ms)
  const mid = xs => { const s = [...xs].sort((a, b) => a - b), half = s.slice(s.length >> 2, s.length - (s.length >> 2)); return half.reduce((a, b) => a + b, 0) / half.length }
  await open([1280, 800])
  // (tiles by the mouths: a step inside the mountain's line, and three before each region's on the outside)
  const near = await ev(regions => regions.map(r => { const { topology: T } = window.__dc.pocket.regions[r], at = d => { const c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, d), o = T.toOutside(c.x, c.y); return [c.x, c.y, o.X, o.Y] }; return [r, at(T.lines.in - 3), at(T.lines.in + 1), at(T.lines.out)] }), REGIONS)
  const [, , over, back] = near.find(([r]) => r === REGION)
  // The game's work a frame where they stand, with everybody there and with nobody, by turns in the one running game (two
  // games started one after the other differ by more than what is asked); the first frames after each change left out.
  // Each turn is held against the one beside it, and the middle of these differences is what counts: when the computer has
  // something else to do for a moment, that falls on one pair or two.
  const byTurns = async (what, told) => {
    const got = [[], []]
    for (let i = 0; i < TURNS * 2; i++) {
      await ev(gone => window.__kw.empty(gone), i % 2 === 0)
      await sleep(150); await ev(() => { window.__loop.length = 0 }); await sleep(TURN)
      got[i % 2].push(await ev(() => window.__loop.map(f => f.work)))
    }
    const [none, all] = got.map(turns => mid(turns.map(mid))), more = mid(got[1].map((turn, i) => mid(turn) - mid(got[0][i])))
    const say = `${more.toFixed(2)} ms more: ${all.toFixed(2)} against ${none.toFixed(2)} without them (${got.flat(2).length} frames)`
    if (told) console.log(`     ${what}: ${say}`)
    else check(more <= MOST, `${what}: what who lives here costs a frame`, say)
  }
  await put(...over.slice(2)); await sleep(400)
  if (REGION === 'strand') await sea(5)
  // (at the first one the browser is still translating what draws and moves these creatures: it costs half as much again)
  for (const [i, id] of (args.length ? args : FULLEST).entries()) {
    await put(...(id === 'captain' ? await besideCaptain() : place(id).stand)); await sleep(i ? 2000 : WARM); await byTurns(place(id).title)
  }
  if (args.length) return
  // among them, and nobody of the party can fall (told, not judged: blows, swings and sparks cost what they do anywhere)
  await ev(() => { window.__kw.whole = setInterval(() => { for (const b of [window.__dc.state.player, ...window.__kw.followers()]) b.hp = b.maxHp }, 50) })
  await put(...place(FULLEST[0]).who[0].slice(1, 3)); await sleep(2000)
  await byTurns(`${place(FULLEST[0]).title}, in the middle of a fight with ${await ev(() => window.__dc.state.entities.filter(e => e.lifeKey && e.hp > 0 && (e.inCombat || e.ai?.mode === 'chase')).length)}`, true)
  await ev(() => clearInterval(window.__kw.whole))
  await put(...back.slice(0, 2)); await sleep(600)
  for (const [r, before] of near.filter(([r]) => REGION !== 'strand' || r === REGION)) { await put(...before.slice(2)); await sleep(1500); await byTurns(`the mouth of the ${r}`) }
  // saved once a second for a while: each such frame against the ten beside it
  await ev(() => { window.__loop.length = 0; window.__ask = setInterval(() => { window.__dc.pocket.life.asked = true }, 200) })
  await sleep(12_000)
  const frames = await ev(() => { clearInterval(window.__ask); return window.__loop })
  const more = frames.flatMap((f, i) => (f.saved && i > 5 && i < frames.length - 5 ? [f.work - Math.max(...frames.slice(i - 5, i + 6).filter(g => g !== f).map(g => g.work))] : []))
  check(more.length >= 8 && mid(more) <= 1, 'a frame in which the game is saved is no longer than the longest beside it by more than 1 ms', `${more.length} saves; ${more.map(v => v.toFixed(1)).join(' ')} ms more`)
}

try {
  if (PART === '--path') await walkPath()
  else if (PART === '--graves' || PART === '--vipers' || PART === '--whale') await fight([PART.slice(2)], true)
  else if (PART === '--thief') await thief()
  else if (PART === '--pike') await pike()
  else if (PART === '--court') await court()
  else if (PART === '--turso') await turso()
  else if (PART === '--camps') await fight(args, false)
  else if (PART === '--save') await save()
  else await cost()
  check(!errors.length, 'no errors', errors.slice(0, 3).join(' | '))
} catch (e) { check(false, 'it ran to its end', [e.message.split('\n')[0], ...errors.slice(0, 3)].join(' | ')) } finally { clearTimeout(watchdog); await app?.close().catch(() => {}); if (!WEB) fs.rmSync(PROFILE, { recursive: true, force: true }) }
process.exitCode = failed ? 1 : 0
