// A live check of the cove (renderer/endless/cove.js) on the web build, on a
// phone's screen (and a wider one's) and by the keys a phone's controls send: in by
// the gap and out again without a pixel of the ground changing, out over the plain
// with the party behind and home by his own track; in through the trees, and nowhere
// but into the wood, again without a pixel changing, and home from far in to the hole he
// cut; and what a defeat and a reload in there come to. In a new world every time.
// Starts its own server. Prints a line a step and exits non-zero if anything is wrong.
//
//   node tools/endless/cove.mjs [shots-dir | -] [paces out, 200] [gap | trees | fall]
//
// (With one of its three parts named it does only that: they can run side by side.)
import { live } from './live.mjs'

const SHOTS = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null
const OUT = Number(process.argv[3] ?? 200), PARTS = ['gap', 'trees', 'fall'], ONLY = process.argv[4]

await live({ port: 8125 + PARTS.indexOf(ONLY) + 1, shots: SHOTS, prefix: 'cove' }, async ({ page, ev, sleep, down, up, tap, hold, shot, adventure, followers, walk, check }) => {
  const look = () => ev(() => {
    const s = window.__dc.state, p = s.player, l = s.cave?.land, c = s.coves?.[0]
    return { x: p.x, y: p.y, hp: p.hp, inside: !l ? null : l.track ? 'plain' : 'wood', said: s.feedback.banner?.text ?? null, thought: s.feedback.bubble?.text ?? null, axe: p.weapon?.chop ?? p.belt?.chop ?? 0,
      ...(l && { X: l.ox + p.x, Y: l.oy + p.y, home: l.home, out: Math.round(l.out), folds: l.folds, kept: l.laid.size + (l.track?.size ?? 0) }),
      ...(c && { dx: p.x - c.x, dy: p.y - c.y, outer: c.outer, high: c.high }) }
  })
  // ---- the frames round a crossing --------------------------------------------------
  // The canvas of the last frames, as the game drew them; and how many of its pixels
  // differ between the last frame on one side and the first on the other, the camera's
  // own step taken out, and the hero, whoever else is about and what is said left out.
  const film = () => ev(() => {
    if (window.__film) { window.__film.length = 0; return }
    const film = window.__film = [], canvas = document.getElementById('game-canvas'), g = canvas.getContext('2d'), real = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = f => real(t => {
      f(t)
      const s = window.__dc.state, r = window.__dc.renderer
      film.push({ land: s.cave?.land ?? null, x: r.camX, y: r.camY, px: s.player.px, py: s.player.py, img: g.getImageData(0, 0, canvas.width, canvas.height),
        others: [s.player, ...s.entities, ...Object.values(s.party?.members ?? {})].map(e => [e.px - r.camX, e.py - r.camY]) })
      if (film.length > 40) film.shift()
    })
  })
  // (`ring`: but for the C itself, where the trail he cut in there is trees again outside.)
  const changed = ({ ring = false } = {}) => ev(ring => {
    const film = window.__film, at = film.findIndex((f, i) => i && f.land !== film[i - 1].land), a = film[at - 1], b = film[at]
    if (!a) return null
    const { width: W, height: H } = a.img, k = W / window.__dc.renderer.viewW
    // (between the maps he moved by whole cells, and a step)
    const cells = v => Math.round(v / 32) * 32, dx = Math.round((b.x - a.x - cells(b.px - a.px)) * k), dy = Math.round((b.y - a.y - cells(b.py - a.py)) * k)
    const near = (l, x, y) => l.some(([ex, ey]) => Math.abs(x / k - ex) < 60 && Math.abs(y / k - ey) < 70)
    const c = window.__dc.state.coves?.[0], inRing = (x, y) => ring && Math.abs((b.x + x / k) / 32 - c.x - 0.5) < c.outer + 3 && Math.abs((b.y + y / k) / 32 - c.y - 0.5) < c.high + 3
    let differ = 0, all = 0
    const box = [W, H, 0, 0]
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ax = x + dx, ay = y + dy
      if (ax < 0 || ay < 0 || ax >= W || ay >= H || near(a.others, ax, ay) || near(b.others, x, y) || inRing(x, y)) continue
      const i = (y * W + x) * 4, j = (ay * W + ax) * 4
      all++
      if ([0, 1, 2].every(c => Math.abs(a.img.data[j + c] - b.img.data[i + c]) <= 4)) continue
      differ++
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
    }
    return { differ, says: `${differ} of ${all} pixels${differ ? `, from ${box[0]},${box[1]} to ${box[2]},${box[3]}` : ''}` }
  }, ring)
  const until = async (keys, inside) => {
    await hold(new Set(keys))
    for (let i = 0; i < 300 && (await look()).inside !== inside; i++) await sleep(20)
    await sleep(250)
    await hold(new Set())
  }
  // The next cell of his track home, or of the shortest way over open ground in the wood.
  const homeward = () => {
    const s = window.__dc.state, l = s.cave?.land
    if (!l) return null
    const { map, ox, oy, track, laid } = l, HALF = 0x2000000, key = (x, y) => (x + ox + HALF) * 2 * HALF + y + oy + HALF, p = s.player
    const on = (x, y) => map[y]?.[x]?.tile === 1 && (!track || track.has(key(x, y)) || laid.get(key(x, y))?.walk)
    const came = new Map([[key(p.x, p.y), null]]), queue = [{ x: p.x, y: p.y }]
    for (const c of queue) {
      if (map[c.y][c.x].wayOut) {
        let to = c
        while (came.get(key(to.x, to.y)) && came.get(key(to.x, to.y)) !== queue[0]) to = came.get(key(to.x, to.y))
        let left = 0
        for (let at = c; came.get(key(at.x, at.y)); at = came.get(key(at.x, at.y))) left++
        return { left, dx: to.x * 32 + 16 - p.px, dy: to.y * 32 + 16 - p.py }
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = { x: c.x + dx, y: c.y + dy }; if (on(n.x, n.y) && !came.has(key(n.x, n.y))) { came.set(key(n.x, n.y), c); queue.push(n) } }
    }
    return { lost: true }
  }
  const spare = () => ev(() => { const st = window.__dc.state; for (const m of [st.player, ...Object.values(st.party?.members ?? {})]) m.hp = m.maxHp = 300 })

  // (the first line of a new game is gone, and the land round him drawn)
  const begin = async () => { await adventure('cove'); await sleep(4500); await spare(); last = s = await look() }
  let s, seen, last

  const gap = async () => {
    // ---- in by the gap, and out again ---------------------------------------------------
    await begin()
    check(s.inside === null && s.dx === s.outer + 3 && s.dy === 0, 'he stands at the foot of the gap', `of a C ${2 * s.outer + 1} cells wide and ${2 * s.high + 1} high`)
    await shot('foot')
    for (const [width, height] of [[844, 390], [932, 430]]) {
      await page.setViewportSize({ width, height })
      await sleep(1500)
      await film()
      await until(['a'], 'plain')
      s = await look(); seen = await changed()
      check(s.inside === 'plain' && s.said === null, `${width} by ${height}: he walks in, and nothing is said of it`)
      check(seen?.differ === 0, 'nor seen: not a pixel of the ground has changed', seen?.says)
      await shot(`in-${width}`)
      await film()
      await until(['d'], null)
      s = await look(); seen = await changed()
      check(s.inside === null && s.dx > s.outer && seen?.differ === 0, 'and a step back he is out as he went in', seen?.says)
      await until(['d'], null)
    }
    await page.setViewportSize({ width: 844, height: 390 })
    await sleep(500)

    // ---- out over the plain ---------------------------------------------------------------
    await page.keyboard.type('party', { delay: 60 })
    await sleep(500)
    await spare()
    const about = await ev(() => window.__dc.state.entities.length)
    await until(['a'], 'plain')
    let worst = 0, stood = true, stuck = 0
    last = await look()
    for (const end = Date.now() + OUT * 900; last.out < OUT && last.inside === 'plain' && Date.now() < end;) {
      // (west and a little to either side, and round whatever stands there)
      await hold(new Set(stuck ? [stuck % 2 ? 'w' : 's'] : Math.floor(Date.now() / 5000) % 3 ? ['a'] : ['a', 'w']))
      await sleep(700)
      const now = await look()
      worst = Math.max(worst, now.home ?? 0)
      for (const f of await followers()) if (f.far > 14 || !f.stands) stood = false
      stuck = now.X === last.X && now.Y === last.Y ? stuck + 1 : 0
      last = now
    }
    await hold(new Set())
    s = await look()
    check(s.out >= OUT, `he walks ${OUT} paces out over the plain`, `${s.out} out, ${s.folds} folds, ${s.kept} cells kept`)
    check(worst <= 160 && s.home >= 60, 'never more than some five screens from the gap', `${s.home} paces now, ${worst} at most`)
    check(stood, 'the party keeps up as the land is laid anew')
    await shot('far-out')

    // ---- home by the track --------------------------------------------------------------
    const from = s.home, set = Date.now()
    await film()
    const end = await walk(homeward)
    seen = await changed()
    s = await look()
    check(end === null && s.inside === null, 'his own track leads him home', `${((Date.now() - set) / 1000).toFixed(0)} s for ${from} paces`)
    check(s.dx > s.outer && s.dx <= s.outer + 3 && Math.abs(s.dy) <= 2, 'out by the gap he went in by')
    check(seen?.differ === 0, 'and that is not seen either', seen?.says)
    await sleep(300)
    s = await look()
    check(/\d+ paces out onto the plain/.test(s.said ?? ''), 'but he is told how far he was', s.said)
    check(Math.abs(await ev(() => window.__dc.state.entities.length) - about) <= 6, 'and the world outside is as full as he left it')
    await shot('home')
  }

  const trees = async () => {
    // ---- in through the trees ---------------------------------------------------------------
    await begin()
    await ev(() => {
      // the hatchet by the gap, a keen one, and round to the south of the ring
      const st = window.__dc.state, p = st.player, [c] = st.coves, e = st.entities.find(o => o.type === 'floating_item' && o.contents?.weaponType === 'hatchet' && Math.abs(o.x - c.x) < c.outer + 10)
      const put = (x, y) => Object.assign(p, { x, y, px: x * 32 + 16, py: y * 32 + 16 })
      if (e) put(e.x, e.y)
      // (to open ground with nothing but trees between him and the ring, as few as may be)
      window.__south = () => {
        const open = (x, y) => st.map[y][x].tile === 1, tree = (x, y) => /^ow_tree/.test(st.map[y][x].overlay ?? ''), edge = c.y + c.high, at = []
        for (let x = c.x - 14; x <= c.x + 14; x++) { let y = edge; while (tree(x, y)) y++; if (y > edge && open(x, y)) at.push([y, Math.abs(x - c.x), x]) }
        const [y, , x] = at.sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]
        put(x, y)
        for (const h of [p.weapon, p.belt]) if (h?.chop) h.chop = 12
      }
    })
    await sleep(600)
    await ev(() => window.__south())
    await sleep(1500)
    check((await look()).axe > 0, 'hatchet in hand he goes round to the trees')
    await shot('ring')
    let cut = null   // (right by the hole he cuts)
    for (const [width, height] of [[932, 430], [844, 390]]) {
      await page.setViewportSize({ width, height })
      await sleep(1500)
      await film()
      await down(' ')
      await until(['w'], 'wood')
      s = await look(); seen = await changed()
      check(s.inside === 'wood', `${width} by ${height}: he cuts into them, and is in the endless wood`, s.thought ?? '')
      check(seen?.differ === 0, 'and nothing on his screen has changed: the meadow is nowhere in sight', seen?.says)
      await shot(`hacked-in-${width}`)
      await up(' ')
      await until(['s'], null)
      cut = s = await look()
      check(s.inside === null && s.dy > 0, 'a step back he is out')
    }
    await sleep(300)
    await down(' ')
    await until(['w'], 'wood')
    await down('w')
    let through = false
    for (const stop = Date.now() + 90_000; Date.now() < stop;) {
      await sleep(500)
      const now = await look()
      if (now.inside !== 'wood') { through = true; break }
      if (now.out >= 110) break
      if (now.Y === last.Y) await tap('d', 250)
      last = now
    }
    await up('w'); await up(' ')
    s = await look()
    check(!through && s.out >= 110 && s.home <= 125, 'straight on it is wood without end, far past the other side of the C', `${s.out} steps in, ${s.home} home`)
    await shot('deep')
    const lamps = () => ev(() => { const { map, player: p } = window.__dc.state; return map.slice(Math.max(0, p.y - 7), p.y + 8).some(r => r.slice(Math.max(0, p.x - 14), p.x + 15).some(c => /lamp/.test(c.overlay ?? ''))) })
    const near = await walk(homeward, n => n.left <= 7)
    await shot('at-the-hole')
    check(near && !near.lost && !(await lamps()), 'his trail leads him home, and there are no lamps at the end of it')
    await film()
    const gone = await walk(homeward)
    seen = await changed({ ring: true })
    await shot('out-again')
    s = await look()
    check(gone === null && s.inside === null && s.dy > s.high && Math.abs(s.dx - cut.dx) <= 2 && Math.abs(s.dy - cut.dy) <= 3, 'from far in he comes out by the hole he cut', `${s.dx - cut.dx},${s.dy - cut.dy} from it; ${s.said}`)
    check(seen?.differ === 0, 'and nothing outside the C is seen to change', seen?.says)

  }

  const fall = async () => {
    // ---- a defeat, and a reload, on the plain ---------------------------------------------------
    await adventure('cove')
    await until(['a'], 'plain')
    await ev(() => { for (const m of [window.__dc.state.player, ...Object.values(window.__dc.state.party?.members ?? {})]) m.hp = 0 })
    await sleep(1500)
    await page.keyboard.press('Enter')
    await sleep(500)
    s = await look()
    check(s.inside === null && s.hp > 0, 'falling in there he wakes in the village')
    await adventure('cove')
    await until(['a'], 'plain')
    await tap('a', 1500)
    await page.keyboard.press('Escape')   // (pausing saves)
    await sleep(500)
    await adventure()
    s = await look()
    check(s.inside === null && s.dx === s.outer + 3 && s.dy === 0, 'a game left on the plain is taken up at the foot of the gap')
  }

  for (const [name, part] of Object.entries({ gap, trees, fall })) if (!ONLY || ONLY === name) await part()
})
