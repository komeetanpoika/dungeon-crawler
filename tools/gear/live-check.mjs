// A live check of the wider armoury and wardrobe in the real game: Electron
// on this display with a throwaway profile, the level-0 arena (an empty one,
// written to arena-config.json and restored after), and a hero the debug hook
// (--dcdebug) dresses for each check. Every blow, shot and cast is a real key
// held on the real loop; what came of it is read back off the game's state.
// Each check's hero is built as its class by the kit's `stance` (garb opens
// nothing); the three garb are only worn, and the tabard among them teaches
// Heavy steel, quietly, as the arena is built.
//
//   start    the tabard taught Heavy steel before the first frame, with no toast
//   blades   spear (two in a line), whip (drags), fang (venom keeps biting),
//            rapier (the run of hits), maul (the quake), scythe (the reaping),
//            Hallanterä (the freeze), Verenjuoja (a whiff bleeds)
//   shields  the Mirror Shield turns a shot round
//   worn     the Crown of Thorns wounds a striker, the Ring of Second Dawn
//            holds at one hitpoint, the Hare-foot Boots bound
//   bows     the Blowpipe spends breath and no arrows, the Repeating Crossbow
//            looses three, the Bolas root
//   wands    Ward (the shell takes a blow), Slumber, Trading Places, Siphon
//   bag      a new piece shows its icon and says what it does
//   errors   no page errors anywhere
//
// One line per check; exits non-zero if anything is wrong. Screenshots
// (gear-*.png) land in the directory given. About a minute and a half.
//
//   node tools/gear/live-check.mjs [shots-dir]
import { _electron as electron } from 'playwright-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SHOTS = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'dc-gear'))
const PROFILE = path.join(os.tmpdir(), 'dc-gear-live')
const CONFIG = path.join(APP_DIR, 'arena-config.json')
fs.rmSync(PROFILE, { recursive: true, force: true })
fs.mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let fails = 0, passed = 0
const check = (ok, what, detail = '') => { if (ok) passed++; else fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail !== '' ? ` (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`); return ok }

// an empty arena: no boss, no chests, a hero who cannot die, in the three garb
// (clothing only; the tabard teaches Heavy steel, which the first check reads)
const hadConfig = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8') : null
fs.writeFileSync(CONFIG, JSON.stringify({
  size: { w: 26, h: 18 }, enemies: [], chests: [],
  player: { x: 8, y: 9, hp: 200, weaponType: 'sword', garb: ['ranger', 'robe', 'plate'], ammo: { arrow: 30, bolt: 12, stone: 30 } },
}))

const app = await electron.launch({
  executablePath: path.join(APP_DIR, 'node_modules/electron/dist/electron'),
  args: ['--no-sandbox', `--user-data-dir=${PROFILE}`, '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', APP_DIR, '--dcdebug'],
  env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, timeout: 45_000,
})
try {
  await sleep(4000)
  const page = app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow()
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  const shot = name => page.screenshot({ path: path.join(SHOTS, `gear-${name}.png`) })
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const hold = async (key, ms) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); await sleep(60) }
  // One press the loop is sure to see (a shorter one can fall between two frames) and
  // too short for a second swing or shot: every weapon here recovers slower than this.
  const tap = key => hold(key, 200)
  // a picture of a swing in the air: nothing is asserted about a swing made for its picture
  const swingShot = async name => { await sleep(700); await page.keyboard.down('Space'); await sleep(60); await shot(name); await page.keyboard.up('Space'); await sleep(80) }

  // the title is up once it offers its modes; the level cheat is typed on it
  await page.getByText('Adventure', { exact: true }).first().waitFor({ timeout: 30_000 })
  await sleep(500)
  for (const k of 'level0') { await page.keyboard.press(k); await sleep(120) }
  const read = () => { const s = window.__dc?.state; return s ? { level: s.level, hp: s.player.hp, n: s.entities.filter(e => e.maxHp !== undefined).length } : null }
  let started = null
  for (let t = 0; t < 15_000 && !started; t += 250) { started = await ev(read); if (!started) await sleep(250) }
  if (!started) await shot('no-arena')
  if (!check(started?.level === 0 && started.hp === 200, 'the empty arena is up', started)) throw new Error('no arena')
  // (a toast queued is drained into the pausing panel the next frame: look at both)
  const taught = await ev(() => { const s = window.__dc.state; return { talents: [...(s.player.talents ?? [])], queued: s.feedback.toasts.length,
    panel: document.getElementById('toast-overlay')?.style.display === 'flex' } })
  check(taught.talents.includes('heavy_steel') && taught.queued === 0 && !taught.panel, 'the tabard taught Heavy steel as the arena was built, with no toast', taught)

  // ---- in-page helpers ---------------------------------------------------------
  await ev(async () => {
    const at = f => import(new URL(f, location.href).href)
    const [E, L, I] = await Promise.all([at('./systems/entities.js'), at('./systems/loadout.js'), at('./systems/inventory.js')])
    const S = 32
    const G = window.__gear = {
      E, I,
      // the hero back at his post, facing east, whole and rested, in the given
      // kit, built as the class `mode` names (the kit's `stance`)
      kit(mode, o = {}) {
        const s = window.__dc.state, p = s.player
        Object.assign(p, { x: 8, y: 9, px: 8 * S + 16, py: 9 * S + 16, facing: 'east', hp: p.maxHp, stamina: 100,
          weapon: null, ranged: null, wand: null, dents: 0, invulnTimer: 0, meleeCooldown: 0, rangedCooldown: 0, magicCooldown: 0,
          charging: null, flurry: 0, flurryT: 0, shell: null, dawnT: 0, burstShots: null })
        for (const g of Object.values(p.gear)) Object.assign(g, { head: null, armor: null, boots: null, ring: null, off: null })
        p.ammo = { arrow: 30, bolt: 12, stone: 30 }
        L.applyLoadout(p, { stance: mode, ...o })
        s.projectiles = []; s.fireZones = []
        s.entities = s.entities.filter(e => e.maxHp === undefined)
      },
      // an enemy `dx, dy` tiles from the hero, built as game.js builds one: tough, and standing
      // still for `still` seconds. A plain monster to be struck; a guard (`guard`) where the
      // check needs something that walks up and swings (the medium monster is a spider: it kites).
      foe(dx, dy, { hp = 40, still = 1.2, guard = false } = {}) {
        const s = window.__dc.state, p = s.player
        const made = guard ? E.makeGuard(p.x + dx, p.y + dy) : E.makeMonster(p.x + dx, p.y + dy, 'weak')
        const e = { ...made, hp, maxHp: hp, tag: `f${dx},${dy}`, stunTimer: still, facing: 'west', damageCooldown: 0 }
        e.px = e.x * S + 16; e.py = e.y * S + 16
        s.entities.push(e)
      },
      // every monster by its tag, as it stands now (a plain hit copies the entity: read afresh)
      foes() {
        const out = {}
        for (const e of window.__dc.state.entities) if (e.tag) out[e.tag] = { hp: e.hp, x: e.x, px: Math.round(e.px), stun: +(e.stunTimer ?? 0).toFixed(2), frozen: !!e.frozen,
          asleep: !!e.asleep, root: +(e.rootTimer ?? 0).toFixed(2), venom: e.dots?.venom?.left ?? 0, slow: +(e.slowTimer ?? 0).toFixed(2) }
        return out
      },
      hero() {
        const p = window.__dc.state.player
        return { hp: p.hp, x: p.x, y: p.y, stamina: Math.round(p.stamina), ammo: { ...p.ammo }, flurry: p.flurry ?? 0, shell: p.shell?.hits ?? 0, dawnT: p.dawnT ?? 0, dents: p.dents ?? 0,
          leapT: +(p.leapT ?? 0).toFixed(2), shots: window.__dc.state.projectiles.length }
      },
    }
  })
  const kit = (mode, o) => ev(([mode, o]) => window.__gear.kit(mode, o), [mode, o])
  const foe = (dx, dy, o) => ev(([dx, dy, o]) => window.__gear.foe(dx, dy, o), [dx, dy, o])
  const foes = () => ev(() => window.__gear.foes())
  const hero = () => ev(() => window.__gear.hero())
  // poll `fn` in the page until it answers truthy, for at most `secs`
  const until = async (fn, secs, arg) => { for (let t = 0; t < secs * 1000; t += 60) { const r = await ev(fn, arg); if (r) return r; await sleep(60) } return null }
  const noErrors = what => { check(errors.length === 0, `no errors ${what}`, errors.slice(0, 3).join(' | ')); errors.length = 0 }

  // ---- blades ----------------------------------------------------------------------
  await kit('melee', { weaponType: 'spear' }); await foe(1, 0); await foe(2, 0)
  await tap('Space')
  let f = await foes()
  check(f['f1,0'].hp === 38 && f['f2,0'].hp === 38, 'the spear runs through two in a line', f)
  await swingShot('spear')

  await kit('melee', { weaponType: 'whip' }); await foe(3, 0)
  const before = (await foes())['f3,0'].px
  await tap('Space'); await sleep(200)
  f = await foes()
  check(f['f3,0'].hp === 39 && f['f3,0'].px < before - 20, 'the whip strikes at three tiles and drags its catch in', { before, ...f['f3,0'] })
  await kit('melee', { weaponType: 'whip' }); await foe(3, 0)
  await page.keyboard.down('Space'); await sleep(60); await shot('whip'); await page.keyboard.up('Space'); await sleep(80)

  await kit('melee', { weaponType: 'fang' }); await foe(1, 0, { still: 9 })
  await tap('Space')
  f = await foes()
  const bitten = f['f1,0'].hp
  check(bitten === 39 && f['f1,0'].venom > 0, 'the Viper Fang cuts for one and leaves venom', f['f1,0'])
  await sleep(3400)
  f = await foes()
  check(f['f1,0'].hp <= bitten - 2, 'and the venom goes on biting', f['f1,0'])
  await shot('venom')

  await kit('melee', { weaponType: 'rapier' }); await foe(1, 0, { still: 9 })
  await hold('Space', 1000)
  f = await foes(); let h = await hero()
  check(f['f1,0'].hp <= 34 && h.flurry >= 2, 'the rapier lands harder with each hit in a row', { hp: f['f1,0'].hp, flurry: h.flurry })

  await kit('melee', { weaponType: 'maul' }); await foe(1, 0); await foe(0, 2, { still: 0.1 })
  await page.keyboard.down('Space'); await sleep(1350); await page.keyboard.up('Space'); await sleep(120)
  f = await foes()   // (read before the picture: a slow capture lets the stun run down)
  await shot('maul-quake')
  check(f['f1,0'].hp < 40 && f['f0,2'].hp === 40 && f['f0,2'].stun > 0.3, 'the maul overcharged strikes in front and stuns what stands beside', f)

  await kit('melee', { weaponType: 'scythe' }); await foe(1, 0); await foe(1, -1); await foe(1, 1)
  await tap('Space')
  f = await foes()
  check(Object.values(f).every(e => e.hp === 36), 'the scythe catches three and bites each two harder for it', f)
  await swingShot('scythe')

  await kit('melee', { weaponType: 'rimeblade' }); await foe(1, 0, { still: 9 })
  let froze = false
  for (let i = 0; i < 3; i++) {
    // each cut shoves it a little: step up to it again, as a fight would
    await ev(() => { const s = window.__dc.state, p = s.player, e = s.entities.find(x => x.tag); p.px = e.px - 30; p.x = Math.floor(p.px / 32); p.facing = 'east' })
    await tap('Space'); await sleep(250)
    if ((await foes())['f1,0'].frozen) froze = true
  }
  f = await foes()
  check(froze && f['f1,0'].hp === 34, 'Hallanterä slows, and freezes on its third cut', f['f1,0'])
  await shot('frozen')

  await kit('melee', { weaponType: 'leechblade' })
  await ev(() => { window.__dc.state.player.hp = 100 })
  await tap('Space')
  h = await hero()
  check(h.hp === 99, 'Verenjuoja bleeds its wielder for a swing at nothing', h.hp)
  noErrors('with the blades')

  // ---- shields -----------------------------------------------------------------------
  await kit('melee', { weaponType: 'sword', offhand: { type: 'shield', weaponType: 'mirror' } })
  await foe(6, 0, { still: 9 })
  await page.keyboard.down('q'); await sleep(250)
  await ev(() => { const s = window.__dc.state, p = s.player; s.projectiles.push({ px: p.px + 90, py: p.py, dx: -220, dy: 0, damage: 2, color: '#f87171', shape: 'bolt', friendly: false }) })
  const turned = await until(() => window.__dc.state.projectiles.some(pr => pr.friendly && pr.dx > 0), 2)
  await shot('mirror')
  await sleep(900); await page.keyboard.up('q')
  f = await foes(); h = await hero()
  check(!!turned && h.hp === 200 && f['f6,0'].hp === 38, 'the Mirror Shield turns a shot round, and it lands on the far side', { turned: !!turned, hp: h.hp, foe: f['f6,0'].hp })
  noErrors('with the shield')

  // ---- worn pieces ---------------------------------------------------------------------
  await kit('melee', { weaponType: 'sword', worn: { melee: { head: 'thorncrown' } } })
  await foe(1, 0, { still: 0, guard: true })
  let pricked = await until(() => window.__dc.state.entities.some(e => e.tag && e.hp < 40), 10)
  h = await hero(); f = await foes()
  check(!!pricked && h.hp < 200, 'the Crown of Thorns wounds the striker who lands a blow', { hp: h.hp, foe: f })
  // and all the same when armor takes the blow whole
  await kit('melee', { weaponType: 'sword', worn: { melee: { head: 'thorncrown', armor: 'bearskin', boots: 'clogs' } } })
  await foe(1, 0, { still: 0, guard: true })
  pricked = await until(() => window.__dc.state.entities.some(e => e.tag && e.hp < 40), 10)
  h = await hero(); f = await foes()
  check(!!pricked && h.hp === 200 && h.dents > 0, 'through armor too: the blow is held, the striker still bleeds', { hp: h.hp, dents: h.dents, foe: f })
  // (a dressed hero's picture is taken alone, once the fight's numbers have faded)
  const portrait = async (name, mode, o) => { await kit(mode, o); await sleep(1100); await shot(name) }
  await portrait('worn-thorns-bearskin-clogs', 'melee', { weaponType: 'sword', worn: { melee: { head: 'thorncrown', armor: 'bearskin', boots: 'clogs' } } })

  await kit('melee', { weaponType: 'sword', worn: { melee: { ring: 'dawn' } } })
  await ev(() => { window.__dc.state.player.hp = 1 })
  await foe(1, 0, { still: 0, guard: true })
  const dawned = await until(() => window.__dc.state.player.dawnT > 0, 10)
  h = await hero()
  check(!!dawned && h.hp === 1, 'the Ring of Second Dawn holds at one hitpoint', h)
  await portrait('worn-wolf-trophy-ember', 'melee', { weaponType: 'sword', worn: { melee: { head: 'wolf', armor: 'trophy', boots: 'ember', ring: 'dawn' } } })

  await kit('melee', { weaponType: 'sword', worn: { melee: { head: 'fool', armor: 'silks', boots: 'hare', ring: 'echo' } } })
  await shot('worn-fool-silks-hare')
  // a sprint is a direction tapped twice and held
  await page.keyboard.down('ArrowRight'); await sleep(50); await page.keyboard.up('ArrowRight'); await sleep(60)
  await page.keyboard.down('ArrowRight'); await sleep(90)
  h = await hero()
  await page.keyboard.up('ArrowRight'); await sleep(80)
  check(h.x >= 11 && h.leapT > 0, 'the Hare-foot Boots open a sprint with a bound', h)

  await portrait('worn-mage-mask-runecloak', 'magic', { wandType: 'sparkwand', worn: { magic: { head: 'mask', armor: 'runecloak', boots: 'softsole', ring: 'moon' } } })
  await portrait('worn-archer-owl-shadow', 'ranged', { rangedType: 'shortbow', worn: { ranged: { head: 'owl', armor: 'shadow', boots: 'bog', ring: 'jackdaw' } } })
  noErrors('with the wardrobe')

  // ---- bows ----------------------------------------------------------------------------
  await kit('ranged', { rangedType: 'blowpipe' }); await foe(4, 0, { still: 9 })
  await tap('Space')
  h = await hero()
  check(h.stamina < 100 && h.ammo.arrow === 30 && h.ammo.stone === 30, 'the Blowpipe spends breath and no quiver', h)
  const stung = await until(() => window.__dc.state.entities.some(e => e.tag && e.dots?.venom), 2)
  check(!!stung, 'and its dart poisons')

  await kit('ranged', { rangedType: 'repeater' }); await foe(6, 0, { still: 9, hp: 60 })
  await tap('Space')
  await shot('repeater')
  await sleep(700)
  h = await hero(); f = await foes()
  check(h.ammo.bolt === 9 && f['f6,0'].hp === 51, 'the Repeating Crossbow looses three bolts on one trigger', { bolts: h.ammo.bolt, foe: f['f6,0'].hp })

  await kit('ranged', { rangedType: 'bolas' }); await foe(4, 0, { still: 9 })
  await tap('Space')
  const rooted = await until(() => window.__dc.state.entities.some(e => e.tag && e.rootTimer > 1), 3)
  h = await hero(); f = await foes()
  check(!!rooted && h.ammo.stone === 29, 'the Bolas hold what they hit to the spot', { stones: h.ammo.stone, foe: f })
  noErrors('with the bows')

  // ---- wands ---------------------------------------------------------------------------
  await kit('magic', { wandType: 'wardwand' })
  await tap('Space'); await sleep(150)
  h = await hero()
  check(h.shell === 1, 'the Ward Wand raises a shell', h.shell)
  await shot('ward')
  await foe(1, 0, { still: 0, guard: true })
  // (the shell would fade by itself after eight seconds: a blow must break it well before)
  const broke = await until(() => !window.__dc.state.player.shell, 5)
  h = await hero()
  check(!!broke && h.hp === 200, 'and the shell takes the blow whole', h.hp)

  await kit('magic', { wandType: 'sleepwand' }); await foe(2, 0, { still: 0.5 })
  await tap('Space'); await sleep(200)
  f = await foes()
  check(f['f2,0'].asleep && f['f2,0'].hp === 40, 'the Wand of Slumber puts it to sleep unhurt', f['f2,0'])
  await sleep(700); await shot('slumber')

  await kit('magic', { wandType: 'swapwand' }); await foe(5, 0, { still: 9 })
  await tap('Space')
  const swapped = await until(() => window.__dc.state.player.x === 13, 2)
  f = await foes()
  check(!!swapped && f['f5,0'].x === 8, 'the Wand of Trading Places trades places', { hero: (await hero()).x, foe: f['f5,0'].x })

  await kit('magic', { wandType: 'siphonwand' }); await foe(3, 0, { still: 9 })
  await ev(() => { window.__dc.state.player.stamina = 50 })
  await tap('Space')
  const fed = await until(() => window.__dc.state.entities.some(e => e.tag && e.hp < 40), 2)
  h = await hero()
  check(!!fed && h.stamina > 50, 'the Siphon bolt brings back more breath than it cost', { from: 50, to: h.stamina })
  noErrors('with the wands')

  // ---- the bag -------------------------------------------------------------------------
  await kit('melee', { weaponType: 'sword' })
  await ev(() => {
    const { E, I } = window.__gear, p = window.__dc.state.player
    p.inventory = [
      I.itemFromContents(E.makeWornContents('glass')), I.itemFromContents(E.makeWornContents('wolf')), I.itemFromContents(E.makeWornContents('runecloak')),
      I.itemFromContents(E.makeWornContents('ember')), I.itemFromContents({ type: 'weapon', ...E.weaponContents('whip') }), I.itemFromContents(E.makeRangedContents('blowpipe')),
      I.itemFromContents(E.makeWandContents('swapwand')), I.itemFromContents(E.makeShieldContents('targe')),
    ]
  })
  await page.keyboard.press('i'); await sleep(500)
  const panel = await ev(() => {
    const el = [...document.querySelectorAll('*')].find(n => n.children.length === 0 && n.textContent.includes('Every blow dealt lands one harder'))
    const imgs = [...document.querySelectorAll('img')].filter(i => /gear_|weapon_/.test(i.src))
    return { line: !!el, icons: imgs.length, broken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.src.split('/').pop()) }
  })
  await shot('bag')
  check(panel.line && panel.icons >= 8 && panel.broken.length === 0, 'the bag shows each piece with its icon and says what the chosen one does', panel)
  await page.keyboard.press('Escape'); await sleep(200)
  noErrors('in the bag')
} catch (e) {
  fails++
  console.log('FAIL the check itself:', e.message)
} finally {
  await app.close().catch(() => {})
  if (hadConfig === null) fs.rmSync(CONFIG, { force: true }); else fs.writeFileSync(CONFIG, hadConfig)
}
console.log(`${passed} ok, ${fails} wrong; screenshots in ${SHOTS}`)
process.exit(fails ? 1 : 0)
