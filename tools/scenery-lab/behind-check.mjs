// A live check of walking behind a dungeon's walls (dungeon/dress.js: the
// back row of a mass of wall is walked under), in the running web build.
// At each depth the hero is set down north of a back, a third and then half
// behind it (the wall turns see-through past 40 %), walked south under it
// and pushed on against the wall behind it; a picture of each pose.
//
//   PORT=5196 node tools/web-server.mjs &        (stop it by its own PID)
//   node tools/scenery-lab/behind-check.mjs http://localhost:5196 <outDir> [--depths 1,5]
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const flag = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v }
const depths = flag('--depths', '1,2,3,4,5').split(',').map(Number)
const [base, outDir] = args
if (!base || !outDir) { console.error('usage: behind-check.mjs <http://host:port> <outDir> [--depths 1,5]'); process.exit(1) }
fs.mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
let errors = 0, failed = 0
const check = (ok, what) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`) }
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', e => { errors++; console.error('page error:', e.message) })
  for (const depth of depths) {
    await page.goto(`${base}/?dcdebug&depth=${depth}`)
    await page.waitForTimeout(3500)
    // a back with open ground two cells north of it, wall east and west of the row or not: any, far from monsters
    const spot = await page.evaluate(() => {
      const s = window.__dc.state, m = s.map
      const walk = c => !!c && c.tile !== 0 && c.tile !== 8
      let backs = 0, best = null
      for (let y = 2; y < m.length - 1; y++) for (let x = 2; x < m[0].length - 2; x++) {
        if (!m[y][x].over) continue
        backs++
        if (!m[y][x + 1].over || !walk(m[y - 1][x]) || !walk(m[y - 2][x]) || m[y - 1][x].over) continue
        const near = s.entities.reduce((d, e) => (e.hp === undefined ? d : Math.min(d, Math.abs(e.x - x) + Math.abs(e.y - y))), 99)
        if (!best || near > best.near) best = { x, y, near }
      }
      return { backs, best, kind: s.theme?.kind }
    })
    console.log(`depth ${depth} (${spot.kind}): ${spot.backs} cells walked under`)
    check(spot.backs > 40, 'the level has backs')
    if (!spot.best) { check(false, 'a back to try'); continue }
    const { x, y } = spot.best
    const place = (px, py, others) => page.evaluate(([px, py, others]) => {
      const s = window.__dc.state, S = 32
      const bodies = s.party ? Object.values(s.party.members) : [s.player]
      for (const b of bodies) {
        const [tx, ty] = b === s.player ? [px, py] : others
        b.px = tx; b.py = ty; b.x = Math.floor(tx / S); b.y = Math.floor(ty / S)
      }
    }, [px, py, others])
    const S = 32, cx = (x + 0.5) * S
    const clip = async name => {
      const cam = await page.evaluate(() => ({ x: window.__dc.renderer?.camX ?? null, y: window.__dc.renderer?.camY ?? null }))
      await page.screenshot({ path: path.join(outDir, `d${depth}-${name}.png`) })
      return cam
    }
    const away = [(x + 0.5) * S, (y - 2 + 0.5) * S]
    // the hero two cells north (in the open), the others with him
    await place(cx, (y - 2 + 0.5) * S, away)
    await page.waitForTimeout(500)
    await clip('1-open')
    // The wall is solid until more than 40 % of him is behind it, then the
    // stretch over him turns see-through (render/see-behind.js).
    // (a helper who has walked behind a wall himself opens it too: `helpers` counts those)
    const seen = () => page.evaluate(([x, y]) => {
      const s = window.__dc.state, m = window.__dc.renderer._see, S = 32
      const on = b => [[-15, -15], [15, -15], [-15, 15], [15, 15]].some(([dx, dy]) => s.map[Math.floor((b.py + dy) / S)]?.[Math.floor((b.px + dx) / S)]?.over)
      const helpers = Object.values(s.party?.members ?? {}).filter(b => b !== s.player && on(b)).length
      return { size: m?.size ?? 0, here: m?.get(y * 65536 + x) ?? 1, helpers }
    }, [x, y])
    await place(cx, y * S - S / 2 + 10, away)            // 10 of 32 pixels behind
    await page.waitForTimeout(450)
    await clip('1-a-third-behind')
    let see = await seen()
    check(see.size === 0 || see.helpers > 0, `31 % behind: the wall is solid (${see.size} tops open, ${see.helpers} helpers behind one)`)
    await place(cx, y * S - S / 2 + 16, away)            // half behind
    await page.waitForTimeout(450)
    await clip('1-half-behind')
    see = await seen()
    check(see.here > 0.39 && see.here < 0.41, `half behind: the top over him is see-through (drawn at ${see.here.toFixed(2)})`)
    await place(cx, (y - 2 + 0.5) * S, away)
    await page.waitForTimeout(450)
    see = await seen()
    check(see.size === 0 || see.helpers > 0, `back in the open: solid again (${see.size} tops open, ${see.helpers} helpers behind one)`)
    // on the cell north of the back, then walked south under it by the keys
    await place(cx, (y - 1 + 0.5) * S, away)
    await page.waitForTimeout(300)
    await clip('2-north-of-it')
    await page.keyboard.down('s')
    await page.waitForTimeout(140)
    await clip('2-going-under')
    await page.waitForTimeout(1300)
    await clip('3-pushed')
    await page.keyboard.up('s')
    const end = await page.evaluate(() => { const p = window.__dc.state.player; return { x: p.x, y: p.y, py: p.py } })
    check(end.x === x && end.y === y, `walking south he ends on the back (${end.x},${end.y}; the back ${x},${y})`)
    check(end.py <= (y + 1) * S, `and no further than the wall behind it (py ${end.py.toFixed(1)}, the wall at ${(y + 1) * S})`)
    // along the row under the top
    await page.keyboard.down('d')
    await page.waitForTimeout(180)
    await page.keyboard.up('d')
    const along = await page.evaluate(() => { const p = window.__dc.state.player, c = window.__dc.state.map[p.y][p.x]; return { x: p.x, y: p.y, over: !!c.over } })
    check(along.over && along.y === y, `he walks along under it (${along.x},${along.y})`)
    await clip('4-along')
    // north of a wall that stays shut (one cell thick): pushed against it, his feet are cut at its edge
    const thin = await page.evaluate(() => {
      const s = window.__dc.state, m = s.map
      for (let y = 2; y < m.length - 1; y++) for (let x = 2; x < m[0].length - 2; x++) if (m[y][x].footBehind && !s.entities.some(e => Math.abs(e.x - x) + Math.abs(e.y - y) < 4)) return { x, y }
      return null
    })
    if (thin) {
      await place((thin.x + 0.5) * S, (thin.y + 0.5) * S, [(thin.x + 0.5) * S, (thin.y - 1 + 0.5) * S])
      await page.keyboard.down('s')
      await page.waitForTimeout(500)
      await clip('5-thin-wall')
      await page.keyboard.up('s')
      const at = await page.evaluate(() => { const p = window.__dc.state.player; return { x: p.x, y: p.y } })
      check(at.x === thin.x && at.y === thin.y, `a wall one cell thick stays shut (${at.x},${at.y})`)
    } else console.log('  (no wall that stays shut on this level)')
  }
} finally {
  await browser.close()
}
console.log(errors ? `${errors} page errors` : 'no page errors', failed ? `, ${failed} checks failed` : '')
process.exit(errors || failed ? 1 : 0)
