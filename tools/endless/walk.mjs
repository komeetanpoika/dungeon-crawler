// A live check of the endless wood (renderer/endless/) on the web build, on a
// phone's screen and by the keys a phone's controls send: in through the
// thicket west of home, the axe by the door, out through the trees with the
// party behind, home again in four screens, and what a defeat and a reload in
// there come to. Starts its own server. Prints a line a step and exits
// non-zero if anything is wrong.
//
//   node tools/endless/walk.mjs [shots-dir] [steps out, 220]
import { live } from './live.mjs'

const SHOTS = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null
const OUT = Number(process.argv[3] ?? 220)

await live({ port: 8124, shots: SHOTS, prefix: 'endless' }, async ({ page, ev, sleep, down, up, tap, shot, adventure, followers, walk, check }) => {
  const look = () => ev(() => {
    const s = window.__dc.state, p = s.player, l = s.cave?.land
    return { x: p.x, y: p.y, hp: p.hp, inside: !!l, said: s.feedback.banner?.text ?? null, lumber: p.inventory.filter(i => i.kind === 'lumber').reduce((n, i) => n + (i.count ?? 1), 0),
      axe: p.weapon?.chop ?? p.belt?.chop ?? 0, kept: Object.keys(s.caveInstances ?? {}).filter(k => k.startsWith('wood:')).length,
      ...(l && { X: l.ox + p.x, home: l.home, out: Math.round(l.out), folds: l.folds, laid: l.laid.size, door: s.cave.stairs }) }
  })
  // to the foot of the thicket's steps, and in on foot
  const goIn = async () => {
    const mouth = await ev(() => {
      const s = window.__dc.state, m = s.caveEntrances.find(c => c.endless), p = s.player
      // (as far off as the ground before it is open: a tree may stand there)
      let off = 1
      while (m && off < 4 && s.map[m.y + off + 1][m.x].tile === 1) off++
      if (m) { p.x = m.x; p.y = m.y + off; p.px = p.x * 32 + 16; p.py = p.y * 32 + 16 }
      return m
    })
    await sleep(800)
    await shot('outside')
    await down('w')
    for (let i = 0; i < 30 && !(await look()).inside; i++) await sleep(100)
    await up('w')
    return mouth
  }
  // The shortest way to the door over open ground, until `enough(state)`.
  const walkHome = enough => walk(() => {
    const s = window.__dc.state; if (!s.cave?.land) return null
    const { map } = s, w = map[0].length, d = s.cave.stairs, p = s.player, from = d.y * w + d.x, goal = p.y * w + p.x, came = new Map([[from, -1]]), queue = [from]
    for (const i of queue) {
      if (i === goal) break
      const x = i % w, y = (i - x) / w
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * w + x + dx; if (map[y + dy]?.[x + dx]?.tile === 1 && !came.has(j)) { came.set(j, i); queue.push(j) } }
    }
    const to = came.get(goal)
    return to === undefined ? { lost: true } : to === -1 ? null : { dx: (to % w) * 32 + 16 - p.px, dy: Math.floor(to / w) * 32 + 16 - p.py, home: s.cave.land.home }
  }, enough)

  // ---- in ----------------------------------------------------------------------
  await adventure()
  const mouth = await goIn()
  check(!!mouth, 'the thicket stands by home')
  let s = await look()
  check(s.inside, 'he walks in between the lamps', s.said)
  check(s.axe === 0, 'with no axe of his own')
  await shot('inside')
  // the hatchet lies a step north-east of where he came in
  await tap('w', 150); await tap('d', 350); await sleep(300)
  s = await look()
  check(s.axe > 0, 'and finds one by the door')
  await page.keyboard.type('party', { delay: 60 })
  await sleep(500)
  check((await followers()).length === 2, 'the Archer and the Mage come along')

  // ---- out ---------------------------------------------------------------------
  // (a keen axe and thick skins: this is about the wood, not about a minute's chopping to a screen)
  await ev(() => { const st = window.__dc.state; (st.player.weapon?.chop ? st.player.weapon : st.player.belt).chop = 12; for (const m of Object.values(st.party.members)) m.hp = m.maxHp = 200 })
  await tap('w', 350)
  let worst = 0, stood = true, last = s, stuck = 0
  await down('d'); await down(' ')
  for (const until = Date.now() + OUT * 1000; (last.out ?? 0) < OUT && Date.now() < until;) {
    await sleep(1000)
    const now = await look()
    if (!now.inside) break
    worst = Math.max(worst, now.home)
    for (const f of await followers()) if (f.far > 14 || !f.stands) stood = false
    if (now.X <= last.X && ++stuck >= 2) { await tap('w', 280); stuck = 0 } else if (now.X > last.X) stuck = 0
    last = now
  }
  await up('d'); await up(' ')
  s = await look()
  check(s.out >= OUT, `he cuts his way ${OUT} steps out`, `${s.out} out, ${s.folds} folds, ${s.laid} cells kept`)
  check(worst <= 121 && s.home >= 90, 'never more than four screens from the door', `${s.home} steps now, ${worst} at most`)
  check(stood, 'the party keeps up on his trail as the land is laid anew')
  await shot('far-out')

  // ---- home ----------------------------------------------------------------------
  const from = s.home, set = Date.now(), lumber = s.lumber
  check(lumber > 20, 'with a load of lumber', `${lumber}`)
  await walkHome(n => n.home < 8)
  await shot('the-door')
  const end = await walkHome()
  await sleep(300)
  s = await look()
  check(end === null && !s.inside, 'and walks home on open ground', `${((Date.now() - set) / 1000).toFixed(0)} s for ${from} steps`)
  check(/\d+ paces into the wood/.test(s.said ?? ''), 'where he is told what he walked', s.said)
  check(await ev(() => { const { caveEntrances, player } = window.__dc.state, m = caveEntrances.find(c => c.endless); return !!m && m.x === player.x && m.y === player.y }), 'between the lamps he went in by')
  check(s.kept === 0, 'nothing of the wood is kept')
  await shot('home')
  const saved = await ev(() => { const key = Object.keys(localStorage).find(k => /wilds/.test(k)), w = JSON.parse(localStorage.getItem(key)); return { lumber: w.body.inventory.filter(i => i.kind === 'lumber').reduce((n, i) => n + (i.count ?? 1), 0), size: localStorage.getItem(key).length } })
  check(saved.lumber >= lumber, 'his lumber is in the save', `${saved.lumber}, ${Math.round(saved.size / 1024)} KiB in all`)

  // ---- a defeat in there -----------------------------------------------------------
  await goIn()
  check((await look()).inside, 'he goes in again')
  await ev(() => { for (const m of Object.values(window.__dc.state.party.members)) m.hp = 0 })
  await sleep(1500)
  await page.keyboard.press('Enter')
  await sleep(500)
  s = await look()
  check(!s.inside && s.hp > 0, 'falling in there he wakes in the village')

  // ---- a reload in there -------------------------------------------------------------
  await goIn()
  check((await look()).inside, 'and in once more')
  await tap('w', 400)
  await page.keyboard.press('Escape')   // (pausing saves)
  await sleep(500)
  await adventure()
  s = await look()
  const near = await ev(() => { const st = window.__dc.state, m = st.caveEntrances.find(c => c.endless); return m ? Math.max(Math.abs(m.x - st.player.x), Math.abs(m.y - st.player.y)) : null })
  check(!s.inside && near !== null && near <= 6, 'a game left in the wood is taken up at its mouth', `${near} cells from it`)
  check(s.lumber >= lumber, 'with his lumber')
})
