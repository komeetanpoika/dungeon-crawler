// The live checks of the city's people on the Kalevanlinna map (renderer/pocket/kaleva-town.js), in the real game, by its
// own keys. One line a finding; it ends with 1 if one of them failed. Each part takes under two minutes.
//
//   DISPLAY=:0 node tools/pocket/town-walk.mjs --day [shots] | --law [shots] | --home [--off] | --save | --cost | --open
//   DISPLAY=:0 node tools/pocket/town-walk.mjs --story [shots] | --story-end [shots]
//   node tools/pocket/town-walk.mjs --web http://localhost:5198/ --day | …
//
// --day: from the fountain to the inn by the keys, in, a word with whoever trades there, and out; the church; the keep; a
// picture of each and of the square, the market, the harbour and the smithy, by day, and the square and the harbour at
// night, into the folder `shots`.
// --law: two blows struck on the square; the watch comes, the stocks, free.
// --home: out by the north gate, over the mountain's line, on until there is no town, and home: the work of every frame,
// and where the longest were. With --off the same way without the town, to hold it against.
// --save: the page loaded anew in a house and on the church's upper floor: the party stands before that door, with all it
// had, and does not fall in.
// --cost: the game's own work a frame on the square at noon, by the harbour, and before each mouth, with the town's people
// and without. The city's own gate is 4 ms more on the square; at a mouth a third of a ms is asked.
// --open: how long the map takes to open, with the town and without, by turns.
// --story: the Sampo's story by the game's own keys: the Count, the lid, Seppo and his sword; by the cheat `plot` on to
// the three pieces in Seppo's hands, Väinö, the crack and the anvil in the giant. --story-end: from the forge under the
// lid, the herring, Granny, the battlements, the eagle (one heart is left her), and the fountain. A tale is hurried once
// its first line is up. A picture of each into the folder `shots`; the first step that fails ends it.
import { _electron as electron, chromium } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeKaleva } from '../../renderer/pocket/kaleva-session.js'
import { CITY_AT, REGIONS } from '../../renderer/pocket/kaleva.js'
import { cityFor } from '../../renderer/wilds/city/build.js'
import { START } from '../../renderer/data/kaleva-life.js'
import { storedLand } from './lay-land.mjs'
import { onPage } from './bowl-walk.mjs'
import { shortest } from './marsh-walk.mjs'
import { isWalkable } from '../../renderer/systems/entities.js'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), PROFILE = path.join(os.tmpdir(), 'dc-town-walk'), S = 32
const args = process.argv.slice(2), take = (name, n = 1) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, n) }
const WEB = take('--web', 2)?.[1] ?? null, OFF = !!take('--off'), PART = args.shift(), SHOTS = args[0] ?? null
if (!['--day', '--law', '--home', '--save', '--cost', '--open', '--story', '--story-end'].includes(PART)) throw new Error('one of --day, --law, --home, --save, --cost, --open, --story, --story-end')
const NOON = 180, NIGHT = 300, TURNS = 8, TURN = 650
// ms a frame the town may cost: Electron here paints without the graphics card, the web build with it
const MOST = WEB ? { square: 4, mouth: 0.3 } : { square: 5, mouth: 0.5 }
const sleep = ms => new Promise(r => setTimeout(r, ms)), middle = ([x, y]) => [(x + 0.5) * S, (y + 0.5) * S]

let failed = false, app = null, page = null
const errors = [], check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${extra ? ' — ' + extra : ''}`); if (!ok) failed = true }
const watchdog = setTimeout(async () => { console.log('FAIL time-box'); await app?.close().catch(() => {}); process.exit(2) }, 170_000)
const ev = (fn, arg) => page.evaluate(fn, arg)
const until = async (what, arg, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await ev(what, arg).catch(() => false)) return true; return false }

const city = cityFor(7), { spots } = city, at = ({ x, y }) => [x + CITY_AT.x, y + CITY_AT.y]
const doorOf = kind => city.doors.find(d => d.kind === kind)
const world = PART === '--open' || PART === '--save' || PART === '--law' ? null : makeKaleva(storedLand())

async function open(size = [1280, 800]) {
  if (WEB) {
    const wsl = fs.existsSync('/dev/dxg') ? { GALLIUM_DRIVER: 'd3d12', MESA_LOADER_DRIVER_OVERRIDE: 'd3d12' } : {}
    app = await chromium.launch({ headless: true, env: { ...process.env, ...wsl }, args: ['--use-angle=gl-egl', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
    page = await (await app.newContext({ viewport: { width: size[0], height: size[1] } })).newPage()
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
  if (WEB) await page.goto(new URL('?kaleva&dcdebug', WEB).href)
  await onMap()
}
async function onMap() {
  check(await until(() => !!window.__dc?.pocket?.regions && window.__dc.state?.level === 23), 'the map is open')
  await sleep(700)
  await ev(() => {
    const followers = () => { const s = window.__dc.state; return Object.values(s.party?.members ?? {}).filter(b => b !== s.player) }
    const put = (x, y) => { for (const b of [window.__dc.state.player, ...followers()]) Object.assign(b, { x, y, px: x * 32 + 16, py: y * 32 + 16, _fovMap: null }) }
    window.__kw = { followers, put }
  })
  await ev(onPage, { runs: [], corner: { x: 0, y: 0 } })
  await ev(townOnPage)
}
// The page's side of it, beside window.__kw's.
function townOnPage() {
  const W = window.__kw
  // the town's people taken off the map, and put back as they were
  W.empty = gone => {
    const { state, pocket } = window.__dc
    if (gone) { W.kept = { town: pocket.town, run: state.cityRun, who: state.entities.filter(e => e.cityKey !== undefined) }; state.entities = state.entities.filter(e => e.cityKey === undefined); pocket.town = null; delete state.cityRun }
    else { state.entities.push(...W.kept.who); pocket.town = W.kept.town; if (W.kept.run) state.cityRun = W.kept.run }
  }
  // the game's own frames: when each began, how long its update and its drawing took, and how far on he was
  if (!window.__loop) {
    const raf = window.requestAnimationFrame.bind(window), L = window.__loop = []
    let loop = null
    const isLoop = cb => cb === loop || (!loop && (cb.name === 'gameLoop' || /\.due\(/.test(String(cb))) && !!(loop = cb))
    window.requestAnimationFrame = cb => !isLoop(cb) ? raf(cb) : raf(t => { const s = performance.now(); try { cb(t) } finally { const { state, pocket } = window.__dc; L.push({ s, work: performance.now() - s, town: !!state?.cityRun, at: state && `${pocket?.where} ${state.player.x},${state.player.y}` }) } })
  }
}
const put = ([x, y]) => ev(([x, y]) => window.__kw.put(x, y), [x, y])
const byKeys = way => ev(async ([route, how]) => window.__kw.byKeys(route, how), [way.map(middle), { slack: 7, close: 14, there: 14 }])
const where = () => ev(() => { const p = window.__dc.state.player; return [window.__dc.pocket.where, p.x, p.y, window.__dc.state.cave?.label ?? null] })
const hour = clock => ev(clock => { window.__dc.save.clock = clock }, clock)
const shot = async name => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `town-${name}.png`) }) } }
const people = () => ev(() => window.__dc.state.entities.filter(e => e.type === 'npc' && e.hp > 0).length)
// In by a door, by the key alone (past it he is another body on another map): from the cell before it, or from where he
// stands (`walked`). And out again.
async function enter(d, walked = false) {
  const [x, y] = at(d)
  if (!walked) { await put([x, y + 1]); await sleep(250) }
  await page.keyboard.down('w'); const inside = await until(() => !!window.__dc.state.cave, null, 5000); await page.keyboard.up('w')
  check(inside && (await where())[3] === d.label, `in by the door of the ${d.kind}`, `${await people()} people`)
  await sleep(700)
}
async function leave(d) {
  await put(await ev(() => { const { x, y } = window.__dc.state.cave.stairs; return [x, y - 1] })); await sleep(200)
  await page.keyboard.down('s'); const out = await until(() => !window.__dc.state.cave, null, 4000); await page.keyboard.up('s')
  const [, x, y] = await where(), [dx, dy] = at(d)
  check(out && Math.hypot(x - dx, y - dy) <= 1, 'and out on its doorstep', `${x},${y}`)
}

async function day() {
  await open(); await hour(NOON)
  const inn = doorOf('inn'), [ix, iy] = at(inn), { x, y } = world.outside.spawn
  await shot('start')
  const way = shortest(world.outside.map, [x, y], [ix, iy + 1])
  const r = await byKeys(way)
  check(!r.stuck.length, 'from the fountain to the inn by the keys', `${way.length} tiles`)
  await enter(inn, true)
  await shot('inn')
  await leave(inn)
  await hour(0.77 * 360); await put(at(spots.fountain)); await sleep(3000)
  await enter(inn); await shot('inn-evening')
  const keeper = await ev(() => { const e = window.__dc.state.entities.find(e => e.vendor === 'innkeeper'); return e ? [e.x, e.y] : null })
  check(!!keeper, 'the innkeeper is at her inn in the evening', keeper?.join())
  await leave(inn)
  await hour(NOON); await put(at(spots['castle-a'])); await sleep(2500)
  for (const kind of ['church', 'castle']) { await enter(doorOf(kind)); await shot(kind); await leave(doorOf(kind)) }
  for (const [name, spot] of [['square', spots.fountain], ['market', spots['stall-7']], ['harbour', spots['quay-2']], ['smithy', spots['smithy-anvil']], ['gate', spots['gate-N-in']]]) {
    const [sx, sy] = at(spot), stand = [2, 1, 0].map(d => [sx, sy + d]).find(([x, y]) => world.outside.map[y][x].tile === 1); await put(stand); await sleep(1800); await shot(name)
    check(await people() > 0, `people by the ${name}`, `${await people()}`)
  }
  await hour(NIGHT); await put(at(spots.fountain)); await sleep(3500); await shot('square-night')
  await put(at(spots['quay-2'])); await sleep(1500); await shot('harbour-night')
}

async function law() {
  await open(); await hour(NOON)
  // (the hatchet by the well is all a new party has to strike with)
  const { x, y } = START.lies[0]
  await put([x, y + 1]); await sleep(300); await byKeys([[x, y + 1], [x, y]]); await sleep(500)
  check(await ev(() => window.__dc.state.player.weapon?.weaponType === 'hatchet'), 'the hatchet is in his hand')
  await put(at(spots.fountain)); await sleep(1500)
  const level = () => ev(() => window.__dc.state.cityRun?.crime.level)
  // (whoever is driven walks up to the nearest townsman and strikes, by the keys)
  const strike = async to => {
    for (let n = 0; n < 24 && await level() !== to; n++) {
      const key = await ev(() => {
        const { state } = window.__dc, p = state.player, e = state.entities.filter(e => e.cityKey !== undefined && e.species === 'townsfolk' && e.hp > 0).sort((a, b) => Math.hypot(a.px - p.px, a.py - p.py) - Math.hypot(b.px - p.px, b.py - p.py))[0]
        const dx = e.px - p.px, dy = e.py - p.py
        if (Math.hypot(dx, dy) > 60) window.__kw.put(e.x, e.y + 1)
        const [ex, ey] = [e.px - p.px, e.py - p.py]
        return Math.abs(ex) > Math.abs(ey) ? (ex > 0 ? 'd' : 'a') : ey > 0 ? 's' : 'w'
      })
      await page.keyboard.press(key, { delay: 40 }); await page.keyboard.press(' ', { delay: 60 }); await sleep(450)
    }
    check(await level() === to, `after a blow the party is ${to}`)
  }
  await strike('warned'); await sleep(1800); await strike('wanted')
  await shot('wanted')
  check(await until(() => !!window.__dc.state.player.stocks, null, 60_000), 'the watch takes it', `health ${await ev(() => window.__dc.state.player.hp)}`)
  check(await until(() => window.__dc.state.player.stocks?.seated, null, 5000), 'it sits in the stocks', (await where()).join(' '))
  await sleep(2500); await shot('stocks')
  await ev(() => { window.__dc.state.cityRun.crime.t = 3 })   // (the rest of the minute is not waited for)
  check(await until(() => !window.__dc.state.player.stocks, null, 8000), 'free again', `${await level()}, health ${await ev(() => window.__dc.state.player.hp)}`)
}

async function home() {
  await open(); await hour(120)
  const T = world.regions.mountain.topology, mid = (T.mouth.a0 + T.mouth.a1) >> 1
  const from = at(spots['gate-N-out']), before = T.cell(mid, T.lines.in - 1), o = T.toOutside(before.x, before.y)
  if (OFF) await ev(() => window.__kw.empty(true))
  await put(from); await sleep(1500)
  await ev(() => { window.__loop.length = 0 })
  const out = await byKeys(shortest(world.outside.map, from, [o.X, o.Y]))
  await page.keyboard.down('w'); check(await until(() => window.__dc.pocket.where === 'mountain', null, 5000), 'over the mountain\'s line', (await where()).join(' ')); await page.keyboard.up('w')
  const near = await people()
  const deep = d => { const c = T.cell(mid, d); return [c.x, c.y] }, map = world.regions.mountain.map
  const free = d => { for (let k = 0; k < 12; k++) for (const s of [k, -k]) { const c = T.cell(mid + s, d); if (map[c.y]?.[c.x]?.tile === 1) return [c.x, c.y] } return deep(d) }
  const [, x, y] = await where(), far = shortest(map, [x, y], free(78))
  const on = await byKeys(far)
  check(!await ev(() => !!window.__dc.state.cityRun), 'far on there is no town', (await where()).join(' '))
  const mark = await ev(() => window.__loop.length)
  const back = await byKeys([...far].reverse())
  await page.keyboard.down('s'); await until(() => window.__dc.pocket.where === 'outside', null, 5000); await page.keyboard.up('s')
  const [, hx, hy] = await where(), rest = await byKeys(shortest(world.outside.map, [hx, hy], from))
  if (!OFF) check(await ev(() => !!window.__dc.state.cityRun) && await people() > 0, 'home: the town is there', `${await people()} people by the gate, ${near} seen from over the line`)
  const frames = await ev(() => window.__loop), first = frames.findIndex((f, i) => i > mark && f.town), worst = l => Math.max(...l.map(f => f.work)).toFixed(1)
  check(out.stuck.length + on.stuck.length + back.stuck.length + rest.stuck.length === 0, 'never stuck')
  check(frames.slice(mark).every(f => f.work <= 33), 'no frame of the way home over 33 ms of work', `the longest ${worst(frames.slice(mark))}; round the town\'s return ${frames.slice(first - 2, first + 12).map(f => f.work.toFixed(0)).join(' ')}; on the way out ${worst(frames.slice(0, mark))}`)
  console.log(`     the longest: ${frames.map((f, i) => ({ ...f, i })).sort((a, b) => b.work - a.work).slice(0, 8).sort((a, b) => a.i - b.i).map(f => `${f.work.toFixed(0)} ms ${f.at}${f.i > mark ? ' home' : ''}`).join('; ')}`)
}

async function save() {
  await open([1024, 693]); await hour(NOON); await sleep(500)
  for (const kind of ['home', 'church']) {
    const d = kind === 'home' ? city.doors.find(d => d.kind === 'home' && Math.hypot(d.x - 79, d.y - 74) < 30) : doorOf('church'), [x, y] = at(d)
    await enter(d)
    if (kind === 'church') {
      const up = await ev(() => { const { building } = window.__dc.state.cave, s = building.floors.get(building.at).stairs.find(s => !s.guard); window.__kw.put(s.x, s.y); return building.at })
      check(await until(was => window.__dc.state.cave.building.at !== was, up, 3000), 'up its stairs', await ev(() => window.__dc.state.cave.building.at))
    }
    await ev(() => { window.__dc.state.player.coins = 41 }); await sleep(300)
    await page.keyboard.press('Escape'); await sleep(800)   // (the game is kept as it is paused)
    await page.reload(); await onMap(); await sleep(1200)
    const [map, ax, ay, cave] = await where(), coins = await ev(() => window.__dc.state.player.coins)
    check(map === 'outside' && !cave && Math.hypot(ax - x, ay - y) <= 1 && coins === 41, `loaded anew in the ${kind}: before its door`, `${ax},${ay} for ${x},${y}, ${coins} coins`)
    check(await people() > 0, 'and the town is there', `${await people()} people`)
  }
}

async function cost() {
  const mid = xs => { const s = [...xs].sort((a, b) => a - b), half = s.slice(s.length >> 2, s.length - (s.length >> 2)); return half.reduce((a, b) => a + b, 0) / half.length }
  await open(); await hour(NOON)
  // by turns in the one running game, each turn against the one beside it (as life-walk.mjs --cost)
  const byTurns = async (what, most) => {
    const got = [[], []]
    for (let i = 0; i < TURNS * 2; i++) {
      await ev(gone => window.__kw.empty(gone), i % 2 === 0)
      await sleep(150); await ev(() => { window.__loop.length = 0 }); await sleep(TURN)
      got[i % 2].push(await ev(() => window.__loop.map(f => f.work)))
    }
    const [none, all] = got.map(turns => mid(turns.map(mid))), more = mid(got[1].map((turn, i) => mid(turn) - mid(got[0][i])))
    check(more <= most, `${what}: what the town costs a frame`, `${more.toFixed(2)} ms more: ${all.toFixed(2)} against ${none.toFixed(2)} without it (${await people()} people)`)
  }
  await put(at(spots.fountain)); await sleep(8000); await byTurns('the square at noon', MOST.square)
  await put(at(spots['fish-market'])); await sleep(2000); await byTurns('the fish market', MOST.square)
  for (const r of REGIONS) {
    const T = world.regions[r].topology, c = T.cell((T.mouth.a0 + T.mouth.a1) >> 1, T.lines.in - 3), o = T.toOutside(c.x, c.y)
    await put([o.X, o.Y]); await sleep(1500); await byTurns(`the mouth of the ${r}`, MOST.mouth)
  }
}

// ---- the Sampo's story

const flag = name => until(name => window.__dc.pocket.town.sampo.flags[name], name, 20_000)
// (each step needs the one before it: the first that fails ends it)
const must = (ok, what, extra) => { check(ok, what, extra); if (!ok) throw new Error('the story stops here') }
const grid = async () => await ev(() => !!window.__dc.state.cave) ? (await ev(() => window.__dc.state.map)).map(row => row.map(c => ({ tile: isWalkable(c.tile, c) ? 1 : 0 }))) : world.outside.map
const here = () => ev(() => { const { x, y } = window.__dc.state.player; return [x, y] })
const STEP = { '0,-1': 'w', '0,1': 's', '1,0': 'd', '-1,0': 'a' }
// By the keys to a tile next to that one, the nearest by the way there; or null.
async function near([x, y], what) {
  const map = await grid(), from = await here()
  const ways = Object.keys(STEP).map(k => k.split(',').map(Number)).map(([dx, dy]) => [x - dx, y - dy]).filter(([X, Y]) => map[Y]?.[X]?.tile === 1).map(to => shortest(map, from, to)).filter(Boolean)
  if (!ways.length) { must(false, `there is a way to ${what}`, `${from} to ${x},${y}`); return null }
  const way = ways.sort((a, b) => a.length - b.length)[0], r = way.length > 1 ? await byKeys(way) : { stuck: [] }
  must(!r.stuck.length, `to ${what} by the keys`, `${way.length} tiles`)
  return way.at(-1)
}
// from there onto it (a stair, a door in the wall, a thing that lies there), until that is so
async function onto([x, y], what, so, arg) {
  const at = await near([x, y], what)
  if (!at) return
  const key = STEP[[x - at[0], y - at[1]].join()]
  await page.keyboard.down(key); const ok = await until(so, arg, 5000); await page.keyboard.up(key)
  must(ok, what)
  await sleep(500)
}
const personAt = id => ev(id => { const e = window.__dc.state.entities.find(e => e.id === id); return e ? [e.x, e.y] : null }, id)
async function to(id) {
  if (!await until(id => window.__dc.state.entities.some(e => e.id === id), id, 8000)) { must(false, `${id} is here`); return }
  await near(await personAt(id), id)
}
// the interact key; the first line is read, the rest hurried
async function ask(id, name, picture) {
  await to(id)
  // (the key speaks to whoever is nearest, a tile and a half off at most: another may stand nearer for a moment, or they step away)
  const nearest = () => ev(() => { const { player: p, entities } = window.__dc.state, d = e => Math.hypot(e.px - p.px, e.py - p.py); return entities.filter(e => e.type === 'npc' && !e.hostile && e.hp > 0 && d(e) < 46).sort((a, b) => d(a) - d(b))[0]?.id ?? null })
  for (let n = 0; n < 12 && !await ev(() => !!window.__dc.state.telling); n++) {
    if (await nearest() === id) { await page.keyboard.press('f', { delay: 60 }); await sleep(400); continue }
    if (n % 4 === 3) await near(await personAt(id), id)
    // (a step towards them)
    const key = await ev(id => { const { player: p, entities } = window.__dc.state, e = entities.find(e => e.id === id), dx = e.px - p.px, dy = e.py - p.py; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'd' : 'a') : dy > 0 ? 's' : 'w' }, id)
    await page.keyboard.press(key, { delay: 110 }); await sleep(120)
  }
  must(await ev(id => window.__dc.state.telling?.id === id, id), `${id} tells it`, `nearest ${await nearest()}, said: ${await ev(() => window.__dc.state.feedback.bubble?.text)}`)
  await sleep(900); if (picture) await shot(picture)
  await hurry(name)
}
async function hurry(name) {
  for (let n = 0; n < 60 && !await ev(name => window.__dc.pocket.town.sampo.flags[name] && !window.__dc.state.telling, name); n++) { await ev(() => { if (window.__dc.state.telling) window.__dc.state.telling.t = 99 }); await sleep(120) }
  must(await ev(name => !!window.__dc.pocket.town.sampo.flags[name], name), `then: ${name}`)
  await ev(() => { window.__dc.state.feedback.bubble = null })
}
// a note over the game is read and closed, if there is one
const okToast = async () => { if (await until(() => { const el = document.getElementById('toast-overlay'); return !!el && getComputedStyle(el).display !== 'none' && !!el.innerText.trim() }, null, 1200)) { await page.keyboard.press('Enter', { delay: 50 }); await sleep(400) } }
const cellOf = tiles => ev(tiles => { for (const [y, row] of window.__dc.state.map.entries()) for (const [x, c] of row.entries()) if (tiles.includes(c.overlay)) return [x, y]; return null }, tiles)
const stair = to => ev(to => { const b = window.__dc.state.cave.building, s = b.floors.get(b.at).stairs.find(s => s.to.floor === to); return [s.x, s.y] }, to)
const shut = () => ev(() => { const b = window.__dc.state.cave.building, [s] = b.floors.get(b.at).shut; return [s.x, s.y] })
const climb = async floor => onto(await stair(floor), `to the ${floor}`, floor => window.__dc.state.cave.building.at === floor, floor)
const lying = kind => ev(kind => { const e = window.__dc.state.entities.find(e => e.type === 'floating_item' && [e.contents.type, e.contents.weaponType].includes(kind)); return e ? [e.x, e.y] : null }, kind)
const bag = kind => ev(kind => window.__dc.state.player.inventory.some(i => i.kind === kind), kind)
const plot = async () => { await page.keyboard.type('plot', { delay: 30 }); await sleep(500); await okToast(); await sleep(1200) }

async function story() {
  await open(); await hour(120)
  await enter(doorOf('castle')); await ask('named:count', 'heard', 'story-count')
  await near(await cellOf(['in_sampo_lid']), 'the lid'); must(await flag('mark'), 'the mark under its rim'); await shot('story-lid')
  await leave(doorOf('castle'))
  await put(at(spots.fountain)); await sleep(1500); await put((([x, y]) => [x, y + 2])(at(spots['smithy-anvil']))); await sleep(1500)
  await ask('named:seppo', 'smith', 'story-seppo'); await sleep(400); await shot('story-note'); await okToast()
  const sword = await lying('sword')
  must(!!sword, 'his sword lies there', sword?.join())
  if (sword) await onto(sword, 'the sword in his hand', () => window.__dc.state.player.weapon?.weaponType === 'sword')
  await plot()   // (the regions have their own checks; the cheat brings all three pieces)
  must((await Promise.all(['sea', 'mountain', 'marsh'].map(k => ev(k => window.__dc.pocket.town.sampo.flags[k] || window.__dc.state.player.inventory.some(i => i.kind === `sampo_${k}`), k)))).every(Boolean), 'the cheat: the three pieces are here')
  await to('named:seppo')
  for (const kind of ['sea', 'mountain', 'marsh']) { must(await flag(kind), `Seppo takes the piece from the ${kind}`); await ev(() => { window.__dc.state.feedback.bubble = null }) }
  await hurry('three'); await shot('story-three')
  await plot()
  await enter(doorOf('church')); await to('named:vaino'); must(await flag('jaw'), 'Väinö takes the jawbone'); await ev(() => { window.__dc.state.feedback.bubble = null })
  await ask('named:vaino', 'crack', 'story-vaino')
  await climb('crypt'); await shot('story-crypt')
  await onto(await shut(), 'down through the crack', () => window.__dc.state.cave.building.at === 'belly')
  const [ax, ay] = await cellOf(['in_anvil'])
  await near([ax - 1, ay], 'the forge'); await sleep(900); await near([ax, ay], 'the anvil'); await shot('story-belly')
  for (let n = 0; n < 12 && !await ev(() => window.__dc.pocket.town.sampo.flags.words); n++) { await page.keyboard.press(' ', { delay: 60 }); await sleep(900); if (n === 3) await shot('story-blow') }
  must(await flag('words'), 'Vipunen sings')
  must(await until(() => window.__dc.state.cave.building.at === 'crypt', null, 12_000), 'and coughs them out into the crypt'); await sleep(600); await shot('story-coughed')
}

async function storyEnd() {
  await open(); await hour(120)
  for (let n = 0; n < 7; n++) await plot()
  await ask('named:seppo', 'whole', 'story-forge'); must(await flag('forged') && await bag('sampo'), 'the Sampo is in the bag')
  await put(at(doorOf('castle')).map((v, i) => v + i)); await sleep(1200)
  await enter(doorOf('castle')); await near(await cellOf(['in_sampo_lid']), 'the lid'); must(await flag('set'), 'it is under its lid'); await sleep(500); await shot('story-set')
  await until(() => !!window.__dc.state.telling, null, 12_000); await hurry('turned')
  must(await flag('flood'), 'herring'); await sleep(500); await shot('story-herring')
  await until(() => window.__dc.state.telling?.id === 'named:pohjanen', null, 12_000); await sleep(600); await shot('story-granny'); await hurry('stolen')
  await sleep(900); await shot('story-gone')
  await climb('count'); await ev(() => { window.__dc.state.feedback.bubble = null })
  await onto(await shut(), 'out by the barred door', () => window.__dc.state.cave.building.at === 'battlements')
  must(await until(() => window.__dc.state.entities.some(e => e.type === 'louhi'), null, 5000), 'the eagle is there'); await sleep(1500); await shot('story-eagle')
  // (one heart left, and the blow is the party's own, when she sits winded)
  await ev(() => { const { state } = window.__dc, e = state.entities.find(e => e.type === 'louhi'); e.hp = 1; state.player.weapon ??= { weaponType: 'sword', name: 'Sword', damage: 2 } })
  for (const end = Date.now() + 40_000; Date.now() < end && !await ev(() => window.__dc.pocket.town.sampo.flags.eagle); await sleep(80)) {
    const down = await ev(() => { const { state } = window.__dc, p = state.player, e = state.entities.find(e => e.type === 'louhi'); p.hp = p.maxHp; if (e?.wing?.state !== 'down') return false; window.__kw.put(e.x, e.y + 1); return true })
    if (down) { await page.keyboard.press('w', { delay: 40 }); await page.keyboard.press(' ', { delay: 60 }); await sleep(250) }
  }
  must(await flag('eagle'), 'she is beaten'); await sleep(900); await shot('story-won')
  if (!await bag('sampo')) await onto(await lying('sampo'), 'the Sampo again', () => window.__dc.state.player.inventory.some(i => i.kind === 'sampo'))
  await climb('count'); await climb('hall'); await leave(doorOf('castle'))
  await put((([x, y]) => [x, y + 5])(at(spots.fountain))); await sleep(1500); await ev(() => { window.__dc.state.feedback.bubble = null })
  await page.keyboard.down('w'); const asked = await until(() => window.__dc.state.sampoAsked === 'fountain', null, 6000); await page.keyboard.up('w')
  must(asked, 'the fountain asks'); await sleep(500); await shot('story-choice')
  await page.keyboard.press('Enter'); must(await flag('fountain'), 'it is in the fountain'); await sleep(500); await shot('story-paid'); await okToast(); await sleep(1500); await shot('story-end')
}

// (the page loaded anew, by turns: with the town and without. A new game each time: nothing is saved in so short a visit.)
async function opening() {
  if (!WEB) throw new Error('--open needs --web')
  await open()
  const took = { on: [], off: [] }
  for (let i = 0; i < 8; i++) {
    const how = i % 2 ? 'on' : 'off'
    await page.goto(new URL(`?kaleva&dcdebug${how === 'off' ? '&town=off' : ''}`, WEB).href)
    if (!await until(() => !!window.__dc?.pocket?.regions && window.__dc.state?.level === 23)) throw new Error('it does not open')
    took[how].push(await ev(() => performance.now()))
  }
  const mean = l => l.slice(1).reduce((a, b) => a + b, 0) / (l.length - 1), more = mean(took.on) - mean(took.off)
  check(more <= 300, 'the map opens at most 0.3 s later with the town', `${more.toFixed(0)} ms: ${took.on.map(v => v.toFixed(0)).join(' ')} against ${took.off.map(v => v.toFixed(0)).join(' ')}`)
}

try {
  await ({ '--day': day, '--law': law, '--home': home, '--save': save, '--cost': cost, '--open': opening, '--story': story, '--story-end': storyEnd })[PART]()
  check(!errors.length, 'no errors', errors.slice(0, 3).join(' | '))
} catch (e) { await shot('stopped').catch(() => {}); check(false, 'it ran to its end', [e.message.split('\n')[0], ...errors.slice(0, 3)].join(' | ')) } finally { clearTimeout(watchdog); await app?.close().catch(() => {}); if (!WEB) fs.rmSync(PROFILE, { recursive: true, force: true }) }
process.exitCode = failed ? 1 : 0
