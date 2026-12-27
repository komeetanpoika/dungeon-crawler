// A live check of the endless wood (renderer/endless/) by its door, the thicket west of
// home (mouth.js), on the web build, on a phone's screen (and a wider one's) and by the
// keys a phone's controls send: up the stones between the lamps with the hatchet that lies
// there, into the trees and out again without a pixel of the ground changing, by day and
// by night; out through the wood with the party behind, and home from far in to the hole he
// cut; and what a defeat and a reload in there come to. In a new world every time.
// Starts its own server. Prints a line a step and exits non-zero if anything is wrong.
//
//   node tools/endless/walk.mjs [shots-dir | -] [steps out, 220] [in | far | fall]
//
// (With one of its three parts named it does only that: they can run side by side.)
import { live } from './live.mjs'

const SHOTS = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null
const OUT = Number(process.argv[3] ?? 220), PARTS = ['in', 'far', 'fall'], ONLY = process.argv[4]

await live({ port: 8130 + PARTS.indexOf(ONLY) + 1, shots: SHOTS, prefix: 'endless' }, async ({ page, ev, sleep, down, up, tap, hold, shot, adventure, followers, walk, check, film, changed, homeward, spare }) => {
  // (`dx`, `dy`: from the middle of the thicket)
  const look = () => ev(() => {
    const s = window.__dc.state, p = s.player, l = s.cave?.land, c = s.coves?.find(c => c.solid)
    return { x: p.x, y: p.y, hp: p.hp, inside: !!l, said: s.feedback.banner?.text ?? null, lumber: p.inventory.filter(i => i.kind === 'lumber').reduce((n, i) => n + (i.count ?? 1), 0),
      axe: p.weapon?.chop ?? p.belt?.chop ?? 0, kept: Object.keys(s.caveInstances ?? {}).filter(k => k.startsWith('wood:')).length,
      ...(l && { X: l.ox + p.x, Y: l.oy + p.y, home: l.home, out: Math.round(l.out), folds: l.folds, laid: l.laid.size }),
      ...(c && { dx: p.x - c.x, dy: p.y - c.y, outer: c.outer, high: c.high, foot: c.foot }) }
  })
  let s, seen, last
  // To the foot of the stones, in a new world; the first line of a new game gone, and the land round him drawn.
  const begin = async () => { await adventure('grove'); await sleep(4500); await spare(); last = s = await look() }
  // By the keys to the cell `dx`, `dy` from the thicket's middle.
  const goTo = async (dx, dy) => {
    await ev(at => { window.__to = at }, [dx, dy])
    return walk(() => {
      const { player: p, coves } = window.__dc.state, c = coves?.find(c => c.solid), [dx, dy] = window.__to
      if (!c) return { lost: true }
      const to = { dx: (c.x + dx) * 32 + 16 - p.px, dy: (c.y + dy) * 32 + 16 - p.py }
      return Math.abs(to.dx) <= 5 && Math.abs(to.dy) <= 5 ? null : to
    })
  }
  const takeAxe = async () => { await goTo(-1, s.high + 2); await sleep(400); await goTo(0, s.high + 2); await sleep(200) }
  // (a keen axe: this is about the wood, not about a minute's chopping to a screen)
  const sharpen = () => ev(() => { const p = window.__dc.state.player; for (const h of [p.weapon, p.belt]) if (h?.chop) h.chop = 12 })
  const until = async (keys, inside) => {
    await hold(new Set(keys))
    for (let i = 0; i < 300 && (await look()).inside !== inside; i++) await sleep(20)
    await sleep(250)
    await hold(new Set())
  }

  const goIn = async () => {
    // ---- in between the lamps, and out again -----------------------------------------------
    await begin()
    check(!s.inside && s.dx === s.foot[0] && s.dy === s.foot[1], 'he stands at the foot of the stones', `before a thicket ${2 * s.outer + 1} cells wide and ${2 * s.high + 1} high`)
    check(s.axe === 0, 'with no axe of his own')
    await shot('foot')
    await until(['w'], true)
    s = await look()
    check(!s.inside && s.dy === s.high, 'and the trees do not let him in', `${s.dx},${s.dy}`)
    await takeAxe()
    s = await look()
    check(s.axe > 0, 'a hatchet lies by the stones')
    await sharpen()
    for (const [width, height, night] of [[844, 390], [932, 430], [844, 390, true]]) {
      const what = `${width} by ${height}${night ? ', by night' : ''}`
      await page.setViewportSize({ width, height })
      if (night) await ev(() => { window.__dc.save.clock = 342 })   // (the dark of the night: data/weather.js)
      await sleep(1500)
      await shot(`before-${width}${night ? '-night' : ''}`)
      await film()
      await down(' ')
      await until(['w'], true)
      await up(' ')
      s = await look(); seen = await changed()
      check(s.inside, `${what}: he cuts into it, and is in the endless wood`, s.said ?? '')
      check(seen && seen.differ <= (night ? seen.usual : 0), 'and nothing on his screen has changed', seen?.says)
      check(s.said === null, 'nor is anything said of it')
      await shot(`in-${width}${night ? '-night' : ''}`)
      await film()
      await until(['s'], false)
      s = await look(); seen = await changed()
      check(!s.inside && s.dx === 0 && s.dy >= s.high && seen && seen.differ <= (night ? seen.usual : 0), 'and a step back he is out as he went in', seen?.says)
      await goTo(0, s.high + 1)
    }
  }

  const far = async () => {
    // ---- out -----------------------------------------------------------------------------
    await begin()
    await takeAxe()
    await page.keyboard.type('party', { delay: 60 })
    await sleep(500)
    await spare(); await sharpen()
    await goTo(0, s.high + 2)   // (the a of it is a step to the side)
    check((await followers()).length === 2, 'the Archer and the Mage come along')
    await down(' ')
    await until(['w'], true)
    await down('w')
    let worst = 0, stood = true, stuck = 0
    last = await look()
    for (const end = Date.now() + OUT * 1000; (last.out ?? 0) < OUT && Date.now() < end;) {
      await sleep(700)
      const now = await look()
      if (!now.inside) break
      worst = Math.max(worst, now.home)
      for (const f of await followers()) if (f.far > 14 || !f.stands) stood = false
      // (round whatever stands there, to one side and then farther to the other)
      if (now.Y === last.Y) { stuck++; await up('w'); await tap(stuck % 2 ? 'd' : 'a', 400 * stuck); await down('w') } else stuck = 0
      last = now
    }
    await up('w'); await up(' ')
    s = await look()
    check(s.inside && s.out >= OUT, `straight on it is wood without end: he cuts his way ${OUT} steps in`, `${s.out} in, ${s.folds} folds, ${s.laid} cells kept`)
    check(worst <= 170 && s.home >= 40, 'never more than some five screens from the way out', `${s.home} steps now, ${worst} at most`)
    check(stood, 'the party keeps up on his trail as the land is laid anew')
    await shot('far-in')

    // ---- home ------------------------------------------------------------------------------
    const from = s.home, set = Date.now(), lumber = s.lumber
    check(lumber > 20, 'with a load of lumber', `${lumber}`)
    await walk(homeward, n => n.left <= 7)
    await shot('at-the-hole')
    await film()
    const end = await walk(homeward)
    seen = await changed({ ring: 'thicket' })
    s = await look()
    check(end === null && !s.inside, 'and walks home on open ground', `${((Date.now() - set) / 1000).toFixed(0)} s for ${from} steps`)
    check(Math.abs(s.dx) <= 1 && s.dy >= s.high && s.dy <= s.high + 3, 'out between the lamps he went in by', `${s.dx},${s.dy - s.high} from there`)
    check(seen?.differ === 0, 'and nothing outside the thicket is seen to change', seen?.says)
    await sleep(300)
    s = await look()
    check(/\d+ paces into the wood/.test(s.said ?? ''), 'but he is told what he walked', s.said)
    check(s.kept === 0, 'nothing of the wood is kept')
    await shot('home')
    const saved = await ev(() => { const key = Object.keys(localStorage).find(k => /wilds/.test(k)), w = JSON.parse(localStorage.getItem(key)); return { lumber: w.body.inventory.filter(i => i.kind === 'lumber').reduce((n, i) => n + (i.count ?? 1), 0), size: localStorage.getItem(key).length } })
    check(saved.lumber >= lumber, 'his lumber is in the save', `${saved.lumber}, ${Math.round(saved.size / 1024)} KiB in all`)
  }

  const fall = async () => {
    // ---- a defeat in there -----------------------------------------------------------------
    const cutIn = async () => { await begin(); await takeAxe(); await sharpen(); await down(' '); await until(['w'], true); await up(' ') }
    await cutIn()
    check((await look()).inside, 'he goes in')
    await ev(() => { for (const m of [window.__dc.state.player, ...Object.values(window.__dc.state.party?.members ?? {})]) m.hp = 0 })
    await sleep(1500)
    await page.keyboard.press('Enter')
    await sleep(500)
    s = await look()
    check(!s.inside && s.hp > 0, 'falling in there he wakes in the village')

    // ---- a reload in there -------------------------------------------------------------------
    await ev(() => localStorage.clear())
    await cutIn()
    check((await look()).inside, 'and in once more')
    await down(' '); await tap('w', 1500); await up(' ')
    const { lumber } = await look()
    await page.keyboard.press('Escape')   // (pausing saves)
    await sleep(500)
    await adventure()
    s = await look()
    check(!s.inside && Math.abs(s.dx) <= 1 && s.dy >= s.high && s.dy <= s.foot[1], 'a game left in the wood is taken up before the thicket', `${s.dx},${s.dy - s.high} from between its lamps`)
    check(lumber > 0 && s.lumber >= lumber, 'with his lumber', `${s.lumber}`)
  }

  for (const [name, part] of Object.entries({ in: goIn, far, fall })) if (!ONLY || ONLY === name) await part()
})
